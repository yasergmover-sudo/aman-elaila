// Drives the real app on the emulator and checks that every screen and every control does what
// its label says. No retries, no fixed sleeps standing in for a signal: each step waits for the
// state it expects, and a control that changes nothing is a failure unless it is on the short
// list of controls whose whole job is to open a system screen.
//
//   node tests/device/run.mjs [--json out.json]
import fs from 'fs';
import { adb, waitFor, sleep, Page, clearApp, fatals, PKG } from './lib/cdp.mjs';

const results = [];
let failed = 0;

function record(area, name, ok, detail) {
  results.push({ area, name, ok, detail: detail || '' });
  if (!ok) failed++;
  const mark = ok ? 'PASS' : 'FAIL';
  console.log(`${mark}  ${area}  ${name}${detail ? '  — ' + detail : ''}`);
}

/** A step that never comes back is a failure with a name, not a job that hangs until it is killed. */
function withTimeout(promise, ms, what) {
  let t;
  const guard = new Promise((_, reject) => {
    t = setTimeout(() => reject(new Error('did not finish within ' + Math.round(ms / 1000) + 's: ' + what)), ms);
  });
  return Promise.race([promise, guard]).finally(() => clearTimeout(t));
}

async function test(area, name, fn) {
  try {
    const detail = await withTimeout(Promise.resolve().then(fn), 60000, name);
    record(area, name, true, typeof detail === 'string' ? detail : '');
  } catch (e) {
    record(area, name, false, String(e.message || e).slice(0, 300));
  }
}

/** Controls whose job is to open a system screen; the assertion is that one really opens. */
const OPENS_SYSTEM_SCREEN = new Set(['data-perm', 'data-prot-admin']);

/** Controls that only answer a press and hold. The mic listens on pointerdown/pointerup, not on
 *  click, so a click reaches no handler at all and the screen stays exactly as it was - which the
 *  sweep used to read as a dead control. The assertion is what a person would see: press, hold
 *  until the app says it is recording, let go, and read what it says then. */
const HOLD = new Set(['data-chat-mic']);

/** Controls that redraw the screen from the state it already holds. With nothing new to show,
 *  a correct refresh changes nothing, so the assertion is that it runs cleanly and leaves the
 *  screen intact - not that something moved. (Whether it should say "بيتحدّث…" is a separate
 *  question about the app's manners, and it is written down in docs/releases/0.7.9.md.) */
const REFRESHES = new Set(['data-refresh-limits', 'data-prot-refresh', 'data-sc-refresh',
  // the map's zoom and recentre redraw tiles and pins from the state the page already holds:
  // same note, same list, same words, only the drawing moves. A tap passes if it runs cleanly
  // and leaves the screen intact - the same rule the refresh buttons above follow.
  'data-map-zoom', 'data-map-recentre']);

/** What each tapped control has to do in Java. A tap passes only if the bridge recorded the call:
 *  a status line that changes while the call was dropped is exactly the bug this catches. */
const BRIDGE_CALL = {
  'data-sw': 'setSwitch', 'data-skin': 'setSkin', 'data-skin-name': 'setSkinName',
  'data-cmd': 'remoteCmd', 'data-retention': 'setRetention', 'data-wipe': 'wipeRecords',
  'data-checkin': 'checkIn', 'data-ping': 'ping', 'data-chat-send': 'net:send',
  'data-go': 'go', 'data-nav': 'go', 'data-intro-start': 'introSeen',
  'data-prot-admin': 'askAdmin', 'data-prot-hide': 'setHidden',
  'data-refresh-limits': 'net:usageChild', 'data-wz-skip': 'wizardDone',
  'data-fc-rotate': 'rotateCode',
  'data-wz-create': 'net:create', 'data-fam-join': 'net:join'
};

const TABS = { map: '01-home.html', chat: '03-chat.html', bell: '04-alerts.html', set: '09-settings.html' };

const state = () => `JSON.stringify((function(){
  var s = { page: location.pathname.split('/').pop(),
            text: document.body ? document.body.innerText.length : -1,
            html: document.body ? document.body.innerHTML.length : -1,
            vals: [].map.call(document.querySelectorAll('input,select,textarea'), function(e){ return e.value; }).join('|'),
            cls: document.body ? document.body.className : '' };
  try { s.info = window.Aman ? window.Aman.info() : 'no bridge'; } catch (e) { s.info = 'threw'; }
  try { s.switches = window.Aman ? window.Aman.switches() : ''; } catch (e) { s.switches = 'threw'; }
  return s;
})())`;

