// Rewrites the web layer into something the oldest Android WebView we support can parse and paint.
// Source (app/assets/www) stays as designed; the built copy is what ships.
//   node scripts/es5ify.mjs <src-www> <out-www>
import fs from 'fs';
import path from 'path';

const G = process.env.NPM_GLOBAL_ROOT || '/usr/lib/node_modules';
// cheerio lives in node_modules on CI and in the global root on the build box
const cheerio = await import('cheerio').catch(() => import(G + '/cheerio/dist/esm/index.js'));

const SRC = process.argv[2];
const OUT = process.argv[3];
if (!SRC || !OUT) { console.error('usage: es5ify.mjs <src> <out>'); process.exit(2); }

const report = { vars: {}, grid: 0, gap: {}, inset: 0, gapSkipped: [], warnings: [], gapValues: {} };

// ---------- custom properties ----------
const cssFiles = fs.readdirSync(SRC).filter(f => f.endsWith('.css'));
const vars = {};
for (const f of cssFiles) {
  const t = fs.readFileSync(path.join(SRC, f), 'utf8');
  const m = t.match(/:root\s*\{([^}]*)\}/);
  if (m) for (const d of m[1].split(';')) {
    const mm = d.match(/^\s*(--[\w-]+)\s*:\s*(.+?)\s*$/);
    if (mm) vars[mm[1]] = mm[2];
  }
}

function resolveVars(s, where) {
  return s.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*(?:\([^()]*\))?[^()]*))?\)/g, (all, name, fb) => {
    if (vars[name] !== undefined) { report.vars[name] = (report.vars[name] || 0) + 1; return vars[name]; }
    if (fb !== undefined) return fb.trim();
    report.warnings.push('unknown custom property ' + name + ' in ' + where);
    return 'inherit';
  });
}

const RE_GAP = /(^|[;{\s])gap\s*:\s*([0-9.]+)(px|rem)\s*(?=;|$|\})/g;
const RE_INSET = /(^|[;{\s])inset\s*:\s*([^;}]+)/g;

function expandInset(all, lead, val) {
  const parts = val.trim().split(/\s+/);
  let t = 0, r = 0, b = 0, l = 0;
  if (parts.length === 1) { t = r = b = l = parts[0]; }
  else if (parts.length === 2) { t = b = parts[0]; r = l = parts[1]; }
  else if (parts.length === 3) { t = parts[0]; r = l = parts[1]; b = parts[2]; }
  else { t = parts[0]; r = parts[1]; b = parts[2]; l = parts[3]; }
  report.inset++;
  return lead + 'top:' + t + ';right:' + r + ';bottom:' + b + ';left:' + l;
}

// Rewrite one declaration block. Returns { text, gapPx, column }.
function fixBlock(text, where) {
  let out = resolveVars(text, where);

  if (/display\s*:\s*(inline-)?grid/.test(out)) {
    out = out.replace(/display\s*:\s*(inline-)?grid/g, (a, inline) => 'display:' + (inline ? 'inline-flex' : 'flex'));
    out = out.replace(/place-items\s*:\s*([^;}]+)/g, (a, v) => {
      const parts = v.trim().split(/\s+/);
      const al = parts[0] || 'center';
      const ju = parts[1] || parts[0] || 'center';
      if (al !== 'center' || ju !== 'center') report.warnings.push('place-items ' + v.trim() + ' in ' + where);
      return 'align-items:' + al + ';justify-content:' + ju;
    });
    report.grid++;
  } else if (/place-items\s*:/.test(out)) {
    // display comes from elsewhere (e.g. a display:none box JS switches on later)
    out = out.replace(/place-items\s*:\s*([^;}]+)/g, (a, v) => {
      const parts = v.trim().split(/\s+/);
      return 'align-items:' + (parts[0] || 'center') + ';justify-content:' + (parts[1] || parts[0] || 'center');
    });
    report.warnings.push('place-items with no grid here: ' + where);
  }

  out = out.replace(RE_INSET, expandInset);

  let gapPx = null;
  const gm = out.match(RE_GAP);
  if (gm) {
    const last = gm[gm.length - 1];
    const mm = last.match(/gap\s*:\s*([0-9.]+)(px|rem)/);
    if (mm) gapPx = mm[2] === 'px' ? parseFloat(mm[1]) : parseFloat(mm[1]) * 16;
  }

  const column = /flex-direction\s*:\s*column/.test(out);
  return { text: out, gapPx, column };
}

