#!/usr/bin/env python3
"""Places 사진 고르기. API 키·네트워크 없이 픽스처와 가짜 응답만 쓴다."""
from __future__ import annotations

import io
import json
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import google_photos as gp  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
FIXTURE = ROOT / "scripts" / "fixtures" / "photos_mock.json"


class PhotoPick(unittest.TestCase):
    def test_food_beats_sky_and_sign(self):
        self.assertEqual(gp.self_test(), 0)

    def test_uri_with_key_is_dropped(self):
        self.assertEqual(gp.safe_photo_uri("https://lh3.googleusercontent.com/a?key=abc"), "")
        self.assertEqual(gp.safe_photo_uri("http://example.com/a"), "")
        self.assertTrue(gp.safe_photo_uri("https://lh3.googleusercontent.com/food").startswith("https://"))

    def test_backoff_grows_then_caps(self):
        self.assertEqual([gp.backoff_seconds(i) for i in range(6)], [1, 2, 4, 8, 16, 16])

    def test_fresh_window(self):
        import datetime as dt
        now = dt.datetime.now(dt.timezone.utc).replace(microsecond=0)
        recent = {"fetched_at": now.isoformat(), "uri": "https://lh3.googleusercontent.com/a"}
        old = {"fetched_at": "2020-01-01T00:00:00+00:00", "uri": "https://lh3.googleusercontent.com/a"}
        self.assertTrue(gp.is_fresh(recent, 10))
        self.assertFalse(gp.is_fresh(old, 10))
        self.assertFalse(gp.is_fresh({"fetched_at": ""}, 10))

    def test_mock_fixture_picks_food_not_sign(self):
        self.assertEqual(gp.run_mock(str(FIXTURE)), 0)

    def test_http_retries_429_then_succeeds(self):
        calls = {"n": 0}

        class Resp:
            def __enter__(self):
                return self
            def __exit__(self, *a):
                return False
            def read(self):
                return b'{"ok": true}'

        def fake_open(req, timeout=30):
            calls["n"] += 1
            if calls["n"] < 3:
                raise gp.urllib.error.HTTPError(req.full_url, 429, "slow", {}, io.BytesIO(b"slow"))
            return Resp()

        with mock.patch.object(gp.urllib.request, "urlopen", fake_open):
            body = gp.http_json("https://example.test/x", {}, sleep=lambda s: None)
        self.assertEqual(body, {"ok": True})
        self.assertEqual(calls["n"], 3)

    def test_auth_and_quota_are_not_a_miss(self):
        photos = [{"name": "places/p/photos/a", "widthPx": 800, "heightPx": 800}]

        def denied(_name):
            raise gp.ApiError(403, "PERMISSION_DENIED")

        def limited(_name):
            raise gp.ApiError(429, "RESOURCE_EXHAUSTED")

        with self.assertRaises(gp.ApiError) as denied_err:
            gp.choose("", photos, 0.30, fetcher=denied)
        self.assertEqual(denied_err.exception.code, 403)
        with self.assertRaises(gp.ApiError) as limited_err:
            gp.choose("", photos, 0.30, fetcher=limited)
        self.assertEqual(limited_err.exception.code, 429)

    def test_live_run_does_not_write_photo_uris(self):
        import subprocess
        proc = subprocess.run([sys.executable, str(ROOT / "scripts" / "google_photos.py")], capture_output=True, text=True)
        self.assertEqual(proc.returncode, 2)
        self.assertIn("저장하지 않습니다", proc.stdout)


if __name__ == "__main__":
    unittest.main()
