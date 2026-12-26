// الخريطة: الحسابات اللي بتحدد المكان، والكلام اللي بيقول الموقع ده قديم ولا لأ.
//
// المكان الغلط على خريطة أسوأ من مفيش خريطة: ولي أمر بيشوف دبوس في مكان، وممكن يبني عليه
// قرار. فالحسابات بتتفحص لوحدها هنا، والكلام اللي تحت الدبوس كمان - من غير محاكي ومن غير
// موبايل. الصفحة نفسها بتتراجع بصورة في نفس اليوم.
//
//   node tests/web/map.mjs
import fs from 'fs';
import vm from 'vm';

const src = fs.readFileSync('app/assets/www/map.js', 'utf8');
const ctx = { window: {}, console };
vm.createContext(ctx);
vm.runInContext(src, ctx, { filename: 'map.js' });

const M = ctx.window.__amanMapMath;
if (!M) { console.error('FAIL  map.js did not expose __amanMapMath'); process.exit(1); }

let failures = 0, checks = 0;
function ok(name, cond, detail) {
  checks++;
  if (!cond) { failures++; console.error('FAIL  ' + name + (detail ? ': ' + detail : '')); }
  else console.log('ok    ' + name);
}
function near(a, b, eps) { return Math.abs(a - b) <= (eps || 1e-6); }

// ---------- 1. Mercator: الذهاب والعودة ----------
const places = [[30.0444, 31.2357], [-33.86, 151.2], [51.5, -0.12], [0, 0], [64.1, -21.9]];
for (const [lat, lon] of places) {
  for (const z of [3, 8, 12, 16, 18]) {
    const x = M.lonToX(lon, z), y = M.latToY(lat, z);
    const lon2 = M.xToLon(x, z), lat2 = M.yToLat(y, z);
    ok('round trip ' + lat + ',' + lon + ' at z' + z,
      near(lon2, lon, 1e-6) && near(lat2, lat, 1e-6), lon2 + ' / ' + lat2);
  }
}

// ---------- 2. قيم معروفة، محسوبة بعيد عن الكود ----------
// z0 = بلاطة واحدة ٢٥٦ بكسل: خط جرينتش في النص، وخط الاستواء في النص
ok('z0 lon 0 is the middle', near(M.lonToX(0, 0), 128));
ok('z0 lat 0 is the middle', near(M.latToY(0, 0), 128));
ok('z0 lon -180 is the left edge', near(M.lonToX(-180, 0), 0));
ok('z0 lon 180 is the right edge', near(M.lonToX(180, 0), 256));
ok('z1 has twice the world', M.worldSize(1) === 512);
ok('y grows towards the south', M.latToY(30, 12) > M.latToY(40, 12));
ok('x grows towards the east', M.lonToX(31, 12) > M.lonToX(30, 12));

// ---------- 3. الحدود ----------
ok('zoom is held between 3 and 18', M.clampZoom(1) === 3 && M.clampZoom(30) === 18);
ok('latitude is held below the pole', M.clampLat(89) === 85 && M.clampLat(-89) === -85);

// ---------- 4. العمر: الكلام اللي تحت الدبوس ----------
ok('under a minute says now', M.ago(20 * 1000) === 'دلوقتي');
ok('one minute', M.ago(70 * 1000) === 'قبل دقيقة');
ok('two minutes', M.ago(2 * 60 * 1000) === 'قبل دقيقتين');
ok('seven minutes', M.ago(7 * 60 * 1000) === 'قبل ٧ دقايق');
ok('three hours', M.ago(3 * 3600 * 1000) === 'قبل ٣ ساعات');
ok('a day and a bit', M.ago(26 * 3600 * 1000) === 'قبل يوم');
ok('three days', M.ago(3 * 24 * 3600 * 1000) === 'قبل ٣ أيام');
ok('a clock that is ahead is not a negative age', M.ago(-5000) === 'دلوقتي');

// ---------- 4b. ساعة متقدمة: الموقع اللي جاي من المستقبل مش «دلوقتي» ----------
ok('ten minutes ahead is not live', M.future(-10 * 60 * 1000) === true);
ok('half a minute ahead is tolerated as clock drift', M.future(-30 * 1000) === false);
ok('a fix from the future reads cold, never fresh', M.freshness(-10 * 60 * 1000) === 'cold');

// ---------- 5. متى يبقى الدبوس مش مؤكد ----------
ok('a fresh fix is solid', M.freshness(60 * 1000) === 'fresh');
ok('ten minutes is warm', M.freshness(10 * 60 * 1000) === 'warm');
ok('forty-five minutes is cold', M.freshness(45 * 60 * 1000) === 'cold');
ok('no fix at all is cold', M.freshness(-1) === 'cold');
// ساعة متقدمة ثانية أو دقيقتين دي فروق ساعات عادية، مش دليل إنه مش هناك
ok('a fix half a minute ahead still reads live', M.freshness(-30 * 1000) === 'fresh');
ok('a fix a minute ahead still reads live', M.freshness(-60 * 1000) === 'fresh');
ok('two minutes ahead is still tolerated', M.freshness(-120 * 1000) === 'fresh');
ok('three minutes ahead is not live', M.freshness(-3 * 60 * 1000) === 'cold');

// ---------- 6. الأرقام عربية في الكلام العربي ----------
ok('digits are arabic', M.ar(7) === '٧' && M.ar(2026) === '٢٠٢٦');

if (failures) { console.error('map: ' + failures + ' of ' + checks + ' checks failed'); process.exit(1); }
console.log('map: all ' + checks + ' checks passed');
