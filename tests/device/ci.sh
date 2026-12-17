#!/bin/sh
# Runs the device suite on the emulator and exits with the suite's own status.
#
# This is a file and not an inline script because the emulator action runs the
# lines of its `script` input in separate shells: a variable set on one line is
# empty on the next, so `exit $code` exited 0 no matter what the suite said.
# On 17 Dec that reported a run of 45 passed / 118 failed as a green job.
set -u
mkdir -p build
adb wait-for-device
# dist/ holds every APK ever built, so `ls | head -1` installs the oldest one: on 17 Dec that
# put 0.6.0 on the emulator and the suite spent a day reporting that build's bugs as new ones.
# The build job names its own output aman-unified-<version>-test.apk; take that, and nothing else.
APK=$(ls dist/aman-unified-*-test.apk 2>/dev/null | head -1)
if [ -z "$APK" ]; then echo "::error::no -test APK in dist/ - refusing to test a stale build"; ls -l dist/ | head -20; exit 1; fi
echo "installing $APK"
adb install -r "$APK" || { echo "::error::the APK did not install"; exit 1; }
INSTALLED=$(adb shell dumpsys package com.aman.elaila | grep -m1 versionName | tr -d '\r' | sed 's/.*versionName=//')
echo "installed versionName: $INSTALLED"
case "$INSTALLED" in
  *-test) : ;;
  *) echo "::error::the emulator is running $INSTALLED, not the build under test"; exit 1 ;;
esac

# node's own status, not tee's: run it in the background and wait for that pid
node tests/device/run.mjs --json build/device.json > build/suite.log 2>&1 &
NODE_PID=$!
tail -n +1 -f build/suite.log &
TAIL_PID=$!
wait "$NODE_PID"
CODE=$?
kill "$TAIL_PID" 2>/dev/null
wait "$TAIL_PID" 2>/dev/null

echo "--- crash buffer ---" >> build/suite.log
adb logcat -d -b crash '*:E' >> build/suite.log 2>&1
echo "--- app errors ---" >> build/suite.log
adb logcat -d '*:E' 2>/dev/null | grep -iE 'aman|elaila|AndroidRuntime' | tail -80 >> build/suite.log 2>&1

{
  echo '### device suite'
  echo '```'
  tail -70 build/suite.log
  echo '```'
} >> "${GITHUB_STEP_SUMMARY:-/dev/null}"

echo "suite exit code: $CODE"
exit $CODE
