(function () {
  'use strict';

  var el = document.getElementById('place-map');
  var fb = document.getElementById('place-map-fallback');
  var loading = document.getElementById('place-map-loading');
  if (!el) return;

  function hideLoading() {
    if (loading) loading.hidden = true;
  }

  function fallback() {
    hideLoading();
    el.hidden = true;
    if (fb) fb.hidden = false;
  }

  var lat = parseFloat(el.getAttribute('data-lat'));
  var lng = parseFloat(el.getAttribute('data-lng'));
  var name = el.getAttribute('data-name') || '';
  if (!isFinite(lat) || !isFinite(lng)) {
    fallback();
    return;
  }
  if (!(window.kakao && window.kakao.maps && typeof window.kakao.maps.load === 'function')) {
    fallback();
    return;
  }
  try {
    window.kakao.maps.load(function () {
      try {
        var center = new window.kakao.maps.LatLng(lat, lng);
        var map = new window.kakao.maps.Map(el, { center: center, level: 3 });
        var marker = new window.kakao.maps.Marker({ position: center, title: name });
        marker.setMap(map);
        hideLoading();
        el.hidden = false;
        if (fb) fb.hidden = true;
      } catch (e) {
        fallback();
      }
    });
  } catch (e) {
    fallback();
  }
})();
