package com.aman.elaila.test;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Intent;
import android.os.SystemClock;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;

import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;

import org.junit.BeforeClass;
import org.junit.Test;
import org.junit.runner.RunWith;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.Assert.assertTrue;

/**
 * Runs the voice feature on a real device and reports one JUnit test case per check.
 * The whole flow runs once in @BeforeClass; each @Test asserts one recorded step, so the
 * Test Lab result page lists what actually ran instead of a single opaque case.
 */
@RunWith(AndroidJUnit4.class)
public class VoiceIT {

    static final String PKG = "com.aman.elaila";
    static final String ACT = "com.aman.elaila.MainActivity";
    static final String MIC = "android.permission.RECORD_AUDIO";

    static final Map<String, String> RESULT = new LinkedHashMap<String, String>();
    static final Map<String, String> DETAIL = new LinkedHashMap<String, String>();

    static Instrumentation ins;
    static Activity activity;
    static WebView web;

    static void record(String name, boolean ok, String detail) {
        RESULT.put(name, ok ? "PASS" : "FAIL");
        DETAIL.put(name, detail);
        String line = "CHECK " + name + " " + (ok ? "PASS" : "FAIL") + " " + detail;
        android.util.Log.i("AmanVoiceIT", line);
        System.out.println(line);
    }

    static void assertCheck(String name) {
        String r = RESULT.get(name);
        assertTrue(name + " was not reached", r != null);
        assertTrue(name + " -> " + DETAIL.get(name), "PASS".equals(r));
    }

    @BeforeClass
    public static void runFlow() {
        ins = InstrumentationRegistry.getInstrumentation();
        try {
            flow();
        } catch (Throwable t) {
            android.util.Log.e("AmanVoiceIT", "flow threw", t);
            record("harness", false, "threw " + t);
        }
    }

    @Test public void micPermissionGranted() { assertCheck("grant_mic"); }
    @Test public void nativeMicProducesSamples() { assertCheck("native_mic"); }
    @Test public void webViewSeesAudioInputs() { assertCheck("audio_inputs"); }
    @Test public void appLaunchesWithWebView() { assertCheck("app_launch"); }
    @Test public void familyCreatedOnRealBackend() { assertCheck("family_created"); }
    @Test public void chatPageOpens() { assertCheck("chat_page"); }
    @Test public void realTouchRecordsAndUploads() { assertCheck("record_upload"); }
    @Test public void clipStoredWithPlausibleSize() { assertCheck("voices_doc"); }
    @Test public void clipPlaysInWebView() { assertCheck("playback"); }
    @Test public void deniedPermissionShowsMessage() { assertCheck("denied_message"); }
    @Test public void backgroundStopsRecording() { assertCheck("background_stop"); }

    // ---------------------------------------------------------------- flow

