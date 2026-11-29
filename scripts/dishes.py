#!/usr/bin/env python3
"""대표 메뉴 이름·한 줄 설명을 기존 signature 에서만 만든다.

새 가게를 넣거나 signature 문장을 지어내지 않는다.
- high: 기록된 대표 메뉴가 구체적인 음식 이름
- medium: 기록은 있지만 종류·코스 수준 (오코노미야키, 오마카세 스시 등)
- low: signature 가 비어 있음 → dish 는 비움 (화면은 카테고리를 폴백으로 씀)

일본어는 signature 괄호 안에 이미 있는 표기를 우선하고,
없을 때만 표준 메뉴 단어 사전으로 붙인다 (규카츠 → 牛カツ).
사전에 없는 고유 메뉴명은 일본어를 추측하지 않는다.

  python3 scripts/dishes.py          # 통계만 출력 (파일은 안 바꿈)
  python3 scripts/build.py           # 빌드할 때 이 필드를 다시 채움
"""
from __future__ import annotations

import json
import re
import sys
import unicodedata
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MASTER = ROOT / "data" / "restaurants.json"

# 긴 키가 먼저 맞도록 아래에서 길이순으로 찾는다.
GLOSSARY = {
    "돈코츠 라멘": "豚骨ラーメン",
    "쇼유 라멘": "醤油ラーメン",
    "시오 라멘": "塩ラーメン",
    "미소 라멘": "味噌ラーメン",
    "야마이모야키": "山芋焼",
    "스지네기야키": "すじねぎ焼き",
    "오코노미야키": "お好み焼き",
    "모던야키": "モダン焼き",
    "네기야키": "ねぎ焼き",
    "부타타마": "豚玉",
    "키츠네우동": "きつねうどん",
    "오지야우동": "おじやうどん",
    "카레우동": "カレーうどん",
    "카레 우동": "カレーうどん",
    "자루 소바": "ざるそば",
    "자루소바": "ざるそば",
    "함박스테이크": "ハンバーグ",
    "치즈케이크": "チーズケーキ",
    "핫케이크": "ホットケーキ",
    "나폴리탄": "ナポリタン",
    "오므라이스": "オムライス",
    "히레카츠": "ヒレカツ",
    "로스카츠": "ロースカツ",
    "멘치카츠": "メンチカツ",
    "비프카츠": "ビーフカツ",
    "쿠시카츠": "串カツ",
    "타코야키": "たこ焼き",
    "아카시야키": "明石焼き",
    "다마고야키": "玉子焼",
    "라디오야키": "ラヂオ焼",
    "중화소바": "中華そば",
    "츠케멘": "つけ麺",
    "츠케소바": "つけそば",
    "돈카츠": "とんかつ",
    "톤카츠": "とんかつ",
    "규카츠": "牛カツ",
    "덴푸라": "天ぷら",
    "카이세키": "懐石",
    "가이세키": "懐石",
    "야키토리": "焼鳥",
    "야키니쿠": "焼肉",
    "스키야키": "すき焼き",
    "샤부샤부": "しゃぶしゃぶ",
    "오코노미": "お好み",
    "우동스키": "うどんすき",
    "니쿠스이": "肉吸い",
    "사바즈시": "鯖寿司",
    "유도후": "湯豆腐",
    "오반자이": "おばんざい",
    "부타만": "豚まん",
    "슈마이": "焼売",
    "교자": "餃子",
    "우나동": "うな丼",
    "우나기": "うなぎ",
    "간토니": "関東煮",
    "도테야키": "どて焼",
    "카키고리": "かき氷",
    "미타라시": "みたらし",
    "오하기": "おはぎ",
    "젠자이": "ぜんざい",
    "파르페": "パフェ",
    "몽블랑": "モンブラン",
    "안미쓰": "あんみつ",
    "크로켓": "コロッケ",
    "고로케": "コロッケ",
    "고베규": "神戸牛",
    "스테이크": "ステーキ",
    "호르몬": "ホルモン",
    "하라미": "ハラミ",
    "오토로": "大トロ",
    "라멘": "ラーメン",
    "우동": "うどん",
    "소바": "そば",
    "스시": "寿司",
    "초밥": "寿司",
    "카레": "カレー",
    "장어": "うなぎ",
    "오뎅": "おでん",
    "당고": "団子",
    "푸딩": "プリン",
    "와규": "和牛",
    "유바": "湯葉",
    "빙수": "かき氷",
    "우설": "牛タン",
    "마구로": "マグロ",
    "코다마": "小玉",
}

