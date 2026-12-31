/* real-info M31.1 익명 통계 트래커(defer·sendBeacon·일별 SHA-256 해시만) */
(function () {
  'use strict';
  var cfgEl = document.getElementById('analytics-config');
  var cfg = {};
  try { cfg = JSON.parse((cfgEl && cfgEl.textContent) || '{}') || {}; } catch (e) { cfg = {}; }
  var API = String(cfg.api_base || '').replace(/\/+$/, '');
  var BASE = String(cfg.base || '/real-info').replace(/\/+$/, '');
  if (!API) return;
  try { if (window.sessionStorage.getItem('real_info_admin_token_v1')) return; } catch (e) {  }
  if (String(window.location.pathname || '').indexOf('/admin') !== -1) return;
  var TOKEN_KEY = 'real_info_device_token_v1';
  var LANDING_KEY = 'real_info_landing_v1';
  var UTM_KEY = 'real_info_utm_v1';
  var MAX_EVENTS = 32;
  var ACTION_KEYS = ['directions', 'copy_address', 'share', 'bookmark', 'youtube_ts', 'report_submit',
    'page_leave', 'marker_click', 'area_search', 'review_more', 'gov_tooltip', 'yt_sponsor_drawer', 'sheet_expand'];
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
  function rS(k) { try { return String(window.sessionStorage.getItem(k) || ''); } catch (e) { return ''; } }
  function wS(k, v) { try { window.sessionStorage.setItem(k, v); } catch (e) {  } }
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
  function normUtm(raw, n) { return String(raw || '').toLowerCase().replace(/[^a-z0-9_-]+/g, '').slice(0, n); }
  var UTM = (function () {
    var src = normUtm(query('utm_source'), 40);
    var med = normUtm(query('utm_medium'), 40);
    var cam = normUtm(query('utm_campaign'), 60);
    if (src || med || cam) { wS(UTM_KEY, JSON.stringify({ s: src, m: med, c: cam })); return { s: src, m: med, c: cam }; }
    try {
      var saved = JSON.parse(rS(UTM_KEY) || '{}') || {};
      return { s: String(saved.s || ''), m: String(saved.m || ''), c: String(saved.c || '') };
    } catch (e) { return { s: '', m: '', c: '' }; }
  })();
  var LANDING = (function () {
    var first = rS(LANDING_KEY).slice(0, 120);
    if (first && first.charAt(0) === '/') return first;
    first = String(CTX.page_path || '/').slice(0, 120);
    wS(LANDING_KEY, first);
    return first;
  })();
  var DEVICE = /Mobi|Android|iPhone|iPad/i.test(String(navigator.userAgent || '')) ? 'mobile' : 'pc';
  function searchResultCount(q) {
    try {
      var w = window;
      if (typeof w.__riHomeSearchCount === 'number' && String(w.__riHomeSearchQuery || '') === q) return w.__riHomeSearchCount;
      if (typeof w.__riSearchCount === 'number' && String(w.__riSearchQuery || '') === q) return w.__riSearchCount;
    } catch (e) {  }
    try {
      var emptyEl = document.getElementById('home-search-empty');
      if (emptyEl && emptyEl.hidden === false) return 0;
      var ids = ['home-search-count', 'result-count'];
      for (var i = 0; i < ids.length; i++) {
        var node = document.getElementById(ids[i]);
        if (!node) continue;
        var txt = String(node.textContent || '');
        if (txt.indexOf('확인 중') !== -1) return null;
        if (ids[i] === 'result-count' && txt.indexOf('전체 ') === 0) continue;
        var m = /([0-9][0-9,]*)\s*곳/.exec(txt);
        if (m) return Math.min(9999, parseInt(m[1].replace(/,/g, ''), 10) || 0);
      }
    } catch (e) {  }
    return null;
  }
  function send(eventType, extra) {
    if (sent >= MAX_EVENTS) return false;
    var payload = {
      event_type: eventType, page_path: CTX.page_path, page_kind: CTX.page_kind,
      city: CTX.city, area: CTX.area, place_id: CTX.place_id,
      referrer_host: REF.host, utm_source: UTM.s || null, utm_medium: UTM.m || null, utm_campaign: UTM.c || null,
      device: DEVICE
    };
    if (eventType === 'pageview') {
      payload.landing_path = LANDING;
    } else if (eventType === 'search') {
      payload.search_query = clip(extra && extra.search_query, 40);
      if (!payload.search_query) return false;
      var rc = extra ? extra.result_count : null;
      if (typeof rc === 'number' && isFinite(rc) && rc >= 0) payload.result_count = Math.min(9999, Math.floor(rc));
    } else if (eventType === 'filter') {
      payload.filter_key = String((extra && extra.filter_key) || '').toLowerCase().replace(/[^a-z0-9:_-]+/g, '').slice(0, 40);
      if (!payload.filter_key) return false;
    } else if (eventType === 'action') {
      payload.action_key = String((extra && extra.action_key) || '');
      if (ACTION_KEYS.indexOf(payload.action_key) === -1) return false;
      if (payload.action_key === 'page_leave') {
        var ds = extra ? extra.duration_sec : null;
        if (typeof ds === 'number' && isFinite(ds) && ds >= 0) payload.duration_sec = Math.min(3600, Math.round(ds));
        var sp = extra ? extra.scroll_pct : null;
        if (typeof sp === 'number' && isFinite(sp) && sp >= 0) payload.scroll_pct = Math.min(100, Math.round(sp));
      }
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
    } catch (e) {  }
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
  try { send('pageview', {}); } catch (e) {  }
  var startAt = (new Date()).getTime();
  var maxScroll = 0;
  var leaveSent = false;
  function currentScrollPct() {
    try {
      var docEl = document.documentElement || {};
      var bodyEl = document.body || {};
      var top = (typeof window.pageYOffset === 'number') ? window.pageYOffset : (docEl.scrollTop || bodyEl.scrollTop || 0);
      var max = Math.max(docEl.scrollHeight || 0, bodyEl.scrollHeight || 0) - (window.innerHeight || docEl.clientHeight || 0);
      if (max <= 0) return 100;
      var pct = (top / max) * 100;
      return pct < 0 ? 0 : (pct > 100 ? 100 : pct);
    } catch (e) { return 0; }
  }
  function readScroll() {
    var pct = currentScrollPct();
    if (pct > maxScroll) maxScroll = pct;
    return maxScroll;
  }
  function bucketScroll(pct) {
    if (!(pct > 0)) return 0;
    return Math.min(100, Math.ceil(pct / 25) * 25);
  }
  var scrollTick = false;
  function onScroll() {
    if (scrollTick) return;
    scrollTick = true;
    var run = function () { scrollTick = false; readScroll(); };
    try {
      if (typeof window.requestAnimationFrame === 'function') window.requestAnimationFrame(run);
      else run();
    } catch (e) { scrollTick = false; }
  }
  function sendLeave() {
    if (leaveSent) return;
    leaveSent = true;
    var dur = Math.round(((new Date()).getTime() - startAt) / 1000);
    if (!(dur >= 0)) dur = 0;
    if (dur > 3600) dur = 3600;
    send('action', { action_key: 'page_leave', duration_sec: dur, scroll_pct: bucketScroll(readScroll()) });
  }
  try {
    if (typeof window.addEventListener === 'function') {
      window.addEventListener('pagehide', sendLeave);
      window.addEventListener('scroll', onScroll, { passive: true });
    }
    if (document.addEventListener) {
      document.addEventListener('visibilitychange', function () {
        try { if (document.visibilityState === 'hidden') sendLeave(); } catch (e) {  }
      });
    }
  } catch (e) {  }
  readScroll();
  var lastSearch = '';
  var searchTimer = null;
  function searchNow(val, force) {
    var q = clip(val, 40);
    if (q.length < 2) return;
    if (!force && q === lastSearch) return;
    lastSearch = q;
    send('search', { search_query: q, result_count: searchResultCount(q) });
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
    if (id === 'quick-clean') return 'clean';
    if (id === 'saved-filter') return 'saved';
    return '';
  }
  function uiActionOf(t) {
    if (!t || !t.closest) return '';
    if (t.closest('#search-area-pill')) return 'area_search';
    if (t.closest('#review-more')) return 'review_more';
    var help = t.closest('.gov-help');
    if (help) return (help.getAttribute && help.getAttribute('aria-expanded') === 'true') ? '' : 'gov_tooltip';
    var drawer = t.closest('#yt-sponsored');
    if (drawer) {
      var cur = t;
      while (cur && cur !== drawer) {
        if (cur.tagName === 'SUMMARY') return drawer.open === true ? '' : 'yt_sponsor_drawer';
        cur = cur.parentNode;
      }
    }
    return '';
  }
  function onClick(ev) {
    var t = ev && ev.target;
    if (!t || !t.closest) return;
    var uiKey = uiActionOf(t);
    if (uiKey) { send('action', { action_key: uiKey }); return; }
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
    var fel = t.closest('.qcard, .dchip, .cchip, .ctychip, .ichip, .vchip, #quick-solo, #quick-parking, #quick-low-exclude, #quick-clean, #saved-filter');
    if (!fel) return;
    if (fel.getAttribute('aria-pressed') === 'true') return;
    var key = filterOf(fel);
    if (key) send('filter', { filter_key: key });
  }
  document.addEventListener('click', onClick, true);
})();
