// Automated runtime check + screenshot capture. Usage: node tools/capture.mjs <outdir> [scenario...]
import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)('playwright');
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const out = process.argv[2] || 'shots'; fs.mkdirSync(out, { recursive: true });
const want = process.argv.slice(3);
const srv = spawn('npx', ['vite', '--port', '5199', '--strictPort'], { stdio: 'pipe' });
await new Promise((r) => { srv.stdout.on('data', (d) => { if (String(d).includes('Local')) r(); }); setTimeout(r, 6000); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const errors = []; page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message + '\n' + e.stack)); page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ' ' + m.text()); });
await page.goto('http://localhost:5199/'); await page.waitForTimeout(2500);
const G = (fn, arg) => page.evaluate(fn, arg);
const step = async (sec) => { await page.waitForTimeout(sec * 1000); };
const shot = async (name) => { const t0 = Date.now(); await page.screenshot({ path: `${out}/${name}.png` }); console.log('shot', name, Date.now() - t0, 'ms'); };
const scen = {
  async title() { await step(1); await shot('01_title'); },
  async hub() { await G(() => { const g = window.__game; g.ui.menu = null; g.save.flags.tutorial = true; g.enterHub(); }); await step(1.5); await shot('02_hub');
    await G(() => { const g = window.__game; g.player.setPos(32, 8); g.snapCamera(); }); await step(1); await shot('03_hub_bridge'); },
  async lab() { await G(() => { const g = window.__game; g.ui.menu = null; g.enterHub(); g.enterLab(); g.ui.banners = []; for (const [t, x, z] of [['scrapper', 12, 8], ['drone', 18, 7], ['warden', 15, 6], ['wisp', 20, 9]]) g.spawnEnemy(t, x, z); g.player.setPos(15, 16); g.snapCamera(); });
    await step(1.5); await page.mouse.move(640, 250); await page.mouse.down(); await step(0.6); await shot('04_lab_combat'); await page.mouse.up(); await step(0.8); await shot('05_lab_combat2'); },
  async run() { await G(() => { const g = window.__game; g.ui.menu = null; g.startRun('kharon', 4242); g.ui.banners = []; g.ui.dropIn = 0; }); await step(2); await shot('06_run_start');
    // walk into first combat room
    await G(() => { const g = window.__game; const r = g.run.d.rooms[1]; g.player.setPos(r.cx, r.cz + 3); g.snapCamera(); }); await step(2.2); await page.mouse.move(640, 300); await page.mouse.down(); await step(1.0); await shot('07_run_combat'); await page.mouse.up();
    await G(() => { const g = window.__game; for (const e of g.enemies) if (!e.boss) g.damage(e, { amount: 9999, x: e.pos.x, z: e.pos.z }); }); await step(2); await shot('08_run_clear'); },
  async thessa() { await G(() => { const g = window.__game; g.ui.menu = null; g.startRun('thessa', 777); g.ui.banners = []; g.ui.dropIn = 0; const r = g.run.d.rooms[1]; g.player.setPos(r.cx, r.cz + 3); g.snapCamera(); }); await step(3); await shot('09_thessa'); },
  async marrow() { await G(() => { const g = window.__game; g.ui.menu = null; g.startRun('marrow', 999); g.ui.banners = []; g.ui.dropIn = 0; const r = g.run.d.rooms[1]; g.player.setPos(r.cx, r.cz + 3); g.snapCamera(); }); await step(3); await shot('10_marrow'); },
  async boss() { await G(() => { const g = window.__game; g.ui.menu = null; g.startRun('kharon', 4242); g.ui.banners = []; g.ui.dropIn = 0; const r = g.run.d.rooms.find((r) => r.type === 'boss'); g.player.setPos(r.cx, r.cz + 6); g.snapCamera(); }); await step(4); await shot('11_boss'); },
};
for (const k of Object.keys(scen)) if (!want.length || want.includes(k)) { try { await scen[k](); } catch (e) { errors.push('SCENARIO ' + k + ' ' + e.message); } }
const perf = await G(() => { return new Promise((res) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else res(n / ((performance.now() - t0) / 1000)); }; requestAnimationFrame(f); }); });
console.log('fps(swiftshader headless)', perf.toFixed(1));
fs.writeFileSync(`${out}/errors.txt`, errors.join('\n')); console.log('errors:', errors.length); console.log(errors.slice(0, 15).join('\n'));
await browser.close(); srv.kill();
