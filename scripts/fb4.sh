#!/bin/bash
P=aman-elaila
KEY=AIzaSyCLlnM6KfNa6c418v_40CaW2lA_xVwNtYM
TOKEN=$(gcloud auth print-access-token)
echo "== addfirebase empty body =="
curl -s -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{}' "https://firebase.googleapis.com/v1beta1/projects/$P:addFirebase" | head -c 400
echo
sleep 10
TOKEN=$(gcloud auth print-access-token)
echo "== auth =="
curl -s -X PATCH -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
 -d '{"signIn":{"anonymous":{"enabled":true}}}' \
 "https://identitytoolkit.googleapis.com/v1/projects/$P/config?updateMask=signIn.anonymous.enabled" | head -c 400
echo
echo "== signup =="
curl -s "https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=$KEY" -H 'Content-Type: application/json' -d '{"returnSecureToken":true}' | head -c 300
echo
echo FB4_DONE
