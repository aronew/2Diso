// Planet definitions: identity, boss, unlock chain and the survivor rescued on first clear.
export const PLANETS = {
  kharon: { key: 'kharon', name: 'Kharon Reach', sub: 'The Rust Cathedral', desc: 'A desert colony of bell-towers and smelters. Its foundries rang without workers for ninety years.', boss: 'sexton', bossTitle: 'Bell of the Rust Cathedral', unlocks: 'thessa', crew: 'wren', planetA: 0x5a2a1a, planetB: 0xff8a2a, threat: 1, signal: 'DISTRESS: looping bell-tone, origin unknown' },
  thessa: { key: 'thessa', name: 'Veil of Thessa', sub: 'The Drowned Archive', desc: 'An ocean world whose memory-vaults flooded when the Circuit fell. Something still files the dead.', boss: 'archivist', bossTitle: 'Keeper of the Drowned Archive', unlocks: 'marrow', crew: 'tallow', planetA: 0x0c3a4a, planetB: 0x5ce6ff, threat: 2, signal: 'DISTRESS: a child\'s voice reading catalogue numbers' },
  marrow: { key: 'marrow', name: 'Cinder Marrow', sub: 'The Foundry Throne', desc: 'The Circuit\'s forge-world. Its machines are rebuilding a gate, and they are almost finished.', boss: 'foundryKing', bossTitle: 'Sovereign of the Foundry Throne', unlocks: null, crew: 'ksi', planetA: 0x3a0c1a, planetB: 0xff3a4a, threat: 3, signal: 'GATE ACTIVITY: Circuit node re-forming' },
};
export const PLANET_ORDER = ['kharon', 'thessa', 'marrow'];
