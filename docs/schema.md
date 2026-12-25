# Firestore schema — aman-elaila (shared by the Android app and the desktop agent)

Project: `aman-elaila` · database `(default)` · region europe-west1 · anonymous auth.
REST base: `https://firestore.googleapis.com/v1/projects/aman-elaila/databases/(default)/documents/`
API key used by the apps: `AIzaSyCLlnM6KfNa6c418v_40CaW2lA_xVwNtYM`.
Every request is `Authorization: Bearer <idToken>` from
`POST https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=<KEY>` with `{"returnSecureToken":true}`,
refresh with `POST https://securetoken.googleapis.com/v1/token?key=<KEY>` and `grant_type=refresh_token`.
Values are Firestore typed values: `{"stringValue":…}`, `{"integerValue":"123"}` (string!), `{"doubleValue":1.2}`,
`{"booleanValue":true}`, `{"arrayValue":{"values":[…]}}`, `{"mapValue":{"fields":{…}}}`.

## Tree

```
families/{fam}                        fam = "f" + join code (6 chars, upper case)
  owner: string                       uid of the parent who created it
  code: string                        the join code, as typed
  name: string

families/{fam}/members/{uid}
  role: "parent" | "child"
  name: string
  code: string                        only present on the doc a joining device writes
  controller: boolean                 optional; set by a parent to mark another member as a controller

families/{fam}/devices/{deviceId}     one doc per installed app instance (phone, tablet or computer)
  lat: double, lon: double, acc: double
  battery: integer, online: boolean, ts: integer (ms epoch)
  model: string                       Build.MODEL
  deviceName: string                  friendly name shown to the family
  kind: "phone" | "tablet" | "computer"
  role: "parent" | "child"            the device's role in the family (independent of kind)
  # child → parent payloads, each written with a partial update (updateMask), never a full replace:
  notifs: string                      JSON array of {app,pkg,title,text,ts} (max 40)
  notifTs: integer
  gallery: string                     JSON array of {id,name,ts,size,thumb(base64 jpeg)}
  galleryTs: integer
  photo: string                       base64 jpeg of the one photo the parent asked for
  photoId: string, photoTs: integer
  trail: string                       JSON array of {lat,lon,ts}, one point per 5 minutes, max 200
  week: string                        JSON map "yyyy-MM-dd" → minutes
  historyTs: integer
  calls: string                       JSON array of {number,type,ts,secs}
  sms: string                         JSON array of {address,text,ts,type}
  commsTs: integer

families/{fam}/settings/{childUid}    the switches a controller sets for one device/member
  location, chat, bedtime, notif, gallery, history, zones, gpsalert, netalert, weekly,
  appblock, limit, netpause, dnsfilter, school, calls, sms, hide, admin, installBlock: boolean
  winStart, winEnd: integer (hours, bedtime)
  schoolStart, schoolEnd: integer (hours)
  schoolDays: string "0,1,2,3,4"     0 = Sunday
  limitMin: integer
  retentionDays: integer              7 or 30
  skin: string                        shield|notepad|calc|tools|clock|weather|wallet
  skinName: string                    custom in-app name (max 20 chars)
  blocked, allow: array<string>       package names
  lockAt: integer                     ms epoch; the device locks when it sees a newer value
  pingAt: integer                     ms epoch; the device rings and sends a fix
  grantMin, grantAt: integer          extra minutes for today
  allowUntil: integer                 installs allowed until this time
  galleryReq: string                  photo id the parent asked for
  zoneList: string                    JSON array of {name,lat,lon,r}
  msgText: string, msgSecs: integer, msgAt: integer        overlay message
  cmdType: string, cmdArg: string, cmdAt: integer          remote control command
  wipeAt: integer                     delete every record on the device
  installBlock: boolean

families/{fam}/messages/{id}
  sender: string (uid), text: string, ts: integer
  # a voice note adds three fields to the message row; the clip itself is a separate document
  kind: string                        "voice" (absent means a text message)
  voice: string                       id of the clip under families/{fam}/voices
  dur: integer                        milliseconds, 1..62000

families/{fam}/voices/{id}            one voice clip, one document
  sender: string (uid), to: string    same audience as the message row that names it
  mime: string                        audio/webm (opus), audio/mp4, audio/ogg or audio/aac
  dur: integer                        milliseconds
  audio: string                       base64 of the clip
  ts: integer

> ### Why the clip is not in the message row, and what that costs
>
> The chat polls `messages` every 10 seconds on both phones. With the audio inside the message
> row, every poll would carry every clip in the newest 50 messages - megabytes per minute on
> mobile data and straight into the free Firestore quota. So the clip lives in its own document
> and is fetched only when somebody presses play.
>
> The cost of that split: the writer has to create the clip before the message row, because the
> row has to name an id that exists. If the message write then fails (network drop between the
> two calls), the clip stays behind with nothing pointing at it. It is invisible and unreadable -
> nobody ever learns its id - but it occupies storage and cannot be cleaned up, because the rules
> say `allow update, delete: if false` on `voices` so that a sent voice note cannot be edited or
> withdrawn. The client retries the message write once and, if it still fails, tells the sender
> plainly that the clip went up without its message.
>
> Closing the hole needs a rules change, and it is not free: the cheapest version is to let the
> sender delete their own clip (`allow delete: if resource.data.sender == request.auth.uid`), and
> that also lets a child withdraw a voice note after sending it - the other phone may already have
> heard it, so the deletion is a false promise as much as a cleanup. A cleanup path without that
> permission would need a privileged writer (Cloud Functions), which this project cannot run: it
> is on the free Spark plan, where Cloud Functions and Cloud Storage both require Blaze. So the
> orphan is left in place on purpose, and this paragraph is here so the next person knows it was a
> decision and not an oversight.

families/{fam}/alerts/{id}            the family log; also the audit trail
  kind: string                        sos|checkin|keyword|tamper|zone|install|battery|sim|extend|
                                      blocked|remote|audit|wipe
  text: string, from: string (uid), ts: integer

families/{fam}/consent/{childUid}
  the child's own consent record (readable by the child)
```

