/* real-info · 장소 상세 — M33 3단계(D1 하이드레이션)
   - 경량 정적 HTML(SEO 메타 + 요약)은 그대로 두고, 실제 본문(#place-root)을
     GET /api/places/:id 응답으로 그려 넣는다(정적 템플릿 place.html.j2 와 같은 마크업).
   - 하이드레이션 뒤에 상세 동작(뒤로가기·주소 복사·공유·근거 펼침·후기 필터/페이징)과
     커뮤니티(투표·제보 모달 community.js)·미니 지도(place-map.js)·영업 상태 배지를 붙인다.
   - 데이터 모드: window.REAL_INFO_DATA_MODE = 'static' 이면 D1 대신
     data/places.public.json + data/hours.json 으로 최소한의 본문만 그린다(비상 롤백).
   - 텍스트는 esc() 로 이스케이프해 HTML 문자열로 조립한다(외부 입력은 API 가 정제한 공개 필드만). */
(function () {
  'use strict';

  var SNAP_KEY = 'realinfo.list.snapshot.v1';
  var REVIEW_INITIAL = 6;
  var REVIEW_STEP = 10;

  var rootEl = document.getElementById('place-root');
  var htmlEl = document.documentElement;
  var placeId = (htmlEl && htmlEl.getAttribute('data-place-id')) || '';
  var cfgEl = document.getElementById('place-config');
  var pageCfg = {};
  try { pageCfg = JSON.parse((cfgEl && cfgEl.textContent) || '{}') || {}; } catch (e) { pageCfg = {}; }
  var base = pageCfg.base || '/real-info';
  var assetV = pageCfg.asset_v || '';
  var apiBase = String(pageCfg.api_base || '').replace(/\/+$/, '');
  var DATA_MODE = (window.REAL_INFO_DATA_MODE === 'static') ? 'static' : 'api';
  var siteOrigin = '';
  try { siteOrigin = window.location.origin || ''; } catch (e) { siteOrigin = ''; }
  var canonical = siteOrigin + base + '/matjip/place/' + placeId + '/';

  /* ---------------- 공통 유틸 ---------------- */

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function comma(n) {
    var v = Number(n);
    if (!isFinite(v)) return '0';
    return String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function tagTone(item) {
    var code = (item && item.code) || '';
    var value = item ? item.value : undefined;
    if (value === false || value === 'none' || value === 'hard') return 'warn';
    if (code.indexOf('solo.') === 0) return 'solo';
    if (code.indexOf('parking.') === 0) return 'park';
    return 'neutral';
  }

  /* ---------------- 아이콘(템플릿과 같은 SVG) ---------------- */

  var SVG_THUMB = '<svg viewBox="0 0 20 20" width="16" height="16" focusable="false"><path d="M6.6 16.8V9.2l2.9-5.5c.5-1 2-.6 2 .5l.2 2.7h3.5c1.2 0 2.1 1.1 1.8 2.3l-1.3 5.2c-.2.9-1 1.5-1.9 1.5H6.6Zm0 0H3.4V9.2h3.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var SVG_HEART = '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false"><path d="M10 16.8s-6-3.7-6-8.2A3.4 3.4 0 0 1 10 6.2a3.4 3.4 0 0 1 6 2.4c0 4.5-6 8.2-6 8.2Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>';
  var SVG_COPY18 = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true" focusable="false"><rect x="8.5" y="8.5" width="11" height="12" rx="2.5" stroke="currentColor" stroke-width="1.8"/><path d="M5.5 15.5v-9a2 2 0 0 1 2-2h8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
  var SVG_COPY17 = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" aria-hidden="true" focusable="false"><rect x="8.5" y="8.5" width="11" height="12" rx="2.5" stroke="currentColor" stroke-width="1.8"/><path d="M5.5 15.5v-9a2 2 0 0 1 2-2h8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
  var SVG_SHARE17 = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" aria-hidden="true" focusable="false"><path d="M12 15V4m0 0-3.5 3.5M12 4l3.5 3.5M5 13v5.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V13" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var SVG_HEART17 = '<svg viewBox="0 0 20 20" width="17" height="17" aria-hidden="true" focusable="false"><path d="M10 16.8s-6-3.7-6-8.2A3.4 3.4 0 0 1 10 6.2a3.4 3.4 0 0 1 6 2.4c0 4.5-6 8.2-6 8.2Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>';
  var SVG_ROUTE18 = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true" focusable="false"><path d="M12 3.5l7.5 16-7.5-4.2-7.5 4.2 7.5-16Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';
  var SVG_CHECK20 = '<svg viewBox="0 0 20 20" width="20" height="20" focusable="false"><circle cx="10" cy="10" r="10" fill="currentColor" opacity=".14"/><path d="M6 10.3l2.5 2.5L14 7.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var SVG_DASH20 = '<svg viewBox="0 0 20 20" width="20" height="20" focusable="false"><circle cx="10" cy="10" r="10" fill="currentColor" opacity=".14"/><path d="M6.5 10h7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';

  /* ---------------- 템플릿 매크로 포트 ---------------- */

  function voteGroup(key, label, cls) {
    var h = '';
    h += '<div class="' + esc(cls) + '" data-vote-group="' + esc(key) + '">';
    if (cls === 'tag-vote') h += '<span class="tag-vote-label">' + esc(label) + '</span>';
    h += '<span class="vote-recheck" data-recheck-for="' + esc(key) + '" hidden>재확인 필요</span>';
    h += '<button type="button" class="thumb-btn thumb-yes" data-vote="yes" data-target-key="' + esc(key) + '" aria-label="' + esc(label) + ' 맞아요" aria-pressed="false" title="' + esc(label) + ' 좋아요 (맞아요)">' +
      '<span class="thumb-ico thumb-ico-yes" aria-hidden="true">' + SVG_THUMB + '</span><span class="thumb-count" data-count="yes"></span></button>';
    h += '<button type="button" class="thumb-btn thumb-no" data-vote="no" data-target-key="' + esc(key) + '" aria-label="' + esc(label) + ' 달라요" aria-pressed="false" title="' + esc(label) + ' 아쉬워요 (달라요)">' +
      '<span class="thumb-ico thumb-ico-no" aria-hidden="true">' + SVG_THUMB + '</span><span class="thumb-count" data-count="no"></span></button>';
    h += '<span class="vote-msg" data-vote-msg="' + esc(key) + '" role="status" aria-live="polite"></span>';
    h += '</div>';
    return h;
  }

  function specCard(r) {
    var h = '';
    var specVal = r.value;
    h += '<div class="spec-card state-' + esc(r.state) + '" data-fact="' + esc(r.key) + '" data-fact-state="' + esc(r.state) + '">';
    h += '<div class="spec-top"><div class="spec-main">';
    h += '<span class="spec-label">' + esc(r.label) + '</span>';
    h += '<span class="spec-value">' + esc(specVal) + '</span>';
    if (r.recheck) h += '<span class="fact-recheck">재확인 필요</span>';
    h += '</div>';
    if (r.vote_key) h += voteGroup(r.vote_key, r.label, 'spec-vote');
    h += '</div>';
    if (r.fact && r.fact.quote && r.show_quote) h += '<blockquote class="spec-quote">' + esc(r.fact.quote) + '</blockquote>';
    if (r.fact) {
      h += '<p class="spec-source">' + esc(r.fact.post_month) + ' · ' + esc(r.fact.blog_name) + ' · <a href="' + esc(r.fact.source_url) + '" target="_blank" rel="nofollow noopener">원문 보기 ↗</a></p>';
    }
    h += '</div>';
    return h;
  }

  function checkCard(sec) {
    sec = sec || {};
    var attrs = sec.attrs || [];
    var missing = sec.missing || [];
    var h = '<div class="check-card"><h3 class="check-title">' + esc(sec.title || '') + '</h3><ul class="check-grid">';
    attrs.forEach(function (item) {
      h += '<li class="check-item tone-' + esc(tagTone(item)) + '" data-code="' + esc(item.code) + '" data-state="' + esc(item.state) + '">' +
        '<span class="check-ico" aria-hidden="true">' + SVG_CHECK20 + '</span>' +
        '<span class="check-text"><strong>' + esc(item.label) + '</strong><small>서로 다른 블로그 ' + esc(item.agree) + '명 확인</small></span></li>';
    });
    missing.forEach(function (m) {
      h += '<li class="check-item is-missing" data-code="' + esc(m.code) + '" data-state="unknown">' +
        '<span class="check-ico" aria-hidden="true">' + SVG_DASH20 + '</span>' +
        '<span class="check-text"><strong>' + esc(m.label) + '</strong><small>후기 없음 · 미확인</small></span></li>';
    });
    if (!attrs.length && !missing.length) {
      h += '<li class="check-item is-missing"><span class="check-ico" aria-hidden="true">' + SVG_DASH20 + '</span>' +
        '<span class="check-text"><strong>확인된 항목 없음</strong><small>후기 없음 · 미확인</small></span></li>';
    }
    h += '</ul></div>';
    return h;
  }

  /* ---------------- 상세 본문 렌더러 (place.html.j2 본문과 같은 마크업) ---------------- */

  function tileIcon(key) {
    if (key === 'parking') return '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" focusable="false"><rect x="4" y="3.5" width="16" height="17" rx="3.5" stroke="currentColor" stroke-width="1.8"/><path d="M9.5 17V7.5h3a3 3 0 0 1 0 6h-3" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    if (key === 'solo') return '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" focusable="false"><path d="M4 11h16a8 8 0 0 1-16 0Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M9 7c0-1.2.9-1.6.9-2.8M13 7c0-1.2.9-1.6.9-2.8M17 7c0-1.2.9-1.6.9-2.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
    if (key === 'restroom') return '<span class="ftile-wc">WC</span>';
    return '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" focusable="false"><circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.8"/><path d="M12 7.5V12l3 2" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }

  function ytItem(v, pname) {
    var h = '<li class="yt-item" data-video-id="' + esc(v.video_id) + '" data-sponsored="' + (v.sponsored_hint ? 'true' : 'false') + '"' +
      (v.is_multi_place ? ' data-multi-place="true"' : '') +
      (v.timestamp_sec ? ' data-timestamp-sec="' + esc(v.timestamp_sec) + '"' : '') + '>';
    h += '<a class="yt-thumb" href="' + esc(v.url) + '" target="_blank" rel="nofollow noopener" aria-hidden="true" tabindex="-1">' +
      '<img src="https://i.ytimg.com/vi/' + esc(v.video_id) + '/mqdefault.jpg" alt="" width="160" height="90" loading="lazy" decoding="async" referrerpolicy="no-referrer"></a>';
    h += '<div class="yt-body"><p class="yt-badges">';
    if (v.sponsored_hint) h += '<span class="media-badge media-ad">유료 광고 포함 표기</span>';
    else h += '<span class="media-badge media-outlet">' + esc(v.display_label) + '</span>';
    if (v.is_multi_place) h += '<span class="media-badge yt-chip-multi">여러 곳 모음 · ' + esc(pname) + ' 포함</span>';
    h += '</p>';
    h += '<a class="yt-title" href="' + esc(v.url) + '" target="_blank" rel="nofollow noopener">' + esc(v.title) + '</a>';
    h += '<p class="yt-meta">' + esc(v.channel_title) + ' · 조회수 ' + comma(v.view_count) + '회 · ' + esc(v.published_ym) + (v.is_short ? ' · Shorts' : '') + '</p>';
    if (v.timestamp_sec) {
      h += '<a class="yt-jump" href="' + esc(v.url) + '" target="_blank" rel="nofollow noopener">▶ ' + esc(v.timestamp_label) + '부터 바로 보기</a>';
    }
    h += '</div></li>';
    return h;
  }

  function ytSection(p, y) {
    var pname = p.name || '';
    var h = '<section class="section" aria-labelledby="yt-title" id="youtube-videos">';
    h += '<div class="spec-head-row"><h2 class="section-title" id="yt-title">유튜브·방송</h2>' +
      '<span class="fact-badge" data-yt-badge title="유튜브·방송 채널 ' + esc(y.unique_channels) + '개(영상 ' + esc(y.video_count) + '개) · 업로더 제목·설명란 텍스트 기준">' +
      esc(y.unique_channels) + '개 채널 · 영상 ' + esc(y.video_count) + '개</span></div>';
    h += '<p class="fact-note">유튜브·방송 영상에서 이 가게가 언급된 기록입니다. 업로더가 제목·설명란에 적은 텍스트를 기준으로 찾았고, 방문 시점·내용은 영상에서 직접 확인하세요. 이 출연 표기는 블로그 후기 태그와 별개이며, ‘유료 광고 포함 표기’는 제목·설명란 키워드 기반 추정입니다. ‘여러 곳 모음’은 한 영상에서 여러 곳을 소개한 경우이고, 설명란 타임라인에서 이 가게 부분의 시작 시각을 찾은 경우 ‘부터 바로 보기’로 그 지점부터 엽니다.</p>';
    if (y.non_sponsored && y.non_sponsored.length) {
      h += '<ol class="yt-list yt-list-main">';
      y.non_sponsored.forEach(function (v) { h += ytItem(v, pname); });
      h += '</ol>';
    }
    if (y.sponsored && y.sponsored.length) {
      h += '<details class="yt-sponsored" id="yt-sponsored"' + (y.all_sponsored ? ' open' : '') + '>';
      h += '<summary class="yt-sponsored-summary">유료 광고 포함 표기 영상 ' + y.sponsored.length + '개 보기</summary>';
      h += '<ol class="yt-list yt-list-sponsored">';
      y.sponsored.forEach(function (v) { h += ytItem(v, pname); });
      h += '</ol></details>';
    }
    h += '<p class="fact-note yt-foot">썸네일은 YouTube가 제공하는 이미지이며, 영상 제목을 누르면 새 창에서 열립니다.</p></section>';
    return h;
  }

  function govSection(g) {
    var h = '<section class="section" aria-labelledby="gov-title" id="gov-spend">';
    h += '<div class="spec-head-row"><h2 class="section-title" id="gov-title">공공기관 업무추진비 이용 이력</h2>' +
      '<span class="fact-badge" data-gov-badge>업추비 ' + esc(g.count) + '건</span></div>';
    h += '<p class="gov-disclaimer">' + esc(g.disclaimer) + '</p>';
    h += '<div class="spec-grid gov-grid"><div class="spec-card"><div class="spec-top"><span class="spec-label">이용 건수</span><span class="spec-value">' + esc(g.count) + '건</span></div></div>' +
      '<div class="spec-card"><div class="spec-top"><span class="spec-label">최근 이용 연월</span><span class="spec-value">' + esc(g.latest_ym) + '</span></div></div></div>';
    h += '<ul class="gov-agencies">';
    (g.agencies || []).forEach(function (a) {
      h += '<li class="gov-agency"><span class="gov-agency-name">' + esc(a.name) + '</span><span class="gov-agency-count">' + esc(a.count) + '건</span></li>';
    });
    h += '</ul>';
    h += '<details class="gov-sources"><summary>출처 URL ' + ((g.source_urls || []).length) + '건 보기</summary><ul class="gov-source-list">';
    (g.source_urls || []).forEach(function (s) {
      h += '<li><span class="gov-source-agency">' + esc(s.agency) + '</span> <a href="' + esc(s.url) + '" target="_blank" rel="nofollow noopener">공개 내역 원문 ↗</a></li>';
    });
    h += '</ul></details>';
    h += '<p class="fact-note">공개 자료는 기관 사정으로 정정·삭제될 수 있으며, 2026.12.28 수집 시점 기준입니다.</p></section>';
    return h;
  }

  function voteGuideText(hasVotes, kind) {
    if (!hasVotes) {
      if (kind === 'facts') return '이 장소는 아직 1탭 평가할 항목이 없어요. 제보하기로 정보를 알려 주시면 검토 후 반영합니다.';
      return '이 장소는 아직 1탭 평가할 항목이 없어요. 제보하기로 정보를 알려 주시면 검토 후 반영합니다.';
    }
    if (kind === 'facts') {
      return '좋아요(맞아요)·아쉬워요(달라요) 버튼으로 각 항목이 실제와 맞는지 알려 주세요. 로그인 없이 참여할 수 있고, 같은 기기·같은 날 1회 평가할 수 있습니다. <span class="muted">‘달라요’가 2건 이상 모이면 ‘재확인 필요’로 표시합니다.</span>';
    }
    return '좋아요(맞아요)·아쉬워요(달라요) 버튼으로 확정된 태그가 실제와 맞는지 알려 주세요. 로그인 없이 참여할 수 있고, 같은 기기·같은 날 1회 평가할 수 있습니다. <span class="muted">‘달라요’가 2건 이상 모이면 ‘재확인 필요’로 표시합니다.</span>';
  }

  /* 본문 전체(place-nav + article) HTML */
  function renderPlaceHtml(data) {
    var p = data.place || {};
    var d = data.detail || {};
    var name = p.name || d.name || '';
    var areaId = p.area_id || '';
    var areaName = p.area_name || '';
    var areaShort = p.area_short || '';
    var addrRoad = p.address_road || d.address_road || '';
    var addrDetail = p.address_detail || d.address_detail || '';
    var addrLine = addrRoad ? (addrRoad + (addrDetail ? ' ' + addrDetail : '')) : '';
    var confidence = d.confidence || p.confidence || { key: 'low', reason: '' };
    if (typeof confidence === 'string') confidence = { key: confidence, reason: '' };
    var categoryName = p.category_name || d.category_name || '';
    var categoryLabel = d.category_label || p.subcategory || '';
    /* M33.1: 카페는 혼밥 문구를 쓰지 않는다(좌석·분위기 문구로 대체) */
    var isCafe = p.category === 'cafe';
    /* M33.1: 영업시간 구조화 정보 결측(hours_known=false) */
    var hoursData = data.hours || (data.detail && data.detail.hours) || null;
    var hoursKnown = !!(hoursData && hoursData.hours_known);
    var hasGeo = d.has_geo != null ? !!d.has_geo : (typeof p.lat === 'number' && isFinite(p.lat));
    var kakaoPlaceUrl = p.kakao_place_url || d.kakao_place_url || '';
    var kakaoUrl = d.kakao_url || ('https://map.kakao.com/link/search/' + encodeURIComponent(name + ' ' + addrRoad));
    var naverUrl = d.naver_url || ('https://map.naver.com/p/search/' + encodeURIComponent(name + ' ' + addrRoad));
    var dirUrl = d.kakao_directions_url || (hasGeo ? ('https://map.kakao.com/link/to/' + encodeURIComponent(name) + ',' + p.lat + ',' + p.lng) : kakaoUrl);
    var reportCorrection = d.report_correction_url || (base + '/report/?place=' + encodeURIComponent(p.id || placeId) + '&name=' + encodeURIComponent(name) + '&type=correction');
    var reportTakedown = d.report_takedown_url || (base + '/report/?place=' + encodeURIComponent(p.id || placeId) + '&name=' + encodeURIComponent(name) + '&type=takedown');
    var badges = d.positive_badges || [];
    var specTiles = d.spec_tiles || [];
    var factRows = d.fact_rows || [];
    /* M33.1: 구조화 영업시간도 없고 영업시간 문구(타일)도 없는 곳 → '영업시간 정보 미확인' 안내 */
    var hoursTileState = '';
    for (var hit = 0; hit < specTiles.length; hit++) { if (specTiles[hit] && specTiles[hit].key === 'hours') hoursTileState = specTiles[hit].state || ''; }
    var hoursNoText = !hoursKnown && hoursTileState === 'unknown';
    var sections = d.sections || [];
    var voteTargets = d.vote_targets || [];
    var tagVoteTargets = d.tag_vote_targets || [];
    var posts = d.posts || [];
    var tags = d.tags || [];
    var disputed = d.disputed || [];
    var planb = d.planb || [];
    var reviewFamilies = d.review_families || [];
    var recheckLabels = d.recheck_fact_labels || [];
    var factFilled = d.fact_filled_count != null ? Number(d.fact_filled_count) : (specTiles.some(function (t) { return t.state !== 'unknown'; }) ? 1 : 0);
    var verifiedBloggers = d.verified_blogger_count != null ? d.verified_blogger_count : p.verified_blogger_count;
    var verifiedPosts = d.verified_post_count != null ? d.verified_post_count : p.verified_post_count;
    var latestPostLabel = p.latest_post_label || d.latest_post_label || '';
    var latestFactMonth = p.latest_fact_month || d.latest_fact_month || '';
    var latestFactLabel = d.latest_fact_label || '';
    var quoteCount = Number(d.review_quote_count || 0);
    var rejectedPromo = Number(d.rejected_promo_post_count || 0);
    var factSourceCount = factRows.filter(function (r) { return !!r.fact; }).length;

    var h = '';

    /* ---- place-nav ---- */
    h += '<nav class="place-nav" aria-label="위치">';
    h += '<a class="back-link" id="place-back-link" href="' + esc(base + '/matjip/area/' + areaId + '/') + '"><span aria-hidden="true">←</span> ' + esc(areaName) + '</a>';
    h += '<span class="crumb"><a href="' + esc(base + '/') + '">진짜 정보</a> <span aria-hidden="true">/</span> <a href="' + esc(base + '/matjip/') + '">진짜 맛집</a> <span aria-hidden="true">/</span> <span>' + esc(name) + '</span></span>';
    h += '</nav>';

    /* ---- article ---- */
    h += '<article class="place">';
    h += '<header class="place-hero">';
    h += '<div class="place-hero-top">';
    h += '<p class="place-eyebrow">' + esc(categoryName) + (categoryLabel && categoryLabel !== categoryName ? ' · ' + esc(categoryLabel) : '') + ' · ' + esc(areaName) + '</p>';
    h += '<button type="button" class="hero-bookmark bookmark-btn" data-bookmark-id="' + esc(p.id || placeId) + '" data-bookmark-name="' + esc(name) + '" aria-pressed="false" aria-label="' + esc(name) + ' 찜하기">' + SVG_HEART + '<span>찜</span></button>';
    h += '</div>';
    h += '<h1>' + esc(name) + '</h1>';
    h += '<div class="place-address-row"><p class="place-address">';
    if (addrRoad) h += esc(addrRoad) + (addrDetail ? ' <span class="muted">' + esc(addrDetail) + '</span>' : '');
    else h += '<span class="muted">도로명 주소 미확인 · 지도에서 상호로 검색</span>';
    h += '</p>';
    if (addrLine) {
      h += '<button type="button" class="place-address-copy copy-address-btn" data-copy-address="' + esc(addrLine) + '" aria-label="주소 복사" title="주소 복사">' + SVG_COPY18 + '</button>';
    }
    h += '</div>';
    if (badges.length) {
      h += '<ul class="tags tags-lg">';
      badges.forEach(function (b) { h += '<li class="tag badge-pos badge-' + esc(b.key) + '" data-badge="' + esc(b.key) + '">' + esc(b.label) + '</li>'; });
      h += '</ul>';
    }
    if (confidence.key === 'low') {
      h += '<p class="place-pending"><span class="conf-badge conf-low">정보 부족</span> · ' + esc(confidence.reason || '') + '</p>';
    }
    h += '<p class="verify-line">비협찬 후기 ' + esc(verifiedBloggers) + '명 교차 확인 · 마지막 확인 ' + esc(latestPostLabel) + ' <span class="muted">· 장소별 확인일 상이</span></p>';
    h += '<p class="hero-status" id="hero-status" hidden><span class="status-badge" id="hero-status-badge"></span> <span class="hero-hours" id="hero-hours-text"></span></p>';
    h += '<div class="action-bar">';
    if (hasGeo) {
      h += '<a class="btn btn-primary" href="' + esc(dirUrl) + '" target="_blank" rel="nofollow noopener">카카오맵 길찾기</a>';
      if (kakaoPlaceUrl) h += '<a class="btn btn-outline" href="' + esc(kakaoPlaceUrl) + '" target="_blank" rel="nofollow noopener">카카오맵 장소</a>';
    } else {
      h += '<a class="btn btn-primary" href="' + esc(kakaoUrl) + '" target="_blank" rel="nofollow noopener">카카오맵에서 검색</a>';
    }
    h += '<a class="btn btn-outline" href="' + esc(naverUrl) + '" target="_blank" rel="nofollow noopener">네이버지도</a>';
    h += '<button type="button" class="btn btn-outline copy-address-btn" data-copy-address="' + esc(addrLine) + '">주소 복사</button>';
    h += '<button type="button" class="btn btn-outline share-btn" data-share-url="' + esc(canonical) + '" data-share-title="' + esc(name + ' · 진짜 정보') + '">공유</button>';
    h += '<a class="btn btn-ghost" href="' + esc(reportCorrection) + '">제보하기</a>';
    h += '</div></header>';

    /* factgrid */
    if (specTiles.length) {
      h += '<section class="factgrid" id="factgrid" aria-label="객관 정보 요약">';
      specTiles.forEach(function (t) {
        var tv = t.value;
        var tsub = t.sub;
        if (t.key === 'hours' && t.state === 'unknown' && !hoursKnown) {
          /* M33.1: 영업시간 결측 — 애매한 '미확인' 대신 명확한 문구 + 보조 안내 */
          tv = '영업시간 정보 미확인';
          tsub = '방문 전 지도·전화 확인 권장';
        }
        h += '<div class="ftile ftile--' + esc(t.key) + (t.state === 'unknown' ? ' is-dim' : '') + '" data-tile="' + esc(t.key) + '" data-tile-state="' + esc(t.state) + '">';
        h += '<span class="ftile-top"><span class="ftile-ico" aria-hidden="true">' + tileIcon(t.key) + '</span><span class="ftile-lab">' + esc(t.label) + '</span></span>';
        h += '<strong class="ftile-val">' + esc(tv) + '</strong>';
        if (tsub) h += '<span class="ftile-sub">' + esc(tsub) + '</span>';
        if (t.src) h += '<span class="ftile-src">' + esc(t.src) + '</span>';
        h += '</div>';
      });
      h += '</section>';
    }

    /* map card */
    if (hasGeo) {
      h += '<section class="map-card" aria-label="위치 지도"><div class="map-frame">' +
        '<div class="map-loading" id="place-map-loading"><p class="map-loading-msg" role="status">지도를 불러오는 중…</p></div>' +
        '<div id="place-map" class="place-map" data-lat="' + esc(p.lat) + '" data-lng="' + esc(p.lng) + '" data-name="' + esc(name) + '" data-url="' + esc(base + '/matjip/place/' + (p.id || placeId) + '/') + '"></div>' +
        '</div><p class="map-fallback" id="place-map-fallback" hidden>지도 미리보기를 불러오지 못했습니다. 위 ‘카카오맵 길찾기’로 위치를 확인하세요.</p></section>';
    }

    var promoNote = '<p class="promo-note">이 구역의 객관 정보 중 일부는 협찬·체험단 글에서 발췌했습니다. 협찬 글은 주관 후기 근거에는 사용하지 않습니다.</p>';

    if (factFilled) {
      /* 영업시간·휴무 */
      h += '<section class="section" aria-labelledby="hours-title" id="facts-hours">' +
        '<div class="spec-head-row"><h2 class="section-title" id="hours-title">영업시간·휴무</h2><span class="fact-badge">객관 정보 · 최신 기준 ' + esc(latestFactMonth) + '</span></div>' +
        '<p class="fact-note">영업시간·휴무는 협찬 글을 포함한 최신 글에서 발췌한 객관 정보입니다. 각 항목의 날짜·출처·원문 링크를 함께 봅니다. 방문 시점에 달라질 수 있습니다.</p>' +
        (hoursNoText ? '<p class="hours-unknown-note" id="hours-unknown-note">영업시간 정보 미확인 — 방문 전 지도·전화 확인을 권장합니다. <a href="' + esc(reportCorrection) + '">제보하기</a></p>' : '') +
        (d.promo_note_hours ? promoNote : '') +
        '<div class="spec-grid">';
      factRows.forEach(function (r) {
        if (r.key === 'hours' && r.state === 'unknown' && !hoursKnown) r = Object.assign({}, r, { value: '영업시간 정보 미확인' });
        if (r.key === 'hours' || r.key === 'break_time' || r.key === 'closed_days') h += specCard(r);
      });
      h += '</div></section>';

      /* 주차 */
      h += '<section class="section" aria-labelledby="parking-title" id="facts-parking">' +
        '<div class="spec-head-row"><h2 class="section-title" id="parking-title">주차</h2><span class="fact-badge">객관 정보 · 최신 기준 ' + esc(latestFactMonth) + '</span></div>' +
        '<p class="fact-note">주차 스펙은 협찬 글을 포함한 최신 글에서 발췌한 객관 정보이고, 주차 유형·무료 여부·난이도 같은 체감 태그는 비협찬 후기 2건 이상이 같은 내용을 말한 것만 표시합니다.</p>' +
        (d.promo_note_parking ? promoNote : '') +
        '<div class="spec-grid">';
      factRows.forEach(function (r) { if (r.key === 'parking_spec') h += specCard(r); });
      h += '</div><div class="checks">' + checkCard(sections[0]) + checkCard(sections[2]) + '</div></section>';

      /* 혼밥·좌석 (카페는 혼밥 문구 없이 좌석·분위기 정보만) */
      h += '<section class="section" aria-labelledby="seat-title" id="facts-seat">' +
        '<div class="spec-head-row"><h2 class="section-title" id="seat-title">' + (isCafe ? '좌석·분위기 정보' : '혼밥 가능 여부와 좌석 정보') + '</h2><span class="fact-badge">객관 좌석 · 주관 체감 구분</span></div>' +
        '<p class="fact-note">' + (isCafe
          ? '다찌·카운터석·1인석 같은 좌석 스펙은 객관 정보(단일 출처일 수 있음)이고, ‘조용·웨이팅’ 같은 체감은 협찬·체험단이 아닌 비협찬 후기 2건 이상이 같은 내용을 말한 경우에만 표시하는 주관 후기입니다.'
          : '다찌·카운터석·1인석 같은 좌석 스펙은 객관 정보(단일 출처일 수 있음)이고, ‘혼밥 가능·조용·웨이팅’ 같은 체감은 협찬·체험단이 아닌 비협찬 후기 2건 이상이 같은 내용을 말한 경우에만 표시하는 주관 후기입니다.') + '</p>' +
        (d.promo_note_seat ? promoNote : '') +
        '<div class="spec-grid">';
      factRows.forEach(function (r) { if (r.key === 'counter_seat' || r.key === 'solo_seat' || r.key === 'restroom') h += specCard(r); });
      h += '</div>';
      h += '<p class="fact-note vote-guide" id="community-votes">' + voteGuideText(voteTargets.length > 0, 'facts') + '</p>';
      h += '<div class="subjective" id="subjective-reviews"><h3 class="check-title">주관 후기 체감 <span class="muted">· 비협찬 후기 교차 확인</span></h3><div class="checks">' + checkCard(sections[1]) + '</div></div>';
      if (tagVoteTargets.length) {
        h += '<div class="tag-votes" id="tag-votes" aria-label="태그 확인 평가"><span class="tag-votes-title">태그 평가</span>';
        tagVoteTargets.forEach(function (v) { h += voteGroup(v.key, v.label, 'tag-vote'); });
        h += '</div>';
      }
      h += '<p class="community-fallback" id="community-fallback" hidden>커뮤니티 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.</p>';
      h += '<div class="changelog" id="community-changelog" hidden><h3 class="changelog-title">최근 반영 이력</h3><ul class="changelog-list" id="community-changelog-list"></ul></div>';
      h += '<p class="spec-foot">※ 객관 정보는 글 작성 시점 기준으로, 영업시간·휴무·주차 조건은 바뀔 수 있으니 방문 전 매장에 확인하세요.</p>';
      h += '</section>';
    } else {
      /* 객관 정보가 없는 곳 — 사용자 확인 평가 섹션 */
      h += '<section class="section community" aria-labelledby="community-title" id="facts-seat">' +
        '<div class="spec-head-row"><h2 class="section-title" id="community-title">사용자 확인 평가</h2></div>' +
        '<p class="fact-note" id="community-votes">' + voteGuideText(voteTargets.length > 0, 'plain') + '</p>';
      if (tagVoteTargets.length) {
        h += '<div class="tag-votes" id="tag-votes" aria-label="태그 확인 평가"><span class="tag-votes-title">태그 평가</span>';
        tagVoteTargets.forEach(function (v) { h += voteGroup(v.key, v.label, 'tag-vote'); });
        h += '</div>';
      }
      h += '<p class="community-fallback" id="community-fallback" hidden>커뮤니티 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.</p>';
      h += '<div class="changelog" id="community-changelog" hidden><h3 class="changelog-title">최근 반영 이력</h3><ul class="changelog-list" id="community-changelog-list"></ul></div>';
      h += '</section>';
    }

    /* planb */
    if (planb.length) {
      h += '<section class="section planb" aria-labelledby="planb-title" id="planb"><h2 class="section-title" id="planb-title">주차 실패 시 플랜B</h2>' +
        '<p class="planb-note">' + esc(name) + ' 주차가 만차거나 어려울 때 가까운 주차 대안입니다. 거리는 직선거리, 도보는 80m/분 기준입니다.</p><ol class="planb-list">';
      planb.forEach(function (alt) {
        h += '<li class="planb-item" data-planb-id="' + esc(alt.id) + '" data-distance-m="' + esc(alt.distance_m) + '"><a href="' + esc(base + '/matjip/place/' + alt.id + '/') + '">';
        h += '<span class="planb-rank">B' + esc(alt.rank) + '</span><span class="planb-body"><span class="planb-top"><span class="planb-name">' + esc(alt.name) + '</span><span class="planb-arrow" aria-hidden="true">›</span></span>';
        h += '<span class="planb-meta">' + esc(alt.category_label) + ' · ' + (alt.distance_m <= 15 ? '같은 건물 · 바로 옆' : ('약 ' + esc(alt.distance_m) + 'm · 도보 ' + esc(alt.walk_min) + '분')) + (alt.within_500 ? ' · 반경 500m 내' : '') + '</span>';
        if (alt.parking_chips && alt.parking_chips.length) {
          h += '<span class="planb-chips">';
          alt.parking_chips.forEach(function (c) { h += '<span class="tag tone-park">' + esc(c) + '</span>'; });
          h += '</span>';
        }
        h += '</span></a></li>';
      });
      h += '</ol><p class="planb-foot">주차 사정은 방문 시점에 달라질 수 있습니다. 대안은 주차 쉬움·무료주차·자주식 장소 중 직선거리순으로 골랐습니다(반경 500m 내 우선).</p></section>';
    }

    /* confidence */
    h += '<section class="section" aria-labelledby="confidence-title" id="confidence"><div class="spec-head-row"><h2 class="section-title" id="confidence-title">마지막 확인일</h2>' +
      (confidence.key === 'low' ? '<span class="conf-badge conf-low">정보 부족</span>' : '') + '</div>';
    h += '<div class="conf-card">';
    if (confidence.key === 'low') h += '<p class="conf-reason"><strong>정보 부족</strong> — ' + esc(confidence.reason || '') + '</p>';
    h += '<dl class="conf-meta"><div><dt>마지막 확인일</dt><dd>' + esc(latestPostLabel) + ' <span class="muted">(최신 후기 기준)</span></dd></div>';
    if (latestFactLabel) h += '<div><dt>객관 정보 최신</dt><dd>' + esc(latestFactLabel) + '</dd></div>';
    h += '<div><dt>교차 확인</dt><dd>비협찬 후기 ' + esc(verifiedBloggers) + '명 · 확인한 후기 ' + esc(verifiedPosts) + '건</dd></div></dl>';
    if (disputed.length) {
      h += '<p class="conf-recheck conf-disputed"><strong>후기 엇갈림</strong> · ' + disputed.map(function (x) { return esc(x.title); }).join(', ') + ' <span class="muted">— 서로 다른 출처의 후기가 다릅니다. 아래 근거 목록에서 확인하세요.</span></p>';
    }
    if (recheckLabels.length) {
      h += '<p class="conf-recheck"><strong>재확인 필요</strong> · ' + esc(recheckLabels.join(', ')) + ' <span class="muted">— 6개월 이상 지난 객관 정보입니다.</span></p>';
    }
    h += '<p class="fact-note">주관 후기 태그는 협찬·체험단이 아닌 서로 다른 비협찬 후기 2건 이상이 같은 내용을 말한 경우에만 표시합니다. 6개월 이상 지난 객관 정보는 ‘재확인 필요’로 표시합니다.</p></div>';
    h += '<p class="review-jump"><a class="review-jump-link" id="reviews-jump" href="#reviews">협찬·광고 제외 후기 ' + posts.length + '건 보기 ↓</a></p>';
    h += '</section>';

    /* evidence */
    h += '<section class="section" aria-labelledby="evidence-title" id="evidence"><h2 class="section-title" id="evidence-title">근거 목록</h2>';
    h += '<details class="evidence-details" id="evidence-details"><summary class="evidence-summary"><span class="evidence-summary-label">근거·출처 보기</span><span class="evidence-summary-count">객관 출처 ' + factSourceCount + '건 · 확인한 후기 ' + posts.length + '건</span><span class="evidence-chevron" aria-hidden="true">▸</span></summary>';
    h += '<div class="evidence-body"><p class="fact-note">날짜 · 출처 · 원문 링크입니다. 주관 후기 근거는 협찬·체험단이 아닌 후기만 사용하고, 객관 정보는 협찬 글에서도 발췌할 수 있습니다(해당 구역에 표시).</p>';
    h += '<div class="evidence-group" id="reviews"><h3 class="evidence-group-title">협찬·광고 제외 후기 <span class="count">' + posts.length + '건</span> <span class="muted">· 확인한 후기</span></h3>';
    h += '<p class="fact-note review-note">협찬·체험단·광고 표기가 확인된 글을 뺀 목록입니다. 협찬 여부를 모두 확인한 것은 아닙니다. 인용은 원문에서 검증된 짧은 구절(최대 120자)이고, 전문은 원문 링크에서 확인하세요.</p>';
    if (rejectedPromo) h += '<p class="review-promo-count">협찬·체험단으로 분류해 제외한 글 ' + rejectedPromo + '건</p>';
    h += '<div class="review-filters" role="group" aria-label="후기 항목 필터">';
    h += '<button type="button" class="review-chip is-active" data-review-filter="all" data-review-name="전체" aria-pressed="true">전체 ' + posts.length + '</button>';
    if (quoteCount) h += '<button type="button" class="review-chip" data-review-filter="quote" data-review-name="인용" aria-pressed="false">인용 ' + quoteCount + '</button>';
    reviewFamilies.forEach(function (f) {
      h += '<button type="button" class="review-chip" data-review-filter="' + esc(f.key) + '" data-review-name="' + esc(f.label) + '" aria-pressed="false">' + esc(f.label) + ' ' + esc(f.count) + '</button>';
    });
    h += '</div>';
    h += '<p class="review-count" id="review-count" role="status" aria-live="polite">전체 ' + posts.length + '건</p>';
    h += '<ol class="review-list" id="review-list">';
    posts.forEach(function (post) {
      h += '<li class="review-card" data-review-families="' + esc((post.families || []).join(' ')) + '" data-review-has-quote="' + (post.quote ? 'true' : 'false') + '">';
      h += '<p class="review-meta"><span class="review-date">' + esc(post.post_date_dot) + '</span><span class="review-blog">' + esc(post.blog_name) + '</span></p>';
      if (post.quote) h += '<blockquote class="review-quote">' + esc(post.quote) + '</blockquote>';
      h += '<a class="review-link" href="' + esc(post.source_url) + '" target="_blank" rel="nofollow noopener">' + esc(post.post_title || '원문 보기') + ' ↗</a>';
      if (post.family_labels && post.family_labels.length) {
        h += '<p class="review-tags">';
        post.family_labels.forEach(function (l) { h += '<span class="review-tag">' + esc(l) + '</span>'; });
        h += '</p>';
      }
      h += '</li>';
    });
    h += '</ol>';
    h += '<p class="review-empty" id="review-empty" hidden>선택한 조건의 후기가 없어요.</p>';
    h += '<div class="review-more-wrap"><button type="button" class="btn btn-outline review-more" id="review-more" hidden>후기 더 보기</button>' +
      '<button type="button" class="btn btn-ghost review-collapse" id="review-collapse" hidden>후기 접기</button>' +
      '<a class="review-top" id="review-top" href="#reviews">맨 위로 ↑</a></div></div>';

    if (factSourceCount) {
      h += '<div class="evidence-group" id="objective-sources"><h3 class="evidence-group-title">객관 정보 출처</h3><ul class="source-list">';
      factRows.forEach(function (r) {
        if (!r.fact) return;
        h += '<li class="source-row"><span class="source-label">' + esc(r.label) + '</span><span class="source-meta">' + esc(r.fact.post_month) + ' · ' + esc(r.fact.blog_name) + '</span>' +
          '<a href="' + esc(r.fact.source_url) + '" target="_blank" rel="nofollow noopener">원문 보기 ↗</a></li>';
      });
      h += '</ul></div>';
    }
    if (tags.length || disputed.length) {
      h += '<div class="evidence-group" id="subjective-sources"><h3 class="evidence-group-title">주관 후기 태그 근거 <span class="muted">· 서로 다른 블로그 2명 이상 확인</span></h3>';
      tags.forEach(function (t) {
        if (!t.quotes || !t.quotes.length) return;
        h += '<div class="tag-evidence" data-code="' + esc(t.code) + '"><p class="tag-evidence-head"><strong>' + esc(t.label) + '</strong> <span class="muted">서로 다른 블로그 ' + esc(t.agree) + '명</span></p><ul class="source-list">';
        t.quotes.forEach(function (q) {
          h += '<li class="source-row"><span class="source-meta">' + esc(q.post_month) + ' · ' + esc(q.blog_name) + '</span><a href="' + esc(q.source_url) + '" target="_blank" rel="nofollow noopener">원문 보기 ↗</a></li>';
        });
        h += '</ul></div>';
      });
      disputed.forEach(function (xp) {
        h += '<div class="tag-evidence tag-evidence-disputed" data-code="' + esc(xp.code) + '"><p class="tag-evidence-head"><strong>' + esc(xp.title) + ' — 후기 엇갈림</strong></p>';
        (xp.sides || []).forEach(function (side) {
          h += '<p class="side-label">' + esc(side.label) + ' <span class="muted">' + esc(side.count) + '명</span></p><ul class="source-list">';
          (side.quotes || []).forEach(function (q) {
            h += '<li class="source-row"><span class="source-meta">' + esc(q.post_month) + ' · ' + esc(q.blog_name) + '</span><a href="' + esc(q.source_url) + '" target="_blank" rel="nofollow noopener">원문 보기 ↗</a></li>';
          });
          h += '</ul>';
        });
        h += '</div>';
      });
      h += '</div>';
    }
    h += '</div></details></section>';

    if (d.youtube) h += ytSection(p, d.youtube);
    if (d.gov_spend) h += govSection(d.gov_spend);

    /* report card */
    h += '<section class="section report-card" aria-labelledby="report-title"><h2 class="section-title" id="report-title">정보가 달라요?</h2>' +
      '<p class="muted">운영시간·주차 조건이 바뀌었거나 잘못된 내용이 있으면 알려 주세요. 로그인 없이 바로 제보하거나, 전용 제보 페이지에서 게시중단(삭제·권리) 요청을 접수할 수 있습니다. 제보는 다른 출처로 확인한 뒤에만 반영합니다.</p>' +
      '<div class="action-bar"><button type="button" class="btn btn-primary" data-report-open="correction">정보 제보</button>' +
      '<button type="button" class="btn btn-outline" data-report-open="owner">사장님 제보</button>' +
      '<a class="btn btn-outline" href="' + esc(reportTakedown) + '">게시중단 요청</a></div></section>';

    h += '<p class="disclaimer">블로그 후기 ' + esc(verifiedBloggers) + '건을 교차 확인한 요약이며, 방문 전 실제 운영·주차 조건을 확인하세요.</p>';

    /* 모바일 하단 액션 필 */
    h += '<div class="place-cta-bar" id="place-cta-bar" role="group" aria-label="빠른 동작">';
    if (hasGeo) {
      h += '<a class="cta-btn cta-primary" href="' + esc(dirUrl) + '" target="_blank" rel="nofollow noopener">' + SVG_ROUTE18 + '<span>길찾기</span></a>';
    } else {
      h += '<a class="cta-btn cta-primary" href="' + esc(kakaoUrl) + '" target="_blank" rel="nofollow noopener">' + SVG_ROUTE18 + '<span>카카오맵 검색</span></a>';
    }
    h += '<button type="button" class="cta-btn copy-address-btn" data-copy-address="' + esc(addrLine) + '" aria-label="주소 복사">' + SVG_COPY17 + '<span>복사</span></button>';
    h += '<button type="button" class="cta-btn share-btn" data-share-url="' + esc(canonical) + '" data-share-title="' + esc(name + ' · 진짜 정보') + '" aria-label="공유">' + SVG_SHARE17 + '<span>공유</span></button>';
    h += '<button type="button" class="cta-btn bookmark-btn" data-bookmark-id="' + esc(p.id || placeId) + '" data-bookmark-name="' + esc(name) + '" aria-pressed="false" aria-label="' + esc(name) + ' 찜하기">' + SVG_HEART17 + '<span>찜</span></button>';
    h += '</div>';
    h += '<div class="toast" id="toast" role="status" aria-live="polite" hidden></div>';

    /* 제보 모달 */
    h += '<div class="modal" id="report-modal" hidden role="dialog" aria-modal="true" aria-labelledby="report-modal-title">' +
      '<div class="modal-backdrop" data-report-close></div><div class="modal-panel" role="document">' +
      '<div class="modal-head"><h2 class="modal-title" id="report-modal-title">정보 제보 · ' + esc(name) + '</h2><button type="button" class="modal-x" data-report-close aria-label="닫기">×</button></div>' +
      '<form class="report-form" id="report-form" novalidate>' +
      '<fieldset class="rf-field"><legend class="rf-label">제보 유형</legend><div class="rf-options"><label><input type="radio" name="report_type" value="correction" checked> 정보 수정</label><label><input type="radio" name="report_type" value="owner"> 사장님 제보</label></div></fieldset>' +
      '<fieldset class="rf-field"><legend class="rf-label">작성자 표시</legend><div class="rf-options"><label><input type="radio" name="author_mode" value="anonymous" checked> 익명</label><label><input type="radio" name="author_mode" value="nickname"> 닉네임</label></div></fieldset>' +
      '<div class="rf-field" id="rf-nickname-row" hidden><label class="rf-label" for="rf-nickname">닉네임</label><input class="rf-input" id="rf-nickname" name="nickname" type="text" maxlength="16" autocomplete="off" placeholder="2~16자, 한글·영문·숫자·_ . -"></div>' +
      '<div class="rf-field" id="rf-contact-row" hidden><label class="rf-label" for="rf-contact">연락처 <span class="muted">(선택 · 비공개, 관리자만 확인)</span></label><input class="rf-input" id="rf-contact" name="contact" type="text" maxlength="120" autocomplete="off" placeholder="이메일 또는 전화번호"></div>' +
      '<div class="rf-field"><label class="rf-label" for="rf-message">내용 <span class="muted">(5~1,000자)</span></label><textarea class="rf-input rf-textarea" id="rf-message" name="message" rows="5" maxlength="1000" placeholder="예: 영업시간이 11시로 바뀌었어요."></textarea></div>' +
      '<p class="rf-error" id="rf-error" role="alert" hidden></p>' +
      '<div class="rf-actions"><button type="button" class="btn btn-ghost" data-report-close>취소</button><button type="submit" class="btn btn-primary" id="rf-submit">제보 보내기</button></div></form>' +
      '<div class="report-done" id="report-done" hidden><p class="report-done-msg" id="report-done-msg"></p>' +
      '<div class="delete-code-box"><span class="dc-label">제보 철회용 삭제 코드 (1회만 표시)</span><strong class="dc-code" id="delete-code"></strong><button type="button" class="btn btn-outline btn-sm" id="delete-code-copy">복사</button></div>' +
      '<p class="dc-note">삭제 코드는 다시 보여 드리지 않으니 꼭 저장해 주세요. 검수 전에는 아래에서 바로 철회할 수 있어요.</p>' +
      '<details class="withdraw-box" id="withdraw-box"><summary>제보 철회하기</summary><div class="withdraw-row"><input class="rf-input" id="withdraw-code" type="text" maxlength="16" placeholder="삭제 코드 (예: G8KK-F3R7)" autocomplete="off"><button type="button" class="btn btn-outline btn-sm" id="withdraw-btn">제보 철회</button></div><p class="rf-msg" id="withdraw-msg" role="status"></p></details>' +
      '<div class="rf-actions"><button type="button" class="btn btn-primary" id="report-done-close">닫기</button></div></div></div></div>';

    /* nearby placeholder (API 모드에서 같은 동네 3곳을 덧붙인다) */
    h += '<section class="section nearby" aria-labelledby="nearby-title" id="nearby-section" hidden><h2 class="section-title" id="nearby-title">' + esc(areaShort) + '의 다른 곳</h2><ul class="nearby-list" id="nearby-list"></ul></section>';
    h += '</article>';
    return h;
  }

  /* 정적 롤백 모드: 공개 JSON 한 건 + hours → 최소 본문 데이터 */
  function dataFromStatic(exp, hours) {
    if (!exp) return null;
    var expo = exp;
    var place = {
      id: expo.id, name: expo.name, category: expo.category, category_name: expo.category_name,
      subcategory: expo.subcategory, area_id: expo.area_id, area_name: expo.area_name, area_short: expo.area_short,
      address_road: expo.address_road, address_detail: expo.address_detail, lat: expo.lat, lng: expo.lng,
      kakao_place_url: expo.kakao_place_url, url: expo.url, verified_blogger_count: expo.verified_blogger_count,
      verified_post_count: expo.verified_post_count, latest_post_label: expo.latest_post_label,
      latest_post_date: expo.latest_post_date, latest_fact_month: expo.latest_fact_month,
      confidence: expo.confidence, parking_summary: expo.parking_summary, solo_label: expo.solo_label
    };
    var detail = {
      has_geo: typeof expo.lat === 'number' && isFinite(expo.lat),
      category_label: expo.subcategory,
      facts: expo.facts || {}, tags: expo.tags || [], disputed: expo.disputed || [], lead_quote: expo.lead_quote || null,
      posts: [], vote_targets: [], tag_vote_targets: [], sections: [], spec_tiles: [], fact_rows: [],
      positive_badges: [], review_families: [], review_quote_count: 0, recheck_fact_labels: [],
      rejected_promo_post_count: 0, planb: [], fact_filled_count: 0,
      youtube: null, gov_spend: null,
      latest_fact_label: expo.latest_fact_month || '',
      verified_blogger_count: expo.verified_blogger_count, verified_post_count: expo.verified_post_count
    };
    return { place: place, detail: detail, hours: hours || null };
  }

  /* ---------------- 하이드레이션 ---------------- */

  function fetchJson(url) {
    return fetch(url, { credentials: 'omit', headers: { Accept: 'application/json' } }).then(function (res) {
      if (!res.ok) throw new Error('http_' + res.status);
      return res.json();
    });
  }

  var PH = '<div class="place-loading" id="place-loading"><p class="place-loading-msg" role="status">장소 정보를 불러오는 중…</p></div>';

  function showLoadError() {
    if (!rootEl) return;
    rootEl.innerHTML = '<div class="place-loading"><p class="place-loading-msg" role="status">장소 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.</p>' +
      '<p class="place-loading-actions"><button type="button" class="btn btn-outline" id="place-retry">다시 시도</button> ' +
      '<a class="btn btn-ghost" href="' + esc(base + '/matjip/') + '">목록으로</a></p></div>';
    var btn = document.getElementById('place-retry');
    if (btn) btn.addEventListener('click', function () { start(); });
  }

  function loadApi() {
    return fetchJson(apiBase + '/api/places/' + encodeURIComponent(placeId));
  }

  function loadStatic() {
    var p1 = fetchJson(base + '/data/places.public.json').then(function (doc) {
      var list = (doc && doc.places) || [];
      for (var i = 0; i < list.length; i++) {
        if (list[i].id === placeId) return list[i];
      }
      return null;
    });
    var p2 = fetchJson(base + '/data/hours.json').then(function (doc) { return (doc && doc.hours) || {}; }).catch(function () { return {}; });
    return Promise.all([p1, p2]).then(function (arr) {
      var data = dataFromStatic(arr[0], arr[1][placeId] || null);
      if (!data) throw new Error('not_found');
      return data;
    });
  }

  function loadScript(src, done) {
    var s = document.createElement('script');
    s.src = src;
    s.async = false;
    s.onload = function () { if (done) done(true); };
    s.onerror = function () { if (done) done(false); };
    document.body.appendChild(s);
  }

  function start() {
    if (!rootEl || !placeId) return;
    if (rootEl.getAttribute('data-hydrated') === '1') return;
    rootEl.innerHTML = PH;
    var loader = DATA_MODE === 'static' ? loadStatic() : loadApi();
    loader.then(function (data) {
      hydrate(data);
    }, function () {
      showLoadError();
    });
  }

  function hydrate(data) {
    var html = renderPlaceHtml(data);
    rootEl.innerHTML = html;
    rootEl.setAttribute('data-hydrated', '1');
    document.body.classList.add('is-hydrated');

    /* hero 영업 상태 배지(hours.js 의 계산기 사용) — M33.1: 영업시간 미확인도 항상 표기 */
    var RH = window.RealInfoHours || null;
    var hours = data.hours || (data.detail && data.detail.hours) || null;
    function renderHeroStatus() {
      if (!RH) return;
      var wrap = document.getElementById('hero-status');
      var badge = document.getElementById('hero-status-badge');
      var textEl = document.getElementById('hero-hours-text');
      if (!wrap || !badge) return;
      var ctx = RH.kstNow();
      var st = hours ? RH.evalAt(hours, ctx) : { state: 'unknown' };
      badge.textContent = RH.labelFor(st, ctx, false);
      badge.setAttribute('data-status', st.state);
      if (textEl) textEl.textContent = RH.todayText(hours, ctx);
      wrap.hidden = false;
    }
    renderHeroStatus();
    window.setInterval(renderHeroStatus, 60000);

    if (window.RealInfoBookmarks && typeof window.RealInfoBookmarks.sync === 'function') {
      try { window.RealInfoBookmarks.sync(); } catch (e) { /* noop */ }
    }

    initDetailUi();

    /* 후기 있는 곳은 #reviews 해시로 바로 진입 지원 (initDetailUi 가 처리) */

    /* 커뮤니티 투표·제보 모달(community.js) 과 미니 지도(place-map.js) 는 본문이 생긴 뒤에 붙인다 */
    var v = assetV ? ('?v=' + encodeURIComponent(assetV)) : '';
    loadScript(base + '/assets/community.js' + v);
    if (data.detail && data.detail.has_geo) loadScript(base + '/assets/place-map.js' + v);

    /* 같은 동네 다른 곳 3곳 (API 모드) */
    var p = data.place || {};
    if (DATA_MODE !== 'static' && p.area_id) {
      fetchJson(apiBase + '/api/places?area=' + encodeURIComponent(p.area_id) + '&limit=6&sort=recent').then(function (doc) {
        var items = ((doc && doc.items) || []).filter(function (x) { return x.id !== p.id; }).slice(0, 3);
        if (!items.length) return;
        var sec = document.getElementById('nearby-section');
        var ul = document.getElementById('nearby-list');
        if (!sec || !ul) return;
        var nearbyHtml = '';
        items.forEach(function (n) {
          nearbyHtml += '<li><a href="' + esc(base + '/matjip/place/' + n.id + '/') + '"><span class="nearby-name">' + esc(n.name) + '</span>' +
            '<span class="nearby-meta">' + esc(n.subcategory || n.category_name || '') + '</span><span class="nearby-arrow" aria-hidden="true">›</span></a></li>';
        });
        ul.innerHTML = nearbyHtml;
        sec.hidden = false;
      }).catch(function () { /* noop */ });
    }
  }

  /* ---------------- 상세 동작(뒤로가기·복사·공유·근거 펼침·후기 페이징) ---------------- */

  function initDetailUi() {
    var back = document.getElementById('place-back-link') || document.querySelector('.place-nav .back-link');
    if (back) {
      back.addEventListener('click', function (ev) {
        var sameOriginRef = false;
        try {
          if (document.referrer) sameOriginRef = (new URL(document.referrer)).origin === window.location.origin;
        } catch (e) { sameOriginRef = false; }
        var hasSnap = false;
        try { hasSnap = !!window.sessionStorage.getItem(SNAP_KEY); } catch (e) { hasSnap = false; }
        if ((sameOriginRef || hasSnap) && window.history && window.history.length > 1) {
          ev.preventDefault();
          window.history.back();
        }
      });
    }

    var toastEl = document.getElementById('toast');
    var toastTimer = null;
    function showToast(message) {
      if (!toastEl) return;
      toastEl.textContent = message;
      toastEl.hidden = false;
      if (toastTimer) window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(function () { toastEl.hidden = true; }, 3200);
    }

    function legacyCopy(text) {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-1000px';
        document.body.appendChild(ta);
        ta.select();
        var ok = false;
        try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
        document.body.removeChild(ta);
        return ok;
      } catch (e) { return false; }
    }

    function copyText(text, okMessage, failMessage) {
      if (!text) {
        showToast(failMessage || '복사할 내용이 없어요.');
        return;
      }
      var done = function () { showToast(okMessage); };
      var fail = function () {
        if (legacyCopy(text)) showToast(okMessage);
        else showToast(failMessage || '복사하지 못했어요. 길게 눌러 복사해 주세요.');
      };
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          navigator.clipboard.writeText(text).then(done, fail);
          return;
        }
      } catch (e) { /* noop */ }
      fail();
    }

    Array.prototype.forEach.call(document.querySelectorAll('.copy-address-btn'), function (btn) {
      btn.addEventListener('click', function (ev) {
        var b = ev.currentTarget || ev.target;
        copyText(b ? b.getAttribute('data-copy-address') : '', '주소를 복사했어요', '주소를 복사하지 못했어요.');
      });
    });
    Array.prototype.forEach.call(document.querySelectorAll('.share-btn'), function (btn) {
      btn.addEventListener('click', function (ev) {
        var b = ev.currentTarget || ev.target;
        var url = (b && b.getAttribute('data-share-url')) || window.location.href;
        var title = (b && b.getAttribute('data-share-title')) || document.title;
        var fallback = function () {
          copyText(url, '링크를 복사했어요', '링크를 복사하지 못했어요. 주소창의 주소를 복사해 주세요.');
        };
        if (navigator.share) {
          try {
            navigator.share({ title: title, text: title, url: url }).catch(function (err) {
              if (err && err.name === 'AbortError') return;
              fallback();
            });
            return;
          } catch (e) { /* fallback */ }
        }
        fallback();
      });
    });

    var details = document.getElementById('evidence-details');
    if (!details) return;
    try {
      if (window.matchMedia && window.matchMedia('(min-width: 641px)').matches) details.open = true;
    } catch (e) { /* noop */ }

    function openReviews() {
      details.open = true;
      var target = document.getElementById('reviews');
      if (target && target.scrollIntoView) target.scrollIntoView({ block: 'start' });
    }

    var jump = document.getElementById('reviews-jump');
    if (jump) {
      jump.addEventListener('click', function (ev) {
        ev.preventDefault();
        openReviews();
        try {
          if (window.history && window.history.replaceState) window.history.replaceState(null, '', '#reviews');
        } catch (e) { /* noop */ }
      });
    }
    try {
      if (window.location && window.location.hash === '#reviews') openReviews();
    } catch (e) { /* noop */ }

    var filterBox = details.querySelector ? details.querySelector('.review-filters') : null;
    var list = document.getElementById('review-list');
    if (filterBox && list) {
      var chips = filterBox.querySelectorAll('.review-chip');
      var cards = list.querySelectorAll('.review-card');
      var countEl = document.getElementById('review-count');
      var emptyEl = document.getElementById('review-empty');
      var moreBtn = document.getElementById('review-more');
      var collapseBtn = document.getElementById('review-collapse');
      var topLink = document.getElementById('review-top');
      var activeKey = 'all';
      var activeName = '전체';
      var reviewLimit = REVIEW_INITIAL;

      var cardMatches = function (c, key) {
        if (key === 'all') return true;
        if (key === 'quote') return c.getAttribute('data-review-has-quote') === 'true';
        var fams = (c.getAttribute('data-review-families') || '').split(' ');
        return fams.indexOf(key) !== -1;
      };

      var updateReviewPaging = function () {
        var matched = 0;
        var shown = 0;
        for (var i = 0; i < cards.length; i++) {
          var c = cards[i];
          var ok = cardMatches(c, activeKey);
          if (ok) matched++;
          var visible = ok && shown < reviewLimit;
          c.hidden = !visible;
          if (visible) shown++;
        }
        if (countEl) countEl.textContent = activeKey === 'all' ? '전체 ' + matched + '건' : activeName + ' ' + matched + '건';
        if (emptyEl) emptyEl.hidden = matched !== 0;
        var remaining = matched - shown;
        if (moreBtn) {
          if (remaining > 0) {
            moreBtn.textContent = '후기 더 보기 (' + remaining + '건 남음)';
            moreBtn.hidden = false;
          } else {
            moreBtn.hidden = true;
          }
        }
        if (collapseBtn) collapseBtn.hidden = !(reviewLimit > REVIEW_INITIAL && shown > REVIEW_INITIAL);
        if (topLink) topLink.hidden = matched === 0;
      };

      var applyReviewFilter = function (key, name) {
        activeKey = key;
        activeName = name || '';
        reviewLimit = REVIEW_INITIAL;
        for (var j = 0; j < chips.length; j++) {
          var on = chips[j].getAttribute('data-review-filter') === key;
          if (chips[j].classList) chips[j].classList.toggle('is-active', on);
          chips[j].setAttribute('aria-pressed', on ? 'true' : 'false');
        }
        updateReviewPaging();
      };

      for (var k = 0; k < chips.length; k++) {
        (function (chip) {
          chip.addEventListener('click', function () {
            applyReviewFilter(chip.getAttribute('data-review-filter') || 'all', chip.getAttribute('data-review-name') || '');
          });
        })(chips[k]);
      }

      if (moreBtn) {
        moreBtn.addEventListener('click', function () {
          reviewLimit += REVIEW_STEP;
          updateReviewPaging();
        });
      }
      if (collapseBtn) {
        collapseBtn.addEventListener('click', function () {
          reviewLimit = REVIEW_INITIAL;
          updateReviewPaging();
          var target = document.getElementById('reviews');
          if (target && target.scrollIntoView) {
            try { target.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch (e) { target.scrollIntoView({ block: 'start' }); }
          }
        });
      }
      if (topLink) {
        topLink.addEventListener('click', function (ev) {
          ev.preventDefault();
          var target = document.getElementById('reviews');
          if (target && target.scrollIntoView) {
            try { target.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch (e) { target.scrollIntoView({ block: 'start' }); }
          }
          try {
            if (window.history && window.history.replaceState) window.history.replaceState(null, '', '#reviews');
          } catch (e) { /* noop */ }
        });
      }

      updateReviewPaging();
    }
  }

  window.RealInfoPlaceView = { renderPlaceHtml: renderPlaceHtml, dataFromStatic: dataFromStatic };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