# 이 패턴에 정확히 들어가면 '종류 수준'(medium). 고유 메뉴명이 있으면 high.
BROAD = re.compile(
    r"^(?:(?:오마카세|제철|점심|저녁|디너|런치|아침|원조|명물|코스|간사이식|간사이|교|정통)\s+)*"
    r"(?:에도마에|소고기|와규|고베규|흑모와규|숯불|철판|주문 후 굽는)?\s*"
    r"(?:스시|초밥|가이세키|카이세키|야키니쿠|호르몬|라멘|우동|소바|야키토리|규카츠|돈카츠|덴푸라|튀김|"
    r"스테이크|스키야키|샤부샤부|커피|홍차|케이크|빵|디저트|화과자|교자|장어|쿠시카츠|타코야키|"
    r"오코노미야키|카레|이자카야|다치노미|중화|일식|양식|경양식|킷사텐)"
    r"(?:\s*[·・]\s*(?:야키니쿠|호르몬|우동|소바|라멘|스시|교자|케이크|디저트|빵|커피))*"
    r"(?:\s*(?:코스|정식|메뉴|오마카세))?$"
)
VAGUE = re.compile(r"오마카세|킷사텐 메뉴|클래식 킷사텐|커피와|코스$")
DESC_CHUNK = re.compile(r"(내는|하는|넣은|올린|담은|곁들인|중심의|스타일|위주|리필|포함|등\s|리뷰|언급)")
WEAK_SEG = re.compile(r"^(일품|등|메뉴|코스|정식|세트|리뷰.*|언급.*|\d+.*)$")
PRICE = re.compile(r"\s*\d{1,3}(?:,\d{3})*\s*엔")
PAREN = re.compile(r"[（(]([^）)]*)[）)]")
QUOTE = re.compile(r"'([^']{2,40})'|「([^」]{2,40})」|\"([^\"]{2,40})\"")
JA_RUN = re.compile(r"[\u3040-\u30ff\u4e00-\u9fff々〆ヵヶー]+")
HANGUL = re.compile(r"[가-힣]")
_GLOSSARY_KEYS = sorted(GLOSSARY, key=len, reverse=True)

# 대표 메뉴가 이렇게 나와야 한다 (회귀 방지). 값은 dish 안에 포함되면 통과.
CHECKS = {
    "osaka-001": ("high", "마구로 호호 아부리"),
    "osaka-020": ("medium", "오코노미야키"),
    "osaka-026": ("high", "키츠네우동"),
    "osaka-028": ("high", "야마이모야키"),
    "osaka-048": ("medium", "오마카세 스시"),
    "osaka-152": ("low", None),
}


def _nfkc(s: str) -> str:
    return unicodedata.normalize("NFKC", s or "").strip()


def ja_only(inner: str) -> str | None:
    """괄호 안에서 일본어 표기만. 한국어 풀이·가격 설명은 버린다."""
    inner = re.split(r"\s*[—–]\s*", inner or "", maxsplit=1)[0]
    kept = []
    for bit in re.split(r"[,，、]", inner):
        runs = JA_RUN.findall(bit)
        hang = HANGUL.findall(bit)
        if runs and len("".join(runs)) > len("".join(hang)):
            kept.append("".join(runs))
    return "・".join(kept) if kept else None


def glossary_ja(part: str) -> str | None:
    """표준 메뉴 단어가 이름의 반 이상을 차지할 때만 일본어를 붙인다."""
    s = re.sub(r"[\s·・]", "", part or "")
    if not s:
        return None
    if part in GLOSSARY:
        return GLOSSARY[part]
    i, hits, covered = 0, [], 0
    while i < len(s):
        hit = None
        for key in _GLOSSARY_KEYS:
            kk = key.replace(" ", "")
            if s.startswith(kk, i):
                hit = (kk, GLOSSARY[key])
                break
        if hit:
            if hit[1] not in hits:
                hits.append(hit[1])
            covered += len(hit[0])
            i += len(hit[0])
        else:
            i += 1
    if hits and covered >= 0.5 * len(s):
        return "・".join(hits)
    return None


def _strip_parens(s: str) -> tuple[str, str | None]:
    """괄호를 깊이까지 걷어 낸다. '눈(雪)' / '雪(유키)' 둘 다 한국어 이름 + 일본어로 맞춘다."""
    out, jas, buf = [], [], []
    depth = 0
    hangul_inner = []
    for ch in s:
        if ch in "(（":
            if depth == 0:
                buf, hangul_inner = [], []
            else:
                buf.append(ch)
            depth += 1
        elif ch in ")）" and depth:
            depth -= 1
            if depth == 0:
                inner = "".join(buf)
                j = ja_only(inner)
                if j:
                    jas.append(j)
                elif HANGUL.search(inner) and not JA_RUN.search(inner):
                    hangul_inner.append(re.sub(r"\s+", " ", inner).strip())
                buf = []
            else:
                buf.append(ch)
        elif depth:
            buf.append(ch)
        else:
            out.append(ch)
    name = re.sub(r"\s+", " ", "".join(out)).strip(" ·./")
    # 雪(유키) 처럼 바깥이 일본어·안이 한국어면 뒤집는다
    if hangul_inner and JA_RUN.search(name) and len(HANGUL.findall(name)) <= 1:
        ja = "".join(JA_RUN.findall(name))
        ko = hangul_inner[0]
        if ja:
            return ko, ja
    return name, ("・".join(jas) if jas else None)


