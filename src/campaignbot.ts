// Plays the whole campaign on one save: shops, researches, rebuilds the dead and takes the contracts in order through the
// mission bot. tests/campaign.mjs runs it, to find where money, upgrades or difficulty jump between contracts.
import { CAP, GEAR, HEAT_AT, MISSIONS, MOD_COST, MOD_NEED, MOD_ORDER, RESEARCH, SAVE, WEAPONS, coolCost, coolTo, freshSave, fullAmmo, heatTier, rebuild, rebuildCost, recWeight, resDone, setSAVE, supportOpen, SUPPORT } from './campaign';
import { MS } from './setup';
import { runPlan } from './missionbot';

export type Shopper = 'typical' | 'heavy' | 'thrifty';
export interface CampaignRow {
  id: string; tries: string[]; heat: number; purse: number; spent: number; left: number; bought: string[]; worth: number;
  blunt?: { win: boolean; lost: number; hurt: number };   // the same squad on a plan without finesse, to compare
  fee: number; bonus: number; restock: number; fines: number; rebuilt: number; result: string; t: number; lost: number; hurt: number; kills: number; peak: number;
}
/* What a player would buy next, in order. '1' is one agent and '*' all four, ':' a mod and '=' a weapon or gear.
   What isn't for sale yet is passed over, and what costs too much is saved up for. */
const BASICS = ['*=uzi', '*=medikit'];
const LATE = ['*:legs1', '*:chest3', '*:arms2', '3=minigun', '*:heart2', '*:eyes2', '*:arms3', '*:legs2', '*:heart3', '*:brain1', '*:eyes3', '*:legs3', '*:brain3'];
const WISHES: Record<Shopper, string[]> = {
  typical: [...BASICS, '*:chest1', '*:arms1', '*:chest2', '1:arms2', '1=minigun', '*:eyes1', '*:heart1', '2:arms2', '2=laser', ...LATE],
  heavy: [...BASICS, '1:arms1', '1:arms2', '1=minigun', '2:arms1', '2:arms2', '2=laser', '*:arms1', '*:chest1', '3:arms2', '3=minigun', '*:chest2', '*:eyes1', '*:heart1', ...LATE],
  thrifty: ['*=medikit'],
};
const LAB: Record<Shopper, string[]> = {
  typical: ['mods2', 'loaders', 'minigun', 'smart', 'mods3', 'cells', 'firmware', 'deck2'],
  heavy: ['loaders', 'minigun', 'mods2', 'mods3', 'smart', 'cells'], thrifty: [],
};
const MUST: Record<string, string> = { halden: '2=jack', varga: '3=launcher' };   // what a contract can't be won without

const BLUNT: Record<string, string> = { compound: 'assault', courier: 'ignore', halden: 'ignore', warrens: 'ignore', archive: 'ignore', cryo: 'ignore', severance: 'loud' };

