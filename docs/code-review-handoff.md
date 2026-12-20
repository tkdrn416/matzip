# 상세계획 코드 구조와 검토 지점

정적 페이지를 저장소 루트에서 `python3 -m http.server 3000`으로 실행한다. `plan.html#courses`로 추천 코스를 열고 `plan.html#d=2026-12-29`로 날짜 화면을 확인한다. 별도 번들 빌드는 없다.

| 범위 | 파일 | 검토할 부분 |
| --- | --- | --- |
| 지도·목록 | `index.html`, `list.html`, `assets/app.js`, `assets/trip-lib.js` | 찜, 내 동선, 식사 선택의 공통 저장 형식 |
| 일정 | `plan.html`, `assets/plan.js`, `data/trip_plan.js` | 탭과 날짜, 저장한 코스, 준비 항목, 지도 우선순위 |
| 코스 | `data/courses.js`, `assets/course-time.js`, `assets/courses.js`, `assets/courses.css` | 기본안과 대체안, 관람 시간 단축, 출발 시각, 길찾기 |
| 위치 | `data/our_hotels.js`, `data/landmarks.js` | 숙소와 명소를 코스보다 먼저 읽는다. 미니 지도가 있을 때만 지도 라이브러리를 초기화한다. 점선은 방문 순서만 나타낸다. |
| 사진 | `data/plan_photos.js`, `data/plan-photos/`, `assets/plan-photos.js` | 사진 ID, 원본과 라이선스, 확대·키보드·터치 |
| 오프라인 | `sw.js`, `assets/trip-lib.js`, `assets/plan.js` | 서비스 워커와 수동 저장의 캐시 이름, 파일 목록과 지도 저장 실패 처리 |

## 상태와 계산

- `dayVariants`는 날짜별 기본 코스와 `alternatives` 배열을 합친다. 대체 코스는 날짜만 물려받으며 이동 경로, 지도 지점, 공항 여부는 각 코스에서 지정한다. 예를 들어 `#courses=osaka&day=2026-12-29&port=1&east=1`은 화요일 항구와 수요일 덴노지를 함께 연다. 다른 코스를 고르면 그날의 선택만 바뀐다.
- `matzip:course-days-v1`에 ISO 날짜별 코스 ID를 저장한다. URL의 날짜와 대체안은 열람용이다. 코스를 담거나 교체해도 `matzip:trip`과 직접 고른 식사에는 쓰지 않는다. 코스별 준비 상태는 기존 `matzip:plan-check2`에서 `route-`로 시작하는 키를 쓴다.
- 항공편 시각, 터미널, 지연 조정은 탭별 `sessionStorage`의 `matzip:course-tab-v1`에 둔다. 날짜가 바뀌면 지연 설정은 복원하지 않는다. `mins`는 원래 체류 분, `min`은 최소 분이다. 0이면 생략할 수 있고 미지정이면 고정이다. `anchor` 이전에 줄일 수 있는 시간부터 사용하며 입장·일몰 목표를 넘길 때 경고한다. 자동 재예약이나 실시간 운행 조회 기능은 없다.
- 코스와 지도에서 직접 만든 동선은 별도로 관리한다. 여행용 저장은 코스 이미지 전체를 포함한다. 배경 지도와 외부 길찾기는 네트워크와 별도 캐시에 의존한다.

## 회귀 검사

1. `node scripts/test_courses.js`로 날짜, 코스 변형, 이동 간격, 지연 시각, 공항 계산, 사진 파일과 캐시 목록을 검사한다.
2. `node scripts/test_tripmeal.js`와 `node scripts/check_derived.js`로 기존 식사 로직과 생성물을 확인한다.
3. 실기기에서는 코스를 담고 다른 안을 열었다가 일정으로 돌아간다. 시간표와 지도, 준비 항목이 저장한 안을 따르는지 확인한다. 교체·삭제 후 되돌리기를 확인한다. 메모와 직접 입력한 장소는 그대로 유지되어야 한다.
4. 서비스 워커가 활성화된 HTTPS 환경에서 여행용 저장 후 네트워크를 끈다. 새로고침해 사진을 넘기고 시간표를 조정한다. 배경 지도 저장 결과는 별도로 확인한다.
