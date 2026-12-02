// Motion capture: node tools/seq.mjs out_prefix "scene=..." "<setup js>" <count> <subjectExpr>
// Puts the game in fixed-step mode (1 rendered frame = 1/60 s), runs the setup JS, then takes <count>
// sequential screenshots cropped around the subject (a JS expression returning a THREE.Vector3).
import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)('playwright');
const [prefix, qs, setup, count = '12', subj = 'window.__game.player.pos'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto('http://localhost:5199/?' + qs); await page.waitForTimeout(3000);
await page.evaluate(() => { const g = window.__game; g.fixedStep = 1 / 60; g.ui.banners = []; });
await page.evaluate(setup);
for (let i = 0; i < +count; i++) {
  const c = await page.evaluate(`(()=>{ const g=window.__game; const v=(${subj}).clone(); v.y+=0.8; const s=g.iso.toScreen(v); return [Math.round(s.x*2), Math.round(s.y*2), g.time.toFixed(3)]; })()`);
  await page.screenshot({ path: `${prefix}_${String(i).padStart(2, '0')}.png`, clip: { x: Math.max(0, Math.min(1280 - 240, c[0] - 120)), y: Math.max(0, Math.min(720 - 240, c[1] - 140)), width: 240, height: 240 } });
  console.log(i, 't=' + c[2]);
}
await browser.close();
