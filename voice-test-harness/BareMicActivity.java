package com.aman.elaila.test;

import android.app.Activity;
import android.media.AudioManager;
import android.os.Bundle;
import android.util.Log;
import android.webkit.ConsoleMessage;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebView;

/** A WebView of the test's own, no app code: does *any* WebView get the mic on this device? */
public class BareMicActivity extends Activity {

    static final String T = "AmanBare";

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        try {
            android.content.pm.PackageInfo pi = WebView.getCurrentWebViewPackage();
            Log.i(T, "provider=" + (pi == null ? "unknown" : pi.packageName + " " + pi.versionName));
        } catch (Throwable t) { Log.i(T, "provider=err " + t); }
        try {
            AudioManager am = (AudioManager) getSystemService(AUDIO_SERVICE);
            Log.i(T, "audiomode=" + am.getMode() + " musicActive=" + am.isMusicActive()
                    + " micMute=" + am.isMicrophoneMute());
        } catch (Throwable t) { Log.i(T, "audio=err " + t); }

        WebView w = new WebView(this);
        w.getSettings().setJavaScriptEnabled(true);
        w.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest r) {
                runOnUiThread(new Runnable() {
                    public void run() {
                        boolean mic = false;
                        for (String res : r.getResources()) {
                            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)) mic = true;
                        }
                        Log.i(T, "permissionRequest fired resources=" + java.util.Arrays.toString(r.getResources()));
                        if (mic) {
                            r.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
                            Log.i(T, "permission granted=yes");
                        } else {
                            r.deny();
                            Log.i(T, "permission granted=no-audio-requested");
                        }
                    }
                });
            }

            @Override
            public boolean onConsoleMessage(ConsoleMessage m) {
                Log.i(T, "js: " + m.message());
                return true;
            }
        });
        setContentView(w);
        w.loadDataWithBaseURL("https://localhost/",
                "<html><body><script>"
                + "if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){console.log('gum=no-api');}"
                + "else{navigator.mediaDevices.getUserMedia({audio:true})"
                + ".then(function(s){console.log('gum=OK tracks='+s.getAudioTracks().length);})"
                + ".catch(function(e){console.log('gum='+e.name+': '+e.message);});}"
                + "</script></body></html>", "text/html", "utf-8", null);
    }
}
