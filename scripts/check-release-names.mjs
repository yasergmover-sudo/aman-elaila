// The in-app updater builds the name of the asset it wants, and the release workflow publishes a
// name. When those two drift apart the update check silently answers "no update" forever, which is
// exactly what happened between 0.6.0 (when one APK started shipping for every phone) and 0.7.7.
// This fails the build instead.
import fs from 'fs';

const updater = fs.readFileSync('app/src/com/aman/elaila/Updater.java', 'utf8');
const workflow = fs.readFileSync('.github/workflows/sign-release.yml', 'utf8');

// Normalise both sides to a version-less template: "aman-unified-<ver>.apk".
const norm = s => s.replace(/\$\{\{\s*inputs\.version\s*\}\}/g, '<ver>')
                   .replace(/"\s*\+\s*ver\s*\+\s*"/g, '<ver>')
                   .replace(/\$\{?VERSION\}?/g, '<ver>');

const updaterNames = [...updater.matchAll(/"(aman-[a-z-]*-)"\s*\+\s*ver\s*\+\s*"\.apk"/g)]
  .map(m => m[1] + '<ver>.apk');
const workflowNames = [...norm(workflow).matchAll(/aman-[a-z-]*-<ver>\.apk/g)].map(m => m[0]);

const published = [...new Set(workflowNames)];
const wanted = [...new Set(updaterNames)];

if (published.length === 0) {
  console.error('FAIL  no APK asset name found in .github/workflows/sign-release.yml');
  process.exit(1);
}
if (wanted.length === 0) {
  console.error('FAIL  no APK asset name found in app/src/com/aman/elaila/Updater.java');
  process.exit(1);
}
const shared = published.filter(n => wanted.includes(n));
console.log('published: ' + published.join(', '));
console.log('updater asks for: ' + wanted.join(', '));
if (shared.length === 0) {
  console.error('FAIL  the updater never asks for the name this workflow publishes');
  process.exit(1);
}
console.log('ok  the updater asks for ' + shared.join(', '));

// The release body carries the versionCode, and the updater reads it with a regex. Test the two
// against each other: the updater's own pattern, run over the first line the workflow writes.
const patternLiteral = updater.match(/compile\("((?:[^"\\]|\\.)*)"\)\.matcher\(body\)/);
if (!patternLiteral) {
  console.error('FAIL  no versionCode pattern found in Updater.java');
  process.exit(1);
}
const bodyEcho = workflow.match(/echo "versionCode[^"]*"/);
if (!bodyEcho) {
  console.error('FAIL  the release body no longer starts with a versionCode line');
  process.exit(1);
}
const bodyLine = bodyEcho[0].slice(6, -1)
  .replace('${{ inputs.version_code }}', '36')
  .replace('${{ inputs.version }}', '0.7.8');
const javaRe = new RegExp(patternLiteral[1].replace(/\\\\/g, '\\'));
const hit = bodyLine.match(javaRe);
console.log('release body starts with: ' + bodyLine);
if (!hit || hit[1] !== '36') {
  console.error('FAIL  the updater pattern ' + javaRe + ' does not read a versionCode out of that line');
  process.exit(1);
}
console.log('ok  the updater reads versionCode ' + hit[1] + ' out of the release body');
