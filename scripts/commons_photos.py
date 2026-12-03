#!/usr/bin/env python3
"""위키미디어 공용에서 그 가게를 찍은 자유 라이선스 사진만 고른다.

파일 설명에 가게 이름과 가게라는 말이 같이 있어야 한다.
CC0 / CC BY / CC BY-SA / 퍼블릭 도메인만. 없으면 비운다.
"""
from __future__ import annotations

import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MASTER = ROOT / "data" / "restaurants.json"
OUT = ROOT / "data" / "commons.json"
UA = "matzip-commons/1.0 (static restaurant guide; no account)"
FREE = re.compile(r"^(CC0|CC BY-SA|CC BY|Public domain|PD)( |$)", re.I)
CITY = {"osaka": "大阪", "kyoto": "京都", "kobe": "神戸", "nara": "奈良"}
HINT = ("店", "料理", "レストラン", "食堂", "本店", "支店", "メニュー", "restaurant", "Restaurant")


def get(params: dict) -> dict:
    q = urllib.parse.urlencode(params)
    url = "https://commons.wikimedia.org/w/api.php?" + q
    last = None
    for i in range(5):
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        try:
            with urllib.request.urlopen(req, timeout=40) as res:
                return json.loads(res.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            last = e
            if e.code != 429:
                raise
            time.sleep(6 * (i + 1))
    raise last


def plain(meta: dict, key: str) -> str:
    raw = ((meta or {}).get(key) or {}).get("value") or ""
    return re.sub(r"<[^>]+>", " ", raw)


def search(name: str, city: str) -> list[str]:
    data = get({
        "action": "query", "format": "json", "list": "search",
        "srnamespace": "6", "srlimit": "5", "srsearch": f'"{name}" {city}',
    })
    return [h["title"] for h in (data.get("query") or {}).get("search") or []]


def info(title: str) -> dict | None:
    data = get({
        "action": "query", "format": "json", "titles": title,
        "prop": "imageinfo", "iiprop": "url|extmetadata|mime",
        "iiurlwidth": "640",
    })
    for page in ((data.get("query") or {}).get("pages") or {}).values():
        infos = page.get("imageinfo") or []
        if infos:
            return infos[0]
    return None


def ok_place(name: str, blob: str, city: str) -> bool:
    if name not in blob:
        return False
    hinted = any(h in blob for h in HINT)
    if re.fullmatch(r"[A-Za-z0-9 .'-]+", name):
        return hinted
    if len(name) < 3:
        return hinted and city in blob
    return hinted or city in blob


def main() -> None:
    items = json.loads(MASTER.read_text(encoding="utf-8"))
    found = {}
    for i, r in enumerate(items):
        name = (r.get("name_ja") or "").strip()
        city = CITY.get(r.get("region") or "", "")
        if len(name) < 2 or not city:
            continue
        time.sleep(0.8)
        try:
            titles = search(name, city)
        except Exception as e:
            print("search fail", r["id"], type(e).__name__, e, flush=True)
            continue
        for title in titles:
            if title.lower().endswith(".pdf") or title.lower().endswith(".svg"):
                continue
            time.sleep(0.8)
            try:
                inf = info(title)
            except Exception as e:
                print("info fail", r["id"], type(e).__name__, flush=True)
                continue
            if not inf:
                continue
            mime = inf.get("mime") or ""
            if not mime.startswith("image/") or "svg" in mime:
                continue
            meta = inf.get("extmetadata") or {}
            lic = re.sub(r"\s+", " ", plain(meta, "LicenseShortName")).strip()
            if not FREE.match(lic):
                continue
            blob = " ".join(plain(meta, k) for k in ("ImageDescription", "ObjectName", "Categories")) + " " + title
            if not ok_place(name, blob, city):
                continue
            src = inf.get("thumburl") or inf.get("url") or ""
            if not src.startswith("https://upload.wikimedia.org/"):
                continue
            file_url = "https://commons.wikimedia.org/wiki/" + urllib.parse.quote(title.replace(" ", "_"))
            author = re.sub(r"\s+", " ", plain(meta, "Artist")).strip()[:80] or "작가 미상"
            found[r["id"]] = {
                "src": src, "author": author, "license": lic,
                "file": file_url, "kind": "place", "title": title,
            }
            print("yes", r["id"], r.get("name_ko"), lic, title, flush=True)
            break
        if i % 25 == 0:
            print("..", i, "found", len(found), flush=True)
    OUT.write_text(json.dumps({"places": found}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("found", len(found), flush=True)


if __name__ == "__main__":
    main()
