// A minimal client for the WebView inside the app under test.
// adb forwards the WebView devtools socket; from there this is plain Chrome DevTools Protocol.
import { spawnSync } from 'child_process';
import fs from 'fs';

export const PKG = 'com.aman.elaila';

export function adb(args, opts = {}) {
  const r = spawnSync('adb', args, { encoding: 'utf8', timeout: opts.timeout || 120000 });
  if (r.status !== 0 && !opts.allowFail) {
    throw new Error('adb ' + args.join(' ') + ' failed (' + r.status + '): ' + (r.stderr || r.stdout));
  }
  return (r.stdout || '') + (r.stderr || '');
}

export function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

/** Waits for a condition instead of sleeping a fixed time. Returns the value, or throws. */
export async function waitFor(fn, what, timeoutMs = 15000, stepMs = 150) {
  const started = Date.now();
  let last;
  while (Date.now() - started < timeoutMs) {
    last = await fn();
    if (last) return last;
    await sleep(stepMs);
  }
  throw new Error('timed out waiting for ' + what + (last !== undefined ? ' (last: ' + JSON.stringify(last) + ')' : ''));
}

export class Page {
  constructor(ws) { this.ws = ws; this.id = 0; this.pending = new Map(); this.errors = []; }

  static async attach() {
    adb(['shell', 'am', 'start', '-W', '-n', PKG + '/.MainActivity'], { allowFail: true });
    const pid = await waitFor(() => {
      const out = adb(['shell', 'pidof', PKG], { allowFail: true }).trim();
      return out || false;
    }, 'the app process');
    adb(['forward', 'tcp:9222', 'localabstract:webview_devtools_remote_' + pid.split(/\s+/)[0]]);
    const target = await waitFor(async () => {
      try {
        const list = await (await fetch('http://127.0.0.1:9222/json/list')).json();
        return (list || []).find(t => t.type === 'page' && /\.html/.test(t.url || ''));
      } catch (e) { return false; }
    }, 'the WebView devtools target');
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    const page = new Page(ws);
    ws.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.id && page.pending.has(m.id)) {
        const p = page.pending.get(m.id); page.pending.delete(m.id);
        m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result);
      } else if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails;
        page.errors.push((d.exception && d.exception.description) || d.text);
      } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
        page.errors.push((m.params.args || []).map(a => a.value || a.description).join(' '));
      }
    };
    ws.onclose = () => {
      for (const [, p] of page.pending) p.rej(new Error('the devtools socket closed'));
      page.pending.clear();
    };
    await page.send('Runtime.enable', {});
    await page.send('Page.enable', {});
    return page;
  }

  /**
   * Every request has a deadline. Without one, a WebView that died or a socket that went quiet
   * leaves the promise pending forever and the whole suite hangs with no output.
   */
  send(method, params, timeoutMs = 20000) {
    return new Promise((res, rej) => {
      const id = ++this.id;
      const timer = setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          rej(new Error('the page did not answer ' + method + ' within ' + Math.round(timeoutMs / 1000) + 's'));
        }
      }, timeoutMs);
      this.pending.set(id, {
        res: v => { clearTimeout(timer); res(v); },
        rej: e => { clearTimeout(timer); rej(e); }
      });
      try { this.ws.send(JSON.stringify({ id, method, params })); }
      catch (e) { clearTimeout(timer); this.pending.delete(id); rej(e); }
    });
  }

  /** Evaluates in the page and returns the value. A page-side throw is an error here. */
  async js(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) {
      const d = r.exceptionDetails;
      throw new Error('page threw: ' + ((d.exception && d.exception.description) || d.text));
    }
    return r.result.value;
  }

  async pageName() {
    return this.js('location.pathname.split("/").pop()');
  }

  async waitPage(name, timeoutMs = 10000) {
    return waitFor(async () => (await this.pageName()) === name, 'page ' + name, timeoutMs);
  }

  async click(sel) {
    return this.js('(function(){var e=document.querySelector(' + JSON.stringify(sel) + ');if(!e)return "missing";e.click();return "ok";})()');
  }

  /** A real picture of the screen the suite is looking at, for docs/screens. */
  async shot(path) {
    const r = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path, Buffer.from(r.data, 'base64'));
    return path;
  }

  close() { try { this.ws.close(); } catch (e) { } }
}

/** Fresh state: the app forgets everything it stored. */
export function clearApp() {
  adb(['shell', 'pm', 'clear', PKG], { allowFail: true });
  adb(['shell', 'am', 'force-stop', PKG], { allowFail: true });
}

/** Fatal exceptions the app wrote to logcat since the given moment. */
export function fatals() {
  const out = adb(['logcat', '-d', '-b', 'crash', '*:E'], { allowFail: true }) +
    adb(['logcat', '-d', '*:E'], { allowFail: true });
  return out.split('\n').filter(l => /FATAL EXCEPTION|AndroidRuntime.*com\.aman\.elaila/.test(l));
}
