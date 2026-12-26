// The wizard must not leave a family code on the screen when no family was made.
//
// The reviewer's finding, one layer up from the ok-without-fam lie: the create button prints the
// generated code before the answer comes back, and the failure branch only rewrote the status
// line. So a parent whose create failed saw the biggest thing on the screen - a code - with
// «الكود اللي الجاي ده هتديه للتانية» above it and «ماحصلش، جرب تاني.» underneath. He would read
// the code out to his family and nothing would ever join it.
//
// This runs the page's own inline script (the real one out of 19-wizard.html, not a copy) in a
// sandbox with a fake bridge, taps the create control, then feeds the answers the bridge can give:
// ok with no family, and ok with one. The code may only be on screen in the second case.
//
//   node tests/web/wizard-code.mjs
import fs from 'fs';
import vm from 'vm';

const html = fs.readFileSync('app/assets/www/19-wizard.html', 'utf8');
const m = html.match(/<script>\s*\(function \(\)[\s\S]*?\}\)\(\);\s*<\/script>/);
if (!m) { console.log('FAIL  could not find the wizard script in 19-wizard.html'); process.exit(1); }
const src = m[0].replace(/^<script>/, '').replace(/<\/script>$/, '');

let failures = 0;
function ok(cond, what, detail) {
  if (cond) console.log('PASS  ' + what);
  else { failures++; console.log('FAIL  ' + what + (detail ? '  — ' + detail : '')); }
}

// ---- a document made of the nodes the page asks for -----------------------------------------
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
      const mm = /^\[([\w-]+)\]$/.exec(sel);
      if (!mm) return null;
      return this._attrs[mm[1]] !== undefined ? this : null;
    },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    appendChild() { },
    addEventListener() { }
  };
}
const nodes = new Map();
const document = {
  readyState: 'complete',
  body: node('body'),
  documentElement: node('html'),
  _click: null,
  addEventListener(type, fn) { if (type === 'click') this._click = fn; },
  getElementById(id) {
    if (!nodes.has(id)) nodes.set(id, node(id));
    return nodes.get(id);
  },
  querySelector() { return null; },
  querySelectorAll() { return []; },
  createElement(tag) { return node(tag); }
};

const calls = [];
const window = {
  Aman: {
    net(action, arg) { calls.push('net:' + action + ':' + (arg || '')); },
    randomCode(n) { return 'ABCD2345'.slice(0, n); },
    setRole(r) { calls.push('setRole:' + r); },
    go() { }, wizardDone() { }, request() { }, startTracking() { }, openSetting() { },
    selfCheck() { return '{"items":[]}'; }
  }
};
window.window = window;

const sandbox = {
  window,
  document,
  JSON,
  Math,
  console,
  setTimeout,
  ar(n) { return String(n); }
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(src, sandbox, { filename: '19-wizard.html' });

if (!document._click) { console.log('FAIL  the wizard registered no click handler'); process.exit(1); }

function tapCreate() {
  const target = node('create');
  target._attrs['data-wz-create'] = '';
  document._click({ target: target, preventDefault() { } });
}

const status = () => nodes.get('wz-fam-status').textContent;
const codeBox = () => nodes.get('wz-code');
const codeVal = () => nodes.get('wz-code-val');

// ---- 1. the code is printed while the answer is still coming --------------------------------
tapCreate();
ok(status() === 'بنعمل العيلة…', 'the screen says it is working while the answer is on its way', status());
ok(codeBox().style.display === 'block', 'the code is shown while the answer is on its way', codeBox().style.display);
ok(codeVal().textContent === 'ABCD2345', 'the code printed is the one that was asked for', codeVal().textContent);
ok(calls.some(c => /^net:create:/.test(c) && /ABCD2345/.test(c)), 'the create was sent with that code', calls.join(' '));

// ---- 2. ok with no family: no family, so no code --------------------------------------------
window.amanEvent('net:create', '{"ok":true}');
ok(status() === 'ماحصلش، جرب تاني.', 'ok without a family reads as a failure', status());
ok(codeBox().style.display === 'none', 'the code is NOT on screen after a failed create', codeBox().style.display);
ok(codeVal().textContent === '—', 'the code itself is cleared', codeVal().textContent);

// ---- 3. the same answer with an error: still no code ----------------------------------------
tapCreate();
window.amanEvent('net:create', '{"ok":false,"error":"createFamilyNoId"}');
ok(codeBox().style.display === 'none', 'a refused create also leaves no code on screen', codeBox().style.display);

// ---- 4. ok with a family: the code belongs to something, so it stays ------------------------
tapCreate();
window.amanEvent('net:create', '{"ok":true,"fam":"fABCD2345"}');
ok(codeBox().style.display === 'block', 'a real family keeps its code on screen', codeBox().style.display);
ok(codeVal().textContent === 'ABCD2345', 'and it is the code that was sent', codeVal().textContent);
ok(/العيلة اتعملت/.test(status()), 'and the screen says the family was made', status());

console.log('');
if (failures) { console.log(failures + ' check(s) failed'); process.exit(1); }
console.log('all checks passed');
