package com.snowbase.app;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Fetches live forecast and base-depth data for opted-in sites, evaluates
 * per-site compound rules (next 48h snow > threshold AND current base >= minimum),
 * and posts Android notifications with cooldown deduplication.
 */
public final class AlertEvaluator {

    private static final String NOAA_BASE =
            "https://mapservices.weather.noaa.gov/raster/rest/services/snow/NOHRSC_Snow_Analysis/MapServer";
    private static final String BRISTOL_WP_URL =
            "https://www.bristolmountain.com/wp-json/wp/v2/pages/104";
    private static final String HOLIDAY_VALLEY_URL =
            "https://www.holidayvalley.com/snow-report/";
    private static final String[] ENSEMBLE_MODELS = {
            "gfs_seamless", "ecmwf_ifs025", "icon_seamless", "gem_seamless"
    };
    private static final String ENSEMBLE_MODELS_PARAM =
            "gfs_seamless,ecmwf_ifs025,icon_seamless,gem_seamless";
    private static final int MAX_BODY_BYTES = 2 * 1024 * 1024;

    private static final Pattern NUMBER_PATTERN = Pattern.compile("\\d+(?:\\.\\d+)?");
    private static final Pattern HV_BASE_BOX = Pattern.compile("(?is)base\\s*depth.*?class=\"big-number\"[^>]*>([^<]+)<");
    private static final Pattern BRISTOL_BASE = Pattern.compile(
            "(?i)\\b(?:base\\s*depth\\s*[:\\-]?\\s*(\\d+(?:\\.\\d+)?)(?:\\s*(?:\"|″|in\\.?|inches))?(?:\\s*(?:[-–]|to)\\s*(\\d+(?:\\.\\d+)?)(?:\\s*(?:\"|″|in\\.?|inches))?)?|base\\s*[:\\-]?\\s*(\\d+(?:\\.\\d+)?)\\s*(?:\"|″|in\\.?|inches)(?:\\s*(?:[-–]|to)\\s*(\\d+(?:\\.\\d+)?)\\s*(?:\"|″|in\\.?|inches)?)?)"
    );

    private AlertEvaluator() {}

    public static final class HttpResult {
        public final int status;
        public final String body;

        public HttpResult(int status, String body) {
            this.status = status;
            this.body = body;
        }
    }

    private static final String DEFAULT_ACCEPT_HEADER =
            "application/json,text/html,text/plain;q=0.9,*/*;q=0.8";

    public static HttpResult httpGet(String rawUrl, int timeoutMs) throws Exception {
        return httpGet(rawUrl, timeoutMs, null);
    }

    public static HttpResult httpGet(String rawUrl, int timeoutMs, Map<String, String> headers) throws Exception {
        URL url = new URL(rawUrl);
        if (!"https".equalsIgnoreCase(url.getProtocol())) {
            throw new IllegalArgumentException("Only HTTPS URLs are allowed");
        }
        int safeTimeout = Math.max(2000, Math.min(20000, timeoutMs));
        HttpURLConnection conn = (HttpURLConnection) url.openConnection();
        conn.setRequestMethod("GET");
        conn.setConnectTimeout(safeTimeout);
        conn.setReadTimeout(safeTimeout);
        conn.setInstanceFollowRedirects(true);
        conn.setRequestProperty("User-Agent", "SnowBaseAndroid/1.0");
        conn.setRequestProperty("Accept", DEFAULT_ACCEPT_HEADER);

        if (headers != null && !headers.isEmpty()) {
            for (Map.Entry<String, String> entry : headers.entrySet()) {
                String rawKey = entry.getKey();
                String rawVal = entry.getValue();
                if (rawKey == null || rawVal == null) continue;
                String key = rawKey.trim().toLowerCase(Locale.US);
                String val = rawVal.trim();
                if (val.isEmpty() || val.indexOf('\r') >= 0 || val.indexOf('\n') >= 0) continue;
                switch (key) {
                    case "accept":
                        conn.setRequestProperty("Accept", val);
                        break;
                    case "if-none-match":
                        conn.setRequestProperty("If-None-Match", val);
                        break;
                    case "if-modified-since":
                        conn.setRequestProperty("If-Modified-Since", val);
                        break;
                    default:
                        break;
                }
            }
        }

        try {
            int code = conn.getResponseCode();
            InputStream stream = (code >= 200 && code < 400) ? conn.getInputStream() : conn.getErrorStream();
            String body = stream != null ? readLimitedUtf8(stream, MAX_BODY_BYTES) : "";
            return new HttpResult(code, body);
        } finally {
            conn.disconnect();
        }
    }

