package com.aman.elaila;

import android.content.Context;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * One screen that answers the only question that matters before anyone trusts this app:
 * on THIS phone, right now, which parts actually work - and for each one that does not,
 * the exact switch that fixes it.
 */
public final class SelfCheck {
    private SelfCheck() { }

    private static String mediaPerm() {
        return Build.VERSION.SDK_INT >= 33 ? "android.permission.READ_MEDIA_IMAGES"
                : android.Manifest.permission.READ_EXTERNAL_STORAGE;
    }

    private static boolean granted(Context c, String perm) {
        try {
            if (Build.VERSION.SDK_INT < 23) return true;
            return c.checkSelfPermission(perm) == android.content.pm.PackageManager.PERMISSION_GRANTED;
        } catch (Throwable t) { return false; }
    }

    private static boolean overlay(Context c) {
        if (Build.VERSION.SDK_INT < 23) return true;   // granted at install on Android 5
        try { return Settings.canDrawOverlays(c); } catch (Throwable t) { return false; }
    }

    private static boolean batteryOk(Context c) {
        try {
            PowerManager pm = (PowerManager) c.getSystemService(Context.POWER_SERVICE);
            return Build.VERSION.SDK_INT < 23 || pm.isIgnoringBatteryOptimizations(c.getPackageName());
        } catch (Throwable t) { return false; }
    }

    private static boolean a11yOn(Context c) {
        try {
            String s = Settings.Secure.getString(c.getContentResolver(),
                    Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
            return s != null && s.contains(c.getPackageName());
        } catch (Throwable t) { return false; }
    }

    private static boolean adminOn(Context c) {
        try {
            android.app.admin.DevicePolicyManager dpm = (android.app.admin.DevicePolicyManager)
                    c.getSystemService(Context.DEVICE_POLICY_SERVICE);
            return dpm != null && dpm.isAdminActive(new android.content.ComponentName(c, AdminReceiver.class));
        } catch (Throwable t) { return false; }
    }

    private static boolean installsOk(Context c) {
        try {
            return Build.VERSION.SDK_INT < 26 || c.getPackageManager().canRequestPackageInstalls();
        } catch (Throwable t) { return false; }
    }

    private static boolean serviceAlive(Context c, Prefs p) {
        try {
            long last = Long.parseLong(p.get("last_seen", "0"));
            return System.currentTimeMillis() - last < 5L * 60 * 1000;
        } catch (Throwable t) { return false; }
    }

    private static void add(JSONArray a, String id, String name, String detail, boolean ok, String fix) {
        try {
            JSONObject o = new JSONObject();
            o.put("id", id);
            o.put("name", name);
            o.put("detail", detail);
            o.put("ok", ok);
            o.put("fix", ok ? "" : fix);
            a.put(o);
        } catch (Exception e) { }
    }

    /** The whole picture, as JSON for the screen. */
    static String run(Context c, Prefs p) {
        JSONArray a = new JSONArray();
        boolean child = "child".equals(p.role());
        try {
            add(a, "loc", "الموقع", "إذن الموقع مطلوب عشان الخريطة والمناطق", granted(c, android.Manifest.permission.ACCESS_FINE_LOCATION), "loc");
            add(a, "usage", "الوصول للاستخدام", "من غيره مفيش وقت شاشة ولا حدود تطبيقات", new DeviceInfo(c).hasUsageAccess(), "usage");
            add(a, "notif", "الوصول للإشعارات", "بيقرا إشعارات التطبيقات اللي وافقت عليها", NotifWatch.access(c), "notif_access");
            add(a, "a11y", "خدمة إمكانية الوصول", "بتقرا اسم التطبيق اللي على الشاشة", a11yOn(c), "a11y");
            add(a, "overlay", "الرسم فوق التطبيقات", "شاشة القفل والرسايل المؤقتة", overlay(c), "overlay");
            add(a, "battery", "البطارية", "من غيرها النظام ممكن يوقف التطبيق", batteryOk(c), "battery");
            add(a, "admin", "مدير الجهاز", "حماية من إن التطبيق يتشال", adminOn(c), "admin");
            add(a, "install", "تثبيت التحديثات", "عشان التحديث الذاتي يشتغل", installsOk(c), "install");
            if (Build.VERSION.SDK_INT >= 33) {
                add(a, "postnotif", "إشعارات التطبيق", "عشان تشوف إن التطبيق شغال", granted(c, "android.permission.POST_NOTIFICATIONS"), "notif_perm");
            }
            if (child) {
                add(a, "service", "خدمة المتابعة", "بتشتغل في الخلفية وبتحدّث كل شوية", serviceAlive(c, p), "service");
            }
            boolean famOk = !Store.fam(p).isEmpty();
            add(a, "family", "الربط بالعيلة", famOk ? "الجهاز مربوط بعيلة" : "الجهاز مش مربوط بعيلة لسه", famOk, "family");
            if (p.sw("nsfw", false)) {
                add(a, "model", "موديل فحص الصور", Nsfw.ready(c) ? "الموديل موجود" : "المفتاح مفتوح والموديل مش منزّل", Nsfw.ready(c), "model");
                add(a, "media", "الوصول للصور", "الفحص بيقرا صور الجهاز", granted(c, mediaPerm()), "media");
            }
            if (p.sw("gallery", false)) {
                add(a, "media2", "الوصول للصور", "معرض الصور محتاج إذن الصور", granted(c, mediaPerm()), "media");
            }
            if (p.sw("calls", false)) {
                add(a, "calls", "سجل المكالمات", "مفتاح المكالمات مفتوح ومحتاج الإذن", granted(c, android.Manifest.permission.READ_CALL_LOG), "calls");
            }
            if (p.sw("sms", false)) {
                add(a, "sms", "الرسائل", "مفتاح الرسائل مفتوح ومحتاج الإذن", granted(c, android.Manifest.permission.READ_SMS), "sms");
            }
            if (!p.get("fgs_error", "").isEmpty()) {
                add(a, "fgs", "خدمة المتابعة", "آخر محاولة تشغيل فشلت — غالباً بسبب قيود الخلفية", false, "battery");
            }
            if (!p.get("boot_error", "").isEmpty()) {
                add(a, "boot", "التشغيل بعد إعادة الجهاز", "النظام منع التشغيل التلقائي — افتح التطبيق مرة", false, "battery");
            }
            int bad = 0;
            for (int i = 0; i < a.length(); i++) if (!a.optJSONObject(i).optBoolean("ok")) bad++;
            return new JSONObject().put("ok", true).put("items", a).put("bad", bad).toString();
        } catch (Exception e) {
            return "{\"ok\":false}";
        }
    }
}
