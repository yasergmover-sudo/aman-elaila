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

// The release body carries the versionCode, which is what the updater compares.
if (!/versionCode \$?\{?\{?.*inputs\.version_code/.test(workflow)) {
  console.error('FAIL  the release body no longer carries the versionCode line');
  process.exit(1);
}
console.log('ok  the release body carries the versionCode');
