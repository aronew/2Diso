# CLAUDE.md: ASH CIRCUIT handoff

This file is for any Claude session picking up this project. It covers what the project is, how it is built and checked, what has been done, where it stands, and what to do next. Keep it current: update it when you finish a meaningful step.

## 1. The project

ASH CIRCUIT is an original isometric pixel-art twin-stick action RPG, written in Three.js (r170) and served with Vite. The user's brief has four parts:

- **Reference games.** DreadHunter, Eastward, UNSIGHTED, REPLACED and The Last Night are the visual and quality bar. Hades and Dreadhunter are the bar for combat feel.
- **Story.**
  - The hero is **Rook**, a salvage hunter who can hear dead machines. Rook wears a crimson hood with a short cloak, charcoal armour, pale ceramic plates and a luminous weapon core. Rook is kept alive by an illegal **Ash Core**.
  - The hub is **The Last Ember**, a ship with a bridge, hangar, forge/armory, engineering, crew quarters/mess, medbay and training deck.
  - The world is abandoned colony planets linked by the collapsed **Circuit**.
- **Original work only.** Never copy reference assets or recreate specific designs.
- **The user's process requirement.** Iterate in a `/loop`:
  1. Implement.
  2. Run headless.
  3. Capture screenshots.
  4. Have a separate, **harsh visual-critic subagent** compare against the references (an unlabeled A/B with a rubric and severity-ranked defects).
  5. Keep going until the critic is genuinely satisfied.
  6. Also run a gameplay critic, per the brief.

  Be honest: never claim a pass the critics didn't give.

- **Branch:** develop and push only on `claude/vigilant-allen-xwmndt`.
- **Commits:** end every commit message with the attribution trailer the session provides (`Co-Authored-By: ...` and `Claude-Session: ...`).
- **Pull requests:** don't open one unless the user asks.

## 2. Run, test and capture

```bash
npm install
npm run dev                 # http://localhost:5173
npm test                    # node --test: dungeon generation (600 seeds), saves/migration, economy, fragments
npm run build
```

Debug boot URLs (the scene is set in `src/main.js`):

| URL query | What it loads |
|---|---|
| `?scene=hub` | The hub |
| `?scene=lab:scrapper,drone` | The training deck, with those enemies spawned |
| `?scene=run:kharon:4242` | A run on that planet and seed; add `&room=N` for a specific room |
| `?scene=boss:marrow:31` | That planet's boss fight |

Planets are `kharon`, `thessa` and `marrow`. `window.__game` exposes the Game instance in the browser.

Headless tools need a dev server on **port 5199**:

```bash
npx vite --port 5199 --strictPort &
```

- **`tools/shot.mjs`:** `node tools/shot.mjs out.png "scene=run:kharon:4242" <waitSec> [holdFire=1] [jsToEval]`. It takes one 1280×720 screenshot; `MX`/`MY` env vars set the mouse aim (`MY=650` makes Rook face the camera).
- **`tools/e2e.mjs`:** the full-loop browser check, **16/16 PASS** at last run. It covers:
  - hub → deploy → movement and collision → clear every room → fragments → boss through both phases → unlock and crew → extract → forge → save → death → hub;
  - regressions C1 (boss interrupt), M2 (lurker blink) and N1 (stale boss after death);
  - the lab.
- **`tools/capture.mjs`:** an older multi-scenario capture script.

Gotchas:

- **Speed.** Headless Chromium uses SwiftShader at about 6 fps, so the simulation runs at about half real time. Wait generously in scripts.
- **Shared dev server.** Editing files while another agent runs e2e against :5199 triggers Vite hot-reload, which breaks that run. For a clean e2e, use a separate port or a `git archive` copy.
- **Background shell jobs.** Use `run_in_background`, then wait with an `until` loop. Foreground `sleep` chains are blocked.
- **Screenshot location.** Captures go to the session scratchpad, which is not in the repo.

## 3. Architecture

See `docs/ARCHITECTURE.md` for the file map and how to extend it, and `docs/ART_SPEC.md` for production rules.

### Render pipeline (`src/render/pipeline.js`)

The game draws low-poly 3D at a **640×360** logical resolution (plus a 2px margin) and upscales it with nearest-neighbour sampling.

- **Camera:** orthographic, 2:1 dimetric (elevation 30°, azimuth 45°), at about 31.1 pixels per world unit. It snaps to whole pixels; subpixel movement is off.
- **Passes, in order:**
  1. HDR colour.
  2. Normal and depth.
  3. Character mask: hero = R, other characters = G with a unique per-instance id, plus a depth texture.
  4. Bloom at ½ and ¼ resolution.
  5. Final pass:
     - depth outlines
     - crease highlights
     - character exterior outline, top rim light, x-ray tint and a seam between overlapping characters
     - void fog
     - bloom sampled on the low-res grid and quantised by luminance
     - ACES tone map, then the grade
     - gamma
     - a contrast curve applied only to the darkest tones
     - luminance-only Bayer dither
     - quantisation to 40 levels per channel

