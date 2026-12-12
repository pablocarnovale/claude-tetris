'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

const BOMB_SQUARE  = 8;
const BOMB_LINE    = 9;
const BOMB_INTERVAL = 20000;

const COLORS = [
  null,
  '#4dd0e1', // I
  '#ffd54f', // O
  '#ba68c8', // T
  '#81c784', // S
  '#e57373', // Z
  '#7986cb', // J
  '#ffb74d', // L
  '#7a0000', // Square bomb
  '#003355', // Line bomb
];

const PIECES = [
  null,
  [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], // I
  [[2,2],[2,2]],                               // O
  [[0,3,0],[3,3,3],[0,0,0]],                  // T
  [[0,4,4],[4,4,0],[0,0,0]],                  // S
  [[5,5,0],[0,5,5],[0,0,0]],                  // Z
  [[6,0,0],[6,6,6],[0,0,0]],                  // J
  [[0,0,7],[7,7,7],[0,0,0]],                  // L
  [[8,8],[8,8]],                               // Square bomb
  [[9,9,9,9]],                                 // Line bomb
];

const LINE_SCORES = [0, 100, 300, 500, 800];

const canvas      = document.getElementById('board');
const ctx         = canvas.getContext('2d');
const nextCanvas  = document.getElementById('next-canvas');
const nextCtx     = nextCanvas.getContext('2d');
const scoreEl     = document.getElementById('score');
const linesEl     = document.getElementById('lines');
const levelEl     = document.getElementById('level');
const bombTimerEl = document.getElementById('bomb-timer');
const overlay     = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayScore = document.getElementById('overlay-score');
const restartBtn  = document.getElementById('restart-btn');

let board, current, next, score, lines, level, paused, gameOver;
let lastTime, dropAccum, dropInterval, animId;
let bombTimer, forcedNextType, explosionFlash;

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function isBomb(type) {
  return type === BOMB_SQUARE || type === BOMB_LINE;
}

function randomPiece() {
  let type;
  if (forcedNextType) {
    type = forcedNextType;
    forcedNextType = null;
  } else {
    type = Math.floor(Math.random() * 7) + 1;
  }
  const shape = PIECES[type].map(row => [...row]);
  return { type, shape, x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 };
}

function collide(shape, ox, oy) {
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const nx = ox + c, ny = oy + r;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

function rotateCW(shape) {
  const rows = shape.length, cols = shape[0].length;
  const result = Array.from({ length: cols }, () => new Array(rows).fill(0));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      result[c][rows - 1 - r] = shape[r][c];
  return result;
}

function tryRotate() {
  if (isBomb(current.type)) return;
  const rotated = rotateCW(current.shape);
  const kicks = [0, -1, 1, -2, 2];
  for (const kick of kicks) {
    if (!collide(rotated, current.x + kick, current.y)) {
      current.shape = rotated;
      current.x += kick;
      return;
    }
  }
}

function merge() {
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        board[current.y + r][current.x + c] = current.shape[r][c];
}

function compactColumn(col) {
  const vals = [];
  for (let r = 0; r < ROWS; r++)
    if (board[r][col]) vals.push(board[r][col]);
  for (let r = 0; r < ROWS; r++) board[r][col] = 0;
  const off = ROWS - vals.length;
  for (let i = 0; i < vals.length; i++) board[off + i][col] = vals[i];
}

function explodeBomb(bx, by, type) {
  if (type === BOMB_SQUARE) {
    const w = PIECES[type][0].length;
    const cols = [];
    for (let c = bx; c < bx + w; c++) {
      if (c < 0 || c >= COLS) continue;
      cols.push(c);
      for (let r = by; r < ROWS; r++) board[r][c] = 0;
      compactColumn(c);
    }
    explosionFlash = { type: BOMB_SQUARE, cols, timer: 450 };
  } else {
    // Line bomb: clear entire row
    if (by >= 0 && by < ROWS) {
      board.splice(by, 1);
      board.unshift(new Array(COLS).fill(0));
    }
    explosionFlash = { type: BOMB_LINE, row: by, timer: 450 };
  }
}

function clearLines() {
  let cleared = 0;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every(v => v !== 0)) {
      board.splice(r, 1);
      board.unshift(new Array(COLS).fill(0));
      cleared++;
      r++;
    }
  }
  if (cleared) {
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level;
    level = Math.floor(lines / 10) + 1;
    dropInterval = Math.max(100, 1000 - (level - 1) * 90);
    updateHUD();
  }
}

