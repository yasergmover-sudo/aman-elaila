// Which half of the wizard is lying?
//
// On the emulator the wizard said «العيلة اتعملت» while the app's own familyInfo() still said the
// phone had no family. Two ways that can be true, and they are very different bugs: the write
// failed and nobody was told, or the write landed and the app cannot read it back. This asks the
// same two questions of both wizard paths — does the document exist in Firestore, and what does
// the app say when asked again in a fresh process — and prints the wizard's exact words next to
// both answers. It changes nothing in the app.
import fs from 'fs';
import { adb, sleep, waitFor, Page, clearApp, PKG } from './lib/cdp.mjs';

const OUT = 'build/proof';
fs.mkdirSync(OUT, { recursive: true });
const LOG = OUT + '/diagnose.txt';
const KEY = 'AIzaSyCLlnM6KfNa6c418v_40CaW2lA_xVwNtYM';
const FS = 'https://firestore.googleapis.com/v1/projects/aman-elaila/databases/(default)/documents/';

function say(s) { console.log(s); fs.appendFileSync(LOG, s + '\n'); }
function head(s) { say('\n== ' + s + ' =='); }

function readPrefs() {
  const dir = adb(['shell', 'ls', '/data/data/' + PKG + '/shared_prefs/'], { allowFail: true });
  const file = dir.split(/\s+/).filter(f => /\.xml$/.test(f) && !/^WebView/.test(f))[0];
  if (!file) return {};
  const xml = adb(['shell', 'cat', '/data/data/' + PKG + '/shared_prefs/' + file], { allowFail: true });
  const out = {};
  for (const m of xml.matchAll(/<string name="([^"]+)">([^<]*)<\/string>/g)) out[m[1]] = m[2];
  return out;
}

async function fsGet(path, tok) {
  const r = await fetch(FS + path, { headers: { Authorization: 'Bearer ' + tok } });
  const t = await r.text();
  return { code: r.status, text: t.slice(0, 200) };
}

async function anonSignIn() {
  const r = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=' + KEY,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"returnSecureToken":true}' });
  const j = await r.json();
  return { token: j.idToken, uid: j.localId };
}

async function tokenFor(refresh) {
  const r = await fetch('https://securetoken.googleapis.com/v1/token?key=' + KEY, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(refresh)
  });
  const j = await r.json();
  return j.id_token || '';
}

async function freshApp() {
  clearApp();
  const page = await Page.attach();
  await page.waitPage('00-role.html', 25000);
  await page.click('[data-role="parent"]');
  await page.waitPage('19-wizard.html', 15000);
  await waitFor(async () => await page.js("!!document.querySelector('[data-wz-create]')"), 'the wizard', 8000);
  await page.js("(function(){var r=document.querySelector('[data-wz-role=\"parent\"]');if(r)r.click();return 1;})()");
  await sleep(800);
  // keep every bridge call the page makes: the code the wizard generates is inside it, and the
  // screen was showing a dash where that code belongs
  await page.js("(function(){window.__calls=[];var b=window.Aman;if(!b||!b.net)return 'no bridge';var o=b.net;b.net=function(a,j){try{window.__calls.push({a:a,j:String(j).slice(0,200)})}catch(e){};return o.apply(b,arguments)};return 'tapped'})()");
  return page;
}

/** A fresh process is the honest test of "what does the app say when asked again". */
async function afterRestart(page) {
  if (page) page.close();
  adb(['shell', 'am', 'force-stop', PKG], { allowFail: true });
  await sleep(1500);
  const p2 = await Page.attach();
  await waitFor(async () => /01-home|19-wizard|20-family-code/.test(await p2.pageName()), 'the app to come back', 20000);
  return p2;
}

