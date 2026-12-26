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
    "가모지루 소바": "鴨汁そば",
    "니신소바": "にしんそば",
    "소바메시": "そばめし",
    "소바가키": "そばがき",
    "가키노하즈시": "柿の葉寿司",
    "모리소바": "もりそば",
    "하리소바": "はりそば",
    "스지야키": "すじ焼",
    "만보야키": "まんぼ焼き",
    "흑모와규": "黒毛和牛",
    "붓카케 우동": "ぶっかけうどん",
    "가모지루": "鴨汁",
    "젤라토": "ジェラート",
    "빵": "パン",
}

# 한눈에 보는 이름. 이보다 길면 뒤 항목을 버리고, 원문은 serves 에 남긴다.
MAX_KO = 34
MODIFIERS = {
    "명물", "원조", "특제", "특상", "제철", "오늘의", "점심", "저녁", "디너", "런치",
    "아침", "숯불", "정통", "간사이식", "클래식", "오마카세", "코스", "정식", "메뉴",
}
# 이 단어만 있으면 '종류 수준'. 더 구체적인 이름이 있으면 high.
GENERIC = {
    "라멘", "우동", "소바", "스시", "초밥", "카레", "교자", "야키니쿠", "호르몬", "야키토리",
    "돈카츠", "톤카츠", "규카츠", "타코야키", "오코노미야키", "덴푸라", "튀김", "스테이크",
    "커피", "빵", "케이크", "장어", "오뎅", "와규", "푸딩", "우나기", "쿠시카츠",
}
BROAD = re.compile(
    r"^(?:(?:오마카세|제철|점심|저녁|디너|런치|아침|원조|명물|코스|간사이식|간사이|교|정통)\s+)*"
    r"(?:에도마에|소고기|와규|고베규|흑모와규|숯불|철판|주문 후 굽는)?\s*"
    r"(?:스시|초밥|가이세키|카이세키|야키니쿠|호르몬|라멘|우동|소바|야키토리|규카츠|돈카츠|덴푸라|튀김|"
    r"스테이크|스키야키|샤부샤부|커피|홍차|케이크|빵|디저트|화과자|교자|장어|쿠시카츠|타코야키|"
    r"오코노미야키|카레|이자카야|다치노미|중화|일식|양식|경양식|킷사텐)"
    r"(?:\s*[·・]\s*(?:야키니쿠|호르몬|우동|소바|라멘|스시|교자|케이크|디저트|빵|커피))*"
    r"(?:\s*(?:코스|정식|메뉴|오마카세))?$"
)
VAGUE = re.compile(r"오마카세|킷사텐 메뉴|클래식 킷사텐|커피와|코스$|정식$")
DESC_CHUNK = re.compile(r"(내는|하는|넣은|올린|담은|곁들인|중심의|스타일|위주|리필|포함|굽는|끓인|직송|재현한|조린|절인|훈제|구운)")
SKIP_PAREN = re.compile(r"등|계열|리뷰|언급|현지명|밑간|스타일|한정|리필")
TECHNIQUE = re.compile(r"불|직화|화로")
WEAK_SEG = re.compile(r"^(일품|등|메뉴|코스|정식|세트|리뷰.*|언급.*|\d+.*)$")
PRICE = re.compile(r"\s*\d{1,3}(?:,\d{3})*\s*엔")
PAREN = re.compile(r"[（(]([^）)]*)[）)]")
QUOTE = re.compile(r"'([^']{2,40})'|「([^」]{2,40})」|\"([^\"]{2,40})\"")
JA_RUN = re.compile(r"[\u3040-\u30ff\u4e00-\u9fff々〆ヵヶー]+")
HANGUL = re.compile(r"[가-힣]")
_GLOSSARY_KEYS = sorted(GLOSSARY, key=len, reverse=True)

