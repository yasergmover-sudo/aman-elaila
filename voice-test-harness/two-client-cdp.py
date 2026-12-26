"""Minimal Chrome DevTools Protocol driver: launch a profile, navigate, evaluate, screenshot."""
import json, os, subprocess, time, urllib.request, websocket

CHROME = '/usr/bin/google-chrome'

class Client:
    def __init__(self, port, profile, width=412, height=860, fake_media=True):
        self.port = port
        self.profile = profile
        os.makedirs(profile, exist_ok=True)
        args = [CHROME, '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required',
                '--remote-debugging-port=%d' % port, '--user-data-dir=' + profile,
                '--window-size=%d,%d' % (width, height), '--no-first-run', '--no-default-browser-check',
                'about:blank']
        if fake_media:
            args[1:1] = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream']
        args.insert(1, '--disable-dev-shm-usage')
        self.proc = subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                     start_new_session=True)
        self.ws = None
        self.id = 0
        for _ in range(60):
            try:
                data = json.load(urllib.request.urlopen('http://127.0.0.1:%d/json' % port, timeout=1))
                pages = [t for t in data if t.get('type') == 'page']
                if pages:
                    self.ws = websocket.create_connection(pages[0]['webSocketDebuggerUrl'], timeout=60)
                    break
            except Exception:
                pass
            time.sleep(0.25)
        if not self.ws:
            raise RuntimeError('chrome did not start on %d' % port)
        self.send('Page.enable')
        self.send('Runtime.enable')

    def reconnect(self):
        for _ in range(40):
            try:
                data = json.load(urllib.request.urlopen('http://127.0.0.1:%d/json' % self.port, timeout=1))
                pages = [t for t in data if t.get('type') == 'page']
                if pages:
                    try: self.ws.close()
                    except Exception: pass
                    self.ws = websocket.create_connection(pages[0]['webSocketDebuggerUrl'], timeout=60)
                    self.send('Page.enable'); self.send('Runtime.enable')
                    return True
            except Exception:
                pass
            time.sleep(0.25)
        return False

    def send(self, method, **params):
        for attempt in (1, 2):
            self.id += 1
            try:
                self.ws.send(json.dumps({'id': self.id, 'method': method, 'params': params}))
                while True:
                    msg = json.loads(self.ws.recv())
                    if msg.get('id') == self.id:
                        if 'error' in msg:
                            raise RuntimeError(method + ': ' + json.dumps(msg['error'])[:300])
                        return msg.get('result', {})
            except websocket.WebSocketTimeoutException:
                if attempt == 2:
                    raise
                self.reconnect()

    def js(self, expr, await_promise=False):
        r = self.send('Runtime.evaluate', expression=expr, returnByValue=True,
                      awaitPromise=await_promise, userGesture=True)
        if r.get('exceptionDetails'):
            raise RuntimeError('js error: ' + json.dumps(r['exceptionDetails'])[:400])
        return r.get('result', {}).get('value')

    def goto(self, url, wait=0.8):
        self.send('Page.navigate', url=url)
        time.sleep(wait)

    def wait(self, expr, timeout=20, interval=0.25):
        end = time.time() + timeout
        while time.time() < end:
            try:
                if self.js(expr):
                    return True
            except Exception:
                pass
            time.sleep(interval)
        return False

    def click(self, sel):
        return self.js("(function(){var e=document.querySelector(%s); if(!e) return 'missing'; e.click(); return 'ok';})()" % json.dumps(sel))

    def fill(self, sel, value):
        return self.js("""(function(){var e=document.querySelector(%s); if(!e) return 'missing';
            e.value=%s; e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true}));
            return 'ok';})()""" % (json.dumps(sel), json.dumps(value)))

    def text(self, sel):
        return self.js("(function(){var e=document.querySelector(%s); return e? e.innerText.trim():'';})()" % json.dumps(sel))

    def shot(self, path):
        r = self.send('Page.captureScreenshot', format='png')
        import base64
        with open(path, 'wb') as f:
            f.write(base64.b64decode(r['data']))
        return path

    def close(self):
        try:
            self.ws.close()
        except Exception:
            pass
        try:
            import os, signal
            os.killpg(os.getpgid(self.proc.pid), signal.SIGTERM)
            time.sleep(1.2)
            os.killpg(os.getpgid(self.proc.pid), signal.SIGKILL)
        except Exception:
            try: self.proc.kill()
            except Exception: pass
