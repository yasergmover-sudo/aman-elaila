package com.aman.elaila;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.webkit.JavascriptInterface;

import org.json.JSONObject;

/** The only surface the web UI has on the phone. Every method returns JSON. */
public class Bridge {
    private final MainActivity act;
    private final Prefs p;
    private final DeviceInfo dev;

    public Bridge(MainActivity a) {
        this.act = a;
        this.p = new Prefs(a);
        this.dev = new DeviceInfo(a);
    }

    /** Background work that always reports back: a thread that dies silently leaves the
     *  screen waiting for an answer that never comes. */
    private void bg(final String event, final java.util.concurrent.Callable<String> work) {
        new Thread(new Runnable() {
            @Override public void run() {
                String r;
                try { r = work.call(); }
                catch (Throwable t) { r = "{\"ok\":false,\"error\":\"crash\"}"; }
                act.emit(event, r);
            }
        }).start();
    }

    /** Every control action is written to the family log with who did it. */
    private void audit(final String what) {
        new Thread(new Runnable() {
            @Override public void run() {
                try { Store.sendAlert(new Prefs(act), "audit", p.name() + ": " + what); } catch (Throwable t) { }
            }
        }).start();
    }

    private static String err(String m) {
        try { return new JSONObject().put("ok", false).put("error", m).toString(); }
        catch (Exception e) { return "{\"ok\":false}"; }
    }

    /** Every bridge call the page makes, in order. The device suite reads this so a tap can be
     *  checked against "the call reached Java", not against "a line of text appeared". */
    private static final java.util.List<String> CALLS =
            java.util.Collections.synchronizedList(new java.util.ArrayList<String>());

    private static void note(String name) {
        CALLS.add(name);
        if (CALLS.size() > 400) CALLS.remove(0);
    }

    @JavascriptInterface
    public String calls() {
        synchronized (CALLS) { return new org.json.JSONArray(CALLS).toString(); }
    }

    @JavascriptInterface
    public void clearCalls() { CALLS.clear(); }

    @JavascriptInterface
    public String info() { note("info");
        try {
            JSONObject o = new JSONObject();
            o.put("ok", true);
            o.put("role", p.role());
            o.put("name", p.name());
            o.put("model", dev.model());
            o.put("sdk", dev.sdk());
            o.put("android", Build.VERSION.RELEASE);
            o.put("battery", dev.batteryPct());
            o.put("charging", dev.charging());
            o.put("batterySaver", dev.batterySaverOn());
            o.put("pkg", act.getPackageName());
            o.put("version", act.versionName());
            // whether this phone is actually sharing: the consent flag, the switch, and the
            // Android permission. Without the permission startChildService refuses to run, so a
            // phone that tapped «Don't allow», or booted with consent on and the permission
            // revoked, must not say it is sharing - the same test the service itself applies.
            o.put("tracking", p.trackingConsented() && p.sw("location", true) && act.permGranted("location"));
            return o.toString();
        } catch (Exception e) { return err(e.toString()); }
    }

    @JavascriptInterface
    public String perm(String which) { note("perm");
        try {
            JSONObject o = new JSONObject();
            o.put("ok", true);
            o.put("granted", act.permGranted(which));
            return o.toString();
        } catch (Exception e) { return err(e.toString()); }
    }

    @JavascriptInterface
    public void request(String which) { note("request"); act.requestPerm(which); }

    @JavascriptInterface
    public void openSetting(String which) { note("openSetting"); act.openSystemSetting(which); }

    @JavascriptInterface
    public String switches() { note("switches");
        try {
            JSONObject o = new JSONObject();
            String[] keys = {"location","history","zones","gpsalert","netalert","limit","bedtime",
                             "appblock","notif","gallery","camera","screen","alerts","weekly",
                             "parent2","consent","chat","hide","admin","netpause","installblock","dnsfilter",
                             "consent_notif","consent_gallery","consent_calls","consent_sms","applimits","nsfw",
                             "calls","sms"};   // the switches 05-control.html actually taps
            for (String k : keys) o.put(k, p.sw(k, true));
            o.put("ok", true);
            return o.toString();
        } catch (Exception e) { return err(e.toString()); }
    }

    @JavascriptInterface
    public void setSwitch(String key, boolean v) { note("setSwitch"); p.setSw(key, v); }

