# 음식 사진 워커

GitHub Pages 에는 서버가 없다. 이 워커가 가게를 열 때 Google Places 에서 사진 주소를 **새로** 받아 302 로 돌려준다. 사진 주소와 사진 리소스 이름은 저장소에 넣지 않는다. 둘 다 금방 만료되고, Places 문서는 사진 이름을 저장하지 말라고 한다.

배포는 여기서 하지 않는다. Ron 이 아래 순서로 올린 뒤에만 사진이 보인다. 워커 주소가 비어 있으면 지도·목록은 지금처럼 카테고리 이모지를 보여 준다.

## Ron 이 배포할 때

1. Google Cloud 에서 이 워커가 쓸 키를 만든다. Places API (New) 만 허용하고, 브라우저에 넣는 지도 키와 분리한다. 애플리케이션 제한은 걸지 않는다(워커 IP 는 고정이 아니다).
2. 장소 ID 가 없는 가게는 사진을 요청하지 않는다. 이미 있는 `google_place_id` 만 쓴다. 아직 비어 있으면 평점 워크플로로 ID 만 채운다. ID 는 약관에서 계속 저장해도 되는 값이다.
3. 이 폴더에서:

```bash
cd worker
npm install
npm test
npx wrangler secret put GOOGLE_MAPS_API_KEY
npx wrangler deploy
```

4. 배포가 끝나면 `https://matzip-photos.<계정>.workers.dev` 같은 주소가 나온다.
5. `assets/config.js` 의 `photoProxy` 에 그 주소(끝 슬래시 없이)를 넣는다. 키는 넣지 않는다.

```js
window.MATZIP_CONFIG = { googleMapsKey: "", photoProxy: "https://matzip-photos.<계정>.workers.dev" };
```

6. 커밋하고 Pages 가 갱신되면, 장소 ID 가 있는 가게부터 사진이 붙는다. 워커가 음식 사진을 못 고르거나 응답하지 않으면 그 칸은 이모지로 돌아간다.

## 동작

- `GET /photo/{placeId}` → 음식처럼 보이는 사진의 짧은 주소로 **302**. `Cache-Control: public, max-age=600` (10분). 서비스 워커는 이 주소를 저장하지 않는다.
- `GET /photo/{placeId}?meta=1` → 촬영자 전원(이름, 프로필, 아바타)과 **그 사진의** `googleMapsUri`. 사진 주소 자체는 넣지 않는다.
- 장소당 사진 후보는 최대 4장. 첫 장에서 멈추지 않고 전부 채점한다. 빨간 노렌·나무 벽·하늘·회색 간판은 떨어뜨린다.
- 401·403·429 는 '음식 없음'으로 캐시하지 않는다. `Cache-Control: no-store` 와 503.
- 음식 사진이 없으면 404. 그 응답만 2분 캐시한다.

요금은 페이지를 열 때마다 장소 조회 1회와 사진 조회(후보당)가 나간다. 10분 캐시가 같은 사진을 다시 받지 않게 한다. 가격은 [Google Maps Platform 가격표](https://developers.google.com/maps/billing-and-pricing/pricing).

Places 약관은 Places 콘텐츠를 구글이 아닌 지도와 함께 쓰지 말라고 한다. 이 사이트의 바닥 지도는 OpenStreetMap 이고, 사진은 그 위 카드에 나온다. 사진 바이트는 저장하지 않는다.
