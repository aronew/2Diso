// End-to-end loop check in a real browser: hub -> deploy -> clear rooms -> boss -> extract -> hub -> upgrade; plus death flow & save/load.
import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } }); const errs = [];
page.on('pageerror', (e) => errs.push(e.message + ' @ ' + (e.stack || '').split('\n')[1]));
await page.goto('http://localhost:5199/?scene=hub'); await page.waitForTimeout(2500);
const G = (fn, a) => page.evaluate(fn, a); const wait = (s) => page.waitForTimeout(s * 1000); const results = [];
const check = (name, ok, info = '') => { results.push(`${ok ? 'PASS' : 'FAIL'} ${name} ${info}`); };
check('hub loaded', await G(() => window.__game.mode === 'hub' && window.__game.level.interact.length > 8));
// deploy via station interaction
await G(() => { const g = window.__game; localStorage.clear(); g.save.scrap = 0; g.ui.interact({ kind: 'station', station: 'bridge' }); });
check('planet select opens', await G(() => window.__game.ui.menu?.kind === 'planets'));
await G(() => { const g = window.__game; g.ui.menu.items[0].action(); }); await wait(2.5);
check('run started on kharon', await G(() => window.__game.mode === 'run' && window.__game.run.planet === 'kharon'));
// movement + collision: drive input for 1s, ensure position changed and stayed walkable
const mv = await G(async () => { const g = window.__game; const p0 = g.player.pos.clone(); g.input.scripted = { move: { x: 1, y: 0 }, held: () => false, pressed: () => false, endFrame() {} }; await new Promise((r) => setTimeout(r, 1500)); g.input.scripted = null; const p1 = g.player.pos; return { d: p0.distanceTo(p1), ok: g.world.walkableAt(p1.x, p1.z) }; });
check('movement + collision', mv.d > 0.5 && mv.ok, JSON.stringify(mv));
// traverse every main-path room: teleport in, let waves spawn, kill them via damage pipeline, pick fragment
const roomsCleared = await G(async () => { const g = window.__game; const d = g.run.d; let n = 0;
  for (const r of d.rooms) { if (r.type === 'boss') continue; g.player.setPos(r.cx, r.cz); for (let k = 0; k < 90; k++) { await new Promise((res) => setTimeout(res, 120)); if (g.ui.menu?.kind === 'fragments') g.ui.menu.choose(0); for (const e of g.enemies) if (!e.dead) g.damage(e, { amount: 50, x: e.pos.x, z: e.pos.z, src: 'shot' }); const rs = g.run.rooms[r.id]; if (rs.cleared && !rs.active && g.enemies.length === 0) break; }
    if (g.run.rooms[r.id].cleared) n++; if (g.ui.menu?.kind === 'fragments') g.ui.menu.choose(0); }
  return { n, total: d.rooms.length - 1, frags: g.run.mods.fragments.length, hp: g.player.hp, kills: g.run.kills }; });
check('all non-boss rooms cleared', roomsCleared.n === roomsCleared.total, JSON.stringify(roomsCleared));
check('fragments absorbed', roomsCleared.frags > 0);
// boss
const boss = await G(async () => { const g = window.__game; for (let k = 0; k < 30; k++) { await new Promise((res) => setTimeout(res, 150)); if (g.ui.menu?.kind === 'fragments') g.ui.menu.choose(0); } g.ui.menu = null; const r = g.run.d.rooms.find((x) => x.type === 'boss'); g.godMode = true; g.player.setPos(r.cx, r.cz + 6); await new Promise((res) => setTimeout(res, 1500));
  const b = g.boss; if (!b) return { err: 'no boss' }; const name = b.type; let phase2 = false;
  for (let k = 0; k < 200 && !b.dead; k++) { g.damage(b, { amount: 40, x: b.pos.x, z: b.pos.z, src: 'shot' }); if (b.phase === 2) phase2 = true; await new Promise((res) => setTimeout(res, 60)); }
  await new Promise((res) => setTimeout(res, 2500)); return { name, dead: b.dead, phase2, cleared: g.save.planets.kharon.cleared, thessa: g.save.planets.thessa.unlocked, crew: g.save.crew }; });