### Rules learned the hard way

- **Lights are in physical units.** Three r170 lights are in candela, and `LightPool` multiplies every intensity by `LIGHT_SCALE=9`.
- **Contrast must be applied in gamma space.** Applying it in linear space crushed everything to black.
- **Dark dot grids on walls are shadow acne, not dither.** The sun uses `bias=-0.0025` and `normalBias=0.09`.
- **Crimson belongs to Rook only.** Enemy telegraphs are amber (`0xffa21a`), barriers are orange or ochre, and enemy projectiles are orange or magenta. Hero projectiles and abilities are cyan.
- **Cached geometries must never be disposed.** `cbox()` and `taper()` in `src/render/geo.js` give chamfered and tapered primitives. Cached geometries are tagged `userData.shared`, and `Enemy.remove()` disposes everything that isn't.
- **Use `game.after(sec, fn)` instead of `setTimeout`.** It is the sim-time scheduler and is guarded by `levelGen`.
- **Telegraphs follow their owner's time scale.** Their fill uses `owner.timeScale` (0 while shock-stunned, 0.6 while chilled), and enemy `stateT` uses the same scale.
- **Damage labels are laid out per target.** See `GameUI.drawWorldText`: one stack per target, a 0.3s merge window, STAGGER deduplicated per target, greedy de-overlap, HUD rectangles avoided, at most 8 numbers on screen.

### Gameplay core

- **Player timing:** an explicit `TUNING` table in `player.js`. Overheat lockout is 1.8s, with an active vent on R/L3 inside the 0.55–0.85s window.
- **Enemies:** 9 types, all following windup → active → recover.
- **Attack tokens:** at most 2 melee and 3 ranged attackers commit at once, and ranged enemies attack only when on screen.
- **Bosses:** 3, each with an attack pool, a phase transition at 55% HP, and `resetAttackPose()`.
- **Dungeons:** generated purely in `dungeon.js` (deterministic, validated, role quotas per wave). There are 25 fragments in 5 Echoes, including duos.

## 4. Review loop status (visual critic PASS on stills at round 19 and on motion at M5; gameplay critic PASS at round 8)

The critics are background subagents, so their IDs don't survive a new session. To continue, spawn fresh critics with the prompt templates below and point them at earlier screenshot folders for before/after.

### Visual critic

