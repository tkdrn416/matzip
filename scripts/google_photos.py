#!/usr/bin/env python3
"""Google Places 사진 중에서 음식처럼 보이는 것을 골라 data/photos.json 에 주소를 넣는다.

브라우저에 API 키를 넣지 않는다. 키는 환경변수(또는 GitHub Actions 시크릿)로만 쓴다.
이미지 바이트는 저장하지 않는다. 화면에 붙일 짧은 주소(photoUri)와 촬영자 이름·Google Maps
링크만 남긴다. Google 은 사진 이름·사진 주소를 캐시하지 말라고 하므로, 이 파일은
영구 보관이 아니라 '마지막 워크플로 실행 결과'다. 여행 전에 다시 실행할 것.

장소 ID(google_place_id)는 약관에서 계속 저장해도 되는 값이라 restaurants.json 에 남긴다.

  export GOOGLE_MAPS_API_KEY=...
  python3 scripts/google_photos.py              # 전체
  python3 scripts/google_photos.py --only-missing
  python3 scripts/google_photos.py --limit 5 --dry-run
  python3 scripts/google_photos.py --self-test  # 키 없이 음식/간판 구분만 확인
  python3 scripts/build.py

요금: 장소 ID 가 있으면 Place Details Pro 1회/가게, 없으면 Text Search Pro 1회.
이어서 Place Photos 를 후보당 1회(가게당 최대 4장) 써서 작은 미리보기를 보고 고른다.
최신 요금은 Google Maps Platform 가격표.
"""
from __future__ import annotations

import argparse
import datetime as dt
import io
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from google_places import ApiError, dist_m, same_place, search  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
MASTER = ROOT / "data" / "restaurants.json"
OUT = ROOT / "data" / "photos.json"
DETAIL = "https://places.googleapis.com/v1/places/{pid}"
SEARCH_FIELDS = "places.id,places.displayName,places.location,places.photos,places.googleMapsUri"
DETAIL_FIELDS = "id,displayName,location,photos,googleMapsUri"
MAX_CANDIDATES = 4
MIN_SCORE = 0.30


def details(key: str, pid: str) -> dict | None:
    url = DETAIL.format(pid=urllib.parse.quote(pid, safe="")) + "?languageCode=ja&regionCode=JP"
    req = urllib.request.Request(url, headers={"X-Goog-Api-Key": key, "X-Goog-FieldMask": DETAIL_FIELDS})
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raise ApiError(e.code, e.read()[:1500].decode("utf-8", "replace"))


def close_enough(r: dict, p: dict) -> bool:
    loc = p.get("location") or {}
    if not isinstance(r.get("lat"), (int, float)) or not loc:
        return True
    return dist_m(r["lat"], r["lng"], loc.get("latitude", 0), loc.get("longitude", 0)) <= 800


def load_place(key: str, r: dict) -> dict | None:
    pid = r.get("google_place_id")
    if pid:
        p = None
        try:
            p = details(key, pid)
        except ApiError as e:
            if e.code != 404:
                raise
        if p and close_enough(r, p):
            return p
        print(f"   ↪ {r['id']}: 저장된 장소 ID 가 멀거나 없어 이름으로 다시 찾음")
    p = search(key, r, SEARCH_FIELDS)
    if not p:
        return None
    ok, why = same_place(r, p)
    if not ok:
        print(f"❔ {r['id']} {r['name_ko']}: 다른 가게로 보여 건너뜀 ({why})")
        return None
    if p.get("id"):
        r["google_place_id"] = p["id"]
    return p


def media(key: str, name: str):
    """(photoUri, jpeg/png bytes). 바이트는 분류에만 쓰고 버린다."""
    path = "/".join(urllib.parse.quote(seg, safe="") for seg in name.split("/"))
    url = f"https://places.googleapis.com/v1/{path}/media?maxHeightPx=320&maxWidthPx=320&skipHttpRedirect=true"
    req = urllib.request.Request(url, headers={"X-Goog-Api-Key": key})
    with urllib.request.urlopen(req, timeout=30) as resp:
        body = json.loads(resp.read().decode("utf-8"))
    uri = body.get("photoUri") or ""
    if not uri.startswith("https://") or "AIza" in uri or "key=" in uri.lower():
        return "", b""
    img_req = urllib.request.Request(uri, headers={"User-Agent": "matzip-photo-picker"})
    with urllib.request.urlopen(img_req, timeout=30) as resp:
        blob = resp.read()
    return uri, blob


