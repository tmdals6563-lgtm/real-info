/* real-info M15 — 전용 관리자 페이지(/admin/)
   - 로그인(M15): 아이디 + 비밀번호를 POST /api/admin/login 으로 보내고, 서버가 발급한 8시간 만료 세션 토큰만
     sessionStorage 에 보관한다(탭 닫으면 삭제). "로그아웃" 은 POST /api/admin/logout 후 세션을 지운다.
   - 아이디·비밀번호·토큰은 HTML·JS·저장소 어디에도 하드코딩하지 않는다.
   - 401 이면 즉시 세션을 지우고 로그인 화면으로 돌아간다.
   - 제보 검수(목록·상태 필터·승인/반려·changelog 요약/출처/메모), 사장님 인증 검수(승인/반려)
   - API 응답·사용자 입력(제보 내용·닉네임·연락처·메모)은 전부 textContent 로만 렌더링한다(HTML 문자열 주입 금지). */
(function () {
  'use strict';

  var configEl = document.getElementById('admin-config');
  if (!configEl) return;
  var config = null;
  try { config = JSON.parse(configEl.textContent || '{}'); } catch (e) { config = null; }
  if (!config || !config.api_base) return;

  var API_BASE = String(config.api_base).replace(/\/+$/, '');
  var TOKEN_KEY = 'real_info_admin_token_v1';
  var REPORT_LIMIT = 50;
  var APPROVED_PAGE = 100;
  var APPROVED_MAX_PAGES = 10;
  var REPORT_TYPE_LABELS = {
    correction: '정보 수정 제보',
    owner: '사장님 제보',
    photo: '사진 관련 제보',
    takedown: '게시중단 요청'
  };
  var REPORT_STATUS_LABELS = { pending: '대기', approved: '승인', rejected: '반려' };
  var CLAIM_PROOF_LABELS = {
    business_registration: '사업자등록증',
    phone_callback: '전화 콜백',
    other: '기타'
  };
  var CLAIM_STATUS_LABELS = { pending: '대기', verified: '승인', rejected: '반려' };

  var placeNames = {};
  (config.places || []).forEach(function (p) {
    if (p && p.id) placeNames[String(p.id)] = String(p.name || '');
  });

  function toArray(list) { return Array.prototype.slice.call(list || []); }

  /* ---------------- elements ---------------- */
  var loginBox = document.getElementById('admin-login');
  var loginForm = document.getElementById('admin-login-form');
  var usernameInput = document.getElementById('admin-username');
  var passwordInput = document.getElementById('admin-password');
  var loginBtn = document.getElementById('admin-login-btn');
  var loginError = document.getElementById('admin-login-error');
  var dashboard = document.getElementById('admin-dashboard');
  var logoutBtn = document.getElementById('admin-logout-btn');
  var refreshBtn = document.getElementById('admin-refresh-btn');
  var statPendingReports = document.getElementById('stat-pending-reports');
  var statApprovedReports = document.getElementById('stat-approved-reports');
  var statPendingClaims = document.getElementById('stat-pending-claims');
  var overviewMeta = document.getElementById('admin-overview-meta');
  var tabBtns = toArray(document.querySelectorAll('[data-admin-tab]'));
  var panelReports = document.getElementById('panel-reports');
  var panelClaims = document.getElementById('panel-claims');
  var statusBtns = toArray(document.querySelectorAll('[data-report-status]'));
  var reportListMsg = document.getElementById('report-list-msg');
  var reportList = document.getElementById('report-list');
  var reportMore = document.getElementById('report-more');
  var claimsListMsg = document.getElementById('claims-list-msg');
  var claimsList = document.getElementById('claims-list');

  if (!loginForm || !dashboard) return;

  var state = {
    token: '',
    tab: 'reports',
    reportStatus: 'pending',
    reportOffset: 0,
    reportLoading: false
  };

  /* ---------------- auth (sessionStorage only) ---------------- */
  function readStoredToken() {
    try { return String(window.sessionStorage.getItem(TOKEN_KEY) || ''); } catch (e) { return ''; }
  }
  function storeToken(token) {
    try { window.sessionStorage.setItem(TOKEN_KEY, token); } catch (e) { /* noop */ }
  }
  function clearStoredToken() {
    try { window.sessionStorage.removeItem(TOKEN_KEY); } catch (e) { /* noop */ }
  }

  function adminFetch(path, options) {
    var opts = options || {};
    var headers = { 'Authorization': 'Bearer ' + state.token };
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

  /* 로그인·로그아웃은 Authorization 헤더 없이 호출한다(아이디·비밀번호는 요청 본문으로만 전송). */
  function authEndpointFetch(path, json) {
    return fetch(API_BASE + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(json || {}),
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

  /* ---------------- view helpers ---------------- */
  function showLoginError(text) {
    if (!loginError) return;
    loginError.textContent = text || '';
    loginError.hidden = !text;
  }
  function showLogin(text) {
    if (loginBox) loginBox.hidden = false;
    dashboard.hidden = true;
    if (usernameInput) usernameInput.value = '';
    if (passwordInput) passwordInput.value = '';
    showLoginError(text || '');
  }
  function showDashboard() {
    if (loginBox) loginBox.hidden = true;
    dashboard.hidden = false;
    showLoginError('');
  }
  function signOut(text) {
    state.token = '';
    clearStoredToken();
    showLogin(text || '');
  }
  function handleUnauthorized(r) {
    if (r && r.status === 401) {
      signOut('로그인이 만료되었어요. 다시 로그인해 주세요.');
      return true;
    }
    return false;
  }
  function errorText(r, fallback) {
    var data = (r && r.data) || {};
    if (r && r.status === 0) return '서버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
    if (r && r.status === 503) return '관리자 기능이 아직 설정되지 않았어요.';
    return data.message || fallback;
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }
  function clearChildren(node) {
    if (!node) return;
    while (node.firstChild) node.removeChild(node.firstChild);
  }
  function fmtDateTime(iso) {
    if (!iso) return '';
    var t = new Date(iso);
    if (isNaN(t.getTime())) return '';
    var kst = new Date(t.getTime() + 9 * 60 * 60 * 1000);
    function pad(n) { return n < 10 ? '0' + n : String(n); }
    return kst.getUTCFullYear() + '.' + pad(kst.getUTCMonth() + 1) + '.' + pad(kst.getUTCDate()) +
      ' ' + pad(kst.getUTCHours()) + ':' + pad(kst.getUTCMinutes());
  }
  function setStat(node, value) {
    if (!node) return;
    if (typeof value === 'number' && isFinite(value)) node.textContent = String(value);
    else if (typeof value === 'string' && value) node.textContent = value;
    else node.textContent = '-';
  }
  function bumpStat(node, delta) {
    if (!node) return;
    var n = parseInt(String(node.textContent || '').replace(/[^0-9]/g, ''), 10);
    if (isNaN(n)) return;
    node.textContent = String(Math.max(0, n + delta));
  }
  function placeLabel(placeId) {
    var pid = String(placeId || '');
    var name = placeNames[pid];
    return name ? (name + ' (' + pid + ')') : pid;
  }
  function statusBadgeClass(status) {
    if (status === 'approved' || status === 'verified') return 'admin-badge is-approved';
    if (status === 'rejected') return 'admin-badge is-rejected';
    return 'admin-badge is-pending';
  }
  function infoRow(label, value) {
    var row = el('p', 'admin-row');
    row.appendChild(el('span', 'admin-row-label', label));
    row.appendChild(el('span', 'admin-row-value', (value === undefined || value === null) ? '' : String(value)));
    return row;
  }
  function infoRowBlock(label, value) {
    var row = el('div', 'admin-row admin-row-block');
    row.appendChild(el('span', 'admin-row-label', label));
    row.appendChild(el('span', 'admin-row-value admin-message', (value === undefined || value === null) ? '' : String(value)));
    return row;
  }
  function inputField(labelText, fieldName, placeholder) {
    var wrap = el('label', 'admin-field');
    wrap.appendChild(el('span', 'rf-label', labelText));
    var input = document.createElement('input');
    input.className = 'rf-input admin-input';
    input.setAttribute('type', 'text');
    input.setAttribute('data-field', fieldName);
    if (placeholder) input.setAttribute('placeholder', placeholder);
    input.value = '';
    wrap.appendChild(input);
    return { row: wrap, input: input };
  }

  /* ---------------- overview / stats ---------------- */
  function renderOverview(data) {
    var counts = (data && data.counts) || {};
    setStat(statPendingReports, counts.pending_reports);
    setStat(statPendingClaims, counts.pending_owner_claims);
    if (overviewMeta) {
      var parts = [];
      if (counts.changelog !== undefined) parts.push('반영 이력 ' + counts.changelog + '건');
      if (counts.pending_photos !== undefined) parts.push('대기 사진 ' + counts.pending_photos + '건');
      overviewMeta.textContent = parts.join(' · ');
    }
  }

  function loadApprovedCount() {
    var total = 0;
    var pages = 0;
    function step(offset) {
      adminFetch('/api/admin/reports?status=approved&limit=' + APPROVED_PAGE + '&offset=' + offset)
        .then(function (r) {
          if (handleUnauthorized(r)) return;
          if (r.status !== 200 || !r.data || r.data.ok === false) {
            if (pages === 0) setStat(statApprovedReports, null);
            return;
          }
          var items = r.data.items || [];
          total += items.length;
          pages += 1;
          if (items.length >= APPROVED_PAGE && pages < APPROVED_MAX_PAGES) {
            step(offset + items.length);
            return;
          }
          setStat(statApprovedReports, (pages >= APPROVED_MAX_PAGES && items.length >= APPROVED_PAGE) ? '1,000+' : total);
        });
    }
    step(0);
  }

  /* ---------------- reports ---------------- */
  function loadReports(reset) {
    if (state.reportLoading) return;
    if (reset) {
      state.reportOffset = 0;
      clearChildren(reportList);
      if (reportMore) reportMore.hidden = true;
      if (reportListMsg) reportListMsg.textContent = '불러오는 중…';
    }
    state.reportLoading = true;
    var url = '/api/admin/reports?status=' + encodeURIComponent(state.reportStatus) +
      '&limit=' + REPORT_LIMIT + '&offset=' + state.reportOffset;
    adminFetch(url).then(function (r) {
      state.reportLoading = false;
      if (handleUnauthorized(r)) return;
      if (r.status !== 200 || !r.data || r.data.ok === false) {
        if (reportListMsg) reportListMsg.textContent = errorText(r, '제보 목록을 불러오지 못했어요.');
        return;
      }
      var items = r.data.items || [];
      state.reportOffset += items.length;
      items.forEach(function (item) {
        if (reportList) reportList.appendChild(buildReportItem(item));
      });
      if (reportMore) reportMore.hidden = !(items.length >= REPORT_LIMIT);
      if (reportListMsg) {
        var empty = !reportList || !reportList.firstChild;
        reportListMsg.textContent = empty ? '표시할 제보가 없어요.' : '';
      }
    });
  }

  function buildReportItem(item) {
    var id = String(item.id || '');
    var status = String(item.status || 'pending');
    var type = String(item.report_type || '');
    var typeLabel = REPORT_TYPE_LABELS[type] || type;
    var authorLabel = item.author_mode === 'nickname' ? ('닉네임 ' + String(item.nickname || '')) : '익명';
    var li = el('li', 'admin-item');
    li.setAttribute('data-report-id', id);
    li.setAttribute('data-report-status', status);

    var details = el('details', 'admin-details');
    var summary = el('summary', 'admin-summary');
    var badge = el('span', statusBadgeClass(status), REPORT_STATUS_LABELS[status] || status);
    summary.appendChild(badge);
    summary.appendChild(el('span', 'admin-title',
      '[' + typeLabel + '] ' + (placeNames[String(item.place_id)] || String(item.place_id || '')) + ' · ' + authorLabel));
    summary.appendChild(el('span', 'admin-date', fmtDateTime(item.created_at)));
    details.appendChild(summary);

    var body = el('div', 'admin-body');
    body.appendChild(infoRow('제보 번호', id));
    body.appendChild(infoRow('장소', placeLabel(item.place_id)));
    body.appendChild(infoRow('유형', typeLabel));
    body.appendChild(infoRow('작성자', authorLabel));
    body.appendChild(infoRow('접수일', fmtDateTime(item.created_at)));
    var payload = item.payload || {};
    body.appendChild(infoRowBlock('내용', String(payload.message || '')));
    if (payload.contact) body.appendChild(infoRow('연락처', String(payload.contact)));
    if (item.reviewed_at) body.appendChild(infoRow('검수일', fmtDateTime(item.reviewed_at)));
    if (item.admin_note) body.appendChild(infoRow('관리자 메모', String(item.admin_note)));

    var holder = el('div', 'admin-review-holder');
    if (status === 'pending') {
      holder.appendChild(buildReportReviewForm(item, function (newStatus, data) {
        item.status = newStatus;
        item.reviewed_at = data.reviewed_at || '';
        badge.className = statusBadgeClass(newStatus);
        badge.textContent = REPORT_STATUS_LABELS[newStatus] || newStatus;
        li.setAttribute('data-report-status', newStatus);
        clearChildren(holder);
        holder.appendChild(el('p', 'admin-item-msg',
          newStatus === 'approved' ? '승인 완료 — 반영 이력에 기록했어요.' : '반려 완료'));
        if (newStatus === 'approved' && data.changelog) {
          var cl = data.changelog;
          holder.appendChild(infoRow('반영 이력', String(cl.summary || '') + ' · ' + String(cl.source_label || '')));
        }
        bumpStat(statPendingReports, -1);
        if (newStatus === 'approved') bumpStat(statApprovedReports, 1);
      }));
    }
    body.appendChild(holder);
    details.appendChild(body);
    li.appendChild(details);
    return li;
  }

  function buildReportReviewForm(item, onReviewed) {
    var id = String(item.id || '');
    var box = el('div', 'admin-review');
    var summaryField = inputField('changelog 요약', 'summary', '비우면 기본 문구로 반영됩니다');
    var sourceField = inputField('출처 라벨', 'source_label', '비우면 기본 라벨로 반영됩니다');
    var noteField = inputField('관리자 메모', 'note', '선택 · 비공개 메모');
    box.appendChild(summaryField.row);
    box.appendChild(sourceField.row);
    box.appendChild(noteField.row);
    var actions = el('div', 'action-bar');
    var approveBtn = el('button', 'btn btn-primary btn-sm', '승인');
    approveBtn.setAttribute('type', 'button');
    approveBtn.setAttribute('data-review-action', 'approve');
    var rejectBtn = el('button', 'btn btn-outline btn-sm', '반려');
    rejectBtn.setAttribute('type', 'button');
    rejectBtn.setAttribute('data-review-action', 'reject');
    actions.appendChild(approveBtn);
    actions.appendChild(rejectBtn);
    box.appendChild(actions);
    var msg = el('p', 'admin-item-msg');
    msg.setAttribute('role', 'status');
    box.appendChild(msg);

    function submit(action) {
      if (approveBtn.disabled || rejectBtn.disabled) return;
      approveBtn.disabled = true;
      rejectBtn.disabled = true;
      msg.textContent = '';
      var payload = { action: action };
      var s = String(summaryField.input.value || '').trim();
      var sl = String(sourceField.input.value || '').trim();
      var nt = String(noteField.input.value || '').trim();
      if (action === 'approve') {
        if (s) payload.summary = s;
        if (sl) payload.source_label = sl;
      }
      if (nt) payload.note = nt;
      adminFetch('/api/admin/reports/' + encodeURIComponent(id) + '/review', { method: 'POST', json: payload })
        .then(function (r) {
          if (handleUnauthorized(r)) return;
          var data = r.data || {};
          if (r.status === 200 && data.ok !== false) {
            onReviewed(action === 'approve' ? 'approved' : 'rejected', data);
            return;
          }
          approveBtn.disabled = false;
          rejectBtn.disabled = false;
          if (r.status === 409) {
            msg.textContent = '이미 검수한 제보예요. 새로고침하면 최신 상태로 보여요.';
            return;
          }
          msg.textContent = errorText(r, '검수 결과를 저장하지 못했어요.');
        });
    }
    approveBtn.addEventListener('click', function () { submit('approve'); });
    rejectBtn.addEventListener('click', function () { submit('reject'); });
    return box;
  }

  /* ---------------- owner claims ---------------- */
  function loadClaims() {
    if (!claimsList) return;
    if (claimsListMsg) claimsListMsg.textContent = '불러오는 중…';
    adminFetch('/api/admin/owner-claims?status=pending&limit=50&offset=0').then(function (r) {
      if (handleUnauthorized(r)) return;
      if (r.status !== 200 || !r.data || r.data.ok === false) {
        if (claimsListMsg) claimsListMsg.textContent = errorText(r, '사장님 인증 신청을 불러오지 못했어요.');
        return;
      }
      var items = r.data.items || [];
      clearChildren(claimsList);
      items.forEach(renderClaimItem);
      if (claimsListMsg) {
        claimsListMsg.textContent = items.length === 0 ? '대기 중인 사장님 인증 신청이 없어요.' : '';
      }
    });
  }

  function renderClaimItem(item) {
    if (!claimsList) return;
    var id = String(item.id || '');
    var status = String(item.status || 'pending');
    var li = el('li', 'admin-item');
    li.setAttribute('data-claim-id', id);
    li.setAttribute('data-claim-status', status);

    var details = el('details', 'admin-details');
    var summary = el('summary', 'admin-summary');
    var badge = el('span', statusBadgeClass(status), CLAIM_STATUS_LABELS[status] || status);
    summary.appendChild(badge);
    summary.appendChild(el('span', 'admin-title',
      '[사장님 인증] ' + String(item.business_name || '') + ' · ' + (placeNames[String(item.place_id)] || String(item.place_id || ''))));
    summary.appendChild(el('span', 'admin-date', fmtDateTime(item.created_at)));
    details.appendChild(summary);

    var body = el('div', 'admin-body');
    body.appendChild(infoRow('신청 번호', id));
    body.appendChild(infoRow('가게 이름', String(item.business_name || '')));
    body.appendChild(infoRow('장소', placeLabel(item.place_id)));
    body.appendChild(infoRow('연락처', String(item.contact || '')));
    body.appendChild(infoRow('인증 방법', CLAIM_PROOF_LABELS[String(item.proof_type || '')] || String(item.proof_type || '')));
    if (item.note) body.appendChild(infoRowBlock('신청 메모', String(item.note)));
    body.appendChild(infoRow('신청일', fmtDateTime(item.created_at)));

    var holder = el('div', 'admin-review-holder');
    holder.appendChild(buildClaimReviewForm(item, function (newStatus) {
      item.status = newStatus;
      badge.className = statusBadgeClass(newStatus);
      badge.textContent = CLAIM_STATUS_LABELS[newStatus] || newStatus;
      li.setAttribute('data-claim-status', newStatus);
      clearChildren(holder);
      holder.appendChild(el('p', 'admin-item-msg',
        newStatus === 'verified' ? '사장님 인증 승인 완료' : '사장님 인증 반려 완료'));
      bumpStat(statPendingClaims, -1);
    }));
    body.appendChild(holder);
    details.appendChild(body);
    li.appendChild(details);
    claimsList.appendChild(li);
  }

  function buildClaimReviewForm(item, onReviewed) {
    var id = String(item.id || '');
    var box = el('div', 'admin-review');
    var noteField = inputField('관리자 메모', 'note', '선택 · 비공개 메모');
    box.appendChild(noteField.row);
    var actions = el('div', 'action-bar');
    var verifyBtn = el('button', 'btn btn-primary btn-sm', '승인');
    verifyBtn.setAttribute('type', 'button');
    verifyBtn.setAttribute('data-claim-action', 'verify');
    var rejectBtn = el('button', 'btn btn-outline btn-sm', '반려');
    rejectBtn.setAttribute('type', 'button');
    rejectBtn.setAttribute('data-claim-action', 'reject');
    actions.appendChild(verifyBtn);
    actions.appendChild(rejectBtn);
    box.appendChild(actions);
    var msg = el('p', 'admin-item-msg');
    msg.setAttribute('role', 'status');
    box.appendChild(msg);

    function submit(action) {
      if (verifyBtn.disabled || rejectBtn.disabled) return;
      verifyBtn.disabled = true;
      rejectBtn.disabled = true;
      msg.textContent = '';
      var payload = { action: action };
      var nt = String(noteField.input.value || '').trim();
      if (nt) payload.note = nt;
      adminFetch('/api/admin/owner-claims/' + encodeURIComponent(id) + '/review', { method: 'POST', json: payload })
        .then(function (r) {
          if (handleUnauthorized(r)) return;
          var data = r.data || {};
          if (r.status === 200 && data.ok !== false) {
            onReviewed(action === 'verify' ? 'verified' : 'rejected', data);
            return;
          }
          verifyBtn.disabled = false;
          rejectBtn.disabled = false;
          if (r.status === 409) {
            msg.textContent = '이미 처리한 신청이에요. 새로고침하면 최신 상태로 보여요.';
            return;
          }
          msg.textContent = errorText(r, '처리 결과를 저장하지 못했어요.');
        });
    }
    verifyBtn.addEventListener('click', function () { submit('verify'); });
    rejectBtn.addEventListener('click', function () { submit('reject'); });
    return box;
  }

  /* ---------------- events ---------------- */
  function enterDashboard() {
    showDashboard();
    adminFetch('/api/admin/overview').then(function (r) {
      if (handleUnauthorized(r)) return;
      if (r.status === 200 && r.ok && r.data && r.data.ok !== false) renderOverview(r.data);
      loadReports(true);
      loadApprovedCount();
      loadClaims();
    });
  }

  loginForm.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var username = usernameInput ? String(usernameInput.value || '').trim() : '';
    var password = passwordInput ? String(passwordInput.value || '') : '';
    if (!username || password.trim() === '') {
      showLoginError('아이디와 비밀번호를 입력해 주세요.');
      if (!username && usernameInput) usernameInput.focus();
      else if (passwordInput) passwordInput.focus();
      return;
    }
    showLoginError('');
    if (loginBtn) loginBtn.disabled = true;
    authEndpointFetch('/api/admin/login', { username: username, password: password }).then(function (r) {
      if (loginBtn) loginBtn.disabled = false;
      var data = r.data || {};
      if (r.status === 200 && r.ok && data.ok !== false && typeof data.token === 'string' && data.token) {
        state.token = data.token;
        storeToken(data.token);
        if (usernameInput) usernameInput.value = '';
        if (passwordInput) passwordInput.value = '';
        enterDashboard();
        return;
      }
      state.token = '';
      clearStoredToken();
      if (passwordInput) passwordInput.value = '';
      if (r.status === 401) showLoginError('아이디 또는 비밀번호가 올바르지 않아요.');
      else if (r.status === 429) showLoginError('로그인 시도가 너무 많아요. 잠시 후 다시 시도해 주세요.');
      else if (r.status === 503) showLoginError('관리자 기능이 아직 설정되지 않았어요.');
      else showLoginError(errorText(r, '로그인하지 못했어요. 잠시 뒤 다시 시도해 주세요.'));
    });
  });

  if (logoutBtn) logoutBtn.addEventListener('click', function () {
    authEndpointFetch('/api/admin/logout', {});
    signOut('');
    clearChildren(reportList);
    clearChildren(claimsList);
    if (reportListMsg) reportListMsg.textContent = '';
    if (claimsListMsg) claimsListMsg.textContent = '';
    if (reportMore) reportMore.hidden = true;
    if (statPendingReports) statPendingReports.textContent = '-';
    if (statApprovedReports) statApprovedReports.textContent = '-';
    if (statPendingClaims) statPendingClaims.textContent = '-';
    if (overviewMeta) overviewMeta.textContent = '';
  });

  if (refreshBtn) refreshBtn.addEventListener('click', function () {
    adminFetch('/api/admin/overview').then(function (r) {
      if (handleUnauthorized(r)) return;
      if (r.status === 200 && r.data && r.data.ok !== false) renderOverview(r.data);
      loadReports(true);
      loadApprovedCount();
      loadClaims();
    });
  });

  tabBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var tab = btn.getAttribute('data-admin-tab') === 'claims' ? 'claims' : 'reports';
      state.tab = tab;
      tabBtns.forEach(function (b) {
        var active = (b === btn);
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      if (panelReports) panelReports.hidden = (tab !== 'reports');
      if (panelClaims) panelClaims.hidden = (tab !== 'claims');
    });
  });

  statusBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var st = String(btn.getAttribute('data-report-status') || 'pending');
      if (st !== 'all' && !REPORT_STATUS_LABELS[st]) st = 'pending';
      state.reportStatus = st;
      statusBtns.forEach(function (b) {
        var active = (b === btn);
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      loadReports(true);
    });
  });

  if (reportMore) reportMore.addEventListener('click', function () { loadReports(false); });

  function init() {
    var stored = readStoredToken();
    if (!stored) {
      showLogin('');
      return;
    }
    state.token = stored;
    if (loginBtn) loginBtn.disabled = true;
    adminFetch('/api/admin/overview').then(function (r) {
      if (loginBtn) loginBtn.disabled = false;
      if (r.status === 200 && r.ok && r.data && r.data.ok !== false) {
        showDashboard();
        renderOverview(r.data);
        loadReports(true);
        loadApprovedCount();
        loadClaims();
        return;
      }
      state.token = '';
      clearStoredToken();
      if (r.status === 401) showLogin('로그인이 만료되었어요. 다시 로그인해 주세요.');
      else showLogin(errorText(r, '다시 로그인해 주세요.'));
    });
  }
  init();
})();
