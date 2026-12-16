package com.aman.elaila;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * The full-screen cover shown when an app is blocked or the allowed hours are over.
 * It never pretends to be the system: it says who set it and how to reach them.
 */
public class BlockActivity extends Activity {
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        if (Build.VERSION.SDK_INT >= 27) setShowWhenLocked(true);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                | WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setBackgroundColor(Color.parseColor("#080C0B"));
        int pad = (int) (getResources().getDisplayMetrics().density * 28);
        root.setPadding(pad, pad, pad, pad);

        TextView icon = new TextView(this);
        icon.setText("⏳");
        icon.setTextSize(44);
        icon.setGravity(Gravity.CENTER);

        TextView title = new TextView(this);
        title.setText("الوقت ده مش وقت التطبيق");
        title.setTextSize(22);
        title.setTextColor(Color.parseColor("#EAF6F2"));
        title.setGravity(Gravity.CENTER);
        title.setPadding(0, pad / 2, 0, pad / 3);

        TextView body = new TextView(this);
        String app = getIntent().getStringExtra("app");
        boolean isLimit = "limit".equals(getIntent().getStringExtra("reason"));
        if (isLimit) {
            title.setText("خلص وقت النهاردة");
            body.setText("الوقت اليومي اللي ولي أمرك حدده خلص. بكرة يفتح تاني — ولو محتاج وقت زيادة، كلمه.");
        } else {
            body.setText(app == null || app.isEmpty()
                    ? "ولي أمرك حدّد وقت معيّن لاستخدام الموبايل، وده مش وقته."
                    : "ولي أمرك قافل التطبيق ده دلوقتي.");
        }
        body.setTextSize(14);
        body.setTextColor(Color.parseColor("#9FB8B1"));
        body.setGravity(Gravity.CENTER);
        body.setLineSpacing(6f, 1f);

        Button ask = new Button(this);
        ask.setText("كلّم ولي أمرك");
        ask.setAllCaps(false);
        ask.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                try {
                    startActivity(new Intent(BlockActivity.this, MainActivity.class)
                            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                } catch (Throwable t) { }
                finish();
            }
        });

        if (isLimit) {
            Button more = new Button(this);
            more.setText("اطلب ١٥ دقيقة زيادة");
            more.setAllCaps(false);
            more.setOnClickListener(new View.OnClickListener() {
                @Override public void onClick(View v) {
                    more.setText("اتبعت الطلب…");
                    new Thread(new Runnable() {
                        @Override public void run() {
                            try { Store.sendAlert(new Prefs(BlockActivity.this), "extend", "الطفل طلب ١٥ دقيقة زيادة"); }
                            catch (Throwable t) { }
                        }
                    }).start();
                }
            });
            root.addView(more);
        }

        Button home = new Button(this);
        home.setText("رجوع للشاشة الرئيسية");
        home.setAllCaps(false);
        home.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                Intent i = new Intent(Intent.ACTION_MAIN);
                i.addCategory(Intent.CATEGORY_HOME);
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(i);
                finish();
            }
        });

        root.addView(icon);
        root.addView(title);
        root.addView(body);
        root.addView(ask);
        root.addView(home);
        setContentView(root);

        new Prefs(this).put("block_shown", String.valueOf(System.currentTimeMillis()));
    }

    @Override public void onBackPressed() {
        Intent i = new Intent(Intent.ACTION_MAIN);
        i.addCategory(Intent.CATEGORY_HOME);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        startActivity(i);
        finish();
    }
}
