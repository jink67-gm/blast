/* =====================================================================
 * 과거형 블록 정원 — 게임 진행 규칙 (상태와 보상)
 * ---------------------------------------------------------------------
 * 화면 없이 동작하는 "규칙 엔진"이에요. ui.js가 이 함수들을 불러요.
 * phase: 'start' → 'play' ⇄ 'quiz' → 'result'
 * 모든 함수는 잘못된 순간에 불리면 { ignored: true }를 돌려주고 아무것도
 * 바꾸지 않아요. 그래서 버튼·Enter를 연타해도 채점·별·블록 지급이 한 번만 일어나요.
 * ===================================================================== */
window.PTG = window.PTG || {};

PTG.createGame = function (cfg, rng) {
  'use strict';
  const { Puzzle, Quiz } = PTG;
  const S = {};
  let uid = 0;

  function reset() {
    Object.assign(S, {
      phase: 'start',
      settings: { count: cfg.DEFAULT_COUNT, type: cfg.DEFAULT_TYPE },
      review: false,
      questions: [],
      qDone: 0,                 // 채점이 끝난 문제 수 (화면의 "영어 4/10")
      board: Puzzle.createBoard(cfg.BOARD_SIZE),
      hand: [],
      placedInBatch: 0,
      score: 0,
      stars: 0,
      streak: 0,                // 첫 시도 정답 연속 기록
      playMs: 0,                // 퍼즐 플레이 누적 시간
      timeStars: 0,             // 시간 보상으로 준 별 수
      stats: { firstTry: 0, retry: 0, revealed: 0, bombs: 0, rotations: 0, lines: 0 },
      wrongFirst: [],           // 첫 시도에 틀린 동사 id
      quiz: null,
    });
  }
  reset();

  function remaining() { return S.hand.filter(p => !p.used).length; }

  function dealHand() {
    const shapes = Puzzle.dealShapes(S.board, rng, cfg.PIECES_PER_BATCH);
    S.hand = shapes.map(shape => ({ uid: ++uid, shape, color: Math.floor(rng() * 6), used: false }));
    S.placedInBatch = 0;
  }

  // 새 회차: 별·점수·시간·연속 기록 모두 초기화
  function start(opts) {
    const count = opts.count || cfg.DEFAULT_COUNT;
    const type = opts.type || cfg.DEFAULT_TYPE;
    const ids = opts.verbIds && opts.verbIds.length ? opts.verbIds.slice() : Quiz.pickVerbIds(count, rng);
    reset();
    S.settings = { count: ids.length, type };
    S.review = !!opts.review;
    S.questions = Quiz.buildRound(ids, type, rng);
    S.phase = 'play';
    dealHand();
    return { ok: true };
  }

  // 블록 배치. rot = 시계 방향 90도 회전 횟수 (회전 스킬)
  function tryPlace(i, r, c, rot) {
    if (S.phase !== 'play') return { ok: false, ignored: true, reason: 'locked' };
    const p = S.hand[i];
    if (!p || p.used) return { ok: false, reason: 'used' };
    let shape = p.shape, rotated = false;
    const times = (((rot || 0) % 4) + 4) % 4;
    if (times) {
      const rs = Puzzle.rotateTimes(p.shape, times);
      if (!Puzzle.sameShape(rs, p.shape)) {
        if (S.stars < cfg.ROTATE_COST) return { ok: false, reason: 'stars' };
        shape = rs; rotated = true;
      }
    }
    const chk = Puzzle.checkPlace(S.board, shape, r, c);
    if (!chk.ok) return { ok: false, reason: chk.reason, cells: chk.cells };

    const placed = Puzzle.placeShape(S.board, shape, r, c, p.color);
    p.used = true;
    p.placedShape = shape;
    if (rotated) { S.stars -= cfg.ROTATE_COST; S.stats.rotations++; }
    const cleared = Puzzle.clearFullLines(S.board);
    const points = Puzzle.lineScore(cleared.lines, cfg);
    S.score += points;
    S.stats.lines += cleared.lines;
    S.placedInBatch++;
    const batchDone = remaining() === 0;
    if (batchDone) openQuiz();
    return { ok: true, placed, cleared, points, rotated, batchDone };
  }

  function openQuiz() {
    S.phase = 'quiz';
    S.quiz = { q: S.questions[S.qDone], number: S.qDone + 1, attempts: 0, status: 'open', tried: [], continued: false };
  }

  function quizFinished() { return S.quiz && (S.quiz.status === 'correct' || S.quiz.status === 'revealed'); }
  function isLastQuestion() { return S.qDone >= S.questions.length; }

  // 답 제출. 쓰기는 문자열, 고르기는 보기 번호
  function submit(answer) {
    if (S.phase !== 'quiz' || !S.quiz || quizFinished()) return { ignored: true, reason: 'locked' };
    const Q = S.quiz, q = Q.q;
    if (q.kind === 'write') {
      if (Quiz.normalize(answer) === '') return { ignored: true, reason: 'empty' };
    } else {
      const idx = Number(answer);
      if (!(idx >= 0 && idx < q.options.length) || Q.tried.includes(idx)) return { ignored: true, reason: 'tried' };
      Q.tried.push(idx);
    }
    const correct = Quiz.grade(q, answer);
    Q.attempts++;
    const events = [];
    if (correct) {
      Q.status = 'correct';
      if (Q.attempts === 1) {
        S.stats.firstTry++;
        S.streak++;
        if (S.streak % cfg.STREAK_FOR_STAR === 0) {
          S.stars++;
          events.push({ type: 'star', reason: 'streak', streak: S.streak, text: `영어 ${S.streak}연속 정답! 별 +1` });
        }
      } else {
        S.stats.retry++;              // 재시도 정답은 연속 기록에 더하지 않아요
      }
      S.qDone++;
    } else if (Q.attempts === 1) {
      Q.status = 'retry';
      S.streak = 0;                   // 첫 오답이면 연속 기록 0
      if (!S.wrongFirst.includes(q.verbId)) S.wrongFirst.push(q.verbId);
      Q.hint = Quiz.hintFor(q, q.kind === 'choice' ? q.options[Number(answer)] : answer);
    } else {
      Q.status = 'revealed';
      S.stats.revealed++;
      S.qDone++;
    }
    return { ok: true, correct, status: Q.status, hint: Q.hint, events, last: isLastQuestion() };
  }

  // 채점 뒤 "계속하기"/"결과 보기"
  function proceed() {
    if (S.phase !== 'quiz' || !quizFinished() || S.quiz.continued) return { ignored: true };
    S.quiz.continued = true;
    if (isLastQuestion()) { S.phase = 'result'; return { ok: true, result: true }; }
    S.phase = 'play';
    S.quiz = null;
    dealHand();                       // 보드는 그대로, 새 블록 3개
    return { ok: true, dealt: true };
  }

  // 퍼즐 플레이 시간 누적 (ui.js가 화면이 보이고 퍼즐 중일 때만 불러요)
  function addPlayTime(ms) {
    if (S.phase !== 'play' || !(ms > 0)) return [];
    S.playMs += ms;
    const events = [];
    const earned = Math.floor(S.playMs / (cfg.PLAY_SECONDS_PER_STAR * 1000));
    while (S.timeStars < earned) {
      S.timeStars++; S.stars++;
      events.push({ type: 'star', reason: 'time', text: '퍼즐 플레이 보상! 별 +1' });
    }
    return events;
  }

  function bombPreview(r, c) { return Puzzle.bombArea(S.board, r, c, cfg.BOMB_RADIUS); }

  // 폭탄: 실제로 지운 블록이 있을 때만 별 차감, 점수 없음, 후보·문제와 무관
  function bomb(r, c) {
    if (S.phase !== 'play') return { ok: false, ignored: true, reason: 'locked' };
    if (S.stars < cfg.BOMB_COST) return { ok: false, reason: 'stars' };
    if (!Puzzle.inside(S.board, r, c)) return { ok: false, reason: 'outside' };
    const area = bombPreview(r, c);
    const filled = area.filter(([y, x]) => S.board[y][x] !== null);
    if (!filled.length) return { ok: false, reason: 'empty', area };
    filled.forEach(([y, x]) => { S.board[y][x] = null; });
    S.stars -= cfg.BOMB_COST;
    S.stats.bombs++;
    return { ok: true, area, removed: filled };
  }

  // 남은 블록을 지금 방향으로 놓을 곳이 없는지
  function stuckInfo() {
    const left = S.hand.filter(p => !p.used);
    if (S.phase !== 'play' || !left.length) return { stuck: false };
    if (left.some(p => Puzzle.canPlaceAnywhere(S.board, p.shape))) return { stuck: false };
    let rotateOption = null;
    S.hand.forEach((p, i) => {
      if (p.used || rotateOption) return;
      for (let t = 1; t < 4; t++) {
        const rs = Puzzle.rotateTimes(p.shape, t);
        if (!Puzzle.sameShape(rs, p.shape) && Puzzle.canPlaceAnywhere(S.board, rs)) { rotateOption = { index: i, times: t }; break; }
      }
    });
    return {
      stuck: true,
      rotateOption,
      canRotate: !!rotateOption && S.stars >= cfg.ROTATE_COST,
      canBomb: S.stars >= cfg.BOMB_COST && S.board.some(row => row.some(v => v !== null)),
      canClear: true,
    };
  }

  // 보드 비우기: 칸만 비우고 후보·놓은 수·점수·별·문제 진행은 그대로
  function clearBoard() {
    if (S.phase !== 'play' || !stuckInfo().stuck) return { ok: false, ignored: true };
    S.board = Puzzle.createBoard(cfg.BOARD_SIZE);
    return { ok: true };
  }

  function toStart() { reset(); }

  return {
    state: S, start, tryPlace, submit, proceed, addPlayTime, bomb, bombPreview,
    stuckInfo, clearBoard, remaining, toStart, dealHand, quizFinished,
  };
};
