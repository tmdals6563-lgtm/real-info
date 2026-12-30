/* real-info · 공용 스마트 검색 매처 (M29 — 홈 검색 = 목록 검색)
   - config/search.json(불용어·조사·동의어) + 장소 목록의 동네 축약으로 같은 검색 계획을 만든다.
   - app.js(목록)와 home.js(홈)이 이 매처 하나를 같이 쓴다 → 같은 검색어에 같은 결과 수.
   - 검색 텍스트(data/search-index.json)는 app.js·home.js 가 첫 검색 때 지연 로드한다.
   - 순수 함수만 둔다(DOM·저장소 접근 없음). */
(function () {
  'use strict';

  function compactSearch(s) {
    return String(s == null ? '' : s).toLowerCase().replace(/\s+/g, '');
  }

  function addUnique(list, value) {
    if (value && list.indexOf(value) === -1) list.push(value);
  }

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function create(cfg, places) {
    if (!cfg || typeof cfg !== 'object') cfg = {};
    var searchStop = {};
    var searchParticles = [];
    var searchAreasFull = {};
    var searchAreaAbbr = {};
    var searchAlias = {};
    var searchPhrases = [];

    (cfg.stopwords || []).forEach(function (w) {
      var c = compactSearch(w);
      if (c) searchStop[c] = true;
    });
    (cfg.particles || []).forEach(function (p) {
      addUnique(searchParticles, compactSearch(p));
    });
    searchParticles.sort(function (a, b) { return b.length - a.length; });
    (cfg.concepts || []).forEach(function (concept) {
      var targets = [];
      (concept.targets || []).forEach(function (t) { addUnique(targets, compactSearch(t)); });
      var entry = { id: concept.id || '', targets: targets };
      (concept.aliases || []).forEach(function (a) {
        var raw = String(a == null ? '' : a).trim().toLowerCase().replace(/\s+/g, ' ');
        var c = compactSearch(raw);
        if (!c) return;
        if (!hasOwn(searchAlias, c)) searchAlias[c] = entry;
        if (raw.indexOf(' ') !== -1) {
          searchPhrases.push({ phrase: raw, compact: c });
        }
      });
    });
    searchPhrases.sort(function (a, b) { return b.phrase.length - a.phrase.length; });
    /* 동네 축약(나성동↔나성, 도담동↔도담) — 장소 데이터의 area_short에서 만든다 */
    (places || []).forEach(function (p) {
      var short = compactSearch((p && p.area_short) || '');
      if (!short) return;
      searchAreasFull[short] = true;
      if (short.length >= 2 && short.charAt(short.length - 1) === '동') {
        searchAreaAbbr[short.slice(0, -1)] = short;
      }
    });

    function isSearchVocab(token) {
      return !!(hasOwn(searchStop, token) || hasOwn(searchAreasFull, token) ||
        hasOwn(searchAreaAbbr, token) || hasOwn(searchAlias, token));
    }

    function searchTermsFor(token) {
      if (hasOwn(searchStop, token)) return null;
      if (hasOwn(searchAlias, token)) {
        return searchAlias[token].targets.slice();
      }
      if (hasOwn(searchAreasFull, token)) return [token];
      if (hasOwn(searchAreaAbbr, token)) {
        return [token, searchAreaAbbr[token]];
      }
      return null;
    }

    function searchTokenForms(token) {
      var forms = [token];
      for (var i = 0; i < searchParticles.length; i++) {
        var p = searchParticles[i];
        if (!p) continue;
        if (token.length > p.length + 1 && token.slice(-p.length) === p) {
          addUnique(forms, token.slice(0, -p.length));
        }
      }
      return forms;
    }

    function segmentSearchToken(token, depth) {
      if (!token) return null;
      if (isSearchVocab(token)) return [token];
      if (depth >= 4) return null;
      for (var i = token.length - 1; i >= 1; i--) {
        var left = token.slice(0, i);
        if (!isSearchVocab(left)) continue;
        var rest = segmentSearchToken(token.slice(i), depth + 1);
        if (rest) return [left].concat(rest);
      }
      return null;
    }

    /* 토큰 하나 → 그룹 배열. 토큰은 '모든 그룹'을 만족해야 하고(AND),
       그룹은 '아무 단어'나 검색 인덱스에 들어 있으면 통과(OR).
       불용어만 남은 토큰은 null(무시). */
    function buildSearchTokenPlan(rawToken) {
      var token = compactSearch(rawToken);
      if (!token) return null;
      var forms = searchTokenForms(token);
      var i;
      for (i = 0; i < forms.length; i++) {
        if (hasOwn(searchStop, forms[i])) return null;
      }
      for (i = 0; i < forms.length; i++) {
        if (isSearchVocab(forms[i])) {
          var terms = searchTermsFor(forms[i]);
          return terms && terms.length ? [terms] : null;
        }
      }
      for (i = 0; i < forms.length; i++) {
        var seg = segmentSearchToken(forms[i], 0);
        if (seg) {
          var groups = [];
          for (var s = 0; s < seg.length; s++) {
            var g = searchTermsFor(seg[s]);
            if (g && g.length) groups.push(g);
          }
          return groups.length ? groups : null;
        }
      }
      return [forms];
    }

    function buildPlan(rawQuery) {
      var text = String(rawQuery == null ? '' : rawQuery).toLowerCase().replace(/\s+/g, ' ').trim();
      for (var i = 0; i < searchPhrases.length; i++) {
        if (text.indexOf(searchPhrases[i].phrase) !== -1) {
          text = text.split(searchPhrases[i].phrase).join(searchPhrases[i].compact);
        }
      }
      var rawTokens = text.split(/[\s,]+/);
      var tokens = [];
      for (var j = 0; j < rawTokens.length; j++) {
        var t = rawTokens[j].replace(/^[\.~!?()\[\]"'\u00b7\u2026]+|[\.~!?()\[\]"'\u00b7\u2026]+$/g, '');
        if (!t) continue;
        var plan = buildSearchTokenPlan(t);
        if (plan) tokens.push(plan);
      }
      return { active: tokens.length > 0, tokens: tokens };
    }

    /* hay = 공백을 뺀 소문자 검색 텍스트(compactSearch 결과) */
    function matchesCompacted(hay, plan) {
      if (!plan || !plan.active) return true;
      var text = hay || '';
      for (var i = 0; i < plan.tokens.length; i++) {
        var groups = plan.tokens[i];
        for (var g = 0; g < groups.length; g++) {
          var terms = groups[g];
          var ok = false;
          for (var k = 0; k < terms.length; k++) {
            if (terms[k] && text.indexOf(terms[k]) !== -1) { ok = true; break; }
          }
          if (!ok) return false;
        }
      }
      return true;
    }

    function matches(rawText, plan) {
      return matchesCompacted(compactSearch(rawText || ''), plan);
    }

    return {
      buildPlan: buildPlan,
      matches: matches,
      matchesCompacted: matchesCompacted,
      compact: compactSearch
    };
  }

  window.RealInfoSearch = {
    create: create,
    compact: compactSearch
  };
})();
