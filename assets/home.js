/* real-info · 홈 가게명 즉시 검색 (M16 · M25 · M29 · M33.1 자동완성 · 지역 선택)
   - M33 3단계: api 모드에서는 D1 /api/search 로 검색한다(임베드 목록 없음).
   - M33.1: 입력 중 180ms 디바운스로 자동완성 드롭다운(매장명 + 동네·업종 추천)을 띄우고
     ↑/↓/Enter/Esc·바깥 클릭을 지원한다(모바일 항목 터치 44px 이상).
   - M33.1: 검색창 바로 아래 '지역·주소 선택'에서 동네를 고르면 고른 동네가 함께 적용된다
     (자동완성 /api/search?area=… · 목록 이동 /matjip/area/<id>/?q=…).
   - static 롤백(assets/data-mode.js 한 줄)이면 data/places.public.json + data/search-index.json 으로 동작한다.
   - 모든 텍스트는 textContent 로만 렌더링한다. */
(function () {
  'use strict';

  var DATA_HOME_MODE = (window.REAL_INFO_DATA_MODE === 'static') ? 'static' : 'api';
  var input = document.getElementById('home-search-input');
  if (!input) return;
  var dataEl = document.getElementById('home-search-data');
  var homeCfgEl = document.getElementById('home-config');
  var homeCfg = {};
  try { homeCfg = JSON.parse((homeCfgEl && homeCfgEl.textContent) || '{}') || {}; } catch (e) { homeCfg = {}; }
  var API_BASE = String(homeCfg.api_base || '').replace(/\/+$/, '');
  var places = [];
  if (dataEl) {
    try { places = JSON.parse(dataEl.textContent || '[]') || []; } catch (e) { return; }
  }
  if (!Array.isArray(places)) return;

  var base = (dataEl && dataEl.getAttribute('data-base')) || homeCfg.base || '/real-info';
  var resultsEl = document.getElementById('home-search-results');
  var panelEl = document.getElementById('home-search-panel');
  var emptyEl = document.getElementById('home-search-empty');
  var countEl = document.getElementById('home-search-count');
  var clearBtn = document.getElementById('home-search-clear');
  var moreEl = document.getElementById('home-search-more');
  if (!resultsEl || !emptyEl) return;

  var MAX_RESULTS = 8;
  var DEFAULT_PLACEHOLDER = input.getAttribute('placeholder') || '상호·동네·메뉴 검색';
  var cfgEl = document.getElementById('search-config');
  var cfgData = {};
  try { if (cfgEl) cfgData = JSON.parse(cfgEl.textContent || '{}') || {}; } catch (e) { cfgData = {}; }
  var Searcher = (window.RealInfoSearch && typeof window.RealInfoSearch.create === 'function')
    ? window.RealInfoSearch.create(cfgData, places)
    : null;
  var hasFetch = (typeof window.fetch === 'function');
  var indexById = null;
  var indexLoading = false;
  var compactCache = {};

  /* ---- M33.1: 선택한 지역(동네) ---- */
  var selectedArea = null; /* { id, name, city } */

  function norm(s) {
    return String(s == null ? '' : s).toLowerCase().replace(/\s+/g, '');
  }

  function compact(s) {
    if (Searcher) return Searcher.compact(s);
    return norm(s);
  }

  function clearChildren(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
  }

  /* M16/M25 호환: search-core 가 없을 때의 이름·동네·도시명 부분일치 */
  function matchesPlace(p, nq) {
    if (!p) return false;
    var fields = [p.name, p.area_name, p.area_short, p.city_name];
    for (var i = 0; i < fields.length; i++) {
      if (norm(fields[i]).indexOf(nq) !== -1) return true;
    }
    return false;
  }

  function haystack(p) {
    if (indexById && Object.prototype.hasOwnProperty.call(indexById, p.id)) return indexById[p.id];
    var key = p.id || ('k:' + p.name);
    if (!Object.prototype.hasOwnProperty.call(compactCache, key)) {
      compactCache[key] = compact([p.name, p.area_name, p.area_short, p.city_name, p.category_name].join(' '));
    }
    return compactCache[key];
  }

  function findMatches(q) {
    if (Searcher) {
      var plan = Searcher.buildPlan(q);
      if (!plan.active) return places.slice();
      return places.filter(function (p) {
        return Searcher.matchesCompacted(haystack(p), plan);
      });
    }
    var nq = norm(q);
    return places.filter(function (p) { return matchesPlace(p, nq); });
  }

  function ensureIndex(onReady) {
    if (indexById || indexLoading || !hasFetch || !Searcher) return;
    indexLoading = true;
    fetch(base + '/data/search-index.json', { cache: 'force-cache' })
      .then(function (res) { return res.json(); })
      .then(function (doc) {
        var ids = (doc && doc.ids) || [];
        var texts = (doc && doc.texts) || [];
        var map = {};
        for (var i = 0; i < ids.length; i++) map[ids[i]] = compact(texts[i] || '');
        indexById = map;
        compactCache = {};
        indexLoading = false;
        if (onReady) onReady();
      })
      .catch(function () { indexLoading = false; });
  }

  function placeHref(p) {
    var u = p.url || ('/matjip/place/' + p.id + '/');
    if (String(u).indexOf('http') === 0) return u;
    return base + u;
  }

  function areaHref(areaId) {
    return base + '/matjip/area/' + areaId + '/';
  }

  /* 목록 검색 링크 — 지역을 고른 상태면 그 동네 페이지에서 검색한다 */
  function listHref(q) {
    if (selectedArea) {
      return selectedArea.href + '?q=' + encodeURIComponent(q);
    }
    return base + '/matjip/?q=' + encodeURIComponent(q);
  }

  /* ---- M33.1: 자동완성 드롭다운 상태 ---- */
  var lastMatches = [];
  var lastDoc = null; /* 마지막 /api/search 응답(재열기용) */
  var optionAnchors = []; /* 현재 드롭다운의 클릭 가능한 항목 <a> */
  var activeIndex = -1;
  var dropdownOpen = false;
  var apiSeq = 0;
  var apiTimer = null;

  function setExpanded(open) {
    dropdownOpen = !!open;
    if (input.setAttribute) input.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (panelEl) panelEl.hidden = !open;
  }

  function closeDropdown() {
    setExpanded(false);
    activeIndex = -1;
    highlightActive();
  }

  function highlightActive() {
    for (var i = 0; i < optionAnchors.length; i++) {
      var li = optionAnchors[i].parentNode;
      var on = i === activeIndex;
      if (li && li.classList) li.classList.toggle('is-active', on);
      if (optionAnchors[i].setAttribute) optionAnchors[i].setAttribute('aria-selected', on ? 'true' : 'false');
    }
  }

  function collectOptions() {
    optionAnchors = [];
    if (!resultsEl.querySelectorAll) return;
    var list = resultsEl.querySelectorAll('a.home-search-item');
    for (var i = 0; i < list.length; i++) optionAnchors.push(list[i]);
  }

  function moveActive(delta) {
    if (!optionAnchors.length) return;
    var n = optionAnchors.length;
    activeIndex = (activeIndex + delta) % n;
    if (activeIndex < 0) activeIndex = n - 1;
    highlightActive();
    var el = optionAnchors[activeIndex];
    if (el && el.scrollIntoView) {
      try { el.scrollIntoView({ block: 'nearest' }); } catch (e) { /* noop */ }
    }
  }

  function buildRow(tag, name, meta, href) {
    var li = document.createElement('li');
    li.className = 'home-ac-item' + (tag ? ' home-ac-sug' : '');
    li.setAttribute('role', 'option');
    li.setAttribute('aria-selected', 'false');
    var a = document.createElement('a');
    a.className = 'home-search-item';
    a.href = href;
    if (tag) {
      var tagSpan = document.createElement('span');
      tagSpan.className = 'home-ac-sug-tag';
      tagSpan.textContent = tag;
      a.appendChild(tagSpan);
    }
    var nameEl = document.createElement('span');
    nameEl.className = 'home-search-name';
    nameEl.textContent = name || '';
    var metaEl = document.createElement('span');
    metaEl.className = 'home-search-meta';
    metaEl.textContent = meta || '';
    a.appendChild(nameEl);
    a.appendChild(metaEl);
    li.appendChild(a);
    return li;
  }

  function resetHomeSearchUI() {
    clearChildren(resultsEl);
    resultsEl.hidden = true;
    emptyEl.hidden = true;
    if (countEl) { countEl.textContent = ''; countEl.hidden = true; }
    if (clearBtn) clearBtn.hidden = true;
    if (moreEl) { moreEl.hidden = true; moreEl.textContent = ''; }
    lastMatches = [];
    optionAnchors = [];
    activeIndex = -1;
    closeDropdown();
  }

  /* ---- M33.1: API 자동완성 렌더 ---- */
  function renderApiDoc(doc, q) {
    var items = (doc && doc.items) || [];
    var total = Number(doc && doc.total != null ? doc.total : items.length);
    var sug = (doc && doc.suggestions) || {};
    lastMatches = items.map(function (it) {
      return { id: it.id, name: it.name, category_name: it.category_name, area_short: it.area_short, url: it.url };
    });
    window.__riHomeSearchCount = total;
    clearChildren(resultsEl);
    optionAnchors = [];
    activeIndex = -1;

    if (clearBtn) clearBtn.hidden = false;
    if (countEl) {
      countEl.textContent = '검색 결과 ' + total + '곳' + (selectedArea ? ' · ' + selectedArea.name : '');
      countEl.hidden = false;
    }

    if (!total) {
      resultsEl.hidden = true;
      if (moreEl) { moreEl.hidden = true; moreEl.textContent = ''; }
      emptyEl.hidden = false;
      setExpanded(true);
      return;
    }
    emptyEl.hidden = true;

    items.forEach(function (it) {
      var meta = (it.category_name || '') + (it.area_short ? ' · ' + it.area_short : '');
      resultsEl.appendChild(buildRow('', it.name || '', meta, placeHref(it)));
    });
    /* 동네 추천(검색어가 동네 이름과 겹칠 때) */
    var areas = (sug.areas || []).slice(0, 3);
    areas.forEach(function (a) {
      if (!a || !a.area_id) return;
      resultsEl.appendChild(buildRow('지역', a.area_name || a.area_short || '', (a.place_count || 0) + '곳', areaHref(a.area_id)));
    });
    /* 업종 추천 */
    var subs = (sug.subcategories || []).slice(0, 3);
    subs.forEach(function (s) {
      if (!s || !s.name) return;
      resultsEl.appendChild(buildRow('업종', s.name, (s.count || 0) + '곳', listHref(s.name)));
    });

    resultsEl.hidden = false;
    collectOptions();
    if (moreEl) {
      if (total > items.length) {
        moreEl.textContent = '목록에서 ' + total + '곳 보기 →' + (selectedArea ? '' : '');
        moreEl.href = listHref(q);
        moreEl.hidden = false;
      } else {
        moreEl.hidden = true;
      }
    }
    setExpanded(true);
  }

  function runApiSearch(q) {
    if (!q) return;
    var seq = ++apiSeq;
    var url = API_BASE + '/api/search?q=' + encodeURIComponent(q) + '&limit=' + MAX_RESULTS;
    if (selectedArea) url += '&area=' + encodeURIComponent(selectedArea.id);
    fetch(url, { credentials: 'omit' })
      .then(function (res) { return res.json(); })
      .then(function (doc) {
        if (seq !== apiSeq) return;
        if ((input.value || '').trim() !== q) return;
        lastDoc = doc;
        lastDoc.__q = q;
        renderApiDoc(doc, q);
      })
      .catch(function () {
        if (seq !== apiSeq) return;
        resultsEl.hidden = true;
        if (moreEl) moreEl.hidden = true;
        emptyEl.hidden = false;
        setExpanded(true);
      });
  }

  function renderApi() {
    var q = (input.value || '').trim();
    if (!q) {
      resetHomeSearchUI();
      window.__riHomeSearchQuery = '';
      window.__riHomeSearchCount = -1;
      if (apiTimer) window.clearTimeout(apiTimer);
      apiSeq++;
      return;
    }
    if (clearBtn) clearBtn.hidden = false;
    window.__riHomeSearchQuery = q;
    window.__riHomeSearchCount = -1;
    /* 디바운스 180ms — 입력 중에는 이전 결과를 닫고 기다린다 */
    if (apiTimer) window.clearTimeout(apiTimer);
    apiTimer = window.setTimeout(function () { runApiSearch(q); }, 180);
  }

  /* ---- static 롤백 검색(기존 방식) ---- */
  function renderStatic() {
    var q = (input.value || '').trim();
    clearChildren(resultsEl);
    optionAnchors = [];
    activeIndex = -1;
    lastMatches = [];
    if (moreEl) { moreEl.hidden = true; moreEl.textContent = ''; }
    if (!q) {
      resultsEl.hidden = true;
      emptyEl.hidden = true;
      if (countEl) { countEl.textContent = ''; countEl.hidden = true; }
      if (clearBtn) clearBtn.hidden = true;
      window.__riHomeSearchQuery = '';
      window.__riHomeSearchCount = -1;
      closeDropdown();
      return;
    }
    if (clearBtn) clearBtn.hidden = false;
    var matches = findMatches(q);
    if (selectedArea) {
      matches = matches.filter(function (p) { return p.area_id === selectedArea.id; });
    }
    lastMatches = matches;
    window.__riHomeSearchQuery = q;
    window.__riHomeSearchCount = matches.length;
    if (!matches.length) {
      resultsEl.hidden = true;
      emptyEl.hidden = false;
      if (countEl) { countEl.textContent = ''; countEl.hidden = true; }
      setExpanded(true);
      return;
    }
    emptyEl.hidden = true;
    if (countEl) {
      countEl.textContent = '검색 결과 ' + matches.length + '곳' + (selectedArea ? ' · ' + selectedArea.name : '');
      countEl.hidden = false;
    }
    var shown = matches.slice(0, MAX_RESULTS);
    shown.forEach(function (p) {
      var meta = (p.category_name || '') + (p.area_short ? ' · ' + p.area_short : '');
      resultsEl.appendChild(buildRow('', p.name || '', meta, placeHref(p)));
    });
    resultsEl.hidden = false;
    collectOptions();
    if (moreEl && matches.length > MAX_RESULTS) {
      moreEl.textContent = '목록에서 ' + matches.length + '곳 보기 →';
      moreEl.href = listHref(q);
      moreEl.hidden = false;
    }
    setExpanded(true);
  }

  function render() {
    if (DATA_HOME_MODE === 'api') { renderApi(); return; }
    renderStatic();
  }

  function refreshAfterIndex() {
    render();
  }

  function goOnEnter() {
    var q = (input.value || '').trim();
    if (!q) return;
    if (DATA_HOME_MODE === 'api' && window.__riHomeSearchCount === -1) { runApiSearch(q); return; }
    if (lastMatches.length === 1 && (DATA_HOME_MODE !== 'api' || window.__riHomeSearchCount === 1)) {
      window.location.href = placeHref(lastMatches[0]);
      return;
    }
    window.location.href = listHref(q);
  }

  /* ---- M33.1: 지역·주소 선택 ---- */
  var areaChips = [];
  try { areaChips = Array.prototype.slice.call(document.querySelectorAll('[data-home-area]')); } catch (e) { areaChips = []; }
  var pickEl = document.getElementById('home-region-pick');
  var pickNameEl = document.getElementById('home-region-pick-name');
  var pickGoEl = document.getElementById('home-region-go');
  var pickClearEl = document.getElementById('home-region-clear');

  function syncAreaUI() {
    for (var i = 0; i < areaChips.length; i++) {
      var on = !!selectedArea && areaChips[i].getAttribute('data-home-area') === selectedArea.id;
      if (areaChips[i].classList) areaChips[i].classList.toggle('is-selected', on);
      if (on) areaChips[i].setAttribute('aria-current', 'true');
      else areaChips[i].removeAttribute('aria-current');
    }
    if (selectedArea) {
      if (pickNameEl) pickNameEl.textContent = selectedArea.name;
      if (pickGoEl) pickGoEl.href = selectedArea.href;
      if (pickEl) pickEl.hidden = false;
      input.placeholder = selectedArea.name + '에서 상호·메뉴 검색';
    } else {
      if (pickEl) pickEl.hidden = true;
      input.placeholder = DEFAULT_PLACEHOLDER;
    }
  }

  function setSelectedArea(area) {
    if (area && selectedArea && area.id === selectedArea.id) {
      selectedArea = null; /* 같은 동네를 다시 누르면 해제 */
    } else {
      selectedArea = area;
    }
    syncAreaUI();
    /* 검색어가 있으면 고른 동네 기준으로 다시 찾는다 */
    if ((input.value || '').trim()) {
      if (DATA_HOME_MODE === 'api') {
        if (apiTimer) window.clearTimeout(apiTimer);
        runApiSearch((input.value || '').trim());
      } else {
        renderStatic();
      }
    }
    if (window.__riTrack) { /* noop — analytics.js 가 input 이벤트를 본다 */ }
  }

  for (var ac = 0; ac < areaChips.length; ac++) {
    (function (chip) {
      /* 동네 칩: 누르면 그 동네를 선택(검색 범위) — 선택된 상태에서 목록 보기 링크로 이동 */
      chip.addEventListener('click', function (ev) {
        if (ev && ev.preventDefault) ev.preventDefault();
        setSelectedArea({
          id: chip.getAttribute('data-home-area') || '',
          name: chip.getAttribute('data-area-name') || '',
          city: chip.getAttribute('data-area-city') || '',
          href: chip.getAttribute('href') || areaHref(chip.getAttribute('data-home-area') || '')
        });
      });
    })(areaChips[ac]);
  }
  if (pickClearEl) {
    pickClearEl.addEventListener('click', function () {
      selectedArea = null;
      syncAreaUI();
      if ((input.value || '').trim()) {
        if (DATA_HOME_MODE === 'api') runApiSearch((input.value || '').trim());
        else renderStatic();
      }
      try { input.focus(); } catch (e) { /* noop */ }
    });
  }

  input.addEventListener('focus', function () {
    if (DATA_HOME_MODE === 'static') ensureIndex(refreshAfterIndex);
    /* 이미 받아 둔 결과가 있으면 다시 펼친다 */
    if ((input.value || '').trim() && lastDoc && lastDoc.__q === (input.value || '').trim()) {
      setExpanded(true);
    }
  });
  input.addEventListener('input', function () {
    render();
    if (DATA_HOME_MODE === 'static' && (input.value || '').trim()) ensureIndex(refreshAfterIndex);
  });
  input.addEventListener('keydown', function (ev) {
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      if (dropdownOpen && optionAnchors.length) {
        if (ev.preventDefault) ev.preventDefault();
        moveActive(ev.key === 'ArrowDown' ? 1 : -1);
      }
      return;
    }
    if (ev.key === 'Escape') {
      if (dropdownOpen) {
        if (ev.preventDefault) ev.preventDefault();
        closeDropdown();
      } else if (input.value) {
        input.value = '';
        render();
      }
    } else if (ev.key === 'Enter') {
      if (ev.preventDefault) ev.preventDefault();
      if (dropdownOpen && activeIndex >= 0 && optionAnchors[activeIndex]) {
        window.location.href = optionAnchors[activeIndex].href;
        return;
      }
      goOnEnter();
    }
  });
  if (clearBtn) {
    clearBtn.addEventListener('click', function () {
      input.value = '';
      lastDoc = null;
      render();
      input.focus();
    });
  }
  /* 바깥 클릭하면 자동완성 닫기 */
  document.addEventListener('click', function (ev) {
    if (!dropdownOpen) return;
    var t = ev.target;
    if (t === input) return;
    if (panelEl && t && panelEl.contains && panelEl.contains(t)) return;
    if (t && t.closest && (t.closest('.home-search-box') || t.closest('#home-region'))) return;
    closeDropdown();
  });

  /* M24: 홈 도시 탭(전체 · 세종 · 서울) — 고른 도시의 지역 칩 묶음만 보여 준다 */
  var cityTabs = document.querySelectorAll ? Array.prototype.slice.call(document.querySelectorAll('.city-tab[data-home-city]')) : [];
  var cityGroups = document.querySelectorAll ? Array.prototype.slice.call(document.querySelectorAll('.home-area-group[data-home-city-group]')) : [];
  var areaGroupsEl = document.getElementById('home-area-groups');
  var regionToggle = document.getElementById('home-region-toggle');
  var regionSection = areaGroupsEl && areaGroupsEl.closest ? areaGroupsEl.closest('.m301-region') : null;

  /* M30.1: 컴팩트 지역 스크롤 행 — 넘칠 때만 오른쪽 페이드 힌트(.has-overflow) */
  function updateHomeScroller() {
    if (!areaGroupsEl || !areaGroupsEl.classList) return;
    var compact = areaGroupsEl.classList.contains('is-compact');
    if (!compact) { areaGroupsEl.classList.remove('has-overflow'); return; }
    var padR = 0;
    try {
      if (window.getComputedStyle) padR = parseFloat(window.getComputedStyle(areaGroupsEl).paddingRight) || 0;
    } catch (e) { padR = 0; }
    var overflow = areaGroupsEl.scrollWidth - areaGroupsEl.clientWidth - padR;
    var atEnd = areaGroupsEl.scrollLeft + areaGroupsEl.clientWidth >= areaGroupsEl.scrollWidth - padR - 1;
    areaGroupsEl.classList.toggle('has-overflow', overflow > 1 && !atEnd);
    areaGroupsEl.classList.toggle('has-overflow-left', overflow > 1 && areaGroupsEl.scrollLeft > 1);
  }

  function applyHomeCity(city) {
    cityTabs.forEach(function (tab) {
      var on = tab.getAttribute('data-home-city') === city;
      tab.classList.toggle('is-active', on);
      tab.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    cityGroups.forEach(function (group) {
      var gid = group.getAttribute('data-home-city-group');
      group.hidden = city !== 'all' && gid !== city;
    });
    if (selectedArea && city !== 'all' && selectedArea.city && selectedArea.city !== city) {
      selectedArea = null;
      syncAreaUI();
    }
    if (areaGroupsEl && areaGroupsEl.scrollLeft) areaGroupsEl.scrollLeft = 0;
    updateHomeScroller();
  }
  cityTabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      applyHomeCity(tab.getAttribute('data-home-city') || 'all');
    });
  });
  applyHomeCity('all');
  syncAreaUI();

  /* M30: 25개 지역 그리드 접기/펼치기 — 기본은 도시별 앞 6개 + 전체만 보이는 컴팩트 한 줄 스크롤 */
  if (areaGroupsEl && regionToggle) {
    var regionTotal = regionToggle.getAttribute('data-total') || '';
    var setRegionOpen = function (open) {
      if (areaGroupsEl.classList) areaGroupsEl.classList.toggle('is-compact', !open);
      if (regionSection && regionSection.classList) regionSection.classList.toggle('is-open', !!open);
      regionToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      regionToggle.textContent = open ? '지역 접기 ▴' : '전체 ' + regionTotal + '개 보기 ▾';
      updateHomeScroller();
    };
    regionToggle.addEventListener('click', function () {
      var open = areaGroupsEl.classList && areaGroupsEl.classList.contains('is-compact');
      setRegionOpen(!!open);
    });
    areaGroupsEl.addEventListener('scroll', updateHomeScroller, { passive: true });
    window.addEventListener('resize', updateHomeScroller);
    setRegionOpen(false);
  }

  /* M34: 내 주변 1탭 버튼 — 현재 위치를 한 번 받아 목록(/matjip/?near=1&lat&lng&radius=1000)으로 바로 이동.
     좌표는 브라우저 주소에만 잠시 쓰고 서버 DB·통계에는 보내지 않는다(analytics.js 는 pathname 만 보낸다).
     위치 권한을 거부하면 토스트 + 지역 선택으로 포커스. */
  var homeNearBtn = document.getElementById('home-near-btn');
  var homeToastEl = document.getElementById('toast');
  var homeToastTimer = null;
  function showHomeToast(message) {
    if (!homeToastEl) return;
    homeToastEl.textContent = message;
    homeToastEl.hidden = false;
    if (homeToastTimer) window.clearTimeout(homeToastTimer);
    homeToastTimer = window.setTimeout(function () { homeToastEl.hidden = true; }, 3600);
  }
  function focusRegionSelect() {
    try {
      var target = document.getElementById('home-city-tabs') || document.getElementById('home-region');
      if (target && typeof target.scrollIntoView === 'function') target.scrollIntoView({ block: 'center', behavior: 'smooth' });
      var first = document.querySelector ? document.querySelector('#home-city-tabs .city-tab') : null;
      if (first && typeof first.focus === 'function') first.focus({ preventScroll: true });
    } catch (e) { /* noop */ }
  }
  function homeNearErrorText(err) {
    var code = err && err.code;
    if (code === 1) return '위치 권한이 필요해요. 브라우저에서 위치를 허용하거나 아래에서 지역을 골라 주세요.';
    if (code === 2) return '현재 위치를 확인할 수 없어요. 아래에서 지역을 골라 주세요.';
    if (code === 3) return '위치 확인 시간이 오래 걸려요. 아래에서 지역을 골라 주세요.';
    return '위치를 확인하지 못했어요. 아래에서 지역을 골라 주세요.';
  }
  if (homeNearBtn) {
    homeNearBtn.addEventListener('click', function () {
      if (!navigator.geolocation || typeof navigator.geolocation.getCurrentPosition !== 'function') {
        showHomeToast('이 브라우저에서는 위치 기능을 사용할 수 없어요. 아래에서 지역을 골라 주세요.');
        focusRegionSelect();
        return;
      }
      homeNearBtn.disabled = true;
      navigator.geolocation.getCurrentPosition(
        function (pos) {
          homeNearBtn.disabled = false;
          var lat = Number(pos.coords.latitude).toFixed(5);
          var lng = Number(pos.coords.longitude).toFixed(5);
          window.location.href = base + '/matjip/?near=1&lat=' + lat + '&lng=' + lng + '&radius=1000';
        },
        function (err) {
          homeNearBtn.disabled = false;
          showHomeToast(homeNearErrorText(err));
          focusRegionSelect();
        },
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 }
      );
    });
  }

  /* static 롤백 + M33 빌드(임베드 목록 없음): 공개 JSON 을 내려받아 옛 검색 엔진을 쓴다 */
  if (DATA_HOME_MODE === 'static' && !places.length && typeof window.fetch === 'function') {
    fetch(base + '/data/places.public.json', { credentials: 'omit' })
      .then(function (r) { return r.json(); })
      .then(function (doc) {
        places = ((doc && doc.places) || []).map(function (it) {
          return { id: it.id, name: it.name, area_id: it.area_id, area_name: it.area_name, area_short: it.area_short, city_name: it.city_name, category_name: it.category_name, url: it.url };
        });
        render();
      })
      .catch(function () { render(); });
  } else {
    render();
  }
})();
