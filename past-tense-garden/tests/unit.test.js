/* 규칙 단위 검사 (브라우저 없이 Node로 실행)
 *   node past-tense-garden/tests/unit.test.js
 * js/ 폴더의 스크립트를 브라우저와 똑같은 순서로 불러 검사해요.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
function load() {
  const ctx = { window: {}, console };
  ctx.window.window = ctx.window;
  vm.createContext(ctx);
  for (const f of ['config.js', 'verbs.js', 'quiz.js', 'puzzle.js', 'game.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', f), 'utf8').replace(/^window\.PTG = window\.PTG \|\| \{\};/m, 'var PTG = window.PTG = window.PTG || {};'), ctx, { filename: f });
  }
  return ctx.window.PTG;
}
const PTG = load();
const { CONFIG, VERBS, Quiz, Puzzle } = PTG;

let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✕ ' + name + (detail ? '  → ' + detail : '')); }
}
function section(t) { console.log('\n■ ' + t); }
const rng = Puzzle.seededRng(12345);
const cfg = Object.assign({}, CONFIG);

/* ---------------- 데이터 ---------------- */
section('동사 데이터');
check('50개 항목', VERBS.length === 50);
check('id 1~50 순서', VERBS.every((v, i) => v.id === i + 1));
check('is / are 한 항목', VERBS.filter(v => v.be).length === 1 && VERBS[0].base === 'is / are');
check('learn 허용 답 2개', JSON.stringify(VERBS[26].past) === '["learned","learnt"]');
check('read 발음 설명 별도 필드', VERBS[33].note === '철자는 같고 발음이 달라요. 현재형 /riːd/, 과거형 /red/.');
const koCount = {};
VERBS.forEach(v => { const k = Quiz.koLabel(v); koCount[k] = (koCount[k] || 0) + 1; });
check('한국어 단서가 모두 서로 다름', Object.values(koCount).every(n => n === 1), JSON.stringify(Object.entries(koCount).filter(e => e[1] > 1)));
check('bring/get 단서 구분', Quiz.koLabel(VERBS[3]) === '가져오다(bring)' && Quiz.koLabel(VERBS[18]) === '가져오다(get)');
check('say/speak 단서 표시', Quiz.koLabel(VERBS[37]) === '말하다(say)' && Quiz.koLabel(VERBS[44]) === '이야기하다(speak)');

/* ---------------- 회차 구성 ---------------- */
section('회차 구성');
for (const mode of ['mixed', 'write', 'choice']) {
  for (let t = 0; t < 30; t++) {
    const r = Puzzle.seededRng(100 + t);
    const ids = Quiz.pickVerbIds(50, r);
    const qs = Quiz.buildRound(ids, mode, r);
    const set = new Set(qs.map(q => q.verbId));
    if (qs.length !== 50 || set.size !== 50) { check(`50문제 ${mode} 중복·누락 없음`, false, `${qs.length}/${set.size}`); break; }
    if (t === 29) check(`50문제 ${mode}: 30회 모두 50개 정확히 한 번씩`, true);
  }
}
for (const n of [10, 20]) {
  let ok = true;
  for (let t = 0; t < 50; t++) {
    const r = Puzzle.seededRng(t + 7);
    const qs = Quiz.buildRound(Quiz.pickVerbIds(n, r), 'mixed', r);
    if (qs.length !== n || new Set(qs.map(q => q.verbId)).size !== n) ok = false;
  }
  check(`${n}문제: 서로 다른 동사`, ok);
}
{
  const r = Puzzle.seededRng(9);
  const types = Quiz.assignTypes(30, 'mixed', r);
  const w = types.filter(t => t === 'write-en').length, k = types.filter(t => t === 'write-ko').length;
  const c = types.filter(t => t.startsWith('choice')).length;
  check('섞어서: 세 유형 고르게 (10/10/10)', w === 10 && k === 10 && c === 10, `${w}/${k}/${c}`);
  const ce = types.filter(t => t === 'choice-en').length, ck = types.filter(t => t === 'choice-ko').length;
  check('섞어서: 고르기 영어·한국어 단서 모두', ce >= 4 && ck >= 4, `${ce}/${ck}`);
  const tw = Quiz.assignTypes(10, 'write', r);
  check('쓰기: 영어·한국어 단서 5/5', tw.filter(t => t === 'write-en').length === 5 && tw.filter(t => t === 'write-ko').length === 5);
  const tc = Quiz.assignTypes(10, 'choice', r);
  check('고르기: 영어·한국어 단서 5/5', tc.filter(t => t === 'choice-en').length === 5 && tc.filter(t => t === 'choice-ko').length === 5);
  const t11 = Quiz.assignTypes(10, 'mixed', r);
  const cnt = ['write-en', 'write-ko'].map(x => t11.filter(t => t === x).length).concat([t11.filter(t => t.startsWith('choice')).length]);
  check('섞어서 10문제: 유형별 3~4개', cnt.every(x => x === 3 || x === 4), cnt.join('/'));
}