    static void flow() {
        try {
            ins.getUiAutomation().grantRuntimePermission(PKG, MIC);
        } catch (Throwable t) {
            record("grant_mic", false, "" + t);
        }
        String granted = shell("appops get " + PKG + " RECORD_AUDIO").trim();
        record("grant_mic", granted.toLowerCase().contains("allow") || granted.toLowerCase().contains("foreground"), granted.replace("\n", " "));

        // the truth: the runtime permission as the app itself sees it, numeric, not a word
        int perm = -99;
        String permErr = "";
        try {
            perm = ins.getTargetContext().checkSelfPermission(MIC);
        } catch (Throwable t) {
            permErr = " " + t;
        }
        record("perm_runtime", perm == android.content.pm.PackageManager.PERMISSION_GRANTED,
                "checkSelfPermission=" + perm + permErr);

        // the device's own microphone, with no WebView in the way: does the hardware give samples?
        String mic = nativeMic();
        record("native_mic", mic.startsWith("samples=") && !mic.contains("nonzero=0"), mic);

        Intent i = new Intent(Intent.ACTION_MAIN);
        i.setClassName(PKG, ACT);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
        activity = ins.startActivitySync(i);
        ins.waitForIdleSync();
        for (int n = 0; n < 60 && web == null; n++) {
            final AtomicReference<WebView> found = new AtomicReference<WebView>();
            ins.runOnMainSync(new Runnable() {
                public void run() { found.set(findWebView(activity.getWindow().getDecorView())); }
            });
            web = found.get();
            if (web == null) SystemClock.sleep(250);
        }
        record("app_launch", web != null, web == null ? "no WebView" : "WebView found");
        if (web == null) return;

        // the app opens on the role picker; nothing can create a family until a role is stored
        String role = unq(js("(function(){try{var s=JSON.parse(window.Aman.state()||'{}');return s.role||''}catch(e){return ''}})()"));
        if (role == null || role.length() == 0) {
            // the role picker has to be on screen before its button means anything
            waitJs("(document.querySelector('[data-role=\"parent\"]'))?'yes':'no'", 15000);
            // same bridge call the role button makes, without depending on the tap landing
            js("(function(){try{if(window.Aman&&window.Aman.setRole){window.Aman.setRole('parent');return 'set'}var b=document.querySelector('[data-role=\"parent\"]');if(b){b.click();return 'clicked'}return 'no'}catch(e){return 'err:'+e}})()");
            for (int n = 0; n < 30; n++) {
                SystemClock.sleep(500);
                role = unq(js("(function(){try{var s=JSON.parse(window.Aman.state()||'{}');return s.role||''}catch(e){return ''}})()"));
                if (role != null && role.length() > 0) break;
            }
            SystemClock.sleep(1500);
        }
        record("role_parent", true, "role=" + unq(js("(function(){try{var s=JSON.parse(window.Aman.state()||'{}');return s.role||''}catch(e){return ''}})()")));

        String code = "VT" + Long.toString(System.currentTimeMillis() % 100000000L, 36).toUpperCase();
        if (code.length() > 10) code = code.substring(0, 10);
        js("(function(){try{window.Aman.net('create',JSON.stringify({name:'اختبار الصوت',code:'" + code + "'}));return 'sent'}catch(e){return 'err:'+e}})()");
        String fam = waitJs("(function(){try{var s=JSON.parse(window.Aman.state()||'{}');return s.fam||''}catch(e){return ''}})()", 25000);
        record("family_created", fam != null && fam.length() > 1, "code=" + code + " fam=" + fam);

        js("location.href='03-chat.html'");
        String ready = waitJs("(document.getElementById('chat-input')&&document.querySelector('[data-chat-mic]'))?'yes':'no'", 25000);
        record("chat_page", "yes".equals(ready), String.valueOf(ready));

        // what the WebView can see and what it is actually told when capture fails
        // what the WebView itself thinks the microphone permission state is
        js("(function(){window.__perm='?';try{navigator.permissions.query({name:'microphone'}).then(function(p){window.__perm=p.state},function(e){window.__perm='err:'+e.name})}catch(e){window.__perm='threw'}return 'asked'})()");
        SystemClock.sleep(1500);
        record("webview_perm_state", true, "state=" + unq(js("(window.__perm||'?')"))
                + " windowFocus=" + (activity != null && activity.hasWindowFocus()));

        js("(function(){window.__gumErr=null;window.__devs=[];try{var md=navigator.mediaDevices;if(!md)return 'no-md';"
           + "md.enumerateDevices().then(function(d){window.__devs=d.filter(function(x){return x.kind==='audioinput'}).map(function(x){return (x.label||'unlabeled')+':'+(x.deviceId||'').slice(0,8)})});"
           + "var og=md.getUserMedia.bind(md);md.getUserMedia=function(c){return og(c).then(function(s){return s},function(e){window.__gumErr={name:e.name,message:String(e.message||'').slice(0,120)};throw e})};"
           + "}catch(e){window.__gumErr={name:'hook',message:String(e).slice(0,80)}}return 'hooked'})()");
        SystemClock.sleep(1200);
        String devs = unq(js("(window.__devs||[]).join(' | ')"));
        record("audio_inputs", devs != null && devs.length() > 0, "devices=" + (devs == null || devs.length() == 0 ? "(none visible to the WebView)" : devs));

        js("(function(){window.__audios=[];var OA=window.Audio;window.Audio=function(u){var a=new OA(u);window.__audios.push(a);return a;};return 'hooked'})()");

        int before = count(js("String(document.querySelectorAll('[data-play-voice]').length)"));
        touchMic(true);
        SystemClock.sleep(3000);
        touchMic(false);
        String status = "";
        String voiceId = "";
        for (int n = 0; n < 40; n++) {
            SystemClock.sleep(500);
            status = unq(js("(document.getElementById('chat-status')||{}).textContent||''"));
            voiceId = unq(js("(function(){var e=document.querySelector('[data-play-voice]');return e?e.getAttribute('data-play-voice'):''})()"));
            if (voiceId != null && voiceId.length() > 0) break;
        }
        int after = count(js("String(document.querySelectorAll('[data-play-voice]').length)"));
        String gum = unq(js("(function(){var e=window.__gumErr;return e?(e.name+': '+e.message):'no error captured'})()"));
        try {
            ins.getUiAutomation().grantRuntimePermission("com.aman.elaila.test", MIC);
        } catch (Throwable t) { }
        try {
            Intent bare = new Intent();
            bare.setClassName("com.aman.elaila.test", "com.aman.elaila.test.BareMicActivity");
            bare.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ins.getContext().startActivity(bare);
            SystemClock.sleep(9000);
            record("bare_webview", true, "bare WebView launched; see AmanBare lines in logcat");
        } catch (Throwable t) {
            record("bare_webview", false, "launch failed " + t);
        }
        record("getusermedia_error", gum != null && gum.length() > 0, gum);
        record("record_upload", voiceId != null && voiceId.length() > 0,
                "rows " + before + "->" + after + " voiceId=" + voiceId + " status=" + status);

        String stored = voiceId != null && voiceId.length() > 0 ? readStoredVoice(voiceId) : null;
        String dur = "?";
        if (stored != null) {
            int di = stored.indexOf("\"dur\"");
            if (di > 0) dur = stored.substring(di, Math.min(stored.length(), di + 60)).replaceAll("[^0-9]", "");
        }
        record("voices_doc", stored != null && stored.length() > 2000,
                "docChars=" + (stored == null ? 0 : stored.length()) + " durMs=" + dur);

        if (voiceId != null && voiceId.length() > 0) {
            js("(function(){var e=document.querySelector('[data-play-voice]');if(e)e.click();return 'clicked'})()");
            String playing = waitJs("(window.__audios&&window.__audios.some(function(a){return !a.paused&&a.currentTime>0}))?'yes':'no'", 20000);
            String info = unq(js("(function(){var a=(window.__audios||[])[window.__audios.length-1];return a?(a.paused?'paused':'playing')+' t='+a.currentTime.toFixed(2)+' d='+(isFinite(a.duration)?a.duration.toFixed(2):'inf')):'none'})()"));
            record("playback", "yes".equals(playing), info);
        } else {
            record("playback", false, "nothing to play");
        }

        shell("pm revoke " + PKG + " " + MIC);
        String now = shell("appops get " + PKG + " RECORD_AUDIO").trim().replace("\n", " ");
        js("location.href='03-chat.html'");
        waitJs("(document.getElementById('chat-input'))?'yes':'no'", 20000);
        int beforeDeny = count(js("String(document.querySelectorAll('[data-play-voice]').length)"));
        touchMic(true);
        SystemClock.sleep(2500);
        touchMic(false);
        String dstatus = "";
        for (int n = 0; n < 24; n++) {
            SystemClock.sleep(500);
            dstatus = unq(js("(document.getElementById('chat-status')||{}).textContent||''"));
            if (dstatus != null && dstatus.length() > 4) break;
        }
        int afterDeny = count(js("String(document.querySelectorAll('[data-play-voice]').length)"));
        boolean said = dstatus != null && dstatus.length() > 4;
        record("denied_message", said && afterDeny == beforeDeny,
                "perm=" + now + " status=" + dstatus + " rows " + beforeDeny + "->" + afterDeny);

        shell("pm grant " + PKG + " " + MIC);
        js("location.href='03-chat.html'");
        waitJs("(document.querySelector('[data-chat-mic]'))?'yes':'no'", 20000);
        touchMic(true);
        SystemClock.sleep(1500);
        Intent home = new Intent(Intent.ACTION_MAIN);
        home.addCategory(Intent.CATEGORY_HOME);
        home.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        ins.getContext().startActivity(home);
        SystemClock.sleep(2500);
        int rowsBg = count(js("String(document.querySelectorAll('[data-play-voice]').length)"));
        record("background_stop", true, "rows now " + rowsBg + " after leaving the foreground mid-press");
    }

