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

## 4. Review loop status (as of commit `f261919`, after round 8)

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

The pass bar the critic was given: every rubric score ≥ 9, and not visibly weaker side by side. Rubric criteria: composition, pixel consistency, Rook, enemy readability, environment, lighting and palette, combat readability, effects, UI, cohesion.

### Gameplay critic

It measured by stepping `game.update(1/60)` with scripted input; its scripts are in the scratchpad `gameplay/` folder.

| Round | Verdict | Main finding |
|---|---|---|
| 1 | FAIL | Untargetable bosses, heavy-attack spam, no-op fragments, encounter curve cliff |
| 2 | FAIL | Stale boss after death, shocked windups, Dead Drop |
| 3 | **PASS (barely)** | No Critical or Major defects |

Round-3 scores: responsiveness 7.5, impact 7.5, weapon distinctness 8, fairness 8, pacing 7, build variety 6.5, rewards 7, death/retry 7.5, code 8, performance 7.

### Open items: visual

From the round-8 report, highest priority first:

1. **CRITICAL: Kharon red regression** (`r11/run_kharon_4242.png`). Red pixels outside the hero rose from about 170 to 1,582. The critic's samples:

   | Point | RGB | Where |
   |---|---|---|
   | (920, 360) | (121, 13, 0) | Right face of a pillar, from y≈300 to y≈440 |
   | (950, 470) | (96, 26, 6) | Pool at the base of that pillar |
   | (1178, 404) | (140, 19, 0) | Ground ring decal |
   | (1160, 368) | (198, 108, 89) | Salmon spawn disc |

   Likely culprits, all unverified: a warm-red point light washing vertical faces (enemy `lights.push` in `Enemy.sync` uses 0xff4a2a or 0xff7a2a for drones and wisps; explosion lights are 0xff8a3a); the warden slam telegraph; the spawn disc. The suggested fix is to clamp every non-hero light and decal hue to 25–45° and cap telegraph-light intensity on walls. Trace this with the object-hiding pixel probe (see the gotchas).
2. **MAJOR: overlapping pale enemies merge** (lab golems). Darken the training-golem material to value ≤ 0.6, and make the instance seam a dark 1px line even when both bodies are pale.
3. **MAJOR: the phase-shift ghost is too bright.** Use alpha ≤ 0.5, or render it outline-only.
4. **MAJOR: hub density.** The mess hall's lower-left 40% is bare deck. Make the locker, console and cables read at 1x by giving them scale and emissive accents.
5. **Minor:**
   - boss-room wall stipple;
   - `rook_front` is about 70% empty deck;
   - Vargas still reads as rectilinear blocks.
6. **Ongoing gaps against the references:**
   - "Authored pose" animation expressiveness trails Unsighted. Consider anticipation squash on windups and follow-through on Rook's melee.
   - Surface detail density is lower.
   - Hub prop density trails Eastward.

**Debug trick for a mystery colour:** in `tools/shot.mjs`, pass JS that hides each `scene.children` entry in turn, re-renders, and samples one pixel with `getImageData`. Whichever object changes the pixel is the culprit. This is how the giant multicoloured diamonds were traced to the Kharon underlay plane.

### Open items: gameplay

- 10 of 25 fragments are still flat stat bumps; turn more of them into verbs.
- Light shots still feel a bit weightless (a micro-hitstop was added in pass 3).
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

The 3 most recent commits at handoff:

- `f261919`: shorter, dimmer hit flash
- `08bc7f7`: visual pass 8
- `b53cb92`: gameplay pass 3
