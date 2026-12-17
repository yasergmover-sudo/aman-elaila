# كل زر في التطبيق: فين، بيعمل إيه، ومتوصّل ولا لأ

مولّد من الصفحات نفسها (`node scripts/controls.mjs`)، مش من التوثيق.

## أزرار متوصّلة

| الشاشة | العنصر | النص | متوصّل بـ |
|---|---|---|---|
| 00-role.html | div | ده جهاز ولي الأمر بتتابع منه العيلة وتتحكم في  | [data-role] |
| 00-role.html | div | ده جهاز الطفل بيشارك الموقع ويبعت «أنا بخير» و | [data-role] |
| 01-home.html | div | الخريطة | [data-nav] |
| 01-home.html | div | المحادثات | [data-nav] |
| 01-home.html | div | التنبيهات | [data-nav] |
| 01-home.html | div | الإعدادات | [data-nav] |
| 03-chat.html | input#chat-input |  | #chat-input |
| 03-chat.html | div |  | [data-chat-send] |
| 04-alerts.html | div | اطمن عليه | [data-ping] |
| 04-alerts.html | div | الخريطة | [data-nav] |
| 04-alerts.html | div | المحادثات | [data-nav] |
| 04-alerts.html | div | التنبيهات | [data-nav] |
| 04-alerts.html | div | الإعدادات | [data-nav] |
| 05-control.html | div | مدير الجهاز | [data-prot-admin] |
| 05-control.html | div | اقفل موبايل الطفل دلوقتي | [data-remote-lock] |
| 05-control.html | div | احفظ وابعت للطفل | [data-push-settings] |
| 05-control.html | span | أمان | [data-skin] |
| 05-control.html | span | مفكرة | [data-skin] |
| 05-control.html | span | آلة حاسبة | [data-skin] |
| 05-control.html | span | أدوات | [data-skin] |
| 05-control.html | span | ساعة | [data-skin] |
| 05-control.html | span | طقس | [data-skin] |
| 05-control.html | span | محفظة | [data-skin] |
| 05-control.html | input#skin-name |  | #skin-name |
| 05-control.html | div | احفظ الاسم | [data-skin-name] |
| 05-control.html | div | الموقع المباشربيتبعت كل ٣٠ ثانية | [data-sw] |
| 05-control.html | div |  | data only (painted) |
| 05-control.html | div | سجل المواقعبنحفظ آخر ٣٠ يوم | [data-sw] |
| 05-control.html | div |  | data only (painted) |
| 05-control.html | div | النطاقات الآمنةتنبيه لما يخرج أو يرجع | [data-sw] |
| 05-control.html | div |  | data only (painted) |
| 05-control.html | div | تنبيه لو قفل الـ GPSيوصل على طول | [data-sw] |
| 05-control.html | div |  | data only (painted) |
| 05-control.html | div | اقفل النتالمحادثة بتفضل شغالة · بيبان مفتاح VP | [data-sw] |
| 05-control.html | div |  | data only (painted) |
| 05-control.html | div | فلترة المواقع (تجريبية)بتقفل مواقع البالغين من | [data-sw] |
| 05-control.html | div |  | data only (painted) |
| 05-control.html | div | تنبيه لو قفل النتآخر ظهور بدل الموقع | [data-sw] |
| 05-control.html | div |  | data only (painted) |
| 05-control.html | div | تقرير وقت الشاشةتقرير يومي وأسبوعي | [data-sw] |
| 05-control.html | div |  | data only (painted) |
| 05-control.html | div | قفل وقت النوم٩:٣٠م – ٧:٠٠ص | [data-sw] |
| 05-control.html | div |  | data only (painted) |
| 05-control.html | div | إيقاف أو حذف تطبيقمحتاج صلاحية مدير الجهاز | [data-sw] |
| 05-control.html | div |  | data only (painted) |
| 05-control.html | div | قراءة الإشعاراتبيشتغل لما يوسف يوافق كمان | [data-sw] |
| 05-control.html | div |  | data only (painted) |
| 05-control.html | div | معرض الصوربيشتغل لما يوسف يوافق كمان سجل المكا | [data-sw] |
| 05-control.html | div |  | data only (painted) |
| 05-control.html | div | سجل المكالماتمين اتصل ومتى · بيشتغل لما الطفل  | [data-sw] |
| 05-control.html | div |  | data only (painted) |
| 05-control.html | div | الرسائل النصيةبيشتغل لما الطفل يوافق كمان | [data-sw] |
| 05-control.html | div |  | data only (painted) |
| 05-control.html | div | منع تثبيت تطبيقات جديدةبيشتغل على موبايل «مالك | [data-sw] |
| 05-control.html | div |  | data only (painted) |
| 05-control.html | div | افتح ساعة | [data-allow-installs] |
| 05-control.html | div | افتح معرض الطفل‹ | [data-go] |
| 05-control.html | input#msg-text |  | #msg-text |
| 05-control.html | span | ١٠ ث | data only (painted) |
| 05-control.html | span | ٣٠ ث | data only (painted) |
| 05-control.html | span | دقيقة | data only (painted) |
| 05-control.html | div | ابعت على شاشته | [data-screen-msg] |
| 05-control.html | input#cmd-app |  | #cmd-app |
| 05-control.html | div | افتح | [data-cmd] |
| 05-control.html | div | الرئيسية | [data-cmd] |
| 05-control.html | div | اقفل الشاشة | [data-cmd] |
| 05-control.html | div | اقفل التطبيق | [data-cmd] |
| 05-control.html | span | أسبوع | [data-retention] |
| 05-control.html | span | شهر | [data-retention] |
| 05-control.html | div | امسح كل السجلات | [data-wipe] |
| 05-control.html | div | الخريطة | [data-nav] |
| 05-control.html | div | المحادثات | [data-nav] |
| 05-control.html | div | التنبيهات | [data-nav] |
| 05-control.html | div | الإعدادات | [data-nav] |
| 06-zones.html | input#zone-name |  | #zone-name |
| 06-zones.html | div | أضف هنا | [data-zone-add] |
| 07-screentime.html | div |  | [data-go] |
| 07-screentime.html | div |  | [data-refresh-limits] |
| 07-screentime.html | span | − | [data-limit-minus] |
| 07-screentime.html | span | + | [data-limit-plus] |
| 07-screentime.html | div | الحد اليوميبيتوقف لما يخلص | [data-sw] |
| 07-screentime.html | div |  | data only (painted) |
| 07-screentime.html | div | حد لكل تطبيقكل تطبيق وله وقته لوحده | [data-sw] |
| 07-screentime.html | div |  | data only (painted) |
| 07-screentime.html | div | حفظ على موبايل الطفل | [data-caps-save] |
| 07-screentime.html | div | قفل وقت النومقفل تلقائي في الميعاد | [data-sw] |
| 07-screentime.html | div |  | data only (painted) |
| 09-settings.html | div | فحص الجهازكل ميزة شغالة ولا لأ على الجهاز ده | [data-go] |
| 09-settings.html | div | كود العيلةتشوفه وتنسخه | [data-go] |
| 09-settings.html | div | كشف الصور غير اللائقةبيتحقق من الإعدادات… | [data-sw] |
| 09-settings.html | div |  | data only (painted) |
| 09-settings.html | div | نزّل الموديل (٢٣ ميجا) | [data-nsfw-dl] |
| 09-settings.html | div | افحص دلوقتي | [data-nsfw-scan] |
| 09-settings.html | div | دوّر على تحديث | [data-update-check] |
| 09-settings.html | div | ثبّت النسخة الجديدة | [data-update-install] |
| 09-settings.html | div | ربط العيلة كود العيلة اللي بيوصل الموبايلات | [data-go] |
| 09-settings.html | div | إعداد الصلاحياتحالة كل صلاحية على جهاز الطفل | [data-go] |
| 09-settings.html | div | الخريطة | [data-nav] |
| 09-settings.html | div | المحادثات | [data-nav] |
| 09-settings.html | div | التنبيهات | [data-nav] |
| 09-settings.html | div | الإعدادات | [data-nav] |
| 10-child-home.html | div | أنا بخير | [data-checkin] |
| 10-child-home.html | div | مش بخير | [data-checkin] |
| 10-child-home.html | div | استخدام التطبيقاتعشان وقت الشاشة يتحسب — | data only (painted) |
| 10-child-home.html | div | — | [data-perm] |
| 10-child-home.html | div | قراءة الإشعاراتماما بتقراها لك بصوت — | data only (painted) |
| 10-child-home.html | div | — | [data-perm] |
| 11-consent.html | div | قراءة الإشعارات لو وافقت، ولي أمرك يقدر يشوف ا | data only (painted) |
| 11-consent.html | div |  | data only (painted) |
| 11-consent.html | div | معرض الصور لو وافقت، ولي أمرك يقدر يشوف صورك و | data only (painted) |
| 11-consent.html | div |  | data only (painted) |
| 11-consent.html | div | سجل المكالمات لو وافقت، الشخص المسؤول يشوف مين | data only (painted) |
| 11-consent.html | div |  | data only (painted) |
| 11-consent.html | div | الرسائل النصية لو وافقت، الشخص المسؤول يشوف ال | data only (painted) |
| 11-consent.html | div |  | data only (painted) |
| 11-consent.html | div | فعّل مدير الجهاز | [data-prot-admin] |
| 11-consent.html | div | حدّث الحالة | [data-prot-refresh] |
| 13-setup.html | div |  | [data-go] |
| 13-setup.html | div | الموقع عشان ماما تشوف مكانك على الخريطة — | data only (painted) |
| 13-setup.html | div | — | [data-perm] |
| 13-setup.html | div | الموقع دايماً عشان الموقع يفضل شغال والتطبيق م | data only (painted) |
| 13-setup.html | div | — | [data-perm] |
| 13-setup.html | div | استثناء البطارية عشان النظام ما يقفلش التتبع ل | data only (painted) |
| 13-setup.html | div | — | [data-perm] |
| 13-setup.html | div | الإشعارات عشان التنبيهات توصلك على طول — | data only (painted) |
| 13-setup.html | div | — | [data-perm] |
| 13-setup.html | div | قراءة الإشعارات عشان ماما تعرف التنبيهات اللي  | data only (painted) |
| 13-setup.html | div | — | [data-perm] |
| 13-setup.html | div | مساعدة التحكم بتخلي الشخص المسؤول يرجع للرئيسي | data only (painted) |
| 13-setup.html | div | — | [data-perm] |
| 13-setup.html | div | سجل المكالمات بيسمح بعرض مين اتصل ومتى — لما ت | data only (painted) |
| 13-setup.html | div | — | [data-perm] |
| 13-setup.html | div | الرسائل النصية بيسمح بعرض الرسائل النصية — لما | data only (painted) |
| 13-setup.html | div | — | [data-perm] |
| 13-setup.html | div | الوصول للاستخدام عشان وقت الشاشة والتطبيقات ال | data only (painted) |
| 13-setup.html | div | — | [data-perm] |
| 13-setup.html | div | الرسم فوق التطبيقات عشان شاشة «التطبيق مقفول»  | data only (painted) |
| 13-setup.html | div | — | [data-perm] |
| 13-setup.html | div | الكاميرا بس لما ماما تطلب صورة وتوافق انت — | data only (painted) |
| 13-setup.html | div | — | [data-perm] |
| 13-setup.html | div | المايك بس لما تحب تبعت رسالة صوتية — | data only (painted) |
| 13-setup.html | div | — | [data-perm] |
| 13-setup.html | div | مدير الجهاز بيمنع حد يشيل التطبيق من غير إذن — | data only (painted) |
| 13-setup.html | div | — | [data-perm] |
| 13-setup.html | div | افتح معلومات التطبيق | data only (painted) |
| 13-setup.html | div | الخريطة | [data-nav] |
| 13-setup.html | div | المحادثات | [data-nav] |
| 13-setup.html | div | التنبيهات | [data-nav] |
| 13-setup.html | div | الإعدادات | [data-nav] |
| 14-family.html | div |  | [data-go] |
| 14-family.html | input#fam-name |  | #fam-name |
| 14-family.html | div | اعمل العيلة وطلّع الكود | [data-fam-create] |
| 14-family.html | input#join-code |  | #join-code |
| 14-family.html | input#join-name |  | #join-name |
| 14-family.html | div | انضم للعيلة | [data-fam-join] |
| 14-family.html | div | الخريطة | [data-nav] |
| 14-family.html | div | المحادثات | [data-nav] |
| 14-family.html | div | التنبيهات | [data-nav] |
| 14-family.html | div | الإعدادات | [data-nav] |
| 15-child-intro.html | div | فهمت، كمّل | [data-intro-start] |
| 16-gallery.html | div |  | [data-go] |
| 16-gallery.html | a#gal-download | حمّل الصورة | #gal-photo-card |
| 18-selfcheck.html | div |  | [data-go] |
| 18-selfcheck.html | div |  | [data-sc-refresh] |
| 19-wizard.html | div | ده جهاز ولي أمر | [data-wz-role] |
| 19-wizard.html | div | ده جهاز طفل | [data-wz-role] |
| 19-wizard.html | div | اعمل عيلة جديدة وطلع كود | [data-wz-create] |
| 19-wizard.html | input#wz-code-in |  | page script |
| 19-wizard.html | div | ابعت طلب الانضمام | [data-wz-join] |
| 19-wizard.html | div#wz-next | التالي | [data-wz-next] |
| 19-wizard.html | div | تخطّي الإعداد | [data-wz-skip] |
| 20-family-code.html | div |  | [data-go] |
| 20-family-code.html | div | انسخ الكود | [data-fc-copy] |

## عناصر شكلها زرار ومش متوصّلة

| الشاشة | العنصر | النص | البيانات |
|---|---|---|---|
| 09-settings.html | span | — | data-fact |
| 09-settings.html | span | — | data-fact |
| 10-child-home.html | span | متصل | data-fact |
| 10-child-home.html | span | — | data-fact |
| 10-child-home.html | span | الموقع شغال | data-fact |