(async () => {
  adb(['root'], { allowFail: true });
  await sleep(2500);
  adb(['wait-for-device'], { allowFail: true });
  say('shell: ' + adb(['shell', 'id'], { allowFail: true }).trim().slice(0, 20));

  // ---------- the create path ----------
  head('create: «اعمل عيلة جديدة»');
  try {
    let page = await freshApp();
    await page.click('[data-wz-create]');
    await sleep(3000);
    const codeShown = (await page.js("(document.getElementById('wz-code-val')||{}).textContent||''")).trim();
    const amanCode = (await page.js('window.__amanCode||""')).trim();
    say('the code on the screen after the tap: ' + JSON.stringify(codeShown) + '  window.__amanCode: ' + JSON.stringify(amanCode));
    const generated = amanCode || (codeShown === '\u2014' ? '' : codeShown);
    const wording = await waitFor(async () => {
      const t = await page.js("((document.getElementById('wz-fam-status')||{}).textContent||'').trim()");
      return t && !/بنعمل/.test(t) ? t : false;
    }, 'the wizard to answer', 60000, 1000).catch(() => '(no answer within 60s)');
    say('the code the wizard showed: ' + JSON.stringify(codeShown));
    say('what the wizard said: ' + JSON.stringify(wording));
    say('familyInfo, same process: ' + await page.js('window.Aman.familyInfo()'));
    page = await afterRestart(page);
    say('familyInfo, fresh process: ' + await page.js('window.Aman.familyInfo()'));
    const p1 = readPrefs();
    say('prefs: fam=' + (p1.fam || '(none)') + ' code=' + (p1.code || '(none)') + ' uid=' + (p1.uid || '(none)'));
    if (p1.refresh) {
      const tok = await tokenFor(p1.refresh);
      const path = 'families/f' + String(generated || codeShown).toUpperCase();
      const fam = await fsGet(path, tok);
      say('Firestore ' + path + ' as the app itself: ' + fam.code);
      if (fam.code !== 200) say('  answer: ' + fam.text);
      const mem = await fsGet(path + '/members/' + p1.uid, tok);
      say('Firestore member row for the app uid: ' + mem.code);
      if (mem.code !== 200) say('  answer: ' + mem.text);
      // a listing is denied by the rules, so the index document is the honest probe: the create
      // writes codes/<code> last, and if that one is there the family was really made
      const idx = await fsGet('codes/' + String(generated || codeShown).toUpperCase(), tok);
      say('Firestore codes/' + String(generated || codeShown).toUpperCase() + ' as the app: ' + idx.code);
    }
  } catch (e) {
    say('create path failed: ' + String(e.message || e));
  }

  // ---------- the join path ----------
  head('join: «ابعت طلب الانضمام»');
  try {
    const owner = await anonSignIn();
    const code = 'DIAG' + String(Date.now()).slice(-4);
    const fam = 'f' + code;
    const now = Date.now();
    const put = async (path, fields) => fetch(FS + path, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + owner.token },
      body: JSON.stringify({ fields })
    }).then(r => r.status);
    say('owner family: ' + await put('families/' + fam, {
      owner: { stringValue: owner.uid }, code: { stringValue: code },
      codeUntil: { integerValue: String(now + 30 * 24 * 3600 * 1000) },
      name: { stringValue: 'دياج' }, created: { integerValue: String(now) }
    }));
    await put('codes/' + code, { fam: { stringValue: fam }, until: { integerValue: String(now + 30 * 24 * 3600 * 1000) } });
    // without this row the owner is not a member and cannot read anything: the first run asked a
    // family that had no parent in it and read the refusal as "no rows"
    say('owner member row: ' + await put('families/' + fam + '/members/' + owner.uid, {
      role: { stringValue: 'parent' }, name: { stringValue: 'دياج' },
      approved: { booleanValue: true }, joined: { integerValue: String(now) }
    }));
    let page = await freshApp();
    await page.js(`(function(){
      var i = document.getElementById('wz-code-in');
      var d = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
      d.set.call(i, ${JSON.stringify(code)});
      i.dispatchEvent(new Event('input', { bubbles: true }));
      var b = document.querySelector('[data-wz-join]');
      if (b) b.click();
      return 'asked';
    })()`);
    const wording = await waitFor(async () => {
      const t = await page.js("((document.getElementById('wz-fam-status')||{}).textContent||'').trim()");
      return t && !/بنبعت/.test(t) ? t : false;
    }, 'the wizard to answer', 60000, 1000).catch(() => '(no answer within 60s)');
    say('what the wizard said: ' + JSON.stringify(wording));
    say('familyInfo, same process: ' + await page.js('window.Aman.familyInfo()'));
    page = await afterRestart(page);
    say('familyInfo, fresh process: ' + await page.js('window.Aman.familyInfo()'));
    const p2 = readPrefs();
    say('prefs: fam=' + (p2.fam || '(none)') + ' code=' + (p2.code || '(none)') + ' uid=' + (p2.uid || '(none)'));
    if (p2.uid) {
      const mem = await fsGet('families/' + fam + '/members/' + p2.uid, owner.token);
      say('as the owner, the member row for the app uid in ' + fam + ': ' + mem.code);
      if (mem.code !== 200) say('  answer: ' + mem.text);
    }
    const rows = await fetch(FS + 'families/' + fam + '/members?pageSize=20', { headers: { Authorization: 'Bearer ' + owner.token } });
    const rj = await rows.json().catch(() => ({}));
    say('as the owner, the rows that exist: ' + ((rj.documents || []).map(d => d.name.split('/').pop()).join(',') || 'none'));
  } catch (e) {
    say('join path failed: ' + String(e.message || e));
  }

  head('done');
  process.exit(0);
})().catch(e => { say('the diagnosis itself failed: ' + String(e && e.stack || e)); process.exit(0); });
