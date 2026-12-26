// Inventory of every control in the pages, and whether the page script actually handles it.
//   node scripts/controls.mjs [--md docs/controls.md]
// The point is to catch a button that looks live and is not: the page paints it, the user taps,
// nothing happens, and no test ever noticed.
import fs from 'fs';
import path from 'path';

const G = process.env.NPM_GLOBAL_ROOT || '/usr/lib/node_modules';
// cheerio lives in node_modules on CI and in the global root on the build box
const cheerio = await import('cheerio').catch(() => import(G + '/cheerio/dist/esm/index.js'));

const WWW = 'app/assets/www';
const pages = fs.readdirSync(WWW).filter(f => f.endsWith('.html')).sort();
const js = fs.readFileSync(path.join(WWW, 'app.js'), 'utf8');

// attributes the delegated click handler looks for. Every page script counts: the map has its
// own (map.js) and its controls are as real as the rest, so a check that only reads app.js
// reports them as dead buttons.
const wired = new Set([...js.matchAll(/closest\('\[([a-z-]+)\]'\)/g)].map(m => m[1]));
for (const f of fs.readdirSync(WWW).filter(n => n.endsWith('.js'))) {
  if (f === 'app.js') continue;
  const src = fs.readFileSync(path.join(WWW, f), 'utf8');
  for (const m of src.matchAll(/closest\('\[([a-z-]+)\]'\)/g)) wired.add(m[1]);
}
// things handled another way: by id in app.js, or a plain link/input
// attributes the page script only paints into (querySelectorAll('[data-x]')), not controls
const displayOnly = new Set([...js.matchAll(/querySelectorAll\('\[([a-z-]+)\]'\)/g)].map(m => m[1]));
const idsInJs = new Set([...js.matchAll(/getElementById\('([\w-]+)'\)/g)].map(m => m[1]));
const inlineScripts = {};
for (const p of pages) {
  const raw = fs.readFileSync(path.join(WWW, p), 'utf8');
  const $ = cheerio.load(raw);
  const inline = $('script:not([src])').map((i, el) => $(el).html() || '').get().join('\n');
  inlineScripts[p] = inline;
  for (const m of inline.matchAll(/closest\('\[([a-z-]+)\]'\)/g)) wired.add(m[1]);
}

const rows = [];
const dead = [];
for (const p of pages) {
  const $ = cheerio.load(fs.readFileSync(path.join(WWW, p), 'utf8'));
  $('body *').each((i, el) => {
    const $el = $(el);
    const attrs = Object.keys(el.attribs || {});
    const dataAttrs = attrs.filter(a => a.startsWith('data-'));
    const tag = el.tagName;
    const style = $el.attr('style') || '';
    const clickable = /cursor:\s*pointer/.test(style) || tag === 'button' || tag === 'input' ||
      $el.attr('role') === 'button' || tag === 'a';
    if (!dataAttrs.length && !clickable) return;
    // the label a person reads: the element's own short text
    const label = ($el.text() || '').replace(/\s+/g, ' ').trim().slice(0, 46);
    // the handler walks up with closest(), so an element inside a wired one is wired too
    const wiredAttrs = dataAttrs.filter(a => wired.has(a));
    let ancWired = '';
    for (let n = $el.parent(); n.length; n = n.parent()) {
      const own = Object.keys(n[0].attribs || {}).filter(a => a.startsWith('data-') && wired.has(a));
      if (own.length) { ancWired = own.map(a => '[' + a + ']').join(','); break; }
      if (n[0].attribs && n[0].attribs.id && idsInJs.has(n[0].attribs.id)) { ancWired = '#' + n[0].attribs.id; break; }
    }
    const idWired = ($el.attr('id') && idsInJs.has($el.attr('id'))) || ancWired;
    const inlineWired = dataAttrs.some(a => inlineScripts[p].includes(a)) || (el.attribs.id && inlineScripts[p].includes(el.attribs.id));
    const onlyDisplay = dataAttrs.length > 0 && dataAttrs.every(a => displayOnly.has(a));
    const ok = onlyDisplay || wiredAttrs.length > 0 || idWired || inlineWired || tag === 'a' || (tag === 'input' && el.attribs.type !== 'button');
    const rec = {
      page: p, tag, id: $el.attr('id') || '', data: dataAttrs.join(' '),
      value: wiredAttrs.length ? ($el.attr(wiredAttrs[0]) || '') : '',
      label, ok, wiredBy: wiredAttrs.length ? wiredAttrs.map(a => '[' + a + ']').join(',') : idWired ? (ancWired || '#' + $el.attr('id')) : inlineWired ? 'page script' : '',
    };
    if (onlyDisplay) rec.wiredBy = 'data only (painted)';
    rows.push(rec);
    if (!ok) dead.push(rec);
  });
}

const md = [];
md.push('# كل زر في التطبيق: فين، بيعمل إيه، ومتوصّل ولا لأ');
md.push('');
md.push('مولّد من الصفحات نفسها (`node scripts/controls.mjs`)، مش من التوثيق.');
md.push('');
md.push('## أزرار متوصّلة');
md.push('');
md.push('| الشاشة | العنصر | النص | متوصّل بـ |');
md.push('|---|---|---|---|');
for (const r of rows.filter(r => r.ok)) {
  md.push(`| ${r.page} | ${r.tag}${r.id ? '#' + r.id : ''} | ${r.label.replace(/\|/g, '/')} | ${r.wiredBy} |`);
}
md.push('');
md.push('## عناصر شكلها زرار ومش متوصّلة');
md.push('');
if (!dead.length) md.push('مفيش.');
else {
  md.push('| الشاشة | العنصر | النص | البيانات |');
  md.push('|---|---|---|---|');
  for (const r of dead) md.push(`| ${r.page} | ${r.tag}${r.id ? '#' + r.id : ''} | ${r.label.replace(/\|/g, '/')} | ${r.data} |`);
}
// machine-readable list for the device suite: one entry per control, with a selector
const json = rows.filter(r => r.ok && !/data only/.test(r.wiredBy)).map(r => {
  const attr = r.data.split(' ').find(a => wired.has(a)) || '';
  return { page: r.page, tag: r.tag, id: r.id, attr, value: r.value || '', label: r.label, wiredBy: r.wiredBy };
});
fs.writeFileSync('tests/device/controls.json', JSON.stringify(json, null, 1));
const out = md.join('\n') + '\n';
const arg = process.argv.indexOf('--md');
if (arg > 0) { fs.writeFileSync(process.argv[arg + 1], out); console.log('wrote ' + process.argv[arg + 1]); }
console.log(`controls: ${rows.length} total, ${rows.filter(r => r.ok).length} wired, ${dead.length} look live and are not`);
for (const d of dead.slice(0, 15)) console.log('  DEAD ' + d.page + ' ' + d.tag + ' "' + d.label + '" [' + d.data + ']');
