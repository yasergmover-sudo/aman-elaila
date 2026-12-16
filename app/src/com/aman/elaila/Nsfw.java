package com.aman.elaila;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.provider.MediaStore;

import org.json.JSONArray;
import org.json.JSONObject;
import org.tensorflow.lite.Interpreter;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.channels.FileChannel;

/**
 * On-device screening for explicit pictures.
 *
 * The engine ships inside the app; the model is an optional download the parent starts from the
 * parent screen. Nothing ever leaves the phone: a picture that scores high becomes a line in the
 * parent's alerts - no image, no thumbnail, no accusation.
 */
public final class Nsfw {
    private Nsfw() { }

    /** Where the model comes from. Overridable from the parent screen (prefs key nsfw_url). */
    static final String MODEL_URL =
            "https://raw.githubusercontent.com/devzwy/open_nsfw_android/a1b49e0c/app/src/main/assets/nsfw.tflite";
    static final String MODEL_NAME = "nsfw.tflite";
    static final long MIN_BYTES = 1_000_000L;

    static File file(Context c) { return new File(c.getFilesDir(), MODEL_NAME); }

    static boolean ready(Context c) {
        try { return file(c).length() > MIN_BYTES; } catch (Throwable t) { return false; }
    }

    static long size(Context c) {
        try { return file(c).length(); } catch (Throwable t) { return 0; }
    }

    /** True when the parent switched it on, the child agreed, and the model is here. */
    static boolean active(Context c, Prefs p) {
        return p.sw("nsfw", false) && p.sw("consent_gallery", false) && ready(c);
    }

    /** Downloads the model once. Blocking: call it off the UI thread. */
    static String download(Context c, Prefs p) {
        File tmp = new File(c.getFilesDir(), MODEL_NAME + ".part");
        HttpURLConnection con = null;
        try {
            URL u = new URL(p.get("nsfw_url", MODEL_URL));
            con = (HttpURLConnection) u.openConnection();
            con.setConnectTimeout(20000);
            con.setReadTimeout(60000);
            con.setInstanceFollowRedirects(true);
            con.connect();
            int code = con.getResponseCode();
            if (code != 200) return "{\"ok\":false,\"error\":\"http" + code + "\"}";
            long total = con.getContentLengthLong();
            InputStream in = con.getInputStream();
            FileOutputStream out = new FileOutputStream(tmp);
            byte[] buf = new byte[64 * 1024];
            long got = 0;
            int n;
            while ((n = in.read(buf)) > 0) {
                out.write(buf, 0, n);
                got += n;
                p.put("nsfw_got", String.valueOf(got));
            }
            out.flush();
            out.close();
            in.close();
            if (got < MIN_BYTES || (total > 0 && got != total)) {
                tmp.delete();
                return "{\"ok\":false,\"error\":\"short\",\"got\":" + got + "}";
            }
            File dest = file(c);
            if (dest.exists()) dest.delete();
            if (!tmp.renameTo(dest)) {
                tmp.delete();
                return "{\"ok\":false,\"error\":\"rename\"}";
            }
            p.put("nsfw_got", "0");
            // prove the file really is a model before we call the switch on
            try {
                Interpreter t = open(c);
                int[] shape = t.getInputTensor(0).shape();
                t.close();
                return "{\"ok\":true,\"bytes\":" + dest.length() + ",\"input\":" + new JSONArray(shape) + "}";
            } catch (Throwable t) {
                dest.delete();
                return "{\"ok\":false,\"error\":\"notAModel\"}";
            }
        } catch (Throwable t) {
            try { tmp.delete(); } catch (Throwable x) { }
            return "{\"ok\":false,\"error\":\"net\"}";
        } finally {
            if (con != null) try { con.disconnect(); } catch (Throwable x) { }
        }
    }

    private static Interpreter open(Context c) throws Exception {
        RandomAccessFile raf = new RandomAccessFile(file(c), "r");
        FileChannel ch = raf.getChannel();
        ByteBuffer buf = ch.map(FileChannel.MapMode.READ_ONLY, 0, ch.size());
        Interpreter.Options o = new Interpreter.Options();
        o.setNumThreads(2);
        return new Interpreter(buf, o);
    }

