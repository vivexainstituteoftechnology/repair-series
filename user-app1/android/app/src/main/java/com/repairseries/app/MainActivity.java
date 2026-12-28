package com.repairseries.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    public static final String BOOKING_UPDATES_CHANNEL_ID = "booking-updates";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(LauncherIconPlugin.class);
        super.onCreate(savedInstanceState);
        applySafeSystemBars();
        applyInsetsPadding();
        ensureNotificationChannel();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applySafeSystemBars();
        }
    }

    @SuppressWarnings("deprecation")
    private void applySafeSystemBars() {
        Window window = getWindow();
        if (window == null) {
            return;
        }
        // Keep WebView strictly inside system bars (never behind status/nav bar)
        WindowCompat.setDecorFitsSystemWindows(window, true);
        window.setStatusBarColor(Color.WHITE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            window.setNavigationBarColor(Color.WHITE);
        }
        View decor = window.getDecorView();
        if (decor != null) {
            WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decor);
            if (controller != null) {
                // Dark icons on white status bar & navigation bar
                controller.setAppearanceLightStatusBars(true);
                controller.setAppearanceLightNavigationBars(true);
            }
        }
    }

    private void applyInsetsPadding() {
        View content = findViewById(android.R.id.content);
        if (content == null) {
            return;
        }
        content.setBackgroundColor(Color.WHITE);
        ViewCompat.setOnApplyWindowInsetsListener(content, (view, windowInsets) -> {
            Insets sysBars = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
            );
            Insets ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
            int bottom = Math.max(sysBars.bottom, ime.bottom);
            view.setPadding(sysBars.left, sysBars.top, sysBars.right, bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        ViewCompat.requestApplyInsets(content);
    }

    private void ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return;
        }
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null) {
            return;
        }
        if (manager.getNotificationChannel(BOOKING_UPDATES_CHANNEL_ID) != null) {
            return;
        }

        NotificationChannel channel = new NotificationChannel(
            BOOKING_UPDATES_CHANNEL_ID,
            "Booking Updates",
            NotificationManager.IMPORTANCE_HIGH
        );
        channel.setDescription("Live booking confirmation, technician arrival, and payment alerts.");
        channel.enableVibration(true);
        channel.enableLights(true);
        channel.setShowBadge(true);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);

        AudioAttributes attrs = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();
        channel.setSound(
            RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION),
            attrs
        );

        manager.createNotificationChannel(channel);
    }
}
