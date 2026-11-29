// Weapon archetypes. Each has a distinct rhythm:
//  carbine  : steady automatic stream (light) / charged piercing rail (heavy)
//  scatter  : slow, brutal pump spread with big knockback (light) / explosive slug (heavy)
//  lance    : short-range arc beam that chains (light) / thrown arc mine (heavy)
//  repeater : 3-round molten bursts that ignite (light) / flame vent cone (heavy)
export const WEAPONS = {
  carbine: { name: 'Rivet Carbine', desc: 'Salvaged colony-guard rifle. Steady automatic fire; hold heavy to charge a piercing rail.', col: [0.7, 1.9, 2.3], rate: 0.1, dmg: 9, speed: 30, spread: 0.05, heat: 0.038, cool: 0.6, knock: 1.4, range: 1.0, chargeTime: 0.55, heavyDmg: 70, moveMul: 0.85, sfx: 'carbine', recoil: 0.35, shake: 0.06 },
  scatter: { name: 'Breach Scattergun', desc: 'Foundry breaching tool. Seven heavy pellets; heavy fires a concussive slug.', col: [3.0, 1.5, 0.45], rate: 0.62, dmg: 8, pellets: 7, speed: 24, spread: 0.42, heat: 0.18, cool: 0.7, knock: 2.4, range: 0.42, chargeTime: 0.45, heavyDmg: 38, moveMul: 0.9, sfx: 'scatter', recoil: 1, shake: 0.22 },
  lance: { name: 'Arc Lance', desc: 'Circuit maintenance emitter. Close-range arc beam that chains; heavy throws an arc mine.', col: [1.8, 1.2, 3.2], rate: 0.07, dmg: 5.5, beam: 6.5, heat: 0.035, cool: 0.8, knock: 0.6, chargeTime: 0.4, heavyDmg: 18, moveMul: 0.75, sfx: 'lance', recoil: 0.1, shake: 0.02, status: 'shock', statusChance: 0.22 },
  repeater: { name: 'Ember Repeater', desc: 'Ash-forged burst rifle. Three molten rounds that ignite; heavy vents a flame cone.', col: [3.0, 0.9, 0.35], rate: 0.42, burst: 3, burstGap: 0.055, dmg: 11, speed: 34, spread: 0.035, heat: 0.12, cool: 0.65, knock: 1.6, range: 1.0, chargeTime: 0.35, heavyDmg: 4.5, moveMul: 0.85, sfx: 'carbine', recoil: 0.5, shake: 0.08, status: 'burn', statusChance: 0.35 },
};
export const WEAPON_ORDER = ['carbine', 'scatter', 'lance', 'repeater'];
// rarity tiers and modifiers
export const RARITY = ['Rusted', 'Salvaged', 'Refined', 'Relic', 'Ancient'];
export const MODS = {
  dmg: { name: '+{v}% damage', roll: [8, 22], apply: (s, v) => { s.dmgMul *= 1 + v / 100; } },
  rate: { name: '+{v}% fire rate', roll: [8, 18], apply: (s, v) => { s.rateMul *= 1 + v / 100; } },
  crit: { name: '+{v}% crit chance', roll: [5, 12], apply: (s, v) => { s.crit += v / 100; } },
  heat: { name: '-{v}% heat build', roll: [10, 25], apply: (s, v) => { s.heatMul *= 1 - v / 100; } },
  burn: { name: '{v}% chance to Burn', roll: [8, 18], apply: (s, v) => { s.extraStatus.push(['burn', v / 100]); } },
  shock: { name: '{v}% chance to Shock', roll: [8, 18], apply: (s, v) => { s.extraStatus.push(['shock', v / 100]); } },
  corrode: { name: '{v}% chance to Corrode', roll: [8, 18], apply: (s, v) => { s.extraStatus.push(['corrode', v / 100]); } },
  pierce: { name: '+1 pierce', roll: [1, 1], apply: (s) => { s.pierce += 1; } },
  charge: { name: '-{v}% charge time', roll: [12, 25], apply: (s, v) => { s.chargeMul *= 1 - v / 100; } },
};
export function rollWeapon(rng, kind, tier) {
  const rarity = Math.min(4, tier);
  const keys = Object.keys(MODS); rng.shuffle(keys);
  const mods = keys.slice(0, rarity).map((k) => ({ k, v: Math.round(rng.range(MODS[k].roll[0], MODS[k].roll[1]) * (1 + rarity * 0.12)) }));
  return { id: 'w' + Math.floor(rng.next() * 1e9).toString(36), kind, rarity, level: 0, mods };
}
export function modText(m) { return MODS[m.k].name.replace('{v}', m.v); }
// compute effective stats for an owned weapon item + run boons
export function weaponStats(item, boons = {}) {
  const b = WEAPONS[item.kind];
  const s = { ...b, dmgMul: 1 + item.level * 0.15 + item.rarity * 0.06, rateMul: 1, crit: 0.05, critMul: 2, heatMul: 1, chargeMul: 1, pierce: 0, extraStatus: [] };
  for (const m of item.mods) MODS[m.k].apply(s, m.v);
  if (boons && boons.apply) boons.apply(s);
  return s;
}
// rough DPS for comparison readout
export function weaponDPS(item) { const s = weaponStats(item); const per = s.dmg * s.dmgMul * (s.pellets || 1) * (s.burst || 1) * (s.pellets ? 0.6 : 1); return Math.round(per / (s.rate / s.rateMul) * (1 + s.crit * (s.critMul - 1))); }
