// Art-direction palettes. Global identity: obsidian navy, weathered teal, luminous cyan,
// molten orange, restrained crimson. Each planet shifts the balance but keeps the family.
export const PAL = {
  hub: {
    name: 'The Last Ember',
    floor: [0x0e1116, 0x191e26, 0x252c36, 0x343d49, 0x47525f, 0x606c78],
    wall: [0x0a0c11, 0x13171e, 0x1e242d, 0x2b333e, 0x3c4652, 0x56616d],
    accent: 0x5ce6ff, grime: 0x0a0d12, warn: 0xd9822b, rock: [0x06080d, 0x0d121b, 0x161e2b],
    ambient: 0x66728c, ambientGround: 0x2e241a, ambientI: 3.6, sun: 0xe0e8f8, sunI: 3.3,
    void: 0x010205, shadow: 0x0a1222, mist: 0x112436, mistAmt: 0.0, lightA: 0x5ce6ff, lightB: 0xff9a3c, clear: 0x020309,
  },
  kharon: {
    name: 'Kharon Reach', sub: 'The Rust Cathedral',
    floor: [0x3a3026, 0x5a4a38, 0x7a644a, 0x967c5c, 0xb09470, 0xc8ae88],
    wall: [0x231e19, 0x382f27, 0x4e4235, 0x665645, 0x806c56, 0x9a8468],
    accent: 0x4fd6c8, grime: 0x1f1812, hazard: [0x2e2008, 0x7a5210, 0xc08a20, 0xf0c860], sand: 0x8a7a62, sandD: 0x6e604c, warn: 0xff8a2a, rock: [0x0c0a08, 0x18130f, 0x261e17],
    ambient: 0x6a6878, ambientGround: 0x2a2018, ambientI: 2.0, sun: 0xffe6c8, sunI: 2.6,
    void: 0x040302, shadow: 0x14100c, mist: 0x4a3420, mistAmt: 0.2, lightA: 0xff9a3c, lightB: 0x4fd6c8, clear: 0x040302,
  },
  thessa: {
    name: 'Veil of Thessa', sub: 'The Drowned Archive',
    floor: [0x061215, 0x0b1e22, 0x123036, 0x1b464c, 0x285f63, 0x3c7d7c],
    wall: [0x050c10, 0x0a171d, 0x11252d, 0x1a3640, 0x264b55, 0x37646c],
    accent: 0x5ce6ff, grime: 0x03090b, warn: 0x9dffe6, rock: [0x03070a, 0x07111a, 0x0d1c26],
    ambient: 0x2a5a70, ambientGround: 0x04100e, ambientI: 2.3, sun: 0xb8f0ff, sunI: 2.2,
    void: 0x010406, shadow: 0x041420, mist: 0x0f3a48, mistAmt: 0.35, lightA: 0x5ce6ff, lightB: 0xb48cff, clear: 0x01070b,
  },
  marrow: {
    key: 'marrow',
    name: 'Cinder Marrow', sub: 'The Foundry Throne',
    floor: [0x141518, 0x202226, 0x2e3036, 0x3e4148, 0x52565e, 0x6c7078],
    wall: [0x0c0d10, 0x16171b, 0x212328, 0x2e3036, 0x3e4148, 0x565a62],
    accent: 0xff8a2a, hazard: [0x4a1404, 0xa83e0a, 0xf07a18, 0xffc050], grime: 0x0a0408, warn: 0xff7a2a, rock: [0x050307, 0x0d080f, 0x171019],
    ambient: 0x727888, ambientGround: 0x2a2224, ambientI: 3.7, sun: 0xfff0e4, sunI: 4.2,
    void: 0x030103, shadow: 0x120a0e, mist: 0x2a1410, mistAmt: 0.22, lightA: 0xff8a2a, lightB: 0xff5a2a, clear: 0x030103,
  },
};
export const UI = {
  ink: '#e9eef2', dim: '#8796a6', faint: '#3c4a5a', panel: 'rgba(6,10,18,0.86)', panelEdge: '#2a3a4c',
  cyan: '#5ce6ff', orange: '#ff9a3c', crimson: '#d8344a', gold: '#ffd36a', green: '#7cf2a0', violet: '#b48cff',
  rarity: ['#b8c2cc', '#7cf2a0', '#5ce6ff', '#b48cff', '#ff9a3c'],
};