    /** True when this phone has switched the app on in Settings > Notification access. */
    @JavascriptInterface
    public String notifAccess() { note("notifAccess");
        try {
            return new JSONObject().put("ok", true).put("granted", NotifWatch.access(act)).toString();
        } catch (Exception e) { return err(e.toString()); }
    }

    /** The child's own yes or no. Turning one on writes it to the consent log and, for notifications,
     *  opens the system screen that has to be switched on for Android to hand us the notifications. */
    @JavascriptInterface
    public void consent(String key, boolean v) { note("consent");
        String k = key == null ? "" : key.replaceAll("[^a-z]", "");
        if (k.isEmpty()) return;
        p.setSw("consent_" + k, v);
        addLog((v ? "consent_" : "revoke_") + k);
        if (v && "notif".equals(k) && !NotifWatch.access(act)) act.openSystemSetting("notif_access");
        // consent has to control the operation, not only record a flag: taking it back stops the
        // thing it was given for
        if ("location".equals(k)) {
            if (v) act.startChildService(); else act.stopChildService();
        }
    }

    /** The child taps «أنا بخير» or «مش بخير»: one alert to the family, with the last fix if we have it. */
    @JavascriptInterface
    public void checkIn(final String kind) { note("checkIn");
        new Thread(new Runnable() {
            @Override public void run() {
                String r;
                String lat = p.get("fix_lat", ""), lon = p.get("fix_lon", "");
                String where = lat.isEmpty() ? "" : " (الموقع: " + lat + ", " + lon + ")";
                if ("sos".equals(kind)) {
                    r = Store.sendAlert(new Prefs(act), "sos", "الطفل داس «مش بخير»" + where);
                    ConsentLog.add(act, "sos");
                } else {
                    r = Store.sendAlert(new Prefs(act), "checkin", "الطفل داس «أنا بخير»" + where);
                    ConsentLog.add(act, "checkin");
                }
                act.emit("net:checkIn", r);
            }
        }).start();
    }

    /** The zones the parent has set, as the phone keeps them. */
    @JavascriptInterface
    public String zones() { note("zones");
        try { return new JSONObject().put("ok", true).put("items", new org.json.JSONArray(p.get("zones_json", "[]"))).toString(); }
        catch (Exception e) { return err(e.toString()); }
    }

    /** Parent action: save a zone around the child's current place, or around a point they gave. */
    @JavascriptInterface
    public void addZone(final String name, final int radius, final String latArg, final String lonArg) { note("addZone");
        new Thread(new Runnable() {
            @Override public void run() {
                String r;
                try {
                    String lat = latArg, lon = lonArg;
                    if (lat == null || lat.isEmpty() || lon == null || lon.isEmpty()) {
                        String fix = Store.childFix(new Prefs(act));
                        int comma = fix.indexOf(',');
                        if (comma < 0) { act.emit("net:addZone", "{\"ok\":false,\"error\":\"noFix\"}"); return; }
                        lat = fix.substring(0, comma);
                        lon = fix.substring(comma + 1);
                    }
                    org.json.JSONArray list = new org.json.JSONArray(p.get("zones_json", "[]"));
                    org.json.JSONObject z = new org.json.JSONObject()
                            .put("name", name == null ? "" : name)
                            .put("lat", Double.parseDouble(lat))
                            .put("lon", Double.parseDouble(lon))
                            .put("r", radius <= 0 ? 300 : radius);
                    org.json.JSONArray out = new org.json.JSONArray();
                    out.put(z);
                    for (int i = 0; i < list.length(); i++) out.put(list.get(i));
                    p.put("zones_json", out.toString());
                    String child = Store.firstChildDevice(new Prefs(act));
                    if (child.isEmpty()) { act.emit("net:addZone", "{\"ok\":false,\"error\":\"noChild\"}"); return; }
                    org.json.JSONObject f = new org.json.JSONObject().put("zoneList", Store.str(out.toString()));
                    r = Store.writeSettings(new Prefs(act), child, f);
                } catch (Exception e) { r = "{\"ok\":false}"; }
                act.emit("net:addZone", r);
            }
        }).start();
    }

