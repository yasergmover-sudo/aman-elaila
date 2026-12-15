# Firebase backend: where this stands and what is left

Project: `aman-elaila` (Google account yasergmover@gmail.com). Repo: https://github.com/yasergmover-sudo/aman-elaila

## Done
- Cloud Shell authorized for this account (the "Authorize Cloud Shell" gate is behind us).
- Firestore `default` exists, but in **nam5 (US)**. Parent ordered recreation in **europe-west1** while it is still empty.
- Firestore API and Identity Toolkit API enabled on the project.
- `firestore.rules` and `docs/transport.md` pushed to the repo.

## Left, in order (run inside Cloud Shell)
1. Recreate Firestore in europe-west1:
   `gcloud firestore databases delete --database=default --project=aman-elaila --quiet`
   `gcloud firestore databases create --database=default --location=europe-west1 --type=firestore-native --project=aman-elaila`
2. Make it a Firebase project if it is not one yet: `firebase projects:addfirebase aman-elaila`
3. Anonymous sign-in on, through the admin API:
   `TOKEN=$(gcloud auth print-access-token)`
   `curl -s -X PATCH -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{"signIn":{"anonymous":{"enabled":true}}}' "https://identitytoolkit.googleapis.com/v1/projects/aman-elaila/config?updateMask=signIn.anonymous.enabled"`
4. API key:
   `gcloud services api-keys create --display-name=amankey --api-target=service=firestore.googleapis.com --api-target=service=identitytoolkit.googleapis.com --project=aman-elaila`
   then `gcloud services api-keys list --project=aman-elaila` and `gcloud services api-keys get-key-string <UID>`
5. Deploy rules from a repo clone in Cloud Shell: `firebase deploy --only firestore:rules --project aman-elaila`
6. Verify over REST with the key: two anonymous sign-ins (`accounts:signUp`), write family/member/location/message docs from two identities, read them back, and confirm a cross-family read is denied.

## Then
- Put the key + project id into the app, implement the transport in Java over HTTPS (no SDK), rebuild both APKs, push, and report the verified result to the parent.

## Cloud Shell UI notes
- Terminal page: `https://shell.cloud.google.com/?project=aman-elaila&show=terminal`
- Bulk `form-input` fails on the terminal; `--mode=keystrokes` works. Output is xterm-rendered and hard to scrape; wrap commands with `echo MK1` markers and read the AX `StaticText` rows.
- Typing long commands keystroke by keystroke is slow: prefer few chained commands, or push a script via a heredoc.
- The IDE view (`show=ide`) reopens the Gemini panel and hides the terminal; use `show=terminal` and click "Open Terminal" if the panel says no app is open.
