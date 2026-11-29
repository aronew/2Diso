import { Game } from './game/game.js';
import { GameUI } from './ui/ui.js';
import { audio } from './core/audio.js';
// Boot + fixed-step loop (60Hz simulation, render every frame).
const game = new Game(document.getElementById('game'));
const ui = new GameUI(document.getElementById('ui'), game); game.ui = ui;
window.__game = game; // debug / automated test hook
addEventListener('pointerdown', () => audio.init(), { once: false });
addEventListener('keydown', () => audio.init());
// title scene: render the hub as a living backdrop
import('./game/level.js').then(({ buildHubLevel }) => { const lv = buildHubLevel(game, game.save); game.setLevel(lv); game.player.setPos(32, 34); game.snapCamera(); game.iso.target.set(32, 0, 22); });
let last = performance.now(), acc = 0; const STEP = 1 / 60;
function frame(now) {
  let dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (game.fixedStep) dt = game.fixedStep; // deterministic capture mode
  acc += dt; let n = 0; while (acc >= STEP && n < 5) { game.update(STEP); acc -= STEP; n++; }
  if (game.mode === 'title' && game.level) { game.iso.target.x = 32 + Math.sin(now / 9000) * 6; game.iso.update(); game.lights.update(game.iso.target, now / 1000); game.time = now / 1000; game.fx.update(1 / 60, audio); }
  game.render(); ui.draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
