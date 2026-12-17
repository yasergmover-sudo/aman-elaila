// A family made before 0.7.9 has no codeUntil field. A rule that reads a missing field errors,
// and an error in a rule is a deny: every older family would stop taking new phones while the app
// still said its code was live. This checks the rule tolerates the missing field, and pins the
// three cases the rule has to get right.
import fs from 'fs';

const rules = fs.readFileSync('firestore.rules', 'utf8');
const guard = "!('codeUntil' in get(/databases/$(database)/documents/families/$(fam)).data)";
if (!rules.includes(guard)) {
  console.error('firestore.rules: the join rule reads codeUntil without allowing it to be missing.');
  console.error('A family created before 0.7.9 has no such field, so the rule would error and deny.');
  process.exit(1);
}

/** The rule's own condition, kept here so the three cases are written down and checked. */
function codeAccepted(family, nowMs) {
  return !('codeUntil' in family) || nowMs < family.codeUntil;
}

const cases = [
  ['a family from 0.7.8, no codeUntil at all', {}, Date.UTC(2026, 11, 17), true],
  ['a live code', { codeUntil: Date.UTC(2027, 0, 1) }, Date.UTC(2026, 11, 17), true],
  ['an expired code', { codeUntil: Date.UTC(2026, 0, 1) }, Date.UTC(2026, 11, 17), false]
];

let bad = 0;
for (const [name, family, now, want] of cases) {
  const got = codeAccepted(family, now);
  if (got !== want) { console.error('FAIL  ' + name + ': rule says ' + got + ', should be ' + want); bad++; }
  else { console.log('ok    ' + name); }
}
process.exit(bad ? 1 : 0);
