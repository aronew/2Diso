// Environmental storytelling, crew dialogue and quests. All original writing.
export const LORE = {
  kharon: [
    { id: 'k1', title: 'BELL-TOWER MAINTENANCE LOG 9', text: 'The bells ring on the hour even after the ringers left. Supervisor says it is the Circuit keeping time. I say the Circuit is counting something.' },
    { id: 'k2', title: 'SMELTER SHIFT ROSTER', text: 'Forty names. Thirty-nine crossed out in the same hand. The last one is unfinished, as if the writer stopped to listen.' },
    { id: 'k3', title: 'CHILD\'S DRAWING, SCANNED', text: 'A bell with eyes. Underneath, in careful letters: IT SINGS WHEN WE SLEEP. THE SONG HAS OUR NAMES IN IT.' },
    { id: 'k4', title: 'CORPORATE RECOVERY NOTICE', text: 'Asset class: colonial infrastructure. Recovery priority: high. Population recovery: not budgeted. Signed with a seal you recognise. Your old employer.' },
  ],
  thessa: [
    { id: 't1', title: 'ARCHIVE INTAKE 00412', text: 'Every citizen was indexed on arrival: memories, voice, gait. For safekeeping, they said. The Archive kept them very safe. It is still keeping them.' },
    { id: 't2', title: 'FLOOD WARNING (UNSENT)', text: 'The seawalls are fine. The water is not coming from outside. Repeat: the water is not coming from outside.' },
    { id: 't3', title: 'A LULLABY, TRANSCRIBED', text: 'Hush now, the Circuit hums, hush now, the morning comes. Sung by four hundred voices on one channel, slightly out of time.' },
    { id: 't4', title: 'ASH CORE PROTOTYPE NOTES', text: 'Subject retains donor memories at 3 percent fidelity. Ethics board dissolved. Proceed with recovery operatives first; they are already used to carrying what is not theirs.' },
  ],
  marrow: [
    { id: 'm1', title: 'GATE REASSEMBLY SCHEDULE', text: 'Node seven: 98 percent. Node eight: 99 percent. Workforce: none required. Material: available. Note appended by machine: WE REMEMBER HOW.' },
    { id: 'm2', title: 'THE FOUNDRY KING\'S OATH', text: 'Vargas was elected by the forge-crews to speak for them. When they were gone he kept speaking. The forges, it seems, kept listening.' },
    { id: 'm3', title: 'PERSONAL LOG: UNKNOWN', text: 'If you are reading this with an Ash Core in your chest, you are carrying one of us. Please do not let it finish the gate. We did not want to be rebuilt.' },
    { id: 'm4', title: 'CIRCUIT MANIFEST', text: 'Passengers in transit at collapse: 2.3 million. Passengers arrived: 0. Passengers stored: 2.3 million.' },
  ],
};
export const DIALOGUE = {
  venn: {
    intro: ['Rook. Good, you are awake. The Last Ember made orbit over Kharon Reach an hour ago.', 'The Circuit gates are reopening across the whole network. Something is using them. We find out what, we salvage what we can, and we stay alive.', 'Your dropship is prepped in the Hangar. Hollis has your guns at the Forge. Use the Training Deck if your hands are shaking. Mine would be.'],
    idle: ['The bridge is yours whenever you are ready. Pick a world on the star chart, or use the dropship in the Hangar.', 'Every machine you break gives us scrap to keep this ship flying. Every memory you absorb... I would rather not think about that.'],
    death: ['You came back. You always come back. Dr. Iru wants to know why, and frankly so do I.', 'Scrap you hauled out is safe in the hold. Whatever you absorbed down there burned away when the core restarted.'],
    after1: ['The bell is silent. Wren is aboard and already reorganising my galley.', 'The Thessa gate lit up the moment Kharon went quiet. As if something wanted us to follow.'],
    after2: ['The Archive is drowned for good. Tallow says the voices in the water were thanking you.', 'Cinder Marrow is the forge-world. Whatever is rebuilding the Circuit, its heart is there.'],
    end: ['It is over. The gate on Marrow is slag. For the first time in ninety years the Circuit is quiet.', 'Stay as long as you like, Rook. The Last Ember has room. Even for the voices you carry.'],
  },
  hollis: { idle: ['Scrap in, better gun out. That is the whole religion.', 'You bring me a Core from one of those big ones, I can forge you something new. Blueprints do not grow on asteroids.', 'Every upgrade I make changes the gun. You will see it. You will hear it, too.'] },
  juno: { idle: ['GREETINGS, ROOK. REACTOR OUTPUT: INSUFFICIENT. MORALE: ALSO INSUFFICIENT.', 'A GUARDIAN CORE WOULD LET ME PUSH THE REACTOR. MORE POWER FOR THE SHIP. MORE POWER FOR YOU.', 'I HAVE CALCULATED THE PROBABILITY OF YOUR SURVIVAL. I HAVE DECIDED NOT TO SHARE IT.'] },
  iru: { idle: ['Hold still. Your Ash Core is running eleven degrees hotter than last time.', 'When you absorb a fragment, you do not just take its power. You take a little of the person who built it, or used it, or died beside it.', 'If you start remembering things you never did, tell me. Please.'] },
  pell: { idle: ['Ash spends anywhere, if you know the right drop-cache. I always know the right drop-cache.', 'I leave caches on every world we visit. Do not ask how. Do ask for discounts.'] },
  wren: { idle: ['You pulled me out of a bell-tower. A BELL-TOWER. I owe you dinner for the rest of your life.', 'Kharon used to be loud. Smelters, markets, bells. Then just bells.'] },
  tallow: { idle: ['Forty years I kept the Archive lights on. Never once asked what was in the dark files.', 'The water remembers everyone. I hope it forgets me.'] },
  ksi: { idle: ['I was built on Marrow. I mean born. Same thing there.', 'The King was kind, once. The forges made him something else.'] },
};
export const QUESTS = [
  { id: 'q1', name: 'Silence the Bell', desc: 'Defeat the guardian of Kharon Reach.', done: (s) => s.planets.kharon.cleared, progress: () => 'Kharon Reach' },
  { id: 'q2', name: 'Drain the Archive', desc: 'Defeat the guardian of the Veil of Thessa.', done: (s) => s.planets.thessa.cleared, progress: () => 'Veil of Thessa' },
  { id: 'q3', name: 'Break the Throne', desc: 'Defeat the Foundry King on Cinder Marrow.', done: (s) => s.planets.marrow.cleared, progress: () => 'Cinder Marrow' },
  { id: 'q4', name: 'Voices in the Core', desc: 'Recover 6 colony memories from terminals.', done: (s) => s.lore.length >= 6, progress: (s) => s.lore.length + '/6' },
  { id: 'q5', name: 'Hollis\'s Masterwork', desc: 'Upgrade any weapon to +3.', done: (s) => s.weapons.some((w) => w.level >= 3), progress: (s) => 'best +' + Math.max(...s.weapons.map((w) => w.level)) },
  { id: 'q6', name: 'Full Crew', desc: 'Rescue 3 survivors.', done: (s) => s.crew.length >= 3, progress: (s) => s.crew.length + '/3' },
  { id: 'q7', name: 'Machine Breaker', desc: 'Silence 300 machines.', done: (s) => s.stats.kills >= 300, progress: (s) => s.stats.kills + '/300' },
];
