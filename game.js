'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

const SKINS = {
  retro: {
    id: 'retro',
    colors: [null, '#4dd0e1', '#ffd54f', '#ba68c8', '#81c784', '#e57373', '#7986cb', '#ffb74d'],
    boardBg: '#1a1a25',
    gridColor: '#22222e',
    drawBlock(context, x, y, color, size, alpha) {
      context.globalAlpha = alpha ?? 1;
      context.fillStyle = color;
      context.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);
      context.fillStyle = 'rgba(255,255,255,0.12)';
      context.fillRect(x * size + 1, y * size + 1, size - 2, 4);
      context.globalAlpha = 1;
    },
  },
  neon: {
    id: 'neon',
    colors: [null, '#00fff5', '#ffe600', '#ff00ff', '#00ff88', '#ff0055', '#4488ff', '#ff8800'],
    boardBg: '#000000',
    gridColor: '#0a0a0a',
    drawBlock(context, x, y, color, size, alpha) {
      context.globalAlpha = alpha ?? 1;
      const px = x * size + 1, py = y * size + 1, w = size - 2, h = size - 2;
      context.fillStyle = color + '33';
      context.fillRect(px, py, w, h);
      context.shadowBlur = 12;
      context.shadowColor = color;
      context.strokeStyle = color;
      context.lineWidth = 1.5;
      context.strokeRect(px + 1.5, py + 1.5, w - 3, h - 3);
      context.shadowBlur = 0;
      context.globalAlpha = 1;
    },
  },
  pastel: {
    id: 'pastel',
    colors: [null, '#89d4cf', '#f9d5a7', '#c3aed6', '#b5ead7', '#ffb7b2', '#a2bfff', '#ffc8a2'],
    boardBg: '#f0eff8',
    gridColor: '#dddaf0',
    drawBlock(context, x, y, color, size, alpha) {
      context.globalAlpha = alpha ?? 1;
      const px = x * size + 2, py = y * size + 2, w = size - 4, h = size - 4;
      context.fillStyle = color;
      context.beginPath();
      context.roundRect(px, py, w, h, 5);
      context.fill();
      context.fillStyle = 'rgba(255,255,255,0.4)';
      context.beginPath();
      context.roundRect(px, py, w, Math.floor(h / 2), [5, 5, 0, 0]);
      context.fill();
      context.globalAlpha = 1;
    },
  },
  pixel: {
    id: 'pixel',
    colors: [null, '#4dd0e1', '#ffd54f', '#ba68c8', '#81c784', '#e57373', '#7986cb', '#ffb74d'],
    boardBg: '#0d0d1a',
    gridColor: '#1a1a28',
    drawBlock(context, x, y, color, size, alpha) {
      context.globalAlpha = alpha ?? 1;
      const px = x * size, py = y * size;
      context.fillStyle = color;
      context.fillRect(px + 1, py + 1, size - 2, size - 2);
      context.fillStyle = 'rgba(255,255,255,0.5)';
      context.fillRect(px + 1, py + 1, size - 2, 2);
      context.fillRect(px + 1, py + 1, 2, size - 2);
      context.fillStyle = 'rgba(0,0,0,0.5)';
      context.fillRect(px + 1, py + size - 3, size - 2, 2);
      context.fillRect(px + size - 3, py + 1, 2, size - 2);
      context.fillStyle = 'rgba(0,0,0,0.12)';
      for (let dy = 5; dy < size - 2; dy += 6)
        for (let dx = 5; dx < size - 2; dx += 6)
          context.fillRect(px + dx, py + dy, 2, 2);
      context.globalAlpha = 1;
    },
  },
};

const PIECES = [
  null,
  [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]],
  [[2,2],[2,2]],
  [[0,3,0],[3,3,3],[0,0,0]],
  [[0,4,4],[4,4,0],[0,0,0]],
  [[5,5,0],[0,5,5],[0,0,0]],
  [[6,0,0],[6,6,6],[0,0,0]],
  [[0,0,7],[7,7,7],[0,0,0]],
];

const LINE_SCORES = [0, 100, 300, 500, 800];

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');
const scoreEl = document.getElementById('score');
const linesEl = document.getElementById('lines');
const levelEl = document.getElementById('level');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayScore = document.getElementById('overlay-score');
const restartBtn = document.getElementById('restart-btn');

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;

let activeSkin = SKINS[localStorage.getItem('tetris-skin')] ?? SKINS.retro;
document.body.dataset.skin = activeSkin.id;
document.querySelectorAll('.skin-btn').forEach(btn => {
  btn.classList.toggle('active', btn.dataset.skin === activeSkin.id);
});

function applySkin(skinId) {
  activeSkin = SKINS[skinId] ?? SKINS.retro;
  localStorage.setItem('tetris-skin', activeSkin.id);
  document.body.dataset.skin = activeSkin.id;
  document.querySelectorAll('.skin-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.skin === activeSkin.id);
  });
  if (next) drawNext();
}

document.getElementById('skin-selector').addEventListener('click', e => {
  const btn = e.target.closest('.skin-btn');
  if (btn) applySkin(btn.dataset.skin);
});

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function randomPiece() {
  const type = Math.floor(Math.random() * 7) + 1;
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
  const rotated = rotateCW(current.shape);
  for (const kick of [0, -1, 1, -2, 2]) {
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
  merge();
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

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  activeSkin.drawBlock(context, x, y, activeSkin.colors[colorIndex], size, alpha);
}

function drawGrid() {
  ctx.shadowBlur = 0;
  ctx.strokeStyle = activeSkin.gridColor;
  ctx.lineWidth = 0.5;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath(); ctx.moveTo(c * BLOCK, 0); ctx.lineTo(c * BLOCK, ROWS * BLOCK); ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath(); ctx.moveTo(0, r * BLOCK); ctx.lineTo(COLS * BLOCK, r * BLOCK); ctx.stroke();
  }
}

function draw() {
  ctx.fillStyle = activeSkin.boardBg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  drawGrid();

  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      drawBlock(ctx, c, r, board[r][c], BLOCK);

  const gy = ghostY();
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, 0.2);

  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      drawBlock(ctx, current.x + c, current.y + r, current.shape[r][c], BLOCK);
}

function drawNext() {
  const NB = 30;
  nextCtx.fillStyle = activeSkin.boardBg;
  nextCtx.fillRect(0, 0, nextCanvas.width, nextCanvas.height);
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
  dropAccum += dt;
  if (dropAccum >= dropInterval) {
    dropAccum = 0;
    if (!collide(current.shape, current.x, current.y + 1)) current.y++;
    else lockPiece();
  }
  draw();
  animId = requestAnimationFrame(loop);
}

function init() {
  board = createBoard();
  score = 0; lines = 0; level = 1;
  paused = false; gameOver = false;
  dropInterval = 1000; dropAccum = 0;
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
    case 'ArrowDown':  softDrop(); break;
    case 'ArrowUp':
    case 'KeyX':       tryRotate(); break;
    case 'Space':      e.preventDefault(); hardDrop(); break;
  }
  updateHUD();
});

restartBtn.addEventListener('click', init);

init();
