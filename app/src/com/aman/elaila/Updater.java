package com.aman.elaila;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;

/**
 * Self-update from the repo's GitHub releases. No store, no manual download:
 * once a day (and on demand) we ask GitHub for the latest release, compare versionCode,
 * refuse anything not signed by this app's own key, download it, and hand it to the installer.
 */
public final class Updater {
    static final String REPO = "yasergmover-sudo/aman-elaila";
    // Not /releases/latest: this repo also publishes the Windows program into the same releases
    // list, and "latest" can be a release that carries no Android build at all. Walk the list and
    // take the newest release that actually has this app's APK in it.
    static final String RELEASES = "https://api.github.com/repos/" + REPO + "/releases?per_page=20";
    static final String CH = "aman_update";
    static final int NID = 1201;
    private static final long DAY = 24L * 3600L * 1000L;

    private Updater() { }

    // ---------- small helpers ----------
    static String flavor(Context c) {
        return c.getPackageName().endsWith(".child") ? "child" : "parent";
    }

    /**
     * True for a phone still running one of the two apps from before 0.6.0. The single app has a
     * different package name, so it cannot install over them: the only route is one uninstall and
     * one install, and the app has to say so instead of quietly reporting "no update".
     */
    static boolean legacySplit(Context c) {
        return !"com.aman.elaila".equals(c.getPackageName());
    }

    static long installedCode(Context c) {
        try {
            PackageInfo pi = c.getPackageManager().getPackageInfo(c.getPackageName(), 0);
            if (Build.VERSION.SDK_INT >= 28) return pi.getLongVersionCode();
            return pi.versionCode;
        } catch (Exception e) { return 0L; }
    }

    static String installedVersion(Context c) {
        try {
            return c.getPackageManager().getPackageInfo(c.getPackageName(), 0).versionName;
        } catch (Exception e) { return "?"; }
    }

    /** "0.4.2" -> [0,4,2]; null when it is not a plain dotted number. */
    static int[] parseVersion(String s) {
        if (s == null) return null;
        String t = s.trim();
        if (t.startsWith("v") || t.startsWith("V")) t = t.substring(1);
        if (!t.matches("\\d+(\\.\\d+){0,3}")) return null;
        String[] parts = t.split("\\.");
        int[] out = new int[parts.length];
        for (int i = 0; i < parts.length; i++) {
            try { out[i] = Integer.parseInt(parts[i]); } catch (Exception e) { return null; }
        }
        return out;
    }

    static boolean isNewer(String remote, String local) {
        int[] r = parseVersion(remote), l = parseVersion(local);
        if (r == null || l == null) return false;
        int n = Math.max(r.length, l.length);
        for (int i = 0; i < n; i++) {
            int a = i < r.length ? r[i] : 0, b = i < l.length ? l[i] : 0;
            if (a != b) return a > b;
        }
        return false;
    }

