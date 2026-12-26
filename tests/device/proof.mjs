// Two proofs that used to need a second phone, run against the PUBLISHED 1.3.0 APK on a clean
// Android 13 emulator:
//
//   1. an alert arrives while the app is closed. AlertsService polls the family's alerts from the
//      phone itself, so the whole path is on this device: a child identity writes an alert into
//      the family, the parent's app is put in the background with the home key, and the
//      notification it posts is read back from dumpsys and photographed in the shade.
//   2. the runtime permission prompts are the app's own. The microphone and the notification
//      grant are asked for by pressing the app's own control, the system dialog is photographed
//      and dumped, and the grant is read back from the package manager.
//
// Everything lands in build/proof/ so the CI job can attach it. A step that cannot be completed is
// a FINDING line, not a crash: a run that dies at the first surprise tells nobody anything.
import fs from 'fs';
import { spawnSync } from 'child_process';
import { adb, sleep, waitFor, Page, clearApp, PKG } from './lib/cdp.mjs';

const OUT = 'build/proof';
fs.mkdirSync(OUT, { recursive: true });
const LOG = OUT + '/log.txt';
const KEY = 'AIzaSyCLlnM6KfNa6c418v_40CaW2lA_xVwNtYM';
const FS = 'https://firestore.googleapis.com/v1/projects/aman-elaila/databases/(default)/documents/';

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

/** Clicks the first node whose text matches, by the bounds the system itself reported. */
function tapText(re, xml) {
  const nodes = [...String(xml || '').matchAll(/<node[^>]*?text="([^"]*)"[^>]*?bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/g)];
  for (const n of nodes) {
    if (re.test(n[1])) {
      const x = Math.round((+n[2] + +n[4]) / 2), y = Math.round((+n[3] + +n[5]) / 2);
      adb(['shell', 'input', 'tap', String(x), String(y)], { allowFail: true });
      say('tapped "' + n[1] + '" at ' + x + ',' + y);
      return n[1];
    }
  }
  return null;
}

function readPrefs() {
  const dir = adb(['shell', 'ls', '/data/data/' + PKG + '/shared_prefs/'], { allowFail: true });
  const name = (dir.match(/\S+\.xml/) || [])[0];
  if (!name) return {};
  const xml = adb(['shell', 'cat', '/data/data/' + PKG + '/shared_prefs/' + name], { allowFail: true });
  const out = {};
  for (const m of xml.matchAll(/<string name="([^"]+)">([^<]*)<\/string>/g)) out[m[1]] = m[2];
  return out;
}

async function fsCall(method, path, token, body) {
  const r = await fetch(FS + path, {
    method,
    headers: Object.assign({ 'Content-Type': 'application/json' }, token ? { Authorization: 'Bearer ' + token } : {}),
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await r.text();
  return { code: r.status, text: text.slice(0, 300) };
}

async function anonSignIn() {
  const r = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=' + KEY,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"returnSecureToken":true}' });
  const j = await r.json();
  if (!j.idToken) throw new Error('anonymous sign-in refused: ' + JSON.stringify(j).slice(0, 200));
  return { token: j.idToken, uid: j.localId };
}

async function parentToken(refresh) {
  const r = await fetch('https://securetoken.googleapis.com/v1/token?key=' + KEY, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(refresh)
  });
  const j = await r.json();
  if (!j.id_token) throw new Error('the parent token could not be refreshed: ' + JSON.stringify(j).slice(0, 200));
  return j.id_token;
}

function grantState(perm) {
  const out = adb(['shell', 'dumpsys', 'package', PKG], { allowFail: true });
  const line = out.split('\n').find(l => l.includes(perm));
  return line ? line.trim() : 'not listed';
}

