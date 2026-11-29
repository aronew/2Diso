# Art production specification

## Rendering
- **Logical resolution:** 640×360. The world renders into a 644×364 buffer (2px margin) and is upscaled with nearest-neighbour sampling, using an integer scale where possible.
- **Camera:** orthographic, 2:1 dimetric (elevation 30°, azimuth 45°). One world tile is a 44×22px diamond (PPU ≈ 31.1).
- **Camera motion:** snapped to whole low-res pixels, so the image never crawls by a fraction of a texel.
- **Pipeline:**
  1. Colour (HDR).
  2. Normals and depth.
  3. Character mask (hero / other, plus depth).
  4. Bloom at ½ and ¼ resolution.
  5. Final pass, which applies, in order:
     - texel-snapped sampling
     - 1px depth outlines
     - normal-crease highlights
     - character exterior outlines and top rim light
     - x-ray silhouettes behind walls
     - height-based void fog
     - ground mist
     - bloom (sampled on the low-res grid, dithered and posterised)
     - ACES tone mapping
     - grade (shadows lifted toward navy)
     - gamma-space contrast
     - 4×4 ordered dither
     - quantisation to 40 levels per channel
- **Lighting:**
  - Hemisphere ambient plus a key directional light with hard 2048 shadows.
  - A pool of 14 point lights, assigned by distance so shaders compile once.
  - Toon banding with 4 steps.

## Pixel density
- Surface textures are 16 texels per world unit. Each texture covers 8×8 units (128px), to hide repetition.
- Characters are 36–44 logical px tall. Rook is scaled 1.12× and enemies 1.22×.
- Particles are GL points sized in whole low-res pixels. They are square below 3px and round discs from 3px up.

## Palette
- **Global family:** obsidian navy, weathered teal, luminous cyan, molten orange, restrained crimson.
- **Colour ownership (combat readability):**

  | Colour | Owner |
  |---|---|
  | Crimson | Rook only (hood, cloak); dark crimson for barriers |
  | Cyan / white | Rook's projectiles and abilities |
  | Molten orange / magenta | Enemy projectiles and telegraphs |

- **Per biome:**

  | Planet | Floors / walls | Accents | Below the platforms |
  |---|---|---|---|
  | Kharon | Sandstone | Weathered teal tech | Dust canyon |
  | Thessa | Drowned teal | Cyan / violet | Sea |
  | Marrow | Obsidian | Molten orange | Lava sea |

- Ground telegraphs have a bright edge, a dithered fill that grows over the windup, and diagonal stripes in the unfilled area. The stripes make them readable without relying on colour.

## Animation
- **Procedural rig:**
  - Legs counter-rotate toward the movement direction while the torso aims.
  - Walk-cycle phase is driven by speed.
  - The short cloak is a spring chain of 3 segments.
  - Recoil kicks back and springs out with exp(-18t).
- **Rook's action states:**

  | State | Visual |
  |---|---|
  | Idle | Breathing |
  | Move | Walk / run |
  | Charge | Glowing core, growing reticle |
  | Fire | Recoil and muzzle flash |
  | Melee | 3-hit cleaver arc |
  | Dash | Crouch, stretch and crimson afterimages |
  | Hit | Flash, knockback, i-frame blink |
  | Death | Collapse |

- **Enemies:** spawn scale-in → idle/chase → windup (eye intensifies, pose changes, ground telegraph) → active → recovery → stagger. On death, every enemy part breaks off as a physical debris chunk.

## UI
- Original 5×7 bitmap font, drawn at 1× (body text) or 2× (headlines), always with a 1px drop shadow.
- Panels are obsidian at 86% opacity, with a 1px steel edge, a black outer line and cyan corner notches.
- Rarity colours, from lowest to highest tier:

  | Tier | Colour |
  |---|---|
  | Rusted | Grey |
  | Salvaged | Green |
  | Refined | Cyan |
  | Relic | Violet |
  | Ancient | Orange |

- Accessibility settings:
  - screen-shake scale
  - reduced flashes
  - large text
  - damage numbers on/off
  - reticle on/off
  - telegraph patterns (which do not rely on colour)
