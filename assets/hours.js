/* real-info · 영업시간 구조화 데이터 상태 계산기 + 상세 히어로 배지 (M6 · M33.1)
   - Asia/Seoul 기준 현재 시각 / 선택한 요일·시각에서 영업 상태를 계산한다.
   - 목록 배지·방문 시각 필터는 app.js가 window.RealInfoHours를 사용한다.
   - M33.1: 영업시간 구조화 정보가 없는 곳(hours_known !== true)은 '시간 확인' 대신
     '영업시간 정보 미확인'으로 표기하고, 영업 중/지금 열림 같은 상태 배지가 뜨지 않는다. */
(function () {
  'use strict';

  var DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  var DAY_KO = { mon: '월', tue: '화', wed: '수', thu: '목', fri: '금', sat: '토', sun: '일' };
  var KST_OFFSET_MS = 9 * 3600 * 1000;
  var CLOSING_SOON_MIN = 30;

  function pad2(n) {
    return (n < 10 ? '0' : '') + n;
  }

  function toMin(hhmm) {
    var p = String(hhmm).split(':');
    return parseInt(p[0], 10) * 60 + parseInt(p[1], 10);
  }

  /* 저장 표기(25:00) → 화면 표기(01:00), 24:00은 그대로 */
  function fmtDisplay(m) {
    if (m === 1440) return '24:00';
    if (m > 1440) m -= 1440;
    return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60);
  }

  /* ts(ms)를 서울 벽시계로 읽는다. 인자가 없으면 지금. */
  function kstNow(ts) {
    var d = new Date((ts == null ? Date.now() : ts) + KST_OFFSET_MS);
    var y = d.getUTCFullYear();
    var mo = d.getUTCMonth() + 1;
    var day = d.getUTCDate();
    var weekday = (d.getUTCDay() + 6) % 7; /* 0=월 .. 6=일 */
    var hh = d.getUTCHours();
    var mm = d.getUTCMinutes();
    return {
      weekday: weekday,
      minute: hh * 60 + mm,
      week: Math.floor((day - 1) / 7) + 1,
      date: y + '-' + pad2(mo) + '-' + pad2(day),
      dayKo: DAY_KO[DAYS[weekday]],
      hhmm: pad2(hh) + ':' + pad2(mm)
    };
  }

  function evalAt(hours, ctx) {
    if (!hours || !hours.hours_known) return { state: 'unknown' };
    var days = hours.days || {};
    var day = days[DAYS[ctx.weekday]];
    if (!day) return { state: 'unknown' };

    /* 특정 날짜 예외 자리(exceptions) — 있으면 우선 적용 */
    if (ctx.date && hours.exceptions && hours.exceptions[ctx.date]) {
      var exc = hours.exceptions[ctx.date];
      if (exc && exc.closed === true) return { state: 'closed_day' };
      if (exc && exc.closed === false) {
        day = { closed: false, intervals: day.intervals, breaks: day.breaks, note: '' };
      }
    }

    var cw = day.closed_weeks || [];
    if (cw.length) {
      if (ctx.week === null || ctx.week === undefined) {
        return { state: 'partial_closed', note: day.note || '일부 휴무' };
      }
      if (cw.indexOf(ctx.week) !== -1) return { state: 'closed_day' };
    }
    if (day.closed) return { state: 'closed_day' };

    var todayIvs = (day.intervals || []).map(function (iv) {
      return [toMin(iv[0]), toMin(iv[1])];
    }).sort(function (a, b) { return a[0] - b[0]; });
    if (!todayIvs.length) return { state: 'unknown' };

    var dayBreaks = (day.breaks || []).map(function (b) {
      return [toMin(b[0]), toMin(b[1])];
    });
    var spans = todayIvs.map(function (iv) {
      return { s: iv[0], e: iv[1], breaks: dayBreaks };
    });
    /* 어제 영업이 자정을 넘긴 시간(25:00 등)은 오늘 00:00~01:00으로 이어진다 */
    var prevKey = DAYS[(ctx.weekday + 6) % 7];
    var prev = days[prevKey] || {};
    if (!prev.closed && !(prev.closed_weeks && prev.closed_weeks.length)) {
      (prev.intervals || []).forEach(function (iv) {
        var s0 = toMin(iv[0]);
        var e0 = toMin(iv[1]);
        if (e0 > 1440) spans.push({ s: s0 - 1440, e: e0 - 1440, breaks: [] });
      });
    }

    var cur = null;
    for (var i = 0; i < spans.length; i++) {
      if (spans[i].s <= ctx.minute && ctx.minute < spans[i].e) { cur = spans[i]; break; }
    }
    if (cur) {
      for (var j = 0; j < cur.breaks.length; j++) {
        var b = cur.breaks[j];
        if (b[0] <= ctx.minute && ctx.minute < b[1]) {
          return { state: 'break', resume: fmtDisplay(b[1]), closing: fmtDisplay(cur.e) };
        }
      }
      if (cur.e - ctx.minute <= CLOSING_SOON_MIN) {
        return { state: 'closing_soon', closing: fmtDisplay(cur.e) };
      }
      return { state: 'open', closing: fmtDisplay(cur.e) };
    }
    if (ctx.minute < todayIvs[0][0]) {
      return { state: 'before_open', opens: fmtDisplay(todayIvs[0][0]) };
    }
    return { state: 'closed' };
  }

  function labelFor(st, ctx, usePrefix) {
    var prefix = usePrefix ? (ctx.dayKo + ' ' + ctx.hhmm + ' ') : '';
    switch (st.state) {
      case 'unknown':
        /* M33.1: 영업시간 결측 — 애매한 '시간 확인' 대신 명확한 문구(접두 시각 없이) */
        return '영업시간 정보 미확인';
      case 'partial_closed':
        return st.note || '일부 휴무';
      case 'closed_day':
        return usePrefix ? (ctx.dayKo + ' 휴무') : '오늘 휴무';
      case 'open':
        return prefix + '영업 중 · ' + st.closing + ' 마감';
      case 'closing_soon':
        return prefix + '곧 마감 · ' + st.closing + ' 마감';
      case 'break':
        return prefix + '브레이크타임 · ' + st.resume + ' 재개';
      case 'before_open':
        return prefix + '영업 전 · ' + st.opens + ' 오픈';
      default:
        return prefix + '영업 종료';
    }
  }

  function isOpenState(st) {
    return !!st && (st.state === 'open' || st.state === 'closing_soon');
  }

  /* 상세 히어로: 오늘 영업시간 요약 (예: "오늘 10:30~21:00 · 브레이크 15:00~17:00") */
  function todayText(hours, ctx) {
    if (!hours || !hours.hours_known) return '방문 전 지도·전화 확인 권장';
    var day = (hours.days || {})[DAYS[ctx.weekday]];
    if (!day) return '';
    var cw = day.closed_weeks || [];
    if (day.closed || (cw.length && cw.indexOf(ctx.week) !== -1)) {
      return '오늘 ' + DAY_KO[DAYS[ctx.weekday]] + '요일 휴무';
    }
    var ivs = day.intervals || [];
    if (!ivs.length) return '';
    var text = '오늘 ' + ivs.map(function (iv) {
      return iv[0] + '~' + fmtDisplay(toMin(iv[1]));
    }).join(', ');
    var brs = day.breaks || [];
    if (brs.length) {
      text += ' · 브레이크 ' + brs.map(function (b) { return b[0] + '~' + b[1]; }).join(', ');
    }
    return text;
  }

  function initDetail() {
    var el = document.getElementById('place-hours');
    if (!el) return;
    var data;
    try { data = JSON.parse(el.textContent || '{}'); } catch (e) { return; }
    var hours = data.hours;
    var wrap = document.getElementById('hero-status');
    var badge = document.getElementById('hero-status-badge');
    var textEl = document.getElementById('hero-hours-text');
    if (!wrap || !badge) return;
    function render() {
      var ctx = kstNow();
      var st = evalAt(hours, ctx);
      badge.textContent = labelFor(st, ctx, false);
      badge.setAttribute('data-status', st.state);
      if (textEl) textEl.textContent = todayText(hours, ctx);
      wrap.hidden = false;
    }
    render();
    window.setInterval(render, 60000);
  }

  window.RealInfoHours = {
    DAYS: DAYS,
    DAY_KO: DAY_KO,
    kstNow: kstNow,
    evalAt: evalAt,
    labelFor: labelFor,
    isOpenState: isOpenState,
    todayText: todayText,
    fmtDisplay: fmtDisplay,
    toMin: toMin
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initDetail);
  } else {
    initDetail();
  }
})();
