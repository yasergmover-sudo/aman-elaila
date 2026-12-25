// Exercises firestore.rules against the real Firestore emulator, including the cases that must be
// refused. A rule that is present and wrong passes a text check; only this can tell the difference.
//
//   npx firebase-tools emulators:exec --only firestore --project aman-rules-test "node tests/rules/run.mjs"
//
// Admin writes (seeding) use the emulator's "owner" token, which bypasses rules. Every assertion
// then runs as a real signed-in user with an unsigned token, the same way the app signs in.
const PROJECT = process.env.GCLOUD_PROJECT || 'aman-rules-test';
const HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
const BASE = `http://${HOST}/v1/projects/${PROJECT}/databases/(default)/documents`;

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function token(uid) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: 'none', typ: 'JWT' });
  const body = b64({
    iss: `https://securetoken.google.com/${PROJECT}`,
    aud: PROJECT, sub: uid, user_id: uid, iat: now, exp: now + 3600,
    firebase: { sign_in_provider: 'anonymous' }
  });
  return `${head}.${body}.`;
}

async function call(method, path, { uid = 'owner', body } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (uid === 'owner' ? 'owner' : token(uid)) },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, text: await res.text() };
}

const str = (v) => ({ stringValue: v });
const num = (v) => ({ integerValue: String(v) });
const bool = (v) => ({ booleanValue: v });
const doc = (fields) => ({ fields });

let failures = 0;
let allowed = 0, denied = 0;
function check(name, got, want) {
  // A deny case must be a real 403. A 404 also reads as "not allowed" but it proves nothing: the
  // rule could be wide open and a missing document would still look like a refusal.
  const ok = want === 'allow' ? got < 300 : got === 403;
  if (ok) {
    if (want === 'allow') allowed++; else denied++;
    console.log('ok    ' + name + ' (' + got + ')');
    return;
  }
  console.error('FAIL  ' + name + ': got ' + got + ', wanted ' + want);
  failures++;
}

const FAM = 'fABCD2345';          // the family id is "f" + its first code
const OTHER = 'fZZZZ9999';
const MOM = 'uid-mom';
const KID1 = 'uid-kid1';
const KID2 = 'uid-kid2';
const STRANGER = 'uid-stranger';
const CODE = 'ABCD2345';

async function seed() {
  const until = Date.now() + 30 * 24 * 3600 * 1000;
  await call('PATCH', `/families/${FAM}`, { body: doc({ owner: str(MOM), code: str(CODE), codeUntil: num(until), name: str('عيلة') }) });
  await call('PATCH', `/families/${OTHER}`, { body: doc({ owner: str('uid-other'), code: str('ZZZZ9999'), name: str('عيلة تانية') }) });
  await call('PATCH', `/codes/${CODE}`, { body: doc({ fam: str(FAM), until: num(until) }) });
  await call('PATCH', `/families/${FAM}/members/${MOM}`, { body: doc({ role: str('parent'), approved: bool(true), name: str('ماما') }) });
  await call('PATCH', `/families/${FAM}/members/${KID1}`, { body: doc({ role: str('child'), approved: bool(true), name: str('طفل') }) });
  await call('PATCH', `/families/${FAM}/members/${KID2}`, { body: doc({ role: str('child'), approved: bool(true), name: str('طفل تاني') }) });
  await call('PATCH', `/families/${FAM}/devices/dev1`, { body: doc({ memberUid: str(KID1), role: str('child'), lat: { doubleValue: 30.1 }, lon: { doubleValue: 31.2 }, battery: num(50), ts: num(Date.now()) }) });
  await call('PATCH', `/families/${FAM}/devices/dev2`, { body: doc({ memberUid: str(KID2), role: str('child'), lat: { doubleValue: 30.3 }, lon: { doubleValue: 31.4 }, battery: num(70), ts: num(Date.now()) }) });
  await call('PATCH', `/families/${FAM}/settings/dev1`, { body: doc({ bedtime: bool(true) }) });
  await call('PATCH', `/families/${FAM}/settings/${KID1}`, { body: doc({ bedtime: bool(true) }) });
  await call('PATCH', `/families/${FAM}/settings/dev2`, { body: doc({ bedtime: bool(false) }) });   // KID2's, seeded on purpose
  await call('PATCH', `/families/${FAM}/usage/${KID2}`, { body: doc({ totalMinutes: num(20), ts: num(Date.now()) }) });
  // two voice clips: one for the whole family, one addressed to the other child
  await call('PATCH', `/families/${FAM}/voices/v-all`, { body: doc({ sender: str(MOM), to: str('all'), mime: str('audio/webm'), dur: num(4000), audio: str('AAAA'), ts: num(Date.now()) }) });
  await call('PATCH', `/families/${FAM}/voices/v-kid2`, { body: doc({ sender: str(MOM), to: str(KID2), mime: str('audio/webm'), dur: num(5000), audio: str('BBBB'), ts: num(Date.now()) }) });
}

