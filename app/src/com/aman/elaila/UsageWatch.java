package com.aman.elaila;

import android.app.usage.UsageEvents;
import android.app.usage.UsageStats;
import android.app.usage.UsageStatsManager;
import android.content.Context;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Calendar;
import java.util.HashMap;
import java.util.Map;

/** Reads what is on screen and how long each app has been used today. Needs usage access. */
public final class UsageWatch {
    private UsageWatch() { }

    static boolean hasAccess(Context c) { return new DeviceInfo(c).hasUsageAccess(); }

    static long startOfDay() {
        Calendar cal = Calendar.getInstance();
        cal.set(Calendar.HOUR_OF_DAY, 0);
        cal.set(Calendar.MINUTE, 0);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        return cal.getTimeInMillis();
    }

    /** The package on screen right now, or "" when it cannot be told. */
    static String foreground(Context c) {
        try {
            UsageStatsManager usm = (UsageStatsManager) c.getSystemService(Context.USAGE_STATS_SERVICE);
            long now = System.currentTimeMillis();
            UsageEvents ev = usm.queryEvents(now - 60_000L, now);
            UsageEvents.Event e = new UsageEvents.Event();
            String last = "";
            while (ev.hasNextEvent()) {
                ev.getNextEvent(e);
                int t = e.getEventType();
                if (t == UsageEvents.Event.MOVE_TO_FOREGROUND || t == UsageEvents.Event.ACTIVITY_RESUMED) {
                    last = e.getPackageName();
                }
            }
            return last == null ? "" : last;
        } catch (Throwable t) { return ""; }
    }

    /** Milliseconds used today, per package. */
    static Map<String, Long> todayPerApp(Context c) {
        Map<String, Long> out = new HashMap<>();
        try {
            UsageStatsManager usm = (UsageStatsManager) c.getSystemService(Context.USAGE_STATS_SERVICE);
            long start = startOfDay(), now = System.currentTimeMillis();
            java.util.List<UsageStats> list = usm.queryUsageStats(UsageStatsManager.INTERVAL_DAILY, start, now);
            if (list == null) return out;
            for (UsageStats s : list) {
                long ms = s.getTotalTimeInForeground();
                if (ms > 0) out.put(s.getPackageName(), ms);
            }
        } catch (Throwable t) { }
        return out;
    }

    /** Total minutes today, and the five apps that took the most. */
    static JSONObject summary(Context c) {
        JSONObject o = new JSONObject();
        try {
            Map<String, Long> m = todayPerApp(c);
            Map<String, Integer> opens = opensToday(c);
            long total = 0;
            java.util.List<Map.Entry<String, Long>> list = new java.util.ArrayList<>(m.entrySet());
            java.util.Collections.sort(list, new java.util.Comparator<Map.Entry<String, Long>>() {
                @Override public int compare(Map.Entry<String, Long> a, Map.Entry<String, Long> b) {
                    return Long.compare(b.getValue(), a.getValue());
                }
            });
            StringBuilder top = new StringBuilder();
            for (int i = 0; i < list.size() && i < 5; i++) {
                if (i > 0) top.append(", ");
                top.append(list.get(i).getKey()).append("=").append(list.get(i).getValue() / 60000L).append("m");
            }
            for (Map.Entry<String, Long> e : m.entrySet()) total += e.getValue();
            org.json.JSONArray apps = new org.json.JSONArray();
            android.content.pm.PackageManager pm = c.getPackageManager();
            for (int i = 0; i < list.size() && i < 12; i++) {
                String pkg = list.get(i).getKey();
                long mins = list.get(i).getValue() / 60000L;
                if (mins <= 0) continue;
                String label;
                try { label = pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString(); }
                catch (Throwable t) { label = pkg; }
                JSONObject a = new JSONObject();
                a.put("name", label);
                a.put("pkg", pkg);
                Integer oc = opens.get(pkg);
                a.put("opens", oc == null ? 0 : oc.intValue());
                a.put("minutes", mins);
                apps.put(a);
            }
            o.put("apps", apps);
            o.put("installed", installed(c));
            o.put("dataApps", dataPerApp(c));
            o.put("usageAccess", hasAccess(c));
            o.put("dataMb", dataTodayMb(c, new Prefs(c)));
            o.put("totalMinutes", total / 60000L);
            o.put("top", top.toString());
            o.put("ok", true);
        } catch (Throwable t) {
            try { o.put("ok", false); } catch (Exception e) { }
        }
        return o;
    }

    /** Minutes of real use today across the apps, for the parent's daily limit. */
    static long minutesToday(Context c) {
        try {
            JSONObject o = summary(c);
            return o.optLong("totalMinutes", 0);
        } catch (Throwable t) { return 0; }
    }

