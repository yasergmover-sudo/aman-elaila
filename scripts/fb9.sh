#!/bin/bash
P=aman-elaila
RAW=https://raw.githubusercontent.com/yasergmover-sudo/aman-elaila/ced0e12
KEY=AIzaSyCLlnM6KfNa6c418v_40CaW2lA_xVwNtYM
B="https://firestore.googleapis.com/v1/projects/$P/databases/(default)/documents"
echo "== deploy rules =="
mkdir -p /tmp/fb && cd /tmp/fb
curl -sL $RAW/firestore.rules -o firestore.rules
printf '{"firestore":{"rules":"firestore.rules"}}' > firebase.json
grep -n "data.owner" firestore.rules
firebase deploy --only firestore:rules --project $P --non-interactive 2>&1 | tail -2
sleep 10
S1=$(curl -s "https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=$KEY" -H 'Content-Type: application/json' -d '{"returnSecureToken":true}')
S2=$(curl -s "https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=$KEY" -H 'Content-Type: application/json' -d '{"returnSecureToken":true}')
S3=$(curl -s "https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=$KEY" -H 'Content-Type: application/json' -d '{"returnSecureToken":true}')
T1=$(echo "$S1" | python3 -c 'import sys,json;print(json.load(sys.stdin)["idToken"])')
T2=$(echo "$S2" | python3 -c 'import sys,json;print(json.load(sys.stdin)["idToken"])')
T3=$(echo "$S3" | python3 -c 'import sys,json;print(json.load(sys.stdin)["idToken"])')
U1=$(echo "$S1" | python3 -c 'import sys,json;print(json.load(sys.stdin)["localId"])')
U2=$(echo "$S2" | python3 -c 'import sys,json;print(json.load(sys.stdin)["localId"])')
U3=$(echo "$S3" | python3 -c 'import sys,json;print(json.load(sys.stdin)["localId"])')
echo "parent=$U1 child=$U2 outsider=third"
code(){ curl -s -o /dev/null -w "%{http_code}" "$@"; }
F=fam$RANDOM
U3=$(echo "$S3" | python3 -c 'import sys,json;print(json.load(sys.stdin)["localId"])')
echo "family id: $F"
echo "parent creates family (want 200): $(code -X PATCH -H "Authorization: Bearer $T1" -H 'Content-Type: application/json' -d "{\"fields\":{\"owner\":{\"stringValue\":\"$U1\"},\"code\":{\"stringValue\":\"QRS456\"},\"name\":{\"stringValue\":\"family\"}}}" "$B/families/$F")"
echo "parent writes own member (want 200): $(code -X PATCH -H "Authorization: Bearer $T1" -H 'Content-Type: application/json' -d '{"fields":{"role":{"stringValue":"parent"}}}' "$B/families/$F/members/$U1")"
echo "parent sets child switches (want 200): $(code -X PATCH -H "Authorization: Bearer $T1" -H 'Content-Type: application/json' -d '{"fields":{"location":{"booleanValue":true},"chat":{"booleanValue":true},"camera":{"booleanValue":false}}}' "$B/families/$F/settings/$U2")"
echo "child joins with right code (want 200): $(code -X PATCH -H "Authorization: Bearer $T2" -H 'Content-Type: application/json' -d '{"fields":{"role":{"stringValue":"child"},"code":{"stringValue":"QRS456"}}}' "$B/families/$F/members/$U2")"
echo "child reads switches (want 200): $(code -H "Authorization: Bearer $T2" "$B/families/$F/settings/$U2")"
echo "child writes own location (want 200): $(code -X PATCH -H "Authorization: Bearer $T2" -H 'Content-Type: application/json' -d '{"fields":{"lat":{"doubleValue":30.0444},"lon":{"doubleValue":31.2357},"battery":{"integerValue":"77"},"online":{"booleanValue":true}}}' "$B/families/$F/devices/child1")"
echo "parent reads child location (want 200): $(code -H "Authorization: Bearer $T1" "$B/families/$F/devices/child1")"
echo "child sends message (want 200): $(code -X POST -H "Authorization: Bearer $T2" -H 'Content-Type: application/json' -d "{\"fields\":{\"sender\":{\"stringValue\":\"$U2\"},\"text\":{\"stringValue\":\"وصلت البيت\"}}}" "$B/families/$F/messages")"
echo "parent reads messages (want 200): $(code -H "Authorization: Bearer $T1" "$B/families/$F/messages")"
echo "child flips own switches (want 403): $(code -X PATCH -H "Authorization: Bearer $T2" -H 'Content-Type: application/json' -d '{"fields":{"location":{"booleanValue":false}}}' "$B/families/$F/settings/$U2")"
echo "outsider reads family (want 403): $(code -H "Authorization: Bearer $T3" "$B/families/$F")"
echo "outsider joins with wrong code (want 403): $(code -X PATCH -H "Authorization: Bearer $T3" -H 'Content-Type: application/json' -d '{"fields":{"role":{"stringValue":"child"},"code":{"stringValue":"NOPE"}}}' "$B/families/$F/members/$U3")"
echo "outsider sends spoofed message (want 403): $(code -X POST -H "Authorization: Bearer $T3" -H 'Content-Type: application/json' -d "{\"fields\":{\"sender\":{\"stringValue\":\"$U2\"},\"text\":{\"stringValue\":\"spoof\"}}}" "$B/families/$F/messages")"
echo "unauthenticated read (want 403): $(code "$B/families/$F?key=$KEY")"
echo FB9_DONE
nohup python3 -m http.server 8080 --directory /tmp >/dev/null 2>&1 &
