#!/usr/bin/env python3
"""배포된 사이트의 파일이 sw.js 에 적힌 해시와 같은지 본다.
하나라도 다르면 폰의 서비스 워커가 새 버전을 받지 않으므로(오프라인 저장도 안 됨) 바로 알아야 한다.
  python3 scripts/check_live.py https://tkdrn416.github.io/matzip/
"""
import hashlib
import re
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
base = sys.argv[1].rstrip("/") + "/"
want = (ROOT / "sw.js").read_text("utf-8")
name = re.search(r'const CACHE = "([^"]+)"', want).group(1)


def get(path):
    req = urllib.request.Request(base + path, headers={"Cache-Control": "no-cache", "User-Agent": "deploy-check"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read()


for i in range(40):  # 배포가 끝날 때까지 최대 10분
    try:
        if get(f"sw.js?t={int(time.time())}") == want.encode("utf-8"):
            break
    except OSError as e:
        print("기다리는 중", e)
    time.sleep(15)
else:
    sys.exit(f"10분이 지나도 {name} 이 배포되지 않았습니다")

entries = re.findall(r'"\./([^"]*)": "([0-9a-f]+)"', want)


def bad(e):
    path, h = e
    got = hashlib.sha256(get(f"{path}?v={h}")).hexdigest()[: len(h)]
    return None if got == h else f"{path or './'} {got} != {h}"


with ThreadPoolExecutor(8) as ex:
    wrong = [x for x in ex.map(bad, entries) if x]
if wrong:
    sys.exit("배포된 파일이 다릅니다:\n" + "\n".join(wrong))
print(f"배포 확인 {name}: {len(entries)}개 파일 일치")