# 대표 메뉴가 이렇게 나와야 한다 (회귀 방지). 값은 dish 안에 포함되면 통과.
CHECKS = {
    "osaka-001": ("high", "참치 볼살 (まぐろのホホ肉のあぶり)"),
    "osaka-020": ("high", "파인애플"),
    "osaka-026": ("high", "키츠네우동"),
    "osaka-028": ("high", "야마이모야키"),
    "osaka-048": ("medium", "오마카세 스시"),
    "osaka-077": ("high", "돼지고기 오코노미야키 (ふわとろ豚玉)"),
    "osaka-080": ("high", "와규 안심과 성게"),
    "osaka-152": ("medium", "야키토리 6종"),
    "osaka-156": ("high", "검은 식초 소고기"),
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


def _flat(s: str) -> str:
    return re.sub(r"[\s·・]", "", s or "")


def glossary_ja(part: str) -> str | None:
    """이름 전체가 표준 메뉴 단어일 때만 일본어를 붙인다.

    '니신소바'처럼 앞이 사전에 없는데 '소바'만 붙어 (そば)가 되는 일은 없다.
    명물·원조·코스 같은 수식어는 빼고 남은 부분이 전부 맞을 때만 붙인다.
    """
    raw = (part or "").strip()
    if not raw:
        return None
    if raw in GLOSSARY:
        return GLOSSARY[raw]
    flat = _flat(raw)
    if flat in GLOSSARY:
        return GLOSSARY[flat]
    tokens = [t for t in re.split(r"[\s·・]+", raw) if t]
    core = [t for t in tokens if t not in MODIFIERS]
    if not core:
        return None
    s = _flat("".join(core))
    if s in GLOSSARY:
        return GLOSSARY[s]
    i, hits = 0, []
    while i < len(s):
        hit = None
        for key in _GLOSSARY_KEYS:
            kk = key.replace(" ", "")
            if s.startswith(kk, i):
                hit = (kk, GLOSSARY[key])
                break
        if not hit:
            return None
        if hit[1] not in hits:
            hits.append(hit[1])
        i += len(hit[0])
    return "・".join(hits) if hits else None


def _has_glossary(s: str) -> bool:
    flat = _flat(s)
    return any(k.replace(" ", "") in flat for k in _GLOSSARY_KEYS)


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


def _batchim(ch: str) -> bool | None:
    if not ch:
        return None
    code = ord(ch) - 0xAC00
    if code < 0 or code > 11171:
        return None
    return code % 28 != 0


# 끝이 조사처럼 보이지만 단어의 일부인 메뉴·지명. 니쿠자가(肉じゃが), 계란말이, 가나자와.
KEEP_WORD = {
    "니쿠자가", "계란말이", "달걀말이", "전갱이", "카시와", "지쿠와",
    "가나자와", "나니와", "오키나와", "오가와", "오오가", "타니가와", "토요나가",
    "히로카와", "후쿠나가", "타가와", "히로사와", "아라카와", "아라가와",
    "시노와", "가스가", "도요카와", "이치와", "다이가",
}


def _strip_particle(name: str) -> str:
    """'히레와' '탕수육이'처럼 조사만 붙은 끝은 음식 이름에서 뗀다."""
    last = (name or "").split()[-1] if name else ""
    if last in KEEP_WORD or name in KEEP_WORD:
        return name
    m = re.match(r"^(.*[가-힣])(와|과|이|가|을|를|은|는|의)$", name or "")
    if not m or len(m.group(1)) < 2:
        return name
    stem, part = m.group(1), m.group(2)
    has = _batchim(stem[-1])
    if has is None:
        return name
    no_batchim = part in ("와", "가", "를", "는")
    with_batchim = part in ("과", "이", "을", "은")
    if no_batchim and has:
        return name
    if with_batchim and not has:
        return name
    return stem


def _short(name: str) -> bool:
    if not name or len(name) < 2 or len(name) > 18:
        return False
    if DESC_CHUNK.search(name) or WEAK_SEG.match(name):
        return False
    if re.search(r"약\s*\d|품[,，]?$|^\d|엔$", name):
        return False
    # '화덕에서 장작'처럼 불·도구로 끝나는 조각은 메뉴가 아니다.
    tail = re.search(r"에서\s+(\S+)$", name)
    if tail and len(tail.group(1)) <= 4 and not glossary_ja(tail.group(1)) and not _has_glossary(name):
        return False
    if not HANGUL.search(name) and not re.search(r"[A-Za-z]", name):
        return False
    return True


def _course_title(name: str) -> str | None:
    """문장 끝의 '덴푸라 오마카세'·'일본요리 코스'처럼 짧은 코스 이름만."""
    for end in ("코스", "오마카세"):
        idx = name.rfind(end)
        if idx < 0:
            continue
        window = name[max(0, idx - 24):idx + len(end)]
        words = window.split()
        cands = []
        for i in range(len(words)):
            cand = " ".join(words[i:]).strip()
            if not cand.endswith(end) or not (4 <= len(cand) <= 22):
                continue
            if DESC_CHUNK.search(cand) or "셰프" in cand:
                continue
            cands.append(cand)
        if not cands:
            continue
        tight = [c for c in cands if not re.search(r"(으로|에서|는 |과 |를 |을 |맛)", c)]
        def _starts_ok(c: str) -> bool:
            first = c.split()[0]
            if glossary_ja(first) or first in MODIFIERS:
                return True
            return bool(re.match(r"^(?:이노베이티브|프렌치|일본|중화|중국|에도마에|제철|닭|스시|\d+품)", c))
        started = [c for c in (tight or cands) if _starts_ok(c)]
        pool = started or tight or cands
        return max(pool, key=len)
    return None


def _quote_name(q: str) -> tuple[str, str | None]:
    """'고사카 닭(高坂鶏)'처럼 따옴표 안 괄호는 일본어 풀이다. 이름만 남긴다."""
    q = (q or "").strip()
    # 괄호 뒤에 이름(코스)이 이어지면 풀이가 아니므로 건드리지 않는다.
    m = re.match(r"^(.{2,20}?)[（(]([^）)]*)[）)]\s*$", q)
    if m:
        head = re.sub(r"\s+", " ", m.group(1)).strip()
        if _short(head):
            return head, ja_only(m.group(2))
    return q, None


def _quote_is_dish(q: str) -> bool:
    q = (q or "").strip()
    if not _short(q):
        return False
    if TECHNIQUE.search(q) and not _has_glossary(q):
        return False
    return True


def _split_depth(s: str, seps: str) -> list[str]:
    """괄호·따옴표 밖만 자른다. '타르틴(연근·파)'의 가운데점, 11,000 같은 천 단위 쉼표는 자르지 않는다."""
    parts, buf = [], []
    depth = 0
    quote = None
    for i, ch in enumerate(s):
        if quote:
            buf.append(ch)
            if ch == quote:
                quote = None
            continue
        if ch in "'\"「":
            quote = "」" if ch == "「" else ch
            buf.append(ch)
        elif ch in "(（":
            depth += 1
            buf.append(ch)
        elif ch in ")）" and depth:
            depth -= 1
            buf.append(ch)
        elif depth == 0 and ch in seps:
            if ch == "," and buf and buf[-1].isdigit() and i + 1 < len(s) and s[i + 1].isdigit():
                buf.append(ch)
                continue
            parts.append("".join(buf))
            buf = []
        else:
            buf.append(ch)
    parts.append("".join(buf))
    return [p.strip() for p in parts if p.strip()]


def _cut_etc(s: str) -> str:
    """괄호 밖의 '등' 뒤에서 자른다."""
    depth = 0
    quote = None
    i = 0
    while i < len(s):
        ch = s[i]
        if quote:
            if ch == quote:
                quote = None
            i += 1
            continue
        if ch in "'\"「":
            quote = "」" if ch == "「" else ch
        elif ch in "(（":
            depth += 1
        elif ch in ")）" and depth:
            depth -= 1
        elif depth == 0 and s.startswith(" 등", i):
            return s[:i].strip()
        i += 1
    return s


def _paren_dish(seg: str) -> str | None:
    """괄호 안 한국어가 더 구체적인 메뉴명이면 그걸 쓴다. '등·현지명·밑간' 설명은 버린다."""
    inner = []
    depth = 0
    buf = []
    for ch in seg:
        if ch in "(（":
            if depth == 0:
                buf = []
            depth += 1
        elif ch in ")）" and depth:
            depth -= 1
            if depth == 0:
                text = re.sub(r"\s+", " ", "".join(buf)).strip()
                if text and HANGUL.search(text) and not JA_RUN.search(text) and not SKIP_PAREN.search(text):
                    inner.append(text)
            else:
                buf.append(ch)
        elif depth:
            buf.append(ch)
    for text in inner:
        if _short(text):
            return text
    return None


def _longest_key(name: str) -> str | None:
    flat = _flat(name)
    for key in _GLOSSARY_KEYS:
        if key.replace(" ", "") in flat:
            return key
    return None


# 괄호가 앞 단어의 뜻풀이인 경우 (다시(육수)). 메뉴명으로 올리지 않는다.
DEF_WORDS = {"육수", "안심", "국물", "쌀", "술", "고기", "등록상표", "초밥", "라면", "우동"}


def _leading_named(seg: str) -> tuple[str, str | None] | None:
    """'특상 히레(特上ヘレ)와 긴 설명'처럼 앞의 짧은 이름만 취한다."""
    m = re.match(r"^\s*(.{2,16}?)[（(]([^）)]{1,24})[）)]", seg)
    if not m:
        return None
    name = re.sub(r"\s+", " ", m.group(1)).strip(" ·./")
    if any(q in name for q in "'\"「"):
        return None
    if not _short(name):
        return None
    ja = ja_only(m.group(2)) or glossary_ja(name)
    if not ja and not _has_glossary(name):
        return None
    return name, ja


def _names_from_seg(seg: str) -> list[tuple[str, str | None]]:
    seg = PRICE.sub("", seg).strip()
    seg = _cut_etc(seg)
    if not seg:
        return []
    lead = _leading_named(seg)
    if lead and len(seg) > len(lead[0]) + 8:
        return [lead]
    # '현지명 다마고야키' 처럼 별칭인 따옴표는 대표 이름으로 올리지 않는다.
    quotes = []
    if "현지명" not in seg:
        quotes = [q for m in QUOTE.finditer(seg) for q in m.groups() if q and _quote_is_dish(_quote_name(q)[0])]
    found = []
    if quotes:
        for q in quotes[:2]:
            name, ja_q = _quote_name(q)
            name, ja = _strip_parens(name)
            name = re.sub(r"\s+", " ", name).strip(" ·./'\"")
            if _short(name) and not any(name == prev for prev, _ in found):
                found.append((name, ja or ja_q or glossary_ja(name)))
        if found:
            return found
    name, ja = _strip_parens(seg)
    name = QUOTE.sub(" ", name)
    name = re.sub(r"\s+", " ", name).strip(" ·./'\"")
    if DESC_CHUNK.search(name):
        tail = re.search(r"(?:내는|하는|넣은|올린|담은|뺀|굽는|끓인|구운|조린|절인|훈제)\s+(.+)$", name)
        if tail and _short(tail.group(1).strip()):
            name = tail.group(1).strip()
            ja = glossary_ja(name)
    inner = _paren_dish(seg)
    time_only = bool(inner) and set(re.findall(r"[가-힣]+", inner)) <= {"저녁", "점심", "디너", "런치", "아침"}
    outer_token = re.match(r"^([가-힣A-Za-z0-9]{2,12})", name)
    outer_is_dish = bool(outer_token and glossary_ja(outer_token.group(1)))
    if (
        inner
        and not time_only
        and "·" not in inner and "/" not in inner
        and inner not in DEF_WORDS
        and not outer_is_dish
        and (len(name) > len(inner) + 4 or (_has_glossary(inner) and inner not in name))
    ):
        name, ja = inner, glossary_ja(inner)
    name = _strip_particle(name)
    if _short(name) and not WEAK_SEG.match(name):
        return [(name, ja or glossary_ja(name))]
    course = _course_title(name)
    key = _longest_key(name)
    if course and (not key or len(course) >= len(key)):
        return [(course, glossary_ja(course))]
    if key:
        return [(key, glossary_ja(key))]
    return []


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


def _dot_parts(seg: str) -> list[str]:
    """가운데점은 보통 한 이름(야키니쿠·호르몬, 독일·비엔나풍)이다.

    한 조각이 길거나 '등'이 있으면 여러 메뉴 나열로 보고 나눈다.
    괄호·따옴표 안의 가운데점은 나누지 않는다.
    """
    if not re.search(r"[·・]", seg):
        return [seg]
    # 'Menu Soir 10 Plats'처럼 라틴 코스명이 문장 끝에 있으면, 가운데점으로 재료 조각이 되지 않게 한다.
    quoted = [g for m in QUOTE.finditer(seg) for g in m.groups() if g]
    if any(re.search(r"[A-Za-z]{3,}\s+[A-Za-z]", q or "") for q in quoted) and re.search(
        r"[가-힣](?:와|과|을|를)(?:\s|·|$)|기법|녹인", seg
    ):
        return [seg]
    bits = _split_depth(seg, "·・")
    if len(bits) < 2:
        return [seg]
    if any("등" in b or len(_strip_parens(b)[0]) > 10 for b in bits):
        return bits
    if all(glossary_ja(_strip_parens(b)[0]) for b in bits):
        return [seg]
    if all(len(_strip_parens(b)[0]) <= 8 for b in bits) and not any(_has_glossary(b) for b in bits):
        return [seg]
    return bits


def _sentence_bits(name: str) -> list[tuple[str, str | None]]:
    """문장에서 메뉴로 볼 수 있는 표준 단어만. 없으면 비운다(말줄임으로 문장을 자르지 않는다)."""
    m = re.search(r"(해산물|고기|채소|생선).{0,12}?안주.*?마무리\s*([가-힣A-Za-z]{1,8})", name)
    if m:
        food = m.group(2)
        return [(f"{m.group(1)} 안주 · 마무리 {food}", glossary_ja(food))]
    words = [w for w in re.split(r"\s+", name) if w]
    best = None
    for i in range(len(words)):
        for j in range(i + 1, min(i + 4, len(words) + 1)):
            span = " ".join(words[i:j]).strip(" ·./")
            if re.search(r"[을를은는의]", span):
                continue
            if glossary_ja(span) and (best is None or len(_flat(span)) > len(_flat(best))):
                best = span
    if best and len(_flat(best)) >= 2:
        return [(best, glossary_ja(best))]
    found = []
    flat_seen = set()
    for key in _GLOSSARY_KEYS:
        kk = key.replace(" ", "")
        if kk in _flat(name) and kk not in flat_seen:
            # 더 긴 키가 이미 있으면 그 조각(라멘 ⊂ 쇼유 라멘)은 건너뛴다
            if any(kk in prev for prev in flat_seen):
                continue
            flat_seen.add(kk)
            found.append((key, glossary_ja(key)))
        if len(found) >= 2:
            break
    return found


def _ko_len(parts: list[tuple[str, str | None]]) -> int:
    text = " · ".join(ko for ko, _ in parts)
    text = re.sub(r"\s*[（(][^）)]*[）)]", "", text)
    return len(text)


def dish_parts(signature: str) -> list[tuple[str, str | None]]:
    sig = _nfkc(signature)
    head = _head_only(sig)
    out: list[tuple[str, str | None]] = []
    for seg in _split_depth(head, ",，、/+"):
        for bit in _dot_parts(seg):
            for name, ja in _names_from_seg(bit):
                if any(name == prev for prev, _ in out):
                    continue
                out.append((name, ja))
                if len(out) >= 3:
                    break
            if len(out) >= 3:
                break
        if len(out) >= 3:
            break
    if not out:
        name, _ja = _strip_parens(head)
        name = re.sub(r"\s+", " ", name).strip(" ·./")
        out = _sentence_bits(name)
        if not out:
            if "오마카세" in name and "니기리" in name:
                out = [("니기리 오마카세", glossary_ja("니기리 오마카세"))]
            else:
                title = _course_title(name)
                if not title:
                    em = re.search(r"\b([A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+){0,4}\s+Course)\b", name)
                    title = em.group(1) if em else None
                if title:
                    out = [(title, glossary_ja(title))]
    while len(out) > 1 and _ko_len(out) > MAX_KO:
        out.pop()
    return out[:3]


def _format(parts: list[tuple[str, str | None]]) -> tuple[str, str | None]:
    bits, jas = [], []
    for ko, ja in parts:
        if ja and ja not in ko:
            bits.append(f"{ko} ({ja})")
            jas.append(ja)
        else:
            bits.append(ko)
    return " · ".join(bits), (" · ".join(jas) if jas else None)


def _confidence(parts: list[tuple[str, str | None]], category: str, signature: str) -> str:
    blob = " ".join(ko for ko, _ in parts)
    norm = lambda s: re.sub(r"[\s·・]", "", s or "")
    cat_norms = {norm(category)} | {norm(b) for b in re.split(r"[·・/]", category or "") if b}
    if norm(blob) in cat_norms or BROAD.fullmatch(re.sub(r"\s*[（(][^）)]*[）)]", "", blob).strip()):
        return "medium"
    bare = re.sub(r"\s*[（(][^）)]*[）)]", "", blob).strip()
    if VAGUE.search(bare) or re.search(r"오마카세|코스|정식", bare):
        specific = False
        for key in _GLOSSARY_KEYS:
            if key in MODIFIERS or key in GENERIC:
                continue
            if key.replace(" ", "") in norm(bare) and key not in (category or ""):
                specific = True
                break
        if not specific:
            return "medium"
    # 긴 문장에서 종류 단어 하나만 건진 경우는 그 집이 그것만 판다는 뜻이 아니다
    plain = norm(bare)
    if plain in {norm(g) for g in GENERIC} and len(_nfkc(signature)) > len(bare) + 12:
        return "medium"
    if "안주" in bare:
        return "medium"
    # '시그니처 코스'·'덴푸라 오마카세 코스'·'철판구이 코스'는 구체 메뉴가 아니다.
    if re.search(r"코스|오마카세|정식", bare):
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


def _overrides() -> dict:
    path = ROOT / "data" / "dish_overrides.json"
    if not path.exists():
        return {}
    raw = json.loads(path.read_text(encoding="utf-8"))
    return raw.get("places") if isinstance(raw, dict) else {}


def derive(r: dict) -> dict:
    """한 가게의 dish / dish_ja / dish_confidence / serves. signature 는 그대로."""
    locked = _overrides().get(r["id"])
    if locked or r.get("dish_locked"):
        src = locked or r
        sig = _nfkc(r.get("signature") or "")
        dish = src.get("dish")
        if locked and "serves" in locked:
            serves = locked.get("serves")
        elif sig and sig != (dish or ""):
            serves = _clip(sig)
        else:
            serves = None
        return {
            "dish": dish,
            "dish_ja": src.get("dish_ja"),
            "dish_confidence": src.get("dish_confidence") or "high",
            "serves": serves,
        }
    sig = _nfkc(r.get("signature") or "")
    if not sig:
        return {"dish": None, "dish_ja": None, "dish_confidence": "low", "serves": None}
    parts = dish_parts(sig)
    if not parts or any(not ko or ko.endswith("…") for ko, _ in parts):
        return {"dish": None, "dish_ja": None, "dish_confidence": "low", "serves": _clip(sig)}
    dish, dish_ja = _format(parts)
    conf = _confidence(parts, r.get("category") or "", sig)
    plain = " ".join(ko for ko, _ in parts)
    serves = None if _nfkc(sig) == plain or _nfkc(sig) == dish else _clip(sig)
    if serves and serves.rstrip("…") == plain:
        serves = None
    return {"dish": dish, "dish_ja": dish_ja, "dish_confidence": conf, "serves": serves}


def _unverified_ids() -> set[str]:
    """패치에서 확인 필요로 남은 가게. 다시 빌드해도 확신도를 올리지 않는다."""
    path = ROOT / "data" / "fixes" / "dish-audit.json"
    if not path.exists():
        return set()
    raw = json.loads(path.read_text(encoding="utf-8"))
    places = raw.get("places") if isinstance(raw, dict) else None
    if not isinstance(places, dict):
        return set()
    keep = {"unverified", "genre_only", "unconfirmed", "can't verify", "cant_verify"}
    return {i for i, row in places.items() if isinstance(row, dict) and row.get("status") in keep}


def apply_dishes(items: list[dict]) -> Counter:
    """마스터 항목에 필드를 채운다. 가게 수·signature·음식 이름은 바꾸지 않는다."""
    counts: Counter = Counter()
    unverified = _unverified_ids()
    for r in items:
        got = derive(r)
        for k, v in got.items():
            if v is None:
                r.pop(k, None)
            else:
                r[k] = v
        if _overrides().get(r["id"]):
            r["dish_locked"] = True
        if r["id"] in unverified:
            r["dish_confidence"] = "low"
            r["dish_unverified"] = True
        else:
            r.pop("dish_unverified", None)
        counts[r.get("dish_confidence") or "low"] += 1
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
