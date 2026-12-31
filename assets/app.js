(function () {
  'use strict';

  /* M33 3단계: 데이터 모드 — api(D1) 기본, static 은 롤백 스위치(assets/data-mode.js 한 줄 수정) */
  var DATA_MODE = (window.REAL_INFO_DATA_MODE === 'static') ? 'static' : 'api';
  var cfgEl = document.getElementById('list-config');
  var listCfg = {};
  try { if (cfgEl) listCfg = JSON.parse(cfgEl.textContent || '{}') || {}; } catch (e) { listCfg = {}; }
  var dataEl = document.getElementById('place-data');
  var places = [];
  if (dataEl) {
    try { places = JSON.parse(dataEl.textContent || '[]') || []; } catch (e) { places = []; }
  }
  if (DATA_MODE === 'static' && !dataEl && document.getElementById('list-config') === null) return;
  var base = (dataEl && dataEl.getAttribute('data-base')) || listCfg.base || '/real-info';
  var API_BASE = String(listCfg.api_base || '').replace(/\/+$/, '');
  var PAGE_AREA = listCfg.area || null;
  var PAGE_CAT = listCfg.page_category || null;
  var CONDITION_FILTERS = listCfg.condition_filters || null;
  var RH = window.RealInfoHours || null;
  var badgeLabels = listCfg.badge_labels || {};
  var PAGE_SIZE = listCfg.page_size || 40;
  var MORE_STEP = listCfg.more_step || 40;

  var chipButtons = Array.prototype.slice.call(document.querySelectorAll('.chip[data-chip]'));
  var resetBtn = document.getElementById('filter-reset');
  var resultCount = document.getElementById('result-count');
  var headerCount = document.getElementById('header-count');
  var emptyState = document.getElementById('empty-state');
  var unconfirmedSection = document.getElementById('unconfirmed-section');
  var totalAll = (DATA_MODE === 'api') ? Number(listCfg.total || 0) : places.length;

  var cardListEl = document.getElementById('card-list');
  var lowCardListEl = document.getElementById('low-card-list');
  var listMoreWrap = document.getElementById('list-more-wrap');
  var listMoreBtn = document.getElementById('list-more');
  var lowMoreWrap = document.getElementById('low-more-wrap');
  var lowMoreBtn = document.getElementById('low-more');

  var searchInput = document.getElementById('search-input');
  var searchClear = document.getElementById('search-clear');
  /* M30: 모바일 플로팅 검색 캡슐 — 시트 안 검색창과 같은 검색 상태를 쓴다 */
  var searchInputM = document.getElementById('search-input-m');
  var searchClearM = document.getElementById('search-clear-m');
  var visitChips = Array.prototype.slice.call(document.querySelectorAll('.vchip[data-visit]'));
  var visitDaySel = document.getElementById('visit-day');
  var visitTimeInp = document.getElementById('visit-time');

  var industryButtons = Array.prototype.slice.call(document.querySelectorAll('.ichip[data-industry]'));
  var industryIds = [];
  industryButtons.forEach(function (b) { industryIds.push(b.getAttribute('data-industry')); });
  var industry = 'all';

  var nearBtn = document.getElementById('near-sort');
  var nearFeedback = document.getElementById('near-feedback');
  var sortLabelEl = document.getElementById('sort-label');
  var toastEl = document.getElementById('toast');
  var toastTimer = null;
  var nearActive = false;
  var nearLoading = false;
  var userPos = null;
  var wantNearFromUrl = false;
  /* M34: 내 주변 거리 반경(미터, null = 전체) · 지금 영업 중(서버 open_now=1) */
  var radiusM = null;
  var openNow = false;

  var savedFilterBtn = document.getElementById('saved-filter');
  var savedCountEl = document.getElementById('saved-count');
  var detailToggle = document.getElementById('detail-toggle');
  var detailFilters = document.getElementById('detail-filters');
  var detailCountEl = document.getElementById('detail-count');
  var bookmarkApi = window.RealInfoBookmarks || null;
  var bookmarkMap = {};
  var bookmarkOnly = false;

  var categoryButtons = Array.prototype.slice.call(document.querySelectorAll('.cchip[data-category]'));
  /* M24: 도시 필터(전체 · 세종 · 서울) — 최상위 목록에서만 있다 */
  var cityButtons = Array.prototype.slice.call(document.querySelectorAll('.ctychip[data-city]'));
  var cityIds = [];
  cityButtons.forEach(function (b) { cityIds.push(b.getAttribute('data-city')); });
  var regionChips = Array.prototype.slice.call(document.querySelectorAll('.rlink[data-region-city]'));
  var quickParkingBtn = document.getElementById('quick-parking');
  var quickSoloBtn = document.getElementById('quick-solo');
  var quickLowBtn = document.getElementById('quick-low-exclude');
  var quickCleanBtn = document.getElementById('quick-clean');
  var quickOpenBtn = document.getElementById('quick-open-now');
  var radiusChipsEl = document.getElementById('radius-chips');
  var radiusButtons = Array.prototype.slice.call(document.querySelectorAll('.rchip[data-radius]'));
  var openNowNote = document.getElementById('open-now-note');
  var emptyStateMsg = document.getElementById('empty-state-msg');
  var emptyStateActions = document.getElementById('empty-state-actions');
  var lowCountEl = document.getElementById('low-count');

  var mapPanel = document.getElementById('map-panel');
  var mapEl = document.getElementById('places-map');
  var mapFallback = document.getElementById('map-fallback');
  var mapLoading = document.getElementById('places-map-loading');
  /* M32: 모바일 3단 바텀시트 — 드래그 손잡이(잡고 끌기 · 탭/Enter/Space 순환). 상태: collapsed / half / full */
  var browseEl = document.getElementById('browse');
  var railEl = document.getElementById('list-rail');
  var grabEl = document.getElementById('sheet-grab');
  var SHEET_ORDER = ['collapsed', 'half', 'full'];
  var SHEET_COLLAPSED_PX = 60;
  var SHEET_FULL_TOP_PX = 104;
  var SHEET_HALF_RATIO = 0.48;
  var SHEET_FLICK_VELOCITY = 0.45; /* px/ms */
  var sheetStep = 'half';
  /* M27: 모바일 필터 접기 · 마커 선택 결과 바 · 이 지역 보기 pill */
  var filterPanelEl = document.getElementById('filters');
  var filterCollapseToggle = document.getElementById('filter-collapse-toggle');
  var filterToggleLabel = document.getElementById('filter-toggle-label');
  var pickBar = document.getElementById('pick-bar');
  var pickBarText = document.getElementById('pick-bar-text');
  var pickBarClear = document.getElementById('pick-bar-clear');
  var areaPill = document.getElementById('search-area-pill');
  var areaCountEl = document.getElementById('search-area-count');
  var filterPanelOpen = false;

  var chipGroup = {};
  chipButtons.forEach(function (btn) {
    chipGroup[btn.getAttribute('data-chip')] = btn.getAttribute('data-group');
  });

  var placeById = {};
  var defaultOrder = {};
  places.forEach(function (p, idx) { placeById[p.id] = p; defaultOrder[p.id] = idx; });

  var selected = [];
  var query = '';
  var category = 'all'; /* all | restaurant | cafe */
  var city = 'all'; /* all | sejong | seoul */
  var quickParking = false;
  var quickSolo = false;
  var excludeLow = false;
  var cleanOnly = false; /* M30: 화장실 쾌적(객관 facts 화장실 값에 '깔끔') */
  var visitMode = 'all'; /* all | now | +1h | +2h | +3h | custom */
  var visitCustom = null; /* {weekday, minute, week:null, date:null, dayKo, hhmm} */
  var lastVisible = null;
  var baseVisible = null;
  var picked = null; /* M27: 지도에서 고른 곳 { mode:'single'|'cluster'|'bounds', id?, ids:[...], label } */
  var mapApi = null;
  var hoverOpenedId = null;
  var urlTimer = null;
  /* M27: 지도 뷰포트 안정화 · 상세 복귀 스냅샷 */
  var appliedBounds = null;
  var pendingFitIdle = false;
  var fitIdleTimer = null;
  var mapResizeBoundsTimer = null;
  var markerClickAt = 0;
  var pendingSnap = null;
  var SNAP_KEY = 'realinfo.list.snapshot.v1';
  var SNAP_TTL_MS = 30 * 60 * 1000;

  /* M29: 지연 로드 데이터(hours.json · search-index.json)와 페이징 상태 */
  var hasFetch = (typeof window.fetch === 'function');
  var hoursReady = false;
  var hoursLoadPromise = null;
  var searchIndexReady = !hasFetch;
  var searchIndexById = null;
  var searchLoadPromise = null;
  var compactCache = {};
  var statusCache = {};
  var currentConfirmed = [];
  var currentLow = [];
  var confirmedShown = PAGE_SIZE;
  var lowShown = PAGE_SIZE;
  var activeCardId = null;

  var DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  var DAY_KO = { mon: '월', tue: '화', wed: '수', thu: '목', fri: '금', sat: '토', sun: '일' };
  var DAY_IDX = { mon: 0, tue: 1, wed: 2, thu: 3, fri: 4, sat: 5, sun: 6 };

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  /* M34.2: 잔클릭·필터 추적 훅 제거 — analytics.js 는 핵심 6종만 보낸다 */

  function hasGeo(p) {
    return p && typeof p.lat === 'number' && typeof p.lng === 'number' &&
      isFinite(p.lat) && isFinite(p.lng);
  }

  function readFromUrl() {
    try {
      var params = new URLSearchParams(window.location.search);
      var f = params.get('f');
      if (f) {
        selected = f.split(',').map(function (s) { return s.trim(); }).filter(function (id) {
          return hasOwn(chipGroup, id);
        });
      }
      var ind = params.get('industry');
      if (ind && industryIds.indexOf(ind) !== -1) industry = ind;
      var q = params.get('q');
      if (q && searchInput) {
        query = q;
        searchInput.value = q;
        if (searchClear) searchClear.hidden = false;
        if (searchInputM) searchInputM.value = q;
        if (searchClearM) searchClearM.hidden = false;
      }
      var cat = params.get('category');
      if (cat === 'restaurant' || cat === 'cafe') category = cat;
      var ct = params.get('city');
      if (ct && ct !== 'all' && cityIds.indexOf(ct) !== -1) city = ct;
      /* M25: 빠른 조건(parking·solo·nolow)과 찜만 보기(saved)도 URL에서 복원한다 */
      if (params.get('parking') === '1') quickParking = true;
      if (params.get('solo') === '1') quickSolo = true;
      if (params.get('nolow') === '1') excludeLow = true;
      if (params.get('clean') === '1') cleanOnly = true;
      if (params.get('saved') === '1') bookmarkOnly = true;
      /* M34: 지금 영업 중(open=1) · 내 주변(near=1&lat&lng&radius=) URL 복원 */
      if (params.get('open') === '1') openNow = true;
      var nearP = params.get('near');
      var nlat = parseFloat(params.get('lat') || '');
      var nlng = parseFloat(params.get('lng') || '');
      if (nearP === '1' && isFinite(nlat) && isFinite(nlng) && nlat >= -90 && nlat <= 90 && nlng >= -180 && nlng <= 180) {
        nearActive = true;
        userPos = { lat: nlat, lng: nlng };
      }
      var radP = parseFloat(params.get('radius') || '');
      if (isFinite(radP) && radP > 0 && radP <= 100000) radiusM = radP;
      if (nearActive) wantNearFromUrl = false;
      /* M29(P1-6): 가까운 순 정렬도 URL(sort=distance)에서 복원한다(위치 허용 시) */
      if (params.get('sort') === 'distance') wantNearFromUrl = true;
      var v = params.get('visit');
      if (v) {
        if (v === 'now' || v === '+1h' || v === '+2h' || v === '+3h') {
          visitMode = v;
        } else if (v.indexOf(',') !== -1) {
          var parts = v.split(',');
          var d = parts[0], t = parts[1] || '';
          if (hasOwn(DAY_IDX, d) && /^\d{1,2}:\d{2}$/.test(t)) {
            var tp = t.split(':');
            var th = parseInt(tp[0], 10), tm = parseInt(tp[1], 10);
            var minute = th * 60 + tm;
            if (minute >= 0 && minute < 1440) {
              visitMode = 'custom';
              visitCustom = {
                weekday: DAY_IDX[d], minute: minute, week: null, date: null,
                dayKo: DAY_KO[d], hhmm: pad2(th) + ':' + pad2(tm)
              };
              if (visitDaySel) visitDaySel.value = d;
              if (visitTimeInp) visitTimeInp.value = visitCustom.hhmm;
            }
          }
        }
      }
    } catch (e) { /* noop */ }
    syncVisitButtons();
    syncIndustryButtons();
    syncCategoryButtons();
    syncCityButtons();
    if (nearActive && nearFeedback) {
      nearFeedback.textContent = '현재 위치 기준 가까운 순으로 정렬했어요.';
      nearFeedback.hidden = false;
    }
  }

  function visitParam() {
    if (visitMode === 'all') return null;
    if (visitMode === 'custom' && visitCustom) {
      return DAYS[visitCustom.weekday] + ',' +
        pad2(Math.floor(visitCustom.minute / 60)) + ':' + pad2(visitCustom.minute % 60);
    }
    return visitMode;
  }

  /* M25: 현재 필터 상태 → URLSearchParams (지역 칩 이동 시에도 같은 필터를 들려 보낸다) */
  var FILTER_KEYS = ['f', 'industry', 'q', 'visit', 'category', 'city', 'parking', 'solo', 'nolow', 'saved', 'sort', 'clean', 'open', 'near', 'lat', 'lng', 'radius'];

  function filterParams() {
    var p = new URLSearchParams();
    if (selected.length) p.set('f', selected.join(','));
    if (industry !== 'all') p.set('industry', industry);
    var q = query.trim();
    if (q) p.set('q', q);
    var v = visitParam();
    if (v) p.set('visit', v);
    if (category !== 'all') p.set('category', category);
    if (city !== 'all' && cityIds.length) p.set('city', city);
    if (quickParking) p.set('parking', '1');
    if (quickSolo) p.set('solo', '1');
    if (excludeLow) p.set('nolow', '1');
    if (cleanOnly) p.set('clean', '1');
    if (bookmarkOnly) p.set('saved', '1');
    if (nearActive) p.set('sort', 'distance');
    if (openNow) p.set('open', '1');
    if (nearActive && userPos) {
      p.set('near', '1');
      p.set('lat', String(userPos.lat));
      p.set('lng', String(userPos.lng));
      if (radiusM) p.set('radius', String(radiusM));
    }
    return p;
  }

  function writeToUrl() {
    try {
      var url = new URL(window.location.href);
      if (selected.length) url.searchParams.set('f', selected.join(','));
      else url.searchParams.delete('f');
      if (industry !== 'all') url.searchParams.set('industry', industry);
      else url.searchParams.delete('industry');
      var q = query.trim();
      if (q) url.searchParams.set('q', q);
      else url.searchParams.delete('q');
      var v = visitParam();
      if (v) url.searchParams.set('visit', v);
      else url.searchParams.delete('visit');
      if (category !== 'all') url.searchParams.set('category', category);
      else url.searchParams.delete('category');
      if (city !== 'all' && cityIds.length) url.searchParams.set('city', city);
      else url.searchParams.delete('city');
      /* M25: 빠른 조건·찜만 보기 */
      if (quickParking) url.searchParams.set('parking', '1');
      else url.searchParams.delete('parking');
      if (quickSolo) url.searchParams.set('solo', '1');
      else url.searchParams.delete('solo');
      if (excludeLow) url.searchParams.set('nolow', '1');
      else url.searchParams.delete('nolow');
      if (cleanOnly) url.searchParams.set('clean', '1');
      else url.searchParams.delete('clean');
      if (bookmarkOnly) url.searchParams.set('saved', '1');
      else url.searchParams.delete('saved');
      /* M29(P1-6): 가까운 순 정렬 URL 동기화 */
      if (nearActive) url.searchParams.set('sort', 'distance');
      else url.searchParams.delete('sort');
      /* M34: 지금 영업 중(open=1) · 내 주변(near=1&lat&lng&radius=) */
      if (openNow) url.searchParams.set('open', '1');
      else url.searchParams.delete('open');
      if (nearActive && userPos) {
        url.searchParams.set('near', '1');
        url.searchParams.set('lat', String(userPos.lat));
        url.searchParams.set('lng', String(userPos.lng));
        if (radiusM) url.searchParams.set('radius', String(radiusM));
        else url.searchParams.delete('radius');
      } else {
        url.searchParams.delete('near');
        url.searchParams.delete('radius');
        url.searchParams.delete('lat');
        url.searchParams.delete('lng');
      }
      window.history.replaceState(null, '', url.toString());
    } catch (e) { /* noop */ }
  }

  function scheduleUrlWrite() {
    if (urlTimer) window.clearTimeout(urlTimer);
    urlTimer = window.setTimeout(writeToUrl, 150);
  }

  /* ---------------- 업종 · 찜 · 세부 조건 ---------------- */

  function syncIndustryButtons() {
    industryButtons.forEach(function (btn) {
      var id = btn.getAttribute('data-industry');
      var on = id === industry;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function syncCategoryButtons() {
    categoryButtons.forEach(function (btn) {
      var id = btn.getAttribute('data-category');
      var on = id === category;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function syncCityButtons() {
    cityButtons.forEach(function (btn) {
      var id = btn.getAttribute('data-city');
      var on = id === city;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  /* 도시를 고르면 그 도시의 지역 칩만 보여 준다(전체면 모두 표시) */
  function syncRegionChips() {
    regionChips.forEach(function (a) {
      var rc = a.getAttribute('data-region-city') || 'all';
      a.hidden = city !== 'all' && rc !== city;
    });
  }

  /* M25: 지역 칩으로 이동할 때 지금 적용한 필터(q·category·industry·visit·f·city·빠른 조건)를
     쿼리스트링에 그대로 실어 보낸다(예: /matjip/?category=cafe → 나성동 클릭 → /matjip/area/sejong-naseong/?category=cafe).
     목적지 링크에 이미 있는 분야(카페 페이지 → 카페)는 그대로 둔다. */
  function regionChipHref(a) {
    var raw = a.getAttribute('href') || '';
    try {
      var url = new URL(raw, window.location.href);
      var p = filterParams();
      p.forEach(function (value, key) {
        if (key === 'category' && url.searchParams.has('category')) return;
        if (key === 'f' && CONDITION_FILTERS && CONDITION_FILTERS.length) {
          /* 조건별 랜딩(/area/<지역>/<조건>/)에서 지역을 옮기면 경로의 조건이 사라지므로 f= 칩으로 옮겨 보존 */
          var mergedF = String(value || '').split(',').filter(Boolean);
          CONDITION_FILTERS.forEach(function (cid) { if (mergedF.indexOf(cid) === -1) mergedF.push(cid); });
          value = mergedF.join(',');
        }
        url.searchParams.set(key, value);
      });
      if (CONDITION_FILTERS && CONDITION_FILTERS.length && !url.searchParams.has('f')) {
        url.searchParams.set('f', CONDITION_FILTERS.join(','));
      }
      return url.pathname + url.search + url.hash;
    } catch (e) {
      return raw;
    }
  }
  regionChips.forEach(function (a) {
    a.addEventListener('click', function () {
      a.setAttribute('href', regionChipHref(a));
    });
  });

  /* M33 P1-B: 조건 pill(같은 동네 다른 조건·전체)로 옮길 때도 현재 필터(q·분야·업종·방문시각·빠른 조건)를 잃지 않는다.
     경로의 조건 집합은 pill 이 정하고, 나머지 필터만 쿼리로 실어 보낸다(조건 자체인 f 칩은 pill 이 대신하므로 제외). */
  var condPills = Array.prototype.slice.call(document.querySelectorAll('.cond-pill'));
  condPills.forEach(function (a) {
    a.addEventListener('click', function () {
      try {
        var url = new URL(a.getAttribute('href') || '', window.location.href);
        var p2 = filterParams();
        p2.forEach(function (value, key) {
          if (key === 'f') return;
          if (!url.searchParams.has(key)) url.searchParams.set(key, value);
        });
        a.setAttribute('href', url.pathname + url.search + url.hash);
      } catch (e) { /* noop */ }
    });
  });

  function syncQuickButtons() {
    if (quickParkingBtn) {
      quickParkingBtn.classList.toggle('is-active', quickParking);
      quickParkingBtn.setAttribute('aria-pressed', quickParking ? 'true' : 'false');
    }
    if (quickSoloBtn) {
      quickSoloBtn.classList.toggle('is-active', quickSolo);
      quickSoloBtn.setAttribute('aria-pressed', quickSolo ? 'true' : 'false');
    }
    if (quickLowBtn) {
      quickLowBtn.classList.toggle('is-active', excludeLow);
      quickLowBtn.setAttribute('aria-pressed', excludeLow ? 'true' : 'false');
    }
    if (quickCleanBtn) {
      quickCleanBtn.classList.toggle('is-active', cleanOnly);
      quickCleanBtn.setAttribute('aria-pressed', cleanOnly ? 'true' : 'false');
    }
    syncOpenRadiusUi();
  }

  /* M34: 지금 영업 중 토글 칩 · 거리 반경 칩(내 주변일 때만) · 미확인 제외 안내 */
  function syncOpenRadiusUi() {
    if (quickOpenBtn) {
      quickOpenBtn.classList.toggle('is-active', openNow);
      quickOpenBtn.setAttribute('aria-pressed', openNow ? 'true' : 'false');
    }
    if (radiusChipsEl) radiusChipsEl.hidden = !nearActive;
    radiusButtons.forEach(function (b) {
      var raw = b.getAttribute('data-radius') || '';
      var on = raw === '' ? (nearActive && radiusM == null) : (nearActive && radiusM != null && Number(raw) === radiusM);
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (openNowNote) openNowNote.hidden = !openNow;
  }

  function radiusLabel(m) {
    if (!m) return '';
    if (m >= 1000) return (m % 1000 === 0 ? String(m / 1000) : (m / 1000).toFixed(1)) + 'km';
    return m + 'm';
  }

  /* M34: 0건 빈 상태 — 원클릭 완화 버튼(반경 3km · 영업시간 필터 해제 · 전체 동네 · 초기화) */
  function renderEmptyActions() {
    if (!emptyStateActions) return;
    var html = [];
    if (nearActive && radiusM && radiusM < 3000) {
      html.push('<button type="button" class="empty-cta" data-empty-act="radius3000">반경 3km로 넓히기</button>');
    }
    if (openNow) {
      html.push('<button type="button" class="empty-cta" data-empty-act="openoff">영업시간 필터 해제</button>');
    }
    if (PAGE_AREA) {
      var allHref = base + (PAGE_CAT === 'cafe' ? '/cafe/' : '/matjip/') + (query.trim() ? ('?q=' + encodeURIComponent(query.trim())) : '');
      html.push('<a class="empty-cta" data-empty-act="allareas" href="' + esc(allHref) + '">전체 동네에서 보기</a>');
    }
    if (!html.length) {
      html.push('<button type="button" class="empty-cta" data-empty-act="reset">필터 초기화</button>');
    }
    emptyStateActions.innerHTML = html.join('');
  }

  function refreshBookmarks() {
    var ids = (bookmarkApi && typeof bookmarkApi.read === 'function') ? bookmarkApi.read() : [];
    bookmarkMap = {};
    (ids || []).forEach(function (id) { bookmarkMap[id] = true; });
  }

  function bookmarkCount() {
    return Object.keys(bookmarkMap).length;
  }

  function isBookmarked(id) {
    return !!bookmarkMap[id];
  }

  function syncBookmarkUi() {
    var n = bookmarkCount();
    if (savedCountEl) savedCountEl.textContent = String(n);
    if (savedFilterBtn) {
      savedFilterBtn.classList.toggle('is-active', bookmarkOnly);
      savedFilterBtn.setAttribute('aria-pressed', bookmarkOnly ? 'true' : 'false');
      savedFilterBtn.setAttribute('aria-label', '찜한 곳만 보기 (' + n + '곳)');
      savedFilterBtn.disabled = !bookmarkOnly && n === 0;
    }
  }

  /* M23.5: 가로 스크롤 칩 행 — 넘칠 때만 오른쪽 페이드 힌트(.has-overflow) 표시
     M25: trailing padding(오른쪽 여백 16px)은 넘침으로 치지 않는다 — 불필요한 페이드 제거 */
  var chipScrollers = Array.prototype.slice.call(document.querySelectorAll('.chips-scroller, .visit-chips'));
  function updateChipScroller(el) {
    if (!el || el.offsetParent === null) return;
    var padR = 0;
    try {
      if (window.getComputedStyle) padR = parseFloat(window.getComputedStyle(el).paddingRight) || 0;
    } catch (e) { padR = 0; }
    var overflow = el.scrollWidth - el.clientWidth - padR;
    var atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - padR - 1;
    el.classList.toggle('has-overflow', overflow > 1 && !atEnd);
    /* M34: 왼쪽으로 밀어 둔 상태면 왼쪽 끝도 페이드 */
    el.classList.toggle('has-overflow-left', overflow > 1 && el.scrollLeft > 1);
  }
  function updateChipScrollers() {
    chipScrollers.forEach(updateChipScroller);
  }
  chipScrollers.forEach(function (el) {
    el.addEventListener('scroll', function () { updateChipScroller(el); }, { passive: true });
  });
  window.addEventListener('resize', updateChipScrollers);

  function setDetailOpen(open) {
    if (!detailToggle || !detailFilters) return;
    detailFilters.hidden = !open;
    detailToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    detailToggle.classList.toggle('is-open', open);
    updateChipScrollers();
  }

  function showToast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.hidden = false;
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { toastEl.hidden = true; }, 3600);
  }

  /* ---------------- 내 주변 가까운 순 ---------------- */

  function haversineM(lat1, lng1, lat2, lng2) {
    var R = 6371000;
    var rad = Math.PI / 180;
    var dLat = (lat2 - lat1) * rad;
    var dLng = (lng2 - lng1) * rad;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * rad) * Math.cos(lat2 * rad) *
      Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function placeDistance(p) {
    if (!userPos || !hasGeo(p)) return null;
    return haversineM(userPos.lat, userPos.lng, p.lat, p.lng);
  }

  function formatDistance(m) {
    if (m == null || !isFinite(m)) return '';
    if (m < 1000) return Math.max(0, Math.round(m)) + 'm';
    return (m / 1000).toFixed(1) + 'km';
  }

  function nearSort(first, second) {
    var da = placeDistance(placeById[first]);
    var db = placeDistance(placeById[second]);
    if (da == null && db == null) return defaultOrder[first] - defaultOrder[second];
    if (da == null) return 1;
    if (db == null) return -1;
    if (da !== db) return da - db;
    return defaultOrder[first] - defaultOrder[second];
  }

  function syncSortLabel() {
    if (!sortLabelEl) return;
    sortLabelEl.textContent = nearActive ? '정렬: 가까운 순' : '정렬: 최근 확인일 순';
  }

  function syncNearButton() {
    if (!nearBtn) return;
    nearBtn.classList.toggle('is-active', nearActive);
    nearBtn.setAttribute('aria-pressed', nearActive ? 'true' : 'false');
    nearBtn.disabled = nearLoading;
    var label = nearBtn.querySelector('span');
    if (label) label.textContent = nearLoading ? '위치 확인 중' : '가까운 순';
    syncSortLabel();
  }

  function nearErrorText(err) {
    var code = err && err.code;
    if (code === 1) return '위치 권한이 필요해요. 브라우저에서 위치를 허용한 뒤 다시 눌러 주세요.';
    if (code === 2) return '현재 위치를 확인할 수 없어요. 잠시 후 다시 시도해 주세요.';
    if (code === 3) return '위치 확인 시간이 오래 걸려요. 다시 시도해 주세요.';
    return '위치를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.';
  }

  function activateNear() {
    nearLoading = false;
    nearActive = true;
    if (nearFeedback) {
      nearFeedback.textContent = '현재 위치 기준 가까운 순으로 정렬했어요.';
      nearFeedback.hidden = false;
    }
    syncNearButton();
  }

  function requestNearPosition(isAuto) {
    if (!navigator.geolocation || typeof navigator.geolocation.getCurrentPosition !== 'function') {
      if (!isAuto) showToast('이 브라우저에서는 위치 기능을 사용할 수 없어요.');
      return;
    }
    nearLoading = true;
    syncNearButton();
    navigator.geolocation.getCurrentPosition(
      function (pos) {
        userPos = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        activateNear();
        apply();
        writeToUrl();
      },
      function (err) {
        nearLoading = false;
        syncNearButton();
        if (nearActive) {
          nearActive = false;
          userPos = null;
          syncNearButton();
          apply({ fit: false, keepPage: true });
        }
        if (isAuto) writeToUrl();
        else showToast(nearErrorText(err));
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 }
    );
  }

  function toggleNearSort() {
    if (nearLoading) return;
    if (nearActive) {
      nearActive = false;
      userPos = null;
      if (nearFeedback) nearFeedback.hidden = true;
      syncNearButton();
      apply();
      writeToUrl();
      return;
    }
    requestNearPosition(false);
  }

  function groupSelections() {
    var by = {};
    selected.forEach(function (id) {
      var g = chipGroup[id];
      if (!by[g]) by[g] = [];
      by[g].push(id);
    });
    return by;
  }

  function matches(place, byGroup, skipGroup) {
    for (var g in byGroup) {
      if (!hasOwn(byGroup, g)) continue;
      if (g === skipGroup) continue;
      var ok = false;
      for (var i = 0; i < byGroup[g].length; i++) {
        if (place.filters.indexOf(byGroup[g][i]) !== -1) { ok = true; break; }
      }
      if (!ok) return false;
    }
    return true;
  }

  /* ---------------- 방문 시각 컨텍스트 ---------------- */

  function currentContext() {
    if (!RH) return { ctx: null, prefix: false, label: '' };
    if (visitMode === 'now') {
      return { ctx: RH.kstNow(), prefix: false, label: '지금' };
    }
    if (visitMode === '+1h' || visitMode === '+2h' || visitMode === '+3h') {
      var add = parseInt(visitMode.charAt(1), 10) * 60;
      return { ctx: RH.kstNow(Date.now() + add * 60000), prefix: true, label: '+' + (add / 60) + '시간' };
    }
    if (visitMode === 'custom' && visitCustom) {
      return { ctx: visitCustom, prefix: true, label: visitCustom.dayKo + ' ' + visitCustom.hhmm };
    }
    return { ctx: RH.kstNow(), prefix: false, label: '' };
  }

  function syncVisitButtons() {
    visitChips.forEach(function (b) {
      var mode = b.getAttribute('data-visit');
      var on = (visitMode === 'custom') ? false : (mode === visitMode);
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (visitMode !== 'custom') {
      if (visitDaySel) visitDaySel.value = '';
      if (visitTimeInp) visitTimeInp.value = '';
    }
  }

  function setVisit(mode, custom) {
    visitMode = mode;
    visitCustom = custom || null;
    syncVisitButtons();
    apply();
    writeToUrl();
  }

  /* ---------------- 카드 ↔ 지도 연동 ---------------- */

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* M29: 카드별 상태 배지 — 목록에 실제로 그린 카드만 계산한다(2,559장 전부 계산하던 것을 제거) */
  function statusFor(p) {
    if (hasOwn(statusCache, p.id)) return statusCache[p.id];
    var cur = currentContext();
    var st = { state: 'unknown' };
    if (RH && cur.ctx && p && p.hours) st = RH.evalAt(p.hours, cur.ctx);
    var label = RH ? RH.labelFor(st, cur.ctx || {}, cur.prefix) : '시간 확인';
    var info = { st: st, state: st.state, label: label };
    statusCache[p.id] = info;
    return info;
  }

  function refreshStatusBadges() {
    statusCache = {};
    var els = document.querySelectorAll('[data-status-for]');
    Array.prototype.forEach.call(els, function (el) {
      var id = el.getAttribute('data-status-for');
      var p = placeById[id];
      if (!p) return;
      var info = statusFor(p);
      if (openNow && info.st && info.st.state === 'closing_soon' && info.st.closing) {
        el.textContent = '영업 중 · ' + info.st.closing + ' 마감';
        el.setAttribute('data-status', 'open');
        return;
      }
      el.textContent = info.label;
      el.setAttribute('data-status', info.state);
    });
  }

  /* M32: 카드 배지 헬퍼 — 주차 · 혼밥 · 유튜브(비협찬 영상 존재) · 업추비(하이브리드 문턱 통과) */
  var GOV_TOOLTIP_TEXT = (listCfg && listCfg.gov_tooltip) || '공공기관·지자체 업무추진비 공개 결제 내역';

  function parkingBadgeLabel(p) {
    var s = String(p.parking_summary || '');
    if (s.indexOf('불가') !== -1) return '주차 불가';
    if (s.indexOf('무료') !== -1) return '무료 주차';
    if (s) return '주차 가능';
    if (p.filters && p.filters.indexOf('parking_ok') !== -1) return '주차 가능';
    return '';
  }

  function parkingBadgeKind(label) {
    if (label === '무료 주차') return 'free';
    if (label === '주차 불가') return 'none';
    return 'ok';
  }

  function hasSoloBadge(p) {
    return !!(p.badges && p.badges.indexOf('solo') !== -1);
  }

  function youtubeBadgeCount(p) {
    var yt = p.youtube;
    if (!yt) return 0;
    var total = Number(yt.video_count) || 0;
    var sponsored = Number(yt.sponsored_hint_count) || 0;
    /* 전부 협찬 힌트인 영상뿐인 곳은 목록 카드에서 제외 */
    if (total <= 0 || total <= sponsored) return 0;
    return total;
  }

  function govBadgeCount(p) {
    var g = p.gov_spend;
    if (!g) return 0;
    var c = Number(g.count) || 0;
    var threshold = Number(g.threshold) || 2;
    if (g.badge === false) return 0;
    if (c < threshold || c < 2) return 0;
    return c;
  }

  function cardHtml(p, isLow) {
    var info = statusFor(p);
    /* M34: 지금 영업 중 결과에서 마감 30분 이내(closing_soon)는 주황 보조 문구 '곧 마감 (HH:MM)' */
    var badgeState = info.state;
    var badgeLabel = info.label;
    var closingNoteHtml = '';
    if (openNow && info.st && info.st.state === 'closing_soon' && info.st.closing) {
      badgeState = 'open';
      badgeLabel = '영업 중 · ' + info.st.closing + ' 마감';
      closingNoteHtml = '<span class="closing-soon-note" data-status="closing_soon">곧 마감 (' + esc(info.st.closing) + ')</span>';
    }
    var dist = nearActive ? placeDistance(p) : null;
    var distHtml = dist != null
      ? '<span class="distance-badge" data-distance-for="' + esc(p.id) + '">' + esc(formatDistance(dist)) + '</span>'
      : '<span class="distance-badge" data-distance-for="' + esc(p.id) + '" hidden></span>';
    var factsHtml = '';
    var park = parkingBadgeLabel(p);
    if (park) {
      factsHtml += '<li class="card-fact card-fact-parking card-fact-parking--' + parkingBadgeKind(park) + '" data-badge="parking">' + esc(park) + '</li>';
    }
    if (hasSoloBadge(p)) {
      factsHtml += '<li class="card-fact card-fact-solo" data-badge="solo">혼밥 가능</li>';
    }
    var ytN = youtubeBadgeCount(p);
    if (ytN > 0) {
      factsHtml += '<li class="card-fact card-fact-yt" data-badge="youtube">유튜브 ' + ytN + '편</li>';
    }
    var govN = govBadgeCount(p);
    if (govN > 0) {
      factsHtml += '<li class="card-fact card-fact-gov" data-badge="gov_spend">' +
        '<span class="gov-count">업추비 ' + govN + '회</span>' +
        '<button type="button" class="gov-help" data-gov-help aria-expanded="false" aria-label="업추비 설명 보기" title="' + esc(GOV_TOOLTIP_TEXT) + '"><span class="gov-q" aria-hidden="true">?</span></button>' +
        '<span class="gov-tip" role="tooltip">' + esc(GOV_TOOLTIP_TEXT) + '</span>' +
      '</li>';
    }
    if (isLow) {
      factsHtml += '<li class="card-fact card-fact-low"><span class="conf-badge conf-low">정보 부족</span></li>';
    }
    var factsBlock = factsHtml ? '<ul class="card-facts">' + factsHtml + '</ul>' : '';
    var noteHtml = isLow ? '<p class="card-note">' + esc(p.reason || '') + '</p>' : '';
    var cls = 'card' + (isLow ? ' card-unconfirmed card-low' : '') + (factsBlock ? '' : ' card-no-facts') + (activeCardId === p.id ? ' is-active' : '');
    var saved = isBookmarked(p.id);
    var subType = p.subcategory || p.category_name || '';
    var subHtml = esc(subType) + (p.area_short ? ' · ' + esc(p.area_short) : '');
    return '<article class="' + cls + '" data-place-id="' + esc(p.id) + '" data-confidence="' + esc(p.confidence) + '">' +
      '<a class="card-link" href="' + esc(base + p.url) + '">' +
        '<div class="card-status-row">' +
          '<span class="status-badge" data-status-for="' + esc(p.id) + '" data-status="' + esc(badgeState) + '">' + esc(badgeLabel) + '</span>' +
          closingNoteHtml +
          distHtml +
        '</div>' +
        '<div class="card-top"><h3 class="card-name">' + esc(p.name) + '</h3></div>' +
        '<p class="card-sub">' + subHtml + '</p>' +
      '</a>' +
      factsBlock +
      noteHtml +
      '<div class="card-rail">' +
        '<button type="button" class="card-bookmark bookmark-btn' + (saved ? ' is-saved' : '') + '" data-bookmark-id="' + esc(p.id) + '" data-bookmark-name="' + esc(p.name) + '" aria-pressed="' + (saved ? 'true' : 'false') + '" aria-label="' + esc(p.name) + (saved ? ' 찜 해제' : ' 찜하기') + '">' +
          '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false"><path d="M10 16.8s-6-3.7-6-8.2A3.4 3.4 0 0 1 10 6.2a3.4 3.4 0 0 1 6 2.4c0 4.5-6 8.2-6 8.2Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>' +
        '</button>' +
        '<span class="card-go" aria-hidden="true">›</span>' +
      '</div>' +
    '</article>';
  }

  var openGovTip = null;

  function closeGovTips() {
    if (!openGovTip) return;
    if (openGovTip.wrap && openGovTip.wrap.classList) openGovTip.wrap.classList.remove('is-open');
    if (openGovTip.btn) openGovTip.btn.setAttribute('aria-expanded', 'false');
    openGovTip = null;
  }

  /* M32: PC 호버로 툴팁 열기(매치 hover:hover), 호버로 열린 상태는 벗어나면 닫힘; 클릭은 고정(pin)/닫기 토글 */
  var govHoverMedia = null;
  try { govHoverMedia = window.matchMedia ? window.matchMedia('(hover: hover)') : null; } catch (e) { govHoverMedia = null; }

  function govWrapFromEvent(ev) {
    var t = ev.target;
    while (t && t !== document) {
      if (t.classList && t.classList.contains('card-fact-gov')) return t;
      t = t.parentNode;
    }
    return null;
  }

  if (govHoverMedia && govHoverMedia.matches) {
    document.addEventListener('mouseover', function (ev) {
      var wrap = govWrapFromEvent(ev);
      if (!wrap) return;
      if (openGovTip && openGovTip.wrap === wrap) return;
      var btn = wrap.querySelector ? wrap.querySelector('.gov-help') : null;
      if (!btn) return;
      closeGovTips();
      openGovTip = { wrap: wrap, btn: btn, pinned: false };
      if (wrap.classList) wrap.classList.add('is-open');
      btn.setAttribute('aria-expanded', 'true');
    });
    document.addEventListener('mouseout', function (ev) {
      var wrap = govWrapFromEvent(ev);
      if (!wrap) return;
      var to = ev.relatedTarget;
      if (to && wrap.contains && wrap.contains(to)) return;
      if (openGovTip && openGovTip.wrap === wrap && !openGovTip.pinned) closeGovTips();
    });
  }

  function renderInto(listEl, ids, limit, isLow) {
    if (!listEl) return;
    var n = Math.min(ids.length, limit);
    var html = [];
    for (var i = 0; i < n; i++) {
      var p = placeById[ids[i]];
      if (p) html.push(cardHtml(p, isLow));
    }
    listEl.innerHTML = html.join('');
  }

  function updateMoreButton(wrapEl, btnEl, total, shown, labelSuffix) {
    if (!wrapEl || !btnEl) return;
    var remaining = total - shown;
    if (remaining > 0) {
      btnEl.textContent = '더 보기 (' + remaining + '곳 남음' + (labelSuffix || '') + ')';
      wrapEl.hidden = false;
      btnEl.hidden = false;
    } else {
      wrapEl.hidden = true;
      btnEl.hidden = true;
    }
  }

  function renderLists() {
    openGovTip = null;
    renderInto(cardListEl, currentConfirmed, confirmedShown, false);
    renderInto(lowCardListEl, currentLow, lowShown, true);
    updateMoreButton(listMoreWrap, listMoreBtn, currentConfirmed.length, confirmedShown, '');
    updateMoreButton(lowMoreWrap, lowMoreBtn, currentLow.length, lowShown, '');
  }

  function setActiveCard(id) {
    activeCardId = id || null;
    var els = document.querySelectorAll('.card[data-place-id]');
    Array.prototype.forEach.call(els, function (c) {
      c.classList.toggle('is-active', !!id && c.getAttribute('data-place-id') === id);
    });
  }

  /* M32: 마커 클릭 시 페이지를 자동 스크롤하지 않는다(지도·화면 고정). 카드가 아직 안 그려졌으면 펼쳐서 강조만 한다. */
  function ensureCardRendered(id) {
    if (DATA_MODE === 'api') { setActiveCard(id); return; }
    var idxC = currentConfirmed.indexOf(id);
    var idxL = currentLow.indexOf(id);
    if (idxC !== -1) {
      if (idxC >= confirmedShown) { confirmedShown = idxC + 1; renderLists(); }
    } else if (idxL !== -1) {
      if (idxL >= lowShown) { lowShown = idxL + 1; renderLists(); }
    } else {
      return;
    }
    setActiveCard(id);
  }

  /* M32: 지도 말풍선 — 카카오 기본 말풍선 대신 고정형 CustomOverlay(자동 팬 0px) */
  function overlayHtml(p) {
    var info = statusFor(p);
    var metaBits = [];
    var sub = p.subcategory || p.category_name || '';
    if (sub) metaBits.push(sub);
    if (p.area_short) metaBits.push(p.area_short);
    var park = parkingBadgeLabel(p);
    if (park) metaBits.push(park);
    var statusHtml = info.label
      ? '<span class="pin-status" data-status="' + esc(info.state) + '">' + esc(info.label) + '</span>'
      : '';
    var metaText = metaBits.length ? '<span class="pin-meta-text">' + esc(metaBits.join(' · ')) + '</span>' : '';
    /* M33.1: 카페 말풍선에는 혼밥 문구를 쓰지 않는다 */
    var pinLinkText = p.category === 'cafe' ? '주차·좌석 정보 보기 →' : '주차·혼밥 정보 보기 →';
    return '<div class="pin-anchor"><div class="pin-card" data-pin-id="' + esc(p.id) + '">' +
      '<p class="pin-title">' + esc(p.name) + '</p>' +
      '<p class="pin-meta">' + statusHtml + (statusHtml && metaText ? ' · ' : '') + metaText + '</p>' +
      '<div class="pin-actions">' +
        '<a class="pin-link" href="' + esc(base + p.url) + '">' + pinLinkText + '</a>' +
        '<button type="button" class="pin-close" data-pin-close aria-label="말풍선 닫기">×</button>' +
      '</div>' +
    '</div></div>';
  }

  function showOverlay(p) {
    if (!mapApi || !mapApi.map || !mapApi.overlay) return false;
    var rec = mapApi.markers[p.id];
    if (!rec || !rec.marker) return false;
    var pos = null;
    try { pos = rec.marker.getPosition(); } catch (e) { pos = null; }
    if (!pos) return false;
    try {
      mapApi.overlay.setContent(overlayHtml(p));
      mapApi.overlay.setPosition(pos);
      mapApi.overlay.setMap(mapApi.map);
    } catch (e) { return false; }
    return true;
  }

  function openMarker(id) {
    if (!mapApi || !mapApi.map) return false;
    var rec = mapApi.markers[id];
    /* M25: 클러스터 마커가 개별 마커를 가리는 동안에는 열지 않는다(필터로 보이는 곳만) */
    if (!rec || (lastVisible && !lastVisible[id])) return false;
    /* M27: 겹친 클러스터에 흡수된 핀 위에는 떠 있는 말풍선을 띄우지 않는다 */
    if (markerIsClustered(id)) return false;
    if (!showOverlay(rec.place)) return false;
    mapApi.currentId = id;
    setSelectedMarkerId(id);
    return true;
  }

  function closeInfo() {
    if (mapApi && mapApi.overlay) { try { mapApi.overlay.setMap(null); } catch (e) { /* noop */ } }
    if (mapApi) mapApi.currentId = null;
    setSelectedMarkerId(picked && picked.mode === 'single' ? picked.id : null);
  }

  /* ---------------- 카카오맵 ---------------- */

  function hideMapLoading() {
    if (mapLoading) mapLoading.hidden = true;
  }

  function useMapFallback() {
    hideMapLoading();
    if (mapEl) mapEl.hidden = true;
    if (mapFallback) mapFallback.hidden = false;
    if (mapPanel) mapPanel.classList.add('is-fallback');
  }

  /* ---------------- M27: 카테고리·신뢰도 색 마커 + 겹치면 합산하는 클러스터 마커 (kakao.maps.MarkerClusterer) ---------------- */

  /* M27: 단일 마커의 숫자 '1'을 없앴다. 색으로 구분한다.
     - 맛집 #0F766E (흰 배경 대비 5.47:1) · 카페 #B45309 (5.02:1) · 정보 부족 흰 바탕 + 회색 링 #6B7280 (4.83:1)
     - 선택한 마커는 40px 로 키우고 바깥 후광 링을 둘러 강조한다. */
  var MARKER_COLORS = { restaurant: '#0D5C56', cafe: '#C2410C', low: '#57534E' };
  var MARKER_NORMAL_SIZE = 28;
  var MARKER_SELECTED_SIZE = 40;

  function markerKind(p) {
    if (!p) return 'restaurant';
    if (p.confidence === 'low') return 'low';
    return p.category === 'cafe' ? 'cafe' : 'restaurant';
  }

  function singleMarkerImageUrl(kind, selected) {
    var k = MARKER_COLORS[kind] ? kind : 'restaurant';
    var color = MARKER_COLORS[k];
    var size = selected ? MARKER_SELECTED_SIZE : MARKER_NORMAL_SIZE;
    var c = size / 2;
    var svg;
    if (selected) {
      if (k === 'low') {
        svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '">' +
          '<circle cx="' + c + '" cy="' + c + '" r="18" fill="' + color + '" opacity="0.22"/>' +
          '<circle cx="' + c + '" cy="' + c + '" r="12.5" fill="#FFFFFF" stroke="' + color + '" stroke-width="3.5"/></svg>';
      } else {
        svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '">' +
          '<circle cx="' + c + '" cy="' + c + '" r="18" fill="' + color + '" opacity="0.22"/>' +
          '<circle cx="' + c + '" cy="' + c + '" r="12.5" fill="' + color + '" stroke="#FFFFFF" stroke-width="3"/></svg>';
      }
    } else if (k === 'low') {
      svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '">' +
        '<circle cx="' + c + '" cy="' + c + '" r="10" fill="#FFFFFF" stroke="' + color + '" stroke-width="2.5"/></svg>';
    } else {
      svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '">' +
        '<circle cx="' + c + '" cy="' + c + '" r="10" fill="' + color + '" stroke="#FFFFFF" stroke-width="2.5"/></svg>';
    }
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  /* 클러스터 배지 — 개수 구간 [2~9 · 10~49 · 50~99 · 100+] 별 크기·명도. 흰 글자 대비 모두 4.5:1 이상
     (#0F766E 5.47 · #0B5B55 7.95 · #111827 17.74) */
  var CLUSTER_CALCULATOR = [10, 50, 100];
  var CLUSTER_STYLES = [
    { width: '34px', height: '34px', background: '#0F766E', color: '#FFFFFF', textAlign: 'center', lineHeight: '34px', borderRadius: '17px', fontSize: '12.5px', fontWeight: '700' },
    { width: '42px', height: '42px', background: '#0B5B55', color: '#FFFFFF', textAlign: 'center', lineHeight: '42px', borderRadius: '21px', fontSize: '13.5px', fontWeight: '700' },
    { width: '50px', height: '50px', background: '#111827', color: '#FFFFFF', textAlign: 'center', lineHeight: '50px', borderRadius: '25px', fontSize: '14.5px', fontWeight: '800' },
    { width: '58px', height: '58px', background: '#111827', color: '#FFFFFF', textAlign: 'center', lineHeight: '58px', borderRadius: '29px', fontSize: '16px', fontWeight: '800', border: '3px solid #BDE2DC' }
  ];

  function createClusterer(kakao, map) {
    if (!kakao.maps.MarkerClusterer || typeof kakao.maps.MarkerClusterer !== 'function') return null;
    try {
      return new kakao.maps.MarkerClusterer({
        map: map,
        markers: [],
        averageCenter: true,
        minClusterSize: 2,
        gridSize: 60,
        disableClickZoom: false,
        calculator: CLUSTER_CALCULATOR,
        styles: CLUSTER_STYLES
      });
    } catch (e) {
      return null;
    }
  }

  function setupMap() {
    var kakao = window.kakao;
    var geoPlaces = places.filter(hasGeo);
    if (!kakao || !kakao.maps || !mapEl || (DATA_MODE !== 'api' && !geoPlaces.length)) {
      useMapFallback();
      return;
    }
    var first = geoPlaces[0] || { lat: 37.5665, lng: 126.978 };
    var map = new kakao.maps.Map(mapEl, {
      center: new kakao.maps.LatLng(first.lat, first.lng),
      level: 4
    });
    /* M32: 고정형 말풍선 — CustomOverlay 는 지도를 움직이지 않는다(기본 말풍선 자동 팬 제거) */
    var overlay = null;
    if (kakao.maps.CustomOverlay && typeof kakao.maps.CustomOverlay === 'function') {
      try {
        overlay = new kakao.maps.CustomOverlay({
          content: '',
          xAnchor: 0.5,
          yAnchor: 1,
          zIndex: 20,
          clickable: true
        });
      } catch (e) { overlay = null; }
    }
    var markers = {};
    var markerImages = {};
    try {
      if (kakao.maps.MarkerImage && kakao.maps.Size) {
        ['restaurant', 'cafe', 'low'].forEach(function (kind) {
          var normalSize = MARKER_NORMAL_SIZE;
          var selSize = MARKER_SELECTED_SIZE;
          markerImages[kind] = {
            normal: new kakao.maps.MarkerImage(
              singleMarkerImageUrl(kind, false),
              new kakao.maps.Size(normalSize, normalSize),
              { offset: new kakao.maps.Point(normalSize / 2, normalSize / 2), alt: '가게 위치' }
            ),
            selected: new kakao.maps.MarkerImage(
              singleMarkerImageUrl(kind, true),
              new kakao.maps.Size(selSize, selSize),
              { offset: new kakao.maps.Point(selSize / 2, selSize / 2), alt: '선택한 가게 위치' }
            )
          };
        });
      }
    } catch (e) { markerImages = {}; }

    geoPlaces.forEach(function (p) {
      var kind = markerKind(p);
      var markerOpts = {
        position: new kakao.maps.LatLng(p.lat, p.lng),
        title: p.name
      };
      if (markerImages[kind]) markerOpts.image = markerImages[kind].normal;
      var marker = new kakao.maps.Marker(markerOpts);
      marker.__realinfoId = p.id;
      markers[p.id] = { marker: marker, place: p, kind: kind, selected: false };
      kakao.maps.event.addListener(marker, 'click', function () {
        markerClickAt = Date.now();
        selectPicked({ mode: 'single', id: p.id, ids: [p.id], label: '지도에서 고른 곳 · ' + p.name });
        showOverlay(p);
        mapApi.currentId = p.id;
        setSelectedMarkerId(p.id);
        /* M32: 자동 페이지 스크롤 없이 카드만 강조(지도·화면 고정) */
        ensureCardRendered(p.id);
      });
    });
    kakao.maps.event.addListener(map, 'click', function () {
      if (Date.now() - markerClickAt < 400) return;
      closeInfo();
      setSelectedMarkerId(null);
      setActiveCard(null);
      if (picked) clearPicked();
    });

    hideMapLoading();
    mapEl.hidden = false;
    if (mapFallback) mapFallback.hidden = true;
    if (mapPanel) mapPanel.classList.remove('is-fallback');

    /* MarkerClusterer 를 못 불러오면 null — syncMap 이 기존 개별 마커로 폴백한다 */
    var clusterer = createClusterer(kakao, map);
    mapApi = {
      map: map,
      markers: markers,
      overlay: overlay,
      currentId: null,
      selectedId: null,
      clusterer: clusterer,
      markerImages: markerImages,
      shownSig: null,
      shownSet: {},
      LatLng: kakao.maps.LatLng,
      LatLngBounds: kakao.maps.LatLngBounds
    };
    kakao.maps.event.addListener(map, 'idle', onMapIdle);
    if (clusterer) {
      kakao.maps.event.addListener(clusterer, 'clusterclick', function (cluster) {
        handleClusterClick(cluster);
      });
    }

    if (DATA_MODE === 'api') {
      /* API 모드: 핀은 뷰포트(bbox)마다 /api/map-pins 로 받는다.
         상세에서 돌아온 스냅샷이 있으면 그 중심·레벨을 그대로 되돌리고, 아니면 대기 중인 결과 범위로 맞춘다. */
      if (pendingSnap && pendingSnap.mapCenter && typeof pendingSnap.mapCenter.lat === 'number' && typeof pendingSnap.mapCenter.lng === 'number') {
        try {
          map.setCenter(new mapApi.LatLng(pendingSnap.mapCenter.lat, pendingSnap.mapCenter.lng));
          if (typeof pendingSnap.mapLevel === 'number') map.setLevel(pendingSnap.mapLevel);
        } catch (e) { /* noop */ }
        pendingFitIdle = true;
        if (fitIdleTimer) window.clearTimeout(fitIdleTimer);
        fitIdleTimer = window.setTimeout(function () { pendingFitIdle = false; }, 800);
        appliedBounds = readMapBounds();
        hideAreaPill();
        if (pendingSnap.selectedId) setSelectedMarkerId(pendingSnap.selectedId);
        return;
      }
      if (pendingApiBounds) applyApiBounds(pendingApiBounds);
      return;
    }
    if (lastVisible) syncMap(lastVisible);
    if (pendingSnap && pendingSnap.selectedId && markers[pendingSnap.selectedId]) {
      setSelectedMarkerId(pendingSnap.selectedId);
    }
    if (pendingSnap && pendingSnap.mapCenter && typeof pendingSnap.mapCenter.lat === 'number' && typeof pendingSnap.mapCenter.lng === 'number') {
      /* M27: 상세에서 돌아오면 저장한 중심·레벨을 그대로 되돌린다(setBounds 없음) */
      try {
        map.setCenter(new mapApi.LatLng(pendingSnap.mapCenter.lat, pendingSnap.mapCenter.lng));
        if (typeof pendingSnap.mapLevel === 'number') map.setLevel(pendingSnap.mapLevel);
      } catch (e) { /* noop */ }
      pendingFitIdle = true;
      if (fitIdleTimer) window.clearTimeout(fitIdleTimer);
      fitIdleTimer = window.setTimeout(function () { pendingFitIdle = false; }, 800);
      appliedBounds = readMapBounds();
      hideAreaPill();
    } else if (lastVisible) {
      fitMapToVisible(lastVisible);
    }
  }

  /* M27: 보이는 마커 ID 집합이 그대로면 clear()/addMarkers() 를 다시 하지 않는다. 지도는 움직이지 않는다
     M29(P1-1): 바뀐 마커만 차이분 갱신(removeMarkers/addMarkers) — 큰 변화는 기존 clear()+addMarkers() 로 폴백 */
  function syncMap(visible) {
    if (!mapApi || !mapApi.map) return;
    var map = mapApi.map;
    var shown = 0;
    var noGeoVisible = 0;
    var shownMarkers = [];
    var shownIds = [];

    Object.keys(mapApi.markers).forEach(function (id) {
      var rec = mapApi.markers[id];
      if (visible[id]) {
        shownMarkers.push(rec.marker);
        shownIds.push(id);
        shown += 1;
      }
    });
    places.forEach(function (p) {
      if (visible[p.id] && !hasGeo(p)) noGeoVisible += 1;
    });

    if (mapApi.currentId && !visible[mapApi.currentId]) {
      closeInfo();
      setSelectedMarkerId(null);
    }

    var sig = shownIds.join('|');
    if (mapApi.shownSig !== sig) {
      mapApi.shownSig = sig;
      var prevSet = mapApi.shownSet || {};
      var addedMarkers = [];
      var removedMarkers = [];
      Object.keys(mapApi.markers).forEach(function (id) {
        var rec = mapApi.markers[id];
        if (visible[id] && !prevSet[id]) addedMarkers.push(rec.marker);
        else if (!visible[id] && prevSet[id]) removedMarkers.push(rec.marker);
      });
      if (mapApi.clusterer) {
        if (addedMarkers.length > 300 || removedMarkers.length > 300) {
          /* M25: 필터된 마커만 다시 넣는다 — clear() → addMarkers() 순서라 숨긴 곳이 합계에 섞이지 않는다 */
          try { mapApi.clusterer.clear(); } catch (e) { /* noop */ }
          if (shownMarkers.length) {
            try { mapApi.clusterer.addMarkers(shownMarkers); } catch (e) { /* noop */ }
          }
        } else {
          if (removedMarkers.length) {
            try { mapApi.clusterer.removeMarkers(removedMarkers); } catch (e) { /* noop */ }
          }
          if (addedMarkers.length) {
            try { mapApi.clusterer.addMarkers(addedMarkers); } catch (e) { /* noop */ }
          }
        }
      } else {
        /* MarkerClusterer 없는 환경(오프라인·구버전 SDK): 개별 마커로 폴백 */
        Object.keys(mapApi.markers).forEach(function (id) {
          var rec = mapApi.markers[id];
          if (visible[id]) rec.marker.setMap(map);
          else rec.marker.setMap(null);
        });
      }
      mapApi.shownSet = visible;
    }
  }

  /* M29(P1-1): 필터 1탭 반응 — 바뀐 마커가 많을 때(>150)는 카드·결과 수 렌더 뒤(다음 페인트 후)로
     클러스터 재계산을 미뤄 클릭 핸들러를 가볍게 유지한다. 작은 변화는 그 자리에서 갱신. */
  var mapSyncTimer = null;
  var pendingMapVisible = null;
  function scheduleMapSync(visible) {
    if (!mapApi || !mapApi.map) { syncMap(visible); return; }
    var prev = mapApi.shownSet || {};
    var changed = 0;
    Object.keys(mapApi.markers).forEach(function (id) {
      if (!!visible[id] !== !!prev[id]) changed += 1;
    });
    if (changed <= 150) { syncMap(visible); return; }
    pendingMapVisible = visible;
    if (mapSyncTimer) window.clearTimeout(mapSyncTimer);
    var runSync = function () {
      mapSyncTimer = null;
      var v = pendingMapVisible;
      pendingMapVisible = null;
      if (v) syncMap(v);
    };
    if (typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(function () { mapSyncTimer = window.setTimeout(runSync, 0); });
    } else {
      mapSyncTimer = window.setTimeout(runSync, 0);
    }
  }

  /* M27: 지도 뷰포트 맞춤은 사용자가 도시·지역·필터·검색을 바꿀 때 한 번만 부른다 */
  function fitMapToVisible(visible) {
    if (!mapApi || !mapApi.map || !visible) return;
    var map = mapApi.map;
    var bounds = new mapApi.LatLngBounds();
    var shown = 0;
    var only = null;
    Object.keys(mapApi.markers).forEach(function (id) {
      var rec = mapApi.markers[id];
      if (visible[id]) {
        bounds.extend(rec.marker.getPosition());
        shown += 1;
        only = rec.place;
      }
    });
    if (shown === 0) {
      appliedBounds = readMapBounds() || appliedBounds;
      hideAreaPill();
      return;
    }
    if (shown === 1 && only) {
      map.setCenter(new mapApi.LatLng(only.lat, only.lng));
      map.setLevel(4);
    } else if (shown > 1) {
      map.setBounds(bounds, 40, 40, 40, 40);
    }
    pendingFitIdle = true;
    if (fitIdleTimer) window.clearTimeout(fitIdleTimer);
    fitIdleTimer = window.setTimeout(function () { pendingFitIdle = false; }, 800);
    appliedBounds = readMapBounds();
    hideAreaPill();
  }

  function initMap() {
    if (!mapEl || !mapPanel) return;
    if (!(window.kakao && window.kakao.maps && typeof window.kakao.maps.load === 'function')) {
      useMapFallback();
      return;
    }
    try {
      window.kakao.maps.load(function () {
        try { setupMap(); } catch (e) { useMapFallback(); }
      });
    } catch (e) {
      useMapFallback();
    }
  }

  /* M27: relayout 만 한다. syncMap·setBounds 재호출(깜빡임·뷰포트 초기화) 제거 */
  function relayoutMap() {
    if (!mapApi || !mapApi.map) return;
    try {
      if (typeof mapApi.map.relayout === 'function') mapApi.map.relayout();
    } catch (e) { /* noop */ }
    refreshBoundsAfterResize();
  }

  function refreshBoundsAfterResize() {
    if (mapResizeBoundsTimer) window.clearTimeout(mapResizeBoundsTimer);
    mapResizeBoundsTimer = window.setTimeout(function () {
      if (!mapApi || !mapApi.map) return;
      appliedBounds = readMapBounds();
      pendingFitIdle = false;
      hideAreaPill();
    }, 260);
  }

  /* M32: 모바일 3단 바텀시트 — 드래그 손잡이(끌어서 스냅 · 탭/Enter/Space 순환).
     상태 collapsed(지도만) / half / full(목록 전체). 높이만 바꾸고 지도는 relayout 만 한다(setCenter·setLevel·setBounds 0). */
  function browseHeightPx() {
    var h = 0;
    if (browseEl && typeof browseEl.getBoundingClientRect === 'function') {
      try { h = browseEl.getBoundingClientRect().height || 0; } catch (e) { h = 0; }
    }
    if (!h) h = Math.max(480, (window.innerHeight || 800) - 60);
    return h;
  }

  function sheetHeightFor(step) {
    var H = browseHeightPx();
    if (step === 'collapsed') return SHEET_COLLAPSED_PX;
    if (step === 'full') return Math.max(SHEET_COLLAPSED_PX + 80, H - SHEET_FULL_TOP_PX);
    return Math.max(220, Math.round(H * SHEET_HALF_RATIO));
  }

  function sheetStepFromHeight(h) {
    var H = browseHeightPx();
    var ratio = H > 0 ? h / H : SHEET_HALF_RATIO;
    if (ratio < 0.24) return 'collapsed';
    if (ratio < 0.74) return 'half';
    return 'full';
  }

  function syncSheetSteps() {
    if (browseEl && browseEl.setAttribute) browseEl.setAttribute('data-sheet', sheetStep);
    if (grabEl && grabEl.setAttribute) {
      var lab = sheetStep === 'collapsed' ? '지도만' : (sheetStep === 'full' ? '목록 전체' : '반만');
      grabEl.setAttribute('aria-label', '목록 시트 크기 조절 — 현재 ' + lab + '. 눌러서 전환하거나 위아래로 끌어 조절');
    }
  }

  function setSheetStep(step) {
    if (step !== 'collapsed' && step !== 'half' && step !== 'full') step = 'half';
    var prevStep = sheetStep;
    sheetStep = step;
    syncSheetSteps();
    relayoutMap();
  }

  /* 탭 순환: half → full → collapsed → half */
  function cycleSheetStep() {
    var i = SHEET_ORDER.indexOf(sheetStep);
    if (i === -1) i = 1;
    setSheetStep(SHEET_ORDER[(i + 1) % SHEET_ORDER.length]);
  }

  var grabDrag = null;
  var lastDragEndAt = 0;

  function grabDragStart(clientY) {
    if (!railEl || !browseEl) return false;
    var startH = sheetHeightFor(sheetStep);
    if (typeof railEl.getBoundingClientRect === 'function') {
      try { startH = railEl.getBoundingClientRect().height || startH; } catch (e) { /* noop */ }
    }
    var now = Date.now();
    grabDrag = { startY: clientY, startH: startH, lastY: clientY, lastT: now, lastH: startH, moved: false, v: 0 };
    if (browseEl.classList) browseEl.classList.add('is-dragging');
    if (railEl.style) railEl.style.height = startH + 'px';
    return true;
  }

  function grabDragMove(clientY) {
    if (!grabDrag) return;
    var dy = clientY - grabDrag.startY;
    if (Math.abs(dy) > 4) grabDrag.moved = true;
    var H = browseHeightPx();
    var minH = SHEET_COLLAPSED_PX;
    var maxH = Math.max(minH + 80, H - SHEET_FULL_TOP_PX);
    var h = Math.round(Math.max(minH, Math.min(maxH, grabDrag.startH - dy)));
    var now = Date.now();
    var dt = Math.max(1, now - grabDrag.lastT);
    grabDrag.v = (clientY - grabDrag.lastY) / dt;
    grabDrag.lastY = clientY;
    grabDrag.lastT = now;
    grabDrag.lastH = h;
    if (railEl && railEl.style) railEl.style.height = h + 'px';
  }

  function grabDragEnd() {
    if (!grabDrag) return;
    var st = grabDrag;
    grabDrag = null;
    if (browseEl && browseEl.classList) browseEl.classList.remove('is-dragging');
    if (!st.moved) {
      /* 탭 — 인라인 높이만 지우고 click 이 순환한다 */
      if (railEl && railEl.style) railEl.style.height = '';
      return;
    }
    lastDragEndAt = Date.now();
    var curIdx = SHEET_ORDER.indexOf(sheetStep);
    if (curIdx === -1) curIdx = 1;
    var target = null;
    if (Math.abs(st.v) >= SHEET_FLICK_VELOCITY) {
      /* 위로 빠르게(음수) → 더 펼침, 아래로 빠르게(양수) → 더 접힘 */
      var ni = Math.max(0, Math.min(SHEET_ORDER.length - 1, curIdx + (st.v < 0 ? 1 : -1)));
      target = SHEET_ORDER[ni];
    } else {
      target = sheetStepFromHeight(st.lastH);
    }
    if (railEl && railEl.style) railEl.style.height = st.lastH + 'px';
    var applySnap = function () {
      if (railEl && railEl.style) railEl.style.height = '';
      setSheetStep(target);
    };
    if (typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(applySnap);
    } else {
      window.setTimeout(applySnap, 0);
    }
  }

  if (grabEl) {
    if (window.PointerEvent) {
      grabEl.addEventListener('pointerdown', function (ev) {
        if (ev.pointerType === 'mouse' && ev.button != null && ev.button !== 0) return;
        if (!grabDragStart(ev.clientY)) return;
        if (typeof grabEl.setPointerCapture === 'function' && ev.pointerId != null) {
          try { grabEl.setPointerCapture(ev.pointerId); } catch (e) { /* noop */ }
        }
      });
      grabEl.addEventListener('pointermove', function (ev) {
        if (!grabDrag) return;
        grabDragMove(ev.clientY);
        if (ev.cancelable && typeof ev.preventDefault === 'function') ev.preventDefault();
      });
      grabEl.addEventListener('pointerup', function () { grabDragEnd(); });
      grabEl.addEventListener('pointercancel', function () { grabDragEnd(); });
    } else {
      grabEl.addEventListener('touchstart', function (ev) {
        var t = ev.touches && ev.touches[0];
        if (t) grabDragStart(t.clientY);
      }, { passive: true });
      grabEl.addEventListener('touchmove', function (ev) {
        var t = ev.touches && ev.touches[0];
        if (t) { grabDragMove(t.clientY); if (ev.cancelable) ev.preventDefault(); }
      }, { passive: false });
      grabEl.addEventListener('touchend', function () { grabDragEnd(); });
      grabEl.addEventListener('touchcancel', function () { grabDragEnd(); });
    }
    grabEl.addEventListener('click', function () {
      if (Date.now() - lastDragEndAt < 400) return;
      cycleSheetStep();
    });
    grabEl.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' || ev.key === ' ' || ev.key === 'Spacebar') {
        if (typeof ev.preventDefault === 'function') ev.preventDefault();
        cycleSheetStep();
      }
    });
  }

  /* M27: 창 폭이 실제로 바뀐 경우에만 relayout. 모바일 주소창 높이 변화는 무시한다 */
  var mapResizeTimer = null;
  var lastViewportWidth = window.innerWidth || 0;
  function onViewportResize() {
    var w = window.innerWidth || 0;
    if (w === lastViewportWidth) return;
    lastViewportWidth = w;
    if (mapResizeTimer) window.clearTimeout(mapResizeTimer);
    mapResizeTimer = window.setTimeout(function () {
      relayoutMap();
    }, 150);
  }
  window.addEventListener('resize', onViewportResize);
  window.addEventListener('orientationchange', function () {
    window.setTimeout(onViewportResize, 250);
  });

  /* ---------------- M29: 지연 로드(hours.json · search-index.json) ---------------- */

  function loadHours() {
    if (!hasFetch) {
      hoursReady = true;
      return Promise.resolve();
    }
    if (hoursLoadPromise) return hoursLoadPromise;
    hoursLoadPromise = fetch(base + '/data/hours.json', { cache: 'force-cache' })
      .then(function (res) { return res.json(); })
      .then(function (doc) {
        var map = (doc && doc.hours) || {};
        places.forEach(function (p) { p.hours = map[p.id] || null; });
        hoursReady = true;
        statusCache = {};
      })
      .catch(function () {
        hoursReady = true;
      });
    return hoursLoadPromise;
  }

  function ensureSearchIndex() {
    if (searchIndexReady) return Promise.resolve();
    if (searchLoadPromise) return searchLoadPromise;
    if (!hasFetch) {
      searchIndexReady = true;
      return Promise.resolve();
    }
    searchLoadPromise = fetch(base + '/data/search-index.json', { cache: 'force-cache' })
      .then(function (res) { return res.json(); })
      .then(function (doc) {
        var ids = (doc && doc.ids) || [];
        var texts = (doc && doc.texts) || [];
        var map = {};
        for (var i = 0; i < ids.length; i++) {
          map[ids[i]] = compactSearch(texts[i] || '');
        }
        searchIndexById = map;
        compactCache = {};
        searchIndexReady = true;
        searchLoadPromise = null;
      })
      .catch(function () {
        searchLoadPromise = null;
      });
    return searchLoadPromise;
  }

  function onSearchIndexReady() {
    searchIndexReady = true;
    compactCache = {};
    if (query && query.trim()) apply();
  }

  /* ---------------- 스마트 검색 (공용 search-core.js 매처) ---------------- */

  var searchConfigEl = document.getElementById('search-config');
  var searchCfgData = {};
  try { if (searchConfigEl) searchCfgData = JSON.parse(searchConfigEl.textContent || '{}') || {}; } catch (e) { searchCfgData = {}; }
  var Searcher = (window.RealInfoSearch && typeof window.RealInfoSearch.create === 'function')
    ? window.RealInfoSearch.create(searchCfgData, places)
    : null;

  function compactSearch(s) {
    if (Searcher) return Searcher.compact(s);
    return String(s == null ? '' : s).toLowerCase().replace(/\s+/g, '');
  }

  function buildSearchPlan(rawQuery) {
    if (Searcher) return Searcher.buildPlan(rawQuery);
    var q = compactSearch(rawQuery || '');
    return { active: !!q, tokens: q ? [[[q]]] : [] };
  }

  function compactPlaceText(place) {
    if (searchIndexById && hasOwn(searchIndexById, place.id)) return searchIndexById[place.id];
    var local = [place.name, place.area_short, place.category_name, place.search || ''].join(' ');
    return compactSearch(local);
  }

  function searchMatches(place, plan) {
    if (!plan || !plan.active) return true;
    if (!hasOwn(compactCache, place.id)) compactCache[place.id] = compactPlaceText(place);
    var hay = compactCache[place.id];
    if (Searcher) return Searcher.matchesCompacted(hay, plan);
    return hay.indexOf(plan.tokens[0][0][0]) !== -1;
  }

  /* ---------------- M27: 마커 선택 · 겹친 묶음 · 이 지역 보기 · 상세 복귀 스냅샷 ---------------- */

  function setPickBar() {
    if (!pickBar) return;
    if (!picked) {
      pickBar.hidden = true;
      if (pickBarText) pickBarText.textContent = '';
      return;
    }
    if (pickBarText) pickBarText.textContent = picked.label || '';
    pickBar.hidden = false;
  }

  function selectPicked(obj) {
    picked = obj;
    apply({ fit: false });
  }

  function clearPicked() {
    if (!picked) return;
    picked = null;
    if (mapApi) {
      closeInfo();
      setSelectedMarkerId(null);
    }
    setActiveCard(null);
    appliedBounds = readMapBounds() || appliedBounds;
    hideAreaPill();
    apply({ fit: false });
  }

  function setSelectedMarkerId(id) {
    if (!mapApi) return;
    mapApi.selectedId = id || null;
    Object.keys(mapApi.markers).forEach(function (pid) {
      var rec = mapApi.markers[pid];
      var sel = !!id && pid === id;
      if (rec.selected === sel) return;
      rec.selected = sel;
      var imgs = mapApi.markerImages && mapApi.markerImages[rec.kind];
      if (imgs) {
        try { rec.marker.setImage(sel ? imgs.selected : imgs.normal); } catch (e) { /* noop */ }
      }
      try { rec.marker.setZIndex(sel ? 10 : 1); } catch (e) { /* noop */ }
    });
  }

  function markerIsClustered(id) {
    if (!mapApi || !mapApi.clusterer) return false;
    var rec = mapApi.markers[id];
    if (!rec) return false;
    try {
      var clusters = typeof mapApi.clusterer.getClusters === 'function' ? mapApi.clusterer.getClusters() : null;
      if (!clusters || !clusters.length) return false;
      for (var i = 0; i < clusters.length; i++) {
        var cl = clusters[i];
        var ms = (cl && typeof cl.getMarkers === 'function') ? cl.getMarkers() : (cl && cl.markers) || [];
        if (ms && ms.indexOf(rec.marker) !== -1) {
          var size = (cl && typeof cl.getSize === 'function') ? cl.getSize() : ms.length;
          return size > 1;
        }
      }
    } catch (e) { /* noop */ }
    return false;
  }

  function clusterMarkers(cluster) {
    try {
      if (cluster && typeof cluster.getMarkers === 'function') return cluster.getMarkers() || [];
      if (cluster && cluster.markers) return cluster.markers;
    } catch (e) { /* noop */ }
    return [];
  }

  function sameBuilding(markersList) {
    if (!markersList || markersList.length < 2) return false;
    var firstPos = null;
    try { firstPos = markersList[0].getPosition(); } catch (e) { return false; }
    if (!firstPos) return false;
    var lat0 = firstPos.getLat(), lng0 = firstPos.getLng();
    for (var i = 1; i < markersList.length; i++) {
      var pos = null;
      try { pos = markersList[i].getPosition(); } catch (e) { pos = null; }
      if (!pos) return false;
      if (Math.abs(pos.getLat() - lat0) > 0.00001 || Math.abs(pos.getLng() - lng0) > 0.00001) return false;
    }
    return true;
  }

  function handleClusterClick(cluster) {
    if (!mapApi || !mapApi.map) return;
    var ms = clusterMarkers(cluster);
    var ids = [];
    ms.forEach(function (m) {
      if (m && m.__realinfoId) ids.push(m.__realinfoId);
    });
    if (!ids.length) return;
    var level = 14;
    try { level = mapApi.map.getLevel(); } catch (e) { level = 14; }
    var atMaxZoom = level <= 1;
    var stuck = sameBuilding(ms);
    if (!atMaxZoom && !stuck) return; /* 일반 클러스터: 기존처럼 확대 */
    markerClickAt = Date.now();
    selectPicked({ mode: 'cluster', ids: ids, label: '겹친 위치 ' + ids.length + '곳만 보기' });
    ensureCardRendered(ids[0]);
    if (stuck && !atMaxZoom) {
      /* 같은 건물이라 더 쪼갤 수 없는 묶음: 플러그인의 확대를 되돌려 뷰포트를 유지 */
      window.setTimeout(function () {
        try { if (mapApi && mapApi.map) mapApi.map.setLevel(level); } catch (e) { /* noop */ }
      }, 0);
    }
  }

  function readMapBounds() {
    if (!mapApi || !mapApi.map) return null;
    try {
      var b = mapApi.map.getBounds();
      var sw = b.getSouthWest();
      var ne = b.getNorthEast();
      return { swLat: sw.getLat(), swLng: sw.getLng(), neLat: ne.getLat(), neLng: ne.getLng() };
    } catch (e) { return null; }
  }

  function boundsInside(p, b) {
    return hasGeo(p) && p.lat >= b.swLat && p.lat <= b.neLat && p.lng >= b.swLng && p.lng <= b.neLng;
  }

  function boundsShifted(a, b) {
    if (!a || !b) return false;
    var aLat = a.neLat - a.swLat, aLng = a.neLng - a.swLng;
    var bLat = b.neLat - b.swLat, bLng = b.neLng - b.swLng;
    if (aLat <= 0 || aLng <= 0) return true;
    var aY = (a.neLat + a.swLat) / 2, aX = (a.neLng + a.swLng) / 2;
    var bY = (b.neLat + b.swLat) / 2, bX = (b.neLng + b.swLng) / 2;
    if (Math.abs(bY - aY) >= aLat * 0.10) return true;
    if (Math.abs(bX - aX) >= aLng * 0.10) return true;
    if (Math.abs(bLat - aLat) / aLat >= 0.10) return true;
    if (Math.abs(bLng - aLng) / aLng >= 0.10) return true;
    return false;
  }

  function countInBounds(b) {
    var src = baseVisible || lastVisible || {};
    var n = 0;
    places.forEach(function (p) {
      if (src[p.id] && boundsInside(p, b)) n += 1;
    });
    return n;
  }

  function hideAreaPill() {
    if (areaPill) areaPill.hidden = true;
  }

  function onMapIdle() {
    if (DATA_MODE === 'api') { apiOnMapIdle(); return; }
    if (!mapApi || !mapApi.map) return;
    var cur = readMapBounds();
    if (!cur) return;
    if (pendingFitIdle || !appliedBounds) {
      appliedBounds = cur;
      pendingFitIdle = false;
      if (fitIdleTimer) window.clearTimeout(fitIdleTimer);
      hideAreaPill();
      return;
    }
    if (!boundsShifted(appliedBounds, cur)) {
      hideAreaPill();
      return;
    }
    var n = countInBounds(cur);
    if (areaCountEl) areaCountEl.textContent = String(n);
    if (areaPill) areaPill.hidden = false;
  }

  function searchThisArea() {
    if (!mapApi || !mapApi.map) return;
    var cur = readMapBounds();
    if (!cur) return;
    if (DATA_MODE === 'api') {
      var shown = areaCountEl ? areaCountEl.textContent : '0';
      picked = { mode: 'bounds', bbox: [cur.swLat, cur.swLng, cur.neLat, cur.neLng], label: '이 지역 ' + shown + '곳만 보기' };
      appliedBounds = cur;
      pendingFitIdle = false;
      hideAreaPill();
      apply({ fit: false });
      return;
    }
    var src = baseVisible || lastVisible || {};
    var ids = [];
    places.forEach(function (p) {
      if (src[p.id] && boundsInside(p, cur)) ids.push(p.id);
    });
    picked = { mode: 'bounds', ids: ids, label: '이 지역 ' + ids.length + '곳만 보기' };
    appliedBounds = cur;
    pendingFitIdle = false;
    hideAreaPill();
    apply({ fit: false });
    if (ids.length) ensureCardRendered(ids[0]);
  }

  function activeFilterCount() {
    var n = selected.length;
    if (industry !== 'all') n += 1;
    if (category !== 'all') n += 1;
    if (city !== 'all') n += 1;
    if (quickParking) n += 1;
    if (quickSolo) n += 1;
    if (excludeLow) n += 1;
    if (cleanOnly) n += 1;
    if (visitMode !== 'all') n += 1;
    if (bookmarkOnly) n += 1;
    if (openNow) n += 1;
    if (query && query.trim()) n += 1;
    return n;
  }

  function syncFilterToggleLabel() {
    if (!filterToggleLabel) return;
    var n = activeFilterCount();
    filterToggleLabel.textContent = n > 0 ? '필터 · 선택 ' + n : '필터';
  }

  function setFilterPanelOpen(open) {
    filterPanelOpen = !!open;
    if (filterPanelEl) filterPanelEl.classList.toggle('is-open', filterPanelOpen);
    if (filterCollapseToggle) filterCollapseToggle.setAttribute('aria-expanded', filterPanelOpen ? 'true' : 'false');
    updateChipScrollers();
  }

  /* M32.1(P1-1): M30 이후 목록은 창이 아니라 #rail-scroll(overflow-y:auto) 안에서 스크롤된다.
     지금 실제로 스크롤 중인 컨테이너를 찾아 그 위치를 스냅샷에 남긴다. */
  function railScrollerEl() {
    var el = document.getElementById('rail-scroll');
    if (!el || !(el.clientHeight > 0)) return null;
    var oy = '';
    try { oy = window.getComputedStyle ? window.getComputedStyle(el).overflowY : ''; } catch (e) { oy = ''; }
    if (oy !== 'auto' && oy !== 'scroll') return null;
    return el;
  }

  function saveListSnapshot() {
    try {
      var railEl = railScrollerEl();
      var snap = {
        url: window.location.pathname + window.location.search,
        scrollY: Math.round(window.scrollY || window.pageYOffset || 0),
        railScrollTop: railEl ? Math.round(railEl.scrollTop || 0) : null,
        selectedId: (mapApi && mapApi.currentId) || (picked && picked.mode === 'single' ? picked.id : null),
        picked: picked ? { mode: picked.mode, id: picked.id || null, ids: (picked.ids || []).slice(0, 300), bbox: picked.bbox || null, label: picked.label || '' } : null,
        mapCenter: null,
        mapLevel: null,
        mapFilterIds: null,
        confirmedShown: confirmedShown,
        lowShown: lowShown,
        ts: Date.now()
      };
      if (mapApi && mapApi.map) {
        try {
          var c = mapApi.map.getCenter();
          snap.mapCenter = { lat: c.getLat(), lng: c.getLng() };
          snap.mapLevel = mapApi.map.getLevel();
        } catch (e) { /* noop */ }
      }
      if (picked) {
        snap.mapFilterIds = (picked.ids || []).slice(0, 300);
      } else if (lastVisible) {
        var visIds = Object.keys(lastVisible);
        if (visIds.length > 0 && visIds.length <= 200) snap.mapFilterIds = visIds;
      }
      window.sessionStorage.setItem(SNAP_KEY, JSON.stringify(snap));
    } catch (e) { /* noop */ }
  }

  function readListSnapshot() {
    try {
      var raw = window.sessionStorage.getItem(SNAP_KEY);
      if (!raw) return null;
      var s = JSON.parse(raw);
      if (!s || typeof s !== 'object') return null;
      if (s.url !== window.location.pathname + window.location.search) return null;
      if (s.ts && Date.now() - s.ts > SNAP_TTL_MS) return null;
      return s;
    } catch (e) { return null; }
  }

  function restoreScrollSoon(y, railTop) {
    var wantWindow = (typeof y === 'number' && isFinite(y) && y > 0);
    var wantRail = (typeof railTop === 'number' && isFinite(railTop) && railTop > 0);
    if (!wantWindow && !wantRail) return;
    /* 복원 직후 사용자가 직접 스크롤·조작하면 더 이상 위치를 되돌리지 않는다 */
    var userTouched = false;
    var markTouched = function () { userTouched = true; };
    ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach(function (evt) {
      try { window.addEventListener(evt, markTouched, { passive: true, once: true }); } catch (e) { window.addEventListener(evt, markTouched, false); }
    });
    var applyScroll = function () {
      if (userTouched) return;
      var rail = railScrollerEl();
      if (rail && wantRail && rail.scrollHeight > rail.clientHeight + 1) {
        rail.scrollTop = railTop;
        if (Math.abs(rail.scrollTop - railTop) <= 1) return;
      }
      if (wantWindow) {
        try { window.scrollTo(0, y); } catch (e) { /* noop */ }
      }
    };
    if (typeof window.requestAnimationFrame === 'function') window.requestAnimationFrame(applyScroll);
    window.setTimeout(applyScroll, 60);
    window.setTimeout(applyScroll, 180);
    window.setTimeout(applyScroll, 360);
    if (document.fonts && document.fonts.ready && document.fonts.ready.then) {
      try { document.fonts.ready.then(applyScroll); } catch (e) { /* noop */ }
    }
  }

  /* ---------------- 필터 · 검색 · 방문 시각 ---------------- */

  function apply(opts) {
    if (DATA_MODE === 'api') { apiApply(opts); return; }
    applyStatic(opts);
  }

  function applyStatic(opts) {
    var fit = !(opts && opts.fit === false);
    var keepPick = !!(opts && opts.keepPick);
    var keepPage = !!(opts && opts.keepPage);
    /* M27: 사용자가 필터·검색을 바꿀 때만 지도 맞춤을 1회 허용한다(배경 타이머·선택·리사이즈·복귀는 fit:false) */
    if (fit && !keepPick) {
      picked = null;
      hideAreaPill();
    }
    if (!keepPage) {
      confirmedShown = PAGE_SIZE;
      lowShown = PAGE_SIZE;
    }
    statusCache = {};
    var byGroup = groupSelections();
    var searchPlan = buildSearchPlan(query);
    var searchPending = !!(searchPlan.active && !searchIndexReady);
    var searchActive = !!(searchPlan.active && searchIndexReady);
    var visitActive = visitMode !== 'all';
    var cur = currentContext();
    var industryActive = industry !== 'all';
    var categoryActive = category !== 'all';
    var cityActive = city !== 'all';
    var anyPredicate = selected.length > 0 || searchActive || searchPending || visitActive || industryActive || bookmarkOnly ||
      categoryActive || cityActive || quickParking || quickSolo || excludeLow;
    if (cleanOnly) anyPredicate = true;

    function passesQuick(p) {
      if (cityActive && p.city !== city) return false;
      if (categoryActive && p.category !== category) return false;
      if (quickParking && p.filters.indexOf('parking_ok') === -1) return false;
      if (quickSolo && p.filters.indexOf('solo_ok') === -1) return false;
      if (cleanOnly && !p.clean) return false;
      if (excludeLow && p.confidence === 'low') return false;
      return true;
    }

    /* 1) 전체 장소의 표시 여부는 DOM 이 아니라 데이터 위에서 계산한다(M29 P1-1) */
    var visible = {};
    var baseVis = {};
    var visibleCount = 0;
    var visibleUnconfirmed = 0;
    var searchHitCount = 0; /* M31.1: 검색어에 맞는 곳 수(다른 필터와 무관) — 통계 result_count */
    var pickMap = null;
    if (picked && picked.ids) {
      pickMap = {};
      picked.ids.forEach(function (id) { pickMap[id] = true; });
    }
    for (var pi = 0; pi < places.length; pi++) {
      var place = places[pi];
      var show = true;
      if (industryActive && place.industry !== industry) show = false;
      if (show && !passesQuick(place)) show = false;
      if (show && bookmarkOnly && !isBookmarked(place.id)) show = false;
      if (show && selected.length) show = matches(place, byGroup, null);
      var searchHit = searchActive ? searchMatches(place, searchPlan) : false;
      if (show && searchActive && !searchHit) show = false;
      if (searchHit) searchHitCount += 1;
      if (show && visitActive) show = RH ? RH.isOpenState(statusFor(place).st) : true;
      if (show) {
        baseVis[place.id] = true;
        if (pickMap && !pickMap[place.id]) show = false;
      }
      if (show) {
        visible[place.id] = true;
        visibleCount += 1;
        if (place.confidence === 'low') visibleUnconfirmed += 1;
      }
    }

    /* M31.1: 익명 통계용 검색 결과 수 노출 — analytics.js 가 검색 이벤트 result_count 로 보낸다 */
    if (searchActive) {
      window.__riSearchQuery = query;
      window.__riSearchCount = searchHitCount;
    }

    /* 2) 조건 칩 건수·가능 여부 — M29(P1-5): 목록 필터와 '같은 조건'으로 센다(정보 부족 포함) */
    chipButtons.forEach(function (btn) {
      var id = btn.getAttribute('data-chip');
      var grp = btn.getAttribute('data-group');
      var isSel = selected.indexOf(id) !== -1;
      var count = 0;
      if (!isSel) {
        count = places.filter(function (p) {
          if (p.filters.indexOf(id) === -1) return false;
          if (industryActive && p.industry !== industry) return false;
          if (!passesQuick(p)) return false;
          if (bookmarkOnly && !isBookmarked(p.id)) return false;
          if (!matches(p, byGroup, grp)) return false;
          if (searchActive && !searchMatches(p, searchPlan)) return false;
          if (visitActive && !(RH && RH.isOpenState(statusFor(p).st))) return false;
          return true;
        }).length;
      }
      var countEl = btn.querySelector('.chip-count');
      if (!isSel && countEl) countEl.textContent = String(count);
      btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
      btn.disabled = !isSel && count === 0;
    });

    /* 2b) 업종 칩 건수·가능 여부 (다른 모든 조건과 AND) */
    industryButtons.forEach(function (btn) {
      var id = btn.getAttribute('data-industry');
      var isSel = id === industry;
      var count = places.filter(function (p) {
        if (id !== 'all' && p.industry !== id) return false;
        if (!passesQuick(p)) return false;
        if (!matches(p, byGroup, null)) return false;
        if (searchActive && !searchMatches(p, searchPlan)) return false;
        if (visitActive && !(RH && RH.isOpenState(statusFor(p).st))) return false;
        if (bookmarkOnly && !isBookmarked(p.id)) return false;
        return true;
      }).length;
      var countEl = btn.querySelector('.chip-count');
      if (countEl) countEl.textContent = String(count);
      btn.classList.toggle('is-active', isSel);
      btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
      btn.disabled = !isSel && count === 0;
      if (id !== 'all') btn.hidden = !isSel && count === 0;
    });

    /* 2c) 분야 칩 건수 (전체/맛집/카페) */
    categoryButtons.forEach(function (btn) {
      var id = btn.getAttribute('data-category');
      var isSel = id === category;
      var count = places.filter(function (p) {
        if (id !== 'all' && p.category !== id) return false;
        if (cityActive && p.city !== city) return false;
        if (industryActive && p.industry !== industry) return false;
        if (quickParking && p.filters.indexOf('parking_ok') === -1) return false;
        if (quickSolo && p.filters.indexOf('solo_ok') === -1) return false;
        if (cleanOnly && !p.clean) return false;
        if (excludeLow && p.confidence === 'low') return false;
        if (bookmarkOnly && !isBookmarked(p.id)) return false;
        if (!matches(p, byGroup, null)) return false;
        if (searchActive && !searchMatches(p, searchPlan)) return false;
        if (visitActive && !(RH && RH.isOpenState(statusFor(p).st))) return false;
        return true;
      }).length;
      var countEl = btn.querySelector('.chip-count');
      if (countEl) countEl.textContent = String(count);
      btn.classList.toggle('is-active', isSel);
      btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
      btn.disabled = !isSel && count === 0;
    });

    /* 2d) 도시 칩 건수 (전체/세종/서울) — 다른 모든 조건과 AND */
    cityButtons.forEach(function (btn) {
      var id = btn.getAttribute('data-city');
      var isSel = id === city;
      var count = places.filter(function (p) {
        if (id !== 'all' && p.city !== id) return false;
        if (categoryActive && p.category !== category) return false;
        if (industryActive && p.industry !== industry) return false;
        if (quickParking && p.filters.indexOf('parking_ok') === -1) return false;
        if (quickSolo && p.filters.indexOf('solo_ok') === -1) return false;
        if (cleanOnly && !p.clean) return false;
        if (excludeLow && p.confidence === 'low') return false;
        if (bookmarkOnly && !isBookmarked(p.id)) return false;
        if (!matches(p, byGroup, null)) return false;
        if (searchActive && !searchMatches(p, searchPlan)) return false;
        if (visitActive && !(RH && RH.isOpenState(statusFor(p).st))) return false;
        return true;
      }).length;
      var countEl = btn.querySelector('.chip-count');
      if (countEl) countEl.textContent = String(count);
      btn.classList.toggle('is-active', isSel);
      btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
      btn.disabled = !isSel && count === 0;
    });

    if (detailCountEl) {
      detailCountEl.textContent = String(selected.length);
      detailCountEl.hidden = selected.length === 0;
    }

    if (unconfirmedSection) {
      unconfirmedSection.hidden = excludeLow ? true : (anyPredicate ? visibleUnconfirmed === 0 : false);
    }
    if (lowCountEl) lowCountEl.textContent = String(visibleUnconfirmed);
    syncQuickButtons();

    /* 3) 목록: 보이는 장소를 순서대로 골라 첫 페이지만 렌더한다 */
    currentConfirmed = [];
    currentLow = [];
    for (var oi = 0; oi < places.length; oi++) {
      var op = places[oi];
      if (!visible[op.id]) continue;
      if (op.confidence === 'low') currentLow.push(op.id);
      else currentConfirmed.push(op.id);
    }
    if (nearActive && userPos) {
      currentConfirmed.sort(nearSort);
      currentLow.sort(nearSort);
    }
    renderLists();
    if (bookmarkApi && typeof bookmarkApi.sync === 'function') {
      try { bookmarkApi.sync(); } catch (e) { /* noop */ }
    }

    var viewFiltered = anyPredicate || !!picked;
    if (resultCount) {
      if (picked && !anyPredicate) {
        if (picked.mode === 'single') resultCount.textContent = '지도에서 고른 곳 ' + visibleCount + '곳';
        else if (picked.mode === 'cluster') resultCount.textContent = '겹친 위치 ' + visibleCount + '곳';
        else resultCount.textContent = '이 지역 ' + visibleCount + '곳';
      } else if (!anyPredicate) {
        resultCount.textContent = '전체 ' + totalAll + '곳';
      } else if (visitActive) {
        resultCount.textContent = cur.label + ' 영업 중 ' + visibleCount + '곳';
      } else if (searchPending) {
        resultCount.textContent = '검색어 확인 중…';
      } else {
        resultCount.textContent = '조건에 맞는 곳 ' + visibleCount + '곳';
      }
    }
    if (headerCount) headerCount.textContent = (viewFiltered ? visibleCount : totalAll) + '곳';
    if (emptyState) {
      var emptyMsg = '검색 조건에 맞는 곳이 없어요 — 검색어를 줄이거나 필터를 초기화해 보세요.';
      if (bookmarkOnly && bookmarkCount() === 0) {
        emptyMsg = '아직 찜한 곳이 없어요 — 카드의 하트를 눌러 저장해 보세요.';
      }
      if (emptyStateMsg) emptyStateMsg.textContent = emptyMsg;
      else emptyState.textContent = emptyMsg;
      emptyState.hidden = !((viewFiltered && !searchPending) && visibleCount === 0);
      if (!emptyState.hidden) renderEmptyActions();
      else if (emptyStateActions) emptyStateActions.innerHTML = '';
    }
    if (resetBtn) resetBtn.hidden = !anyPredicate;

    lastVisible = visible;
    baseVisible = baseVis;
    scheduleMapSync(visible);
    setPickBar();
    syncFilterToggleLabel();
    syncRegionChips();
    updateChipScrollers();
    if (fit) fitMapToVisible(visible);
  }

  chipButtons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (btn.disabled) return;
      var id = btn.getAttribute('data-chip');
      var idx = selected.indexOf(id);
      if (idx === -1) selected.push(id); else selected.splice(idx, 1);
      apply();
      writeToUrl();
    });
  });

  industryButtons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (btn.disabled) return;
      industry = btn.getAttribute('data-industry') || 'all';
      syncIndustryButtons();
      apply();
      writeToUrl();
    });
  });

  categoryButtons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (btn.disabled) return;
      category = btn.getAttribute('data-category') || 'all';
      syncCategoryButtons();
      apply();
      writeToUrl();
    });
  });

  cityButtons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (btn.disabled) return;
      city = btn.getAttribute('data-city') || 'all';
      syncCityButtons();
      apply();
      writeToUrl();
    });
  });

  if (quickParkingBtn) {
    quickParkingBtn.addEventListener('click', function () {
      quickParking = !quickParking;
      apply();
      writeToUrl();
    });
  }
  if (quickSoloBtn) {
    quickSoloBtn.addEventListener('click', function () {
      quickSolo = !quickSolo;
      apply();
      writeToUrl();
    });
  }
  if (quickLowBtn) {
    quickLowBtn.addEventListener('click', function () {
      excludeLow = !excludeLow;
      apply();
      writeToUrl();
    });
  }
  if (quickCleanBtn) {
    quickCleanBtn.addEventListener('click', function () {
      cleanOnly = !cleanOnly;
      /* M33: ?clean=1 활성 칩 — 누르면 해제(URL 의 clean=1 도 지운다) */
      apply();
      writeToUrl();
    });
  }

  if (savedFilterBtn) {
    savedFilterBtn.addEventListener('click', function () {
      if (savedFilterBtn.disabled) return;
      bookmarkOnly = !bookmarkOnly;
      syncBookmarkUi();
      apply();
      writeToUrl();
    });
  }

  if (detailToggle) {
    detailToggle.addEventListener('click', function () {
      setDetailOpen(detailFilters ? detailFilters.hidden : false);
    });
  }

  if (nearBtn) {
    nearBtn.addEventListener('click', toggleNearSort);
  }

  if (listMoreBtn) {
    listMoreBtn.addEventListener('click', function () {
      if (DATA_MODE === 'api') { apiFetchMore(); return; }
      confirmedShown += MORE_STEP;
      renderLists();
    });
  }
  if (lowMoreBtn) {
    lowMoreBtn.addEventListener('click', function () {
      if (DATA_MODE === 'api') { apiFetchMore(); return; }
      lowShown += MORE_STEP;
      renderLists();
    });
  }

  if (filterCollapseToggle) {
    filterCollapseToggle.addEventListener('click', function () {
      setFilterPanelOpen(!filterPanelOpen);
    });
  }
  if (pickBarClear) {
    pickBarClear.addEventListener('click', function () {
      clearPicked();
    });
  }
  if (areaPill) {
    areaPill.addEventListener('click', searchThisArea);
  }
  /* M32: 카드 업추비 ? 툴팁 — 탭 토글 · 바깥 클릭/Escape 닫기 · 카드 링크 이동 차단 */
  function govHelpFromEvent(ev) {
    var t = ev.target;
    while (t && t !== document) {
      if (t.classList && t.classList.contains('gov-help')) return t;
      t = t.parentNode;
    }
    return null;
  }
  document.addEventListener('click', function (ev) {
    var help = govHelpFromEvent(ev);
    if (help) {
      if (typeof ev.preventDefault === 'function') ev.preventDefault();
      if (typeof ev.stopPropagation === 'function') ev.stopPropagation();
      var wrap = help.parentNode;
      var wasPinned = !!(openGovTip && openGovTip.btn === help && openGovTip.pinned);
      closeGovTips();
      if (!wasPinned && wrap && wrap.classList) {
        openGovTip = { wrap: wrap, btn: help, pinned: true };
        wrap.classList.add('is-open');
        help.setAttribute('aria-expanded', 'true');
      }
      return;
    }
    closeGovTips();
  });
  document.addEventListener('keydown', function (ev) {
    if (ev && ev.key === 'Escape') closeGovTips();
  });
  /* M32: 지도 말풍선 닫기 버튼 */
  document.addEventListener('click', function (ev) {
    var t = ev.target;
    var closeBtn = null;
    while (t && t !== document) {
      if (t.getAttribute && t.getAttribute('data-pin-close') != null) { closeBtn = t; break; }
      t = t.parentNode;
    }
    if (!closeBtn) return;
    if (typeof ev.preventDefault === 'function') ev.preventDefault();
    if (picked) clearPicked();
    else { closeInfo(); setSelectedMarkerId(null); setActiveCard(null); }
  });

  /* M27: 상세로 떠나기 직전에 목록의 스크롤·선택·지도 위치를 스냅샷으로 남긴다 */
  document.addEventListener('click', function (ev) {
    var t = ev.target;
    while (t && t !== document) {
      if (t.tagName === 'A' && t.getAttribute) {
        var href = t.getAttribute('href') || '';
        if (href.indexOf('/matjip/place/') !== -1) saveListSnapshot();
        break;
      }
      t = t.parentNode;
    }
  }, true);

  document.addEventListener('realinfo:bookmarkchange', function () {
    refreshBookmarks();
    syncBookmarkUi();
    apply({ fit: false });
  });
  window.addEventListener('storage', function (ev) {
    if (ev.key === (bookmarkApi && bookmarkApi.key)) {
      refreshBookmarks();
      syncBookmarkUi();
      apply({ fit: false });
    }
  });
  window.addEventListener('pageshow', function (ev) {
    /* M27: 뒤로/앞으로 캐시 복귀 때 지도 뷰포트를 다시 맞추지 않는다 */
    if (!ev || !ev.persisted) return;
    refreshBookmarks();
    syncBookmarkUi();
    refreshStatusBadges();
  });

  function resetFilters() {
    selected = [];
    industry = 'all';
    category = 'all';
    city = 'all';
    quickParking = false;
    quickSolo = false;
    excludeLow = false;
    cleanOnly = false;
    bookmarkOnly = false;
    openNow = false;
    radiusM = null;
    query = '';
    if (searchInput) searchInput.value = '';
    if (searchClear) searchClear.hidden = true;
    if (searchInputM) searchInputM.value = '';
    if (searchClearM) searchClearM.hidden = true;
    visitMode = 'all';
    visitCustom = null;
    setDetailOpen(false);
    syncVisitButtons();
    syncIndustryButtons();
    syncCategoryButtons();
    syncCityButtons();
    syncQuickButtons();
    syncBookmarkUi();
    apply();
    writeToUrl();
  }

  if (resetBtn) {
    resetBtn.addEventListener('click', resetFilters);
  }

  /* M34: 지금 영업 중 토글 · 거리 반경 칩 · 0건 빈 상태 완화 CTA */
  if (quickOpenBtn) {
    quickOpenBtn.addEventListener('click', function () {
      openNow = !openNow;
      syncQuickButtons();
      apply();
      writeToUrl();
    });
  }
  radiusButtons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var raw = btn.getAttribute('data-radius') || '';
      radiusM = raw === '' ? null : Number(raw);
      syncQuickButtons();
      apply();
      writeToUrl();
    });
  });
  document.addEventListener('click', function (ev) {
    var t = ev.target;
    var btn = null;
    while (t && t !== document) {
      if (t.getAttribute && t.getAttribute('data-empty-act')) { btn = t; break; }
      t = t.parentNode;
    }
    if (!btn) return;
    var act = btn.getAttribute('data-empty-act');
    if (act === 'radius3000') {
      radiusM = 3000;
      syncQuickButtons();
      apply();
      writeToUrl();
    } else if (act === 'openoff') {
      openNow = false;
      syncQuickButtons();
      apply();
      writeToUrl();
    } else if (act === 'reset') {
      resetFilters();
    }
  });

  /* 검색창 */
  function syncSearchInputs(val) {
    if (searchInput && searchInput.value !== val) searchInput.value = val;
    if (searchInputM && searchInputM.value !== val) searchInputM.value = val;
    if (searchClear) searchClear.hidden = !val;
    if (searchClearM) searchClearM.hidden = !val;
  }
  if (searchInput) {
    searchInput.addEventListener('focus', function () {
      if (!searchIndexReady && hasFetch) ensureSearchIndex().then(onSearchIndexReady);
    });
    searchInput.addEventListener('input', function () {
      query = searchInput.value || '';
      syncSearchInputs(query);
      apply();
      scheduleUrlWrite();
      if (query && query.trim() && !searchIndexReady && hasFetch) {
        ensureSearchIndex().then(onSearchIndexReady);
      }
    });
    searchInput.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && query) {
        query = '';
        syncSearchInputs('');
        apply();
        writeToUrl();
      }
    });
  }
  if (searchClear) {
    searchClear.addEventListener('click', function () {
      query = '';
      syncSearchInputs('');
      if (searchInput) searchInput.focus();
      apply();
      writeToUrl();
    });
  }
  /* M30: 모바일 플로팅 검색 캡슐 입력 — 같은 query·apply·URL 동기화 */
  if (searchInputM) {
    searchInputM.addEventListener('focus', function () {
      if (!searchIndexReady && hasFetch) ensureSearchIndex().then(onSearchIndexReady);
    });
    searchInputM.addEventListener('input', function () {
      query = searchInputM.value || '';
      syncSearchInputs(query);
      apply();
      scheduleUrlWrite();
      if (query && query.trim() && !searchIndexReady && hasFetch) {
        ensureSearchIndex().then(onSearchIndexReady);
      }
    });
    searchInputM.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && query) {
        query = '';
        syncSearchInputs('');
        apply();
        writeToUrl();
      }
    });
  }
  if (searchClearM) {
    searchClearM.addEventListener('click', function () {
      query = '';
      syncSearchInputs('');
      if (searchInputM) searchInputM.focus();
      apply();
      writeToUrl();
    });
  }

  /* 방문 시각: 빠른 선택 칩 */
  visitChips.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var mode = btn.getAttribute('data-visit');
      if (mode === 'all') setVisit('all', null);
      else setVisit(mode, null);
    });
  });

  /* 방문 시각: 요일 + 시각 직접 선택 */
  function onCustomChange() {
    var d = visitDaySel ? visitDaySel.value : '';
    var t = visitTimeInp ? visitTimeInp.value : '';
    if (!d && !t) return;
    var now = RH ? RH.kstNow() : null;
    if (!d && now) {
      d = DAYS[now.weekday];
      if (visitDaySel) visitDaySel.value = d;
    }
    if (!t && now) {
      t = now.hhmm;
      if (visitTimeInp) visitTimeInp.value = t;
    }
    if (!d || !t || !hasOwn(DAY_IDX, d)) return;
    var tp = t.split(':');
    var th = parseInt(tp[0], 10), tm = parseInt(tp[1], 10);
    var minute = th * 60 + tm;
    if (!(minute >= 0 && minute < 1440)) return;
    setVisit('custom', {
      weekday: DAY_IDX[d], minute: minute, week: null, date: null,
      dayKo: DAY_KO[d], hhmm: pad2(th) + ':' + pad2(tm)
    });
  }
  if (visitDaySel) visitDaySel.addEventListener('change', onCustomChange);
  if (visitTimeInp) visitTimeInp.addEventListener('change', onCustomChange);

  /* M27: 현재 시각 기준 배지는 30초마다 새로 계산 — 배지 글자만 갱신(목록·마커·뷰포트는 그대로) */
  window.setInterval(function () {
    if (visitMode === 'all' || visitMode === 'now') refreshStatusBadges();
  }, 30000);

  /* 데스크톱 포인터: 카드 호버 → 지도 마커 말풍선·카드 강조 (M29: 동적 카드용 이벤트 위임) */
  function cardFromEvent(ev) {
    var t = ev.target;
    while (t && t !== document) {
      if (t.classList && t.classList.contains('card') && t.getAttribute) return t;
      t = t.parentNode;
    }
    return null;
  }
  if (window.matchMedia('(hover: hover) and (min-width: 1024px)').matches) {
    document.addEventListener('mouseover', function (ev) {
      var card = cardFromEvent(ev);
      if (!card) return;
      var id = card.getAttribute('data-place-id');
      if (!id) return;
      setActiveCard(id);
      if (openMarker(id)) hoverOpenedId = id;
    });
    document.addEventListener('mouseout', function (ev) {
      var card = cardFromEvent(ev);
      if (!card) return;
      var to = ev.relatedTarget;
      if (to && card.contains && card.contains(to)) return;
      setActiveCard(null);
      if (hoverOpenedId) {
        closeInfo();
        hoverOpenedId = null;
      }
    });
  }

  /* ================= M33 3단계: D1 API 모드 엔진 =================
     목록·칩 건수·지도 핀·검색을 D1 API 로 받는다.
       · GET /api/places (또는 /api/search) — 필터·정렬·offset 페이징(40)
       · GET /api/facets — 칩·분류·도시·업종 건수(정적 칩 숫자와 같은 규칙)
       · GET /api/map-pins?bbox=… — 화면 영역 핀(이동·확대 시 갱신), bounds_only=1 — 결과 전체 범위
     방문 시각(영업 중) 필터는 후보를 100개씩 모아 클라이언트에서 영업 상태를 계산한다(최대 10쪽). */

  var apiState = { seq: 0, total: 0, lowTotal: null, items: [], confirmIds: [], lowIds: [], loading: false, facets: null, hasMore: false };
  var pendingApiBounds = null;
  var pinsSeq = 0;

  function apiPlace(it) {
    var conf = it.confidence || {};
    var url = it.url || ('/matjip/place/' + it.id + '/');
    if (url.indexOf('http') === 0) {
      var k = url.indexOf('/real-info/');
      if (k !== -1) url = url.slice(k + '/real-info'.length);
    }
    var p = {
      id: it.id, city: it.city, name: it.name,
      confidence: conf.key || (typeof it.confidence === 'string' ? it.confidence : 'low'),
      reason: conf.reason || '',
      category: it.category, category_name: it.category_name,
      subcategory: it.subcategory || it.category_name || '',
      industry: it.industry, filters: it.filters || [],
      parking_summary: it.parking_summary, latest_post_date: it.latest_post_date,
      latest_post_label: it.latest_post_label, clean: !!it.clean, badges: it.badges || [],
      lat: it.lat, lng: it.lng, url: url, area_short: it.area_short,
      area_id: it.area_id, area_name: it.area_name,
      youtube: it.youtube || null, gov_spend: it.gov_spend || null, hours: it.hours || null
    };
    placeById[p.id] = p;
    return p;
  }

  function apiFetchJson(url) {
    return fetch(url, { credentials: 'omit', headers: { Accept: 'application/json' } }).then(function (res) {
      if (!res.ok) throw new Error('http_' + res.status);
      return res.json();
    });
  }

  function chipParamGroups() {
    var order = [];
    var map = {};
    selected.forEach(function (id) {
      var g = chipGroup[id] || 'etc';
      if (!map[g]) { map[g] = []; order.push(g); }
      map[g].push(id);
    });
    return order.map(function (g) { return { group: g, ids: map[g] }; });
  }

  function apiQueryParams() {
    var p = new URLSearchParams();
    if (PAGE_AREA) p.set('area', PAGE_AREA);
    if (PAGE_CAT) p.set('cat', PAGE_CAT);
    else if (category !== 'all') p.set('cat', category);
    if (city !== 'all' && cityIds.length) p.set('city', city);
    if (industry !== 'all') p.set('industry', industry);
    if (quickParking) p.set('parking_ok', '1');
    if (quickSolo) p.set('solo', '1');
    if (cleanOnly) p.set('clean', '1');
    if (excludeLow) p.set('nolow', '1');
    if (openNow) p.set('open_now', '1');
    var groups = chipParamGroups();
    groups.forEach(function (g) { p.set('chip_' + g.group, g.ids.join('|')); });
    if (CONDITION_FILTERS && CONDITION_FILTERS.length) p.set('chip_cond', CONDITION_FILTERS.join('|'));
    var idsFilter = null;
    if (picked && (picked.mode === 'single' || picked.mode === 'cluster') && picked.ids && picked.ids.length) {
      idsFilter = picked.ids.slice(0, 100);
    } else if (picked && picked.mode === 'bounds' && picked.bbox) {
      p.set('bbox', picked.bbox.join(','));
    }
    if (bookmarkOnly) {
      var bIds = Object.keys(bookmarkMap);
      if (idsFilter) {
        idsFilter = idsFilter.filter(function (id) { return !!bookmarkMap[id]; });
      } else {
        idsFilter = bIds.slice(0, 100);
      }
      if (!idsFilter.length) idsFilter = ['no-such-place-000'];
    }
    if (idsFilter) p.set('ids', idsFilter.join(','));
    var q = query.trim();
    if (q) p.set('q', q);
    if (nearActive && userPos) {
      p.set('sort', 'distance');
      p.set('lat', String(userPos.lat));
      p.set('lng', String(userPos.lng));
      if (radiusM) p.set('radius_m', String(radiusM));
    }
    return p;
  }

  function apiFetchPage(params, offset, limit) {
    var q = query.trim();
    var p = new URLSearchParams(params.toString());
    p.set('offset', String(offset));
    p.set('limit', String(limit));
    return apiFetchJson(API_BASE + (q ? '/api/search?' : '/api/places?') + p.toString());
  }

  function apiAnyPredicate() {
    return selected.length > 0 || !!query.trim() || visitMode !== 'all' || industry !== 'all' || bookmarkOnly ||
      category !== 'all' || city !== 'all' || quickParking || quickSolo || excludeLow || cleanOnly || openNow ||
      (nearActive && radiusM != null);
  }

  function apiConfirmTotal() {
    if (apiState.lowTotal != null) return Math.max(0, apiState.total - apiState.lowTotal);
    return Math.max(apiState.confirmIds.length, apiState.total - apiState.lowIds.length);
  }

  function apiLowTotal() {
    return apiState.lowTotal != null ? apiState.lowTotal : apiState.lowIds.length;
  }

  function renderApiLists() {
    openGovTip = null;
    renderInto(cardListEl, apiState.confirmIds, apiState.confirmIds.length, false);
    renderInto(lowCardListEl, apiState.lowIds, apiState.lowIds.length, true);
    updateMoreButton(listMoreWrap, listMoreBtn, apiConfirmTotal(), apiState.confirmIds.length, '');
    updateMoreButton(lowMoreWrap, lowMoreBtn, apiLowTotal(), apiState.lowIds.length, '');
  }

  function apiApplyFacets(f) {
    var chips = f.chips || {};
    chipButtons.forEach(function (btn) {
      var id = btn.getAttribute('data-chip');
      var isSel = selected.indexOf(id) !== -1;
      var count = Number(chips[id] || 0);
      var countEl = btn.querySelector('.chip-count');
      if (!isSel && countEl) countEl.textContent = String(count);
      btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
      btn.disabled = !isSel && count === 0;
    });
    var ind = f.industry || {};
    industryButtons.forEach(function (btn) {
      var id = btn.getAttribute('data-industry');
      var isSel = id === industry;
      var count = Number(ind[id] || 0);
      var countEl = btn.querySelector('.chip-count');
      if (countEl) countEl.textContent = String(count);
      btn.classList.toggle('is-active', isSel);
      btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
      btn.disabled = !isSel && count === 0;
      if (id !== 'all') btn.hidden = !isSel && count === 0;
    });
    var cat = f.category || {};
    categoryButtons.forEach(function (btn) {
      var id = btn.getAttribute('data-category');
      var isSel = id === category;
      var count = Number(cat[id] || 0);
      var countEl = btn.querySelector('.chip-count');
      if (countEl) countEl.textContent = String(count);
      btn.classList.toggle('is-active', isSel);
      btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
      btn.disabled = !isSel && count === 0;
    });
    var ct = f.city || {};
    cityButtons.forEach(function (btn) {
      var id = btn.getAttribute('data-city');
      var isSel = id === city;
      var count = Number(ct[id] || 0);
      var countEl = btn.querySelector('.chip-count');
      if (countEl) countEl.textContent = String(count);
      btn.classList.toggle('is-active', isSel);
      btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
      btn.disabled = !isSel && count === 0;
    });
    if (detailCountEl) {
      detailCountEl.textContent = String(selected.length);
      detailCountEl.hidden = selected.length === 0;
    }
    if (lowCountEl) lowCountEl.textContent = String(Number(f.low || 0));
    if (unconfirmedSection) {
      unconfirmedSection.hidden = excludeLow ? true : (apiAnyPredicate() ? Number(f.low || 0) === 0 : false);
    }
  }

  /* M34.2: 품질 보존형 캐시의 프론트 정밀 재계산
     · open_now 응답은 5분 버킷(__tm5) 캐시에서 온다 → 현재 시각(RealInfoHours.evalAt)으로 다시 검증해
       이미 마감된 곳을 결과에서 빼고 total 을 보정한다(마감 직전/방금 마감 배지도 정확해진다).
     · near 응답은 서버가 3자리 격자 좌표로 계산했다 → 브라우저의 정확한 원본 좌표(haversineM)로
       반경(radiusM)을 다시 걸러내고 거리순으로 정렬한다. 카드 거리 숫자도 placeDistance(원본 좌표)로 표시한다. */
  function refineApiItems(items) {
    var dropped = 0;
    if (openNow) {
      statusCache = {};
      var keep = [];
      for (var i = 0; i < items.length; i++) {
        var st = RH ? statusFor(items[i]).st : null;
        if (st && (st.state === 'open' || st.state === 'closing_soon')) keep.push(items[i]);
        else dropped += 1;
      }
      items = keep;
    }
    if (nearActive && userPos) {
      if (radiusM) {
        var keep2 = [];
        for (var j = 0; j < items.length; j++) {
          var d = placeDistance(items[j]);
          if (d == null || d <= radiusM + 0.5) keep2.push(items[j]);
          else dropped += 1;
        }
        items = keep2;
      }
      items.sort(function (a, b) {
        var da = placeDistance(a);
        var db = placeDistance(b);
        if (da == null && db == null) return 0;
        if (da == null) return 1;
        if (db == null) return -1;
        return da - db;
      });
    }
    return { items: items, dropped: dropped };
  }

  function apiApplyListResult(res, visitActive) {
    /* API 원본 항목 → 화면용 장소 객체로 정규화하면서 placeById 에 등록한다(카드 렌더·상태 배지가 이 맵을 쓴다) */
    if (cardListEl) cardListEl.classList.remove('is-refreshing');
    if (lowCardListEl) lowCardListEl.classList.remove('is-refreshing');
    var items = (res.items || []).map(apiPlace);
    var reportedTotal = Number(res.total != null ? res.total : items.length);
    var refined = refineApiItems(items);
    items = refined.items;
    reportedTotal = Math.max(0, reportedTotal - refined.dropped);
    apiState.items = items;
    apiState.total = reportedTotal;
    apiState.hasMore = !!(res.has_more || res.hasMore);
    var f = apiState.facets;
    apiState.lowTotal = (!visitActive && f && Number(f.total) === apiState.total) ? Number(f.low || 0) : null;
    apiState.confirmIds = [];
    apiState.lowIds = [];
    items.forEach(function (item) {
      if (item.confidence === 'low') apiState.lowIds.push(item.id);
      else apiState.confirmIds.push(item.id);
    });
    renderApiLists();
    if (bookmarkApi && typeof bookmarkApi.sync === 'function') {
      try { bookmarkApi.sync(); } catch (e) { /* noop */ }
    }
    var total = apiState.total;
    var anyPred = apiAnyPredicate();
    var viewFiltered = anyPred || !!picked;
    if (query.trim()) {
      window.__riSearchQuery = query;
      window.__riSearchCount = total;
    }
    if (resultCount) {
      var radTxt = radiusM ? radiusLabel(radiusM) : '';
      if (picked && !anyPred) {
        if (picked.mode === 'single') resultCount.textContent = '지도에서 고른 곳 ' + total + '곳';
        else if (picked.mode === 'cluster') resultCount.textContent = '겹친 위치 ' + total + '곳';
        else resultCount.textContent = '이 지역 ' + total + '곳';
      } else if (!anyPred) {
        resultCount.textContent = '전체 ' + total + '곳';
      } else if (openNow) {
        resultCount.textContent = (nearActive && radiusM ? '반경 ' + radTxt + ' · ' : '') + '지금 영업 중 ' + total + '곳';
      } else if (visitActive) {
        resultCount.textContent = currentContext().label + ' 영업 중 ' + total + '곳';
      } else if (nearActive && radiusM) {
        resultCount.textContent = '반경 ' + radTxt + ' · 조건에 맞는 곳 ' + total + '곳';
      } else {
        resultCount.textContent = '조건에 맞는 곳 ' + total + '곳';
      }
    }
    if (headerCount) headerCount.textContent = (viewFiltered ? total : totalAll) + '곳';
    if (emptyState) {
      var emptyMsg = '검색 조건에 맞는 곳이 없어요 — 검색어를 줄이거나 필터를 초기화해 보세요.';
      if (bookmarkOnly && bookmarkCount() === 0) emptyMsg = '아직 찜한 곳이 없어요 — 카드의 하트를 눌러 저장해 보세요.';
      if (emptyStateMsg) emptyStateMsg.textContent = emptyMsg;
      else emptyState.textContent = emptyMsg;
      var showEmpty = viewFiltered && total === 0;
      emptyState.hidden = !showEmpty;
      if (showEmpty) renderEmptyActions();
      else if (emptyStateActions) emptyStateActions.innerHTML = '';
    }
    if (resetBtn) resetBtn.hidden = !anyPred;
  }

  /* 방문 시각(영업 중) 필터: 후보를 100개씩 최대 10쪽 모아 클라이언트에서 영업 상태를 계산한다 */
  function apiCollectVisit(params, seq) {
    /* M34.2: 서버 limit 상한 40 — 40곳 × 25쪽 = 1,000곳까지 모아 클라이언트에서 영업 상태를 판정 */
    var pageSize = 40;
    var maxPages = 25;
    function step(offset, page, acc, lastDoc) {
      return apiFetchPage(params, offset, pageSize).then(function (doc) {
        if (seq !== apiState.seq) return null;
        var raw = doc.items || [];
        raw.forEach(function (it) {
          var p = apiPlace(it);
          if (RH && RH.isOpenState(statusFor(p).st)) acc.push(p);
        });
        var next = offset + raw.length;
        if (doc.has_more && raw.length && page + 1 < maxPages) return step(next, page + 1, acc, doc);
        return { items: acc, total: acc.length, hasMore: false };
      });
    }
    return step(0, 0, [], null);
  }

  function apiFetchMore() {
    if (apiState.loading || !apiState.hasMore) return;
    if (visitMode !== 'all') return;
    apiState.loading = true;
    var seq = apiState.seq;
    var params = apiQueryParams();
    var offset = apiState.items.length;
    apiFetchPage(params, offset, PAGE_SIZE).then(function (doc) {
      apiState.loading = false;
      if (seq !== apiState.seq) return;
      var more = (doc.items || []).map(apiPlace);
      var moreTotal = doc.total != null ? Number(doc.total) : apiState.total;
      var refinedMore = refineApiItems(more);
      more = refinedMore.items;
      more.forEach(function (p) {
        apiState.items.push(p);
        if (p.confidence === 'low') apiState.lowIds.push(p.id);
        else apiState.confirmIds.push(p.id);
      });
      apiState.hasMore = !!doc.has_more;
      if (doc.total != null) apiState.total = Math.max(0, moreTotal - refinedMore.dropped);
      renderApiLists();
      if (bookmarkApi && typeof bookmarkApi.sync === 'function') {
        try { bookmarkApi.sync(); } catch (e) { /* noop */ }
      }
    }, function () { apiState.loading = false; });
  }

  function apiApply(opts) {
    var fit = !(opts && opts.fit === false);
    var keepPick = !!(opts && opts.keepPick);
    if (!hasFetch) { if (resultCount) resultCount.textContent = '이 브라우저에서는 목록을 불러올 수 없어요.'; return; }
    if (fit && !keepPick) {
      picked = null;
      hideAreaPill();
    }
    var seq = ++apiState.seq;
    statusCache = {};
    var visitActive = visitMode !== 'all';
    var params = apiQueryParams();
    /* M34: 필터·정렬 전환 중 기존 카드를 지우지 않고 옅게(opacity .6) 보여 준다 */
    if (cardListEl) cardListEl.classList.add('is-refreshing');
    if (lowCardListEl) lowCardListEl.classList.add('is-refreshing');
    var listPromise = visitActive ? apiCollectVisit(params, seq) : apiFetchPage(params, 0, PAGE_SIZE);
    var facetsPromise = apiFetchJson(API_BASE + '/api/facets?' + params.toString()).catch(function () { return null; });
    var boundsPromise = null;
    if (fit) boundsPromise = apiFetchJson(API_BASE + '/api/map-pins?' + params.toString() + '&bounds_only=1').catch(function () { return null; });

    listPromise.then(function (res) {
      if (seq !== apiState.seq || !res) return;
      apiApplyListResult(res, visitActive);
      if (fit && boundsPromise) {
        boundsPromise.then(function (b) {
          if (seq !== apiState.seq) return;
          if (!b || !b.count || !b.bounds) { pendingApiBounds = null; hideAreaPill(); return; }
          pendingApiBounds = { bounds: b.bounds, count: b.count };
          if (mapApi && mapApi.map) applyApiBounds(pendingApiBounds);
        });
      }
    }).catch(function () {
      if (seq !== apiState.seq) return;
      if (cardListEl) cardListEl.classList.remove('is-refreshing');
      if (lowCardListEl) lowCardListEl.classList.remove('is-refreshing');
      if (resultCount) resultCount.textContent = '목록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.';
    });

    facetsPromise.then(function (f) {
      if (seq !== apiState.seq || !f) return;
      apiState.facets = f;
      apiApplyFacets(f);
      /* facets.total 이 목록 total 과 같으면 정보 부족 건수를 정확히 안다 */
      if (!visitActive && Number(f.total) === apiState.total) {
        apiState.lowTotal = Number(f.low || 0);
        renderApiLists();
      }
    });

    syncQuickButtons();
    setPickBar();
    syncFilterToggleLabel();
    syncRegionChips();
    updateChipScrollers();
  }

  function applyApiBounds(b) {
    if (!mapApi || !mapApi.map || !b || !b.bounds) return;
    try {
      if (b.count === 1) {
        mapApi.map.setCenter(new mapApi.LatLng(b.bounds[0], b.bounds[1]));
        mapApi.map.setLevel(4);
      } else if (b.count > 1) {
        var lb = new mapApi.LatLngBounds();
        lb.extend(new mapApi.LatLng(b.bounds[0], b.bounds[1]));
        lb.extend(new mapApi.LatLng(b.bounds[2], b.bounds[3]));
        mapApi.map.setBounds(lb, 40, 40, 40, 40);
      } else {
        hideAreaPill();
        return;
      }
    } catch (e) { return; }
    pendingFitIdle = true;
    if (fitIdleTimer) window.clearTimeout(fitIdleTimer);
    fitIdleTimer = window.setTimeout(function () { pendingFitIdle = false; }, 800);
    appliedBounds = readMapBounds();
    hideAreaPill();
  }

  function apiOnMapIdle() {
    if (!mapApi || !mapApi.map) return;
    var cur = readMapBounds();
    if (!cur) return;
    if (pendingFitIdle || !appliedBounds) {
      appliedBounds = cur;
      pendingFitIdle = false;
      if (fitIdleTimer) window.clearTimeout(fitIdleTimer);
      hideAreaPill();
      apiLoadPins(cur, false);
      return;
    }
    if (!boundsShifted(appliedBounds, cur)) {
      hideAreaPill();
      return;
    }
    apiLoadPins(cur, true);
  }

  function apiLoadPins(bounds, showPill) {
    if (!mapApi || !mapApi.map || !bounds) return;
    var seq = ++pinsSeq;
    var params = apiQueryParams();
    params.delete('bbox');
    if (picked && picked.mode === 'bounds' && picked.bbox) params.delete('bbox');
    params.set('bbox', [bounds.swLat, bounds.swLng, bounds.neLat, bounds.neLng].join(','));
    apiFetchJson(API_BASE + '/api/map-pins?' + params.toString()).then(function (doc) {
      if (seq !== pinsSeq) return;
      var pins = (doc && doc.pins) || [];
      apiSyncMarkers(pins);
      if (showPill) {
        if (areaCountEl) areaCountEl.textContent = String(pins.length);
        if (areaPill) areaPill.hidden = false;
      }
    }).catch(function () { /* noop */ });
  }

  function apiCreateMarker(pin) {
    var kakao = window.kakao;
    var id = pin[0], lat = pin[1], lng = pin[2], cat = pin[3], name = pin[4], areaId = pin[5], flags = pin[6];
    var kind = (flags & 32) ? 'low' : (cat === 'c' ? 'cafe' : 'restaurant');
    var place = {
      id: id, name: name, lat: lat, lng: lng, category: cat === 'c' ? 'cafe' : 'restaurant',
      category_name: '', subcategory: '', area_short: '', area_id: areaId,
      confidence: (flags & 32) ? 'low' : 'confirmed', filters: [], badges: [], url: '/matjip/place/' + id + '/'
    };
    var opts = { position: new kakao.maps.LatLng(lat, lng), title: name };
    if (mapApi.markerImages && mapApi.markerImages[kind]) opts.image = mapApi.markerImages[kind].normal;
    var marker = new kakao.maps.Marker(opts);
    marker.__realinfoId = id;
    kakao.maps.event.addListener(marker, 'click', function () { apiMarkerClick(id, place); });
    return { marker: marker, place: place, kind: kind, selected: false };
  }

  function apiMarkerClick(id, lightPlace) {
    markerClickAt = Date.now();
    selectPicked({ mode: 'single', id: id, ids: [id], label: '지도에서 고른 곳 · ' + lightPlace.name });
    showOverlay(lightPlace);
    mapApi.currentId = id;
    setSelectedMarkerId(id);
    apiFetchJson(API_BASE + '/api/places?ids=' + encodeURIComponent(id) + '&limit=1').then(function (doc) {
      var it = doc && doc.items && doc.items[0];
      if (!it) return;
      var full = apiPlace(it);
      if (mapApi && mapApi.markers[id]) mapApi.markers[id].place = full;
      if (!mapApi || mapApi.currentId !== id) return;
      showOverlay(full);
      ensureCardRendered(id);
    }).catch(function () { ensureCardRendered(id); });
  }

  function apiSyncMarkers(pins) {
    if (!mapApi || !mapApi.map) return;
    var wanted = {};
    pins.forEach(function (pin) { wanted[pin[0]] = pin; });
    Object.keys(mapApi.markers).forEach(function (id) {
      if (wanted[id]) return;
      var rec = mapApi.markers[id];
      try { rec.marker.setMap(null); } catch (e) { /* noop */ }
      if (mapApi.clusterer) { try { mapApi.clusterer.removeMarkers([rec.marker]); } catch (e) { /* noop */ } }
      delete mapApi.markers[id];
      if (mapApi.currentId === id) {
        try { if (mapApi.overlay) mapApi.overlay.setMap(null); } catch (e2) { /* noop */ }
        mapApi.currentId = null;
      }
    });
    var added = [];
    pins.forEach(function (pin) {
      if (mapApi.markers[pin[0]]) return;
      var rec = apiCreateMarker(pin);
      mapApi.markers[pin[0]] = rec;
      added.push(rec.marker);
    });
    if (mapApi.clusterer) {
      if (added.length) { try { mapApi.clusterer.addMarkers(added); } catch (e) { /* noop */ } }
    } else {
      added.forEach(function (m) { try { m.setMap(mapApi.map); } catch (e) { /* noop */ } });
    }
  }

  function apiBoot() {
    var hasSnapMap = !!(pendingSnap && pendingSnap.mapCenter && typeof pendingSnap.mapCenter.lat === 'number');
    initMap();
    apiApply({ fit: !hasSnapMap, keepPick: !!(pendingSnap && pendingSnap.picked), keepPage: true });
    if (pendingSnap) {
      if (pendingSnap.selectedId) setActiveCard(pendingSnap.selectedId);
      restoreScrollSoon(pendingSnap.scrollY, pendingSnap.railScrollTop);
    }
    updateChipScrollers();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(updateChipScrollers);
    if (wantNearFromUrl && !nearActive && navigator.geolocation) {
      wantNearFromUrl = false;
      requestNearPosition(true);
    }
  }

  /* static 롤백(인라인 목록 데이터가 없는 M33 빌드): 공개 JSON 을 내려받아 옛 엔진으로 동작 */
  function loadStaticCompat() {
    return fetch(base + '/data/places.public.json', { credentials: 'omit' }).then(function (r) { return r.json(); }).then(function (doc) {
      var list = (doc && doc.places) || [];
      var thresholds = (doc && doc.gov_spend_badge_thresholds) || {};
      places = list.map(function (it) {
        var conf = it.confidence || {};
        var url = it.url || ('/matjip/place/' + it.id + '/');
        if (url.indexOf('http') === 0) {
          var k = url.indexOf('/real-info/');
          if (k !== -1) url = url.slice(k + '/real-info'.length);
        }
        var fl = it.filters || [];
        var yt = it.youtube ? { video_count: it.youtube.video_count || 0, unique_channels: it.youtube.unique_channels || 0, sponsored_hint_count: it.youtube.sponsored_hint_count || 0 } : null;
        var th = Number(thresholds[it.area_id] || 2);
        var gs = it.gov_spend ? { count: it.gov_spend.count || 0, threshold: th, badge: (it.gov_spend.count || 0) >= th } : null;
        var restroom = String(((it.facts || {}).restroom || {}).value || '');
        var clean = restroom.indexOf('깔끔') !== -1 || restroom.indexOf('쾌적') !== -1;
        var badges = fl.indexOf('solo_ok') !== -1 ? ['solo'] : [];
        return {
          id: it.id, city: it.city, name: it.name, confidence: conf.key || 'low', reason: conf.reason || '',
          category: it.category, category_name: it.category_name, subcategory: it.subcategory || it.category_name,
          industry: it.industry, filters: fl, parking_summary: it.parking_summary,
          latest_post_date: it.latest_post_date, latest_post_label: it.latest_post_label,
          clean: clean, badges: badges, lat: it.lat, lng: it.lng, url: url, area_short: it.area_short,
          youtube: yt, gov_spend: gs, hours: null
        };
      });
      placeById = {};
      defaultOrder = {};
      places.forEach(function (pp, idx) { placeById[pp.id] = pp; defaultOrder[pp.id] = idx; });
      totalAll = places.length;
    });
  }

  /* ---------------- 부트스트랩 ---------------- */

  function bootFinish() {
    var hasSnapMap = !!(pendingSnap && pendingSnap.mapCenter && typeof pendingSnap.mapCenter.lat === 'number' && typeof pendingSnap.mapCenter.lng === 'number');
    if (pendingSnap) {
      if (typeof pendingSnap.confirmedShown === 'number' && pendingSnap.confirmedShown > PAGE_SIZE) confirmedShown = pendingSnap.confirmedShown;
      if (typeof pendingSnap.lowShown === 'number' && pendingSnap.lowShown > PAGE_SIZE) lowShown = pendingSnap.lowShown;
    }
    apply({ fit: !hasSnapMap, keepPick: !!(pendingSnap && pendingSnap.picked), keepPage: true });
    if (pendingSnap) {
      if (pendingSnap.selectedId) setActiveCard(pendingSnap.selectedId);
      restoreScrollSoon(pendingSnap.scrollY, pendingSnap.railScrollTop);
    }
    updateChipScrollers();
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(updateChipScrollers);
    }
    /* M23: 지도는 항상 화면에 보인다(PC 우측 고정 / 모바일 상단 컴팩트) — 목록 렌더 뒤 바로 초기화 */
    initMap();
    if (wantNearFromUrl && !nearActive && navigator.geolocation) {
      wantNearFromUrl = false;
      requestNearPosition(true);
    }
    if (hasFetch && !searchIndexReady) {
      window.setTimeout(function () { ensureSearchIndex().then(onSearchIndexReady); }, 2500);
    }
  }

  refreshBookmarks();
  readFromUrl();
  pendingSnap = readListSnapshot();
  if (pendingSnap && pendingSnap.picked && pendingSnap.picked.mode && (pendingSnap.picked.ids || pendingSnap.picked.bbox)) {
    picked = {
      mode: pendingSnap.picked.mode,
      id: pendingSnap.picked.id || null,
      ids: pendingSnap.picked.ids || [],
      bbox: pendingSnap.picked.bbox || null,
      label: pendingSnap.picked.label || ''
    };
  }
  syncBookmarkUi();
  syncCategoryButtons();
  syncCityButtons();
  syncNearButton();
  setDetailOpen(selected.length > 0);
  syncSheetSteps();

  var needSearchNow = !!(query && query.trim());
  if (DATA_MODE === 'api') {
    apiBoot();
  } else if (!hasFetch) {
    hoursReady = true;
    searchIndexReady = true;
    bootFinish();
  } else if (!places.length) {
    loadStaticCompat().then(function () {
      var chain0 = loadHours();
      if (needSearchNow) chain0 = chain0.then(function () { return ensureSearchIndex(); });
      return chain0;
    }).then(bootFinish, bootFinish);
  } else {
    var bootChain = loadHours();
    if (needSearchNow) bootChain = bootChain.then(function () { return ensureSearchIndex(); });
    bootChain.then(bootFinish, bootFinish);
  }
})();
