// Every mission loads and runs for 8 simulated seconds with a living city.
export default async ({ ev, shot, log, expect }) => {
  const ids = await ev(() => window.__wetwire.MISSIONS.map((m) => m.id));
  for (const id of ids) {
    const r = await ev((id) => {
      const w = window.__wetwire; w.SAVE.agents.forEach((a) => a.deploy = a.alive);
      w.startMission(w.MISSIONS.find((m) => m.id === id));
      if (id === 'halden') {
        // Follow the initial camera ray (45° yaw, 30° elevation) from each chest.
        for (const a of w.agents) for (let d=.25; d<30; d+=.25) {
          const offset = d / Math.SQRT2;
          const y = w.groundY(a.x,a.z) + 1 + d * Math.tan(Math.PI/6);
          if (w.heightAt(a.x+offset,a.z+offset)>y) throw new Error(a.name+' hidden at campus spawn');
        }
      }
      for (let i = 0; i < 30 * 8; i++) w.step(1 / 30);
      return { kind: w.WORLD.kind, state: w.state, agents: w.agents.filter((a) => !a.dead).length, civ: w.people.filter((p) => p.kind === 'civ').length, cars: w.cars.length, target: !!w.target };
    }, id);
    log(id, JSON.stringify(r));
    expect(r.state === 'play', id + ' still playing');
    expect(r.agents > 0, id + ' has living agents');
    expect(r.target, id + ' has a target');
    await shot(id);
  }
  // Quay cranes stand on land and straddle the road rather than planting a leg in it.
  const legs = await ev(() => {
    const w = window.__wetwire, L = w.LEVELS.docks || w.LEVEL;
    const seg = (p, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t); };
    const out = [];
    for (const c of L.features.filter((f) => f.type === 'crane')) for (const du of [0, -(c.back || 14)]) for (const dv of [-3, 3]) {
      const p = c.ax === 'x' ? [c.x + du, c.z + dv] : [c.x + dv, c.z + du];
      const water = (L.voids || []).some((v) => p[0] > v[0] && p[1] > v[1] && p[0] < v[2] && p[1] < v[3]);
      let road = 1e9; for (const r of L.roads) for (let i = 0; i + 1 < r.pts.length; i++) road = Math.min(road, seg(p, r.pts[i], r.pts[i + 1]) - r.w / 2);
      out.push({ p, water, road });
    }
    return out;
  });
  expect(legs.length === 16, 'found the crane legs, ' + legs.length);
  for (const l of legs) { expect(!l.water, 'crane leg at ' + l.p + ' on land'); expect(l.road > 0.5, 'crane leg at ' + l.p + ' clear of the road, ' + l.road.toFixed(1) + ' m'); }
};