## Rules (deployed, `firestore.rules` in the repo)

- Everything is family-scoped; a device must be a member of `families/{fam}/members/{uid}` to read anything.
- Joining requires the family `code`; a member may edit their own `name` but never their own `role`.
- `settings/*` is written only by a parent-role member.
- `messages` are append-only and the sender must equal the auth uid.

## Commands (as implemented today, 0.6.1)

There is no separate commands collection yet. A controller writes **fields on the target device's settings doc**
(`families/{fam}/settings/{deviceId}`) and the device picks them up on its next sync (about every 5 minutes):

| field | meaning |
|---|---|
| `cmdType` + `cmdArg` + `cmdAt` | one remote action; `cmdType` is `open` (arg = app name), `home`, `back`, `lock`, `close` |
| `msgText` + `msgSecs` + `msgAt` | a message shown over whatever the device is doing, for `msgSecs` seconds |
| `lockAt` | lock the device screen now |
| `pingAt` | ring out loud and send a fresh fix |
| `wipeAt` | delete every record the device kept |
| `galleryReq` | photo id the controller wants |
| `grantMin` + `grantAt` | extra minutes for today |
| `allowUntil` | installs allowed until this time |

Every action stamps `*At` with ms since epoch; the device runs it once and records the newer stamp locally.
The result comes back as an alert with `kind:"remote"` and the outcome in `text`.

`settings` is keyed by **deviceId** as of 0.6.1; the app also mirrors each write onto the device's
`memberUid` key so installs from before 0.6.1 keep working. The device doc carries `memberUid` for exactly this.

## Notes for the desktop agent

1. **Identity**: anonymous auth, so each install has its own uid. A computer joins the same family by
   `POST families/f{CODE}/members/<uid>` with `{role:"parent"|"child", name:…, code:CODE}` — the rules check the code.
2. **Device doc id**: any stable 16-char id; the Android app uses a random hex string kept in prefs.
3. **Partial writes**: send `?updateMask.fieldPaths=a&updateMask.fieldPaths=b` with the fields object,
   otherwise Firestore replaces the whole document and wipes the other fields.
4. **Role is per device**, not per kind: a computer can be `parent` (a controller) or `child` (a controlled device).
5. **Controllers**: `members/{uid}.controller` marks a member as a controller; `devices/{id}.role` says what a device is.
