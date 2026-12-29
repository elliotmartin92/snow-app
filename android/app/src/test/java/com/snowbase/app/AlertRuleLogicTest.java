package com.snowbase.app;

import org.junit.Test;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

public class AlertRuleLogicTest {

    @Test
    public void triggersOnlyWhenSnowStrictlyGreaterAndBaseAtLeastMin() {
        AlertRuleLogic.Rule rule = new AlertRuleLogic.Rule(true, 6.0, 6.0, "best", 24);
        AlertRuleLogic.BasePick base6 = AlertRuleLogic.pickBase("best", null, 6.0, 3.0);

        // Exactly 6.0" snow should NOT trigger (> 6" required)
        AlertRuleLogic.EvalResult exactSnow = AlertRuleLogic.evaluate(rule, base6, 6.0, false, 0L, 1_000_000L, false);
        assertFalse(exactSnow.conditionsMet);
        assertFalse(exactSnow.shouldNotify);

        // Base 5.9" with 8.0" snow should NOT trigger (>= 6" base required)
        AlertRuleLogic.BasePick baseLow = AlertRuleLogic.pickBase("best", null, 5.9, 10.0);
        AlertRuleLogic.EvalResult lowBase = AlertRuleLogic.evaluate(rule, baseLow, 8.0, false, 0L, 1_000_000L, false);
        assertFalse(lowBase.conditionsMet);
        assertEquals("Needs base", lowBase.reason);

        // Base 6.0" AND 6.1" snow SHOULD trigger
        AlertRuleLogic.EvalResult match = AlertRuleLogic.evaluate(rule, base6, 6.1, true, 0L, 1_000_000L, false);
        assertTrue(match.conditionsMet);
        assertTrue(match.shouldNotify);
        assertTrue(match.rainRisk48);
        assertEquals("Triggered", match.reason);
    }

    @Test
    public void respectsOptInAndCooldown() {
        AlertRuleLogic.Rule off = new AlertRuleLogic.Rule(false, 6.0, 6.0, "snodas", 24);
        AlertRuleLogic.BasePick base = AlertRuleLogic.pickBase("snodas", 20.0, 10.0, 12.0);
        AlertRuleLogic.EvalResult resOff = AlertRuleLogic.evaluate(off, base, 12.0, false, 0L, 1_000_000L, false);
        assertFalse(resOff.enabled);
        assertFalse(resOff.shouldNotify);

        AlertRuleLogic.Rule on = new AlertRuleLogic.Rule(true, 6.0, 6.0, "snodas", 24);
        long lastTs = 10_000_000L;
        long twoHoursLater = lastTs + 2L * 3600L * 1000L;
        AlertRuleLogic.EvalResult cooled = AlertRuleLogic.evaluate(on, base, 12.0, false, lastTs, twoHoursLater, false);
        assertTrue(cooled.conditionsMet);
        assertTrue(cooled.inCooldown);
        assertFalse(cooled.shouldNotify);

        long dayLater = lastTs + 24L * 3600L * 1000L;
        AlertRuleLogic.EvalResult expired = AlertRuleLogic.evaluate(on, base, 12.0, false, lastTs, dayLater, false);
        assertTrue(expired.shouldNotify);
    }

    @Test
    public void picksBaseAccordingToSourcePreference() {
        AlertRuleLogic.BasePick bestWithResort = AlertRuleLogic.pickBase("best", 14.0, 8.0, 5.0);
        assertEquals(14.0, bestWithResort.inches, 0.001);
        assertEquals("Official resort", bestWithResort.label);

        AlertRuleLogic.BasePick bestNoResort = AlertRuleLogic.pickBase("best", null, 8.0, 5.0);
        assertEquals(8.0, bestNoResort.inches, 0.001);
        assertEquals("SNODAS", bestNoResort.label);

        AlertRuleLogic.BasePick strictSnodas = AlertRuleLogic.pickBase("snodas", 14.0, null, 5.0);
        assertNull(strictSnodas.inches);

        AlertRuleLogic.BasePick omOnly = AlertRuleLogic.pickBase("open_meteo", 14.0, 8.0, 5.0);
        assertEquals(5.0, omOnly.inches, 0.001);
        assertEquals("Open-Meteo", omOnly.label);
    }
}
