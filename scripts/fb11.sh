#!/bin/bash
P=aman-elaila
RAW=https://raw.githubusercontent.com/yasergmover-sudo/aman-elaila/MAINSHA
KEY=AIzaSyCLlnM6KfNa6c418v_40CaW2lA_xVwNtYM
B="https://firestore.googleapis.com/v1/projects/$P/databases/(default)/documents"
echo "== deploy =="
mkdir -p /tmp/fb && cd /tmp/fb
curl -sL $RAW/firestore.rules -o firestore.rules
grep -c "never their own role" firestore.rules
printf '{"firestore":{"rules":"firestore.rules"}}' > firebase.json
firebase deploy --only firestore:rules --project $P --non-interactive 2>&1 | tail -2
sleep 10
signup(){ curl -s "https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=$KEY" -H 'Content-Type: application/json' -d '{"returnSecureToken":true}'; }
tok(){ echo "$1" | python3 -c 'import sys,json;print(json.load(sys.stdin)["idToken"])'; }
id(){ echo "$1" | python3 -c 'import sys,json;print(json.load(sys.stdin)["localId"])'; }
S1=$(signup); S2=$(signup)
T1=$(tok "$S1"); T2=$(tok "$S2"); U1=$(id "$S1"); U2=$(id "$S2")
CODE=XYZ789; F=f$CODE
code(){ curl -s -o /dev/null -w "%{http_code}" "$@"; }
echo "parent family: $(code -X PATCH -H "Authorization: Bearer $T1" -H 'Content-Type: application/json' -d "{\"fields\":{\"owner\":{\"stringValue\":\"$U1\"},\"code\":{\"stringValue\":\"$CODE\"}}}" "$B/families/$F")"
echo "parent member: $(code -X PATCH -H "Authorization: Bearer $T1" -H 'Content-Type: application/json' -d '{"fields":{"role":{"stringValue":"parent"}}}' "$B/families/$F/members/$U1")"
echo "child joins with code (want 200): $(code -X PATCH -H "Authorization: Bearer $T2" -H 'Content-Type: application/json' -d "{\"fields\":{\"role\":{\"stringValue\":\"child\"},\"code\":{\"stringValue\":\"$CODE\"}}}" "$B/families/$F/members/$U2")"
echo "child promotes itself to parent (want 403): $(code -X PATCH -H "Authorization: Bearer $T2" -H 'Content-Type: application/json' -d '{"fields":{"role":{"stringValue":"parent"}}}' "$B/families/$F/members/$U2")"
echo "child edits own name (want 200): $(code -X PATCH -H "Authorization: Bearer $T2" -H 'Content-Type: application/json' -d '{"fields":{"role":{"stringValue":"child"},"name":{"stringValue":"سلمى"}}}' "$B/families/$F/members/$U2")"
echo "child flips switches (want 403): $(code -X PATCH -H "Authorization: Bearer $T2" -H 'Content-Type: application/json' -d '{"fields":{"location":{"booleanValue":false}}}' "$B/families/$F/settings/$U2")"
echo "parent sets switch (want 200): $(code -X PATCH -H "Authorization: Bearer $T1" -H 'Content-Type: application/json' -d '{"fields":{"location":{"booleanValue":true}}}' "$B/families/$F/settings/$U2")"
echo FB11_DONE
nohup python3 -m http.server 8080 --directory /tmp >/dev/null 2>&1 &
