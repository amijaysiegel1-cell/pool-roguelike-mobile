import { initAudio, setSound } from './audio.js';
import { loadSettings, saveSettings } from './season.js';
import { TitleScene } from './scenes.js';
import { drawText } from './font.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const game = {
  W: 384, H: 216, scene: null, franchise: null, time: 0,
  input: { down: false, x: 0, y: 0, pressX: -1, pressY: -1, tap: null, id: null },
  keys: new Set(),
  settings: loadSettings(),
  setScene(s) { this.scene = s; this.input.tap = null; },
  toggleSound() { this.settings.sound = !this.settings.sound; setSound(this.settings.sound); saveSettings(this.settings); },
};
window.__game = game;
setSound(game.settings.sound);

function resize() {
  const dpr = window.devicePixelRatio || 1;
  const cw = window.innerWidth, ch = window.innerHeight;
  const dw = Math.round(cw * dpr), dh = Math.round(ch * dpr);
  // Prefer a whole-number pixel scale with ~216-290 rows; otherwise use a fractional scale of 240 rows.
  let s = Math.floor(dh / 216);
  if (s < 1 || dh / s > 290) s = dh / 240;
  let W = Math.floor(dw / s), H = Math.floor(dh / s);
  if (W < 384) { // portrait or narrow: fit the width instead and letterbox
    s = dw / 384;
    W = 384; H = 216;
  }
  W = Math.min(W, 620); H = Math.min(H, 290);
  canvas.width = W; canvas.height = H;
  canvas.style.width = (W * s) / dpr + 'px';
  canvas.style.height = (H * s) / dpr + 'px';
  game.W = W; game.H = H;
  ctx.imageSmoothingEnabled = false;
  document.body.classList.toggle('portrait', ch > cw * 1.1);
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 200));
resize();

function toLocal(e) {
  const r = canvas.getBoundingClientRect();
  return { x: ((e.clientX - r.left) * game.W) / r.width, y: ((e.clientY - r.top) * game.H) / r.height };
}
canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  initAudio();
  if (game.input.down) return; // single-finger game
  try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
  const p = toLocal(e);
  Object.assign(game.input, { down: true, x: p.x, y: p.y, pressX: p.x, pressY: p.y, id: e.pointerId, t: performance.now() });
  game.scene?.pointerDown?.(p.x, p.y);
});
canvas.addEventListener('pointermove', (e) => {
  if (!game.input.down || e.pointerId !== game.input.id) return;
  const p = toLocal(e);
  game.input.x = p.x; game.input.y = p.y;
  game.scene?.pointerMove?.(p.x, p.y);
});
const up = (e) => {
  if (!game.input.down || e.pointerId !== game.input.id) return;
  const p = toLocal(e);
  game.input.down = false; game.input.x = p.x; game.input.y = p.y;
  if (Math.hypot(p.x - game.input.pressX, p.y - game.input.pressY) < 10) game.input.tap = { x: p.x, y: p.y };
  game.scene?.pointerUp?.(p.x, p.y);
};
canvas.addEventListener('pointerup', up);
canvas.addEventListener('pointercancel', up);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('keydown', (e) => { game.keys.add(e.key); game.scene?.keyDown?.(e.key); });
window.addEventListener('keyup', (e) => game.keys.delete(e.key));
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.scene && 'paused' in game.scene && game.scene.state !== 'over') game.scene.paused = true;
});

game.setScene(new TitleScene(game));

let last = performance.now();
let crashed = null;
function frame(now) {
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
  last = now;
  game.time += dt;
  try {
    if (!crashed) {
      game.scene.update(dt);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      game.scene.draw(ctx);
    }
  } catch (err) {
    crashed = err;
    console.error(err);
    ctx.fillStyle = '#300'; ctx.fillRect(0, 0, game.W, 40);
    drawText(ctx, 'ERROR: ' + String(err.message).slice(0, 60), 4, 4, '#fff');
  }
  game.input.tap = null;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
