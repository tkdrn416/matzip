#!/usr/bin/env python3
"""sw.js 의 파일별 해시와 캐시 이름을 채운다. build.py 가 마지막에 부른다.

서비스 워커는 설치된 버전의 파일만 쓰므로(새 파일과 옛 파일이 섞이면 화면이 빈다),
파일이 하나라도 바뀌면 캐시 이름이 바뀌어야 폰이 새 버전을 받는다. 손으로 번호를 올리지 않게 여기서 계산한다.
  python3 scripts/stamp_sw.py          # 고쳐 쓰기
  python3 scripts/stamp_sw.py --check  # 맞는지만 보기(다르면 1로 끝남)
파일을 새로 담으려면 sw.js 의 SHELL 에 "./경로": "", 한 줄을 넣고 다시 돌린다.
"""
import hashlib
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SW = ROOT / "sw.js"
NAME = re.compile(r'"matzip-(?:[0-9a-f]{10}|0)"')  # 파일에 새긴 버전 이름. sw.js·trip-lib.js·pwa.js 와 각 페이지에 하나씩
ENTRY = re.compile(r'"(\./[^"]*)": "([0-9a-f]*)"')


def digest(data: bytes, n: int = 12) -> str:
    return hashlib.sha256(data).hexdigest()[:n]


def stamp():
    """버전 이름과, 바뀌어야 할 파일들 {경로: (지금, 새 내용)}"""
    sw = SW.read_text("utf-8")
    keys = [m.group(1) for m in ENTRY.finditer(sw)]
    assert len(keys) == len(set(keys)) and len(keys) > 30, "SHELL 목록이 이상합니다"
    path = lambda k: ROOT / (k[2:] or "index.html")
    text = {k: path(k).read_text("utf-8") for k in keys if re.search(r"\.(js|html)$|/$", k)}
    named = {k: t for k, t in text.items() if NAME.search(t)}
    must = {"./assets/trip-lib.js", "./assets/pwa.js"} | {k for k in keys if k.endswith((".html", "/"))}
    assert set(named) == must, f"버전 이름이 있어야 할 파일이 다릅니다: {sorted(set(named) ^ must)}"
    assert all(len(NAME.findall(t)) == 1 for t in [sw, *named.values()]), "버전 이름은 파일마다 하나여야 합니다"
    # 이름을 품은 파일은 이름을 뺀 내용으로 센다
    body = {k: NAME.sub('"matzip-0"', named[k]).encode("utf-8") if k in named else path(k).read_bytes() for k in keys}
    name = "matzip-" + digest("".join(k + digest(body[k], 64) for k in sorted(keys)).encode("utf-8"), 10)
    out = {}
    for k, t in named.items():
        new = NAME.sub(f'"{name}"', t)
        out[path(k)] = (t, new)
        body[k] = new.encode("utf-8")
    sw2 = ENTRY.sub(lambda m: f'"{m.group(1)}": "{digest(body[m.group(1)])}"', NAME.sub(f'"{name}"', sw))
    out[SW] = (sw, sw2)
    return name, out


def main():
    name, out = stamp()
    stale = [p for p, (a, b) in out.items() if a != b]
    if "--check" in sys.argv:
        if stale:
            sys.exit("sw.js 버전이 파일과 다릅니다. python3 scripts/build.py --offline 을 다시 돌려 주세요.")
        print("sw.js 버전 확인", name)
        return
    for p in stale:
        p.write_text(out[p][1], "utf-8")
    print("앱 캐시", name)


if __name__ == "__main__":
    main()
