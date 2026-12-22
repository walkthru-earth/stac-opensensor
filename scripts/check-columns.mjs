// The column list against the one on main. No name, id, type or unit of an existing column may change, since files have them.
// It needs git history, so it runs apart from npm test. The broken cases of the rule are in check-profile.mjs.
// The base is where this branch left main. On main itself it is the commit before. --base <commit> names another one.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { columnHistoryErrors } from './checks.mjs';

const FILE = 'registry/columns.json';
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const at = process.argv.indexOf('--base');
const branchPoint = () => {
  const point = git('merge-base', 'origin/main', 'HEAD');
  return point === git('rev-parse', 'HEAD') ? git('rev-parse', 'HEAD^1') : point;
};
// A missing origin/main or a shallow clone throws here, so the check never passes by accident.
const base = git('rev-parse', '--verify', `${at > 0 ? process.argv[at + 1] : branchPoint()}^{commit}`);
if (git('ls-tree', '--name-only', base, '--', FILE) === '') {
  console.log(`Columns OK. ${base.slice(0, 12)} has no ${FILE} yet, so there is nothing to compare`);
} else {
  const before = JSON.parse(git('show', `${base}:${FILE}`));
  const errors = columnHistoryErrors(JSON.parse(readFileSync(FILE, 'utf8')), before);
  for (const error of errors) console.error(`${FILE}: ${error}`);
  if (errors.length > 0) process.exit(1);
  console.log(`Columns OK. All ${Object.keys(before.columns).length} columns of ${base.slice(0, 12)} are unchanged`);
}
