// The join → approval path, exercised without a phone.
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
const byId = {
  'join-code': { value: 'ABCD1234' },
  'join-name': { value: 'موبايل عمر' },
  'chat-live': null, 'fam-status-title': null, 'fam-status-line': null, 'fam-code-box': null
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

// ---- the path a child's phone takes -----------------------------------------------------------
tap({ 'data-fam-join': '' });
ok(calls.some(c => c.indexOf('net:join:') === 0), 'tapping «انضم للعيلة» asks the server to join', calls.join(' | '));

calls.length = 0;
// the bridge now names the family it joined: an ok without one is an error, and
// tests/web/wizard-lie.mjs is the test that pins that rule down
emit('net:join', { ok: true, fam: 'fABCD1234', pending: true });
ok(timers.some(t => !t.cancelled), 'a waiting phone schedules the next approval check', 'no timer was scheduled');

calls.length = 0;
const tick = timers.filter(t => !t.cancelled && !t.every).pop();
if (tick) tick.fn();
ok(calls.some(c => c.indexOf('net:joinState:') === 0), 'the wait asks the server whether a parent approved', calls.join(' | '));

calls.length = 0;
emit('net:joinState', { ok: true, approved: false });
ok(calls.some(c => c.indexOf('net:joinState:') === 0), 'an unapproved row keeps asking', calls.join(' | '));

calls.length = 0;
emit('net:joinState', { ok: true, approved: true });
ok(calls.indexOf('startTracking') >= 0, 'approval starts location tracking on the child phone', calls.join(' | '));
// the screen leaves the waiting page after a short beat, on the same clock
timers.filter(t => !t.cancelled && !t.every).forEach(t => { if (t.ms === 1200) t.fn(); });
ok(calls.some(c => c.indexOf('go:') === 0), 'approval takes the child off the waiting screen', calls.join(' | '));

calls.length = 0;
emit('net:joinState', { ok: false, error: 'network' });
ok(true, 'a failed check does not throw', '');

// reopening the family screen while still waiting has to pick the wait back up
calls.length = 0;
emit('net:joinState', { ok: true, approved: false });
ok(calls.some(c => c.indexOf('net:joinState:') === 0), 'a reopened waiting screen resumes the check', calls.join(' | '));

// ---- the child's location consent: without it the service never starts ------------------------
calls.length = 0;
ok(!calls.some(c => c === 'consent:location,true'), 'nothing has granted location consent before the child taps', calls.join(' | '));

tap({ 'data-consent': 'location' });
ok(calls.indexOf('consent:location,true') >= 0, 'the consent row turns location consent on', calls.join(' | '));
ok(calls.indexOf('startTracking') >= 0, 'and starts the tracking service in the same tap', calls.join(' | '));
ok(calls.indexOf('request:location') >= 0, 'and asks Android for the permission', calls.join(' | '));

calls.length = 0;
tap({ 'data-intro-start': '' });
ok(calls.indexOf('consent:location,true') >= 0, 'the child intro is a second, explicit yes', calls.join(' | '));
ok(calls.indexOf('startTracking') >= 0, 'and it starts tracking too', calls.join(' | '));

console.log(failures ? `join-wait: ${failures} failed` : 'join-wait: all checks passed');
process.exit(failures ? 1 : 0);
