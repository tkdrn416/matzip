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
LIB = ROOT / "assets" / "trip-lib.js"
NAME = re.compile(r'(const (?:APP_)?CACHE = ")matzip-[\w-]+(")')
ENTRY = re.compile(r'"(\./[^"]*)": "([0-9a-f]*)"')


def digest(data: bytes, n: int = 12) -> str:
    return hashlib.sha256(data).hexdigest()[:n]


def stamp():
    sw, lib = SW.read_text("utf-8"), LIB.read_text("utf-8")
    keys = [m.group(1) for m in ENTRY.finditer(sw)]
    assert len(keys) == len(set(keys)) and len(keys) > 30, "SHELL 목록이 이상합니다"
    read = lambda k: (ROOT / (k[2:] or "index.html")).read_bytes()
    plain = NAME.sub(r"\1matzip-0\2", lib).encode("utf-8")  # trip-lib.js 는 캐시 이름을 품고 있어 이름을 뺀 내용으로 센다
    body = {k: plain if k == "./assets/trip-lib.js" else read(k) for k in keys}
    name = "matzip-" + digest("".join(k + digest(body[k], 64) for k in sorted(keys)).encode("utf-8"), 10)
    lib2, n = NAME.subn(rf"\g<1>{name}\g<2>", lib)
    assert n == 1, "trip-lib.js 의 APP_CACHE 를 찾지 못했습니다"
    body["./assets/trip-lib.js"] = lib2.encode("utf-8")
    sw2, n = NAME.subn(rf"\g<1>{name}\g<2>", sw)
    assert n == 1, "sw.js 의 CACHE 를 찾지 못했습니다"
    sw2 = ENTRY.sub(lambda m: f'"{m.group(1)}": "{digest(body[m.group(1)])}"', sw2)
    return name, (sw, sw2), (lib, lib2)


def main():
    name, (sw, sw2), (lib, lib2) = stamp()
    if "--check" in sys.argv:
        if sw != sw2 or lib != lib2:
            sys.exit("sw.js 버전이 파일과 다릅니다. python3 scripts/build.py --offline 을 다시 돌려 주세요.")
        print("sw.js 버전 확인", name)
        return
    if lib != lib2:
        LIB.write_text(lib2, "utf-8")
    if sw != sw2:
        SW.write_text(sw2, "utf-8")
    print("앱 캐시", name)


if __name__ == "__main__":
    main()
