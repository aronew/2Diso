// Exact-frame motion capture: node tools/stepseq.mjs prefix "scene=..." "<setup js>" <count> <stepsPerShot> <subjectExpr>
// Optional env LOG=<js expr> is logged per shot. Disables the real-time loop (game.manualStep) and advances exactly <stepsPerShot> x 1/60 s between screenshots.
import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)('playwright');
const [prefix, qs, setup, count = '12', steps = '5', subj = 'window.__game.player.pos'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto('http://localhost:5199/?' + qs); await page.waitForTimeout(3000);
await page.evaluate(() => { const g = window.__game; g.manualStep = true; g.ui.banners = []; });
await page.evaluate(setup);
for (let i = 0; i < +count; i++) {
  const c = await page.evaluate(`(()=>{ const g=window.__game; for (let k=0;k<${+steps};k++) g.update(1/60); g.render(); window.__ui.draw(); const v=(${subj}).clone(); v.y+=0.8; const s=g.iso.toScreen(v); return [Math.round(s.x*2), Math.round(s.y*2), g.time.toFixed(3), g.enemies[0]?.state||'-', ${process.env.LOG||'0'}]; })()`);
  await page.screenshot({ path: `${prefix}_${String(i).padStart(2, '0')}.png`, clip: { x: Math.max(0, Math.min(1280 - 240, c[0] - 120)), y: Math.max(0, Math.min(720 - 240, c[1] - 120)), width: 240, height: 240 } });
  console.log(i, 't=' + c[2], c[3], c[4]);
}
await browser.close();
