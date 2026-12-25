// Every identifier the web layer calls has to exist.
//
// 1.2.1: app.js called waitForApproval() and stopWaiting() and neither was ever written. The
// child's phone threw the moment it joined the family, so the approval a parent gave was never
// noticed and pairing looked broken from both sides. A parse finds that class of bug in a
// second, on every page, without a phone.
//
//   node tests/web/undeclared.mjs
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
  'decodeURIComponent', 'RegExp', 'Error', 'Boolean', 'Function', 'Intl', 'console'
]);

function declaredAndCalled(src) {
  const ast = espree.parse(src, { ecmaVersion: 5, loc: true });
  const declared = new Set(), called = new Map();
  (function walk(n) {
    if (!n || typeof n !== 'object') return;
    if ((n.type === 'FunctionDeclaration' || n.type === 'FunctionExpression') && n.id) declared.add(n.id.name);
    if (n.type === 'VariableDeclarator' && n.id && n.id.type === 'Identifier') declared.add(n.id.name);
    if (n.type === 'AssignmentExpression' && n.left && n.left.type === 'Identifier' && n.operator === '=') declared.add(n.left.name);
    if (n.type === 'CallExpression' && n.callee.type === 'Identifier' && !called.has(n.callee.name)) {
      called.set(n.callee.name, n.loc.start.line);
    }
    for (const k in n) {
      const v = n[k];
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object' && v.type) walk(v);
    }
  })(ast);
  return [...called.entries()].filter(([k]) => !declared.has(k) && !BUILTIN.has(k));
}

let bad = 0, checked = 0;

// app.js is one file with one scope: a call it never declares is a call that throws at runtime
const js = fs.readFileSync(path.join(WWW, 'app.js'), 'utf8');
checked++;
for (const [name, line] of declaredAndCalled(js)) {
  bad++;
  console.log(`FAIL app.js:${line} calls ${name}() and never declares it`);
}

// a page's own inline script is its own scope; a call it makes has to be declared there or be
// something the app exposes on window (the browser's own globals are not modelled, so only
// names that look like this app's own helpers are reported)
const pages = fs.readdirSync(WWW).filter(f => f.endsWith('.html')).sort();
for (const p of pages) {
  const raw = fs.readFileSync(path.join(WWW, p), 'utf8');
  const inline = [...raw.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n');
  if (!inline.trim()) continue;
  checked++;
  for (const [name, line] of declaredAndCalled(inline)) {
    if (!/^(wait|stop|paint|show|prep|finish|refresh)/.test(name)) continue;
    bad++;
    console.log(`FAIL ${p}:${line} calls ${name}() and never declares it`);
  }
}

console.log(bad ? `undeclared: ${bad} call(s) in ${checked} file(s)` : `undeclared: none in ${checked} file(s)`);
process.exit(bad ? 1 : 0);
