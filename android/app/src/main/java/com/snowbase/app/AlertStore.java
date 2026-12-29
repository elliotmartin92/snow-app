package com.snowbase.app;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Native Android SharedPreferences persistence for SnowBase places, preferences,
 * alert cooldown timestamps, and recent alert history.
 * Completely isolated from WebView cookies/cache clearing.
 */
public final class AlertStore {

    private static final String PREFS_FILE = "snowbase_native_store";
    private static final String KEY_PLACES = "places_json";
    private static final String KEY_PREFS = "prefs_json";
    private static final String KEY_COOLDOWNS = "alert_cooldowns_json";
    private static final String KEY_HISTORY = "alert_history_json";
    private static final String KEY_LAST_CHECK_TS = "last_check_ts";
    private static final String KEY_LAST_CHECK_SUMMARY = "last_check_summary";
    private static final int MAX_HISTORY = 25;

    private static final Object LOCK = new Object();

    private AlertStore() {}

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(PREFS_FILE, Context.MODE_PRIVATE);
    }

    public static JSONArray loadPlaces(Context ctx) {
        synchronized (LOCK) {
            String raw = prefs(ctx).getString(KEY_PLACES, null);
            if (raw == null || raw.isEmpty()) return null;
            try {
                return new JSONArray(raw);
            } catch (Exception e) {
                return null;
            }
        }
    }

    public static void savePlaces(Context ctx, JSONArray places) {
        synchronized (LOCK) {
            prefs(ctx).edit().putString(KEY_PLACES, places != null ? places.toString() : "[]").apply();
        }
    }

    public static JSONObject loadPrefs(Context ctx) {
        synchronized (LOCK) {
            String raw = prefs(ctx).getString(KEY_PREFS, null);
            if (raw == null || raw.isEmpty()) return null;
            try {
                return new JSONObject(raw);
            } catch (Exception e) {
                return null;
            }
        }
    }

    public static void savePrefs(Context ctx, JSONObject p) {
        synchronized (LOCK) {
            prefs(ctx).edit().putString(KEY_PREFS, p != null ? p.toString() : "{}").apply();
        }
    }

    public static JSONObject loadCooldowns(Context ctx) {
        synchronized (LOCK) {
            String raw = prefs(ctx).getString(KEY_COOLDOWNS, null);
            if (raw == null || raw.isEmpty()) return new JSONObject();
            try {
                return new JSONObject(raw);
            } catch (Exception e) {
                return new JSONObject();
            }
        }
    }

    public static void setCooldown(Context ctx, String placeId, long tsMs) {
        if (placeId == null || placeId.isEmpty()) return;
        synchronized (LOCK) {
            JSONObject map = loadCooldowns(ctx);
            try {
                map.put(placeId, tsMs);
            } catch (Exception ignored) {}
            prefs(ctx).edit().putString(KEY_COOLDOWNS, map.toString()).apply();
        }
    }

    public static JSONArray loadHistory(Context ctx) {
        synchronized (LOCK) {
            String raw = prefs(ctx).getString(KEY_HISTORY, null);
            if (raw == null || raw.isEmpty()) return new JSONArray();
            try {
                return new JSONArray(raw);
            } catch (Exception e) {
                return new JSONArray();
            }
        }
    }

    public static void appendHistory(Context ctx, String placeId, String placeName, String title, String body, long tsMs) {
        synchronized (LOCK) {
            JSONArray prev = loadHistory(ctx);
            JSONArray next = new JSONArray();
            try {
                JSONObject item = new JSONObject();
                item.put("placeId", placeId != null ? placeId : "");
                item.put("placeName", placeName != null ? placeName : "");
                item.put("title", title != null ? title : "");
                item.put("body", body != null ? body : "");
                item.put("ts", tsMs);
                next.put(item);
                for (int i = 0; i < prev.length() && next.length() < MAX_HISTORY; i++) {
                    next.put(prev.get(i));
                }
            } catch (Exception ignored) {}
            prefs(ctx).edit().putString(KEY_HISTORY, next.toString()).apply();
        }
    }

    public static long getLastCheckTs(Context ctx) {
        synchronized (LOCK) {
            return prefs(ctx).getLong(KEY_LAST_CHECK_TS, 0L);
        }
    }

    public static String getLastCheckSummary(Context ctx) {
        synchronized (LOCK) {
            return prefs(ctx).getString(KEY_LAST_CHECK_SUMMARY, "");
        }
    }

    public static void setLastCheck(Context ctx, long tsMs, String summary) {
        synchronized (LOCK) {
            prefs(ctx).edit()
                    .putLong(KEY_LAST_CHECK_TS, tsMs)
                    .putString(KEY_LAST_CHECK_SUMMARY, summary != null ? summary : "")
                    .apply();
        }
    }

    public static JSONObject getStatusSnapshot(Context ctx, String permStatus, boolean scheduled) {
        JSONObject out = new JSONObject();
        try {
            out.put("lastCheckTs", getLastCheckTs(ctx));
            out.put("lastCheckSummary", getLastCheckSummary(ctx));
            out.put("history", loadHistory(ctx));
            out.put("cooldowns", loadCooldowns(ctx));
            out.put("notificationPermission", permStatus);
            out.put("scheduled", scheduled);
        } catch (Exception ignored) {}
        return out;
    }
}