def food_score(im) -> float:
    """높을수록 음식 클로즈업에 가깝다. 하늘·간판·회색 벽은 깎는다. 확정이 아니라 거름망."""
    im = im.convert("RGB")
    w, h = im.size
    if w < 24 or h < 24:
        return -1.0
    aspect = w / h
    if aspect > 2.05 or aspect < 0.45:
        return -1.0
    small = im.resize((40, 40))
    pix = list(small.getdata())
    n = len(pix)
    warm = sky = green = gray = sat_sum = top_sky = 0
    top_n = 40 * 12
    for i, (r, g, b) in enumerate(pix):
        mx, mn = max(r, g, b), min(r, g, b)
        sat = (mx - mn) / mx if mx else 0
        sat_sum += sat
        if r > b + 18 and r > 70 and r >= g - 15:
            warm += 1
        if b > r + 22 and b > 105 and g > r:
            sky += 1
            if i < top_n:
                top_sky += 1
        if g > r + 16 and g > b + 4 and g > 55:
            green += 1
        if sat < 0.12 and 60 < mx < 220:
            gray += 1
    warm_r, sky_r, top_r = warm / n, sky / n, top_sky / top_n
    green_r, gray_r, sat_m = green / n, gray / n, sat_sum / n
    score = 0.62 * warm_r + 0.40 * sat_m + 0.08 * min(green_r, 0.22) - 0.85 * top_r - 0.45 * sky_r - 0.30 * max(0.0, gray_r - 0.55)
    if top_r > 0.25 and warm_r < 0.30:
        score -= 0.35
    if gray_r > 0.70 and warm_r < 0.18 and sat_m < 0.16:
        score -= 0.30
    return score


def aspect_ok(ph: dict) -> bool:
    w, h = ph.get("widthPx") or 0, ph.get("heightPx") or 0
    if not w or not h:
        return True
    a = w / h
    return 0.45 <= a <= 2.05


def choose(key: str, photos: list, min_score: float):
    from PIL import Image

    cands = [ph for ph in (photos or []) if ph.get("name") and aspect_ok(ph)][:MAX_CANDIDATES]
    best = None
    for i, ph in enumerate(cands):
        try:
            uri, blob = media(key, ph["name"])
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, ApiError) as e:
            print(f"   사진 실패: {e}")
            continue
        if not uri or not blob:
            continue
        try:
            im = Image.open(io.BytesIO(blob))
            im.load()
        except Exception:
            continue
        score = food_score(im) + 0.03 * (1 - i / 10)
        if best is None or score > best[0]:
            best = (score, uri, ph)
        if i == 0 and score >= 0.48:
            break
        time.sleep(0.05)
    if not best or best[0] < min_score:
        return None
    return best


def attributions(ph: dict) -> list[dict]:
    out = []
    for a in ph.get("authorAttributions") or []:
        name = (a.get("displayName") or "").strip()
        if name:
            out.append({"name": name[:80], "uri": a.get("uri") or ""})
    return out[:3]


def strip_track(url: str) -> str:
    return __import__("re").sub(r"&g_mp=[^&]*", "", url or "")


