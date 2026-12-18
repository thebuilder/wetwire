// Builder tree copies for parallel work: a copy of the repo with node_modules linked, handed back as a patch.
// Usage: node scripts/tree.mjs new <id>    copies the repo and prints the folder to work in
//        node scripts/tree.mjs diff <id>   writes everything changed there as a patch and prints its path
// Trees live in trees/ under $WETWIRE_SCRATCH, or wetwire/ in the system temp folder.
// Apply from the repo root with git apply x.patch: all or nothing, working files only, nothing in .git changes.
import { spawnSync } from 'node:child_process';
import { constants, cpSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const die = (msg) => { console.error(msg); process.exit(1); };
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const scratch = resolve(process.env.WETWIRE_SCRATCH || join(tmpdir(), 'wetwire'));
const [cmd, id] = process.argv.slice(2);
if (!/^(new|diff)$/.test(cmd || '') || !/^[\w.-]+$/.test(id || '')) die('usage: node scripts/tree.mjs new|diff <id>');
if (!relative(root, scratch).startsWith('..')) die('scratch folder is inside the repo: ' + scratch);

const dir = join(scratch, 'trees', id), base = join(dir, 'base'), work = join(dir, 'work');

// Plain entries of .gitignore: a name with a slash is a path from the root, a bare name matches at any depth.
const IGNORED = ['.git', ...readFileSync(join(root, '.gitignore'), 'utf8').split('\n').map((l) => l.trim().replace(/\/$/, '')).filter((l) => l && !/^[#!]/.test(l))];
const copy = (from, to) => cpSync(from, to, {
  recursive: true, verbatimSymlinks: true, mode: constants.COPYFILE_FICLONE,
  filter: (src) => { const p = relative(from, src); return !IGNORED.includes(p) && !IGNORED.includes(basename(p)); },
});

// git names files by the folders compared. Only header lines are rewritten, since hunk lines can say anything.
function repoPaths(patch) {
  let head = false;
  return patch.split('\n').map((l) => {
    if (l.startsWith('diff --git ')) head = true;
    else if (l.startsWith('@@') || l === 'GIT binary patch') head = false;
    return head ? l.replace(/([ "])([ab])\/(base|stage)\//g, '$1$2/') : l;
  }).join('\n');
}

if (cmd === 'new') {
  if (existsSync(dir)) die('already exists: ' + dir);
  mkdirSync(dir, { recursive: true });
  copy(root, base);
  copy(base, work);
  symlinkSync(join(root, 'node_modules'), join(work, 'node_modules'));
  console.log(work);
} else {
  if (!existsSync(work)) die('no tree copy: ' + dir);
  // The stage is the work folder without its builds and test output, which git diff --no-index can't skip by itself.
  const stage = join(dir, 'stage');
  rmSync(stage, { recursive: true, force: true });
  copy(work, stage);
  // latin1 passes any bytes through unchanged. The options pin what a personal git config could otherwise change.
  const r = spawnSync('git', ['diff', '--no-index', '--no-renames', '--binary', '--no-color', '--no-ext-diff', '--src-prefix=a/', '--dst-prefix=b/', 'base', 'stage'],
    { cwd: dir, encoding: 'latin1', maxBuffer: 2 ** 31 - 1 });
  rmSync(stage, { recursive: true, force: true });
  if (r.status !== 0 && r.status !== 1) die('git diff failed: ' + (r.stderr || r.error));
  const patch = join(scratch, 'trees', id + '.patch');
  writeFileSync(patch, repoPaths(r.stdout), 'latin1');
  console.error((r.stdout.match(/^diff --git /gm) || []).length + ' files changed');
  console.log(patch);
}