    /** Parent action: remove one zone by name. */
    @JavascriptInterface
    public void removeZone(final String name) { note("removeZone");
        new Thread(new Runnable() {
            @Override public void run() {
                String r;
                try {
                    org.json.JSONArray list = new org.json.JSONArray(p.get("zones_json", "[]"));
                    org.json.JSONArray out = new org.json.JSONArray();
                    for (int i = 0; i < list.length(); i++) {
                        org.json.JSONObject z = list.optJSONObject(i);
                        if (z != null && !name.equals(z.optString("name", ""))) out.put(z);
                    }
                    p.put("zones_json", out.toString());
                    String child = Store.firstChildDevice(new Prefs(act));
                    if (child.isEmpty()) { act.emit("net:addZone", "{\"ok\":false,\"error\":\"noChild\"}"); return; }
                    org.json.JSONObject f = new org.json.JSONObject().put("zoneList", Store.str(out.toString()));
                    r = Store.writeSettings(new Prefs(act), child, f);
                } catch (Exception e) { r = "{\"ok\":false}"; }
                act.emit("net:addZone", r);
            }
        }).start();
    }

    /** Parent action: let installs through for an hour (a new app the child needs now). */
    @JavascriptInterface
    public void allowInstalls(final int minutes) { note("allowInstalls");
        if (!parentOnly()) return;
        new Thread(new Runnable() {
            @Override public void run() {
                String child = Store.firstChildDevice(new Prefs(act));
                String r;
                if (child.isEmpty()) r = "{\"ok\":false,\"error\":\"noChild\"}";
                else {
                    try {
                        long until = System.currentTimeMillis() + (minutes <= 0 ? 60 : minutes) * 60000L;
                        org.json.JSONObject f = new org.json.JSONObject().put("allowUntil", Store.num(until));
                        r = Store.writeSettings(new Prefs(act), child, f);
                    } catch (Exception e) { r = "{\"ok\":false}"; }
                }
                act.emit("net:allowInstalls", r);
            }
        }).start();
    }

    /** Parent action: pick the child's launcher name and icon. It travels like any other setting. */
    @JavascriptInterface
    public void setSkin(final String key) { note("setSkin");
        new Thread(new Runnable() {
            @Override public void run() {
                String child = Store.firstChildDevice(new Prefs(act));
                String r;
                if (child.isEmpty()) r = "{\"ok\":false,\"error\":\"noChild\"}";
                else {
                    try {
                        org.json.JSONObject f = new org.json.JSONObject().put("skin", Store.str(key == null ? "shield" : key));
                        r = Store.writeSettings(new Prefs(act), child, f);
                    } catch (Exception e) { r = "{\"ok\":false}"; }
                }
                if (r.contains("\"ok\":true")) new Prefs(act).put("skin", key == null ? "shield" : key);
                act.emit("net:skin", r);
            }
        }).start();
    }

    /** Parent action: say whether a device is a controller or a controlled device. */
    @JavascriptInterface
    public void setDeviceRole(final String deviceId, final String role) { note("setDeviceRole");
        if (!parentOnly()) return;
        new Thread(new Runnable() {
            @Override public void run() {
                String r = Store.setDeviceRole(new Prefs(act), deviceId, role);
                audit("غيّر دور جهاز إلى " + role);
                act.emit("net:setDeviceRole", r);
            }
        }).start();
    }

    /** Parent action: make another family member a controller, or remove that. */
    @JavascriptInterface
    public void setController(final String uid, final boolean on) { note("setController");
        if (!parentOnly()) return;
        new Thread(new Runnable() {
            @Override public void run() {
                String r = Store.setController(new Prefs(act), uid == null ? "" : uid, on);
                audit(on ? "أضاف متحكم" : "شال متحكم");
                act.emit("net:setController", r);
            }
        }).start();
    }

    /** Parent action: how long the child's phone keeps records (7 or 30 days). */
    @JavascriptInterface
    public void setRetention(final int days) { note("setRetention");
        new Thread(new Runnable() {
            @Override public void run() {
                int d = days == 30 ? 30 : 7;
                new Prefs(act).put("retention_days", String.valueOf(d));
                String child = Store.firstChildDevice(new Prefs(act));
                String r;
                if (child.isEmpty()) r = "{\"ok\":false,\"error\":\"noChild\"}";
                else {
                    try {
                        r = Store.writeSettings(new Prefs(act), child,
                                new org.json.JSONObject().put("retentionDays", Store.num(d)));
                    } catch (Exception e) { r = "{\"ok\":false}"; }
                }
                act.emit("net:retention", r);
            }
        }).start();
    }

