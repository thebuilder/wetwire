// LEVEL_PLAN rule 9: what a contract's first sight names must project on screen at t=0, at default zoom and yaw, or within a stated
// time if it moves. An object is at: [x, z] or who: (w) => a person or car, with h, metres above the ground that must fit as well.
// within: seconds the squad and camera stay put while the object may come into view; it must do so on every seed in SEEDS.
// A row warns until the item that redesigns the contract ports it and sets hard: true. With clear: true an object under a panel fails it too.
// FIRSTSIGHT_FAR=1 node tests/run.mjs firstsight   puts a far object in a hard row, to see a failure.
const VIEW = { width: 1280, height: 720 }, ZOOM = 2, YAW = Math.PI / 4, SEEDS = [1, 2, 3];
const PANELS = { squadP: 'squad panel', contractP: 'contract panel', scanW: 'scanner', actions: 'action bar' };

const TABLE = {
  compound: { hard: true, clear: true, objects: [
    { name: 'south gate', at: [113, 150], h: 2.7 },
    { name: 'west gate guard', who: (w) => w.people.find((p) => p.kind === 'militia' && p.postX === 110), h: 1.8 },
    { name: 'east gate guard', who: (w) => w.people.find((p) => p.kind === 'militia' && p.postX === 116.5), h: 1.8 },
  ] },
  courier: { objects: [{ name: 'Pier 4', at: [150, 196], h: 0 }, { name: 'barge', at: [156, 204], h: 0 }] },
  halden: { objects: [
    { name: 'Dr. Halden', who: (w) => w.target, h: 1.8 },
    { name: 'first guard', who: (w) => w.people.filter((p) => p.guard === w.target)[0], h: 1.8 },
    { name: 'second guard', who: (w) => w.people.filter((p) => p.guard === w.target)[1], h: 1.8 },
    { name: 'path lamp', at: [113, 178], h: 5 },
  ] },
  varga: { objects: [{ name: 'limo', who: (w) => w.target, h: 1.5, within: 55 }] },
  // The plan already has the Hulk off screen at t=0. Its item either moves something or takes this row out, as Decision 26 says.
  warrens: { objects: [{ name: 'junk bridge', at: [40, 182], h: 0 }, { name: "Hulk's west end", at: [66, 182], h: 0 }] },
  deadair:{objects:[{name:'Service box',at:[136,195],h:1.8}]},
  bridge:{hard:true,objects:[{name:'Winch',at:[54,63],h:1.8}]},
  archive:{hard:true,objects:[{name:'Delivery van',at:[23,96],h:2}]},
  severance:{hard:true,objects:[{name:'Switchyard',at:[48,85],h:2}]},
  cryo:{hard:true,objects:[{name:'Reception',at:[39,85],h:2}]},
  airfield: { objects: [{ name: 'NW fuel tank', at: [191.5, 183.5], h: 3 }, { name: 'NE fuel tank', at: [210.5, 183.5], h: 3 }] },
};
if (process.env.FIRSTSIGHT_FAR) TABLE.compound.objects.push({ name: 'far object', at: [113, 10], h: 0 });

// Starts the contract and projects its objects. toScreen reads vecCam, which only moves in the frame loop, hence the two frames.
// With watch, steps the sim until each object has been in view or its within has run out. Nothing moves the camera meanwhile.
const look = (ev, id, objects, seed, watch) => ev(async ({ id, objects, seed, watch, panelIds }) => {
  const w = window.__wetwire, frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  w.SAVE.agents.forEach((a) => a.deploy = a.alive); w.seed(seed);
  w.startMission(w.MISSIONS.find((m) => m.id === id));
  const list = objects.map((o) => ({ ...o, ent: o.who && (0, eval)('(' + o.who + ')')(w) }));
  // Read now: the frame loop steps the sim as soon as this yields.
  for (const o of list) o.t0 = o.ent ? [o.ent.x, o.ent.z] : o.at;
  await frames();
  const point = (x, y, z) => { const s = [0, 0, 0]; w.toScreen(x, y, z, s); return [Math.round(s[0]), Math.round(s[1])]; };
  const project = ([x, z], h) => { const g = w.groundY(x, z); return { foot: point(x, g, z), top: point(x, g + h, z) }; };
  const beyond = (p) => Math.max(-p.foot[0], p.foot[0] - innerWidth + 1, -p.top[1], p.foot[1] - innerHeight + 1);
  const rects = panelIds.map((k) => [k, document.getElementById(k).getBoundingClientRect()]);
  const under = (p) => rects.filter(([, r]) => [p.foot, p.top].some((s) => s[0] >= r.left && s[1] >= r.top && s[0] < r.right && s[1] < r.bottom)).map(([k]) => k);
  const out = list.map((o) => {
    if (o.who && !o.ent) return { name: o.name, missing: true };
    const p = project(o.t0, o.h);
    return { name: o.name, within: o.within, on: beyond(p) <= 0, under: under(p), ...p };
  });
  if (watch) {
    const open = list.map((o, i) => [o, out[i]]).filter(([, r]) => !r.on && !r.missing);
    while (open.some(([o, r]) => !r.on && w.time < o.within)) {
      w.step(1 / 30);
      for (const [o, r] of open) {
        if (r.on || w.time > o.within) continue;
        const p = project([o.ent.x, o.ent.z], o.h), d = beyond(p);
        if (d <= 0) Object.assign(r, p, { on: true, seen: +w.time.toFixed(1), under: under(p) }); else if (!r.nearest || d < r.nearest.d) r.nearest = { d, t: +w.time.toFixed(1), ...p };
      }
    }
  }
  return { list: out, zoom: w.CFG.zoom, yaw: w.camYawV, W: innerWidth, H: innerHeight, pxm: w.pixelsPerMetre() * w.pixelScale() };
}, { id, objects: objects.map((o) => ({ ...o, who: o.who && String(o.who) })), seed, watch, panelIds: Object.keys(PANELS) });

