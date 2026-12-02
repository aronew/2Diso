import { Game } from './game/game.js';
import { GameUI } from './ui/ui.js';
import { audio } from './core/audio.js';
// Boot + fixed-step loop (60Hz simulation, render every frame).
const game = new Game(document.getElementById('game'));
const ui = new GameUI(document.getElementById('ui'), game); game.ui = ui; window.__ui = ui;
window.__game = game; /* debug / automated test hook */
addEventListener('pointerdown', () => audio.init(), { once: false });
addEventListener('keydown', () => audio.init());
// title scene: render the hub as a living backdrop
const Q = new URLSearchParams(location.search);
import('./game/level.js').then(({ buildHubLevel }) => {
  const lv = buildHubLevel(game, game.save); game.setLevel(lv); game.player.setPos(32, 34); game.snapCamera(); game.iso.target.set(32, 0, 22);
  const sc = Q.get('scene'); if (!sc) return;
  ui.menu = null; game.save.flags.tutorial = true; game.save.flags.introSeen = true;
  const [kind, a, b] = sc.split(':');
  if (kind === 'hub') game.enterHub();
  else if (kind === 'lab') { game.enterHub(); game.enterLab(); ui.banners = []; for (const t of (a || 'scrapper,drone,warden,wisp').split(',')) game.spawnEnemy(t, 11 + Math.random() * 8, 6 + Math.random() * 4); }
  else if (kind === 'run' || kind === 'boss') { game.startRun(a || 'kharon', +(b || 4242)); ui.banners = []; ui.dropIn = 0; const r = kind === 'boss' ? game.run.d.rooms.find((r) => r.type === 'boss') : game.run.d.rooms[+(Q.get('room') || 1)]; game.player.setPos(r.cx, r.cz + (kind === 'boss' ? 6 : 3)); game.snapCamera(); }
});
let last = performance.now(), acc = 0; const STEP = 1 / 60;
function frame(now) {
  let dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (game.fixedStep) dt = game.fixedStep; // deterministic capture mode
  if (!game.manualStep) { acc += dt; let n = 0; while (acc >= STEP && n < 5) { game.update(STEP); acc -= STEP; n++; } } // manualStep: capture tools drive update() themselves
  if (game.mode === 'title' && game.level) { game.iso.target.x = 32 + Math.sin(now / 9000) * 6; game.iso.update(); game.lights.update(game.iso.target, now / 1000); game.time = now / 1000; game.fx.update(1 / 60, audio); }
  game.render(); ui.draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
