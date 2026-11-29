// Art-direction palettes. Global identity: obsidian navy, weathered teal, luminous cyan,
// molten orange, restrained crimson. Each planet shifts the balance but keeps the family.
export const PAL = {
  hub: {
    name: 'The Last Ember',
    floor: [0x0b1018, 0x151d29, 0x1f2a38, 0x2c3a4a, 0x3d4e60, 0x56697b],
    wall: [0x080b12, 0x111822, 0x1b2532, 0x273445, 0x384a5c, 0x50667a],
    accent: 0x5ce6ff, grime: 0x0a0d12, warn: 0xd9822b, rock: [0x06080d, 0x0d121b, 0x161e2b],
    ambient: 0x2a3a5c, ambientGround: 0x0a0c12, ambientI: 0.9, sun: 0x9ab8ff, sunI: 0.55,
    void: 0x020309, shadow: 0x0a1222, mist: 0x112436, mistAmt: 0.0, lightA: 0x5ce6ff, lightB: 0xff9a3c, clear: 0x020309,
  },
  kharon: {
    name: 'Kharon Reach', sub: 'The Rust Cathedral',
    floor: [0x140d0c, 0x24170f, 0x382415, 0x51361d, 0x6c4a27, 0x8a6437],
    wall: [0x0f0a0b, 0x1c1312, 0x2c1e19, 0x412c21, 0x5a3e2b, 0x7a5638],
    accent: 0xff8a2a, grime: 0x1a0c08, warn: 0xff6a1a, rock: [0x0b0607, 0x170e0c, 0x241510],
    ambient: 0x4a3050, ambientGround: 0x120806, ambientI: 0.75, sun: 0xffb27a, sunI: 0.7,
    void: 0x070305, shadow: 0x1a0c10, mist: 0x3a1a12, mistAmt: 0.22, lightA: 0xff8a2a, lightB: 0x5ce6ff, clear: 0x070305,
  },
  thessa: {
    name: 'Veil of Thessa', sub: 'The Drowned Archive',
    floor: [0x061215, 0x0b1e22, 0x123036, 0x1b464c, 0x285f63, 0x3c7d7c],
    wall: [0x050c10, 0x0a171d, 0x11252d, 0x1a3640, 0x264b55, 0x37646c],
    accent: 0x5ce6ff, grime: 0x03090b, warn: 0x9dffe6, rock: [0x03070a, 0x07111a, 0x0d1c26],
    ambient: 0x1d4a66, ambientGround: 0x02080c, ambientI: 0.85, sun: 0x8fe8ff, sunI: 0.5,
    void: 0x01070b, shadow: 0x041420, mist: 0x0f3a48, mistAmt: 0.35, lightA: 0x5ce6ff, lightB: 0xb48cff, clear: 0x01070b,
  },
  marrow: {
    name: 'Cinder Marrow', sub: 'The Foundry Throne',
    floor: [0x0c0a12, 0x17121c, 0x241b28, 0x352536, 0x4a3045, 0x643e55],
    wall: [0x08070c, 0x110e16, 0x1c1622, 0x2a1f30, 0x3c2a40, 0x553856],
    accent: 0xff3a4a, grime: 0x0a0408, warn: 0xff7a2a, rock: [0x050307, 0x0d080f, 0x171019],
    ambient: 0x3a1f40, ambientGround: 0x0a0306, ambientI: 0.75, sun: 0xff8a8a, sunI: 0.55,
    void: 0x050106, shadow: 0x180610, mist: 0x2a0a18, mistAmt: 0.25, lightA: 0xff3a4a, lightB: 0xff9a3c, clear: 0x050106,
  },
};
export const UI = {
  ink: '#e9eef2', dim: '#8796a6', faint: '#3c4a5a', panel: 'rgba(6,10,18,0.86)', panelEdge: '#2a3a4c',
  cyan: '#5ce6ff', orange: '#ff9a3c', crimson: '#d8344a', gold: '#ffd36a', green: '#7cf2a0', violet: '#b48cff',
  rarity: ['#b8c2cc', '#7cf2a0', '#5ce6ff', '#b48cff', '#ff9a3c'],
};
