import test from 'node:test';
import assert from 'node:assert';
import { generateDungeon, validate, spawnPoints, composeWaves } from '../src/game/dungeon.js';
import { RNG } from '../src/core/rng.js';

test('dungeon generation is deterministic per seed', () => {
  const a = generateDungeon(1234, 'kharon'), b = generateDungeon(1234, 'kharon');
  assert.strictEqual(a.W, b.W); assert.deepStrictEqual(Array.from(a.grid), Array.from(b.grid));
});
test('200 seeds x 3 planets all valid, connected, with single boss approach', () => {
  for (const planet of ['kharon', 'thessa', 'marrow']) for (let s = 1; s <= 200; s++) {
    const d = generateDungeon(s * 31, planet); const v = validate(d); assert.ok(v.ok, `seed ${s} ${planet}: ${v.reason}`);
    assert.ok(d.rooms.length >= 10, 'large: at least 10 rooms'); assert.ok(d.rooms.some((r) => r.type === 'boss'));
    for (const r of d.rooms) assert.ok(spawnPoints(d, r, 4).length >= 1, 'spawn points');
  }
});
test('encounter budgets escalate with depth', () => {
  const rng = new RNG(5); const cost = (ws) => ws.flat().length;
  const early = composeWaves(rng, 'kharon', 1, 'combat'), late = composeWaves(rng, 'kharon', 7, 'combat');
  assert.ok(cost(late) > cost(early));
});
