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
  });

  document.addEventListener('visibilitychange', function () { if (!document.hidden) paintPerms(); });

  function fill(key, value) {
    var nodes = document.querySelectorAll('[data-fact="' + key + '"]');
    for (var i = 0; i < nodes.length; i++) nodes[i].textContent = value;
  }
})();
