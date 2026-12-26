// What the app shows a person when sign-in itself fails.
//
// The question came from the 1.3.0 defect: the wizard told a parent the family was made on an
// answer that named no family. The same class of lie is possible one step earlier - if sign-in
// cannot reach Google, does the app say anything at all, or does it sit there looking normal?
//
// This does not read the code to answer that. It takes the network away from the phone, starts the
// app, asks the app to sign in, and photographs and reads what is actually on the screen. Then it
// puts the network back and checks the same path succeeds, so "the screen said nothing" is told
// apart from "the harness broke the phone".
//
// Everything lands in build/proof/ like the rest of the suite. A step that cannot be completed is a
// FINDING line, not a crash.
import fs from 'fs';
import { spawnSync } from 'child_process';
import { adb, sleep, waitFor, Page, clearApp, PKG } from './lib/cdp.mjs';

const OUT = 'build/proof';
fs.mkdirSync(OUT, { recursive: true });
const LOG = OUT + '/log.txt';
const findings = [];

function say(s) { console.log(s); fs.appendFileSync(LOG, s + '\n'); }
function finding(s) { findings.push(s); say('FINDING: ' + s); }
function head(s) { say('\n== ' + s + ' =='); }

function shot(name) {
  const r = spawnSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 128 * 1024 * 1024 });
  if (r.stdout && r.stdout.length > 2000) {
    fs.writeFileSync(OUT + '/' + name + '.png', r.stdout);
    say('shot ' + name + '.png (' + r.stdout.length + ' bytes)');
    return true;
  }
  finding('screenshot ' + name + ' came back empty');
  return false;
}

function uiDump(name) {
  adb(['shell', 'uiautomator', 'dump', '/sdcard/ui.xml'], { allowFail: true });
  const xml = adb(['shell', 'cat', '/sdcard/ui.xml'], { allowFail: true });
  fs.writeFileSync(OUT + '/' + name + '.xml', xml);
  return xml;
}

/** The text a person can actually read on the system screen (toasts included). */
function systemText(xml) {
  const out = [];
  for (const m of String(xml || '').matchAll(/text="([^"]+)"/g)) {
    const t = m[1].trim();
    if (t && !/^(MENU|More options|Clear all|\d+)$/.test(t)) out.push(t);
  }
  return out;
}

function netState() {
  // The airplane switch the phone itself reports, plus ping as a note only: these images block
  // ICMP even when the data path is fine, so a failed ping on its own proves nothing.
  const sw = adb(['shell', 'cmd', 'connectivity', 'airplane-mode'], { allowFail: true }).trim();
  const r = spawnSync('adb', ['shell', 'ping', '-c', '1', '-W', '3', '8.8.8.8'], { encoding: 'utf8', timeout: 20000 });
  const ping = r.status === 0;
  return { airplane: /enabled/i.test(sw) ? 'enabled' : (/disabled/i.test(sw) ? 'disabled' : sw || 'unknown'), ping: ping };
}

function network(off) {
  const words = off
    ? [['shell', 'cmd', 'connectivity', 'airplane-mode', 'enable'],
       ['shell', 'svc', 'wifi', 'disable'],
       ['shell', 'svc', 'data', 'disable'],
       ['shell', 'settings', 'put', 'global', 'airplane_mode_on', '1']]
    : [['shell', 'cmd', 'connectivity', 'airplane-mode', 'disable'],
       ['shell', 'svc', 'wifi', 'enable'],
       ['shell', 'svc', 'data', 'enable'],
       ['shell', 'settings', 'put', 'global', 'airplane_mode_on', '0']];
  for (const w of words) adb(w, { allowFail: true });
}

function readPrefs() {
  const dir = adb(['shell', 'ls', '/data/data/' + PKG + '/shared_prefs/'], { allowFail: true });
  const name = (dir.split(/\s+/).filter(f => /\.xml$/.test(f) && !/^WebView/.test(f)) || [])[0];
  if (!name) return {};
  const xml = adb(['shell', 'cat', '/data/data/' + PKG + '/shared_prefs/' + name], { allowFail: true });
  const out = {};
  for (const m of xml.matchAll(/<string name="([^"]+)">([^<]*)<\/string>/g)) out[m[1]] = m[2];
  return out;
}

/** Records every answer the bridge hands the page, the way the page itself would see it. */
const HOOK = `(function(){
  if (window.__signinLog) return 'already hooked';
  window.__signinLog = [];
  var prev = window.amanEvent;
  window.amanEvent = function (json) {
    try { window.__signinLog.push(String(json).slice(0, 300)); } catch (e) {}
    if (typeof prev === 'function') return prev.apply(this, arguments);
  };
  return 'hooked';
})()`;

/** Everything the person can read on the app's own screen right now. */
const SCREEN = `(function(){
  var b = document.body ? (document.body.innerText || '') : '';
  return { page: location.pathname.split('/').pop(), text: b.replace(/\\s+/g, ' ').trim().slice(0, 600) };
})()`;

