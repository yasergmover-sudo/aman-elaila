#!/bin/bash
P=aman-elaila
KEY=AIzaSyCLlnM6KfNa6c418v_40CaW2lA_xVwNtYM
B="https://firestore.googleapis.com/v1/projects/$P/databases/(default)/documents"
echo "== signup =="
S1=$(curl -s "https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=$KEY" -H 'Content-Type: application/json' -d '{"returnSecureToken":true}')
S2=$(curl -s "https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=$KEY" -H 'Content-Type: application/json' -d '{"returnSecureToken":true}')
T1=$(echo "$S1" | python3 -c 'import sys,json;print(json.load(sys.stdin).get("idToken",""))')
T2=$(echo "$S2" | python3 -c 'import sys,json;print(json.load(sys.stdin).get("localId",""))')
U2=$(echo "$S2" | python3 -c 'import sys,json;print(json.load(sys.stdin).get("localId",""))')
U1=$(echo "$S1" | python3 -c 'import sys,json;print(json.load(sys.stdin).get("localId",""))')
echo "U1=$U1 U2=$U2 T1len=${#T1} T2len=${#T2}"
echo "$S1" | head -c 120
echo
echo "== family =="
curl -s -X PATCH -H "Authorization: Bearer $T1" -H 'Content-Type: application/json' \
 -d "{\"fields\":{\"owner\":{\"stringValue\":\"$U1\"},\"code\":{\"stringValue\":\"ABC123\"},\"name\":{\"stringValue\":\"test family\"}}}" \
 "$B/families/fam1" | head -c 200
echo
echo "== member parent =="
curl -s -X PATCH -H "Authorization: Bearer $T1" -H 'Content-Type: application/json' \
 -d '{"fields":{"role":{"stringValue":"parent"}}}' "$B/families/fam1/members/$U1" | head -c 200
echo
echo "== device location =="
curl -s -X PATCH -H "Authorization: Bearer $T1" -H 'Content-Type: application/json' \
 -d '{"fields":{"lat":{"doubleValue":30.0444},"lon":{"doubleValue":31.2357},"battery":{"integerValue":"77"},"online":{"booleanValue":true}}}' \
 "$B/families/fam1/devices/dev1" | head -c 250
echo
echo "== message =="
curl -s -X POST -H "Authorization: Bearer $T1" -H 'Content-Type: application/json' \
 -d "{\"fields\":{\"sender\":{\"stringValue\":\"$U1\"},\"text\":{\"stringValue\":\"hello from the parent\"}}}" \
 "$B/families/fam1/messages" | head -c 250
echo
echo "== read back =="
curl -s -H "Authorization: Bearer $T1" "$B/families/fam1/messages" | head -c 300
echo
echo "== read device back =="
curl -s -H "Authorization: Bearer $T1" "$B/families/fam1/devices/dev1" | head -c 300
echo
echo "== cross-family read http code (expect 403) =="
curl -s -o /dev/null -w "%{http_code}\n" -H "Authorization: Bearer $T2" "$B/families/fam1/devices/dev1"
echo FB6_DONE
nohup python3 -m http.server 8080 --directory /tmp >/dev/null 2>&1 &