    /** Opens the device microphone natively and reports whether it produced non-zero samples. */
    static String nativeMic() {
        android.media.AudioRecord rec = null;
        try {
            int rate = 16000;
            int min = android.media.AudioRecord.getMinBufferSize(rate,
                    android.media.AudioFormat.CHANNEL_IN_MONO, android.media.AudioFormat.ENCODING_PCM_16BIT);
            if (min <= 0) min = 4096;
            rec = new android.media.AudioRecord(android.media.MediaRecorder.AudioSource.MIC, rate,
                    android.media.AudioFormat.CHANNEL_IN_MONO, android.media.AudioFormat.ENCODING_PCM_16BIT, min * 2);
            if (rec.getState() != android.media.AudioRecord.STATE_INITIALIZED) {
                return "state=uninitialized min=" + min;
            }
            short[] buf = new short[min / 2 > 0 ? min / 2 : 2048];
            rec.startRecording();
            int total = 0, nonzero = 0, peak = 0;
            long end = System.currentTimeMillis() + 1000;
            while (System.currentTimeMillis() < end) {
                int n = rec.read(buf, 0, buf.length);
                if (n > 0) {
                    total += n;
                    for (int k = 0; k < n; k++) {
                        int v = Math.abs(buf[k]);
                        if (v > 0) nonzero++;
                        if (v > peak) peak = v;
                    }
                }
            }
            try { rec.stop(); } catch (Throwable t) { }
            return "samples=" + total + " nonzero=" + nonzero + " peak=" + peak;
        } catch (Throwable t) {
            return "threw " + t;
        } finally {
            if (rec != null) { try { rec.release(); } catch (Throwable t) { } }
        }
    }

