"""One short run: fresh profiles, pairing with three distinct screenshots, message each way, voice."""
import sys, threading, time, http.server, socketserver, functools, json, os, shutil
sys.path.insert(0, '/workspace/livetest')
import cdp

ROOT = '/workspace/livetest/www'; PORT = 8765
PP = '/workspace/livetest/profile-parent'; PC = '/workspace/livetest/profile-child'
SHOT = '/downloads/'; STATE = '/workspace/livetest/runstate6.json'

for p in (PP, PC):
    shutil.rmtree(p, ignore_errors=True); os.makedirs(p, exist_ok=True)

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, must-revalidate'); super().end_headers()

def serve():
    h = functools.partial(Q, directory=ROOT)
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer(('127.0.0.1', PORT), h) as s: s.serve_forever()

threading.Thread(target=serve, daemon=True).start(); time.sleep(0.4)
B = 'http://127.0.0.1:%d/' % PORT

holder = {}
def launch(n, port, prof): holder[n] = cdp.Client(port, prof)
t1 = threading.Thread(target=launch, args=('p', 9201, PP)); t1.start()
t2 = threading.Thread(target=launch, args=('c', 9202, PC)); t2.start()
t1.join(); t2.join()
P, C = holder['p'], holder['c']
log = []
def say(*a):
    line = ' '.join(str(x) for x in a); print(line, flush=True); log.append(line)

HOOK = ("(function(){if(window.__audios)return 'already';window.__audios=[];var OA=window.Audio;"
        "window.Audio=function(u){var a=new OA(u);window.__audios.push(a);return a;};return 'hooked';})()")

def state_dump():
    st = {'code': P.js("localStorage.getItem('aman_code')"), 'fam': P.js("localStorage.getItem('aman_fam')"),
          'parent_uid': P.js("localStorage.getItem('aman_uid')"),
          'child_uid': C.js("localStorage.getItem('aman_uid')"), 'log': log}
    open(STATE, 'w').write(json.dumps(st, ensure_ascii=False, indent=1))
    return st

