#!/bin/sh
# فحص شامل لكل مسار في البرنامج. بيشتغل على أي نظام: على لينكس بيستخدم شاشة
# تجريبية، وعلى ويندوز بيختبر الشاشة الحقيقية.
#   ./tests/smoke.sh /path/to/aman
BIN=${1:-./dist/aman-linux}
PORT=${2:-8899}
DIR=$(mktemp -d)
PASS=0; FAIL=0
ok(){ PASS=$((PASS+1)); printf '  ✓ %s\n' "$1"; }
no(){ FAIL=$((FAIL+1)); printf '  ✗ %s — %s\n' "$1" "$2"; }
chk(){ # name expected actual
  if [ "$2" = "$3" ]; then ok "$1"; else no "$1" "متوقع $2 وطلع $3"; fi
}
chk_has(){ if printf '%s' "$3" | grep -q "$2"; then ok "$1"; else no "$1" "مفيش «$2»"; fi }

AMANPC_DIR=$DIR "$BIN" -port $PORT > "$DIR/log" 2>&1 &
PID=$!
sleep 2
KEY=$(python3 -c "import json;print(json.load(open('$DIR/config.json'))['key'])" 2>/dev/null)
B="http://127.0.0.1:$PORT"

echo "— الأساس"
chk_has "المفتاح اتولد" "-" "$KEY"
chk "بدون مفتاح = 401" "401" "$(curl -s -o /dev/null -w '%{http_code}' $B/api/state)"
chk_has "الحالة بترد" '"ok":true' "$(curl -s "$B/api/state?k=$KEY")"

echo "— الشاشة"
curl -s "$B/api/frame?k=$KEY&w=800&q=60" -o "$DIR/f.jpg"
chk_has "لقطة شاشة JPEG" "JPEG" "$(python3 -c "from PIL import Image;print(Image.open('$DIR/f.jpg').format)" 2>&1)"
timeout 3 curl -s "$B/api/stream?k=$KEY&w=480&q=45&fps=6" -o "$DIR/s.bin"
N=$(python3 -c "print(open('$DIR/s.bin','rb').read().count(b'--amanframe'))")
if [ "$N" -ge 3 ]; then ok "البث المباشر ($N إطار في ٣ ثواني)"; else no "البث المباشر" "إطارات: $N"; fi

echo "— التحكم"
for c in '{"action":"mouse","op":"move","x":0.3,"y":0.7}' '{"action":"mouse","op":"click","x":0.3,"y":0.7}' '{"action":"mouse","op":"click","x":0.5,"y":0.5,"button":"right"}' '{"action":"scroll","dy":3}' '{"action":"key","key":"enter"}' '{"action":"key","keys":["ctrl","c"]}' '{"action":"text","text":"مرحبا"}'; do
  chk_has "أمر $(printf '%s' "$c" | cut -c1-40)" '"ok":true' "$(curl -s -X POST "$B/api/cmd?k=$KEY" -d "$c")"
done
chk_has "أمر غلط بيترفض" '"ok":false' "$(curl -s -X POST "$B/api/cmd?k=$KEY" -d '{"action":"xxx"}')"

echo "— البرامج والرسالة والنظام"
chk_has "قايمة البرامج" '"suggested"' "$(curl -s "$B/api/apps?k=$KEY")"
chk_has "رسالة على الشاشة" '"ok":true' "$(curl -s -X POST "$B/api/cmd?k=$KEY" -d '{"action":"msg","text":"فحص","seconds":2}')"
for op in lock monitoroff desktop; do
  chk_has "النظام: $op" '"ok":true' "$(curl -s -X POST "$B/api/cmd?k=$KEY" -d "{\"action\":\"sys\",\"op\":\"$op\"}")"
done
chk_has "الحافظة" '"ok":true' "$(curl -s -X POST "$B/api/cmd?k=$KEY" -d '{"action":"clip","op":"get"}')"
chk_has "قراءة نص النافذة" '"ok":true' "$(curl -s -X POST "$B/api/cmd?k=$KEY" -d '{"action":"read","op":"window"}')"

echo "— السجل والتنبيهات والاحتفاظ"
chk_has "السجل" '"entries"' "$(curl -s "$B/api/log?k=$KEY&n=20")"
chk_has "سجل البرامج" '"entries"' "$(curl -s "$B/api/usage?k=$KEY")"
chk_has "تنبيهات الحسابات" '"alerts"' "$(curl -s "$B/api/alerts?k=$KEY")"
chk_has "الحسابات" '"users"' "$(curl -s "$B/api/accounts?k=$KEY")"
chk_has "احتفاظ ٧ أيام" '"retain":7' "$(curl -s -X POST "$B/api/cmd?k=$KEY" -d '{"action":"settings","op":"retain","count":7}')"
chk_has "لقطات كل ٥ دقايق" '"shots":5' "$(curl -s -X POST "$B/api/cmd?k=$KEY" -d '{"action":"settings","op":"shots","count":5}')"
chk_has "مسح الكل" '"ok":true' "$(curl -s -X POST "$B/api/cmd?k=$KEY" -d '{"action":"clear"}')"
LEFT=$(curl -s "$B/api/log?k=$KEY" | python3 -c "import json,sys;print(len(json.load(sys.stdin)['entries']))")
if [ "$LEFT" -le 1 ]; then ok "بعد المسح السجل فاضي"; else no "بعد المسح" "فضل $LEFT"; fi

echo "— العيلة"
chk_has "حالة العيلة" '"family"' "$(curl -s "$B/api/family?k=$KEY")"
chk_has "انضمام بكود غلط بيترفض" '"ok":false' "$(curl -s -X POST "$B/api/family?k=$KEY" -d '{"op":"join","code":"ZZZZZZ","role":"child","name":"test"}')"

echo "— الريلاي (اتصال خارجي)"
RELAY=$(dirname "$BIN")/amanrelay-linux
kill $PID 2>/dev/null; sleep 1
DIR2=$(mktemp -d)
if [ -x "$RELAY" ]; then
  "$RELAY" -listen 127.0.0.1:9555 -key "$KEY" > "$DIR/relay" 2>&1 &
  RPID=$!
  sleep 1
  AMANPC_DIR=$DIR "$BIN" -port 8898 -relay http://127.0.0.1:9555 -device t1 > "$DIR/log2" 2>&1 &
  P2=$!
  sleep 4
  chk_has "الحالة عبر الريلاي" '"ok":true' "$(curl -s --max-time 15 "http://127.0.0.1:9555/t/t1/api/state?k=$KEY")"
  curl -s --max-time 15 "http://127.0.0.1:9555/t/t1/api/frame?k=$KEY&w=600" -o "$DIR/r.jpg"
  chk_has "لقطة عبر الريلاي" "JPEG" "$(python3 -c "from PIL import Image;print(Image.open('$DIR/r.jpg').format)" 2>&1)"
  chk "مفتاح غلط عبر الريلاي = 401" "401" "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:9555/t/t1/api/state?k=WRONG")"
  kill $P2 $RPID 2>/dev/null
fi

echo
echo "النتيجة: $PASS ناجح، $FAIL فاشل"
[ "$FAIL" -eq 0 ] || exit 1
