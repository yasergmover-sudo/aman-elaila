#!/bin/bash
P=aman-elaila
echo "== step1 firestore =="
gcloud firestore databases list --project=$P
gcloud firestore databases create --database=default --location=europe-west1 --type=firestore-native --project=$P 2>&1 | tail -5
gcloud firestore databases list --project=$P
echo "== step2 addfirebase =="
firebase projects:addfirebase $P 2>&1 | tail -5
echo "== step3 anonymous auth =="
TOKEN=$(gcloud auth print-access-token)
curl -s -X PATCH -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"signIn":{"anonymous":{"enabled":true}}}' \
  "https://identitytoolkit.googleapis.com/v1/projects/$P/config?updateMask=signIn.anonymous.enabled"
echo
echo "== step4 api key =="
gcloud services api-keys create --display-name=amankey \
  --api-target=service=firestore.googleapis.com \
  --api-target=service=identitytoolkit.googleapis.com --project=$P 2>&1 | tail -6
gcloud services api-keys list --project=$P --format="value(name,displayName)"
echo "FBSTEP_DONE"