    /** Parent action: delete every record the child's phone kept. */
    @JavascriptInterface
    public void wipeRecords() { note("wipeRecords");
        audit("مسح السجلات");
        new Thread(new Runnable() {
            @Override public void run() {
                String child = Store.firstChildDevice(new Prefs(act));
                String r;
                if (child.isEmpty()) r = "{\"ok\":false,\"error\":\"noChild\"}";
                else {
                    try {
                        r = Store.writeSettings(new Prefs(act), child,
                                new org.json.JSONObject().put("wipeAt", Store.num(System.currentTimeMillis())));
                    } catch (Exception e) { r = "{\"ok\":false}"; }
                }
                act.emit("net:wipe", r);
            }
        }).start();
    }

    /** Parent action: a message that appears over whatever the child is doing, for a set time. */
    @JavascriptInterface
    public void sendScreenMessage(final String text, final int secs) { note("sendScreenMessage");
        if (!parentOnly()) return;
        new Thread(new Runnable() {
            @Override public void run() {
                String child = Store.firstChildDevice(new Prefs(act));
                String r;
                if (child.isEmpty()) r = "{\"ok\":false,\"error\":\"noChild\"}";
                else {
                    try {
                        org.json.JSONObject f = new org.json.JSONObject()
                                .put("msgText", Store.str(text == null ? "" : text))
                                .put("msgSecs", Store.num(secs <= 0 ? 30 : secs))
                                .put("msgAt", Store.num(System.currentTimeMillis()));
                        r = Store.writeSettings(new Prefs(act), child, f);
                    } catch (Exception e) { r = "{\"ok\":false}"; }
                }
                act.emit("net:screenMsg", r);
            }
        }).start();
    }

    /** Parent action: the remote control — open an app, go home, or lock the screen. */
    @JavascriptInterface
    public void remoteCmd(final String type, final String arg) { note("remoteCmd");
        if (!parentOnly()) return;
        new Thread(new Runnable() {
            @Override public void run() {
                String child = Store.firstChildDevice(new Prefs(act));
                String r;
                if (child.isEmpty()) r = "{\"ok\":false,\"error\":\"noChild\"}";
                else {
                    try {
                        org.json.JSONObject f = new org.json.JSONObject()
                                .put("cmdType", Store.str(type == null ? "" : type))
                                .put("cmdArg", Store.str(arg == null ? "" : arg))
                                .put("cmdAt", Store.num(System.currentTimeMillis()));
                        r = Store.writeSettings(new Prefs(act), child, f);
                    } catch (Exception e) { r = "{\"ok\":false}"; }
                }
                act.emit("net:remoteCmd", r);
            }
        }).start();
    }

    /** Parent action: a name of their own for the child's app (inside the app and in its notification). */
    @JavascriptInterface
    public void setSkinName(final String name) { note("setSkinName");
        new Thread(new Runnable() {
            @Override public void run() {
                String clean = name == null ? "" : name.trim();
                if (clean.length() > 20) clean = clean.substring(0, 20);
                String child = Store.firstChildDevice(new Prefs(act));
                String r;
                if (child.isEmpty()) r = "{\"ok\":false,\"error\":\"noChild\"}";
                else {
                    try {
                        org.json.JSONObject f = new org.json.JSONObject().put("skinName", Store.str(clean));
                        r = Store.writeSettings(new Prefs(act), child, f);
                    } catch (Exception e) { r = "{\"ok\":false}"; }
                }
                if (r.contains("\"ok\":true")) new Prefs(act).put("skin_name", clean);
                act.emit("net:skinName", r);
            }
        }).start();
    }

    /** Parent action: approve extra minutes for today. */
    @JavascriptInterface
    public void grantTime(final int minutes) { note("grantTime");
        if (!parentOnly()) return;
        new Thread(new Runnable() {
            @Override public void run() {
                String child = Store.firstChildDevice(new Prefs(act));
                String r;
                if (child.isEmpty()) r = "{\"ok\":false,\"error\":\"noChild\"}";
                else {
                    try {
                        org.json.JSONObject f = new org.json.JSONObject()
                                .put("grantMin", Store.num(minutes <= 0 ? 15 : minutes))
                                .put("grantAt", Store.num(System.currentTimeMillis()));
                        r = Store.writeSettings(new Prefs(act), child, f);
                    } catch (Exception e) { r = "{\"ok\":false}"; }
                }
                act.emit("net:grant", r);
            }
        }).start();
    }

