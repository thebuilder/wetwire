import { type AgentLook, BROWS, HAIRS, MOUTHS, SKINS } from './terminal/doll';

/* ================================================================ campaign data */
export const WEAPONS = {
  pistol:   { name: 'PISTOL', cost: 0, w: 1, kind: 'bullet', range: 12, rof: 2.4, dmg: 24, spread: 0.04, mag: 13, mags: 5, reload: 1.1, noise: 13, ammo: 0, desc: 'Accurate and quiet.' },
  uzi:      { name: 'UZI', cost: 750, w: 2, kind: 'bullet', range: 13, rof: 11, dmg: 8, spread: 0.12, mag: 50, mags: 5, reload: 1.5, noise: 24, ammo: 60, desc: 'Fast, loud and wasteful.' },
  shotgun:  { name: 'SHOTGUN', cost: 250, w: 2, kind: 'shot', pellets: 7, range: 7.5, rof: 1.2, dmg: 12, spread: 0.28, mag: 12, mags: 3, reload: 2.0, noise: 26, ammo: 40, desc: 'Devastating up close.' },
  rifle:    { name: 'LONG RIFLE', cost: 2500, w: 3, kind: 'bullet', range: 26, rof: 0.8, dmg: 55, spread: 0.006, mag: 10, mags: 3, reload: 2.2, noise: 30, ammo: 80, desc: 'Single shots at long range.' },
  flamer:   { name: 'FLAMER', cost: 3500, w: 3, rig: 3, kind: 'flame', range: 6.5, rof: 10, dmg: 5, mag: 120, mags: 2, reload: 2.2, noise: 16, ammo: 220, desc: 'Ignites people, cars and fuel.' },
  minigun:  { name: 'MINIGUN', cost: 9000, w: 6, rig: 2, kind: 'bullet', range: 15, rof: 15, dmg: 10, spread: 0.08, mag: 500, mags: 1, reload: 3.0, noise: 36, ammo: 500, desc: 'Requires Arms V1.' },
  launcher: { name: 'LAUNCHER', cost: 8000, w: 3, rig: 4, kind: 'rocket', range: 22, rof: 0.7, dmg: 160, radius: 5, mag: 1, mags: 5, reload: 1.6, noise: 44, ammo: 300, desc: 'Effective against armour.' },
  quietUzi: { name: 'QUIET UZI', cost: 2200, w: 2, kind: 'bullet', range: 11, rof: 10, dmg: 8, spread: .1, mag: 32, mags: 4, reload: 1.5, noise: 6, ammo: 80, desc: 'Suppressed bursts. Audible within 6 m.' },
  emp: { name: 'EMP GRENADE', cost: 1800, w: 1, kind: 'rocket', range: 16, rof: .6, dmg: 0, radius: 8, mag: 1, mags: 4, reload: 1.2, noise: 6, ammo: 100, desc: 'Disables vehicles, turrets and cameras for 12s.' },
  silenced: { name: 'SILENCED PISTOL', cost: 600, w: 1, kind: 'bullet', range: 10, rof: 2, dmg: 22, spread: 0.035, mag: 10, mags: 5, reload: 1.3, noise: 4, ammo: 20, desc: 'For quiet takedowns.' },
  laser:    { name: 'LASER', cost: 24000, w: 3, kind: 'beam', energy: 30, range: 20, rof: 1.4, dmg: 90, noise: 18, desc: 'Pierces multiple targets.' },
  jack:     { name: 'MIND-JACK', cost: 5000, w: 1, kind: 'jack', energy: 30, range: 7.5, chan: 0.9, noise: 0, desc: 'Jack civilians to gain followers. At *2* you can jack police, at *6* guards.' },
  corprifle:{ name: 'CORP RIFLE', w: 3, kind: 'beam', range: 15, rof: 1.0, dmg: 22, noise: 20, npc: true, drop: 'laser', mag: 99, reload: 1 },
  cannon:   { name: 'ROTARY CANNON', w: 6, rig: 2, kind: 'bullet', range: 14, rof: 9, dmg: 7, spread: 0.13, noise: 36, npc: true, drop: 'minigun', mag: 80, reload: 2.4 },
  turret:   { name: 'SENTRY', w: 9, kind: 'bullet', range: 15, rof: 6, dmg: 5, spread: 0.1, noise: 30, npc: true, mag: 999, reload: 1 },
};
const START_AVAIL = ['pistol', 'uzi', 'shotgun', 'jack'];
export const RESEARCH = [
  { id: 'loaders', name: 'Speed loaders', cost: 2500, jobs: 1, icon: 'uzi', desc: 'Reload weapons *25% faster*.' },
  { id: 'silenced', parent: 'loaders', name: 'Silenced pistol', cost: 3000, jobs: 1, icon: 'silenced', desc: 'Unlock a pistol audible within *4 m*.', unlock: 'silenced' },
  { id: 'quietUzi', parent:'silenced', name:'Suppressed Uzi', cost:4500, jobs:1, icon:'uzi', desc:'Unlock a suppressed Uzi. Audible within *6 m*.', unlock:'quietUzi' },
  { id: 'minigun', parent: 'loaders', name: 'Minigun', cost: 8000, jobs: 1, icon: 'minigun', desc: 'Unlock a *500-round* minigun. Requires *Arms V1*.', unlock: 'minigun' },
  { id:'emp', parent:'loaders', name:'EMP grenade', cost:4000, jobs:1, icon:'launcher', desc:'Disable machines in an *8 m* radius for *12s*.', unlock:'emp' },
  { id: 'firmware', name: 'Deck firmware', cost: 3000, jobs: 1, icon: 'deck', desc: 'All decks upload *20% faster*.' },
  { id: 'fastlink', parent: 'firmware', name: 'Quick connect', cost: 2500, jobs: 1, icon: 'deck', desc: 'Connect to uplinks in *half the time*.' },
  { id:'remote', parent:'fastlink', name:'Remote link', cost:5000, jobs:1, icon:'deck', desc:'Connect to an uplink from *8 m* away.' },
  { id: 'deck2', parent: 'firmware', name: 'Deck MK2', cost: 2000, jobs: 1, icon: 'deck2', desc: '*5 charges*. First two-charge hack each mission is *silent*.' },
  { id:'ghostDeck', parent:'deck2', name:'Ghost deck', cost:5500, jobs:1, icon:'deck2', desc:'*Deck MK2* hides every two-charge hack.' },
  { id: 'mods2', name: 'V2 implants', cost: 2500, jobs: 1, icon: 'jack', desc: 'Unlock *V2* for all six cyborg mods.' },
  { id: 'cells', parent: 'mods2', name: 'Fast-charge cells', cost: 4000, jobs: 1, icon: 'laser', desc: 'Lasers and mind-jacks recharge *60% faster*.' },
  { id:'insulation', parent:'cells', name:'EMP resistance', cost:3000, jobs:1, icon:'deck', desc:'Shield agents and occupied vehicles from EMP.' },
  { id:'smart', parent:'mods2', name:'Smart armour', cost:6000, jobs:1, icon:'jack', desc:'Take *20% less damage* below half health.' },
  { id: 'mods3', parent: 'mods2', name: 'V3 implants', cost: 5000, jobs: 1, icon: 'jack', desc: 'Unlock *V3* for all six cyborg mods.' },
];
export const resDone = (id) => !!(SAVE.res && SAVE.res.done && SAVE.res.done[id]);
// Older campaigns could fund projects before the first contract.
export const researchUnlocked = () => !practice && (!!SAVE.done.compound || !!SAVE.res?.active || Object.values(SAVE.res?.done || {}).some(Boolean));
export const GEAR = {
  medikit: { name: 'MEDIKIT', cost: 300, w: 0.5, desc: 'Restores 60% health over 2 seconds. One use.' },
  deck:    { name: 'DECK', cost: 1500, w: 1, charges: 3, desc: 'Wetwire access. 150 CR per charge.' },
  deck2:   { name: 'DECK MK2', cost: 4000, w: 1, charges: 5, need: 'deck2', desc: 'First two-charge hack each mission is silent.' },
};
export const MOD_ORDER = ['arms', 'legs', 'chest', 'eyes', 'heart', 'brain'];
export const MOD_TXT = {
  arms: 'Servo assisted hydraulics. Carry 4 / 6 / 9 / 12 and steadier aim.',
  legs: 'Hydraulic legs. Moves 25% faster per version.',
  chest: 'Metal chest cage. Takes 30% / 40% / 55% less damage.',
  eyes: 'Vision enhancer. Longer range, better aim, sees in the dark.',
  heart: 'Heart stimulator. Heals wounds when out of combat, faster per version.',
  brain: 'Hacking fixed devices extends your *range*. Faster reactions and uploads.',
};
export const MOD_COST = [0, 2000, 4000, 7500];
export const MOD_NEED = [null, null, 'mods2', 'mods3'];
export const CAP = [4, 6, 9, 12];
const CHARGE_COST = 150;
export function derive(m) {
  return { cap: CAP[m.arms], steady: [1, 0.85, 0.7, 0.55][m.arms], speed: [1, 1.25, 1.5, 1.75][m.legs], armor: [1, 0.7, 0.6, 0.45][m.chest],
    range: [1, 1.1, 1.2, 1.3][m.eyes], aim: [1, 0.85, 0.7, 0.6][m.eyes], night: m.eyes > 0, drain: 1, rec: 1, regen: [0, 0.03, 0.05, 0.08][m.heart],
    react: [1, 0.7, 0.5, 0.35][m.brain], hack: [1, 1.35, 1.7, 2.1][m.brain],
    relaySeconds: m.brain * 20 };
}
export function agentStats(rec) {
  const d=derive(rec.mods);
  for(const trait of rec.traits || []) {
    if(trait==='Ghost') d.hack*=1.1;
    if(trait==='Steady hands') d.steady*=.9;
    if(trait==='Survivor') d.armor*=.94;
  }
  return d;
}
export const MISSIONS: any[] = [
  { id: 'compound', code: '0412', title: 'Militia compound', region: 'Kessel outskirts', world: 'compound', level: 'compound', weather: 'rain', reward: 8000, max: 4, unlock: ['launcher', 'rifle'],
    brief: 'Eliminate *Colonel Rusk*. Return to the van.',
    intel: ['Gap in the *west fence*', 'No alarm earns *2,500 CR*', 'Rusk visits the *radio mast* alone', 'Jam it from the *west pole* to draw him out'],
    threat: 'Militia // pistols, shotguns, Uzi, rifle' },
  { id: 'courier', code: '0415', title: 'Data courier', region: 'Harrow Bay // container docks', world: 'city', level: 'docks', weather: 'storm', reward: 10000, max: 4, need: 'compound',
    brief: 'Seize the *case*. Extract at the *NE plaza*.',
    intel: ['Divert via *Quay Rd* and *Crane 02*. *+1,800 CR* for no shots or civilian deaths', 'The courier flees to the *freight office* on foot', 'Keep heat at *CALM* and spare civilians and police to earn *2 riflemen* for a later job'],
    threat: 'Armed courier, police and two tower turrets' },
  { id: 'halden', code: '0416', title: 'Dr. Halden', region: 'Meridian research campus', world: 'city', level: 'campus', weather: 'clear', reward: 12000, max: 4, need: 'compound', unlock: 'laser', requires: 'jack',
    brief: 'Mind-jack *Dr. Halden*. Reach the *NE plaza* with her unhurt and no kills to earn her *pass*.',
    intel: ['*Hold fire* to avoid drawing police', 'Jack *6 civilians*, then both guards before Halden', 'Jacking Halden alerts any remaining *bodyguards*', 'Rescue Halden to unlock the *laser*'],
    threat: 'Bodyguards with *Uzis*, police, turrets' },
  { id: 'varga', code: '0417', title: 'Exec. Varga', region: 'Harrow Bay // Sector 9', world: 'city', level: 'downtown', weather: 'smog', reward: 14000, max: 4, need: 'courier', also: 'halden',
    brief: 'Eliminate *Ilse Varga* and reach the NE plaza. Look for pink lights under her armoured limo.',
    intel: ['*Military hack* disables armour for *20s* and the engine for *8s*', 'She gets out at *Meridian tower* with two guards', 'She flees if alerted. A *blackout* stops traffic', 'Use *rockets* or overload a nearby car', 'Wreck the *security truck* at the tower to cut reinforcements'],
    threat: 'Police, Meridian laser teams and two turrets' },
];
export const unlocksOf = (def: any): string[] => [].concat(def.unlock || []);
// Save files. The first keeps the original key, so saves from before there were files just appear in it.
const requested = new URLSearchParams(location.search).get('practice');
export const practice = ['compound','courier','halden','varga','warrens','airfield','deadair','bridge','archive','cryo','severance'].includes(requested) ? requested : null;
const SAVE_KEYS = ['wetwire.save.v2', 'wetwire.save.v2.2', 'wetwire.save.v2.3'];
const LAST_KEY = 'wetwire.file';
export const SAVE_FILES = SAVE_KEYS.length;
const RENAMED: Record<string, string> = { KESTREL: 'MUNK', ODA: 'YATES', RIZZO: 'YATES', VANCE: 'BRANDT' };
const readFile = (i) => {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEYS[i]));
    if (!Array.isArray(s?.agents)) return null;
    // Keep equipment access earned before upgrades moved into the research tree.
    if (!s.researchTree) {
      const research = s.res ??= { done: {}, active: null, left: 0 };
      if (s.done.compound) research.done.mods2 = research.done.deck2 = true;
      if (s.done.halden) research.done.mods3 = true;
      s.researchTree = true;
    }
    // A project funded under the old two-mission schedule keeps its progress.
    if (s.res?.active) {
      const project = RESEARCH.find(p => p.id === s.res.active);
      if (project && s.res.left > project.jobs) s.res.left = project.jobs;
    }
    // The first agents went by other names in older saves.
    for (const r of s.agents) r.name = RENAMED[r.name] || r.name;
    // Operatives who waited in the old recruit pool are simply on the books.
    if (s.reserve) { s.agents.push(...s.reserve); delete s.reserve; }
    // Honour contracts already open in six-contract saves.
    if (!s.ops) s.ops = { legacyVarga: !!s.done.courier, legacyAirfield: !!s.done.warrens };
    return s;
  } catch { return null; }
};
export let saveFile = (() => { try { const n = +localStorage.getItem(LAST_KEY); return n >= 0 && n < SAVE_KEYS.length ? n : 0; } catch (e) { return 0; } })();
/* What the file select shows, without loading the file. */
export function fileInfo(i) { const s = readFile(i); return s && { cash: s.cash, done: Object.keys(s.done || {}).length, agents: s.agents.filter((r) => r.alive).length, when: s.when || null }; }
export function openFile(i) { saveFile = i; try { localStorage.setItem(LAST_KEY, String(i)); } catch (e) {} SAVE = readFile(i) || freshSave(); store(); }
// How each agent looks. Only the cosmetics are stored; the mods stay on the record.
const STARTER_LOOKS = {
  MUNK: { skin: 0, hair: 'crop', brow: 'angry', mouth: 'grim', scar: false },
  YATES: { skin: 1, hair: 'bob', brow: 'flat', mouth: 'lips', scar: false },
  BRANDT: { skin: 2, hair: 'bald', brow: 'raised', mouth: 'smirk', scar: true },
  SAINT: { skin: 0, hair: 'mohawk', brow: 'none', mouth: 'line', scar: false },
};
function defaultLook(name, sex) {
  if (STARTER_LOOKS[name]) return { ...STARTER_LOOKS[name] };
  let h = 7; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const of = (a, k) => a[(h >>> k) % a.length];
  return { skin: of(SKINS, 2), hair: of(HAIRS, 5), brow: of(BROWS, 9), mouth: sex === 'f' ? of(MOUTHS, 12) : of(['line', 'grim', 'smirk'], 12), scar: (h >>> 15) % 5 === 0 };
}
export function lookOf(r): AgentLook { if (!r.look) r.look = defaultLook(r.name, r.sex); return { sex: r.sex, mods: r.mods, ...r.look }; }
export function fullAmmo(id) { const w = WEAPONS[id]; return w && w.energy == null ? { mag: w.mag, res: w.mag * (w.mags - 1) } : null; }
export function mkRec(name, sex) { return { name, sex, look: defaultLook(name, sex), alive: true, deploy: true, mods: { arms: 0, legs: 0, chest: 0, eyes: 0, heart: 0, brain: 0 }, slots: ['pistol', null], gear: null, ammo: { pistol: fullAmmo('pistol') }, charges: 0, kills: 0, missions: 0 }; }
export function freshSave() { const k = mkRec('MUNK', 'm'); k.gear = 'deck'; k.charges = 3; return { researchTree: true, ops: {}, cash: 5000, agents: [k, mkRec('YATES', 'f'), mkRec('BRANDT', 'm'), mkRec('SAINT', 'f')], avail: START_AVAIL.slice(), done: {} }; }
export function store(company = SAVE) {
  if (practice) return;
  try {
    company.when = new Date().toISOString();
    localStorage.setItem(SAVE_KEYS[saveFile], JSON.stringify(company));
  } catch (e) {}
}
export let SAVE: any = practice ? freshSave() : readFile(saveFile) || freshSave();
export function setSAVE(v: typeof SAVE) { return SAVE = v; }
/* The company's name in the bay. It cools between contracts, and money makes it cool faster. */
export const HEAT_AT = [0, 20, 50, 85], HEAT_NAMES = ['CALM', 'POLICE ALERT', 'LOCKDOWN', 'PURGE'];
export const tierOf = (v: number) => HEAT_AT.filter((at) => v >= at).length - 1;
export const heatTier = () => tierOf(SAVE.heat || 0);
/** Down to the top of the tier below. */
export const coolTo = () => HEAT_AT[heatTier()] - 1;
export const coolCost = () => (SAVE.heat - coolTo()) * 150;
/* Help for one contract. It's spent when the squad deploys, and a restart brings it back. */
export const SUPPORT = {
  team: { name: 'FIRE TEAM', cost: 6000, fx: '2 riflemen' },
  mortar: { name: 'MORTAR', cost: 9000, fx: '2 strikes' },
  insider: { name: 'INSIDER', cost: 5000, fx: 'cameras and sentries off' },
};
export type Support = keyof typeof SUPPORT;
export const supportOpen = () => !!SAVE.done.varga;
export const supportFor = (def: any) => (Object.keys(SUPPORT) as Support[]).filter((id) => id !== 'insider' || !['warrens', 'bridge'].includes(def.level));
export function recWeight(r) { let w = 0; for (const s of r.slots) if (s) w += WEAPONS[s].w; if (r.gear) w += GEAR[r.gear].w; return w; }
export function ammoCost(r, id) { const w = WEAPONS[id]; if (!w || w.energy != null || !w.ammo) return 0; const a = r.ammo[id] || { mag: 0, res: 0 }; const miss = w.mag * w.mags - (a.mag + a.res); return Math.max(0, Math.ceil(miss / w.mag * w.ammo)); }
export function chargeCost(r) { if (!r.gear || !GEAR[r.gear].charges) return 0; return (GEAR[r.gear].charges - r.charges) * CHARGE_COST; }
/* A body can always be built again, with its mods, its traits and whatever kit came home. A company with nobody left pays what it has. */
export function rebuildCost(r): number {
  const worth = MOD_ORDER.reduce((n, k) => n + MOD_COST.slice(1, r.mods[k] + 1).reduce((a, b) => a + b, 0), 0)
    + [...r.slots.filter((id) => id && !r.loot?.includes(id)), r.gear].reduce((n, id) => n + (id ? (WEAPONS[id] || GEAR[id]).cost : 0), 0);
  const cost = 1500 + Math.round(worth * .2 / 100) * 100;
  return SAVE.agents.some((a) => a.alive) ? cost : Math.min(cost, SAVE.cash);
}
export function rebuild(r) {
  SAVE.cash -= rebuildCost(r);
  r.alive = true; delete r.fell;
  if (!r.slots.some(Boolean)) r.slots[0] = 'pistol';
  r.ammo = {}; for (const id of r.slots) if (id && fullAmmo(id)) refill(r, id);
  r.charges = GEAR[r.gear]?.charges || 0;
}
export function refill(r, id) { r.ammo[id] = fullAmmo(id); }
