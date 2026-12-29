package com.snowbase.app;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;

import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.work.WorkInfo;
import androidx.work.WorkManager;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Native Capacitor bridge for SnowBase:
 * - SharedPreferences persistence (survives clearing browser/WebView cookies)
 * - Native HTTPS GET (avoids CORS / Origin: null issues on NOAA SNODAS & resorts)
 * - Per-site alert checks, test notifications, and Android 13+ permission prompts
 */
@CapacitorPlugin(
        name = "SnowBaseNative",
        permissions = {
                @Permission(
                        alias = "notifications",
                        strings = { Manifest.permission.POST_NOTIFICATIONS }
                )
        }
)
public class SnowBaseNativePlugin extends Plugin {

    private final ExecutorService executor = Executors.newCachedThreadPool();

    private String getNotificationPermissionStatus() {
        Context ctx = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            boolean granted = ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS)
                    == PackageManager.PERMISSION_GRANTED;
            return granted ? "granted" : "prompt";
        }
        return NotificationManagerCompat.from(ctx).areNotificationsEnabled() ? "granted" : "denied";
    }

    private boolean isWorkScheduled() {
        try {
            List<WorkInfo> infos = WorkManager.getInstance(getContext())
                    .getWorkInfosForUniqueWork(AlertScheduler.WORK_NAME).get();
            if (infos == null) return false;
            for (WorkInfo info : infos) {
                if (info.getState() == WorkInfo.State.ENQUEUED || info.getState() == WorkInfo.State.RUNNING) {
                    return true;
                }
            }
        } catch (Exception ignored) {}
        return false;
    }

    @PluginMethod
    public void loadState(PluginCall call) {
        Context ctx = getContext();
        AlertScheduler.ensureChannel(ctx);
        AlertScheduler.ensureScheduled(ctx);

        executor.execute(() -> {
            JSObject out = new JSObject();
            JSONArray places = AlertStore.loadPlaces(ctx);
            JSONObject prefs = AlertStore.loadPrefs(ctx);
            JSONObject status = AlertStore.getStatusSnapshot(ctx, getNotificationPermissionStatus(), isWorkScheduled());

            try {
                out.put("places", places != null ? places : JSONObject.NULL);
                out.put("prefs", prefs != null ? prefs : JSONObject.NULL);
                out.put("alertStatus", status);
                out.put("notificationPermission", getNotificationPermissionStatus());
                call.resolve(out);
            } catch (Exception e) {
                call.reject("Failed to load native state: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void savePlaces(PluginCall call) {
        JSArray places = call.getArray("places");
        if (places == null) {
            call.reject("Missing places array");
            return;
        }
        AlertStore.savePlaces(getContext(), places);
        AlertScheduler.ensureScheduled(getContext());
        call.resolve();
    }

    @PluginMethod
    public void savePrefs(PluginCall call) {
        JSObject prefs = call.getObject("prefs");
        if (prefs == null) {
            call.reject("Missing prefs object");
            return;
        }
        AlertStore.savePrefs(getContext(), prefs);
        call.resolve();
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        AlertScheduler.ensureChannel(getContext());
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            JSObject res = new JSObject();
            res.put("status", getNotificationPermissionStatus());
            call.resolve(res);
            return;
        }
        if (getPermissionState("notifications") == PermissionState.GRANTED) {
            JSObject res = new JSObject();
            res.put("status", "granted");
            call.resolve(res);
            return;
        }
        requestPermissionForAlias("notifications", call, "notificationsPermsCallback");
    }

    @PermissionCallback
    private void notificationsPermsCallback(PluginCall call) {
        JSObject res = new JSObject();
        res.put("status", getNotificationPermissionStatus());
        call.resolve(res);
    }

    @PluginMethod
    public void getAlertStatus(PluginCall call) {
        Context ctx = getContext();
        executor.execute(() -> {
            JSONObject status = AlertStore.getStatusSnapshot(ctx, getNotificationPermissionStatus(), isWorkScheduled());
            try {
                call.resolve(JSObject.fromJSONObject(status));
            } catch (Exception e) {
                call.reject("Failed to build alert status: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void checkAlertsNow(PluginCall call) {
        boolean ignoreCooldown = call.getBoolean("ignoreCooldown", false);
        Context ctx = getContext();
        executor.execute(() -> {
            try {
                JSONObject res = AlertEvaluator.runCheck(ctx, ignoreCooldown);
                call.resolve(JSObject.fromJSONObject(res));
            } catch (Exception e) {
                call.reject("Alert check failed: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void sendTestAlert(PluginCall call) {
        Context ctx = getContext();
        String title = "SnowBase Test Alert";
        String body = "Notifications are working! Opted-in sites check every 3 hours for your base + 48h snow thresholds.";
        boolean ok = AlertScheduler.postNotification(ctx, 999, title, body);
        if (ok) {
            AlertStore.appendHistory(ctx, "test", "Test Alert", title, body, System.currentTimeMillis());
            JSObject res = new JSObject();
            res.put("sent", true);
            call.resolve(res);
        } else {
            call.reject("Notifications are blocked — allow notifications for SnowBase in Android Settings.");
        }
    }

    @PluginMethod
    public void httpGet(PluginCall call) {
        String url = call.getString("url");
        int timeoutMs = call.getInt("timeoutMs", 10000);
        if (url == null || url.isEmpty()) {
            call.reject("Missing url");
            return;
        }
        executor.execute(() -> {
            try {
                AlertEvaluator.HttpResult http = AlertEvaluator.httpGet(url, timeoutMs);
                JSObject out = new JSObject();
                out.put("status", http.status);
                out.put("body", http.body);
                call.resolve(out);
            } catch (Exception e) {
                call.reject("HTTP request failed: " + e.getMessage());
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        executor.shutdownNow();
        super.handleOnDestroy();
    }
}
