package com.aman.elaila;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;

/**
 * Foreground service on the child's phone: keeps a location fix and a heartbeat while the app
 * is in the background. The notification is permanent on purpose - the child can always see
 * that location sharing is running.
 */
public class ChildService extends Service implements LocationListener {
    public static final String CH = "aman_tracking";
    public static final int ID = 1101;
    private LocationManager lm;
    private Handler h;
    private Prefs p;

    @Override public IBinder onBind(Intent i) { return null; }

    @Override public void onCreate() {
        try { Protection.ensureSkin(this); } catch (Throwable t) { }
        super.onCreate();
        p = new Prefs(this);
        // a service that is already running when consent is gone has no business running
        if (!p.trackingConsented()) { stopSelf(); return; }
        h = new Handler(Looper.getMainLooper());
        channel();
        if (!startForegroundCompat()) return;   // nothing below may run in a service that is stopping
        lm = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        startUpdates();
        h.postDelayed(tick, 30000);
        h.postDelayed(watch, 4000);
        h.postDelayed(sync, 15000);
    }

    private void channel() {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        NotificationChannel c = new NotificationChannel(CH, "تطبيق الأمان", NotificationManager.IMPORTANCE_LOW);
        c.setDescription("بيوريك إن تطبيق الأمان شغال.");
        c.setShowBadge(false);
        c.enableVibration(false);
        c.setVibrationPattern(new long[]{0});
        nm.createNotificationChannel(c);
    }