    /** Parent action: a ping the child's phone answers with a sound and a fresh location. */
    @JavascriptInterface
    public void ping() { note("ping");
        audit("اطمن عليه");
        new Thread(new Runnable() {
            @Override public void run() {
                String child = Store.firstChildDevice(new Prefs(act));
                String r;
                if (child.isEmpty()) r = "{\"ok\":false,\"error\":\"noChild\"}";
                else {
                    try {
                        org.json.JSONObject f = new org.json.JSONObject()
                                .put("pingAt", Store.num(System.currentTimeMillis()));
                        r = Store.writeSettings(new Prefs(act), child, f);
                    } catch (Exception e) { r = "{\"ok\":false}"; }
                }
                act.emit("net:ping", r);
            }
        }).start();
    }

    /** Parent action: ask the child's phone for one photo by id. */
    @JavascriptInterface
    public void requestPhoto(final String id) { note("requestPhoto");
        new Thread(new Runnable() {
            @Override public void run() {
                String child = Store.firstChildDevice(new Prefs(act));
                String r;
                if (child.isEmpty()) r = "{\"ok\":false,\"error\":\"noChild\"}";
                else {
                    try {
                        org.json.JSONObject f = new org.json.JSONObject()
                                .put("galleryReq", Store.str(id == null ? "" : id));
                        r = Store.writeSettings(new Prefs(act), child, f);
                    } catch (Exception e) { r = "{\"ok\":false}"; }
                }
                act.emit("net:photoReq", r);
            }
        }).start();
    }

    /** Child action: refresh the photo list on the family now. */
    @JavascriptInterface
    public void refreshGallery() { note("refreshGallery");
        new Thread(new Runnable() {
            @Override public void run() {
                String r = Store.pushGallery(new Prefs(act), Gallery.list(act).toString());
                act.emit("net:pushGallery", r);
            }
        }).start();
    }

    /** Sends whatever is in the local notification buffer now, instead of waiting for the next push. */
    @JavascriptInterface
    public void pushNotifsNow() { note("pushNotifsNow"); NotifWatch.push(act, p); }

    @JavascriptInterface
    public void setRole(String role) { note("setRole");
        if (!"parent".equals(role) && !"child".equals(role)) return;   // nothing else is a role
        p.setRole(role);
        act.syncBackground();   // a phone that just became a parent starts watching the family
    }

    /** The map's «افتح بياناته»: pick a child now, synchronously, then go to a screen that reads
     *  the selection. Going through net() left the page opening before the choice had landed. */
    @JavascriptInterface
    public String openChild(String uid) { note("openChild");
        p.put("sel_child", uid == null ? "" : uid);
        Store.forgetChild();
        return "ok";
    }

    /** What the alerts screen says about background alerts: running, allowed, exempt. */
    @JavascriptInterface
    public String alertsState() { note("alertsState"); return AlertsService.state(act); }

    /** Parent action: turn the background watch on or off from the alerts screen. The choice is
     *  stored first and then applied, so the next resume cannot quietly undo it. */
    @JavascriptInterface
    public void setAlerts(boolean on) { note("setAlerts");
        p.put("alerts_on", on ? "1" : "0");
        act.syncBackground();
    }

    @JavascriptInterface
    public void setName(String n) { note("setName"); p.setName(n); }

    @JavascriptInterface
    public String lastFix() { note("lastFix");
        try {
            JSONObject o = new JSONObject();
            o.put("ok", true);
            o.put("lat", p.get("fix_lat", ""));
            o.put("lon", p.get("fix_lon", ""));
            o.put("acc", p.get("fix_acc", ""));
            o.put("ts", p.get("fix_ts", ""));
            o.put("seen", p.get("last_seen", ""));
            return o.toString();
        } catch (Exception e) { return err(e.toString()); }
    }

    @JavascriptInterface
    public void startTracking() { note("startTracking"); if (childOnly()) act.startChildService(); }

    @JavascriptInterface
    public void stopTracking() { note("stopTracking"); if (childOnly()) act.stopChildService(); }

    @JavascriptInterface
    public String log() { note("log");
        try {
            JSONObject o = new JSONObject();
            o.put("ok", true);
            o.put("raw", p.get("consent_log", "[]"));
            return o.toString();
        } catch (Exception e) { return err(e.toString()); }
    }

    @JavascriptInterface
    public void addLog(String what) { note("addLog");
        String cur = p.get("consent_log", "");
        String line = "{\"t\":" + System.currentTimeMillis() + ",\"what\":\"" +
                what.replace("\"", "") + "\"}";
        p.put("consent_log", cur.isEmpty() ? "[" + line + "]" : cur.substring(0, cur.length() - 1) + "," + line + "]");
    }


