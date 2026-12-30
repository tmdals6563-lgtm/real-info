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
  /* M31: 통계 탭 표시용 라벨 (서버가 준 코드만 매핑 — 모든 값은 textContent 로만 렌더링) */
  var REFERRER_LABELS = {
    direct: '직접 방문', naver: '네이버', google: '구글', kakao: '카카오',
    threads: '스레드', instagram: '인스타그램', youtube: '유튜브', other: '기타'
  };
  var CITY_LABELS = { sejong: '세종', seoul: '서울' };
  var DEVICE_LABELS = { mobile: '모바일', pc: 'PC' };
  var CATEGORY_LABELS = { restaurant: '맛집', cafe: '카페' };
  var ACTION_LABELS = {
    directions: '길찾기', copy_address: '주소 복사', share: '공유',
    bookmark: '찜', youtube_ts: '유튜브 타임스탬프', report_submit: '제보 제출'
  };
  /* M31.1: 통계 확장 라벨 — 브라우저/인앱 환경 · 세부 UI 클릭 · 요일 (서버 코드만 매핑) */
  var ENV_LABELS = {
    kakao_inapp: '카톡 인앱', naver_inapp: '네이버 인앱', insta_inapp: '인스타 인앱',
    ios_safari: 'iOS Safari', android_chrome: '안드로이드 Chrome',
    desktop_chrome: 'PC Chrome', desktop_safari: 'PC Safari', other: '기타'
  };
  var UI_ACTION_LABELS = {
    marker_click: '마커 클릭', area_search: '이 지역 보기', review_more: '후기 더 보기',
    gov_tooltip: '업추비 툴팁', yt_sponsor_drawer: '유튜브 광고 서랍', sheet_expand: '바텀시트 확장'
  };
  var DOW_LABELS = ['일', '월', '화', '수', '목', '금', '토'];
  var FILTER_LABELS = {
    solo: '혼밥 가능', free: '무료 주차', quiet: '조용한 곳', clean: '화장실 쾌적',
    parking: '주차 가능', low_exclude: '정보 부족 제외', saved: '찜한 곳만 보기',
    solo_ok: '혼밥 가능', counter: '다찌/카운터석', single_table: '1인석', low_wait: '웨이팅 적음',
    no_break: '브레이크 없음', self: '자주식', easy: '주차 쉬움', mechanical: '기계식',
    valet: '발렛', public: '공영주차장', none: '주차 불가'
  };

  var placeNames = {};
  (config.places || []).forEach(function (p) {
    if (p && p.id) placeNames[String(p.id)] = String(p.name || '');
  });
  /* M31: 통계 탭 — 동네 이름·사이트 base(공개 정보만) */
  var BASE = String(config.base || '/real-info').replace(/\/+$/, '');
  var areaNames = {};
  (config.areas || []).forEach(function (a) {
    if (a && a.id) areaNames[String(a.id)] = String(a.name || '');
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
  /* M31: 통계 대시보드 요소 (없는 화면에서는 null 이어도 동작하도록 전부 가드) */
  var panelAnalytics = document.getElementById('panel-analytics');
  var anMsg = document.getElementById('an-msg');
  var anEmpty = document.getElementById('an-empty');
  var anBody = document.getElementById('an-body');
  var anPeriodBtns = toArray(document.querySelectorAll('[data-an-days]'));
  var anRefreshBtn = document.getElementById('an-refresh-btn');
  var anDailyBars = document.getElementById('an-daily-bars');
  var anDailyEmpty = document.getElementById('an-daily-empty');
  var anReferrers = document.getElementById('an-referrers');
  var anUtmWrap = document.getElementById('an-utm-wrap');
  var anUtm = document.getElementById('an-utm');
  var anDevices = document.getElementById('an-devices');
  var anCities = document.getElementById('an-cities');
  var anAreas = document.getElementById('an-areas');
  var anPlaces = document.getElementById('an-places');
  var anSearches = document.getElementById('an-searches');
  var anFilters = document.getElementById('an-filters');
  var anActions = document.getElementById('an-actions');
  var anNote = document.getElementById('an-note');
  /* M31.1: 확장 통계 요소 */
  var anHourlyBars = document.getElementById('an-hourly-bars');
  var anHourlyEmpty = document.getElementById('an-hourly-empty');
  var anDowBars = document.getElementById('an-dow-bars');
  var anDowEmpty = document.getElementById('an-dow-empty');
  var anEngSum = document.getElementById('an-eng-sum');
  var anScrollBuckets = document.getElementById('an-scroll-buckets');
  var anBrowsers = document.getElementById('an-browsers');
  var anZeroSearches = document.getElementById('an-zero-searches');
  var anLandings = document.getElementById('an-landings');
  var anUtmCampaigns = document.getElementById('an-utm-campaigns');
  var anUiActions = document.getElementById('an-ui-actions');
  var anKpi = {
    uv: document.getElementById('an-kpi-uv'),
    uvSub: document.getElementById('an-kpi-uv-sub'),
    pv: document.getElementById('an-kpi-pv'),
    pvSub: document.getElementById('an-kpi-pv-sub'),
    avg: document.getElementById('an-kpi-avg'),
    mobile: document.getElementById('an-kpi-mobile'),
    mobileSub: document.getElementById('an-kpi-mobile-sub')
  };

  if (!loginForm || !dashboard) return;

  var state = {
    token: '',
    tab: 'reports',
    reportStatus: 'pending',
    reportOffset: 0,
    reportLoading: false,
    an: { days: 7, loading: false }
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
    if (r && r.status === 503) return data.message || '관리자 기능이 아직 설정되지 않았어요.';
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

  /* ---------------- M31: 통계 대시보드 (GET /api/admin/analytics?days=1|7|30) ---------------- */
  function hasOwn(obj, key) { return Object.prototype.hasOwnProperty.call(obj, key); }
  function fmtNum(v) {
    var n = Number(v);
    if (!isFinite(n)) return '0';
    var s = String(Math.round(n * 100) / 100);
    var parts = s.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return parts.join('.');
  }
  function fmtPct(part, total) {
    if (!total || total <= 0) return '0%';
    var p = (Number(part) || 0) / total * 100;
    return (p >= 10 ? Math.round(p) : Math.round(p * 10) / 10) + '%';
  }
  function setText(node, text) {
    if (node) node.textContent = (text === undefined || text === null) ? '' : String(text);
  }
  function setBarWidth(node, pct) {
    var p = Math.max(0, Math.min(100, Number(pct) || 0));
    if (node && node.style) node.style.width = p + '%';
    return node;
  }
  function setBarHeight(node, pct) {
    var p = Math.max(0, Math.min(100, Number(pct) || 0));
    if (node && node.style) node.style.height = p + '%';
    return node;
  }
  function emptyRow(text) { return el('li', 'an-row-empty', text || '아직 데이터가 없어요.'); }
  function rowWithBar(label, valueText, pct, link) {
    var li = el('li', 'an-row');
    var head = el('div', 'an-row-head');
    var lab;
    if (link && link.href) {
      lab = el('a', 'an-row-label an-row-link', label);
      lab.setAttribute('href', link.href);
      lab.setAttribute('target', '_blank');
      lab.setAttribute('rel', 'noopener');
    } else {
      lab = el('span', 'an-row-label', label);
    }
    head.appendChild(lab);
    head.appendChild(el('span', 'an-row-val', valueText));
    li.appendChild(head);
    var track = el('div', 'an-row-track');
    track.appendChild(setBarWidth(el('span', 'an-row-fill'), pct));
    li.appendChild(track);
    return li;
  }
  function renderRank(listEl, items, opts) {
    if (!listEl) return;
    clearChildren(listEl);
    if (!items || items.length === 0) {
      listEl.appendChild(emptyRow(opts && opts.empty));
      return;
    }
    var maxVal = 0;
    items.forEach(function (it) {
      var v = Number(opts.value(it)) || 0;
      if (v > maxVal) maxVal = v;
    });
    items.forEach(function (it, idx) {
      var v = Number(opts.value(it)) || 0;
      var pct = maxVal > 0 ? (v / maxVal) * 100 : 0;
      listEl.appendChild(rowWithBar(opts.label(it, idx), opts.text(it), pct, opts.link ? opts.link(it) : null));
    });
  }
  function referrerLabel(r) {
    var src = String(r.source || 'other');
    var base = hasOwn(REFERRER_LABELS, src) ? REFERRER_LABELS[src] : src;
    return (r.host && src !== 'direct') ? (base + ' · ' + String(r.host)) : base;
  }
  function filterLabel(key) {
    var k = String(key || '');
    if (hasOwn(FILTER_LABELS, k)) return FILTER_LABELS[k];
    var parts = k.split(':');
    if (parts.length === 2) {
      if (parts[0] === 'city') return '도시 · ' + (hasOwn(CITY_LABELS, parts[1]) ? CITY_LABELS[parts[1]] : parts[1]);
      if (parts[0] === 'cat') return '분야 · ' + (hasOwn(CATEGORY_LABELS, parts[1]) ? CATEGORY_LABELS[parts[1]] : parts[1]);
      if (parts[0] === 'ind') return '업종 · ' + parts[1];
      if (parts[0] === 'visit') {
        if (parts[1] === 'now') return '방문 시각 · 지금 영업 중';
        if (parts[1] === '1h') return '방문 시각 · +1시간';
        if (parts[1] === '2h') return '방문 시각 · +2시간';
        if (parts[1] === '3h') return '방문 시각 · +3시간';
        return '방문 시각 · ' + parts[1];
      }
    }
    return k;
  }
  function shortDay(date) {
    var d = String(date || '');
    return d.length === 10 ? (d.slice(5, 7) + '.' + d.slice(8, 10)) : d;
  }
  function renderDaily(daily) {
    if (!anDailyBars) return;
    clearChildren(anDailyBars);
    var list = daily || [];
    var maxVal = 0;
    list.forEach(function (d) {
      var uv = Number(d.uv) || 0;
      var pv = Number(d.pv) || 0;
      if (uv > maxVal) maxVal = uv;
      if (pv > maxVal) maxVal = pv;
    });
    var any = false;
    list.forEach(function (d, idx) {
      var uv = Number(d.uv) || 0;
      var pv = Number(d.pv) || 0;
      if (uv > 0 || pv > 0) any = true;
      var col = el('div', 'an-col');
      col.setAttribute('data-date', String(d.date || ''));
      col.setAttribute('title', String(d.date || '') + ' · UV ' + fmtNum(uv) + ' · PV ' + fmtNum(pv));
      var bars = el('div', 'an-col-bars');
      bars.appendChild(setBarHeight(el('span', 'an-bar an-bar-uv'), (maxVal > 0 && uv > 0) ? Math.max(4, (uv / maxVal) * 100) : 0));
      bars.appendChild(setBarHeight(el('span', 'an-bar an-bar-pv'), (maxVal > 0 && pv > 0) ? Math.max(4, (pv / maxVal) * 100) : 0));
      col.appendChild(bars);
      /* 30일처럼 빽빽하면 글자 겹침 방지: 처음·5일 간격·마지막만 날짜 라벨 */
      var showLab = list.length <= 10 || idx === 0 || idx === list.length - 1 || idx % 5 === 0;
      col.appendChild(el('span', 'an-col-lab', showLab ? shortDay(d.date) : ''));
      anDailyBars.appendChild(col);
    });
    anDailyBars.hidden = !any;
    if (anDailyEmpty) anDailyEmpty.hidden = any;
  }
  /* M31.1: 시간대(24칸)·요일(7칸) CSS 막대 — 기록 없는 칸도 0 으로 그린다 */
  function renderTimeBars(barsEl, emptyEl, list, labelFn, titleFn) {
    if (!barsEl) return;
    clearChildren(barsEl);
    var items = list || [];
    var maxVal = 0;
    items.forEach(function (d) {
      var uv = Number(d.uv) || 0;
      var pv = Number(d.pv) || 0;
      if (uv > maxVal) maxVal = uv;
      if (pv > maxVal) maxVal = pv;
    });
    var any = false;
    items.forEach(function (d, idx) {
      var uv = Number(d.uv) || 0;
      var pv = Number(d.pv) || 0;
      if (uv > 0 || pv > 0) any = true;
      var col = el('div', 'an-col');
      col.setAttribute('data-key', String(idx));
      col.setAttribute('title', titleFn(d));
      var bars = el('div', 'an-col-bars');
      bars.appendChild(setBarHeight(el('span', 'an-bar an-bar-uv'), (maxVal > 0 && uv > 0) ? Math.max(4, (uv / maxVal) * 100) : 0));
      bars.appendChild(setBarHeight(el('span', 'an-bar an-bar-pv'), (maxVal > 0 && pv > 0) ? Math.max(4, (pv / maxVal) * 100) : 0));
      col.appendChild(bars);
      col.appendChild(el('span', 'an-col-lab', labelFn(d, idx)));
      barsEl.appendChild(col);
    });
    barsEl.hidden = !any;
    if (emptyEl) emptyEl.hidden = any;
  }
  function renderHourly(hourly) {
    renderTimeBars(anHourlyBars, anHourlyEmpty, hourly, function (d, idx) {
      var h = Number(d.hour);
      if (!isFinite(h)) h = idx;
      return h % 3 === 0 ? String(h) : '';
    }, function (d) {
      var h = Number(d.hour) || 0;
      return h + '시 · UV ' + fmtNum(d.uv) + ' · PV ' + fmtNum(d.pv);
    });
  }
  function renderDow(dow) {
    renderTimeBars(anDowBars, anDowEmpty, dow, function (d, idx) {
      var k = Number(d.dow);
      if (!isFinite(k)) k = idx;
      return hasOwn(DOW_LABELS, k) ? DOW_LABELS[k] : '';
    }, function (d) {
      var k = Number(d.dow) || 0;
      var lab = hasOwn(DOW_LABELS, k) ? DOW_LABELS[k] + '요일' : '';
      return lab + ' · UV ' + fmtNum(d.uv) + ' · PV ' + fmtNum(d.pv);
    });
  }
  function fmtDuration(sec) {
    var s = Math.max(0, Math.round(Number(sec) || 0));
    if (s >= 60) return Math.floor(s / 60) + '분 ' + (s % 60) + '초';
    return s + '초';
  }
  function renderEngagement(eng) {
    var e = eng || {};
    if (anEngSum) {
      clearChildren(anEngSum);
      var tiles = [
        ['평균 체류 시간', fmtDuration(e.avg_duration_sec)],
        ['평균 스크롤 깊이', fmtNum(e.avg_scroll_pct) + '%'],
        ['이탈 기록', fmtNum(e.leave_count) + '건']
      ];
      tiles.forEach(function (t) {
        var box = el('div', 'an-eng-tile');
        box.appendChild(el('span', 'an-eng-label', t[0]));
        box.appendChild(el('strong', 'an-eng-val', t[1]));
        anEngSum.appendChild(box);
      });
    }
    if (anScrollBuckets) {
      clearChildren(anScrollBuckets);
      var buckets = e.scroll_buckets || {};
      var keys = ['25', '50', '75', '100'];
      var total = 0;
      keys.forEach(function (k) { total += Number(buckets[k]) || 0; });
      if (total <= 0) {
        anScrollBuckets.appendChild(emptyRow('아직 스크롤 기록이 없어요.'));
      } else {
        keys.forEach(function (k) {
          var v = Number(buckets[k]) || 0;
          anScrollBuckets.appendChild(rowWithBar('최대 ' + k + '% 구간', fmtNum(v) + '건 · ' + fmtPct(v, total), total > 0 ? (v / total) * 100 : 0, null));
        });
      }
    }
  }
  function renderUiActions(actions) {
    if (!anUiActions) return;
    clearChildren(anUiActions);
    (actions || []).forEach(function (a) {
      var key = String(a.action_key || '');
      var tile = el('div', 'an-action');
      tile.setAttribute('data-action-key', key);
      tile.appendChild(el('span', 'an-action-label', hasOwn(UI_ACTION_LABELS, key) ? UI_ACTION_LABELS[key] : key));
      tile.appendChild(el('strong', 'an-action-val', fmtNum(a.count)));
      tile.appendChild(el('span', 'an-action-unit', '회'));
      anUiActions.appendChild(tile);
    });
  }
  function landingLabel(path) {
    var p = String(path || '');
    var rel = (p.indexOf(BASE) === 0) ? (p.slice(BASE.length) || '/') : p;
    if (rel === '/' || rel === '/index.html') return '홈';
    if (rel === '/matjip/' || rel === '/matjip') return '맛집·카페 목록';
    if (rel === '/cafe/' || rel === '/cafe') return '진짜 카페 목록';
    if (rel === '/report/' || rel === '/report') return '제보·정정';
    if (rel === '/privacy/' || rel === '/privacy') return '개인정보처리방침';
    var mp = /^\/matjip\/place\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/.exec(rel);
    if (mp) {
      var pid = mp[1];
      return (hasOwn(placeNames, pid) && placeNames[pid] ? placeNames[pid] : pid) + ' (상세)';
    }
    var ma = /^\/matjip\/area\/([a-z0-9-]+)\/?/.exec(rel);
    if (ma) {
      var aid = ma[1];
      return (hasOwn(areaNames, aid) && areaNames[aid] ? areaNames[aid] : aid) + ' (동네)';
    }
    return rel;
  }
  function renderActions(actions) {
    if (!anActions) return;
    clearChildren(anActions);
    (actions || []).forEach(function (a) {
      var key = String(a.action_key || '');
      var tile = el('div', 'an-action');
      tile.setAttribute('data-action-key', key);
      tile.appendChild(el('span', 'an-action-label', hasOwn(ACTION_LABELS, key) ? ACTION_LABELS[key] : key));
      tile.appendChild(el('strong', 'an-action-val', fmtNum(a.count)));
      tile.appendChild(el('span', 'an-action-unit', '회'));
      anActions.appendChild(tile);
    });
  }
  function renderAnalytics(data) {
    var summary = (data && data.summary) || {};
    var pv = Number(summary.pv) || 0;
    var uv = Number(summary.uv) || 0;
    var mobile = Number(summary.mobile_count) || 0;
    var pc = Number(summary.pc_count) || 0;
    var totalDevice = mobile + pc;
    var noDataYet = pv === 0 && uv === 0 && (Number(summary.total_rows_90d) || 0) === 0;
    if (anEmpty) anEmpty.hidden = !noDataYet;
    if (anBody) anBody.hidden = noDataYet;
    if (anNote) {
      anNote.textContent = '최근 ' + (Number(data && data.retention_days) || 90) +
        '일 데이터만 보관 · 쿠키·IP 원문 없이 일별 익명 해시 집계 · 봇·관리자 방문 제외 · 집계 시각 ' +
        fmtDateTime(data && data.generated_at);
    }
    if (noDataYet) return;

    setText(anKpi.uv, fmtNum(uv));
    setText(anKpi.uvSub, '오늘 ' + fmtNum(summary.today_uv) + '명');
    setText(anKpi.pv, fmtNum(pv));
    setText(anKpi.pvSub, '오늘 ' + fmtNum(summary.today_pv) + '회');
    setText(anKpi.avg, fmtNum(summary.avg_pv_per_uv));
    setText(anKpi.mobile, totalDevice > 0 ? fmtPct(mobile, totalDevice) : '0%');
    setText(anKpi.mobileSub, '모바일 ' + fmtNum(mobile) + ' · PC ' + fmtNum(pc));

    renderDaily(data.daily);

    renderRank(anReferrers, data.referrers || [], {
      label: referrerLabel,
      value: function (r) { return r.count; },
      text: function (r) { return fmtNum(r.count) + '회 · ' + fmtNum(r.uv) + '명'; },
      empty: '아직 유입 기록이 없어요.'
    });
    var utm = data.utm || [];
    if (anUtmWrap) anUtmWrap.hidden = utm.length === 0;
    renderRank(anUtm, utm, {
      label: function (r) { return String(r.source || ''); },
      value: function (r) { return r.count; },
      text: function (r) { return fmtNum(r.count) + '회'; },
      empty: 'UTM 캠페인 기록이 없어요.'
    });

    if (anDevices) {
      clearChildren(anDevices);
      if (totalDevice === 0) anDevices.appendChild(emptyRow('아직 기기 기록이 없어요.'));
      else {
        [{ k: 'mobile', v: mobile }, { k: 'pc', v: pc }].forEach(function (d) {
          anDevices.appendChild(rowWithBar(DEVICE_LABELS[d.k], fmtNum(d.v) + '회 · ' + fmtPct(d.v, totalDevice), totalDevice > 0 ? (d.v / totalDevice) * 100 : 0, null));
        });
      }
    }
    if (anCities) {
      clearChildren(anCities);
      var cities = data.cities || [];
      var totalCityPv = 0;
      cities.forEach(function (c) { totalCityPv += Number(c.pv) || 0; });
      if (cities.length === 0) anCities.appendChild(emptyRow('아직 도시 기록이 없어요.'));
      else cities.forEach(function (c) {
        var label = hasOwn(CITY_LABELS, c.city) ? CITY_LABELS[c.city] : String(c.city || '기타');
        var v = Number(c.pv) || 0;
        anCities.appendChild(rowWithBar(label, fmtNum(v) + '회 · ' + fmtNum(c.uv) + '명 · ' + fmtPct(v, totalCityPv), totalCityPv > 0 ? (v / totalCityPv) * 100 : 0, null));
      });
    }

    renderRank(anAreas, data.areas || [], {
      label: function (r) {
        var name = hasOwn(areaNames, r.area) && areaNames[r.area] ? areaNames[r.area] : String(r.area || '');
        var city = r.city && hasOwn(CITY_LABELS, r.city) ? CITY_LABELS[r.city] + ' ' : '';
        return city + name;
      },
      value: function (r) { return r.pv; },
      text: function (r) { return fmtNum(r.pv) + '회 · ' + fmtNum(r.uv) + '명'; },
      empty: '아직 지역 조회 기록이 없어요.'
    });
    renderRank(anPlaces, data.places || [], {
      label: function (r) { return (hasOwn(placeNames, r.place_id) && placeNames[r.place_id]) ? placeNames[r.place_id] : String(r.place_id || ''); },
      value: function (r) { return r.pv; },
      text: function (r) { return fmtNum(r.pv) + '회 · ' + fmtNum(r.uv) + '명'; },
      link: function (r) {
        var pid = String(r.place_id || '');
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(pid)) return null;
        return { href: BASE + '/matjip/place/' + encodeURIComponent(pid) + '/' };
      },
      empty: '아직 장소 조회 기록이 없어요.'
    });
    renderRank(anSearches, data.searches || [], {
      label: function (r) { return String(r.query || ''); },
      value: function (r) { return r.count; },
      text: function (r) { return fmtNum(r.count) + '회'; },
      empty: '아직 검색 기록이 없어요.'
    });
    renderRank(anFilters, data.filters || [], {
      label: function (r) { return filterLabel(r.filter_key); },
      value: function (r) { return r.count; },
      text: function (r) { return fmtNum(r.count) + '회'; },
      empty: '아직 필터 기록이 없어요.'
    });
    renderActions(data.actions || []);

    /* M31.1: 확장 통계 카드 */
    renderHourly(data.hourly || []);
    renderDow(data.dow || []);
    renderEngagement(data.engagement || {});
    renderUiActions(data.ui_actions || []);
    renderRank(anBrowsers, data.browsers || [], {
      label: function (r) {
        var k = String(r.env_browser || 'other');
        return hasOwn(ENV_LABELS, k) ? ENV_LABELS[k] : k;
      },
      value: function (r) { return r.count; },
      text: function (r) { return fmtNum(r.count) + '회 · ' + fmtNum(r.uv) + '명'; },
      empty: '아직 브라우저 기록이 없어요.'
    });
    renderRank(anZeroSearches, data.zero_searches || [], {
      label: function (r) { return String(r.query || ''); },
      value: function (r) { return r.count; },
      text: function (r) { return fmtNum(r.count) + '회'; },
      empty: '결과 0건으로 끝난 검색이 없어요.'
    });
    renderRank(anLandings, data.landings || [], {
      label: function (r) { return landingLabel(r.landing_path); },
      value: function (r) { return r.count; },
      text: function (r) { return fmtNum(r.count) + '회 · ' + fmtNum(r.uv) + '명'; },
      link: function (r) {
        var p = String(r.landing_path || '');
        var rel = (p.indexOf(BASE) === 0) ? p.slice(BASE.length) : '';
        if (!/^\/matjip\/place\/[a-z0-9]+(?:-[a-z0-9]+)*\/?$/.test(rel)) return null;
        return { href: p };
      },
      empty: '아직 첫 진입 페이지 기록이 없어요.'
    });
    var utmCamps = data.utm_campaigns || [];
    renderRank(anUtmCampaigns, utmCamps, {
      label: function (r) {
        var parts = [];
        if (r.utm_source) parts.push('소스 ' + String(r.utm_source));
        if (r.utm_medium) parts.push('매체 ' + String(r.utm_medium));
        if (r.utm_campaign) parts.push('캠페인 ' + String(r.utm_campaign));
        return parts.join(' · ') || '(구분 없음)';
      },
      value: function (r) { return r.count; },
      text: function (r) { return fmtNum(r.count) + '회'; },
      empty: 'UTM 캠페인 기록이 없어요.'
    });
  }
  function loadAnalytics() {
    if (state.an.loading) return;
    state.an.loading = true;
    if (anMsg) anMsg.textContent = '불러오는 중…';
    adminFetch('/api/admin/analytics?days=' + encodeURIComponent(String(state.an.days))).then(function (r) {
      state.an.loading = false;
      if (handleUnauthorized(r)) return;
      if (r.status !== 200 || !r.data || r.data.ok === false) {
        if (anMsg) anMsg.textContent = errorText(r, '통계를 불러오지 못했어요.');
        return;
      }
      if (anMsg) anMsg.textContent = '';
      renderAnalytics(r.data);
    });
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
    /* M31: 통계 탭 상태도 초기화 */
    if (anMsg) anMsg.textContent = '';
    if (anEmpty) anEmpty.hidden = true;
    if (anBody) anBody.hidden = true;
    state.an.loading = false;
    state.an.days = 7;
    anPeriodBtns.forEach(function (b) {
      var on = b.getAttribute('data-an-days') === '7';
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  });

  if (refreshBtn) refreshBtn.addEventListener('click', function () {
    adminFetch('/api/admin/overview').then(function (r) {
      if (handleUnauthorized(r)) return;
      if (r.status === 200 && r.data && r.data.ok !== false) renderOverview(r.data);
      loadReports(true);
      loadApprovedCount();
      loadClaims();
      if (state.tab === 'analytics') loadAnalytics();
    });
  });

  tabBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var rawTab = String(btn.getAttribute('data-admin-tab') || 'reports');
      var tab = rawTab === 'claims' ? 'claims' : (rawTab === 'analytics' ? 'analytics' : 'reports');
      state.tab = tab;
      tabBtns.forEach(function (b) {
        var active = (b === btn);
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      if (panelReports) panelReports.hidden = (tab !== 'reports');
      if (panelClaims) panelClaims.hidden = (tab !== 'claims');
      if (panelAnalytics) panelAnalytics.hidden = (tab !== 'analytics');
      if (tab === 'analytics') loadAnalytics();
    });
  });

  anPeriodBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var d = parseInt(String(btn.getAttribute('data-an-days') || ''), 10);
      if (d !== 1 && d !== 7 && d !== 30) return;
      state.an.days = d;
      anPeriodBtns.forEach(function (b) {
        var on = (b === btn);
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      loadAnalytics();
    });
  });
  if (anRefreshBtn) anRefreshBtn.addEventListener('click', function () { loadAnalytics(); });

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
