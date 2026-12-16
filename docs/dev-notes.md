# aman-elaila: backend + transport state (9:30 PM Dec 15)

Repo https://github.com/yasergmover-sudo/aman-elaila (public). Project `aman-elaila` (yasergmover@gmail.com).
Firestore `(default)`: Standard, Native, europe-west1 (Belgium), free tier.
API key `amanunres`: AIzaSyCLlnM6KfNa6c418v_40CaW2lA_xVwNtYM (restricted to firestore + identitytoolkit).
Anonymous sign-in enabled in the Firebase console.

## Data model (firestore.rules, deployed)
- `families/{fam}` id = "f" + join code; owner, code, name.
- `families/{fam}/members/{uid}` role parent|child; self-join requires `code` == family code;
  a member may edit their own name but NOT their own role.
- `families/{fam}/devices/{deviceId}` lat, lon, acc, battery, online, ts, model.
- `families/{fam}/messages/{id}` sender must equal the auth uid, append-only.
- `families/{fam}/settings/{childUid}` only a parent writes; the child reads.
- `families/{fam}/alerts/{id}`, `consent/{childUid}`.

## App (Java, no SDK)
`Net.java` (HTTP), `Store.java` (all Firestore/Auth calls), `Bridge.net(action, arg)` runs off the UI thread and
answers the page with `window.amanEvent("net:<action>", json)`. ChildService pushes each fix when location sharing is on.
Screens: new `14-family.html` (create / join by code), composer added to `03-chat.html`, link from `09-settings.html`.

## Verified over REST with the app's exact request shapes (scripts/fb9.sh, fb10.sh, fb11.sh)
200: family create, parent member, child join by code, device write, parent read devices, message send,
     parent read messages, parent write switch, child read switch.
403: child self-promote to parent, child flip switches, outsider read, outsider join without code, spoofed sender,
     unauthenticated read.

## Not verified
Nothing has run on a real phone. APKs 0.2.0 build and are signed (same key), backend accepts their calls,
but no device install has happened.

## Tooling
Cloud Shell + http.server on 8080 for reading script output; type one short command per attempt; pin GitHub raw
URLs to a commit sha (the branch URL serves stale bytes for a while); the Cloud Shell VM restarts when idle.

## كشف الصور غير اللائقة — بحث الجدوى (16 ديسمبر، 6:52ص)

**الخلاصة: ممكن على الجهاز، بشرطين مش سهلين.**

1. **الموديل.** مفيش موديل مدمج في أندرويد. لازم نحط موديل TFLite في الـAPK:
   - `devzwy/open_nsfw_android` فيه `nsfw.tflite` جاهز، مبني على `yahoo/open_nsfw` — **23.6 ميجا**. الريبو نفسه مالوش LICENSE، فالاعتماد على ترخيص Yahoo الأصلي.
   - بديل أصغر: `GantMan/nsfw_model` (محمّل بـMIT) بس ملفه `.h5` ومحتاج تحويل لـTFLite (TensorFlow مش موجود على البوكس؛ تنزيله ~500 ميجا).
2. **المشغّل.** `org.tensorflow:tensorflow-lite:2.14.0` AAR (6.7 ميجا) — متاح ومتأكد منه. فيه `classes.jar` (28 كيلو) و`libtensorflowlite_jni.so` لـarm64-v8a وarmeabi-v7a. لازم `build.sh` يتعلم يضمّ jar خارجي و`lib/<abi>/*.so` في الـAPK.

**التكلفة:** حجم الـAPK من 244 كيلو لحوالي 30 ميجا لو أخدنا موديل 23.6 ميجا. ممكن نوصل لحوالي 10-12 ميجا بموديل أصغر بعد تحويل.

**حدود لازم تتقال للمستخدم بصراحة:**
- الموديل ده بيكشف **العري/الإباحية**، مش CSAM. مفيش موديل CSAM نقدر نبنيه أو نوزعه: الكشف الحقيقي بيتعمل بمطابقة بصمات (hash matching) على قواعد NCMEC، والوصول ليها مقيّد قانونيًا. أي حد يقول غير كده بيبيع وهم.
- دقة الموديل مش ١٠٠٪: false positives على صور عادية (سباحة، رضّع، لقطات طبية) حقيقية. عشان كده التصميم لازم يكون: **تنبيه لولي الأمر للمراجعة، من غير ما الصورة تتبعت ولا تتعرض**، ومفيش أي اتهام تلقائي للطفل.
- المسح لازم يكون بموافقة صريحة من الطفل + سطر في سجل الموافقة + مفتاح مستقل عند ولي الأمر.

**خطة التنفيذ (المرة الجاية):** موديل + مشغّل في `build.sh` → `Nsfw.java` بيقرا صور الجاليري الجديدة (MediaStore) على دفعات في الخلفية → النتيجة تتسجل كـ«صورة تحتاج مراجعة» (اسم الملف + الوقت + النسبة) → تنبيه لولي الأمر. الصورة نفسها متتبعتش.
