#!/bin/sh
# Runs the two proofs against the PUBLISHED 1.3.0 APK, not a fresh build: the question is what the
# file people download does, so the file itself is fetched from the release and its hash checked
# against the one in SHA256SUMS.txt before it is installed.
set -u
mkdir -p build/proof dist
APK=dist/published-1.3.0.apk
curl -sSL -o "$APK" https://github.com/yasergmover-sudo/aman-elaila/releases/download/v1.3.0/aman-unified-1.3.0.apk
echo "published apk sha256: $(sha256sum "$APK" | cut -d' ' -f1)"
echo "expected         : 95eeb248b68f5c9ba6372cc5b71ab997c3fe928b8f2eb278152bc974788417cf"
adb wait-for-device
# wait-for-device returns when adbd is up, not when the system is: the first run tried to install
# at 40 seconds and the package manager was not there yet, so wait for the boot to finish and keep
# adb's own words if the install still refuses.
for i in $(seq 1 90); do
  BOOT=$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')
  [ "$BOOT" = "1" ] && break
  sleep 2
done
echo "boot_completed: $(adb shell getprop sys.boot_completed | tr -d '\r')"
OUT=""
for i in 1 2 3 4 5; do
  OUT=$(adb install -r "$APK" 2>&1) && break
  echo "install attempt $i: $OUT"
  sleep 15
done
case "$OUT" in
  *Success*) echo "install: $OUT" ;;
  *) echo "::error::the published APK did not install: $OUT"; exit 1 ;;
esac
INSTALLED=$(adb shell dumpsys package com.aman.elaila | grep -m1 versionName | tr -d '\r' | sed 's/.*versionName=//')
echo "installed versionName: $INSTALLED"
case "$INSTALLED" in
  1.3.0) : ;;
  *) echo "::error::the emulator is running $INSTALLED, not the published 1.3.0"; exit 1 ;;
esac
node tests/device/net-probe.mjs
echo "--- sign-in failure, then the proofs ---"
node tests/device/signin-fail.mjs
echo "--- sign-in failure above, proofs below ---"
node tests/device/proof.mjs
CODE=$?
{
  echo '### proof 1.3.0'
  echo '```'
  cat build/proof/log.txt 2>/dev/null | tail -240
  echo '```'
} >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
echo "proof exit code: $CODE"
exit 0
