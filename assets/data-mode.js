/* real-info · 데이터 모드 롤백 스위치 (M33 3단계)
   - 'api'   : D1(Cloudflare Worker) 읽기 API 로 목록·지도·검색·상세 본문을 불러온다(기본).
   - 'static': 문제가 생기면 이 한 줄만 'static' 으로 바꿔 배포하면 정적 JSON
               (data/places.public.json · data/hours.json · data/search-index.json)으로 되돌아간다.
   app.js · home.js · report.js · place.js 가 가장 먼저 읽는다. */
window.REAL_INFO_DATA_MODE = 'api';
