import test from 'node:test';
import assert from 'node:assert';
import { defaultSave, migrate, load, save, upgradeWeapon, SAVE_VERSION } from '../src/game/save.js';
import { weaponStats, rollWeapon, weaponDPS } from '../src/game/weapons.js';
import { RNG } from '../src/core/rng.js';
import { offerFragments, newRunMods, FRAGMENTS } from '../src/game/boons.js';
const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
test('save roundtrip + migration from v1', () => {
  const st = mem(); const s = defaultSave(); s.scrap = 123; save(s, st); assert.strictEqual(load(st).scrap, 123);
  const old = { version: 1, scrap: 5, weapons: [], settings: { master: 0.3 } }; const m = migrate(old);
  assert.strictEqual(m.version, SAVE_VERSION); assert.strictEqual(m.settings.master, 0.3); assert.strictEqual(m.settings.sfx, 0.9); assert.strictEqual(m.cores, 0);
});
test('corrupt save falls back to default', () => { const st = mem(); st.setItem('ashcircuit.save', '{not json'); assert.strictEqual(load(st).version, SAVE_VERSION); });
test('weapon upgrade spends scrap and raises damage', () => {
  const s = defaultSave(); s.scrap = 1000; const w = s.weapons[0]; const before = weaponStats(w).dmgMul;
  assert.ok(upgradeWeapon(s, w.id)); assert.ok(weaponStats(w).dmgMul > before); assert.ok(s.scrap < 1000);
  s.scrap = 0; assert.strictEqual(upgradeWeapon(s, w.id), false);
});
test('rarity rolls produce that many modifiers and higher dps', () => {
  const rng = new RNG(9); const lo = rollWeapon(rng, 'carbine', 0), hi = rollWeapon(rng, 'carbine', 4);
  assert.strictEqual(lo.mods.length, 0); assert.strictEqual(hi.mods.length, 4); assert.ok(weaponDPS(hi) >= weaponDPS(lo));
});
test('fragment offers never duplicate owned and duos need both echoes', () => {
  const rng = new RNG(3); const run = newRunMods();
  for (let i = 0; i < 30; i++) { const o = offerFragments(rng, run); for (const f of o) { assert.ok(!run.fragments.some((x) => x.id === f.id)); if (f.duo) assert.ok(f.duo.every((e) => run.fragments.some((x) => x.echo === e))); } if (o[0]) run.fragments.push(o[0]); }
  assert.ok(FRAGMENTS.length >= 20);
});
