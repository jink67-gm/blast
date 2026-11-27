/* 브라우저 자동화 검사 (Playwright + Chromium)
 *   node past-tense-garden/tests/e2e.js            → 검사 실행
 *   SHOTS=1 node past-tense-garden/tests/e2e.js    → 화면 캡처도 저장 (tests/shots/)
 * index.html을 file:// 주소로 직접 열어요 (교사가 더블클릭하는 것과 같은 방식).
 * 일부 검사는 특정 상황(막힌 보드 등)을 빠르게 만들려고 window.PTG.app 으로
 * 보드·별을 미리 맞춘 뒤, 실제 클릭·키보드·터치로 조작해 결과를 확인해요.
 */
'use strict';
const path = require('path');
const fs = require('fs');
const { chromium, devices } = require('playwright');

const ROOT = path.join(__dirname, '..');
const URL = 'file://' + path.join(ROOT, 'index.html');
const SHOTS = process.env.SHOTS ? path.join(__dirname, 'shots') : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

let pass = 0, fail = 0;
const failures = [];
function check(name, cond, detail) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; failures.push(name); console.log('  ✕ ' + name + (detail !== undefined ? '  → ' + JSON.stringify(detail) : '')); }
}
function section(t) { console.log('\n■ ' + t); }

/* ---------- 도우미 ---------- */
async function open(browser, opts = {}) {
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 1280, height: 860 } }, opts.ctx || {}));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  if (opts.clock) await page.clock.install();
  await page.goto(URL + (opts.query || '?seed=7'));
  if (opts.clock) { await page.clock.pauseAt(Date.now() + 1000); page._clock = true; }
  return { ctx, page, errors };
}
async function start(page, count = '10', type = 'mixed') {
  await page.check(`input[name="count"][value="${count}"]`);
  await page.check(`input[name="qtype"][value="${type}"]`);
  await page.click('#btn-start');
}
const st = page => page.evaluate(() => {
  const S = PTG.app.game.state;
  return { phase: S.phase, score: S.score, stars: S.stars, streak: S.streak, qDone: S.qDone, total: S.questions.length,
    left: S.hand.filter(p => !p.used).length, placed: S.placedInBatch, playMs: S.playMs, filled: S.board.flat().filter(v => v !== null).length,
    bombs: S.stats.bombs, hand: S.hand.map(p => p.uid).join(','), quizOpen: !document.getElementById('quiz-overlay').classList.contains('hidden') };
});
const cell = (page, r, c) => page.locator(`#cell-${r}-${c}`);
async function setHand(page, names) {
  await page.evaluate(names => {
    const S = PTG.app.game.state;
    S.hand = names.map((n, i) => ({ uid: 5000 + i + Math.floor(Math.random() * 1e6), shape: PTG.Puzzle.SHAPES.find(s => s.name === n), color: i % 6, used: false }));
    S.placedInBatch = 0;
    PTG.app.refresh();
  }, names);
}
async function setBoard(page, rows) {     // rows: 8개의 문자열, '#'=블록
  await page.evaluate(rows => {
    const S = PTG.app.game.state;
    S.board = rows.map(r => [...r].map(ch => ch === '#' ? 1 : null));
    PTG.app.refresh();
  }, rows);
}
async function setStars(page, n) { await page.evaluate(n => { PTG.app.game.state.stars = n; PTG.app.refresh(); }, n); }
async function settle(page) { if (page._clock) await page.clock.runFor(700); }
async function waitQuiz(page) { await settle(page); await page.waitForSelector('#quiz-overlay:not(.hidden)', { timeout: 4000 }); }

