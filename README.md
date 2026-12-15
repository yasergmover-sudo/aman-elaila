# أمان العيلة — Aman Elaila

تطبيق أمان للعيلة: تطبيق لولي الأمر وتطبيق للطفل، أندرويد ٧ وأحدث، بيتثبّت من بره المتجر
(sideload) وبيحدّث نفسه من الريبو ده.

Family safety app: a parent app and a child app, Android 7+, sideloaded, self-updating
from this repository.

## What is here

- `app/` — the Android app source (Java, one codebase, two flavors).
- `app/assets/www/` — the UI: the approved Arabic RTL screens, driven by a small JS bridge.
- `design/` — the screen designs and the generator that produced them.
- `build.sh` — the whole build. No Gradle: `aapt2` -> `javac` -> `d8` -> `zipalign` -> `apksigner`.
- `dist/` — the signed APKs the phones install and update from.
- `docs/setup-ar.md` — the one-time setup on a child's phone, in Arabic, including the
  device-owner step that makes the app impossible to uninstall.

## Build

```bash
./build.sh parent   # -> dist/aman-parent-<version>.apk
./build.sh child    # -> dist/aman-child-<version>.apk
```

Needs JDK 17, Android SDK build-tools 34 and platform android-34. Set `ANDROID_HOME`
and `JAVA_HOME`, or put them where `build.sh` looks (`~/android-sdk`, `~/jdk17`).

The signing key is NOT in this repository. `build.sh` reads it from `$AMAN_KS`
(default `~/.aman/aman-release.jks`) and its passphrase from `$AMAN_KSPASS_FILE`
(default `~/.aman/kspass`). Keep the same key across builds or Android refuses the update.

## App facts

- Packages: `com.aman.elaila.parent` and `com.aman.elaila.child`.
- minSdk 24 (Android 7.0), targetSdk 34.
- The child app runs a foreground location service with a permanent, visible notification.
- Device admin is used for the anti-uninstall path; full protection needs the device-owner
  step in `docs/setup-ar.md`.

## Honest status

The screens are the approved designs. The phone-side code covers the shell, role choice,
device facts, permissions, the child location service, device admin and the consent log.
Chat, live location between two phones and alerts still need the sync backend.
