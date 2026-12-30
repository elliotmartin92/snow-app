package com.snowbase.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.concurrent.TimeUnit;

/**
 * Schedules the periodic background WorkManager check and manages the Android
 * notification channel for SnowBase alerts.
 */
public final class AlertScheduler {

    public static final String CHANNEL_ID = "snow_alerts";
    public static final String WORK_NAME = "snowbase_alert_check_periodic";

    private AlertScheduler() {}

    public static void ensureChannel(Context ctx) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(
                    CHANNEL_ID,
                    "Snow Alerts",
                    NotificationManager.IMPORTANCE_HIGH
            );
            ch.setDescription("Alerts when opted-in sites meet both your current base and 48-hour snowfall thresholds.");
            ch.enableVibration(true);
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.createNotificationChannel(ch);
            }
        }
    }

    public static boolean hasEnabledAlerts(Context ctx) {
        JSONArray places = AlertStore.loadPlaces(ctx);
        if (places == null || places.length() == 0) {
            return false;
        }
        for (int i = 0; i < places.length(); i++) {
            JSONObject place = places.optJSONObject(i);
            if (place == null) continue;
            JSONObject alert = place.optJSONObject("alert");
            if (alert != null && alert.optBoolean("enabled", false)) {
                return true;
            }
        }
        return false;
    }

    public static boolean syncSchedule(Context ctx) {
        WorkManager wm = WorkManager.getInstance(ctx.getApplicationContext());
        if (!hasEnabledAlerts(ctx)) {
            wm.cancelUniqueWork(WORK_NAME);
            return false;
        }

        Constraints constraints = new Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build();

        PeriodicWorkRequest req = new PeriodicWorkRequest.Builder(
                AlertWorker.class,
                3, TimeUnit.HOURS,
                30, TimeUnit.MINUTES
        )
                .setConstraints(constraints)
                .build();

        wm.enqueueUniquePeriodicWork(
                WORK_NAME,
                ExistingPeriodicWorkPolicy.KEEP,
                req
        );
        return true;
    }

    public static void ensureScheduled(Context ctx) {
        syncSchedule(ctx);
    }

    public static boolean postNotification(Context ctx, int notificationId, String title, String body) {
        ensureChannel(ctx);
        if (!NotificationManagerCompat.from(ctx).areNotificationsEnabled()) {
            return false;
        }

        Intent intent = new Intent(ctx, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pi = PendingIntent.getActivity(ctx, notificationId, intent, flags);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(ctx, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_snow)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setAutoCancel(true)
                .setContentIntent(pi);

        try {
            NotificationManagerCompat.from(ctx).notify(notificationId, builder.build());
            return true;
        } catch (SecurityException se) {
            return false;
        }
    }
}
