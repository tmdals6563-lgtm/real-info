/* real-info M32.1(P2-1) — /privacy/#sources·#privacy 앵커 보정
   - 해시 스크롤이 웹폰트(Pretendard) 적용·레이아웃 재계산 전에 끝나면 제목이 스티키 헤더 위로 잘린다.
   - 로드 직후·폰트 준비 후에 해시 대상을 헤더(76px) 아래로 다시 맞춘다. 사용자가 직접 스크롤하면 간섭하지 않는다. */
(function () {
  'use strict';

  var HEADER_OFFSET = 76;

  function alignHash() {
    var hash = window.location.hash || '';
    if (!hash || hash.length < 2) return;
    var id = hash.slice(1);
    var el = document.getElementById(id);
    if (!el || typeof el.getBoundingClientRect !== 'function') return;
    var docEl = document.documentElement;
    var prevBehavior = docEl.style ? docEl.style.scrollBehavior : '';
    if (docEl.style) docEl.style.scrollBehavior = 'auto';
    var scrollY = window.pageYOffset || docEl.scrollTop || 0;
    var y = el.getBoundingClientRect().top + scrollY - HEADER_OFFSET;
    var max = Math.max(0, (docEl.scrollHeight || 0) - (window.innerHeight || 0));
    if (y < 0) y = 0;
    if (y > max) y = max;
    try { window.scrollTo(0, Math.round(y)); } catch (e) { /* noop */ }
    if (docEl.style) docEl.style.scrollBehavior = prevBehavior;
  }

  var userTouched = false;
  function markTouched() { userTouched = true; }
  function alignIfIdle() { if (!userTouched) alignHash(); }
  ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach(function (evt) {
    try { window.addEventListener(evt, markTouched, { passive: true, once: true }); } catch (e) { window.addEventListener(evt, markTouched, false); }
  });

  function schedule() {
    alignIfIdle();
    if (typeof window.requestAnimationFrame === 'function') window.requestAnimationFrame(alignIfIdle);
    window.setTimeout(alignIfIdle, 60);
    window.setTimeout(alignIfIdle, 240);
    window.setTimeout(alignIfIdle, 600);
    if (document.fonts && document.fonts.ready && document.fonts.ready.then) {
      try { document.fonts.ready.then(function () { alignIfIdle(); window.setTimeout(alignIfIdle, 80); }); } catch (e) { /* noop */ }
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', schedule);
  else schedule();
  window.addEventListener('load', function () { window.setTimeout(alignIfIdle, 30); });
  window.addEventListener('hashchange', alignHash);
})();
