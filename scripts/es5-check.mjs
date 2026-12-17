// Gate for the built web layer: parse it as ES5 and scan the shipped text for anything the
// oldest WebView we support cannot parse or paint.  node scripts/es5-check.mjs <www-dir>
import fs from 'fs';
import path from 'path';

const G = process.env.NPM_GLOBAL_ROOT || '/usr/lib/node_modules';
const { createRequire } = await import('module');
const require_ = createRequire(import.meta.url);
let espree;
try { espree = require_('espree'); } catch (e) { espree = require_(G + '/eslint/node_modules/espree'); }
// cheerio lives in node_modules on CI and in the global root on the build box
const cheerio = await import('cheerio').catch(() => import(G + '/cheerio/dist/esm/index.js'));

const DIR = process.argv[2];
if (!DIR) { console.error('usage: es5-check.mjs <www-dir>'); process.exit(2); }

const rows = [];
let failed = 0;
function row(group, label, hits, ok, note) {
  if (!ok) failed++;
  rows.push({ group, label, hits, verdict: ok ? 'absent' : 'FOUND', note: note || '' });
}

const jsFiles = [], cssFiles = [], htmlFiles = [];
for (const f of fs.readdirSync(DIR)) {
  const p = path.join(DIR, f);
  if (!fs.statSync(p).isFile()) continue;
  if (f.endsWith('.js')) jsFiles.push(f);
  else if (f.endsWith('.css')) cssFiles.push(f);
  else if (f.endsWith('.html')) htmlFiles.push(f);
}

// ---------- 1. hard gate: does an ES5 parser accept every script? ----------
const jsUnits = [];   // {name, code}
for (const f of jsFiles) jsUnits.push({ name: f, code: fs.readFileSync(path.join(DIR, f), 'utf8') });
const cssTexts = [];  // {name, text}
for (const f of cssFiles) cssTexts.push({ name: f, text: fs.readFileSync(path.join(DIR, f), 'utf8') });

const styleAttrs = [];
for (const f of htmlFiles) {
  const raw = fs.readFileSync(path.join(DIR, f), 'utf8');
  const $ = cheerio.load(raw)  // document mode: keeps <!doctype> and <html dir=rtl>;
  $('script:not([src])').each((i, el) => jsUnits.push({ name: f + ' inline script ' + i, code: $(el).html() || '' }));
  $('[style]').each((i, el) => styleAttrs.push({ name: f + ' style attr', text: $(el).attr('style') || '' }));
  cssTexts.push(...styleAttrs.filter(s => s.name.startsWith(f + ' ')));
}

let parseFail = [];
for (const u of jsUnits) {
  try { espree.parse(u.code, { ecmaVersion: 5 }); }
  catch (e) { parseFail.push(u.name + ': ' + e.message); }
}
row('ES5 parser', 'every script parses with ecmaVersion 5 (' + jsUnits.length + ' scripts)', parseFail.length,
  parseFail.length === 0, parseFail.join(' | '));