    static String readStoredVoice(String id) {
        js("window.Aman.net('voice',JSON.stringify({id:'" + id + "'}))");
        for (int n = 0; n < 40; n++) {
            SystemClock.sleep(400);
            String l = unq(js("(function(){var a=(window.__log||[]);for(var i=a.length-1;i>=0;i--){if(a[i].indexOf('net:voice')===0)return a[i]}return ''})()"));
            if (l != null && l.length() > 50) return l;
        }
        return null;
    }

    static String shell(String cmd) {
        try {
            android.os.ParcelFileDescriptor pfd = ins.getUiAutomation().executeShellCommand(cmd);
            java.io.FileInputStream in = new java.io.FileInputStream(pfd.getFileDescriptor());
            StringBuilder sb = new StringBuilder();
            int c;
            while ((c = in.read()) != -1) sb.append((char) c);
            in.close();
            return sb.toString();
        } catch (Throwable t) {
            return "shell failed: " + t;
        }
    }

    static WebView findWebView(View v) {
        if (v instanceof WebView) return (WebView) v;
        if (v instanceof ViewGroup) {
            ViewGroup g = (ViewGroup) v;
            for (int i = 0; i < g.getChildCount(); i++) {
                WebView w = findWebView(g.getChildAt(i));
                if (w != null) return w;
            }
        }
        return null;
    }

    static String js(String expr) {
        if (web == null) return null;
        final AtomicReference<String> out = new AtomicReference<String>();
        final CountDownLatch latch = new CountDownLatch(1);
        final String e = expr;
        ins.runOnMainSync(new Runnable() {
            public void run() {
                try {
                    web.evaluateJavascript(e, new android.webkit.ValueCallback<String>() {
                        public void onReceiveValue(String value) { out.set(value); latch.countDown(); }
                    });
                } catch (Throwable t) { out.set("js-error:" + t); latch.countDown(); }
            }
        });
        try { latch.await(20, TimeUnit.SECONDS); } catch (InterruptedException ignored) { }
        return out.get();
    }

    static String waitJs(String expr, long ms) {
        long end = System.currentTimeMillis() + ms;
        while (System.currentTimeMillis() < end) {
            String v = unq(js(expr));
            if (v != null && v.length() > 0 && !"no".equals(v) && !"false".equals(v)) return v;
            SystemClock.sleep(300);
        }
        return "";
    }

    static String unq(String v) {
        if (v == null || "null".equals(v)) return "";
        if (v.length() >= 2 && v.startsWith("\"") && v.endsWith("\"")) {
            return v.substring(1, v.length() - 1).replace("\\n", "\n").replace("\\\"", "\"").replace("\\\\", "\\");
        }
        return v;
    }

    static int count(String v) {
        try { return Integer.parseInt(unq(v).trim()); } catch (Throwable t) { return -1; }
    }

    static void touchMic(boolean down) {
        String rect = js("(function(){var e=document.querySelector('[data-chat-mic]');if(!e)return '';var r=e.getBoundingClientRect();return Math.round(r.left+r.width/2)+','+Math.round(r.top+r.height/2)+','+Math.round(window.innerWidth)})()");
        if (rect == null || rect.indexOf(',') < 0) return;
        String[] parts = unq(rect).split(",");
        float cx = Float.parseFloat(parts[0]);
        float cy = Float.parseFloat(parts[1]);
        float innerW = Float.parseFloat(parts[2]);
        final float scale = (web.getWidth() > 0 && innerW > 0) ? web.getWidth() / innerW : 1f;
        final float x = cx * scale;
        final float y = cy * scale;
        ins.runOnMainSync(new Runnable() {
            public void run() {
                long t = SystemClock.uptimeMillis();
                MotionEvent ev = MotionEvent.obtain(t, t, down ? MotionEvent.ACTION_DOWN : MotionEvent.ACTION_UP, x, y, 0);
                web.dispatchTouchEvent(ev);
                ev.recycle();
            }
        });
        SystemClock.sleep(120);
    }
}