/* ---------------- 채점 ---------------- */
section('채점');
const V = id => VERBS[id - 1];
const qw = (id, type) => Quiz.makeQuestion(V(id), type || 'write-en', rng);
check("'SAID ' → say 정답", Quiz.grade(qw(38), 'SAID '));
check("'  Said' → 정답", Quiz.grade(qw(38), '  Said'));
check("'sa id' → 오답(철자 그대로 비교)", !Quiz.grade(qw(38), 'sa id'));
check('learned 정답', Quiz.grade(qw(27), 'learned'));
check('learnt 정답', Quiz.grade(qw(27), 'learnt'));
check('read → read 정답', Quiz.grade(qw(34), 'read'));
check('put → put 정답', Quiz.grade(qw(33), 'put'));
check('putted 오답', !Quiz.grade(qw(33), 'putted'));
check('write-ko bring 프롬프트', qw(4, 'write-ko').prompt === '‘가져오다(bring)’의 과거형을 영어로 쓰세요.', qw(4, 'write-ko').prompt);
check('write-ko get 프롬프트', qw(19, 'write-ko').prompt === '‘가져오다(get)’의 과거형을 영어로 쓰세요.');
check('write-en 프롬프트', qw(38).prompt === 'say의 과거형을 쓰세요.');
check('choice-ko 프롬프트', qw(37, 'choice-ko').prompt === '‘달리다’의 과거형을 고르세요.');
{
  let okWas = false, okWere = false, allOk = true;
  for (let i = 0; i < 60; i++) {
    const q = Quiz.makeQuestion(V(1), 'write-en', Puzzle.seededRng(i + 1));
    const s = q.sentence;
    const other = s.answer === 'was' ? 'were' : 'was';
    if (!Quiz.grade(q, s.answer) || Quiz.grade(q, other)) allOk = false;
    if (s.answer === 'was' && /^(She|He|My cat|The garden) /.test(s.blank)) okWas = true;
    if (s.answer === 'were' && /^(They|We|The flowers|My friends) /.test(s.blank)) okWere = true;
  }
  check('is/are: 문맥에 맞는 형태 하나만 정답', allOk);
  check('is/are: was·were 문장 모두 출제', okWas && okWere);
  const q = Quiz.makeQuestion(V(1), 'choice-en', Puzzle.seededRng(3));
  check('is/are 고르기: was/were/is/are 중 정답 하나', q.options.length === 4 && new Set(q.options).size === 4 && q.options[q.correctIndex] === q.answer);
}

