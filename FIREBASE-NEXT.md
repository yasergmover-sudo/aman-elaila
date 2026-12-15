# Firebase backend: state at 8:51 PM Dec 15

Project `aman-elaila` (yasergmover@gmail.com). Repo https://github.com/yasergmover-sudo/aman-elaila

## Verified done
- Firestore `(default)`: Standard edition, Firestore Native, **europe-west1 (Belgium)**, created 20:40:33, free tier. Old nam5 database deleted.
- `firestore.rules` deployed to cloud.firestore (firebase deploy said "released rules").
- API key `amanunres`: `AIzaSyCLlnM6KfNa6c418v_40CaW2lA_xVwNtYM`, restricted to firestore.googleapis.com + identitytoolkit.googleapis.com.

## Blocker
- Project is not a Firebase project yet, so `accounts:signUp` returns CONFIGURATION_NOT_FOUND.
- `POST firebase.googleapis.com/v1beta1/projects/aman-elaila:addFirebase` with `{"locationParent":...}` -> 400 unknown field. Retried with `firebase projects:addfirebase aman-elaila` but the Cloud Shell VM restarted mid-run.
- Next: run `scripts/fb3.sh` again (addfirebase CLI + auth PATCH + two-identity verify). If the CLI hangs, add the project to Firebase from the console: https://console.firebase.google.com/?project=aman-elaila

## How the Cloud Shell channel works
- Page: https://shell.cloud.google.com/?project=aman-elaila&show=terminal
- Run scripts from the repo instead of typing long commands:
  `curl -sL https://raw.githubusercontent.com/yasergmover-sudo/aman-elaila/main/scripts/fb3.sh|bash >/tmp/out3.txt 2>&1`
- A python http.server on 8080 serves /tmp; read results at
  https://8080-cs-e8d6075b-59d1-49be-b555-837a5a84aad5.cs-europe-west1-haha.cloudshell.dev/out3.txt
- Type one short command per attempt (`form-input --mode=keystrokes`), then Enter; bulk fill does not work.
- The VM restarts if idle, killing running scripts and truncating output.