try:
    P.goto(B + '00-role.html', 1.0); P.js(HOOK)
    P.click('[data-role="parent"]'); time.sleep(0.8)
    P.goto(B + '14-family.html', 1.3); P.js(HOOK)
    P.fill('#fam-name', 'عيلة تجربة')
    P.click('[data-fam-create]')
    code = ''
    for _ in range(40):
        code = P.js("window.__amanCode||''") or ''
        if code: break
        time.sleep(0.2)
    time.sleep(2.5)
    say('CREATE code=', code, 'fam=', P.js("localStorage.getItem('aman_fam')"))
    say('CREATE log:', str(P.js("(window.__log||[]).filter(function(l){return l.indexOf('create')>=0;}).join(' || ')"))[:300])

    C.goto(B + '00-role.html', 1.0); C.js(HOOK)
    C.click('[data-role="child"]'); time.sleep(0.8)
    C.goto(B + '14-family.html', 1.3); C.js(HOOK)
    C.fill('#join-code', code); C.fill('#join-name', 'سيف')
    C.click('[data-fam-join]')
    say('JOIN waiting=', C.wait("(document.getElementById('fam-status-title')||{}).textContent.indexOf('طلبك وصل')>=0", 18))
    C.shot(SHOT + 'r6-child-waiting.png')

    P.goto(B + '05-control.html', 2.2); P.js(HOOK)
    has = P.wait("!!document.querySelector('[data-approve]')", 18)
    say('PENDING=', has, '| row=', repr(P.text('#pending-live')))
    if has:
        P.js("document.getElementById('pending-live').scrollIntoView({block:'center'})"); time.sleep(0.5)
        P.shot(SHOT + 'r6-parent-pending-row.png')
        P.js("document.querySelector('[data-approve]').click()")
        say('APPROVED row gone=', P.wait("!document.querySelector('[data-approve]')", 18), '| list=', repr(P.text('#pending-live')))
        P.js("document.getElementById('pending-live').scrollIntoView({block:'center'})"); time.sleep(0.5)
        P.shot(SHOT + 'r6-parent-after-approve.png')

    # child flip: the app paints 'اتوافق على الجهاز' then navigates to the child home
    flip_txt = ''
    for _ in range(120):
        flip_txt = C.js("(document.getElementById('fam-status-title')||{}).textContent||''") or ''
        path = C.js("location.pathname") or ''
        if 'اتوافق' in flip_txt or '10-child-home' in path:
            break
        time.sleep(0.15)
    say('FLIP title=', repr(flip_txt), 'path=', C.js("location.pathname"))
    C.shot(SHOT + 'r6-child-after-approval.png')

    P.goto(B + '03-chat.html', 1.5); P.js(HOOK)
    P.fill('#chat-input', 'السلام عليكم يا سيف، إنت فين؟')
    P.click('[data-chat-send]'); time.sleep(2.5)
    say('P1 log:', str(P.js("(window.__log||[]).filter(function(l){return /send|messages/.test(l);}).join(' || ')"))[:300])
    say('P1 own text=', P.js("document.getElementById('chat-live').innerText.indexOf('السلام عليكم يا سيف')>=0"))
    P.shot(SHOT + 'r6-parent-chat-sent.png')

    C.goto(B + '03-chat.html', 1.5); C.js(HOOK); time.sleep(2.5)
    say('C1 sees parent text=', C.js("document.getElementById('chat-live').innerText.indexOf('السلام عليكم يا سيف')>=0"))
    C.shot(SHOT + 'r6-child-chat-received.png')
    C.fill('#chat-input', 'أنا في البيت يا بابا، كله تمام')
    C.click('[data-chat-send]'); time.sleep(2.0)
    say('C2 own reply=', C.js("document.getElementById('chat-live').innerText.indexOf('أنا في البيت يا بابا')>=0"))
    P.js("window.Aman.net('messages','{}')"); time.sleep(2.0)
    say('P2 sees child reply=', P.js("document.getElementById('chat-live').innerText.indexOf('أنا في البيت يا بابا')>=0"))
    P.shot(SHOT + 'r6-parent-chat-received.png')

    C.js("window.__log=[]")
    C.js("(function(){var b=document.getElementById('chat-mic');var r=b.getBoundingClientRect();"
         "b.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientX:r.x+10,clientY:r.y+10}));return 'down';})()")
    time.sleep(2.5)
    C.js("document.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,clientX:5,clientY:5}))")
    say('VOICE sendVoice=', C.wait("(window.__log||[]).join('|').indexOf('sendVoice')>=0", 12))
    say('VOICE log:', str(C.js("(window.__log||[]).join(' || ')"))[:250])
    say('VOICE row on child=', C.wait("!!document.querySelector('[data-play-voice]')", 10))
    C.shot(SHOT + 'r6-child-voice-sent.png')

    P.js("window.Aman.net('messages','{}')"); time.sleep(1.8)
    hasv = P.wait("!!document.querySelector('[data-play-voice]')", 12)
    say('VOICE row on parent=', hasv)
    if hasv:
        P.js("document.querySelector('[data-play-voice]').click()")
        played = P.wait("(window.__audios||[]).some(function(a){return !a.paused && a.currentTime>0;})", 12)
        info = P.js("(function(){var a=(window.__audios||[])[window.__audios.length-1];return a?{paused:a.paused,t:a.currentTime,d:a.duration}:'none';})()")
        say('VOICE play=', played, json.dumps(info, ensure_ascii=False))
        time.sleep(0.3)
        P.shot(SHOT + 'r6-parent-voice-playing.png')

    st = state_dump()
    say('STATE', json.dumps({k: st[k] for k in ('code', 'fam', 'parent_uid', 'child_uid')}, ensure_ascii=False))
finally:
    for c in (P, C):
        try: c.close()
        except Exception: pass
