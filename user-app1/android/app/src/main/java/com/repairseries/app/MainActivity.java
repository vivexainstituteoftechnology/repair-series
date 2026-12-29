package com.repairseries.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;

public class MainActivity extends BridgeActivity {
    public static final String BOOKING_UPDATES_CHANNEL_ID = "booking-updates-v2";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(LauncherIconPlugin.class);
        super.onCreate(savedInstanceState);
        applySafeSystemBars();
        applyInsetsPadding();
        installUpiIntentHandler();
        ensureNotificationChannel();
    }

    private void installUpiIntentHandler() {
        if (getBridge() == null) {
            return;
        }
        WebView webView = getBridge().getWebView();
        if (webView != null && webView.getSettings() != null) {
            webView.getSettings().setJavaScriptCanOpenWindowsAutomatically(true);
            webView.getSettings().setDomStorageEnabled(true);
            webView.getSettings().setSupportMultipleWindows(false);
            // Razorpay checkout.js hides the entire UPI/UPI-Intent block when it sees "; wv)"
            // in Android WebView's User-Agent. Strip only the WebView marker so installed UPI
            // apps (GPay, PhonePe, Paytm, BHIM, CRED) appear and launch via handleExternalPaymentUri.
            String ua = webView.getSettings().getUserAgentString();
            if (ua != null && ua.contains("; wv")) {
                String cleanUa = ua
                    .replace("; wv)", ")")
                    .replace("; wv;", ";")
                    .replaceAll("Version/\\d+\\.\\d+\\s+", "");
                webView.getSettings().setUserAgentString(cleanUa);
            }
        }
        getBridge().setWebViewClient(new BridgeWebViewClient(getBridge()) {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request != null ? request.getUrl() : null;
                if (handleExternalPaymentUri(uri)) {
                    return true;
                }
                return super.shouldOverrideUrlLoading(view, request);
            }

            @SuppressWarnings("deprecation")
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                Uri uri = url != null ? Uri.parse(url) : null;
                if (handleExternalPaymentUri(uri)) {
                    return true;
                }
                return super.shouldOverrideUrlLoading(view, url);
            }
        });
    }

    private boolean handleExternalPaymentUri(Uri uri) {
        if (uri == null || uri.getScheme() == null) {
            return false;
        }
        String scheme = uri.getScheme().toLowerCase();
        if (
            "upi".equals(scheme) ||
            "tez".equals(scheme) ||
            "phonepe".equals(scheme) ||
            "paytmmp".equals(scheme) ||
            "bhim".equals(scheme) ||
            "credpay".equals(scheme) ||
            "amazonpay".equals(scheme) ||
            "mobikwik".equals(scheme) ||
            "freecharge".equals(scheme) ||
            "payzapp".equals(scheme) ||
            "superpay".equals(scheme)
        ) {
            try {
                Intent intent = new Intent(Intent.ACTION_VIEW, uri);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(intent);
            } catch (ActivityNotFoundException ignored) {
                // UPI app not installed — prevent WebView ERR_UNKNOWN_URL_SCHEME crash
            }
            return true;
        }
        if ("intent".equals(scheme)) {
            try {
                Intent intent = Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                if (intent.resolveActivity(getPackageManager()) != null) {
                    startActivity(intent);
                    return true;
                }
                String fallbackUrl = intent.getStringExtra("browser_fallback_url");
                if (fallbackUrl != null && !fallbackUrl.isEmpty() && getBridge() != null && getBridge().getWebView() != null) {
                    getBridge().getWebView().loadUrl(fallbackUrl);
                    return true;
                }
            } catch (Exception ignored) {
                // Ignore malformed or unhandled intent URIs cleanly
            }
            return true;
        }
        return false;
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
