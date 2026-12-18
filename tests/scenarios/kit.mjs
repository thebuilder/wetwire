// The connection kit in src/city_fns.ts, on real ground: cable, heightAt, pipeRun, powerLine, and the fence runs that end in a post.
import { installLint, lintLevel } from '../floaters.mjs';

const LEVELS = ['compound', 'downtown', 'docks', 'campus', 'warrens', 'airfield'];
const YAWS = [1, 3, 5, 7].map((k) => k * Math.PI / 4);

export default async ({ ev, shot, log, expect }) => {
  await ev(installLint);
  const load = (id) => ev((id) => { const w = window.__wetwire; w.SAVE.agents.forEach((a) => a.deploy = a.alive); w.startMission(w.MISSIONS.find((m) => m.level === id)); }, id);

  // Docks, out past the bounds: anchors a test can put anywhere.
  await load('docks');
  const before = await ev(lintLevel);
  const c = await ev(() => {
    const w = window.__wetwire, G = w.G, C = [0.3, 0.3, 0.3], A = [0, 0, 0, 0], out = {};
    G.tag = 'kit';
    w.solid(300, 0, 300, 302, 4, 302, C, A); w.solid(310, 0, 300, 312, 6, 302, C, A);
    out.top = w.heightAt(301, 301); out.under = w.heightAt(301, 301, 3); out.beside = w.heightAt(305, 301); out.sea = w.heightAt(205, 20);
    const p0 = G.p.length;
    w.cable([301, 3, 301], [311, 5, 301], 0.4);
    out.drew = G.p.length > p0; out.tag = G.tag;
    w.cable([301, 1, 301], [311, 1, 301]); // taut
    w.cable([301, 0.5, 300.5], [301, 3.5, 300.5]); // straight up, inside one box
    const refuses = (f) => { const n = G.p.length; let msg = ''; try { f(); } catch (e) { msg = e.message; } return { msg, clean: G.p.length === n && G.tag === 'kit' }; };
    out.farEnd = refuses(() => w.cable([301, 3, 301], [320, 5, 301]));
    out.nearEnd = refuses(() => w.cable([320, 5, 301], [301, 3, 301]));
    out.overRoof = refuses(() => w.cable([301, 3, 301], [311, 7, 301]));
    out.pipeEnd = refuses(() => w.pipeRun([[301, 301], [320, 301]], 3, 0.15));
    out.pipeDiag = refuses(() => w.pipeRun([[301, 301], [311, 311]], 3, 0.15));
    out.pipeThin = refuses(() => w.pipeRun([[301, 301], [311, 301]], 3, 0.05));
    w.setKitStrict(false);
    out.shipped = refuses(() => w.cable([301, 3, 301], [320, 5, 301]));
    w.setKitStrict(true);
    return out;
  });
  expect(c.top === 4, 'heightAt is the box top, ' + c.top);
  expect(c.under === 0, 'heightAt under a height skips the box, ' + c.under);
  expect(c.beside === c.under, 'heightAt beside the box is the ground, ' + c.beside);
  expect(await ev(() => window.__wetwire.WATER_Y) === c.sea, 'heightAt over the sea is the water, ' + c.sea);
  expect(c.drew && c.tag === 'kit', 'a cable into two boxes draws and hands the tag back');
  for (const k of ['farEnd', 'nearEnd', 'overRoof', 'pipeEnd', 'pipeDiag', 'pipeThin']) { expect(c[k].msg, k + ' throws'); expect(c[k].clean, k + ' draws nothing'); }
  expect(!c.shipped.msg && c.shipped.clean, 'the shipped game leaves a bad cable out, without a throw');
  log(c.farEnd.msg);

  // Posts, on the quay at z 12 and 16: pavement, Quay Rd, the sea, then a run over a low container and one with a bend.
  const p = await ev(() => {
    const w = window.__wetwire, C = [0.3, 0.3, 0.3], A = [0, 0, 0, 0], y = 4, r = 0.15;
    w.solid(177, 0, 11, 178, 5, 13, C, A); w.solid(214, -1, 11, 216, 5, 13, C, A); // 36 m apart
    const shore = w.pipeRun([[177.5, 12], [215, 12]], y, r);
    w.solid(177, 0, 15, 178, 5, 17, C, A); w.solid(181, 0, 15, 192, 2.6, 17, C, A); w.solid(195, 0, 15, 196, 5, 17, C, A);
    const roof = w.pipeRun([[177.5, 16], [195.5, 16]], y, r);
    w.solid(177, 0, 19, 178, 5, 21, C, A); w.solid(179, 0, 26, 180, 5, 27, C, A);
    const bent = w.pipeRun([[177.5, 20], [179.5, 20], [179.5, 26.5]], y, r);
    const low = w.pipeRun([[177.5, 20.2], [177.9, 20.2]], 1, 0.15); // inside its box: nothing to hold up
    const rec = w.G.rec.filter((q) => q.t === 'box');
    const planted = (q) => rec.find((b) => b.bb[3] - b.bb[0] <= 0.21 && b.bb[5] - b.bb[2] <= 0.21 && b.bb[4] === y && q[0] >= b.bb[0] && q[0] <= b.bb[3] && q[2] >= b.bb[2] && q[2] <= b.bb[5] && b.bb[1] === q[1]);
    const row = (q) => ({ x: q[0], z: q[2], foot: q[1], ground: w.groundY(q[0], q[2]), drawn: !!planted(q) });
    return { shore: shore.map(row), roof: roof.map(row), bent: bent.map(row), low: low.length, WATER_Y: w.WATER_Y };
  });
  log('shore posts ' + p.shore.map((q) => q.x.toFixed(1) + ':' + q.foot).join(' '));
  log('roof posts ' + p.roof.map((q) => q.x.toFixed(1) + ':' + q.foot).join(' '));
  log('bent posts ' + p.bent.map((q) => q.x.toFixed(1) + ',' + q.z.toFixed(1) + ':' + q.foot).join(' '));
  for (const q of [...p.shore, ...p.roof, ...p.bent]) expect(q.drawn, 'a box stands at the post at ' + q.x + ',' + q.z + ' from its foot to the pipe');
  const gaps = [178, ...p.shore.map((q) => q.x), 214].map((x, i, a) => i ? x - a[i - 1] : 0);
  expect(Math.max(...gaps) <= 8, 'posts 8 m apart at most, ' + gaps.map((g) => g.toFixed(1)));
  const on = (l, f) => l.filter(f);
  expect(on(p.shore, (q) => q.x > 181 && q.x < 193).length && on(p.shore, (q) => q.x > 181 && q.x < 193).every((q) => q.foot === 0), 'a post on the road stands at 0');
  const wet = on(p.shore, (q) => q.x > 196);
  expect(wet.length >= 2 && wet.every((q) => q.foot < p.WATER_Y), 'a post in the sea goes below the water');
  const lid = on(p.roof, (q) => q.x > 181 && q.x < 192);
  expect(lid.length && lid.every((q) => q.foot === 2.6), 'a post over a container stands on it, ' + lid.map((q) => q.foot));
  expect(p.bent.length === 1 && p.bent[0].x === 179.5 && p.bent[0].z === 20, 'a free bend has a post');
  expect(p.bent[0].foot === p.bent[0].ground && Math.abs(p.bent[0].foot - 0.15) < 0.001, 'a post on the pavement stands on the pavement, ' + p.bent[0].foot);
  expect(p.low === 0, 'a pipe inside its box has no posts');

  // A line of poles: one on the ground, one on a roof, one in the sea, a landing on a box, a corner. No wire ends free and the tag survives.
  const pl = await ev(() => {
    const w = window.__wetwire, C = [0.3, 0.3, 0.3], A = [0, 0, 0, 0];
    w.solid(320, 0, 300, 326, 3, 306, C, A); w.solid(340, 0, 300, 341, 9, 301, C, A);
    const rec = w.G.rec.length, tops = w.powerLine([[300, 310], [323, 303], [331, 303], [331, 290], [340.5, 7, 300.5]], 6);
    const sea = w.powerLine([[190, 10], [205, 10]], 6);
    return { tops, sea, tag: w.G.tag, parts: w.G.rec.slice(rec).filter((q) => q.tag === 'wire').length };
  });
  expect(pl.tops.length === 4, 'a pole at each [x, z], none at the landing, ' + pl.tops.length);
  expect(pl.tops[0][1] === 6 && pl.tops[1][1] === 9, 'poles stand on what is there: ground, then a 3 m roof, ' + pl.tops.map((t) => t[1]));
  expect(pl.sea[1][1] === 6, 'a pole in the sea has its top where it would on land, ' + pl.sea[1][1]);
  expect(pl.tag === 'kit', 'powerLine hands the tag back');
  expect(pl.parts === 60, 'two wires of six lengths on five spans, ' + pl.parts);

  const r = await ev(lintLevel), added = (l, b) => l.filter((f) => !b.some((o) => o.bb.join() === f.bb.join()));
  expect(!added(r.floaters, before.floaters).length, 'kit parts are not floaters, ' + JSON.stringify(added(r.floaters, before.floaters).slice(0, 3)));
  expect(!added(r.free, before.free).length, 'kit parts have no free ends, ' + JSON.stringify(added(r.free, before.free).slice(0, 3)));
  expect(r.wires && r.wires.free === 0 && r.wires.ends > 0, 'no wire end is free, ' + JSON.stringify(r.wires));
  log('lint wires ' + JSON.stringify(r.wires));

  // Every run of fence on every map ends in a post, and the lint's fence entries stay gone.
  for (const id of LEVELS) {
    await load(id);
    const f = await ev(() => {
      const rec = window.__wetwire.G.rec.filter((q) => q.t === 'box'), bbs = rec.map((q) => q.bb), near = (a, b) => Math.abs(a - b) < 1e-6;
      const rails = bbs.filter((b) => near(b[1], 2.7) && near(b[4], 2.92) && (near(b[5] - b[2], 0.24) || near(b[3] - b[0], 0.24)));
      const posts = bbs.filter((b) => near(b[1], 0) && near(b[4], 3) && near(b[3] - b[0], 0.14) && near(b[5] - b[2], 0.14));
      const bare = [];
      for (const b of rails) {
        const alongX = near(b[5] - b[2], 0.24), ends = alongX ? [[b[0], (b[2] + b[5]) / 2], [b[3], (b[2] + b[5]) / 2]] : [[(b[0] + b[3]) / 2, b[2]], [(b[0] + b[3]) / 2, b[5]]];
        for (const [x, z] of ends) if (!posts.some((p) => x >= p[0] - 1e-6 && x <= p[3] + 1e-6 && z >= p[2] - 1e-6 && z <= p[5] + 1e-6)) bare.push([x, z]);
      }
      return { rails: rails.length, bare };
    });
    log(id + ': ' + f.rails + ' fence runs');
    expect(!f.bare.length, id + ' fence runs end in a post, not at ' + JSON.stringify(f.bare.slice(0, 4)));
    if (id === 'docks' || id === 'airfield') expect(f.rails > 0, id + ' has fence runs');
    const l = await ev(lintLevel);
    expect(!l.free.some((e) => /fence|factory|fuelfarm/.test(e.tag)), id + ' has no fence overhang in the lint, ' + JSON.stringify(l.free.filter((e) => /fence|factory|fuelfarm/.test(e.tag))));
  }

  // How it reads: the kit built into the docks and drawn, from all four yaws.
  await ev(() => {
    const w = window.__wetwire, C = [0.3, 0.32, 0.34], A = [0, 0, 0, 0], L = w.LEVELS.docks;
    w.FEATURES.kitdemo = () => {
      w.solid(177, 0, 9, 179, 5, 13, C, A); w.solid(214, -1, 9, 216, 5, 13, C, A);
      w.pipeRun([[178, 11], [215, 11]], 4, 0.15);
      w.solid(177, 0, 21, 180, 6, 25, C, A); w.solid(198, -1, 21, 201, 6, 25, C, A);
      w.cable([178.5, 5.5, 23], [199.5, 5.5, 23], 0.8); w.cable([178.5, 4.5, 24], [199.5, 3, 24]);
      w.powerLine([[182, 34], [182, 18], [194, 18], [199.5, 5, 22]], 7);
    };
    L.features.push({ type: 'kitdemo' });
    w.seed(1); Object.assign(w.CFG, { zoom: 2, cut: false });
    w.startMission(w.MISSIONS.find((q) => q.level === 'docks'));
    for (let i = 0; i < 10; i++) w.step(1 / 30);
    w.setPause(true); L.features.pop();
    document.head.insertAdjacentHTML('beforeend', '<style>#hud, #tip, #ov { display: none !important; }</style>');
  });
  for (const yaw of YAWS) {
    await ev(([yaw]) => { const w = window.__wetwire; w.camT.set(190, 0, 20); w.camYaw = yaw; w.resize(); return new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res))); }, [yaw]);
    await shot('y' + Math.round(yaw * 180 / Math.PI));
  }
};
