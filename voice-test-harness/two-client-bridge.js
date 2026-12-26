/*
 * Test harness only. This file is NOT part of the app and never ships.
 *
 * It gives the app's own pages the same window.Aman surface the Android bridge gives them, but
 * implements it over the real Firebase REST APIs of the real project, so the pages, the deployed
 * security rules and real anonymous auth are all exercised - only the Java layer is replaced.
 */
(function () {
  var KEY = 'AIzaSyCLlnM6KfNa6c418v_40CaW2lA_xVwNtYM';
  var PROJ = 'aman-elaila';
  var DOCS = 'https://firestore.googleapis.com/v1/projects/' + PROJ + '/databases/(default)/documents/';
  var SIGNUP = 'https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=' + KEY;
  var REFRESH = 'https://securetoken.googleapis.com/token?key=' + KEY;
  var TTL = 50 * 60 * 1000;

  function g(k, d) { try { var v = localStorage.getItem('aman_' + k); return v === null ? d : v; } catch (e) { return d; } }
  function s(k, v) { try { localStorage.setItem('aman_' + k, String(v)); } catch (e) { } }
  function log() { try { (window.__log = window.__log || []).push(Array.prototype.slice.call(arguments).join(' ')); } catch (e) { } }

  function str(v) { return { stringValue: String(v) }; }
  function num(v) { return { integerValue: String(v) }; }
  function bool(v) { return { booleanValue: !!v }; }

  function call(method, url, token, body) {
    var opt = { method: method, headers: { 'Content-Type': 'application/json; charset=utf-8' } };
    if (token) opt.headers.Authorization = 'Bearer ' + token;
    if (body) opt.body = JSON.stringify(body);
    return fetch(url, opt).then(function (r) {
      return r.text().then(function (t) { return { code: r.status, body: t, ok: r.status >= 200 && r.status < 300 }; });
    });
  }

  function signIn() {
    return call('POST', SIGNUP, null, { returnSecureToken: true }).then(function (r) {
      if (!r.ok) throw new Error('signin ' + r.code + ' ' + r.body.slice(0, 120));
      var o = JSON.parse(r.body);
      s('uid', o.localId); s('token', o.idToken); s('refresh', o.refreshToken); s('token_ts', Date.now());
      log('signin', o.localId);
      return o.idToken;
    });
  }

  function token() {
    var t = g('token', ''), ts = Number(g('token_ts', 0));
    if (t && Date.now() - ts < TTL) return Promise.resolve(t);
    var rt = g('refresh', '');
    if (!rt) return signIn();
    return call('POST', REFRESH, null, { grant_type: 'refresh_token', refresh_token: rt }).then(function (r) {
      if (!r.ok) return signIn();
      var o = JSON.parse(r.body);
      s('token', o.id_token); s('token_ts', Date.now());
      return o.id_token;
    });
  }

  function read(path) { return token().then(function (t) { return call('GET', DOCS + path + (path.indexOf('?') >= 0 ? '&key=' : '?key=') + KEY, t); }); }
  function post(path, fields) { return token().then(function (t) { return call('POST', DOCS + path + '?key=' + KEY, t, { fields: fields }); }); }
  function patchWhole(path, fields) { return token().then(function (t) { return call('PATCH', DOCS + path + '?key=' + KEY, t, { fields: fields }); }); }
  function patchMask(path, fields, mask) {
    return token().then(function (t) {
      var u = DOCS + path + '?key=' + KEY;
      mask.split(',').forEach(function (m) { u += '&updateMask.fieldPaths=' + encodeURIComponent(m.trim()); });
      return call('PATCH', u, t, { fields: fields });
    });
  }
  function del(path) { return token().then(function (t) { return call('DELETE', DOCS + path + '?key=' + KEY, t); }); }

  function runQuery(fam, coll, field, value) {
    var sq = {
      from: [{ collectionId: coll }],
      orderBy: [{ field: { fieldPath: 'ts' }, direction: 'DESCENDING' }],
      limit: 50
    };
    if (field) sq.where = { fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: { stringValue: value } } };
    var body = { structuredQuery: sq };
    return token().then(function (t) {
      return call('POST', DOCS + 'families/' + fam + ':runQuery?key=' + KEY, t, body);
    }).then(function (r) {
      if (!r.ok) return [];
      var out = [];
      JSON.parse(r.body).forEach(function (row) { if (row.document) out.push(row.document); });
      return out;
    });
  }

  function emit(ev, obj) { try { if (window.amanEvent) window.amanEvent(ev, JSON.stringify(obj)); } catch (e) { log('emit fail', ev, e.message); } }

  var uid = function () { return g('uid', ''); };
  var fam = function () { return g('fam', ''); };

  function ok(extra) { var o = { ok: true }; for (var k in (extra || {})) o[k] = extra[k]; return o; }

  var actions = {
    signin: function () { return signIn().then(function () { return ok(); }); },

    state: function () {
      return Promise.resolve(ok({ uid: uid(), fam: fam(), role: g('role', ''), name: g('name', '') }));
    },

    create: function (a) {
      var code = (a.code || '').toUpperCase();
      var f = 'f' + code;
      var now = Date.now();
      return patchWhole('families/' + f, {
        owner: str(uid()), code: str(code), codeUntil: num(now + 30 * 24 * 3600 * 1000),
        name: str(a.name || 'عيلة'), created: num(now)
      }).then(function (r) {
        if (!r.ok) return { ok: false, error: 'createFamily', code: r.code, body: (r.body || '').slice(0, 240) };
        return patchWhole('families/' + f + '/members/' + uid(), {
          role: str('parent'), name: str(a.name || 'عيلة'), approved: bool(true), joined: num(now)
        });
      }).then(function (r) {
        if (!r.ok) return { ok: false, error: 'createMember', code: r.code, body: (r.body || '').slice(0, 240) };
        return patchWhole('codes/' + code, { fam: str(f), until: num(now + 30 * 24 * 3600 * 1000) });
      }).then(function (r) {
        if (!r.ok) return { ok: false, error: 'createCode', code: r.code, body: (r.body || '').slice(0, 240) };
        s('fam', f); s('code', code); s('role', 'parent'); s('name', a.name || 'عيلة');
        return ok({ fam: f, code: code });
      });
    },

    join: function (a) {
      var typed = (a.code || '').toUpperCase();
      var f = 'f' + typed;
      var body = { role: str('child'), code: str(typed), name: str(a.name || 'طفل'), approved: bool(false), joined: num(Date.now()) };
      return read('codes/' + typed).then(function (idx) {
        if (idx.ok) {
          var fl = (JSON.parse(idx.body).fields) || {};
          if (fl.fam && fl.fam.stringValue) f = fl.fam.stringValue;
        }
        return patchWhole('families/' + f + '/members/' + uid(), body);
      }).then(function (r) {
        if (!r.ok && r.code === 403) {
          return del('families/' + f + '/members/' + uid()).then(function () {
            return patchWhole('families/' + f + '/members/' + uid(), body);
          });
        }
        return r;
      }).then(function (r) {
        if (!r.ok) return { ok: false, error: 'join', code: r.code, body: r.body.slice(0, 200) };
        s('fam', f); s('code', typed); s('role', 'child'); s('name', a.name || 'طفل');
        // the real bridge answers a join with pending:true, and the screen keys the waiting state
        // off exactly that - without it the app says "joined" before any parent agreed
        return ok({ fam: f, pending: true });
      });
    },

    joinState: function () {
      if (!fam()) return Promise.resolve({ ok: false, error: 'noFamily' });
      return read('families/' + fam() + '/members/' + uid()).then(function (r) {
        if (!r.ok) return { ok: false, error: 'joinState', code: r.code };
        var f = JSON.parse(r.body).fields || {};
        var approved = !!(f.approved && f.approved.booleanValue);
        return { ok: true, approved: approved, role: (f.role && f.role.stringValue) || '' };
      });
    },

    members: function () {
      if (!fam()) return Promise.resolve({ ok: false, error: 'noFamily' });
      return read('families/' + fam() + '/members').then(function (r) {
        return r.ok ? JSON.parse(r.body) : { ok: false, error: 'members', code: r.code };
      });
    },

    devices: function () {
      if (!fam()) return Promise.resolve({ ok: false, error: 'noFamily' });
      return read('families/' + fam() + '/devices').then(function (r) {
        return r.ok ? JSON.parse(r.body) : { ok: false, error: 'devices', code: r.code };
      });
    },

    approveMember: function (a) {
      return patchMask('families/' + fam() + '/members/' + a.uid, { approved: bool(!!a.on) }, 'approved')
        .then(function (r) { return r.ok ? ok() : { ok: false, error: 'approveMember', code: r.code, body: r.body.slice(0, 200) }; });
    },

    send: function (a) {
      return post('families/' + fam() + '/messages', {
        sender: str(uid()), to: str('all'), text: str(a.text || ''), ts: num(Date.now())
      }).then(function (r) { return r.ok ? ok() : { ok: false, error: 'sendMessage', code: r.code, body: r.body.slice(0, 200) }; });
    },

    messages: function () {
      if (!fam()) return Promise.resolve({ ok: false, error: 'noFamily' });
      if (g('role', '') !== 'child') {
        return runQuery(fam(), 'messages', null, null).then(function (docs) {
          log('parentMessages', String(docs.length));
          return { documents: docs };
        });
      }
      return Promise.all([
        runQuery(fam(), 'messages', 'sender', uid()),
        runQuery(fam(), 'messages', 'to', 'all')
      ]).then(function (both) {
        var seen = {}, out = [];
        both[0].concat(both[1]).forEach(function (d) { if (!seen[d.name]) { seen[d.name] = 1; out.push(d); } });
        return { documents: out };
      });
    },

    sendVoice: function (a) {
      var b64 = a.b64 || '', mime = a.mime || 'audio/webm', dur = a.dur || 0;
      if (!b64) return Promise.resolve({ ok: false, error: 'emptyVoice' });
      if (b64.length >= 700000) return Promise.resolve({ ok: false, error: 'voiceTooLong' });
      return post('families/' + fam() + '/voices', {
        sender: str(uid()), to: str('all'), mime: str(mime), dur: num(dur), audio: str(b64), ts: num(Date.now())
      }).then(function (r) {
        if (!r.ok) return { ok: false, error: 'sendVoice', code: r.code, body: r.body.slice(0, 200) };
        var name = JSON.parse(r.body).name || '';
        var id = name.substring(name.lastIndexOf('/') + 1);
        return post('families/' + fam() + '/messages', {
          sender: str(uid()), to: str('all'), text: str(''), kind: str('voice'),
          voice: str(id), dur: num(dur), ts: num(Date.now())
        }).then(function (r2) {
          if (!r2.ok) return { ok: false, error: 'voiceOrphaned', code: r2.code, voice: id };
          return ok({ voice: id });
        });
      });
    },

    // harness-only: the cleanup path. Not part of the app's surface.
    cleanup: function (a) {
      var jobs = [];
      (a.paths || []).forEach(function (path) {
        jobs.push(del(path).then(function (r) { return path + ' -> ' + r.code; }));
      });
      return Promise.all(jobs).then(function (res) { return { ok: true, results: res }; });
    },

    voice: function (a) {
      var id = a.id || '';
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return Promise.resolve({ ok: false, error: 'badId' });
      return read('families/' + fam() + '/voices/' + id).then(function (r) {
        return r.ok ? JSON.parse(r.body) : { ok: false, error: 'readVoice', code: r.code };
      });
    }
  };

  function net(action, arg) {
    var a = {};
    try { a = JSON.parse(arg || '{}'); } catch (e) { }
    var fn = actions[action];
    // every real action starts by making sure this client is signed in, the way Store.ready() does
    var p = token().then(function () {
      return fn ? fn(a) : { ok: true, stubbed: action };
    });
    p.then(function (res) { log('net:' + action, JSON.stringify(res).slice(0, 160)); emit('net:' + action, res); })
      .catch(function (e) { log('net:' + action + ' THREW ' + e.message); emit('net:' + action, { ok: false, error: 'harness', detail: e.message }); });
  }

  function go(page) {
    if (page) { location.href = page; return; }
    location.href = g('role', '') === 'child' ? '10-child-home.html' : '01-home.html';
  }

  var noop = function () { return '{}'; };

  window.Aman = {
    net: net,
    go: go,
    state: function () { return JSON.stringify({ uid: uid(), fam: fam(), role: g('role', ''), name: g('name', '') }); },
    info: function () {
      return JSON.stringify({
        uid: uid(), fam: fam(), role: g('role', ''), name: g('name', ''),
        version: '1.2.3', model: 'Chrome (harness)', battery: 87, android: '11',
        tracking: false, harness: true
      });
    },
    switches: function () { return g('switches', '{}'); },
    perm: function (k) { return JSON.stringify({ granted: true, which: k }); },
    request: noop,
    setRole: function (r) { s('role', r); return '{}'; },
    setSwitch: function (k, v) { var o = {}; try { o = JSON.parse(g('switches', '{}')); } catch (e) { } o[k] = !!v; s('switches', JSON.stringify(o)); return '{}'; },
    wizardSeen: function () { return true; },
    introSeen: function () { return true; },
    update: noop, setSkin: noop, setSkinName: noop, consent: noop, checkIn: noop,
    startTracking: noop, settingsPush: noop, setDeviceRole: noop, sendScreenMessage: noop,
    requestPhoto: noop, removeZone: noop, remoteLock: noop, remoteCmd: noop, ping: noop,
    openSetting: noop, grantTime: noop, askAdmin: noop, allowInstalls: noop, addZone: noop,
    setRetention: noop, wipeRecords: noop, devicesPush: noop, log: function () { return JSON.stringify(window.__log || []); }
  };
  log('harness bridge ready');
})();