// 현재 블록 i를 둘 수 있는 첫 자리를 찾아 실제 클릭으로 놓아요
async function placeAnywhere(page, i) {
  const spot = await page.evaluate(i => {
    const S = PTG.app.game.state, p = S.hand[i];
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (PTG.Puzzle.canPlace(S.board, p.shape, r, c)) return [r, c];
    return null;
  }, i);
  if (!spot) return false;
  await page.click(`#hand .piece[data-index="${i}"]`);
  await cell(page, spot[0], spot[1]).click();
  await settle(page);
  await page.waitForFunction(() => !PTG.app.ui.busy || PTG.app.game.state.phase !== 'play');
  return true;
}
// 한 묶음(3개)을 실제 조작으로 모두 놓아요. 막히면 '보드 비우기'
async function playBatch(page) {
  for (let k = 0; k < 3; k++) {
    await page.waitForFunction(() => !PTG.app.ui.busy);
    const idx = await page.evaluate(() => PTG.app.game.state.hand.findIndex(p => !p.used));
    if (idx < 0) break;
    if (!(await placeAnywhere(page, idx))) {
      const anyIdx = await page.evaluate(() => {
        const S = PTG.app.game.state;
        return S.hand.findIndex(p => !p.used && PTG.Puzzle.canPlaceAnywhere(S.board, p.shape));
      });
      if (anyIdx >= 0) { await placeAnywhere(page, anyIdx); continue; }
      await page.click('#stuck-clear');
      await placeAnywhere(page, idx);
    }
  }
  await waitQuiz(page);
}
async function currentQ(page) { return page.evaluate(() => JSON.parse(JSON.stringify(PTG.app.game.state.quiz.q))); }
async function answer(page, q, correct, typed) {
  if (q.kind === 'write') {
    await page.fill('#quiz-input', correct ? (typed || q.accepted[0]) : 'zzz');
    await page.click('#quiz-submit');
  } else {
    const idx = correct ? q.correctIndex : (q.correctIndex + 1) % 4;
    await page.click(`#quiz-options .option[data-index="${idx}"]:not(:disabled)`).catch(async () => {
      const alt = [0, 1, 2, 3].find(i => i !== q.correctIndex);
      await page.click(`#quiz-options .option:not(:disabled)[data-index="${alt}"]`);
    });
  }
}
async function wrongTwice(page, q) {
  if (q.kind === 'write') {
    await page.fill('#quiz-input', 'zzz'); await page.click('#quiz-submit');
    await page.fill('#quiz-input', 'yyy'); await page.click('#quiz-submit');
  } else {
    const wrong = [0, 1, 2, 3].filter(i => i !== q.correctIndex);
    await page.click(`#quiz-options .option[data-index="${wrong[0]}"]`);
    await page.click(`#quiz-options .option[data-index="${wrong[1]}"]`);
  }
}
async function cont(page) { await page.click('#quiz-continue'); }