def _names_from_seg(seg: str) -> list[tuple[str, str | None]]:
    seg = PRICE.sub("", seg).strip()
    quotes = [q for m in QUOTE.finditer(seg) for q in m.groups() if q]
    found = []
    sources = quotes or [seg]
    for src in sources:
        name, ja = _strip_parens(src if quotes else seg)
        name = re.sub(r"\s+", " ", name).strip(" ·./'\"")
        if not _usable(name) or WEAK_SEG.match(name):
            continue
        if any(name == prev for prev, _ in found):
            continue
        found.append((name, ja or glossary_ja(name)))
        if quotes and len(found) >= 3:
            break
    return found


def _usable(seg: str) -> bool:
    if not seg or len(seg) < 2 or len(seg) > 28:
        return False
    if DESC_CHUNK.search(seg):
        return False
    if not HANGUL.search(seg) and not re.search(r"[A-Za-z]", seg):
        return False
    return True


def _split_outside(s: str) -> list[str]:
    """쉼표·슬래시·더하기로만 메뉴를 나눈다. 가운데점(·)은 '야키니쿠·호르몬'처럼 한 이름이다.
    괄호 안과 26,620 같은 천 단위 쉼표는 자르지 않는다."""
    parts, buf, depth = [], [], 0
    for i, ch in enumerate(s):
        if ch in "(（":
            depth += 1
            buf.append(ch)
        elif ch in ")）" and depth:
            depth = max(0, depth - 1)
            buf.append(ch)
        elif depth == 0 and ch in ",，、/+":
            if ch == "," and buf and buf[-1].isdigit() and i + 1 < len(s) and s[i + 1].isdigit():
                buf.append(ch)
            else:
                parts.append("".join(buf))
                buf = []
        else:
            buf.append(ch)
    parts.append("".join(buf))
    return [p.strip() for p in parts if p.strip()]


def _head_only(s: str) -> str:
    """괄호 밖의 대시 뒤는 설명이라 이름에서 뺀다."""
    depth = 0
    i = 0
    while i < len(s):
        ch = s[i]
        if ch in "(（":
            depth += 1
        elif ch in ")）" and depth:
            depth -= 1
        elif depth == 0 and s.startswith(" — ", i) or (depth == 0 and s.startswith(" – ", i)):
            return s[:i]
        i += 1
    return s


def dish_parts(signature: str) -> list[tuple[str, str | None]]:
    sig = _nfkc(signature)
    head = _head_only(sig)
    out: list[tuple[str, str | None]] = []
    for seg in _split_outside(head):
        for name, ja in _names_from_seg(seg):
            if any(name == prev for prev, _ in out):
                continue
            out.append((name, ja))
            if len(out) >= 3:
                return out
    if out:
        return out
    # 문장형 대표 메뉴는 짧게 줄이되, 기록된 말 안에서만 자른다.
    name, ja = _strip_parens(head)
    name = re.sub(r"\s+", " ", name).strip(" ·./")
    tail = re.search(r"(?:내는|하는|넣은|올린|담은|뺀)\s+(.+)$", name)
    if tail:
        name = tail.group(1).strip()
    sflat = re.sub(r"[\s·・]", "", name)
    for key in _GLOSSARY_KEYS:
        if key in name and sflat.endswith(key.replace(" ", "")) and len(name) > len(key) + 6:
            name = name[name.rfind(key):].strip()
            break
    if len(name) > 32:
        cut = name[:32]
        sp = max(cut.rfind(" "), cut.rfind("·"), cut.rfind(","))
        name = (cut[:sp] if sp >= 10 else cut).rstrip(" ,·") + "…"
    if name:
        out.append((name, ja or glossary_ja(name)))
    return out


def _format(parts: list[tuple[str, str | None]]) -> tuple[str, str | None]:
    bits, jas = [], []
    for ko, ja in parts:
        if ja and ja not in ko:
            bits.append(f"{ko} ({ja})")
            jas.append(ja)
        else:
            bits.append(ko)
    return " · ".join(bits), (" · ".join(jas) if jas else None)


