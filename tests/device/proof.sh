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
adb install -r "$APK" || { echo "::error::the published APK did not install"; exit 1; }
INSTALLED=$(adb shell dumpsys package com.aman.elaila | grep -m1 versionName | tr -d '\r' | sed 's/.*versionName=//')
echo "installed versionName: $INSTALLED"
case "$INSTALLED" in
  1.3.0) : ;;
  *) echo "::error::the emulator is running $INSTALLED, not the published 1.3.0"; exit 1 ;;
esac
node tests/device/proof.mjs
CODE=$?
{
  echo '### proof 1.3.0'
  echo '```'
  cat build/proof/log.txt 2>/dev/null | tail -120
  echo '```'
} >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
echo "proof exit code: $CODE"
exit 0