const LAST = 4;
let row: CampaignRow;
function pay(what: string, cost: number) { SAVE.cash -= cost; row.spent += cost; row.bought.push(what); }
/* true once there's nothing left to do about a wish, false while it waits for money */
function buy(wish: string, keep = 0): boolean {
  const [, who, op, id] = wish.match(/^(\*|\d)([:=])(\w+)$/)!, list = SAVE.agents.slice(0, LAST).filter((r: any, i: number) => who === '*' || i === +who);
  for (const r of list) {
    if (op === ':') {
      const k = id.slice(0, -1), v = +id.slice(-1);
      while (r.mods[k] < v) {
        const n = r.mods[k] + 1; if (MOD_NEED[n] && !resDone(MOD_NEED[n])) break;
        if (SAVE.cash - MOD_COST[n] < keep) return false;
        pay(r.name + ' ' + k + n, MOD_COST[n]); r.mods[k] = n;
      }
    } else if (GEAR[id]) {
      if (r.gear || recWeight(r) + GEAR[id].w > CAP[r.mods.arms]) continue;
      if (SAVE.cash - GEAR[id].cost < keep) return false;
      pay(r.name + ' ' + id, GEAR[id].cost); r.gear = id; r.charges = GEAR[id].charges || 0;
    } else {
      if (r.slots.includes(id) || !SAVE.avail.includes(id)) continue;
      // into a free slot, over the pistol, or over the uzi if it's too heavy for that
      const slot = [r.slots.indexOf(null), r.slots.indexOf('pistol'), r.slots.indexOf('uzi')].find((s) => s >= 0 && recWeight(r) - (WEAPONS[r.slots[s]]?.w || 0) + WEAPONS[id].w <= CAP[r.mods.arms]);
      if (slot == null) continue;
      const old = r.slots[slot], cost = WEAPONS[id].cost - (old && !r.loot?.includes(old) ? Math.floor(WEAPONS[old].cost / 2) : 0);
      if (SAVE.cash - cost < keep) return false;
      pay(r.name + ' ' + id, cost); delete r.ammo[old]; r.slots[slot] = id; if (fullAmmo(id)) r.ammo[id] = fullAmmo(id);
      if (id === 'jack' ? slot === 0 : slot === 1 && id !== 'launcher') r.slots.reverse();   // the best gun in hand, and a jack can't shoot back
    }
  }
  return true;
}
function shop(id: string, how: Shopper) {
  for (const r of SAVE.agents.slice(0, LAST)) if (!r.alive && !r.captive && SAVE.cash >= rebuildCost(r)) { row.rebuilt += rebuildCost(r); pay('rebuild ' + r.name, rebuildCost(r)); SAVE.cash += rebuildCost(r); rebuild(r); r.deploy = true; }
  if (MUST[id]) buy(MUST[id]);
  const lab = SAVE.res ??= { done: {}, active: null, left: 0 };
  if (SAVE.done.compound && !lab.active) {
    const next = LAB[how].map((k) => RESEARCH.find((x) => x.id === k)!).find((x) => !lab.done[x.id] && (!x.parent || lab.done[x.parent]));
    if (next && SAVE.cash >= next.cost) { pay('lab ' + next.id, next.cost); lab.active = next.id; lab.left = next.jobs; }
  }
  if (how !== 'thrifty' && heatTier() >= 2 && SAVE.cash >= coolCost()) { pay('lie low', coolCost()); SAVE.heat = coolTo(); }
  for (const w of WISHES[how]) if (!buy(w)) break;
  if (how !== 'thrifty' && supportOpen() && SAVE.cash >= SUPPORT.team.cost + 9000) { pay('fire team', SUPPORT.team.cost); SAVE.hired = { team: 1 }; }
}
const worth = () => SAVE.agents.slice(0, LAST).reduce((n: number, r: any) => n + MOD_ORDER.reduce((m, k) => m + MOD_COST.slice(1, r.mods[k] + 1).reduce((a, b) => a + b, 0), 0)
  + [...r.slots, r.gear].reduce((m, k) => m + (k ? (WEAPONS[k] || GEAR[k]).cost : 0), 0), 0);

/** One campaign. A lost contract starts over from the same save, as the restart button does, and after `tries` losses the campaign ends there. */
export function playCampaign(how: Shopper, seed: number, tries = 4): CampaignRow[] {
  const mine = SAVE, rows: CampaignRow[] = [];
  let save: any = freshSave();
  try {
    for (const [n, def] of MISSIONS.entries()) {
      if (def.optional && how === 'thrifty') continue;
      setSAVE(save);
      row = { id: def.id, tries: [], heat: save.heat || 0, purse: save.cash, spent: 0, left: 0, bought: [], worth: 0, fee: 0, bonus: 0, restock: 0, fines: 0, rebuilt: 0, result: '', t: 0, lost: 0, hurt: 0, kills: 0, peak: 0 };
      rows.push(row);
      shop(def.id, how);
      row.left = save.cash; row.worth = worth();
      if (BLUNT[def.id]) { const b = runPlan(def.id, BLUNT[def.id], { seed: seed * 1000 + n * 10 + 9, save: structuredClone(save) }); row.blunt = { win: b.result === 'win', lost: b.agentsLost, hurt: b.hurt }; }
      for (let k = 0; k < tries && row.result !== 'win'; k++) {
        const go = structuredClone(save), rec = runPlan(def.id, 'win', { seed: seed * 1000 + n * 10 + k, save: go });
        row.result = rec.result; row.tries.push(rec.result === 'win' ? 'win' : rec.result + (rec.stuckPhase ? ' at ' + rec.stuckPhase.phase : ''));
        Object.assign(row, { t: rec.t, lost: rec.agentsLost, hurt: rec.hurt, kills: rec.stats.hostiles, peak: rec.peakHeat });
        if (rec.result === 'win') {
          for (const [what, v] of MS.end.rows as [string, number][]) {
            if (what.startsWith('Contract fee')) row.fee = v; else if (what.startsWith('Restock')) row.restock = -v; else if (v < 0) row.fines -= v; else row.bonus += v;
          }
          save = go;
        }
        if (rec.error) return rows;
      }
      if (row.result !== 'win') break;
    }
  } finally { setSAVE(mine); }
  return rows;
}
