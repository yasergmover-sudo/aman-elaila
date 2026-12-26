/* الخريطة: مكان كل طفل على خريطة حقيقية، ببلاطات OpenStreetMap، من غير أي مكتبة جاهزة.
 *
 * ليه مفيش Leaflet: التطبيق ده بيتبني من غير Gradle ومن غير npm وقت البناء، وكل سطر فيه
 * مقروء. Leaflet مكتبة كويسة، بس هي ١٤٠ كيلو كود تالت بيتحمل في الويب ڤيو، وبتفترض APIs
 * مش موجودة على أقدم WebView بندعمه. الحسابات اللي الخريطة محتاجها هي أربع دوال، فبنكتبهم.
 *
 * ليه بلاطات OSM: مش محتاجة مفتاح API، ومحدش بيتحاسب على كل تحميل. سياسة OSM بتطلب
 * نسبة واضحة للمصدر (موجودة تحت على الشاشة)، واستخدام معقول: خريطة عيلة صغيرة، مش تطبيق
 * بملايين المستخدمين. اللي يكبّر التطبيق بعد كده يقرا docs/alerts-and-map.md.
 */
(function () {
  'use strict';

  var TILE = 256;

  // ---------- حسابات الخريطة (Mercator) ----------
  function worldSize(z) { return TILE * Math.pow(2, z); }

  function lonToX(lon, z) { return (lon + 180) / 360 * worldSize(z); }

  function latToY(lat, z) {
    var s = Math.sin(lat * Math.PI / 180);
    if (s > 0.9999) s = 0.9999;
    if (s < -0.9999) s = -0.9999;
    return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * worldSize(z);
  }

  function xToLon(x, z) { return x / worldSize(z) * 360 - 180; }

  function yToLat(y, z) {
    var n = Math.PI - 2 * Math.PI * y / worldSize(z);
    return 180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  }

  function clampLat(lat) {
    if (lat > 85) return 85;
    if (lat < -85) return -85;
    return lat;
  }

  function clampZoom(z) {
    if (z < 3) return 3;
    if (z > 18) return 18;
    return z;
  }

  // ---------- أرقام وكلام ----------
  var AR = '٠١٢٣٤٥٦٧٨٩';
  function ar(n) {
    var s = String(n), out = '';
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i), d = '0123456789'.indexOf(c);
      out += d < 0 ? c : AR.charAt(d);
    }
    return out;
  }

  function dur(n, one, two, many) {
    if (n === 1) return one;
    if (n === 2) return two;
    if (n >= 3 && n <= 10) return ar(n) + ' ' + many;
    return ar(n) + ' ' + one;
  }

  /** قد إيه فات: الجملة اللي بتتحط تحت كل اسم، وهي اللي بتمنع الدبوس من إنه يكدب. */
  function ago(ms) {
    if (!(ms >= 0)) ms = 0;
    var m = Math.floor(ms / 60000);
    if (m < 1) return 'دلوقتي';
    if (m < 60) return 'قبل ' + dur(m, 'دقيقة', 'دقيقتين', 'دقايق');
    var h = Math.floor(m / 60);
    if (h < 24) return 'قبل ' + dur(h, 'ساعة', 'ساعتين', 'ساعات');
    var d = Math.floor(h / 24);
    return 'قبل ' + dur(d, 'يوم', 'يومين', 'أيام');
  }

  function clock(ts) {
    try {
      var d = new Date(ts);
      var h = d.getHours(), m = d.getMinutes();
      var am = h < 12;
      var h12 = h % 12;
      if (h12 === 0) h12 = 12;
      return ar(h12) + ':' + (m < 10 ? '٠' : '') + ar(m) + (am ? ' ص' : ' م');
    } catch (e) { return ''; }
  }

  var FRESH = 5 * 60 * 1000;      // أقل من خمس دقايق: دبوس مليان
  var OLD = 30 * 60 * 1000;       // أكتر من نص ساعة: دبوس رمادي ومش مؤكد
  var AHEAD = 2 * 60 * 1000;      // ساعة متقدمة أكتر من دقيقتين مش دليل إنه هناك

  /** ساعة موبايل الطفل متقدمة؟ الموقع اللي جاي من المستقبل مش «دلوقتي»، هو مش متأكد. */
  function future(age) { return age < -AHEAD; }

  var NO_FIX = -1;                // الجهاز ده لسه مابعتش وقت خالص — مش نفس «الموقع قديم»

  function freshness(age) {
    if (age === NO_FIX) return 'cold';
    // ساعة متقدمة شوية (أقل من دقيقتين) دي فروق ساعات عادية: الموقع لسه حي.
    // اللي جاي من المستقبل بفرق أكبر من كده مش دليل إنه هناك، وده اللي future() بتمسكه.
    if (age < 0) {
      if (age >= -AHEAD) age = 0;
      else return 'cold';
    }
    if (age <= FRESH) return 'fresh';
    if (age <= OLD) return 'warm';
    return 'cold';
  }

  // ---------- للاختبار في Node من غير شاشة ----------
  if (typeof window !== 'undefined') {
    window.__amanMapMath = {
      lonToX: lonToX, latToY: latToY, xToLon: xToLon, yToLat: yToLat,
      worldSize: worldSize, clampLat: clampLat, clampZoom: clampZoom,
      ago: ago, ar: ar, freshness: freshness, dur: dur, future: future
    };
  }
  if (typeof document === 'undefined' || !document.getElementById) return;

  // ---------- الحالة ----------
  var view = { lat: 30.0444, lon: 31.2357, z: 13 };   // القاهرة لحد ما يوصل أول موقع
  var kids = [];            // {id, name, lat, lon, acc, ts, battery, age}
  var tiles = {};           // "z/x/y" → img
  var timer = null;
  var drag = null;
  var pinch = null;
  var moved = false;
  var failed = false;
  var loadedOnce = false;
  var lastDraw = 0;

  function el(id) { return document.getElementById(id); }

  function bridge() { return window.Aman || null; }

  // ---------- البلاطات ----------
  function viewport() {
    var box = el('map-tiles');
    if (!box) return null;
    var w = box.clientWidth || box.offsetWidth || 0;
    var h = box.clientHeight || box.offsetHeight || 0;
    if (!w || !h) return null;
    var z = clampZoom(view.z);
    var size = worldSize(z);
    var left = lonToX(view.lon, z) - w / 2;
    var top = latToY(view.lat, z) - h / 2;
    var maxLeft = Math.max(0, size - w), maxTop = Math.max(0, size - h);
    if (left < 0) left = 0;
    if (left > maxLeft) left = maxLeft;
    if (top < 0) top = 0;
    if (top > maxTop) top = maxTop;
    return { w: w, h: h, z: z, size: size, left: left, top: top };
  }

  function renderTiles() {
    var v = viewport();
    var box = el('map-tiles');
    if (!v || !box) return;
    var n = Math.pow(2, v.z);
    var x0 = Math.floor(v.left / TILE), x1 = Math.floor((v.left + v.w) / TILE);
    var y0 = Math.floor(v.top / TILE), y1 = Math.floor((v.top + v.h) / TILE);
    var used = {};
    for (var x = x0; x <= x1; x++) {
      for (var y = y0; y <= y1; y++) {
        if (y < 0 || y >= n) continue;
        var ux = x % n;
        if (ux < 0) ux += n;
        var key = v.z + '/' + ux + '/' + y;
        used[key] = 1;
        var img = tiles[key];
        if (!img) {
          img = document.createElement('img');
          img.className = 'mtile';
          img.alt = '';
          img.onerror = tileFailed;
          img.src = 'https://tile.openstreetmap.org/' + key + '.png';
          tiles[key] = img;
          box.appendChild(img);
        }
        img.style.left = (x * TILE - v.left) + 'px';
        img.style.top = (y * TILE - v.top) + 'px';
      }
    }
    // البلاطات اللي خرجت من الشاشة بتتشال، عشان الذاكرة ماتكبرش وانت بتسحب
    for (var k in tiles) {
      if (!used[k] && tiles[k] && tiles[k].parentNode) {
        tiles[k].parentNode.removeChild(tiles[k]);
        delete tiles[k];
      }
    }
  }

  var tileErrorShown = false;
  function tileFailed() {
    if (tileErrorShown) return;
    tileErrorShown = true;
    note('صور الخريطة مش بتحمّل — يمكن مفيش نت. الأماكن تحت مكتوبة بالوقت.', true);
  }

  // ---------- الدبابيس ----------
  function renderPins() {
    var box = el('map-pins');
    var v = viewport();
    if (!box || !v) return;
    var html = '';
    for (var i = 0; i < kids.length; i++) {
      var k = kids[i];
      if (k.lat === null || k.lon === null) continue;
      var px = lonToX(k.lon, v.z) - v.left;
      var py = latToY(k.lat, v.z) - v.top;
      if (px < -60 || py < -60 || px > v.w + 60 || py > v.h + 60) continue;
      var cls = freshness(k.age);
      // الدبوس الرمادي بعلامة استفهام: شكله لازم يقول «ده آخر مكان عرفناه»، مش «هو هنا»
      // قرب حرف الشاشة الاسم بيتقلب للناحية التانية، وإلا بيتقطع
      var side = px < 96 ? ' ml' : (px > v.w - 96 ? ' mr' : '');
      html += '<div class="mpin ' + cls + side + '" data-pin="' + esc(k.id) + '" style="left:' + Math.round(px) + 'px;top:' + Math.round(py) + 'px">' +
        '<span class="mdot">' + (cls === 'cold' ? '<span class="mq">؟</span>' : '') + '</span>' +
        '<span class="mtag">' + esc(k.name) + (cls === 'fresh' ? '' : ' · ' + (future(k.age) ? 'الساعة متقدمة' : ago(k.age))) + '</span>' +
        '</div>';
    }
    box.innerHTML = html;
  }

  var tries = 0;
  function render() {
    var v = viewport();
    if (!v && tries < 12) {
      // الصفحة بتترسم قبل ما ليها مقاس (أول تحميل، أو دوران الشاشة): من غير المحاولة دي
      // الخريطة بتفضل فاضية لحد السؤال اللي بعده بعد ٢٠ ثانية
      tries++;
      setTimeout(render, 200);
      return;
    }
    tries = 0;
    renderTiles();
    renderPins();
    renderList();
    renderNote();
  }

  function renderNote() {
    var n = el('map-note');
    if (!n) return;
    if (failed) {
      n.className = 'mnote warn';
      n.innerHTML = 'مش عارفين نجيب المواقع دلوقتي. يمكن النت واقف. جرّب تاني بعد شوية.';
      return;
    }
    if (!loadedOnce) { n.className = 'mnote'; n.innerHTML = 'بنجيب آخر المواقع…'; return; }
    if (!kids.length) {
      n.className = 'mnote';
      n.innerHTML = 'مفيش جهاز طفل في العيلة. أول ما موبايل الطفل ينضم ويبعت موقعه هيظهر هنا.';
      return;
    }
    var placed = 0, stale = 0;
    for (var i = 0; i < kids.length; i++) {
      if (kids[i].lat === null) continue;
      placed++;
      if (kids[i].age > OLD) stale++;
    }
    if (!placed) {
      n.className = 'mnote';
      n.innerHTML = 'لسه مجاش موقع من موبايل الطفل، ومش هنحط دبوس في مكان احنا مش متأكدين منه.';
      return;
    }
    if (stale) {
      n.className = 'mnote warn';
      n.innerHTML = (stale === 1
        ? 'فيه جهاز آخر موقع وصله قديم.'
        : 'فيه ' + ar(stale) + ' أجهزة آخر موقع وصلهم قديم.') +
        ' الدبوس الرمادي معناه آخر مكان وصله، مش إنه هناك دلوقتي.';
      return;
    }
    n.className = 'mnote ok';
    n.innerHTML = 'المواقع اللي على الخريطة وصلت قريب.';
  }

  function renderList() {
    var box = el('map-list');
    if (!box) return;
    if (!kids.length) { box.innerHTML = ''; return; }
    var h = '';
    for (var i = 0; i < kids.length; i++) {
      var k = kids[i];
      var cls = k.lat === null ? 'cold' : freshness(k.age);
      h += '<div class="mrow" data-pin="' + esc(k.id) + '">' +
        '<span class="mdot small ' + cls + '"></span>' +
        '<span class="mgrow"><span class="mname">' + esc(k.name) + '</span>' +
        '<span class="mline">' +
        (k.lat === null ? 'لسه مجاش موقع من الجهاز ده'
          : (future(k.age) ? 'الساعة على الموبايل متقدمة — الموقع مش مؤكد'
            : (ago(k.age) + ' · ' + clock(k.ts) + (k.battery === null ? '' : ' · بطارية ' + ar(k.battery) + '٪')))) +
        '</span></span>' +
        '<span class="mgo">›</span></div>';
    }
    box.innerHTML = h;
  }

  // ---------- الشيت اللي بيفتح على الدبوس ----------
  var openId = '';

  function openSheet(id) {
    var k = kidById(id);
    if (!k) return;
    openId = id;
    var name = el('sheet-name'), line = el('sheet-line'), wrap = el('map-sheet');
    if (!wrap) return;
    if (name) name.textContent = k.name;
    if (line) {
      var parts = [];
      if (k.lat === null) parts.push('لسه مجاش موقع من الجهاز ده');
      else {
        if (future(k.age)) {
          parts.push('الساعة على موبايل الطفل متقدمة عن ساعة الجهاز ده، فالموقع مش مؤكد');
        } else {
          parts.push(ago(k.age) + ' (' + clock(k.ts) + ')');
          if (k.age > OLD) parts.push('آخر موقع وصله قديم، ومش دليل إنه هناك دلوقتي');
        }
        parts.push('الموقع دقيق في حدود ' + (k.acc === null ? '؟' : ar(Math.round(k.acc))) + ' متر');
        if (k.battery !== null) parts.push('البطارية ' + ar(k.battery) + '٪');
      }
      line.textContent = parts.join(' · ');
    }
    wrap.className = 'msheet on';
  }

  function closeSheet() {
    var wrap = el('map-sheet');
    if (wrap) wrap.className = 'msheet';
    openId = '';
  }

  function kidById(id) {
    for (var i = 0; i < kids.length; i++) if (kids[i].id === id) return kids[i];
    return null;
  }

  // ---------- بيانات ----------
  function numField(f) {
    if (!f) return null;
    if (f.doubleValue !== undefined && f.doubleValue !== null) return Number(f.doubleValue);
    if (f.integerValue !== undefined && f.integerValue !== null) return Number(f.integerValue);
    if (f.stringValue !== undefined && f.stringValue !== null && f.stringValue !== '') {
      var v = Number(f.stringValue);
      return isNaN(v) ? null : v;
    }
    return null;
  }

  function strField(f) {
    return f && f.stringValue !== undefined && f.stringValue !== null ? String(f.stringValue) : '';
  }

  function onDevices(json) {
    var d = {};
    try { d = JSON.parse(json); } catch (e) { }
    if (!d || d.ok === false) {
      // «مفيش أجهزة» غير «النت واقف»: الاتنين مش نفس الحكاية، والكلام لازم يفرق.
      // مجموعة فاضية بترجع {} من غير documents، وده مش فشل.
      failed = true;
      loadedOnce = true;
      render();
      return;
    }
    failed = false;
    loadedOnce = true;
    var now = new Date().getTime();
    var out = [];
    var docs = d.documents || [];
    for (var i = 0; i < docs.length; i++) {
      var f = docs[i].fields || {};
      var role = strField(f.role) || 'child';
      if (role === 'parent') continue;
      var lat = numField(f.lat), lon = numField(f.lon);
      if (lat !== null && (lat < -90 || lat > 90)) lat = null;
      if (lon !== null && (lon < -180 || lon > 180)) lon = null;
      if (lat === null || lon === null) { lat = null; lon = null; }
      var ts = numField(f.ts);
      var battery = numField(f.battery);
      var name = strField(f.deviceName) || strField(f.model) || 'جهاز طفل';
      var did = (docs[i].name || '').split('/').pop();
      out.push({
        id: did || ('dev' + i),
        name: name,
        lat: lat,
        lon: lon,
        acc: numField(f.acc),
        ts: ts || 0,
        battery: (battery === null || isNaN(battery)) ? null : Math.round(battery),
        age: ts ? (now - ts) : -1
      });
    }
    kids = out;
    if (kids.length && !centred) fitAll();
    render();
  }

  var centred = false;

  /** على قد الشاشة: كل الأطفال اللي ليهم موقع. */
  function fitAll() {
    var minLat = 90, maxLat = -90, minLon = 180, maxLon = -180, any = false;
    for (var i = 0; i < kids.length; i++) {
      var k = kids[i];
      if (k.lat === null) continue;
      any = true;
      if (k.lat < minLat) minLat = k.lat;
      if (k.lat > maxLat) maxLat = k.lat;
      if (k.lon < minLon) minLon = k.lon;
      if (k.lon > maxLon) maxLon = k.lon;
    }
    if (!any) return;
    var v = viewport();
    var w = v ? v.w : 320, h = v ? v.h : 260;
    view.lat = clampLat((minLat + maxLat) / 2);
    view.lon = (minLon + maxLon) / 2;
    var z = 17;
    while (z > 3) {
      var dx = Math.abs(lonToX(maxLon, z) - lonToX(minLon, z));
      var dy = Math.abs(latToY(minLat, z) - latToY(maxLat, z));
      if (dx < w * 0.7 && dy < h * 0.7) break;
      z--;
    }
    view.z = clampZoom(z);
    centred = true;
  }

  function centreOn(k) {
    if (!k || k.lat === null) return;
    view.lat = clampLat(k.lat);
    view.lon = k.lon;
    if (view.z < 15) view.z = 16;
    centred = true;
    render();
  }

  function load() {
    var b = bridge();
    if (!b || !b.net) { failed = true; loadedOnce = true; render(); return; }
    b.net('devices', '{}');
  }

  function startPolling() {
    stopPolling();
    timer = setInterval(function () { load(); }, 20000);
  }

  function stopPolling() {
    if (timer) { clearInterval(timer); timer = null; }
  }

  // ---------- السحب والتكبير ----------
  function pointOf(e) {
    var t = e.touches && e.touches[0];
    if (t) return { x: t.clientX, y: t.clientY };
    return { x: e.clientX, y: e.clientY };
  }

  function zoomBy(step) {
    var v = viewport();
    var before = v ? { lat: view.lat, lon: view.lon } : null;
    view.z = clampZoom(view.z + step);
    if (before) { view.lat = before.lat; view.lon = before.lon; }
    render();
  }

  function onDown(e) {
    if (e.touches && e.touches.length === 2) {
      pinch = { d: distance(e.touches[0], e.touches[1]), z: view.z };
      drag = null;
      return;
    }
    var pt = pointOf(e);
    drag = { x: pt.x, y: pt.y, lat: view.lat, lon: view.lon, z: view.z };
    moved = false;
    var wrap = el('map-wrap');
    if (wrap && wrap.className.indexOf('dragging') < 0) wrap.className += ' dragging';
  }

  function distance(a, b) {
    var dx = a.clientX - b.clientX, dy = a.clientY - b.clientY;
    return Math.sqrt(dx * dx + dy * dy);
  }

  function onMove(e) {
    if (pinch && e.touches && e.touches.length === 2) {
      var d = distance(e.touches[0], e.touches[1]);
      if (pinch.d > 0) {
        var ratio = d / pinch.d;
        if (ratio > 1.5) { view.z = clampZoom(view.z + 1); pinch = { d: d, z: view.z }; render(); }
        else if (ratio < 0.66) { view.z = clampZoom(view.z - 1); pinch = { d: d, z: view.z }; render(); }
      }
      if (e.preventDefault) e.preventDefault();
      return;
    }
    if (!drag) return;
    var pt = pointOf(e);
    var dx = pt.x - drag.x, dy = pt.y - drag.y;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) moved = true;
    var size = worldSize(drag.z);
    var cx = lonToX(drag.lon, drag.z) - dx;
    var cy = latToY(drag.lat, drag.z) - dy;
    var v = viewport();
    var w = v ? v.w : 320, h = v ? v.h : 260;
    var maxLeft = Math.max(0, size - w), maxTop = Math.max(0, size - h);
    if (cx < w / 2) cx = w / 2;
    if (cx > maxLeft + w / 2) cx = maxLeft + w / 2;
    if (cy < h / 2) cy = h / 2;
    if (cy > maxTop + h / 2) cy = maxTop + h / 2;
    view.z = drag.z;
    view.lon = xToLon(cx, drag.z);
    view.lat = clampLat(yToLat(cy, drag.z));
    // على WebView قديم، إعادة الرسم مع كل حركة إصبع بتتقل: مرة كل ٥٠ مللي كفاية
    var now = new Date().getTime();
    if (now - lastDraw > 50) { lastDraw = now; render(); }
    if (e.preventDefault) e.preventDefault();
  }

  function onUp() {
    if (drag) render();      // the last frame of a drag is always drawn
    drag = null;
    pinch = null;
    var wrap = el('map-wrap');
    if (wrap) wrap.className = wrap.className.replace(' dragging', '');
  }

  // ---------- الربط بالصفحة ----------
  function esc(v) {
    return String(v === null || v === undefined ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function note(text, warn) {
    var n = el('map-note');
    if (!n) return;
    n.className = 'mnote' + (warn ? ' warn' : '');
    n.textContent = text;
  }

  function wire() {
    var wrap = el('map-wrap');
    if (!wrap) return;
    wrap.addEventListener('touchstart', onDown, false);
    wrap.addEventListener('touchmove', onMove, false);
    wrap.addEventListener('touchend', onUp, false);
    wrap.addEventListener('touchcancel', onUp, false);
    wrap.addEventListener('mousedown', onDown, false);
    wrap.addEventListener('mousemove', onMove, false);
    wrap.addEventListener('mouseup', onUp, false);
    wrap.addEventListener('mouseleave', onUp, false);

    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;

      var z = t.closest('[data-map-zoom]');
      if (z) { e.preventDefault(); zoomBy(Number(z.getAttribute('data-map-zoom'))); return; }

      var recentre = t.closest('[data-map-recentre]');
      if (recentre) { e.preventDefault(); centred = false; fitAll(); render(); return; }

      var pin = t.closest('[data-pin]');
      if (pin) { e.preventDefault(); openSheet(pin.getAttribute('data-pin')); return; }

      var close = t.closest('[data-sheet-close]');
      if (close) { e.preventDefault(); closeSheet(); return; }

      var open = t.closest('[data-sheet-open]');
      if (open) {
        e.preventDefault();
        var b1 = bridge();
        if (b1 && b1.openChild && b1.go) { b1.openChild(openId); b1.go('05-control.html'); }
        return;
      }

      var hist = t.closest('[data-sheet-history]');
      if (hist) {
        e.preventDefault();
        var b2 = bridge();
        if (b2 && b2.openChild && b2.go) { b2.openChild(openId); b2.go('12-history.html'); }
        return;
      }
    }, true);

    window.addEventListener('resize', function () { render(); }, false);

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) stopPolling();
      else { load(); startPolling(); }
    });

    // أول ما الصفحة تفتح: نجيب المواقع، وبعدها كل ٢٠ ثانية وهي مفتوحة
    load();
    startPolling();
  }

  /** app.js بيسأل الدالة دي الأول: لو الصفحة دي صفحة الخريطة، هي اللي تتعامل مع الحدث. */
  window.__amanMap = function (ev, json) {
    if (ev === 'net:devices') { onDevices(json); return true; }
    return false;
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', wire);
  } else {
    wire();
  }
})();
