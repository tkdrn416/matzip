# 음식 사진 워커

GitHub Pages 에는 서버가 없다. 이 워커가 **목록 페이지**를 열 때, 우리 데이터에 있는 장소 ID 에 대해서만 Google Places 에서 사진 주소를 새로 받아 302 로 돌려준다. 사진 주소와 사진 리소스 이름은 저장소에 넣지 않는다.

배포는 여기서 하지 않는다. `photoProxy` 가 비어 있으면 목록은 카테고리 이모지를 보여 준다.

Places 사진은 OpenFreeMap 지도 위(팝업, 폰 카드, 호텔 근처)에 올리지 않는다. 약관은 Places 결과를 지도와 함께 보여줄 때 구글 지도를 쓰라고 한다. 사진이 있는 화면은 지도가 없는 `list.html` 뿐이다. 썸네일은 출처를 생략하고, 그 줄을 펼치면 큰 사진에 촬영자 전원과 그 사진의 Google Maps 링크가 있다.

## 왜 아무 ID 나 받지 않는가

워커 주소는 페이지에 공개된다. 허용 목록 없이 두면 아무 사이트나 장소 ID 를 넣어 Place Photos 요금을 일으킬 수 있다.

- `worker/src/allowlist.js` 는 `scripts/build.py` 가 `google_place_id` 로 다시 쓴다. 그 집합에 없는 ID 는 404 이고 Places 를 부르지 않는다.
- 요청의 `Origin` 또는 `Referer` 가 `https://tkdrn416.github.io` 일 때만 응답한다. 헤더를 비운 클라이언트는 403 이다. 배포본은 `127.0.0.1` / `localhost` 를 받지 않는다. 로컬에서 `wrangler dev` 로 붙일 때만 `ALLOW_LOCALHOST=1` 을 켠다. Referer 는 흉내 낼 수 있으므로 이것만으로 요금을 막지는 못한다.
- 같은 장소의 채점 결과 하나는 Cache API 에 10분 둔다. 사진과 `?meta=1` 이 동시에 들어와도 Place Details 는 한 번만 부르고, 그 한 건을 같이 쓴다. 브라우저에는 `max-age=0` 이라 짧은 주소를 10분 들고 있지 않는다.
- 429 는 다시 치지 않는다. 401·403·429 는 503 과 `no-store` 이고, 본문에 키를 넣지 않는다.
- 콜로 캐시로 IP 당 분당 24번까지만 Places 를 부른다. 한도를 올리면 첫 스크롤은 편해지지만 같은 시간에 요금이 더 나간다. 목록은 화면에 들어온 썸네일만, 분당 20장까지 요청해서 첫 화면이 그 한도 안에 들어가게 한다. 전역 한도는 아니고, 최종 한도는 아래 쿼터다.
- JPEG 와 PNG 만 채점한다. 둘 다 못 읽으면 404 를 캐시하지 않는다. 읽었는데 음식이 아니면 404 를 2분 캐시한다.

## 쿼터와 예산 알림 (배포 전에)

가격은 [Google Maps Platform 가격표](https://developers.google.com/maps/billing-and-pricing/pricing)를 본다. 숫자 한도는 그 표와 콘솔의 할당량을 보고 Ron 이 정한다.

1. Google Cloud 콘솔 → **결제** → **예산 및 알림** → 예산 만들기. 이 프로젝트의 Places 사용분에 알림 메일을 건다 (예를 들면 50%·90%·100%).
2. **API 및 서비스** → **Places API (New)** → **할당량**. Place Photos(사진) 일일 한도를, 목록을 한 번 훑을 때 감수할 호출 수 안으로 낮춘다. 허용 목록에 있는 가게만, 가게당 사진 후보는 최대 4장이고, 한 번 고른 결과는 10분 재사용한다.
3. 키는 브라우저용 지도 키와 분리한다. Places API (New) 만 허용하고, 애플리케이션 제한은 두지 않는다. 워커 IP 는 고정이 아니다.

한도가 차면 워커는 503 을 주고 이모지로 돌아간다. '음식 없음'으로 저장하지 않는다.

## Ron 이 사진을 켜는 순서

1. 장소 ID 가 아직 없으면 ID 만 채운다. 이 경로가 기본이다. 평점·좌표·`geo` 는 그대로다. Actions 에서는 "장소 ID만 채우기" 가 이미 켜져 있다.

```bash
export GOOGLE_MAPS_API_KEY=...
python3 scripts/google_places.py --ids-only
python3 scripts/build.py --offline
```

또는 Actions → **구글 평점 채우기** → Run workflow → **장소 ID만 채우기** 를 켠다. 그 실행이 `worker/src/allowlist.js` 까지 커밋한다. 429 로 멈추면 받은 ID 는 저장되어 있으니 나중에 같은 명령을 다시 실행한다.

2. 허용 목록이 비어 있으면 워커를 배포해도 모든 사진이 404 다. ID 가 들어간 뒤에 배포한다.

```bash
cd worker
npm install
npm test
npx wrangler secret put GOOGLE_MAPS_API_KEY
npx wrangler deploy
```

3. 나온 `https://matzip-photos.<계정>.workers.dev` 를 `assets/config.js` 의 `photoProxy` 에 넣는다. 끝 슬래시와 키는 넣지 않는다. 커밋하면 `list.html` 에서, 허용 목록에 있는 가게부터 사진이 붙는다.

다른 도메인을 쓰면 `worker/wrangler.toml` 의 `ALLOWED_ORIGINS` 에 `https://그-도메인` 을 쉼표로 추가하고 다시 배포한다.
