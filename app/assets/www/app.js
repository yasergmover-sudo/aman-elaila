(function () {
  // 1.2.0: منطقة التمرير بتاخد فوكس، عشان الكيبورد وقارئ الشاشة يقدروا يوصلوا لباقي المحتوى
  function focusableScroll() {
    var els = document.querySelectorAll('.body');
    for (var i = 0; i < els.length; i++) {
      if (!els[i].hasAttribute('tabindex')) els[i].setAttribute('tabindex', '0');
    }
  }
  // app.js is loaded in <head>, so the body does not exist yet: wait for it
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', focusableScroll);
  else focusableScroll();
  var TABS = { map: '01-home.html', chat: '03-chat.html', bell: '04-alerts.html', set: '09-settings.html' };

  function bridge() { return window.Aman || null; }

  /** The child home's «الموقع شغال» line was hard-coded; it says what the app actually holds. */
  function paintTracking() {
    var nodes = document.querySelectorAll('[data-fact="tracking"]');
    if (!nodes.length) return;
    var b = bridge();
    var on = false;
    try { on = !!(JSON.parse(b.info()).tracking); } catch (e) { }
    for (var i = 0; i < nodes.length; i++) nodes[i].textContent = on ? 'الموقع شغال' : 'الموقع مقفول';
    // consent given but nothing being sent is the case a child cannot see on his own: the
    // Android permission is the missing piece, and the consents screen is where he fixes it
    var note = document.getElementById('checkin-note');
    if (note && !on) {
      var said = false;
      try { said = !!JSON.parse(b.switches()).consent_location; } catch (e2) { }
      note.textContent = said ? 'مشاركة الموقع مقفولة — افتح «الموافقات» واسمح بالموقع.' : '';
    }
  }

  function paintPerms() {
    var b = bridge();
    if (!b) return;
    var nodes = document.querySelectorAll('[data-perm]');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i], key = el.getAttribute('data-perm');
      var chip = el.querySelector('[data-state]');
      if (!chip || key === 'app') continue;
      var ok = false;
      try { ok = JSON.parse(b.perm(key)).granted === true; } catch (e) { }
      chip.textContent = ok ? 'مسموح' : 'مش مسموح';
      chip.className = 'chip ' + (ok ? 'teal' : 'amber');
    }
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;

    var nav = t.closest('[data-nav]');
    if (nav) {
      var page = TABS[nav.getAttribute('data-nav')];
      if (page && bridge()) { e.preventDefault(); bridge().go(page); }
      return;
    }

    var go = t.closest('[data-go]');
    if (go && bridge()) { e.preventDefault(); bridge().go(go.getAttribute('data-go')); return; }

    var role = t.closest('[data-role]');
    if (role && bridge()) {
      e.preventDefault();
      var r = role.getAttribute('data-role');
      bridge().setRole(r);   // the role, and nothing else: tracking waits for consent and the Android permission
      var seen = false;
      try { seen = bridge().wizardSeen && bridge().wizardSeen(); } catch (e) { }
      bridge().go(seen ? '' : '19-wizard.html');
      return;
    }

    var hretry = t.closest('[data-home-retry]');
    if (hretry) { e.preventDefault(); homeStart(); return; }

    var bg = t.closest('[data-bg-alerts]');
    if (bg && bridge()) {
      e.preventDefault();
      var act = bg.getAttribute('data-bg-alerts');
      if (act === 'perm') bridge().request('notifications');
      else if (act === 'battery') bridge().openSetting('battery');
      else bridge().setAlerts(act === 'on');
      setTimeout(paintBgAlerts, 800);
      return;
    }

    var perm = t.closest('[data-perm]');
    if (perm && bridge()) {
      e.preventDefault();
      var k = perm.getAttribute('data-perm');
      if (k === 'app') { bridge().openSetting('app'); return; }
      if (k === 'a11y') { bridge().openSetting('a11y'); return; }
      bridge().request(k);
      setTimeout(paintPerms, 1500);
      return;
    }
  }, true);

  /**
   * «التنبيهات والتطبيق مقفول»: الحالة الحقيقية للخدمة اللي في الخلفية، مش وعد.
   * كل واحد من التلاتة بيمنع التنبيه من إنه يوصل: الخدمة نفسها، وإذن الإشعارات،
   * واستثناء البطارية (النظام بيسيب الواك لوك وبيوقف الشغل في وضع النوم).
   */
  function paintBgAlerts() {
    var box = document.getElementById('bg-alerts');
    if (!box) return;
    var b = bridge();
    if (!b || !b.alertsState) return;
    var st = {};
    try { st = JSON.parse(b.alertsState()); } catch (e) { return; }
    var chip = document.getElementById('bg-alerts-chip');
    var btn = document.getElementById('bg-alerts-btn');
    function setChip(text, cls) { if (chip) { chip.textContent = text; chip.className = 'chip ' + cls; } }
    function setBtn(show, label, act) {
      if (!btn) return;
      btn.style.display = show ? 'flex' : 'none';
      btn.textContent = label;
      btn.setAttribute('data-bg-alerts', act);
    }
    if (st.role === 'child' || !st.family) {
      setChip('—', '');
      box.textContent = 'الشاشة دي لموبايل ولي الأمر. التطبيق ده لسه مش مربوط بعيلة.';
      setBtn(false, '', 'on');
      return;
    }
    if (st.running && st.notifPerm && st.batteryExempt) {
      setChip('شغالة', 'teal');
      box.textContent = 'التنبيهات بتوصل وانت مش فاتح التطبيق: SOS، والبطارية، والخروج من منطقة، والرسايل.';
      setBtn(true, 'اقفل التنبيهات', 'off');
      return;
    }
    if (st.running && !st.notifPerm) {
      setChip('محتاجة إذن', 'amber');
      box.textContent = 'الخدمة شغالة، بس أندرويد مش سامح للتطبيق يعرض إشعارات، فالتنبيه مش هيوصلك.';
      setBtn(true, 'اسمح بالإشعارات', 'perm');
      return;
    }
    if (st.running && !st.batteryExempt) {
      setChip('ممكن تتوقف', 'amber');
      box.textContent = 'شغالة دلوقتي، بس لما الموبايل ينام النظام بيوقفها. عشان كده محتاجة استثناء البطارية.';
      setBtn(true, 'اسمح باستثناء البطارية', 'battery');
      return;
    }
    setChip('مقفولة', 'amber');
    box.textContent = st.wanted === false
      ? 'قافل التنبيهات بنفسك. وهي مقفولة، مفيش حاجة هتوصلك وانت مش فاتح التطبيق.'
      : 'التنبيهات مش بتوصل وانت مش فاتح التطبيق.';
    setBtn(true, 'شغّل التنبيهات', 'on');
  }

  function paintSwitches() {
    var b = bridge();
    if (!b || !b.switches) return;
    var sw = {};
    try { sw = JSON.parse(b.switches()); } catch (e) { }
    var els = document.querySelectorAll('[data-sw-ind]');
    for (var i = 0; i < els.length; i++) {
      var k = els[i].getAttribute('data-sw-ind');
      els[i].className = 'sw' + (sw[k] ? ' on' : '');
    }
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var mr = t.closest('[data-mrole]');
    if (mr && bridge() && bridge().net) {
      e.preventDefault();
      var now = mr.getAttribute('data-mrole-now');
      mr.textContent = '…';
      bridge().net('setMemberRole', JSON.stringify({ uid: mr.getAttribute('data-mrole'), role: now === 'parent' ? 'child' : 'parent' }));
      return;
    }
    var rj = t.closest('[data-reject]');
    if (rj && bridge() && bridge().net) {
      e.preventDefault();
      rj.textContent = '…';
      bridge().net('removeMember', JSON.stringify({ uid: rj.getAttribute('data-reject') }));
      return;
    }
    var ap = t.closest('[data-approve]');
    if (ap && bridge() && bridge().net) {
      e.preventDefault();
      ap.textContent = 'بنوافق…';
      bridge().net('approveMember', JSON.stringify({ uid: ap.getAttribute('data-approve'), on: true }));
      return;
    }
    var row = t.closest('[data-sw]');
    if (!row) return;
    var b = bridge();
    if (!b || !b.setSwitch) return;
    e.preventDefault();
    var k = row.getAttribute('data-sw');
    var cur = false;
    try { cur = !!JSON.parse(b.switches())[k]; } catch (err) { }
    b.setSwitch(k, !cur);
    if (!cur && b.addLog) b.addLog('switch_' + k);
    paintSwitches();
    if (b.settingsPush) b.settingsPush('');
  }, true);

  function paintZones() {
    var b = bridge();
    var box = document.getElementById('zone-list');
    if (!box) return;
    var items = [];
    try { items = (JSON.parse(b.zones()).items) || []; } catch (e) { }
    if (!items.length) {
      box.innerHTML = 'مفيش مناطق لسه. اكتب اسم ودوس «أضف هنا».';
      return;
    }
    var h = '';
    for (var i = 0; i < items.length; i++) {
      var z = items[i] || {};
      h += '<div style="display:flex;align-items:center;gap:8px;padding:7px 0;border-bottom:1px solid var(--line)">' +
        '<div class="grow"><div style="font-size:12.5px;font-weight:700;color:var(--ink)">' + esc(z.name || '') + '</div>' +
        '<div style="font-size:10.5px;color:var(--ink3);margin-top:2px">' + esc(ar(z.r || 300)) + ' متر</div></div>' +
        '<div class="btn ghost sm" data-zone-del="' + esc(z.name || '') + '" style="height:28px;padding:0 10px;font-size:11px">امسح</div></div>';
    }
    box.innerHTML = h;
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var add = t.closest('[data-zone-add]');
    if (add && bridge() && bridge().addZone) {
      e.preventDefault();
      var inp = document.getElementById('zone-name');
      var name = inp ? inp.value.trim() : '';
      var note = document.getElementById('zone-note');
      if (!name) { if (note) note.textContent = 'اكتب اسم المنطقة الأول.'; return; }
      if (note) note.textContent = 'بنحفظ المنطقة…';
      bridge().addZone(name, 300, '', '');
      return;
    }
    var del = t.closest('[data-zone-del]');
    if (del && bridge() && bridge().removeZone) {
      e.preventDefault();
      bridge().removeZone(del.getAttribute('data-zone-del'));
      return;
    }
  }, true);

  function paintConsent() {
    var b = bridge();
    if (!b || !b.switches) return;
    var sw = {};
    try { sw = JSON.parse(b.switches()); } catch (e) { }
    var els = document.querySelectorAll('[data-consent-sw]');
    for (var i = 0; i < els.length; i++) {
      var k = els[i].getAttribute('data-consent-sw');
      els[i].className = 'sw' + (sw['consent_' + k] ? ' on' : '');
    }
    var rows = document.querySelectorAll('[data-consent]');
    for (var j = 0; j < rows.length; j++) {
      var key = rows[j].getAttribute('data-consent');
      var note = rows[j].querySelector('[data-consent-note]');
      if (note) note.textContent = sw['consent_' + key] ? 'موافق' : 'مش موافق';
    }
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var row = t.closest('[data-consent]');
    if (!row) return;
    var b = bridge();
    if (!b || !b.consent) return;
    e.preventDefault();
    var key = row.getAttribute('data-consent');
    var cur = false;
    try { cur = !!JSON.parse(b.switches())['consent_' + key]; } catch (err) { }
    b.consent(key, !cur);
    if (!cur && key === 'notif' && b.pushNotifsNow) b.pushNotifsNow();
    // 1.2.1: the child's yes for location is what starts the tracking service (Bridge.consent
    // starts it and Prefs.trackingConsented gates every path that could). Nothing used to offer
    // that yes at all, so a child could be approved and still never send a fix.
    if (key === 'location') {
      if (!cur) {
        if (b.request) b.request('location');
        if (b.startTracking) b.startTracking();
      } else if (b.stopTracking) b.stopTracking();
      paintTracking();
    }
    setTimeout(paintConsent, 400);
  }, true);

  document.addEventListener('DOMContentLoaded', function () {
    var b = bridge();
    if (!b) return;
    paintPerms();
    paintConsent();
    paintTracking();
    paintSwitches();
    paintProtection();
    if (document.getElementById('limit-apps')) limitsLocalPaint();
    paintNsfw();
    paintSelfCheck();
    try {
      var info = JSON.parse(b.info());
      fill('model', info.model);
      fill('battery', info.battery >= 0 ? ar(info.battery) + '٪' : '—');
      fill('android', 'أندرويد ' + info.android);
      fill('role', info.role === 'child' ? 'طفل' : 'ولي أمر');
      // the settings screen showed «نسخة —» and «الإصدار —»: the version was never painted
      fill('version', info.version);
    } catch (err) { }
    if (b.net) {
      b.net('state', '{}');
      if (document.getElementById('fam-status-card')) b.net('joinState', '{}');
      if (document.getElementById('child-switch')) b.net('children', '{}');
      if (document.getElementById('chat-live')) { b.net('members', '{}'); setInterval(function () { if (bridge() && bridge().net) bridge().net('messages', '{}'); }, 10000); }
      if (document.getElementById('alerts-live')) setInterval(function () {
        if (!bridge() || !bridge().net) return;
        bridge().net('alerts', '{}'); bridge().net('notifs', '{}'); bridge().net('comms', '{}');
      }, 30000);
      if (document.getElementById('chat-live')) b.net('messages', '{}');
      if (document.getElementById('notif-live')) b.net('notifs', '{}');
      if (document.getElementById('gal-grid')) b.net('gallery', '{}');
      if (document.getElementById('bg-alerts')) paintBgAlerts();
      if (document.getElementById('alerts-live')) b.net('alerts', '{}');
      if (document.getElementById('comms-live')) b.net('comms', '{}');
      if (document.getElementById('devices-live')) b.net('devices', '{}');
      if (document.getElementById('pending-live')) b.net('members', '{}');
      if (document.getElementById('home-live')) homeStart();
      if (document.getElementById('zone-list')) paintZones();
      if (document.getElementById('trail-live') || document.getElementById('week-live')) b.net('history', '{}');
      if (document.getElementById('usage-apps')) b.net('usageChild', '{}');
      if (document.getElementById('limit-apps')) { b.net('usageChild', '{}'); b.net('appLimits', '{}'); }
      if (b.update && document.getElementById('upd-note')) b.update('state', '{}');
    }
  });


  // ---------- backend wiring ----------
  function net(action, arg) {
    var b = bridge();
    if (!b || !b.net) return;
    b.net(action, JSON.stringify(arg || {}));
  }

  // ---------- parent home: three honest states, refreshed while it is open ----------
  var homeMembers = null, homeDevices = null, homeFailed = false, homeTimer = null;
  var roleMsg = '';   // said once on the family screen when a role change was refused

  // 1.2.1: the join path called waitForApproval() and stopWaiting() and neither was ever
  // written, so the child's phone threw the moment it joined: no error on screen, no poll,
  // and the approval a parent gave was never noticed. A waiting phone now asks its own member
  // row until a parent says yes, and picks the wait back up the next time the screen opens.
  var waitTimer = null, waitTries = 0, waitFails = 0;
  function stopWaiting() {
    if (waitTimer) { clearTimeout(waitTimer); waitTimer = null; }
    waitTries = 0; waitFails = 0;
  }
  function waitForApproval() {
    stopWaiting();
    var b = bridge();
    if (!b || !b.net) return;
    (function tick() {
      var bb = bridge();
      if (!bb || !bb.net) { stopWaiting(); return; }
      bb.net('joinState', '{}');
      waitTries++;
      // a phone that just joined asks every 5 seconds for the first two minutes, then every
      // 20: a parent may be asleep, and a poll that never gives up is a battery bill
      waitTimer = setTimeout(tick, waitTries < 24 ? 5000 : 20000);
    })();
  }

  /** Approved child members: a child who joined but has not sent a location yet still counts. */
  function homeChildMembers() {
    var out = { approved: [], pending: [] }, docs = homeMembers || [];
    for (var i = 0; i < docs.length; i++) {
      var f = (docs[i] && docs[i].fields) || {};
      var approved = !!(f.approved && f.approved.booleanValue);
      var role = (f.role && f.role.stringValue) || 'child';
      if (role === 'parent') continue;
      var name = (f.name && f.name.stringValue) || 'جهاز طفل';
      if (approved) out.approved.push(name); else out.pending.push(name);
    }
    return out;
  }

  function homeDevicesOfChildren() {
    var kids = [], devs = homeDevices || [];
    for (var i = 0; i < devs.length; i++) {
      var f = (devs[i] && devs[i].fields) || {};
      if (((f.role && f.role.stringValue) || 'child') === 'parent') continue;
      var raw = f.ts && (f.ts.timestampValue || f.ts.integerValue || f.ts.doubleValue);
      var when = raw ? toDate(raw) : null;
      if (when && isNaN(when.getTime())) when = null;
      var braw = f.battery && (f.battery.integerValue !== undefined ? f.battery.integerValue : f.battery.doubleValue);
      var bat = (braw === undefined || braw === null || isNaN(Number(braw))) ? null : Number(braw);
      kids.push({ name: (f.deviceName && f.deviceName.stringValue) || 'جهاز', when: when, battery: bat });
    }
    return kids;
  }

  function homeCard(inner) { return '<div style="text-align:center;padding:6px 2px">' + inner + '</div>'; }

  function homePaint() {
    var el = document.getElementById('home-live');
    if (!el) return;
    if (homeMembers === null && homeDevices === null && !homeFailed) return;   // still loading
    var sub = document.getElementById('home-sub');

    if (homeFailed) {
      if (sub) sub.textContent = 'مش عارفين نجيب البيانات';
      el.innerHTML = homeCard(
        '<div style="font-size:15px;font-weight:700;margin-bottom:6px">مش عارفين نجيب بيانات العيلة دلوقتي</div>' +
        '<div style="font-size:12px;color:var(--ink3);line-height:1.85">يمكن النت واقف أو مفيش عيلة متعمولة على الجهاز ده. جرّب تاني، ولو فضلت كده افتح شاشة العيلة.</div>' +
        '<div class="btn" data-home-retry style="height:42px;margin-top:12px;display:flex;align-items:center;justify-content:center">جرّب تاني</div>');
      return;
    }

    var kids = homeDevicesOfChildren(), m = homeChildMembers(), members = m.approved;
    if (sub) {
      sub.textContent = members.length ? (ar(members.length) + ' جهاز طفل على العيلة')
        : (m.pending.length ? 'جهاز مستني موافقتك' : 'مفيش أطفال على العيلة');
    }

    if (kids.length) {
      var h = '';
      for (var k = 0; k < kids.length; k++) {
        var c = kids[k];
        h += '<div style="display:flex;align-items:center;gap:11px;padding:10px 0;border-bottom:1px solid var(--line)">' +
          '<div class="av round" style="width:34px;height:34px;font-size:13px">' + esc(c.name.charAt(0)) + '</div>' +
          '<div class="grow"><div style="font-size:13px;font-weight:700">' + esc(c.name) + '</div>' +
          '<div style="font-size:10.5px;color:var(--ink3)">' +
          (c.when ? 'آخر موقع وصل ' + fmtTime(c.when) : 'لسه مجاش موقع من الجهاز ده') +
          (c.battery === null ? '' : ' · بطارية ' + ar(c.battery) + '٪') + '</div></div></div>';
      }
      el.innerHTML = h;
      return;
    }

    if (members.length) {
      el.innerHTML = homeCard(
        '<div style="font-size:15px;font-weight:700;margin-bottom:6px">فيه ' + ar(members.length) + ' جهاز طفل على العيلة</div>' +
        '<div style="font-size:12px;color:var(--ink3);line-height:1.85">لسه مجاش منهم موقع. أول ما موبايل الطفل يدّي إذن الموقع ويبعت أول تحديث، هتلاقي آخر موقع والبطارية هنا. لو استمر كده، افتح شاشة العيلة وشوف جهاز الطفل واقف عند أنهي خطوة.</div>' +
        '<div class="btn" data-go="14-family.html" style="height:42px;margin-top:12px;display:flex;align-items:center;justify-content:center">افتح شاشة العيلة</div>');
      return;
    }

    if (m.pending.length) {
      el.innerHTML = homeCard(
        '<div style="font-size:15px;font-weight:700;margin-bottom:6px">فيه جهاز مستني موافقتك على الانضمام</div>' +
        '<div style="font-size:12px;color:var(--ink3);line-height:1.85">الجهاز انضم بكود العيلة بس لسه محتاج موافقتك. افتح شاشة العيلة ووافق عليه، وبعدها هيبدأ يبعت موقعه.</div>' +
        '<div class="btn" data-go="14-family.html" style="height:42px;margin-top:12px;display:flex;align-items:center;justify-content:center">افتح شاشة العيلة</div>');
      return;
    }

    el.innerHTML = homeCard(
      '<div style="font-size:15px;font-weight:700;margin-bottom:6px">لسه مفيش أطفال على العيلة دي</div>' +
      '<div style="font-size:12px;color:var(--ink3);line-height:1.85">أول ما تضيف جهاز طفل من شاشة العيلة ويوافق على الانضمام، هيظهر هنا بآخر موقع وآخر تحديث بعتهم هو.</div>' +
      '<div class="btn" data-go="14-family.html" style="height:42px;margin-top:12px;display:flex;align-items:center;justify-content:center">افتح شاشة العيلة</div>');
  }

  /** Fetch, then keep fetching while this page is open: last fix and battery must not go stale. */
  function homeStart() {
    var el = document.getElementById('home-live');
    if (!el) return;
    homeMembers = null; homeDevices = null; homeFailed = false;
    el.innerHTML = '<div style="font-size:12.5px;color:var(--ink3)">بنجيب بيانات العيلة…</div>';
    var sub0 = document.getElementById('home-sub');
    if (sub0) sub0.textContent = 'بنجيب البيانات…';
    net('members', {});
    net('devices', {});
    if (homeTimer) clearInterval(homeTimer);
    homeTimer = setInterval(function () { net('devices', {}); net('members', {}); }, 30000);
    setTimeout(function () {
      if (!homeFailed && homeMembers === null && homeDevices === null) { homeFailed = true; homePaint(); }
    }, 15000);
  }

  function genCode() {
    var b = bridge();
    if (b && b.randomCode) return b.randomCode(8);   // SecureRandom on the Java side
    var a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', s = '';
    for (var i = 0; i < 8; i++) s += a.charAt(Math.floor(Math.random() * a.length));
    return s;
  }

  function famShow(title, line, code) {
    var t = document.getElementById('fam-status-title');
    var l = document.getElementById('fam-status-line');
    if (t) t.textContent = title;
    if (l) l.textContent = line;
    var box = document.getElementById('fam-code-box');
    if (box) {
      if (code) {
        document.getElementById('fam-code').textContent = code;
        box.style.display = 'block';
      } else if (code === '') {
        box.style.display = 'none';
      }
    }
  }

  // ---------- voice notes ----------
  // Hold the mic, speak, let go: the clip goes up, the other phone plays it. The audio itself
  // lives in its own document and is fetched only when somebody presses play, so the chat's
  // refresh (every 10s) never carries it.
  var VOICE = {};            // id -> data url, so a second press plays without a round trip
  var vrec = null, vchunks = [], vstart = 0, vstream = null, vtimer = null;
  // Is the finger (or the space bar) still down? getUserMedia resolves a moment later, and a
  // quick tap can be released before it does: without this the recording would start after the
  // release and nothing would ever stop it.
  var vpress = false;
  // WebView's default is about 13.5 KB a second, which puts a full minute past both the server's
  // cap and Firestore's 1 MiB document limit. 32 kbps keeps a minute around 240 KB.
  var VBITRATE = 32000;

  function chatStatus(t) {
    var s = document.getElementById('chat-status');
    if (s) s.textContent = t || '';
  }

  function voiceStart(btn) {
    if (vrec) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
      chatStatus('الجهاز ده مابيسجّلش صوت من الشاشة دي.');
      return;
    }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      if (!vpress) {   // released while the permission was resolving
        try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { }
        return;
      }
      vstream = stream;
      var mr;
      try { mr = new MediaRecorder(stream, { audioBitsPerSecond: VBITRATE }); }
      catch (e) { mr = new MediaRecorder(stream); }
      vrec = mr; vchunks = []; vstart = Date.now();
      mr.ondataavailable = function (e) { if (e.data && e.data.size) vchunks.push(e.data); };
      mr.onstop = function () {
        try { vstream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { }
        vstream = null;
        voiceSend();
      };
      mr.start();
      if (btn) btn.style.background = 'rgba(240,137,127,.22)';
      chatStatus('بتسجّل… سيب الزرار لما تخلص');
      // The minute lives in two places on purpose. Here it stops a forgotten press from filling
      // memory and being refused only after upload; on the server the rules refuse anything over
      // it, because a modified app can skip this line. Neither makes the other redundant.
      clearTimeout(vtimer);
      vtimer = setTimeout(function () { voiceStop(document.getElementById('chat-mic')); }, 60000);
    }).catch(function (err) {
      var n = (err && err.name) || '';
      // The Android permission dialog is raised by the app itself when the page asks for the mic
      // (MainActivity's WebChromeClient), so nothing here asks again: a second request queued a
      // second dialog behind the first.
      if (n === 'NotAllowedError' || n === 'SecurityError') {
        chatStatus('محتاجين إذن المايك. لو مظهرلكش سؤال، افتح «الموافقات» واسمح بالمايك، وبعدين اضغط تاني.');
      } else if (n === 'NotFoundError' || n === 'OverconstrainedError') {
        chatStatus('مفيش مايك متاح على الجهاز ده.');
      } else if (n === 'NotReadableError' || n === 'AbortError') {
        chatStatus('المايك مشغول بتطبيق تاني. اقفله وجرب تاني.');
      } else {
        chatStatus('التسجيل مابيبدأش على الجهاز ده.');
      }
    });
  }

  function voiceStop(btn) {
    if (btn) btn.style.background = '';
    clearTimeout(vtimer);
    if (!vrec) return;
    try { vrec.stop(); } catch (e) { }
  }

  function voiceSend() {
    var dur = Date.now() - vstart;
    var type = (vrec && vrec.mimeType) || 'audio/webm';
    var blob = new Blob(vchunks, { type: type });
    vrec = null; vchunks = [];
    if (dur < 700) { chatStatus('التسجيل قصير أوي — اضغط وامسك واتكلم.'); return; }
    if (dur > 61000) { chatStatus('التسجيل أطول من دقيقة. جرب أقصر.'); return; }
    var fr = new FileReader();
    fr.onload = function () {
      var raw = String(fr.result || '');
      var i = raw.indexOf(',');
      var b64 = i >= 0 ? raw.slice(i + 1) : '';
      if (!b64) { chatStatus('التسجيل مابعتش — جرب تاني.'); return; }
      chatStatus('بيبعت…');
      net('sendVoice', { b64: b64, mime: type, dur: dur });
    };
    fr.readAsDataURL(blob);
  }

  function playVoice(id) {
    if (!id) return;
    if (VOICE[id]) { try { new Audio(VOICE[id]).play(); } catch (e) { chatStatus('مش قادر يشغّل التسجيل.'); } return; }
    chatStatus('بنجيب الصوتية…');
    window.__amanVoicePending = id;
    net('voice', { id: id });
  }

  window.amanEvent = function (ev, json) {
    // صفحة الخريطة عندها منطقها: بتاخد أحداثها الأول، وباقي الصفحات مابتتأثرش
    if (window.__amanMap && window.__amanMap(ev, json)) return;
    if (ev === 'perm:changed') { paintPerms(); paintSelfCheck(); paintNsfw(); paintBgAlerts(); return; }
    var d = {};
    try { d = JSON.parse(json); } catch (e) { }
    if (ev === 'net:signin') {
      // A failed sign-in used to leave the first screen looking exactly like a working app: the
      // person waits for something that will never happen. Say it once, in one line, and only on
      // a failure - while the answer is still on its way there is no event and nothing to say.
      var sn = document.getElementById('role-net-note');
      if (sn) {
        if (d && d.ok === false) {
          sn.textContent = 'مش قادرين نسجل الدخول. شوف الاتصال بالنت وجرب تاني.';
          sn.style.display = '';
        } else if (d && d.ok) {
          sn.textContent = '';
          sn.style.display = 'none';
        }
      }
      return;
    }
    if (ev === 'net:pushSwitches') { window.__amanPush(json); return; }
    if (ev === 'net:nsfwDownload') {
      var nd = document.getElementById('nsfw-note');
      paintNsfw();
      if (nd) nd.textContent = (d && d.ok) ? 'ملف الفحص نزل وجاهز.' : 'التنزيل ماحصلش. جرب تاني وانت على واي فاي.';
      return;
    }
    if (ev === 'net:nsfwScan') {
      var ns = document.getElementById('nsfw-note');
      paintNsfw();
      if (ns) ns.textContent = (d && d.ok) ? ('اتفحص ' + ar(d.looked || 0) + ' صورة، و' + ar(d.hits || 0) + ' عدّت الحد.') : 'الفحص مش شغال — اتأكد إن المفتاح مفتوح وإن ملف الفحص نزل.';
      return;
    }
    if (ev === 'net:appLimits') {
      if (d && d.limits) LIM.caps = d.limits;
      limitsLocalPaint();
      return;
    }
    if (ev === 'net:setAppLimit') {
      if (d && d.limits) LIM.caps = d.limits;
      paintLimits();
      return;
    }
    if (ev === 'net:pushAppLimits') {
      var cn = document.getElementById('caps-note');
      if (!cn) return;
      if (d && d.ok) cn.textContent = 'اتحفظت على موبايل الطفل.';
      else if (d && d.error === 'noChild') cn.textContent = 'مفيش موبايل طفل منضم للعيلة لحد الآن.';
      else cn.textContent = 'ماحصلش، جرب تاني.';
      return;
    }
    if (ev === 'net:remoteLock') {
      var d0 = {}; try { d0 = JSON.parse(json); } catch (e) { }
      var s0 = document.getElementById('push-status');
      if (s0) s0.textContent = d0.ok ? 'اتبعت. الموبايل هيتقفل أول ما يوصل.' : 'مفيش موبايل طفل منضم لحد الآن.';
      return;
    }
    if (ev && ev.indexOf('net:update:') === 0) {
      window.__amanUpdate(ev.substring('net:update:'.length), json);
      return;
    }
    if (ev === 'net:children') {
      var box = document.getElementById('child-switch');
      var items = (d && d.items) || [];
      window.__amanKids = items;
      if (!box) return;
      if (!items.length) { box.innerHTML = ''; return; }
      var sel = (d && d.selected) || '';
      var cur = '';
      for (var i9 = 0; i9 < items.length; i9++) if (items[i9].uid === sel) cur = items[i9].name;
      var h9 = '';
      if (items.length === 1) {
        h9 = '<div style="font-size:10.5px;color:var(--ink3);padding:2px 2px 0">بتبص على ' + esc(cur || items[0].name) + ' — مفيش موبايل طفل تاني في العيلة.</div>';
      } else {
        h9 = '<div style="display:flex;gap:7px;align-items:center;flex-wrap:wrap;padding:2px 0 0">' +
          '<div style="font-size:10.5px;color:var(--ink3)">بتشوف:</div>';
        for (var i10 = 0; i10 < items.length; i10++) {
          var k10 = items[i10];
          h9 += '<span class="chip' + (k10.uid === sel ? ' teal' : '') + '" data-pick-child="' + esc(k10.uid) + '" style="height:30px;padding:0 11px;font-size:11px;cursor:pointer">' + esc(k10.name || 'طفل') + '</span>';
        }
        h9 += '</div>';
      }
      box.innerHTML = h9;
      return;
    }
    if (ev === 'net:selectChild') {
      // the parent picked a child: re-ask for every list on this screen
      var bb9 = bridge();
      if (bb9 && bb9.net) {
        bb9.net('children', '{}');
        bb9.net('usageChild', '{}');
        bb9.net('appLimits', '{}');
        bb9.net('history', '{}');
        bb9.net('comms', '{}');
        bb9.net('notifs', '{}');
        bb9.net('gallery', '{}');
      }
      return;
    }
    if (ev === 'net:state') {
      if (d.fam) famShow('متصل بعيلة', 'الكود بتاع العيلة: ' + (d.code || '—'), d.code || '');
      return;
    }
    if (ev === 'net:create') {
      // ok alone is not proof. The family exists only if the answer names it: a bridge that
      // answered ok with no id (a refused write, a half-written family) used to read as success
      // here, and the screen told a parent his family was made when nothing said it was.
      var madeFam = (d && typeof d.fam === 'string') ? d.fam : '';
      if (d && d.ok && madeFam) famShow('العيلة اتعملت', 'الكود تحت، ادّيه لموبايل الطفل. الكود هو المفتاح الوحيد للعيلة.', window.__amanCode || '');
      else famShow('مقدرناش نعمل العيلة', 'حاول تاني. لو المشكلة كملت شوف الاتصال بالنت.', null);
      return;
    }
    if (ev === 'net:join') {
      // «انضميت» is only true once the app has read its own member row back, and only for the
      // family the answer names. A status code on its own is not a membership.
      var joinFam = (d && typeof d.fam === 'string') ? d.fam : '';
      if (d && d.ok && joinFam && d.pending) {
        famShow('طلبك وصل', 'الجهاز ده مستني موافقة ولي الأمر. أول ما يوافق، التطبيق هيشتغل لوحده.', null);
        waitForApproval();
      } else if (d && d.ok && joinFam && d.joined === true) {
        famShow('انضميت للعيلة', 'دلوقتي ولي الأمر يقدر يشوف موقعك ويتحكم في الجهاز.', null);
      } else if (d && d.error === 'codeRefused') {
        famShow('الكود مش صح', 'اتأكد من الكود واكتبه تاني. لو الكود صح وبرضه مش راضي، كلم الشخص المسؤول.', null);
      } else {
        famShow('مش عارفين نأكد إنك انضميت', 'جرب تاني. لو المشكلة كملت شوف الاتصال بالنت.', null);
      }
      return;
    }
    if (ev === 'net:joinState') {
      if (d && d.approved) {
        stopWaiting();
        famShow('اتوافق على الجهاز', 'التطبيق بقى شغال.', null);
        var bj = bridge();
        if (bj && bj.startTracking) bj.startTracking();
        setTimeout(function () { if (bj && bj.go) bj.go(''); }, 1200);
        return;
      }
      if (d && d.ok === false) {
        // the row could not be read: not the same thing as "still waiting", and a parent who
        // already said yes should not be told to wait because the phone is offline
        waitFails++;
        if (waitFails >= 3) famShow('مش عارفين نسأل السيرفر', 'الجهاز مش عارف يوصل للسيرفر دلوقتي. سيب الشاشة مفتوحة وهو هيحاول لوحده.', null);
        return;
      }
      // a phone with a family row that is not approved yet keeps asking, whether it just
      // joined or reopened this screen after the app was closed
      if (d && d.ok && d.approved === false) waitForApproval();
      return;
    }
    if (ev === 'net:members') {
      if (d && d.ok === false) { homeFailed = true; } else { homeMembers = (d && d.documents) || []; }
      homePaint();
      var pb = document.getElementById('pending-live');
      if (!pb) return;
      var docs2 = (d && d.documents) || [];
      var ph = '', pcount = 0, approved = [], names = {};
      for (var i6 = 0; i6 < docs2.length; i6++) {
        var f6 = docs2[i6].fields || {};
        var uid6 = (docs2[i6].name || '').split('/').pop();
        var ap6 = !!(f6.approved && f6.approved.booleanValue);
        var nm6 = (f6.name && f6.name.stringValue) || 'جهاز جديد';
        // read the name before using it: this line used to sit after the push below, so an
        // approved row showed the previous row's name, or none at all
        if (ap6) { approved.push({ uid: uid6, role: (f6.role && f6.role.stringValue) || 'child', name: nm6 }); names[uid6] = nm6; continue; }
        pcount++;
        var roleWanted = (f6.role && f6.role.stringValue) || '';
        var roleLine = roleWanted === 'parent'
          ? 'طالب إنه يبقى ولي أمر — مش هيتوافق من هنا'
          : 'جهاز طفل · مستني موافقتك';
        var approveBtn = roleWanted === 'parent'
          ? '<div class="btn ghost sm" style="height:30px;padding:0 12px;font-size:11px;opacity:.5">مرفوض</div>'
          : '<div class="btn ghost sm" data-approve="' + esc(uid6) + '" style="height:30px;padding:0 12px;font-size:11px">أوافق</div>';
        var rejectBtn = '<div class="btn ghost sm" data-reject="' + esc(uid6) + '" style="height:30px;padding:0 10px;font-size:11px;color:#F0897F">رفض</div>';
        ph += '<div style="display:flex;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--line)">' +
          '<div class="grow"><div style="font-size:12.5px;font-weight:700;color:var(--ink)">' + esc(nm6) + '</div>' +
          '<div style="font-size:10.5px;color:var(--ink3)">' + roleLine + '</div></div>' +
          approveBtn + rejectBtn + '</div>';
      }
      window.__amanNames = names;   // the chat names a sender by the name on the member row
      if (approved.length > 1) {
        if (roleMsg) {
          ph += '<div style="font-size:11px;color:#F0897F;line-height:1.6;margin:10px 0 2px">' + esc(roleMsg) + '</div>';
          roleMsg = '';
        }
        ph += '<div style="font-size:10.5px;color:var(--ink3);margin:12px 0 2px">مين ولي أمر؟</div>';
        for (var i8 = 0; i8 < approved.length; i8++) {
          var m8 = approved[i8];
          ph += '<div style="display:flex;align-items:center;gap:8px;padding:7px 0;border-bottom:1px solid var(--line)">' +
            '<div class="grow" style="font-size:12px;color:var(--ink)">' + esc(m8.name) + '</div>' +
            '<div class="chip ' + (m8.role === 'parent' ? 'teal' : '') + '" data-mrole="' + esc(m8.uid) + '" data-mrole-now="' + esc(m8.role) + '" style="height:26px;padding:0 10px;font-size:10.5px;cursor:pointer">' +
            (m8.role === 'parent' ? 'ولي أمر' : 'طفل') + '</div></div>';
        }
      }
      pb.innerHTML = pcount || approved.length > 1 ? ph : 'مفيش طلبات مستنية.';
      return;
    }
    if (ev === 'net:setMemberRole') {
      var b4 = bridge();
      roleMsg = (d && d.ok === false)
        ? (d.error === 'ownerRole'
            ? 'صاحب العيلة لازم يفضل ولي أمر — مش ينفع ننزّله طفل.'
            : 'مش عرفنا نغير الدور: السيرفر رفض الطلب (' + String((d && d.error) || 'مش مسموح') + ').')
        : '';
      if (b4 && b4.net) b4.net('members', '{}');
      return;
    }
    if (ev === 'net:approveMember') {
      var b3 = bridge();
      if (b3 && b3.net) b3.net('members', '{}');
      return;
    }
    if (ev === 'net:removeMember') {
      var b5 = bridge();
      roleMsg = (d && d.ok === false)
        ? (d.error === 'notPending'
            ? 'الصف ده عضو مقبول، مش طلب مستني.'
            : (d.error === 'ownerRow' ? 'ده صاحب العيلة، مش طلب مستني.' : 'مقدرناش نشيل الطلب دلوقتي — السيرفر ماردّش. جرّب تاني.'))
        : '';
      if (b5 && b5.net) b5.net('members', '{}');
      return;
    }
    if (ev === 'net:addZone') {
      var zn = document.getElementById('zone-note');
      if (zn) zn.textContent = d.ok ? 'المنطقة اتحفظت على موبايل الطفل.' : (d.error === 'noFix' ? 'لسه مفيش موقع من موبايل الطفل — استنى لما يبعت أول موقع.' : (d.error === 'noChild' ? 'مفيش موبايل طفل منضم للعيلة.' : 'ماحصلش، جرب تاني.'));
      paintZones();
      var inp2 = document.getElementById('zone-name');
      if (d.ok && inp2) inp2.value = '';
      return;
    }
    if (ev === 'net:usageChild') {
      var noUse = netRefused(d, 'وقت الشاشة');
      if (noUse) {
        var lb0 = document.getElementById('limit-apps');
        if (lb0) lb0.innerHTML = noUse;
        var ub0 = document.getElementById('usage-apps');
        if (ub0) ub0.innerHTML = noUse;
        return;
      }
      LIM.total = (d && typeof d.totalMinutes === 'number') ? d.totalMinutes : LIM.total;
      LIM.usageAccess = !!(d && d.usageAccess);
      LIM.apps = (d && d.apps) ? d.apps : [];
      LIM.installed = (d && d.installed) ? d.installed : [];
      if (document.getElementById('limit-apps')) { limitsLocalPaint(); }
      var ub = document.getElementById('usage-apps');
      if (!ub) return;
      var apps = (d && d.apps) || [];
      if (!apps.length) {
        ub.innerHTML = 'مفيش استخدام مسجل النهاردة لحد الآن.';
        return;
      }
      var uh = '';
      for (var i2 = 0; i2 < apps.length; i2++) {
        var ap = apps[i2] || {};
        var m2 = ap.minutes || 0;
        uh += '<div style="display:flex;align-items:center;gap:9px;padding:6px 0;border-bottom:1px solid var(--line)">' +
          '<div class="grow" style="font-size:12.5px;color:var(--ink)">' + esc(ap.name || '') + '</div>' +
          '<div style="font-size:11.5px;color:var(--ink3)">' + m2 + ' د</div></div>';
      }
      ub.innerHTML = uh;
      return;
    }
    if (ev === 'net:history') {
      var tl = document.getElementById('trail-live');
      var wk = document.getElementById('week-live');
      var trail = (d && d.trail) || [];
      var noTrail = netRefused(d, 'سجل المواقع');
      if (tl) {
        if (noTrail) tl.innerHTML = noTrail;
        else if (!trail.length) tl.innerHTML = 'مفيش نقاط لسه. أول ما موبايل الطفل يبعت موقعه، المسار هيبان هنا.';
        else {
          var hh = '';
          for (var i = 0; i < trail.length && i < 40; i++) {
            var pt = trail[i] || {};
            var tm = fmtTime(pt.ts);
            hh += '<div style="display:flex;gap:9px;padding:5px 0"><div style="width:6px;height:6px;border-radius:50%;background:#37CBAD;margin-top:7px;flex:0 0 auto"></div>' +
              '<div class="grow"><div style="font-size:11.5px;color:var(--ink)">' + esc(tm) + '</div>' +
              '<div style="font-size:10px;color:var(--ink3)">' + Number(pt.lat || 0).toFixed(5) + ', ' + Number(pt.lon || 0).toFixed(5) + '</div></div></div>';
          }
          tl.innerHTML = hh;
        }
      }
      if (wk) {
        var w = (d && d.week) || {};
        var days = Object.keys(w).sort().slice(-7);
        var noWeek = netRefused(d, 'أرقام الأسبوع');
        if (noWeek) wk.innerHTML = noWeek;
        else if (!days.length) wk.innerHTML = 'مفيش أرقام لسه — لازم يكون في استخدام على موبايل الطفل.';
        else {
          var max = 1, k;
          for (k = 0; k < days.length; k++) max = Math.max(max, w[days[k]] || 0);
          var hw = '';
          for (k = 0; k < days.length; k++) {
            var m = w[days[k]] || 0;
            var pc = Math.round((m / max) * 100);
            hw += '<div style="display:flex;align-items:center;gap:8px;padding:5px 0">' +
              '<div style="width:58px;font-size:10px;color:var(--ink3)">' + esc(days[k].slice(5)) + '</div>' +
              '<div class="grow" style="height:8px;border-radius:4px;background:rgba(255,255,255,.06);overflow:hidden">' +
              '<div style="height:100%;width:' + pc + '%;background:#37CBAD"></div></div>' +
              '<div style="font-size:10.5px;color:var(--ink)">' + m + 'د</div></div>';
          }
          wk.innerHTML = hw;
        }
      }
      return;
    }
    if (ev === 'net:comms') {
      var cb2 = document.getElementById('comms-live');
      if (!cb2) return;
      var calls = (d && d.calls) || [], sms = (d && d.sms) || [];
      if (!calls.length && !sms.length) {
        cb2.innerHTML = 'مفيش مكالمات ولا رسائل ظاهرة. عشان تبان: مفتاح «المكالمات والرسائل» في شاشة التحكم مفتوح، والطفل موافق عليه من شاشة الموافقات.';
        return;
      }
      var out = '';
      var types = { 1: 'وارد', 2: 'صادر', 3: 'فات', 4: 'معلّق', 5: 'مرفوض' };
      for (var i3 = 0; i3 < calls.length && i3 < 10; i3++) {
        var c3 = calls[i3] || {};
        var tt = '';
        tt = fmtTime(c3.ts);
        out += '<div style="display:flex;gap:9px;padding:6px 0;border-bottom:1px solid var(--line)">' +
          '<div class="grow"><div style="font-size:12px;color:var(--ink)">' + esc(c3.number || '') + '</div>' +
          '<div style="font-size:10px;color:var(--ink3)">' + esc(types[c3.type] || '') + ' · ' + ar(Math.round((c3.secs || 0) / 60)) + ' د</div></div>' +
          '<div style="font-size:10px;color:var(--ink3)">' + esc(tt) + '</div></div>';
      }
      for (var i4 = 0; i4 < sms.length && i4 < 10; i4++) {
        var m3 = sms[i4] || {};
        var t2 = '';
        t2 = fmtTime(m3.ts);
        out += '<div style="display:flex;gap:9px;padding:6px 0;border-bottom:1px solid var(--line)">' +
          '<div class="grow"><div style="font-size:12px;color:var(--ink)">' + esc(m3.address || '') + '</div>' +
          '<div style="font-size:10.5px;color:var(--ink3)">' + esc(m3.text || '') + '</div></div>' +
          '<div style="font-size:10px;color:var(--ink3)">' + esc(t2) + '</div></div>';
      }
      cb2.innerHTML = out;
      return;
    }
    if (ev === 'net:devices') {
      if (d && d.ok === false) { homeFailed = true; } else { homeDevices = (d && d.documents) || []; }
      homePaint();
      var db = document.getElementById('devices-live');
      if (!db) return;
      var docs = (d && d.documents) || [];
      var noDev = netRefused(d, 'أجهزة العيلة');
      if (noDev) { db.innerHTML = noDev; return; }
      if (!docs.length) { db.innerHTML = 'مفيش أجهزة مسجلة لسه.'; return; }
      var dh = '';
      for (var i5 = 0; i5 < docs.length; i5++) {
        var f5 = docs[i5].fields || {};
        var did = (docs[i5].name || '').split('/').pop();
        var nm = (f5.deviceName && f5.deviceName.stringValue) || (f5.model && f5.model.stringValue) || 'جهاز';
        var kind = (f5.kind && f5.kind.stringValue) || 'phone';
        var role = (f5.role && f5.role.stringValue) || 'child';
        var ts = Number((f5.ts && f5.ts.integerValue) || 0);
        var seen = ts ? fmtTime(ts) : '—';
        dh += '<div style="display:flex;align-items:center;gap:8px;padding:7px 0;border-bottom:1px solid var(--line)">' +
          '<div class="grow"><div style="font-size:12.5px;font-weight:700;color:var(--ink)">' + esc(nm) + '</div>' +
          '<div style="font-size:10.5px;color:var(--ink3)">' + esc(kind === 'phone' ? 'موبايل' : (kind === 'tablet' ? 'تابلت' : 'كمبيوتر')) +
          ' · آخر ظهور ' + esc(seen) + '</div></div>' +
          '<div class="chip ' + (role === 'parent' ? 'teal' : '') + '" data-devrole="' + esc(did) + '" data-role-now="' + esc(role) + '" style="height:26px;padding:0 10px;font-size:10.5px;cursor:pointer">' +
          (role === 'parent' ? 'ولي أمر' : 'طفل') + '</div></div>';
      }
      db.innerHTML = dh;
      return;
    }
    if (ev === 'net:setDeviceRole') {
      var db2 = document.getElementById('devices-live');
      if (db2) bridge().net('devices', '{}');
      return;
    }
    if (ev === 'net:alerts') {
      var box2 = document.getElementById('alerts-live');
      var sub2 = document.getElementById('alerts-sub');
      var all2 = (d && d.items) || [];
      if (sub2 && d && d.ok !== false) {
        var dayAgo = new Date().getTime() - 24 * 3600 * 1000, recent = 0;
        for (var i8 = 0; i8 < all2.length; i8++) if ((Number(all2[i8].ts) || 0) >= dayAgo) recent++;
        sub2.textContent = recent ? alertCount(recent) : 'مفيش تنبيهات في آخر ٢٤ ساعة';
      }
      if (!box2) return;
      var items2 = all2.slice().sort(function (a, b) { return (Number(b.ts) || 0) - (Number(a.ts) || 0); });
      var noAlerts = netRefused(d, 'التنبيهات');
      if (noAlerts) { box2.innerHTML = noAlerts; return; }
      if (!items2.length) {
        box2.innerHTML = 'مفيش تنبيهات جديدة. أول ما يحصل حاجة تستاهل، هتلاقيها هنا.';
        return;
      }
      var names = { keyword: 'كلمة في إشعار', tamper: 'حاجة اتقفلت', checkin: 'بيطمنك', sos: 'طلب مساعدة', extend: 'طلب وقت زيادة', zone: 'دخل أو خرج من منطقة', install: 'تطبيق جديد', battery: 'البطارية بتخلص', sim: 'خط الموبايل اتغير', remote: 'أمر ريموت', blocked: 'محاولة فتح تطبيق مقفول' };
      var h2 = '';
      for (var k = 0; k < items2.length && k < 12; k++) {
        var a = items2[k] || {};
        var wt = fmtTime(a.ts);
        var urgent = a.kind === 'sos';
        h2 += '<div style="display:flex;gap:9px;align-items:center;padding:8px 0;border-bottom:1px solid var(--line)">' +
          '<div class="grow"><div style="font-size:12px;font-weight:700;color:' + (urgent ? '#F0897F' : 'var(--ink)') + '">' +
          esc(names[a.kind] || a.kind || 'تنبيه') + '</div><div style="font-size:11px;color:var(--ink3);margin-top:2px">' +
          esc(a.text || '') + '</div></div>' +
          (a.kind === 'extend' ? '<div class="btn ghost sm" data-grant="15" style="height:28px;padding:0 10px;font-size:11px">وافق ١٥ د</div>' : '') +
          '<div style="font-size:10px;color:var(--ink3)">' + wt + '</div></div>';
      }
      box2.innerHTML = h2;
      return;
    }
    if (ev === 'net:retention') {
      var rn8 = document.getElementById('retention-note');
      if (rn8) rn8.textContent = d.ok ? 'المدة اتحفظت واتبعنت لموبايل الطفل.' : 'مفيش موبايل طفل منضم.';
      return;
    }
    if (ev === 'net:wipe') {
      var rn9 = document.getElementById('retention-note');
      if (rn9) rn9.textContent = d.ok ? 'أمر المسح اتبعت. هيتنفذ على موبايل الطفل في خلال دقايق.' : 'مفيش موبايل طفل منضم.';
      return;
    }
    if (ev === 'net:screenMsg') {
      var rn4 = document.getElementById('remote-note');
      if (rn4) rn4.textContent = d.ok ? 'الرسالة اتبعتت. هتظهر على شاشته في خلال دقايق.' : (d.error === 'noChild' ? 'مفيش موبايل طفل منضم.' : 'ماحصلش، جرب تاني.');
      return;
    }
    if (ev === 'net:remoteCmd') {
      var rn5 = document.getElementById('remote-note');
      if (rn5) rn5.textContent = d.ok ? 'الأمر اتبعت. التنفيذ بيظهر في التنبيهات.' : (d.error === 'noChild' ? 'مفيش موبايل طفل منضم.' : 'ماحصلش، جرب تاني.');
      return;
    }
    if (ev === 'net:skin') {
      var sn2 = document.getElementById('skin-note');
      if (sn2) sn2.textContent = d.ok ? 'الشكل الجديد اتبعت. هيظهر على موبايل الطفل في خلال دقايق.' : (d.error === 'noChild' ? 'مفيش موبايل طفل منضم للعيلة.' : 'ماحصلش، جرب تاني.');
      return;
    }
    if (ev === 'net:skinName') {
      var sn4 = document.getElementById('skin-note');
      if (sn4) sn4.textContent = d.ok ? 'الاسم اتحفظ واتبع لموبايل الطفل.' : (d.error === 'noChild' ? 'مفيش موبايل طفل منضم للعيلة.' : 'ماحصلش، جرب تاني.');
      return;
    }
    if (ev === 'net:allowInstalls') {
      var an = document.getElementById('push-status');
      if (an) an.textContent = d.ok ? 'التثبيت اتفتح لمدة ساعة على موبايل الطفل.' : 'مفيش موبايل طفل منضم للعيلة.';
      return;
    }
    if (ev === 'net:grant') {
      var gnote = document.getElementById('alerts-note') || document.getElementById('alerts-live');
      if (gnote) gnote.textContent = d.ok ? 'اتبعت لموبايل الطفل: ١٥ دقيقة زيادة.' : 'مفيش موبايل طفل منضم للعيلة.';
      return;
    }
    if (ev === 'net:checkIn') {
      var cn = document.getElementById('checkin-note');
      if (cn) cn.textContent = d.ok ? 'وصلت لماما. شكراً إنك قلت.' : 'مابعتتش — جرب تاني.';
      return;
    }
    if (ev === 'net:ping') {
      var pl = document.getElementById('alerts-note') || document.getElementById('alerts-live');
      if (pl) pl.textContent = d.ok ? 'بعتنا طلب طمأنة لموبايل الطفل.' : 'مفيش موبايل طفل منضم لحد الآن.';
      return;
    }
    if (ev === 'net:gallery') {
      var grid = document.getElementById('gal-grid');
      if (!grid) return;
      var noGal = netRefused(d, 'معرض الصور');
      if (noGal) { grid.innerHTML = '<div style="width:100%">' + noGal + '</div>'; return; }
      var items = (d && d.items) || [];
      if (d && d.photo) {
        var card = document.getElementById('gal-photo-card');
        var img = document.getElementById('gal-photo');
        var dl = document.getElementById('gal-download');
        if (card && img) {
          card.style.display = 'block';
          img.src = 'data:image/jpeg;base64,' + d.photo;
          if (dl) dl.href = img.src;
        }
      }
      if (!items.length) {
        grid.innerHTML = '<div style="width:100%">مفيش صور لسه. لو الطفل وافق وفتح «معرض الصور»، الصور هتظهر هنا.</div>';
        return;
      }
      var h = '';
      for (var i = 0; i < items.length; i++) {
        var it = items[i] || {};
        var th = it.thumb ? 'data:image/jpeg;base64,' + it.thumb : '';
        h += '<div data-photo="' + esc(it.id || '') + '" style="position:relative;padding-top:100%;border-radius:12px;overflow:hidden;background:rgba(255,255,255,.05);cursor:pointer">' +
             (th ? '<img src="' + th + '" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover">' : '') + '</div>';
      }
      grid.innerHTML = h;
      return;
    }
    if (ev === 'net:photoReq') {
      var note = document.getElementById('gal-note');
      if (note) note.textContent = d.ok ? 'طلبنا الصورة. هتوصل في خلال دقيقة تقريباً — اضغط تحديث بعد شوية.' : 'مفيش موبايل طفل منضم للعيلة لحد الآن.';
      return;
    }
    if (ev === 'net:notifs') {
      var box = document.getElementById('notif-live');
      if (!box) return;
      var items = (d && d.items) || [];
      var noNotifs = netRefused(d, 'الإشعارات');
      if (noNotifs) { box.innerHTML = noNotifs; return; }
      if (!items.length) {
        box.innerHTML = 'مفيش إشعارات لسه. لو الطفل وافق وفتح صلاحية الإشعارات، أول إشعار هيظهر هنا.';
        return;
      }
      var html = '';
      for (var i = 0; i < items.length && i < 15; i++) {
        var it = items[i] || {};
        var when = '';
        when = fmtTime(it.ts);
        html += '<div style="display:flex;gap:9px;padding:8px 0;border-bottom:1px solid var(--line)">' +
          '<div class="grow"><div style="font-size:12.5px;font-weight:700;color:var(--ink)">' +
          esc(it.title || it.app || '') + '</div><div style="font-size:11px;color:var(--ink3);margin-top:2px">' +
          esc(it.text || '') + '</div><div style="font-size:10px;color:var(--ink3);margin-top:3px">' +
          esc(it.app || '') + (when ? ' · ' + when : '') + '</div></div></div>';
      }
      box.innerHTML = html;
      return;
    }
    if (ev === 'net:sendVoice') {
      if (d && d.ok) {
        chatStatus('اتبعتت');
        if (bridge() && bridge().net) bridge().net('messages', '{}');
      } else if (d && d.error === 'voiceTooLong') {
        chatStatus('التسجيل طويل. خليه أقصر من دقيقة.');
      } else if (d && d.error === 'voiceOrphaned') {
        chatStatus('الصوتية اترفعت بس الرسالة مابعتتش — اضغط وبعت تاني.');
      } else if (d && d.error === 'voiceType') {
        chatStatus('نوع التسجيل ده مش مدعوم على الجهاز.');
      } else {
        chatStatus('الصوتية مابعتتش — جرب تاني.');
      }
      return;
    }
    if (ev === 'net:voice') {
      var vid = window.__amanVoicePending || '';
      window.__amanVoicePending = '';
      var vf = (d && d.fields) || null;
      var vb64 = vf && vf.audio && vf.audio.stringValue;
      if (!vb64) { chatStatus('الصوتية دي مش موجودة على السيرفر.'); return; }
      var vmime = (vf.mime && vf.mime.stringValue) || 'audio/webm';
      var vurl = 'data:' + vmime + ';base64,' + vb64;
      if (vid) VOICE[vid] = vurl;
      chatStatus('');
      try { new Audio(vurl).play(); } catch (e) { chatStatus('مش قادر يشغّل التسجيل.'); }
      return;
    }
    if (ev === 'net:send') {
      var inp = document.getElementById('chat-input');
      if (d.ok && inp) inp.value = '';
      if (d.ok && bridge() && bridge().net) bridge().net('messages', '{}');
      if (!d.ok) {
        var st = document.getElementById('chat-status');
        if (st) st.textContent = 'الرسالة مابعتتش — جرب تاني';
      }
      return;
    }
    if (ev === 'net:messages') {
      var list = document.getElementById('chat-live');
      if (!list) return;
      var empty = document.getElementById('chat-empty');
      var noMsg = netRefused(d, 'الرسايل');
      if (noMsg) { list.innerHTML = '<div style="font-size:12px;color:#F0897F;line-height:1.7">' + noMsg + '</div>'; if (empty) empty.style.display = 'none'; return; }
      var docs = (d && d.documents) || [];
      var myUid = '';
      try { myUid = (JSON.parse(bridge().state()) || {}).uid || ''; } catch (e) { }
      // Firestore hands a collection back in document-id order, which for an auto-id collection
      // is no order at all: the chat has to sort on its own timestamp before it is painted.
      docs = docs.slice().sort(function (a, b) {
        function t(x) {
          var ts = x && x.fields && x.fields.ts;
          var v = ts ? (ts.integerValue !== undefined ? ts.integerValue : ts.doubleValue) : 0;
          return Number(v) || 0;
        }
        return t(a) - t(b);
      });
      list.innerHTML = '';
      if (empty) empty.style.display = docs.length ? 'none' : 'flex';
      for (var i = 0; i < docs.length; i++) {
        var f = docs[i].fields || {};
        var text = (f.text && f.text.stringValue) || '';
        var from = (f.sender && f.sender.stringValue) || '';
        var mine = from !== '' && from === myUid;
        var who = (window.__amanNames && window.__amanNames[from]) || 'الطفل';
        var when = f.ts ? fmtTime(f.ts) : '';
        var row = document.createElement('div');
        row.style.cssText = 'align-self:' + (mine ? 'flex-end' : 'flex-start') + ';max-width:270px;' +
          (mine ? 'background:rgba(55,203,173,.14);border:1px solid rgba(55,203,173,.22);border-radius:18px 18px 6px 18px'
                : 'background:rgba(255,255,255,.06);border:1px solid var(--line);border-radius:18px 18px 18px 6px') +
          ';padding:9px 13px 7px;font-size:13px;line-height:1.55';
        var body = document.createElement('div');
        var kind = (f.kind && f.kind.stringValue) || 'text';
        if (kind === 'voice') {
          var vid2 = (f.voice && f.voice.stringValue) || '';
          var ms = f.dur ? Number(f.dur.integerValue !== undefined ? f.dur.integerValue : f.dur.doubleValue) : 0;
          var secs = Math.max(1, Math.round((Number(ms) || 0) / 1000));
          body.innerHTML = '<div data-play-voice="' + esc(vid2) + '" style="display:flex;align-items:center;gap:9px;min-width:132px;cursor:pointer">' +
            '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" style="flex:0 0 auto"><path d="M8 5.5v13l11-6.5z"/></svg>' +
            '<span style="font-size:12px">صوتية · ' + ar(secs) + ' ثانية</span></div>';
        } else {
          body.textContent = text;
        }
        row.appendChild(body);
        var meta = document.createElement('div');
        meta.style.cssText = 'font-size:9.5px;color:var(--ink3);margin-top:4px;text-align:' + (mine ? 'left' : 'right');
        meta.textContent = (mine ? 'انت' : who) + (when ? ' · ' + when : '');
        row.appendChild(meta);
        list.appendChild(row);
      }
      list.scrollTop = list.scrollHeight;
      return;
    }
  };

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;

    var pick = t.closest('[data-pick-child]');
    if (pick && bridge() && bridge().net) {
      e.preventDefault();
      var uid9 = pick.getAttribute('data-pick-child');
      var chips = document.querySelectorAll('[data-pick-child]');
      for (var c9 = 0; c9 < chips.length; c9++) chips[c9].className = 'chip';
      pick.className = 'chip teal';
      bridge().net('selectChild', JSON.stringify({ uid: uid9 }));
      return;
    }

    var create = t.closest('[data-fam-create]');
    if (create) {
      e.preventDefault();
      var nm = document.getElementById('fam-name');
      window.__amanCode = genCode();
      famShow('بيتعمل...', 'لحظة واحدة.', null);
      net('create', { name: (nm && nm.value) || 'عيلتي', code: window.__amanCode });
      return;
    }

    var join = t.closest('[data-fam-join]');
    if (join) {
      e.preventDefault();
      var c = document.getElementById('join-code');
      var n = document.getElementById('join-name');
      var code = ((c && c.value) || '').trim().toUpperCase();
      if (code.length < 6) { famShow('اكتب الكود الأول', 'الكود ٨ حروف وأرقام — زي ما ولي الأمر بعتهولك.', null); return; }
      famShow('بيدخل...', 'لحظة واحدة.', null);
      net('join', { fam: '', code: code, name: (n && n.value) || '' });
      return;
    }

    var play = t.closest('[data-play-voice]');
    if (play) {
      e.preventDefault();
      playVoice(play.getAttribute('data-play-voice'));
      return;
    }

    var send = t.closest('[data-chat-send]');
    if (send) {
      e.preventDefault();
      var inp = document.getElementById('chat-input');
      var text = ((inp && inp.value) || '').trim();
      if (!text) return;
      net('send', { text: text });
      return;
    }
  }, true);


  // Hold to record, release to send. pointerdown/up covers touch and mouse the same way.
  document.addEventListener('pointerdown', function (e) {
    var m = e.target && e.target.closest ? e.target.closest('[data-chat-mic]') : null;
    if (m) { e.preventDefault(); vpress = true; voiceStart(m); }
  }, true);
  // A finger that slides off the button before letting go must still stop the recording: the
  // pointerup lands on whatever is under it, so the check is "is anything recording", not
  // "was the button released". Otherwise the recorder runs on until the next press.
  document.addEventListener('pointerup', function (e) {
    vpress = false;
    var m = e.target && e.target.closest ? e.target.closest('[data-chat-mic]') : null;
    if (m || vrec) voiceStop(m || document.getElementById('chat-mic'));
  }, true);
  document.addEventListener('pointercancel', function () {
    vpress = false;
    voiceStop(document.getElementById('chat-mic'));
  }, true);

  // The mic is a real button, so it can be reached with a keyboard and read by a screen reader:
  // space or enter starts, letting go stops, same as a finger.
  document.addEventListener('keydown', function (e) {
    var m = e.target && e.target.closest ? e.target.closest('[data-chat-mic]') : null;
    if (!m) return;
    if (e.key === ' ' || e.key === 'Enter' || e.key === 'Spacebar') {
      e.preventDefault();
      if (!e.repeat) { vpress = true; voiceStart(m); }
    }
  }, true);
  document.addEventListener('keyup', function (e) {
    var m = e.target && e.target.closest ? e.target.closest('[data-chat-mic]') : null;
    if (!m) return;
    if (e.key === ' ' || e.key === 'Enter' || e.key === 'Spacebar') {
      e.preventDefault();
      vpress = false;
      voiceStop(m);
    }
  }, true);
  // A page that loses focus mid-recording stops instead of recording on in the background.
  function voiceBlur() { vpress = false; voiceStop(document.getElementById('chat-mic')); }
  if (window.addEventListener) window.addEventListener('blur', voiceBlur);
  if (document.addEventListener) document.addEventListener('visibilitychange', function () {
    if (document.hidden) voiceBlur();
  });

  // ---------- updater ----------
  function updNote(text, ok) {
    var n = document.getElementById('upd-note');
    if (n) { n.textContent = text; n.style.color = ok === false ? '#FFC766' : 'var(--ink3)'; }
  }

  function updShowInstall(show) {
    var i = document.getElementById('upd-actions');
    var b = i ? i.querySelector('[data-update-install]') : null;
    if (b) b.style.display = show ? 'grid' : 'none';
  }

  function updRun(action, arg) {
    var b = bridge();
    if (!b || !b.update) return;
    b.update(action, JSON.stringify(arg || {}));
  }

  window.__amanUpdate = function (action, json) {
    var d = {};
    try { d = JSON.parse(json); } catch (e) { }
    if (action === 'check') {
      if (!d.ok) { updNote('مقدرناش نوصل لجيت هَب. جرب تاني بعد شوية.', false); return; }
      if (d.legacy) {
        updNote('النسخة اللي على الموبايل ده من قبل ما أمان يبقى تطبيق واحد، ومش هتتحدّث لوحدها. شيل التطبيق من الموبايل وثبّت نسخة أمان الجديدة مرة واحدة من صفحة الإصدارات، وبعد كده التحديث هيرجع يشتغل لوحده.', false);
        updShowInstall(false);
        return;
      }
      if (d.error) {
        updNote('مش عارفين نوصل لآخر نسخة على جيت هَب دلوقتي (' + d.error + '). جرب تاني بعد شوية، أو نزّل النسخة الجديدة من صفحة الإصدارات.', false);
        updShowInstall(false);
        return;
      }
      if (d.newer) {
        updNote('فيه نسخة ' + d.latest + ' جاهزة. بننزّلها دلوقتي...', true);
        updShowInstall(false);
        updRun('download');
      } else {
        updNote('انت على آخر نسخة (' + d.installed + ').', true);
        updShowInstall(false);
      }
      return;
    }
    if (action === 'download') {
      if (!d.ok) { updNote('التحميل ماحصلش: ' + (d.error || '') + '. جرب تاني.', false); return; }
      updNote('النسخة ' + d.version + ' اتنزّلت. اضغط «ثبّت النسخة الجديدة».', true);
      updShowInstall(true);
      return;
    }
    if (action === 'install') {
      if (!d.ok) updNote('التثبيت محتاج موافقة: ' + (d.error || ''), false);
      return;
    }
    if (action === 'state') {
      if (d.ready) {
        updNote('نسخة ' + d.ready + ' جاهزة للتثبيت.', true);
        updShowInstall(true);
      }
      return;
    }
  };

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;

    var intro = t.closest('[data-intro-start]');
    if (intro && bridge()) {
      e.preventDefault();
      // the intro is where the child says yes to sharing: record it, ask Android, start the
      // service, and only then leave the screen
      if (bridge().consent) bridge().consent('location', true);
      if (bridge().request) bridge().request('location');
      if (bridge().startTracking) bridge().startTracking();
      bridge().introSeen();
      bridge().go('');
      return;
    }

    var chk = t.closest('[data-update-check]');
    if (chk) {
      e.preventDefault();
      updNote('بندوّر...', true);
      updRun('check');
      return;
    }

    var ins = t.closest('[data-update-install]');
    if (ins) {
      e.preventDefault();
      updRun('install');
      return;
    }
  }, true);


  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var secs = t.closest('[data-msg-secs]');
    if (secs) {
      e.preventDefault();
      window.__amanSecs = parseInt(secs.getAttribute('data-msg-secs'), 10) || 30;
      var chips = document.querySelectorAll('[data-msg-secs]');
      for (var ci2 = 0; ci2 < chips.length; ci2++) chips[ci2].className = 'chip';
      secs.className = 'chip teal';
      return;
    }

    var dr = t.closest('[data-devrole]');
    if (dr && bridge() && bridge().setDeviceRole) {
      e.preventDefault();
      var now = dr.getAttribute('data-role-now');
      bridge().setDeviceRole(dr.getAttribute('data-devrole'), now === 'parent' ? 'child' : 'parent');
      dr.textContent = '...';
      return;
    }

    var ret = t.closest('[data-retention]');
    if (ret && bridge() && bridge().setRetention) {
      e.preventDefault();
      var days = parseInt(ret.getAttribute('data-retention'), 10) || 7;
      bridge().setRetention(days);
      var rn6 = document.getElementById('retention-note');
      if (rn6) rn6.textContent = 'بنحفظ الاختيار…';
      return;
    }

    var wip = t.closest('[data-wipe]');
    if (wip && bridge() && bridge().wipeRecords) {
      e.preventDefault();
      if (!window.__amanWipeAsked) {
        window.__amanWipeAsked = true;
        var rn7 = document.getElementById('retention-note');
        if (rn7) rn7.textContent = 'دوس تاني عشان تأكد المسح.';
        setTimeout(function () { window.__amanWipeAsked = false; }, 5000);
        return;
      }
      window.__amanWipeAsked = false;
      bridge().wipeRecords();
      return;
    }

    var sm = t.closest('[data-screen-msg]');
    if (sm && bridge() && bridge().sendScreenMessage) {
      e.preventDefault();
      var mi = document.getElementById('msg-text');
      var txt = mi ? mi.value.trim() : '';
      var rn = document.getElementById('remote-note');
      if (!txt) { if (rn) rn.textContent = 'اكتب الرسالة الأول.'; return; }
      bridge().sendScreenMessage(txt, window.__amanSecs || 30);
      if (rn) rn.textContent = 'بنبعت الرسالة…';
      return;
    }

    var cmd = t.closest('[data-cmd]');
    if (cmd && bridge() && bridge().remoteCmd) {
      e.preventDefault();
      var kind = cmd.getAttribute('data-cmd');
      var arg = '';
      if (kind === 'open') {
        var ai2 = document.getElementById('cmd-app');
        arg = ai2 ? ai2.value.trim() : '';
        if (!arg) { var rn2 = document.getElementById('remote-note'); if (rn2) rn2.textContent = 'اكتب اسم التطبيق.'; return; }
      }
      bridge().remoteCmd(kind, arg);
      var rn3 = document.getElementById('remote-note');
      if (rn3) rn3.textContent = 'بنبعت الأمر…';
      return;
    }

    var sk = t.closest('[data-skin]');
    if (sk && bridge() && bridge().setSkin) {
      e.preventDefault();
      bridge().setSkin(sk.getAttribute('data-skin'));
      var sn = document.getElementById('skin-note');
      if (sn) sn.textContent = 'بنبعت الشكل الجديد…';
      return;
    }

    var skn = t.closest('[data-skin-name]');
    if (skn && bridge() && bridge().setSkinName) {
      e.preventDefault();
      var si = document.getElementById('skin-name');
      var nm = si ? si.value.trim() : '';
      var sn3 = document.getElementById('skin-note');
      if (!nm) { if (sn3) sn3.textContent = 'اكتب الاسم الأول.'; return; }
      bridge().setSkinName(nm);
      return;
    }

    var ai = t.closest('[data-allow-installs]');
    if (ai && bridge() && bridge().allowInstalls) {
      e.preventDefault();
      bridge().allowInstalls(60);
      ai.textContent = 'اتفتح ساعة';
      return;
    }

    var gr = t.closest('[data-grant]');
    if (gr && bridge() && bridge().grantTime) {
      e.preventDefault();
      bridge().grantTime(parseInt(gr.getAttribute('data-grant'), 10) || 15);
      gr.textContent = 'اتبعت…';
      return;
    }

    var ci = t.closest('[data-checkin]');
    if (ci && bridge() && bridge().checkIn) {
      e.preventDefault();
      var cn0 = document.getElementById('checkin-note');
      if (cn0) cn0.textContent = 'بنبعت…';
      bridge().checkIn(ci.getAttribute('data-checkin'));
      return;
    }

    var pg = t.closest('[data-ping]');
    if (pg && bridge() && bridge().ping) {
      e.preventDefault();
      bridge().ping();
      return;
    }

    var ph = t.closest('[data-photo]');
    if (ph && bridge() && bridge().requestPhoto) {
      e.preventDefault();
      var note0 = document.getElementById('gal-note');
      if (note0) note0.textContent = 'بنطلب الصورة من موبايل الطفل…';
      bridge().requestPhoto(ph.getAttribute('data-photo'));
      return;
    }

    var lock = t.closest('[data-remote-lock]');
    if (lock && bridge() && bridge().remoteLock) {
      e.preventDefault();
      var st0 = document.getElementById('push-status');
      if (st0) st0.textContent = 'بيبعت أمر القفل...';
      bridge().remoteLock();
      return;
    }

    var push = t.closest('[data-push-settings]');
    if (push && bridge() && bridge().settingsPush) {
      e.preventDefault();
      var st = document.getElementById('push-status');
      if (st) st.textContent = 'بيبعت...';
      bridge().settingsPush('');
      return;
    }
  }, true);


  // ---------- per-app daily limits ----------
  var LIM = { total: -1, apps: [], installed: [], caps: {}, limitMin: 120, on: false };

  function ar(n) {
    var d = '٠١٢٣٤٥٦٧٨٩';
    return String(n).replace(/[0-9]/g, function (c) { return d.charAt(+c); });
  }
  window.ar = ar;   // the wizard's own script formats its step counter with the same numerals

  /* عدد التنبيهات بيتكتب بالعربي الصح، مش «٢ تنبيه»: واحد، اتنين، من ٣ لـ ١٠، وبعد كده المفرد.
     نفس اللي map.js بيعمله في المدد. */
  function alertCount(n) {
    if (n === 1) return 'تنبيه واحد في آخر ٢٤ ساعة';
    if (n === 2) return 'تنبيهين في آخر ٢٤ ساعة';
    if (n >= 3 && n <= 10) return ar(n) + ' تنبيهات في آخر ٢٤ ساعة';
    return ar(n) + ' تنبيه في آخر ٢٤ ساعة';
  }

  /* Time and date without Intl: an old engine may carry no ar-EG locale data,
     and the locale-aware formatter then throws or prints Latin digits. */
  function pad2(n) { return (n < 10 ? '٠' : '') + ar(n); }
  /* Firestore's REST shape hands int64 back as a digit string: {"integerValue": "1700003600000"}.
     new Date("1700003600000") is Invalid Date, so anything that formats a stored timestamp has to
     go through here rather than trusting the type. */
  function toDate(v) {
    if (v === null || v === undefined || v === '') return null;
    if (v instanceof Date) return v;
    if (typeof v === 'number') return v === 0 ? null : new Date(v);
    if (typeof v === 'object') {          // a raw Firestore field: {"integerValue":"1700003600000"}
      if (v.timestampValue) return toDate(v.timestampValue);
      if (v.integerValue !== undefined) return toDate(v.integerValue);
      if (v.doubleValue !== undefined) return toDate(v.doubleValue);
      return null;
    }
    var t = String(v);
    if (t === '0') return null;           // 0 is not a date; 1 January 1970 is not the truth
    return new Date(/^\d+$/.test(t) ? Number(t) : t);
  }
  function fmtTime(ts) {
    var d = toDate(ts);
    if (!d || isNaN(d.getTime())) return '';
    var h = d.getHours(), h12 = h % 12;
    if (h12 === 0) h12 = 12;
    return ar(d.getDate()) + '/' + ar(d.getMonth() + 1) + ' ' + ar(h12) + ':' + pad2(d.getMinutes()) + (h < 12 ? ' ص' : ' م');
  }
  function fmtDateTime(ts) {
    var d = toDate(ts);
    if (!d || isNaN(d.getTime())) return '';
    return ar(d.getDate()) + '/' + ar(d.getMonth() + 1) + '/' + ar(d.getFullYear()) + ' · ' + fmtTime(ts).replace(/^[^ ]+ /, '');
  }

  function mins(m) {
    m = Math.max(0, Math.round(m || 0));
    if (m < 60) return ar(m) + ' د';
    var h = Math.floor(m / 60), r = m % 60;
    return ar(h) + ' س' + (r ? ' ' + ar(r) + ' د' : '');
  }

  function paintLimits() {
    if (!document.getElementById('limit-apps')) return;
    var cap = LIM.on ? LIM.limitMin : 0;
    var tot = LIM.total < 0 ? 0 : LIM.total;
    var tEl = document.getElementById('st-total');
    if (tEl) tEl.textContent = LIM.total < 0 ? '—' : mins(tot);
    var cEl = document.getElementById('st-cap');
    if (cEl) cEl.textContent = cap ? ('من حد ' + mins(cap)) : 'من غير حد يومي';
    var lEl = document.getElementById('st-left');
    if (lEl) {
      if (!cap) { lEl.textContent = 'مفتوح'; lEl.className = 'chip'; }
      else if (tot >= cap) { lEl.textContent = 'خلص'; lEl.className = 'chip amber'; }
      else { lEl.textContent = 'فاضل ' + mins(cap - tot); lEl.className = 'chip teal'; }
    }
    var bar = document.getElementById('st-bar');
    if (bar) bar.style.width = (cap ? Math.min(100, Math.round(tot * 100 / cap)) : 0) + '%';
    var v = document.getElementById('st-limitval');
    if (v) v.textContent = mins(LIM.limitMin);

    var box = document.getElementById('limit-apps');
    if (!box) return;
    if (!LIM.apps.length) {
      box.innerHTML = LIM.usageAccess === false
        ? 'الأرقام مش واصلة لأن إذن «الوصول للاستخدام» مش متفعّل على موبايل الطفل. من شاشة «فحص الجهاز» تقدر تظبطه.'
        : 'مفيش تطبيقات مستخدمة النهاردة لحد الآن. أول ما الطفل يستخدم حاجة هتظهر هنا.';
      return;
    }
    var rows = [], seen = {};
    for (var i0 = 0; i0 < LIM.apps.length; i0++) {
      var a0 = LIM.apps[i0] || {};
      if (!a0.pkg || seen[a0.pkg]) continue;
      seen[a0.pkg] = 1;
      rows.push({ pkg: a0.pkg, name: a0.name || a0.pkg, minutes: a0.minutes || 0, opens: a0.opens || 0 });
    }
    for (var i1 = 0; i1 < LIM.installed.length; i1++) {
      var a1 = LIM.installed[i1] || {};
      if (!a1.pkg || seen[a1.pkg]) continue;
      seen[a1.pkg] = 1;
      rows.push({ pkg: a1.pkg, name: a1.name || a1.pkg, minutes: 0 });
    }
    var h = '';
    for (var i = 0; i < rows.length; i++) {
      var a = rows[i];
      var pkg = a.pkg;
      if (!pkg) continue;
      var used = a.minutes || 0;
      var c = LIM.caps[pkg] || 0;
      var pct = c ? Math.min(100, Math.round(used * 100 / c)) : 0;
      h += '<div style="padding:10px 0;border-bottom:1px solid var(--line)">' +
        '<div style="display:flex;align-items:center;gap:8px">' +
        '<div class="grow" style="font-size:13px;font-weight:700;color:var(--ink);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(a.name || pkg) + '</div>' +
        '<div style="flex:0 0 auto;display:flex;align-items:center;gap:8px;background:rgba(255,255,255,.05);border-radius:10px;padding:3px 9px">' +
        '<span data-cap-minus="' + esc(pkg) + '" style="color:var(--ink3);cursor:pointer;font-size:14px;line-height:1">−</span>' +
        '<span style="font-size:11.5px;font-weight:700;min-width:36px;text-align:center;white-space:nowrap">' + (c ? mins(c) : 'مفتوح') + '</span>' +
        '<span data-cap-plus="' + esc(pkg) + '" style="color:var(--teal);cursor:pointer;font-size:14px;line-height:1">+</span></div>' +
        '</div>' +
        '<div style="display:flex;align-items:center;gap:9px;margin-top:7px">' +
        '<div class="bar" style="height:5px;flex:1"><i style="width:' + pct + '%;background:' + (c && used >= c ? '#E45B50' : 'rgba(55,203,173,.55)') + '"></i></div>' +
        '<div style="flex:0 0 auto;font-size:11px;color:' + (c && used >= c ? '#F0897F' : 'var(--ink3)') + ';white-space:nowrap">' + mins(used) + (a.opens ? ' · ' + ar(a.opens) + ' مرة' : '') + '</div>' +
        '</div></div>';
    }
    box.innerHTML = h;
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var b = bridge();

    var plus = t.closest('[data-limit-plus]'), minus = t.closest('[data-limit-minus]');
    if (plus || minus) {
      e.preventDefault();
      LIM.limitMin = Math.max(15, Math.min(600, LIM.limitMin + (plus ? 15 : -15)));
      if (b && b.setLimitMin) b.setLimitMin(LIM.limitMin);
      paintLimits();
      if (b && b.settingsPush) b.settingsPush('');
      return;
    }

    var cp = t.closest('[data-cap-plus]'), cm = t.closest('[data-cap-minus]');
    if ((cp || cm) && b && b.net) {
      e.preventDefault();
      var pkg = (cp || cm).getAttribute(cp ? 'data-cap-plus' : 'data-cap-minus');
      var cur = LIM.caps[pkg] || 0;
      var next = cp ? (cur === 0 ? 30 : cur + 15) : (cur <= 15 ? 0 : cur - 15);
      if (next > 600) next = 600;
      LIM.caps[pkg] = next;
      if (!next) delete LIM.caps[pkg];
      paintLimits();
      net('setAppLimit', { pkg: pkg, min: next });
      return;
    }

    if (t.closest('[data-caps-save]') && b && b.net) {
      e.preventDefault();
      var n0 = document.getElementById('caps-note');
      if (n0) n0.textContent = 'بنحفظ…';
      net('pushAppLimits', {});
      return;
    }

    if (t.closest('[data-refresh-limits]') && b && b.net) {
      e.preventDefault();
      net('usageChild', {});
      net('appLimits', {});
      return;
    }
  }, true);

  function limitsLocalPaint() {
    var b = bridge();
    if (!b || !b.limitsLocal) return;
    try {
      var d = JSON.parse(b.limitsLocal());
      if (typeof d.limitMin === 'number') LIM.limitMin = d.limitMin;
      LIM.on = !!d.on;
    } catch (e) { }
    paintLimits();
  }


  // ---------- image screening ----------
  function paintNsfw() {
    var b = bridge();
    var el = document.getElementById('nsfw-state');
    if (!el || !b || !b.nsfwState) return;
    var d = {};
    try { d = JSON.parse(b.nsfwState()); } catch (e) { return; }
    var note = document.getElementById('nsfw-note');
    if (!d.ready) {
      el.textContent = d.got && d.got > 0 ? ('بينزّل… ' + Math.round(d.got / 1048576) + ' ميجا') : 'الفحص مش جاهز · نزّل ملف الفحص مرة واحدة';
      if (note && d.on) note.textContent = 'الفحص مقفول لحد ما ملف الفحص ينزل.';
      return;
    }
    if (!d.consent) el.textContent = 'ملف الفحص جاهز · مستني موافقة الطفل على الصور';
    else if (!d.on) el.textContent = 'ملف الفحص جاهز · الفحص مقفول';
    else el.textContent = 'شغال على الموبايل · حساسية ' + ar(parseInt(d.threshold || '80', 10)) + '٪';
    if (note && d.last) {
      try {
        var l = JSON.parse(d.last);
        note.textContent = 'آخر صورة عدّت الحد: ' + fmtDateTime(l.at) + ' (' + ar(l.score) + '٪)';
      } catch (e2) { }
    }
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var b = bridge();
    if (t.closest('[data-nsfw-dl]') && b && b.nsfwDownload) {
      e.preventDefault();
      var el = document.getElementById('nsfw-state');
      if (el) el.textContent = 'بننزّل ملف الفحص… (٢٣ ميجا، مرة واحدة)';
      b.nsfwDownload();
      return;
    }
    if (t.closest('[data-nsfw-scan]') && b && b.nsfwScan) {
      e.preventDefault();
      var n = document.getElementById('nsfw-note');
      if (n) n.textContent = 'بنفحص آخر الصور…';
      b.nsfwScan();
      return;
    }
  }, true);


  // ---------- device self-check ----------
  function paintSelfCheck() {
    var b = bridge();
    var box = document.getElementById('sc-list');
    if (!box || !b || !b.selfCheck) return;
    var d = {};
    try { d = JSON.parse(b.selfCheck()); } catch (e) { return; }
    var items = (d && d.items) || [];
    var bad = (d && typeof d.bad === 'number') ? d.bad : 0;
    var t = document.getElementById('sc-title');
    var s = document.getElementById('sc-sub');
    var dot = document.getElementById('sc-dot');
    if (t) t.textContent = bad === 0 ? 'كله شغال على الجهاز ده' : (bad === 1 ? 'حاجة واحدة ناقصة' : (ar(bad) + ' حاجات ناقصة'));
    if (s) s.textContent = bad === 0 ? 'مفيش حاجة محتاجة منك' : 'دوس على الزرار جنب كل حاجة عشان تظبطها';
    if (dot) { dot.textContent = bad === 0 ? '✓' : '!'; dot.style.background = bad === 0 ? 'rgba(55,203,173,.14)' : 'rgba(230,169,78,.14)'; dot.style.color = bad === 0 ? '#7FE3CE' : '#F0BC6E'; }
    var h = '';
    for (var i = 0; i < items.length; i++) {
      var it = items[i] || {};
      var ok = !!it.ok;
      h += '<div style="display:flex;align-items:center;gap:9px;padding:9px 0;border-bottom:1px solid var(--line)">' +
        '<div style="width:9px;height:9px;border-radius:5px;flex:0 0 auto;background:' + (ok ? '#37CBAD' : '#E6A94E') + '"></div>' +
        '<div class="grow"><div style="font-size:12.5px;font-weight:700;color:var(--ink)">' + esc(it.name || '') + '</div>' +
        '<div style="font-size:10.5px;color:var(--ink3);margin-top:2px">' + esc(it.detail || '') + '</div></div>' +
        (ok ? '<div class="chip teal" style="height:24px;font-size:10px;padding:0 9px">شغال</div>'
            : '<div class="btn ghost sm" data-sc-fix="' + esc(it.fix || '') + '" style="height:28px;padding:0 11px;font-size:11px">اظبطها</div>') +
        '</div>';
    }
    box.innerHTML = h || 'مفيش حاجة تتفحص.';
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var b = bridge();
    if (t.closest('[data-sc-refresh]')) { e.preventDefault(); paintSelfCheck(); return; }
    var fx = t.closest('[data-sc-fix]');
    if (!fx || !b) return;
    e.preventDefault();
    var k = fx.getAttribute('data-sc-fix');
    if (k === 'loc') { if (b.request) b.request('location'); }
    else if (k === 'notif_perm') { if (b.request) b.request('notifications'); }
    else if (k === 'service') { if (b.startTracking) b.startTracking(); }
    else if (k === 'family') { if (b.go) b.go('13-setup.html'); }
    else if (k === 'model') { if (b.go) b.go('09-settings.html'); }
    else if (k) { if (b.openSetting) b.openSetting(k); }
    setTimeout(paintSelfCheck, 1500);
  }, true);

  window.__amanPush = function (json) {
    var d = {};
    try { d = JSON.parse(json); } catch (e) { }
    var st = document.getElementById('push-status');
    if (!st) return;
    if (d.ok) st.textContent = 'اتحفظت على موبايل الطفل.';
    else if (d.error === 'noChild') st.textContent = 'مفيش موبايل طفل منضم للعيلة لحد الآن.';
    else st.textContent = 'ماحصلش، جرب تاني.';
  };


  function paintProtection() {
    var b = bridge();
    if (!b || !b.protection) return;
    var d = {};
    try { d = JSON.parse(b.protection()); } catch (e) { return; }
    var a = document.getElementById('prot-admin');
    var h = document.getElementById('prot-hidden');
    var o = document.getElementById('prot-owner');
    if (a) { a.textContent = d.admin ? 'مفعّل' : 'مقفول'; a.className = 'chip ' + (d.admin ? 'teal' : 'amber'); }
    if (h) { h.textContent = d.hidden ? 'مخفي' : 'ظاهر'; h.className = 'chip ' + (d.hidden ? 'teal' : 'amber'); }
    if (o) { o.textContent = d.owner ? 'مفعّل' : 'مش مفعّل'; o.className = 'chip ' + (d.owner ? 'teal' : 'amber'); }
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    if (t.closest('[data-prot-refresh]')) { e.preventDefault(); paintProtection(); return; }
    if (t.closest('[data-prot-admin]') && bridge() && bridge().askAdmin) { e.preventDefault(); bridge().askAdmin(); setTimeout(paintProtection, 1500); return; }
    if (t.closest('[data-prot-hide]') && bridge()) {
      e.preventDefault();
      var b = bridge();
      var hidden = false;
      try { hidden = JSON.parse(b.protection()).hidden; } catch (err) { }
      b.setHidden(!hidden);
      setTimeout(paintProtection, 800);
      return;
    }
  }, true);

  document.addEventListener('visibilitychange', function () { if (!document.hidden) paintPerms(); });

  /** A refused read is not an empty one. Saying «nothing yet» when the server said no is how a
   *  rule that stops the data looks like a child whose phone has nothing to say. */
  function netRefused(d, what) {
    if (d && d.ok === false) {
      return 'مقدرناش نجيب ' + what + ': السيرفر رفض الطلب (' +
        ((d && d.error) ? String(d.error) : 'مش مسموح') + '). ده مش «مفيش»، ده منع.';
    }
    return '';
  }
  window.netRefused = netRefused;   // the device suite checks that a refusal never reads as «مفيش»

  function esc(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function fill(key, value) {
    var nodes = document.querySelectorAll('[data-fact="' + key + '"]');
    for (var i = 0; i < nodes.length; i++) nodes[i].textContent = value;
  }
})();
