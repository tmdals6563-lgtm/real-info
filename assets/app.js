(function () {
  'use strict';

  var dataEl = document.getElementById('place-data');
  if (!dataEl) return;
  var places = [];
  try {
    places = JSON.parse(dataEl.textContent || '[]');
  } catch (e) {
    return;
  }
  var base = dataEl.getAttribute('data-base') || '';
  var RH = window.RealInfoHours || null;

  var chipButtons = Array.prototype.slice.call(document.querySelectorAll('.chip[data-chip]'));
  var cards = Array.prototype.slice.call(document.querySelectorAll('.card[data-place-id]'));
  var resetBtn = document.getElementById('filter-reset');
  var resultCount = document.getElementById('result-count');
  var headerCount = document.getElementById('header-count');
  var emptyState = document.getElementById('empty-state');
  var unconfirmedSection = document.getElementById('unconfirmed-section');
  var totalAll = places.length;

  var searchInput = document.getElementById('search-input');
  var searchClear = document.getElementById('search-clear');
  var visitChips = Array.prototype.slice.call(document.querySelectorAll('.vchip[data-visit]'));
  var visitDaySel = document.getElementById('visit-day');
  var visitTimeInp = document.getElementById('visit-time');

  var industryButtons = Array.prototype.slice.call(document.querySelectorAll('.ichip[data-industry]'));
  var industryIds = [];
  industryButtons.forEach(function (b) { industryIds.push(b.getAttribute('data-industry')); });
  var industry = 'all';

  var nearBtn = document.getElementById('near-sort');
  var nearFeedback = document.getElementById('near-feedback');
  var toastEl = document.getElementById('toast');
  var toastTimer = null;
  var nearActive = false;
  var nearLoading = false;
  var userPos = null;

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
  var lowCountEl = document.getElementById('low-count');

  var mapPanel = document.getElementById('map-panel');
  var mapEl = document.getElementById('places-map');
  var mapFallback = document.getElementById('map-fallback');
  var mapNote = document.getElementById('map-note');
  var mapLoading = document.getElementById('places-map-loading');
  var mapSizeToggle = document.getElementById('map-size-toggle');
  var mapFoldToggle = document.getElementById('map-fold-toggle');
  var mapExpanded = false;
  var mapFolded = false;
  var distanceEls = {};
  Array.prototype.forEach.call(document.querySelectorAll('[data-distance-for]'), function (el) {
    distanceEls[el.getAttribute('data-distance-for')] = el;
  });

  var cardById = {};
  var defaultOrder = {};
  var cardLists = Array.prototype.slice.call(document.querySelectorAll('.card-list'));
  cards.forEach(function (card, idx) {
    var cid = card.getAttribute('data-place-id');
    cardById[cid] = card;
    defaultOrder[cid] = idx;
  });

  var statusSlots = {};
  Array.prototype.forEach.call(document.querySelectorAll('[data-status-for]'), function (el) {
    statusSlots[el.getAttribute('data-status-for')] = el;
  });

  var chipGroup = {};
  chipButtons.forEach(function (btn) {
    chipGroup[btn.getAttribute('data-chip')] = btn.getAttribute('data-group');
  });

  var placeById = {};
  places.forEach(function (p) { placeById[p.id] = p; });

  var selected = [];
  var query = '';
  var category = 'all'; /* all | restaurant | cafe */
  var city = 'all'; /* all | sejong | seoul */
  var quickParking = false;
  var quickSolo = false;
  var excludeLow = false;
  var visitMode = 'all'; /* all | now | +1h | +2h | +3h | custom */
  var visitCustom = null; /* {weekday, minute, week:null, date:null, dayKo, hhmm} */
  var placeStatus = {};
  var lastVisible = null;
  var mapApi = null;
  var hoverOpenedId = null;
  var urlTimer = null;

  var DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  var DAY_KO = { mon: '월', tue: '화', wed: '수', thu: '목', fri: '금', sat: '토', sun: '일' };
  var DAY_IDX = { mon: 0, tue: 1, wed: 2, thu: 3, fri: 4, sat: 5, sun: 6 };

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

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
          return Object.prototype.hasOwnProperty.call(chipGroup, id);
        });
      }
      var ind = params.get('industry');
      if (ind && industryIds.indexOf(ind) !== -1) industry = ind;
      var q = params.get('q');
      if (q && searchInput) {
        query = q;
        searchInput.value = q;
        if (searchClear) searchClear.hidden = false;
      }
      var cat = params.get('category');
      if (cat === 'restaurant' || cat === 'cafe') category = cat;
      var ct = params.get('city');
      if (ct && ct !== 'all' && cityIds.indexOf(ct) !== -1) city = ct;
      /* M25: 빠른 조건(parking·solo·nolow)과 찜만 보기(saved)도 URL에서 복원한다 */
      if (params.get('parking') === '1') quickParking = true;
      if (params.get('solo') === '1') quickSolo = true;
      if (params.get('nolow') === '1') excludeLow = true;
      if (params.get('saved') === '1') bookmarkOnly = true;
      var v = params.get('visit');
      if (v) {
        if (v === 'now' || v === '+1h' || v === '+2h' || v === '+3h') {
          visitMode = v;
        } else if (v.indexOf(',') !== -1) {
          var parts = v.split(',');
          var d = parts[0], t = parts[1] || '';
          if (Object.prototype.hasOwnProperty.call(DAY_IDX, d) && /^\d{1,2}:\d{2}$/.test(t)) {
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
  var FILTER_KEYS = ['f', 'industry', 'q', 'visit', 'category', 'city', 'parking', 'solo', 'nolow', 'saved'];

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
    if (bookmarkOnly) p.set('saved', '1');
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
      if (bookmarkOnly) url.searchParams.set('saved', '1');
      else url.searchParams.delete('saved');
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
        url.searchParams.set(key, value);
      });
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

  function syncDistanceBadges() {
    Object.keys(distanceEls).forEach(function (id) {
      var el = distanceEls[id];
      var p = placeById[id];
      var d = nearActive ? placeDistance(p) : null;
      if (d == null) {
        el.hidden = true;
        el.textContent = '';
      } else {
        el.hidden = false;
        el.textContent = formatDistance(d);
      }
    });
  }

  function orderCardsNear() {
    cardLists.forEach(function (list) {
      var listCards = Array.prototype.slice.call(list.querySelectorAll('.card[data-place-id]'));
      listCards.sort(function (a, b) {
        var pa = placeById[a.getAttribute('data-place-id')];
        var pb = placeById[b.getAttribute('data-place-id')];
        var da = placeDistance(pa);
        var db = placeDistance(pb);
        if (da == null && db == null) return defaultOrder[a.getAttribute('data-place-id')] - defaultOrder[b.getAttribute('data-place-id')];
        if (da == null) return 1;
        if (db == null) return -1;
        if (da !== db) return da - db;
        return defaultOrder[a.getAttribute('data-place-id')] - defaultOrder[b.getAttribute('data-place-id')];
      });
      listCards.forEach(function (card) { list.appendChild(card); });
    });
  }

  function restoreDefaultOrder() {
    cardLists.forEach(function (list) {
      var listCards = Array.prototype.slice.call(list.querySelectorAll('.card[data-place-id]'));
      listCards.sort(function (a, b) {
        return defaultOrder[a.getAttribute('data-place-id')] - defaultOrder[b.getAttribute('data-place-id')];
      });
      var needsReorder = listCards.length !== list.children.length;
      if (!needsReorder) {
        for (var i = 0; i < listCards.length; i++) {
          if (list.children[i] !== listCards[i]) { needsReorder = true; break; }
        }
      }
      if (needsReorder) listCards.forEach(function (card) { list.appendChild(card); });
    });
  }

  function syncNearButton() {
    if (!nearBtn) return;
    nearBtn.classList.toggle('is-active', nearActive);
    nearBtn.setAttribute('aria-pressed', nearActive ? 'true' : 'false');
    nearBtn.disabled = nearLoading;
    var label = nearBtn.querySelector('span');
    if (label) label.textContent = nearLoading ? '위치 확인 중' : '가까운 순';
  }

  function nearErrorText(err) {
    var code = err && err.code;
    if (code === 1) return '위치 권한이 필요해요. 브라우저에서 위치를 허용한 뒤 다시 눌러 주세요.';
    if (code === 2) return '현재 위치를 확인할 수 없어요. 잠시 후 다시 시도해 주세요.';
    if (code === 3) return '위치 확인 시간이 오래 걸려요. 다시 시도해 주세요.';
    return '위치를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.';
  }

  function toggleNearSort() {
    if (nearLoading) return;
    if (nearActive) {
      nearActive = false;
      userPos = null;
      if (nearFeedback) nearFeedback.hidden = true;
      syncNearButton();
      apply();
      return;
    }
    if (!navigator.geolocation || typeof navigator.geolocation.getCurrentPosition !== 'function') {
      showToast('이 브라우저에서는 위치 기능을 사용할 수 없어요.');
      return;
    }
    nearLoading = true;
    syncNearButton();
    navigator.geolocation.getCurrentPosition(
      function (pos) {
        nearLoading = false;
        nearActive = true;
        userPos = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        if (nearFeedback) {
          nearFeedback.textContent = '현재 위치 기준 가까운 순으로 정렬했어요.';
          nearFeedback.hidden = false;
        }
        syncNearButton();
        apply();
      },
      function (err) {
        nearLoading = false;
        syncNearButton();
        showToast(nearErrorText(err));
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 }
    );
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
      if (!Object.prototype.hasOwnProperty.call(byGroup, g)) continue;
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

  function infoHtml(p) {
    var parking = p.parking_summary
      ? '<p class="iw-parking">주차: ' + esc(p.parking_summary) + '</p>'
      : '';
    var media = [];
    if (p.youtube) {
      var ytChannels = (p.youtube.unique_channels != null) ? p.youtube.unique_channels : p.youtube.video_count;
      media.push('유튜브 ' + ytChannels + '채널');
    }
    if (p.gov_spend) media.push('업추비 ' + p.gov_spend.count + '건');
    var mediaLine = media.length
      ? '<p class="iw-media">' + esc(media.join(' · ')) + '</p>'
      : '';
    var tags = (p.tags && p.tags.length)
      ? '<p class="iw-tags">' + p.tags.map(esc).join(' · ') + '</p>'
      : '';
    var slot = statusSlots[p.id];
    var status = slot && slot.textContent
      ? '<p class="iw-status" data-status="' + esc(slot.getAttribute('data-status') || '') + '">' + esc(slot.textContent) + '</p>'
      : '';
    return '<div class="iw">' +
      '<p class="iw-title">' + esc(p.name) + '</p>' +
      status +
      parking +
      mediaLine +
      tags +
      '<p class="iw-link"><a href="' + esc(base + p.url) + '">주차·혼밥 정보 보기 →</a></p>' +
      '</div>';
  }

  function setActiveCard(id) {
    cards.forEach(function (c) {
      c.classList.toggle('is-active', !!id && c.getAttribute('data-place-id') === id);
    });
  }

  function openMarker(id) {
    if (!mapApi || !mapApi.map) return false;
    var rec = mapApi.markers[id];
    /* M25: 클러스터 마커가 개별 마커를 가리는 동안에는 열지 않는다(필터로 보이는 곳만) */
    if (!rec || (lastVisible && !lastVisible[id])) return false;
    mapApi.infoWindow.setContent(infoHtml(rec.place));
    mapApi.infoWindow.open(mapApi.map, rec.marker);
    mapApi.currentId = id;
    return true;
  }

  function closeInfo() {
    if (mapApi && mapApi.infoWindow) mapApi.infoWindow.close();
    if (mapApi) mapApi.currentId = null;
  }

  /* ---------------- 카카오맵 ---------------- */

  function hideMapLoading() {
    if (mapLoading) mapLoading.hidden = true;
  }

  function useMapFallback() {
    hideMapLoading();
    if (mapEl) mapEl.hidden = true;
    if (mapFallback) mapFallback.hidden = false;
    if (mapNote) mapNote.hidden = true;
    if (mapPanel) mapPanel.classList.add('is-fallback');
  }

  /* ---------------- M25: 숫자 마커(1) + 겹치면 합산하는 클러스터 마커 (kakao.maps.MarkerClusterer) ---------------- */

  /* 개별 마커: 원형 숫자 배지 '1' (단일 매장). 흰 글자 #FFFFFF vs #0F766E = 5.47:1 */
  function singleMarkerImageUrl() {
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 30 30">' +
      '<circle cx="15" cy="15" r="12.5" fill="#0F766E" stroke="#FFFFFF" stroke-width="2"/>' +
      '<text x="15" y="19.6" text-anchor="middle" font-family="Pretendard, Arial, sans-serif" ' +
      'font-size="13" font-weight="700" fill="#FFFFFF">1</text></svg>';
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
    if (!kakao || !kakao.maps || !mapEl || !geoPlaces.length) {
      useMapFallback();
      return;
    }
    var first = geoPlaces[0];
    var map = new kakao.maps.Map(mapEl, {
      center: new kakao.maps.LatLng(first.lat, first.lng),
      level: 4
    });
    var infoWindow = new kakao.maps.InfoWindow({ removable: true, disableAutoPan: false });
    var markers = {};
    var singleImage = null;
    try {
      if (kakao.maps.MarkerImage && kakao.maps.Size) {
        singleImage = new kakao.maps.MarkerImage(
          singleMarkerImageUrl(),
          new kakao.maps.Size(30, 30),
          { offset: new kakao.maps.Point(15, 15), alt: '가게 위치' }
        );
      }
    } catch (e) { singleImage = null; }

    geoPlaces.forEach(function (p) {
      var markerOpts = {
        position: new kakao.maps.LatLng(p.lat, p.lng),
        title: p.name
      };
      if (singleImage) markerOpts.image = singleImage;
      var marker = new kakao.maps.Marker(markerOpts);
      markers[p.id] = { marker: marker, place: p };
      kakao.maps.event.addListener(marker, 'click', function () {
        infoWindow.setContent(infoHtml(p));
        infoWindow.open(map, marker);
        mapApi.currentId = p.id;
        setActiveCard(p.id);
        var card = cardById[p.id];
        if (card && !card.hidden && window.matchMedia('(min-width: 1024px)').matches) {
          card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
      });
    });
    kakao.maps.event.addListener(map, 'click', function () {
      infoWindow.close();
      mapApi.currentId = null;
      setActiveCard(null);
    });

    hideMapLoading();
    mapEl.hidden = false;
    if (mapFallback) mapFallback.hidden = true;
    if (mapPanel) mapPanel.classList.remove('is-fallback');
    if (mapNote) mapNote.hidden = false;

    /* MarkerClusterer 를 못 불러오면 null — syncMap 이 기존 개별 마커로 폴백한다 */
    var clusterer = createClusterer(kakao, map);
    mapApi = {
      map: map,
      markers: markers,
      infoWindow: infoWindow,
      currentId: null,
      clusterer: clusterer,
      LatLng: kakao.maps.LatLng,
      LatLngBounds: kakao.maps.LatLngBounds
    };

    if (lastVisible) syncMap(lastVisible);
  }

  function syncMap(visible) {
    if (!mapApi || !mapApi.map) return;
    var map = mapApi.map;
    var info = mapApi.infoWindow;
    var bounds = new mapApi.LatLngBounds();
    var shown = 0;
    var only = null;
    var noGeoVisible = 0;
    var shownMarkers = [];

    Object.keys(mapApi.markers).forEach(function (id) {
      var rec = mapApi.markers[id];
      if (visible[id]) {
        shownMarkers.push(rec.marker);
        bounds.extend(rec.marker.getPosition());
        shown += 1;
        only = rec.place;
      }
    });
    places.forEach(function (p) {
      if (visible[p.id] && !hasGeo(p)) noGeoVisible += 1;
    });

    if (mapApi.currentId && !visible[mapApi.currentId]) {
      info.close();
      mapApi.currentId = null;
    }

    if (mapApi.clusterer) {
      /* M25: 필터된 마커만 다시 넣는다 — clear() → addMarkers() 순서라 숨긴 곳이 합계에 섞이지 않는다 */
      try { mapApi.clusterer.clear(); } catch (e) { /* noop */ }
      if (shownMarkers.length) {
        try { mapApi.clusterer.addMarkers(shownMarkers); } catch (e) { /* noop */ }
      }
    } else {
      /* MarkerClusterer 없는 환경(오프라인·구버전 SDK): 개별 마커로 폴백 */
      Object.keys(mapApi.markers).forEach(function (id) {
        var rec = mapApi.markers[id];
        if (visible[id]) rec.marker.setMap(map);
        else rec.marker.setMap(null);
      });
    }

    if (shown === 1 && only) {
      map.setCenter(new mapApi.LatLng(only.lat, only.lng));
      map.setLevel(4);
    } else if (shown > 1) {
      map.setBounds(bounds, 40, 40, 40, 40);
    }

    if (mapNote) {
      var text = '지도에 ' + shown + '곳 표시';
      if (noGeoVisible > 0) text += ' · 좌표 미확인 ' + noGeoVisible + '곳은 목록에만';
      mapNote.textContent = text;
    }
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

  function relayoutMap() {
    if (!mapApi || !mapApi.map) return;
    var run = function () {
      if (!mapApi || !mapApi.map) return;
      try {
        if (typeof mapApi.map.relayout === 'function') mapApi.map.relayout();
        if (lastVisible) syncMap(lastVisible);
      } catch (e) { /* noop */ }
    };
    run();
    /* 크기·접기 상태 전환 직후 레이아웃이 반영된 뒤 한 번 더 맞춘다 */
    if (typeof window.requestAnimationFrame === 'function') window.requestAnimationFrame(run);
  }

  /* ---------------- M23: 모바일 지도 접기·크게 / PC 좌목록·우지도 고정 ---------------- */

  function syncMapControls() {
    if (mapPanel) {
      mapPanel.classList.toggle('is-expanded', mapExpanded);
      mapPanel.classList.toggle('is-folded', mapFolded);
    }
    if (mapSizeToggle) {
      mapSizeToggle.setAttribute('aria-pressed', mapExpanded ? 'true' : 'false');
      mapSizeToggle.setAttribute('aria-label', mapExpanded ? '지도 작게 보기' : '지도 크게 보기');
      mapSizeToggle.textContent = mapExpanded ? '축소' : '크게';
    }
    if (mapFoldToggle) {
      mapFoldToggle.setAttribute('aria-expanded', mapFolded ? 'false' : 'true');
      mapFoldToggle.setAttribute('aria-label', mapFolded ? '지도 펼치기' : '지도 접기');
      mapFoldToggle.textContent = mapFolded ? '지도 보기' : '접기';
    }
  }

  function setMapExpanded(expanded) {
    if (mapFolded && expanded) return;
    mapExpanded = !!expanded;
    syncMapControls();
    relayoutMap();
  }

  function setMapFolded(folded) {
    mapFolded = !!folded;
    syncMapControls();
    if (!mapFolded) {
      /* 접힘 해제: 지도 영역이 다시 생기므로 relayout + 보이는 마커에 맞춰 재정렬 */
      relayoutMap();
      if (mapPanel) {
        try { mapPanel.scrollIntoView({ block: 'nearest' }); } catch (e) { /* noop */ }
      }
    }
  }

  if (mapSizeToggle) {
    mapSizeToggle.addEventListener('click', function () {
      setMapExpanded(!mapExpanded);
    });
  }
  if (mapFoldToggle) {
    mapFoldToggle.addEventListener('click', function () {
      setMapFolded(!mapFolded);
    });
  }

  /* 창 크기·방향 변경 시 지도 크기 재계산 */
  var mapResizeTimer = null;
  window.addEventListener('resize', function () {
    if (mapResizeTimer) window.clearTimeout(mapResizeTimer);
    mapResizeTimer = window.setTimeout(function () {
      if (!mapFolded) relayoutMap();
    }, 150);
  });
  window.addEventListener('orientationchange', function () {
    window.setTimeout(function () {
      if (!mapFolded) relayoutMap();
    }, 250);
  });

  /* ---------------- 스마트 검색 (불용어·조사·동의어·동네 축약·AND 토큰) ---------------- */

  var searchConfigEl = document.getElementById('search-config');
  var searchStop = {};
  var searchParticles = [];
  var searchAreasFull = {};
  var searchAreaAbbr = {};
  var searchAlias = {};
  var searchPhrases = [];

  function compactSearch(s) {
    return String(s == null ? '' : s).toLowerCase().replace(/\s+/g, '');
  }

  function addUnique(list, value) {
    if (value && list.indexOf(value) === -1) list.push(value);
  }

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  (function initSearchConfig() {
    var cfg = null;
    if (searchConfigEl) {
      try { cfg = JSON.parse(searchConfigEl.textContent || '{}'); } catch (e) { cfg = null; }
    }
    if (!cfg || typeof cfg !== 'object') cfg = {};
    (cfg.stopwords || []).forEach(function (w) {
      var c = compactSearch(w);
      if (c) searchStop[c] = true;
    });
    (cfg.particles || []).forEach(function (p) {
      addUnique(searchParticles, compactSearch(p));
    });
    searchParticles.sort(function (a, b) { return b.length - a.length; });
    (cfg.concepts || []).forEach(function (concept) {
      var targets = [];
      (concept.targets || []).forEach(function (t) { addUnique(targets, compactSearch(t)); });
      var entry = { id: concept.id || '', targets: targets };
      (concept.aliases || []).forEach(function (a) {
        var raw = String(a == null ? '' : a).trim().toLowerCase().replace(/\s+/g, ' ');
        var c = compactSearch(raw);
        if (!c) return;
        if (!Object.prototype.hasOwnProperty.call(searchAlias, c)) searchAlias[c] = entry;
        if (raw.indexOf(' ') !== -1) {
          searchPhrases.push({ phrase: raw, compact: c });
        }
      });
    });
    searchPhrases.sort(function (a, b) { return b.phrase.length - a.phrase.length; });
    /* 동네 축약(나성동↔나성, 도담동↔도담) — 장소 데이터의 area_short에서 만든다 */
    places.forEach(function (p) {
      var short = compactSearch(p.area_short || '');
      if (!short) return;
      searchAreasFull[short] = true;
      if (short.length >= 2 && short.charAt(short.length - 1) === '동') {
        searchAreaAbbr[short.slice(0, -1)] = short;
      }
    });
  })();

  function isSearchVocab(token) {
    return !!(hasOwn(searchStop, token) || hasOwn(searchAreasFull, token) ||
      hasOwn(searchAreaAbbr, token) || hasOwn(searchAlias, token));
  }

  function searchTermsFor(token) {
    if (hasOwn(searchStop, token)) return null;
    if (hasOwn(searchAlias, token)) {
      return searchAlias[token].targets.slice();
    }
    if (hasOwn(searchAreasFull, token)) return [token];
    if (hasOwn(searchAreaAbbr, token)) {
      return [token, searchAreaAbbr[token]];
    }
    return null;
  }

  function searchTokenForms(token) {
    var forms = [token];
    for (var i = 0; i < searchParticles.length; i++) {
      var p = searchParticles[i];
      if (!p) continue;
      if (token.length > p.length + 1 && token.slice(-p.length) === p) {
        addUnique(forms, token.slice(0, -p.length));
      }
    }
    return forms;
  }

  function segmentSearchToken(token, depth) {
    if (!token) return null;
    if (isSearchVocab(token)) return [token];
    if (depth >= 4) return null;
    for (var i = token.length - 1; i >= 1; i--) {
      var left = token.slice(0, i);
      if (!isSearchVocab(left)) continue;
      var rest = segmentSearchToken(token.slice(i), depth + 1);
      if (rest) return [left].concat(rest);
    }
    return null;
  }

  /* 토큰 하나 → 그룹 배열. 토큰은 '모든 그룹'을 만족해야 하고(AND),
     그룹은 '아무 단어'나 검색 인덱스에 들어 있으면 통과(OR).
     불용어만 남은 토큰은 null(무시). */
  function buildSearchTokenPlan(rawToken) {
    var token = compactSearch(rawToken);
    if (!token) return null;
    var forms = searchTokenForms(token);
    var i;
    for (i = 0; i < forms.length; i++) {
      if (hasOwn(searchStop, forms[i])) return null;
    }
    for (i = 0; i < forms.length; i++) {
      if (isSearchVocab(forms[i])) {
        var terms = searchTermsFor(forms[i]);
        return terms && terms.length ? [terms] : null;
      }
    }
    for (i = 0; i < forms.length; i++) {
      var seg = segmentSearchToken(forms[i], 0);
      if (seg) {
        var groups = [];
        for (var s = 0; s < seg.length; s++) {
          var g = searchTermsFor(seg[s]);
          if (g && g.length) groups.push(g);
        }
        return groups.length ? groups : null;
      }
    }
    return [forms];
  }

  function buildSearchPlan(rawQuery) {
    var text = String(rawQuery == null ? '' : rawQuery).toLowerCase().replace(/\s+/g, ' ').trim();
    for (var i = 0; i < searchPhrases.length; i++) {
      if (text.indexOf(searchPhrases[i].phrase) !== -1) {
        text = text.split(searchPhrases[i].phrase).join(searchPhrases[i].compact);
      }
    }
    var rawTokens = text.split(/[\s,]+/);
    var tokens = [];
    for (var j = 0; j < rawTokens.length; j++) {
      var t = rawTokens[j].replace(/^[\.~!?()\[\]"'\u00b7\u2026]+|[\.~!?()\[\]"'\u00b7\u2026]+$/g, '');
      if (!t) continue;
      var plan = buildSearchTokenPlan(t);
      if (plan) tokens.push(plan);
    }
    return { active: tokens.length > 0, tokens: tokens };
  }

  var searchCompactCache = {};
  function compactPlaceSearch(place) {
    var key = place.id;
    if (!hasOwn(searchCompactCache, key)) {
      searchCompactCache[key] = compactSearch(place.search || '');
    }
    return searchCompactCache[key];
  }

  function searchMatches(place, plan) {
    if (!plan || !plan.active) return true;
    var hay = compactPlaceSearch(place);
    for (var i = 0; i < plan.tokens.length; i++) {
      var groups = plan.tokens[i];
      for (var g = 0; g < groups.length; g++) {
        var terms = groups[g];
        var ok = false;
        for (var k = 0; k < terms.length; k++) {
          if (terms[k] && hay.indexOf(terms[k]) !== -1) { ok = true; break; }
        }
        if (!ok) return false;
      }
    }
    return true;
  }

  /* ---------------- 필터 · 검색 · 방문 시각 ---------------- */

  function apply() {
    var byGroup = groupSelections();
    var searchPlan = buildSearchPlan(query);
    var searchActive = searchPlan.active;
    var visitActive = visitMode !== 'all';
    var cur = currentContext();
    var industryActive = industry !== 'all';
    var categoryActive = category !== 'all';
    var cityActive = city !== 'all';
    var anyPredicate = selected.length > 0 || searchActive || visitActive || industryActive || bookmarkOnly ||
      categoryActive || cityActive || quickParking || quickSolo || excludeLow;

    function passesQuick(p) {
      if (cityActive && p.city !== city) return false;
      if (categoryActive && p.category !== category) return false;
      if (quickParking && p.filters.indexOf('parking_ok') === -1) return false;
      if (quickSolo && p.filters.indexOf('solo_ok') === -1) return false;
      if (excludeLow && p.confidence === 'low') return false;
      return true;
    }

    /* 1) 모든 장소의 상태 배지 갱신 (선택 시각 또는 지금 기준) */
    places.forEach(function (p) {
      var slot = statusSlots[p.id];
      var st = { state: 'unknown' };
      if (RH && cur.ctx) st = RH.evalAt(p.hours, cur.ctx);
      var label = RH ? RH.labelFor(st, cur.ctx || {}, cur.prefix) : '시간 확인';
      placeStatus[p.id] = st;
      if (slot) {
        slot.textContent = label;
        slot.setAttribute('data-status', st.state);
      }
    });

    /* 2) 카드 표시/숨김 */
    var visible = {};
    var visibleCount = 0;
    var visibleUnconfirmed = 0;
    cards.forEach(function (card) {
      var place = placeById[card.getAttribute('data-place-id')];
      if (!place) return;
      var isLow = card.getAttribute('data-confidence') === 'low';
      var show = true;
      if (industryActive && place.industry !== industry) show = false;
      if (show && !passesQuick(place)) show = false;
      if (show && bookmarkOnly && !isBookmarked(place.id)) show = false;
      if (show && selected.length) show = matches(place, byGroup, null);
      if (show && searchActive) show = searchMatches(place, searchPlan);
      if (show && visitActive) show = RH ? RH.isOpenState(placeStatus[place.id]) : true;
      if (show) {
        visible[place.id] = true;
        visibleCount += 1;
        if (isLow) visibleUnconfirmed += 1;
      }
      card.hidden = !show;
    });

    /* 3) 조건 칩 건수·가능 여부 (검색·방문 시각과 동시 적용) */
    chipButtons.forEach(function (btn) {
      var id = btn.getAttribute('data-chip');
      var grp = btn.getAttribute('data-group');
      var isSel = selected.indexOf(id) !== -1;
      var count = 0;
      if (!isSel) {
        count = places.filter(function (p) {
          if (!p.confirmed || p.filters.indexOf(id) === -1) return false;
          if (cityActive && p.city !== city) return false;
          if (industryActive && p.industry !== industry) return false;
          if (!passesQuick(p)) return false;
          if (bookmarkOnly && !isBookmarked(p.id)) return false;
          if (!matches(p, byGroup, grp)) return false;
          if (searchActive && !searchMatches(p, searchPlan)) return false;
          if (visitActive && !(RH && RH.isOpenState(placeStatus[p.id]))) return false;
          return true;
        }).length;
      }
      var countEl = btn.querySelector('.chip-count');
      if (!isSel && countEl) countEl.textContent = String(count);
      btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
      btn.disabled = !isSel && count === 0;
    });

    /* 3b) 업종 칩 건수·가능 여부 (다른 모든 조건과 AND) */
    industryButtons.forEach(function (btn) {
      var id = btn.getAttribute('data-industry');
      var isSel = id === industry;
      var count = places.filter(function (p) {
        if (id !== 'all' && p.industry !== id) return false;
        if (!passesQuick(p)) return false;
        if (!matches(p, byGroup, null)) return false;
        if (searchActive && !searchMatches(p, searchPlan)) return false;
        if (visitActive && !(RH && RH.isOpenState(placeStatus[p.id]))) return false;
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

    /* 3c) 분야 칩 건수 (전체/맛집/카페) */
    categoryButtons.forEach(function (btn) {
      var id = btn.getAttribute('data-category');
      var isSel = id === category;
      var count = places.filter(function (p) {
        if (id !== 'all' && p.category !== id) return false;
        if (cityActive && p.city !== city) return false;
        if (industryActive && p.industry !== industry) return false;
        if (quickParking && p.filters.indexOf('parking_ok') === -1) return false;
        if (quickSolo && p.filters.indexOf('solo_ok') === -1) return false;
        if (excludeLow && p.confidence === 'low') return false;
        if (bookmarkOnly && !isBookmarked(p.id)) return false;
        if (!matches(p, byGroup, null)) return false;
        if (searchActive && !searchMatches(p, searchPlan)) return false;
        if (visitActive && !(RH && RH.isOpenState(placeStatus[p.id]))) return false;
        return true;
      }).length;
      var countEl = btn.querySelector('.chip-count');
      if (countEl) countEl.textContent = String(count);
      btn.classList.toggle('is-active', isSel);
      btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
      btn.disabled = !isSel && count === 0;
    });

    /* 3d) 도시 칩 건수 (전체/세종/서울) — 다른 모든 조건과 AND */
    cityButtons.forEach(function (btn) {
      var id = btn.getAttribute('data-city');
      var isSel = id === city;
      var count = places.filter(function (p) {
        if (id !== 'all' && p.city !== id) return false;
        if (categoryActive && p.category !== category) return false;
        if (industryActive && p.industry !== industry) return false;
        if (quickParking && p.filters.indexOf('parking_ok') === -1) return false;
        if (quickSolo && p.filters.indexOf('solo_ok') === -1) return false;
        if (excludeLow && p.confidence === 'low') return false;
        if (bookmarkOnly && !isBookmarked(p.id)) return false;
        if (!matches(p, byGroup, null)) return false;
        if (searchActive && !searchMatches(p, searchPlan)) return false;
        if (visitActive && !(RH && RH.isOpenState(placeStatus[p.id]))) return false;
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

    if (resultCount) {
      if (!anyPredicate) {
        resultCount.textContent = '전체 ' + totalAll + '곳';
      } else if (visitActive) {
        resultCount.textContent = cur.label + ' 영업 중 ' + visibleCount + '곳';
      } else {
        resultCount.textContent = '조건에 맞는 곳 ' + visibleCount + '곳';
      }
    }
    if (headerCount) headerCount.textContent = (anyPredicate ? visibleCount : totalAll) + '곳';
    if (emptyState) {
      var emptyMsg = '검색 조건에 맞는 곳이 없어요 — 검색어를 줄이거나 필터를 초기화해 보세요.';
      if (bookmarkOnly && bookmarkCount() === 0) {
        emptyMsg = '아직 찜한 곳이 없어요 — 카드의 하트를 눌러 저장해 보세요.';
      }
      emptyState.textContent = emptyMsg;
      emptyState.hidden = !(anyPredicate && visibleCount === 0);
    }
    if (resetBtn) resetBtn.hidden = !anyPredicate;

    syncDistanceBadges();
    if (nearActive && userPos) orderCardsNear();
    else if (Object.keys(defaultOrder).length) restoreDefaultOrder();

    lastVisible = visible;
    syncMap(visible);
    syncRegionChips();
    updateChipScrollers();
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

  document.addEventListener('realinfo:bookmarkchange', function () {
    refreshBookmarks();
    syncBookmarkUi();
    apply();
  });
  window.addEventListener('storage', function (ev) {
    if (ev.key === (bookmarkApi && bookmarkApi.key)) {
      refreshBookmarks();
      syncBookmarkUi();
      apply();
    }
  });
  window.addEventListener('pageshow', function () {
    refreshBookmarks();
    syncBookmarkUi();
    apply();
  });

  if (resetBtn) {
    resetBtn.addEventListener('click', function () {
      selected = [];
      industry = 'all';
      category = 'all';
      city = 'all';
      quickParking = false;
      quickSolo = false;
      excludeLow = false;
      bookmarkOnly = false;
      query = '';
      if (searchInput) searchInput.value = '';
      if (searchClear) searchClear.hidden = true;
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
    });
  }

  /* 검색창 */
  if (searchInput) {
    searchInput.addEventListener('input', function () {
      query = searchInput.value || '';
      if (searchClear) searchClear.hidden = !query;
      apply();
      scheduleUrlWrite();
    });
    searchInput.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && query) {
        query = '';
        searchInput.value = '';
        if (searchClear) searchClear.hidden = true;
        apply();
        writeToUrl();
      }
    });
  }
  if (searchClear) {
    searchClear.addEventListener('click', function () {
      query = '';
      if (searchInput) {
        searchInput.value = '';
        searchInput.focus();
      }
      searchClear.hidden = true;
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
    if (!d || !t || !Object.prototype.hasOwnProperty.call(DAY_IDX, d)) return;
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

  /* 현재 시각 기준 배지는 30초마다 새로 계산 */
  window.setInterval(function () {
    if (visitMode === 'all' || visitMode === 'now') apply();
  }, 30000);

  /* 데스크톱 포인터: 카드 호버 → 지도 마커 말풍선·카드 강조 */
  if (window.matchMedia('(hover: hover) and (min-width: 1024px)').matches) {
    cards.forEach(function (card) {
      var id = card.getAttribute('data-place-id');
      card.addEventListener('mouseenter', function () {
        if (card.hidden) return;
        setActiveCard(id);
        if (openMarker(id)) hoverOpenedId = id;
      });
      card.addEventListener('mouseleave', function () {
        setActiveCard(null);
        if (hoverOpenedId === id) {
          closeInfo();
          hoverOpenedId = null;
        }
      });
    });
  }

  refreshBookmarks();
  readFromUrl();
  syncBookmarkUi();
  syncCategoryButtons();
  syncCityButtons();
  setDetailOpen(selected.length > 0);
  syncMapControls();
  apply();
  updateChipScrollers();
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(updateChipScrollers);
  }
  /* M23: 지도는 항상 화면에 보인다(PC 우측 고정 / 모바일 상단 컴팩트) — 목록 렌더 뒤 바로 초기화 */
  initMap();
})();
