package com.snowbase.app;

/**
 * Pure Java evaluation helpers for SnowBase per-site opt-in snow alerts.
 * Kept free of Android framework dependencies so it can be unit-tested with JUnit.
 */
public final class AlertRuleLogic {

    public static final double METERS_TO_INCHES = 39.3700787;
    public static final double CM_TO_INCHES = 0.393700787;

    public static final double DEFAULT_MIN_SNOW_48_IN = 6.0;
    public static final double DEFAULT_MIN_BASE_IN = 6.0;
    public static final int DEFAULT_COOLDOWN_HOURS = 24;
    public static final String DEFAULT_BASE_SOURCE = "best";

    private AlertRuleLogic() {}

    public static final class Rule {
        public final boolean enabled;
        public final double minSnow48In;
        public final double minBaseIn;
        public final String baseSource;
        public final int cooldownHours;

        public Rule(boolean enabled, double minSnow48In, double minBaseIn, String baseSource, int cooldownHours) {
            this.enabled = enabled;
            this.minSnow48In = (Double.isFinite(minSnow48In) && minSnow48In > 0) ? minSnow48In : DEFAULT_MIN_SNOW_48_IN;
            this.minBaseIn = (Double.isFinite(minBaseIn) && minBaseIn >= 0) ? minBaseIn : DEFAULT_MIN_BASE_IN;
            this.baseSource = normalizeBaseSource(baseSource);
            this.cooldownHours = cooldownHours >= 1 ? cooldownHours : DEFAULT_COOLDOWN_HOURS;
        }
    }

    public static final class BasePick {
        public final Double inches;
        public final String label;

        public BasePick(Double inches, String label) {
            this.inches = inches;
            this.label = label;
        }
    }

    public static final class EvalResult {
        public final boolean enabled;
        public final boolean conditionsMet;
        public final boolean inCooldown;
        public final boolean shouldNotify;
        public final Double baseIn;
        public final String baseSourceLabel;
        public final Double snow48In;
        public final boolean rainRisk48;
        public final String reason;

        public EvalResult(
                boolean enabled,
                boolean conditionsMet,
                boolean inCooldown,
                boolean shouldNotify,
                Double baseIn,
                String baseSourceLabel,
                Double snow48In,
                boolean rainRisk48,
                String reason
        ) {
            this.enabled = enabled;
            this.conditionsMet = conditionsMet;
            this.inCooldown = inCooldown;
            this.shouldNotify = shouldNotify;
            this.baseIn = baseIn;
            this.baseSourceLabel = baseSourceLabel;
            this.snow48In = snow48In;
            this.rainRisk48 = rainRisk48;
            this.reason = reason;
        }
    }

    public static String normalizeBaseSource(String raw) {
        if (raw == null) return DEFAULT_BASE_SOURCE;
        switch (raw) {
            case "snodas":
            case "open_meteo":
            case "resort":
            case "best":
                return raw;
            default:
                return DEFAULT_BASE_SOURCE;
        }
    }

    public static BasePick pickBase(String source, Double resortIn, Double snodasIn, Double openMeteoIn) {
        String s = normalizeBaseSource(source);
        if ("resort".equals(s)) {
            return new BasePick(resortIn, resortIn != null ? "Official resort" : "Official resort (N/A)");
        }
        if ("snodas".equals(s)) {
            return new BasePick(snodasIn, snodasIn != null ? "SNODAS" : "SNODAS (N/A)");
        }
        if ("open_meteo".equals(s)) {
            return new BasePick(openMeteoIn, openMeteoIn != null ? "Open-Meteo" : "Open-Meteo (N/A)");
        }
        if (resortIn != null) return new BasePick(resortIn, "Official resort");
        if (snodasIn != null) return new BasePick(snodasIn, "SNODAS");
        if (openMeteoIn != null) return new BasePick(openMeteoIn, "Open-Meteo");
        return new BasePick(null, "Unavailable");
    }

    public static EvalResult evaluate(
            Rule rule,
            BasePick base,
            Double snow48In,
            boolean rainRisk48,
            long lastAlertTsMs,
            long nowMs,
            boolean ignoreCooldown
    ) {
        if (rule == null || !rule.enabled) {
            return new EvalResult(false, false, false, false, base != null ? base.inches : null,
                    base != null ? base.label : "Unavailable", snow48In, rainRisk48, "Alert disabled");
        }
        Double baseIn = base != null ? base.inches : null;
        String baseLabel = base != null ? base.label : "Unavailable";

        if (baseIn == null) {
            return new EvalResult(true, false, false, false, null, baseLabel, snow48In, rainRisk48, "Current base unavailable");
        }
        if (snow48In == null) {
            return new EvalResult(true, false, false, false, baseIn, baseLabel, null, rainRisk48, "48h forecast unavailable");
        }

        // Exact compound rule: current base >= minBaseIn AND next 48h forecast > minSnow48In
        boolean hasBase = baseIn >= rule.minBaseIn;
        boolean hasSnow = snow48In > rule.minSnow48In;
        boolean met = hasBase && hasSnow;

        long cooldownMs = rule.cooldownHours * 3600L * 1000L;
        boolean inCooldown = !ignoreCooldown && lastAlertTsMs > 0 && (nowMs - lastAlertTsMs) < cooldownMs;
        boolean shouldNotify = met && !inCooldown;

        String reason;
        if (shouldNotify) {
            reason = "Triggered";
        } else if (met) {
            reason = "Matched (in cooldown)";
        } else if (!hasBase) {
            reason = "Needs base";
        } else {
            reason = "Watching";
        }

        return new EvalResult(true, met, inCooldown, shouldNotify, baseIn, baseLabel, snow48In, rainRisk48, reason);
    }

    public static String formatDepth(double inches, boolean metric) {
        if (metric) {
            return String.format(java.util.Locale.US, "%.1f cm", inches * 2.54);
        }
        return String.format(java.util.Locale.US, "%.1f in", inches);
    }

    public static boolean isRainRiskDay(double snowfallCm, double precipMm, Double tMaxC, Double elevM, Double avgFreezeM) {
        double snowWaterMm = snowfallCm * (10.0 / 7.0);
        double liquidMm = Math.max(0.0, precipMm - snowWaterMm);
        if (liquidMm >= 1.5 && ((elevM != null && avgFreezeM != null && avgFreezeM > elevM + 100.0) || (tMaxC != null && tMaxC > 1.8))) {
            return true;
        }
        return tMaxC != null && tMaxC > 3.5 && liquidMm >= 2.0;
    }

    public static Double median(java.util.List<Double> values) {
        if (values == null || values.isEmpty()) return null;
        java.util.List<Double> clean = new java.util.ArrayList<>(values.size());
        for (Double v : values) {
            if (v != null && Double.isFinite(v)) {
                clean.add(v);
            }
        }
        if (clean.isEmpty()) return null;
        java.util.Collections.sort(clean);
        int n = clean.size();
        int mid = n / 2;
        if ((n & 1) == 1) {
            return clean.get(mid);
        }
        return (clean.get(mid - 1) + clean.get(mid)) / 2.0;
    }
}