// ---------- CSS files ----------
const gapRules = [];   // sibling rules for classes
const cssOut = {};
for (const f of cssFiles) {
  let t = fs.readFileSync(path.join(SRC, f), 'utf8');
  t = t.replace(/([^{}]+)\{([^{}]*)\}/g, (all, sel, decls) => {
    const r = fixBlock(decls, f + ' ' + sel.trim().slice(0, 40));
    let block = sel + '{' + r.text + '}';
    if (r.gapPx !== null) {
      const s = sel.trim();
      if (/^(from|to|[0-9.]+%)$/.test(s) || s.startsWith('@')) {
        report.gapSkipped.push(f + ' ' + s);
      } else {
        // the app runs in RTL: a flex row starts at the right, so the space between
        // two items belongs on the right edge of the later one
        const prop = r.column ? 'margin-top' : 'margin-right';
        gapRules.push(s + '>*+*{' + prop + ':' + r.gapPx + 'px}');
        report.gap[f] = (report.gap[f] || 0) + 1;
      }
    }
    return block;
  });

  // env() has no fallback on an old engine: give each of those declarations a plain value first
  if (f === 'app-shell.css') {
    t = t.replace(/\.screen\{padding-top:calc\(env\(safe-area-inset-top,0px\) \+ 10px\)\}/,
      '.screen{padding-top:10px;padding-top:calc(env(safe-area-inset-top,0px) + 10px)}');
    t = t.replace(/margin-bottom:calc\(78px \+ env\(safe-area-inset-bottom,0px\)\)/,
      'margin-bottom:78px;margin-bottom:calc(78px + env(safe-area-inset-bottom,0px))');
    t = t.replace(/padding-bottom:calc\(14px \+ env\(safe-area-inset-bottom,0px\)\)/,
      'padding-bottom:14px;padding-bottom:calc(14px + env(safe-area-inset-bottom,0px))');
    t = t.replace(/height:calc\(82px \+ env\(safe-area-inset-bottom,0px\)\)/,
      'height:82px;height:calc(82px + env(safe-area-inset-bottom,0px))');
    if (/env\(/.test(t)) {
      const guards = t.split('\n').filter(l => /env\(/.test(l));
      report.warnings.push('env() lines to eyeball: ' + guards.length);
    }
  }
  cssOut[f] = t;
}

// ---------- app.js: the markup it builds at runtime carries the same CSS ----------
function fixBuiltHtml(text, name) {
  text = text.replace(/style="([^"]*)"/g, (all, decls) => {
    const r = fixBlock(decls, name + ' built markup');
    let s = 'style="' + r.text + '"';
    if (r.gapPx !== null) {
      const v = String(r.gapPx);
      report.gapValues[v] = true;
      s = (r.column ? 'data-gapv' : 'data-gap') + '="' + v + '" ' + s;
      report.gap[name] = (report.gap[name] || 0) + 1;
    }
    return s;
  });
  return resolveVars(text, name);
}

// ---------- HTML ----------
const htmlFiles = fs.readdirSync(SRC).filter(f => f.endsWith('.html'));
const inlineScripts = {};
const htmlOut = {};
const FLEX_BY_CLASS = { screen: 'column', body: 'column' };  // display comes from the stylesheet, not the inline style

for (const f of htmlFiles) {
  const raw = fs.readFileSync(path.join(SRC, f), 'utf8');
  const $ = cheerio.load(raw)  // document mode: keeps <!doctype> and <html dir=rtl>;

  $('script:not([src])').each((i, el) => {
    const body = $(el).html() || '';
    inlineScripts[f + '#' + i] = body;
    if (/style="|var\(--/.test(body)) {
      $(el).html(fixBuiltHtml(body, f + ' inline script'));
      report.warnings.push('built markup fixed inside inline script in ' + f);
    }
  });

  $('[style]').each((i, el) => {
    const $el = $(el);
    const style = $el.attr('style') || '';
    let disp = /display\s*:\s*(inline-)?grid/.test(style) ? 'grid'
      : /display\s*:\s*(inline-)?flex/.test(style) ? 'flex'
        : null;
    const cls = ($el.attr('class') || '').split(/\s+/);
    let assumed = null;
    if (!disp) for (const c of cls) if (FLEX_BY_CLASS[c]) { assumed = FLEX_BY_CLASS[c]; break; }

    const where = f + ' <' + el.tagName + '>';
    const r = fixBlock(style, where);
    let outStyle = r.text;

    if (r.gapPx !== null && (disp || assumed)) {
      const column = r.column || assumed === 'column';
      if (assumed && !disp) outStyle = 'display:flex;flex-direction:' + assumed + ';' + outStyle;
      const v = String(r.gapPx);
      $el.attr(column ? 'data-gapv' : 'data-gap', v);
      report.gapValues[v] = true;
      report.gap[f] = (report.gap[f] || 0) + 1;
    } else if (r.gapPx !== null) {
      report.gapSkipped.push(where + ' gap:' + r.gapPx + 'px (no flex/grid box)');
    }
    if (outStyle.trim() === '') $el.removeAttr('style'); else $el.attr('style', outStyle);
  });

  // ship the compat layer ahead of the app script, and its fallback rules after the app CSS
  let html = $.html();
  if (html.includes('href="app-shell.css"') && !html.includes('href="compat.css"')) {
    html = html.replace('href="app-shell.css"', 'href="app-shell.css"><link rel="stylesheet" href="compat.css"');
  }
  if (html.includes('<script src="app.js">') && !html.includes('src="compat.js"')) {
    html = html.replace('<script src="app.js">', '<script src="compat.js"></script><script src="app.js">');
  }
  htmlOut[f] = html;
}


