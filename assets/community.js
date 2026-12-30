/* real-info M12/M13 — 실시간 커뮤니티(D1 API) 연동
   - 장소 상세: 스펙 박스 안 인라인 👍/👎 평가(맞아요/달라요) + 태그 평가 한 줄,
     최근 반영 이력(changelog), 정보·사장님 제보 모달
   - 목록(/matjip/): 이달의 기여 닉네임 TOP 10 (비어 있으면 숨김)
   - 사용자 입력·닉네임·로그는 전부 textContent 로만 렌더링한다(HTML 문자열 주입 금지).
   - 관리자 토큰/시크릿은 절대 포함하지 않는다(공개 GET·투표·제보만 사용). */
(function () {
  'use strict';

  var configEl = document.getElementById('community-config');
  if (!configEl) return;
  var config = null;
  try { config = JSON.parse(configEl.textContent || '{}'); } catch (e) { config = null; }
  if (!config || !config.api_base) return;

  var API_BASE = String(config.api_base).replace(/\/+$/, '');
  var TOKEN_KEY = 'real_info_device_token_v1';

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

  function communityFetch(path, options) {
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

  function fmtYm(iso) {
    if (!iso) return '';
    var t = new Date(iso);
    if (isNaN(t.getTime())) return '';
    var kst = new Date(t.getTime() + 9 * 60 * 60 * 1000);
    var m = kst.getUTCMonth() + 1;
    return kst.getUTCFullYear() + '.' + (m < 10 ? '0' + m : String(m));
  }

  /* ---------------- 장소 상세: 스펙 박스 인라인 👍/👎 평가 + 반영 이력 ---------------- */
  function initPlace() {
    var placeId = config.place_id;
    if (!placeId) return;
    var groups = Array.prototype.slice.call(document.querySelectorAll('[data-vote-group]'));
    var fallback = document.getElementById('community-fallback');
    var changelogBox = document.getElementById('community-changelog');
    var changelogList = document.getElementById('community-changelog-list');
    var state = { votes: {} };

    function groupKey(group) {
      return group.getAttribute('data-vote-group') || '';
    }

    function setMsg(group, text, isError) {
      var msg = group.querySelector('[data-vote-msg]');
      if (!msg) return;
      msg.textContent = text || '';
      msg.classList.toggle('is-error', !!isError);
    }

    function setCount(group, kind, n) {
      var el = group.querySelector('[data-count="' + kind + '"]');
      if (!el) return;
      el.textContent = n > 0 ? String(n) : '';
    }

    function renderVote(target) {
      groups.forEach(function (group) {
        if (groupKey(group) !== target) return;
        var v = state.votes[target];
        var yes = v ? (v.yes || 0) : 0;
        var no = v ? (v.no || 0) : 0;
        setCount(group, 'yes', yes);
        setCount(group, 'no', no);
        var recheckEl = group.querySelector('[data-recheck-for]');
        var needRecheck = !!(v && (v.needs_recheck || no >= 2 || (v.disagree || 0) >= 2));
        if (recheckEl) recheckEl.hidden = !needRecheck;
        group.classList.toggle('needs-recheck', needRecheck);
      });
    }

    function renderAllVotes() {
      groups.forEach(function (group) { renderVote(groupKey(group)); });
    }

    function setGroupDisabled(group, disabled) {
      Array.prototype.forEach.call(group.querySelectorAll('.thumb-btn[data-vote]'), function (btn) {
        btn.disabled = !!disabled;
      });
    }

    function setPressed(group, pressedBtn) {
      Array.prototype.forEach.call(group.querySelectorAll('.thumb-btn[data-vote]'), function (btn) {
        btn.setAttribute('aria-pressed', btn === pressedBtn ? 'true' : 'false');
      });
    }

    function renderChangelog(items) {
      if (!changelogBox || !changelogList) return;
      while (changelogList.firstChild) changelogList.removeChild(changelogList.firstChild);
      if (!items || !items.length) {
        changelogBox.hidden = true;
        return;
      }
      items.forEach(function (item) {
        var li = document.createElement('li');
        var main = document.createElement('span');
        main.className = 'changelog-summary';
        main.textContent = item.summary || '';
        var meta = document.createElement('span');
        meta.className = 'changelog-meta';
        var parts = [];
        if (item.source_label) parts.push(item.source_label);
        var ym = fmtYm(item.created_at);
        if (ym) parts.push(ym);
        meta.textContent = parts.join(' · ');
        li.appendChild(main);
        li.appendChild(meta);
        changelogList.appendChild(li);
      });
      changelogBox.hidden = false;
    }

    function updateFromCounts(target, counts) {
      if (!counts) return;
      state.votes[target] = {
        yes: counts.yes || 0,
        no: counts.no || 0,
        disagree: counts.disagree || 0,
        needs_recheck: !!counts.needs_recheck
      };
      renderVote(target);
    }

    function loadCommunity() {
      communityFetch('/api/places/' + encodeURIComponent(placeId) + '/community').then(function (r) {
        if (!r.ok || !r.data || r.data.ok === false) {
          if (fallback) fallback.hidden = false;
          renderAllVotes();
          return;
        }
        state.votes = r.data.votes || {};
        renderAllVotes();
        renderChangelog(r.data.changelog || []);
      });
    }

    groups.forEach(function (group) {
      var target = groupKey(group);
      Array.prototype.forEach.call(group.querySelectorAll('.thumb-btn[data-vote]'), function (btn) {
        btn.addEventListener('click', function () {
          if (btn.disabled) return;
          var verdict = btn.getAttribute('data-vote');
          setGroupDisabled(group, true);
          setMsg(group, '', false);
          communityFetch('/api/votes', {
            method: 'POST',
            json: { place_id: placeId, target_key: target, verdict: verdict }
          }).then(function (r) {
            var data = r.data || {};
            if (r.status === 201 && data.ok !== false) {
              updateFromCounts(target, data.counts);
              group.classList.add('is-voted');
              setPressed(group, btn);
              setMsg(group, '평가가 저장됐어요.', false);
              return;
            }
            if (r.status === 409 && data.error === 'already_voted') {
              setMsg(group, '오늘은 이미 평가했어요', false);
              return;
            }
            if (r.status === 429) {
              setMsg(group, '오늘 너무 많이 평가했어요. 내일 다시 해주세요.', true);
              setGroupDisabled(group, false);
              return;
            }
            setMsg(group, data.message || '평가를 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.', true);
            setGroupDisabled(group, false);
          });
        });
      });
      renderVote(target);
    });

    loadCommunity();
    initReportModal(placeId);
  }

  /* ---------------- 장소 상세: 제보 모달 ---------------- */
  function initReportModal(placeId) {
    var modal = document.getElementById('report-modal');
    var form = document.getElementById('report-form');
    if (!modal || !form) return;
    var nicknameRow = document.getElementById('rf-nickname-row');
    var nicknameInput = document.getElementById('rf-nickname');
    var contactRow = document.getElementById('rf-contact-row');
    var contactInput = document.getElementById('rf-contact');
    var messageInput = document.getElementById('rf-message');
    var errorEl = document.getElementById('rf-error');
    var submitBtn = document.getElementById('rf-submit');
    var doneBox = document.getElementById('report-done');
    var doneMsg = document.getElementById('report-done-msg');
    var deleteCodeEl = document.getElementById('delete-code');
    var copyBtn = document.getElementById('delete-code-copy');
    var doneCloseBtn = document.getElementById('report-done-close');
    var withdrawBox = document.getElementById('withdraw-box');
    var withdrawInput = document.getElementById('withdraw-code');
    var withdrawBtn = document.getElementById('withdraw-btn');
    var withdrawMsg = document.getElementById('withdraw-msg');
    var lastFocus = null;
    var currentReportId = null;
    var currentDeleteCode = '';
    var sending = false;

    function checkedValue(name) {
      var el = form.querySelector('input[name="' + name + '"]:checked');
      return el ? el.value : '';
    }

    function syncFields() {
      var authorMode = checkedValue('author_mode');
      var reportType = checkedValue('report_type');
      if (nicknameRow) nicknameRow.hidden = authorMode !== 'nickname';
      if (contactRow) contactRow.hidden = reportType !== 'owner';
    }

    function showError(text) {
      if (!errorEl) return;
      errorEl.textContent = text || '';
      errorEl.hidden = !text;
    }

    function openModal(type) {
      lastFocus = document.activeElement;
      var wantType = type === 'owner' ? 'owner' : 'correction';
      var typeRadio = form.querySelector('input[name="report_type"][value="' + wantType + '"]');
      if (typeRadio) typeRadio.checked = true;
      var anonRadio = form.querySelector('input[name="author_mode"][value="anonymous"]');
      if (anonRadio) anonRadio.checked = true;
      form.reset();
      if (typeRadio) typeRadio.checked = true;
      if (anonRadio) anonRadio.checked = true;
      showError('');
      form.hidden = false;
      if (doneBox) doneBox.hidden = true;
      modal.hidden = false;
      syncFields();
      if (messageInput) messageInput.focus();
    }

    function resetModal() {
      form.reset();
      showError('');
      form.hidden = false;
      if (doneBox) doneBox.hidden = true;
      if (deleteCodeEl) deleteCodeEl.textContent = '';
      if (withdrawInput) withdrawInput.value = '';
      if (withdrawMsg) withdrawMsg.textContent = '';
      if (withdrawBtn) withdrawBtn.disabled = false;
      if (withdrawBox) withdrawBox.open = false;
      currentReportId = null;
      currentDeleteCode = '';
      modal.hidden = true;
      if (lastFocus && typeof lastFocus.focus === 'function') {
        try { lastFocus.focus(); } catch (e) { /* noop */ }
      }
    }

    function closeModal() {
      if (!modal.hidden && currentDeleteCode && doneBox && !doneBox.hidden) {
        var ok = window.confirm('삭제 코드를 저장하셨나요? 코드는 다시 보여 드리지 않아요. 그래도 닫을까요?');
        if (!ok) return;
      }
      resetModal();
    }

    Array.prototype.forEach.call(document.querySelectorAll('[data-report-open]'), function (btn) {
      btn.addEventListener('click', function () {
        openModal(btn.getAttribute('data-report-open'));
      });
    });
    Array.prototype.forEach.call(modal.querySelectorAll('[data-report-close]'), function (el) {
      el.addEventListener('click', closeModal);
    });
    if (doneCloseBtn) doneCloseBtn.addEventListener('click', closeModal);
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && !modal.hidden) closeModal();
    });
    form.addEventListener('change', function (ev) {
      if (ev.target && (ev.target.name === 'author_mode' || ev.target.name === 'report_type')) {
        syncFields();
      }
    });

    function errorMessageFor(r) {
      var data = r.data || {};
      var err = data.error || '';
      if (r.status === 400 && err === 'blocked_content') {
        if (data.reason === 'profanity') return '욕설·비속어가 포함되어 접수할 수 없어요.';
        return '광고·홍보성 내용(링크·연락처 등)은 접수할 수 없어요.';
      }
      if (r.status === 400 && err === 'invalid_nickname') {
        return '닉네임은 2~16자, 한글·영문·숫자·_ . - 만 쓸 수 있어요.';
      }
      if (r.status === 400 && err === 'invalid_payload') {
        return '내용을 5~1000자로 입력해 주세요.';
      }
      if (r.status === 429) {
        return '오늘 제보를 너무 많이 보냈어요. 내일 다시 해주세요.';
      }
      return data.message || '접수하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
    }

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      if (sending) return;
      showError('');
      var reportType = checkedValue('report_type') || 'correction';
      var authorMode = checkedValue('author_mode') || 'anonymous';
      var nickname = nicknameInput ? nicknameInput.value.trim() : '';
      var contact = contactInput ? contactInput.value.trim() : '';
      var message = messageInput ? messageInput.value.trim() : '';
      if (authorMode === 'nickname' && !/^[가-힣A-Za-z0-9_.\-]{2,16}$/.test(nickname)) {
        showError('닉네임은 2~16자, 한글·영문·숫자·_ . - 만 쓸 수 있어요.');
        if (nicknameInput) nicknameInput.focus();
        return;
      }
      if (message.length < 5 || message.length > 1000) {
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

      sending = true;
      if (submitBtn) submitBtn.disabled = true;
      communityFetch('/api/reports', { method: 'POST', json: body }).then(function (r) {
        sending = false;
        if (submitBtn) submitBtn.disabled = false;
        var data = r.data || {};
        if (r.status === 201 && data.ok !== false) {
          currentReportId = data.id || null;
          currentDeleteCode = data.delete_code || '';
          /* M31: 익명 이용 통계 — 제보 접수 성공 1건 */
          if (window.realInfoTrack) window.realInfoTrack('action', { action_key: 'report_submit' });
          if (doneMsg) doneMsg.textContent = data.message || '제보가 접수됐어요. 검수 후 반영됩니다.';
          if (deleteCodeEl) deleteCodeEl.textContent = currentDeleteCode;
          form.hidden = true;
          if (doneBox) doneBox.hidden = false;
          if (withdrawBox) withdrawBox.open = false;
          if (copyBtn) {
            copyBtn.textContent = '복사';
            copyBtn.focus();
          }
          return;
        }
        showError(errorMessageFor(r));
      });
    });

    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        if (!currentDeleteCode) return;
        var done = function () { copyBtn.textContent = '복사됨'; };
        try {
          if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            navigator.clipboard.writeText(currentDeleteCode).then(done, function () {
              copyBtn.textContent = '직접 복사해 주세요';
            });
          } else {
            copyBtn.textContent = '직접 복사해 주세요';
          }
        } catch (e) {
          copyBtn.textContent = '직접 복사해 주세요';
        }
      });
    }

    if (withdrawBtn) {
      withdrawBtn.addEventListener('click', function () {
        if (!currentReportId) return;
        var code = withdrawInput ? withdrawInput.value.trim() : '';
        if (!code) {
          if (withdrawMsg) withdrawMsg.textContent = '삭제 코드를 입력해 주세요.';
          return;
        }
        withdrawBtn.disabled = true;
        if (withdrawMsg) withdrawMsg.textContent = '';
        communityFetch('/api/reports/' + encodeURIComponent(currentReportId) + '/withdraw', {
          method: 'POST',
          json: { delete_code: code }
        }).then(function (r) {
          var data = r.data || {};
          if (r.status === 200 && data.ok !== false) {
            if (withdrawMsg) withdrawMsg.textContent = '제보를 철회했어요.';
            return;
          }
          withdrawBtn.disabled = false;
          if (r.status === 403 || r.status === 400) {
            if (withdrawMsg) withdrawMsg.textContent = '삭제 코드가 일치하지 않아요.';
            return;
          }
          if (r.status === 409) {
            if (withdrawMsg) withdrawMsg.textContent = '이미 검수를 마친 제보예요. 게시중단 요청을 이용해 주세요.';
            return;
          }
          if (withdrawMsg) withdrawMsg.textContent = data.message || '철회하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
        });
      });
    }
  }

  /* ---------------- 목록(/matjip/): 이달의 기여 닉네임 TOP 10 ---------------- */
  function initLeaderboard() {
    var section = document.getElementById('leaderboard');
    var list = document.getElementById('leaderboard-list');
    var heading = document.getElementById('leaderboard-heading');
    if (!section || !list) return;
    communityFetch('/api/leaderboard').then(function (r) {
      if (!r.ok || !r.data || r.data.ok === false) return;
      var items = r.data.items || [];
      if (!items.length) { section.hidden = true; return; }
      var monthLabel = r.data.month_label || '';
      if (heading) {
        heading.textContent = (monthLabel ? monthLabel + ' ' : '') + '기여 닉네임 TOP ' + items.length;
      }
      while (list.firstChild) list.removeChild(list.firstChild);
      items.forEach(function (it) {
        var li = document.createElement('li');
        li.className = 'leaderboard-item';
        var rank = document.createElement('span');
        rank.className = 'lb-rank';
        rank.textContent = String(it.rank);
        var nick = document.createElement('span');
        nick.className = 'lb-nick';
        nick.textContent = it.nickname || '';
        var meta = document.createElement('span');
        meta.className = 'lb-meta';
        meta.textContent = '승인 ' + (it.approved_count || 0) + '건 (제보 ' + (it.reports || 0) + ' · 사진 ' + (it.photos || 0) + ')';
        li.appendChild(rank);
        li.appendChild(nick);
        li.appendChild(meta);
        list.appendChild(li);
      });
      section.hidden = false;
    });
  }

  if (config.mode === 'leaderboard') {
    initLeaderboard();
  } else {
    initPlace();
  }
})();
