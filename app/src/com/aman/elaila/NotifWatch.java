package com.aman.elaila;

import android.app.Notification;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.provider.Settings;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Reads the notifications that arrive on the child's phone, and only when two separate yeses hold:
 * the child's own consent switch (consent_notif) and the parent's switch (notif). Either one off and
 * nothing is read. The last 40 are kept on the phone and pushed to the family every minute.
 */
public class NotifWatch extends NotificationListenerService {
    static final int MAX = 40;
    private static long lastPush = 0L;

    @Override public void onNotificationPosted(StatusBarNotification sbn) {
        try {
            if (sbn == null) return;
            Prefs p = new Prefs(this);
            if (!"child".equals(p.role())) return;
            if (!p.sw("consent_notif", false)) return;
            if (!p.sw("notif", false)) return;
            String pkg = sbn.getPackageName();
            if (pkg == null || pkg.equals(getPackageName())) return;
            Notification n = sbn.getNotification();
            Bundle ex = n == null ? null : n.extras;
            String title = txt(ex == null ? null : ex.getCharSequence(Notification.EXTRA_TITLE));
            String text = txt(ex == null ? null : ex.getCharSequence(Notification.EXTRA_TEXT));
            if (title.isEmpty() && text.isEmpty()) return;
            JSONObject it = new JSONObject()
                    .put("app", label(pkg))
                    .put("pkg", pkg)
                    .put("title", title)
                    .put("text", text)
                    .put("ts", sbn.getPostTime() > 0 ? sbn.getPostTime() : System.currentTimeMillis());
            keywordAlert(p, it);
            JSONArray old = new JSONArray(p.get("notif_buf", "[]"));
            JSONArray out = new JSONArray();
            out.put(it);
            for (int i = 0; i < old.length() && i < MAX - 1; i++) out.put(old.get(i));
            p.put("notif_buf", out.toString());
            long now = System.currentTimeMillis();
            if (now - lastPush > 60000L) { lastPush = now; push(this, p); }
        } catch (Throwable t) { }
    }

    /** The words the parent chose. A hit sends one alert to the family, never the whole notification. */
    private static final String DEFAULT_WORDS =
            "مخدرات,حشيش,سجاير,فيب,خمور,بيرة,تحرش,متحرش,اغتصاب,عري,سكس,انتحار,اموت نفسي,"
            + "تنمر,بيتنمر,بيهددني,تهديد,سلاح,مطواة,مسدس,جنس,عاهر,شرموط,كلب,خرا,قذر,"
            + "drugs,weed,cocaine,porn,sex,nude,suicide,kill myself,bully,threat,guns";

    private void keywordAlert(Prefs p, JSONObject it) {
        try {
            String custom = p.get("kw_list", "");
            String words = DEFAULT_WORDS + (custom.isEmpty() ? "" : "," + custom);
            String hay = (it.optString("title", "") + " " + it.optString("text", "")).toLowerCase();
            if (hay.isEmpty()) return;
            for (String w : words.split(",")) {
                String word = w.trim().toLowerCase();
                if (word.length() < 3) continue;
                if (hay.contains(word)) {
                    final String hit = it.optString("app", "") + ": " + word + " — " + hay.substring(0, Math.min(hay.length(), 120));
                    final Context app = getApplicationContext();
                    new Thread(new Runnable() {
                        @Override public void run() {
                            try { Store.sendAlert(new Prefs(app), "keyword", hit); } catch (Throwable t) { }
                        }
                    }).start();
                    return;
                }
            }
        } catch (Throwable t) { }
    }

    /** Sends the local buffer to the family, off the main thread. */
    static void push(final Context c, Prefs p) {
        final String buf = p.get("notif_buf", "[]");
        final Context app = c.getApplicationContext();
        new Thread(new Runnable() {
            @Override public void run() {
                try { Store.pushNotifs(new Prefs(app), buf); } catch (Throwable t) { }
            }
        }).start();
    }

    /** True when the phone has switched this app on in Settings > Notification access. */
    static boolean access(Context c) {
        try {
            String s = Settings.Secure.getString(c.getContentResolver(), "enabled_notification_listeners");
            return s != null && s.contains(c.getPackageName());
        } catch (Throwable t) { return false; }
    }

    private String label(String pkg) {
        try {
            PackageManager pm = getPackageManager();
            return pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString();
        } catch (Throwable t) { return pkg; }
    }

    private static String txt(CharSequence cs) { return cs == null ? "" : cs.toString().trim(); }
}
