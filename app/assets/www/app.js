(function () {
  var TABS = { map: '01-home.html', chat: '03-chat.html', bell: '04-alerts.html', set: '09-settings.html' };

  function bridge() { return window.Aman || null; }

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
      bridge().setRole(r);
      if (r === 'child') { bridge().addLog('location'); bridge().startTracking(); }
      bridge().go('');
      return;
    }

    var perm = t.closest('[data-perm]');
    if (perm && bridge()) {
      e.preventDefault();
      var k = perm.getAttribute('data-perm');
      if (k === 'app') { bridge().openSetting('app'); return; }
      bridge().request(k);
      setTimeout(paintPerms, 1500);
      return;
    }
  }, true);

  document.addEventListener('DOMContentLoaded', function () {
    var b = bridge();
    if (!b) return;
    paintPerms();
    try {
      var info = JSON.parse(b.info());
      fill('model', info.model);
      fill('battery', info.battery >= 0 ? info.battery + '%' : '—');
      fill('android', 'أندرويد ' + info.android);
      fill('role', info.role === 'child' ? 'طفل' : 'ولي أمر');
    } catch (err) { }
    if (b.net) {
      b.net('state', '{}');
      if (document.getElementById('chat-live')) b.net('messages', '{}');
    }
  });


  // ---------- backend wiring ----------
  function net(action, arg) {
    var b = bridge();
    if (!b || !b.net) return;
    b.net(action, JSON.stringify(arg || {}));
  }

  function genCode() {
    var a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', s = '';
    for (var i = 0; i < 6; i++) s += a.charAt(Math.floor(Math.random() * a.length));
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

  window.amanEvent = function (ev, json) {
    var d = {};
    try { d = JSON.parse(json); } catch (e) { }
    if (ev === 'net:state') {
      if (d.fam) famShow('متصل بعيلة', 'الكود بتاع العيلة: ' + (d.code || '—'), d.code || '');
      return;
    }
    if (ev === 'net:create') {
      if (d.ok) famShow('العيلة اتعملت', 'الكود تحت، ادّيه لموبايل الطفل. الكود هو المفتاح الوحيد للعيلة.', window.__amanCode || '');
      else famShow('مقدرناش نعمل العيلة', 'حاول تاني. لو المشكلة كملت قول لماما تشوف الاتصال بالنت.', null);
      return;
    }
    if (ev === 'net:join') {
      if (d.ok) famShow('انضميت للعيلة', 'دلوقتي ماما تقدر تشوف موقعك وتكلمك.', null);
      else famShow('الكود مش صح', 'اتأكد من الكود واكتبه تاني. لو الكود صح وبرضه مش راضي، قول لماما.', null);
      return;
    }
    if (ev === 'net:send') {
      var inp = document.getElementById('chat-input');
      if (d.ok && inp) inp.value = '';
      if (!d.ok) {
        var st = document.getElementById('chat-status');
        if (st) st.textContent = 'الرسالة مابعتتش — جرب تاني';
      }
      return;
    }
    if (ev === 'net:messages') {
      var list = document.getElementById('chat-live');
      if (!list) return;
      var docs = (d && d.documents) || [];
      list.innerHTML = '';
      for (var i = 0; i < docs.length; i++) {
        var f = docs[i].fields || {};
        var text = (f.text && f.text.stringValue) || '';
        var row = document.createElement('div');
        row.style.cssText = 'align-self:flex-start;max-width:270px;background:rgba(255,255,255,.06);border:1px solid var(--line);border-radius:18px 18px 18px 6px;padding:10px 13px;font-size:13px;line-height:1.5';
        row.textContent = text;
        list.appendChild(row);
      }
      return;
    }
  };

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;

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
      if (code.length < 4) { famShow('اكتب الكود الأول', 'الكود ٦ حروف وأرقام.', null); return; }
      famShow('بيدخل...', 'لحظة واحدة.', null);
      net('join', { fam: '', code: code, name: (n && n.value) || '' });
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

  document.addEventListener('visibilitychange', function () { if (!document.hidden) paintPerms(); });

  function fill(key, value) {
    var nodes = document.querySelectorAll('[data-fact="' + key + '"]');
    for (var i = 0; i < nodes.length; i++) nodes[i].textContent = value;
  }
})();
