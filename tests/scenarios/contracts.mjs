// Win, lose, vandal, ignore and softlock on every contract, five seeds each, against the gates in tests/play.mjs. What fails today is
// in GAPS (src/missionbot.ts): a gap that starts passing fails here too, so the list has to come down as the contracts get fixed.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const records = (id, plan) => readFileSync(join(root, 'tests/out/play-' + id + '-' + plan + '.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));

export default async ({ expect, log }) => {
  const play = spawnSync('node', ['tests/play.mjs', '--seeds', '5'], { cwd: root, encoding: 'utf8', timeout: 600000 });
  expect(play.stdout.includes('softlock'), 'tests/play.mjs printed its table: ' + play.stdout + play.stderr);
  const lines = play.stdout.trim().split('\n'), top = lines.findIndex((l) => /^\s+win\s+lose/.test(l));
  for (const l of lines.slice(top)) log(l);
  const { contracts, gaps } = JSON.parse(readFileSync(join(root, 'tests/out/contracts.json'), 'utf8'));

  expect(Object.keys(contracts).length === 11, 'every contract ran');
  const unused = new Set(Object.keys(gaps));
  for (const [id, plans] of Object.entries(contracts)) {
    for (const p of ['win', 'lose', 'ignore', 'vandal']) expect(plans[p], id + ' has a ' + p + ' plan');
    for (const [plan, c] of Object.entries(plans)) {
      const key = id + ' ' + plan, res = JSON.stringify(c.results);
      expect(c.gate || gaps[key], key + ' missed its gate, not a known gap: ' + res);
      expect(!c.gate || !gaps[key], key + ' passes now, take it out of GAPS: ' + res);
      unused.delete(key);
    }
    expect(!records(id, 'vandal').some((r) => r.error) && !records(id, 'win').some((r) => r.error), id + ' threw');
  }
  expect(!unused.size, 'gaps naming no plan: ' + [...unused]);
  // The campaign squad has the starter deck here. The researched MK2's silent hack is covered in wetwire.mjs.
  expect(records("courier", "win").every(r => r.pass && r.stats.hacks === 1 && !r.stats.shots && !r.agentsLost && r.peakHeat === 12), "starter deck crane handoff triggers one security alert on every seed");

  // She dies after the jack: the contract is lost, and the squad can still get out to end it.
  for (const r of records('halden', 'softlock')) {
    expect(r.result === 'fail' && r.pass, 'Halden dead after the jack fails the contract, got ' + r.result + ' ' + JSON.stringify(r.stuckPhase));
    expect(r.objectives.some((o) => o.id === 'kill' && o.st === 'fail'), 'her objective fails with her');
  }
  expect(records('halden', 'vandal').every((r) => ['win', 'fail', 'dead'].includes(r.result) && r.pass), 'generic vandal on Halden reaches a terminal state');
  for (const r of records('warrens', 'lose')) expect(r.result === 'fail' && r.objectives.some((o) => o.st === 'fail'), 'Wire escapes when the squad withdraws, got ' + r.result);
};
