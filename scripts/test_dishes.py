#!/usr/bin/env python3
"""대표 메뉴 이름이 signature 에서 벗어나지 않는지. 네트워크 없음."""
from __future__ import annotations

import json
import re
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import dishes  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
ITEMS = json.loads((ROOT / "data" / "restaurants.json").read_text(encoding="utf-8"))
BY = {r["id"]: r for r in ITEMS}


def got(rid):
    return dishes.derive(BY[rid])


class DishNames(unittest.TestCase):
    def test_known_places(self):
        self.assertIn("마구로 호호 아부리", got("osaka-001")["dish"])
        self.assertNotIn("大トロ", got("osaka-001")["dish"])
        self.assertIn("ホホ", got("osaka-001")["dish"])
        self.assertEqual(got("osaka-001")["dish_confidence"], "high")
        self.assertIn("파인애플", got("osaka-020")["dish"])
        self.assertEqual(got("osaka-020")["dish_confidence"], "high")
        self.assertEqual(got("osaka-026")["dish"], "키츠네우동 (きつねうどん)")
        self.assertIn("야마이모야키", got("osaka-028")["dish"])
        self.assertEqual(got("osaka-048")["dish_confidence"], "medium")
        self.assertIn("야키토리 6종", got("osaka-152")["dish"])
        self.assertEqual(got("osaka-152")["dish_confidence"], "medium")
        self.assertIn("게미소 고로케", got("osaka-259")["dish"])
        self.assertNotIn("단풍도미", got("osaka-259")["dish"])
        self.assertIn("전채 모둠", got("kyoto-112")["dish"])
        self.assertNotIn("오징어 속채움", got("kyoto-112")["dish"])
        self.assertIn("니쿠자가", got("osaka-273")["dish"])
        self.assertNotRegex(got("osaka-273")["dish"], r"니쿠자(?!가)")
        self.assertIn("계란말이", got("osaka-116")["dish"])
        self.assertNotRegex(got("osaka-116")["dish"], r"계란말(?!이)")

    def test_particle_keeps_menu_words(self):
        self.assertEqual(dishes._strip_particle("특상 히레와"), "특상 히레")
        self.assertEqual(dishes._strip_particle("탕수육이"), "탕수육")
        self.assertEqual(dishes._strip_particle("스시와"), "스시")
        self.assertEqual(dishes._strip_particle("라멘과"), "라멘")
        self.assertEqual(dishes._strip_particle("니쿠자가"), "니쿠자가")
        self.assertEqual(dishes._strip_particle("다시마 계란말이"), "다시마 계란말이")
        self.assertEqual(dishes._strip_particle("가나자와"), "가나자와")

    def test_does_not_attach_japanese_to_the_wrong_word(self):
        d = got("osaka-108")["dish"]
        self.assertIn("생하라미", d)
        self.assertIn("幻の生ハラミ", d)
        self.assertNotEqual(d, "호르몬 (幻の生ハラミ)")
        self.assertIn("와카도리", got("osaka-063")["dish"])
        self.assertEqual(got("kyoto-017")["dish_ja"], "にしんそば")
        self.assertIn("스지 오코노미야키", got("kobe-020")["dish"])
        self.assertIn("神戸牛すじ", got("kobe-020")["dish_ja"])
        self.assertNotIn("소바메시", got("kobe-020")["dish"])
        self.assertIn("明石焼き", got("kobe-026")["dish"])
        self.assertIn("아카시야키", got("kobe-026")["dish"])
        self.assertNotIn("가까운 불", got("nara-001")["dish"])
        self.assertIn("야키토리", got("nara-001")["dish"])
        self.assertIn("교즈시", got("kyoto-137")["dish"])
        self.assertIn("京寿司", got("kyoto-137")["dish"])

    def test_no_price_fragment_or_broken_parens(self):
        self.assertEqual(got("osaka-037")["dish"], "덴푸라 오마카세 (天ぷら)")
        for r in ITEMS:
            d = dishes.derive(r)["dish"] or ""
            self.assertNotIn("…", d, r["id"])
            self.assertEqual(d.count("("), d.count(")"), r["id"] + " " + d)
            self.assertEqual(d.count("'") % 2, 0, r["id"] + " " + d)
            visible = re.sub(r"\s*\([^)]*\)", "", d)
            self.assertLessEqual(len(visible), 40, r["id"] + " " + d)

    def test_prices_and_quotes_are_not_chopped(self):
        def text(sig):
            return " · ".join(ko for ko, _ in dishes.dish_parts(sig))

        price = text("오마카세 코스 11,000엔(세금 포함) — 첫 점으로 나오는 도미 스시")
        self.assertNotRegex(price, r"(^|\s)11($|\s)")
        self.assertIn("오마카세", price)
        self.assertNotRegex(text("오마카세 코스 29,040엔 — 숯불 흑모와규"), r"29")
        tender = text("고베 비프 텐더 런치 150g 4,880엔")
        self.assertNotRegex(tender, r"\s4$")
        soir = text("다시마·가쓰오 육수와 발효·숙성 기법을 녹인 프렌치 코스 'Menu Soir 10 Plats'")
        self.assertIn("Menu Soir", soir)
        self.assertNotIn("발효", soir)
        breed = text("교토산 '고사카 닭(高坂鶏)' 오마카세 코스 하나만 낸다")
        self.assertNotIn("'", breed)
        self.assertIn("고사카", breed)
        king = text("흑사쓰마 닭 '흑왕(黒王)'을 기슈 비장탄에 굽는 오마카세 13품 (13,200엔)")
        self.assertEqual(king.count("'"), 0)
        self.assertIn("흑왕", king)
        course = text("베이징덕과 샥스핀이 주인공인 'AUBE 극(極) 코스'(10품, 2개월마다 메뉴 교체)")
        self.assertIn("코스", course)

    def test_signature_is_not_rewritten(self):
        for r in ITEMS:
            before = r.get("signature")
            dishes.derive(r)
            self.assertEqual(r.get("signature"), before)


if __name__ == "__main__":
    unittest.main()