    static String certDigest(byte[] cert) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        byte[] d = md.digest(cert);
        StringBuilder sb = new StringBuilder();
        for (byte b : d) sb.append(String.format("%02x", b));
        return sb.toString();
    }

    /** SHA-256 of this app's own signing certificate, or "" when it cannot be read. */
    static String ownSigner(Context c) {
        try {
            PackageManager pm = c.getPackageManager();
            PackageInfo pi;
            if (Build.VERSION.SDK_INT >= 28) {
                pi = pm.getPackageInfo(c.getPackageName(), PackageManager.GET_SIGNING_CERTIFICATES);
                if (pi.signingInfo == null) return "";
                Signature[] s = pi.signingInfo.getApkContentsSigners();
                return s.length > 0 ? certDigest(s[0].toByteArray()) : "";
            }
            pi = pm.getPackageInfo(c.getPackageName(), PackageManager.GET_SIGNATURES);
            return pi.signatures != null && pi.signatures.length > 0
                    ? certDigest(pi.signatures[0].toByteArray()) : "";
        } catch (Exception e) { return ""; }
    }

    /** Signer of an APK file on disk, or "" when it cannot be read. */
    static String fileSigner(Context c, String path) {
        try {
            PackageManager pm = c.getPackageManager();
            PackageInfo pi;
            if (Build.VERSION.SDK_INT >= 28) {
                pi = pm.getPackageArchiveInfo(path, PackageManager.GET_SIGNING_CERTIFICATES);
                if (pi == null || pi.signingInfo == null) return "";
                Signature[] s = pi.signingInfo.getApkContentsSigners();
                return s.length > 0 ? certDigest(s[0].toByteArray()) : "";
            }
            pi = pm.getPackageArchiveInfo(path, PackageManager.GET_SIGNATURES);
            return pi != null && pi.signatures != null && pi.signatures.length > 0
                    ? certDigest(pi.signatures[0].toByteArray()) : "";
        } catch (Exception e) { return ""; }
    }

    // ---------- the release lookup ----------
    static class Info {
        String version = "";
        int code = -1;
        String url = "";
        long size = 0;
        String sumsUrl = "";     // the release's SHA256SUMS.txt, published beside the APK
        String apkName = "";
        String notes = "";
        boolean newer;
    }

    /** No APK this app ships is anywhere near this; a bigger download is not our file. */
    static final long MAX_BYTES = 60L * 1024 * 1024;

    static Info check(Context c, Prefs p) {
        Info info = new Info();
        try {
            HttpURLConnection conn = (HttpURLConnection) new URL(RELEASES).openConnection();
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(20000);
            conn.setRequestProperty("Accept", "application/vnd.github+json");
            conn.setRequestProperty("User-Agent", "aman-elaila-updater");
            int code = conn.getResponseCode();
            if (code != 200) { p.put("upd_error", "http " + code); return info; }
            InputStream in = conn.getInputStream();
            StringBuilder sb = new StringBuilder();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) sb.append(new String(buf, 0, n, "UTF-8"));
            in.close();

            JSONArray list = new JSONArray(sb.toString());
            JSONObject o = null;
            String ver = "";
            String url = "";
            long size = 0;
            String sumsUrl = "";
            String apkNameFor = "";
            for (int r = 0; r < list.length(); r++) {
                JSONObject rel = list.getJSONObject(r);
                if (rel.optBoolean("draft") || rel.optBoolean("prerelease")) continue;
                String tag = rel.optString("tag_name", "");
                if (parseVersion(tag) == null) continue;   // "pc-v0.1.0", and anything not a version
                String v = tag.startsWith("v") || tag.startsWith("V") ? tag.substring(1) : tag;

                // One APK ships for every phone since 0.6.0. A device that still runs the old
                // two-app build keeps asking for its own flavour, which no longer exists - it has
                // to uninstall once and install the single app, and pretending otherwise would
                // offer it a download that cannot install over it.
                String[] want = c.getPackageName().endsWith(".child")
                        ? new String[] { "aman-child-" + v + ".apk" }
                        : new String[] { "aman-unified-" + v + ".apk", "aman-parent-" + v + ".apk" };
                JSONArray assets = rel.optJSONArray("assets");
                if (assets == null) continue;
                String sums = "";
                String apkName = "";
                for (int i = 0; i < assets.length(); i++) {
                    JSONObject a = assets.getJSONObject(i);
                    String name = a.optString("name", "");
                    if ("SHA256SUMS.txt".equals(name)) sums = a.optString("browser_download_url", "");
                    if (!url.isEmpty()) continue;
                    for (int w = 0; w < want.length; w++) {
                        if (want[w].equals(name)) {
                            url = a.optString("browser_download_url", "");
                            size = a.optLong("size", 0);
                            apkName = name;
                            break;
                        }
                    }
                }
                if (!url.isEmpty()) { o = rel; ver = v; sumsUrl = sums; apkNameFor = apkName; break; }
            }
            // Nothing in the list carries an Android build. That is a failure to answer, not an
            // answer of "you are up to date", and the screen has to say so.
            if (o == null || !url.startsWith("https://github.com/")) {
                p.put("upd_error", "noRelease");
                return info;
            }

            String body = o.optString("body", "");
            // a release body starts with "versionCode <n> (<version>)", and the older ones wrote it
            // as "(versionCode <n>)"; both carry the number the installer compares
            java.util.regex.Matcher m = java.util.regex.Pattern
                    .compile("versionCode\\s+(\\d+)").matcher(body);
            int remoteCode = m.find() ? Integer.parseInt(m.group(1)) : -1;

            info.version = ver;
            info.code = remoteCode;
            info.url = url;
            info.size = size;
            info.sumsUrl = sumsUrl;
            info.apkName = apkNameFor;
            info.notes = firstLine(body);
            // versionCode is what Android uses; fall back to the dotted version when the release omits it
            info.newer = remoteCode > 0
                    ? remoteCode > installedCode(c)
                    : isNewer(ver, installedVersion(c));
            p.put("upd_last_check", String.valueOf(System.currentTimeMillis()));
            p.put("upd_error", "");
            return info;
        } catch (Exception e) {
            p.put("upd_error", String.valueOf(e.getMessage()));
            return info;
        }
    }

    static String firstLine(String body) {
        if (body == null) return "";
        for (String line : body.split("\n")) {
            String t = line.trim().replaceAll("^[#*\\-\\s]+", "");
            if (!t.isEmpty()) return t.length() > 110 ? t.substring(0, 107) + "..." : t;
        }
        return "";
    }

    // ---------- download ----------
    static File target(Context c) {
        File base = c.getExternalFilesDir(null);
        // storage can be unmounted; fall back to internal storage instead of crashing
        if (base == null) base = c.getFilesDir();
        File dir = new File(base, "updates");
        if (!dir.exists()) dir.mkdirs();
        return new File(dir, "update.apk");
    }

    static String sha256(File f) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            InputStream in = new java.io.FileInputStream(f);
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) > 0) md.update(buf, 0, n);
            in.close();
            StringBuilder sb = new StringBuilder();
            for (byte b : md.digest()) sb.append(String.format("%02x", b));
            return sb.toString();
        } catch (Exception e) { return ""; }
    }

    /** The published SHA256SUMS.txt line for this APK, or "" when it cannot be read. */
    static String publishedSum(String sumsUrl, String apkName) {
        if (sumsUrl == null || sumsUrl.isEmpty() || apkName == null || apkName.isEmpty()) return "";
        try {
            HttpURLConnection conn = (HttpURLConnection) new URL(sumsUrl).openConnection();
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(20000);
            conn.setRequestProperty("User-Agent", "aman-elaila-updater");
            if (conn.getResponseCode() != 200) return "";
            InputStream in = conn.getInputStream();
            StringBuilder sb = new StringBuilder();
            byte[] buf = new byte[4096];
            int n;
            while ((n = in.read(buf)) > 0) {
                sb.append(new String(buf, 0, n, "UTF-8"));
                if (sb.length() > 8192) break;   // a sums file is a few short lines
            }
            in.close();
            for (String line : sb.toString().split("\n")) {
                String t = line.trim();
                if (t.endsWith(apkName)) {
                    String[] parts = t.split("\\s+");
                    if (parts.length > 0 && parts[0].matches("[0-9a-fA-F]{64}")) return parts[0].toLowerCase();
                }
            }
            return "";
        } catch (Exception e) { return ""; }
    }

    static String download(Context c, String url, long expectSize, String sumsUrl, String apkName) {
        File out = target(c);
        try {
            if (out.exists()) out.delete();
            HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(60000);
            conn.setInstanceFollowRedirects(true);
            conn.setRequestProperty("User-Agent", "aman-elaila-updater");
            int code = conn.getResponseCode();
            if (code != 200) return "http " + code;
            long total = conn.getContentLengthLong();
            if (total <= 0) total = expectSize;
            if (total > MAX_BYTES) return "too big";
            InputStream in = conn.getInputStream();
            FileOutputStream fos = new FileOutputStream(out);
            byte[] buf = new byte[16384];
            long done = 0;
            int n;
            while ((n = in.read(buf)) > 0) {
                fos.write(buf, 0, n);
                done += n;
                if (done > MAX_BYTES) {   // the cap is on the bytes, not on what the server claims
                    fos.close(); in.close(); out.delete();
                    return "too big";
                }
                if (total > 0) c.getSharedPreferences("aman", 0).edit()
                        .putInt("upd_progress", (int) (done * 100 / total)).apply();
            }
            fos.close();
            in.close();
            if (expectSize > 0 && out.length() != expectSize) {
                out.delete();
                return "size mismatch";
            }
            // the release publishes the checksum beside the APK; a download that does not match it
            // is not the file that was announced, whatever the server said its size was
            String want = publishedSum(sumsUrl, apkName);
            if (want.isEmpty()) { out.delete(); return "no checksum"; }   // fail closed
            String gotSha = sha256(out);
            if (!want.equals(gotSha)) { out.delete(); return "checksum mismatch"; }
            String own = ownSigner(c);
            String got = fileSigner(c, out.getAbsolutePath());
            if (own.isEmpty() || got.isEmpty() || !own.equals(got)) {
                out.delete();
                return "signer mismatch";
            }
            return "";
        } catch (Exception e) {
            try { out.delete(); } catch (Throwable t) { }
            return String.valueOf(e.getMessage());
        }
    }

    // ---------- install ----------
    static boolean canInstall(Context c) {
        if (Build.VERSION.SDK_INT < 26) return true;
        return c.getPackageManager().canRequestPackageInstalls();
    }

    static void openInstallSettings(Context c) {
        try {
            Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + c.getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            c.startActivity(i);
        } catch (Throwable t) { }
    }

    static String install(Context c) {
        File f = target(c);
        if (!f.exists()) return "no file";
        String own = ownSigner(c), got = fileSigner(c, f.getAbsolutePath());
        if (own.isEmpty() || !own.equals(got)) return "signer mismatch";
        if (!canInstall(c)) { openInstallSettings(c); return "need permission"; }
        try {
            Uri uri = Uri.parse("content://" + c.getPackageName() + ".apk/update.apk");
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(uri, "application/vnd.android.package-archive");
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            c.startActivity(i);
            return "";
        } catch (Throwable t) { return String.valueOf(t.getMessage()); }
    }

    // ---------- the daily check ----------
    static void schedule(Context c) {
        try {
            AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
            Intent i = new Intent(c, UpdateReceiver.class).setAction("com.aman.elaila.CHECK_UPDATE");
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
            PendingIntent pi = PendingIntent.getBroadcast(c, 7, i, flags);
            am.setInexactRepeating(AlarmManager.RTC, System.currentTimeMillis() + DAY, DAY, pi);
        } catch (Throwable t) { }
    }

    static void notifyUpdate(Context c, String version) {
        try {
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            if (Build.VERSION.SDK_INT >= 26) {
                NotificationChannel ch = new NotificationChannel(CH, "تحديث التطبيق", NotificationManager.IMPORTANCE_DEFAULT);
                ch.enableVibration(false);
                ch.setVibrationPattern(new long[]{0});
                nm.createNotificationChannel(ch);
            }
            Intent open = new Intent(c, MainActivity.class);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
            PendingIntent pi = PendingIntent.getActivity(c, 0, open, flags);
            Notification.Builder b = Build.VERSION.SDK_INT >= 26
                    ? new Notification.Builder(c, CH) : new Notification.Builder(c);
            b.setContentTitle("نسخة جديدة من " + ("child".equals(flavor(c)) ? "طيب" : "طمنّي"))
             .setContentText("الإصدار " + version + " جاهز. اضغط للتحديث.")
             .setSmallIcon(android.R.drawable.stat_sys_download_done)
             .setAutoCancel(true)
             .setContentIntent(pi);
            nm.notify(NID, b.build());
        } catch (Throwable t) { }
    }

    /** Runs one updater action for the web UI; always answers JSON. Blocking. */
    static String run(Context c, String action, String argJson) {
        Prefs p = new Prefs(c);
        JSONObject a = new JSONObject();
        try { if (argJson != null && !argJson.isEmpty()) a = new JSONObject(argJson); } catch (Exception e) { }
        try {
            if ("check".equals(action)) {
                Info i = check(c, p);
                JSONObject o = new JSONObject();
                o.put("ok", true);
                o.put("installed", installedVersion(c));
                o.put("code", installedCode(c));
                o.put("latest", i.version);
                o.put("newer", i.newer);
                o.put("notes", i.notes);
                o.put("size", i.size);
                o.put("auto", p.sw("autoupdate", true));
                o.put("lastCheck", p.get("upd_last_check", ""));
                o.put("legacy", legacySplit(c));
                String err = p.get("upd_error", "");
                if (!err.isEmpty()) o.put("error", err);
                return o.toString();
            }
            if ("download".equals(action)) {
                Info i = check(c, p);
                if (!i.newer) return "{\"ok\":false,\"error\":\"noUpdate\"}";
                p.put("upd_progress", "0");
                String err = download(c, i.url, i.size, i.sumsUrl, i.apkName);
                if (!err.isEmpty()) return "{\"ok\":false,\"error\":\"" + err.replace("\"", "") + "\"}";
                p.put("upd_ready", i.version);
                JSONObject o = new JSONObject();
                o.put("ok", true);
                o.put("version", i.version);
                return o.toString();
            }
            if ("install".equals(action)) {
                String err = install(c);
                if (err.isEmpty()) return "{\"ok\":true}";
                return "{\"ok\":false,\"error\":\"" + err.replace("\"", "") + "\"}";
            }
            if ("state".equals(action)) {
                JSONObject o = new JSONObject();
                o.put("ok", true);
                o.put("installed", installedVersion(c));
                o.put("code", installedCode(c));
                o.put("auto", p.sw("autoupdate", true));
                o.put("ready", p.get("upd_ready", ""));
                o.put("progress", p.get("upd_progress", "0"));
                o.put("lastCheck", p.get("upd_last_check", ""));
                return o.toString();
            }
            if ("auto".equals(action)) {
                p.setSw("autoupdate", a.optBoolean("on", true));
                return "{\"ok\":true}";
            }
            return "{\"ok\":false,\"error\":\"unknownAction\"}";
        } catch (Exception e) {
            return "{\"ok\":false,\"error\":\"exception\"}";
        }
    }
}
