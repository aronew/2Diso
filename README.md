# ASH CIRCUIT

An original isometric pixel-art twin-stick action RPG built with three.js. You play Rook, a salvage hunter kept alive by an illegal reactor implant called the Ash Core. Rook can hear dead machines. Between missions Rook lives aboard The Last Ember, a battered expedition ship. From there Rook drops onto abandoned colony worlds of the collapsed Circuit.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production build in dist/
npm test           # unit tests (dungeon generation, saves, economy, fragments)
```

Debug boot parameters for development and automated capture:

- `?scene=hub`
- `?scene=lab:scrapper,drone`
- `?scene=run:kharon:4242`
- `?scene=boss:thessa:7`

## Controls

| Action | Keyboard / mouse | Gamepad |
|---|---|---|
| Move | WASD / arrows | Left stick |
| Aim | Mouse | Right stick (soft aim assist) |
| Fire (light) | LMB (hold) | RT |
| Heavy (charge, release) | RMB | LT |
| Cleaver / parry | F | X |
| Dash (i-frames) | Space / Shift | A |
| Ash Pulse | Q | RB |
| Interact | E | Y |
| Swap weapon | Tab | LB |
| Ember Flask | H | B |
| Map / Build / Pause | M / I / Esc | Back / Back / Start |

You can remap every binding under Pause → Controls.

## Player guide

- **The loop:** On the Bridge or in the Hangar, pick a world. Fight through a procedurally generated dungeon of floating ruins, absorbing a *memory fragment* after each cleared room. Defeat the guardian, then extract at the beacon. If you die, the dropship carries you home.
- **What you keep:**
  - Scrap
  - Guardian Cores
  - Weapons you find
  - Recovered memories (lore)
  - Rescued crew
  - Ship upgrades
- **What you lose:** Ash, the run currency, and your Fragments. The death and extraction screens list exactly what you keep and lose.
- **Combat basics:**
  - Every enemy attack has a windup and a ground telegraph. The telegraph fills completely at the moment of impact.
  - Dashing gives invulnerability frames. Dashing through a projectile is a *Perfect Dodge*: it causes slow-motion, gives Ash, and refunds a dash charge.
  - The cleaver's active frames parry projectiles back at enemies.
  - Guns build heat. Overheating locks the gun until it vents; the ring around the reticle shows your heat.
  - Dealing damage fills the Ash Core. At 100 Ash, press Q to release an Ash Pulse.
- **Build paths:** Fragments belong to five Echoes, each with a play style:

  | Echo | Play style |
  |---|---|
  | Forge-Mind | Burn |
  | Circuit Ghost | Shock |
  | Hunter's Echo | Critical hits |
  | Warden's Shell | Survival |
  | Rust Choir | Corrode |

  Duo fragments unlock when you hold two Echoes.
- **The hub:**

  | Station | Purpose |
  |---|---|
  | Bridge | Star chart and planet selection |
  | Forge | Weapon upgrades and blueprints |
  | Armory | Loadout, with item comparison |
  | Engineering | Reactor and armour upgrades |
  | Medbay | Ember Flasks and the Ash Core memory log |
  | Crew Log | Quests and stats |
  | Training Deck | Combat lab with a spawner and a weapon rack |

## Documentation

- `docs/ART_SPEC.md`: the production rules for resolution, pixel density, palette, perspective, animation and UI.
- `docs/ARCHITECTURE.md`: code layout and how to add planets, enemies, weapons and fragments.
- `docs/CREDITS.md`: asset provenance and licences.
- `docs/QA.md`: test results, the review log and known issues.
