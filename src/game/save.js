// Versioned save data with migration. Persistent (meta) state survives death; run state does not.
export const SAVE_VERSION = 3;
export const SAVE_KEY = 'ashcircuit.save';
export function defaultSave() {
  return {
    version: SAVE_VERSION,
    scrap: 0, cores: 0, // currencies that persist after death
    weapons: [{ id: 'start1', kind: 'carbine', rarity: 0, level: 0, mods: [] }, { id: 'start2', kind: 'scatter', rarity: 0, level: 0, mods: [] }],
    loadout: ['start1', 'start2'], blueprints: ['carbine', 'scatter'],
    armorTier: 0, reactor: 0, flasks: 1, medbay: 0,
    planets: { kharon: { unlocked: true, cleared: false, best: 0 }, thessa: { unlocked: false, cleared: false, best: 0 }, marrow: { unlocked: false, cleared: false, best: 0 } },
    crew: [], quests: {}, lore: [], flags: { tutorial: false, introSeen: false },
    stats: { runs: 0, deaths: 0, kills: 0, bosses: 0, playTime: 0 },
    settings: { master: 0.8, sfx: 0.9, music: 0.55, ui: 0.8, shake: 1, flashes: true, textScale: 1, dmgNumbers: true, reticle: true, colorAssist: false, binds: null },
  };
}
const MIGRATIONS = {
  1: (s) => { s.cores = s.cores || 0; s.version = 2; return s; },
  2: (s) => { s.settings = { ...defaultSave().settings, ...(s.settings || {}) }; s.flasks = s.flasks || 1; s.version = 3; return s; },
};
export function migrate(s) {
  if (!s || typeof s !== 'object') return defaultSave();
  let v = s.version || 1; while (v < SAVE_VERSION && MIGRATIONS[v]) { s = MIGRATIONS[v](s); v = s.version; }
  const d = defaultSave(); for (const k of Object.keys(d)) if (s[k] === undefined) s[k] = d[k];
  return s;
}
/* reading localStorage can itself throw (sandboxed frames, blocked site data): never let that break boot */
const ls = () => { try { return globalThis.localStorage; } catch (e) { return null; } };
export function load(storage = ls()) {
  try { const raw = storage && storage.getItem(SAVE_KEY); if (!raw) return defaultSave(); return migrate(JSON.parse(raw)); } catch (e) { console.warn('save load failed', e); return defaultSave(); }
}
export function save(data, storage = ls()) { try { storage && storage.setItem(SAVE_KEY, JSON.stringify(data)); return true; } catch (e) { return false; } }
// economy helpers
export const UPGRADE_COST = { weapon: (lvl) => 40 + lvl * 45, armor: (t) => [0, 120, 260, 480][t + 1] ?? Infinity, reactor: (t) => [60, 150, 300, 500][t] ?? Infinity, flask: (n) => [0, 90, 220, 400][n] ?? Infinity };
export const MAX_WEAPON_LEVEL = 5;
export function upgradeWeapon(saveData, id) {
  const w = saveData.weapons.find((x) => x.id === id); if (!w || w.level >= MAX_WEAPON_LEVEL) return false;
  const c = UPGRADE_COST.weapon(w.level); if (saveData.scrap < c) return false; saveData.scrap -= c; w.level++; return true;
}
