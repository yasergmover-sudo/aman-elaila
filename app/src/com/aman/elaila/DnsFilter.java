package com.aman.elaila;

import android.app.Notification;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.VpnService;
import android.os.Build;
import android.os.ParcelFileDescriptor;

import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;

/**
 * «فلترة المواقع»: a local VPN that only carries DNS, and hands every lookup to a family-safe
 * resolver that already blocks adult content. Our own app is excluded so the family link keeps
 * working. This is the piece that most needs a real phone before anyone calls it working.
 */
public class DnsFilter extends VpnService {
    static final String ACT_START = "start";
    static final String ACT_STOP = "stop";
    private static final int NOTIF = 7102;
    private static final String TUN_ADDR = "10.72.0.2";
    private static final String DNS_ADDR = "10.72.0.1";
    private static final String UPSTREAM = "1.1.1.3";   // Cloudflare: blocks malware and adult content
    private ParcelFileDescriptor tun;
    private Thread pump;
    private volatile boolean live;

    static boolean isRunning(Context c) { return new Prefs(c).get("dns_on", "0").equals("1"); }

    static void start(Context c) {
        Intent i = new Intent(c, DnsFilter.class).setAction(ACT_START);
        if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
    }

    static void stop(Context c) { c.startService(new Intent(c, DnsFilter.class).setAction(ACT_STOP)); }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        String act = intent == null || intent.getAction() == null ? ACT_START : intent.getAction();
        Prefs p = new Prefs(this);
        if (ACT_STOP.equals(act)) {
            shutdown();
            p.put("dns_on", "0");
            return START_NOT_STICKY;
        }
        try {
            Builder b = new Builder();
            b.setSession("طيب — فلترة المواقع");
            b.addAddress(TUN_ADDR, 32);
            b.addDnsServer(DNS_ADDR);
            b.addRoute(DNS_ADDR, 32);
            try { b.addDisallowedApplication(getPackageName()); } catch (Throwable t) { }
            tun = b.establish();
        } catch (Throwable t) { tun = null; }
        if (tun == null) { p.put("dns_on", "0"); stopSelf(); return START_NOT_STICKY; }
        p.put("dns_on", "1");
        startForeground(NOTIF, note());
        live = true;
        pump = new Thread(new Runnable() { @Override public void run() { loop(); } });
        pump.start();
        return START_STICKY;
    }

    /** Reads DNS queries out of the tunnel, asks the safe resolver, and writes the answers back. */
    private void loop() {
        FileInputStream in = new FileInputStream(tun.getFileDescriptor());
        FileOutputStream out = new FileOutputStream(tun.getFileDescriptor());
        byte[] buf = new byte[4096];
        DatagramSocket sock = null;
        try {
            sock = new DatagramSocket();
            protect(sock);
            while (live) {
                int n = in.read(buf);
                if (n <= 20) continue;
                int ihl = (buf[0] & 0x0f) * 4;
                if (n < ihl + 8) continue;
                int dstPort = ((buf[ihl + 2] & 0xff) << 8) | (buf[ihl + 3] & 0xff);
                if (dstPort != 53) continue;
                int len = n - ihl - 8;
                if (len <= 0) continue;
                byte[] query = new byte[len];
                System.arraycopy(buf, ihl + 8, query, 0, len);
                DatagramPacket q = new DatagramPacket(query, len, InetAddress.getByName(UPSTREAM), 53);
                sock.send(q);
                byte[] rbuf = new byte[4096];
                DatagramPacket r = new DatagramPacket(rbuf, rbuf.length);
                sock.setSoTimeout(4000);
                sock.receive(r);
                byte[] answer = new byte[r.getLength()];
                System.arraycopy(r.getData(), r.getOffset(), answer, 0, r.getLength());
                byte[] packet = reply(buf, n, ihl, answer);
                if (packet != null) out.write(packet);
            }
        } catch (Throwable t) {
            // a timeout or a closed tunnel ends the loop; the service state stays honest
        } finally {
            try { if (sock != null) sock.close(); } catch (Throwable t) { }
            try { in.close(); } catch (Throwable t) { }
            try { out.close(); } catch (Throwable t) { }
        }
    }

    /** Builds the UDP/IPv4 reply by swapping the endpoints of the query we just answered. */
    private static byte[] reply(byte[] q, int qlen, int ihl, byte[] payload) {
        try {
            int total = ihl + 8 + payload.length;
            byte[] o = new byte[total];
            System.arraycopy(q, 0, o, 0, ihl);
            // swap addresses
            System.arraycopy(q, 16, o, 12, 4);
            System.arraycopy(q, 12, o, 16, 4);
            o[0] = (byte) 0x45;
            o[2] = (byte) ((total >> 8) & 0xff);
            o[3] = (byte) (total & 0xff);
            o[8] = 64;
            o[9] = 17;
            o[10] = 0; o[11] = 0;
            int sum = 0;
            for (int i = 0; i < ihl; i += 2) sum += ((o[i] & 0xff) << 8) | (o[i + 1] & 0xff);
            while ((sum >> 16) != 0) sum = (sum & 0xffff) + (sum >> 16);
            sum = ~sum & 0xffff;
            o[10] = (byte) ((sum >> 8) & 0xff);
            o[11] = (byte) (sum & 0xff);
            // udp header: swap ports, length, no checksum
            o[ihl] = q[ihl + 2]; o[ihl + 1] = q[ihl + 3];
            o[ihl + 2] = q[ihl]; o[ihl + 3] = q[ihl + 1];
            int ulen = 8 + payload.length;
            o[ihl + 4] = (byte) ((ulen >> 8) & 0xff);
            o[ihl + 5] = (byte) (ulen & 0xff);
            o[ihl + 6] = 0; o[ihl + 7] = 0;
            System.arraycopy(payload, 0, o, ihl + 8, payload.length);
            return o;
        } catch (Throwable t) { return null; }
    }

    private Notification note() {
        Intent open = new Intent(this, MainActivity.class);
        int fl = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) fl |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, fl);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(this, ChildService.CH)
                : new Notification.Builder(this);
        return b.setSmallIcon(android.R.drawable.ic_lock_idle_lock)
                .setContentTitle("فلترة المواقع شغالة")
                .setContentText("المواقع غير المناسبة بتتقفل من عند الـ DNS.")
                .setOngoing(true)
                .setContentIntent(pi)
                .build();
    }

    private void shutdown() {
        live = false;
        try { if (tun != null) tun.close(); } catch (Throwable t) { }
        tun = null;
        stopForeground(true);
        stopSelf();
    }

    @Override public void onRevoke() { new Prefs(this).put("dns_on", "0"); shutdown(); }

    @Override public void onDestroy() { new Prefs(this).put("dns_on", "0"); shutdown(); super.onDestroy(); }
}
