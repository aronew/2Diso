# Credits and asset provenance

All content in ASH CIRCUIT is original, and every asset is generated procedurally at runtime from code in this repository:

| Asset | Source file | How it is made |
|---|---|---|
| 3D models | `src/game/rook.js`, `enemies.js`, `bosses.js`, `src/render/props.js` | Built from primitives |
| Textures | `src/render/textures.js` | Seeded noise and authored rules |
| Pixel font | `src/ui/font.js` | Original 5×7 glyph bitmaps |
| Sound effects and music | `src/core/audio.js` | Synthesised with WebAudio, plus a generative score |
| Writing, characters and lore | `src/data/lore.js`, `src/data/planets.js` | Original writing |

The project contains no third-party art, audio or fonts, and no placeholder assets that would need replacing.

## Libraries

| Library | Version | Licence |
|---|---|---|
| three.js | r170 | MIT |
| Vite | 5 | MIT (development only) |
| Playwright | pre-installed in the environment | Apache-2.0 (automated capture and tests only, not shipped) |

## Reference games

These were used for **critique only**: DreadHunter, Eastward, UNSIGHTED, REPLACED and The Last Night. The review agent compared our captures against official Steam store screenshots. No assets from those games are included or copied.
