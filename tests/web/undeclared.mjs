// Every identifier the web layer calls has to exist.
//
// 1.2.1: app.js called waitForApproval() and stopWaiting() and neither was ever written. The
// child's phone threw the moment it joined the family, so the approval a parent gave was never
// noticed and pairing looked broken from both sides. A parse finds that class of bug in a
// second, on every page, without a phone.
//
// This checks app.js against itself, and every inline page script against its own declarations
// plus what app.js exposes on window. `--self-test` proves the check can fail: it plants a call
// to a function that does not exist and requires the gate to catch it.
//
//   node tests/web/undeclared.mjs [--self-test]
import fs from 'fs';
import path from 'path';

const G = process.env.NPM_GLOBAL_ROOT || '/usr/lib/node_modules';
// espree is installed by the build job (npm install --no-save cheerio@1 espree@11); on the
// build box it lives in the global root
const espree = await import('espree').catch(async () => {
  const { createRequire } = await import('module');
  const req = createRequire(import.meta.url);
  return req(G + '/eslint/node_modules/espree/dist/espree.cjs');
});

const WWW = 'app/assets/www';
const BUILTIN = new Set([
  'JSON', 'Math', 'String', 'Number', 'Array', 'Object', 'Date', 'parseInt', 'parseFloat', 'isNaN',
  'setTimeout', 'setInterval', 'clearInterval', 'clearTimeout', 'encodeURIComponent',
  'decodeURIComponent', 'RegExp', 'Error', 'Boolean', 'Function', 'Intl', 'console', 'alert',
  'fetch', 'Promise', 'Map', 'Set', 'encodeURI', 'decodeURI', 'escape', 'unescape'
]);

function parse(src) {
  return espree.parse(src, { ecmaVersion: 5, loc: true });
}

/** Every name a script declares, assigns, or hangs off window. */
function declaredIn(src) {
  const declared = new Set();
  (function walk(n) {
    if (!n || typeof n !== 'object') return;
    if ((n.type === 'FunctionDeclaration' || n.type === 'FunctionExpression') && n.id) declared.add(n.id.name);
    if (n.type === 'VariableDeclarator' && n.id && n.id.type === 'Identifier') declared.add(n.id.name);
    if (n.type === 'AssignmentExpression') {
      if (n.left && n.left.type === 'Identifier') declared.add(n.left.name);
      // window.amanEvent = … exposes a name to every page
      if (n.left && n.left.type === 'MemberExpression' && n.left.object && n.left.object.name === 'window' &&
          n.left.property && n.left.property.type === 'Identifier') declared.add(n.left.property.name);
    }
    if (n.type === 'FunctionDeclaration' && n.id) declared.add(n.id.name);
    for (const k in n) {
      const v = n[k];
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object' && v.type) walk(v);
    }
  })(parse(src));
  return declared;
}

/** Every bare-name call, with the line it sits on. */
function callsIn(src) {
  const called = new Map();
  (function walk(n) {
    if (!n || typeof n !== 'object') return;
    if (n.type === 'CallExpression' && n.callee.type === 'Identifier' && !called.has(n.callee.name)) {
      called.set(n.callee.name, n.loc.start.line);
    }
    for (const k in n) {
      const v = n[k];
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object' && v.type) walk(v);
    }
  })(parse(src));
  return called;
}

const problems = [];
function check(label, src, known) {
  for (const [name, line] of callsIn(src)) {
    if (known.has(name) || BUILTIN.has(name)) continue;
    problems.push(`${label}:${line} calls ${name}() and never declares it`);
  }
}

// app.js: one file, one scope
const appJs = fs.readFileSync(path.join(WWW, 'app.js'), 'utf8');
const appDeclared = declaredIn(appJs);
check('app.js', appJs, appDeclared);

// every page's inline scripts: their own declarations, plus anything app.js puts on window
const pages = fs.readdirSync(WWW).filter(f => f.endsWith('.html')).sort();
let scripts = 0;
for (const page of pages) {
  const raw = fs.readFileSync(path.join(WWW, page), 'utf8');
  const inline = [...raw.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n');
  if (!inline.trim()) continue;
  scripts++;
  check(page, inline, new Set([...declaredIn(inline), ...appDeclared]));
}

// The gate has to be able to fail. Plant a call that cannot resolve and require it to be caught.
if (process.argv.includes('--self-test')) {
  const before = problems.length;
  check('self-test', 'zzzTotallyMissing();', appDeclared);
  if (problems.length === before) {
    console.log('FAIL  the gate did not catch a planted missing call');
    process.exit(1);
  }
  problems.length = before;
  console.log('PASS  the gate catches a planted missing call');
}

for (const p of problems) console.log('FAIL  ' + p);
console.log(problems.length
  ? `undeclared: ${problems.length} call(s) in app.js + ${scripts} page script(s)`
  : `undeclared: none in app.js + ${scripts} page script(s)`);
process.exit(problems.length ? 1 : 0);