    private Notification build() {
        Intent open = new Intent(this, MainActivity.class);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, flags);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(this, CH)
                : new Notification.Builder(this);
        String shown = p == null ? "" : p.get("skin_name", "");
        b.setContentTitle(shown.isEmpty() ? "تطبيق الأمان" : shown)
         .setContentText("شغال في الخلفية")
         .setSmallIcon(android.R.drawable.ic_menu_mylocation)
         .setOngoing(true)
         .setContentIntent(pi);
        return b.build();
    }

    /** A notification builder that works from Android 5 to 14. */
    private Notification.Builder nb() {
        return Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(this, CH)
                : new Notification.Builder(this);
    }

    private boolean startForegroundCompat() {
        Notification n = build();
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
            } else {
                startForeground(ID, n);
            }
            return true;
        } catch (Throwable t) {
            p.put("fgs_error", String.valueOf(t));
            stopSelf();
            return false;
        }
    }

    private void startUpdates() {
        try {
            Location last = null;
            if (lm.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, 20000, 10, this, Looper.getMainLooper());
                last = lm.getLastKnownLocation(LocationManager.GPS_PROVIDER);
            }
            if (lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                lm.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 30000, 20, this, Looper.getMainLooper());
                if (last == null) last = lm.getLastKnownLocation(LocationManager.NETWORK_PROVIDER);
            }
            if (last != null) save(last);
        } catch (SecurityException e) {
            p.put("loc_error", "no permission");
        } catch (Throwable t) {
            p.put("loc_error", String.valueOf(t));   // no provider on this phone, or the OEM said no
        }
    }

    private void save(final Location l) {
        // no consent, no location work at all: not the local save, not the zone check, not the
        // trail. Stopping only the upload left the phone still tracking itself.
        if (!p.trackingConsented()) return;
        p.put("fix_lat", String.valueOf(l.getLatitude()));
        p.put("fix_lon", String.valueOf(l.getLongitude()));
        p.put("fix_acc", String.valueOf(l.hasAccuracy() ? l.getAccuracy() : -1f));
        p.put("fix_ts", String.valueOf(l.getTime()));
        p.put("fix_src", l.getProvider() == null ? "" : l.getProvider());
        final double zlat = l.getLatitude(), zlon = l.getLongitude();
        new Thread(new Runnable() {
            @Override public void run() {
                try { Zones.check(ChildService.this, p, zlat, zlon); } catch (Throwable t) { }
            }
        }).start();
        try { addTrail(l); } catch (Throwable t) { }
        // hand the fix to the family, while the family is known (consent was checked at the top)
        if (Store.fam(p).isEmpty()) return;
        final double lat = l.getLatitude(), lon = l.getLongitude();
        final double acc = l.hasAccuracy() ? l.getAccuracy() : 0d;
        new Thread(new Runnable() {
            @Override public void run() {
                try {
                    Store.pushFix(p, lat, lon, acc, new DeviceInfo(ChildService.this).batteryPct(), Build.MODEL);
                } catch (Throwable t) { p.put("push_error", String.valueOf(t)); }
            }
        }).start();
    }

    /** One point every five minutes is enough for «كان فين»، and keeps the document small. */
    private void addTrail(Location l) {
        if (!p.sw("history", true)) return;
        try {
            org.json.JSONArray old = new org.json.JSONArray(p.get("trail", "[]"));
            long lastTs = 0;
            if (old.length() > 0) lastTs = old.optJSONObject(0) == null ? 0 : old.optJSONObject(0).optLong("ts", 0);
            if (l.getTime() - lastTs < 5 * 60000L) return;
            org.json.JSONArray out = new org.json.JSONArray();
            org.json.JSONObject o = new org.json.JSONObject()
                    .put("lat", l.getLatitude()).put("lon", l.getLongitude()).put("ts", l.getTime());
            out.put(o);
            for (int i = 0; i < old.length() && i < 199; i++) out.put(old.get(i));
            p.put("trail", out.toString());
        } catch (Throwable t) { }
    }

    /** Today's minutes per day for the last week, kept on the phone. */
    private void rollWeek() {
        try {
            java.text.SimpleDateFormat f = new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US);
            String today = f.format(new java.util.Date());
            org.json.JSONObject week = new org.json.JSONObject(p.get("week", "{}"));
            week.put(today, UsageWatch.minutesToday(this));
            p.put("week", week.toString());
        } catch (Throwable t) { }
    }

    private final Runnable tick = new Runnable() {
        @Override public void run() {
            try {
                p.put("last_seen", String.valueOf(System.currentTimeMillis()));
            } catch (Throwable t) {
                // a failed write must not stop the clock: the next tick tries again
            } finally {
                if (h != null) h.postDelayed(this, 30000);
            }
        }
    };

    /** Every few seconds: is the app on screen one the parent blocked, or is it past bedtime? */
    private final Runnable watch = new Runnable() {
        @Override public void run() {
            try {
                if (new DeviceInfo(ChildService.this).hasUsageAccess()) {
                    String fg = UsageWatch.foreground(ChildService.this);
                    long now = System.currentTimeMillis();
                    long last = 0;
                    try { last = Long.parseLong(p.get("block_shown", "0")); } catch (Exception e) { }
                    if (UsageWatch.blockedNow(p, fg) && now - last > 15000L) {
                        Intent i = new Intent(ChildService.this, BlockActivity.class);
                        i.putExtra("app", fg);
                        i.putExtra("reason", "app");
                        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(i);
                        long lastBlockAlert = 0;
                        try { lastBlockAlert = Long.parseLong(p.get("block_alert_ts", "0")); } catch (Exception e) { }
                        if (now - lastBlockAlert > 600000L) {
                            p.put("block_alert_ts", String.valueOf(now));
                            final String blockedApp = fg;
                            new Thread(new Runnable() {
                                @Override public void run() {
                                    try { Store.sendAlert(p, "blocked", "محاولة فتح تطبيق مقفول: " + blockedApp); } catch (Throwable t) { }
                                }
                            }).start();
                        }
                    } else if (UsageWatch.appLimitHit(ChildService.this, p, fg) && now - last > 15000L) {
                        final String cappedApp = fg;
                        final String cappedName = UsageWatch.labelOf(ChildService.this, fg);
                        Intent i = new Intent(ChildService.this, BlockActivity.class);
                        i.putExtra("app", cappedName);
                        i.putExtra("reason", "applimit");
                        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(i);
                        // one word to the parent per app per day, and a line in the child's own log
                        java.text.SimpleDateFormat df = new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US);
                        String dayKey = "applimit_alert_" + cappedApp + "_" + df.format(new java.util.Date());
                        if (!"1".equals(p.get(dayKey, ""))) {
                            p.put(dayKey, "1");
                            ConsentLog.add(ChildService.this, "limit_app:" + cappedName);
                            new Thread(new Runnable() {
                                @Override public void run() {
                                    try {
                                        Store.sendAlert(p, "applimit", "خلص وقت " + cappedName + " النهاردة");
                                    } catch (Throwable t) { }
                                }
                            }).start();
                        }
                    } else if (UsageWatch.limitReached(ChildService.this, p) && now - last > 60000L) {
                        Intent i = new Intent(ChildService.this, BlockActivity.class);
                        i.putExtra("reason", "limit");
                        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(i);
                    }
                }
            } catch (Throwable t) { }
            if (h != null) h.postDelayed(this, 3000);
        }
    };

    /** Every few minutes: pull the parent's switches, and send today's usage up. */
    private final Runnable sync = new Runnable() {
        @Override public void run() {
            new Thread(new Runnable() {
                @Override public void run() {
                    try {
                        if (!Store.fam(p).isEmpty() && !"1".equals(p.get("pending", ""))) {
                            boolean notifWas = p.sw("notif", false);
                            boolean galWas = p.sw("gallery", false);
                            Store.pullSettings(p);
                            if (notifWas != p.sw("notif", false)) {
                                ConsentLog.add(ChildService.this, p.sw("notif", false) ? "parent_notif_on" : "parent_notif_off");
                            }
                            if (galWas != p.sw("gallery", false)) {
                                ConsentLog.add(ChildService.this, p.sw("gallery", false) ? "parent_gallery_on" : "parent_gallery_off");
                            }
                            long allowUntil = 0;
                            try { allowUntil = Long.parseLong(p.get("allow_until", "0")); } catch (Exception e) { }
                            boolean wantBlock = p.sw("installblock", false)
                                    && System.currentTimeMillis() > allowUntil;
                            if (Protection.isOwner(ChildService.this)
                                    && wantBlock != Protection.installBlocked(ChildService.this)) {
                                Protection.setInstallBlocked(ChildService.this, wantBlock);
                                ConsentLog.add(ChildService.this, wantBlock ? "install_block_on" : "install_block_off");
                            }
                            boolean wantPause = p.sw("netpause", false);
                            if (wantPause && !NetBlock.isRunning(ChildService.this)) {
                                if (android.net.VpnService.prepare(ChildService.this) == null) {
                                    NetBlock.start(ChildService.this);
                                    ConsentLog.add(ChildService.this, "net_pause_on");
                                } else {
                                    Store.sendAlert(p, "tamper", "طلب قطع النت مستني موافقة الطفل على شاشة الـ VPN مرة واحدة.");
                                }
                            } else if (!wantPause && NetBlock.isRunning(ChildService.this)) {
                                NetBlock.stop(ChildService.this);
                                ConsentLog.add(ChildService.this, "net_pause_off");
                            }
                            boolean wantFilter = p.sw("dnsfilter", false) && !wantPause;
                            if (wantFilter && !DnsFilter.isRunning(ChildService.this)) {
                                if (android.net.VpnService.prepare(ChildService.this) == null) {
                                    DnsFilter.start(ChildService.this);
                                    ConsentLog.add(ChildService.this, "dns_filter_on");
                                }
                            } else if (!wantFilter && DnsFilter.isRunning(ChildService.this)) {
                                DnsFilter.stop(ChildService.this);
                                ConsentLog.add(ChildService.this, "dns_filter_off");
                            }
                            String wantSkin = p.get("skin", "shield");
                            if (!wantSkin.equals(p.get("skin_applied", ""))) {
                                Protection.setSkin(ChildService.this, wantSkin);
                                p.put("skin_applied", wantSkin);
                                ConsentLog.add(ChildService.this, "skin_" + wantSkin);
                            }
                            long msgAt = 0, msgSeen = 0, cmdAt = 0, cmdSeen = 0;
                            try { msgAt = Long.parseLong(p.get("msg_at", "0")); } catch (Exception e) { }
                            try { msgSeen = Long.parseLong(p.get("msg_seen", "0")); } catch (Exception e) { }
                            try { cmdAt = Long.parseLong(p.get("cmd_at", "0")); } catch (Exception e) { }
                            try { cmdSeen = Long.parseLong(p.get("cmd_seen", "0")); } catch (Exception e) { }
                            if (msgAt > msgSeen) {
                                p.put("msg_seen", String.valueOf(msgAt));
                                int secs = 30;
                                try { secs = Integer.parseInt(p.get("msg_secs", "30")); } catch (Exception e) { }
                                showOverlay(p.get("msg_text", ""), secs);
                                ConsentLog.add(ChildService.this, "overlay_message");
                            }
                            if (cmdAt > cmdSeen) {
                                p.put("cmd_seen", String.valueOf(cmdAt));
                                final String ct = p.get("cmd_type", ""), ca = p.get("cmd_arg", "");
                                new Thread(new Runnable() {
                                    @Override public void run() {
                                        String res = AmanA11y.run(ChildService.this, ct, ca);
                                        try { Store.sendAlert(p, "remote", "أمر من الريموت: " + ct + " — " + res); } catch (Throwable t) { }
                                        ConsentLog.add(ChildService.this, "remote_" + ct);
                                    }
                                }).start();
                            }
                            Protection.applyRemoteLock(ChildService.this, p);
                            Protection.applyWallpaper(ChildService.this, p);
                            if (p.sw("hide", false) != Protection.isHidden(ChildService.this)) {
                                Protection.setHidden(ChildService.this, p.sw("hide", false));
                            }
                            Store.pushUsage(p, UsageWatch.summary(ChildService.this));
                            // image screening, at most every half hour, and only when it is on
                            if (Nsfw.active(ChildService.this, p)) {
                                long lastScan = 0;
                                try { lastScan = Long.parseLong(p.get("nsfw_scan_at", "0")); } catch (Exception e) { }
                                if (System.currentTimeMillis() - lastScan > 30L * 60 * 1000) {
                                    Nsfw.scan(ChildService.this, p);
                                }
                            }
                            rollWeek();
                            Store.pushHistory(p, p.get("trail", "[]"), p.get("week", "{}"));
                            tamperCheck();
                            checkInstalls();
                            checkBattery();
                            checkSim();
                            pruneOld();
                            checkWipe();
                            pushComms();
                            if (Gallery.allowed(ChildService.this)) {
                                String req = p.get("gallery_req", "");
                                if (!req.isEmpty() && !req.equals(p.get("photo_sent", ""))) {
                                    String b64 = Gallery.photo(ChildService.this, req);
                                    if (!b64.isEmpty()) {
                                        Store.pushPhoto(p, req, b64);
                                        p.put("photo_sent", req);
                                    }
                                }
                                long lastList = 0;
                                try { lastList = Long.parseLong(p.get("gallery_list_ts", "0")); } catch (Exception e) { }
                                if (System.currentTimeMillis() - lastList > 600000L) {
                                    String list = Gallery.list(ChildService.this).toString();
                                    p.put("gallery_buf", list);
                                    Store.pushGallery(p, list);
                                    p.put("gallery_list_ts", String.valueOf(System.currentTimeMillis()));
                                }
                            }
                        }
                    } catch (Throwable t) { }
                }
            }).start();
            if (h != null) h.postDelayed(this, 300000);
        }
    };

    /** A message from the parent that sits over whatever the child is doing, then goes away by itself. */
    private void showOverlay(final String text, final int secs) {
        try {
            if (text == null || text.trim().isEmpty()) return;
            final android.view.WindowManager wm =
                    (android.view.WindowManager) getSystemService(Context.WINDOW_SERVICE);
            if (wm == null) return;
            if (Build.VERSION.SDK_INT >= 23 && !android.provider.Settings.canDrawOverlays(this)) {
                // without the overlay permission, the message still reaches the child as a notification
                Notification n = nb()
                        .setSmallIcon(android.R.drawable.ic_dialog_email)
                        .setContentTitle("رسالة من الشخص المسؤول")
                        .setContentText(text)
                        .setAutoCancel(true).build();
                NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm != null) nm.notify(7200, n);
                return;
            }
            final android.widget.LinearLayout box = new android.widget.LinearLayout(this);
            box.setOrientation(android.widget.LinearLayout.VERTICAL);
            box.setBackgroundColor(0xF20B1412);
            int pad = (int) (getResources().getDisplayMetrics().density * 18);
            box.setPadding(pad, pad, pad, pad);

            android.widget.TextView tv = new android.widget.TextView(this);
            tv.setText(text);
            tv.setTextSize(17);
            tv.setTextColor(0xFFEAF6F2);
            tv.setGravity(android.view.Gravity.CENTER);

            android.widget.Button ok = new android.widget.Button(this);
            ok.setText("تم");
            ok.setAllCaps(false);

            box.addView(tv);
            box.addView(ok);

            int type = Build.VERSION.SDK_INT >= 26
                    ? android.view.WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                    : android.view.WindowManager.LayoutParams.TYPE_SYSTEM_ALERT;
            final android.view.WindowManager.LayoutParams lp = new android.view.WindowManager.LayoutParams(
                    android.view.WindowManager.LayoutParams.MATCH_PARENT,
                    android.view.WindowManager.LayoutParams.WRAP_CONTENT,
                    type,
                    android.view.WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
                    android.graphics.PixelFormat.TRANSLUCENT);
            lp.gravity = android.view.Gravity.CENTER;
            wm.addView(box, lp);

            final Runnable close = new Runnable() {
                @Override public void run() {
                    try { wm.removeView(box); } catch (Throwable t) { }
                }
            };
            ok.setOnClickListener(new android.view.View.OnClickListener() {
                @Override public void onClick(android.view.View v) { close.run(); }
            });
            if (h != null) {
                h.postDelayed(close, Math.max(5, secs) * 1000L);
            }
        } catch (Throwable t) { }
    }

    /** A parent ping rings out loud for a few seconds, so it is noticed even in a bag. */
    /** One ping at a time: a second one stops the first instead of talking over it. */
    private android.media.Ringtone ringing;
    private final Runnable stopRing = new Runnable() {
        @Override public void run() { stopRinging(); }
    };

    private void stopRinging() {
        try { if (ringing != null) { ringing.stop(); } } catch (Throwable t) { }
        ringing = null;
    }

    private void ring() {
        stopRinging();   // a ping that arrives while the last one is still sounding takes over
        try {
            android.media.Ringtone r = android.media.RingtoneManager.getRingtone(
                    this, android.media.RingtoneManager.getDefaultUri(android.media.RingtoneManager.TYPE_ALARM));
            if (r == null) r = android.media.RingtoneManager.getRingtone(this,
                    android.media.RingtoneManager.getDefaultUri(android.media.RingtoneManager.TYPE_NOTIFICATION));
            if (r != null) {
                if (Build.VERSION.SDK_INT >= 28) r.setLooping(false);
                ringing = r;
                r.play();
                // a ringtone that loops on an old phone would never stop on its own
                if (h != null) {
                    h.removeCallbacks(stopRing);
                    h.postDelayed(stopRing, 8000);
                }
            }
            // no vibration anywhere in this app - the sound alone is the alert
        } catch (Throwable t) { }
    }

    /** Calls and messages, only while both yeses hold, and the read itself is logged. */
    private void pushComms() {
        try {
            long last = 0;
            try { last = Long.parseLong(p.get("comms_ts", "0")); } catch (Exception e) { }
            if (System.currentTimeMillis() - last < 300000L) return;
            boolean callsOn = Comms.callsAllowed(this), smsOn = Comms.smsAllowed(this);
            if (!callsOn && !smsOn) return;
            String calls = callsOn ? Comms.calls(this, 30).toString() : "[]";
            String sms = smsOn ? Comms.sms(this, 30).toString() : "[]";
            Store.pushComms(p, calls, sms);
            p.put("comms_ts", String.valueOf(System.currentTimeMillis()));
            if (callsOn) ConsentLog.add(this, "read_calls");
            if (smsOn) ConsentLog.add(this, "read_sms");
        } catch (Throwable t) { }
    }

    /** Keeps the phone tidy: anything older than the parent's retention window goes. */
    private void pruneOld() {
        try {
            int days = 7;
            try { days = Integer.parseInt(p.get("retention_days", "7")); } catch (Exception e) { }
            long cut = System.currentTimeMillis() - days * 86400000L;

            org.json.JSONArray trail = new org.json.JSONArray(p.get("trail", "[]"));
            org.json.JSONArray keep = new org.json.JSONArray();
            for (int i = 0; i < trail.length(); i++) {
                org.json.JSONObject o = trail.optJSONObject(i);
                if (o != null && o.optLong("ts", 0) >= cut) keep.put(o);
            }
            p.put("trail", keep.toString());

            org.json.JSONArray log = new org.json.JSONArray(p.get("consent_log", "[]"));
            org.json.JSONArray keepLog = new org.json.JSONArray();
            for (int i = 0; i < log.length(); i++) {
                org.json.JSONObject o = log.optJSONObject(i);
                if (o != null && o.optLong("t", 0) >= cut) keepLog.put(o);
            }
            p.put("consent_log", keepLog.toString());

            org.json.JSONArray notes = new org.json.JSONArray(p.get("notif_buf", "[]"));
            org.json.JSONArray keepNotes = new org.json.JSONArray();
            for (int i = 0; i < notes.length(); i++) {
                org.json.JSONObject o = notes.optJSONObject(i);
                if (o != null && o.optLong("ts", 0) >= cut) keepNotes.put(o);
            }
            p.put("notif_buf", keepNotes.toString());

            org.json.JSONArray gal = new org.json.JSONArray(p.get("gallery_buf", "[]"));
            org.json.JSONArray keepGal = new org.json.JSONArray();
            for (int i = 0; i < gal.length(); i++) {
                org.json.JSONObject o = gal.optJSONObject(i);
                if (o != null && o.optLong("ts", 0) >= cut) keepGal.put(o);
            }
            p.put("gallery_buf", keepGal.toString());
        } catch (Throwable t) { }
    }

    /** «امسح كل السجلات» from the parent app: everything the phone kept goes, and it says so in the log. */
    private void checkWipe() {
        try {
            long wipeAt = 0, wiped = 0;
            try { wipeAt = Long.parseLong(p.get("wipe_at", "0")); } catch (Exception e) { }
            try { wiped = Long.parseLong(p.get("wiped_at", "0")); } catch (Exception e) { }
            if (wipeAt <= wiped) return;
            p.put("wiped_at", String.valueOf(wipeAt));
            p.put("trail", "[]");
            p.put("notif_buf", "[]");
            p.put("gallery_buf", "[]");
            p.put("photo", "");
            p.put("photo_sent", "");
            p.put("consent_log", "[]");
            ConsentLog.add(this, "records_wiped");
            Store.pushHistory(p, "[]", p.get("week", "{}"));
            Store.pushNotifs(p, "[]");
            Store.pushGallery(p, "[]");
            Store.sendAlert(p, "wipe", "اتمسحت السجلات على موبايل الطفل بطلب من ولي الأمر");
        } catch (Throwable t) { }
    }

    /** One alert the first time the battery drops below 15% in a day. */
    private void checkBattery() {
        try {
            int pct = new DeviceInfo(this).batteryPct();
            if (pct < 0 || pct > 15) return;
            java.text.SimpleDateFormat f = new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US);
            String today = f.format(new java.util.Date());
            if (today.equals(p.get("batt_alert_day", ""))) return;
            p.put("batt_alert_day", today);
            Store.sendAlert(p, "battery", "بطارية موبايل الطفل " + pct + "%");
        } catch (Throwable t) { }
    }

    /** A different SIM than the one the phone started with is worth one alert. */
    private void checkSim() {
        try {
            android.telephony.TelephonyManager tm =
                    (android.telephony.TelephonyManager) getSystemService(Context.TELEPHONY_SERVICE);
            if (tm == null) return;
            String op = tm.getSimOperatorName() == null ? "" : tm.getSimOperatorName().trim();
            if (op.isEmpty()) return;
            String known = p.get("sim_op", "");
            if (known.isEmpty()) { p.put("sim_op", op); return; }
            if (!known.equals(op)) {
                p.put("sim_op", op);
                Store.sendAlert(p, "sim", "خط الموبايل اتغير: كان " + known + " وبقى " + op);
                ConsentLog.add(this, "sim_changed");
            }
        } catch (Throwable t) { }
    }

    /** A new app on the child's phone is worth one alert, and never more than one per app. */
    private void checkInstalls() {
        try {
            java.util.Set<String> seen = new java.util.HashSet<>();
            String old = p.get("pkgs", "");
            if (!old.isEmpty()) for (String x : old.split(",")) seen.add(x);
            boolean firstRun = old.isEmpty();
            StringBuilder now = new StringBuilder();
            android.content.pm.PackageManager pm = getPackageManager();
            java.util.List<android.content.pm.ApplicationInfo> apps =
                    pm.getInstalledApplications(android.content.pm.PackageManager.GET_META_DATA);
            for (android.content.pm.ApplicationInfo ai : apps) {
                String pkgName = ai.packageName;
                if (pkgName == null || pkgName.equals(getPackageName())) continue;
                if (now.length() > 0) now.append(",");
                now.append(pkgName);
                if (firstRun || seen.contains(pkgName)) continue;
                if ((ai.flags & android.content.pm.ApplicationInfo.FLAG_SYSTEM) != 0) continue;
                String label;
                try { label = pm.getApplicationLabel(ai).toString(); } catch (Throwable t) { label = pkgName; }
                Store.sendAlert(p, "install", "تطبيق جديد على موبايل الطفل: " + label);
            }
            p.put("pkgs", now.toString());
        } catch (Throwable t) { }
    }

    /** Answers a parent ping with a sound and a fresh fix, and warns the parent about anything switched off. */
    private void tamperCheck() {
        try {
            long now = System.currentTimeMillis();
            long ping = 0;
            try { ping = Long.parseLong(p.get("ping_at", "0")); } catch (Exception e) { }
            long seen = 0;
            try { seen = Long.parseLong(p.get("ping_seen", "0")); } catch (Exception e) { }
            if (ping > seen) {
                p.put("ping_seen", String.valueOf(ping));
                Notification n = nb()
                        .setSmallIcon(android.R.drawable.ic_dialog_info)
                        .setContentTitle("رسالة من الشخص المسؤول")
                        .setContentText("افتح التطبيق واضغط «أنا بخير».")
                        .setAutoCancel(true).build();
                NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm != null) nm.notify(7001, n);
                ring();
                Location fx = lastFix();
                if (fx != null) save(fx);
            }

            long lastAlert = 0;
            try { lastAlert = Long.parseLong(p.get("tamper_ts", "0")); } catch (Exception e) { }
            if (now - lastAlert < 3600000L) return;
            String warn = "";
            if (p.sw("location", true)) {
                long fixTs = 0;
                try { fixTs = Long.parseLong(p.get("fix_ts", "0")); } catch (Exception e) { }
                if (fixTs > 0 && now - fixTs > 30 * 60000L) warn = "مشاركة الموقع واقفة من أكتر من نص ساعة.";
            }
            if (warn.isEmpty() && p.sw("consent_notif", false) && p.sw("notif", false) && !NotifWatch.access(this)) {
                warn = "صلاحية قراءة الإشعارات اتقفلت من إعدادات الموبايل.";
            }
            if (warn.isEmpty() && p.sw("admin", false) && !Protection.isAdmin(this)) {
                warn = "مدير الجهاز اتقفل، يعني الحماية من الحذف بقت أضعف.";
            }
            if (!warn.isEmpty()) {
                p.put("tamper_ts", String.valueOf(now));
                Store.sendAlert(p, "tamper", warn);
            }
        } catch (Throwable t) { }
    }

    private Location lastFix() {
        try {
            LocationManager lm2 = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
            if (lm2 == null) return null;
            Location a = lm2.getLastKnownLocation(LocationManager.GPS_PROVIDER);
            Location b = lm2.getLastKnownLocation(LocationManager.NETWORK_PROVIDER);
            if (a == null) return b;
            if (b == null) return a;
            return a.getTime() > b.getTime() ? a : b;
        } catch (Throwable t) { return null; }
    }

    @Override public void onLocationChanged(Location l) { save(l); }
    @Override public void onStatusChanged(String s, int i, Bundle b) { }
    @Override public void onProviderEnabled(String s) { }
    @Override public void onProviderDisabled(String s) { p.put("loc_provider_off", s); }

    @Override public void onDestroy() {
        stopRinging();
        if (h != null) h.removeCallbacks(stopRing);
        try { if (lm != null) lm.removeUpdates(this); } catch (Throwable t) { }
        if (h != null) { h.removeCallbacks(tick); h.removeCallbacks(watch); h.removeCallbacks(sync); }
        super.onDestroy();
    }
}
