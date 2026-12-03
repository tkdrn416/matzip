#!/usr/bin/env python3
"""음식 사진 채점. 사진 주소와 사진 이름은 저장하지 않는다.

화면의 사진은 worker/ 가 열릴 때 Places 에서 새로 받는다.
이 스크립트는 키 없이 채점과 픽스처만 확인한다.

  python3 scripts/google_photos.py --self-test
  python3 scripts/google_photos.py --mock scripts/fixtures/photos_mock.json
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

# 사진 주소와 사진 이름은 파일로 쓰지 않는다. 화면은 worker/ 가 열 때 받는다.
DETAIL = "https://places.googleapis.com/v1/places/{pid}"
SEARCH_FIELDS = ",".join([
    "places.id", "places.displayName", "places.location", "places.googleMapsUri",
    "places.photos.name", "places.photos.widthPx", "places.photos.heightPx",
    "places.photos.authorAttributions", "places.photos.googleMapsUri",
])
DETAIL_FIELDS = ",".join([
    "id", "displayName", "location", "googleMapsUri",
    "photos.name", "photos.widthPx", "photos.heightPx",
    "photos.authorAttributions", "photos.googleMapsUri",
])
MAX_CANDIDATES = 4
MIN_SCORE = 0.30


def backoff_seconds(attempt: int) -> float:
    return float(min(16, 2 ** attempt))


def http_json(url: str, headers: dict, attempts: int = 5, sleep=time.sleep) -> dict:
    """429·5xx 는 잠깐 쉬고 다시. 그 밖 HTTP 오류는 바로 올린다."""
    last = None
    for i in range(attempts):
        try:
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req, timeout=30) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            body = e.read()[:1500].decode("utf-8", "replace")
            last = ApiError(e.code, body)
            if e.code in (429, 500, 503) and i + 1 < attempts:
                sleep(backoff_seconds(i))
                continue
            raise last
        except (urllib.error.URLError, TimeoutError) as e:
            last = e
            if i + 1 < attempts:
                sleep(backoff_seconds(i))
                continue
            raise
    raise last


def details(key: str, pid: str) -> dict | None:
    url = DETAIL.format(pid=urllib.parse.quote(pid, safe="")) + "?languageCode=ja&regionCode=JP"
    return http_json(url, {"X-Goog-Api-Key": key, "X-Goog-FieldMask": DETAIL_FIELDS})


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


def safe_photo_uri(uri: str) -> str:
    if not isinstance(uri, str) or not uri.startswith("https://"):
        return ""
    if "AIza" in uri or "key=" in uri.lower():
        return ""
    return uri


def media(key: str, name: str):
    """(photoUri, jpeg/png bytes). 바이트는 분류에만 쓰고 버린다."""
    path = "/".join(urllib.parse.quote(seg, safe="") for seg in name.split("/"))
    url = f"https://places.googleapis.com/v1/{path}/media?maxHeightPx=320&maxWidthPx=320&skipHttpRedirect=true"
    body = http_json(url, {"X-Goog-Api-Key": key})
    uri = safe_photo_uri(body.get("photoUri") or "")
    if not uri:
        return "", b""
    img_req = urllib.request.Request(uri, headers={"User-Agent": "matzip-photo-picker"})
    with urllib.request.urlopen(img_req, timeout=30) as resp:
        blob = resp.read()
    return uri, blob


def food_score(im) -> float:
    """높을수록 음식 클로즈업에 가깝다.

    따뜻한 픽셀 비율만 보면 빨간 노렌·나무 벽이 점수가 높고, 흰 그릇의 연한 음식은
    떨어진다. 넓은 단색(천·나무)은 깎고, 밝기와 색이 섞인 접시는 올린다.
    """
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
    red_flat = wood = pale = chroma = 0
    tex = 0.0
    tex_n = 0
    top_n = 40 * 12
    for i, (r, g, b) in enumerate(pix):
        mx, mn = max(r, g, b), min(r, g, b)
        sat = (mx - mn) / mx if mx else 0.0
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
        # 노렌처럼 채도 높은 빨강. 노른자·튀김의 주황(녹색 채널이 살아 있음)은 넣지 않는다.
        if r > 150 and g < 90 and b < 90 and r > g + 50:
            red_flat += 1
        if r > b + 25 and g > b + 8 and sat < 0.48 and 70 < r < 190:
            wood += 1
        if mx > 200:
            pale += 1
        if sat > 0.16 and 40 < mx < 245:
            chroma += 1
        if i % 40 != 39:
            nr, ng, nb = pix[i + 1]
            tex += abs(r - nr) + abs(g - ng) + abs(b - nb)
            tex_n += 1
    warm_r, sky_r, top_r = warm / n, sky / n, top_sky / top_n
    green_r, gray_r, sat_m = green / n, gray / n, sat_sum / n
    red_r, wood_r, pale_r, chroma_r = red_flat / n, wood / n, pale / n, chroma / n
    texture = (tex / tex_n / (255 * 3)) if tex_n else 0.0
    score = 0.55 * warm_r + 0.35 * sat_m + 0.08 * min(green_r, 0.22) - 0.85 * top_r - 0.45 * sky_r - 0.30 * max(0.0, gray_r - 0.55)
    if top_r > 0.25 and warm_r < 0.30:
        score -= 0.35
    if gray_r > 0.70 and warm_r < 0.18 and sat_m < 0.16:
        score -= 0.30
    # 넓은 빨간 천(노렌)은 따뜻해도 음식이 아니다. 결이 거의 없는 나무 벽도 같다.
    if red_r > 0.40 and texture < 0.08:
        score -= 0.95
    if wood_r > 0.62 and texture < 0.07 and chroma_r < 0.08:
        score -= 0.85
    # 결 없는 따뜻한 단색은 나무 벽·간판에 가깝다.
    if texture < 0.012 and warm_r > 0.75 and pale_r < 0.25:
        score -= 0.90
    # 흰 그릇·연한 살·두부·맑은 국물.
    if pale_r > 0.28 and sky_r < 0.15 and gray_r < 0.55 and (chroma_r > 0.02 or texture > 0.02 or warm_r > 0.08):
        score += 0.42
    return score


def aspect_ok(ph: dict) -> bool:
    w, h = ph.get("widthPx") or 0, ph.get("heightPx") or 0
    if not w or not h:
        return True
    a = w / h
    return 0.45 <= a <= 2.05


def choose(key: str, photos: list, min_score: float, fetcher=None):
    from PIL import Image

    fetch = fetcher or (lambda name: media(key, name))
    cands = [ph for ph in (photos or []) if ph.get("name") and aspect_ok(ph)][:MAX_CANDIDATES]
    scored = []
    for ph in cands:
        try:
            uri, blob = fetch(ph["name"])
        except ApiError as e:
            # 권한·쿼터는 '음식 사진 없음'이 아니다. 호출한 쪽이 저장하지 않고 멈춰야 한다.
            if e.code in (401, 403, 429):
                raise
            print(f"   사진 실패: {e}")
            continue
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as e:
            print(f"   사진 실패: {e}")
            continue
        if not uri or not blob:
            continue
        try:
            im = Image.open(io.BytesIO(blob))
            im.load()
        except Exception:
            continue
        scored.append((food_score(im), uri, ph))
    scored.sort(key=lambda row: row[0], reverse=True)
    if not scored or scored[0][0] < min_score:
        return None
    # 기준 근처에서 1·2등이 붙으면 간판일 수 있어 버린다. 점수가 분명한 음식은 남긴다.
    if len(scored) > 1 and scored[1][0] >= min_score and scored[0][0] < 0.55 and scored[0][0] < scored[1][0] + 0.05:
        return None
    return scored[0]


def attributions(ph: dict) -> list[dict]:
    out = []
    for a in ph.get("authorAttributions") or []:
        name = (a.get("displayName") or "").strip()
        if name:
            out.append({"name": name[:80], "uri": a.get("uri") or ""})
    return out[:3]


def strip_track(url: str) -> str:
    return __import__("re").sub(r"&g_mp=[^&]*", "", url or "")


def sample_image(kind: str):
    """테스트용 그림. 실제 가게 사진이 아니다."""
    from PIL import Image

    im = Image.new("RGB", (80, 80))
    px = im.load()
    for y in range(80):
        for x in range(80):
            if kind == "warm":
                px[x, y] = (180 + (x * 3) % 50, 90 + (y * 5) % 40, 40 + (x + y) % 30)
            elif kind == "katsu":
                # 노란 튀김, 흰 접시 테두리, 어두운 테이블
                if 18 < x < 62 and 18 < y < 62:
                    px[x, y] = (210 + (x % 5) * 4, 150 + (y % 4) * 6, 40)
                elif 10 < x < 70 and 10 < y < 70:
                    px[x, y] = (236, 232, 224)
                else:
                    px[x, y] = (42, 36, 32)
            elif kind == "sushi":
                if 30 < y < 48:
                    px[x, y] = (232, 186, 170) if (x // 8) % 2 == 0 else (246, 244, 236)
                elif y >= 48:
                    px[x, y] = (244, 244, 238)
                elif (x + y) % 17 == 0:
                    px[x, y] = (40, 130, 70)
                else:
                    px[x, y] = (250, 248, 242)
            elif kind == "tofu":
                px[x, y] = (242, 240, 232)
                if x % 20 < 2 or y % 20 < 2:
                    px[x, y] = (186, 176, 150)
                if (x * 3 + y) % 23 == 0:
                    px[x, y] = (70, 140, 60)
            elif kind == "ramen":
                # 가까이 찍은 흰 그릇. 노란 면과 차슈가 국물 위에 있다.
                if (x - 40) ** 2 + (y - 42) ** 2 < 900:
                    px[x, y] = (236, 214, 168)
                    if y % 4 == 0:
                        px[x, y] = (214, 168, 64)
                    if (x * 2 + y) % 17 == 0:
                        px[x, y] = (186, 78, 68)
                    if (x + y * 3) % 29 == 0:
                        px[x, y] = (64, 130, 62)
                elif (x - 40) ** 2 + (y - 42) ** 2 < 1300:
                    px[x, y] = (250, 248, 242)
                else:
                    px[x, y] = (48, 42, 38)
            elif kind == "noren":
                px[x, y] = (18, 16, 18) if y < 14 else (176, 28, 36)
            elif kind == "wood":
                px[x, y] = (148 + (y % 3), 96 + (y % 2), 52)
            elif kind == "sky":
                px[x, y] = (150, 190, 230) if y < 36 else (170, 170, 168)
            else:
                px[x, y] = (210, 210, 208)
    return im


def self_test() -> int:
    try:
        from PIL import Image  # noqa: F401
    except ImportError:
        print("Pillow 가 필요합니다: pip install pillow")
        return 1
    scores = {k: food_score(sample_image(k)) for k in ("katsu", "sushi", "tofu", "ramen", "warm", "noren", "wood", "sky", "sign")}
    print(" ".join(f"{k}={v:.2f}" for k, v in scores.items()))
    foods = ("katsu", "sushi", "tofu", "ramen", "warm")
    rejects = ("noren", "wood", "sky", "sign")
    if not all(scores[k] >= MIN_SCORE for k in foods):
        print("연한 음식까지 남아야 합니다")
        return 1
    if not all(scores[k] < MIN_SCORE for k in rejects):
        print("노렌·나무·하늘·간판은 빠지어야 합니다")
        return 1
    # 첫 장이 노렌이어도 나머지 음식을 채점해 음식을 고른다.
    photos = [
        {"name": "places/p/photos/noren", "widthPx": 800, "heightPx": 800},
        {"name": "places/p/photos/katsu", "widthPx": 800, "heightPx": 800},
    ]

    def fetch(name):
        kind = "noren" if name.endswith("noren") else "katsu"
        buf = io.BytesIO()
        sample_image(kind).save(buf, format="PNG")
        return "https://lh3.googleusercontent.com/" + kind, buf.getvalue()

    picked = choose("", photos, MIN_SCORE, fetcher=fetch)
    if not picked or not picked[2]["name"].endswith("katsu"):
        print("첫 노렌에서 멈추면 안 됩니다")
        return 1
    print("self-test 통과")
    return 0


def is_fresh(prev: dict | None, hours: float) -> bool:
    raw = (prev or {}).get("fetched_at") or ""
    if not raw or hours <= 0:
        return False
    try:
        ts = dt.datetime.fromisoformat(raw if len(raw) > 10 else raw + "T00:00:00+00:00")
        if ts.tzinfo is None:
            ts = ts.replace(tzinfo=dt.timezone.utc)
    except ValueError:
        return False
    age = dt.datetime.now(dt.timezone.utc) - ts
    return age.total_seconds() < hours * 3600


def stamp() -> str:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()


def run_mock(path: str) -> int:
    """키 없이 픽스처로 고르기만 확인한다. 파일을 쓰지 않는다."""
    from PIL import Image

    fx = json.loads(Path(path).read_text(encoding="utf-8"))

    def blob_for(kind: str) -> bytes:
        buf = io.BytesIO()
        sample_image(kind if kind in ("warm", "katsu", "sushi", "tofu", "ramen", "noren", "wood", "sky") else "sign").save(buf, format="PNG")
        return buf.getvalue()

    media_fx = fx.get("media") or {}
    bad = 0
    for place in fx.get("places") or []:
        def fetch(name, _media=media_fx):
            rec = _media.get(name) or {}
            uri = safe_photo_uri(rec.get("photoUri") or "")
            if not uri:
                return "", b""
            return uri, blob_for(rec.get("kind") or "sign")

        picked = choose("", place.get("photos") or [], MIN_SCORE, fetcher=fetch)
        expect = place.get("expect")
        got = picked[2]["name"] if picked else None
        ok = got == expect
        print(f"{'OK' if ok else 'NG'} {place.get('id')}: {got} (기대 {expect})")
        if not ok:
            bad += 1
    if bad:
        print(f"mock 실패 {bad}")
        return 1
    print("mock 통과")
    return 0


def main() -> int:
    """사진 주소는 저장하지 않는다. 채점은 --self-test / --mock 로만 확인한다.

    화면의 사진은 worker/ 가 가게를 열 때 Places 에서 새로 받아 돌려준다.
    401/403/429 는 choose() 가 그대로 올려서, 호출한 쪽이 '음식 없음'으로 적지 못한다.
    """
    ap = argparse.ArgumentParser()
    ap.add_argument("--self-test", action="store_true")
    ap.add_argument("--mock", metavar="FIXTURE", help="API 키 없이 픽스처로 고르기만 확인")
    ap.add_argument("--min-score", type=float, default=MIN_SCORE)
    args = ap.parse_args()
    if args.self_test:
        return self_test()
    if args.mock:
        return run_mock(args.mock)
    print("사진 주소와 사진 이름은 저장하지 않습니다. Places 는 둘 다 금방 만료되고, 저장하지 말라고 합니다.")
    print("음식 사진은 worker/ 를 배포한 뒤 페이지가 열릴 때 새로 받습니다. README 의 배포 순서를 보세요.")
    print("채점만 확인: python3 scripts/google_photos.py --self-test")
    return 2


if __name__ == "__main__":
    sys.exit(main())
