# Architecture

```
src/
  main.js            boot and 60 Hz fixed-step loop; debug ?scene= parameters
  core/              rng (seeded mulberry32, noise), input (bindings, buffering, gamepad), audio (procedural SFX and music)
  render/            pipeline (low-res pixel pipeline, iso camera), textures, materials, lights (pooled), props (prop kit)
  game/
    game.js          orchestrator: modes (title/hub/lab/run), run flow, rooms, damage, pickups, camera, juice
    world.js         tile grid, merged-quad geometry, collision (circle vs grid), raycasts, line of sight
    dungeon.js       PURE generator: room graph, authored shapes and modules, bridges, validation, encounter budgets
    level.js         turns dungeon/hub/lab data into scenes; NPCs; interactables; biome underlays
    player.js        Rook controller: explicit timing table (TUNING), state machine, cancel windows
    rook.js          Rook model and procedural animation
    weapons.js       weapon archetypes, rarity, modifiers, stat calculation
    combat.js        projectiles, statuses, parry reflection
    enemies.js       9 enemy archetypes (windup → active → recovery)
    bosses.js        3 bosses with attack pools and phase transitions
    boons.js         Fragments (run build), Echoes, duos
    save.js          versioned save with migrations; economy
    telegraph.js     ground telegraph shader (fill = timing)
    fx.js            particles (pixel points), debris rigid bodies, decals, rings
  ui/                bitmap font, HUD, menus, map, dialogue, all drawn at logical resolution
  data/              palettes, planets, lore, dialogue, quests
tests/               node --test unit tests
tools/               Playwright capture (shot.mjs, capture.mjs) and end-to-end loop check (e2e.mjs)
```

## How to extend

| To add a… | Do this |
|---|---|
| **Planet** | Add a palette in `data/palettes.js`, an entry in `data/planets.js` (boss, unlocks, crew), an enemy pool in `PLANET_POOL` (`dungeon.js`), a theme prop list in `decorate()`, an underlay branch in `level.js`, and lore in `data/lore.js`. |
| **Enemy** | Add a def to `ENEMY_DEFS`, model code in `Enemy.build()`, a behaviour `case` in `Enemy.ai()` (always windup → telegraph → active → recover), and a cost in `ENEMY_COST`. |
| **Weapon** | Add an entry to `WEAPONS` and `WEAPON_ORDER`, a model in `RookModel.setWeapon`, and a heavy attack in `Player.heavy()`. |
| **Fragment** | Append to `FRAGMENTS` with an `apply(runMods, game)` function. A fragment with `duo: [a, b]` needs both Echoes. |
| **Room module** | Add an ASCII stamp to `MODULES` or a new shape in `carveRoom()`. Validation in `validate()` and the 600-seed test both guard connectivity. |

## Determinism and debugging

Dungeons are generated purely from a seed. A failed seed is retried with `seed + k·7919`, and the rejection reason is logged. `generateDungeon(seed, planet)` can be called in Node to reproduce any layout.