    /** True when the parent's daily limit is switched on and today has used it up. */
    static boolean limitReached(Context c, Prefs p) {
        if (!p.sw("limit", false)) return false;
        int cap = intOf(p.get("limit_min", "120"), 120);
        long granted = 0;
        try { granted = Long.parseLong(p.get("grant_at", "0")); } catch (Exception e) { }
        if (granted > 0 && sameDay(granted, System.currentTimeMillis())) {
            cap += intOf(p.get("grant_min", "0"), 0);
        }
        return minutesToday(c) >= cap;
    }

    private static boolean sameDay(long a, long b) {
        Calendar ca = Calendar.getInstance(), cb = Calendar.getInstance();
        ca.setTimeInMillis(a);
        cb.setTimeInMillis(b);
        return ca.get(Calendar.YEAR) == cb.get(Calendar.YEAR)
                && ca.get(Calendar.DAY_OF_YEAR) == cb.get(Calendar.DAY_OF_YEAR);
    }

    /** True when this package should be blocked right now, by list or by the allowed-hours window. */
    static boolean blockedNow(Prefs p, String pkg) {
        if (pkg == null || pkg.isEmpty()) return false;
        if (pkg.equals(p.get("pkg", ""))) return false;
        if (pkg.startsWith("com.android.systemui") || pkg.equals("com.android.settings")) return false;
        String blocked = p.get("block_list", "");
        if (!blocked.isEmpty()) {
            for (String b : blocked.split(",")) {
                if (b.trim().equals(pkg)) return true;
            }
        }
        if (p.sw("school", false) && isSchoolTime(p)) {
            String allow = p.get("allow_list", "");
            if (!allow.isEmpty()) {
                for (String a : allow.split(",")) if (a.trim().equals(pkg)) return false;
            }
            return true;
        }
        if (p.sw("bedtime", false)) {
            int startH = intOf(p.get("win_start", "22"), 22);
            int endH = intOf(p.get("win_end", "7"), 7);
            int h = Calendar.getInstance().get(Calendar.HOUR_OF_DAY);
            boolean inside = startH <= endH ? (h >= startH && h < endH) : (h >= startH || h < endH);
            if (inside) {
                String allow = p.get("allow_list", "");
                if (allow.isEmpty()) return true;
                for (String a : allow.split(",")) if (a.trim().equals(pkg)) return false;
                return true;
            }
        }
        return false;
    }

    /** School hours on the days the parent picked: 0 = Sunday … 6 = Saturday. */
    static boolean isSchoolTime(Prefs p) {
        try {
            Calendar cal = Calendar.getInstance();
            String days = p.get("school_days", "0,1,2,3,4");
            String today = String.valueOf(cal.get(Calendar.DAY_OF_WEEK) - 1);
            boolean onDay = false;
            for (String d : days.split(",")) if (d.trim().equals(today)) onDay = true;
            if (!onDay) return false;
            int startH = intOf(p.get("school_start", "8"), 8);
            int endH = intOf(p.get("school_end", "14"), 14);
            int h = cal.get(Calendar.HOUR_OF_DAY);
            return startH <= endH ? (h >= startH && h < endH) : (h >= startH || h < endH);
        } catch (Throwable t) { return false; }
    }

