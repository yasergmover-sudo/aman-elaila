package com.aman.elaila;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/**
 * The parent's phone with the app closed: the difference between an app that alerts and a screen
 * somebody has to remember to look at.
 *
 * Why polling, and not push. Firebase Cloud Messaging would be the textbook answer and it is not
 * available here: a message is sent by a server holding the project's credentials, and this
 * project is on the free Spark plan with no Cloud Functions and no server of ours. Sending from
 * one of the phones would mean shipping a service-account key inside an APK every child could
 * unpack. So the parent's phone asks the family server for what is new, on a short timer, from a
 * foreground service.
 *
 * What that costs, stated plainly:
 *   - a read every poll even when nothing happened (a query that matches nothing is one read);
 *     at the default 15s that is about 5,800 reads a day for alerts plus ~1,900 for chat, well
 *     inside the 50k the free plan allows for one family, and it is the price of "within seconds"
 *     without a push service;
 *   - a partial wake lock held while the service runs, so the timer is not frozen when the screen
 *     goes off. Doze ignores wake locks, which is why the app asks for the battery exemption and
 *     says on screen when it has not been given;
 *   - the service is START_STICKY and an AlarmManager watchdog brings it back if the system
 *     killed it, and BootReceiver starts it after a reboot.
 *
 * The watermark is a timestamp, but the dedupe is by document id with a 90-second overlap behind
 * the newest timestamp we saw. The overlap is deliberate: ts is the sender's own clock, and a
 * child's phone an hour behind would otherwise be silently missed forever.
 */
public class AlertsService extends Service {
    /** The always-there notification that keeps the service alive and visible. */
    public static final String CH_SERVICE = "aman_alerts_service";
    /** Alerts: SOS, «مش بخير», battery, zones, new apps. */
    public static final String CH_ALERT = "aman_alerts";
    /** SOS gets its own channel so it can ring like an alarm instead of pinging like a message. */
    public static final String CH_SOS = "aman_sos";
    public static final int ID = 1201;

    private static final long TICK = 5000L;            // the loop wakes; each poll has its own due time
    private static final long ALERT_EVERY = 15000L;    // seconds matter for SOS
    private static final long MESSAGE_EVERY = 45000L;  // chat can wait a little
    private static final long OVERLAP = 90000L;        // re-read behind the watermark, dedupe by id
    private static final long WATCHDOG = 15L * 60L * 1000L;

    /** True only while this process has the service running: the screen reads it, so it is never
     *  a stored flag that outlives the service it describes. */
    static volatile boolean RUNNING = false;

    /** The parent's own switch. On by default; turning it off must survive the next resume, the
     *  next boot and the watchdog, so it is stored and checked at every start path. */
    static boolean wanted(Prefs p) { return !"0".equals(p.get("alerts_on", "1")); }

    private Handler h;
    private Prefs p;
    private PowerManager.WakeLock wl;
    private volatile boolean busy = false;
    private long lastAlerts = 0, lastMessages = 0;

    @Override public IBinder onBind(Intent i) { return null; }

    @Override public void onCreate() {
        super.onCreate();
        p = new Prefs(this);
        // a phone that is not a parent, or that never joined a family, has nothing to watch
        if (!"parent".equals(p.role()) || Store.fam(p).isEmpty() || !wanted(p)) { stopSelf(); return; }
        h = new Handler(Looper.getMainLooper());
        channels();
        if (!startForegroundCompat()) return;   // nothing below may run in a service that is stopping
        RUNNING = true;
        wakeLock();
        watchdog();
        h.postDelayed(loop, 800);
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        // START_STICKY: if the system takes the process back, it starts the service again and
        // this method runs with a null intent. Nothing to read from it, the loop is the work.
        return START_STICKY;
    }

    // ---------- notifications ----------