    /**
     * The bridge answers whoever reaches it, so the device's own role decides what is allowed -
     * not the page that called. A child device cannot drive another device, and a parent device
     * does not track itself.
     */
    private boolean parentOnly() { return "parent".equals(p.role()); }

    private boolean childOnly() { return "child".equals(p.role()); }

    /** Backend actions only a parent device may start: the ones that drive another phone.
     *  A child still writes its own join request and its own messages, so "join" and "send" are
     *  not in this list - gating them left the child's wizard on "بنبعت الطلب..." forever. */
    private static boolean parentAction(String action) {
        return "create".equals(action)
                || "alert".equals(action) || "pushSwitches".equals(action)
                || "setMemberRole".equals(action) || "approveMember".equals(action)
                || "removeMember".equals(action)
                || "setController".equals(action) || "setDeviceRole".equals(action)
                || "appLimits".equals(action) || "pushGallery".equals(action)
                || "pushNotifs".equals(action) || "pushPhoto".equals(action);
    }

    /** Runs a backend action off the UI thread and answers the page with amanEvent("net:<action>", json). */
    @JavascriptInterface
    public void net(final String action, final String arg) { note("net:" + action);
        if (action == null || action.isEmpty()) return;
        if (parentAction(action) && !parentOnly()) return;   // a child device does not drive the family
        final String a = (arg == null || arg.isEmpty()) ? "{}" : arg;
        new Thread(new Runnable() {
            @Override public void run() {
                String r = Store.run(act, action, a);
                act.emit("net:" + action, r);
            }
        }).start();
    }

    /**
     * The family code is a pairing secret, so it comes from SecureRandom and not from the page.
     * Unambiguous alphabet; the length is the caller's, kept between 6 and 12.
     */
    /** The parent's «غيّر الكود»: a new code, a fresh 30 days, the same family. */
    @JavascriptInterface
    public String rotateCode() { note("rotateCode");
        if (!parentOnly()) return err("parentOnly");
        String code = randomCode(8);
        return Store.rotateCode(p, code);
    }

    @JavascriptInterface
    public String randomCode(int length) { note("randomCode");
        final String alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        int n = length < 6 ? 6 : (length > 12 ? 12 : length);
        java.security.SecureRandom rnd = new java.security.SecureRandom();
        StringBuilder sb = new StringBuilder(n);
        for (int i = 0; i < n; i++) sb.append(alphabet.charAt(rnd.nextInt(alphabet.length())));
        return sb.toString();
    }

    /** Local-only snapshot: uid, family, code, device id. No network. */
    @JavascriptInterface
    public String state() { note("state"); return Store.run(act, "state", "{}"); }


    @JavascriptInterface
    public String protection() { note("protection"); return Protection.state(act).toString(); }

    @JavascriptInterface
    public void setHidden(boolean hidden) { note("setHidden");
        Protection.setHidden(act, hidden);
        addLog(hidden ? "hidden" : "unhidden");
    }

    @JavascriptInterface
    public void askAdmin() { note("askAdmin");
        // startActivity from the bridge thread throws, same as every other system screen
        act.openSystemSetting("admin");
        addLog("admin");
    }

    /** Parent action: ask the child's phone to lock itself now. */
    @JavascriptInterface
    public void remoteLock() { note("remoteLock");
        if (!parentOnly()) return;
        audit("قفل الموبايل");
        new Thread(new Runnable() {
            @Override public void run() {
                String child = Store.firstChildDevice(new Prefs(act));
                String r;
                if (child.isEmpty()) r = "{\"ok\":false,\"error\":\"noChild\"}";
                else {
                    try {
                        org.json.JSONObject f = new org.json.JSONObject()
                                .put("lockAt", Store.num(System.currentTimeMillis()));
                        r = Store.writeSettings(new Prefs(act), child, f);
                    } catch (Exception e) { r = "{\"ok\":false}"; }
                }
                act.emit("net:remoteLock", r);
            }
        }).start();
    }

    /** Writes the parent's switches to the child's settings doc on the server. */
    @JavascriptInterface
    public void settingsPush(final String childUid) { note("settingsPush");
        new Thread(new Runnable() {
            @Override public void run() {
                String r = Store.pushSwitches(new Prefs(act), childUid == null ? "" : childUid);
                act.emit("net:pushSwitches", r);
            }
        }).start();
    }

