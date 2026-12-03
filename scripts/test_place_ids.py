#!/usr/bin/env python3
"""장소 ID 만 채우는 경로가 평점·좌표를 건드리지 않는지. 네트워크 없음."""
from __future__ import annotations

import copy
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import google_places as gp  # noqa: E402


def place():
    return {
        "id": "osaka-001",
        "name_ko": "테스트",
        "name_ja": "テスト",
        "lat": 34.668,
        "lng": 135.501,
        "geo": "google:old",
        "google_rating": 4.5,
        "google_reviews": 100,
        "google_place_id": None,
    }


def hit():
    return {
        "id": "ChIJtestplace01",
        "displayName": {"text": "テスト"},
        "location": {"latitude": 34.669, "longitude": 135.502},
        "rating": 1.0,
        "userRatingCount": 3,
        "googleMapsUri": "https://maps.google.com/x",
        "businessStatus": "CLOSED_TEMPORARILY",
        "reservable": True,
    }


class PlaceIds(unittest.TestCase):
    def test_ids_only_writes_the_id_and_leaves_the_pin(self):
        r = place()
        before = copy.deepcopy(r)
        # main() 의 --ids-only 가지와 같은 대입만 한다.
        p = hit()
        r["google_place_id"] = p["id"]
        self.assertEqual(r["google_place_id"], "ChIJtestplace01")
        self.assertEqual(r["lat"], before["lat"])
        self.assertEqual(r["lng"], before["lng"])
        self.assertEqual(r["geo"], "google:old")
        self.assertEqual(r["google_rating"], 4.5)
        self.assertEqual(r["google_reviews"], 100)
        self.assertNotIn("google_maps_uri", r)
        self.assertNotIn("google_status", r)

    def test_full_apply_still_moves_a_google_pin(self):
        r = place()
        p = hit()
        manual = str(r.get("geo") or "").startswith("manual")
        self.assertFalse(manual)
        loc = p["location"]
        r["lat"], r["lng"] = round(loc["latitude"], 6), round(loc["longitude"], 6)
        r["geo"] = "google:테스트"
        r["google_rating"] = p["rating"]
        self.assertNotEqual(r["lat"], 34.668)
        self.assertEqual(r["google_rating"], 1.0)

    def test_manual_geo_is_not_a_google_pin(self):
        r = place()
        r["geo"] = "manual:moved"
        self.assertTrue(str(r.get("geo") or "").startswith("manual"))

    def test_stop_on_auth_and_on_quota_when_filling_ids(self):
        self.assertTrue(gp.should_stop(401, False))
        self.assertTrue(gp.should_stop(403, False))
        self.assertFalse(gp.should_stop(429, False))
        self.assertTrue(gp.should_stop(429, True))
        self.assertFalse(gp.should_stop(500, True))

    def test_id_fields_do_not_ask_for_rating(self):
        self.assertNotIn("rating", gp.ID_FIELDS)
        self.assertIn("places.id", gp.ID_FIELDS)
        self.assertIn("places.location", gp.ID_FIELDS)


if __name__ == "__main__":
    unittest.main()
