/* =====================================================================
 * 과거형 블록 정원 — 문제 생성과 채점
 * ---------------------------------------------------------------------
 * 화면(DOM)을 전혀 건드리지 않는 순수 함수만 있어요.
 * 문제 유형
 *   write-en  : 영어 현재형 → 과거형 쓰기
 *   write-ko  : 한국어 뜻   → 과거형 쓰기
 *   choice-en : 영어 현재형 → 4지선다
 *   choice-ko : 한국어 뜻   → 4지선다
 *   (1번 is / are는 문장 빈칸 채우기로 바뀌어 쓰기·고르기로 나와요)
 * ===================================================================== */
window.PTG = window.PTG || {};

PTG.Quiz = (function () {
  'use strict';

  function verbs() { return PTG.VERBS; }
  function verbById(id) { return verbs().find(v => v.id === id); }

  // 쓰기 답변 정리: 앞뒤 공백과 대소문자만 정리해요 (철자는 그대로 비교)
  function normalize(s) { return String(s == null ? '' : s).trim().toLowerCase(); }

  function shuffle(arr, rng) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // 규칙 변화(-ed)로 잘못 만든 형태: 불규칙 동사 오답 보기에 써요
  function regularPast(base) {
    if (/e$/.test(base)) return base + 'd';
    if (/[^aeiou]y$/.test(base)) return base.slice(0, -1) + 'ied';
    if (/^[^aeiou]*[aeiou][^aeiouwxy]$/.test(base)) return base + base.slice(-1) + 'ed';  // run → runned
    return base + 'ed';
  }

  function koLabel(v) { return v.koClue || v.ko; }
  function acceptedOf(v) { return v.past.map(normalize); }

  /* ---------- 객관식 보기 ---------- */
  function similarity(a, b) {
    let s = 0;
    if (a[0] === b[0]) s += 3;
    if (a[a.length - 1] === b[b.length - 1]) s += 1;
    if (Math.abs(a.length - b.length) <= 1) s += 1;
    return s;
  }

  // 정답 하나 + 서로 다른 오답 3개. 허용되는 다른 정답과 뜻이 겹치는 동사는 오답에서 빼요.
  function buildOptions(v, rng) {
    const accepted = acceptedOf(v);
    const correct = v.past[Math.floor(rng() * v.past.length)];
    const banned = new Set(accepted);
    (v.confusers || []).forEach(id => verbById(id).past.forEach(p => banned.add(normalize(p))));
    const picked = [];
    const used = new Set([normalize(correct)]);
    const tryAdd = w => {
      const n = normalize(w);
      if (!n || used.has(n) || banned.has(n) || picked.length >= 3) return;
      used.add(n); picked.push(w);
    };
    // 1) 현재형 그대로 (과거형과 같은 put·read는 자동으로 빠짐)
    tryAdd(v.base);
    // 2) -ed를 잘못 붙인 형태
    if (!v.noRegular) tryAdd(regularPast(v.base));
    // 3) 직접 정한 오답
    shuffle(v.extraWrong || [], rng).slice(0, 1).forEach(tryAdd);
    // 4) 모양이 비슷한 다른 동사의 과거형
    const pool = verbs()
      .filter(o => !o.be && o.id !== v.id)
      .map(o => ({ w: o.past[0], s: similarity(o.past[0], correct) + rng() * 1.5 }))
      .sort((a, b) => b.s - a.s);
    for (const p of pool) { if (picked.length >= 3) break; tryAdd(p.w); }
    const options = shuffle([correct].concat(picked), rng);
    return { options, correctIndex: options.indexOf(correct) };
  }

  /* ---------- 힌트와 해설 ---------- */
  function letterHint(ans) {
    return `${ans[0]}(으)로 시작하는 ${ans.length}글자예요.`;
  }

  // 첫 오답 뒤 보여 줄 짧은 힌트 (학생이 쓴/고른 답을 보고 골라요)
  function hintFor(q, given) {
    const v = verbById(q.verbId);
    if (v.be) {
      return '힌트: 주어가 한 명(하나)인지, 여럿인지 살펴보세요.';
    }
    const g = normalize(given);
    const ans = v.past[0];
    if (g && g === normalize(v.base)) return `힌트: 현재형 그대로가 아니에요. ${letterHint(ans)}`;
    if (g && g === regularPast(v.base) && !acceptedOf(v).includes(g)) return `힌트: -ed를 붙이지 않는 동사예요. ${letterHint(ans)}`;
    const other = verbs().find(o => !o.be && o.id !== v.id && acceptedOf(o).includes(g));
    if (other) return `힌트: ${other.past[0]}는 ${other.base}의 과거형이에요. 정답은 ${letterHint(ans)}`;
    if (v.past.length > 1) return `힌트: ${ans[0]}(으)로 시작하고 -ed나 -t로 끝나요.`;
    if (normalize(v.base) === normalize(ans)) return '힌트: 현재형과 철자가 똑같아요.';
    return `힌트: ${letterHint(ans)}`;
  }

  function answerText(v) { return v.past.join(' / '); }

  function explanationFor(q) {
    const v = verbById(q.verbId);
    if (v.be) {
      const many = q.answer === 'were';
      return `${q.sentence.subject}${many ? '처럼 여럿이면' : '처럼 한 명(하나)이면'} ${q.answer}를 써요. (is → was, are → were)`;
    }
    return `${v.base} → ${answerText(v)} (${v.ko})`;
  }

  /* ---------- 문제 만들기 ---------- */
  function makeQuestion(v, type, rng) {
    const kind = type.startsWith('choice') ? 'choice' : 'write';
    const clue = type.endsWith('-ko') ? 'ko' : 'en';
    const q = { verbId: v.id, type, kind, clue };
    if (v.be) {
      const s = v.sentences[Math.floor(rng() * v.sentences.length)];
      q.clue = 'sentence';
      q.sentence = s;
      q.accepted = [s.answer];
      q.answer = s.answer;
      q.prompt = kind === 'write' ? '빈칸에 알맞은 말을 쓰세요.' : '빈칸에 알맞은 말을 고르세요.';
      q.lines = [s.today, '→ ' + s.blank];
      if (kind === 'choice') {
        const options = shuffle(['was', 'were', 'is', 'are'], rng);
        q.options = options; q.correctIndex = options.indexOf(s.answer);
      }
    } else {
      q.accepted = acceptedOf(v);
      q.answer = answerText(v);
      const target = clue === 'en' ? v.base : `‘${koLabel(v)}’`;
      q.clueText = clue === 'en' ? v.base : koLabel(v);
      if (kind === 'write') {
        q.prompt = clue === 'en' ? `${target}의 과거형을 쓰세요.` : `${target}의 과거형을 영어로 쓰세요.`;
      } else {
        q.prompt = `${target}의 과거형을 고르세요.`;
        const o = buildOptions(v, rng);
        q.options = o.options; q.correctIndex = o.correctIndex;
      }
      q.lines = [];
    }
    q.note = v.note || '';
    return q;
  }

  // 유형을 고르게 나눠요
  function assignTypes(n, mode, rng) {
    let cycle;
    if (mode === 'write') cycle = ['write-en', 'write-ko'];
    else if (mode === 'choice') cycle = ['choice-en', 'choice-ko'];
    else cycle = ['write-en', 'write-ko', 'choice'];
    const offset = Math.floor(rng() * cycle.length);
    let types = shuffle(Array.from({ length: n }, (_, i) => cycle[(i + offset) % cycle.length]), rng);
    if (mode === 'mixed') {          // 고르기 문제도 영어·한국어 단서를 번갈아
      let k = Math.floor(rng() * 2);
      types = types.map(t => t === 'choice' ? (k++ % 2 ? 'choice-ko' : 'choice-en') : t);
    }
    return types;
  }

  // 한 회차의 문제 목록. ids의 동사를 한 번씩만 써요.
  function buildRound(ids, mode, rng) {
    const order = shuffle(Array.from(new Set(ids)), rng);
    const types = assignTypes(order.length, mode, rng);
    return order.map((id, i) => makeQuestion(verbById(id), types[i], rng));
  }

  function pickVerbIds(count, rng) {
    return shuffle(verbs().map(v => v.id), rng).slice(0, Math.min(count, verbs().length));
  }

  // 채점: 쓰기는 문자열, 고르기는 보기 번호(0~3)
  function grade(q, given) {
    if (q.kind === 'choice') return Number(given) === q.correctIndex;
    return q.accepted.includes(normalize(given));
  }

  // 정답 뒤에 보여 줄 칭찬 문구
  function correctMessage(q) {
    const v = verbById(q.verbId);
    if (v.be) return `정답이에요! ${q.sentence.blank.replace('___', q.answer)}`;
    return `정답이에요! ${v.base} → ${answerText(v)}`;
  }

  return {
    normalize, shuffle, regularPast, buildOptions, makeQuestion, assignTypes, buildRound,
    pickVerbIds, grade, hintFor, explanationFor, correctMessage, verbById, koLabel, answerText,
  };
})();