// ---------- copy everything else (fonts, images, app.js) ----------
fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync(SRC, { withFileTypes: true })) {
  const s = path.join(SRC, f.name), d = path.join(OUT, f.name);
  if (f.isDirectory()) { fs.cpSync(s, d, { recursive: true }); continue; }
  if (cssOut[f.name] !== undefined) { fs.writeFileSync(d, cssOut[f.name]); continue; }
  if (htmlOut[f.name] !== undefined) { fs.writeFileSync(d, htmlOut[f.name]); continue; }
  if (f.name.endsWith('.js')) {
    const t = fs.readFileSync(s, 'utf8');
    fs.writeFileSync(d, /style="/.test(t) ? fixBuiltHtml(t, f.name) : t);
    continue;
  }
  fs.copyFileSync(s, d);
}

// ---------- compat.css: gap emulation for the inline-styled boxes ----------
const vals = Object.keys(report.gapValues).sort((a, b) => parseFloat(a) - parseFloat(b));
let compatCss = '/* The app keeps its flex gap. These margins only apply where the engine cannot do gap,\n' +
  '   so a current phone paints exactly what the design says and an old one still gets spacing. */\n' +
  '@supports not (gap:1px){\n';
for (const v of vals) {
  compatCss += '  [data-gap="' + v + '"]>*+*{margin-right:' + v + 'px}\n';
  compatCss += '  [data-gapv="' + v + '"]>*+*{margin-top:' + v + 'px}\n';
}
for (const r of gapRules) compatCss += '  ' + r + '\n';
compatCss += '}\n';
fs.writeFileSync(path.join(OUT, 'compat.css'), compatCss);

// ---------- compat.js ----------
const compatJs = `/* Old-engine shims: nothing here is needed on a current WebView. */
(function () {
  var EP = window.Element && Element.prototype;
  if (EP && !EP.matches) {
    EP.matches = EP.msMatchesSelector || EP.webkitMatchesSelector || function (sel) {
      var list = (this.document || this.ownerDocument).querySelectorAll(sel);
      var i = list.length;
      while (--i >= 0) { if (list[i] === this) return true; }
      return false;
    };
  }
  if (EP && !EP.closest) {
    EP.closest = function (sel) {
      var el = this;
      while (el && el.nodeType === 1) {
        if (el.matches && el.matches(sel)) return el;
        el = el.parentElement || el.parentNode;
      }
      return null;
    };
  }
  /* copy without navigator.clipboard (missing before Android 8's engine) */
  window.AmanCopy = function (txt) {
    try {
      var ta = document.createElement('textarea');
      ta.value = txt;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { ta.setSelectionRange(0, txt.length); } catch (e1) { }
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e2) { }
      document.body.removeChild(ta);
      if (ok) return true;
    } catch (e) { }
    try {
      if (navigator.clipboard) {
        // handle the promise: an unhandled rejection lands on whatever the user does next
        navigator.clipboard.writeText(txt).then(null, function () { });
        return true;
      }
    } catch (e3) { }
    return false;
  };
})();
`;
fs.writeFileSync(path.join(OUT, 'compat.js'), compatJs);

fs.writeFileSync(path.join(OUT, '..', 'es5ify-report.json'), JSON.stringify({
  grid: report.grid, inset: report.inset, gapRules: gapRules.length, gapValues: vals,
  gapPerFile: report.gap, skipped: report.gapSkipped, warnings: report.warnings,
  varsResolved: Object.keys(report.vars).length,
}, null, 1));

console.log('es5ify: grid->flex ' + report.grid + ', inset expanded ' + report.inset +
  ', gap rules ' + gapRules.length + ', gap values [' + vals.join(',') + '], custom props resolved ' + Object.keys(report.vars).length);
if (report.gapSkipped.length) console.log('skipped gaps: ' + JSON.stringify(report.gapSkipped));
if (report.warnings.length) console.log('warnings: ' + JSON.stringify(report.warnings));
