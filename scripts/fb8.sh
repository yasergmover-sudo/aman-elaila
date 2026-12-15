#!/bin/bash
P=aman-elaila
RAW=https://raw.githubusercontent.com/yasergmover-sudo/aman-elaila/main
KEY=AIzaSyCLlnM6KfNa6c418v_40CaW2lA_xVwNtYM
B="https://firestore.googleapis.com/v1/projects/$P/databases/(default)/documents"
echo "== deploy rules =="
mkdir -p /tmp/fb && cd /tmp/fb
curl -sL $RAW/firestore.rules -o firestore.rules
printf '{"firestore":{"rules":"firestore.rules"}}' > firebase.json
firebase deploy --only firestore:rules --project $P --non-interactive 2>&1 | tail -3
sleep 8
echo "== identities =="
S1=$(curl -s "https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=$KEY" -H 'Content-Type: application/json' -d '{"returnSecureToken":true}')
S2=$(curl -s "https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=$KEY" -H 'Content-Type: application/json' -d '{"returnSecureToken":true}')
T1=$(echo "$S1" | python3 -c 'import sys,json;print(json.load(sys.stdin).get("idToken",""))')
T2=$(echo "$S2" | python3 -c 'import sys,json;print(json.load(sys.stdin).get("idToken",""))')
U1=$(echo "$S1" | python3 -c 'import sys,json;print(json.load(sys.stdin).get("localId",""))')
U2=$(echo "$S2" | python3 -c 'import sys,json;print(json.load(sys.stdin).get("localId",""))')
echo "U1=$U1 U2=$U2"
echo "== parent creates family fam3 with code QRS456 =="
curl -s -o /dev/null -w "family:%{http_code}\n" -X PATCH -H "Authorization: Bearer $T1" -H 'Content-Type: application/json' \
 -d "{\"fields\":{\"owner\":{\"stringValue\":\"$U1\"},\"code\":{\"stringValue\":\"QRS456\"}}}" "$B/families/fam3"
curl -s -o /dev/null -w "parentmember:%{http_code}\n" -X PATCH -H "Authorization: Bearer $T1" -H 'Content-Type: application/json' \
 -d '{"fields":{"role":{"stringValue":"parent"}}}' "$B/families/fam3/members/$U1"
echo "== U2 joins with NO code (expect 403) =="
curl -s -o /dev/null -w "%{http_code}\n" -X PATCH -H "Authorization: Bearer $T2" -H 'Content-Type: application/json' \
 -d '{"fields":{"role":{"stringValue":"child"}}}' "$B/families/fam3/members/$U2"
echo "== U2 joins with WRONG code (expect 403) =="
curl -s -o /dev/null -w "%{http_code}\n" -X PATCH -H "Authorization: Bearer $T2" -H 'Content-Type: application/json' \
 -d '{"fields":{"role":{"stringValue":"child"},"code":{"stringValue":"WRONG"}}}' "$B/families/fam3/members/$U2"
echo "== U2 joins with RIGHT code (expect 200) =="
curl -s -o /dev/null -w "%{http_code}\n" -X PATCH -H "Authorization: Bearer $T2" -H 'Content-Type: application/json' \
 -d '{"fields":{"role":{"stringValue":"child"},"code":{"stringValue":"QRS456"}}}' "$B/families/fam3/members/$U2"
echo "== U2 now reads family (expect 200) =="
curl -s -o /dev/null -w "%{http_code}\n" -H "Authorization: Bearer $T2" "$B/families/fam3"
echo "== U2 writes device as child (expect 200) =="
curl -s -o /dev/null -w "%{http_code}\n" -X PATCH -H "Authorization: Bearer $T2" -H 'Content-Type: application/json' \
 -d '{"fields":{"lat":{"doubleValue":30.05},"lon":{"doubleValue":31.24},"battery":{"integerValue":"42"}}}' "$B/families/fam3/devices/child1"
echo "== U2 (child) tries to flip parent switches (expect 403) =="
curl -s -o /dev/null -w "%{http_code}\n" -X PATCH -H "Authorization: Bearer $T2" -H 'Content-Type: application/json' \
 -d '{"fields":{"location":{"booleanValue":false}}}' "$B/families/fam3/settings/$U2"
echo "== parent sets child switch (expect 200) =="
curl -s -o /dev/null -w "%{http_code}\n" -X PATCH -H "Authorization: Bearer $T1" -H 'Content-Type: application/json' \
 -d '{"fields":{"location":{"booleanValue":true},"chat":{"booleanValue":true}}}' "$B/families/fam3/settings/$U2"
echo "== U2 reads own switch (expect 200) =="
curl -s -o /dev/null -w "%{http_code}\n" -H "Authorization: Bearer $T2" "$B/families/fam3/settings/$U2"
echo FB8_DONE
nohup python3 -m http.server 8080 --directory /tmp >/dev/null 2>&1 &
