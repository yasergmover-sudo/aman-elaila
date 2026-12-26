import sys, threading, time, http.server, socketserver, functools, json
sys.path.insert(0,'/workspace/livetest'); import cdp
ROOT='/workspace/livetest/www'; PORT=8765
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
    def end_headers(self): self.send_header('Cache-Control','no-store'); super().end_headers()
def serve():
    h=functools.partial(Q,directory=ROOT); socketserver.TCPServer.allow_reuse_address=True
    with socketserver.TCPServer(('127.0.0.1',PORT),h) as s: s.serve_forever()
threading.Thread(target=serve,daemon=True).start(); time.sleep(0.4)
paths = sys.argv[1].split(',')
c=cdp.Client(9201,'/workspace/livetest/profile-parent')
try:
    c.goto('http://127.0.0.1:8765/00-role.html', 1.5)
    c.js("window.Aman.net('cleanup', %s)" % json.dumps(json.dumps({'paths': paths})))
    time.sleep(3.0)
    log = c.js("(window.__log||[]).filter(function(l){return l.indexOf('cleanup')>=0;}).slice(-1)[0]") or ''
    print('RESULT:', log[:500], flush=True)
finally:
    c.close()
