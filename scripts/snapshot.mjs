// Rollback point for a tree with uncommitted work: a tar of the sources outside the repo, taken after each accepted item.
// Usage: node scripts/snapshot.mjs <id>   writes snap-<id>.tgz to $WETWIRE_SCRATCH, or wetwire/ in the system temp folder.
// Undo an item: remove the listed paths from the repo, then tar xzf the last good snapshot in the repo root.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const die = (msg) => { console.error(msg); process.exit(1); };
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const scratch = resolve(process.env.WETWIRE_SCRATCH || join(tmpdir(), 'wetwire'));
const id = process.argv[2];
if (!/^[\w.-]+$/.test(id || '')) die('usage: node scripts/snapshot.mjs <id>');
if (!relative(root, scratch).startsWith('..')) die('scratch folder is inside the repo: ' + scratch);

// Beyond src, tests and docs: the HUD lives in index.html, and an item can change the build or the tools.
const PATHS = ['src', 'tests', 'docs', 'scripts', 'index.html', 'package.json', 'package-lock.json', 'tsconfig.json', 'vite.config.ts'];
// Test output is git-ignored and rewritten by every run, and is nearly all of the size.
const SKIP = ['tests/shots', 'tests/out', '.DS_Store'];

const out = join(scratch, 'snap-' + id + '.tgz'), part = out + '.part';
if (existsSync(out)) die('already exists, an undo point is never overwritten: ' + out);
mkdirSync(scratch, { recursive: true });
try {
  // COPYFILE_DISABLE keeps macOS from adding ._ files for extended attributes.
  execFileSync('tar', ['czf', part, ...SKIP.flatMap((s) => ['--exclude', s]), '-C', root, ...PATHS], { env: { ...process.env, COPYFILE_DISABLE: '1' }, stdio: 'inherit' });
  renameSync(part, out);
} catch (e) {
  rmSync(part, { force: true });
  die('tar failed: ' + e.message);
}
console.log(out + '  ' + (statSync(out).size / 1024).toFixed(0) + ' KB');
