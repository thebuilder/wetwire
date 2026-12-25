// The mission harness itself: records, timeouts, errors and film. Contract results are for tests/play.mjs and the plans.
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIELDS = ['id', 'plan', 'seed', 'squad', 'result', 't', 'objectives', 'firstAlert', 'peakHeat', 'agentsLost', 'stats', 'longestGap', 'longestHostileIdle', 'stuckPhase', 'finalPositions', 'say', 'hash'];

export default async ({ ev, expect, log, page }) => {
  // The runner: a hand-written win plan, a JSONL record, a filmstrip.
  const play = spawnSync('node', ['tests/play.mjs', 'compound', '--plans', 'win', '--film', 'compound'], { cwd: root, encoding: 'utf8' });
  log(play.stdout.trim());
  expect(play.status === 0, 'tests/play.mjs passes the compound win plan: ' + play.stdout + play.stderr);
  const rec = JSON.parse(readFileSync(join(root, 'tests/out/play-compound-win.jsonl'), 'utf8').trim());
  for (const f of FIELDS) expect(f in rec, 'the record has ' + f);
  expect(rec.result === 'win' && rec.pass && rec.objectives.length >= 4 && rec.say.length > 0 && rec.say.length <= 30, 'a win with objective transitions and say lines');
  expect(rec.t >= 90 || rec.warn.some((w) => /rush/.test(w)), 'a win under 90 s warns');
  const dir = join(root, 'tests/shots/film/compound'), shots = readdirSync(dir).filter((f) => f.startsWith('win-'));
  const ticks = shots.filter((f) => /-tick\.png$/.test(f)).length, kinds = (re) => shots.some((f) => re.test(f));
  expect(ticks >= Math.floor((rec.t - 0.1) / 10) && ticks <= Math.floor(rec.t / 10), 'one frame every 10 s: ' + ticks + ' in ' + rec.t + ' s');
  expect(kinds(/alert/) && kinds(/death/) && kinds(/kill-done/) && kinds(/-start\.png$/) && kinds(/-end\.png$/), 'frames at events: ' + shots);
  expect(shots.length === rec.frames && shots.every((f) => statSync(join(dir, f)).size > 50000), 'every frame arrived and is not blank');

  const res = await ev(() => {
    const w = window.__wetwire, bot = w.bot, out = {};
    const before = JSON.stringify(w.SAVE.agents) + w.SAVE.cash;
    const squad = (over) => w.combat.SQUADS.find((s) => s.id === 'act1').agents.map((a, i) => ({ ...a, ...(over[i] || {}) }));
    // Plated, since these runs exercise the phases and not the fight.
    const tough = (over) => squad(over).map((a) => ({ ...a, mods: { ...a.mods, chest: 3, heart: 2 } }));
    // A phase that times out names itself and fails, even on a plan that would pass any terminal state.
    out.never = bot.run('compound', { name: 'probe', phases: [{ do: 'move', at: [113, 180], name: 'walk' }, { do: 'wait', name: 'never ends', timeout: 2 }, { do: 'extract' }] }, { seed: 3 });
    out.ghost = bot.run('compound', { name: 'win', phases: [{ do: 'pickup', name: 'nothing there', id: 'nothing', timeout: 3 }] }, { seed: 3 });
    out.planEnd = bot.run('compound', { name: 'probe', stay: true, phases: [{ do: 'wait', t: 1 }] }, { seed: 3 });
    out.limit = bot.run('compound', { name: 'probe', limit: 4, phases: [{ do: 'wait', name: 'long wait', t: 60 }, { do: 'extract' }] }, { seed: 3 });
    // A throw in the real hudTick: it writes to the clock, and the clock is gone.
    const clock = document.querySelector('#clock'); clock.id = 'clockGone';
    out.thrown = bot.run('compound', 'win', { seed: 3 });
    clock.id = 'clock';
    // A plan that uses every kind of phase. Stays, because the colonel may well get away from it.
    out.kit = bot.run('compound', { name: 'kit', stay: true, squad: tough({ 0: { gear: 'deck' } }), phases: [
      { do: 'enter', name: 'in the van', car: () => w.MS.van, timeout: 10 },
      { do: 'drive', name: 'to the gate', at: [113, 165], timeout: 20 },
      { do: 'enter', name: 'out', leave: true, timeout: 5 },
      { do: 'link', name: 'roadside', uplink: 'ROADSIDE', timeout: 20 },
      { do: 'hack', name: 'south gate', node: 'SOUTH GATE', timeout: 15 },
      { do: 'unlink', name: 'leave roadside' },
      { do: 'wait', name: 'breathe', t: 1 },
      { do: 'clear', name: 'gate guards', at: [113, 146], r: 12, timeout: 40 },
      // Supply a unique test drop so guard loot cannot satisfy the pickup phase.
      { do: 'call', name: 'drop test weapon', fn: () => { w.pickups.push({ id: 'launcher', x: 152.5, z: 75, mag: 1, res: 2, spin: 0 }); } },
      { do: 'move', name: 'motor pool', at: [146, 80], timeout: 60 },
      { do: 'pickup', name: 'launcher', id: 'launcher', timeout: 20 },
      { do: 'attack', name: 'a guard', target: () => w.people.find((p) => p.kind === 'militia' && !p.dead), timeout: 60 },
      { do: 'call', name: 'done', fn: () => { out.launcher = w.agents.some((a) => a.slots.includes('launcher')); w.endMission('abort'); } },
    ], expect: ['abort'] }, { seed: 4 });
    // Guards first: alive, they can shoot her dead before the jacker's next move.
    out.jack = bot.run('halden', { name: 'jack', squad: squad({ 0: { w2: 'jack', gear: 'deck' } }), expect: ['abort'], phases: [
      { do: 'clear', name: 'her guards', at: () => [w.target.x, w.target.z], r: 12, timeout: 90 },
      { do: 'jack', name: 'persuade', timeout: 60 },
      { do: 'wait', name: 'walk on', t: 1 },
      { do: 'call', fn: () => { out.jackSlot = w.agents[0].cur; w.endMission('abort'); } },
    ] }, { seed: 4 });
    // Generic vandal, needing no plan: a contract that can't be finished fails, one that can reaches a terminal state.
    out.vandal = bot.run('warrens', 'vandal', { seed: 2 });
    // Filming leaves the run alone, in a fight with blasts on a city map.
    const fight = { name: 'vandal', stay: true, limit: 40, phases: bot.VANDAL.phases };
    out.plain = bot.run('halden', fight, { seed: 5 });
    out.filmed = bot.run('halden', fight, { seed: 5, film: true }); out.filmedFrames = bot.frameCount();
    out.again = bot.run('halden', fight, { seed: 6 });
    out.saveKept = before === JSON.stringify(w.SAVE.agents) + w.SAVE.cash;
    return out;
  });
  const { never, ghost, planEnd, limit, thrown, kit, jack, vandal, plain, filmed, again } = res;
  expect(never.result === 'timeout' && !never.pass, 'a timeout counts as a failure, got ' + never.result);
  expect(never.stuckPhase && never.stuckPhase.phase === 'never ends' && never.stuckPhase.index === 1, 'the stuck phase names itself, got ' + JSON.stringify(never.stuckPhase));
  expect(never.finalPositions && never.finalPositions.squad.length === 4 && Array.isArray(never.finalPositions.squad[0].at), 'a timeout records final positions');
  expect(ghost.result === 'timeout' && !ghost.pass && ghost.stuckPhase.phase === 'nothing there', 'a win plan that times out fails');
  expect(planEnd.result === 'timeout' && planEnd.stuckPhase.phase === 'end of plan', 'a plan that ends with the mission open times out, got ' + JSON.stringify(planEnd.stuckPhase));
  expect(limit.result === 'timeout' && limit.stuckPhase.phase === 'long wait', 'the run limit names the phase it caught, got ' + JSON.stringify(limit.stuckPhase));
  expect(thrown.result === 'error' && !thrown.pass && /textContent/.test(thrown.error), 'a throw in hudTick fails the run, got ' + thrown.result + ' ' + thrown.error);

  expect(kit.pass, 'every phase kind runs: ' + kit.result + ' ' + JSON.stringify(kit.stuckPhase) + ' ' + kit.say.slice(-4).join(' / '));
  expect(kit.stats.hacks === 1 && res.launcher, 'the kit hacked once and picked up the launcher');
  expect(jack.pass && jack.stats.jacked === 1 && res.jackSlot === 0, 'jack persuades, then the jacker holds a gun again: ' + jack.result + ' ' + JSON.stringify(jack.stuckPhase));
  expect(['win', 'fail', 'dead'].includes(vandal.result) && vandal.pass && vandal.agentsLost === 0, 'vandal reaches a terminal state with every agent alive, got ' + vandal.result);

  log('film hash ' + plain.hash + ' // ' + res.filmedFrames + ' frames, ' + filmed.stats.shots + ' shots');
  expect(filmed.hash === plain.hash, 'a filmed run has the hash of an unfilmed one, ' + filmed.hash + ' and ' + plain.hash);
  expect(again.hash !== plain.hash, 'another seed gives another hash');
  expect(res.filmedFrames > 5 && plain.stats.shots > 0, 'the filmed run saw a fight');
  expect(res.saveKept, 'the save comes back after every run');
  const costs = [rec, kit, vandal, plain].map((r) => r.ms);
  log('ms per simulated s: ' + costs.map((m) => m.perSimS + ' (bot ' + m.botPerSimS + ')').join(', '));
  expect(costs.every((m) => m.botPerSimS < 5), 'the harness costs under 5 ms per simulated second');

  // runTo stops at the start of a phase and holds it through real frames, for a test to look around.
  const to = await ev(() => { const w = window.__wetwire, r = w.bot.runTo('compound', 'rusk'); return { r, time: w.time, state: w.state }; });
  expect(to.r.reached && to.state === 'play' && to.time > 5, 'runTo reached the phase, got ' + JSON.stringify(to));
  await page.waitForTimeout(300);
  const held = await ev(() => { const w = window.__wetwire, t = w.time; w.bot.release(); return { t, state: w.state, cash: w.SAVE.cash }; });
  expect(held.t === to.time && held.state === 'lost', 'runTo pauses, release ends it, got ' + JSON.stringify(held) + ' from ' + to.time);
  const missing = await ev(() => { const r = window.__wetwire.bot.runTo('compound', 'no such phase', 'win', { limit: 2 }); return r; });
  expect(!missing.reached && missing.record.result === 'timeout', 'runTo to a phase it never meets says so');
};
