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

  var chipButtons = Array.prototype.slice.call(document.querySelectorAll('.chip[data-chip]'));
  var cards = Array.prototype.slice.call(document.querySelectorAll('.card[data-place-id]'));
  var resetBtn = document.getElementById('filter-reset');
  var resultCount = document.getElementById('result-count');
  var headerCount = document.getElementById('header-count');
  var emptyState = document.getElementById('empty-state');
  var unconfirmedSection = document.getElementById('unconfirmed-section');
  var totalAll = places.length;

  var browse = document.getElementById('browse');
  var viewBtns = Array.prototype.slice.call(document.querySelectorAll('.view-btn[data-view]'));

  var mapPanel = document.getElementById('map-panel');
  var mapEl = document.getElementById('places-map');
  var mapFallback = document.getElementById('map-fallback');
  var mapNote = document.getElementById('map-note');

  var cardById = {};
  cards.forEach(function (card) {
    cardById[card.getAttribute('data-place-id')] = card;
  });

  var chipGroup = {};
  chipButtons.forEach(function (btn) {
    chipGroup[btn.getAttribute('data-chip')] = btn.getAttribute('data-group');
  });

  var placeById = {};
  places.forEach(function (p) { placeById[p.id] = p; });

  var selected = [];
  var lastVisible = null;
  var mapApi = null;
  var hoverOpenedId = null;

  function hasGeo(p) {
    return p && typeof p.lat === 'number' && typeof p.lng === 'number' &&
      isFinite(p.lat) && isFinite(p.lng);
  }

  function readFromUrl() {
    try {
      var params = new URLSearchParams(window.location.search);
      var f = params.get('f');
      if (!f) return;
      selected = f.split(',').map(function (s) { return s.trim(); }).filter(function (id) {
        return Object.prototype.hasOwnProperty.call(chipGroup, id);
      });
    } catch (e) { /* noop */ }
  }

  function writeToUrl() {
    try {
      var url = new URL(window.location.href);
      if (selected.length) url.searchParams.set('f', selected.join(','));
      else url.searchParams.delete('f');
      window.history.replaceState(null, '', url.toString());
    } catch (e) { /* noop */ }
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

  /* ---------------- 카드 ↔ 지도 연동 ---------------- */

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function infoHtml(p) {
    var tags = (p.tags && p.tags.length)
      ? '<p class="iw-tags">' + p.tags.map(esc).join(' · ') + '</p>'
      : '<p class="iw-tags iw-muted">교차 확인 중</p>';
    return '<div class="iw">' +
      '<p class="iw-title">' + esc(p.name) + '</p>' +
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
    if (!rec || rec.marker.getMap() == null) return false;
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

  function useMapFallback() {
    if (mapEl) mapEl.hidden = true;
    if (mapFallback) mapFallback.hidden = false;
    if (mapNote) mapNote.hidden = true;
    if (mapPanel) mapPanel.classList.add('is-fallback');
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

    geoPlaces.forEach(function (p) {
      var marker = new kakao.maps.Marker({
        position: new kakao.maps.LatLng(p.lat, p.lng),
        title: p.name
      });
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

    mapEl.hidden = false;
    if (mapFallback) mapFallback.hidden = true;
    if (mapPanel) mapPanel.classList.remove('is-fallback');
    if (mapNote) mapNote.hidden = false;

    mapApi = {
      map: map,
      markers: markers,
      infoWindow: infoWindow,
      currentId: null,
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

    Object.keys(mapApi.markers).forEach(function (id) {
      var rec = mapApi.markers[id];
      if (visible[id]) {
        rec.marker.setMap(map);
        bounds.extend(rec.marker.getPosition());
        shown += 1;
        only = rec.place;
      } else {
        rec.marker.setMap(null);
      }
    });
    places.forEach(function (p) {
      if (visible[p.id] && !hasGeo(p)) noGeoVisible += 1;
    });

    if (mapApi.currentId && !visible[mapApi.currentId]) {
      info.close();
      mapApi.currentId = null;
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
    if (!mapApi || !mapApi.map || typeof mapApi.map.relayout !== 'function') return;
    try {
      mapApi.map.relayout();
      if (lastVisible) syncMap(lastVisible);
    } catch (e) { /* noop */ }
  }

  /* ---------------- 모바일 보기 전환(목록/지도) ---------------- */

  function setView(view) {
    var isMap = view === 'map';
    if (browse) browse.classList.toggle('show-map', isMap);
    viewBtns.forEach(function (b) {
      var on = b.getAttribute('data-view') === view;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (isMap) {
      relayoutMap();
      if (mapPanel) {
        try { mapPanel.scrollIntoView({ block: 'nearest' }); } catch (e) { /* noop */ }
      }
    }
  }

  viewBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      setView(btn.getAttribute('data-view'));
    });
  });

  /* ---------------- 필터 ---------------- */

  function apply() {
    var byGroup = groupSelections();
    var anyFilter = selected.length > 0;
    var visibleConfirmed = 0;
    var visible = {};

    cards.forEach(function (card) {
      var place = placeById[card.getAttribute('data-place-id')];
      if (!place) return;
      var isConfirmed = card.getAttribute('data-confirmed') === 'true';
      var show = isConfirmed ? matches(place, byGroup, null) : !anyFilter;
      if (isConfirmed && show) visibleConfirmed++;
      card.hidden = !show;
      if (show) visible[place.id] = true;
    });

    chipButtons.forEach(function (btn) {
      var id = btn.getAttribute('data-chip');
      var grp = btn.getAttribute('data-group');
      var isSel = selected.indexOf(id) !== -1;
      var count = places.filter(function (p) {
        return p.confirmed && p.filters.indexOf(id) !== -1 && matches(p, byGroup, grp);
      }).length;
      var countEl = btn.querySelector('.chip-count');
      if (countEl) countEl.textContent = String(count);
      btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
      btn.disabled = !isSel && count === 0;
    });

    if (unconfirmedSection) unconfirmedSection.hidden = anyFilter;
    var shown = anyFilter ? visibleConfirmed : totalAll;
    if (resultCount) {
      resultCount.textContent = anyFilter
        ? '조건에 맞는 곳 ' + visibleConfirmed + '곳'
        : '전체 ' + totalAll + '곳';
    }
    if (headerCount) headerCount.textContent = shown + '곳';
    if (emptyState) emptyState.hidden = !(anyFilter && visibleConfirmed === 0);
    if (resetBtn) resetBtn.hidden = !anyFilter;

    lastVisible = visible;
    syncMap(visible);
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

  if (resetBtn) {
    resetBtn.addEventListener('click', function () {
      selected = [];
      apply();
      writeToUrl();
    });
  }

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

  readFromUrl();
  apply();
  initMap();
})();