/* ---------------- 객관식 ---------------- */
section('객관식 보기');
{
  let dup = 0, multi = 0, miss = 0, learnBoth = 0, bringGot = 0, sameSpot = {};
  for (let t = 0; t < 400; t++) {
    const r = Puzzle.seededRng(t + 1000);
    for (const v of VERBS) {
      const q = Quiz.makeQuestion(v, t % 2 ? 'choice-ko' : 'choice-en', r);
      const lower = q.options.map(o => o.toLowerCase());
      if (q.options.length !== 4 || new Set(lower).size !== 4) dup++;
      const correctCount = q.options.filter((o, i) => Quiz.grade(q, i)).length;
      const acceptedCount = lower.filter(o => q.accepted.includes(o)).length;
      if (correctCount !== 1 || acceptedCount !== 1) multi++;
      if (!q.accepted.includes(lower[q.correctIndex])) miss++;
      if (v.id === 27 && lower.includes('learned') && lower.includes('learnt')) learnBoth++;
      if (v.id === 4 && lower.includes('got')) bringGot++;
      if (v.id === 19 && lower.includes('brought')) bringGot++;
      sameSpot[q.correctIndex] = (sameSpot[q.correctIndex] || 0) + 1;
    }
  }
  check('보기 4개 모두 서로 다름 (20,000문항)', dup === 0, dup);
  check('정답은 정확히 1개', multi === 0, multi);
  check('정답 번호가 실제 정답', miss === 0, miss);
  check('learn 보기에 learned·learnt 동시 없음', learnBoth === 0);
  check('bring/get 보기에 서로의 과거형 없음', bringGot === 0);
  const spots = Object.values(sameSpot);
  check('정답 위치가 고르게 섞임', spots.length === 4 && Math.min(...spots) > 3500, JSON.stringify(sameSpot));
  const rq = Quiz.makeQuestion(V(37), 'choice-en', Puzzle.seededRng(5));
  console.log('    예) run →', rq.options.join(' / '));
}

/* ---------------- 퍼즐 ---------------- */
section('퍼즐 규칙');
const P = Puzzle;
const h3 = P.SHAPES.find(s => s.name === '3칸 가로');
const v4 = P.SHAPES.find(s => s.name === '4칸 세로');
{
  const b = P.createBoard(8);
  check('보드 밖 배치 거절 (가로 3칸을 6열에)', P.checkPlace(b, h3, 0, 6).reason === 'outside');
  check('보드 밖 배치 거절 (세로 4칸을 5행에)', P.checkPlace(b, v4, 5, 0).reason === 'outside');
  b[0][1] = 0;
  check('겹치는 배치 거절', P.checkPlace(b, h3, 0, 0).reason === 'overlap');
  check('빈 자리는 허용', P.checkPlace(b, h3, 1, 0).ok);
}
{
  const b = P.createBoard(8);
  for (let c = 0; c < 8; c++) if (c !== 3) b[2][c] = 1;
  for (let r = 0; r < 8; r++) if (r !== 2) b[r][3] = 1;
  const one = P.SHAPES.find(s => s.name === '1칸');
  P.placeShape(b, one, 2, 3, 2);
  const res = P.clearFullLines(b);
  check('가로+세로 동시 완성 → 2줄', res.lines === 2);
  check('교차 칸은 한 번만 지움 (15칸)', res.cells.length === 15, res.cells.length);
  check('2줄 동시 = 30점', P.lineScore(res.lines, cfg) === 30);
  check('1줄 = 10점, 3줄 = 40점, 0줄 = 0점', P.lineScore(1, cfg) === 10 && P.lineScore(3, cfg) === 40 && P.lineScore(0, cfg) === 0);
  check('보드가 비워짐', b.every(row => row.every(v => v === null)));
}
{
  const L = P.SHAPES.find(s => s.name === '작은 ㄱ자 ┗');
  const r1 = P.rotateCW(L);
  check('ㄱ자 회전 결과는 다른 모양', !P.sameShape(L, r1));
  check('4번 돌리면 원래 모양', P.sameShape(P.rotateTimes(L, 4), L));
  check('3칸 가로 → 회전하면 3칸 세로', P.sameShape(P.rotateCW(h3), P.SHAPES.find(s => s.name === '3칸 세로')));
  check('1칸·2×2는 회전 불가(같은 모양)', !P.isRotatable(P.SHAPES[0]) && !P.isRotatable(P.SHAPES.find(s => s.name === '2×2 네모')));
}
{
  const b = P.createBoard(8);
  check('폭탄 가장자리(0,0) → 4칸', P.bombArea(b, 0, 0, 1).length === 4);
  check('폭탄 변(0,4) → 6칸', P.bombArea(b, 0, 4, 1).length === 6);
  check('폭탄 가운데 → 9칸', P.bombArea(b, 4, 4, 1).length === 9);
  check('폭탄 모서리(7,7) 범위가 보드 안', P.bombArea(b, 7, 7, 1).every(([r, c]) => r >= 6 && c >= 6 && r < 8 && c < 8));
}

