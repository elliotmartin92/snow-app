# SNODAS & VT Snow Stake vs Forward Base Model — Verification Report

- Runs collected: **1** (2026-12-31 → 2026-12-31)
- SNODAS observation points: **5** · Physical stake (SCAN 06Z) points: **6**
- Verified forecast pairs vs SNODAS: **0** · vs Physical Stake: **0**

## 1. Observed Depth: SNODAS vs Physical Stake (06Z, inches)
| Valid Date (06Z) | algonquin-north-bowl | lab-hollow | van-neel | vt-mansfield-scan (SNODAS / Stake) | vt-lye-brook-scan (SNODAS / Stake) |
| --- | --- | --- | --- | --- | --- |
| 2026-12-29 | — | — | — | — / **1.0"** | — / **4.0"** |
| 2026-12-30 | — | — | — | — / **6.0"** | — / **6.0"** |
| 2026-12-31 | 14.57" | 7.87" | 4.33" | 11.81" / **13.0"** | 9.45" / **8.0"** |

## 2. Ground-Truth Check: SNODAS & Open-Meteo Now vs Physical VT Snow Stakes
| Source | n | Bias (src − stake) | MAE | RMSE |
| --- | ---: | ---: | ---: | ---: |
| **NOAA SNODAS (~1 km)** | 2 | 0.13" | 1.32" | 1.33" |
| **Open-Meteo `best_match` now** | 2 | 2.89" | 2.89" | 3.9" |

- **vt-mansfield-scan**: SNODAS bias `-1.19"` (MAE `1.19"`, n=1) · OM now bias `+5.5"` (MAE `5.5"`)
- **vt-lye-brook-scan**: SNODAS bias `+1.45"` (MAE `1.45"`, n=1) · OM now bias `+0.27"` (MAE `0.27"`)

_Day 0 baseline captured — no future verification dates have arrived yet. Re-run `report.js --write` starting tomorrow after 06:00 UTC._

## Latest Forecast Vintage Matrix (`best_match`, projected base in inches)

### algonquin-north-bowl
| Issue \\ Target (06Z) | 01-01 | 01-02 | 01-03 | 01-04 | 01-05 | 01-06 | 01-07 | 01-08 | 01-09 | 01-10 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **SNODAS Actual** | — | — | — | — | — | — | — | — | — | — |
| 2026-12-31 | 14.2" | 13.8" | 13.8" | 13.0" | 11.8" | 10.2" | 9.1" | 7.9" | 7.5" | 7.1" |

### lab-hollow
| Issue \\ Target (06Z) | 01-01 | 01-02 | 01-03 | 01-04 | 01-05 | 01-06 | 01-07 | 01-08 | 01-09 | 01-10 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **SNODAS Actual** | — | — | — | — | — | — | — | — | — | — |
| 2026-12-31 | 7.1" | 5.9" | 5.5" | 5.5" | 4.3" | 3.1" | 1.2" | 0.0" | 0.0" | 0.0" |

### van-neel
| Issue \\ Target (06Z) | 01-01 | 01-02 | 01-03 | 01-04 | 01-05 | 01-06 | 01-07 | 01-08 | 01-09 | 01-10 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **SNODAS Actual** | — | — | — | — | — | — | — | — | — | — |
| 2026-12-31 | 3.1" | 2.4" | 3.5" | 3.1" | 2.8" | 2.8" | 2.4" | 2.4" | 2.4" | 2.4" |

### vt-mansfield-scan
| Issue \\ Target (06Z) | 01-01 | 01-02 | 01-03 | 01-04 | 01-05 | 01-06 | 01-07 | 01-08 | 01-09 | 01-10 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Stake Actual** | — | — | — | — | — | — | — | — | — | — |
| **SNODAS Actual** | — | — | — | — | — | — | — | — | — | — |
| 2026-12-31 | 11.8" | 11.4" | 11.0" | 11.0" | 10.2" | 9.1" | 8.7" | 7.9" | 7.1" | 6.7" |

### vt-lye-brook-scan
| Issue \\ Target (06Z) | 01-01 | 01-02 | 01-03 | 01-04 | 01-05 | 01-06 | 01-07 | 01-08 | 01-09 | 01-10 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Stake Actual** | — | — | — | — | — | — | — | — | — | — |
| **SNODAS Actual** | — | — | — | — | — | — | — | — | — | — |
| 2026-12-31 | 9.4" | 9.1" | 8.3" | 8.3" | 7.5" | 7.5" | 7.1" | 7.1" | 6.7" | 6.7" |
