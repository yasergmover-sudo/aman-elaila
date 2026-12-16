#!/usr/bin/env bash
# Gradle-free Android build: aapt2 -> javac -> d8 -> zipalign -> apksigner.
set -euo pipefail
ROOT=$(cd "$(dirname "$0")" && pwd)
export JAVA_HOME=${JAVA_HOME:-$HOME/jdk17}
SDK=${ANDROID_HOME:-$HOME/android-sdk}
BT=$SDK/build-tools/34.0.0
PLAT=$SDK/platforms/android-34/android.jar
FLAVOR=${1:-unified}
VNAME=${VNAME:-0.1.0}
VCODE=${VCODE:-1}
if [ "$FLAVOR" = "unified" ]; then PKG="com.aman.elaila"; else PKG="com.aman.elaila.$FLAVOR"; fi
if [ "$FLAVOR" = "child" ]; then LABEL="أمان"; elif [ "$FLAVOR" = "unified" ]; then LABEL="أمان"; else LABEL="طمنّي"; fi
WORK=$ROOT/build/$FLAVOR
OUT=$ROOT/dist
mkdir -p "$OUT"
rm -rf "$WORK"; mkdir -p "$WORK/classes" "$WORK/dex" "$WORK/gen"

LAUNCHER='      <intent-filter>
        <action android:name="android.intent.action.MAIN" />
        <category android:name="android.intent.category.LAUNCHER" />
      </intent-filter>'
SKIN_XML=""
if [ "$FLAVOR" = "child" ]; then
    # a child phone gets its launcher entry from one skin alias at a time, never from MainActivity
    LAUNCHER=""
    SKIN_XML=$(cat "$ROOT/app/skin-aliases.xml")
fi
python3 - "$ROOT/app/AndroidManifest.xml.tpl" "$WORK/AndroidManifest.xml" "$PKG" "$VCODE" "$VNAME" "$LABEL" "$LAUNCHER" "$SKIN_XML" <<'PYGEN'
import sys
tpl, out, pkg, vcode, vname, label, launcher, skin = sys.argv[1:9]
s = open(tpl, encoding='utf-8').read()
s = (s.replace('@PKG@', pkg).replace('@VCODE@', vcode).replace('@VNAME@', vname)
      .replace('@LABEL@', label).replace('@LAUNCHER@', launcher).replace('@SKIN@', skin))
open(out, 'w', encoding='utf-8').write(s)
PYGEN

cp -r "$ROOT/app/res" "$WORK/res"
if [ -d "$ROOT/app/res-$FLAVOR" ]; then cp -r "$ROOT/app/res-$FLAVOR/." "$WORK/res/"; fi
ASSETS=$ROOT/app/assets
if [ "$FLAVOR" = "child" ]; then
    cp -r "$ROOT/app/assets" "$WORK/assets"
    python3 "$ROOT/tools_childify.py" "$WORK/assets" || { echo "CHILD ASSET CHECK FAILED"; exit 1; }
    ASSETS=$WORK/assets
fi
"$BT/aapt2" compile --dir "$WORK/res" -o "$WORK/res.zip"
"$BT/aapt2" link -o "$WORK/base.apk" -I "$PLAT" \
    --manifest "$WORK/AndroidManifest.xml" -R "$WORK/res.zip" \
    -A "$ASSETS" --java "$WORK/gen" \
    --min-sdk-version 24 --target-sdk-version 34 \
    --version-code "$VCODE" --version-name "$VNAME" --auto-add-overlay

find "$ROOT/app/src" "$WORK/gen" -name '*.java' > "$WORK/sources.txt"
EXTRA_JARS=""
EXTRA_JAR_LIST=""
for j in "$ROOT"/app/libs/*.jar; do
    [ -e "$j" ] || continue
    EXTRA_JARS="$EXTRA_JARS:$j"
    EXTRA_JAR_LIST="$EXTRA_JAR_LIST $j"
done
if ! "$JAVA_HOME/bin/javac" -nowarn -encoding UTF-8 -source 8 -target 8 \
        -bootclasspath "$PLAT" -cp "${EXTRA_JARS#:}" -d "$WORK/classes" @"$WORK/sources.txt" 2>"$WORK/javac.log"; then
    grep -v 'bootstrap class path' "$WORK/javac.log" | head -40
    echo "JAVAC FAILED"; exit 1
fi

find "$WORK/classes" -name '*.class' > "$WORK/classes.txt"
"$JAVA_HOME/bin/java" -Xmx600m -cp "$BT/lib/d8.jar" com.android.tools.r8.D8 \
    --lib "$PLAT" --min-api 24 --release --output "$WORK/dex" @"$WORK/classes.txt" $EXTRA_JAR_LIST

( cd "$WORK/dex" && zip -q -X "$WORK/base.apk" classes.dex )
# native libraries for the on-device image screening engine
if [ -d "$ROOT/app/jni" ]; then
    ( cd "$ROOT/app" && zip -q -X -r "$WORK/base.apk" jni )
    python3 "$ROOT/scripts/jni2lib.py" "$WORK/base.apk"
fi
"$BT/zipalign" -f -p 4 "$WORK/base.apk" "$WORK/aligned.apk"
KS=${AMAN_KS:-$HOME/.aman/aman-release-v2.jks}
KSPASS_FILE=${AMAN_KSPASS_FILE:-$HOME/.aman/kspass-v2}
export AMAN_KS_PASS=$(cat "$KSPASS_FILE")
APK="$OUT/aman-$FLAVOR-$VNAME.apk"
"$BT/apksigner" sign --ks "$KS" --ks-pass env:AMAN_KS_PASS \
    --key-pass env:AMAN_KS_PASS --v1-signing-enabled true --v2-signing-enabled true \
    --out "$APK" "$WORK/aligned.apk"
echo "built $APK"
