package com.aman.elaila;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** Plain HTTPS to Google's REST APIs. No SDK, no service account, just the app's client key. */
final class Net {
    static final String KEY = "AIzaSyCLlnM6KfNa6c418v_40CaW2lA_xVwNtYM";
    static final String PROJ = "aman-elaila";
    static final String DOCS = "https://firestore.googleapis.com/v1/projects/" + PROJ
            + "/databases/(default)/documents/";
    static final String SIGNUP = "https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=" + KEY;
    static final String REFRESH = "https://securetoken.googleapis.com/v1/token?key=" + KEY;

    static class Res {
        final int code;
        final String body;
        Res(int c, String b) { code = c; body = b; }
        boolean ok() { return code >= 200 && code < 300; }
    }

    private Net() { }

    static Res call(String method, String url, String token, String json) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setRequestMethod(method);
        c.setConnectTimeout(15000);
        c.setReadTimeout(20000);
        c.setRequestProperty("Content-Type", "application/json; charset=utf-8");
        if (token != null) c.setRequestProperty("Authorization", "Bearer " + token);
        if (json != null) {
            c.setDoOutput(true);
            OutputStream o = c.getOutputStream();
            o.write(json.getBytes(StandardCharsets.UTF_8));
            o.close();
        }
        int code;
        try { code = c.getResponseCode(); }
        catch (IOException e) { return new Res(0, "{\"error\":\"network\"}"); }
        InputStream in = code >= 200 && code < 300 ? c.getInputStream() : c.getErrorStream();
        StringBuilder sb = new StringBuilder();
        if (in != null) {
            BufferedReader r = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8));
            String line;
            while ((line = r.readLine()) != null) sb.append(line);
            r.close();
        }
        return new Res(code, sb.toString());
    }
}
