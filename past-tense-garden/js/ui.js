/* =====================================================================
 * 과거형 블록 정원 — 화면 처리 (DOM, 입력, 연출)
 * ---------------------------------------------------------------------
 * 규칙은 game.js / puzzle.js / quiz.js에 있고, 여기서는 그 결과를 그려요.
 * ===================================================================== */
(function () {
  'use strict';
  const { CONFIG, Puzzle, Quiz } = PTG;
  const $ = id => document.getElementById(id);
  const N = CONFIG.BOARD_SIZE;

  const params = new URLSearchParams(location.search);
  const rng = params.has('seed') ? Puzzle.seededRng(Number(params.get('seed'))) : Math.random;
  const game = PTG.createGame(CONFIG, rng);
  const S = game.state;

  // 화면 전용 상태
  const ui = {
    selected: -1,        // 고른 블록 번호
    mode: 'normal',      // 'normal' | 'rotate' | 'bomb'
    rotTarget: -1,       // 회전 미리보기 중인 블록
    rotTimes: 0,         // 미리보기 회전 횟수
    cursor: { r: 3, c: 3 },
    showCursor: false,   // 마우스가 보드 위에 있거나 키보드로 조작 중
    pointerDown: false,
    bombCenter: null,
    busy: false,         // 연출 중 잠금
    lastTick: performance.now(),
  };

  const cellEls = [];

  /* ---------------- 화면 전환 ---------------- */
  function showScreen(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id));
  }

  /* ---------------- 보드 만들기 ---------------- */
  function buildBoard() {
    const board = $('board');
    board.innerHTML = '';
    for (let r = 0; r < N; r++) {
      const row = document.createElement('div');
      row.className = 'row';
      row.setAttribute('role', 'row');
      for (let c = 0; c < N; c++) {
        const el = document.createElement('div');
        el.className = 'cell';
        el.id = `cell-${r}-${c}`;
        el.dataset.r = r; el.dataset.c = c;
        el.setAttribute('role', 'gridcell');
        row.appendChild(el);
        cellEls.push(el);
      }
      board.appendChild(row);
    }
  }
  function cellEl(r, c) { return cellEls[r * N + c]; }

  /* ---------------- 현재 조작 중인 모양 ---------------- */
  function activeShape() {
    if (ui.mode === 'rotate' && ui.rotTarget >= 0) return Puzzle.rotateTimes(S.hand[ui.rotTarget].shape, ui.rotTimes);
    if (ui.selected >= 0 && S.hand[ui.selected] && !S.hand[ui.selected].used) return S.hand[ui.selected].shape;
    return null;
  }
  function activeIndex() { return ui.mode === 'rotate' ? ui.rotTarget : ui.selected; }
  function canAct() { return S.phase === 'play' && !ui.busy; }

  /* ---------------- 그리기 ---------------- */
  function cellName(r, c) { return `${r + 1}행 ${c + 1}열`; }

  function renderBoard() {
    const shape = ui.mode !== 'bomb' ? activeShape() : null;
    const pv = new Map();
    let pvState = null;
    if (shape && ui.showCursor && canAct()) {
      const chk = Puzzle.checkPlace(S.board, shape, ui.cursor.r, ui.cursor.c);
      pvState = chk;
      chk.cells.forEach(([y, x]) => {
        if (!Puzzle.inside(S.board, y, x)) return;
        pv.set(y * N + x, chk.ok ? 'pv-ok' : 'pv-bad');
      });
    }
    const bombSet = new Set();
    const bombHover = new Set();
    if (ui.mode === 'bomb') {
      if (ui.bombCenter) game.bombPreview(ui.bombCenter.r, ui.bombCenter.c).forEach(([y, x]) => bombSet.add(y * N + x));
      else if (ui.showCursor) game.bombPreview(ui.cursor.r, ui.cursor.c).forEach(([y, x]) => bombHover.add(y * N + x));
    }
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const el = cellEl(r, c), k = r * N + c, v = S.board[r][c];
        el.classList.toggle('filled', v !== null);
        el.dataset.color = v === null ? '' : v;
        el.classList.remove('pv-ok', 'pv-bad', 'bomb-range', 'bomb-hover');
        if (pv.has(k)) el.classList.add(pv.get(k));
        if (bombSet.has(k)) el.classList.add('bomb-range');
        if (bombHover.has(k)) el.classList.add('bomb-hover');
        el.classList.toggle('cursor', r === ui.cursor.r && c === ui.cursor.c);
        let label = cellName(r, c) + (v !== null ? ', 블록 있음' : ', 빈칸');
        if (pv.has(k)) label += pv.get(k) === 'pv-ok' ? ', 놓을 수 있음' : ', 놓을 수 없음';
        if (bombSet.has(k)) label += ', 폭탄 범위';
        el.setAttribute('aria-label', label);
      }
    }
    const board = $('board');
    board.setAttribute('aria-activedescendant', `cell-${ui.cursor.r}-${ui.cursor.c}`);
    board.classList.toggle('mode-bomb', ui.mode === 'bomb');
    board.classList.toggle('locked', !canAct());
    return pvState;
  }

  function miniShapeHTML(shape) {
    let html = `<span class="mini" style="--w:${shape.w};--h:${shape.h}">`;
    const set = new Set(shape.cells.map(p => p.join(',')));
    for (let r = 0; r < shape.h; r++)
      for (let c = 0; c < shape.w; c++)
        html += set.has(r + ',' + c) ? '<i class="on"></i>' : '<i></i>';
    return html + '</span>';
  }

  function renderHand() {
    const hand = $('hand');
    hand.innerHTML = '';
    S.hand.forEach((p, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'piece';
      b.dataset.index = i;
      b.dataset.color = p.color;
      const rotating = ui.mode === 'rotate' && ui.rotTarget === i && ui.rotTimes % 4 !== 0;
      const shape = rotating ? Puzzle.rotateTimes(p.shape, ui.rotTimes) : p.shape;
      if (p.used) {
        b.classList.add('used');
        b.disabled = true;
        b.innerHTML = `<span class="num">${i + 1}</span><span class="used-mark">✓ 심었어요</span>`;
        b.setAttribute('aria-label', `${i + 1}번 블록: 이미 놓았어요`);
      } else {
        const sel = activeIndex() === i;
        b.classList.toggle('selected', sel);
        b.classList.toggle('rotating', rotating);
        b.setAttribute('aria-pressed', sel ? 'true' : 'false');
        const fits = Puzzle.canPlaceAnywhere(S.board, shape);
        b.classList.toggle('nofit', !fits);
        b.innerHTML = `<span class="num">${i + 1}</span>${miniShapeHTML(shape)}` +
          (rotating ? `<span class="tag rot">↻ 회전 미리보기</span>` : '') +
          (!fits ? `<span class="tag bad">✕ 놓을 곳 없음</span>` : '') +
          (sel && !rotating ? `<span class="tag sel">✓ 선택</span>` : '');
        b.setAttribute('aria-label', `${i + 1}번 블록: ${shape.name}, ${shape.size}칸${rotating ? ', 회전 미리보기' : ''}${sel ? ', 선택됨' : ''}${fits ? '' : ', 지금은 놓을 곳 없음'}`);
      }
      b.disabled = b.disabled || !canAct();
      hand.appendChild(b);
    });
  }

  function renderHUD() {
    const left = game.remaining();
    $('hud-left').textContent = `${left}개`;
    $('hud-quiz').textContent = `${S.qDone}/${S.questions.length}`;
    $('hud-score').textContent = S.score.toLocaleString('ko-KR');
    $('hud-stars').textContent = `⭐ ${S.stars}`;
    const per = CONFIG.PLAY_SECONDS_PER_STAR * 1000;
    $('reward-fill').style.width = `${((S.playMs % per) / per) * 100}%`;
  }

  function renderSkills() {
    const act = canAct();
    const rot = $('btn-rotate'), bomb = $('btn-bomb');
    const enoughRot = S.stars >= CONFIG.ROTATE_COST;
    const unusedRotatable = S.hand.some(p => !p.used && Puzzle.isRotatable(p.shape));
    let rotDisabled = !act || !enoughRot || !unusedRotatable;
    const sel = ui.mode === 'rotate' ? ui.rotTarget : ui.selected;
    if (sel >= 0 && S.hand[sel] && !S.hand[sel].used && !Puzzle.isRotatable(S.hand[sel].shape)) rotDisabled = true;
    rot.disabled = rotDisabled;
    rot.textContent = ui.mode === 'rotate' && ui.rotTarget >= 0 ? '↻ 한 번 더 돌리기' : `블록 회전 ⭐ ${CONFIG.ROTATE_COST}개`;
    rot.classList.toggle('active', ui.mode === 'rotate');
    rot.setAttribute('aria-pressed', ui.mode === 'rotate' ? 'true' : 'false');
    bomb.disabled = !act || S.stars < CONFIG.BOMB_COST;
    bomb.textContent = `폭탄 사용 ⭐ ${CONFIG.BOMB_COST}개`;
    bomb.classList.toggle('active', ui.mode === 'bomb');
    bomb.setAttribute('aria-pressed', ui.mode === 'bomb' ? 'true' : 'false');
    $('btn-detonate').classList.toggle('hidden', ui.mode !== 'bomb');
    $('btn-detonate').disabled = !act || !ui.bombCenter;
    $('btn-cancel').classList.toggle('hidden', !(ui.mode !== 'normal' || ui.selected >= 0));
    $('btn-cancel').disabled = !act;
  }

  function renderStuck() {
    const panel = $('stuck-panel');
    const info = canAct() && ui.mode === 'normal' ? game.stuckInfo() : { stuck: false };
    panel.classList.toggle('hidden', !info.stuck);
    if (!info.stuck) return info;
    $('stuck-rotate').classList.toggle('hidden', !info.canRotate);
    $('stuck-bomb').classList.toggle('hidden', !info.canBomb);
    const tips = [];
    if (info.canRotate) tips.push('블록을 돌리면 놓을 수 있어요.');
    if (info.canBomb) tips.push('폭탄으로 자리를 만들 수 있어요.');
    tips.push('보드 비우기를 누르면 칸만 비우고 계속할 수 있어요. 점수·별·문제 진행은 그대로예요.');
    $('stuck-msg').textContent = tips.join(' ');
    return info;
  }

  function renderAll() {
    renderHUD();
    renderBoard();
    renderHand();
    renderSkills();
    renderStuck();
    $('play-main').inert = S.phase !== 'play';
  }

  function setStatus(msg, kind) {
    const el = $('status');
    el.textContent = msg;
    el.className = 'status' + (kind ? ' ' + kind : '');
  }

  function toast(text, kind) {
    const t = document.createElement('div');
    t.className = 'toast ' + (kind || '');
    t.textContent = text;
    $('toasts').appendChild(t);
    setTimeout(() => t.remove(), CONFIG.TOAST_MS);
  }
  function showEvents(events) {
    (events || []).forEach(e => { if (e.type === 'star') toast('⭐ ' + e.text, 'star'); });
    if (events && events.length) bump($('hud-stars'));
  }
  function bump(el) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }

  /* ---------------- 연출 ---------------- */
  function animateCells(cells, cls, colorOf) {
    cells.forEach(([r, c, color]) => {
      const el = cellEl(r, c);
      const fx = document.createElement('span');
      fx.className = 'cell-fx ' + cls;
      if (color !== undefined && color !== null) fx.dataset.color = color;
      else if (colorOf) fx.dataset.color = colorOf(r, c);
      el.appendChild(fx);
      setTimeout(() => fx.remove(), CONFIG.CLEAR_ANIM_MS + 200);
    });
  }
  function floatText(text, cls) {
    const layer = $('fx-layer');
    const el = document.createElement('div');
    el.className = 'float-text ' + (cls || '');
    el.textContent = text;
    layer.appendChild(el);
    setTimeout(() => el.remove(), 1300);
  }
  function lineWord(n) {
    if (n === 1) return '한 줄 꽃길!';
    if (n === 2) return '두 줄 동시! 꽃바람 콤보';
    return `${n}줄 동시! 꽃잔치 콤보`;
  }

  /* ---------------- 블록 고르기 / 회전 / 폭탄 ---------------- */
  function selectPiece(i, fromKey) {
    if (!canAct()) return;
    const p = S.hand[i];
    if (!p || p.used) return;
    if (ui.mode === 'bomb') exitMode();
    if (ui.mode === 'rotate') {
      if (!Puzzle.isRotatable(p.shape)) { setStatus('이 블록은 돌려도 모양이 같아요. 다른 블록을 골라 주세요.', 'warn'); renderAll(); return; }
      if (ui.rotTarget !== i) { ui.rotTarget = i; ui.rotTimes = 1; }
      ui.selected = i;
      setStatus(`${i + 1}번 블록을 시계 방향으로 돌린 모양이에요. 놓을 칸을 고르세요. (실제로 놓을 때만 별 ${CONFIG.ROTATE_COST}개)`);
    } else {
      ui.selected = i;
      setStatus(`${i + 1}번 블록을 골랐어요. 보드의 칸을 눌러 심으세요.${fromKey ? ' (방향키로 칸 이동, Enter로 놓기)' : ''}`);
    }
    renderAll();
    if (ui.selected >= 0) $('board').focus({ preventScroll: true });
  }

  function exitMode(msg) {
    ui.mode = 'normal';
    ui.rotTarget = -1; ui.rotTimes = 0;
    ui.bombCenter = null;
    if (msg) setStatus(msg);
  }

  function onRotate() {
    if (!canAct() || S.stars < CONFIG.ROTATE_COST) return;
    if (ui.mode === 'rotate' && ui.rotTarget >= 0) {
      ui.rotTimes = (ui.rotTimes + 1) % 4;
      setStatus(ui.rotTimes ? `${ui.rotTimes * 90}도 돌린 모양이에요. 놓을 칸을 고르세요.` : '원래 방향으로 돌아왔어요. 이대로 놓으면 별을 쓰지 않아요.');
      renderAll();
      return;
    }
    if (ui.mode === 'bomb') exitMode();      // 다른 스킬 미리보기 취소
    ui.mode = 'rotate';
    const sel = ui.selected;
    if (sel >= 0 && S.hand[sel] && !S.hand[sel].used && Puzzle.isRotatable(S.hand[sel].shape)) {
      ui.rotTarget = sel; ui.rotTimes = 1;
      setStatus(`${sel + 1}번 블록을 시계 방향으로 90도 돌린 모양이에요. 놓을 칸을 고르세요. (실제로 놓을 때만 별 ${CONFIG.ROTATE_COST}개)`);
    } else {
      ui.rotTarget = -1; ui.rotTimes = 0; ui.selected = -1;
      setStatus('돌릴 블록을 골라 주세요.');
    }
    renderAll();
  }

  function onBomb() {
    if (!canAct() || S.stars < CONFIG.BOMB_COST) return;
    if (ui.mode === 'bomb') return;
    exitMode();                              // 회전 미리보기 취소 (원래 방향)
    ui.mode = 'bomb';
    ui.selected = -1;
    setStatus('폭탄을 터뜨릴 중심 칸을 고르세요. 주변 3×3 범위가 표시돼요.');
    renderAll();
    $('board').focus({ preventScroll: true });
  }

  function setBombCenter(r, c) {
    ui.bombCenter = { r, c };
    const area = game.bombPreview(r, c);
    const filled = area.filter(([y, x]) => S.board[y][x] !== null).length;
    setStatus(filled ? `${cellName(r, c)} 중심, 블록 ${filled}칸이 범위 안에 있어요. ‘터뜨리기’를 누르세요.` : `${cellName(r, c)} 주변에는 지울 블록이 없어요. 다른 칸을 골라 보세요.`, filled ? '' : 'warn');
    renderAll();
  }

  function onDetonate() {
    if (!canAct() || ui.mode !== 'bomb' || !ui.bombCenter) return;
    const { r, c } = ui.bombCenter;
    const colors = new Map();
    game.bombPreview(r, c).forEach(([y, x]) => colors.set(y * N + x, S.board[y][x]));
    const res = game.bomb(r, c);
    if (!res.ok) {
      if (res.reason === 'empty') setStatus('범위 안에 지울 블록이 없어요. 별은 그대로예요. 다른 칸을 골라 보세요.', 'warn');
      renderAll();
      return;
    }
    exitMode();
    ui.busy = true;
    renderAll();
    animateCells(res.removed.map(([y, x]) => [y, x, colors.get(y * N + x)]), 'boom');
    const burst = document.createElement('div');
    burst.className = 'burst';
    burst.style.setProperty('--r', r); burst.style.setProperty('--c', c);
    $('fx-layer').appendChild(burst);
    setTimeout(() => burst.remove(), 700);
    setStatus(`💥 펑! 블록 ${res.removed.length}칸을 지웠어요. (별 -${CONFIG.BOMB_COST}, 점수 없음)`);
    setTimeout(() => { ui.busy = false; renderAll(); afterBoardChange(); }, CONFIG.CLEAR_ANIM_MS);
  }

  function onCancel() {
    if (!canAct()) return;
    if (ui.mode === 'rotate') exitMode('회전을 취소했어요. 블록이 원래 방향으로 돌아왔어요. 별은 그대로예요.');
    else if (ui.mode === 'bomb') exitMode('폭탄을 취소했어요. 별은 그대로예요.');
    else { ui.selected = -1; setStatus('블록 선택을 취소했어요.'); }
    renderAll();
  }

  /* ---------------- 배치 ---------------- */
  function attemptAt(r, c) {
    if (!canAct()) return;
    ui.cursor = { r, c };
    if (ui.mode === 'bomb') { setBombCenter(r, c); return; }
    const idx = activeIndex();
    if (idx < 0 || !S.hand[idx] || S.hand[idx].used) {
      setStatus(ui.mode === 'rotate' ? '먼저 돌릴 블록을 골라 주세요.' : '먼저 아래에서 블록을 골라 주세요.', 'warn');
      renderAll();
      return;
    }
    const rot = ui.mode === 'rotate' ? ui.rotTimes : 0;
    const prevColors = S.board.map(row => row.slice());
    const res = game.tryPlace(idx, r, c, rot);
    if (!res.ok) {
      const why = res.reason === 'outside' ? '보드 밖으로 나가요' : res.reason === 'overlap' ? '이미 블록이 있는 칸과 겹쳐요' : res.reason === 'stars' ? '별이 부족해요' : '놓을 수 없어요';
      setStatus(`✕ 여기에는 놓을 수 없어요: ${why}. 블록과 점수는 그대로예요.`, 'bad');
      const b = $('board'); b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake');
      renderAll();
      return;
    }
    const placedIndex = idx;
    exitMode();
    ui.selected = -1;
    ui.busy = true;
    renderAll();
    res.placed.forEach(([y, x]) => { const e = cellEl(y, x); e.classList.remove('pop'); void e.offsetWidth; e.classList.add('pop'); });
    let msg = `${placedIndex + 1}번 블록을 심었어요.`;
    if (res.rotated) msg += ` (회전 사용, 별 -${CONFIG.ROTATE_COST})`;
    if (res.cleared.lines) {
      // 지워진 칸은 원래 색으로 꽃이 피며 사라지는 연출
      const placedColor = S.hand[placedIndex].color;
      animateCells(res.cleared.cells.map(([y, x]) => [y, x, prevColors[y][x] !== null ? prevColors[y][x] : placedColor]), 'bloom');
      floatText(`${lineWord(res.cleared.lines)} +${res.points}`, res.cleared.lines >= 2 ? 'combo' : '');
      bump($('hud-score'));
      msg += ` ${res.cleared.lines}줄 완성! +${res.points}점`;
    }
    setStatus(msg, 'good');
    const delay = res.batchDone ? CONFIG.QUIZ_OPEN_DELAY_MS : (res.cleared.lines ? CONFIG.CLEAR_ANIM_MS : 120);
    setTimeout(() => {
      ui.busy = false;
      if (res.batchDone) { showQuiz(); return; }
      renderAll();
      afterBoardChange();
      focusNextPiece();
    }, delay);
  }

  function focusNextPiece() {
    if (document.body.classList.contains('kbd')) {
      const next = S.hand.findIndex(p => !p.used);
      if (next >= 0) $('board').focus({ preventScroll: true });
    }
  }

  function afterBoardChange() {
    const info = renderStuck();
    if (info && info.stuck) setStatus('남은 블록을 놓을 자리가 없어요. 아래에서 방법을 골라 주세요.', 'warn');
  }

  /* ---------------- 영어 문제 ---------------- */
  function showQuiz() {
    const Q = S.quiz, q = Q.q;
    renderAll();
    $('quiz-count').textContent = `${S.review ? '오답 복습 · ' : ''}문제 ${Q.number} / ${S.questions.length}`;
    $('quiz-prompt').textContent = q.prompt;
    const lines = $('quiz-lines');
    lines.innerHTML = '';
    q.lines.forEach(t => { const p = document.createElement('p'); p.textContent = t; lines.appendChild(p); });
    lines.classList.toggle('hidden', !q.lines.length);
    $('quiz-feedback').innerHTML = '';
    $('quiz-feedback').className = 'feedback';
    const cont = $('quiz-continue');
    cont.classList.add('hidden');
    cont.disabled = false;
    const write = q.kind === 'write';
    $('quiz-write').classList.toggle('hidden', !write);
    $('quiz-options').classList.toggle('hidden', write);
    if (write) {
      const input = $('quiz-input');
      input.value = '';
      input.disabled = false;
      input.classList.remove('bad', 'good');
      $('quiz-submit').disabled = false;
    } else {
      const box = $('quiz-options');
      box.innerHTML = '';
      q.options.forEach((opt, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'option';
        b.dataset.index = i;
        b.lang = 'en';
        b.innerHTML = `<span class="opt-num">${i + 1}</span><span class="opt-text"></span><span class="opt-mark" aria-hidden="true"></span>`;
        b.querySelector('.opt-text').textContent = opt;
        b.setAttribute('aria-label', `${i + 1}번 ${opt}`);
        box.appendChild(b);
      });
    }
    $('quiz-overlay').classList.remove('hidden');
    setTimeout(() => {
      if (write) $('quiz-input').focus();
      else $('quiz-options').firstElementChild.focus();
    }, 30);
  }

  function feedback(html, kind) {
    const fb = $('quiz-feedback');
    fb.innerHTML = html;
    fb.className = 'feedback ' + (kind || '');
  }
  const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

  function submitAnswer(value) {
    const q = S.quiz && S.quiz.q;
    if (!q) return;
    const res = game.submit(value);
    if (res.ignored) {
      if (res.reason === 'empty') { feedback('답을 입력해 주세요. (빈 답은 시도로 세지 않아요)', 'info'); $('quiz-input').focus(); }
      return;
    }
    const v = Quiz.verbById(q.verbId);
    const note = q.note ? `<p class="note">📢 ${esc(q.note)}</p>` : '';
    if (q.kind === 'choice') markOption(Number(value), res.correct ? 'good' : 'bad');
    if (res.correct) {
      const both = v.past.length > 1 && !v.be ? `<p class="note">정답으로 인정하는 형태: ${esc(v.past.join(' / '))}</p>` : '';
      feedback(`<p class="fb-title">✓ ${esc(Quiz.correctMessage(q))}</p>${both}${note}`, 'good');
      if (q.kind === 'write') $('quiz-input').classList.add('good');
      finishQuiz(res);
    } else if (res.status === 'retry') {
      feedback(`<p class="fb-title">✕ 아쉬워요. 한 번 더 해 볼까요?</p><p>${esc(res.hint)}</p>`, 'bad');
      if (q.kind === 'write') { const inp = $('quiz-input'); inp.classList.add('bad'); inp.select(); inp.focus(); }
      else { const next = [...$('quiz-options').children].find(b => !b.disabled); if (next) next.focus(); }
    } else {
      if (q.kind === 'choice') markOption(q.correctIndex, 'answer');
      const ans = v.be ? q.answer : v.past.join(' / ');
      feedback(`<p class="fb-title">✕ 정답은 <b lang="en">${esc(ans)}</b>예요.</p><p>${esc(Quiz.explanationFor(q))}</p>${note}`, 'reveal');
      finishQuiz(res);
    }
    showEvents(res.events);
    renderHUD();
  }

  function markOption(i, kind) {
    const b = $('quiz-options').children[i];
    if (!b) return;
    b.classList.add(kind);
    b.querySelector('.opt-mark').textContent = kind === 'bad' ? '✕' : '✓';
    if (kind === 'bad') { b.disabled = true; b.setAttribute('aria-label', b.getAttribute('aria-label') + ', 오답'); }
    if (kind === 'good' || kind === 'answer') b.setAttribute('aria-label', b.getAttribute('aria-label') + ', 정답');
  }

  function finishQuiz(res) {
    $('quiz-input').disabled = true;
    $('quiz-submit').disabled = true;
    [...$('quiz-options').children].forEach(b => { b.disabled = true; });
    const cont = $('quiz-continue');
    cont.textContent = res.last ? '결과 보기' : '계속하기';
    cont.classList.remove('hidden');
    cont.disabled = false;
    setTimeout(() => cont.focus(), 30);
  }

  function onContinue() {
    const res = game.proceed();
    if (res.ignored) return;
    $('quiz-continue').disabled = true;
    $('quiz-overlay').classList.add('hidden');
    ui.lastTick = performance.now();       // 퀴즈 시간은 퍼즐 시간에서 빼요
    if (res.result) { showResult(); return; }
    ui.selected = -1; exitMode();
    setStatus('새 블록 3개가 왔어요. 계속 심어 볼까요?');
    renderAll();
    afterBoardChange();
    const first = $('hand').querySelector('.piece:not(:disabled)');
    if (first) first.focus({ preventScroll: true });
  }

  /* ---------------- 결과 ---------------- */
  function showResult() {
    $('r-first').textContent = S.stats.firstTry;
    $('r-retry').textContent = S.stats.retry;
    $('r-revealed').textContent = S.stats.revealed;
    $('r-score').textContent = S.score.toLocaleString('ko-KR');
    $('r-bombs').textContent = S.stats.bombs;
    const list = $('r-wrong');
    list.innerHTML = '';
    S.wrongFirst.forEach(id => {
      const v = Quiz.verbById(id);
      const li = document.createElement('li');
      li.innerHTML = `<span lang="en" class="w-base"></span><span class="arrow">→</span><b lang="en" class="w-past"></b><span class="w-ko"></span>`;
      li.querySelector('.w-base').textContent = v.base;
      li.querySelector('.w-past').textContent = v.past.join(' / ');
      li.querySelector('.w-ko').textContent = v.ko;
      list.appendChild(li);
    });
    const has = S.wrongFirst.length > 0;
    $('r-wrong-wrap').classList.toggle('hidden', !has);
    $('r-perfect').classList.toggle('hidden', has);
    $('btn-review').classList.toggle('hidden', !has);
    showScreen('screen-result');
    setTimeout(() => (has ? $('btn-review') : $('btn-home')).focus(), 30);
  }

  /* ---------------- 시작 ---------------- */
  function beginRound(opts) {
    game.start(opts);
    ui.selected = -1; exitMode(); ui.busy = false;
    ui.cursor = { r: 3, c: 3 };
    ui.lastTick = performance.now();
    $('quiz-overlay').classList.add('hidden');
    showScreen('screen-play');
    setStatus(opts.review ? `오답 복습을 시작해요. 틀렸던 동사 ${S.questions.length}개만 나와요.` : '블록을 고르고 보드의 칸을 눌러 심어 보세요.');
    renderAll();
    afterBoardChange();
    const first = $('hand').querySelector('.piece');
    if (first) first.focus({ preventScroll: true });
  }

  function onStart() {
    const count = Number(document.querySelector('input[name="count"]:checked').value);
    const type = document.querySelector('input[name="qtype"]:checked').value;
    beginRound({ count, type });
  }
  function onReview() {
    if (!S.wrongFirst.length) return;
    beginRound({ type: S.settings.type, verbIds: S.wrongFirst.slice(), review: true });
  }
  function goHome() {
    game.toStart();
    $('quiz-overlay').classList.add('hidden');
    showScreen('screen-start');
    $('btn-start').focus();
  }

  /* ---------------- 시간 보상 ---------------- */
  function tick() {
    const now = performance.now();
    const dt = Math.min(now - ui.lastTick, 1000);
    ui.lastTick = now;
    if (document.hidden || S.phase !== 'play') return;   // 숨긴 탭·퀴즈·시작·결과는 세지 않아요
    const ev = game.addPlayTime(dt);
    if (ev.length) { showEvents(ev); renderAll(); }
    else renderHUD();
  }
  document.addEventListener('visibilitychange', () => { ui.lastTick = performance.now(); });

  /* ---------------- 입력 연결 ---------------- */
  function cellFromPoint(x, y) {
    const rect = $('board').getBoundingClientRect();
    const c = Math.floor(((x - rect.left) / rect.width) * N);
    const r = Math.floor(((y - rect.top) / rect.height) * N);
    if (r < 0 || c < 0 || r >= N || c >= N) return null;
    return { r, c };
  }

  function bindInput() {
    const board = $('board');
    board.addEventListener('pointerdown', e => {
      if (!canAct()) return;
      const cell = cellFromPoint(e.clientX, e.clientY);
      if (!cell) return;
      ui.pointerDown = true;
      ui.cursor = cell; ui.showCursor = true;
      try { board.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ }
      renderBoard();
    });
    board.addEventListener('pointermove', e => {
      if (!canAct()) return;
      if (e.pointerType !== 'mouse' && !ui.pointerDown) return;
      const cell = cellFromPoint(e.clientX, e.clientY);
      if (!cell) return;
      if (cell.r !== ui.cursor.r || cell.c !== ui.cursor.c || !ui.showCursor) {
        ui.cursor = cell; ui.showCursor = true; renderBoard();
      }
    });
    board.addEventListener('pointerup', e => {
      if (!ui.pointerDown) return;
      ui.pointerDown = false;
      const cell = cellFromPoint(e.clientX, e.clientY);
      if (e.pointerType !== 'mouse') ui.showCursor = false;
      if (cell) attemptAt(cell.r, cell.c); else renderBoard();
    });
    board.addEventListener('pointercancel', () => { ui.pointerDown = false; ui.showCursor = false; renderBoard(); });
    board.addEventListener('pointerleave', e => {
      if (e.pointerType === 'mouse' && !document.body.classList.contains('kbd')) { ui.showCursor = false; renderBoard(); }
    });
    board.addEventListener('focus', () => { if (document.body.classList.contains('kbd')) { ui.showCursor = true; renderBoard(); } });
    board.addEventListener('blur', () => { if (!ui.pointerDown) { ui.showCursor = false; renderBoard(); } });
    board.addEventListener('keydown', e => {
      if (!canAct()) return;
      const moves = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
      if (moves[e.key]) {
        e.preventDefault();
        const [dr, dc] = moves[e.key];
        ui.cursor = { r: Math.max(0, Math.min(N - 1, ui.cursor.r + dr)), c: Math.max(0, Math.min(N - 1, ui.cursor.c + dc)) };
        ui.showCursor = true;
        renderBoard();
        if (ui.mode === 'bomb' && !ui.bombCenter) setStatus(`${cellName(ui.cursor.r, ui.cursor.c)}: Enter로 폭탄 중심 고르기`);
        else {
          const sh = activeShape();
          if (sh) {
            const chk = Puzzle.checkPlace(S.board, sh, ui.cursor.r, ui.cursor.c);
            setStatus(`${cellName(ui.cursor.r, ui.cursor.c)}: ${chk.ok ? '✓ 놓을 수 있어요' : '✕ 놓을 수 없어요'}`, chk.ok ? '' : 'bad');
          }
        }
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (e.repeat) return;
        ui.showCursor = true;
        attemptAt(ui.cursor.r, ui.cursor.c);
      }
    });

    $('hand').addEventListener('click', e => {
      const b = e.target.closest('.piece');
      if (!b || b.disabled) return;
      selectPiece(Number(b.dataset.index), e.detail === 0);
    });

    $('btn-rotate').addEventListener('click', onRotate);
    $('btn-bomb').addEventListener('click', onBomb);
    $('btn-detonate').addEventListener('click', onDetonate);
    $('btn-cancel').addEventListener('click', onCancel);
    // 브라우저 확인창 대신 버튼을 두 번 누르게 해요 (확인창이 막힌 환경에서도 동작)
    let quitTimer = null;
    $('btn-quit').addEventListener('click', () => {
      const btn = $('btn-quit');
      if (btn.dataset.confirm === '1') { clearTimeout(quitTimer); btn.dataset.confirm = ''; btn.textContent = '처음으로'; goHome(); return; }
      btn.dataset.confirm = '1';
      btn.textContent = '정말 처음으로? 한 번 더 누르세요 (기록이 사라져요)';
      quitTimer = setTimeout(() => { btn.dataset.confirm = ''; btn.textContent = '처음으로'; }, 4000);
    });

    $('stuck-rotate').addEventListener('click', () => {
      const info = game.stuckInfo();
      if (!info.canRotate || !canAct()) return;
      exitMode();
      ui.mode = 'rotate';
      ui.rotTarget = info.rotateOption.index; ui.selected = ui.rotTarget; ui.rotTimes = info.rotateOption.times;
      setStatus(`${ui.rotTarget + 1}번 블록을 돌렸어요. 놓을 칸을 고르세요. (실제로 놓을 때만 별 ${CONFIG.ROTATE_COST}개)`);
      renderAll();
      $('board').focus({ preventScroll: true });
    });
    $('stuck-bomb').addEventListener('click', onBomb);
    $('stuck-clear').addEventListener('click', () => {
      if (!canAct()) return;
      const res = game.clearBoard();
      if (!res.ok) return;
      setStatus('보드를 비웠어요. 남은 블록을 계속 심어 보세요.', 'good');
      renderAll();
      const first = $('hand').querySelector('.piece:not(:disabled)');
      if (first) first.focus({ preventScroll: true });
    });

    // 영어 문제
    const input = $('quiz-input');
    input.addEventListener('keydown', e => {
      if (e.key !== 'Enter') return;
      // 한국어 입력기가 글자를 조합하는 중의 Enter는 무시 (시도로 세지 않음)
      if (e.isComposing || e.keyCode === 229) return;
      e.preventDefault();
      if (e.repeat) return;
      submitAnswer(input.value);
    });
    $('quiz-submit').addEventListener('click', () => submitAnswer(input.value));
    $('quiz-options').addEventListener('click', e => {
      const b = e.target.closest('.option');
      if (!b || b.disabled) return;
      submitAnswer(Number(b.dataset.index));
    });
    $('quiz-continue').addEventListener('click', onContinue);

    $('btn-start').addEventListener('click', onStart);
    $('btn-review').addEventListener('click', onReview);
    $('btn-home').addEventListener('click', goHome);

    // 전역 키: 1·2·3 블록 고르기, Esc 취소, 퀴즈 보기 1~4
    document.addEventListener('keydown', e => {
      document.body.classList.add('kbd');
      if (S.phase === 'play' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (['1', '2', '3'].includes(e.key)) { e.preventDefault(); selectPiece(Number(e.key) - 1, true); return; }
        if (e.key === 'Escape') { onCancel(); return; }
        if ((e.key === 'r' || e.key === 'R') && !$('btn-rotate').disabled) { onRotate(); return; }
      }
      if (S.phase === 'quiz' && S.quiz && S.quiz.q.kind === 'choice' && /^[1-4]$/.test(e.key) && !game.quizFinished()) {
        const b = $('quiz-options').children[Number(e.key) - 1];
        if (b && !b.disabled) { e.preventDefault(); submitAnswer(Number(e.key) - 1); }
      }
    }, true);
    document.addEventListener('pointerdown', () => document.body.classList.remove('kbd'), true);
  }

  /* ---------------- 시작 ---------------- */
  buildBoard();
  bindInput();
  setInterval(tick, 200);

  // 검사(자동화)용 연결 고리. 수업 진행에는 쓰이지 않아요.
  // 저장해 둔 상태로 화면을 다시 그려요 (페이지를 새로 고쳐도 이어서 하기 위한 연결 고리)
  function restore(saved) {
    if (!saved || !saved.phase || saved.phase === 'start') return false;
    Object.assign(S, JSON.parse(JSON.stringify(saved)));
    ui.selected = -1; exitMode(); ui.busy = false; ui.lastTick = performance.now();
    if (S.phase === 'result') { showResult(); return true; }
    showScreen('screen-play');
    renderAll();
    if (S.phase === 'quiz' && S.quiz) {
      if (game.quizFinished()) { S.quiz.continued = false; onContinue(); }   // 채점이 끝난 문제는 다음으로
      else { const tried = S.quiz.tried.slice(); showQuiz(); tried.forEach(i => markOption(i, 'bad')); }
    } else afterBoardChange();
    return true;
  }

  PTG.app = { game, ui, renderAll, refresh: () => { renderAll(); afterBoardChange(); }, beginRound, restore };
})();
