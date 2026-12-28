(function () {
  'use strict';

  /* 로그인 없는 찜(저장) — 브라우저 localStorage에 장소 ID만 보관한다. */
  var KEY = 'real-info:bookmarks:v1';
  var memoryIds = [];

  function readIds() {
    try {
      var raw = window.localStorage.getItem(KEY);
      var arr = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(arr)) return memoryIds.slice();
      var out = [];
      arr.forEach(function (id) {
        if (typeof id === 'string' && id && out.indexOf(id) === -1) out.push(id);
      });
      memoryIds = out.slice();
      return out;
    } catch (e) {
      return memoryIds.slice();
    }
  }

  function writeIds(ids) {
    memoryIds = ids.slice();
    try {
      window.localStorage.setItem(KEY, JSON.stringify(ids));
    } catch (e) { /* 저장소를 쓸 수 없으면 이 페이지의 메모리 상태만 유지 */ }
  }

  function has(id) {
    return !!id && readIds().indexOf(id) !== -1;
  }

  function toggle(id) {
    if (!id) return { saved: false, ids: readIds() };
    var ids = readIds();
    var idx = ids.indexOf(id);
    var saved = false;
    if (idx === -1) {
      ids.push(id);
      saved = true;
    } else {
      ids.splice(idx, 1);
    }
    writeIds(ids);
    return { saved: saved, ids: ids };
  }

  function syncButton(btn, ids) {
    var id = btn.getAttribute('data-bookmark-id');
    var saved = !!id && ids.indexOf(id) !== -1;
    var name = btn.getAttribute('data-bookmark-name') || '이 장소';
    btn.classList.toggle('is-saved', saved);
    btn.setAttribute('aria-pressed', saved ? 'true' : 'false');
    btn.setAttribute('aria-label', name + (saved ? ' 찜 해제' : ' 찜하기'));
    btn.title = saved ? '찜 해제' : '찜하기';
  }

  function syncButtons() {
    var ids = readIds();
    Array.prototype.forEach.call(document.querySelectorAll('[data-bookmark-id]'), function (btn) {
      syncButton(btn, ids);
    });
  }

  document.addEventListener('click', function (ev) {
    var target = ev.target;
    var btn = target && target.closest ? target.closest('[data-bookmark-id]') : null;
    if (!btn) return;
    ev.preventDefault();
    ev.stopPropagation();
    var id = btn.getAttribute('data-bookmark-id');
    if (!id) return;
    var result = toggle(id);
    syncButtons();
    try {
      document.dispatchEvent(new CustomEvent('realinfo:bookmarkchange', { detail: result }));
    } catch (e) { /* 구형 브라우저용 무음 처리 */ }
  });

  window.addEventListener('storage', function (ev) {
    if (ev.key === KEY) syncButtons();
  });
  window.addEventListener('pageshow', syncButtons);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', syncButtons);
  } else {
    syncButtons();
  }

  window.RealInfoBookmarks = {
    key: KEY,
    read: readIds,
    has: has,
    toggle: toggle,
    sync: syncButtons
  };
})();
