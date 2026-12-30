/* real-info M31 — 익명 이용 통계 트래커 (관리자 통계 대시보드 입력)
   - 쿠키·IP·UA 원문 저장 없음: 서버가 일별 SHA-256 해시(visitor_hash)만 계산해 저장한다.
   - /admin/ 에서는 로드하지 않고, 관리자 세션(sessionStorage)이 있으면 아무것도 보내지 않는다.
   - 페이지뷰 1회 + 검색·필터·액션을 navigator.sendBeacon(fallback fetch keepalive)으로 보낸다. */
(function () {
  'use strict';
  var cfgEl = document.getElementById('analytics-config');
  var cfg = {};
  try { cfg = JSON.parse((cfgEl && cfgEl.textContent) || '{}') || {}; } catch (e) { cfg = {}; }
  var API = String(cfg.api_base || '').replace(/\/+$/, '');
  var BASE = String(cfg.base || '/real-info').replace(/\/+$/, '');
  if (!API) return;
  try { if (window.sessionStorage.getItem('real_info_admin_token_v1')) return; } catch (e) { /* noop */ }
  if (String(window.location.pathname || '').indexOf('/admin') !== -1) return;

  var TOKEN_KEY = 'real_info_device_token_v1'; /* community.js 와 같은 익명 기기 토큰 */
  var MAX_EVENTS = 24;
  var ACTION_KEYS = ['directions', 'copy_address', 'share', 'bookmark', 'youtube_ts', 'report_submit'];
  var sent = 0;

  function query(name) {
    try { return new URLSearchParams(window.location.search || '').get(name) || ''; } catch (e) {
      var m = new RegExp('[?&]' + name + '=([^&]*)').exec(String(window.location.search || ''));
      return m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : '';
    }
  }

  function getToken() {
    var t = '';
    try { t = window.localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { t = ''; }
    if (/^[A-Za-z0-9_-]{8,64}$/.test(t)) return t;
    try {
      var raw = '';
      if (window.crypto && typeof window.crypto.randomUUID === 'function') raw = window.crypto.randomUUID();
      if (!raw) raw = String(Date.now()) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
      t = raw.replace(/[^A-Za-z0-9]/g, '').slice(0, 64);
      if (t.length < 8) t = (t + '00000000').slice(0, 8);
      window.localStorage.setItem(TOKEN_KEY, t);
      return t;
    } catch (e) { return ''; }
  }

  function clip(s, n) {
    var c = String(s == null ? '' : s).normalize('NFC').replace(/\s+/g, ' ').trim();
    return Array.from(c).slice(0, n).join('').trim();
  }

  /* 현재 페이지 문맥 — 쿼리 없는 경로만으로 page_kind · city · area · place_id 를 정한다. */
  function context() {
    var path = String(window.location.pathname || '/');
    if (path.length > 120) path = path.slice(0, 120);
    var rel = path.indexOf(BASE) === 0 ? (path.slice(BASE.length) || '/') : path;
    var ctx = { page_path: path, page_kind: 'other', city: null, area: null, place_id: null };
    var m = /^\/matjip\/place\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/.exec(rel);
    if (m) {
      ctx.page_kind = 'detail';
      ctx.place_id = m[1];
      var back = document.getElementById('place-back-link');
      var ah = back && back.getAttribute ? String(back.getAttribute('href') || '') : '';
      var am = /\/matjip\/area\/([a-z0-9-]+)\/?/.exec(ah);
      if (am) {
        ctx.area = am[1];
        if (am[1].indexOf('sejong-') === 0) ctx.city = 'sejong';
        else if (am[1].indexOf('seoul-') === 0) ctx.city = 'seoul';
      }
      return ctx;
    }
    var ar = /^\/matjip\/area\/([a-z0-9-]+)(\/|$)/.exec(rel);
    if (ar || rel === '/matjip/' || rel === '/matjip' || rel === '/cafe/' || rel === '/cafe') {
      ctx.page_kind = 'list';
      if (ar) ctx.area = ar[1];
      var city = query('city');
      if (ctx.area && ctx.area.indexOf('sejong-') === 0) ctx.city = 'sejong';
      else if (ctx.area && ctx.area.indexOf('seoul-') === 0) ctx.city = 'seoul';
      else if (city === 'sejong' || city === 'seoul') ctx.city = city;
      return ctx;
    }
    if (rel === '/' || rel === '/index.html') { ctx.page_kind = 'home'; return ctx; }
    if (rel === '/report/' || rel === '/report' || rel === '/report/index.html') { ctx.page_kind = 'report'; return ctx; }
    if (rel === '/privacy/' || rel === '/privacy' || rel === '/privacy/index.html') { ctx.page_kind = 'privacy'; return ctx; }
    return ctx;
  }

  function referrer() {
    var host = '';
    if (document.referrer) { try { host = new URL(document.referrer).hostname.toLowerCase(); } catch (e) { host = ''; } }
    if (host.indexOf('www.') === 0) host = host.slice(4);
    if (!host || host === String(window.location.hostname || '').toLowerCase()) return { host: null, source: 'direct' };
    host = host.slice(0, 80);
    var src = 'other';
    if (/(^|\.)naver\.(com|me)$/.test(host)) src = 'naver';
    else if (/(^|\.)google\.[a-z.]+$/.test(host)) src = 'google';
    else if (/(^|\.)(kakao\.com|daum\.net)$/.test(host)) src = 'kakao';
    else if (/(^|\.)threads\.(net|com)$/.test(host)) src = 'threads';
    else if (/(^|\.)instagram\.com$/.test(host)) src = 'instagram';
    else if (/(^|\.)(youtube\.com|youtu\.be)$/.test(host)) src = 'youtube';
    return { host: host, source: src };
  }

  var CTX = context();
  var REF = referrer();
  var UTM = (function () {
    var u = String(query('utm_source') || '').toLowerCase().replace(/[^a-z0-9_-]+/g, '').slice(0, 40);
    return u || null;
  })();
  var DEVICE = /Mobi|Android|iPhone|iPad/i.test(String(navigator.userAgent || '')) ? 'mobile' : 'pc';

  function send(eventType, extra) {
    if (sent >= MAX_EVENTS) return false;
    var payload = {
      event_type: eventType, page_path: CTX.page_path, page_kind: CTX.page_kind,
      city: CTX.city, area: CTX.area, place_id: CTX.place_id,
      referrer_host: REF.host, utm_source: UTM, device: DEVICE
    };
    if (eventType === 'search') {
      payload.search_query = clip(extra && extra.search_query, 40);
      if (!payload.search_query) return false;
    } else if (eventType === 'filter') {
      payload.filter_key = String((extra && extra.filter_key) || '').toLowerCase().replace(/[^a-z0-9:_-]+/g, '').slice(0, 40);
      if (!payload.filter_key) return false;
    } else if (eventType === 'action') {
      payload.action_key = String((extra && extra.action_key) || '');
      if (ACTION_KEYS.indexOf(payload.action_key) === -1) return false;
    } else if (eventType !== 'pageview') {
      return false;
    }
    var token = getToken();
    if (token) payload.device_token = token;
    var body = JSON.stringify(payload);
    sent += 1;
    try {
      if (navigator.sendBeacon) {
        var blob = new Blob([body], { type: 'application/json' });
        if (navigator.sendBeacon(API + '/api/track', blob)) return true;
      }
    } catch (e) { /* fetch fallback */ }
    try {
      fetch(API + '/api/track', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body,
        keepalive: true, credentials: 'omit', mode: 'cors'
      });
      return true;
    } catch (e) { return false; }
  }

  window.realInfoTrack = function (eventType, data) {
    try { return send(String(eventType || ''), data || {}); } catch (e) { return false; }
  };

  /* ---------------- 페이지뷰 1회 ---------------- */
  try { send('pageview', {}); } catch (e) { /* noop */ }

  /* ---------------- 검색 (홈·목록 입력 900ms 디바운스 + Enter 즉시) ---------------- */
  var lastSearch = '';
  var searchTimer = null;
  function searchNow(val, force) {
    var q = clip(val, 40);
    if (q.length < 2) return;
    if (!force && q === lastSearch) return;
    lastSearch = q;
    send('search', { search_query: q });
  }
  function onSearchInput(ev) {
    var el = ev && ev.target;
    var val = el && el.value ? el.value : '';
    if (searchTimer) window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(function () { searchNow(val, false); }, 900);
  }
  function onSearchKey(ev) {
    if (ev && ev.key === 'Enter') searchNow(ev.target && ev.target.value, true);
  }
  ['home-search-input', 'search-input', 'search-input-m'].forEach(function (id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', onSearchInput);
    el.addEventListener('keydown', onSearchKey);
  });

  /* ---------------- 필터 칩 · 액션 (문서 클릭 캡처) ---------------- */
  function filterOf(el) {
    if (!el || !el.getAttribute) return '';
    var c = String(el.className || '');
    if (/\bqcard\b/.test(c) && el.getAttribute('data-quick')) return el.getAttribute('data-quick');
    if (/\bdchip\b/.test(c) && el.getAttribute('data-chip')) return el.getAttribute('data-chip');
    if (/\bcchip\b/.test(c)) { var cat = el.getAttribute('data-category'); return cat && cat !== 'all' ? 'cat:' + cat : ''; }
    if (/\bctychip\b/.test(c)) { var city = el.getAttribute('data-city'); return city && city !== 'all' ? 'city:' + city : ''; }
    if (/\bichip\b/.test(c)) { var ind = el.getAttribute('data-industry'); return ind && ind !== 'all' ? 'ind:' + ind : ''; }
    if (/\bvchip\b/.test(c)) { var v = el.getAttribute('data-visit'); return v && v !== 'all' ? 'visit:' + String(v).replace(/[^a-z0-9]/g, '') : ''; }
    var id = el.id || '';
    if (id === 'quick-solo') return 'solo';
    if (id === 'quick-parking') return 'parking';
    if (id === 'quick-low-exclude') return 'low_exclude';
    if (id === 'saved-filter') return 'saved';
    return '';
  }

  function onClick(ev) {
    var t = ev && ev.target;
    if (!t || !t.closest) return;
    var a = t.closest('a[href]');
    if (a) {
      var href = String(a.getAttribute('href') || '');
      if (href.indexOf('map.kakao.com/link/to/') !== -1) { send('action', { action_key: 'directions' }); return; }
      if (/\byt-jump\b/.test(String(a.className || ''))) { send('action', { action_key: 'youtube_ts' }); return; }
    }
    if (t.closest('.copy-address-btn')) { send('action', { action_key: 'copy_address' }); return; }
    if (t.closest('.share-btn')) { send('action', { action_key: 'share' }); return; }
    var bm = t.closest('[data-bookmark-id]');
    if (bm) {
      if (bm.getAttribute('aria-pressed') !== 'true') send('action', { action_key: 'bookmark' });
      return;
    }
    var fel = t.closest('.qcard, .dchip, .cchip, .ctychip, .ichip, .vchip, #quick-solo, #quick-parking, #quick-low-exclude, #saved-filter');
    if (!fel) return;
    /* 이미 켜져 있는 칩 클릭 = 끄기 → 세지 않는다 */
    if (fel.getAttribute('aria-pressed') === 'true') return;
    var key = filterOf(fel);
    if (key) send('filter', { filter_key: key });
  }
  document.addEventListener('click', onClick, true);
})();