/* ---------------- 진행 엔진 ---------------- */
section('진행 엔진');
function newGame(seed) { return PTG.createGame(cfg, P.seededRng(seed || 1)); }
function fillHand(g, shapes) { g.state.hand = shapes.map((s, i) => ({ uid: 900 + i, shape: s, color: i, used: false })); }
const one = P.SHAPES[0];
function answerOf(q) { return q.kind === 'choice' ? q.correctIndex : q.accepted[0]; }
function wrongOf(q) { return q.kind === 'choice' ? (q.correctIndex + 1) % 4 : 'zzz'; }
function playBatch(g) {
  fillHand(g, [one, one, one]);
  const spots = [];
  for (let r = 0; r < 8 && spots.length < 3; r++) for (let c = 0; c < 8 && spots.length < 3; c++) if (g.state.board[r][c] === null) spots.push([r, c]);
  const out = spots.map(([r, c], i) => g.tryPlace(i, r, c));
  return out;
}
{
  const g = newGame();
  g.start({ count: 10, type: 'mixed' });
  const S = g.state;
  check('시작하면 바로 play + 블록 3개', S.phase === 'play' && S.hand.length === 3);
  const res = playBatch(g);
  check('1·2번째 배치에는 문제 없음', !res[0].batchDone && !res[1].batchDone);
  check('3번째 배치 후 퀴즈', res[2].batchDone && S.phase === 'quiz' && S.quiz.number === 1);
  check('퀴즈 중 배치 잠금', g.tryPlace(0, 5, 5).ignored === true);
  const q = S.quiz.q;
  const r1 = g.submit(answerOf(q));
  const r2 = g.submit(answerOf(q));
  check('정답 연타 → 한 번만 채점', r1.correct && r2.ignored && S.stats.firstTry === 1 && S.qDone === 1);
  const p1 = g.proceed(), p2 = g.proceed();
  const uidBefore = S.hand.map(p => p.uid).join();
  check('계속하기 연타 → 블록 한 번만 지급', p1.dealt && p2.ignored && S.hand.length === 3 && S.hand.every(p => !p.used));
  check('보드 유지 (이전 3칸 남아 있음)', S.board.flat().filter(v => v !== null).length === 3);
  void uidBefore;
}
{
  const g = newGame(2);
  g.start({ count: 10, type: 'write' });
  const S = g.state;
  playBatch(g);
  check('빈 답은 시도로 세지 않음', g.submit('   ').ignored && S.quiz.attempts === 0);
  const a = g.submit('zzz');
  check('첫 오답 → 힌트+재시도', a.status === 'retry' && !!a.hint && S.streak === 0);
  const b = g.submit('zzz2');
  check('두 번째 오답 → 정답 확인', b.status === 'revealed' && S.stats.revealed === 1 && S.qDone === 1);
  check('해설 뒤 추가 제출 무시', g.submit('x').ignored);
  check('해설 뒤에도 다음 블록 받음', g.proceed().dealt && S.phase === 'play' && S.hand.length === 3);
  check('첫 시도 오답 기록', S.wrongFirst.length === 1);
}
{
  // 3연속·6연속 별, 오답이 끊음, 재시도 정답은 연속에 더하지 않음
  const g = newGame(3);
  g.start({ count: 20, type: 'write' });
  const S = g.state;
  const log = [];
  const run = (correctFirst, retryCorrect) => {
    playBatch(g);
    const q = S.quiz.q;
    let r;
    if (correctFirst) r = g.submit(answerOf(q));
    else { g.submit(wrongOf(q)); r = g.submit(retryCorrect ? answerOf(q) : wrongOf(q) + 'x'); }
    log.push({ stars: S.stars, streak: S.streak, ev: r.events.map(e => e.text) });
    g.proceed();
  };
  run(true); run(true);
  check('2연속까지 별 없음', S.stars === 0);
  run(true);
  check('3연속 → 별 1 ("영어 3연속 정답! 별 +1")', S.stars === 1 && log[2].ev[0] === '영어 3연속 정답! 별 +1', JSON.stringify(log[2]));
  run(true); run(true); run(true);
  check('6연속 → 별 2 (3번째·6번째)', S.stars === 2 && S.streak === 6);
  run(false, true);
  check('첫 오답 → 연속 0, 재시도 정답은 더하지 않음', S.streak === 0 && S.stats.retry === 1);
  run(true); run(true);
  check('오답 뒤 2연속 → 별 그대로', S.stars === 2);
  run(true);
  check('오답 뒤 다시 3연속 → 별 +1', S.stars === 3);
}
{
  const g = newGame(4);
  g.start({ count: 10, type: 'mixed' });
  const S = g.state;
  let ev = [];
  for (let i = 0; i < 295; i++) ev = ev.concat(g.addPlayTime(200));
  check('퍼즐 59초 → 시간 보상 없음', S.stars === 0 && ev.length === 0 && S.playMs === 59000);
  ev = g.addPlayTime(1000);
  check('60초 → 별 1 ("퍼즐 플레이 보상! 별 +1")', S.stars === 1 && ev[0].text === '퍼즐 플레이 보상! 별 +1');
  playBatch(g);
  check('퀴즈 중 시간은 세지 않음', g.addPlayTime(120000).length === 0 && S.playMs === 60000);
  g.submit(answerOf(S.quiz.q)); g.proceed();
  g.addPlayTime(59000);
  check('퀴즈 뒤 이어서 계산 (누적 119초 → 별 1)', S.stars === 1);
  g.addPlayTime(1000);
  check('누적 120초 → 별 2', S.stars === 2);
}
{
  // 회전
  const g = newGame(5);
  g.start({ count: 10, type: 'mixed' });
  const S = g.state;
  const L = P.SHAPES.find(s => s.name === '작은 ㄱ자 ┗');
  fillHand(g, [one, one, h3]);
  S.stars = 1;
  check('별 1개면 회전 배치 거절', g.tryPlace(2, 0, 0, 1).reason === 'stars');
  S.stars = 3;
  const bad = g.tryPlace(2, 6, 0, 1);  // 세로 3칸을 6행에 → 밖
  check('회전 배치 실패 → 별 차감 없음', !bad.ok && S.stars === 3);
  g.tryPlace(0, 7, 7); g.tryPlace(1, 7, 6);
  const ok = g.tryPlace(2, 0, 0, 1);
  check('회전 성공 → 별 2 차감', ok.ok && ok.rotated && S.stars === 1);
  check('회전 블록이 3번째면 퀴즈', ok.batchDone && S.phase === 'quiz');
  check('세로로 놓임', S.board[0][0] !== null && S.board[1][0] !== null && S.board[2][0] !== null && S.board[0][1] === null);
  g.submit(answerOf(S.quiz.q)); g.proceed();
  S.stars = 5;
  fillHand(g, [one, one, one]);
  const same = g.tryPlace(0, 4, 4, 1);
  check('모양이 같은 블록(1칸)은 회전해도 별 차감 없음', same.ok && !same.rotated && S.stars === 5);
  void L;
}
{
  // 폭탄
  const g = newGame(6);
  g.start({ count: 10, type: 'mixed' });
  const S = g.state;
  S.stars = 5;
  const e = g.bomb(4, 4);
  check('빈 범위 폭탄 → 별 그대로', !e.ok && e.reason === 'empty' && S.stars === 5);
  S.board[0][0] = 1; S.board[1][1] = 1; S.board[2][2] = 1;
  const scoreBefore = S.score, handBefore = S.hand.filter(p => !p.used).length;
  const b1 = g.bomb(0, 0);
  const b2 = g.bomb(0, 0);
  check('가장자리 폭탄 → 범위 안 2칸만 지움', b1.ok && b1.removed.length === 2 && S.board[2][2] === 1);
  check('연타해도 별 5개 한 번만', !b2.ok && S.stars === 0 && S.stats.bombs === 1);
  check('폭탄은 점수 없음·후보 유지·퀴즈 없음', S.score === scoreBefore && S.hand.filter(p => !p.used).length === handBefore && S.phase === 'play');
  check('별 부족하면 폭탄 거절', g.bomb(2, 2).reason === 'stars');
}
{
  // 막힘 + 보드 비우기
  const g = newGame(7);
  g.start({ count: 10, type: 'mixed' });
  const S = g.state;
  fillHand(g, [one, one, h3]);
  g.tryPlace(0, 0, 0); g.tryPlace(1, 0, 1);
  // 가로 3칸이 들어갈 자리가 없게: 체크무늬 비슷하게 채우기 (줄이 완성되지 않게)
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) S.board[r][c] = (c % 3 === 2) ? null : 1;
  for (let r = 0; r < 8; r++) S.board[r][2] = null;  // 세로 빈칸이 있어 줄은 완성 안 됨
  const info = g.stuckInfo();
  check('가로 3칸이 막히면 stuck', info.stuck, JSON.stringify(info));
  S.stars = 2;
  check('회전하면 들어갈 때 회전 제안', g.stuckInfo().canRotate);
  S.stars = 0;
  check('별 0개: 회전·폭탄 없음, 보드 비우기 가능', !g.stuckInfo().canRotate && !g.stuckInfo().canBomb && g.stuckInfo().canClear);
  const scoreB = S.score, qB = S.qDone, placedB = S.placedInBatch;
  check('보드 비우기 성공', g.clearBoard().ok);
  check('보드 비우기: 칸만 비우고 후보·놓은 수·점수·진행 유지', S.board.flat().every(v => v === null) && S.placedInBatch === placedB && S.score === scoreB && S.qDone === qB && S.hand[2].used === false);
  const last = g.tryPlace(2, 3, 0);
  check('비운 뒤 마지막 블록 → 퀴즈', last.batchDone && S.phase === 'quiz');
  check('막히지 않았으면 보드 비우기 거절', (() => { g.submit(answerOf(S.quiz.q)); g.proceed(); return g.clearBoard().ignored === true; })());
}
{
  // 마지막 문제와 오답 복습
  const g = newGame(8);
  g.start({ count: 10, type: 'mixed' });
  const S = g.state;
  const wrongIds = [];
  for (let i = 0; i < 10; i++) {
    playBatch(g);
    if (S.board.flat().filter(v => v !== null).length > 40) S.board = P.createBoard(8);
    const q = S.quiz.q;
    if (i % 3 === 0) { g.submit(wrongOf(q)); g.submit(answerOf(q)); wrongIds.push(q.verbId); }
    else g.submit(answerOf(q));
    const pr = g.proceed();
    if (i === 9) check('마지막 문제 뒤 결과로 이동 (블록 추가 지급 없음)', pr.result && S.phase === 'result' && S.qDone === 10);
  }
  check('첫 시도 오답 목록', JSON.stringify(S.wrongFirst) === JSON.stringify(wrongIds));
  check('결과 통계', S.stats.firstTry === 6 && S.stats.retry === 4 && S.stats.revealed === 0);
  const ids = S.wrongFirst.slice();
  g.start({ type: 'mixed', verbIds: ids, review: true });
  check('오답 복습: 해당 동사만, 새 회차 초기화', S.questions.length === ids.length && S.questions.every(q => ids.includes(q.verbId)) && S.score === 0 && S.stars === 0 && S.streak === 0 && S.playMs === 0);
}

console.log(`\n결과: 통과 ${pass} · 실패 ${fail}`);
process.exit(fail ? 1 : 0);