const EXCUSES = /مش|مقدرناش|ماحصلش|جرب|جرّب|تاني|اتصال|النت|السيرفر|خطأ|غلط|مفيش/;

(async () => {
  let page = null;
  try {
    head('sign-in with no network: what the screen says');
    adb(['root'], { allowFail: true });
    await sleep(2000);
    adb(['wait-for-device'], { allowFail: true });
    say('before: ' + JSON.stringify(netState()));

    network(true);
    await sleep(4000);
    const off = netState();
    say('after airplane mode: ' + JSON.stringify(off));
    if (off.airplane !== 'enabled') finding('airplane mode did not take on the emulator (it reads ' + off.airplane + '), so this run is not a no-network run');

    clearApp();
    await sleep(1500);
    page = await Page.attach();
    await page.waitPage('00-role.html', 30000);
    const first = await page.js(SCREEN);
    say('first screen [' + first.page + ']: ' + first.text);
    shot('signin-fail-1-first-screen');
    const xml1 = uiDump('signin-fail-1-first-screen');
    say('system text on the first screen: ' + JSON.stringify(systemText(xml1)));

    // the app's own sign-in, asked for the way the app asks for it
    say('hook: ' + await page.js(HOOK));
    say('asked to sign in: ' + await page.js("(function(){try{return window.Aman && window.Aman.net ? (window.Aman.net('signin','{}'), 'asked') : 'no bridge'}catch(e){return 'threw: ' + e.message}})()"));
    await sleep(20000);

    const log = JSON.parse(await page.js('JSON.stringify(window.__signinLog || [])'));
    say('the bridge answered: ' + JSON.stringify(log));
    if (!log.length) finding('with no network the bridge answered the sign-in with nothing at all - no ok and no error reached the page');
    else if (log.every(s => /"ok":true/.test(s))) finding('with no network the bridge still answered the sign-in with ok:true');

    const after = await page.js(SCREEN);
    say('the same screen after the failure [' + after.page + ']: ' + after.text);
    shot('signin-fail-2-after-failure');
    const xml2 = uiDump('signin-fail-2-after-failure');
    const sys2 = systemText(xml2);
    say('system text after the failure: ' + JSON.stringify(sys2));

    const changed = after.text !== first.text;
    const said = EXCUSES.test(after.text) || sys2.some(t => EXCUSES.test(t));
    say('the screen changed after the failed sign-in: ' + changed);
    say('the screen says something about the failure: ' + said);
    if (!changed && !said) {
      finding('sign-in failed with no network and the app showed nothing: the screen is word for word what it was before the attempt, no error line and no system message');
    }

    // the wizard is where a parent would be while this happens
    try {
      await page.js("(function(){var e=document.querySelector('[data-role=\"parent\"]');if(e)e.click();return 'ok'})()");
      await page.waitPage('19-wizard.html', 15000);
      await sleep(3000);
      const wz = await page.js(SCREEN);
      say('the wizard while sign-in is failing [' + wz.page + ']: ' + wz.text);
      shot('signin-fail-3-wizard');
      if (!EXCUSES.test(wz.text)) {
        finding('the setup wizard looks normal while the phone cannot sign in: it shows no line about the missing connection');
      }
    } catch (e) {
      finding('could not reach the wizard while offline: ' + String(e.message || e));
    }

    head('the same path with the network back');
    network(false);
    await sleep(8000);
    const back = netState();
    say('network restored: ' + JSON.stringify(back));
    if (back.airplane === 'enabled') {
      finding('the network did not come back on the emulator, so the control half of this proof did not run');
    } else {
      clearApp();
      await sleep(1500);
      if (page) page.close();
      page = await Page.attach();
      await page.waitPage('00-role.html', 30000);
      let prefs = {};
      for (let i = 0; i < 30; i++) {
        prefs = readPrefs();
        if (prefs.uid) break;
        await page.js("(function(){try{if(window.Aman && window.Aman.net) window.Aman.net('signin','{}');}catch(e){}return 'asked'})()").catch(() => '');
        await sleep(3000);
      }
      prefs = readPrefs();
      say('with the network up the app identity is: ' + (prefs.uid || '(none)'));
      const on = await page.js(SCREEN);
      say('the screen with the network up [' + on.page + ']: ' + on.text);
      shot('signin-fail-4-network-up');
      if (!prefs.uid) finding('with the network up the app still did not sign in within 90s - the same flakiness that stopped the earlier runs, so this half proves nothing either way');
      else say('control: sign-in succeeds when the phone has a network (' + prefs.uid.slice(0, 6) + '…)');
    }
  } catch (e) {
    finding('the sign-in-failure step failed: ' + String(e.message || e));
  } finally {
    network(false);
    try { if (page) page.close(); } catch (e) {}
    head('summary');
    if (!findings.length) say('no findings: sign-in failure is shown to the person, and sign-in works with a network');
    for (const f of findings) say('FINDING: ' + f);
  }
})();
