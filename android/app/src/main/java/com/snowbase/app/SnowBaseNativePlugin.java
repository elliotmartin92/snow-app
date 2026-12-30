package com.snowbase.app;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;

import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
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

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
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

    private static final int MAX_SHARE_TEXT_BYTES = 10 * 1024 * 1024;
    private static final int MAX_INLINE_EXTRA_TEXT_BYTES = 256 * 1024;
    private static final String DEFAULT_SHARE_FILENAME = "snowbase-export.txt";

    private final ExecutorService executor = Executors.newFixedThreadPool(4);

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
        AlertScheduler.syncSchedule(ctx);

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
        AlertScheduler.syncSchedule(getContext());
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
        JSObject rawHeaders = call.getObject("headers", null);
        if (url == null || url.isEmpty()) {
            call.reject("Missing url");
            return;
        }
        Map<String, String> headers = null;
        if (rawHeaders != null) {
            headers = new HashMap<>();
            Iterator<String> keys = rawHeaders.keys();
            while (keys.hasNext()) {
                String key = keys.next();
                Object val = rawHeaders.opt(key);
                if (key != null && val instanceof String) {
                    headers.put(key, (String) val);
                }
            }
        }
        final Map<String, String> requestHeaders = headers;
        executor.execute(() -> {
            try {
                AlertEvaluator.HttpResult http = AlertEvaluator.httpGet(url, timeoutMs, requestHeaders);
                JSObject out = new JSObject();
                out.put("status", http.status);
                out.put("body", http.body);
                call.resolve(out);
            } catch (Exception e) {
                call.reject("HTTP request failed: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void shareText(PluginCall call) {
        String text = call.getString("text");
        if (text == null || text.isEmpty()) {
            call.reject("Missing text");
            return;
        }
        if (text.length() > MAX_SHARE_TEXT_BYTES) {
            call.reject("Share text exceeds maximum size");
            return;
        }
        String rawTitle = call.getString("title", "");
        String safeTitle = rawTitle != null ? rawTitle.trim() : "";
        String safeFilename = sanitizeShareFilename(call.getString("filename"));
        String mimeType = inferShareMimeType(safeFilename);
        Context ctx = getContext();

        executor.execute(() -> {
            byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
            if (bytes.length > MAX_SHARE_TEXT_BYTES) {
                call.reject("Share text exceeds maximum size");
                return;
            }

            Uri fileUri = null;
            try {
                File exportsDir = new File(ctx.getCacheDir(), "exports");
                if (!exportsDir.exists() && !exportsDir.mkdirs()) {
                    throw new IOException("Unable to create exports cache directory");
                }
                File outFile = new File(exportsDir, safeFilename);
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    fos.write(bytes);
                }
                fileUri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", outFile);
            } catch (Exception ignored) {
                fileUri = null;
            }

            if (fileUri == null && bytes.length > MAX_INLINE_EXTRA_TEXT_BYTES) {
                call.reject("Failed to write export file and text is too large for inline share");
                return;
            }

            final Uri shareUri = fileUri;
            final boolean includeInlineText = shareUri == null || bytes.length <= MAX_INLINE_EXTRA_TEXT_BYTES;
            Runnable launchChooser = () -> {
                try {
                    Intent sendIntent = new Intent(Intent.ACTION_SEND);
                    if (shareUri != null) {
                        sendIntent.setType(mimeType);
                        sendIntent.putExtra(Intent.EXTRA_STREAM, shareUri);
                        sendIntent.setClipData(ClipData.newRawUri(safeFilename, shareUri));
                        sendIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    } else {
                        sendIntent.setType("text/plain");
                    }
                    if (!safeTitle.isEmpty()) {
                        sendIntent.putExtra(Intent.EXTRA_SUBJECT, safeTitle);
                    }
                    if (includeInlineText) {
                        sendIntent.putExtra(Intent.EXTRA_TEXT, text);
                    }

                    Intent chooser = Intent.createChooser(sendIntent, safeTitle.isEmpty() ? "Share" : safeTitle);
                    if (shareUri != null) {
                        chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    }

                    Activity activity = getActivity();
                    if (activity != null && !activity.isFinishing()) {
                        activity.startActivity(chooser);
                    } else {
                        chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        ctx.startActivity(chooser);
                    }

                    JSObject res = new JSObject();
                    res.put("shared", true);
                    res.put("method", shareUri != null ? "file" : "text");
                    res.put("filename", safeFilename);
                    call.resolve(res);
                } catch (Exception e) {
                    call.reject("Failed to launch share sheet: " + e.getMessage());
                }
            };

            Activity activity = getActivity();
            if (activity != null && !activity.isFinishing()) {
                activity.runOnUiThread(launchChooser);
            } else {
                launchChooser.run();
            }
        });
    }

    private static String sanitizeShareFilename(String raw) {
        if (raw == null) return DEFAULT_SHARE_FILENAME;
        String base = raw.replace('\\', '/');
        int slash = base.lastIndexOf('/');
        if (slash >= 0) {
            base = base.substring(slash + 1);
        }
        String cleaned = base.replaceAll("[^a-zA-Z0-9._-]", "_");
        while (cleaned.startsWith(".")) {
            cleaned = cleaned.substring(1);
        }
        if (cleaned.isEmpty() || ".".equals(cleaned) || "..".equals(cleaned)) {
            return DEFAULT_SHARE_FILENAME;
        }
        if (cleaned.length() > 120) {
            int dot = cleaned.lastIndexOf('.');
            if (dot > 0 && cleaned.length() - dot <= 16) {
                String ext = cleaned.substring(dot);
                String stem = cleaned.substring(0, Math.max(1, 120 - ext.length()));
                cleaned = stem + ext;
            } else {
                cleaned = cleaned.substring(0, 120);
            }
        }
        return cleaned;
    }

    private static String inferShareMimeType(String filename) {
        String lower = filename.toLowerCase(Locale.US);
        if (lower.endsWith(".geojson")) return "application/geo+json";
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".gpx")) return "application/gpx+xml";
        return "text/plain";
    }

    @Override
    protected void handleOnDestroy() {
        executor.shutdownNow();
        super.handleOnDestroy();
    }
}
