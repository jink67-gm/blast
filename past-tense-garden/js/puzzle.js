/* =====================================================================
 * 과거형 블록 정원 — 블록 퍼즐 규칙
 * ---------------------------------------------------------------------
 * 보드는 board[r][c] 배열이고, 빈칸은 null, 채운 칸은 색 번호예요.
 * 블록의 "기준 칸"은 모양의 첫 번째 칸(맨 위 줄의 가장 왼쪽 칸)이에요.
 * 보드에서 고른 칸에 기준 칸이 놓여요.
 * ===================================================================== */
window.PTG = window.PTG || {};

PTG.Puzzle = (function () {
  'use strict';

  // '#' = 블록 칸. weight가 클수록 자주 나와요. (모두 쉬운 모양)
  const SHAPE_DEFS = [
    { name: '1칸',        weight: 4, rows: ['#'] },
    { name: '2칸 가로',   weight: 6, rows: ['##'] },
    { name: '2칸 세로',   weight: 6, rows: ['#', '#'] },
    { name: '3칸 가로',   weight: 6, rows: ['###'] },
    { name: '3칸 세로',   weight: 6, rows: ['#', '#', '#'] },
    { name: '4칸 가로',   weight: 3, rows: ['####'] },
    { name: '4칸 세로',   weight: 3, rows: ['#', '#', '#', '#'] },
    { name: '2×2 네모',   weight: 5, rows: ['##', '##'] },
    { name: '작은 ㄱ자 ┗', weight: 3, rows: ['#.', '##'] },
    { name: '작은 ㄱ자 ┛', weight: 3, rows: ['.#', '##'] },
    { name: '작은 ㄱ자 ┏', weight: 3, rows: ['##', '#.'] },
    { name: '작은 ㄱ자 ┓', weight: 3, rows: ['##', '.#'] },
  ];

  function fromCells(cells, name) {
    const minR = Math.min(...cells.map(p => p[0]));
    const minC = Math.min(...cells.map(p => p[1]));
    const norm = cells.map(([r, c]) => [r - minR, c - minC])
      .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const h = Math.max(...norm.map(p => p[0])) + 1;
    const w = Math.max(...norm.map(p => p[1])) + 1;
    return { name, cells: norm, h, w, size: norm.length, key: norm.map(p => p.join(',')).join(';') };
  }

  function parseShape(def) {
    const cells = [];
    def.rows.forEach((row, r) => [...row].forEach((ch, c) => { if (ch === '#') cells.push([r, c]); }));
    const s = fromCells(cells, def.name);
    s.weight = def.weight;
    return s;
  }

  const SHAPES = SHAPE_DEFS.map(parseShape);

  // 시계 방향 90도 회전
  function rotateCW(shape) {
    return fromCells(shape.cells.map(([r, c]) => [c, shape.h - 1 - r]), shape.name);
  }
  function rotateTimes(shape, times) {
    let s = shape;
    for (let i = 0; i < ((times % 4) + 4) % 4; i++) s = rotateCW(s);
    return s;
  }
  function sameShape(a, b) { return a.key === b.key; }
  function isRotatable(shape) { return !sameShape(shape, rotateCW(shape)); }

  function createBoard(n) { return Array.from({ length: n }, () => Array(n).fill(null)); }
  function cloneBoard(b) { return b.map(row => row.slice()); }

  // 기준 칸 (r, c)에 놓았을 때 차지하는 칸들 (보드 밖 칸도 포함)
  function cellsAt(shape, r, c) {
    const [ar, ac] = shape.cells[0];
    return shape.cells.map(([dr, dc]) => [r + dr - ar, c + dc - ac]);
  }
  function inside(board, r, c) { return r >= 0 && c >= 0 && r < board.length && c < board.length; }

  // 놓을 수 있는지 + 안 되는 이유 ('outside' 보드 밖, 'overlap' 겹침)
  function checkPlace(board, shape, r, c) {
    const cells = cellsAt(shape, r, c);
    if (cells.some(([y, x]) => !inside(board, y, x))) return { ok: false, reason: 'outside', cells };
    if (cells.some(([y, x]) => board[y][x] !== null)) return { ok: false, reason: 'overlap', cells };
    return { ok: true, reason: null, cells };
  }
  function canPlace(board, shape, r, c) { return checkPlace(board, shape, r, c).ok; }

  function canPlaceAnywhere(board, shape) {
    for (let r = 0; r < board.length; r++)
      for (let c = 0; c < board.length; c++)
        if (canPlace(board, shape, r, c)) return true;
    return false;
  }
  function firstSpot(board, shape) {
    for (let r = 0; r < board.length; r++)
      for (let c = 0; c < board.length; c++)
        if (canPlace(board, shape, r, c)) return [r, c];
    return null;
  }

  function placeShape(board, shape, r, c, color) {
    const cells = cellsAt(shape, r, c);
    cells.forEach(([y, x]) => { board[y][x] = color; });
    return cells;
  }

  // 완성된 가로줄·세로줄을 모두 찾아요
  function findFullLines(board) {
    const n = board.length, rows = [], cols = [];
    for (let r = 0; r < n; r++) if (board[r].every(v => v !== null)) rows.push(r);
    for (let c = 0; c < n; c++) {
      let full = true;
      for (let r = 0; r < n; r++) if (board[r][c] === null) { full = false; break; }
      if (full) cols.push(c);
    }
    return { rows, cols };
  }

  // 찾은 줄을 동시에 지워요. 가로·세로가 만나는 칸은 한 번만 지워요.
  function clearFullLines(board) {
    const { rows, cols } = findFullLines(board);
    const n = board.length;
    const map = new Map();
    rows.forEach(r => { for (let c = 0; c < n; c++) map.set(r * n + c, [r, c, board[r][c]]); });
    cols.forEach(c => { for (let r = 0; r < n; r++) map.set(r * n + c, [r, c, board[r][c]]); });
    const cells = [...map.values()];
    cells.forEach(([r, c]) => { board[r][c] = null; });
    return { rows, cols, lines: rows.length + cols.length, cells };
  }

  // 줄당 LINE_POINTS, 2줄 이상이면 MULTI_LINE_BONUS 한 번
  function lineScore(lines, cfg) {
    if (lines <= 0) return 0;
    return lines * cfg.LINE_POINTS + (lines >= 2 ? cfg.MULTI_LINE_BONUS : 0);
  }

  // 폭탄 범위: 중심 기준 (2·radius+1)² 에서 보드 안 칸만
  function bombArea(board, r, c, radius) {
    const cells = [];
    for (let y = r - radius; y <= r + radius; y++)
      for (let x = c - radius; x <= c + radius; x++)
        if (inside(board, y, x)) cells.push([y, x]);
    return cells;
  }

  /* ---------- 블록 묶음 만들기 ---------- */
  function pickShape(rng) {
    const total = SHAPES.reduce((s, x) => s + x.weight, 0);
    let t = rng() * total;
    for (const s of SHAPES) { t -= s.weight; if (t < 0) return s; }
    return SHAPES[0];
  }

  // 순서를 바꿔 가며 세 블록을 모두 놓을 수 있는지 대략 확인
  function allPlaceable(board, shapes) {
    const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
    return perms.some(order => {
      const b = cloneBoard(board);
      for (const i of order) {
        const spot = firstSpot(b, shapes[i]);
        if (!spot) return false;
        placeShape(b, shapes[i], spot[0], spot[1], 0);
        clearFullLines(b);
      }
      return true;
    });
  }

  // 되도록 모두 놓을 수 있는 묶음을 줘요 (막힐 수도 있어요 → 스킬·보드 비우기)
  function dealShapes(board, rng, count) {
    let fallback = null;
    for (let tries = 0; tries < 40; tries++) {
      const shapes = Array.from({ length: count }, () => pickShape(rng));
      if (allPlaceable(board, shapes)) return shapes;
      if (!fallback && shapes.some(s => canPlaceAnywhere(board, s))) fallback = shapes;
    }
    return fallback || Array.from({ length: count }, () => pickShape(rng));
  }

  // 재현 가능한 난수 (주소에 ?seed=숫자 를 붙이면 같은 순서로 나와요)
  function seededRng(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  return {
    SHAPES, parseShape, fromCells, rotateCW, rotateTimes, sameShape, isRotatable,
    createBoard, cloneBoard, cellsAt, inside, checkPlace, canPlace, canPlaceAnywhere,
    placeShape, findFullLines, clearFullLines, lineScore, bombArea, dealShapes, seededRng,
  };
})();
