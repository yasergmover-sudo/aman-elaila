# aman-elaila: backend + transport state (9:30 PM Dec 15)

Repo https://github.com/yasergmover-sudo/aman-elaila (public). Project `aman-elaila` (yasergmover@gmail.com).
Firestore `(default)`: Standard, Native, europe-west1 (Belgium), free tier.
API key `amanunres`: AIzaSyCLlnM6KfNa6c418v_40CaW2lA_xVwNtYM (restricted to firestore + identitytoolkit).
Anonymous sign-in enabled in the Firebase console.

## Data model (firestore.rules, deployed)
- `families/{fam}` id = "f" + join code; owner, code, name.
- `families/{fam}/members/{uid}` role parent|child; self-join requires `code` == family code;
  a member may edit their own name but NOT their own role.
- `families/{fam}/devices/{deviceId}` lat, lon, acc, battery, online, ts, model.
- `families/{fam}/messages/{id}` sender must equal the auth uid, append-only.
- `families/{fam}/settings/{childUid}` only a parent writes; the child reads.
- `families/{fam}/alerts/{id}`, `consent/{childUid}`.

## App (Java, no SDK)
`Net.java` (HTTP), `Store.java` (all Firestore/Auth calls), `Bridge.net(action, arg)` runs off the UI thread and
answers the page with `window.amanEvent("net:<action>", json)`. ChildService pushes each fix when location sharing is on.
Screens: new `14-family.html` (create / join by code), composer added to `03-chat.html`, link from `09-settings.html`.

## Verified over REST with the app's exact request shapes (scripts/fb9.sh, fb10.sh, fb11.sh)
200: family create, parent member, child join by code, device write, parent read devices, message send,
     parent read messages, parent write switch, child read switch.
403: child self-promote to parent, child flip switches, outsider read, outsider join without code, spoofed sender,
     unauthenticated read.

## Not verified
Nothing has run on a real phone. APKs 0.2.0 build and are signed (same key), backend accepts their calls,
but no device install has happened.

## Tooling
Cloud Shell + http.server on 8080 for reading script output; type one short command per attempt; pin GitHub raw
URLs to a commit sha (the branch URL serves stale bytes for a while); the Cloud Shell VM restarts when idle.
