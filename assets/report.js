/* real-info M14 — 전용 제보 페이지(/report/)
   - 정보 수정(correction) · 사장님 제보(owner) · 삭제·권리 요청(takedown) 제보를 POST /api/reports 로 접수
   - 접수 성공 시 report_id + 1회용 delete_code 표시·복사, report_id + delete_code 로 철회(POST /api/reports/:id/withdraw)
   - 쿼리스트링 프리필: ?place=<place_id>&name=<장소명>&type=<correction|owner|takedown>
   - 사용자 입력·에러·응답 값은 전부 textContent 로만 렌더링한다(HTML 문자열 주입 금지).
   - 관리자 토큰/시크릿은 포함하지 않는다(공개 제보 API만 사용). */
(function () {
  'use strict';

  var configEl = document.getElementById('report-config');
  if (!configEl) return;
  var config = null;
  try { config = JSON.parse(configEl.textContent || '{}'); } catch (e) { config = null; }
  if (!config || !config.api_base) return;

  var API_BASE = String(config.api_base).replace(/\/+$/, '');
  var NEW_PLACE_SLUG = String(config.new_place_slug || 'new-place-request');
  /* M33 3단계: api 모드에서는 장소 검색을 D1 /api/search 로 한다(옵션 목록 임베드 없음) */
  var REPORT_DATA_MODE = (window.REAL_INFO_DATA_MODE === 'static') ? 'static' : 'api';
  var REPORT_BASE = String(config.base || '/real-info');
  var reportClearBtnEarly = document.getElementById('report-place-search-clear');
  var TOKEN_KEY = 'real_info_device_token_v1';
  var PLACE_ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  var NICKNAME_RE = /^[가-힣A-Za-z0-9_.\-]{2,16}$/;
  var REPORT_ID_RE = /^rep_[a-z0-9]+$/;
  var DELETE_CODE_RE = /^[A-Za-z0-9]{4}-?[A-Za-z0-9]{4}$/;
  var VALID_TYPES = { correction: true, owner: true, takedown: true };

  var placeNames = {};
  (config.places || []).forEach(function (p) {
    if (p && p.id) placeNames[String(p.id)] = String(p.name || '');
  });

  function toArray(list) { return Array.prototype.slice.call(list || []); }
  function cpLength(s) {
    var str = String(s || '');
    return typeof Array.from === 'function' ? Array.from(str).length : str.length;
  }

  function getDeviceToken() {
    var token = '';
    try { token = window.localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { token = ''; }
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(token)) {
      var raw = '';
      try {
        if (window.crypto && typeof window.crypto.randomUUID === 'function') {
          raw = window.crypto.randomUUID();
        }
      } catch (e) { raw = ''; }
      if (!raw) {
        raw = String(Date.now()) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
      }
      token = raw.replace(/[^A-Za-z0-9]/g, '').slice(0, 64);
      if (token.length < 8) token = (token + '00000000').slice(0, 8);
      try { window.localStorage.setItem(TOKEN_KEY, token); } catch (e) { /* noop */ }
    }
    return token;
  }

  function reportFetch(path, options) {
    var opts = options || {};
    var headers = { 'X-Device-Token': getDeviceToken() };
    var body = opts.body;
    if (opts.json !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(opts.json);
    }
    return fetch(API_BASE + path, {
      method: opts.method || 'GET',
      headers: headers,
      body: body,
      credentials: 'omit',
      cache: 'no-store'
    }).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (data) {
        return { status: res.status, ok: res.ok, data: data };
      });
    }).catch(function () {
      return { status: 0, ok: false, data: null };
    });
  }

  function parseQuery(search) {
    var out = {};
    var s = String(search || '');
    if (s.charAt(0) === '?') s = s.slice(1);
    if (!s) return out;
    var parts = s.split('&');
    for (var i = 0; i < parts.length; i++) {
      if (!parts[i]) continue;
      var eq = parts[i].indexOf('=');
      var key = eq === -1 ? parts[i] : parts[i].slice(0, eq);
      var val = eq === -1 ? '' : parts[i].slice(eq + 1);
      try { key = decodeURIComponent(key.replace(/\+/g, ' ')); } catch (e) { key = ''; }
      try { val = decodeURIComponent(val.replace(/\+/g, ' ')); } catch (e) { val = ''; }
      if (key && !Object.prototype.hasOwnProperty.call(out, key)) out[key] = val;
    }
    return out;
  }

  /* ---------------- elements ---------------- */
  var form = document.getElementById('report-form');
  if (!form) return;
  var placeSelect = document.getElementById('report-place');
  var placeContext = document.getElementById('report-place-context');
  var placeContextName = document.getElementById('report-place-context-name');
  var placeContextId = document.getElementById('report-place-context-id');
  var newPlaceHint = document.getElementById('new-place-hint');
  var nicknameRow = document.getElementById('report-nickname-row');
  var nicknameInput = document.getElementById('report-nickname');
  var contactRow = document.getElementById('report-contact-row');
  var contactInput = document.getElementById('report-contact');
  var messageInput = document.getElementById('report-message');
  var messageCount = document.getElementById('report-message-count');
  var errorEl = document.getElementById('report-error');
  var submitBtn = document.getElementById('report-submit');
  var doneBox = document.getElementById('report-done');
  var doneMsg = document.getElementById('report-done-msg');
  var reportIdEl = document.getElementById('report-id');
  var deleteCodeEl = document.getElementById('delete-code');
  var copyCodeBtn = document.getElementById('delete-code-copy');
  var copyIdBtn = document.getElementById('report-id-copy');
  var newBtn = document.getElementById('report-new-btn');
  var withdrawReportId = document.getElementById('withdraw-report-id');
  var withdrawCode = document.getElementById('withdraw-code');
  var withdrawBtn = document.getElementById('withdraw-btn');
  var withdrawMsg = document.getElementById('withdraw-msg');
  var typeRadios = toArray(document.querySelectorAll('input[name="report_type"]'));
  var authorRadios = toArray(document.querySelectorAll('input[name="author_mode"]'));
  var typeHints = toArray(document.querySelectorAll('[data-type-hint]'));

  var sending = false;
  var currentReportId = '';
  var currentDeleteCode = '';

  function checkedValue(list) {
    for (var i = 0; i < list.length; i++) {
      if (list[i].checked) return String(list[i].value || '');
    }
    return '';
  }

  function setChecked(list, value) {
    for (var i = 0; i < list.length; i++) {
      list[i].checked = (String(list[i].value) === String(value));
    }
  }

  function showError(text) {
    if (!errorEl) return;
    errorEl.textContent = text || '';
    errorEl.hidden = !text;
  }

  /* M25: 장소 <select>가 도시·동네별 <optgroup>으로 묶여 있어도 옵션을 찾는다.
     실브라우저에서는 select.options(평탄화 목록)를 쓰고, 옵션이 바로 자식인 환경에서는 children을 쓴다. */
  function selectOptions() {
    if (!placeSelect) return [];
    if (placeSelect.options && typeof placeSelect.options.length === 'number') {
      return toArray(placeSelect.options);
    }
    var out = [];
    var kids = toArray(placeSelect.children || []);
    for (var i = 0; i < kids.length; i++) {
      var k = kids[i];
      if (k && k.children && k.children.length) {
        out = out.concat(toArray(k.children));
      } else {
        out.push(k);
      }
    }
    return out;
  }

  function optionFor(value) {
    var opts = selectOptions();
    for (var i = 0; i < opts.length; i++) {
      if (opts[i] && String(opts[i].value) === String(value)) return opts[i];
    }
    return null;
  }

  function updateCount() {
    if (!messageCount) return;
    var n = cpLength(messageInput ? messageInput.value : '');
    messageCount.textContent = (n === 1000 ? '1,000' : String(n)) + ' / 1,000';
  }

  function syncTypeUI() {
    var type = checkedValue(typeRadios) || 'correction';
    for (var i = 0; i < typeHints.length; i++) {
      typeHints[i].hidden = (typeHints[i].getAttribute('data-type-hint') !== type);
    }
    if (contactRow) contactRow.hidden = (type !== 'owner');
    if (messageInput) {
      if (type === 'owner') {
        messageInput.setAttribute('placeholder', '예: 매장 전화번호가 바뀌었어요. 주차 안내도 함께 수정 부탁드립니다.');
      } else if (type === 'takedown') {
        messageInput.setAttribute('placeholder', '예: 잘못된 정보가 게시되어 있어 삭제를 요청합니다. 사유를 함께 적어 주세요.');
      } else {
        messageInput.setAttribute('placeholder', '예: 영업시간이 11시로 바뀌었어요.');
      }
    }
  }

  function syncAuthorUI() {
    var mode = checkedValue(authorRadios) || 'anonymous';
    if (nicknameRow) nicknameRow.hidden = (mode !== 'nickname');
  }

  function syncPlaceUI() {
    if (!placeSelect) return;
    var val = String(placeSelect.value || '');
    if (val && val !== NEW_PLACE_SLUG) {
      var opt = optionFor(val);
      var label = placeNames[val] || (opt ? String(opt.textContent || '') : val);
      if (placeContextName) placeContextName.textContent = label;
      if (placeContextId) placeContextId.textContent = val;
      if (placeContext) placeContext.hidden = false;
    } else if (val === NEW_PLACE_SLUG) {
      if (placeContextName) placeContextName.textContent = '목록에 없는 새 가게 추가 요청';
      if (placeContextId) placeContextId.textContent = '';
      if (placeContext) placeContext.hidden = false;
    } else if (placeContext) {
      placeContext.hidden = true;
    }
    if (newPlaceHint) newPlaceHint.hidden = (val !== NEW_PLACE_SLUG);
    if (val === NEW_PLACE_SLUG && checkedValue(typeRadios) !== 'correction') {
      setChecked(typeRadios, 'correction');
      syncTypeUI();
    }
  }

  function applyPrefill() {
    var q = parseQuery(window.location && window.location.search);
    var type = String(q.type || '').toLowerCase();
    if (VALID_TYPES[type]) setChecked(typeRadios, type);
    var place = String(q.place || '').trim();
    if (place && place.length >= 3 && place.length <= 80 && PLACE_ID_RE.test(place)) {
      if (!optionFor(place)) {
        var label = String(q.name || '').trim().slice(0, 80) || place;
        var opt = document.createElement('option');
        opt.value = place;
        opt.textContent = label;
        placeSelect.appendChild(opt);
      }
      placeSelect.value = place;
    }
    syncTypeUI();
    syncAuthorUI();
    syncPlaceUI();
    updateCount();
  }

  typeRadios.forEach(function (r) { r.addEventListener('change', syncTypeUI); });
  authorRadios.forEach(function (r) { r.addEventListener('change', syncAuthorUI); });
  if (placeSelect) placeSelect.addEventListener('change', syncPlaceUI);
  if (messageInput) messageInput.addEventListener('input', updateCount);

  function validateContact(v) {
    if (!v) return true;
    if (/^[^\s@]{1,64}@[^\s@]+\.[A-Za-z]{2,}$/.test(v)) return true;
    if (/^[0-9+\-\s().]{8,20}$/.test(v)) {
      var digits = v.replace(/[^0-9]/g, '');
      return digits.length >= 8 && digits.length <= 15;
    }
    return false;
  }

  function errorMessageFor(r) {
    var data = r.data || {};
    var err = data.error || '';
    if (r.status === 0) return '서버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
    if (r.status === 400 && err === 'blocked_content') {
      if (data.reason === 'profanity') return '욕설·비속어가 포함되어 접수할 수 없어요.';
      return '광고·홍보성 내용(링크·연락처 등)은 접수할 수 없어요.';
    }
    if (r.status === 400 && err === 'invalid_nickname') {
      return '닉네임은 2~16자, 한글·영문·숫자·_ . - 만 쓸 수 있어요.';
    }
    if (r.status === 400 && err === 'invalid_place_id') return '장소를 다시 선택해 주세요.';
    if (r.status === 400 && err === 'invalid_payload') {
      return data.message || '내용을 5~1000자로 입력해 주세요.';
    }
    if (r.status === 429) return '오늘 제보를 너무 많이 보냈어요. 내일 다시 해주세요.';
    if (r.status === 503) return '제보 기능이 아직 설정되지 않았어요. 잠시 뒤 다시 시도해 주세요.';
    return data.message || '접수하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
  }

  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (sending) return;
    showError('');
    var reportType = checkedValue(typeRadios) || 'correction';
    var authorMode = checkedValue(authorRadios) || 'anonymous';
    var placeId = placeSelect ? String(placeSelect.value || '') : '';
    var nickname = nicknameInput ? String(nicknameInput.value || '').trim() : '';
    var contact = contactInput ? String(contactInput.value || '').trim() : '';
    var message = messageInput ? String(messageInput.value || '').trim() : '';

    if (!placeId || !optionFor(placeId)) {
      showError('장소를 선택해 주세요.');
      return;
    }
    if (authorMode === 'nickname' && !NICKNAME_RE.test(nickname)) {
      showError('닉네임은 2~16자, 한글·영문·숫자·_ . - 만 쓸 수 있어요.');
      if (nicknameInput) nicknameInput.focus();
      return;
    }
    if (reportType === 'owner' && contact && !validateContact(contact)) {
      showError('연락처는 이메일 또는 전화번호 형식으로 적어 주세요.');
      if (contactInput) contactInput.focus();
      return;
    }
    var len = cpLength(message);
    if (len < 5 || len > 1000) {
      showError('내용을 5~1000자로 입력해 주세요.');
      if (messageInput) messageInput.focus();
      return;
    }

    var payload = { message: message };
    if (reportType === 'owner' && contact) payload.contact = contact;
    var body = {
      place_id: placeId,
      report_type: reportType,
      author_mode: authorMode,
      payload: payload
    };
    if (authorMode === 'nickname') body.nickname = nickname;
    /* M34.2: 허니팟(사람은 비워 둠) — 값이 채워져 보이면 서버가 조용히 성공 처리하고 저장하지 않는다 */
    var hpEl = document.getElementById('report-website-url');
    if (hpEl && hpEl.value) body.website_url = String(hpEl.value);

    sending = true;
    if (submitBtn) submitBtn.disabled = true;
    reportFetch('/api/reports', { method: 'POST', json: body }).then(function (r) {
      sending = false;
      if (submitBtn) submitBtn.disabled = false;
      var data = r.data || {};
      if (r.status === 201 && data.ok !== false) {
        currentReportId = String(data.id || '');
        currentDeleteCode = String(data.delete_code || '');
        /* M31: 익명 이용 통계 — 제보 접수 성공 1건 (실패 시 로드 안 됨 → 조용히 무시) */
        if (window.realInfoTrack) window.realInfoTrack('action', { action_key: 'report_submit' });
        if (doneMsg) doneMsg.textContent = data.message || '제보가 접수됐어요. 검수 후 반영됩니다.';
        if (reportIdEl) reportIdEl.textContent = currentReportId;
        if (deleteCodeEl) deleteCodeEl.textContent = currentDeleteCode;
        if (copyCodeBtn) copyCodeBtn.textContent = '복사';
        if (copyIdBtn) copyIdBtn.textContent = '복사';
        if (withdrawReportId) withdrawReportId.value = currentReportId;
        form.hidden = true;
        if (doneBox) doneBox.hidden = false;
        if (copyCodeBtn) copyCodeBtn.focus();
        return;
      }
      showError(errorMessageFor(r));
    });
  });

  if (newBtn) {
    newBtn.addEventListener('click', function () {
      currentReportId = '';
      currentDeleteCode = '';
      setChecked(typeRadios, 'correction');
      setChecked(authorRadios, 'anonymous');
      if (nicknameInput) nicknameInput.value = '';
      if (contactInput) contactInput.value = '';
      if (messageInput) messageInput.value = '';
      if (reportIdEl) reportIdEl.textContent = '';
      if (deleteCodeEl) deleteCodeEl.textContent = '';
      showError('');
      form.hidden = false;
      if (doneBox) doneBox.hidden = true;
      syncTypeUI();
      syncAuthorUI();
      syncPlaceUI();
      updateCount();
      if (messageInput) messageInput.focus();
    });
  }

  function copyText(text, btn) {
    if (!text) return;
    var done = function () { if (btn) btn.textContent = '복사됨'; };
    var fail = function () { if (btn) btn.textContent = '직접 복사해 주세요'; };
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(text).then(done, fail);
        return;
      }
    } catch (e) { /* noop */ }
    fail();
  }
  if (copyCodeBtn) copyCodeBtn.addEventListener('click', function () { copyText(currentDeleteCode, copyCodeBtn); });
  if (copyIdBtn) copyIdBtn.addEventListener('click', function () { copyText(currentReportId, copyIdBtn); });

  function withdrawErrorFor(r) {
    var data = r.data || {};
    if (r.status === 0) return '서버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
    if (r.status === 403) return '삭제 코드가 일치하지 않아요.';
    if (r.status === 400) return '삭제 코드 형식이 올바르지 않아요.';
    if (r.status === 404) return '해당 제보를 찾을 수 없어요. 제보 번호를 확인해 주세요.';
    if (r.status === 409) return '이미 검수를 마친 제보예요. 게시중단(권리) 요청을 이용해 주세요.';
    if (r.status === 503) return '제보 기능이 아직 설정되지 않았어요.';
    return data.message || '철회하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
  }

  if (withdrawBtn) {
    withdrawBtn.addEventListener('click', function () {
      if (!withdrawReportId || !withdrawCode) return;
      var rid = String(withdrawReportId.value || '').trim();
      var code = String(withdrawCode.value || '').trim();
      if (!rid || !REPORT_ID_RE.test(rid)) {
        if (withdrawMsg) withdrawMsg.textContent = '제보 번호를 확인해 주세요 (예: rep_0f1e2d3c4b5a6978).';
        return;
      }
      if (!code || !DELETE_CODE_RE.test(code)) {
        if (withdrawMsg) withdrawMsg.textContent = '삭제 코드를 확인해 주세요 (예: G8KK-F3R7).';
        return;
      }
      withdrawBtn.disabled = true;
      if (withdrawMsg) withdrawMsg.textContent = '';
      reportFetch('/api/reports/' + encodeURIComponent(rid) + '/withdraw', {
        method: 'POST',
        json: { delete_code: code }
      }).then(function (r) {
        var data = r.data || {};
        if (r.status === 200 && data.ok !== false) {
          if (withdrawMsg) withdrawMsg.textContent = data.message || '제보를 철회했어요.';
          return;
        }
        withdrawBtn.disabled = false;
        if (withdrawMsg) withdrawMsg.textContent = withdrawErrorFor(r);
      });
    });
  }
  if (withdrawReportId) {
    withdrawReportId.addEventListener('input', function () { if (withdrawBtn) withdrawBtn.disabled = false; });
  }
  if (withdrawCode) {
    withdrawCode.addEventListener('input', function () { if (withdrawBtn) withdrawBtn.disabled = false; });
  }

  /* ---------------- M29(P1-7): 장소 검색 입력 — 2,561개 <select> 옵션을 이름·동네로 좄힌다 ---------------- */
  var placeSearchInput = document.getElementById('report-place-search');
  var placeSearchClear = document.getElementById('report-place-search-clear');
  var placeSearchCount = document.getElementById('report-place-search-count');

  function compactPlaceQuery(s) {
    return String(s == null ? '' : s).toLowerCase().replace(/\s+/g, '');
  }

  function allOptgroups() {
    if (!placeSelect) return [];
    return toArray(placeSelect.querySelectorAll ? placeSelect.querySelectorAll('optgroup') : []);
  }

  function filterPlaceOptions() {
    if (!placeSelect || !placeSearchInput) return;
    var q = compactPlaceQuery(placeSearchInput.value || '');
    if (placeSearchClear) placeSearchClear.hidden = !placeSearchInput.value;
    var opts = selectOptions();
    var selectedVal = String(placeSelect.value || '');
    var shown = 0;
    for (var i = 0; i < opts.length; i++) {
      var opt = opts[i];
      if (!opt) continue;
      var val = String(opt.value || '');
      if (val === '' || val === NEW_PLACE_SLUG) {
        if (opt.hidden) opt.hidden = false;
        continue;
      }
      var text = compactPlaceQuery(opt.textContent || '');
      var match = !q || text.indexOf(q) !== -1 || val === selectedVal;
      opt.hidden = !match;
      if (match) shown++;
    }
    var groups = allOptgroups();
    for (var g = 0; g < groups.length; g++) {
      var grp = groups[g];
      var hasVisible = false;
      var gKids = toArray(grp.children || grp.querySelectorAll ? grp.querySelectorAll('option') : []);
      for (var c = 0; c < gKids.length; c++) {
        if (!gKids[c].hidden) { hasVisible = true; break; }
      }
      grp.hidden = !hasVisible;
    }
    if (placeSearchCount) {
      if (!q) {
        placeSearchCount.textContent = '';
        placeSearchCount.hidden = true;
      } else if (shown > 0) {
        placeSearchCount.textContent = '검색된 장소 ' + shown + '곳';
        placeSearchCount.hidden = false;
      } else {
        placeSearchCount.textContent = '검색 결과가 없어요 — 다른 가게 이름·동네로 찾아보세요.';
        placeSearchCount.hidden = false;
      }
    }
  }

  function pickFirstVisiblePlace() {
    var opts = selectOptions();
    for (var i = 0; i < opts.length; i++) {
      var opt = opts[i];
      if (!opt || opt.hidden) continue;
      var val = String(opt.value || '');
      if (val === '' || val === NEW_PLACE_SLUG) continue;
      placeSelect.value = val;
      syncPlaceUI();
      return true;
    }
    return false;
  }

  /* ---------------- M33 3단계: D1 /api/search 기반 장소 검색 ---------------- */
  var apiSearchSeq = 0;
  var apiSearchTimer = null;
  var apiSearchItems = [];

  function apiClearDynamicGroups() {
    if (!placeSelect) return;
    var groups = placeSelect.querySelectorAll ? toArray(placeSelect.querySelectorAll('optgroup[data-api-group]')) : [];
    for (var i = 0; i < groups.length; i++) {
      if (groups[i].parentNode) groups[i].parentNode.removeChild(groups[i]);
    }
    apiSearchItems = [];
  }

  function apiRenderOptions(items, total, q) {
    if (!placeSelect) return;
    var keepVal = String(placeSelect.value || '');
    var keepOpt = null;
    if (keepVal && keepVal !== NEW_PLACE_SLUG) {
      keepOpt = optionFor(keepVal);
      if (keepOpt && keepOpt.parentNode && keepOpt.parentNode.removeChild) {
        /* 선택 중인 옵션은 잠시 떼어 두었다가 맨 위에 다시 붙인다 */
        keepOpt = keepOpt.cloneNode(true);
      }
    }
    apiClearDynamicGroups();
    apiSearchItems = items || [];
    if (!q) {
      if (placeSearchCount) { placeSearchCount.textContent = ''; placeSearchCount.hidden = true; }
      return;
    }
    if (!apiSearchItems.length) {
      if (placeSearchCount) {
        placeSearchCount.textContent = '검색 결과가 없어요 — 다른 가게 이름·동네로 찾아보세요.';
        placeSearchCount.hidden = false;
      }
      return;
    }
    var grp = document.createElement('optgroup');
    grp.setAttribute('label', '검색 결과 ' + total + '곳' + (total > apiSearchItems.length ? ' (상위 ' + apiSearchItems.length + '곳)' : ''));
    grp.setAttribute('data-api-group', '1');
    var hasKeep = false;
    apiSearchItems.forEach(function (it) {
      var opt = document.createElement('option');
      opt.value = it.id;
      var label = String(it.name || '') + (it.area_short ? ' · ' + it.area_short : '');
      opt.textContent = label;
      placeNames[it.id] = label;
      if (it.id === keepVal) hasKeep = true;
      grp.appendChild(opt);
    });
    if (keepOpt && !hasKeep) {
      var kopt = document.createElement('option');
      kopt.value = keepVal;
      kopt.textContent = keepOpt.textContent || keepVal;
      grp.appendChild(kopt);
    }
    placeSelect.appendChild(grp);
    if (keepVal) placeSelect.value = keepVal;
    if (placeSearchCount) {
      placeSearchCount.textContent = '검색된 장소 ' + total + '곳';
      placeSearchCount.hidden = false;
    }
  }

  function runApiPlaceSearch(q) {
    var seq = ++apiSearchSeq;
    fetch(API_BASE + '/api/search?q=' + encodeURIComponent(q) + '&limit=20', { credentials: 'omit' })
      .then(function (res) { return res.json(); })
      .then(function (doc) {
        if (seq !== apiSearchSeq) return;
        if (String(placeSearchInput.value || '').trim() !== q) return;
        var items = (doc && doc.items) || [];
        var total = Number(doc && doc.total != null ? doc.total : items.length);
        apiRenderOptions(items, total, q);
      })
      .catch(function () {
        if (seq !== apiSearchSeq) return;
        if (placeSearchCount) {
          placeSearchCount.textContent = '장소를 검색하지 못했어요. 잠시 후 다시 시도해 주세요.';
          placeSearchCount.hidden = false;
        }
      });
  }

  function onPlaceSearchInput() {
    if (!placeSearchInput) return;
    var q = String(placeSearchInput.value || '').trim();
    if (placeSearchClear) placeSearchClear.hidden = !placeSearchInput.value;
    if (REPORT_DATA_MODE !== 'api') { filterPlaceOptions(); return; }
    if (apiSearchTimer) window.clearTimeout(apiSearchTimer);
    if (!q) { apiSearchSeq++; apiRenderOptions([], 0, ''); return; }
    apiSearchTimer = window.setTimeout(function () { runApiPlaceSearch(q); }, 180);
  }

  function onPlaceSearchClear() {
    if (!placeSearchInput) return;
    placeSearchInput.value = '';
    placeSearchInput.focus();
    if (placeSearchClear) placeSearchClear.hidden = true;
    if (REPORT_DATA_MODE !== 'api') { filterPlaceOptions(); return; }
    if (apiSearchTimer) window.clearTimeout(apiSearchTimer);
    apiSearchSeq++;
    apiRenderOptions([], 0, '');
  }

  if (placeSearchInput) {
    placeSearchInput.addEventListener('input', onPlaceSearchInput);
    placeSearchInput.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && placeSearchInput.value) {
        placeSearchInput.value = '';
        onPlaceSearchClear();
      } else if (ev.key === 'Enter') {
        ev.preventDefault();
        pickFirstVisiblePlace();
      }
    });
  }
  if (placeSearchClear) {
    placeSearchClear.addEventListener('click', onPlaceSearchClear);
  }

  /* static 롤백 + M33 빌드(옵션 목록 없음): 공개 JSON 으로 옵션을 채운 뒤 옛 필터를 쓴다 */
  function loadStaticReportOptions() {
    if (REPORT_DATA_MODE !== 'static' || !placeSelect) return;
    if (selectOptions().length > 2) return;
    fetch(REPORT_BASE + '/data/places.public.json', { credentials: 'omit' })
      .then(function (r) { return r.json(); })
      .then(function (doc) {
        var groups = {};
        ((doc && doc.places) || []).forEach(function (it) {
          var key = it.area_name || '기타';
          if (!groups[key]) groups[key] = [];
          groups[key].push(it);
        });
        Object.keys(groups).forEach(function (key) {
          var grp = document.createElement('optgroup');
          grp.setAttribute('label', key);
          groups[key].forEach(function (it) {
            var opt = document.createElement('option');
            opt.value = it.id;
            opt.textContent = String(it.name || '') + (it.area_short ? ' · ' + it.area_short : '');
            placeNames[it.id] = it.name || '';
            grp.appendChild(opt);
          });
          placeSelect.appendChild(grp);
        });
        filterPlaceOptions();
      })
      .catch(function () { /* noop */ });
  }

  applyPrefill();
  if (REPORT_DATA_MODE === 'api') {
    if (placeSearchCount) placeSearchCount.hidden = true;
  } else {
    filterPlaceOptions();
    loadStaticReportOptions();
  }
})();
