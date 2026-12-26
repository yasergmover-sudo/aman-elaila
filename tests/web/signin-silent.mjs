// When sign-in itself fails, the screen has to say so.
//
// Found on the emulator against the published APK: with the network taken away, the app's sign-in
// answered the page, and the screen did not change by a single byte - no error, no line, nothing.
// A person opening the app on a bad connection saw a normal app that would never work, which is the
// same lie as the wizard saying «العيلة اتعملت» about a family that was never made.
//
// The rule: one line, and only on a failure. Not while the answer is still on its way (there is no
// event then, and nothing may appear), and not after a successful sign-in.
//
// This runs the real app.js and the real inline script out of 19-wizard.html in a sandbox with a
// fake bridge, and feeds each of them the three states.
//
//   node tests/web/signin-silent.mjs
import fs from 'fs';
import vm from 'vm';

const LINE = 'مش قادرين نسجل الدخول. شوف الاتصال بالنت وجرب تاني.';
let failures = 0;
function ok(cond, what, detail) {
  if (cond) console.log('PASS  ' + what);
  else { failures++; console.log('FAIL  ' + what + (detail ? '  — ' + detail : '')); }
}

function node(id) {
  return {
    id: id,
    style: {},
    textContent: '',
    innerHTML: '',
    value: '',
    className: '',
    _attrs: {},
    getAttribute(k) { return this._attrs[k] === undefined ? null : this._attrs[k]; },
    setAttribute(k, v) { this._attrs[k] = v; },
    closest(sel) {
      const m = /^\[([\w-]+)\]$/.exec(sel);
      if (!m) return null;
      return this._attrs[m[1]] !== undefined ? this : null;
    },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    appendChild() { },
    addEventListener() { }
  };
}

function makeDom(extraIds) {
  const nodes = new Map();
  for (const id of extraIds) nodes.set(id, node(id));
  const listeners = {};
  const document = {
    readyState: 'complete',
    body: node('body'),
    documentElement: node('html'),
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    getElementById(id) {
      if (!nodes.has(id)) nodes.set(id, node(id));
      return nodes.get(id);
    },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    createElement(tag) { return node(tag); }
  };
  return { document, nodes, listeners };
}

const bridge = {
  net() { }, consent() { }, request() { }, introSeen() { }, go() { }, startTracking() { }, stopTracking() { },
  switches() { return '{}'; },
  state() { return JSON.stringify({ ok: true, uid: 'uidChild', fam: '', code: '' }); },
  info() { return JSON.stringify({ model: 'x', battery: 50, android: '13', role: 'child' }); },
  perm() { return JSON.stringify({ granted: true }); },
  protection() { return JSON.stringify({ admin: false, hidden: false, owner: false }); },
  wizardSeen() { return true; },
  randomCode() { return 'ABCD1234'; },
  limitsLocal() { return JSON.stringify({ limitMin: 120, on: false }); },
  selfCheck() { return JSON.stringify({ bad: 0, items: [] }); },
  nsfwState() { return JSON.stringify({ ready: false, got: 0, on: false }); },
  zones() { return JSON.stringify({ items: [] }); },
  calls() { return '[]'; }
};

function sandboxFor(src, ids, filename) {
  const dom = makeDom(ids);
  const timers = [];
  const sandbox = {
    window: { Aman: bridge },
    document: dom.document,
    setTimeout(fn, ms) { timers.push({ fn, ms }); return timers.length; },
    clearTimeout(id) { if (timers[id - 1]) timers[id - 1].cancelled = true; },
    setInterval(fn, ms) { timers.push({ fn, ms, every: true }); return timers.length; },
    clearInterval(id) { if (timers[id - 1]) timers[id - 1].cancelled = true; },
    JSON, Math, String, Number, Array, Object, Date, parseInt, parseFloat, isNaN, console,
    ar(n) { return String(n); }
  };
  sandbox.window.window = sandbox.window;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename: filename });
  return { sandbox, dom };
}

// ---- the first screen, which is app.js ------------------------------------------------------
const appSrc = fs.readFileSync('app/assets/www/app.js', 'utf8');
const app = sandboxFor(appSrc, ['role-net-note'], 'app.js');
const roleNote = () => app.dom.nodes.get('role-net-note');
const fire = (sb, ev, payload) => sb.window.amanEvent(ev, JSON.stringify(payload));

ok(!roleNote().textContent && roleNote().style.display !== '', 'the first screen starts with no sign-in line', JSON.stringify({ t: roleNote().textContent, d: roleNote().style.display }));
fire(app.sandbox, 'net:signin', { ok: true, uid: 'uid123', fam: 'fABCD1234' });
ok(!roleNote().textContent && roleNote().style.display === 'none', 'a successful sign-in shows no line', JSON.stringify({ t: roleNote().textContent, d: roleNote().style.display }));
fire(app.sandbox, 'net:signin', { ok: false, error: 'signin' });
ok(roleNote().textContent === LINE, 'a failed sign-in shows the line on the first screen', roleNote().textContent);
ok(roleNote().style.display !== 'none', 'and the line is visible', roleNote().style.display);
fire(app.sandbox, 'net:signin', { ok: true, uid: 'uid123' });
ok(roleNote().textContent === '' && roleNote().style.display === 'none', 'the line goes away once sign-in works', JSON.stringify({ t: roleNote().textContent, d: roleNote().style.display }));

// ---- the wizard, which is its own inline script ---------------------------------------------
const html = fs.readFileSync('app/assets/www/19-wizard.html', 'utf8');
const m = html.match(/<script>\s*\(function \(\)[\s\S]*?\}\)\(\);\s*<\/script>/);
if (!m) { console.log('FAIL  could not find the wizard script in 19-wizard.html'); process.exit(1); }
const wiz = sandboxFor(m[0].replace(/^<script>/, '').replace(/<\/script>$/, ''), ['wz-net-note'], '19-wizard.html');
const wizNote = () => wiz.dom.nodes.get('wz-net-note');

ok(!wizNote().textContent && wizNote().style.display !== '', 'the wizard starts with no sign-in line', JSON.stringify({ t: wizNote().textContent, d: wizNote().style.display }));
fire(wiz.sandbox, 'net:signin', { ok: true, uid: 'uid123' });
ok(!wizNote().textContent && wizNote().style.display === 'none', 'the wizard shows no line when sign-in works', JSON.stringify({ t: wizNote().textContent, d: wizNote().style.display }));
fire(wiz.sandbox, 'net:signin', { ok: false, error: 'signin' });
ok(wizNote().textContent === LINE, 'the wizard says it when sign-in failed', wizNote().textContent);
ok(wizNote().style.display !== 'none', 'and the wizard line is visible', wizNote().style.display);
fire(wiz.sandbox, 'net:signin', { ok: true, uid: 'uid123' });
ok(wizNote().textContent === '' && wizNote().style.display === 'none', 'the wizard line clears when sign-in works', JSON.stringify({ t: wizNote().textContent, d: wizNote().style.display }));

// ---- the same rule on a page that has neither element ---------------------------------------
// net:signin must not throw where the line does not exist (every other screen in the app).
const other = sandboxFor(appSrc, [], 'app.js');
let threw = '';
try { fire(other.sandbox, 'net:signin', { ok: false, error: 'signin' }); } catch (e) { threw = String(e.message || e); }
ok(!threw, 'a page without the line does not throw on a failed sign-in', threw);

console.log('');
if (failures) { console.log(failures + ' check(s) failed'); process.exit(1); }
console.log('all checks passed');