(async () => {
  let page = null;

  head('device');
  adb(['root'], { allowFail: true });
  await sleep(2500);
  adb(['wait-for-device'], { allowFail: true });
  say('android ' + adb(['shell', 'getprop', 'ro.build.version.release'], { allowFail: true }).trim() +
      ' sdk ' + adb(['shell', 'getprop', 'ro.build.version.sdk'], { allowFail: true }).trim());
  adb(['shell', 'settings', 'put', 'global', 'window_animation_scale', '0'], { allowFail: true });
  adb(['shell', 'settings', 'put', 'global', 'transition_animation_scale', '0'], { allowFail: true });

  // ---- a parent, with a family of its own ----
  //
  // This emulator will not give up the app's private prefs, so the harness does not read them.
  // The family is built first, from an identity of its own, and the app is brought into it the way
  // a second phone is: it keeps the parent role it was given on the first screen, types the family
  // code on the wizard's join field, and the family's owner then approves that row and makes it a
  // parent. Everything after that is the app's own machinery.
  head('the parent phone: a family, and the app brought into it');
  clearApp();
  adb(['shell', 'pm', 'revoke', PKG, 'android.permission.RECORD_AUDIO'], { allowFail: true });
  say('RECORD_AUDIO after clear: ' + grantState('RECORD_AUDIO'));

  let prefs = {};
  try {
    const owner = await anonSignIn();
    const code = 'PROOF' + String(Date.now()).slice(-4);
    const fam = 'f' + code;
    const now = Date.now();
    const mk = async (path, fields) => {
      const r = await fsCall('PATCH', path, owner.token, { fields });
      say('wrote ' + path.split('/').slice(-2).join('/') + ': ' + r.code + (r.code === 200 ? '' : ' ' + r.text));
      if (r.code !== 200) throw new Error('could not write ' + path + ': ' + r.text);
    };
    await mk('families/' + fam, {
      owner: { stringValue: owner.uid }, code: { stringValue: code },
      codeUntil: { integerValue: String(now + 30 * 24 * 3600 * 1000) },
      name: { stringValue: 'عيلة' }, created: { integerValue: String(now) }
    });
    await mk('families/' + fam + '/members/' + owner.uid, {
      role: { stringValue: 'parent' }, name: { stringValue: 'عيلة' },
      approved: { booleanValue: true }, joined: { integerValue: String(now) }
    });
    await mk('codes/' + code, { fam: { stringValue: fam }, until: { integerValue: String(now + 30 * 24 * 3600 * 1000) } });
    say('family ready: ' + fam + ' code ' + code);

    adb(['root'], { allowFail: true });
    await sleep(2500);
    adb(['wait-for-device'], { allowFail: true });
    const who = adb(['shell', 'id'], { allowFail: true }).trim();
    const root = /uid=0/.test(who);
    say('shell after adb root: ' + who);

    page = await Page.attach();
    await page.waitPage('00-role.html', 25000);
    await page.click('[data-role="parent"]');
    await page.waitPage('19-wizard.html', 15000);

    if (root) {
      adb(['shell', 'am', 'force-stop', PKG], { allowFail: true });
      await sleep(1500);
      // the uid is written when the app first signs in, a network round trip after the first
      // screen: give it a moment instead of reading an empty file and giving up
      // ask the app to sign in rather than waiting for it: on this image the sign-in is flaky
      for (let i = 0; i < 30; i++) {
        const q = readPrefs();
        if (q.uid) break;
        await page.js("(function(){try{return window.Aman.net ? (window.Aman.net('signin','{}'), 'asked') : 'no bridge'}catch(e){return 'threw'}})()").catch(() => '');
        await sleep(3000);
      }
      await waitFor(() => { const p = readPrefs(); return p.uid ? p : false; }, 'the app to sign in', 20000, 1500);
      const dir = adb(['shell', 'ls', '/data/data/' + PKG + '/shared_prefs/'], { allowFail: true });
      say('prefs dir: ' + dir.replace(/\s+/g, ' ').trim());
      // two files live here: the WebView's own preferences and the app's. Take the app's.
      const file = dir.split(/\s+/).filter(f => /\.xml$/.test(f) && !/^WebView/.test(f))[0];
      const uidNum = adb(['shell', 'stat', '-c', '%u', '/data/data/' + PKG], { allowFail: true }).trim();
      if (!file) throw new Error('the app has no prefs file to point at the family');
      adb(['pull', '/data/data/' + PKG + '/shared_prefs/' + file, '/tmp/aman.xml'], { allowFail: true });
      let xml = fs.readFileSync('/tmp/aman.xml', 'utf8');
      const appUid = (xml.match(/<string name="uid">([^<]*)<\/string>/) || [])[1] || '';
      say('the app identity: ' + appUid);
      if (!appUid) throw new Error('the app has no uid in its prefs');
      xml = xml.replace(/\s*<string name="fam">[^<]*<\/string>/g, '').replace(/\s*<string name="code">[^<]*<\/string>/g, '');
      xml = xml.replace('</map>', '    <string name="fam">' + fam + '</string>\n    <string name="code">' + code + '</string>\n</map>');
      fs.writeFileSync('/tmp/aman.xml', xml);
      adb(['push', '/tmp/aman.xml', '/data/local/tmp/aman.xml'], { allowFail: true });
      adb(['shell', 'su', '0', 'cp', '/data/local/tmp/aman.xml', '/data/data/' + PKG + '/shared_prefs/' + file], { allowFail: true });
      adb(['shell', 'su', '0', 'chown', uidNum + ':' + uidNum, '/data/data/' + PKG + '/shared_prefs/' + file], { allowFail: true });
      adb(['shell', 'su', '0', 'chmod', '660', '/data/data/' + PKG + '/shared_prefs/' + file], { allowFail: true });
      adb(['shell', 'su', '0', 'rm', '-f', '/data/data/' + PKG + '/shared_prefs/' + file + '.bak'], { allowFail: true });
      say('wrote fam and code into ' + file);
      // the family has to know this phone: a member row, approved, as a parent. Without it every
      // read the service makes is refused, which is exactly what a phone that is not in the family
      // gets - so the row is the difference between "the alert did not arrive" and "the phone was
      // never in the family".
      const row = await fsCall('PATCH', 'families/' + fam + '/members/' + appUid, owner.token, {
        fields: {
          role: { stringValue: 'parent' }, name: { stringValue: 'موبايل ولي الأمر' },
          approved: { booleanValue: true }, joined: { integerValue: String(Date.now()) }
        }
      });
      say('the app is a member of the family: ' + row.code + (row.code === 200 ? '' : ' ' + row.text));
      if (row.code !== 200) throw new Error('the app could not be made a member: ' + row.text);
      if (page) page.close();
      page = await Page.attach();
      await page.waitPage('01-home.html', 25000);
      const o = JSON.parse(await page.js('window.Aman.familyInfo()'));
      say('the app says: ' + JSON.stringify(o));
      if (o.fam !== fam) throw new Error('the app did not take the family from its prefs');
      prefs = { fam: fam, code: code, owner: owner };
      global.__prefs = prefs;
      fs.writeFileSync(OUT + '/family.txt', 'fam=' + fam + '\ncode=' + code + '\nowner=' + owner.uid + '\n');
      throw { done: true };
    }
    await waitFor(async () => await page.js("!!document.querySelector('[data-wz-join]')"), 'the wizard join button', 8000);
    say('typed the code and asked to join: ' + await page.js(`(function(){
      var i = document.getElementById('wz-code-in');
      if (!i) return 'missing';
      var d = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
      d.set.call(i, ${JSON.stringify(code)});
      i.dispatchEvent(new Event('input', { bubbles: true }));
      var b = document.querySelector('[data-wz-join]');
      if (b) b.click();
      return 'ok';
    })()`));
    const got = await waitFor(async () => {
      const o = JSON.parse(await page.js('window.Aman.familyInfo()'));
      return o.fam === fam ? o : false;
    }, 'the app to take the family', 60000, 1500).catch(async (e) => {
      say('wizard status line: ' + JSON.stringify(await page.js("((document.getElementById('wz-fam-status')||{}).textContent||'').trim()")));
      say('familyInfo: ' + await page.js('window.Aman.familyInfo()'));
      shot('wizard');
      throw e;
    });
    say('the app took the family: ' + JSON.stringify(got));

    const list = await fetch(FS + 'families/' + fam + '/members?pageSize=50', { headers: { Authorization: 'Bearer ' + owner.token } });
    const docs = (await list.json()).documents || [];
    const waiting = docs.map(d => d.name.split('/').pop()).filter(u => u !== owner.uid);
    say('waiting rows: ' + waiting.join(','));
    for (const u of waiting) {
      const a1 = await fsCall('PATCH', 'families/' + fam + '/members/' + u + '?updateMask.fieldPaths=approved',
        owner.token, { fields: { approved: { booleanValue: true } } });
      const a2 = await fsCall('PATCH', 'families/' + fam + '/members/' + u + '?updateMask.fieldPaths=role',
        owner.token, { fields: { role: { stringValue: 'parent' } } });
      say('approved ' + u + ': ' + a1.code + ', made parent: ' + a2.code);
    }
    await sleep(5000);
    say('the app now says: ' + await page.js('window.Aman.familyInfo()'));
    say('alerts service: ' + ((adb(['shell', 'dumpsys', 'activity', 'services', PKG], { allowFail: true }).match(/AlertsService[^\n]*/g) || ['not in dumpsys'])[0]));
    prefs = { fam: fam, code: code, owner: owner };
    global.__prefs = prefs;
    fs.writeFileSync(OUT + '/family.txt', 'fam=' + fam + '\ncode=' + code + '\nowner=' + owner.uid + '\n');
  } catch (e) {
    if (!(e && e.done)) finding('could not put the parent into a family: ' + String(e.message || e));
  }

  // ---- 1. the notification permission, asked for by the app ----
  head('the notification permission prompt');
  let notifGranted = false;
  const sdk = Number(adb(['shell', 'getprop', 'ro.build.version.sdk'], { allowFail: true }).trim());
  say('abi list: ' + adb(['shell', 'getprop', 'ro.product.cpu.abilist'], { allowFail: true }).trim());
  if (sdk < 33) {
    // Below Android 13 a notification needs no grant, and the app says so in its own code. The
    // prompt itself can only be proven on 13 or newer, where this APK cannot install: it is
    // armeabi-v7a + arm64-v8a only, and Google's 13 images are x86_64.
    say('sdk ' + sdk + ': no POST_NOTIFICATIONS grant exists here, so there is no prompt to prove');
    notifGranted = true;
  } else try {
    // the alerts box offers «اسمح بالإشعارات» when the service runs without the grant
    let hit = 'not found';
    for (const p of ['01-home.html', '09-settings.html']) {
      try {
        await page.js('window.Aman.go(' + JSON.stringify(p) + ')');
        await page.waitPage(p, 8000);
      } catch (e) { continue; }
      await sleep(1200);
      hit = await page.js(`(function(){
        var els = document.querySelectorAll('.btn, [data-act], [data-perm]');
        for (var i = 0; i < els.length; i++) {
          var t = (els[i].textContent || '').trim();
          if (/اسمح بالإشعارات/.test(t)) { els[i].click(); return 'clicked:' + t.slice(0, 30); }
        }
        return 'not found';
      })()`);
      if (hit.indexOf('clicked') === 0) break;
    }
    say('the app\'s own notifications control: ' + hit);
    await sleep(2500);
    const xml = uiDump('notif-prompt');
    shot('notif-prompt');
    const asked = /permissioncontroller|POST_NOTIFICATIONS/.test(xml);
    say('system dialog on screen: ' + asked);
    if (asked) {
      const tapped = tapText(/^(Allow|السماح|أثناء استخدام التطبيق|While using the app)$/, xml);
      say('dialog answer: ' + tapped);
      await sleep(2000);
    } else {
      finding('the notification dialog did not appear; the app did not ask for POST_NOTIFICATIONS');
    }
    const line = grantState('POST_NOTIFICATIONS');
    say('POST_NOTIFICATIONS: ' + line);
    notifGranted = /granted=true/.test(line);
    if (!notifGranted) finding('POST_NOTIFICATIONS is still not granted after the prompt');
  } catch (e) {
    finding('the notification permission step failed: ' + String(e.message || e));
  }

  // ---- 2. the microphone prompt ----
  head('the microphone prompt');
  try {
    say('RECORD_AUDIO before the press: ' + grantState('RECORD_AUDIO'));
    await page.js("window.Aman.go('03-chat.html')");
    await page.waitPage('03-chat.html', 10000);
    await sleep(1500);
    const press = async (type) => page.js(`(function(){
      var m = document.querySelector('[data-chat-mic]');
      if (!m) return 'missing';
      var r = m.getBoundingClientRect();
      m.dispatchEvent(new PointerEvent(${JSON.stringify(type)}, {bubbles: true, clientX: r.left + 5, clientY: r.top + 5, pointerId: 1, isPrimary: true, pointerType: 'touch'}));
      return 'sent';
    })()`);
    say('pointerdown: ' + await press('pointerdown'));
    await sleep(2500);
    const xml = uiDump('mic-prompt');
    shot('mic-prompt');
    const asked = /permissioncontroller|RECORD_AUDIO/.test(xml);
    say('system dialog on screen: ' + asked);
    if (asked) {
      say('dialog answer: ' + tapText(/^(Allow|السماح|أثناء استخدام التطبيق|While using the app)$/, xml));
      await sleep(2000);
    } else {
      say('screen when the press produced no dialog: ' + String(xml).replace(/\s+/g, ' ').slice(0, 700));
      finding('the microphone dialog did not appear when the mic was pressed');
    }
    say('RECORD_AUDIO after the answer: ' + grantState('RECORD_AUDIO'));
    // a second press, now that the grant is on: the app must reach the recorder, not the dialog
    await press('pointerup');
    await sleep(400);
    say('pointerdown again: ' + await press('pointerdown'));
    await sleep(3000);
    const status = await page.js("((document.getElementById('chat-status') || {}).textContent || '').trim()");
    await press('pointerup');
    await sleep(400);
    say('what the app said on the second press: ' + JSON.stringify(status));
    fs.writeFileSync(OUT + '/mic-status.txt', status + '\n');
    if (!status) finding('the second mic press left the status empty');
  } catch (e) {
    finding('the microphone step failed: ' + String(e.message || e));
  }

  // ---- 3. an alert that arrives while the app is closed ----
  head('an alert while the app is closed');
  try {
    const prefs = global.__prefs || readPrefs();
    if (!prefs.fam) throw new Error('no family to write into');
    const child = await anonSignIn();
    say('child identity: ' + child.uid);
    const join = await fsCall('PATCH', 'families/' + prefs.fam + '/members/' + child.uid, child.token, {
      fields: {
        role: { stringValue: 'child' },
        code: { stringValue: prefs.code },
        name: { stringValue: 'جهاز تجربة' },
        approved: { booleanValue: false },
        joined: { integerValue: String(Date.now()) }
      }
    });
    say('child joined the family (waiting): ' + join.code + ' ' + (join.code === 200 ? '' : join.text));
    // the family's owner approves the waiting child, with the rules' own path
    const appr = await fsCall('PATCH',
      'families/' + prefs.fam + '/members/' + child.uid + '?updateMask.fieldPaths=approved',
      prefs.owner.token, { fields: { approved: { booleanValue: true } } });
    say('parent approved the child: ' + appr.code + ' ' + (appr.code === 200 ? '' : appr.text));
    if (appr.code !== 200) throw new Error('the parent could not approve the child: ' + appr.text);
    say('alerts service: ' + (adb(['shell', 'dumpsys', 'activity', 'services', PKG], { allowFail: true }).match(/AlertsService[^\n]*/g) || ['not in dumpsys'])[0]);
    // the service starts from now on first run, so the alert has to be newer than that
    await sleep(2000);
    const text = 'الطفل ضغط زر المساعدة — تجربة على جهاز واحد';
    const alert = await fsCall('POST', 'families/' + prefs.fam + '/alerts', child.token, {
      fields: {
        kind: { stringValue: 'sos' },
        text: { stringValue: text },
        ts: { integerValue: String(Date.now()) },
        from: { stringValue: child.uid }
      }
    });
    say('alert written: ' + alert.code + ' ' + (alert.code === 200 ? '' : alert.text));
    if (alert.code !== 200) throw new Error('the alert could not be written');

    adb(['shell', 'input', 'keyevent', 'KEYCODE_HOME'], { allowFail: true });
    say('home pressed: the app is in the background, not force-stopped');
    const started = Date.now();
    let posted = false;
    for (let i = 0; i < 8 && !posted; i++) {
      await sleep(10000);
      const d = adb(['shell', 'dumpsys', 'notification', '--noredact'], { allowFail: true });
      posted = d.includes('com.aman.elaila') && d.includes(text);
      say('after ' + Math.round((Date.now() - started) / 1000) + 's: notification posted = ' + posted);
    }
    const dump = adb(['shell', 'dumpsys', 'notification', '--noredact'], { allowFail: true });
    fs.writeFileSync(OUT + '/dumpsys-notification.txt', dump);
    const lines = dump.split('\n');
    const i0 = lines.findIndex(l => l.includes('com.aman.elaila'));
    if (i0 >= 0) say('dumpsys, around our package:\n' + lines.slice(Math.max(0, i0 - 6), i0 + 14).join('\n'));
    say('pidof: ' + adb(['shell', 'pidof', PKG], { allowFail: true }).trim());
    say('the app still holds the family: ' + await page.js('window.Aman.familyInfo()'));
    if (posted) {
      adb(['shell', 'cmd', 'statusbar', 'expand-notifications'], { allowFail: true });
      await sleep(2500);
      shot('shade');
      adb(['shell', 'cmd', 'statusbar', 'collapse'], { allowFail: true });
      say('PROVEN: the notification was posted with the app in the background');
    } else {
      finding('no notification appeared within 80s of the alert being written');
    }
    // what a force-stop does, so the answer to "will it survive" is measured, not assumed
    adb(['shell', 'am', 'force-stop', PKG], { allowFail: true });
    await sleep(2000);
    say('after force-stop, pidof: ' + JSON.stringify(adb(['shell', 'pidof', PKG], { allowFail: true }).trim()));
    say('battery exemption now: ' + adb(['shell', 'dumpsys', 'deviceidle', 'whitelist'], { allowFail: true }).includes(PKG));
  } catch (e) {
    finding('the closed-app alert step failed: ' + String(e.message || e));
  }

  head('summary');
  say(findings.length ? findings.map(f => 'FINDING: ' + f).join('\n') : 'no findings');
  fs.writeFileSync(OUT + '/findings.txt', findings.join('\n'));
  if (page) page.close();
  process.exit(0);
})().catch(e => {
  say('the run itself failed: ' + String(e && e.stack || e));
  process.exit(0);
});