def save_master(items: list) -> None:
    MASTER.write_text(json.dumps(items, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def save_photos(doc: dict) -> None:
    OUT.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def self_test() -> int:
    try:
        from PIL import Image
    except ImportError:
        print("Pillow 가 필요합니다: pip install pillow")
        return 1
    food = Image.new("RGB", (80, 80))
    px = food.load()
    for y in range(80):
        for x in range(80):
            px[x, y] = (180 + (x * 3) % 50, 90 + (y * 5) % 40, 40 + (x + y) % 30)
    sky = Image.new("RGB", (80, 80))
    sp = sky.load()
    for y in range(80):
        for x in range(80):
            sp[x, y] = (150, 190, 230) if y < 36 else (170, 170, 168)
    sign = Image.new("RGB", (80, 80), (210, 210, 208))
    fs, ss, gs = food_score(food), food_score(sky), food_score(sign)
    print(f"self-test food={fs:.2f} sky={ss:.2f} sign={gs:.2f}")
    if not (fs > MIN_SCORE and ss < MIN_SCORE and gs < MIN_SCORE and fs > ss):
        print("음식/간판 구분 기준이 기대와 다릅니다")
        return 1
    print("self-test 통과")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only-missing", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--min-score", type=float, default=MIN_SCORE)
    ap.add_argument("--self-test", action="store_true")
    args = ap.parse_args()
    if args.self_test:
        return self_test()

    key = os.environ.get("GOOGLE_MAPS_API_KEY")
    if not key:
        print("GOOGLE_MAPS_API_KEY 환경변수가 필요합니다. Actions 의 '대표 메뉴 사진' 워크플로로 실행할 수 있습니다.")
        return 1
    try:
        import PIL  # noqa: F401
    except ImportError:
        print("Pillow 가 필요합니다: pip install pillow")
        return 1

    items = json.loads(MASTER.read_text(encoding="utf-8"))
    doc = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {"places": {}}
    places = doc.setdefault("places", {})
    today = dt.date.today().isoformat()
    got = skipped = missed = 0
    seen = 0
    for r in items:
        if args.limit and seen >= args.limit:
            break
        prev = places.get(r["id"]) if isinstance(places.get(r["id"]), dict) else None
        if args.only_missing and prev and (prev.get("uri") or prev.get("skip")):
            continue
        seen += 1
        try:
            p = load_place(key, r)
        except ApiError as e:
            print(f"❌ {r['id']} {r['name_ko']}: {e}")
            if e.code == 403:
                print("👉 Google Cloud 에서 'Places API (New)' 사용, 결제 계정, 키 제한(애플리케이션 제한 없음, API 에 Places API (New))을 확인하세요.")
            if e.code in (400, 401, 403):
                if not args.dry_run:
                    save_master(items)
                    save_photos(doc)
                return 1
            continue
        except (urllib.error.URLError, TimeoutError) as e:
            print(f"⚠️  {r['id']} {r['name_ko']}: {e}")
            continue
        time.sleep(0.12)
        if not p:
            missed += 1
            print(f"❔ {r['id']} {r['name_ko']}: 구글에서 못 찾음")
            continue
        try:
            picked = choose(key, p.get("photos") or [], args.min_score)
        except ApiError as e:
            print(f"❌ 사진 {r['id']}: {e}")
            if e.code in (400, 401, 403):
                return 1
            continue
        if not picked:
            skipped += 1
            print(f"🍽❌ {r['id']} {r['name_ko']}: 음식 사진으로 볼 만한 후보 없음")
            if not args.dry_run:
                places[r["id"]] = {"uri": None, "skip": "no-food-photo", "fetched_at": today}
            continue
        score, uri, ph = picked
        entry = {
            "uri": uri,
            "attributions": attributions(ph),
            "maps_uri": strip_track(ph.get("googleMapsUri") or p.get("googleMapsUri") or ""),
            "kind": "food",
            "score": round(score, 2),
            "fetched_at": today,
        }
        got += 1
        who = ", ".join(a["name"] for a in entry["attributions"]) or "표기 없음"
        print(f"🍽 {r['id']} {r['name_ko']}: 음식 사진 {score:.2f} · {who}")
        if not args.dry_run:
            places[r["id"]] = entry
            if got % 15 == 0:
                doc["fetched_at"] = today
                save_photos(doc)
                save_master(items)
    doc["fetched_at"] = today
    doc["source"] = "google_places"
    if not args.dry_run:
        save_photos(doc)
        save_master(items)
    print(f"완료: 음식 사진 {got} · 음식 아님/없음 {skipped} · 가게 못 찾음 {missed}" + (" (dry-run)" if args.dry_run else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())
