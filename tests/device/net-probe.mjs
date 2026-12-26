// Can this emulator reach Firestore at all, and does a write from inside the app's own WebView
// land on the server? The wizard reports success while the console says the document does not
// exist, so the question is whether the device's own HTTPS path to Firestore really writes.
//
// Three answers, in order: what image this is and whether it carries Google Play services; a
// PATCH of the same shape the app sends, made from the host with the app's own token; and the same
// PATCH made from the device itself, in the app's WebView, with the same token and body.
import fs from 'fs';
import { adb, sleep, waitFor, Page, clearApp, PKG } from './lib/cdp.mjs';

const OUT = 'build/proof';
fs.mkdirSync(OUT, { recursive: true });
const KEY = 'AIzaSyCLlnM6KfNa6c418v_40CaW2lA_xVwNtYM';
const FS = 'https://firestore.googleapis.com/v1/projects/aman-elaila/databases/(default)/documents/';

function say(s) { console.log(s); fs.appendFileSync(OUT + '/netprobe.txt', s + '\n'); }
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

async function tokenFor(refresh) {
  const r = await fetch('https://securetoken.googleapis.com/v1/token?key=' + KEY, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(refresh)
  });
  const j = await r.json().catch(() => ({}));
  if (!j.id_token) say('token mint failed: ' + JSON.stringify(j).slice(0, 200));
  return j.id_token || '';
}

function familyBody(uid, code, name) {
  return JSON.stringify({ fields: {
    owner: { stringValue: uid }, code: { stringValue: code },
    codeUntil: { integerValue: String(Date.now() + 24 * 3600 * 1000) },
    name: { stringValue: name }, created: { integerValue: String(Date.now()) }
  } });
}

(async () => {
  adb(['root'], { allowFail: true });
  await sleep(2500);
  adb(['wait-for-device'], { allowFail: true });

  head('the image');
  say('flavor: ' + adb(['shell', 'getprop', 'ro.build.flavor'], { allowFail: true }).trim());
  say('product: ' + adb(['shell', 'getprop', 'ro.product.name'], { allowFail: true }).trim());
  say('fingerprint: ' + adb(['shell', 'getprop', 'ro.build.fingerprint'], { allowFail: true }).trim());
  const pkgs = adb(['shell', 'pm', 'list', 'packages'], { allowFail: true });
  say('Google Play services (com.google.android.gms): ' + (/com\.google\.android\.gms/.test(pkgs) ? 'present' : 'absent'));
  say('Play Store (com.android.vending): ' + (/com\.android\.vending/.test(pkgs) ? 'present' : 'absent'));

  head('the app signs in');
  clearApp();
  const page = await Page.attach();
  await page.waitPage('00-role.html', 25000);
  // the app signs in lazily: nothing on the first screen touches the network, so an idle app never
  // gets a uid. Trigger the wizard create (which asks the bridge to write) and watch for the uid.
  try {
    await page.js("(function(){var r=document.querySelector('[data-role=\"parent\"]');if(r)r.click();return 1})()");
    await sleep(1500);
    await page.js("(function(){var o=window.amanEvent;window.__ev=[];window.amanEvent=function(ev,json){try{if(window.__ev.length<60)window.__ev.push({ev:ev,json:String(json).slice(0,200)})}catch(e){};return o.apply(window,arguments)};return 'hooked'})()");
    await page.js("(function(){var r=document.querySelector('[data-wz-role=\"parent\"]');if(r)r.click();return 1})()");
    await sleep(800);
    await page.js("(function(){var c=document.querySelector('[data-wz-create]');if(c)c.click();return 1})()");
    say('the wizard create was tapped, which is what makes the app sign in and write');
  } catch (e) { say('could not drive the wizard: ' + String(e.message || e)); }
  // the sign-in is flaky on this image: ask the app to sign in itself, in a loop, and keep the
  // page's answer, instead of waiting for a network call that may never be made
  let p = null;
  for (let i = 0; i < 40 && !p; i++) {
    const ans = await page.js("(function(){try{return window.Aman.net ? (window.Aman.net('signin','{}'), 'asked') : 'no bridge'}catch(e){return 'threw'}})()").catch(() => 'page');
    if (i % 5 === 0) say('signin attempt ' + (i + 1) + ': ' + String(ans).slice(0, 120));
    await sleep(3000);
    const q = readPrefs();
    if (q.uid && q.refresh) p = q;
  }
  if (!p) { say('the app did not sign in within five minutes: no uid and no refresh token in its prefs'); process.exit(0); }
  await sleep(8000);
  say('every net: event the page saw after the tap: ' + await page.js('JSON.stringify((window.__ev||[]).filter(function(e){return /net:/.test(e.ev)}))'));
  say('familyInfo after the create: ' + await page.js('window.Aman.familyInfo()'));
  say('the wizard status line: ' + JSON.stringify(await page.js("((document.getElementById('wz-fam-status')||{}).textContent||'').trim()")));
  const log = adb(['logcat', '-d', '-t', '600'], { allowFail: true });
  const hits = log.split('\n').filter(l => /aman|elaila|firestore|PERMISSION_DENIED|identitytoolkit|AndroidRuntime/i.test(l)).slice(-25);
  say('logcat, the app and its network:\n' + hits.join('\n'));
  say('uid: ' + p.uid + '  refresh token length: ' + String(p.refresh || '').length);
  const tok = await tokenFor(p.refresh);
  say('minted id token length: ' + tok.length);
  if (!tok) { say('stopping: no token to write with'); process.exit(0); }

  head('the same write, from the host');
  const hostCode = 'NETH' + String(Date.now()).slice(-4);
  const hostFam = 'f' + hostCode;
  const h = await fetch(FS + 'families/' + hostFam + '?key=' + KEY, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok },
    body: familyBody(p.uid, hostCode, 'netprobe host')
  });
  say('host PATCH families/' + hostFam + ': ' + h.status + ' ' + (await h.text()).slice(0, 200));

  head('the same write, from the device itself');
  const devCode = 'NETD' + String(Date.now()).slice(-4);
  const devFam = 'f' + devCode;
  const js = 'fetch(' + JSON.stringify(FS + 'families/' + devFam + '?key=' + KEY) + ',{method:"PATCH",headers:{"Content-Type":"application/json","Authorization":"Bearer ' + tok + '"},body:' + JSON.stringify(familyBody(p.uid, devCode, 'netprobe device')) + '}).then(async function(r){return r.status + " " + (await r.text()).slice(0,220)}).catch(function(e){return "threw: " + e})';
  const devRes = await page.js(js).catch(e => 'page threw: ' + e.message);
  say('device PATCH families/' + devFam + ': ' + devRes);

  head('read back from the host');
  for (const fam of [hostFam, devFam]) {
    const g = await fetch(FS + 'families/' + fam + '?key=' + KEY, { headers: { Authorization: 'Bearer ' + tok } });
    say('GET families/' + fam + ': ' + g.status + ' ' + (await g.text()).slice(0, 160));
  }
  process.exit(0);
})().catch(e => { say('the probe itself failed: ' + String(e && e.stack || e)); process.exit(0); });
