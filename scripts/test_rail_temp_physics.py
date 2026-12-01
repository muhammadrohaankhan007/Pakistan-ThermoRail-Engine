#!/usr/bin/env python3
"""
Unit tests for Phase 2 Physical Rail Steel Temperature (T_rail) & CWR Thermal Stress Proxy.
"""

import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fetch_hybrid_forecast import (
    RAIL_NEUTRAL_TEMP_C,
    RAIL_UPLIFT_MAX_C,
    RAIL_UPLIFT_MIN_C,
    classify_rail_stress_tier,
    estimate_rail_temp_c,
    score_cell_forecast,
)


class TestRailTempPhysics(unittest.TestCase):
    def test_winter_baseline_december(self):
        """Dec ~20 C air max, clear winter sun (12.5 MJ/m2), moderate wind -> normal_thermal."""
        t_rail, uplift, used_fb = estimate_rail_temp_c(20.0, shortwave_rad_mj_m2=12.5, wind_10m_kmh=10.8)
        self.assertFalse(used_fb)
        self.assertGreaterEqual(uplift, 5.0)
        self.assertLessEqual(uplift, 10.0)
        self.assertLess(t_rail, 35.0)
        self.assertEqual(classify_rail_stress_tier(t_rail), "normal_thermal")

    def test_moderate_summer_watch_cwr(self):
        """Hot summer day (40 C, 24 MJ/m2, 14.4 km/h wind) -> watch_cwr (>= 50 C, < 58 C)."""
        t_rail, uplift, used_fb = estimate_rail_temp_c(40.0, shortwave_rad_mj_m2=24.0, wind_10m_kmh=14.4)
        self.assertFalse(used_fb)
        self.assertGreaterEqual(t_rail, 50.0)
        self.assertLess(t_rail, 58.0)
        self.assertEqual(classify_rail_stress_tier(t_rail), "watch_cwr")

    def test_high_summer_high_cwr_stress(self):
        """Intense summer heat (45 C, 26 MJ/m2, 12 km/h wind) -> high_cwr_stress (>= 58 C, < 65 C)."""
        t_rail, uplift, used_fb = estimate_rail_temp_c(45.0, shortwave_rad_mj_m2=26.0, wind_10m_kmh=12.0)
        self.assertFalse(used_fb)
        self.assertGreaterEqual(t_rail, 58.0)
        self.assertLess(t_rail, 65.0)
        self.assertEqual(classify_rail_stress_tier(t_rail), "high_cwr_stress")

    def test_extreme_june_jacobabad_critical_cwr_stress(self):
        """June Jacobabad/Sukkur heatwave (47 C, 27.5 MJ/m2, calm 3.6 km/h wind) -> critical_cwr_stress (>= 65 C)."""
        t_rail, uplift, used_fb = estimate_rail_temp_c(47.0, shortwave_rad_mj_m2=27.5, wind_10m_kmh=3.6)
        self.assertFalse(used_fb)
        self.assertGreaterEqual(t_rail, 65.0)
        self.assertLessEqual(uplift, RAIL_UPLIFT_MAX_C)
        self.assertEqual(classify_rail_stress_tier(t_rail), "critical_cwr_stress")

    def test_wind_cooling_monotonicity(self):
        """Higher wind speed must strictly reduce rail-air uplift for identical air temp and radiation."""
        t_calm, _, _ = estimate_rail_temp_c(45.0, shortwave_rad_mj_m2=26.0, wind_10m_kmh=3.6)
        t_breezy, _, _ = estimate_rail_temp_c(45.0, shortwave_rad_mj_m2=26.0, wind_10m_kmh=28.8)
        self.assertGreater(t_calm, t_breezy)

    def test_null_radiation_and_wind_edge_cases(self):
        """Null radiation triggers empirical fallback; null wind uses moderate reference wind; bounds hold."""
        t_fb_win, up_win, used_fb1 = estimate_rail_temp_c(20.0, shortwave_rad_mj_m2=None, wind_10m_kmh=None)
        self.assertTrue(used_fb1)
        self.assertEqual(up_win, 6.0)
        self.assertEqual(t_fb_win, 26.0)

        t_fb_sum, up_sum, used_fb2 = estimate_rail_temp_c(47.0, shortwave_rad_mj_m2=None, wind_10m_kmh=None)
        self.assertTrue(used_fb2)
        self.assertGreaterEqual(up_sum, 14.0)
        self.assertLessEqual(up_sum, 18.0)
        self.assertEqual(classify_rail_stress_tier(t_fb_sum), "high_cwr_stress")

        t_null_wind, up_nw, used_fb3 = estimate_rail_temp_c(42.0, shortwave_rad_mj_m2=25.0, wind_10m_kmh=None)
        self.assertFalse(used_fb3)
        self.assertGreater(up_nw, 10.0)
        self.assertLessEqual(up_nw, RAIL_UPLIFT_MAX_C)

        # Zero radiation -> zero uplift
        t_zero, up_zero, _ = estimate_rail_temp_c(30.0, shortwave_rad_mj_m2=0.0, wind_10m_kmh=10.0)
        self.assertEqual(up_zero, RAIL_UPLIFT_MIN_C)
        self.assertEqual(t_zero, 30.0)

        # Extreme irradiance clamped at RAIL_UPLIFT_MAX_C (22.0 C)
        t_cap, up_cap, _ = estimate_rail_temp_c(48.0, shortwave_rad_mj_m2=100.0, wind_10m_kmh=0.0)
        self.assertEqual(up_cap, RAIL_UPLIFT_MAX_C)
        self.assertEqual(t_cap, 70.0)

    def test_score_cell_forecast_preserves_statistical_tier(self):
        """score_cell_forecast attaches T_rail fields without altering Z-score or statistical tier."""
        cell_row = {
            "cell_id": "28.3_68.4",
            "in_grid_coverage": True,
            "nearest_grid_point_id": "G764",
            "dist_to_grid_point_km": 6.8,
            "air_max_c": 49.0,
        }
        f_entry = {
            "dates": ["2026-06-15"],
            "daily_max_c": [47.0],
            "daily_mean_c": [40.5],
            "shortwave_radiation_sum": [27.5],
            "wind_speed_10m_max": [3.6],
        }
        # DOY 166 baseline: mu=36.87, sigma=1.80 -> Z = (40.5 - 36.87)/1.80 = 2.02 -> strong_anomaly
        base_lookup = {("G764", 166): (36.87, 1.80)}
        gate_lookup = {"G764": 38.60}

        res, tier, eng = score_cell_forecast(cell_row, f_entry, base_lookup, gate_lookup)
        self.assertEqual(eng, "punjab_zscore")
        self.assertEqual(tier, "strong_anomaly")
        self.assertAlmostEqual(res["z"], 2.02, places=2)
        self.assertTrue(res["gate_passed"])
        self.assertGreaterEqual(res["peak_rail_temp_c"], 65.0)
        self.assertEqual(res["rail_stress_tier"], "critical_cwr_stress")
        self.assertAlmostEqual(res["rail_delta_from_neutral_c"], round(res["peak_rail_temp_c"] - RAIL_NEUTRAL_TEMP_C, 1))


if __name__ == "__main__":
    unittest.main(verbosity=2)