async function fingerprint(page) {
  return page.js(state());
}

async function resumedActivity() {
  const out = adb(['shell', 'dumpsys', 'activity', 'activities'], { allowFail: true });
  const m = out.match(/mResumedActivity.*?([\w.]+\/[\w.$]+)/);
  return m ? m[1] : '';
}

async function main() {
  console.log('== device suite ==');
  console.log(adb(['shell', 'getprop', 'ro.build.version.sdk']).trim() + ' / ' + adb(['shell', 'getprop', 'ro.product.model']).trim());

  // ---- boot ----
  clearApp();
  // The mic asks Android for RECORD_AUDIO the first time it is pressed. While that grant is
  // pending, the phone shows a system dialog and the page changes nothing, so a sweep that never
  // grants it cannot tell a working mic from a dead one. clearApp() wipes runtime grants, so the
  // grant has to sit after it.
  adb(['shell', 'pm', 'grant', PKG, 'android.permission.RECORD_AUDIO'], { allowFail: true });
  let page = await Page.attach();

  await test('boot', 'first launch shows the role picker', async () => {
    await page.waitPage('00-role.html');
    return await page.pageName();
  });

  await test('boot', 'role picker offers both roles and they are labelled', async () => {
    const n = await page.js("document.querySelectorAll('[data-role]').length");
    if (n !== 2) throw new Error('expected 2 role cards, found ' + n);
    const labels = await page.js("[].map.call(document.querySelectorAll('[data-role]'),function(e){return (e.innerText||'').slice(0,20)})");
    if (!labels.every(t => t.length > 5)) throw new Error('a role card has no text');
    return labels.join(' | ');
  });

  await test('boot', 'choosing the parent role stores it and opens the map home', async () => {
    await page.click('[data-role="parent"]');
    // first run lands on the setup wizard by design; skipping it must land on the parent's map
    await page.waitPage('19-wizard.html');
    await waitFor(async () => await page.js("!!document.querySelector('[data-wz-skip]')"), 'the wizard to be ready', 5000);
    await page.click('[data-wz-skip]');
    await page.waitPage('01-home.html');
    const info = JSON.parse(await page.js('window.Aman.info()'));
    if (info.role !== 'parent') throw new Error('role is ' + info.role);
    return 'role=parent';
  });

  // ---- which bridge calls answer at all ----
  await test('bridge', 'the bridge answers every call the UI makes', async () => {
    const probe = await page.js(`(function(){
      var out = [];
      try { out.push('info=' + String(window.Aman.info()).slice(0, 80)); }
      catch (e) { out.push('info THREW ' + e.message); }
      try { out.push('perm=' + String(window.Aman.perm('location')).slice(0, 40)); }
      catch (e) { out.push('perm THREW ' + e.message); }
      try { out.push('go=' + String(window.Aman.go('01-home.html'))); }
      catch (e) { out.push('go THREW ' + e.message); }
      return out.join(' | ');
    })()`);
    console.log('BRIDGE PROBE: ' + probe);
    return probe;
  });

  // ---- every page loads cleanly ----
  const pages = fs.readdirSync('app/assets/www').filter(f => f.endsWith('.html')).sort();
  for (const p of pages) {
    await test('screens', 'loads with no script error: ' + p, async () => {
      page.errors.length = 0;
      await page.js('window.Aman.go(' + JSON.stringify(p) + ')');
      await page.waitPage(p);
      await sleep(250);
      if (page.errors.length) throw new Error('page error: ' + page.errors.join(' / '));
      const bodyLen = await page.js('document.body.innerText.trim().length');
      if (bodyLen < 20) throw new Error('page rendered almost nothing (' + bodyLen + ' chars)');
      return bodyLen + ' chars';
    });
  }

  // ---- real screenshots of the real build, for the README ----
  await test('screens', 'captures the screens the README shows', async () => {
    fs.mkdirSync('build/shots', { recursive: true });
    const shots = {
      parent: ['01-home.html', '03-chat.html', '04-alerts.html', '05-control.html', '06-zones.html',
               '07-screentime.html', '08-weekly.html', '09-settings.html', '12-history.html',
               '13-setup.html', '14-family.html', '16-gallery.html', '18-selfcheck.html', '19-wizard.html'],
      child: ['10-child-home.html', '11-consent.html', '15-child-intro.html']
    };
    let n = 0;
    for (const role of ['parent', 'child']) {
      await page.js('window.Aman.setRole(' + JSON.stringify(role) + ')');
      for (const name of shots[role]) {
        await page.js('window.Aman.go(' + JSON.stringify(name) + ')');
        await page.waitPage(name);
        await sleep(400);
        await page.shot('build/shots/' + name.replace('.html', '.png'));
        n++;
      }
    }
    await page.js('window.Aman.setRole("parent")');
    return n + ' screenshots';
  });

  await test('screens', 'a refused read is shown as a refusal on every screen that can be refused', async () => {
    // drive the real screen with a refused payload, then with an empty success, and compare what
    // the screen says. A screen that forgot to ask netRefused still passes a helper-only test,
    // which is why this one goes through the screen itself.
    const cases = [
      ['05-control.html', 'devices-live', 'net:devices', {}],
      ['03-chat.html', 'chat-live', 'net:messages', {}],
      ['04-alerts.html', 'alerts-live', 'net:alerts', {}],
      ['04-alerts.html', 'notif-live', 'net:notifs', {}],
      ['12-history.html', 'trail-live', 'net:history', {}],
      ['08-weekly.html', 'week-live', 'net:history', {}],
      ['16-gallery.html', 'gal-grid', 'net:gallery', {}],
      ['07-screentime.html', 'limit-apps', 'net:usageChild', {}]
    ];
    const seen = [];
    for (const [pageName, boxId, ev, emptyPayload] of cases) {
      await page.js('window.Aman.setRole("parent")');
      await page.js('window.Aman.go(' + JSON.stringify(pageName) + ')');
      await page.waitPage(pageName);
      await sleep(250);
      const refused = await page.js(`(function(){
        window.amanEvent(${JSON.stringify(ev)}, JSON.stringify({ ok: false, error: 'permission' }));
        var e = document.getElementById(${JSON.stringify(boxId)});
        return e ? (e.innerText || '') : 'no box';
      })()`);
      if (refused.indexOf('رفض') < 0) throw new Error(pageName + ' ' + boxId + ' showed: ' + String(refused).slice(0, 80));
      const empty = await page.js(`(function(){
        window.amanEvent(${JSON.stringify(ev)}, JSON.stringify(${JSON.stringify(emptyPayload)}));
        var e = document.getElementById(${JSON.stringify(boxId)});
        return e ? (e.innerText || '') : 'no box';
      })()`);
      if (empty.indexOf('رفض') >= 0) throw new Error(pageName + ' ' + boxId + ' called an empty result a refusal');
      seen.push(boxId);
    }
    return seen.length + ' screens tell a refusal from an empty result';
  });

  // ---- bridge contracts ----
  await page.js('window.Aman.go("01-home.html")');
  await page.waitPage('01-home.html');

  await test('bridge', 'info() reports the version, role and device', async () => {
    const i = JSON.parse(await page.js('window.Aman.info()'));
    if (!i.version || !i.role) throw new Error('missing fields: ' + JSON.stringify(i));
    return 'v' + i.version + ' role=' + i.role;
  });

  await test('bridge', 'perm() answers with a real grant state', async () => {
    const j = JSON.parse(await page.js('window.Aman.perm("location")'));
    if (typeof j.granted !== 'boolean') throw new Error('granted is not a boolean: ' + JSON.stringify(j));
    return 'location granted=' + j.granted;
  });

  await test('bridge', 'a switch flips and stays flipped', async () => {
    const before = JSON.parse(await page.js('window.Aman.switches()'));
    const key = 'location';
    const was = before[key] !== false;
    await page.js('window.Aman.setSwitch("' + key + '",' + (!was) + ')');
    const now = JSON.parse(await page.js('window.Aman.switches()'));
    if ((now[key] !== false) !== (!was)) throw new Error('switch did not change: ' + JSON.stringify(now));
    await page.js('window.Aman.setSwitch("' + key + '",' + was + ')');
    return key + ' ' + was + ' -> ' + (!was);
  });

  await test('bridge', 'the family log records what the app does', async () => {
    const before = await page.js('window.Aman.log()');
    await page.js('window.Aman.addLog("اختبار السجل")');
    const after = await page.js('window.Aman.log()');
    if (after.length <= before.length) throw new Error('log did not grow');
    return before.length + ' -> ' + after.length;
  });

  await test('bridge', 'a zone can be added and removed', async () => {
    await page.js('window.Aman.addZone("بيت",150,30.05,31.24)');
    await waitFor(async () => JSON.parse(await page.js('window.Aman.zones()')).items.length === 1, 'the zone to be stored');
    await page.js('window.Aman.removeZone("بيت")');
    await waitFor(async () => JSON.parse(await page.js('window.Aman.zones()')).items.length === 0, 'the zone to be removed');
    return 'add then remove';
  });

  await test('bridge', 'protection() answers with a state object', async () => {
    const j = JSON.parse(await page.js('window.Aman.protection()'));
    if (!('on' in j) && !('admin' in j) && Object.keys(j).length === 0) throw new Error('empty: ' + JSON.stringify(j));
    return Object.keys(j).join(',');
  });

  await test('bridge', 'a ping does not crash and the service survives it', async () => {
    page.errors.length = 0;
    await page.js('window.Aman.ping()');
    await sleep(1200);
    if (page.errors.length) throw new Error(page.errors.join(' / '));
    const alive = adb(['shell', 'pidof', PKG], { allowFail: true }).trim();
    if (!alive) throw new Error('the app process died');
    return 'pid ' + alive.split(/\s+/)[0];
  });

  // ---- controls ----
  const controls = JSON.parse(fs.readFileSync('tests/device/controls.json', 'utf8'));
  const byPage = {};
  // The role buttons on 00-role.html are not ordinary controls: tapping one changes the role
  // stored on the device for everything that runs afterwards. On 17 Dec the sweep tapped the
  // child button, the device became a child device, and the next 117 parent-page tests were
  // correctly refused, which looked like 117 app failures. The boot group already proves the
  // parent button works, so the sweep leaves these two alone.
  for (const c of controls) {
    if (c.attr === 'data-role') continue;
    (byPage[c.page] = byPage[c.page] || []).push(c);
  }

  for (const [pageName, list] of Object.entries(byPage)) {
    await test('controls', 'open ' + pageName, async () => {
      page.errors.length = 0;
      // a parent page only opens for a parent device; put the role back if a stray tap moved it
      await page.js('window.Aman.setRole("parent")');
      await page.js('window.Aman.go(' + JSON.stringify(pageName) + ')');
      await page.waitPage(pageName);
      await sleep(200);
      if (page.errors.length) throw new Error(page.errors.join(' / '));
      return list.length + ' controls';
    });

    for (const c of list) {
      const sel = c.attr
        ? `[${c.attr}="${c.value}"]`
        : (c.id ? '#' + c.id : null);
      if (!sel) continue;
      const label = (c.label || c.id || c.attr).slice(0, 40);

      await test('control', pageName + ' · ' + label + ' (' + (c.attr || '#' + c.id) + ')', async () => {
        page.errors.length = 0;
        // stay on the page the control lives on
        const here = await page.pageName();
        if (here !== pageName) { await page.js('window.Aman.go(' + JSON.stringify(pageName) + ')'); await page.waitPage(pageName); }

        await waitFor(async () => await page.js('!!document.querySelector(' + JSON.stringify(sel) + ')'),
          'the control to appear', 4000).catch(() => null);
        // the status lines keep whatever the last tap wrote, so a second tap in the same card
        // writes the same words again and looks like nothing happened. Empty them first.
        await page.js('(function(){["remote-note","retention-note","skin-note","checkin-note","prot-note","sc-note"].forEach(function(id){var e=document.getElementById(id);if(e)e.textContent="";});return 1;})()').catch(() => null);
        const before = await fingerprint(page);
        await page.js('window.Aman.clearCalls && window.Aman.clearCalls()').catch(() => null);
        // a send button with an empty box sends nothing, by design: give it something to send
        if (sel === '[data-chat-send]') {
          await page.js(`(function(){var i=document.getElementById('chat-input');if(i&&!i.value){i.value='اختبار';i.dispatchEvent(new Event('input',{bubbles:true}));}return 1;})()`).catch(() => null);
        }
        const isHold = HOLD.has(c.attr);
        const clicked = await page.js(`(function(){
          var e = document.querySelector(${JSON.stringify(sel)});
          if (!e) return 'missing';
          // a text field's job is to take text, not to be tapped: typing is what it must do
          // a control that is not shown in this state cannot be tapped by anyone
          if (e.offsetParent === null && e.tagName !== 'BODY') return 'hidden';
          if (e.tagName === 'INPUT' || e.tagName === 'TEXTAREA') {
            e.focus();
            e.value = 'اختبار';
            e.dispatchEvent(new Event('input', { bubbles: true }));
            e.dispatchEvent(new Event('change', { bubbles: true }));
            return 'typed';
          }
          if (${isHold ? 'true' : 'false'}) {
            // press and hold: the release is dispatched below, after the app has answered
            e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
            return 'holding';
          }
          e.click();
          return 'ok';
        })()`);
        if (clicked === 'missing') throw new Error('control not found: ' + sel);
        if (clicked === 'hidden') return 'hidden in this state, nothing to tap';
        if (clicked === 'holding') {
          const said = 'function(){var s=document.getElementById("chat-status");return s?(s.textContent||"").trim():"";}';
          // Let go the moment the app says anything, not on a stopwatch: the clip's length is
          // counted from when the recorder starts, so releasing one poll after that keeps it
          // under the app's own 700ms floor and nothing is ever uploaded.
          const during = await waitFor(async () => (await page.js('(' + said + ')()')) || false,
            'the mic to say it is recording', 4000).catch(() => '');
          await page.js(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(e)e.dispatchEvent(new PointerEvent('pointerup',{bubbles:true}));return 1;})()`);
          await sleep(400);
          const after = await page.js('(' + said + ')()');
          if (!during && !after) throw new Error('the hold left the screen silent: the mic said nothing');
          return 'held: ' + (during || '(silent)') + ' -> ' + (after || '(silent)');
        }
        if (c.attr === 'data-wipe') {
          // first tap asks, second confirms; the call only happens on the confirmation
          await page.js(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(e)e.click();return 1;})()`);
          await sleep(300);
        }

        if (OPENS_SYSTEM_SCREEN.has(c.attr)) {
          const act = await waitFor(async () => {
            const a = await resumedActivity();
            return a && !a.startsWith(PKG) ? a : false;
          }, 'a system screen to open', 8000);
          adb(['shell', 'input', 'keyevent', '4'], { allowFail: true });   // back to the app
          await sleep(600);
          return 'opened ' + act.split('/')[0];
        }

        // a tab that points at the page we are already on has nowhere to go
        if (c.attr === 'data-nav' && TABS[c.value] === pageName) {
          const here = await page.pageName();
          if (here !== pageName) throw new Error('left ' + pageName + ' for ' + here);
          return 'already on this tab, nothing to open';
        }

        // did the tap reach Java at all? a changed line of text is not proof, a recorded call is
        const want = BRIDGE_CALL[c.attr];
        if (want) {
          const calls = JSON.parse(await page.js('window.Aman.calls()'));
          if (!calls.some(k => k === want || k.indexOf(want + ':') === 0)) {
            throw new Error('the bridge was never called: expected ' + want + ', the page made ' + (calls.join(',') || 'no call at all'));
          }
        }

        if (REFRESHES.has(c.attr)) {
          await sleep(800);
          if (page.errors.length) throw new Error('page error: ' + page.errors.join(' / '));
          const len = await page.js('document.body.innerText.trim().length');
          if (len < 20) throw new Error('the screen went blank after the refresh (' + len + ' chars)');
          return 'refreshed, screen still shows ' + len + ' chars';
        }

        // the app must react: a new page, new text, or a changed bridge state
        const changed = await waitFor(async () => {
          // the document can be mid-swap: no body yet, so the read throws. That is the page
          // changing, not the app sitting still, so keep polling instead of failing here.
          let now = null;
          try { now = await fingerprint(page); } catch (e) { return false; }
          if (now !== before) return now;
          return false;
        }, 'the app to react to ' + label, 6000).catch(() => null);

        if (!changed) {
          // say what the control itself looks like now: a control that rewrote its own label
          // did react, and the sweep is only failing to see it
          const now = await page.js('(function(){var e=document.querySelector(' + JSON.stringify(sel) + ');return e ? (e.textContent || "").trim().slice(0, 40) : "gone";})()').catch(() => 'unreadable');
          throw new Error('nothing changed after the tap (control now says: ' + now + ')');
        }
        if (page.errors.length) throw new Error('page error: ' + page.errors.join(' / '));
        const wasPage = JSON.parse(before).page, nowPage = JSON.parse(changed).page;
        return wasPage === nowPage ? 'state changed on ' + nowPage : 'navigated ' + wasPage + ' -> ' + nowPage;
      });
    }
  }

  // ---- lifecycle: work that lands after the screen is gone ----
  await test('lifecycle', 'a background call that finishes after the screen is gone does not crash', async () => {
    await page.js('window.Aman.go("01-home.html")');
    await page.waitPage('01-home.html');
    adb(['logcat', '-c'], { allowFail: true });
    // fire work that returns on a background thread, then leave the screen immediately
    await page.js('window.Aman.net("state","{}")');
    adb(['shell', 'input', 'keyevent', '4'], { allowFail: true });
    await sleep(2500);
    const bad = fatals();
    if (bad.length) throw new Error(bad[0].slice(0, 200));
    const alive = adb(['shell', 'pidof', PKG], { allowFail: true }).trim();
    if (!alive) throw new Error('the app died after the screen went away');
    page = await Page.attach();
    return 'process alive, no fatal';
  });

  await test('lifecycle', 'the app survives going to the background and coming back', async () => {
    adb(['shell', 'input', 'keyevent', '3'], { allowFail: true });   // home
    await sleep(1200);
    adb(['shell', 'am', 'start', '-n', PKG + '/.MainActivity'], { allowFail: true });
    await waitFor(async () => (await page.pageName()).endsWith('.html'), 'the app to come back');
    const bad = fatals();
    if (bad.length) throw new Error(bad[0].slice(0, 200));
    return await page.pageName();
  });

  // ---- the child service ----
  await test('service', 'startTracking starts the foreground service, stopTracking stops it', async () => {
    adb(['shell', 'pm', 'grant', PKG, 'android.permission.ACCESS_FINE_LOCATION'], { allowFail: true });
    adb(['shell', 'pm', 'grant', PKG, 'android.permission.ACCESS_COARSE_LOCATION'], { allowFail: true });
    // only a child device tracks, and only after the child's own consent: consent() is what
    // starts the service now, so this is the path a real child takes
    await page.js('window.Aman.setRole("child")');
    await page.js('window.Aman.consent("location", true)');
    await waitFor(() => /ChildService/.test(adb(['shell', 'dumpsys', 'activity', 'services', PKG], { allowFail: true })), 'the service to start', 15000);
    await page.js('window.Aman.consent("location", false)');   // taking consent back stops it
    await page.js('window.Aman.setRole("parent")');
    await waitFor(() => !/ServiceRecord.*ChildService/.test(adb(['shell', 'dumpsys', 'activity', 'services', PKG], { allowFail: true })), 'the service to stop', 15000);
    return 'started then stopped';
  });

  await test('service', 'nothing was left ringing or scheduled after the service stopped', async () => {
    const bad = fatals();
    if (bad.length) throw new Error(bad[0].slice(0, 200));
    const s = adb(['shell', 'dumpsys', 'activity', 'services', PKG], { allowFail: true });
    if (/ChildService/.test(s)) throw new Error('service still running after stop');
    return 'clean';
  });

  // ---- summary ----
  const md = ['# نتيجة الاختبار على الجهاز', '',
    '| المجال | الاختبار | النتيجة | التفاصيل |', '|---|---|---|---|',
    ...results.map(r => `| ${r.area} | ${r.name.replace(/\|/g, '/')} | ${r.ok ? 'نجح' : '**فشل**'} | ${String(r.detail).replace(/\|/g, '/')} |`)];
  fs.mkdirSync('build', { recursive: true });
  fs.writeFileSync('build/device-results.md', md.join('\n') + '\n');
  const arg = process.argv.indexOf('--json');
  if (arg > 0) fs.writeFileSync(process.argv[arg + 1], JSON.stringify(results, null, 1));

  console.log(`\n${results.length - failed}/${results.length} passed`);
  page.close();
  process.exit(failed ? 1 : 0);
}

main().catch(e => { console.error('suite crashed: ' + (e.stack || e)); process.exit(2); });
