// Fragments: memories absorbed from defeated machines. Each fragment grants power and carries
// a memory of its previous owner. Grouped into Echoes that form complementary build paths.
export const ECHOES = {
  forge: { name: 'Forge-Mind', col: '#ff9a3c', desc: 'Burn and molten pressure' },
  circuit: { name: 'Circuit Ghost', col: '#5ce6ff', desc: 'Shock chains and speed' },
  hunter: { name: "Hunter's Echo", col: '#ffd36a', desc: 'Criticals and precision' },
  warden: { name: "Warden's Shell", col: '#7cf2a0', desc: 'Survival and retaliation' },
  rust: { name: 'Rust Choir', col: '#b48cff', desc: 'Corrosion and attrition' },
};
export const FRAGMENTS = [
  { id: 'moltenRounds', echo: 'forge', name: 'Molten Rounds', text: 'Shots have +18% chance to Burn.', mem: 'A smelter-hand counting the heat of every pour.', apply: (r, g, k = 1) => { r.status.push(['burn', 0.18 * k]); } },
  { id: 'kindling', echo: 'forge', name: 'Kindling', text: 'Burn +60% damage. Heavy attacks leave a burning patch.', mem: 'The foundry never cooled. Neither did she.', apply: (r, g, k = 1) => { r.burnMul *= 1 + 0.6 * k; r.heavyFire = true; } },
  { id: 'pyre', echo: 'forge', name: 'Pyre Burst', text: 'Burning enemies explode on death.', mem: 'Final shift. The alarms sang like a choir.', apply: (r) => { r.pyre = true; } },
  { id: 'emberStep', echo: 'forge', name: 'Ember Step', text: 'Dashing leaves a trail of fire.', mem: 'Running the catwalks with a lantern in one hand.', apply: (r) => { r.emberStep = true; } },
  { id: 'arcRounds', echo: 'circuit', name: 'Arc Rounds', text: 'Shots have +18% chance to Shock.', mem: 'A switchboard operator routing the last calls home.', apply: (r, g, k = 1) => { r.status.push(['shock', 0.18 * k]); } },
  { id: 'overload', echo: 'circuit', name: 'Overload', text: 'Shock chains to 2 more enemies.', mem: 'The Circuit hummed through the walls of every home.', apply: (r, g, k = 1) => { r.chain += Math.round(2 * k); } },
  { id: 'staticDash', echo: 'circuit', name: 'Static Step', text: 'Dash charges +1. Dashing shocks nearby enemies.', mem: 'A courier who never once arrived late.', apply: (r) => { r.dashBonus += 1; r.staticDash = true; } },
  { id: 'capacitor', echo: 'circuit', name: 'Capacitor', text: 'Heat cools 40% faster. Perfect Vent refunds a dash and shocks nearby enemies.', mem: 'Grid maintenance log, entry 4,112: all nominal.', apply: (r, g, k = 1) => { r.coolMul *= 1 + 0.4 * k; r.capacitor = true; } },
  { id: 'keen', echo: 'hunter', name: 'Keen Sight', text: '+12% crit chance. Critical shots ricochet to a nearby enemy.', mem: 'A recovery agent. Like you. Before.', apply: (r, g, k = 1) => { r.critBonus += 0.12 * k; r.ricochet = true; } },
  { id: 'executioner', echo: 'hunter', name: 'Executioner', text: 'Hits vs enemies under 30% HP deal +50%. Melee executes them outright and refunds a dash.', mem: 'Contract terminated. Asset recovered.', apply: (r) => { r.execute = true; } },
  { id: 'deadeye', echo: 'hunter', name: 'Deadeye', text: 'Heavy attacks deal +30% damage. Heavy kills vent all heat.', mem: 'Breath held. Pulse slowed. The shot was always clean.', apply: (r, g, k = 1) => { r.heavyMul *= 1 + 0.3 * k; r.heavyVent = true; } },
  { id: 'predator', echo: 'hunter', name: 'Predator', text: 'Kills grant 2s of +30% move speed and instant dash recharge.', mem: 'The colony dogs ran ahead into the dark.', apply: (r, g, k = 1) => { r.killRush = 0.3 * k; } },
  { id: 'plating', echo: 'warden', name: 'Ceramic Plating', text: '+20 max HP. Ceramic plates absorb one hit, then reform after 6s without damage.', mem: 'A gate guard who stayed at his post for nine years.', apply: (r, g, k = 1) => { const n = Math.round(20 * k); r.maxHpBonus += n; g.player.maxHp += n; g.player.heal(n); r.plateGuard = true; g.player.plateReady = true; } },
  { id: 'reignite', echo: 'warden', name: 'Second Ignition', text: 'Once per run, revive at 40% HP.', mem: 'Her heart stopped twice. The core restarted it twice.', apply: (r) => { r.revive = true; } },
  { id: 'riposte', echo: 'warden', name: 'Riposte', text: 'Melee +40% damage. Parries heal 4 HP.', mem: 'Training yard, dawn. The blade sang off the shield.', apply: (r, g, k = 1) => { r.meleeMul *= 1 + 0.4 * k; r.parryHeal = Math.round(4 * k); } },
  { id: 'siphon', echo: 'warden', name: 'Ash Siphon', text: 'Gain Ash 50% faster. Ash Pulse costs 20% less, and each kill it makes refunds 6 Ash.', mem: 'The first Ash Core. The first volunteer.', apply: (r, g, k = 1) => { r.ashMul *= 1 + 0.5 * k; r.specialCost *= 1 - 0.2 * k; r.pulseRefund = true; } },
  { id: 'acid', echo: 'rust', name: 'Acid Rounds', text: 'Shots have +18% chance to Corrode.', mem: 'Rain on the refinery roofs, eating through the paint.', apply: (r, g, k = 1) => { r.status.push(['corrode', 0.18 * k]); } },
  { id: 'rustBloom', echo: 'rust', name: 'Rust Bloom', text: 'Corroded enemies take +20% damage. They spread Corrode to nearby enemies when they die.', mem: 'Nothing here was built to last. It lasted anyway.', apply: (r, g, k = 1) => { r.corrodeBonus += 0.2 * k; r.rustSpread = true; } },
  { id: 'attrition', echo: 'rust', name: 'Attrition', text: 'Enemies drop 30% more Ash and Scrap. Every 12th kill drops a repair cell.', mem: 'Salvage rights: everything not still breathing.', apply: (r, g, k = 1) => { r.lootMul *= 1 + 0.3 * k; r.attritionCell = true; } },
  { id: 'chainDash', echo: 'circuit', name: 'Relay Step', text: 'Dashing through an enemy resets one dash charge.', mem: 'The relay towers handed every signal onward.', apply: (r) => { r.relayDash = true; } },
  { id: 'vengeance', echo: 'forge', name: 'Backdraft', text: 'Perfect Vent unleashes a fire nova.', mem: 'Open the valve. Let it breathe. Let it burn.', apply: (r) => { r.backdraft = true; } },
  { id: 'deadDrop', echo: 'hunter', name: 'Dead Drop', text: 'Fully charged heavies mark enemies: marked take +35% for 4s.', mem: 'Tag it, bag it, walk away.', apply: (r, g, k = 1) => { r.mark = 0.35 * k; } },
  // duo fragments: require two echoes, reward combining build paths
  { id: 'plasmaStorm', echo: 'forge', duo: ['forge', 'circuit'], name: 'Plasma Storm', text: 'Shocking a burning enemy triggers a blast.', mem: 'Two engineers arguing over the reactor. Both were right.', apply: (r) => { r.plasma = true; } },
  { id: 'killshot', echo: 'hunter', duo: ['hunter', 'rust'], name: 'Fault Line', text: 'Crits on corroded enemies deal x3.', mem: 'Every machine has a weak seam. Find it.', apply: (r) => { r.faultLine = true; } },
  { id: 'bastion', echo: 'warden', duo: ['warden', 'forge'], name: 'Furnace Heart', text: 'Ash Pulse also heals 20 HP.', mem: 'Warmth, in the end. Only warmth.', apply: (r, g, k = 1) => { r.pulseHeal = Math.round(20 * k); } },
];
export const RARITY_MUL = [1, 1.35, 1.8];
export function newRunMods() {
  return { status: [], burnMul: 1, chain: 1, dashBonus: 0, coolMul: 1, critBonus: 0, heavyMul: 1, dmgMul: 1, speedMul: 1, maxHpBonus: 0, revive: false, meleeMul: 1, parryHeal: 0, ashMul: 1, specialCost: 100, corrodeBonus: 0, lootMul: 1, dmgTakenMul: 1, specialMul: 1, fragments: [] };
}
export function offerFragments(rng, run, n = 3) {
  const owned = new Set(run.fragments.map((f) => f.id)); const echoes = new Set(run.fragments.map((f) => f.echo));
  const pool = FRAGMENTS.filter((f) => !owned.has(f.id) && (!f.duo || f.duo.every((e) => echoes.has(e))));
  rng.shuffle(pool); pool.sort((a, b) => (b.duo ? 1 : 0) - (a.duo ? 1 : 0) + (rng.next() - 0.5) * 1.5);
  return pool.slice(0, n).map((f) => ({ ...f, rarity: f.duo ? 2 : rng.chance(0.12) ? 2 : rng.chance(0.3) ? 1 : 0 }));
}
