/* real-info · 홈 가게명 즉시 검색 (M16 · M25 동네·도시명 매칭 + Enter)
   - 공개 장소 목록(home-search-data)에서 상호·동네(area_name·area_short)·도시명(city_name) 부분일치로 바로 찾는다.
   - 결과가 없으면 "검색 결과가 없어요" + 맛집·카페 목록 버튼을 보여 준다.
   - Enter 키: 첫 결과가 있으면 그 곳으로, 없으면 /matjip/?q= 목록 검색으로 이동한다.
   - 모든 텍스트는 textContent 로만 렌더링한다. */
(function () {
  'use strict';

  var dataEl = document.getElementById('home-search-data');
  var input = document.getElementById('home-search-input');
  if (!dataEl || !input) return;

  var places = [];
  try {
    places = JSON.parse(dataEl.textContent || '[]');
  } catch (e) {
    return;
  }
  if (!Array.isArray(places)) return;

  var base = dataEl.getAttribute('data-base') || '';
  var resultsEl = document.getElementById('home-search-results');
  var emptyEl = document.getElementById('home-search-empty');
  var countEl = document.getElementById('home-search-count');
  var clearBtn = document.getElementById('home-search-clear');
  if (!resultsEl || !emptyEl) return;

  function norm(s) {
    return String(s == null ? '' : s).toLowerCase().replace(/\s+/g, '');
  }

  function clearChildren(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
  }

  function matchesPlace(p, nq) {
    if (!p) return false;
    var fields = [p.name, p.area_name, p.area_short, p.city_name];
    for (var i = 0; i < fields.length; i++) {
      if (norm(fields[i]).indexOf(nq) !== -1) return true;
    }
    return false;
  }

  function placeHref(p) {
    return base + (p.url || ('/matjip/place/' + p.id + '/'));
  }

  var lastMatches = [];

  function render() {
    var q = (input.value || '').trim();
    clearChildren(resultsEl);
    lastMatches = [];
    if (!q) {
      resultsEl.hidden = true;
      emptyEl.hidden = true;
      if (countEl) countEl.hidden = true;
      if (clearBtn) clearBtn.hidden = true;
      return;
    }
    if (clearBtn) clearBtn.hidden = false;
    var nq = norm(q);
    var matches = places.filter(function (p) {
      return matchesPlace(p, nq);
    });
    lastMatches = matches;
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
    matches.forEach(function (p) {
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
  }

  function goOnEnter() {
    var q = (input.value || '').trim();
    if (!q) return;
    if (lastMatches.length) {
      window.location.href = placeHref(lastMatches[0]);
      return;
    }
    window.location.href = base + '/matjip/?q=' + encodeURIComponent(q);
  }

  input.addEventListener('input', render);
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
  }
  cityTabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      applyHomeCity(tab.getAttribute('data-home-city') || 'all');
    });
  });
  applyHomeCity('all');

  render();
})();