    /** The daily limit this phone holds, and whether the two time switches are on. */
    @JavascriptInterface
    public String limitsLocal() { note("limitsLocal");
        try {
            int min = 120;
            try { min = Integer.parseInt(p.get("limit_min", "120").trim()); } catch (Exception e) { }
            return new JSONObject().put("ok", true)
                    .put("limitMin", min)
                    .put("on", p.sw("limit", false))
                    .put("appLimitsOn", p.sw("applimits", false))
                    .toString();
        } catch (Exception e) { return err(e.toString()); }
    }

    /** Sets the device-wide daily limit in minutes; the screen pushes it to the child. */
    @JavascriptInterface
    public void setLimitMin(int min) { note("setLimitMin");
        if (min < 15) min = 15;
        if (min > 600) min = 600;
        p.put("limit_min", String.valueOf(min));
    }

    /** The family code and family id, for the parent's own eyes. */
    @JavascriptInterface
    public String familyInfo() { note("familyInfo");
        try {
            String code = p.get("code", "");
            String fam = p.get("fam", "");
            return new JSONObject().put("ok", true)
                    .put("code", "child".equals(p.role()) ? "" : code)
                    .put("fam", fam)
                    .put("role", p.role())
                    .toString();
        } catch (Exception e) { return err(e.toString()); }
    }

    /** The whole device, checked here and now: what works, what needs a switch. */
    @JavascriptInterface
    public String selfCheck() { note("selfCheck"); return SelfCheck.run(act, p); }

    /** Image screening: is it on, is the model here, how much of it downloaded. */
    @JavascriptInterface
    public String nsfwState() { note("nsfwState"); return Nsfw.state(act, p); }

    /** Parent action: fetch the model once, off the UI thread. */
    @JavascriptInterface
    public void nsfwDownload() { note("nsfwDownload");
        bg("net:nsfwDownload", new java.util.concurrent.Callable<String>() {
            @Override public String call() { return Nsfw.download(act, new Prefs(act)); }
        });
    }

    /** Parent action: look at the newest pictures now. */
    @JavascriptInterface
    public void nsfwScan() { note("nsfwScan");
        bg("net:nsfwScan", new java.util.concurrent.Callable<String>() {
            @Override public String call() { return Nsfw.scan(act, new Prefs(act)); }
        });
    }

    @JavascriptInterface
    public void nsfwSetThreshold(int pct) { note("nsfwSetThreshold");
        if (pct < 50) pct = 50;
        if (pct > 95) pct = 95;
        p.put("nsfw_th", String.valueOf(pct));
    }

    /** Today's usage on this phone (the child's own numbers). */
    @JavascriptInterface
    public String usageToday() { note("usageToday"); return UsageWatch.summary(act).toString(); }

    /** Updater actions: check, download, install, state, auto. Answers amanEvent("net:update:<action>", json). */
    @JavascriptInterface
    public void update(final String action, final String arg) { note("update");
        final String a = (arg == null || arg.isEmpty()) ? "{}" : arg;
        new Thread(new Runnable() {
            @Override public void run() {
                String r = Updater.run(act, action, a);
                act.emit("net:update:" + action, r);
            }
        }).start();
    }

    /** Marks the child's first-run explanation as seen. */
    @JavascriptInterface
    public void introSeen() { note("introSeen"); p.put("intro_seen", "1"); }

    /** First-run wizard finished on this phone. */
    @JavascriptInterface
    public void wizardDone() { note("wizardDone"); p.put("wizard_done", "1"); }

    @JavascriptInterface
    public boolean wizardSeen() { note("wizardSeen"); return "1".equals(p.get("wizard_done", "")); }

    @JavascriptInterface
    public String go(String page) { note("go");
        try {
        if ("child".equals(p.role())) {
            if (page == null || page.isEmpty()) { act.loadPage(null); return "ok"; }
            // one allowlist, shared with the page loader: two lists is how the child's own wizard
            // got redirected to the child home while MainActivity already allowed it
            if (!MainActivity.childPageAllowed(page)) {
                act.loadPage("10-child-home.html");
                return "ok";
            }
        }
        act.loadPage(page);
        return "ok";
        } catch (Throwable t) {
            android.util.Log.e("AmanBridge", "go(" + page + ") failed", t);
            return "ERR " + t;
        }
    }
}