check('boss defeated through phases', boss.dead && boss.phase2, JSON.stringify(boss));
check('boss unlocks next planet + rescues crew', boss.thessa && boss.crew.includes('wren'));
const ext = await G(async () => { const g = window.__game; const it = g.level.interact.find((i) => i.kind === 'extract'); if (!it) return { err: 'no beacon' }; const scrapBefore = g.save.scrap; g.ui.interact(it); const m = g.ui.menu; m.items[0].action(); await new Promise((r) => setTimeout(r, 2000)); return { mode: g.mode, scrap: g.save.scrap, before: scrapBefore, weapons: g.save.weapons.length }; });
check('extraction returns to hub with persistent scrap', ext.mode === 'hub' && ext.scrap > ext.before, JSON.stringify(ext));
// upgrade at forge
const up = await G(() => { const g = window.__game; g.save.scrap += 500; const w = g.save.weapons[0]; const l0 = w.level; g.ui.forgeMenu(); g.ui.menu.items[0].action(); g.ui.menu = null; return { l0, l1: w.level }; });
check('forge upgrade', up.l1 === up.l0 + 1, JSON.stringify(up));
// save/load
const sl = await G(() => { const g = window.__game; g.persist(); const raw = JSON.parse(localStorage.getItem('ashcircuit.save')); return { v: raw.version, cleared: raw.planets.kharon.cleared, lvl: raw.weapons[0].level }; });
check('save persisted', sl.cleared && sl.lvl >= 1, JSON.stringify(sl));
// death flow
const death = await G(async () => { const g = window.__game; g.startRun('thessa', 5); await new Promise((r) => setTimeout(r, 1500)); g.godMode = false; g.player.invuln = 0; g.player.hurt(9999, g.player.pos.x + 1, g.player.pos.z); await new Promise((r) => setTimeout(r, 4500)); const m = g.ui.menu; const ok = m?.kind === 'death'; if (!ok) return { menu: m?.kind, title: m?.title, dead: g.player.dead, hp: g.player.hp }; if (ok) m.items[0].action(); await new Promise((r) => setTimeout(r, 2000)); return { deathScreen: ok, mode: g.mode, deaths: g.save.stats.deaths }; });
check('death -> summary -> hub', death.deathScreen && death.mode === 'hub' && death.deaths >= 1, JSON.stringify(death));
// N1 regression: die to a boss, return to hub -> camera on player, no stale boss bar
const n1 = await G(async () => { const g = window.__game; g.ui.menu = null; g.startRun('marrow', 31); await new Promise((r) => setTimeout(r, 1500)); const r = g.run.d.rooms.find((x) => x.type === 'boss'); g.player.setPos(r.cx, r.cz + 6); await new Promise((res) => setTimeout(res, 2500));
  const hadBoss = !!g.boss; g.godMode = false; g.player.invuln = 0; g.player.hurt(9999, g.player.pos.x + 1, g.player.pos.z); await new Promise((res) => setTimeout(res, 4500)); if (g.ui.menu?.kind === 'death') g.ui.menu.items[0].action(); await new Promise((res) => setTimeout(res, 2500));
  const s = g.iso.toScreen(g.player.pos.clone()); return { hadBoss, mode: g.mode, boss: !!g.boss, sx: Math.round(s.x), sy: Math.round(s.y) }; });
check('N1 boss death -> hub camera centred, no stale boss', n1.hadBoss && n1.mode === 'hub' && !n1.boss && Math.abs(n1.sx - 320) < 120 && Math.abs(n1.sy - 180) < 100, JSON.stringify(n1));
// lab
const lab = await G(async () => { const g = window.__game; g.enterLab(); g.spawnEnemy('scrapper', 15, 8); await new Promise((r) => setTimeout(r, 800)); return { mode: g.mode, enemies: g.enemies.length }; });
check('training deck spawns', lab.mode === 'lab' && lab.enemies === 1);
// regression: boss interrupted mid-"drop" by phase change must be targetable again (gameplay critic C1)
const c1 = await G(async () => { const g = window.__game; const { Boss } = await import('/src/game/bosses.js'); const b = new Boss(g, 'sexton', 15, 8, {}); g.enemies.push(b); g.boss = b; g.ui.menu = null; await new Promise((r) => setTimeout(r, 2500));
  b.atk = { name: 'drop', t: 0, n: 0 }; await new Promise((r) => setTimeout(r, 500)); const mid = { hover: b.hover, intangible: b.intangible }; b.hp = b.maxHp * 0.5; await new Promise((r) => setTimeout(r, 600));
  const after = { hover: b.hover, intangible: !!b.intangible, visible: b.root.visible }; b.die(true); g.boss = null; return { mid, after }; });
check('C1 boss interrupt resets pose', c1.mid.intangible && !c1.after.intangible && c1.after.hover === 0 && c1.after.visible, JSON.stringify(c1));
const m2 = await G(async () => { const g = window.__game; const e = g.spawnEnemy('lurker', 15, 9); await new Promise((r) => setTimeout(r, 700)); e.setState('blink'); e.intangible = true; e.root.visible = false; e.setState('stagger'); return { intangible: !!e.intangible, visible: e.root.visible }; });
check('M2 lurker stagger clears blink', !m2.intangible && m2.visible, JSON.stringify(m2));
console.log(results.join('\n')); console.log('page errors:', errs.length); console.log(errs.slice(0, 10).join('\n'));
await browser.close();