It downloaded 21 official Steam screenshots of the reference games (via Steam's `appdetails` endpoint) into the session scratchpad `refs/` folder. A new session must fetch them again. Its own stated caveats:

- Steam's DreadHunter is high-res 3D, not pixel art.
- REPLACED and The Last Night are side-view, so they were used for lighting only.
- The comparison is not truly blind, because the critic recognises the games.

| Round | Verdict | Scores | Main issue raised |
|---|---|---|---|
| 1 | FAIL | 3–6 | Characters merge with the floor, boss whiteout, dark |
| 2 | FAIL | 4–8 | Hood desaturated, flat environments |
| 3 | FAIL | 5–8 | Boss presentation, hub placeholder |
| 4 | FAIL | 6–8 | "Credible indie build"; models are primitive boxes |
| 5 | FAIL | 6–8 | Archivist "missing" (it was a blink-phase capture) |
| 6 | FAIL | 7–8 | Silhouettes, Rook has no front read |
| 7 | FAIL | 6–8 | **Critical: damage numbers overprint** |
| 8 | FAIL | 6–8 (mostly 8) | Strongest round yet. Label overprint, blink telegraph and Vargas form FIXED. New critical: Kharon red regression |
| 9 | FAIL | 7–9 (Rook 9, combat readability 9) | **No criticals left.** Kharon red confirmed fixed. Majors: blink destination overlaps its departure ring or a pillar, hub density below Eastward, golem-overlap seam unverified |
| 10 | FAIL (narrow) | 8–9 | Blink fixed, mess hall lived-in. Majors: floor monotony, same-type enemies merging. Critic: fixing these 'would likely push it over the bar' |
| 11 | FAIL (closest yet) | 8–9 (pixel, Rook, combat readability, UI at 9) | Stipple fixed; Kharon 'reference-grade'. Path to all-9 given: hub/lab floor contrast, sideways enemy spread, wider Marrow pools, signature hit smear |
| 12 | FAIL (regression) | 6–9 | The new hit smear bloomed into a white blob that erased its target (a repeat of round 1); the deck tint was invisible. Fixed in round 13 |
| 13 | FAIL | 8–9 (six at 9) | Whiteout reversed, Marrow 'excellent'. Major: grating zones dominated the hub, and the worn-lane variant wrongly used the grate texture. Crit arc never seen |
| 14 | FAIL (closest) | 8–9 (seven at 9) | Hub floor fixed. Remaining: crit arc read as a floating bracket; boss surfaces flat (Environment/Cohesion 8) |
| 15 | FAIL (narrow) | nine criteria at 9, Cohesion 8 | Crit arc 'a genuine signature effect'. Only boss surface detail left; the cause was a bug (below) |
| 16 | **PASS** (stills only) | all ten at 9 | Boss detail confirmed (Vargas torso fine detail 0.742, above the lab Warden's 0.49). Critic's caveats: **still frames only, so animation and shimmer are unassessed**; not blind; marketing screenshots. Minors: uniform 2×2 boss panel grid, smooth Archivist robe, hub prop density, no motion review yet |
| 17 | FAIL (regression) | 4–9 | Critical: full-screen crimson wash. A pre-existing `uHurt` vignette mixed ~52% red over most of the frame for 0.5 s; earlier rounds never caught a hit. Majors: Rook hidden behind Vargas (x-ray worked only against walls), Vargas brass read as bricks after the per-part panel change. Robe folds and hub side rooms: FIXED |
| 18 | FAIL (narrow) | 7–9 (eight at 9) | Wash, Vargas bricks and the Vargas x-ray FIXED. Critical: Rook invisible inside Sexton's bell (bosses not solid; x-ray margin too large; washed out by bloom) |
| 19 | **PASS** (stills) | all ten at 9 | Sexton fixed by 4d8074d (grounded bosses solid to Rook; x-ray painted post-tonemap: 75% crimson fill, crimson edge, 1px dark outline). Minors: hurt flash clipped hood to pure red, x-ray fragmented by thin in-front struts, crowded Thessa melee, rook_front framing. Follow-up: hurt multiply trims red ×(1−0.2f) with plates at half strength; x-ray margin 0.1·thr and boss footprint 0.95·r, verified with a stepseq walk behind Sexton (whole silhouette every frame, no flicker) |

The pass bar the critic was given: every rubric score ≥ 9, and not visibly weaker side by side. Rubric criteria: composition, pixel consistency, Rook, enemy readability, environment, lighting and palette, combat readability, effects, UI, cohesion.

### Gameplay critic

It measured by stepping `game.update(1/60)` with scripted input; its scripts are in the scratchpad `gameplay/` folder.

| Round | Verdict | Main finding |
|---|---|---|
| 1 | FAIL | Untargetable bosses, heavy-attack spam, no-op fragments, encounter curve cliff |
| 2 | FAIL | Stale boss after death, shocked windups, Dead Drop |
| 3 | **PASS (barely)** | No Critical or Major defects |
| 5 | **PASS** | All R4 Criticals/Majors fixed; fairness 6.5→8. Minors: dash landings popped heavies, Sexton bell trapped a passive Rook at the north wall, Scrapper standoff shimmer (all fixed after, see below). M3 downgraded: a kiting Rook still takes 0 melee hits (design gap) |
| 8 | **PASS** | Knight rush tell honest and dodgeable (dash at any timing, walk from 0.2 s), and no unfair stacks under the token cap. walkLine fixed lab stalls for Knight, Scrapper and Warden, with no change in boss arenas or performance. Pacing 7→7.5. Minors (fixed after): Mortar walked into Rook when its retreat was blocked (flow field leads to Rook), so a non-Rook steer target now uses a ±45°/±90° walkLine detour or holds; rush trigger capped at 6 u (it was firing from beyond its real reach); rush gate uses walkLine, so no rushes into low cover; line width 1.35 to cover the hitbox. Measured on the critic's r8 probes: Mortar closest approach 1.2→2.64–2.8 u; rush hits on a 6 u kite 1→3 (circling) and 1→4 (retreating); rushes into low cover 3/3→0/3 |
| 7 | **PASS** | Deadeye vent fires on every weapon's heavy; Executioner cap, Siphon and Attrition rates confirmed; Warden kick now 1.76 px peak. Scores 7–8 (impact 8, build variety 8). Remaining minors: kiting gap (Lurker/Knight need a lead or gap-closer tell), Sexton wall-trap residual, per-hit FX allocations |
| 6 | FAIL (one-line Major) | Deadeye vent never fired on the Carbine (rail damage lacked `heavy: true`; the hook now checks `src === 'heavy'` too). Minors fixed after: Executioner overcapped dashes (TUNING.dashCharges already includes dashBonus), Ash Siphon refund 10→6, Attrition every 8th→12th kill, kick scale 1−0.4·weight. Impact 7.5→8, build variety 6.5→7.5 |
| 4 | FAIL | Regressions from the boss-solidity code. C1: boss push-out tunnelled Rook through the locked door. M1: Relay Step never triggered. M2: Rook bulldozed every enemy regardless of weight. M3: melee never hit a moving Rook. Minors: Vargas charge carried Rook, standoff shimmer, hot-path allocations |

Round-3 scores: responsiveness 7.5, impact 7.5, weapon distinctness 8, fairness 8, pacing 7, build variety 6.5, rewards 7, death/retry 7.5, code 8, performance 7.

### Open items: visual

**Round-16 fixes are pushed and awaiting review.**

- **Root cause of the flat bosses:** `Boss` inherited `Enemy.m()`, which uses the generic plate detail map. The boss `tm()` in bosses.js was never used, so the boss detail map and colour lift never applied. `Boss.m()` is now overridden.
- **Boss detail map, rebuilt to spec:** 0.15 seams, 1px top highlights, rivets, a hard 2-step soot band, and `repeat(2,2)` so one panel covers a quarter of a face.
- **Vargas:** vents now sit in a dark housing.
- **Swallowed code from injected `//` comments:** four statements had been silently swallowed this way: Vargas's crown band, `P.arm`, the dropship canopy cap, and the enemy hit squash. All are restored.
- **Two rules from this round:**
  - **Never append a `//` comment in the middle of a one-line code block.** Use `/* */`.
  - **After any regex/Python patch, grep for `// ...;` followed by code.** The audit script used here is a simple regex over `src/**/*.js`.

**Round-15 fixes (reviewed):**

- **Crit impact:** a pixel-texture crescent, tapered to 1px tips, with a 3-tone ramp (white core, pale yellow, amber rim). It is anchored on the hull edge, sized about 24 native px, and grows and fades. A 1-frame contact star and spark streaks start from the contact point (`Game.hitSmear`).
- **Boss materials:** a new `DETAIL.boss` map with 2x-contrast seams, a double panel line, rivets and a soot gradient toward the bottom of each face.
- **Vargas:** furnace vents enlarged to at least 3×6 native px.

**Round-14 fixes (reviewed):**

- **Plate decks:** plate is the dominant surface again. Grating only appears in clusters near walls (about 25% of tiles), worn lanes use a bright plate variant, and grate stripe contrast is down 40%.
- **Crit arc:** now a camera-facing billboard crescent, so it is visible from the isometric camera.
  - Two bugs were fixed: a `//` comment that swallowed the rest of a code line, and a flat ring that was edge-on to the camera.
  - It lasts 120ms.
- **Hit flash:** emissive multiplier is now 0.3.
- **Vargas:** edge-wear catch-light strips and furnace vents.
- **Sexton:** glowing inscription studs.
- **Capture tip:** headless runs at about 6 fps, so effects shorter than about 150ms disappear between frames. Set `g.fixedStep = 1/60` in the capture JS so each rendered frame advances one 60 fps step. This is a faithful slow-motion view.

**Round-13 fixes (reviewed):**

- **Hit smear:** a thin arc of radius 0.42–0.50, offset to the body surface facing the attacker. Its colour intensity is 0.95, which is below the 1.25 bloom threshold. **Lesson: never give a hit FX an HDR colour above about 1.0, or bloom turns it into a blob that erases the target.**
- **Enemy hit flash:** clamped so stacked hits cannot exceed one full flash (light shots flash at 0.55), and the emissive multiplier is 0.45.
- **Plate decks:** multiplicative vertex tint is invisible on near-black textures. Plate decks now **swap the floor material per macro zone** (teal-tinted grating fields; bright worn lanes with a material colour of 1.55).
- **Damage labels:** 1px dark outline, full alpha until the final fade.
- **Marrow:** up to 5 braziers per combat room.

**Round-12 changes (reviewed: the smear regressed and the tint didn't show):**

- **Plate decks** (hub and lab): stronger, hue-shifted zones (cool teal fields, warm worn lanes).
- **Hub decals:** 70 of them (tyre marks, hazard tape, fluid stains, stains, drains, cracks), using `pal.decals`.
- **Enemy separation:** biased 70% along the screen-horizontal axis `(1,0,-1)/√2`, so bodies spread sideways rather than stacking in depth.
- **Marrow braziers:** intensity 4.2, radius 10.
- **Hit smear:** `Game.hitSmear()` is a signature effect: a 90ms crescent on crits, heavies and melee, plus a directional crit spark burst.

**Round-11 fixes (reviewed):**

- **Floor macro-variation:** per-tile vertex colour (`World.floorShade`) gives noise zones (cool grating fields, warm worn plates), worn traffic lanes and edge grime near walls.
- **Decals:** density raised to 1 per 12 tiles.
- **Enemy separation:** same-type steering push ×5 within radius + 0.75, plus a hard positional separation (`Enemy.separate`).
- **Marrow:** every combat room is guaranteed 2 braziers.
- **Shadows:** bias raised further, to -0.003 / 0.14.
- **Mess hall:** lower-left props added.

**Round-10 fixes (earlier, reviewed):**

- **Blink:** destinations now reject colliders and anything within 3 boss radii of the departure point. The departure ring is dim and short; the destination telegraph is bright.
- **Mess hall:**
  - dining rugs, trays, plates and cups on every table;
  - posters and wall shelves added to the hub wall kit, at denser spacing;
  - visible galley steam, 3 warm accent pools, and bookshelf spines with label stripes.
- **Marrow:** braziers are brighter.
- **Capture:** the golem-overlap capture is now `lab_overlap.png` (two wardens at the same spot).

**Remaining after that:** boss-room wall stipple (minor), Vargas taper (optional), and the overall density and animation-pose gap to Eastward and Unsighted.

The round-8 list below is kept for history; items 1–3 are fixed.

From the round-8 report, highest priority first:

1. **Kharon red regression: FIXED after round 8, awaiting round-9 confirmation.** The pixel probe traced it to Gunner Drone point lights (`0xff4a2a`) washing walls, plus red-orange spawn-flash rings. Both are now amber, and every remaining saturated-red pixel in that frame is on Rook's hood. **Rule: hostile lights and FX stay in the 25–45° hue band.**
2. **Pale overlapping lab golems: FIXED, awaiting confirmation.** The default (non-planet) enemy tint is darker.
3. **Phase-shift ghost brightness: FIXED, awaiting confirmation.** Alpha is now 0.45.
4. **Hub density: IMPROVED, awaiting confirmation.** A galley counter (hot plates, menu screen, steam) and a bookshelf were added to the mess hall. Eastward-level density is still a gap.
5. **Minor:**
   - boss-room wall stipple;
   - `rook_front` is about 70% empty deck;
   - Vargas still reads as rectilinear blocks.
6. **Ongoing gaps against the references:**
   - "Authored pose" animation expressiveness trails Unsighted. Consider anticipation squash on windups and follow-through on Rook's melee.
   - Surface detail density is lower.
   - Hub prop density trails Eastward.

**Debug trick for a mystery colour:** in `tools/shot.mjs`, pass JS that hides each `scene.children` entry in turn, re-renders, and samples one pixel with `getImageData`. Whichever object changes the pixel is the culprit. This is how the giant multicoloured diamonds were traced to the Kharon underlay plane.

**Round-4 fixes (commit d5e3b49, awaiting round 5):**

- **C1:** `Player.push(nx,nz,k)` sub-steps any correction in ≤0.15 u `moveCircle` calls; boss push-out capped at 0.6 u per frame. Vargas's charge sets `noBlockT` so it passes through Rook instead of carrying him.
- **M1:** `Enemy.separate` skips the hero branch while `pl.dashing`. Relay radius is `e.radius*1.25+0.5`.
- **M2:** hero overlap splits by `def.weight` (spires, speed 0, count as 1; flyers at half); Rook's share is capped at 7 u/s.
- **M3:** `Enemy.track(lockT, rate, sdt)` steers `lungeA` toward Rook's position + 0.25 s of velocity until the lock point and turns the telegraph with it (Scrapper 0.3 s, Lurker 0.26 s, Knight 0.38 s).
- **Measured** (scratchpad `gameplay/r5check.mjs`, before → after): relays 0/17 → 12/30 dashes; hits on a strafing Rook in 20 s Scrapper 0→1, Lurker 0→3, Knight 0→3, Warden 5→3; Vargas big position jumps 3→0, frames inside walls 0.

**Round-5 minors (fixed after the PASS, measured with the critic's scratchpad `gameplay/r5critic/` probes):**

- **Dash-landing pop:** the enemy takes only `k*(1-w)` per frame and the rest carries over, so spires never move (0.64 → 0 u) and the Warden's largest one-frame step is 0.15 u (was 0.89).
- **Sexton wall trap:** if a boss push-out is blocked (moves less than half), `Player.slide` retries along ±1.0/1.6/2.2 rad, preferring Rook's heading. Frames inside the bell for a passive Rook at the north wall: 226 → 48.
- **Scrapper standoff shimmer:** side hysteresis (`standSide` flips only past 0.8) plus a 0.3 u arrival dead zone: 46 → 0 direction flips per 2 s.

**After round 7 (reviewed in round 8):**

- **Kiting gap.** Rook (6.2 u/s) outruns every melee enemy (Scrapper 4.4, Lurker 5, Knight 3), so lead alone can't land hits. `Enemy.track` now leads by the time to impact, capped at 0.5 s, which measured no change. The real fix is a **Knight shield rush**: a gap-closer from 3.4–7 u with line of sight. It has a 0.62 s line telegraph (6.2 × 1.1), tracks Rook until 0.36 s, travels at 13 u/s for at most 0.44 s for 0.8× damage, and has a 4 s cooldown.
  - Measured (scratchpad `gameplay/rush.mjs`, `rushdodge.mjs`): a wide-circling kite draws 5 rushes and 1 hit in 30 s; a dash at any point in the tell is safe; a sidestep is safe from 0.2 s in; a stationary Rook is hit 2/2.
- **Pathing bug (pre-existing):** `steer` used `world.los`, which ignores low cover and pits (`blocksShot`), so ground enemies walked into low rails. In the lab, a Knight stuck at 8.5 u in 2 of 3 runs. The new `world.walkLine(a, b, r)` samples `circleBlocked` every 0.4 u, cached per enemy for 0.2 s, and falls back to the flow field.

### Open items: gameplay

- 4 of 25 fragments are still mostly stat bumps (Molten/Arc/Acid Rounds are status-chance enablers; Kindling's first half). Also converted: Ceramic Plating (+20 max HP; plates absorb one non-environmental hit and reform after 6 s without damage, `pl.plateReady`) and Ash Siphon (Ash Pulse kills refund 6 Ash), verified by scratchpad `gameplay/verbs2.mjs`. Converted after round 5: Executioner (melee executes <30% HP non-bosses, refunds a dash), Deadeye (+30% heavy, heavy kills vent all heat), Rust Bloom (corrode spreads on death within 2.6 u), Attrition (every 12th kill drops a repair cell). Verified by scratchpad `gameplay/verbs.mjs`.
- Light shots still feel a bit weightless (a micro-hitstop was added in pass 3). After round 5 a visual-only hit kick was added (`Enemy.kick`: the root jolts about 2–3 native px away from the shooter, 0.09 u for light shots and 0.14 for heavy or melee, scaled by 1 − 0.6·weight, decaying at e^(−22t); bosses excluded). Not yet critic-reviewed.
- Per-shot allocations removed: shared muzzle/arc/rail light colours, and scratch vectors in `claimRanged` and `Iso.toScreen`. Ring, smear and slash materials are still created per effect, but they are disposed.
- Dash afterimages clone the whole Rook model each time (minor allocation).

### Not yet done from the brief

These are all coherent but thin, so expanding them is fair game:

- **Audio:** music and SFX are procedurally synthesised.
- **Onboarding:** there is only Captain Venn's intro dialogue and toasts.
- **Quests:** 7 milestone quests.
- **Controller support:** implemented but never tested on real hardware.
- **Performance on real GPUs:** never measured; the only numbers are from headless SwiftShader at about 6 fps.

## 5. How to run one loop iteration

1. Read the latest critic reports. If none are available, spawn critics; see the templates below.
2. Fix Critical, then Major, then Minor, in small commits. Run `npm test` and `node tools/e2e.mjs` (it must stay 16/16, or more as checks are added). Push after each meaningful step.
3. Capture a fresh set into a new scratchpad folder `rN/`:
   - for each planet: run Kharon, Thessa and Marrow; boss Kharon, Marrow and Thessa;
   - hub mess (`g.player.setPos(29,13)`) and hub hangar;
   - `rook_front` (`MY=650`);
   - `lab_dmg_numbers` (JS hitting enemies every 120ms);
   - `boss_thessa_phase_shift` (force `g.boss.atk={name:'blink',t:0,n:0}`, then capture about 0.6s later).
4. Send the critic the capture paths and an exact list of what changed. Ask it for the status of each defect from the previous round, the rubric scores, the A/B comparison, the severity-ranked defects and a VERDICT.
5. Arm `ScheduleWakeup` as a fallback (about 1800s), with the same `/loop` prompt.

### Critic prompt templates (condensed)

**Visual critic.** "You are an independent, demanding art director. Compare ASH CIRCUIT captures in `<dir>` against lawful reference screenshots of DreadHunter, Eastward, UNSIGHTED, REPLACED and The Last Night (fetch official Steam store screenshots). Say honestly what you could and could not view. Do unlabeled A/B comparisons for ordinary combat, a quiet environment and a boss. Score 1–10 with pixel or region evidence on: composition, pixel consistency, Rook readability, enemy readability, environment, lighting and palette, combat readability, effects, UI, cohesion. Give severity-ranked defects with actionable fixes, the top 3 improvements, and where it already succeeds. End with VERDICT: PASS only if every score is ≥9 and it is not visibly weaker side by side."

**Gameplay critic.** "You are a read-only combat-design critic (benchmarks: Hades, Unsighted). Do not edit repo files; write scripts to the scratchpad. Measure, using `window.__game` and scripted input: responsiveness, impact, weapon distinctness (DPS and time-to-kill), enemy fairness (telegraph timing versus reaction time), pacing, build variety, rewards, death and retry, logic bugs and performance. Give rubric scores with file:line or measured evidence, severity-ranked defects with repro steps and fixes, and a VERDICT."

## 6. Commit history (summary)

`git log --oneline` is the source of truth. The phases so far:

1. **Foundation:** the engine, combat, dungeons, hub, UI and docs.
2. **Visual passes 1–8:**
   - lighting and scale;
   - character mask (outline, rim and x-ray);
   - palettes per biome, with crimson reserved for Rook;
   - biome underlays (sea, lava and canyon);
   - wall dressing and scatter;
   - boss presentation and the Vargas, Archivist and scrapper redesigns;
   - detail maps, then chamfered geometry;
   - the hub hero prop, paint and clutter;
   - the label layout system.
3. **Gameplay passes 1–3:** every critic finding (C1, M1–M8, N1–N9, R1), plus the heat and vent economy, verb fragments and off-screen indicators.

Visual passes 9–16 then followed: the Kharon red fix, mess-hall density, floor macro-variation, enemy separation, the crit crescent, and boss surfaces (including the `Boss.m()` bug). Run `git log --oneline | head` for the latest commits.

**Status:** the visual critic gave a PASS on stills at round 19 (round 16 passed first, then 17 and 18 regressed) and on motion at round M5; the gameplay critic gave a PASS at round 3, FAIL at round 4 (solidity regressions), PASS at round 5, FAIL at round 6 (Deadeye tag), PASS at round 7, and PASS at round 8.

**Motion work so far:**

- **Enemy pose layer:** a procedural, spring-driven pose layer in `Enemy.sync`.
  - Windup: crouch, lean back and a building tremble.
  - Attack: stretch forward with a lunge lean.
  - Recover: sag, then a spring settle.
  - Stagger: a recoil wobble.
  - Bosses get it at reduced strength.
- **Rook's hurt flash:** now a red-hot tint, not a white silhouette.
- **God mode:** no longer pops "-0".
- **Motion capture tools:**
  - `tools/seq.mjs`: fixed-step sequential frames cropped around a subject.
  - `tools/sheet.py`: builds a contact sheet from those frames.

**Motion review M1:** FAIL, scores 5–7. The critic's findings:

- Idles were dead.
- The Scrapper windup was a glow blob.
- Rook's slash had no body action.
- The hurt tint erased Rook.
- Continuous 60 fps interpolation read as rigged 3D.

**Motion pass 2, in response (pushed):**

- **Animate on twelves:** enemy pose and limb keys, and Rook's limbs, cloak and swing, advance in held 1/12 s steps. Position and aim stay at 60 fps.
- **Enemy keys:**
  - Coil: drop 2 px, lean back, 1 px alternating tremble at 15 Hz.
  - Strike: snap to full stretch.
  - Recover: held sag.
  - Idles: stepped 2-pose bob, alternating arm sway, one leg shifting at a time, ±15% core pulse.
- **Eye tells:** a 2-state strobe kept below the bloom threshold. The glow blob is gone.
- **Rook's cleaver:** pull-back key, +0.4 torso twist, lunge lean and held follow-through. The flat orange wedge is replaced by the tapered 3-tone crescent.
- **Cloak and bob:** cloak lag is larger, and footfall bob is about 1 px.
- **Hurt feedback:** the flash lasts at most 2 frames. I-frames show as a **red outline blink** (pipeline `uHeroOutline`), not a body tint.
- **Afterimages:** 3 at most, flat dark crimson, depth-tested behind Rook, with a 2-step fade.
- **Chromatic aberration** is removed.

**Motion review M2:** FAIL. Hurt outline blink scored 9. Majors: the dash afterimage swallowed Rook, the slash crescent floated detached from the weapon, and the Scrapper coil was unverified because frames were dropped in capture.

**Motion pass 3 (commit fbf4100):**

- **Exact-frame capture:** `game.manualStep = true` stops the real-time loop. `tools/stepseq.mjs prefix "scene=..." "<setup js>" <count> <stepsPerShot> <subjectExpr>` steps exactly 1/60 s and saves 240×240 crops around the subject; the optional `LOG=<js expr>` env var logs per shot (`g` is the game). Then run `python3 tools/sheet.py prefix out.png`. **This is the correct way to verify motion**, because real-time headless capture drops frames.
- **Lab capture gotcha:** `g.player.setPos(13,15)` in the lab leaves Rook stuck. Use the default spawn and drive movement with `g.input.scripted`; see the `pressed`/`endFrame` pattern in the session's capture commands.
- **Dash echoes:**
  - flat (110,20,40), then (58,12,24), up to 3, one every 0.06 s, offset 0.35 back along the dash;
  - each echo stays hidden until Rook is more than 0.9 units away, so it never overprints him.
  - Pushing echoes away from the camera does **not** work, because the floor occludes them.
- **Other changes:** the slash crescent is centred on the hand; Rook breathes at idle; the hurt flash is red-dominant; Warden arm sway is 2 px.

**Motion reviews M3 and M4:** both narrow FAILs.
- **M3:** all M2 majors were fixed. New major: the slash arc led the blade by about 100 ms.
- **M4:** the arc sync was fixed. New major: the Scrapper ended its lunge inside Rook.

**Motion passes 4–5 (commits 766c503 and 6453dde, plus a follow-up):**

- **Slash arc:** spawns on the snap-through. Rook forces a limb key the moment the swing passes u ≥ 0.3, and the player spawns the arc on that same frame. It then fades in steps (1, 0.55, 0.25) across the follow-through.
- **Carbine:** stowed (`gunMount.visible = false`) for the whole melee.
- **Cleaver:** has a pale blade head with a dark edge.
- **Scrapper strike:** a low forward lunge (`tFwd` body offset, small pitch). The coil is a low crouch.
- **Hero separation (`Enemy.separate`):**
  - Non-boss, tangible enemies are pushed out to `radius*1.25 + hero radius + 0.15`. Only the enemy moves.
  - Velocity into Rook is cancelled.
  - The Scrapper lunge stops at contact and recoils.
- **Scrapper cooldown standoff:** it parks about 1.9 units away on Rook's screen-left or screen-right (axis `(1,0,-1)/√2`), never in front of him in depth. Its blades stay tucked while circling.
- **Hurt flash:** a red multiply on the material colour (green and blue ×(1−0.75f)) plus a small red emissive. Dark armour stays dark.
- **Gun core:** dims to 35% during the dash, inside the keyed core update. **Don't cache `gunCore` colours elsewhere**, because that overrides the charge and heat glow.

**Motion review M5: PASS.** All six motion criteria scored 9. The critic's caveats: stepped stills only; hit-stop, shake, audio and real-time feel are unassessed. Its remaining minors were blade reach during the standoff and a slightly pink flash; both were addressed afterwards. An optional 1-frame cleaver glint is still open.

**Rounds 17–19 changes (commits 8d68418 … 4d8074d):**

- **Boss detail maps:** dark iron cycles through 5 panel layouts (`BOSS_PANELS`). Bright metals (linear luminance above 0.12) use long lames (`BOSS_LAMES`, (1,2) or (2,1)) on a softened copy of the boss map. **Never put dense grids on bright near-cubic parts:** they read as bricks.
- **Archivist robe:** 16-segment pleated cone, a flat-shaded cloth toon material and a painted fold map (`ROBE_FOLDS`), plus a ragged hem. Geometry alone doesn't read under the 4-step toon gradient.
- **Hub:** about 30 wall-hugging props across the four side rooms.
- **Hurt vignette:** edge-only, dark desaturated red, at most 18%, about 150 ms. **Rule: no screen-space tint above about 20% over the play area.**
- **Hero x-ray:** a new `rtHero` target holds the hero's own depth. Flags are resolved in the final pass and painted after the tone curve. This covers walls, bosses and enemies; the old shared-mask x-ray covered walls only.
- **Bosses are solid:** `Player.slide` pushes Rook out of non-flying, tangible bosses at 0.8 × radius.
- **Swallowed code, again:** a `//` comment had swallowed the GLSL hero-bloom damping line. Grep shaders too, not just JS.
- **"R VENT" prompt:** now has a dark outline.
- **Capture gotchas:**
  - A hurt frame captured inside the 80 ms hit-stop still shows the flash, because the flash decays with sim time.
  - To freeze a boss for a capture, use `b.update = function(dt){ this.stateT += dt; this.sync(dt); }`.
  - Stale files from earlier sessions can sit in `rN/` folders. Use a fresh folder name.

**Next:** the round-19 minors still open (a continuous outline over thin occluders, the crowded-melee flank limit, rook_front framing). Then the gameplay open items (fragments that are still flat stat bumps, the weight of light shots) and the gaps from the brief (onboarding, quests, audio).
