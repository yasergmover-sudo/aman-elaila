package com.aman.elaila;

import android.accessibilityservice.AccessibilityService;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.view.accessibility.AccessibilityEvent;

/**
 * The accessibility service the parent's remote control needs: go home, lock the screen, and open
 * an app by name. It reads nothing from the screen and never types on the child's behalf.
 */
public class AmanA11y extends AccessibilityService {
    private static AmanA11y live;

    static AmanA11y get() { return live; }

    static boolean connected() { return live != null; }

    @Override public void onServiceConnected() {
        live = this;
        ConsentLog.add(this, "a11y_on");
    }

    @Override public void onAccessibilityEvent(AccessibilityEvent event) { }

    @Override public void onInterrupt() { }

    @Override public void onDestroy() {
        live = null;
        super.onDestroy();
    }

    /** Runs one remote command. Returns a short line for the parent. */
    static String run(android.content.Context c, String type, String arg) {
        try {
            if ("open".equals(type)) {
                String pkg = packageFor(c, arg);
                if (pkg == null) return "مفيش تطبيق بالاسم ده";
                Intent i = c.getPackageManager().getLaunchIntentForPackage(pkg);
                if (i == null) return "التطبيق مش بيفتح";
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                c.startActivity(i);
                return "اتفتح";
            }
            AmanA11y a = get();
            if (a == null) return "خدمة التحكم مش مفعّلة على موبايل الطفل";
            if ("home".equals(type)) {
                a.performGlobalAction(AccessibilityService.GLOBAL_ACTION_HOME);
                return "رجع للرئيسية";
            }
            if ("back".equals(type)) {
                a.performGlobalAction(AccessibilityService.GLOBAL_ACTION_BACK);
                return "رجوع";
            }
            if ("lock".equals(type)) {
                if (Build.VERSION.SDK_INT >= 28) {
                    a.performGlobalAction(AccessibilityService.GLOBAL_ACTION_LOCK_SCREEN);
                    return "الشاشة اتقفلت";
                }
                return "قفل الشاشة محتاج أندرويد ٩ أو أحدث";
            }
            if ("close".equals(type)) {
                a.performGlobalAction(AccessibilityService.GLOBAL_ACTION_HOME);
                return "التطبيق اتقفل";
            }
            return "أمر غير معروف";
        } catch (Throwable t) {
            return "الأمر ماحصلش";
        }
    }

    /** Finds an installed app by its visible name, case-insensitive, so the parent can type «يوتيوب». */
    static String packageFor(android.content.Context c, String name) {
        if (name == null || name.trim().isEmpty()) return null;
        String want = name.trim().toLowerCase();
        PackageManager pm = c.getPackageManager();
        String best = null;
        for (android.content.pm.ApplicationInfo ai : pm.getInstalledApplications(0)) {
            String label;
            try { label = pm.getApplicationLabel(ai).toString(); } catch (Throwable t) { continue; }
            if (label.toLowerCase().equals(want)) return ai.packageName;
            if (label.toLowerCase().contains(want) && best == null) best = ai.packageName;
        }
        return best;
    }
}
