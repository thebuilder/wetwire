// Group move orders: agents take the nearest slots and don't walk through each other.
export default async ({ ev, expect, log }) => {
  const r = await ev(() => {
    const w = window.__wetwire, M = w.MISSIONS.find((m) => m.id === 'compound');
    w.startMission(M);
    const a = w.agents, cx = a[0].x, cz = a[0].z;
    // flip the formation, as a player does turning the squad back on itself
    const go = (x, z) => w.cmdMove(x, z, false);
    let closest = 1e9, sum = 0, n = 0, moved = 0;
    const measure = () => {
      for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) { const d = Math.hypot(a[i].x - a[j].x, a[i].z - a[j].z); closest = Math.min(closest, d); sum += d; n++; }
    };
    for (const [dx, dz] of [[-5, 0], [5, 0], [0, 5], [-3, -3]]) {
      go(cx + dx, cz + dz);
      for (let i = 0; i < 90; i++) { w.step(1 / 30); if (i > 15) measure(); }
    }
    for (const x of a) moved += Math.hypot(x.x - cx, x.z - cz);
    // everyone ordered at once to the same spot from a clump still spreads out
    for (const x of a) { x.x = cx + Math.random() * 0.1; x.z = cz + Math.random() * 0.1; x.path = null; }
    for (let i = 0; i < 60; i++) w.step(1 / 30);
    let spread = 1e9; for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) spread = Math.min(spread, Math.hypot(a[i].x - a[j].x, a[i].z - a[j].z));
    w.endMission('abort');
    return { closest, moved, spread };
  });
  log(JSON.stringify(r));
  expect(r.moved > 1, 'the squad actually moved');
  expect(r.closest > 0.5, 'agents keep apart while moving, closest ' + r.closest.toFixed(2) + ' m');
  expect(r.spread > 0.6, 'a clump spreads out, closest ' + r.spread.toFixed(2) + ' m');
};