const where = (r) => '(' + r.foot + ')' + (r.top + '' !== r.foot + '' ? ' to (' + r.top + ')' : '');
// How far past each edge, in metres on the screen.
function past(r, v) {
  const sides = [['left', -r.foot[0]], ['right', r.foot[0] - v.W + 1], ['top', -r.top[1]], ['bottom', r.foot[1] - v.H + 1]];
  return sides.filter((s) => s[1] > 0).map((s) => 'off ' + s[0] + ' ' + (s[1] / v.pxm).toFixed(1) + ' m').join(', ');
}

export default async ({ ev, page, shot, log, expect }) => {
  await page.setViewportSize(VIEW);
  const ids = await ev(() => window.__wetwire.MISSIONS.map((m) => m.id));
  const passes = [], warns = [], fails = [];
  for (const id of ids) if (!TABLE[id]) warns.push(id + ': not in the table');
  let view;
  for (const [id, row] of Object.entries(TABLE)) {
    const bad = (line) => (row.hard ? fails : warns).push(id + ' ' + line);
    if (!ids.includes(id)) { bad('no such contract'); continue; }
    const good = (o, line) => {
      passes.push(id + ' ' + line);
      // On screen, but the player can't see it. Rule 9 is about the screen, so this only warns, unless the row says otherwise.
      for (const k of o.under) (row.clear ? fails : warns).push(id + ' ' + line + ': under the ' + PANELS[k]);
    };
    view = await look(ev, id, row.objects, SEEDS[0]);
    expect(view.W === VIEW.width && view.H === VIEW.height, 'a ' + VIEW.width + 'x' + VIEW.height + ' page, got ' + view.W + 'x' + view.H);
    expect(view.zoom === ZOOM, id + ' opens at default zoom, got ' + view.zoom);
    expect(Math.abs(view.yaw - YAW) < 1e-6, id + ' opens at default yaw, got ' + view.yaw);
    await shot(id);
    for (const o of view.list) {
      if (o.missing) bad(o.name + ': nothing there');
      else if (o.on) good(o, o.name + ' ' + where(o));
      else if (!o.within) bad(o.name + ': ' + where(o) + ' ' + past(o, view));
    }
    const moving = row.objects.filter((o) => o.within && view.list.some((r) => r.name === o.name && !r.on && !r.missing));
    for (const seed of moving.length ? SEEDS : []) for (const o of (await look(ev, id, moving, seed, true)).list) {
      const tag = o.name + ' seed ' + seed;
      if (o.missing) bad(tag + ': nothing there');
      else if (o.on) good(o, tag + ' ' + where(o) + ' at ' + (o.seen || 0) + ' s');
      else bad(tag + ': not on screen in ' + o.within + ' s, t=0 ' + where(o) + ' ' + past(o, view) + (o.nearest ? ', nearest ' + where(o.nearest) + ' at ' + o.nearest.t + ' s' : ''));
    }
  }
  log(view.W + 'x' + view.H + ', zoom ' + view.zoom + ', yaw ' + view.yaw.toFixed(3) + ', ' + view.pxm + ' px/m');
  const section = (title, lines) => { log(title + ' (' + lines.length + ')'); for (const l of lines) log('  ' + l); };
  section('on screen', passes); section('warnings', warns); section('hard failures', fails);
  expect(!fails.length, fails.length + ' first sight objects off screen: ' + fails.join('; '));
};
