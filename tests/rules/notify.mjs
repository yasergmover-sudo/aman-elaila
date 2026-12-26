// The queries the parent's phone runs while the app is closed, against the real rules.
//
// AlertsService asks the family server for "everything newer than my watermark" on `alerts` and on
// `messages`. That shape has to be allowed for a parent and refused for a child - a child phone
// must never be able to pull the whole family feed - and the answer has to contain exactly the
// documents newer than the watermark, or a parent gets a notification for something they already
// saw, or misses one entirely.
//
// A text check of firestore.rules cannot tell any of that. This runs the real rules file in the
// Firestore emulator and asserts the answers.
//
//   npx firebase-tools emulators:exec --only firestore --project aman-rules-test "node tests/rules/notify.mjs"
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

let failures = 0, allowed = 0, denied = 0;
function expect(name, cond, detail) {
  if (cond) { console.log('ok    ' + name); return; }
  console.error('FAIL  ' + name + (detail ? ': ' + detail : ''));
  failures++;
}
function check(name, got, want) {
  const ok = want === 'allow' ? got < 300 : got === 403;
  if (ok) { if (want === 'allow') allowed++; else denied++; console.log('ok    ' + name + ' (' + got + ')'); return; }
  console.error('FAIL  ' + name + ': got ' + got + ', wanted ' + want);
  failures++;
}

const FAM = 'fNOTIFY77';
const MOM = 'uid-mom-n';
const KID = 'uid-kid-n';
const STRANGER = 'uid-stranger-n';

/** The exact structuredQuery Store.docsSince builds: ts > since, oldest first. */
function sinceQuery(collection, since, limit) {
  return {
    structuredQuery: {
      from: [{ collectionId: collection }],
      where: { fieldFilter: { field: { fieldPath: 'ts' }, op: 'GREATER_THAN', value: num(since) } },
      orderBy: [{ field: { fieldPath: 'ts' }, direction: 'ASCENDING' }],
      limit
    }
  };
}

async function runQuery(collection, since, uid, limit = 25) {
  const r = await call('POST', `/families/${FAM}:runQuery`, { uid, body: sinceQuery(collection, since, limit) });
  if (r.status >= 300) return { status: r.status, ids: [] };
  let rows = [];
  try { rows = JSON.parse(r.text) || []; } catch (e) { }
  const ids = rows.filter(x => x && x.document).map(x => String(x.document.name).split('/').pop());
  return { status: r.status, ids };
}

async function seed() {
  const until = Date.now() + 30 * 24 * 3600 * 1000;
  await call('PATCH', `/families/${FAM}`, { body: doc({ owner: str(MOM), code: str('NOTIFY77'), codeUntil: num(until), name: str('عيلة') }) });
  await call('PATCH', `/families/${FAM}/members/${MOM}`, { body: doc({ role: str('parent'), approved: bool(true), name: str('ماما') }) });
  await call('PATCH', `/families/${FAM}/members/${KID}`, { body: doc({ role: str('child'), approved: bool(true), name: str('طفل') }) });
  // three alerts and two messages, at known times
  await call('PATCH', `/families/${FAM}/alerts/a100`, { body: doc({ kind: str('battery'), text: str('بطارية'), from: str(KID), ts: num(100) }) });
  await call('PATCH', `/families/${FAM}/alerts/a200`, { body: doc({ kind: str('zone'), text: str('خرجت'), from: str(KID), ts: num(200) }) });
  await call('PATCH', `/families/${FAM}/alerts/a300`, { body: doc({ kind: str('sos'), text: str('مش بخير'), from: str(KID), ts: num(300) }) });
  await call('PATCH', `/families/${FAM}/messages/m100`, { body: doc({ sender: str(MOM), to: str('all'), text: str('كلمني'), ts: num(100) }) });
  await call('PATCH', `/families/${FAM}/messages/m250`, { body: doc({ sender: str(MOM), to: str('all'), kind: str('voice'), voice: str('v1'), dur: num(4000), text: str(''), ts: num(250) }) });
}

const run = async () => {
  await seed();

  // --- the parent's phone: allowed, and only what is newer
  const a = await runQuery('alerts', 150, MOM);
  check('a parent may ask for the alerts newer than a watermark', a.status, 'allow');
  expect('the answer holds exactly the newer alerts, oldest first',
    JSON.stringify(a.ids) === JSON.stringify(['a200', 'a300']), a.ids.join(','));

  const m = await runQuery('messages', 150, MOM);
  check('a parent may ask for the messages newer than a watermark', m.status, 'allow');
  expect('the answer holds exactly the newer messages', JSON.stringify(m.ids) === JSON.stringify(['m250']), m.ids.join(','));

  const none = await runQuery('alerts', 10000, MOM);
  expect('a watermark past everything is allowed and comes back empty',
    none.status < 300 && none.ids.length === 0, String(none.status));

  // --- the same query from a child phone: the rules require a filter for a child, and a bare
  //     range query is not one. This is why AlertsService refuses to run on a child's phone.
  const ka = await runQuery('alerts', 0, KID);
  check('a child cannot run the bare alerts query', ka.status, 'deny');
  const km = await runQuery('messages', 0, KID);
  check('a child cannot run the bare messages query', km.status, 'deny');

  // --- and nobody outside the family
  const sa = await runQuery('alerts', 0, STRANGER);
  check('a stranger cannot run the alerts query', sa.status, 'deny');
  const sm = await runQuery('messages', 0, STRANGER);
  check('a stranger cannot run the messages query', sm.status, 'deny');

  console.log('');
  console.log(`notify: ${allowed} allowed, ${denied} refused, ${failures} wrong`);
  process.exit(failures ? 1 : 0);
};

run().catch((e) => { console.error('notify harness crashed: ' + e.message); process.exit(2); });
