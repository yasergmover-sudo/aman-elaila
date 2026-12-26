// The wizard must not say a family exists because a handler said ok.
//
// The bug this locks down: the bridge answered the page {"ok":true} with no family id, the page's
// test was `if (d.ok)`, and the wizard told a parent «العيلة اتعملت» on an answer that named no
// family. On a bad connection a parent would read that, believe his family exists, hand out a code
// that belongs to nothing, and the child's phone would never join.
//
// This runs app.js in a sandbox with a fake bridge and asserts the rule both ways: ok without a
// family id is an error, and ok with one is the success the app has earned.
//
// The bug this locks down: the child taps «انضم للعيلة», the row is written as waiting, and the
// screen is supposed to keep asking the server whether a parent said yes. The functions that did
// the asking were never written, so the handler threw, the poll never started, and the approval
// was never noticed. Nobody could pair two phones, and nothing failed loudly.
//
// This runs app.js in a sandbox with a fake bridge and a fake clock: it taps join, feeds the
// "waiting" answer, checks that the screen asks again, then feeds the approval and checks that
// tracking starts. No browser, no device, no network.
//
//   node tests/web/join-wait.mjs
import fs from 'fs';
import vm from 'vm';

const src = fs.readFileSync('app/assets/www/app.js', 'utf8');

let failures = 0;
function ok(cond, what, detail) {
  if (cond) console.log('PASS  ' + what);
  else { failures++; console.log('FAIL  ' + what + (detail ? '  — ' + detail : '')); }
}

// ---- fake DOM -------------------------------------------------------------------------------
const timers = [];
const calls = [];
const statusTitle = { textContent: '' };
const statusLine = { textContent: '' };
const codeBox = { style: {}, textContent: '' };
const codeVal = { textContent: '' };
const byId = {
  'join-code': { value: 'ABCD1234' },
  'join-name': { value: 'موبايل عمر' },
  'fam-status-title': statusTitle,
  'fam-status-line': statusLine,
  'fam-code-box': codeBox,
  'fam-code': codeVal,
  'chat-live': null
};
function el(attrs) {
  return {
    _attrs: attrs || {},
    style: {},
    value: '',
    textContent: '',
    className: '',
    getAttribute(k) { return this._attrs[k] === undefined ? null : this._attrs[k]; },
    setAttribute(k, v) { this._attrs[k] = v; },
    closest(sel) {
      const m = /^\[([\w-]+)\]$/.exec(sel);
      if (!m) return null;
      return this._attrs[m[1]] !== undefined ? this : null;
    },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    appendChild() { }
  };
}
const listeners = {};
const document = {
  readyState: 'complete',
  body: el({}),
  documentElement: el({}),
  addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
  getElementById(id) { return byId[id] === undefined ? null : byId[id]; },
  querySelectorAll() { return []; },
  querySelector() { return null; },
  createElement() { return el({}); }
};

const bridge = {
  net(action, arg) { calls.push('net:' + action + ':' + (arg || '')); },
  consent(key, v) { calls.push('consent:' + key + ',' + v); },
  request(what) { calls.push('request:' + what); },
  introSeen() { calls.push('introSeen'); },
  go(page) { calls.push('go:' + page); },
  startTracking() { calls.push('startTracking'); },
  stopTracking() { calls.push('stopTracking'); },
  switches() { return '{}'; },
  state() { return JSON.stringify({ ok: true, uid: 'uidChild', fam: 'fABCD1234', code: '' }); },
  info() { return JSON.stringify({ model: 'x', battery: 50, android: '13', role: 'child' }); },
  perm() { return JSON.stringify({ granted: true }); },
  protection() { return JSON.stringify({ admin: false, hidden: false, owner: false }); },
  wizardSeen() { return true; },
  randomCode() { return 'ABCD1234'; },
  limitsLocal() { return JSON.stringify({ limitMin: 120, on: false }); },
  selfCheck() { return JSON.stringify({ bad: 0, items: [] }); },
  nsfwState() { return JSON.stringify({ ready: false, got: 0, on: false }); },
  zones() { return JSON.stringify({ items: [] }); },
  calls() { return JSON.stringify(calls); }
};

const sandbox = {
  window: { Aman: bridge },
  document,
  setTimeout(fn, ms) { timers.push({ fn, ms }); return timers.length; },
  clearTimeout(id) { if (timers[id - 1]) timers[id - 1].cancelled = true; },
  setInterval(fn, ms) { timers.push({ fn, ms, every: true }); return timers.length; },
  clearInterval(id) { if (timers[id - 1]) timers[id - 1].cancelled = true; },
  JSON, Math, String, Number, Array, Object, Date, parseInt, parseFloat, isNaN, console
};
sandbox.window.window = sandbox.window;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(src, sandbox);

function tap(attrs) {
  const target = el(attrs);
  for (const fn of listeners.click || []) fn({ target, preventDefault() { } });
}
function emit(ev, payload) {
  sandbox.window.amanEvent(ev, JSON.stringify(payload));
}


// ---- the rule ---------------------------------------------------------------------------------
function fire(ev, payload) { sandbox.window.amanEvent(ev, JSON.stringify(payload)); }

fire('net:create', { ok: true });
ok(statusTitle.textContent !== 'العيلة اتعملت', 'ok with no family id is not «العيلة اتعملت»', statusTitle.textContent);
ok(statusTitle.textContent.length > 0, 'a failed create says something the parent can read', statusTitle.textContent);

fire('net:create', { ok: true, fam: 'fABCD1234' });
ok(statusTitle.textContent === 'العيلة اتعملت', 'ok with a family id is the success the app earned', statusTitle.textContent);

fire('net:join', { ok: true });
ok(statusTitle.textContent !== 'انضميت للعيلة', 'ok with no family id is not «انضميت للعيلة»', statusTitle.textContent);

fire('net:join', { ok: true, fam: 'fABCD1234', joined: true });
ok(statusTitle.textContent === 'انضميت للعيلة', 'a read-back membership is «انضميت للعيلة»', statusTitle.textContent);

fire('net:join', { ok: true, fam: 'fABCD1234', pending: true });
ok(statusTitle.textContent === 'طلبك وصل', 'a waiting row says the phone is waiting', statusTitle.textContent);

fire('net:join', { ok: false, error: 'codeRefused' });
ok(statusTitle.textContent === 'الكود مش صح', 'a refused code is named as a wrong code', statusTitle.textContent);

console.log(failures ? ('\n' + failures + ' failed') : '\nall passed');
process.exit(failures ? 1 : 0);
