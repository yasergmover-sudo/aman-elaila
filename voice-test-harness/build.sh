#!/usr/bin/env bash
# Gradle-free build of the instrumentation APK: aapt2 -> javac -> d8 -> zipalign -> apksigner.
set -euo pipefail
ROOT=$(cd "$(dirname "$0")" && pwd)
JAVA_HOME=${JAVA_HOME:-/workspace/android/jdk17}
SDK=${ANDROID_HOME:-/workspace/android/sdk}
BT=$SDK/build-tools/34.0.0
ANDROID_JAR=$SDK/platforms/android-34/android.jar
OUT=$ROOT/dist
WORK=$ROOT/build
KS=$ROOT/ks.jks
rm -rf "$WORK"; mkdir -p "$WORK/gen" "$WORK/classes" "$WORK/dex" "$OUT"

echo "== aapt2 link"
"$BT/aapt2" link -o "$WORK/base.apk" -I "$ANDROID_JAR" \
  --manifest "$ROOT/AndroidManifest.xml" \
  --min-sdk-version 21 --target-sdk-version 34 \
  --auto-add-overlay || exit 1

echo "== javac"
"$JAVA_HOME/bin/javac" -source 8 -target 8 -nowarn -encoding UTF-8 \
  -bootclasspath "$ANDROID_JAR" -classpath "$ANDROID_JAR:$(ls $ROOT/libs/*.jar | tr '\n' ':')" \
  -d "$WORK/classes" $(find "$ROOT/src" -name '*.java')

echo "== d8"
"$BT/d8" --lib "$ANDROID_JAR" --min-api 21 --output "$WORK/dex" $(find "$WORK/classes" -name '*.class') $(ls $ROOT/libs/*.jar | tr '\n' ' ')

echo "== package"
cd "$WORK" && cp base.apk unsigned.apk && cd "$WORK/dex" && zip -q -r "$WORK/unsigned.apk" classes.dex && cd "$WORK"
"$BT/zipalign" -f -p 4 unsigned.apk aligned.apk

if [ ! -f "$KS" ]; then
  "$JAVA_HOME/bin/keytool" -genkeypair -keystore "$KS" -alias amantest -keyalg RSA -keysize 2048 \
    -validity 10000 -storepass testpass -keypass testpass \
    -dname "CN=Aman Voice Test,O=Aman,C=EG" >/dev/null 2>&1
fi
"$BT/apksigner" sign --ks "$KS" --ks-pass pass:testpass --key-pass pass:testpass \
  --out "$OUT/aman-voice-test.apk" aligned.apk
"$BT/apksigner" verify --print-certs "$OUT/aman-voice-test.apk" | head -4
ls -la "$OUT/aman-voice-test.apk"
echo "built $OUT/aman-voice-test.apk"
