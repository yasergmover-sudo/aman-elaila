package com.aman.elaila;

import android.Manifest;
import android.app.Activity;
import android.app.admin.DevicePolicyManager;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONObject;

/** One activity, one WebView: the approved screens are the app's UI. */
public class MainActivity extends Activity {
    private WebView web;
    private Prefs p;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        p = new Prefs(this);
        web = new WebView(this);
        web.setBackgroundColor(0xFF080C0B);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100);
        if (Build.VERSION.SDK_INT >= 21) s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        web.setWebViewClient(new WebViewClient());
        web.addJavascriptInterface(new Bridge(this), "Aman");
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        setContentView(web);
        try { if (p.get("device_kind", "").isEmpty()) p.put("device_kind", new DeviceInfo(this).kind()); } catch (Throwable t) { }
        loadPage(null);
        Updater.schedule(this);
    }

    /** The only pages a child phone may open. Everything else is a parent screen. */
    private static boolean childPageAllowed(String page) {
        if (page == null) return false;
        return page.equals("10-child-home.html") || page.equals("11-consent.html")
                || page.equals("13-setup.html") || page.equals("14-family.html")
                || page.equals("15-child-intro.html") || page.equals("03-chat.html");
    }

    /** Loads the role's home, or the role picker when no role is stored yet. */
    public void loadPage(String page) {
        String url;
        if (page != null && !page.isEmpty()) {
            if ("child".equals(p.role()) && !childPageAllowed(page)) {
                url = "file:///android_asset/www/10-child-home.html";
            } else {
                url = "file:///android_asset/www/" + page;
            }
        } else {
            String role = p.role();
            if (role.isEmpty()) url = "file:///android_asset/www/00-role.html";
            else if ("child".equals(role)) {
                url = "1".equals(p.get("intro_seen", ""))
                        ? "file:///android_asset/www/10-child-home.html"
                        : "file:///android_asset/www/15-child-intro.html";
            }
            else url = "file:///android_asset/www/01-home.html";
        }
        web.loadUrl(url);
    }

    /** Hands an event to the page from any thread. */
    public void emit(final String ev, final String json) {
        runOnUiThread(new Runnable() {
            @Override public void run() {
                String js = "window.amanEvent && window.amanEvent(" + JSONObject.quote(ev)
                        + "," + JSONObject.quote(json) + ")";
                try { web.evaluateJavascript(js, null); } catch (Throwable t) { }
            }
        });
    }

    public String versionName() {
        try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; }
        catch (Throwable t) { return "?"; }
    }

    // ---- permissions ----
    private static String manifestPerm(String which) {
        switch (which) {
            case "location": return Manifest.permission.ACCESS_FINE_LOCATION;
            case "background_location": return Build.VERSION.SDK_INT >= 29
                    ? Manifest.permission.ACCESS_BACKGROUND_LOCATION : Manifest.permission.ACCESS_FINE_LOCATION;
            case "camera": return Manifest.permission.CAMERA;
            case "mic": return Manifest.permission.RECORD_AUDIO;
            case "notifications": return Build.VERSION.SDK_INT >= 33
                    ? "android.permission.POST_NOTIFICATIONS" : Manifest.permission.ACCESS_FINE_LOCATION;
            case "calls": return Manifest.permission.READ_CALL_LOG;
            case "sms": return Manifest.permission.READ_SMS;
            case "phone": return Manifest.permission.READ_PHONE_STATE;
            case "storage": return Build.VERSION.SDK_INT >= 33
                    ? "android.permission.READ_MEDIA_IMAGES" : Manifest.permission.READ_EXTERNAL_STORAGE;
            default: return null;
        }
    }

    public boolean permGranted(String which) {
        if ("a11y".equals(which)) return AmanA11y.connected();
        if ("usage".equals(which)) return new DeviceInfo(this).hasUsageAccess();
        if ("notif_access".equals(which)) return new DeviceInfo(this).hasNotificationAccess();
        if ("overlay".equals(which)) return new DeviceInfo(this).canDrawOverlays();
        if ("admin".equals(which)) {
            DevicePolicyManager dpm = (DevicePolicyManager) getSystemService(DEVICE_POLICY_SERVICE);
            return dpm != null && dpm.isAdminActive(new ComponentName(this, AdminReceiver.class));
        }
        if ("battery".equals(which)) return new DeviceInfo(this).ignoringBatteryOptimizations();
        String mp = manifestPerm(which);
        if (mp == null) return false;
        return checkSelfPermission(mp) == PackageManager.PERMISSION_GRANTED;
    }

    public void requestPerm(String which) {
        if ("usage".equals(which)) { openSystemSetting("usage"); return; }
        if ("notif_access".equals(which)) { openSystemSetting("notif_access"); return; }
        if ("overlay".equals(which)) { openSystemSetting("overlay"); return; }
        if ("admin".equals(which)) { openSystemSetting("admin"); return; }
        if ("battery".equals(which)) { openSystemSetting("battery"); return; }
        String mp = manifestPerm(which);
        if (mp == null) return;
        if (checkSelfPermission(mp) == PackageManager.PERMISSION_GRANTED) return;
        requestPermissions(new String[]{mp}, 41);
    }

    public void openSystemSetting(String which) {
        try {
            switch (which) {
                case "usage":
                    startActivity(new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS,
                            Uri.parse("package:" + getPackageName())));
                    break;
                case "a11y":
                    startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS));
                    break;
                case "notif_access":
                    startActivity(new Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS"));
                    break;
                case "overlay":
                    startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                            Uri.parse("package:" + getPackageName())));
                    break;
                case "admin":
                    startActivity(new Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN)
                            .putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN,
                                    new ComponentName(this, AdminReceiver.class))
                            .putExtra(DevicePolicyManager.EXTRA_ADD_EXPLANATION,
                                    "عشان التطبيق مايتشالش من الجهاز"));
                    break;
                case "battery":
                    startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                            Uri.parse("package:" + getPackageName())));
                    break;
                case "app":
                    startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                            Uri.parse("package:" + getPackageName())));
                    break;
                default:
                    break;
            }
        } catch (Throwable t) {
            Toast.makeText(this, "الإعداد ده مش متاح على الجهاز", Toast.LENGTH_SHORT).show();
        }
    }

    @Override public void onRequestPermissionsResult(int code, String[] perms, int[] res) {
        super.onRequestPermissionsResult(code, perms, res);
        if (permGranted("location") && "child".equals(p.role()) && p.sw("location", true)) {
            startChildService();
        }
        // repaint the screen in place: reloading threw away whatever step the user was on
        emit("perm:changed", "{}");
    }

    /** Asks for the one runtime permission the app itself needs to be visible. */
    public void askNotifications() {
        try {
            if (Build.VERSION.SDK_INT >= 33) requestPerm("notifications");
        } catch (Throwable t) { }
    }

    /** Starts tracking only when location is already granted; a foreground service cannot start without it. */
    public void startChildService() {
        if (!permGranted("location")) { requestPerm("location"); return; }
        Intent s = new Intent(this, ChildService.class);
        try {
            if (Build.VERSION.SDK_INT >= 26) startForegroundService(s); else startService(s);
        } catch (Throwable t) {
            Toast.makeText(this, "مش قادر يبدأ التتبع دلوقتي", Toast.LENGTH_SHORT).show();
        }
    }

    public void stopChildService() { stopService(new Intent(this, ChildService.class)); }

    @Override public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack(); else super.onBackPressed();
    }
}