const run = async () => {
  await seed();

  // --- the two leaks that shipped: listing a collection that carries a secret
  check('a stranger cannot list families', (await call('GET', '/families', { uid: STRANGER })).status, 'deny');
  check('a stranger cannot list codes', (await call('GET', '/codes', { uid: STRANGER })).status, 'deny');
  check('a child cannot list families either', (await call('GET', '/families', { uid: KID1 })).status, 'deny');
  // the family document is members-only: its id is the family's first code, so a stranger who can
  // read it by id reads the current code back after a rotation. The join is checked at the write.
  check('a non-member cannot read the family document, even with its first code',
        (await call('GET', `/families/${FAM}`, { uid: STRANGER })).status, 'deny');

  // --- joining
  check('a stranger cannot join as a parent',
        (await call('PATCH', `/families/${FAM}/members/${STRANGER}`, { uid: STRANGER, body: doc({ role: str('parent'), approved: bool(false), code: str(CODE) }) })).status, 'deny');
  check('a stranger with the wrong code cannot join',
        (await call('PATCH', `/families/${FAM}/members/${STRANGER}`, { uid: STRANGER, body: doc({ role: str('child'), approved: bool(false), code: str('WRONG123') }) })).status, 'deny');
  check('a stranger with the right code joins as a child',
        (await call('PATCH', `/families/${FAM}/members/${STRANGER}`, { uid: STRANGER, body: doc({ role: str('child'), approved: bool(false), code: str(CODE) }) })).status, 'allow');
  await call('PATCH', `/families/${FAM}/members/${STRANGER}`, { uid: STRANGER, body: doc({ role: str('child'), approved: bool(false), code: str(CODE) }) });
  check('a waiting phone cannot approve itself',
        (await call('PATCH', `/families/${FAM}/members/${STRANGER}`, { uid: STRANGER, body: doc({ role: str('child'), approved: bool(true), code: str(CODE) }) })).status, 'deny');

  // --- expired code
  const past = Date.now() - 24 * 3600 * 1000;
  await call('PATCH', `/families/${OTHER}`, { body: doc({ owner: str('uid-other'), code: str('ZZZZ9999'), codeUntil: num(past), name: str('عيلة تانية') }) });
  check('an expired code cannot join',
        (await call('PATCH', `/families/${OTHER}/members/uid-late`, { uid: 'uid-late', body: doc({ role: str('child'), approved: bool(false), code: str('ZZZZ9999') }) })).status, 'deny');

  // --- reading other children
  check('a child reads its own device', (await call('GET', `/families/${FAM}/devices/dev1`, { uid: KID1 })).status, 'allow');
  check('a child cannot read another child\'s device', (await call('GET', `/families/${FAM}/devices/dev2`, { uid: KID1 })).status, 'deny');
  check('a child cannot list every device', (await call('GET', `/families/${FAM}/devices`, { uid: KID1 })).status, 'deny');
  check('a parent reads every device', (await call('GET', `/families/${FAM}/devices`, { uid: MOM })).status, 'allow');
  check('a stranger reads no device', (await call('GET', `/families/${FAM}/devices/dev1`, { uid: STRANGER })).status, 'deny');

  // --- voice notes: the clip is its own document, and it has to obey the same audience as the
  //     message row that points at it, or a child could listen to what was said to its sibling.
  check('a parent reads a clip addressed to the whole family', (await call('GET', `/families/${FAM}/voices/v-all`, { uid: MOM })).status, 'allow');
  check('a child reads a clip addressed to the whole family', (await call('GET', `/families/${FAM}/voices/v-all`, { uid: KID1 })).status, 'allow');
  check('a child cannot read a clip addressed to another child', (await call('GET', `/families/${FAM}/voices/v-kid2`, { uid: KID1 })).status, 'deny');
  check('the child it was addressed to reads it', (await call('GET', `/families/${FAM}/voices/v-kid2`, { uid: KID2 })).status, 'allow');
  check('a stranger reads no clip', (await call('GET', `/families/${FAM}/voices/v-all`, { uid: STRANGER })).status, 'deny');
  check('a stranger cannot list the clips', (await call('GET', `/families/${FAM}/voices`, { uid: STRANGER })).status, 'deny');
  const clip = (o) => doc(Object.assign({ sender: str(KID1), to: str('all'), mime: str('audio/webm'), dur: num(3000), audio: str('CCCC'), ts: num(Date.now()) }, o));
  check('a child records its own clip', (await call('POST', `/families/${FAM}/voices`, { uid: KID1, body: clip({}) })).status, 'allow');
  check('a child cannot post a clip as somebody else', (await call('POST', `/families/${FAM}/voices`, { uid: KID1, body: clip({ sender: str(MOM) }) })).status, 'deny');
  check('a clip over the size cap is refused',
        (await call('POST', `/families/${FAM}/voices`, { uid: KID1, body: clip({ audio: str('A'.repeat(700001)) }) })).status, 'deny');
  check('a clip with no duration is refused',
        (await call('POST', `/families/${FAM}/voices`, { uid: KID1, body: clip({ dur: num(0) }) })).status, 'deny');
  check('a clip cannot be edited after it is written',
        (await call('PATCH', `/families/${FAM}/voices/v-all`, { uid: MOM, body: doc({ sender: str(MOM), to: str('all'), mime: str('audio/webm'), dur: num(1), audio: str('ZZZZ'), ts: num(Date.now()) }) })).status, 'deny');
  check('a stranger cannot post a clip', (await call('POST', `/families/${FAM}/voices`, { uid: STRANGER, body: clip({ sender: str(STRANGER) }) })).status, 'deny');

  // --- a child writing things it should not
  check('a child cannot write another child\'s device',
        (await call('PATCH', `/families/${FAM}/devices/dev2`, { uid: KID1, body: doc({ memberUid: str(KID1), role: str('child'), lat: { doubleValue: 1 }, lon: { doubleValue: 1 }, battery: num(10), ts: num(Date.now()) }) })).status, 'deny');
  check('a child cannot invent a field on its own device',
        (await call('PATCH', `/families/${FAM}/devices/dev1`, { uid: KID1, body: doc({ memberUid: str(KID1), role: str('child'), lat: { doubleValue: 30 }, lon: { doubleValue: 31 }, battery: num(10), ts: num(Date.now()), evil: str('x') }) })).status, 'deny');
  check('a child cannot push a battery of 999',
        (await call('PATCH', `/families/${FAM}/devices/dev1`, { uid: KID1, body: doc({ memberUid: str(KID1), role: str('child'), lat: { doubleValue: 30 }, lon: { doubleValue: 31 }, battery: num(999), ts: num(Date.now()) }) })).status, 'deny');
  check('a child can push its own honest fix',
        (await call('PATCH', `/families/${FAM}/devices/dev1`, { uid: KID1, body: doc({ memberUid: str(KID1), role: str('child'), lat: { doubleValue: 30.2 }, lon: { doubleValue: 31.3 }, battery: num(44), ts: num(Date.now()) }) })).status, 'allow');
  check('a child cannot make itself a parent',
        (await call('PATCH', `/families/${FAM}/members/${KID1}`, { uid: KID1, body: doc({ role: str('parent'), approved: bool(true), name: str('طفل') }) })).status, 'deny');
  check('a child can change its own name',
        (await call('PATCH', `/families/${FAM}/members/${KID1}`, { uid: KID1, body: doc({ role: str('child'), approved: bool(true), name: str('اسم جديد') }) })).status, 'allow');
  check('a child cannot approve a waiting phone',
        (await call('PATCH', `/families/${FAM}/members/${STRANGER}`, { uid: KID1, body: doc({ role: str('child'), approved: bool(true), code: str(CODE) }) })).status, 'deny');

  // --- every device document the app actually writes, field for field, with the app's own types.
  //     This is the case that catches a rule written for the wrong type: the app writes trail,
  //     week, calls, sms, notifs and gallery as JSON text, and a rule that wants a list refuses
  //     them all while the screen just looks empty.
  const fix = { memberUid: str(KID1), role: str('child'), lat: { doubleValue: 30.2 }, lon: { doubleValue: 31.3 },
                acc: { doubleValue: 8 }, battery: num(44), online: bool(true), ts: num(Date.now()),
                deviceName: str('موبايل'), kind: str('phone'), model: str('Pixel') };
  check('pushFix: the fix a child really sends', (await call('PATCH', `/families/${FAM}/devices/dev1`, { uid: KID1, body: doc(fix) })).status, 'allow');
  check('pushHistory: trail and week as the app writes them',
        (await call('PATCH', `/families/${FAM}/devices/dev1`, { uid: KID1, body: doc(Object.assign({}, fix, { trail: str('[{"lat":30,"lon":31}]'), week: str('[1,2,3]'), historyTs: num(Date.now()) })) })).status, 'allow');
  check('pushComms: calls and sms as the app writes them',
        (await call('PATCH', `/families/${FAM}/devices/dev1`, { uid: KID1, body: doc(Object.assign({}, fix, { calls: str('[{"n":"050"}]'), sms: str('[{"b":"hi"}]'), commsTs: num(Date.now()) })) })).status, 'allow');
  check('pushNotifs: notifs as the app writes them',
        (await call('PATCH', `/families/${FAM}/devices/dev1`, { uid: KID1, body: doc(Object.assign({}, fix, { notifs: str('[{"t":"x"}]'), notifTs: num(Date.now()) })) })).status, 'allow');
  check('pushGallery: gallery as the app writes them',
        (await call('PATCH', `/families/${FAM}/devices/dev1`, { uid: KID1, body: doc(Object.assign({}, fix, { gallery: str('[{"id":"1"}]'), galleryTs: num(Date.now()) })) })).status, 'allow');
  check('pushPhoto: the photo and its id',
        (await call('PATCH', `/families/${FAM}/devices/dev1`, { uid: KID1, body: doc(Object.assign({}, fix, { photo: str('base64...'), photoId: str('p1'), photoTs: num(Date.now()) })) })).status, 'allow');

  // --- usage, which had no rule block at all
  // the shape pushUsage() really writes, field for field
  check('a child writes its own usage',
        (await call('PATCH', `/families/${FAM}/usage/${KID1}`, { uid: KID1, body: doc({ totalMinutes: num(30), top: str('com.x'), apps: str('[]'), installed: str('[]'), usageAccess: bool(true), dataMb: num(2), ts: num(Date.now()) }) })).status, 'allow');
  check('a child reads its own usage', (await call('GET', `/families/${FAM}/usage/${KID1}`, { uid: KID1 })).status, 'allow');
  check('a parent reads usage', (await call('GET', `/families/${FAM}/usage`, { uid: MOM })).status, 'allow');
  check('a child cannot read another usage', (await call('GET', `/families/${FAM}/usage/${KID2}`, { uid: KID1 })).status, 'deny');

  // --- a phone that is still waiting in the room can read nothing
  const PENDING = 'uid-pending';
  await call('PATCH', `/families/${FAM}/members/${PENDING}`, { body: doc({ role: str('child'), approved: bool(false), code: str(CODE) }) });
  for (const [what, path] of [['devices', `/families/${FAM}/devices`], ['messages', `/families/${FAM}/messages`],
                              ['alerts', `/families/${FAM}/alerts`], ['settings', `/families/${FAM}/settings`],
                              ['consent', `/families/${FAM}/consent`], ['members', `/families/${FAM}/members`],
                              ['a device', `/families/${FAM}/devices/dev1`]]) {
    check('a waiting phone cannot read ' + what, (await call('GET', path, { uid: PENDING })).status, 'deny');
  }
  check('a waiting phone can read its own member row', (await call('GET', `/families/${FAM}/members/${PENDING}`, { uid: PENDING })).status, 'allow');

  // --- a re-join by an already-pending phone is an update, and must not be refused
  check('a pending phone can ask again',
        (await call('PATCH', `/families/${FAM}/members/${PENDING}`, { uid: PENDING, body: doc({ role: str('child'), approved: bool(false), code: str(CODE), joined: num(Date.now()) }) })).status, 'allow');

  // --- settings, both key paths the app writes
  check('a child reads its settings by device id', (await call('GET', `/families/${FAM}/settings/dev1`, { uid: KID1 })).status, 'allow');
  check('a child reads its settings by uid (older installs)', (await call('GET', `/families/${FAM}/settings/${KID1}`, { uid: KID1 })).status, 'allow');
  check('a child cannot read another child\'s settings', (await call('GET', `/families/${FAM}/settings/dev2`, { uid: KID1 })).status, 'deny');
  check('a child cannot list settings', (await call('GET', `/families/${FAM}/settings`, { uid: KID1 })).status, 'deny');
  check('a parent reads every setting', (await call('GET', `/families/${FAM}/settings`, { uid: MOM })).status, 'allow');

  // --- messages
  check('a family member sends a message as itself',
        (await call('PATCH', `/families/${FAM}/messages/m1`, { uid: KID1, body: doc({ sender: str(KID1), text: str('أهلا'), ts: num(Date.now()) }) })).status, 'allow');
  check('nobody sends a message as someone else',
        (await call('PATCH', `/families/${FAM}/messages/m2`, { uid: KID1, body: doc({ sender: str(MOM), text: str('انتحال'), ts: num(Date.now()) }) })).status, 'deny');

  // 1.2.1: the rules let a child read only what it sent or what is addressed to it, and a rule is
  // not a filter - so the client has to ask with the same constraint. These cases are the contract
  // the client now follows: an unconstrained list by a child is refused, a filtered read works.
  check('a parent lists the family chat',
        (await call('GET', `/families/${FAM}/messages`, { uid: MOM })).status, 'allow');
  check('a child cannot list the whole chat (the client must filter)',
        (await call('GET', `/families/${FAM}/messages`, { uid: KID1 })).status, 'deny');
  check('a parent sends a message addressed to the family',
        (await call('PATCH', `/families/${FAM}/messages/m3`, { uid: MOM, body: doc({ sender: str(MOM), to: str('all'), text: str('كلام ماما'), ts: num(Date.now()) }) })).status, 'allow');
  check('a child reads a message addressed to the family',
        (await call('GET', `/families/${FAM}/messages/m3`, { uid: KID1 })).status, 'allow');
  check('a child reads its own message',
        (await call('GET', `/families/${FAM}/messages/m1`, { uid: KID1 })).status, 'allow');
  check('a second child cannot read the first child\'s message',
        (await call('GET', `/families/${FAM}/messages/m1`, { uid: KID2 })).status, 'deny');

  // --- alerts: the family feed is the parent's, a child reads what it sent
  check('a child sends an alert as itself',
        (await call('PATCH', `/families/${FAM}/alerts/a1`, { uid: KID1, body: doc({ kind: str('checkin'), text: str('أنا بخير'), from: str(KID1), ts: num(Date.now()) }) })).status, 'allow');
  check('a parent lists the alerts',
        (await call('GET', `/families/${FAM}/alerts`, { uid: MOM })).status, 'allow');
  check('a child cannot list the family alerts (the client must filter)',
        (await call('GET', `/families/${FAM}/alerts`, { uid: KID1 })).status, 'deny');
  check('a child reads its own alert',
        (await call('GET', `/families/${FAM}/alerts/a1`, { uid: KID1 })).status, 'allow');

  console.log('');
  // --- the first screen of the app: a new family and its owner row. Nothing above seeds these,
  //     so if either rule is wrong the app fails on launch and no case would have noticed.
  const NEWBIE = 'uid-new-parent';
  const NEWCODE = 'NEWC2345';
  check('a signed-in user can create a family of their own',
        (await call('PATCH', `/families/f${NEWCODE}`, { uid: NEWBIE, body: doc({ owner: str(NEWBIE), code: str(NEWCODE), name: str('عيلة جديدة') }) })).status, 'allow');
  check('nobody can create a family owned by someone else',
        (await call('PATCH', `/families/fOTHER123`, { uid: NEWBIE, body: doc({ owner: str(MOM), code: str('OTHER123'), name: str('x') }) })).status, 'deny');
  check('the owner writes its own first row as an approved parent',
        (await call('PATCH', `/families/f${NEWCODE}/members/${NEWBIE}`, { uid: NEWBIE, body: doc({ role: str('parent'), approved: bool(true), name: str('بابا') }) })).status, 'allow');
  // a second new family, so this is really a first row: the owner's row above already exists
  check('a signed-in user can create a second family of their own',
        (await call('PATCH', '/families/fKIDFAM99', { uid: NEWBIE, body: doc({ owner: str(NEWBIE), code: str('KIDFAM99'), name: str('عيلة تانية') }) })).status, 'allow');
  check('the owner cannot write its first row as a child',
        (await call('PATCH', `/families/fKIDFAM99/members/${NEWBIE}`, { uid: NEWBIE, body: doc({ role: str('child'), approved: bool(true), name: str('بابا') }) })).status, 'deny');
  // and once the owner row is a parent, it stays one: demoting it leaves nobody able to administer
  check('the owner cannot demote its own row to a child',
        (await call('PATCH', `/families/f${NEWCODE}/members/${NEWBIE}`, { uid: NEWBIE, body: doc({ role: str('child'), approved: bool(true), name: str('بابا') }) })).status, 'deny');
  // the toggle that makes a second parent is a real feature: pin it so it is not quietly lost
  check('a parent can make an approved child a parent',
        (await call('PATCH', `/families/${FAM}/members/${KID2}`, { uid: MOM, body: doc({ role: str('parent'), approved: bool(true), name: str('طفل تاني') }) })).status, 'allow');
  check('a parent can take that back',
        (await call('PATCH', `/families/${FAM}/members/${KID2}`, { uid: MOM, body: doc({ role: str('child'), approved: bool(true), name: str('طفل تاني') }) })).status, 'allow');

  // --- the codes index a parent writes on create and on rotate
  const ROT = 'ROTA2345';
  check('a parent can add its family to the code index',
        (await call('PATCH', `/codes/${ROT}`, { uid: MOM, body: doc({ fam: str(FAM), until: num(Date.now() + 60000) }) })).status, 'allow');
  check('a child cannot add to the code index',
        (await call('PATCH', '/codes/KIDX2345', { uid: KID1, body: doc({ fam: str(FAM), until: num(Date.now() + 1000) }) })).status, 'deny');
  check('a parent can remove the code it retired', (await call('DELETE', `/codes/${ROT}`, { uid: MOM })).status, 'allow');
  check('a parent cannot list the code index', (await call('GET', '/codes', { uid: MOM })).status, 'deny');

  // --- a child reading the family roster is intended, pinned so tightening it is a decision
  check('a child can read the family roster', (await call('GET', `/families/${FAM}/members`, { uid: KID1 })).status, 'allow');

  // --- rotation: the old code has to stop working, and it has to stop working for a request too
  const PEND = 'uid-pend';
  const NEWCODE2 = 'NEWC2345';
  await call('PATCH', `/families/${FAM}/members/${PEND}`,
    { body: doc({ role: str('child'), approved: bool(false), code: str(CODE), name: str('مستني') }) });
  check('a parent can rotate the code',
        (await call('PATCH', `/families/${FAM}`, { uid: MOM, body: doc({ owner: str(MOM), code: str(NEWCODE2), codeUntil: num(Date.now() + 60000), name: str('عيلة') }) })).status, 'allow');
  check('a parent can point the index at the new code',
        (await call('PATCH', `/codes/${NEWCODE2}`, { uid: MOM, body: doc({ fam: str(FAM), until: num(Date.now() + 60000) }) })).status, 'allow');
  check('a parent can delete the retired index entry',
        (await call('DELETE', `/codes/${CODE}`, { uid: MOM })).status, 'allow');
  check('someone holding the old code cannot read the family document after the rotation',
        (await call('GET', `/families/${FAM}`, { uid: STRANGER })).status, 'deny');
  check('the old code no longer joins',
        (await call('PATCH', `/families/${FAM}/members/uid-oldcode`, { uid: 'uid-oldcode', body: doc({ role: str('child'), approved: bool(false), code: str(CODE) }) })).status, 'deny');
  check('the new code joins',
        (await call('PATCH', `/families/${FAM}/members/uid-fresh`, { uid: 'uid-fresh', body: doc({ role: str('child'), approved: bool(false), code: str(NEWCODE2) }) })).status, 'allow');
  check('a request made with the old code cannot be updated after a rotation',
        (await call('PATCH', `/families/${FAM}/members/${PEND}`, { uid: PEND, body: doc({ role: str('child'), approved: bool(false), code: str(CODE), name: str('اسم جديد') }) })).status, 'deny');
  check('a request made with the old code cannot be approved after a rotation',
        (await call('PATCH', `/families/${FAM}/members/${PEND}`, { uid: MOM, body: doc({ role: str('child'), approved: bool(true), code: str(CODE), name: str('مستني') }) })).status, 'deny');
  check('a request made with the current code can be approved',
        (await call('PATCH', `/families/${FAM}/members/uid-fresh`, { uid: MOM, body: doc({ role: str('child'), approved: bool(true), code: str(NEWCODE2), name: str('جديد') }) })).status, 'allow');

  // --- a waiting phone that outlived a rotation gets itself out: this is the sequence the client
  // fix performs (delete its own dead row, then join with the current code), and the rules allow it
  check('a phone can delete its own dead waiting row',
        (await call('DELETE', `/families/${FAM}/members/${PEND}`, { uid: PEND })).status, 'allow');
  check('and then join with the current code',
        (await call('PATCH', `/families/${FAM}/members/${PEND}`, { uid: PEND, body: doc({ role: str('child'), approved: bool(false), code: str(NEWCODE2), name: str('مستني') }) })).status, 'allow');

  // --- the family document and the owner row are pinned, not just guarded
  check('a parent cannot rewrite the owner of the family',
        (await call('PATCH', `/families/${FAM}`, { uid: MOM, body: doc({ owner: str(KID1), code: str(NEWCODE2), name: str('عيلة') }) })).status, 'deny');
  check('a parent cannot add a field to the family document',
        (await call('PATCH', `/families/${FAM}`, { uid: MOM, body: doc({ owner: str(MOM), code: str(NEWCODE2), name: str('عيلة'), bonus: str('x') }) })).status, 'deny');
  check('the owner row cannot be un-approved',
        (await call('PATCH', `/families/${FAM}/members/${MOM}`, { uid: MOM, body: doc({ role: str('parent'), approved: bool(false), name: str('ماما') }) })).status, 'deny');

  // --- the numbers a parent reads cannot be forged by a modified child client
  check('a child can write its own usage',
        (await call('PATCH', `/families/${FAM}/usage/${KID1}`, { uid: KID1, body: doc({ totalMinutes: num(40), apps: str('[]'), installed: str('[]'), usageAccess: bool(true), dataMb: num(3), ts: num(Date.now()) }) })).status, 'allow');
  check('a child cannot add a field of its own to usage',
        (await call('PATCH', `/families/${FAM}/usage/${KID1}`, { uid: KID1, body: doc({ totalMinutes: num(40), bonus: num(99) }) })).status, 'deny');
  check('a child cannot write usage as text where a number belongs',
        (await call('PATCH', `/families/${FAM}/usage/${KID1}`, { uid: KID1, body: doc({ totalMinutes: str('0') }) })).status, 'deny');
  check('a child cannot write another child usage',
        (await call('PATCH', `/families/${FAM}/usage/${KID2}`, { uid: KID1, body: doc({ totalMinutes: num(1) }) })).status, 'deny');

  // --- a parent can throw out a waiting request: the «رفض» button deletes the row
  await call('PATCH', `/families/${FAM}/members/uid-reject`,
    { body: doc({ role: str('child'), approved: bool(false), code: str(NEWCODE2), name: str('مزعج') }) });
  check('a child cannot reject another phone request',
        (await call('DELETE', `/families/${FAM}/members/uid-reject`, { uid: KID1 })).status, 'deny');
  check('a parent can reject a waiting request',
        (await call('DELETE', `/families/${FAM}/members/uid-reject`, { uid: MOM })).status, 'allow');

  console.log('');
  console.log(`rules: ${allowed} allowed, ${denied} refused, ${failures} wrong (${allowed + denied + failures} cases)`);
  console.log(failures ? 'rules: something is wrong' : 'rules: every case behaved as the rules intend');
  process.exit(failures ? 1 : 0);
};

run().catch((e) => { console.error('rules harness crashed: ' + e.message); process.exit(2); });
