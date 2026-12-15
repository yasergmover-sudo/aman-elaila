#!/bin/bash
P=aman-elaila
KEY=AIzaSyCLlnM6KfNa6c418v_40CaW2lA_xVwNtYM
B="https://firestore.googleapis.com/v1/projects/$P/databases/(default)/documents"
S1=$(curl -s "https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=$KEY" -H 'Content-Type: application/json' -d '{"returnSecureToken":true}')
S2=$(curl -s "https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=$KEY" -H 'Content-Type: application/json' -d '{"returnSecureToken":true}')
T1=$(echo "$S1" | python3 -c 'import sys,json;print(json.load(sys.stdin).get("idToken",""))')
T2=$(echo "$S2" | python3 -c 'import sys,json;print(json.load(sys.stdin).get("idToken",""))')
U1=$(echo "$S1" | python3 -c 'import sys,json;print(json.load(sys.stdin).get("localId",""))')
U2=$(echo "$S2" | python3 -c 'import sys,json;print(json.load(sys.stdin).get("localId",""))')
echo "U1=$U1 U2=$U2 T1=${#T1} T2=${#T2}"
echo "== setup family fam2 for U1 =="
curl -s -X PATCH -H "Authorization: Bearer $T1" -H 'Content-Type: application/json' \
 -d "{\"fields\":{\"owner\":{\"stringValue\":\"$U1\"},\"code\":{\"stringValue\":\"ZZZ999\"}}}" "$B/families/fam2" | head -c 120
echo
curl -s -X PATCH -H "Authorization: Bearer $T1" -H 'Content-Type: application/json' \
 -d '{"fields":{"role":{"stringValue":"parent"}}}' "$B/families/fam2/members/$U1" | head -c 120
echo
echo "== U2 reads U1 family (expect 403) =="
curl -s -o /dev/null -w "%{http_code}\n" -H "Authorization: Bearer $T2" "$B/families/fam2"
echo "== U2 reads U1 device (expect 403) =="
curl -s -o /dev/null -w "%{http_code}\n" -H "Authorization: Bearer $T2" "$B/families/fam2/devices/dev1"
echo "== U2 writes into U1 family (expect 403) =="
curl -s -o /dev/null -w "%{http_code}\n" -X PATCH -H "Authorization: Bearer $T2" -H 'Content-Type: application/json' \
 -d '{"fields":{"role":{"stringValue":"parent"}}}' "$B/families/fam2/members/$U2"
echo "== U2 writes message claiming U1 as sender (expect 403) =="
curl -s -o /dev/null -w "%{http_code}\n" -X POST -H "Authorization: Bearer $T2" -H 'Content-Type: application/json' \
 -d "{\"fields\":{\"sender\":{\"stringValue\":\"$U1\"},\"text\":{\"stringValue\":\"spoof\"}}}" "$B/families/fam2/messages"
echo "== U1 own read still works (expect 200) =="
curl -s -o /dev/null -w "%{http_code}\n" -H "Authorization: Bearer $T1" "$B/families/fam2"
echo "== anonymous unauthenticated read (expect 403) =="
curl -s -o /dev/null -w "%{http_code}\n" "$B/families/fam2?key=$KEY"
echo FB7_DONE
nohup python3 -m http.server 8080 --directory /tmp >/dev/null 2>&1 &
