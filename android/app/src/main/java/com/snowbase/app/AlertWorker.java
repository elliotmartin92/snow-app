package com.snowbase.app;

import android.content.Context;

import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

/**
 * Periodic Android WorkManager job that checks opted-in SnowBase sites
 * against live Open-Meteo, NOAA SNODAS, and resort base sources.
 */
public class AlertWorker extends Worker {

    public AlertWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull
    @Override
    public Result doWork() {
        try {
            AlertEvaluator.runCheck(getApplicationContext(), false);
            return Result.success();
        } catch (Exception e) {
            AlertStore.setLastCheck(getApplicationContext(), System.currentTimeMillis(),
                    "Background check error: " + e.getMessage());
            return Result.retry();
        }
    }
}
