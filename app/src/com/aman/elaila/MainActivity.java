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
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebResourceRequest;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONObject;

/** One activity, one WebView: the approved screens are the app's UI. */
public class MainActivity extends Activity {
    /** The page a notification asked for. Read once when the activity is created or re-used. */
    public static final String EXTRA_PAGE = "aman_page";
    private WebView web;
    private Prefs p;
    /** Set in onDestroy. A background call that lands afterwards must do nothing at all. */
    private volatile boolean dead;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        p = new Prefs(this);
        try {
            web = new WebView(this);
        } catch (Throwable t) {
            // no WebView at all (very old or stripped ROM): say so instead of a white screen
            showPlain("مش قادر يفتح الواجهة",
                    "الجهاز ده مفيهوش WebView شغال. من الإعدادات نزّل Android System WebView أو Chrome وافتح التطبيق تاني.");
            return;
        }
        web.setBackgroundColor(0xFF080C0B);
        if (BuildFlags.TEST) WebView.setWebContentsDebuggingEnabled(true);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        // the pages live in assets, which stays readable regardless of this; file: and content:
        // access would only widen what a page that is not ours could reach
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100);
        if (Build.VERSION.SDK_INT >= 21) s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, String url) {
                return navigation(url);
            }

            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return navigation(r == null || r.getUrl() == null ? null : r.getUrl().toString());
            }

            /** Belt and braces: if a page that is not ours starts loading anyway, stop it. */
            @Override public void onPageStarted(WebView v, String url, android.graphics.Bitmap icon) {
                if (!assetUrl(url) && !"about:blank".equals(url)) { try { v.stopLoading(); } catch (Throwable t) { } }
            }

            @Override public void onReceivedError(WebView v, int code, String desc, String failingUrl) {
                if (failingUrl != null && failingUrl.startsWith("file://")) {
                    showPlain("الواجهة مش بترضى تفتح",
                            "في مشكلة في عرض الشاشة على الجهاز ده. جرّب تقفل التطبيق وتفتحه تاني، ولو فضلت، حدّث Android System WebView من المتجر.");
                }
            }
        });
        // The chat records a voice note inside the page, and a page in this app is never allowed
        // to take anything from the device on its own. The only resource ever granted is the
        // microphone, and only once Android's own RECORD_AUDIO permission is on; anything else a
        // page asks for is denied. When the Android permission is missing the request is denied
        // and the system dialog is raised, so the next press works.
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(final PermissionRequest req) {
                onUi(new Runnable() {
                    @Override public void run() {
                        boolean mic = false;
                        try {
                            for (String res : req.getResources()) {
                                if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)) mic = true;
                            }
                        } catch (Throwable t) { }
                        if (!mic) { try { req.deny(); } catch (Throwable t) { } return; }
                        if (permGranted("mic")) {
                            try { req.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE}); }
                            catch (Throwable t) { try { req.deny(); } catch (Throwable t2) { } }
                        } else {
                            try { req.deny(); } catch (Throwable t) { }
                            requestPermUi("mic");
                        }
                    }
                });
            }
        });
        web.addJavascriptInterface(new Bridge(this), "Aman");
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        setContentView(web);
        try { if (p.get("device_kind", "").isEmpty()) p.put("device_kind", new DeviceInfo(this).kind()); } catch (Throwable t) { }
        // a notification tapped while the app was closed starts here: open the page it asked for,
        // not the default one. A cold start used to ignore the extra and always land on home.
        loadPage(intentPage(getIntent()));
        Updater.schedule(this);
        syncBackground();
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        // a notification tapped while the app is already open: singleTask keeps this activity,
        // so the page it asked for has to be loaded here or the tap does nothing at all
        setIntent(intent);
        handleIntentPage(intent);
    }

    @Override protected void onResume() {
        super.onResume();
        // a role or a family can change while the app is open; the watch follows it
        syncBackground();
    }

    private static String intentPage(Intent intent) {
        try {
            String page = intent == null ? null : intent.getStringExtra(EXTRA_PAGE);
            return page != null && !page.isEmpty() ? page : null;
        } catch (Throwable t) { return null; }
    }

    private void handleIntentPage(Intent intent) {
        String page = intentPage(intent);
        if (page != null) loadPage(page);
    }

    /** Keeps the background side of this phone in step with what the phone is now: a parent's
     *  phone watches the family, anything else does not. */
    public void syncBackground() {
        onUi(new Runnable() { @Override public void run() {
            try {
                Prefs pp = new Prefs(MainActivity.this);
                boolean on = "parent".equals(pp.role()) && !Store.fam(pp).isEmpty()
                        && AlertsService.wanted(pp);
                if (on) startAlertsService(); else stopAlertsService();
            } catch (Throwable t) { }
        } });
    }

    public void startAlertsService() {
        onUi(new Runnable() { @Override public void run() {
            AlertsService.start(MainActivity.this);
            // ask once, on the way in: a dialog that reappears on every resume is how an app gets
            // its notifications switched off for good
            Prefs pp = new Prefs(MainActivity.this);
            if (!permGranted("notifications") && !"1".equals(pp.get("asked_notif", ""))) {
                pp.put("asked_notif", "1");
                askNotifications();
            }
        } });
    }

    public void stopAlertsService() {
        onUi(new Runnable() { @Override public void run() {
            AlertsService.stop(MainActivity.this);
        } });
    }

    /**
     * The WebView carries the bridge: it can change the role, start tracking, open system
     * screens and drive another device. So it only ever displays the app's own pages. A link to
     * anything else goes to the system browser, and any other scheme is refused outright.
     * Returning true means "handled here, do not load it".
     */
    private boolean navigation(String url) {
        if (url == null) return true;
        if (assetUrl(url) || "about:blank".equals(url)) return false;
        openOutside(url);
        return true;
    }

    static boolean assetUrl(String url) {
        return url != null && url.startsWith("file:///android_asset/www/");
    }

    private void openOutside(String url) {
        try {
            if (url.startsWith("http://") || url.startsWith("https://")) {
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
            }
        } catch (Throwable t) { }
    }

    /** A plain Arabic explanation on a slow, old or broken WebView - never a blank screen. */
    private void showPlain(String title, String body) {
        try {
            android.widget.LinearLayout root = new android.widget.LinearLayout(this);
            root.setOrientation(android.widget.LinearLayout.VERTICAL);
            root.setGravity(android.view.Gravity.CENTER);
            root.setBackgroundColor(0xFF080C0B);
            int pad = (int) (getResources().getDisplayMetrics().density * 24);
            root.setPadding(pad, pad, pad, pad);

            android.widget.TextView t = new android.widget.TextView(this);
            t.setText(title);
            t.setTextSize(20);
            t.setTextColor(0xFFEDF3F1);
            t.setGravity(android.view.Gravity.CENTER);

            android.widget.TextView b = new android.widget.TextView(this);
            b.setText(body);
            b.setTextSize(14);
            b.setTextColor(0xFF9FB8B1);
            b.setGravity(android.view.Gravity.CENTER);
            b.setPadding(0, pad / 2, 0, pad);

            android.widget.Button open = new android.widget.Button(this);
            open.setText("افتح إعدادات التطبيق");
            open.setAllCaps(false);
            open.setOnClickListener(new View.OnClickListener() {
                @Override public void onClick(View v) { openSystemSetting("app"); }
            });

            root.addView(t);
            root.addView(b);
            root.addView(open);
            setContentView(root);
        } catch (Throwable t) {
            setContentView(new android.widget.TextView(this));
        }
    }

    /** The only pages a child phone may open. Everything else is a parent screen. */
    static boolean childPageAllowed(String page) {   // the one list; Bridge.go() uses it too
        if (page == null) return false;
        return page.equals("10-child-home.html") || page.equals("11-consent.html")
                || page.equals("13-setup.html") || page.equals("14-family.html")
                || page.equals("15-child-intro.html") || page.equals("03-chat.html")
                || page.equals("19-wizard.html");   // the child's own first-run setup lives here
    }

    /** Loads the role's home, or the role picker when no role is stored yet. */
    public void loadPage(final String page) {
        try {
        final String url = pageUrl(page);
        // every @JavascriptInterface call arrives on a WebView worker thread, and loadUrl() on
        // anything but the UI thread throws. The role picker's whole job is to call this.
        onUi(new Runnable() { @Override public void run() {
            if (dead || web == null) return;
            web.loadUrl(url);
        } });
        } catch (Throwable t) {
            android.util.Log.e("AmanBridge", "loadPage(" + page + ") failed", t);
            throw new RuntimeException(t);
        }
    }

    /** Only a plain page name from assets may reach loadUrl; anything else is refused. */
    private static boolean pageNameOk(String page) {
        return page != null && page.matches("[0-9a-z-]+\\.html");
    }

    private String pageUrl(String page) {
        if (page != null && !page.isEmpty()) {
            if (!pageNameOk(page)) return "file:///android_asset/www/01-home.html";
            if ("child".equals(p.role()) && !childPageAllowed(page)) {
                return "file:///android_asset/www/10-child-home.html";
            }
            return "file:///android_asset/www/" + page;
        }
        String role = p.role();
        if (role.isEmpty()) return "file:///android_asset/www/00-role.html";
        if ("child".equals(role)) {
            return "1".equals(p.get("intro_seen", ""))
                    ? "file:///android_asset/www/10-child-home.html"
                    : "file:///android_asset/www/15-child-intro.html";
        }
        return "file:///android_asset/www/01-home.html";
    }

    /** Hands an event to the page from any thread. */
    public void emit(final String ev, final String json) {
        if (dead) return;
        runOnUiThread(new Runnable() {
            @Override public void run() {
                if (dead || web == null) return;
                String js = "window.amanEvent && window.amanEvent(" + JSONObject.quote(ev)
                        + "," + JSONObject.quote(json) + ")";
                try { web.evaluateJavascript(js, null); } catch (Throwable t) { }
            }
        });
    }

    /** Anything that touches a window, a toast or the permission dialog runs on the UI thread.
     *  The bridge calls in from a WebView worker thread, where a toast would throw. */
    private void onUi(Runnable r) {
        if (android.os.Looper.myLooper() == android.os.Looper.getMainLooper()) r.run();
        else runOnUiThread(r);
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
                    ? "android.permission.POST_NOTIFICATIONS" : null;  // below 13 a notification needs no grant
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
        // below Android 13 a notification needs no grant at all
        if ("notifications".equals(which) && Build.VERSION.SDK_INT < 33) return true;
        String mp = manifestPerm(which);
        if (mp == null) return false;
        // Android 5 has no runtime permissions: the manifest grant is all there is
        if (Build.VERSION.SDK_INT < 23) return true;
        try { return checkSelfPermission(mp) == PackageManager.PERMISSION_GRANTED; }
        catch (Throwable t) { return true; }
    }

    public void requestPerm(final String which) {
        onUi(new Runnable() { @Override public void run() { requestPermUi(which); } });
    }

    private void requestPermUi(String which) {
        if ("usage".equals(which)) { openSystemSetting("usage"); return; }
        if ("notif_access".equals(which)) { openSystemSetting("notif_access"); return; }
        if ("overlay".equals(which)) { openSystemSetting("overlay"); return; }
        if ("admin".equals(which)) { openSystemSetting("admin"); return; }
        if ("battery".equals(which)) { openSystemSetting("battery"); return; }
        String mp = manifestPerm(which);
        if (mp == null) return;
        if (Build.VERSION.SDK_INT < 23) { Toast.makeText(this, "الإذن ده بياخده التطبيق وقت التركيب", Toast.LENGTH_SHORT).show(); return; }
        try {
            if (checkSelfPermission(mp) == PackageManager.PERMISSION_GRANTED) return;
            requestPermissions(new String[]{mp}, 41);
        } catch (Throwable t) {
            Toast.makeText(this, "الإعداد ده مش متاح على الجهاز", Toast.LENGTH_SHORT).show();
        }
    }

    public void openSystemSetting(final String which) {
        onUi(new Runnable() { @Override public void run() { openSystemSettingUi(which); } });
    }

    private void openSystemSettingUi(String which) {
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
        onUi(new Runnable() { @Override public void run() {
            try {
                if (Build.VERSION.SDK_INT >= 33) requestPermUi("notifications");
            } catch (Throwable t) { }
        } });
    }

    /** Starts tracking only when location is already granted; a foreground service cannot start without it. */
    public void startChildService() {
        onUi(new Runnable() { @Override public void run() {
            if (!new Prefs(MainActivity.this).trackingConsented()) return;   // no consent, no tracking
            if (!permGranted("location")) { requestPermUi("location"); return; }
            Intent s = new Intent(MainActivity.this, ChildService.class);
            try {
                if (Build.VERSION.SDK_INT >= 26) startForegroundService(s); else startService(s);
            } catch (Throwable t) {
                Toast.makeText(MainActivity.this, "مش قادر يبدأ التتبع دلوقتي", Toast.LENGTH_SHORT).show();
            }
        } });
    }

    public void stopChildService() {
        onUi(new Runnable() { @Override public void run() {
            stopService(new Intent(MainActivity.this, ChildService.class));
        } });
    }

    @Override protected void onDestroy() {
        dead = true;
        // a background call can still be holding the old activity: nothing it posts now may land
        try {
            if (web != null) {
                web.stopLoading();
                web.setWebViewClient(new WebViewClient());
                web.destroy();
            }
        } catch (Throwable t) { }
        web = null;
        super.onDestroy();
    }

    @Override public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack(); else super.onBackPressed();
    }
}
