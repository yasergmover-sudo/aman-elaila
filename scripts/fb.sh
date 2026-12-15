#!/bin/bash
P=aman-elaila
RAW=https://raw.githubusercontent.com/yasergmover-sudo/aman-elaila/main
echo "== db =="
gcloud firestore databases list --project=$P
echo "== auth =="
TOKEN=$(gcloud auth print-access-token)
curl -s -X PATCH -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
 -d '{"signIn":{"anonymous":{"enabled":true}}}' \
 "https://identitytoolkit.googleapis.com/v1/projects/$P/config?updateMask=signIn.anonymous.enabled"
echo
echo "== key =="
gcloud services api-keys create --display-name=amanunres --project=$P 2>&1 | tail -3
UID=$(gcloud services api-keys list --project=$P --format="value(name)" --filter="displayName=amanunres" | head -1)
echo "UID=$UID"
gcloud services api-keys get-key-string "$UID" 2>&1
echo "== rules =="
gcloud services enable firebaserules.googleapis.com --project=$P 2>&1 | tail -2
mkdir -p /tmp/fb && cd /tmp/fb
curl -sL $RAW/firestore.rules -o firestore.rules
head -2 firestore.rules
printf '{"firestore":{"rules":"firestore.rules"}}' > firebase.json
firebase deploy --only firestore:rules --project $P --non-interactive 2>&1 | tail -6
echo "FBSTEP_DONE"
