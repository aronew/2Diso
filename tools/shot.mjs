// Quick capture: node tools/shot.mjs out.png "scene=lab" [waitSec] [holdFire]
import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)('playwright');
const [out, qs, wait = '3', fire = '', js = ''] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }); const errs = [];
page.on('pageerror', (e) => errs.push(e.message + ' ' + e.stack?.split('\n')[1])); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto('http://localhost:5199/?' + qs); await page.mouse.move(+(process.env.MX || 700), +(process.env.MY || 280));
if (js) { await page.waitForTimeout(2500); console.log(await page.evaluate(js)); }
if (fire) { await page.waitForTimeout(1500); await page.mouse.down(); }
await page.waitForTimeout(+wait * 1000); await page.screenshot({ path: out }); if (fire) await page.mouse.up();
console.log(out, errs.length ? 'ERRORS: ' + errs.join(' | ') : 'ok'); await browser.close();
