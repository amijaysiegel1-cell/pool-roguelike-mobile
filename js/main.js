import { initAudio, setVolumes } from './audio.js';
import { loadSettings, saveSettings, loadCustom } from './data.js';
import { TitleScene } from './scenes.js';
import { drawText } from './font.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const game = {
  W: 400, H: 230, scene: null, time: 0, fps: 60,
  input: { down: false, x: 0, y: 0, pressX: -1, pressY: -1, tap: null, id: null },
  keys: new Set(),
  settings: loadSettings(),
  custom: loadCustom(),
  setScene(s) { this.scene = s; this.input.tap = null; this.input.down = false; resize(); },
  saveSettings() { saveSettings(this.settings); setVolumes(this.settings); },
  toggleSound() { this.settings.sound = !this.settings.sound; this.saveSettings(); },
  // Text entry through a DOM overlay (window.prompt is blocked in sandboxed frames).
  ask(label, value, opts = {}) {
    return new Promise((resolve) => {
      const box = document.getElementById('ask'), inp = document.getElementById('askInput'), area = document.getElementById('askArea');
      const multi = !!opts.multiline;
      document.getElementById('askLabel').textContent = label;
      inp.style.display = multi ? 'none' : 'block'; area.style.display = multi ? 'block' : 'none';
      const el = multi ? area : inp;
      el.value = value || ''; el.maxLength = opts.max || (multi ? 2000000 : 18);
      const cp = document.getElementById('askCopy');
      cp.style.display = opts.copy ? '' : 'none'; cp.textContent = 'COPY';
      cp.onclick = () => {
        const fail = () => { el.focus(); el.select(); cp.textContent = 'SELECTED'; };
        try { navigator.clipboard.writeText(el.value).then(() => { cp.textContent = 'COPIED'; }, fail); } catch (e) { fail(); }
      };
      box.classList.add('on');
      setTimeout(() => { el.focus(); if (multi) el.select(); }, 30);
      const done = (v) => {
        box.classList.remove('on');
        document.getElementById('askOk').onclick = document.getElementById('askNo').onclick = cp.onclick = null;
        inp.onkeydown = null;
        resolve(v);
      };
      document.getElementById('askOk').onclick = () => done(multi ? el.value : el.value.toUpperCase().replace(/[^A-Z0-9 .'\-!&]/g, '').trim());
      document.getElementById('askNo').onclick = () => done(null);
      inp.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') document.getElementById('askOk').onclick(); if (e.key === 'Escape') done(null); };
    });
  },
};
window.__game = game;
setVolumes(game.settings);

function resize() {
  const dpr = window.devicePixelRatio || 1;
  const cw = window.innerWidth, ch = window.innerHeight;
  const dw = Math.round(cw * dpr), dh = Math.round(ch * dpr);
  // Each scene asks for a number of rows; the width follows the screen shape.
  const res = { chunky: 186, normal: 206, sharp: 236 }[game.settings.res] || 206;
  const want = game.scene?.res === 'match' ? res : 240;
  let s = dh / want;
  let W = Math.floor(dw / s), H = want;
  if (W < want * 1.6) { W = Math.round(want * 1.78); s = dw / W; H = Math.min(want, Math.floor(dh / s)); if (H < want * 0.9) H = want; }
  W = Math.min(W, Math.round(want * 2.4));
  canvas.width = W; canvas.height = H;
  const scale = Math.min(cw / W, ch / H);
  canvas.style.width = W * scale + 'px';
  canvas.style.height = H * scale + 'px';
  game.W = W; game.H = H;
  ctx.imageSmoothingEnabled = false;
  document.body.classList.toggle('portrait', ch > cw * 1.1);
}
game.resize = resize;
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 200));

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
canvas.addEventListener('wheel', (e) => { const p = toLocal(e); game.scene?.wheel?.(e.deltaY, p.x, p.y); e.preventDefault(); }, { passive: false });
window.addEventListener('keydown', (e) => {
  if (document.getElementById('ask').classList.contains('on')) return;
  if (e.key === ' ' || e.key.startsWith('Arrow') || e.key === 'Tab') e.preventDefault();
  game.keys.add(e.key); game.scene?.keyDown?.(e.key);
});
window.addEventListener('keyup', (e) => game.keys.delete(e.key));
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.scene?.match && game.scene.match.state !== 'over') game.scene.match.paused = true;
});

game.setScene(new TitleScene(game));

let last = performance.now();
let crashed = null;
let fpsT = 0, fpsN = 0;
function frame(now) {
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
  last = now;
  game.time += dt;
  fpsT += dt; fpsN++;
  if (fpsT > 0.5) { game.fps = Math.round(fpsN / fpsT); fpsT = 0; fpsN = 0; }
  try {
    if (!crashed) {
      game.scene.update(dt);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      game.scene.draw(ctx);
      if (game.settings.fps) drawText(ctx, game.fps + ' FPS', 2, game.H - 9, '#7f7', 1, 'left', '#000');
    }
  } catch (err) {
    crashed = err;
    console.error(err);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#300'; ctx.fillRect(0, 0, game.W, 40);
    drawText(ctx, 'ERROR: ' + String(err.message).slice(0, 60), 4, 4, '#fff');
    drawText(ctx, 'TAP TO RETURN TO THE TITLE SCREEN', 4, 16, '#fd0');
    canvas.addEventListener('pointerdown', () => { crashed = null; game.setScene(new TitleScene(game)); }, { once: true });
  }
  game.input.tap = null;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
