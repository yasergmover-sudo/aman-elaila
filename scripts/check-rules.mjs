// What this can and cannot do, in one place, because the difference matters:
//
//   It reads firestore.rules as text. It does not run a rule. A clause that is present and wrong
//   passes this check, and one already did: the settings rule it pinned was locking the child out
//   of its own settings. So this is a reminder of the decisions we agreed on, not proof that the
//   rules enforce them.
//
//   Proof lives elsewhere: the rules are reviewed line by line, and the two-phone test is the only
//   thing that has ever exercised them against a real Firestore project.
import fs from 'fs';

const rules = fs.readFileSync('firestore.rules', 'utf8');
let bad = 0;

/** The clause has to still be there, spelled the way we agreed. That is all this claims. */
function present(name, needle) {
  if (rules.includes(needle)) { console.log('still there  ' + name); return; }
  console.error('GONE         ' + name);
  console.error('             firestore.rules no longer contains: ' + JSON.stringify(needle));
  bad++;
}

/** The shape we do not want back. */
function absent(name, needle) {
  if (!rules.includes(needle)) { console.log('not back     ' + name); return; }
  console.error('BACK         ' + name + ': ' + JSON.stringify(needle));
  bad++;
}

present('a child reads only its own device document',
        'allow get:  if inFamily(fam) && (isParent(fam) || resource.data.memberUid == request.auth.uid);');
present('a device write is bound to the device that already owns it',
        '(resource == null || resource.data.memberUid == request.auth.uid)');
present('settings and consent are answered by the device document, or by the uid for older installs',
        'function mine(fam, id) { return isOwnDevice(fam, id) || id == request.auth.uid; }');
present('a joining phone can read the family document it has the code for', 'allow get:    if signedIn();');
present('the families collection cannot be listed', 'allow list:   if false;');
present('a waiting phone joins as a child, not as a parent',
        "request.resource.data.role == 'child' &&");
present('the owner joins as a parent', "request.resource.data.role == 'parent' &&");
present('a device write is limited to the fields a device has', 'deviceFieldsOk()');
present('the code index cannot be listed', 'allow list:   if false;');
present('a family made before 0.7.9 still joins',
        "!('codeUntil' in famDoc(fam).data)");

absent('settings read keyed by uid only (it locked the child out of its own settings)',
       'allow read:  if inFamily(fam) && (isParent(fam) || childId == request.auth.uid);');
absent('a readable collection (read covers list)', 'allow read:');
absent('a role the client chooses on join', "request.resource.data.approved == false &&\n           request.resource.data.code ==");

console.log('');
console.log(bad
  ? 'check-rules: ' + bad + ' clause(s) changed. Read the rules before shipping.'
  : 'check-rules: the clauses are still spelled the way we agreed. This is not a test of the rules.');
process.exit(bad ? 1 : 0);
