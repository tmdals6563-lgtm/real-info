/* real-info · 홈 가게명 즉시 검색 (M16 · M25 동네·도시명 매칭 + Enter · M29 목록과 같은 검색 인덱스)
   - M29(P1-2): 목록(/matjip/)과 같은 search-core 매처 + 같은 검색 텍스트(data/search-index.json)를 쓴다.
     검색 텍스트는 첫 입력 때 지연 로드하고, 그 전에는 이름·동네·도시명으로 먼저 보여 준다.
   - 상위 8곳 + "목록에서 N곳 보기" 링크(/matjip/?q=...) → 홈 결과 수 = 목록 결과 수.
   - Enter 키: 결과가 1곳이면 그 곳으로, 아니면 /matjip/?q= 목록 검색으로 이동한다.
   - 모든 텍스트는 textContent 로만 렌더링한다. */
(function () {
  'use strict';

  /* M33 3단계: api 모드에서는 D1 /api/search 로 검색한다(임베드 목록 없음).
     static 롤백(assets/data-mode.js 한 줄)이면 data/places.public.json + data/search-index.json 으로 동작한다. */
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
  var emptyEl = document.getElementById('home-search-empty');
  var countEl = document.getElementById('home-search-count');
  var clearBtn = document.getElementById('home-search-clear');
  var moreEl = document.getElementById('home-search-more');
  if (!resultsEl || !emptyEl) return;

  var MAX_RESULTS = 8;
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

  function listHref(q) {
    return base + '/matjip/?q=' + encodeURIComponent(q);
  }

  var lastMatches = [];

  /* ---- M33 3단계: API 검색 (D1 /api/search, 180ms 디바운스) ---- */
  var apiSeq = 0;
  var apiTimer = null;

  function resetHomeSearchUI() {
    resultsEl.hidden = true;
    emptyEl.hidden = true;
    if (countEl) countEl.hidden = true;
    if (clearBtn) clearBtn.hidden = true;
    if (moreEl) { moreEl.hidden = true; moreEl.textContent = ''; }
    lastMatches = [];
  }

  function renderApi() {
    var q = (input.value || '').trim();
    clearChildren(resultsEl);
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
    if (apiTimer) window.clearTimeout(apiTimer);
    apiTimer = window.setTimeout(function () { runApiSearch(q); }, 180);
  }

  function runApiSearch(q) {
    var seq = ++apiSeq;
    fetch(API_BASE + '/api/search?q=' + encodeURIComponent(q) + '&limit=' + MAX_RESULTS, { credentials: 'omit' })
      .then(function (res) { return res.json(); })
      .then(function (doc) {
        if (seq !== apiSeq) return;
        if ((input.value || '').trim() !== q) return;
        var items = (doc && doc.items) || [];
        var total = Number(doc && doc.total != null ? doc.total : items.length);
        lastMatches = items.map(function (it) {
          return { id: it.id, name: it.name, category_name: it.category_name, area_short: it.area_short, url: it.url };
        });
        window.__riHomeSearchCount = total;
        clearChildren(resultsEl);
        if (!total) {
          resultsEl.hidden = true;
          emptyEl.hidden = false;
          if (countEl) { countEl.textContent = ''; countEl.hidden = true; }
          if (moreEl) { moreEl.hidden = true; moreEl.textContent = ''; }
          return;
        }
        emptyEl.hidden = true;
        if (countEl) {
          countEl.textContent = '검색 결과 ' + total + '곳';
          countEl.hidden = false;
        }
        lastMatches.forEach(function (p) {
          var li = document.createElement('li');
          var a = document.createElement('a');
          a.className = 'home-search-item';
          a.href = placeHref(p);
          var name = document.createElement('span');
          name.className = 'home-search-name';
          name.textContent = p.name || '';
          var meta = document.createElement('span');
          meta.className = 'home-search-meta';
          meta.textContent = (p.category_name || '') + ' · ' + (p.area_short || '');
          a.appendChild(name);
          a.appendChild(meta);
          li.appendChild(a);
          resultsEl.appendChild(li);
        });
        resultsEl.hidden = false;
        if (moreEl && total > items.length) {
          moreEl.textContent = '목록에서 ' + total + '곳 보기 →';
          moreEl.href = listHref(q);
          moreEl.hidden = false;
        } else if (moreEl) {
          moreEl.hidden = true;
        }
      })
      .catch(function () {
        if (seq !== apiSeq) return;
        resultsEl.hidden = true;
        emptyEl.hidden = false;
      });
  }

  function render() {
    if (DATA_HOME_MODE === 'api') { renderApi(); return; }
    var q = (input.value || '').trim();
    clearChildren(resultsEl);
    lastMatches = [];
    if (moreEl) { moreEl.hidden = true; moreEl.textContent = ''; }
    if (!q) {
      resultsEl.hidden = true;
      emptyEl.hidden = true;
      if (countEl) countEl.hidden = true;
      if (clearBtn) clearBtn.hidden = true;
      window.__riHomeSearchQuery = '';
      window.__riHomeSearchCount = -1;
      return;
    }
    if (clearBtn) clearBtn.hidden = false;
    var matches = findMatches(q);
    lastMatches = matches;
    /* M31.1: 익명 통계용 검색 결과 수 노출(0 포함) — analytics.js 가 검색 이벤트 result_count 로 보낸다 */
    window.__riHomeSearchQuery = q;
    window.__riHomeSearchCount = matches.length;
    if (!matches.length) {
      resultsEl.hidden = true;
      emptyEl.hidden = false;
      if (countEl) {
        countEl.textContent = '';
        countEl.hidden = true;
      }
      return;
    }
    emptyEl.hidden = true;
    if (countEl) {
      countEl.textContent = '검색 결과 ' + matches.length + '곳';
      countEl.hidden = false;
    }
    var shown = matches.slice(0, MAX_RESULTS);
    shown.forEach(function (p) {
      var li = document.createElement('li');
      var a = document.createElement('a');
      a.className = 'home-search-item';
      a.href = placeHref(p);
      var name = document.createElement('span');
      name.className = 'home-search-name';
      name.textContent = p.name || '';
      var meta = document.createElement('span');
      meta.className = 'home-search-meta';
      meta.textContent = (p.category_name || '') + ' · ' + (p.area_short || '');
      a.appendChild(name);
      a.appendChild(meta);
      li.appendChild(a);
      resultsEl.appendChild(li);
    });
    resultsEl.hidden = false;
    if (moreEl && matches.length > MAX_RESULTS) {
      moreEl.textContent = '목록에서 ' + matches.length + '곳 보기 →';
      moreEl.href = listHref(q);
      moreEl.hidden = false;
    }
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

  input.addEventListener('focus', function () {
    if (DATA_HOME_MODE === 'static') ensureIndex(refreshAfterIndex);
  });
  input.addEventListener('input', function () {
    render();
    if (DATA_HOME_MODE === 'static' && (input.value || '').trim()) ensureIndex(refreshAfterIndex);
  });
  input.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && input.value) {
      input.value = '';
      render();
    } else if (ev.key === 'Enter') {
      if (ev.preventDefault) ev.preventDefault();
      goOnEnter();
    }
  });
  if (clearBtn) {
    clearBtn.addEventListener('click', function () {
      input.value = '';
      input.focus();
      render();
    });
  }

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
    if (areaGroupsEl && areaGroupsEl.scrollLeft) areaGroupsEl.scrollLeft = 0;
    updateHomeScroller();
  }
  cityTabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      applyHomeCity(tab.getAttribute('data-home-city') || 'all');
    });
  });
  applyHomeCity('all');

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

  /* static 롤백 + M33 빌드(임베드 목록 없음): 공개 JSON 을 내려받아 옛 검색 엔진을 쓴다 */
  if (DATA_HOME_MODE === 'static' && !places.length && typeof window.fetch === 'function') {
    fetch(base + '/data/places.public.json', { credentials: 'omit' })
      .then(function (r) { return r.json(); })
      .then(function (doc) {
        places = ((doc && doc.places) || []).map(function (it) {
          return { id: it.id, name: it.name, area_name: it.area_name, area_short: it.area_short, city_name: it.city_name, category_name: it.category_name, url: it.url };
        });
        render();
      })
      .catch(function () { render(); });
  } else {
    render();
  }
})();