function ghostY() {
  let gy = current.y;
  while (!collide(current.shape, current.x, gy + 1)) gy++;
  return gy;
}

function hardDrop() {
  const gy = ghostY();
  score += (gy - current.y) * 2;
  current.y = gy;
  lockPiece();
}

function softDrop() {
  if (!collide(current.shape, current.x, current.y + 1)) {
    current.y++;
    score += 1;
    updateHUD();
  } else {
    lockPiece();
  }
}

function lockPiece() {
  const bombType = isBomb(current.type) ? current.type : null;
  const bx = current.x, by = current.y;
  merge();
  if (bombType !== null) explodeBomb(bx, by, bombType);
  clearLines();
  spawn();
}

function spawn() {
  current = next;
  next = randomPiece();
  if (collide(current.shape, current.x, current.y)) endGame();
  drawNext();
}

function updateHUD() {
  scoreEl.textContent = score.toLocaleString();
  linesEl.textContent = lines;
  levelEl.textContent = level;
}

function updateBombHUD() {
  if (isBomb(next.type)) {
    bombTimerEl.textContent = next.type === BOMB_SQUARE ? '▼ CUAD' : '◄► LINE';
    bombTimerEl.className = 'value bomb-active';
  } else if (forcedNextType) {
    bombTimerEl.textContent = forcedNextType === BOMB_SQUARE ? '▼ CUAD' : '◄► LINE';
    bombTimerEl.className = 'value bomb-active';
  } else {
    const remaining = Math.ceil((BOMB_INTERVAL - bombTimer) / 1000);
    bombTimerEl.textContent = remaining + 's';
    bombTimerEl.className = 'value';
  }
}

function drawBombBlock(context, x, y, colorIndex, size) {
  const isSquare = colorIndex === BOMB_SQUARE;
  const glow = isSquare ? '#ff5533' : '#00ddff';
  const p = 0.5 + 0.5 * Math.sin(Date.now() / 180);

  context.globalAlpha = 1;
  context.fillStyle = COLORS[colorIndex];
  context.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);

  context.globalAlpha = p;
  context.strokeStyle = glow;
  context.lineWidth = 2;
  context.strokeRect(x * size + 2, y * size + 2, size - 4, size - 4);
  context.globalAlpha = 1;

  const cx = (x + 0.5) * size;
  const cy = (y + 0.5) * size;
  const m  = size * 0.22;
  context.strokeStyle = glow;
  context.lineWidth = 1.5;
  context.beginPath();
  if (isSquare) {
    // downward arrow — clears below
    context.moveTo(cx, cy - m);
    context.lineTo(cx, cy + m);
    context.moveTo(cx - m * 0.6, cy + m * 0.3);
    context.lineTo(cx, cy + m);
    context.lineTo(cx + m * 0.6, cy + m * 0.3);
  } else {
    // bidirectional arrow — clears the row
    context.moveTo(cx - m, cy);
    context.lineTo(cx + m, cy);
    context.moveTo(cx - m * 0.5, cy - m * 0.5);
    context.lineTo(cx - m, cy);
    context.lineTo(cx - m * 0.5, cy + m * 0.5);
    context.moveTo(cx + m * 0.5, cy - m * 0.5);
    context.lineTo(cx + m, cy);
    context.lineTo(cx + m * 0.5, cy + m * 0.5);
  }
  context.stroke();
}

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  if (isBomb(colorIndex)) {
    drawBombBlock(context, x, y, colorIndex, size);
    return;
  }
  const color = COLORS[colorIndex];
  context.globalAlpha = alpha ?? 1;
  context.fillStyle = color;
  context.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);
  context.fillStyle = 'rgba(255,255,255,0.12)';
  context.fillRect(x * size + 1, y * size + 1, size - 2, 4);
  context.globalAlpha = 1;
}

