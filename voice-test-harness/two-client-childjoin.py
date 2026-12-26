import sys, threading, time, http.server, socketserver, functools
sys.path.insert(0,'/workspace/livetest'); import cdp
ROOT='/workspace/livetest/www'; PORT=8765
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
    def end_headers(self): self.send_header('Cache-Control','no-store'); super().end_headers()
def serve():
    h=functools.partial(Q,directory=ROOT); socketserver.TCPServer.allow_reuse_address=True
    with socketserver.TCPServer(('127.0.0.1',PORT),h) as s: s.serve_forever()
threading.Thread(target=serve,daemon=True).start(); time.sleep(0.4)
c=cdp.Client(9202,'/workspace/livetest/profile-child')
try:
    c.goto('http://127.0.0.1:8765/14-family.html', 2.0)
    c.js("window.Aman.net('joinState','{}')")
    time.sleep(2.0)
    print('joinState log:', c.js("(window.__log||[]).filter(function(l){return l.indexOf('joinState')>=0;}).slice(-1)[0]"), flush=True)
    # the app's own waiting loop should have flipped the screen
    print('status:', repr(c.text('#fam-status-title')), '|', repr(c.text('#fam-status-line')), flush=True)
    c.shot('/downloads/live-child-approved.png')
finally:
    c.close()