    /** 0..1: how likely this picture is explicit, by the model's own numbers. */
    static float score(Context c, Bitmap src) throws Exception {
        Interpreter t = open(c);
        try {
            int[] in = t.getInputTensor(0).shape();
            int h = in.length > 2 ? in[1] : 224;
            int w = in.length > 2 ? in[2] : 224;
            Bitmap bmp = Bitmap.createScaledBitmap(src, w, h, true);
            ByteBuffer data = ByteBuffer.allocateDirect(4 * w * h * 3).order(ByteOrder.nativeOrder());
            int[] px = new int[w * h];
            bmp.getPixels(px, 0, w, 0, 0, w, h);
            for (int p : px) {
                data.putFloat(((p >> 16) & 0xFF) / 255f);
                data.putFloat(((p >> 8) & 0xFF) / 255f);
                data.putFloat((p & 0xFF) / 255f);
            }
            data.rewind();
            int[] outShape = t.getOutputTensor(0).shape();
            int outLen = 1;
            for (int i = 0; i < outShape.length; i++) outLen *= outShape[i];
            if (outLen < 1) outLen = 1;
            float[][] out = new float[1][outLen];
            t.run(data, out);
            return outLen >= 2 ? out[0][1] : out[0][0];
        } finally {
            try { t.close(); } catch (Throwable x) { }
        }
    }

    /**
     * Looks at the newest pictures once, records the ones over the line, and sends one alert.
     * Only the count and the time go to the parent - never the picture.
     */
    static String scan(Context c, Prefs p) {
        int hits = 0;
        int looked = 0;
        try {
            if (!active(c, p)) return "{\"ok\":false,\"error\":\"off\"}";
            int threshold = 80;
            try { threshold = Integer.parseInt(p.get("nsfw_th", "80")); } catch (Exception e) { }
            long since = 0;
            try { since = Long.parseLong(p.get("nsfw_scan_at", "0")); } catch (Exception e) { }
            long now = System.currentTimeMillis();
            long from = since > 0 ? Math.max(since, now - 7L * 24 * 3600 * 1000) : now - 48L * 3600 * 1000;
            JSONObject done = new JSONObject(p.get("nsfw_done", "{}"));
            String[] cols = {MediaStore.Images.Media._ID, MediaStore.Images.Media.DATE_ADDED};
            android.database.Cursor cur = c.getContentResolver().query(
                    MediaStore.Images.Media.EXTERNAL_CONTENT_URI, cols,
                    MediaStore.Images.Media.DATE_ADDED + " > ?",
                    new String[]{String.valueOf(from / 1000)}, cols[1] + " DESC");
            if (cur != null) {
                try {
                    int budget = 25;
                    while (cur.moveToNext() && budget-- > 0) {
                        long id = cur.getLong(0);
                        if (done.has(String.valueOf(id))) continue;
                        looked++;
                        Uri u = Uri.withAppendedPath(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, String.valueOf(id));
                        Bitmap bmp = null;
                        try {
                            InputStream is = c.getContentResolver().openInputStream(u);
                            bmp = BitmapFactory.decodeStream(is, null, new BitmapFactory.Options());
                            if (is != null) is.close();
                        } catch (Throwable t) { }
                        if (bmp == null) { done.put(String.valueOf(id), -1); continue; }
                        float s;
                        try { s = score(c, bmp); } catch (Throwable t) { s = -1f; }
                        bmp.recycle();
                        int pct = Math.round(s * 100f);
                        done.put(String.valueOf(id), pct);
                        if (pct >= threshold) {
                            hits++;
                            JSONObject h = new JSONObject();
                            h.put("at", now);
                            h.put("score", pct);
                            h.put("id", id);
                            p.put("nsfw_last", h.toString());
                        }
                    }
                } finally { cur.close(); }
            }
            p.put("nsfw_done", done.toString());
            p.put("nsfw_scan_at", String.valueOf(now));
            if (hits > 0) {
                String msg = hits == 1 ? "صورة محتاجة مراجعة على موبايل الطفل"
                                       : hits + " صور محتاجة مراجعة على موبايل الطفل";
                Store.sendAlert(p, "nsfw", msg);
                ConsentLog.add(c, "nsfw_alert:" + hits);
            }
            return "{\"ok\":true,\"looked\":" + looked + ",\"hits\":" + hits + "}";
        } catch (Throwable t) {
            return "{\"ok\":false,\"error\":\"scan\"}";
        }
    }

    /** What the parent screen shows: is it on, is the model here, how many hits. */
    static String state(Context c, Prefs p) {
        try {
            JSONObject o = new JSONObject();
            o.put("ok", true);
            o.put("on", p.sw("nsfw", false));
            o.put("consent", p.sw("consent_gallery", false));
            o.put("ready", ready(c));
            o.put("bytes", size(c));
            o.put("got", p.get("nsfw_got", "0"));
            o.put("threshold", p.get("nsfw_th", "80"));
            o.put("last", p.get("nsfw_last", ""));
            return o.toString();
        } catch (Exception e) { return "{\"ok\":false}"; }
    }
}
