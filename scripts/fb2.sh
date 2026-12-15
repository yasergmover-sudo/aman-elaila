#!/bin/bash
P=aman-elaila
B="https://firestore.googleapis.com/v1/projects/$P/databases/(default)/documents"
echo "== addfirebase =="
TOKEN=$(gcloud auth print-access-token)
curl -s -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"locationParent":"projects/aman-elaila"}' \
  "https://firebase.googleapis.com/v1beta1/projects/$P:addFirebase" | head -c 300
echo
sleep 5
echo "== auth =="
TOKEN=$(gcloud auth print-access-token)
curl -s -X PATCH -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
 -d '{"signIn":{"anonymous":{"enabled":true}}}' \
 "https://identitytoolkit.googleapis.com/v1/projects/$P/config?updateMask=signIn.anonymous.enabled" | head -c 300
echo
echo "== key =="
gcloud services api-keys create --display-name=amanunres \
 --api-target=service=firestore.googleapis.com \
 --api-target=service=identitytoolkit.googleapis.com --project=$P 2>&1 | tail -2
KEYID=$(gcloud services api-keys list --project=$P --format="value(name)" --filter="displayName=amanunres" | head -1)
echo "KEYID=$KEYID"
KEY=$(gcloud services api-keys get-key-string "$KEYID" --format="value(keyString)" 2>&1)
echo "KEY=$KEY"
echo "== signup =="
S1=$(curl -s "https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=$KEY" -H 'Content-Type: application/json' -d '{"returnSecureToken":true}')
S2=$(curl -s "https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=$KEY" -H 'Content-Type: application/json' -d '{"returnSecureToken":true}')
T1=$(echo "$S1" | python3 -c 'import sys,json;print(json.load(sys.stdin).get("idToken",""))')
T2=$(echo "$S2" | python3 -c 'import sys,json;print(json.load(sys.stdin).get("idToken",""))')
U1=$(echo "$S1" | python3 -c 'import sys,json;print(json.load(sys.stdin).get("localId",""))')
echo "U1=$U1 T1len=${#T1} T2len=${#T2}"
echo "$S1" | head -c 200
echo
echo "== write family =="
curl -s -X PATCH -H "Authorization: Bearer $T1" -H 'Content-Type: application/json' \
 -d "{\"fields\":{\"owner\":{\"stringValue\":\"$U1\"},\"code\":{\"stringValue\":\"ABC123\"},\"name\":{\"stringValue\":\"test family\"}}}" \
 "$B/families/fam1" | head -c 250
echo
echo "== write member =="
curl -s -X PATCH -H "Authorization: Bearer $T1" -H 'Content-Type: application/json' \
 -d '{"fields":{"role":{"stringValue":"parent"}}}' "$B/families/fam1/members/$U1" | head -c 200
echo
echo "== write device =="
curl -s -X PATCH -H "Authorization: Bearer $T1" -H 'Content-Type: application/json' \
 -d '{"fields":{"lat":{"doubleValue":30.04},"lon":{"doubleValue":31.23},"battery":{"integerValue":"77"}}}' \
 "$B/families/fam1/devices/dev1" | head -c 200
echo
echo "== write message =="
curl -s -X POST -H "Authorization: Bearer $T1" -H 'Content-Type: application/json' \
 -d "{\"fields\":{\"sender\":{\"stringValue\":\"$U1\"},\"text\":{\"stringValue\":\"hello from the parent\"}}}" \
 "$B/families/fam1/messages" | head -c 250
echo
echo "== read back messages =="
curl -s -H "Authorization: Bearer $T1" "$B/families/fam1/messages" | head -c 400
echo
echo "== cross-family read (user2) http code =="
curl -s -o /dev/null -w "%{http_code}\n" -H "Authorization: Bearer $T2" "$B/families/fam1/devices/dev1"
echo FB2_DONE
