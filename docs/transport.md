# How the two phones talk

Chosen backend: Firebase (free tier) on the family's Google account, reached over the
Firestore REST API. No Firebase SDK in the app: the build is Gradle-free on purpose, and
REST gives the same realtime behaviour with plain HTTPS.

## Sign-in

1. Each phone signs in anonymously (`identitytoolkit.googleapis.com/v1/accounts:signUp`)
   and keeps its `idToken` + `refreshToken`. The token lasts an hour; refresh with
   `securetoken.googleapis.com/v1/token`.
2. The parent app creates the family document and gets a short join code.
3. The child app (or the second parent) types the code, which maps to
   `families/{famId}` and writes a member document for its own uid.

## Documents

```
families/{famId}                     name, code, owner, createdAt
families/{famId}/members/{uid}       role: parent|child, name, joinedAt
families/{famId}/devices/{deviceId}  childId, lat, lon, acc, battery, charging, online, ts
families/{famId}/messages/{msgId}    sender, kind: text|voice|photo|ok|notok|sos, body, ts
families/{famId}/alerts/{alertId}    childId, kind, body, ts, seen
families/{famId}/settings/{childId}  one boolean per switch
families/{famId}/consent/{childId}   what the child allowed, when, and what they cancelled
```

## Reading live

Firestore REST supports `documents:listen` (server-streaming over HTTPS). The app holds one
listen per collection it needs while it is in the foreground, and falls back to a 30-second
`documents:runQuery` poll when the stream drops. Location writes are throttled to one every
30 seconds and only when the fix moved more than 20 metres.

## What the child app obeys

The child app reads `settings/{childId}` on start and on every change. A switch that is off
means the matching work does not run at all: no location writes, no notification reading,
no camera, no gallery, no screen share. The child's consent screen reads the same document,
so the two screens can never disagree.
