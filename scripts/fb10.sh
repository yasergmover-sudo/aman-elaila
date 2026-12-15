#!/bin/bash
P=aman-elaila
KEY=AIzaSyCLlnM6KfNa6c418v_40CaW2lA_xVwNtYM
B="https://firestore.googleapis.com/v1/projects/$P/databases/(default)/documents"
CODE=QWE123
F=f$CODE
signup(){ curl -s "https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=$KEY" -H 'Content-Type: application/json' -d '{"returnSecureToken":true}'; }
S1=$(signup); S2=$(signup); S3=$(signup)
tok(){ echo "$1" | python3 -c 'import sys,json;print(json.load(sys.stdin)["idToken"])'; }
id(){ echo "$1" | python3 -c 'import sys,json;print(json.load(sys.stdin)["localId"])'; }
T1=$(tok "$S1"); T2=$(tok "$S2"); T3=$(tok "$S3")
U1=$(id "$S1"); U2=$(id "$S2"); U3=$(id "$S3")
code(){ curl -s -o /dev/null -w "%{http_code}" "$@"; }
echo "app pattern: family id = f+CODE ($F)"
echo "parent creates family: $(code -X PATCH -H "Authorization: Bearer $T1" -H 'Content-Type: application/json' -d "{\"fields\":{\"owner\":{\"stringValue\":\"$U1\"},\"code\":{\"stringValue\":\"$CODE\"},\"name\":{\"stringValue\":\"عيلة\"},\"created\":{\"integerValue\":\"1\"}}}" "$B/families/$F")"
echo "parent own member: $(code -X PATCH -H "Authorization: Bearer $T1" -H 'Content-Type: application/json' -d '{"fields":{"role":{"stringValue":"parent"}}}' "$B/families/$F/members/$U1")"
echo "child joins by code only: $(code -X PATCH -H "Authorization: Bearer $T2" -H 'Content-Type: application/json' -d "{\"fields\":{\"role\":{\"stringValue\":\"child\"},\"code\":{\"stringValue\":\"$CODE\"}}}" "$B/families/$F/members/$U2")"
echo "child device write: $(code -X PATCH -H "Authorization: Bearer $T2" -H 'Content-Type: application/json' -d '{"fields":{"lat":{"doubleValue":30.0444},"lon":{"doubleValue":31.2357},"acc":{"doubleValue":12},"battery":{"integerValue":"64"},"online":{"booleanValue":true},"ts":{"integerValue":"1"},"model":{"stringValue":"test"}}}' "$B/families/$F/devices/dev1")"
echo "parent reads devices: $(code -H "Authorization: Bearer $T1" "$B/families/$F/devices")"
echo "child sends message: $(code -X POST -H "Authorization: Bearer $T2" -H 'Content-Type: application/json' -d "{\"fields\":{\"sender\":{\"stringValue\":\"$U2\"},\"text\":{\"stringValue\":\"وصلت\"},\"ts\":{\"integerValue\":\"2\"}}}" "$B/families/$F/messages")"
echo "parent reads messages: $(code -H "Authorization: Bearer $T1" "$B/families/$F/messages")"
echo "parent writes child switch: $(code -X PATCH -H "Authorization: Bearer $T1" -H 'Content-Type: application/json' -d '{"fields":{"location":{"booleanValue":true},"chat":{"booleanValue":true}}}' "$B/families/$F/settings/$U2")"
echo "child reads switch: $(code -H "Authorization: Bearer $T2" "$B/families/$F/settings/$U2")"
echo "outsider joins with the right code but is a stranger (want 200 by design: code is the key): $(code -X PATCH -H "Authorization: Bearer $T3" -H 'Content-Type: application/json' -d "{\"fields\":{\"role\":{\"stringValue\":\"child\"},\"code\":{\"stringValue\":\"$CODE\"}}}" "$B/families/$F/members/$U3")"
echo "outsider without code (want 403): $(code -X PATCH -H "Authorization: Bearer $T3" -H 'Content-Type: application/json' -d '{"fields":{"role":{"stringValue":"child"}}}' "$B/families/$F/members/$U3")"
echo FB10_DONE
nohup python3 -m http.server 8080 --directory /tmp >/dev/null 2>&1 &