    private static String readLimitedUtf8(InputStream in, int maxBytes) throws Exception {
        try (InputStream is = in; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int total = 0;
            int n;
            while ((n = is.read(buf)) != -1) {
                int toWrite = Math.min(n, maxBytes - total);
                if (toWrite > 0) {
                    out.write(buf, 0, toWrite);
                    total += toWrite;
                }
                if (total >= maxBytes) break;
            }
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    public static JSONObject runCheck(Context ctx, boolean ignoreCooldown) throws Exception {
        long nowMs = System.currentTimeMillis();
        JSONArray places = AlertStore.loadPlaces(ctx);
        JSONObject prefs = AlertStore.loadPrefs(ctx);
        String model = prefs != null ? prefs.optString("model", "best_match") : "best_match";
        if (model == null || model.isEmpty()) model = "best_match";
        boolean metric = prefs != null && "met".equalsIgnoreCase(prefs.optString("unit", "imp"));

        List<JSONObject> optedIn = new ArrayList<>();
        if (places != null) {
            for (int i = 0; i < places.length(); i++) {
                JSONObject p = places.optJSONObject(i);
                if (p == null) continue;
                JSONObject alert = p.optJSONObject("alert");
                if (alert != null && alert.optBoolean("enabled", false)) {
                    optedIn.add(p);
                }
            }
        }

        JSONObject summaryOut = new JSONObject();
        JSONArray resultsArr = new JSONArray();

        if (optedIn.isEmpty()) {
            String msg = "No sites opted in for alerts.";
            AlertStore.setLastCheck(ctx, nowMs, msg);
            summaryOut.put("checked", 0);
            summaryOut.put("triggered", 0);
            summaryOut.put("results", resultsArr);
            summaryOut.put("lastCheckTs", nowMs);
            summaryOut.put("lastCheckSummary", msg);
            return summaryOut;
        }

        // Batch Open-Meteo call for all opted-in places
        boolean isEnsemble = "ensemble".equalsIgnoreCase(model);
        JSONArray omBatch = fetchOpenMeteoBatch(optedIn, model);
        Map<String, Double> resortCache = new HashMap<>();
        JSONObject cooldowns = AlertStore.loadCooldowns(ctx);

        int triggeredCount = 0;
        int matchedCount = 0;

        for (int i = 0; i < optedIn.size(); i++) {
            JSONObject place = optedIn.get(i);
            String id = place.optString("id", "spot-" + i);
            String name = place.optString("name", "Saved Spot");
            double lat = place.optDouble("lat", Double.NaN);
            double lon = place.optDouble("lon", Double.NaN);
            String reportKey = place.optString("reportKey", "");
            JSONObject rawAlert = place.optJSONObject("alert");

            AlertRuleLogic.Rule rule = new AlertRuleLogic.Rule(
                    true,
                    rawAlert != null ? rawAlert.optDouble("minSnow48In", AlertRuleLogic.DEFAULT_MIN_SNOW_48_IN) : AlertRuleLogic.DEFAULT_MIN_SNOW_48_IN,
                    rawAlert != null ? rawAlert.optDouble("minBaseIn", AlertRuleLogic.DEFAULT_MIN_BASE_IN) : AlertRuleLogic.DEFAULT_MIN_BASE_IN,
                    rawAlert != null ? rawAlert.optString("baseSource", AlertRuleLogic.DEFAULT_BASE_SOURCE) : AlertRuleLogic.DEFAULT_BASE_SOURCE,
                    rawAlert != null ? rawAlert.optInt("cooldownHours", AlertRuleLogic.DEFAULT_COOLDOWN_HOURS) : AlertRuleLogic.DEFAULT_COOLDOWN_HOURS
            );

            JSONObject omRaw = (omBatch != null && i < omBatch.length()) ? omBatch.optJSONObject(i) : null;
            Double omDepthIn = null;
            Double snow48In = null;
            boolean rainRisk48 = false;

            if (omRaw != null) {
                JSONObject cur = omRaw.optJSONObject("current");
                if (cur != null && !cur.isNull("snow_depth")) {
                    double sdM = cur.optDouble("snow_depth", Double.NaN);
                    if (Double.isFinite(sdM)) omDepthIn = sdM * AlertRuleLogic.METERS_TO_INCHES;
                }
                double elevMVal = omRaw.optDouble("elevation", Double.NaN);
                Double elevM = Double.isFinite(elevMVal) ? elevMVal : null;

                JSONObject daily = omRaw.optJSONObject("daily");
                JSONObject hourly = omRaw.optJSONObject("hourly");
                if (isEnsemble) {
                    if (omDepthIn == null && hourly != null) {
                        int curIdx = findCurrentHourIndex(hourly, cur, omRaw.optDouble("utc_offset_seconds", Double.NaN));
                        List<Double> depthValsM = new ArrayList<>(ENSEMBLE_MODELS.length);
                        for (String m : ENSEMBLE_MODELS) {
                            JSONArray sdArr = hourly.optJSONArray("snow_depth_" + m);
                            if (sdArr != null && curIdx >= 0 && curIdx < sdArr.length() && !sdArr.isNull(curIdx)) {
                                double sdM = sdArr.optDouble(curIdx, Double.NaN);
                                if (Double.isFinite(sdM)) depthValsM.add(sdM);
                            }
                        }
                        Double medDepthM = AlertRuleLogic.median(depthValsM);
                        if (medDepthM != null) omDepthIn = medDepthM * AlertRuleLogic.METERS_TO_INCHES;
                    }

                    if (daily != null) {
                        List<Double> memberSnowCm = new ArrayList<>(ENSEMBLE_MODELS.length);
                        int rainVotes = 0;
                        int memberCount = 0;
                        for (String m : ENSEMBLE_MODELS) {
                            Model48Eval member = evaluateDaily48(daily, hourly, elevM, "_" + m);
                            if (member.sawAny) {
                                memberSnowCm.add(member.snowCm);
                                if (member.rainRisk48) rainVotes++;
                                memberCount++;
                            }
                        }
                        if (memberCount > 0) {
                            Double medSnowCm = AlertRuleLogic.median(memberSnowCm);
                            if (medSnowCm != null) snow48In = medSnowCm * AlertRuleLogic.CM_TO_INCHES;
                            rainRisk48 = rainVotes >= (memberCount + 1) / 2;
                        } else {
                            Model48Eval single = evaluateDaily48(daily, hourly, elevM, "");
                            if (single.sawAny) snow48In = single.snowCm * AlertRuleLogic.CM_TO_INCHES;
                            rainRisk48 = single.rainRisk48;
                        }
                    }
                } else if (daily != null) {
                    Model48Eval single = evaluateDaily48(daily, hourly, elevM, "");
                    if (single.sawAny) snow48In = single.snowCm * AlertRuleLogic.CM_TO_INCHES;
                    rainRisk48 = single.rainRisk48;
                }
            }

            Double resortIn = null;
            if (!reportKey.isEmpty() && ("best".equals(rule.baseSource) || "resort".equals(rule.baseSource))) {
                if (!resortCache.containsKey(reportKey)) {
                    resortCache.put(reportKey, fetchResortBaseIn(reportKey));
                }
                resortIn = resortCache.get(reportKey);
            }

            Double snodasIn = null;
            boolean needsSnodas = "snodas".equals(rule.baseSource) || ("best".equals(rule.baseSource) && resortIn == null);
            if (needsSnodas && Double.isFinite(lat) && Double.isFinite(lon)) {
                snodasIn = fetchSnodasDepthIn(lat, lon);
            }

            AlertRuleLogic.BasePick picked = AlertRuleLogic.pickBase(rule.baseSource, resortIn, snodasIn, omDepthIn);
            long lastTs = cooldowns.optLong(id, 0L);
            AlertRuleLogic.EvalResult eval = AlertRuleLogic.evaluate(
                    rule, picked, snow48In, rainRisk48, lastTs, nowMs, ignoreCooldown
            );

            if (eval.conditionsMet) matchedCount++;

            boolean notified = false;
            if (eval.shouldNotify) {
                String title = String.format(Locale.US, "Snow Alert: %s (+%s / 48h)",
                        name, AlertRuleLogic.formatDepth(eval.snow48In, metric));
                String body = String.format(Locale.US,
                        "Base is %s (%s) and next 48h forecasts %s (rule: > %s when base >= %s).%s",
                        AlertRuleLogic.formatDepth(eval.baseIn, metric),
                        eval.baseSourceLabel,
                        AlertRuleLogic.formatDepth(eval.snow48In, metric),
                        AlertRuleLogic.formatDepth(rule.minSnow48In, metric),
                        AlertRuleLogic.formatDepth(rule.minBaseIn, metric),
                        eval.rainRisk48 ? " Watch freezing level — rain risk in 48h window." : ""
                );
                int notifId = 1000 + Math.abs(id.hashCode() % 50000);
                notified = AlertScheduler.postNotification(ctx, notifId, title, body);
                if (notified) {
                    AlertStore.setCooldown(ctx, id, nowMs);
                    AlertStore.appendHistory(ctx, id, name, title, body, nowMs);
                    triggeredCount++;
                }
            }

            JSONObject row = new JSONObject();
            row.put("id", id);
            row.put("name", name);
            row.put("reason", notified ? "Notified" : eval.reason);
            row.put("conditionsMet", eval.conditionsMet);
            row.put("notified", notified);
            row.put("baseIn", eval.baseIn != null ? eval.baseIn : JSONObject.NULL);
            row.put("baseSource", eval.baseSourceLabel);
            row.put("snow48In", eval.snow48In != null ? eval.snow48In : JSONObject.NULL);
            row.put("rainRisk48", eval.rainRisk48);
            resultsArr.put(row);
        }

        String summary = String.format(Locale.US,
                "Checked %d opted-in %s · %d matched · %d sent",
                optedIn.size(), optedIn.size() == 1 ? "site" : "sites", matchedCount, triggeredCount);
        AlertStore.setLastCheck(ctx, nowMs, summary);

        summaryOut.put("checked", optedIn.size());
        summaryOut.put("matched", matchedCount);
        summaryOut.put("triggered", triggeredCount);
        summaryOut.put("results", resultsArr);
        summaryOut.put("lastCheckTs", nowMs);
        summaryOut.put("lastCheckSummary", summary);
        return summaryOut;
    }

    private static JSONArray fetchOpenMeteoBatch(List<JSONObject> places, String model) throws Exception {
        StringBuilder lats = new StringBuilder();
        StringBuilder lons = new StringBuilder();
        for (int i = 0; i < places.size(); i++) {
            if (i > 0) {
                lats.append(',');
                lons.append(',');
            }
            JSONObject p = places.get(i);
            lats.append(String.format(Locale.US, "%.4f", p.optDouble("lat", 0.0)));
            lons.append(String.format(Locale.US, "%.4f", p.optDouble("lon", 0.0)));
        }

        boolean isEnsemble = "ensemble".equalsIgnoreCase(model);
        String modelsParam = isEnsemble ? ENSEMBLE_MODELS_PARAM : model;
        String hourlyParam = isEnsemble ? "freezing_level_height,snow_depth" : "freezing_level_height";

        String url = "https://api.open-meteo.com/v1/forecast"
                + "?latitude=" + URLEncoder.encode(lats.toString(), "UTF-8")
                + "&longitude=" + URLEncoder.encode(lons.toString(), "UTF-8")
                + "&current=snow_depth"
                + "&hourly=" + hourlyParam
                + "&daily=snowfall_sum,precipitation_sum,temperature_2m_max"
                + "&forecast_days=2"
                + "&timezone=auto"
                + "&models=" + URLEncoder.encode(modelsParam, "UTF-8");

        HttpResult res = httpGet(url, 12000);
        if (res.status < 200 || res.status >= 300) {
            throw new Exception("Open-Meteo HTTP " + res.status);
        }
        String trimmed = res.body.trim();
        if (trimmed.startsWith("[")) {
            return new JSONArray(trimmed);
        }
        JSONArray arr = new JSONArray();
        arr.put(new JSONObject(trimmed));
        return arr;
    }

    private static final class Model48Eval {
        final double snowCm;
        final boolean sawAny;
        final boolean rainRisk48;

        Model48Eval(double snowCm, boolean sawAny, boolean rainRisk48) {
            this.snowCm = snowCm;
            this.sawAny = sawAny;
            this.rainRisk48 = rainRisk48;
        }
    }

    private static Model48Eval evaluateDaily48(JSONObject daily, JSONObject hourly, Double elevM, String suffix) {
        JSONArray sfArr = daily.optJSONArray("snowfall_sum" + suffix);
        JSONArray prArr = daily.optJSONArray("precipitation_sum" + suffix);
        JSONArray txArr = daily.optJSONArray("temperature_2m_max" + suffix);
        JSONArray dTimes = daily.optJSONArray("time");
        double sumCm = 0.0;
        boolean sawAny = false;
        boolean rainRisk48 = false;
        int dayLimit = sfArr != null ? Math.min(2, sfArr.length()) : 0;
        for (int d = 0; d < dayLimit; d++) {
            double sf = sfArr.optDouble(d, Double.NaN);
            if (Double.isFinite(sf)) {
                sumCm += sf;
                sawAny = true;
            }
            double pr = (prArr != null && d < prArr.length()) ? prArr.optDouble(d, 0.0) : 0.0;
            double txVal = (txArr != null && d < txArr.length()) ? txArr.optDouble(d, Double.NaN) : Double.NaN;
            Double tMaxC = Double.isFinite(txVal) ? txVal : null;
            String dayIso = (dTimes != null && d < dTimes.length()) ? dTimes.optString(d, "") : "";
            Double avgFreezeM = computeAvgFreezeForDate(hourly, dayIso, "freezing_level_height" + suffix);
            if (AlertRuleLogic.isRainRiskDay(Double.isFinite(sf) ? sf : 0.0, Double.isFinite(pr) ? pr : 0.0, tMaxC, elevM, avgFreezeM)) {
                rainRisk48 = true;
            }
        }
        return new Model48Eval(sumCm, sawAny, rainRisk48);
    }

    private static int findCurrentHourIndex(JSONObject hourly, JSONObject cur, double utcOffsetSeconds) {
        JSONArray times = hourly != null ? hourly.optJSONArray("time") : null;
        if (times == null || times.length() == 0) return 0;

        String targetPrefix = "";
        String curTime = cur != null ? cur.optString("time", "") : "";
        if (curTime.length() >= 13) {
            targetPrefix = curTime.substring(0, 13);
        } else if (Double.isFinite(utcOffsetSeconds)) {
            SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd'T'HH", Locale.US);
            sdf.setTimeZone(TimeZone.getTimeZone("UTC"));
            targetPrefix = sdf.format(new Date(System.currentTimeMillis() + (long) (utcOffsetSeconds * 1000.0)));
        }

        if (!targetPrefix.isEmpty()) {
            int best = -1;
            for (int i = 0; i < times.length(); i++) {
                String t = times.optString(i, "");
                if (t.startsWith(targetPrefix)) return i;
                if (t.length() >= 13 && t.substring(0, 13).compareTo(targetPrefix) <= 0) {
                    best = i;
                }
            }
            if (best >= 0) return best;
        }
        return 0;
    }

    private static Double computeAvgFreezeForDate(JSONObject hourly, String dateIso, String fieldName) {
        if (hourly == null || dateIso == null || dateIso.isEmpty()) return null;
        JSONArray times = hourly.optJSONArray("time");
        JSONArray flArr = hourly.optJSONArray(fieldName);
        if (times == null || flArr == null) return null;
        double sum = 0.0;
        int count = 0;
        int len = Math.min(times.length(), flArr.length());
        for (int i = 0; i < len; i++) {
            String t = times.optString(i, "");
            if (t.startsWith(dateIso) && !flArr.isNull(i)) {
                double v = flArr.optDouble(i, Double.NaN);
                if (Double.isFinite(v)) {
                    sum += v;
                    count++;
                }
            }
        }
        return count > 0 ? (sum / count) : null;
    }

    private static Double fetchSnodasDepthIn(double lat, double lon) {
        try {
            String extent = String.format(Locale.US, "%.4f,%.4f,%.4f,%.4f",
                    lon - 0.05, lat - 0.05, lon + 0.05, lat + 0.05);
            String geom = String.format(Locale.US,
                    "{\"x\":%.5f,\"y\":%.5f,\"spatialReference\":{\"wkid\":4326}}", lon, lat);
            String url = NOAA_BASE + "/identify?f=json"
                    + "&geometry=" + URLEncoder.encode(geom, "UTF-8")
                    + "&geometryType=esriGeometryPoint"
                    + "&sr=4326&layers=all:0,4&tolerance=1"
                    + "&mapExtent=" + URLEncoder.encode(extent, "UTF-8")
                    + "&imageDisplay=400,400,96&returnGeometry=false";
            HttpResult res = httpGet(url, 10000);
            if (res.status < 200 || res.status >= 300) return null;
            JSONObject json = new JSONObject(res.body);
            JSONArray results = json.optJSONArray("results");
            if (results == null) return null;
            for (int i = 0; i < results.length(); i++) {
                JSONObject r = results.optJSONObject(i);
                if (r != null && r.optInt("layerId", -1) == 3) {
                    JSONObject attrs = r.optJSONObject("attributes");
                    if (attrs == null) continue;
                    String val = attrs.optString("Service Pixel Value", "").trim().toLowerCase(Locale.US);
                    if (val.isEmpty() || "nodata".equals(val) || "null".equals(val) || "nan".equals(val)) return null;
                    double depthM = Double.parseDouble(val);
                    if (Double.isFinite(depthM) && depthM >= 0 && depthM <= 5000) {
                        return depthM * AlertRuleLogic.METERS_TO_INCHES;
                    }
                }
            }
        } catch (Exception ignored) {}
        return null;
    }

    private static Double fetchResortBaseIn(String reportKey) {
        try {
            if ("holiday_valley".equals(reportKey)) {
                HttpResult res = httpGet(HOLIDAY_VALLEY_URL, 10000);
                if (res.status < 200 || res.status >= 300) return null;
                Matcher m = HV_BASE_BOX.matcher(res.body);
                if (m.find()) {
                    return parseMaxInches(m.group(1));
                }
            } else if ("bristol".equals(reportKey)) {
                HttpResult res = httpGet(BRISTOL_WP_URL, 10000);
                if (res.status < 200 || res.status >= 300) return null;
                JSONObject json = new JSONObject(res.body);
                JSONObject content = json.optJSONObject("content");
                String rendered = content != null ? content.optString("rendered", "") : "";
                String stripped = rendered.replaceAll("(?s)<script[^>]*>.*?</script>", " ")
                        .replaceAll("(?s)<style[^>]*>.*?</style>", " ")
                        .replaceAll("<[^>]+>", " ");
                Matcher m = BRISTOL_BASE.matcher(stripped);
                if (m.find()) {
                    return parseMaxInches(m.group(0));
                }
            }
        } catch (Exception ignored) {}
        return null;
    }

    private static Double parseMaxInches(String raw) {
        if (raw == null) return null;
        Matcher m = NUMBER_PATTERN.matcher(raw);
        Double max = null;
        while (m.find()) {
            double v = Double.parseDouble(m.group());
            if (Double.isFinite(v) && (max == null || v > max)) {
                max = v;
            }
        }
        return max;
    }
}
