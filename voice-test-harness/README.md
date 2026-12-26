# Voice test harness

Two independent pieces that were used to test the voice-note path of the app outside a
phone in someone's hand:

1. `AndroidManifest.xml`, `build.sh`, `VoiceIT.java`, `BareMicActivity.java` - an
   instrumentation test APK that drives the real app on a real Android device (or an
   emulator) and logs one `CHECK` line per assertion.
2. `two-client-*.py`, `two-client-bridge.js` - a two-browser harness that drives the
   app's own web pages as two clients (parent and child) against the real Firebase
   project, for the parts that do not need Android.

Nothing here is part of the shipped app. Nothing here is needed to build the app.

## What the instrumentation test checks

`VoiceIT.java` runs a single flow (`flow()`) and records each result as a logcat line
under the tag `AmanVoiceIT`:

```
I AmanVoiceIT: CHECK <name> PASS|FAIL <detail>
```

| CHECK | What it means |
| --- | --- |
| `harness` | The flow reached its end without throwing. |
| `grant_mic` | `appops get com.aman.elaila RECORD_AUDIO` reports allow/foreground. This is the app-ops mode, **not** proof of the runtime permission. |
| `perm_runtime` | `getTargetContext().checkSelfPermission(RECORD_AUDIO)` as the app itself sees it, logged numerically (`0` = granted). This is the real answer; the check above is only context. |
| `native_mic` | The device microphone works at all: a plain `AudioRecord` is opened, 1s of samples read, and the count / non-zero count / peak are logged. It is stopped and released in a `finally`. |
| `app_launch` | The app's activity started and a `WebView` was found in its view tree. |
| `role_parent` | The app's own state reports a role. An empty value means the role picker never stored one. |
| `family_created` | The app created a family on the real backend; the family id is logged. |
| `chat_page` | The chat page loaded with its input and mic button present. |
| `webview_perm_state` | `navigator.permissions.query({name:'microphone'})` inside the app's WebView, plus `activity.hasWindowFocus()` at that moment. |
| `audio_inputs` | `enumerateDevices()` audio inputs visible to the WebView. An empty label means the WebView does not consider itself permitted. |
| `bare_webview` | A control `WebView` of our own (`BareMicActivity`) is opened and calls `getUserMedia({audio:true})`. Logs the WebView provider package and version, the `AudioManager` mode, whether `onPermissionRequest` fired, and what the call returned. This is the line that separates "the WebView cannot capture" from "the app denies it". |
| `getusermedia_error` | The exact error name and message the app's WebView got from `getUserMedia`. |
| `record_upload` | A real touch press-and-hold on the mic button, a few seconds of recording, release, and the resulting row/voice id. |
| `voices_doc` | The stored clip: document length and duration. |
| `playback` | The clip was fetched back and played in the WebView (audio element `currentTime` advanced). |
| `denied_message` | With `RECORD_AUDIO` revoked, the app shows its own message instead of hanging. |
| `background_stop` | The app was backgrounded mid-recording and the recording stopped. |

The last five only run when the earlier steps succeed; on the lab device they never did,
because the WebView was refused before capture started.

## Building the test APK without Gradle

Versions that were used: JDK 17, Android SDK with `platforms/android-34` and
`build-tools/34.0.0`. `build.sh` expects `JAVA_HOME` and `ANDROID_HOME` (it falls back to
the paths below) and does: `aapt2 link` -> `javac` -> `d8` -> `zip` -> `zipalign` ->
`apksigner`.

```
export JAVA_HOME=/path/to/jdk-17
export ANDROID_HOME=/path/to/android-sdk
mkdir -p libs
# jars to dex and to compile against (see libs.txt for the exact files)
#   androidx.test:runner:1.6.2, androidx.test:monitor:1.7.2, androidx.test:core:1.6.1,
#   androidx.test.ext:junit, androidx.test:annotation, androidx.test:tracing,
#   junit:junit:4.13.2, org.hamcrest:hamcrest-core:1.3,
#   org.jetbrains.kotlin:kotlin-stdlib:1.9.24
./build.sh
# -> dist/aman-voice-test.apk
```

`build.sh` generates `ks.jks` with `keytool` on first run (password `testpass`,
`CN=Aman Voice Test`) and signs with it.

## Signing: the test APK must carry the app's certificate

Instrumentation only runs when the test APK and the target APK are signed with the **same
key**. The release key exists only in CI, so:

- build the app locally with a throwaway key,
- sign the test APK with that same key,
- run the pair.

Running the test against the CI-signed release APK fails with
`INSTALL_FAILED_...`/signature mismatch before any test starts. That is what happened on
the first attempt.

## Running it

On a device or emulator with the app installed:

```
adb install -r app.apk
adb install -r aman-voice-test.apk
adb shell am instrument -w -e class com.aman.elaila.test.VoiceIT com.aman.elaila.test/androidx.test.runner.AndroidJUnitRunner
adb logcat -d | grep -E 'AmanVoiceIT: CHECK|AmanBare'
```

In Firebase Test Lab, upload the app APK and the test APK together and pick a device. The
console's own upload widget is flaky: if a slot sits at "Uploading..." for more than about
three minutes, reload the page and upload again rather than waiting.

## Three things that cost real time

1. **`BareMicActivity` must be exported.** The test process runs under the *target* app's
   uid, so it cannot start an activity of the test package unless that activity is
   `android:exported="true"`. With `false` the check fails with
   `SecurityException: ... not exported from uid ...` and the control experiment never
   runs. It is `true` in the manifest here.
2. **`kotlin-stdlib` must be dexed in.** `androidx.test` pulls in Kotlin; without the
   stdlib in the dex, the test process dies at startup with
   `ClassNotFoundException: kotlin.jvm.internal.Intrinsics` and Test Lab reports a crash
   with no test output.
3. **The instrumentation runner must be the androidx one, not the legacy
   `InstrumentationTestRunner`.** Test Lab counts test *cases*; with a plain
   `Instrumentation` subclass it reports "0 test cases" and never runs the flow.
   `AndroidJUnitRunner` plus one `@Test` per check is what produces usable results.

## Two-client harness

`two-client-cdp.py` is a minimal Chrome DevTools Protocol driver (launch a profile,
navigate, evaluate, screenshot). `two-client-run.py` serves the app's web pages from a
local directory as two independent browser profiles, signs both in anonymously against the
real project, pairs them with a family code, sends a message each way, records a voice
note on the child client and plays it back on the parent client, taking screenshots at
each step. `two-client-cleanup.py` deletes the family, its code document and the run's
users afterwards. `two-client-childjoin.py` is the small child-side helper used while
iterating.

The pages themselves are the app's own assets: extract `assets/www` from the APK into the
directory the script serves (`ROOT` at the top of each script). The scripts take a Chrome
binary path (`/usr/bin/google-chrome` by default) and use `--use-fake-ui-for-media-stream`
with a fake capture device, so the voice-note path can be exercised without a microphone.

## What was and was not proven

Proven on a physical Galaxy A38 (API 34) in Test Lab: the device microphone works
(`native_mic` PASS, 15,360 samples, 14,130 non-zero, peak 20,843, twice), and the app's
WebView cannot reach it (`getusermedia_error` `NotReadableError: Could not start audio
source`) with no audio-input attempt from the app's uid in the device log - so the refusal
happens before the audio HAL.

Not proven: whether the runtime `RECORD_AUDIO` grant actually landed on the lab device
(`perm_runtime` had not been added yet), and whether a bare WebView can capture there
(`bare_webview` never ran because of pitfall 1). Those two lines are the first thing a
re-run answers.
