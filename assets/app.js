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

  var chipButtons = Array.prototype.slice.call(document.querySelectorAll('.chip[data-chip]'));
  var cards = Array.prototype.slice.call(document.querySelectorAll('.card[data-place-id]'));
  var resetBtn = document.getElementById('filter-reset');
  var resultCount = document.getElementById('result-count');
  var emptyState = document.getElementById('empty-state');
  var unconfirmedSection = document.getElementById('unconfirmed-section');
  var totalAll = places.length;

  var chipGroup = {};
  chipButtons.forEach(function (btn) {
    chipGroup[btn.getAttribute('data-chip')] = btn.getAttribute('data-group');
  });

  var placeById = {};
  places.forEach(function (p) { placeById[p.id] = p; });

  var selected = [];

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

  function apply() {
    var byGroup = groupSelections();
    var anyFilter = selected.length > 0;
    var visibleConfirmed = 0;

    cards.forEach(function (card) {
      var place = placeById[card.getAttribute('data-place-id')];
      if (!place) return;
      var isConfirmed = card.getAttribute('data-confirmed') === 'true';
      var show = isConfirmed ? matches(place, byGroup, null) : !anyFilter;
      if (isConfirmed && show) visibleConfirmed++;
      card.hidden = !show;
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
    if (resultCount) {
      resultCount.textContent = anyFilter
        ? '조건에 맞는 곳 ' + visibleConfirmed + '곳'
        : '전체 ' + totalAll + '곳';
    }
    if (emptyState) emptyState.hidden = !(anyFilter && visibleConfirmed === 0);
    if (resetBtn) resetBtn.hidden = !anyFilter;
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

  readFromUrl();
  apply();
})();