def _confidence(parts: list[tuple[str, str | None]], category: str) -> str:
    blob = " ".join(ko for ko, _ in parts)
    norm = lambda s: re.sub(r"[\s·・]", "", s or "")
    cat_norms = {norm(category)} | {norm(b) for b in re.split(r"[·・/]", category or "")}
    if norm(blob) in cat_norms or BROAD.fullmatch(blob) or (VAGUE.search(blob) and BROAD.search(blob)):
        return "medium"
    # '오마카세 스시', '가이세키 코스' 처럼 종류+코스만 있는 경우
    if VAGUE.search(blob) and not re.search(r"[가-힣]{3,}", re.sub(r"오마카세|코스|정식|메뉴|킷사텐|클래식|커피와|커피|일본요리|경양식|일품", "", blob)):
        return "medium"
    return "high"


def _clip(s: str, n: int = 110) -> str:
    s = re.sub(r"\s+", " ", s).strip()
    if len(s) <= n:
        return s
    cut = s[:n]
    i = max(cut.rfind(" "), cut.rfind(","), cut.rfind("·"), cut.rfind("—"), cut.rfind("/"))
    if i >= 60:
        cut = cut[:i]
    return cut.rstrip(" ,·—-/") + "…"


def derive(r: dict) -> dict:
    """한 가게의 dish / dish_ja / dish_confidence / serves. signature 는 그대로."""
    if r.get("dish_locked"):
        return {
            "dish": r.get("dish"),
            "dish_ja": r.get("dish_ja"),
            "dish_confidence": r.get("dish_confidence") or "high",
            "serves": r.get("serves"),
        }
    sig = _nfkc(r.get("signature") or "")
    if not sig:
        return {"dish": None, "dish_ja": None, "dish_confidence": "low", "serves": None}
    parts = dish_parts(sig)
    if not parts:
        return {"dish": None, "dish_ja": None, "dish_confidence": "low", "serves": _clip(sig)}
    dish, dish_ja = _format(parts)
    # 문장에서 억지로 줄인 경우(말줄임)는 종류·설명 수준으로 둔다
    conf = "medium" if dish.endswith("…") else _confidence(parts, r.get("category") or "")
    plain = " ".join(ko for ko, _ in parts)
    serves = None if _nfkc(sig) == plain or _nfkc(sig) == dish else _clip(sig)
    if serves and serves.rstrip("…") == plain:
        serves = None
    return {"dish": dish, "dish_ja": dish_ja, "dish_confidence": conf, "serves": serves}


def apply_dishes(items: list[dict]) -> Counter:
    """마스터 항목에 필드를 채운다. 가게 수·signature 는 바꾸지 않는다."""
    counts: Counter = Counter()
    for r in items:
        got = derive(r)
        for k, v in got.items():
            if v is None:
                r.pop(k, None)
            else:
                r[k] = v
        counts[got["dish_confidence"]] += 1
    return counts


def coverage(items: list[dict]) -> Counter:
    return Counter((r.get("dish_confidence") or "low") for r in items)


def check(items: list[dict]) -> list[str]:
    by = {r["id"]: r for r in items}
    bad = []
    for rid, (conf, needle) in CHECKS.items():
        r = by.get(rid)
        if not r:
            bad.append(f"{rid}: 없음")
            continue
        got = derive(r)
        if got["dish_confidence"] != conf:
            bad.append(f"{rid}: confidence {got['dish_confidence']} (기대 {conf}) dish={got['dish']}")
        if needle and (not got["dish"] or needle not in got["dish"]):
            bad.append(f"{rid}: dish={got['dish']} 에 '{needle}' 없음")
        if needle is None and got["dish"]:
            bad.append(f"{rid}: dish 가 비어 있어야 함 → {got['dish']}")
    return bad


def main() -> int:
    items = json.loads(MASTER.read_text(encoding="utf-8"))
    bad = check(items)
    counts: Counter = Counter()
    samples = {"high": [], "medium": [], "low": []}
    for r in items:
        got = derive(r)
        counts[got["dish_confidence"]] += 1
        if len(samples[got["dish_confidence"]]) < 8:
            samples[got["dish_confidence"]].append(f"{r['id']} {r['name_ko']} | {got['dish']} | {got['serves']}")
    print(f"총 {len(items)}곳 · 구체(high) {counts['high']} · 종류(medium) {counts['medium']} · 없음(low) {counts['low']}")
    for k in ("high", "medium", "low"):
        print(f"--- {k}")
        for line in samples[k]:
            print(" ", line)
    if bad:
        print("체크 실패:")
        for b in bad:
            print(" ", b)
        return 1
    print("체크 통과")
    return 0


if __name__ == "__main__":
    sys.exit(main())
