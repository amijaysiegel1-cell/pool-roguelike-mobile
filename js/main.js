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
  const wrap = document.getElementById('wrap');
  const cw = wrap.clientWidth || window.innerWidth, ch = wrap.clientHeight || window.innerHeight;
  // Each scene asks for a number of rows; the width follows the screen shape so the canvas fills it.
  const res = { chunky: 186, normal: 206, sharp: 236 }[game.settings.res] || 206;
  const want = game.scene?.res === 'match' ? res : 240;
  const aspect = Math.min(2.5, cw / Math.max(1, ch));
  let W, H;
  if (aspect >= 1.6) { H = want; W = Math.round(want * aspect); }
  else { W = Math.round(want * 1.6); H = Math.min(Math.round(want * 1.25), Math.round(W / Math.max(1.28, aspect))); } // squarer screens get extra rows
  canvas.width = W; canvas.height = H;
  const scale = Math.min(cw / W, ch / H);
  canvas.style.width = Math.round(W * scale) + 'px';
  canvas.style.height = Math.round(H * scale) + 'px';
  game.W = W; game.H = H;
  ctx.imageSmoothingEnabled = false;
  document.body.classList.toggle('portrait', ch > cw * 1.1);
}
game.resize = resize;
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 200));
window.visualViewport?.addEventListener('resize', resize);
document.addEventListener('fullscreenchange', () => setTimeout(resize, 50));
document.addEventListener('webkitfullscreenchange', () => setTimeout(resize, 50));

// ---- full screen: real fullscreen + landscape lock where the browser allows it
const docEl = document.documentElement;
game.canFullscreen = !!(docEl.requestFullscreen || docEl.webkitRequestFullscreen) && (document.fullscreenEnabled ?? document.webkitFullscreenEnabled) !== false;
game.isFullscreen = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
game.standalone = !!(window.matchMedia?.('(display-mode: standalone)').matches || window.matchMedia?.('(display-mode: fullscreen)').matches || navigator.standalone);
game.toggleFullscreen = () => {
  try {
    if (game.isFullscreen()) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
    const req = docEl.requestFullscreen || docEl.webkitRequestFullscreen;
    const lock = () => { try { screen.orientation?.lock?.('landscape')?.catch?.(() => {}); } catch (e) { /* not allowed here */ } };
    const r = req.call(docEl, { navigationUI: 'hide' });
    if (r && r.then) r.then(lock, () => { game.fsFailed = true; }); else lock();
  } catch (e) { game.fsFailed = true; }
};

function toLocal(e) {
  const r = canvas.getBoundingClientRect();
  return { x: ((e.clientX - r.left) * game.W) / r.width, y: ((e.clientY - r.top) * game.H) / r.height };
}
canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  initAudio();
  // first touch: go full screen on phones (once; the buttons on the title and pause screens toggle it after that)
  if (!game.fsTried && e.pointerType === 'touch' && game.settings.autoFS !== false && game.canFullscreen && !game.isFullscreen() && !game.standalone) { game.fsTried = true; game.toggleFullscreen(); }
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
