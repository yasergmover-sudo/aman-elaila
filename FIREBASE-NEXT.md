# Firebase backend: WORKING (verified 9:17 PM Dec 15)

Project `aman-elaila` (yasergmover@gmail.com). Repo https://github.com/yasergmover-sudo/aman-elaila

## Verified live
- Firestore `(default)`: Standard edition, Firestore Native, **europe-west1 (Belgium)**, free tier.
- Anonymous sign-in: **enabled** (Firebase console -> Authentication -> Anonymous -> Enable -> Save).
- API key `amanunres`: `AIzaSyCLlnM6KfNa6c418v_40CaW2lA_xVwNtYM`, restricted to firestore.googleapis.com + identitytoolkit.googleapis.com.
- Rules deployed from `firestore.rules` (commit 6997fcb).

## Acceptance matrix, all passing (scripts/fb9.sh reproduces it)
200: parent creates family / own member / sets child switches / child joins with code / child reads switches /
     child writes location / parent reads location / child sends message / parent reads messages
403: child flips own switches / outsider reads family / outsider joins with wrong code / outsider spoofs sender /
     unauthenticated read

## Rules bug found and fixed during verification
v1 allowed any signed-in user to create `families/{fam}/members/{their own uid}` for any family id, which
granted read access to that whole family. Fixed: self-join now requires `request.resource.data.code` to equal
the family's code; the family owner may also write their own member doc.

## Next: the app side
- Java over plain HTTPS to Firestore REST (no SDK). Needs: signUp -> idToken (refresh hourly), family create/join,
  device doc write from ChildService, message send/read, settings read, alerts.
- Then rebuild both APKs, push, and give Yasser an installable build that actually signs in and moves data.

## Tooling notes
- Cloud Shell: https://shell.cloud.google.com/?project=aman-elaila&show=terminal ; type one short command
  (`form-input --mode=keystrokes` then Enter); run repo scripts with
  `curl -sL https://raw.githubusercontent.com/yasergmover-sudo/aman-elaila/<sha>/scripts/<f>.sh|bash >/tmp/out.txt 2>&1`
  and read /tmp through a python http.server on 8080 (web preview URL of the session).
- GitHub raw caches for minutes: pin the sha when the file must be the version just pushed.
- The Cloud Shell VM restarts when idle and kills running scripts.
- Firebase console works fine for an existing project; anonymous provider is a switch + Save on the providers page.