(async () => {
  const browser = await chromium.launch();

  /* ===== 1. 시작과 첫 묶음 ===== */
  section('1. 시작 화면 → 바로 블록 배치, 3번째 배치 뒤 퀴즈');
  {
    const { ctx, page, errors } = await open(browser);
    check('기본값: 10문제·섞어서', await page.isChecked('input[name="count"][value="10"]') && await page.isChecked('input[name="qtype"][value="mixed"]'));
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'pc-start.png') });
    await page.click('#btn-start');
    let s = await st(page);
    check('시작 즉시 퍼즐 + 빈 보드 + 블록 3개', s.phase === 'play' && s.filled === 0 && s.left === 3);
    check('HUD 표시: 남은 블록 3개 · 영어 0/10', (await page.textContent('#hud-left')) === '3개' && (await page.textContent('#hud-quiz')) === '0/10');
    await placeAnywhere(page, 0);
    s = await st(page);
    check('첫 번째 배치 → 퀴즈 없음, 남은 블록 2개', !s.quizOpen && s.phase === 'play' && (await page.textContent('#hud-left')) === '2개');
    // 미리보기 확인 (마우스 hover)
    await page.click('#hand .piece[data-index="1"]');
    await cell(page, 4, 4).hover();
    check('마우스 올리면 놓을 모양 미리보기', (await page.locator('.cell.pv-ok, .cell.pv-bad').count()) > 0);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'pc-preview.png') });
    await placeAnywhere(page, 1);
    s = await st(page);
    check('두 번째 배치 → 퀴즈 없음', !s.quizOpen && s.phase === 'play');
    await placeAnywhere(page, 2);
    await waitQuiz(page);
    s = await st(page);
    check('세 번째 배치 → 퀴즈 1개 열림', s.quizOpen && s.phase === 'quiz' && (await page.textContent('#quiz-count')).includes('문제 1 / 10'));
    check('퀴즈 중 보드·스킬 잠김 (inert)', await page.evaluate(() => document.getElementById('play-main').inert === true));
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'pc-quiz.png') });
    check('콘솔 오류 없음', errors.length === 0, errors);
    await ctx.close();
  }

  /* ===== 2. 50문제 회차 ===== */
  section('2. 50문제 회차 · 채점 (실제 조작으로 50묶음)');
  {
    const { ctx, page, errors } = await open(browser, { query: '?seed=50' });
    await start(page, '50', 'write');
    const seen = [];
    const special = {};
    for (let i = 0; i < 50; i++) {
      await playBatch(page);
      const q = await currentQ(page);
      seen.push(q.verbId);
      const prompt = await page.textContent('#quiz-prompt');
      if (q.verbId === 4 && q.clue === 'ko') special.bring = prompt;
      if (q.verbId === 19 && q.clue === 'ko') special.get = prompt;
      if (q.verbId === 38 && q.clue === 'ko') special.say = prompt;
      if (q.verbId === 45 && q.clue === 'ko') special.speak = prompt;
      let typed = q.accepted[0];
      if (q.verbId === 38) typed = 'SAID ';
      if (q.verbId === 27) typed = 'learnt';
      if (q.verbId === 1) special.be = { sentence: (await page.textContent('#quiz-lines')), answer: q.answer };
      if (q.verbId === 1) {
        // 반대 형태는 오답이어야 해요
        const other = q.answer === 'was' ? 'were' : 'was';
        await page.fill('#quiz-input', other); await page.click('#quiz-submit');
        special.beWrongFirst = (await page.textContent('#quiz-feedback')).includes('아쉬워요');
      }
      await page.fill('#quiz-input', typed);
      await page.click('#quiz-submit');
      const fb = await page.textContent('#quiz-feedback');
      if (!fb.includes('정답이에요')) special['fail_' + q.verbId] = fb;
      if (q.verbId === 38) special.said = fb.includes('정답이에요');
      if (q.verbId === 27) special.learn = fb;
      if (q.verbId === 34) special.read = fb;
      if (q.verbId === 33) special.put = fb.includes('정답이에요');
      if (q.verbId === 1) special.beOk = fb.includes('정답이에요');
      await cont(page);
    }
    const s = await st(page);
    check('50문제: 50개 모두 정확히 한 번씩', seen.length === 50 && new Set(seen).size === 50 && Math.min(...seen) === 1 && Math.max(...seen) === 50);
    check("'SAID ' 정답 처리", special.said === true);
    check('learnt 정답 + 피드백에 learned / learnt 모두 표시', /정답이에요/.test(special.learn || '') && /learned \/ learnt/.test(special.learn || ''), special.learn);
    check('read 정답 + 발음 안내', /정답이에요/.test(special.read || '') && (special.read || '').includes('철자는 같고 발음이 달라요. 현재형 /riːd/, 과거형 /red/.'), special.read);
    check('put → put 정답', special.put === true);
    check(`is/are 문맥 채점 (${special.be && special.be.answer}): 맞는 형태 정답, 반대 형태 오답`, special.beOk === true && special.beWrongFirst === true, special.be);
    const failed = Object.keys(special).filter(k => k.startsWith('fail_'));
    check('정답 입력은 모두 정답 처리', failed.length === 0, failed.map(k => [k, special[k]]));
    // bring/get 단서: 이번 회차는 무작위라 한국어 단서가 안 나올 수 있어 프롬프트 생성 결과도 함께 확인
    const prompts = await page.evaluate(() => {
      const r = PTG.Puzzle.seededRng(1);
      return [4, 19, 38, 45].map(id => PTG.Quiz.makeQuestion(PTG.Quiz.verbById(id), 'write-ko', r).prompt);
    });
    check('bring·get 한국어 단서 구분', prompts[0].includes('가져오다(bring)') && prompts[1].includes('가져오다(get)'), prompts);
    check('say·speak 한국어 단서 표시', prompts[2].includes('말하다(say)') && prompts[3].includes('이야기하다(speak)'), prompts);
    if (special.bring || special.get) check('실제 화면의 bring/get 단서', (!special.bring || special.bring.includes('(bring)')) && (!special.get || special.get.includes('(get)')), [special.bring, special.get]);
    check('50번째 뒤 결과 화면', s.phase === 'result' && await page.isVisible('#screen-result'));
    check('콘솔 오류 없음', errors.length === 0, errors);
    await ctx.close();
  }

  /* ===== 3. 객관식, 두 번 오답, 연타 ===== */
  section('3. 객관식 보기 · 두 번 틀린 뒤 계속 · 연타 방지');
  {
    const { ctx, page, errors } = await open(browser, { query: '?seed=3' });
    await start(page, '20', 'choice');
    let okOpts = true;
    for (let i = 0; i < 6; i++) {
      await playBatch(page);
      const q = await currentQ(page);
      const opts = await page.$$eval('#quiz-options .option .opt-text', els => els.map(e => e.textContent.trim().toLowerCase()));
      const correctCnt = opts.filter(o => q.accepted.includes(o)).length;
      if (opts.length !== 4 || new Set(opts).size !== 4 || correctCnt !== 1) okOpts = false;
      if (i === 0) {
        await wrongTwice(page, q);
        const fb = await page.textContent('#quiz-feedback');
        check('두 번째 오답 → 정답과 설명 표시', fb.includes('정답은') && (await page.locator('#quiz-options .option.answer').count()) === 1, fb);
        check('보기 오답 표시는 색 + ✕ 모양', (await page.locator('#quiz-options .option.bad .opt-mark').first().textContent()) === '✕');
        const before = await st(page);
        // 계속하기 연타
        await page.evaluate(() => { const b = document.getElementById('quiz-continue'); b.click(); b.click(); b.click(); });
        const after = await st(page);
        check('해설 뒤 계속하기 → 새 블록 3개 (연타해도 한 번)', after.phase === 'play' && after.left === 3 && after.hand !== before.hand && after.qDone === 1);
        const handNow = after.hand;
        await page.waitForTimeout(100);
        check('추가 지급 없음', (await st(page)).hand === handNow);
      } else if (i === 1) {
        // 정답 보기 연타
        await page.evaluate(i => { const b = document.querySelector(`#quiz-options .option[data-index="${i}"]`); b.click(); b.click(); b.click(); }, q.correctIndex);
        const s = await st(page);
        check('정답 보기 연타 → 채점 한 번 (진행 2/20)', s.qDone === 2 && (await page.evaluate(() => PTG.app.game.state.stats.firstTry)) === 1);
        await cont(page);
      } else {
        await answer(page, q, true);
        await cont(page);
      }
    }
    check('객관식 보기: 중복·복수 정답 없음 (화면)', okOpts);
    // 쓰기: 제출·Enter 연타, 빈 답, 조합 중 Enter
    await page.click('#btn-quit').catch(() => {});
    await ctx.close();

    const b = await open(browser, { query: '?seed=4' });
    await start(b.page, '10', 'write');
    await playBatch(b.page);
    const q = await currentQ(b.page);
    await b.page.fill('#quiz-input', '   ');
    await b.page.press('#quiz-input', 'Enter');
    check('빈 답 Enter → 시도로 세지 않음', (await b.page.evaluate(() => PTG.app.game.state.quiz.attempts)) === 0);
    await b.page.fill('#quiz-input', 'zz');
    await b.page.evaluate(() => {
      const el = document.getElementById('quiz-input');
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }));
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 229, bubbles: true }));
    });
    check('한국어 입력 조합 중 Enter → 시도로 세지 않음', (await b.page.evaluate(() => PTG.app.game.state.quiz.attempts)) === 0);
    await b.page.fill('#quiz-input', q.accepted[0]);
    await b.page.evaluate(() => {
      const el = document.getElementById('quiz-input');
      for (let k = 0; k < 4; k++) el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      const s = document.getElementById('quiz-submit'); s.click(); s.click();
    });
    const s1 = await st(b.page);
    check('Enter·제출 연타 → 채점 한 번', s1.qDone === 1 && (await b.page.evaluate(() => PTG.app.game.state.stats.firstTry)) === 1);
    check('콘솔 오류 없음', errors.length === 0 && b.errors.length === 0, errors.concat(b.errors));
    await b.ctx.close();
  }

  /* ===== 4. 배치 거절 · 30점 ===== */
  section('4. 경계 밖·겹침 거절, 가로+세로 동시 30점');
  {
    const { ctx, page, errors } = await open(browser);
    await start(page);
    await setHand(page, ['3칸 가로', '1칸', '4칸 세로']);
    await page.click('#hand .piece[data-index="0"]');
    await cell(page, 0, 6).click();
    let s = await st(page);
    check('보드 밖 배치 거절 (블록·점수 유지)', s.filled === 0 && s.left === 3 && s.score === 0 && (await page.textContent('#status')).includes('보드 밖'));
    await cell(page, 0, 6).hover();
    check('거절 위치 미리보기는 빨간색 + ✕ 표시', (await page.locator('.cell.pv-bad').count()) === 2);
    await setBoard(page, ['.#......', '........', '........', '........', '........', '........', '........', '........']);
    await page.click('#hand .piece[data-index="0"]');
    await cell(page, 0, 0).click();
    s = await st(page);
    check('겹치는 배치 거절', s.filled === 1 && s.left === 3 && (await page.textContent('#status')).includes('겹쳐요'));
    // 가로 2행 + 세로 3열을 한 칸으로 동시에 완성
    await setBoard(page, ['...#....', '...#....', '###.####', '...#....', '...#....', '...#....', '...#....', '...#....']);
    await page.click('#hand .piece[data-index="1"]');
    await cell(page, 2, 3).click();
    await page.waitForTimeout(500);
    s = await st(page);
    check('가로 1줄 + 세로 1줄 동시 → 30점', s.score === 30 && (await page.textContent('#hud-score')) === '30', s);
    check('교차 칸 포함 모두 지워짐', s.filled === 0);
    check('콘솔 오류 없음', errors.length === 0, errors);
    await ctx.close();
  }

  /* ===== 5. 별 보상 ===== */
  section('5. 3연속·6연속 별, 오답이 끊음, 시간 보상 59초/60초, 퀴즈·숨긴 탭 제외');
  {
    const { ctx, page, errors } = await open(browser, { query: '?seed=11', clock: true });
    await start(page, '20', 'write');
    const toasts = [];
    page.on('console', () => {});
    const results = [];
    const pattern = [true, true, true, true, true, true, false, true, true, true];
    for (let i = 0; i < pattern.length; i++) {
      await playBatch(page);
      const q = await currentQ(page);
      if (pattern[i]) await answer(page, q, true);
      else { await answer(page, q, false); await answer(page, q, true); }
      const t = await page.$$eval('#toasts .toast', els => els.map(e => e.textContent));
      toasts.push(...t);
      results.push((await st(page)).stars);
      await cont(page);
      await page.evaluate(() => document.getElementById('toasts').innerHTML = '');
    }
    // 이 구간에서 시간 보상이 끼지 않도록 시계를 멈춰 두었어요
    check('3번째 첫 시도 정답 → 별 1', results[1] === 0 && results[2] === 1, results);
    check('6번째 → 별 2 (3·6번째 각각)', results[5] === 2, results);
    check('첫 오답 → 연속 끊김, 재시도 정답 미포함 → 이후 3개째에 별', results[6] === 2 && results[8] === 2 && results[9] === 3, results);
    check('알림 문구 "영어 3연속 정답! 별 +1"', toasts.some(t => t.includes('영어 3연속 정답! 별 +1')), toasts);

    // 시간 보상
    await page.evaluate(() => { const S = PTG.app.game.state; S.playMs = 0; S.timeStars = 0; S.stars = 0; PTG.app.ui.lastTick = performance.now(); PTG.app.refresh(); });
    await page.clock.runFor(59000);
    let s = await st(page);
    check('퍼즐 누적 59초 → 시간 보상 없음', s.stars === 0 && Math.abs(s.playMs - 59000) <= 200, s.playMs);
    await page.clock.runFor(1000);
    s = await st(page);
    const t2 = await page.$$eval('#toasts .toast', els => els.map(e => e.textContent));
    check('누적 60초 → 별 1 + "퍼즐 플레이 보상! 별 +1"', s.stars === 1 && t2.some(t => t.includes('퍼즐 플레이 보상! 별 +1')), [s, t2]);
    // 숨긴 탭
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    const msHidden = (await st(page)).playMs;
    await page.clock.runFor(90000);
    s = await st(page);
    check('숨긴 탭 90초 → 시간 안 셈', s.playMs === msHidden && s.stars === 1, s.playMs - msHidden);
    await page.evaluate(() => {
      delete document.hidden; delete document.visibilityState;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.clock.runFor(1000);
    s = await st(page);
    check('탭이 다시 보이면 이어서 셈 (+1초)', s.playMs - msHidden >= 800 && s.playMs - msHidden <= 1200, s.playMs - msHidden);
    // 퀴즈 중
    await page.evaluate(() => {
      const S = PTG.app.game.state;
      S.hand.forEach(p => { p.shape = PTG.Puzzle.SHAPES[0]; });
      PTG.app.refresh();
    });
    await page.clock.runFor(1000);
    for (let k = 0; k < 3; k++) {
      const idx = await page.evaluate(() => PTG.app.game.state.hand.findIndex(p => !p.used));
      if (idx < 0) break;
      const spot = await page.evaluate(i => { const S = PTG.app.game.state; for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (PTG.Puzzle.canPlace(S.board, S.hand[i].shape, r, c)) return [r, c]; }, idx);
      await page.click(`#hand .piece[data-index="${idx}"]`);
      await cell(page, spot[0], spot[1]).click();
      await page.clock.runFor(600);
    }
    await waitQuiz(page);
    const msQuiz = (await st(page)).playMs;
    await page.clock.runFor(120000);
    s = await st(page);
    check('퀴즈 중 120초 → 시간 안 셈', s.playMs === msQuiz, s.playMs - msQuiz);
    const q = await currentQ(page);
    await answer(page, q, true);
    await cont(page);
    await page.clock.runFor(2000);
    s = await st(page);
    check('퀴즈 뒤 이전 시간부터 이어서 셈', s.playMs > msQuiz && s.playMs - msQuiz <= 2200, s.playMs - msQuiz);
    check('콘솔 오류 없음', errors.length === 0, errors);
    await ctx.close();
  }

  /* ===== 6. 회전 · 폭탄 ===== */
  section('6. 회전(⭐2) · 폭탄(⭐5)');
  {
    const { ctx, page, errors } = await open(browser);
    await start(page);
    await setHand(page, ['1칸', '1칸', '3칸 가로']);
    await setStars(page, 1);
    check('별 1개 → 회전 버튼 비활성', await page.isDisabled('#btn-rotate'));
    await setStars(page, 3);
    await page.click('#hand .piece[data-index="0"]');
    check('1칸 블록 선택 → 회전 결과가 같아 회전 비활성', await page.isDisabled('#btn-rotate'));
    await cell(page, 7, 7).click();
    await page.waitForTimeout(200);
    await page.click('#hand .piece[data-index="1"]');
    await cell(page, 7, 6).click();
    await page.waitForTimeout(200);
    await page.click('#hand .piece[data-index="2"]');
    await page.click('#btn-rotate');
    check('회전 미리보기 표시 (후보 모양 세로)', await page.locator('#hand .piece[data-index="2"].rotating').count() === 1);
    await cell(page, 0, 0).hover();
    check('보드 미리보기 = 세로 3칸', (await page.locator('.cell.pv-ok').count()) === 3 && await cell(page, 2, 0).evaluate(e => e.classList.contains('pv-ok')));
    await page.click('#btn-cancel');
    let s = await st(page);
    check('회전 취소 → 원래 방향, 별 그대로', s.stars === 3 && (await page.locator('#hand .piece.rotating').count()) === 0);
    await page.click('#hand .piece[data-index="2"]');
    await page.click('#btn-rotate');
    await cell(page, 6, 0).click();        // 세로 3칸 → 6행이면 보드 밖
    s = await st(page);
    check('회전 배치 실패 → 별 차감 없음', s.stars === 3 && s.left === 1);
    await cell(page, 0, 0).click();
    await waitQuiz(page);
    s = await st(page);
    check('회전 배치 성공 → 별 2 차감 (3→1)', s.stars === 1);
    check('회전 블록이 세 번째 → 영어 문제 열림', s.phase === 'quiz');
    await answer(page, await currentQ(page), true);
    await cont(page);

    // 폭탄
    await page.evaluate(() => { const S = PTG.app.game.state; S.streak = 0; });
    await setBoard(page, ['##......', '##......', '........', '........', '........', '........', '........', '........']);
    await setStars(page, 5);
    await page.click('#btn-bomb');
    await cell(page, 4, 4).click();
    await page.click('#btn-detonate');
    s = await st(page);
    check('빈 범위 터뜨리기 → 별 그대로', s.stars === 5 && (await page.textContent('#status')).includes('별은 그대로'));
    await cell(page, 0, 0).click();
    check('가장자리(1행 1열) 범위 = 보드 안 4칸', (await page.locator('.cell.bomb-range').count()) === 4);
    await page.click('#btn-rotate').catch(() => {});
    await setStars(page, 5);
    if (!(await page.evaluate(() => PTG.app.ui.mode === 'bomb'))) await page.click('#btn-bomb');
    await cell(page, 0, 0).click();
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'pc-bomb.png') });
    const handBefore = (await st(page)).hand;
    await page.evaluate(() => { const b = document.getElementById('btn-detonate'); b.click(); b.click(); b.click(); });
    await page.waitForTimeout(600);
    s = await st(page);
    check('폭탄 성공 → 별 5개 한 번만 차감, 사용 1회', s.stars === 0 && s.bombs === 1, s);
    check('폭탄: 점수 없음 · 후보 유지 · 퀴즈 없음', s.score === 0 && s.hand === handBefore && s.phase === 'play' && s.filled === 0);
    // 회전 ↔ 폭탄 전환 시 다른 미리보기 취소
    await setStars(page, 7);
    await setBoard(page, ['#.......', '........', '........', '........', '........', '........', '........', '........']);
    await setHand(page, ['3칸 가로', '1칸', '1칸']);
    await page.click('#hand .piece[data-index="0"]');
    await page.click('#btn-rotate');
    await page.click('#btn-bomb');
    check('회전 중 폭탄 선택 → 회전 미리보기 취소', (await page.locator('#hand .piece.rotating').count()) === 0 && await page.evaluate(() => PTG.app.ui.mode === 'bomb'));
    await cell(page, 0, 0).click();
    await page.click('#btn-rotate');
    check('폭탄 중 회전 선택 → 폭탄 범위 취소', (await page.locator('.cell.bomb-range').count()) === 0 && await page.evaluate(() => PTG.app.ui.mode === 'rotate'));
    check('콘솔 오류 없음', errors.length === 0, errors);
    await ctx.close();
  }

  /* ===== 7. 막힌 경우 ===== */
  section('7. 모든 후보가 막힘 → 스킬 또는 보드 비우기');
  {
    const { ctx, page, errors } = await open(browser);
    await start(page);
    await setHand(page, ['1칸', '1칸', '3칸 가로']);
    await placeAnywhere(page, 0);
    await placeAnywhere(page, 1);
    // 각 행에 2칸 이하 빈칸만, 줄은 완성되지 않게
    const rows = Array.from({ length: 8 }, () => '##.##.##');
    await setBoard(page, rows);
    let s = await st(page);
    check('막힘 안내 표시', await page.isVisible('#stuck-panel'));
    check('별 0개: 보드 비우기만 제시', await page.isVisible('#stuck-clear') && !(await page.isVisible('#stuck-rotate')) && !(await page.isVisible('#stuck-bomb')));
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'pc-stuck.png') });
    await setStars(page, 5);
    check('별 5개: 회전·폭탄 제시', await page.isVisible('#stuck-rotate') && await page.isVisible('#stuck-bomb'));
    await page.click('#stuck-bomb');
    await cell(page, 0, 3).click();
    await page.click('#btn-detonate');
    await page.waitForTimeout(600);
    s = await st(page);
    check('폭탄 뒤 배치 가능 다시 확인 → 막힘 해제', s.stars === 0 && !(await page.isVisible('#stuck-panel')));
    await setBoard(page, rows);
    await setStars(page, 2);
    await page.click('#stuck-rotate');
    check('회전 제안 → 회전 미리보기 상태', await page.evaluate(() => PTG.app.ui.mode === 'rotate'));
    await page.click('#btn-cancel');
    await setStars(page, 0);
    const before = await st(page);
    await page.click('#stuck-clear');
    s = await st(page);
    check('보드 비우기: 칸만 비움 (남은 블록·놓은 수·점수·진행 유지)', s.filled === 0 && s.left === before.left && s.placed === before.placed && s.score === before.score && s.qDone === before.qDone && s.hand === before.hand);
    await placeAnywhere(page, 2);
    await waitQuiz(page);
    check('비운 뒤 마지막 블록 → 바로 퀴즈', (await st(page)).phase === 'quiz');
    check('콘솔 오류 없음', errors.length === 0, errors);
    await ctx.close();
  }

  /* ===== 8. 결과 · 오답 복습 ===== */
  section('8. 결과 화면 · 오답만 다시 풀기');
  {
    const { ctx, page, errors } = await open(browser, { query: '?seed=21' });
    await start(page, '10', 'mixed');
    const wrongIds = [];
    for (let i = 0; i < 10; i++) {
      await playBatch(page);
      const q = await currentQ(page);
      if (i === 2 || i === 7) { await answer(page, q, false); await answer(page, q, true); wrongIds.push(q.verbId); }
      else if (i === 5) { await wrongTwice(page, q); wrongIds.push(q.verbId); }
      else await answer(page, q, true);
      if (i === 9) check('마지막 문제 버튼 = "결과 보기"', (await page.textContent('#quiz-continue')).trim() === '결과 보기');
      await cont(page);
    }
    check('결과 화면으로 이동', await page.isVisible('#screen-result'));
    const r = await page.evaluate(() => ['r-first', 'r-retry', 'r-revealed', 'r-score', 'r-bombs'].map(id => document.getElementById(id).textContent));
    check('결과: 첫 시도 7 · 재시도 2 · 정답 확인 1 · 폭탄 0', r[0] === '7' && r[1] === '2' && r[2] === '1' && r[4] === '0', r);
    check('틀린 동사 3개 + 정답 표시', (await page.locator('#r-wrong li').count()) === 3);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'pc-result.png'), fullPage: true });
    await page.click('#btn-review');
    const rv = await page.evaluate(() => { const S = PTG.app.game.state; return { ids: S.questions.map(q => q.verbId), stars: S.stars, score: S.score, phase: S.phase }; });
    check('오답 복습: 첫 시도에 틀린 동사만', rv.ids.length === 3 && rv.ids.every(id => wrongIds.includes(id)) && rv.phase === 'play' && rv.score === 0, [rv, wrongIds]);
    for (let i = 0; i < 3; i++) { await playBatch(page); await answer(page, await currentQ(page), true); await cont(page); }
    check('복습 모두 정답 → 복습 버튼 숨김', await page.isHidden('#btn-review') && await page.isVisible('#btn-home'));
    await page.click('#btn-home');
    check('처음으로 → 시작 화면', await page.isVisible('#screen-start'));
    check('콘솔 오류 없음', errors.length === 0, errors);
    await ctx.close();
  }

  /* ===== 9. 키보드만 · 모바일 터치 · 프로젝터 ===== */
  section('9. PC 키보드만으로 진행 · 모바일 세로 터치 · 큰 화면');
  {
    const { ctx, page, errors } = await open(browser, { query: '?seed=9' });
    // 키보드만: Tab으로 시작 버튼까지 이동
    let guard = 0;
    while (guard++ < 15) {
      await page.keyboard.press('Tab');
      if (await page.evaluate(() => document.activeElement && document.activeElement.id === 'btn-start')) break;
    }
    check('Tab으로 시작하기 버튼 포커스', await page.evaluate(() => document.activeElement.id === 'btn-start'));
    await page.keyboard.press('Enter');
    check('Enter로 시작', (await st(page)).phase === 'play');
    for (let n = 0; n < 2; n++) {
      // 3개 배치: 숫자키로 고르고, 방향키로 이동, Enter로 놓기
      for (let k = 0; k < 3; k++) {
        await page.waitForFunction(() => !PTG.app.ui.busy);
        const { idx, spot, cur } = await page.evaluate(() => {
          const S = PTG.app.game.state;
          const idx = S.hand.findIndex(p => !p.used && PTG.Puzzle.canPlaceAnywhere(S.board, p.shape));
          let spot = null;
          for (let r = 0; r < 8 && !spot; r++) for (let c = 0; c < 8 && !spot; c++) if (PTG.Puzzle.canPlace(S.board, S.hand[idx].shape, r, c)) spot = [r, c];
          return { idx, spot, cur: PTG.app.ui.cursor };
        });
        await page.keyboard.press(String(idx + 1));
        const focusedBoard = await page.evaluate(() => document.activeElement.id === 'board');
        if (n === 0 && k === 0) {
          check('숫자키로 블록 선택 → 보드로 포커스 이동', focusedBoard);
          check('키보드 포커스 칸 표시 (파란 테두리)', await page.evaluate(() => {
            const el = document.querySelector('.cell.cursor'); return getComputedStyle(el).outlineStyle !== 'none';
          }));
          if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'pc-keyboard.png') });
        }
        const dr = spot[0] - cur.r, dc = spot[1] - cur.c;
        for (let i = 0; i < Math.abs(dr); i++) await page.keyboard.press(dr > 0 ? 'ArrowDown' : 'ArrowUp');
        for (let i = 0; i < Math.abs(dc); i++) await page.keyboard.press(dc > 0 ? 'ArrowRight' : 'ArrowLeft');
        await page.keyboard.press(k % 2 ? 'Space' : 'Enter');
        await page.waitForTimeout(150);
      }
      await waitQuiz(page);
      const q = await currentQ(page);
      await page.waitForTimeout(80);
      if (q.kind === 'write') {
        check(`키보드: 입력칸 자동 포커스 (${n + 1})`, await page.evaluate(() => document.activeElement.id === 'quiz-input'));
        await page.keyboard.type(q.accepted[0]);
        await page.keyboard.press('Enter');
      } else {
        await page.keyboard.press(String(q.correctIndex + 1));
      }
      await page.waitForTimeout(80);
      check(`키보드: 계속하기 버튼 포커스 (${n + 1})`, await page.evaluate(() => document.activeElement.id === 'quiz-continue'));
      await page.keyboard.press('Enter');
      await page.waitForTimeout(80);
      check(`키보드만으로 문제 ${n + 1} 완료 → 새 블록`, (await st(page)).qDone === n + 1 && (await st(page)).left === 3);
    }
    check('콘솔 오류 없음', errors.length === 0, errors);
    await ctx.close();
  }
  {
    const { ctx, page, errors } = await open(browser, { ctx: devices['iPhone 13'] });
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'mobile-start.png') });
    await page.tap('#btn-start');
    const ov = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: innerWidth, board: document.getElementById('board').getBoundingClientRect().width }));
    check('모바일: 가로 스크롤 없음, 보드 폭 충분', ov.sw <= ov.w && ov.board >= 280, ov);
    for (let k = 0; k < 3; k++) {
      await page.waitForFunction(() => !PTG.app.ui.busy);
      const { idx, spot } = await page.evaluate(() => {
        const S = PTG.app.game.state;
        const idx = S.hand.findIndex(p => !p.used);
        for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (PTG.Puzzle.canPlace(S.board, S.hand[idx].shape, r, c)) return { idx, spot: [r, c] };
      });
      await page.tap(`#hand .piece[data-index="${idx}"]`);
      await cell(page, spot[0], spot[1]).tap();
      if (k === 0) check('모바일 터치로 배치', (await st(page)).left === 2);
      if (k === 0 && SHOTS) await page.screenshot({ path: path.join(SHOTS, 'mobile-play.png') });
    }
    await waitQuiz(page);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'mobile-quiz.png') });
    const q = await currentQ(page);
    if (q.kind === 'write') { await page.fill('#quiz-input', q.accepted[0]); await page.tap('#quiz-submit'); }
    else await page.tap(`#quiz-options .option[data-index="${q.correctIndex}"]`);
    const fits = await page.evaluate(() => { const r = document.getElementById('quiz-continue').getBoundingClientRect(); return r.bottom <= innerHeight + 1 && r.width > 0; });
    check('모바일: 퀴즈 계속하기 버튼이 화면 안', fits);
    await page.tap('#quiz-continue');
    check('모바일: 다음 묶음', (await st(page)).left === 3);
    check('콘솔 오류 없음', errors.length === 0, errors);
    await ctx.close();
  }
  for (const vp of [{ name: 'tablet', ctx: devices['iPad (gen 7)'] }, { name: 'projector', ctx: { viewport: { width: 1920, height: 1080 } } }, { name: 'laptop', ctx: { viewport: { width: 1366, height: 768 } } }]) {
    const { ctx, page } = await open(browser, { ctx: vp.ctx });
    await page.click('#btn-start');
    const m = await page.evaluate(() => {
      const b = document.getElementById('board').getBoundingClientRect();
      const hand = document.getElementById('hand').getBoundingClientRect();
      return { sw: document.documentElement.scrollWidth, w: innerWidth, h: innerHeight, board: Math.round(b.width), boardBottom: Math.round(b.bottom), handBottom: Math.round(hand.bottom), font: parseFloat(getComputedStyle(document.body).fontSize) };
    });
    check(`${vp.name}: 가로 스크롤 없음, 보드·블록이 첫 화면 안 (${m.board}px, 글자 ${m.font}px)`, m.sw <= m.w && m.boardBottom <= m.h && m.handBottom <= m.h + 2, m);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${vp.name}-play.png`) });
    await ctx.close();
  }

  await browser.close();
  console.log(`\n결과: 통과 ${pass} · 실패 ${fail}`);
  if (fail) console.log('실패 항목: ' + failures.join(' | '));
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
