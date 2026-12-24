// Ledger squads: what the campaign can afford by each contract, and the rifle that goes on sale with the compound.
export default async ({ ev, expect, log, page, shot }) => {
  const r = await ev(() => {
    const w = window.__wetwire, bot = w.bot, out = { books: {} }, before = JSON.stringify(w.SAVE);
    const fails = (id, need) => { try { bot.squadFor(id, { need, phases: [] }); return null; } catch (e) { return e.message; } };
    for (const m of w.MISSIONS) out.books[m.id] = bot.squadFor(m.id);
    out.fees = w.MISSIONS.map(m => m.reward);
    out.short = fails('compound', ['uzi', 'jack']);
    out.locked = fails('compound', ['launcher']);
    out.mod = fails('compound', ['arms2']);
    out.heavy = fails('airfield', ['flamer', 'flamer', 'flamer', 'flamer', 'flamer']);
    out.twoDecks = bot.squadFor('courier', { need: ['deck', 'deck'], phases: [] }).rows[1];
    out.mk2 = fails('courier', ['deck2']);
    out.kept = JSON.stringify(w.SAVE) === before;
    // A run takes its squad, cash and progress from the ledger.
    const look = (o) => ({ name: 'look', expect: ['abort'], phases: [{ do: 'call', fn: () => { Object.assign(o, { slots: w.agents.map((a) => a.slots), gear: w.agents.map((a) => a.gear), charges: w.agents[0].charges, cash: w.SAVE.cash, done: Object.keys(w.SAVE.done) }); w.endMission('abort'); } }] });
    out.seen = {}; out.run = bot.run('halden', look(out.seen), { seed: 1 });
    out.fresh = {}; bot.run('halden', look(out.fresh), { seed: 1, squad: 'fresh' });
    // A plan its campaign can't pay for fails as a run, naming the shortfall, and still gives the save back.
    out.poor = bot.run('compound', { name: 'win', need: ['uzi', 'jack'], phases: [{ do: 'wait', t: 1 }] }, { seed: 1 });
    out.keptAfterRuns = JSON.stringify(w.SAVE.agents) + w.SAVE.cash === JSON.stringify(JSON.parse(before).agents) + JSON.parse(before).cash;
    return out;
  });
  const { books } = r, carried = (b) => b.save.agents.flatMap((a) => a.slots);
  for (const [id, b] of Object.entries(books)) {
    log(id.padEnd(9) + b.rows.at(-1).bought.join(', ').padEnd(70) + ' low ' + b.rows.at(-1).low);
    expect(b.rows.every((q) => q.low >= 0 && q.cash >= 0), id + ': cash never negative, ' + JSON.stringify(b.rows));
    expect(b.save.agents[0].name === 'KESTREL' && b.save.agents[0].gear === 'deck' && b.save.agents[0].charges === 3, id + ': Kestrel holds the deck');
  }
  log(JSON.stringify(books.airfield.rows.map((q) => [q.id, q.spent, q.low, q.fee, q.cash])));
  expect(r.fees.join() === '8000,10000,12000,14000,9500,16000,18000,20000,22000,26000,30000', 'first-win fees across the campaign, got ' + r.fees);
  expect(!carried(books.courier).includes('jack') && carried(books.halden).includes('jack'), 'the jack is bought for Halden');
  expect(books.compound.rows.length === 1 && books.compound.save.cash === 5000 && !carried(books.compound).includes('rifle'), 'the compound squad is the fresh save');
  expect(carried(books.courier).includes('rifle'), 'the rifle can be bought once the compound is done');
  expect(books.courier.rows[0].fee === 8000 && books.courier.rows[0].cash === 13000, 'first fee added to the starting balance, ' + JSON.stringify(books.courier.rows[0]));
  expect(!books.cryo.rows.some(q => q.id === 'deadair'), 'campaign funding excludes optional missions');
  expect(books.airfield.rows.every(q => q.cash === q.low + q.fee), 'each contract pays only its fee in the planning ledger');
  expect(books.halden.save.agents.every((a) => a.slots[0] !== 'jack'), 'nobody starts with a jack in hand');
  expect(/5,000.*4,250.*750 short/.test(r.short), 'an unaffordable item names the shortfall, got ' + r.short);
  expect(/not in the armoury/.test(r.locked), 'a locked weapon says so, got ' + r.locked);
  expect(/locked until/.test(r.mod), 'a locked mod says so, got ' + r.mod);
  expect(/nobody can carry/.test(r.heavy), 'too much to carry says so, got ' + r.heavy);
  expect(r.twoDecks.spent === 1500 && r.twoDecks.bought.length === 1 && !r.twoDecks.bought[0].includes('KESTREL'), 'needs are totals: a second deck buys one, for someone else, ' + JSON.stringify(r.twoDecks));
  expect(/not in the armoury/.test(r.mk2), 'a campaign without research cannot buy a MK2 after the compound');
  expect(r.kept && r.keptAfterRuns, 'the player\'s save is untouched');

  expect(r.run.pass && r.run.squad === 'ledger', 'runs default to the ledger, got ' + r.run.squad + ' ' + r.run.result);
  expect(r.seen.slots.flat().includes('jack') && r.seen.gear[0] === 'deck' && r.seen.charges === 3, 'the run deploys the ledger squad, got ' + JSON.stringify(r.seen));
  expect(r.seen.cash === books.halden.save.cash && r.seen.done.join() === 'compound,courier', 'the run has the ledger\'s cash and progress, got ' + JSON.stringify(r.seen));
  expect(!r.fresh.slots.flat().includes('jack') && r.fresh.cash === 5000, 'fresh is still there to ask for');
  expect(r.poor.result === 'error' && !r.poor.pass && /750 short/.test(r.poor.error), 'a run that can\'t pay fails naming the shortfall, got ' + r.poor.result + ' ' + r.poor.error);

  // A real win on a real save, nothing picked up: both are for sale, and the debrief says so.
  const won = await ev(() => {
    const w = window.__wetwire, had = w.SAVE.avail.includes('rifle') || w.SAVE.avail.includes('launcher');
    // A pre-update save can still contain district settings.
    w.SAVE.terr = { compound: { tax: 60, unrest: 90, revolt: false } };
    const before = w.SAVE.cash;
    w.startMission(w.MISSIONS.find((m) => m.id === 'compound'));
    for (let i = 0; i < 30; i++) w.step(1 / 30);
    const held = w.agents.some((a) => a.slots.includes('rifle') || a.slots.includes('launcher'));
    w.endMission('win');
    return { had, held, income: w.SAVE.cash - before, avail: w.SAVE.avail, captured: w.MS.end.captured };
  });
  expect(won.income === 8000 + 2500, 'only the fee and silent bonus are paid, got ' + won.income);
  expect(!won.had && !won.held, 'nothing was picked up');
  expect(won.avail.includes('rifle') && won.avail.includes('launcher'), 'the rifle and launcher are in the armoury, got ' + won.avail);
  expect(won.captured.join() === 'launcher,rifle', 'the debrief lists both, got ' + won.captured);
  const text = () => ev(() => window.__wetwire.term.screenText().join('\n'));
  await page.waitForTimeout(1800); await shot('debrief');
  const deb = await text();
  expect(deb.includes('LONG RIFLE') && deb.includes('LAUNCHER'), 'the debrief names them');
  await ev(() => { const w = window.__wetwire; w.openPage('squad'); w.termUI.shopSel = 'rifle'; }); await page.waitForTimeout(300); await shot('armoury');
  const arm = await text();
  expect(arm.includes('LONG RIFLE') && arm.includes('BUY 2,500'), 'the armoury sells the rifle');
};