function drawGrid() {
  ctx.strokeStyle = '#22222e';
  ctx.lineWidth = 0.5;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath(); ctx.moveTo(c * BLOCK, 0); ctx.lineTo(c * BLOCK, ROWS * BLOCK); ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath(); ctx.moveTo(0, r * BLOCK); ctx.lineTo(COLS * BLOCK, r * BLOCK); ctx.stroke();
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawGrid();

  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      drawBlock(ctx, c, r, board[r][c], BLOCK);

  if (!isBomb(current.type)) {
    const gy = ghostY();
    for (let r = 0; r < current.shape.length; r++)
      for (let c = 0; c < current.shape[r].length; c++)
        if (current.shape[r][c])
          drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, 0.2);
  }

  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      drawBlock(ctx, current.x + c, current.y + r, current.shape[r][c], BLOCK);

  if (explosionFlash && explosionFlash.timer > 0) {
    const alpha = (explosionFlash.timer / 450) * 0.55;
    ctx.globalAlpha = alpha;
    if (explosionFlash.type === BOMB_SQUARE) {
      ctx.fillStyle = '#ff5533';
      for (const col of explosionFlash.cols)
        ctx.fillRect(col * BLOCK, 0, BLOCK, ROWS * BLOCK);
    } else {
      ctx.fillStyle = '#00ddff';
      ctx.fillRect(0, explosionFlash.row * BLOCK, COLS * BLOCK, BLOCK * 2);
    }
    ctx.globalAlpha = 1;
  }
}

function drawNext() {
  const NB = 30;
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
  const shape = next.shape;
  const offX = Math.floor((4 - shape[0].length) / 2);
  const offY = Math.floor((4 - shape.length) / 2);
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++)
      drawBlock(nextCtx, offX + c, offY + r, shape[r][c], NB);
}

function endGame() {
  gameOver = true;
  cancelAnimationFrame(animId);
  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent = `Puntuación: ${score.toLocaleString()}`;
  overlay.classList.remove('hidden');
}

function togglePause() {
  if (gameOver) return;
  paused = !paused;
  if (!paused) {
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    overlayTitle.textContent = 'PAUSA';
    overlayScore.textContent = '';
    overlay.classList.remove('hidden');
  }
}

function loop(ts) {
  const dt = ts - lastTime;
  lastTime = ts;

  bombTimer += dt;
  if (bombTimer >= BOMB_INTERVAL) {
    bombTimer = 0;
    if (!forcedNextType && !isBomb(next.type))
      forcedNextType = Math.random() < 0.5 ? BOMB_SQUARE : BOMB_LINE;
  }
  updateBombHUD();

  if (explosionFlash) explosionFlash.timer -= dt;

  dropAccum += dt;
  if (dropAccum >= dropInterval) {
    dropAccum = 0;
    if (!collide(current.shape, current.x, current.y + 1)) {
      current.y++;
    } else {
      lockPiece();
    }
  }
  draw();
  animId = requestAnimationFrame(loop);
}

function init() {
  board        = createBoard();
  score        = 0;
  lines        = 0;
  level        = 1;
  paused       = false;
  gameOver     = false;
  dropInterval = 1000;
  dropAccum    = 0;
  bombTimer    = 0;
  forcedNextType  = null;
  explosionFlash  = null;
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  if (e.code === 'KeyP') { togglePause(); return; }
  if (paused || gameOver) return;
  switch (e.code) {
    case 'ArrowLeft':
      if (!collide(current.shape, current.x - 1, current.y)) current.x--;
      break;
    case 'ArrowRight':
      if (!collide(current.shape, current.x + 1, current.y)) current.x++;
      break;
    case 'ArrowDown':
      softDrop();
      break;
    case 'ArrowUp':
    case 'KeyX':
      tryRotate();
      break;
    case 'Space':
      e.preventDefault();
      hardDrop();
      break;
  }
  updateHUD();
});

restartBtn.addEventListener('click', init);

init();