    private void channels() {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        NotificationChannel svc = new NotificationChannel(CH_SERVICE, "تنبيهات العيلة شغالة",
                NotificationManager.IMPORTANCE_LOW);
        svc.setDescription("بتفضل ظاهرة عشان تعرف إن التطبيق بيوصل تنبيهات وانت مش فاتحه.");
        svc.setShowBadge(false);
        svc.enableVibration(false);
        nm.createNotificationChannel(svc);

        NotificationChannel alert = new NotificationChannel(CH_ALERT, "تنبيهات من موبايل الطفل",
                NotificationManager.IMPORTANCE_HIGH);
        alert.setDescription("SOS، البطارية، الخروج من منطقة، تطبيق جديد.");
        alert.enableVibration(false);
        alert.setShowBadge(true);
        nm.createNotificationChannel(alert);

        NotificationChannel sos = new NotificationChannel(CH_SOS, "طلب مساعدة (SOS)",
                NotificationManager.IMPORTANCE_HIGH);
        sos.setDescription("بيوصل بصوت عالي زي المنبه، عشان مايتوهش.");
        sos.enableVibration(false);
        sos.setShowBadge(true);
        try {
            AudioAttributes attrs = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build();
            sos.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM), attrs);
        } catch (Throwable t) { }
        nm.createNotificationChannel(sos);
    }

    private Notification.Builder nb(String channel) {
        return Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(this, channel)
                : new Notification.Builder(this);
    }

    private PendingIntent open(String page) {
        Intent i = new Intent(this, MainActivity.class);
        i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        if (page != null) i.putExtra(MainActivity.EXTRA_PAGE, page);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        int req = page == null ? 0 : page.hashCode();
        return PendingIntent.getActivity(this, req, i, flags);
    }

    private Notification foregroundNote() {
        return nb(CH_SERVICE)
                .setSmallIcon(android.R.drawable.ic_menu_mylocation)
                .setContentTitle("تنبيهات العيلة")
                .setContentText("شغالة — التنبيهات بتوصل وانت مش فاتح التطبيق")
                .setOngoing(true)
                .setContentIntent(open("04-alerts.html"))
                .build();
    }

    private boolean startForegroundCompat() {
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                startForeground(ID, foregroundNote(), ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
            } else {
                startForeground(ID, foregroundNote());
            }
            return true;
        } catch (Throwable t) {
            p.put("alerts_fgs_error", String.valueOf(t));
            stopSelf();
            return false;
        }
    }

    static boolean notifAllowed(Context c) {
        if (Build.VERSION.SDK_INT < 33) return true;
        try {
            return c.checkSelfPermission("android.permission.POST_NOTIFICATIONS")
                    == PackageManager.PERMISSION_GRANTED;
        } catch (Throwable t) { return true; }
    }

    /**
     * One real notification. Silent when the parent has not allowed notifications: the system
     * drops it, and the screen says so rather than pretending it arrived.
     *
     * Channels do the work on Android 8+, but minSdk is 21: on 5, 6 and 7 there is no channel,
     * so priority, category and the sound have to be set on the notification itself or an SOS
     * arrives in the shade looking exactly like a chat message. SOS also asks for a full-screen
     * intent; from Android 14 the system may refuse it for an app that is not a dialer or an
     * alarm clock, in which case the notification still arrives as a heads-up.
     */
    private void notify(String channel, int id, String title, String text, String page) {
        try {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            boolean sos = CH_SOS.equals(channel);
            Notification.Builder b = nb(channel)
                    .setSmallIcon(sos ? android.R.drawable.ic_dialog_alert : android.R.drawable.ic_dialog_info)
                    .setContentTitle(title)
                    .setContentText(text)
                    .setStyle(new Notification.BigTextStyle().bigText(text))
                    .setAutoCancel(true)
                    .setContentIntent(open(page))
                    .setVisibility(Notification.VISIBILITY_PUBLIC);
            if (sos) {
                b.setCategory(Notification.CATEGORY_ALARM);
                b.setPriority(Notification.PRIORITY_MAX);
                b.setFullScreenIntent(open(page), true);
                if (Build.VERSION.SDK_INT < 26) {
                    b.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM));
                    b.setDefaults(Notification.DEFAULT_VIBRATE);
                }
            } else {
                b.setCategory("03-chat.html".equals(page)
                        ? Notification.CATEGORY_MESSAGE : Notification.CATEGORY_STATUS);
                b.setPriority(Notification.PRIORITY_HIGH);
                if (Build.VERSION.SDK_INT < 26) b.setDefaults(Notification.DEFAULT_SOUND);
            }
            nm.notify(id, b.build());
        } catch (Throwable t) { }
    }

    /** A stable notification id from a document id. Math.abs(Integer.MIN_VALUE) is still
     *  negative, so the sign bit is cleared instead - two ids can collide, which only means two
     *  notifications share a slot, and never a crash. */
    private static int noteId(String docId, int base) {
        return (docId.hashCode() & 0x7fffffff) % 100000 + base;
    }

    private static String titleFor(String kind) {
        if ("sos".equals(kind)) return "طلب مساعدة من موبايل الطفل";
        if ("checkin".equals(kind)) return "الطفل بيطمنك";
        if ("battery".equals(kind)) return "البطارية بتخلص";
        if ("zone".equals(kind)) return "الطفل دخل أو خرج من منطقة";
        if ("install".equals(kind)) return "تطبيق جديد على موبايل الطفل";
        if ("sim".equals(kind)) return "خط الموبايل اتغير";
        if ("tamper".equals(kind)) return "صلاحية اتقفلت على موبايل الطفل";
        if ("blocked".equals(kind)) return "محاولة فتح تطبيق مقفول";
        if ("applimit".equals(kind)) return "خلص وقت تطبيق";
        if ("extend".equals(kind)) return "طلب وقت زيادة";
        if ("wipe".equals(kind)) return "اتمسحت السجلات";
        if ("keyword".equals(kind)) return "كلمة مهمة في إشعارات الطفل";
        if ("remote".equals(kind)) return "أمر ريموت";
        return "تنبيه من العيلة";
    }

    // ---------- the loop ----------

    private final Runnable loop = new Runnable() {
        @Override public void run() {
            try {
                wakeLock();          // re-arming resets the timeout, so the timer is never frozen
                long now = SystemClock.elapsedRealtime();
                if (!busy && now - lastAlerts >= ALERT_EVERY) {
                    boolean withMessages = now - lastMessages >= MESSAGE_EVERY;
                    lastAlerts = now;
                    if (withMessages) lastMessages = now;
                    poll(withMessages);
                }
            } catch (Throwable t) { }
            if (h != null) h.postDelayed(this, TICK);
        }
    };

    private void poll(final boolean withMessages) {
        busy = true;
        new Thread(new Runnable() {
            @Override public void run() {
                try { doPoll(withMessages); }
                catch (Throwable t) { p.put("alert_last_error", String.valueOf(t)); }
                finally { busy = false; }
            }
        }).start();
    }

    private void doPoll(boolean withMessages) {
        if (Store.fam(p).isEmpty()) return;
        long now = System.currentTimeMillis();

        // First run: start from now. A parent who installs today must not get thirty old alerts
        // ringing at once, and an alert from before the service existed was never promised.
        long aSeen = num("alert_seen_ts");
        if (aSeen <= 0) { p.put("alert_seen_ts", String.valueOf(now)); aSeen = now; }
        long mSeen = num("msg_seen_ts");
        if (mSeen <= 0) { p.put("msg_seen_ts", String.valueOf(now)); mSeen = now; }

        String r = Store.newAlerts(p, Math.max(0, aSeen - OVERLAP));
        if (r.contains("\"ok\":true")) {
            p.put("alert_last_ok", String.valueOf(System.currentTimeMillis()));
            p.put("alert_last_error", "");
            handleAlerts(r, aSeen);
        } else {
            p.put("alert_last_error", "read");
        }

        if (withMessages) {
            String m = Store.newMessages(p, Math.max(0, mSeen - OVERLAP));
            if (m.contains("\"ok\":true")) handleMessages(m, mSeen);
        }
    }

    private void handleAlerts(String json, long seen) {
        try {
            JSONArray items = new JSONObject(json).optJSONArray("items");
            if (items == null) return;
            List<String> ids = idList("alert_ids");
            long newest = seen;
            for (int i = 0; i < items.length(); i++) {
                JSONObject a = items.optJSONObject(i);
                if (a == null) continue;
                String id = a.optString("id", "");
                long ts = a.optLong("ts", 0);
                if (ts > newest) newest = ts;
                if (id.isEmpty() || ids.contains(id)) continue;
                ids.add(id);
                // the parent's own actions are alerts too (audit lines): they are not news here
                if (a.optString("from", "").equals(Store.uid(p))) continue;
                String kind = a.optString("kind", "");
                if ("audit".equals(kind)) continue;
                String text = a.optString("text", "");
                if (text.length() > 400) text = text.substring(0, 400);
                String channel = "sos".equals(kind) ? CH_SOS : CH_ALERT;
                notify(channel, noteId(id, 10), titleFor(kind), text, "04-alerts.html");
            }
            putIds("alert_ids", ids);
            if (newest > seen) p.put("alert_seen_ts", String.valueOf(newest));
        } catch (Throwable t) { p.put("alert_last_error", "parse"); }
    }

    private void handleMessages(String json, long seen) {
        try {
            JSONArray items = new JSONObject(json).optJSONArray("items");
            if (items == null) return;
            List<String> ids = idList("msg_ids");
            long newest = seen;
            for (int i = 0; i < items.length(); i++) {
                JSONObject m = items.optJSONObject(i);
                if (m == null) continue;
                String id = m.optString("id", "");
                long ts = m.optLong("ts", 0);
                if (ts > newest) newest = ts;
                if (id.isEmpty() || ids.contains(id)) continue;
                ids.add(id);
                if (m.optString("sender", "").equals(Store.uid(p))) continue;
                String text = m.optString("text", "");
                if ("voice".equals(m.optString("voice", ""))) {
                    int secs = (int) Math.round(m.optLong("dur", 0) / 1000.0);
                    text = secs > 0 ? ("رسالة صوتية · " + secs + " ثانية") : "رسالة صوتية";
                }
                if (text.length() > 300) text = text.substring(0, 300);
                notify(CH_ALERT, noteId(id, 200000), "رسالة جديدة في العيلة", text, "03-chat.html");
            }
            putIds("msg_ids", ids);
            if (newest > seen) p.put("msg_seen_ts", String.valueOf(newest));
        } catch (Throwable t) { }
    }

    // ---------- small stored bits ----------

    private long num(String key) {
        try { return Long.parseLong(p.get(key, "0")); } catch (Exception e) { return 0; }
    }

    private List<String> idList(String key) {
        List<String> out = new ArrayList<String>();
        try {
            JSONArray a = new JSONArray(p.get(key, "[]"));
            for (int i = 0; i < a.length(); i++) out.add(a.optString(i, ""));
        } catch (Exception e) { }
        return out;
    }

    /** Keeps the last 120 ids: enough to cover the overlap window on a busy family, bounded so the
     *  preference cannot grow for ever. */
    private void putIds(String key, List<String> ids) {
        try {
            JSONArray a = new JSONArray();
            int from = Math.max(0, ids.size() - 120);
            for (int i = from; i < ids.size(); i++) a.put(ids.get(i));
            p.put(key, a.toString());
        } catch (Exception e) { }
    }

    // ---------- staying alive ----------

    private void wakeLock() {
        try {
            if (wl == null) {
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                if (pm == null) return;
                wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "aman:alerts");
                wl.setReferenceCounted(false);
            }
            // re-acquiring resets the timeout, so a held lock never expires under a running loop
            wl.acquire(30L * 60L * 1000L);
        } catch (Throwable t) { }
    }

    private void watchdog() {
        try {
            AlarmManager am = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            Intent i = new Intent(this, AlertsWakeReceiver.class);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
            PendingIntent pi = PendingIntent.getBroadcast(this, 7, i, flags);
            // setAndAllowWhileIdle needs no exact-alarm permission and still fires in Doze
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, System.currentTimeMillis() + WATCHDOG, pi);
        } catch (Throwable t) { }
    }

    @Override public void onDestroy() {
        RUNNING = false;
        if (h != null) h.removeCallbacksAndMessages(null);
        try { if (wl != null && wl.isHeld()) wl.release(); } catch (Throwable t) { }
        wl = null;
        super.onDestroy();
    }

    // ---------- what the screens read ----------

    /** The truth about this phone's background alerts, for the alerts screen to say out loud. */
    static String state(Context c) {
        Prefs p = new Prefs(c);
        try {
            JSONObject o = new JSONObject();
            o.put("ok", true);
            o.put("role", p.role());
            o.put("family", !Store.fam(p).isEmpty());
            o.put("running", RUNNING);
            o.put("wanted", wanted(p));
            o.put("notifPerm", notifAllowed(c));
            o.put("batteryExempt", new DeviceInfo(c).ignoringBatteryOptimizations());
            o.put("lastOk", p.get("alert_last_ok", "0"));
            o.put("error", p.get("alert_last_error", ""));
            o.put("fgsError", p.get("alerts_fgs_error", ""));
            return o.toString();
        } catch (Exception e) { return "{\"ok\":false}"; }
    }

    /** Start it the one way that works on every Android this app supports. */
    static void start(Context c) {
        try {
            Intent i = new Intent(c, AlertsService.class);
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
        } catch (Throwable t) {
            new Prefs(c).put("alerts_fgs_error", String.valueOf(t));
        }
    }

    static void stop(Context c) {
        try { c.stopService(new Intent(c, AlertsService.class)); } catch (Throwable t) { }
    }
}