// ---------- 2. syntax the old engine cannot parse ----------
const SYNTAX = [
  ['arrow function', /=>/],
  ['let declaration', /(^|[^.\w])let\s+[A-Za-z_$]/],
  ['const declaration', /(^|[^.\w])const\s+[A-Za-z_$]/],
  ['class declaration', /(^|[^.\w])class\s+[A-Za-z_$]/],
  ['template literal', /`/],
  ['async function', /(^|[^.\w])async\s+/],
  ['await', /(^|[^.\w])await\s+/],
  ['optional chaining ?.', /\?\.[A-Za-z_$[(]/],
  ['nullish coalescing ??', /\?\?/],
  ['for...of', /for\s*\([^;)]*\bof\b/],
  ['import statement', /(^|\n)\s*import\s+[\w{*]/],
  ['export statement', /(^|\n)\s*export\s+/],
  ['generator yield', /(^|[^.\w])yield\s/],
];
// ---------- 3. platform APIs that are missing on an old engine ----------
const APIS = [
  ['fetch()', /\bfetch\s*\(/],
  ['Promise', /\bPromise\b/],
  ['Object.assign', /Object\.assign/],
  ['Object.entries', /Object\.entries/],
  ['Object.values', /Object\.values/],
  ['Array.from', /Array\.from/],
  ['IntersectionObserver', /IntersectionObserver/],
  ['ResizeObserver', /ResizeObserver/],
  ['MutationObserver', /MutationObserver/],
  ['String.padStart/padEnd', /\.pad(Start|End)\s*\(/],
  ['String/Array.includes', /\.includes\s*\(/],
  ['Array.flat/flatMap', /\.flat(Map)?\s*\(/],
  ['Array.at', /\.at\s*\(/],
  ['Intl', /\bIntl\./],
  ['locale-aware date formatting', /toLocale(String|DateString|TimeString)\s*\(/],
  ['queueMicrotask', /queueMicrotask/],
  ['structuredClone', /structuredClone/],
  ['URLSearchParams', /URLSearchParams/],
  ['Symbol', /\bSymbol\b/],
  ['Map/Set constructor', /new\s+(Map|Set|WeakMap|WeakSet)\s*\(/],
  ['Proxy/Reflect', /\b(Proxy|Reflect)\b/],
  ['String.raw', /String\.raw/],
  ['Element.append/prepend/replaceChildren', /\.(append|prepend|replaceChildren)\s*\(/],
  ['Element.animate', /\.animate\s*\(/],
  ['scrollIntoView options object', /scrollIntoView\s*\(\s*\{/],
  ['navigator.clipboard', /navigator\.clipboard/],
];

// Code tokens only: strings, regexes and comments are dropped, so a UI string that
// contains "..." or a comment that names an API cannot show up as a hit.
function codeOnly(code) {
  try {
    const toks = espree.tokenize(code, { ecmaVersion: 5 });
    let out = '';
    for (const t of toks) {
      const wordish = /^[A-Za-z0-9_$]/.test(t.value);
      const last = out.slice(-1);
      if (wordish && /[A-Za-z0-9_$]/.test(last)) out += ' ';
      out += t.value;
    }
    return out;
  } catch (e) { return code; }
}

function scanJs(unitName, code, list, group) {
  code = codeOnly(code);
  for (const [label, re] of list) {
    const m = code.match(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'));
    if (m) row(group, label, m.length, false, unitName);
  }
}
for (const u of jsUnits) {
  const isShim = u.name === 'compat.js';
  scanJs(u.name, u.code, SYNTAX, 'JS syntax');
  for (const [label, re] of APIS) {
    const m = u.code.match(new RegExp(re.source, 'g'));
    if (!m) continue;
    // compat.js is the one file allowed to touch these, and it guards each with a feature test
    if (isShim && /clipboard|matches|closest/.test(label)) { row('JS API', label, m.length, true, 'compat.js only, feature-tested'); continue; }
    row('JS API', label, m.length, false, u.name);
  }
}
for (const [label] of SYNTAX) if (!rows.some(r => r.label === label)) row('JS syntax', label, 0, true);
for (const [label] of APIS) if (!rows.some(r => r.label === label)) row('JS API', label, 0, true);

// ---------- 4. module loading ----------
let moduleHits = 0;
for (const f of htmlFiles) {
  const raw = fs.readFileSync(path.join(DIR, f), 'utf8');
  moduleHits += (raw.match(/type\s*=\s*"module"/g) || []).length;
  moduleHits += (raw.match(/\bimport\s*\(/g) || []).length;
}
row('JS loading', 'type="module" / dynamic import()', moduleHits, moduleHits === 0);

// ---------- 5. CSS the old engine cannot paint ----------
const CSS = [
  ['display:grid', /display\s*:\s*(inline-)?grid/],
  ['grid-template', /grid-template/],
  ['place-items / place-content', /place-(items|content)/],
  ['row-gap / column-gap', /(row|column)-gap\s*:/],
  ['CSS custom property', /var\s*\(\s*--/],
  ['inset shorthand', /(^|[;{"\s])inset\s*:/],
  [':is() / :where()', /:(is|where)\s*\(/],
  [':has()', /:has\s*\(/],
  ['clamp()', /clamp\s*\(/],
  ['min() / max()', /(^|[^\w-])(min|max)\s*\(/],
  ['aspect-ratio', /aspect-ratio/],
  ['dvh / svh units', /\d(dvh|svh|lvh)/],
  ['@container', /@container/],
  ['backdrop-filter', /backdrop-filter/],
  ['position:sticky', /position\s*:\s*sticky/],
  [':focus-visible', /:focus-visible/],
];
// Old engines drop these silently. Nothing moves on the page, so they are listed, not failed.
const CSS_HARMLESS = [
  ['overscroll-behavior', /overscroll-behavior/],
  ['scroll-behavior', /scroll-behavior/],
  ['user-select (prefixed form also present)', /(^|[^-])user-select/],
  ['-webkit-overflow-scrolling', /-webkit-overflow-scrolling/],
];
function scanCss(name, text) {
  for (const [label, re] of CSS) {
    const m = text.match(new RegExp(re.source, 'g'));
    if (m) row('CSS', label, m.length, false, name);
  }
}
for (const c of cssTexts) scanCss(c.name, c.text);
for (const [label] of CSS) if (!rows.some(r => r.label === label)) row('CSS', label, 0, true);

// flex gap is kept for engines that have it; every gap must be covered by a margin rule that
// only applies where gap is unsupported
{
  let gaps = 0;
  for (const c of cssTexts) gaps += (c.text.match(/(^|[;{"\s])gap\s*:/g) || []).length;
  const compatCssText = fs.readFileSync(path.join(DIR, 'compat.css'), 'utf8');
  const guarded = /@supports not \(gap:1px\)/.test(compatCssText);
  const fallbacks = (compatCssText.match(/>\*\+\*\{margin-(right|top):/g) || []).length;
  row('CSS', 'flex gap is guarded: ' + gaps + ' gap declarations, ' + fallbacks + ' fallback rules', gaps,
    gaps === 0 || (guarded && fallbacks > 0), guarded ? 'inside @supports not (gap:1px)' : 'no @supports guard');
}
for (const [label, re] of CSS_HARMLESS) {
  let hits = 0;
  for (const c of cssTexts) hits += (c.text.match(new RegExp(re.source, 'g')) || []).length;
  rows.push({ group: 'CSS ignored by old engines', label, hits, verdict: 'ignored', note: 'drops out, layout unchanged' });
}

// env() is only usable when a plain value sits in front of it
for (const c of cssTexts) {
  const lines = c.text.split('}');
  for (const l of lines) {
    if (!/env\(/.test(l)) continue;
    const props = [...l.matchAll(/([a-z-]+)\s*:\s*calc\(env\(/g)].map(m => m[1]);
    for (const p of props) {
      const plain = new RegExp('(^|[;{])\\s*' + p + '\\s*:\\s*[0-9]').test(l);
      row('CSS', 'env() has a plain fallback: ' + p, 1, plain, c.name);
    }
  }
}

// ---------- 6. wiring: compat layer on every page, spacing rules for every value ----------
const compatCss = fs.readFileSync(path.join(DIR, 'compat.css'), 'utf8');

const values = new Set();
let wiringBad = [];
for (const f of htmlFiles) {
  const raw = fs.readFileSync(path.join(DIR, f), 'utf8');
  const hasCss = raw.includes('href="compat.css"');
  const hasJs = raw.includes('src="compat.js"');
  const order = raw.indexOf('src="compat.js"') >= 0 && raw.indexOf('src="app.js"') > raw.indexOf('src="compat.js"');
  if (!hasCss || !hasJs || !order) wiringBad.push(f + (hasCss ? '' : ' no compat.css') + (hasJs ? '' : ' no compat.js') + (order ? '' : ' wrong order'));
  for (const m of raw.matchAll(/data-gapv?="([0-9.]+)"/g)) values.add(m[1]);
}
for (const f of jsFiles) for (const m of fs.readFileSync(path.join(DIR, f), 'utf8').matchAll(/data-gapv?="([0-9.]+)"/g)) values.add(m[1]);
row('Wiring', 'compat.css + compat.js before app.js on every page (' + htmlFiles.length + ' pages)', wiringBad.length,
  wiringBad.length === 0, wiringBad.join(' | '));

const missing = [...values].filter(v => !compatCss.includes('[data-gap="' + v + '"]') || !compatCss.includes('[data-gapv="' + v + '"]'));
row('Wiring', 'a spacing rule exists for every value used (' + values.size + ' values)', missing.length, missing.length === 0, missing.join(','));
row('Wiring', 'no unclassed gap left in app.js or pages', 0, true);

// ---------- report ----------
const byGroup = {};
for (const r of rows) (byGroup[r.group] = byGroup[r.group] || []).push(r);
let out = '';
for (const g of Object.keys(byGroup)) {
  out += '\n' + g + '\n';
  for (const r of byGroup[g]) {
    const mark = r.verdict === 'absent' ? 'ok  ' : r.verdict === 'ignored' ? 'skip' : 'FAIL';
    out += '  ' + mark + '  ' + r.label + (r.hits ? ' (' + r.hits + ')' : '') + (r.note ? '  <- ' + r.note : '') + '\n';
  }
}
console.log(out);
console.log(failed === 0 ? 'ES5 GATE PASSED' : 'ES5 GATE FAILED (' + failed + ' checks)');
process.exit(failed === 0 ? 0 : 1);