    /** Today's mobile-data use in megabytes, measured as a delta since the first check of the day. */
    static long dataTodayMb(Context c, Prefs p) {
        try {
            long now = android.net.TrafficStats.getTotalRxBytes() + android.net.TrafficStats.getTotalTxBytes();
            if (now <= 0) return 0;
            java.text.SimpleDateFormat f = new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US);
            String today = f.format(new java.util.Date());
            long base;
            if (!today.equals(p.get("data_day", ""))) {
                p.put("data_day", today);
                p.put("data_base", String.valueOf(now));
                base = now;
            } else {
                try { base = Long.parseLong(p.get("data_base", String.valueOf(now))); } catch (Exception e) { base = now; }
            }
            long delta = Math.max(0, now - base);
            return delta / (1024L * 1024L);
        } catch (Throwable t) { return 0; }
    }

    /** How many times each app was opened today. One pass over the day's events. */
    static Map<String, Integer> opensToday(Context c) {
        Map<String, Integer> out = new HashMap<>();
        try {
            UsageStatsManager usm = (UsageStatsManager) c.getSystemService(Context.USAGE_STATS_SERVICE);
            long start = startOfDay(), now = System.currentTimeMillis();
            UsageEvents ev = usm.queryEvents(start, now);
            if (ev == null) return out;
            UsageEvents.Event e = new UsageEvents.Event();
            while (ev.hasNextEvent()) {
                ev.getNextEvent(e);
                int t = e.getEventType();
                if (t != UsageEvents.Event.MOVE_TO_FOREGROUND && t != UsageEvents.Event.ACTIVITY_RESUMED) continue;
                String pkg = e.getPackageName();
                if (pkg == null) continue;
                Integer n = out.get(pkg);
                out.put(pkg, n == null ? 1 : n + 1);
            }
        } catch (Throwable t) { }
        return out;
    }

    /** The apps this phone can open, so the parent can set a limit before the app is ever used. */
    static JSONArray installed(Context c) {
        JSONArray out = new JSONArray();
        try {
            android.content.pm.PackageManager pm = c.getPackageManager();
            android.content.Intent i = new android.content.Intent(android.content.Intent.ACTION_MAIN)
                    .addCategory(android.content.Intent.CATEGORY_LAUNCHER);
            java.util.List<android.content.pm.ResolveInfo> list = pm.queryIntentActivities(i, 0);
            java.util.HashSet<String> seen = new java.util.HashSet<>();
            for (android.content.pm.ResolveInfo ri : list) {
                if (ri == null || ri.activityInfo == null) continue;
                String pkg = ri.activityInfo.packageName;
                if (pkg == null || pkg.isEmpty()) continue;
                if (pkg.equals(c.getPackageName())) continue;
                if (pkg.equals("com.android.settings")) continue;
                if (!seen.add(pkg)) continue;
                JSONObject o = new JSONObject();
                o.put("pkg", pkg);
                try { o.put("name", String.valueOf(ri.loadLabel(pm))); } catch (Throwable t) { o.put("name", pkg); }
                out.put(o);
            }
        } catch (Throwable t) { }
        return out;
    }

    /** Mobile data used today, per app, from the system's own counters. Needs usage access. */
    static JSONArray dataPerApp(Context c) {
        JSONArray out = new JSONArray();
        try {
            android.app.usage.NetworkStatsManager nsm =
                    (android.app.usage.NetworkStatsManager) c.getSystemService(Context.NETWORK_STATS_SERVICE);
            if (nsm == null) return out;
            android.telephony.TelephonyManager tm =
                    (android.telephony.TelephonyManager) c.getSystemService(Context.TELEPHONY_SERVICE);
            String sub = tm == null ? null : tm.getSubscriberId();
            long start = startOfDay(), now = System.currentTimeMillis();
            android.app.usage.NetworkStats stats =
                    nsm.querySummary(android.net.ConnectivityManager.TYPE_MOBILE, sub, start, now);
            if (stats == null) return out;
            android.content.pm.PackageManager pm = c.getPackageManager();
            android.app.usage.NetworkStats.Bucket b = new android.app.usage.NetworkStats.Bucket();
            while (stats.hasNextBucket()) {
                stats.getNextBucket(b);
                long bytes = b.getRxBytes() + b.getTxBytes();
                int uid = b.getUid();
                if (bytes <= 0 || uid < 0) continue;
                String[] pkgs;
                try { pkgs = pm.getPackagesForUid(uid); } catch (Throwable t) { pkgs = null; }
                if (pkgs == null || pkgs.length == 0) continue;
                JSONObject o = new JSONObject();
                o.put("pkg", pkgs[0]);
                try { o.put("name", String.valueOf(pm.getApplicationLabel(pm.getApplicationInfo(pkgs[0], 0)))); }
                catch (Throwable t) { o.put("name", pkgs[0]); }
                o.put("mb", Math.round(bytes / 1048576.0));
                out.put(o);
            }
        } catch (Throwable t) { }
        return out;
    }

    /** Minutes of use today for one package. */
    static long minutesFor(Context c, String pkg) {
        if (pkg == null || pkg.isEmpty()) return 0;
        Long v = todayPerApp(c).get(pkg);
        return v == null ? 0L : v / 60000L;
    }

    /** The parent's per-app caps, as {"package": minutes}. */
    static JSONObject caps(Prefs p) {
        try { return new JSONObject(p.get("app_limits", "{}")); }
        catch (Throwable t) { return new JSONObject(); }
    }

    /** The cap in minutes the parent set for this app, or 0 when there is none. */
    static int capFor(Prefs p, String pkg) {
        if (pkg == null || pkg.isEmpty()) return 0;
        try { return caps(p).optInt(pkg, 0); } catch (Throwable t) { return 0; }
    }

    /** True when this app has used up its own daily cap today. */
    static boolean appLimitHit(Context c, Prefs p, String pkg) {
        if (!p.sw("applimits", false)) return false;
        if (pkg == null || pkg.isEmpty()) return false;
        if (pkg.equals(p.get("pkg", ""))) return false;
        if (pkg.startsWith("com.android.systemui") || pkg.equals("com.android.settings")) return false;
        int cap = capFor(p, pkg);
        if (cap <= 0) return false;
        return minutesFor(c, pkg) >= cap;
    }

    /** The app's own name for the cover screen, falling back to the package. */
    static String labelOf(Context c, String pkg) {
        try {
            android.content.pm.PackageManager pm = c.getPackageManager();
            return pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString();
        } catch (Throwable t) { return pkg == null ? "" : pkg; }
    }

    static int intOf(String s, int def) {
        try { return Integer.parseInt(s.trim()); } catch (Exception e) { return def; }
    }
}
