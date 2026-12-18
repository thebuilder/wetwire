// Same seed, same run: the mission harness and every state hash in the level gate stand on this.
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Every direct Math.random left in src, and why it may stay. Anything new on a gameplay path goes through R.
const COSMETIC = {
  'core.ts': 2, // entropy for R at load, so play varies unless seeded; Cr, the drawing-only helper
  'engine.ts': 3, // sfx variant, playback rate, and the comment saying why
  'models.ts': 5, // per-instance rain and star seeds, sent to the GPU at load
  'terminal/wordmark.ts': 10, // title intro sparks
};
const DRAWING = ['present.ts', 'hud.ts', 'maps.ts']; // no code here may draw from the simulation stream
const src = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src');
const countRandom = () => {
  const out = {};
  for (const f of readdirSync(src, { recursive: true })) {
    if (!f.endsWith('.ts')) continue;
    const n = (readFileSync(join(src, f), 'utf8').match(/Math\.random\b/g) || []).length;
    if (n) out[f.replace(/\\/g, '/')] = n;
  }
  return out;
};

export default async ({ ev, expect, log, page }) => {
  const found = countRandom();
  expect(JSON.stringify(Object.entries(found).sort()) === JSON.stringify(Object.entries(COSMETIC).sort()),
    'direct Math.random calls are the listed cosmetic ones, found ' + JSON.stringify(found));
  for (const f of DRAWING) expect(!/\bR(r|pick)?\(/.test(readFileSync(join(src, f), 'utf8')), f + ' uses R, use Cr');

  // A scripted fight: walk at the target and shoot it, a far blast scares a crowd so the unforced scream path runs, a near one hurts the squad. at(tick) hooks in mid-run.
  await ev(() => {
    const w = window.__wetwire, base = JSON.stringify(w.SAVE);
    const mixer = () => { let h = 0x811c9dc5; const f = (v) => { h = Math.imul(h ^ (v | 0), 16777619); }; f.val = () => h >>> 0; return f; };
    const strHash = (f, s) => { for (let i = 0; i < s.length; i++) f(s.charCodeAt(i)); };
    const fold = (f) => {
      for (const p of w.people) { f(p.id); f(p.x * 1000); f(p.z * 1000); f(p.hp * 100); f(p.dead ? 1 : 0); strHash(f, p.state || ''); }
      for (const c of w.cars) { f(c.id); f(c.x * 1000); f(c.z * 1000); f(c.hp * 100); f(c.wreck ? 1 : 0); }
      for (const t of w.turrets) { f(t.hp * 100); f(t.dead ? 1 : 0); }
      f(w.fires.length); f(w.heat * 100); f(w.time * 1000); f(w.missionT * 1000);
      for (const v of Object.values(w.stats)) f(v);
      for (const o of w.MS.objs) strHash(f, o.st);
      f(w.rngState());
    };
    const begin = (id, seed) => {
      w.SAVE = JSON.parse(base);
      w.SAVE.agents.forEach((a) => { a.deploy = a.alive; });
      w.seed(seed);
      w.startMission(w.MISSIONS.find((m) => m.id === id));
      return { f: mixer(), n: 0, id, seed };
    };
    const advance = (r, ticks, at) => {
      for (let end = r.n + ticks; r.n < end && w.state === 'play'; r.n++) {
        const live = w.agents.filter((a) => !a.dead);
        if (live.length) w.camT.set(live.reduce((s, a) => s + a.x, 0) / live.length, 0, live.reduce((s, a) => s + a.z, 0) / live.length);
        if (r.n % 15 === 0 && w.target && !w.target.dead) {
          for (const a of live) a.ftarget = w.target;
          if (r.n % 90 === 0) w.cmdMove(w.target.x, w.target.z, true);
        }
        if (r.n === 60) { const c = w.people.find((p) => p.fac === 'civ' && !p.dead); if (c) w.explode(c.x + 8, c.z, 1, 1, null, false); }
        if (r.n === 150 && live.length) w.explode(live[0].x + 7, live[0].z + 7, 5, 60, live[0], false);
        if (at) at(r.n);
        w.step(1 / 30);
        if (r.n % 10 === 0) fold(r.f);
      }
    };
    const finish = (r) => {
      fold(r.f);
      if (w.state === 'play') w.endMission('abort');
      strHash(r.f, w.MS.end.res); r.f(w.MS.end.total); r.f(w.SAVE.cash);
      for (const m of w.sayLog) strHash(r.f, m.msg);
      return { hash: r.f.val(), res: w.MS.end.res, shots: w.stats.shots, down: w.people.filter((p) => p.dead).length, wrecks: w.cars.filter((c) => c.wreck).length };
    };
    window.__det = { w, begin, advance, finish, run: (id, seed, ticks, at) => { const r = begin(id, seed); advance(r, ticks, at); return finish(r); } };
    w.setFastEnd(true);
  });

  // One seed three times in one synchronous evaluate, on every map type, and another seed must differ.
  const same = await ev(() => {
    const { w, run } = window.__det, out = {};
    for (const { id } of w.MISSIONS) {
      // The van only reaches the south quay on the second half of its circuit.
      const ticks = id === 'courier' ? 1500 : 900;
      out[id] = [run(id, 7, ticks), run(id, 7, ticks), run(id, 7, ticks), run(id, 8, ticks)];
    }
    return out;
  });
  for (const [id, r] of Object.entries(same)) {
    log(id + ' ' + r[0].hash + ' shots ' + r[0].shots + ' down ' + r[0].down + ' wrecks ' + r[0].wrecks + ' // seed 8 ' + r[3].hash);
    expect(r[0].hash === r[1].hash && r[1].hash === r[2].hash, id + ': one seed gives one hash, got ' + r.slice(0, 3).map((x) => x.hash));
    expect(r[3].hash !== r[0].hash, id + ': another seed gives another hash');
  }
  // smoke check on the fight script above: retune it if a map change starves it, this is not a determinism failure
  expect(Object.values(same).reduce((n, r) => n + r[0].shots, 0) > 50 && Object.values(same).every((r) => r[0].shots > 0 && (r[0].down > 0 || r[0].shots > 20)), 'the runs saw real combat');

  // The stream itself: a save and restore round trips, burning numbers without one changes the run.
  const round = await ev(() => {
    const { w, run } = window.__det, ticks = 450;
    const plain = run('varga', 11, ticks);
    w.seed(5); const a = [w.R(), w.R(), w.R()]; w.seed(5); const b = [w.R(), w.R(), w.R()];
    const s = w.rngState(); const c = [w.R(), w.R()]; w.setRngState(s); const d = [w.R(), w.R()];
    const burnSaved = run('varga', 11, ticks, (n) => { if (n === 200) { const k = w.rngState(); for (let i = 0; i < 7; i++) w.R(); w.setRngState(k); } });
    const burnBare = run('varga', 11, ticks, (n) => { if (n === 200) for (let i = 0; i < 7; i++) w.R(); });
    return { plain: plain.hash, wrecks: plain.wrecks, seq: a.join() === b.join(), rt: c.join() === d.join(), burnSaved: burnSaved.hash, burnBare: burnBare.hash };
  });
  expect(round.seq, 'seed replays the same numbers');
  expect(round.rt, 'setRngState replays the same numbers');
  expect(round.burnSaved === round.plain, 'numbers drawn inside a save and restore leave no mark');
  expect(round.burnBare !== round.plain, 'numbers drawn outside one change the run, so the hash can see it');

  // Drawing mid-run, just after the blast so camera shake is live: saved and restored, and bare, match no drawing at all.
  const render = await ev(() => {
    const { w, run } = window.__det, ticks = 300, moved = [];
    const draw = () => { w.renderFrame(); w.hudTick(); w.drawScanner(); };
    const plain = run('varga', 12, ticks);
    const saved = run('varga', 12, ticks, (n) => { if (n === 155 || n === 200) { const k = w.rngState(); draw(); w.setRngState(k); } });
    const bare = run('varga', 12, ticks, (n) => { if (n === 155 || n === 200) { const k = w.rngState(); draw(); moved.push(k !== w.rngState()); } });
    return { plain: plain.hash, saved: saved.hash, bare: bare.hash, moved };
  });
  expect(render.saved === render.plain, 'renderFrame inside a save and restore leaves the hash alone');
  expect(render.bare === render.plain, 'drawing alone leaves the hash alone');
  expect(!render.moved.includes(true), 'drawing draws nothing from the simulation streams');

  // A run split across evaluates for a screenshot: the frame loop runs in the gap, and pause holds the simulation.
  const whole = await ev(() => window.__det.run('courier', 13, 600).hash);
  const t0 = await ev(() => { const d = window.__det; d.split = d.begin('courier', 13); d.advance(d.split, 300); d.w.setPause(true); return d.w.time; });
  await page.waitForTimeout(400);
  const t1 = await ev(() => window.__wetwire.time);
  expect(t1 === t0, 'pause holds the clock through real frames, ' + t0 + ' became ' + t1);
  const split = await ev(() => { const d = window.__det; d.w.setPause(false); d.advance(d.split, 300); return d.finish(d.split).hash; });
  expect(split === whole, 'a paused gap for real frames leaves the hash alone');

  // Fast end: results stay readable and nothing fires later to tear down the next run. Slowest timer is 2.2 s.
  const ended = await ev(() => {
    const { w, begin } = window.__det; begin('compound', 14);
    for (const a of w.agents) a.hp = 0, a.dead = true;
    w.step(1 / 30);
    return { state: w.state, res: w.MS.end && w.MS.end.res };
  });
  expect(ended.state === 'lost' && ended.res === 'dead', 'a wiped squad ends the run at once, got ' + JSON.stringify(ended));
  await page.waitForTimeout(2600);
  const after = await ev(() => { const w = window.__wetwire; return { state: w.state, res: w.MS.end && w.MS.end.res, level: w.MS.def && w.MS.def.id, term: !document.querySelector('#termS').hidden }; });
  expect(after.state === 'lost' && after.res === 'dead' && after.level === 'compound' && !after.term, 'nothing tore the run down, got ' + JSON.stringify(after));

  // Exposures the harness builds on, and the normal end still reaches the debrief.
  const ex = await ev(() => {
    const w = window.__wetwire;
    w.setFastEnd(false);
    const said = w.sayLog.map((m) => m.msg);
    w.seed(15); w.startMission(w.MISSIONS.find((m) => m.id === 'courier'));
    return { said, types: ['seed', 'rngState', 'setRngState', 'setFastEnd', 'setPause', 'Geo', 'renderFrame', 'hudTick', 'drawScanner'].filter((k) => typeof w[k] !== 'function'),
      stats: typeof w.stats.shots, turrets: Array.isArray(w.turrets), first: w.sayLog[0] && w.sayLog[0].msg };
  });
  expect(!ex.types.length, 'missing exposures: ' + ex.types);
  expect(ex.stats === 'number' && ex.turrets, 'stats and turrets read through');
  expect(/SQUAD DEPLOYED/.test(ex.first), 'the say log starts with the deploy line, got ' + ex.first);
  await ev(() => window.__wetwire.endMission('abort'));
  await page.waitForFunction(() => window.__wetwire.state === 'menu', null, { timeout: 5000 });
};
