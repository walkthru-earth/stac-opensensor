// Runs `npm run canonical -- item` on every golden Parquet file and expects its Item with no differences.
// It also checks the exit codes other repos rely on, 1 for differences and 2 for bad input,
// and that a rebuild on another CPU leaves the golden files as they are.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { readDataFile } from './parquet.mjs';

const GOLDEN = 'fixtures/golden';
const run = (...args) => spawnSync(process.execPath, ['scripts/canonical-cli.mjs', ...args], { encoding: 'utf8' });
const errors = [];
const sha256Of = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');

const expectExit = (what, result, code) => {
  if (result.status !== code) {
    errors.push(`${what} exits ${result.status}, not ${code}\n${result.stdout}${result.stderr}`.trimEnd());
  }
};

const cases = readdirSync(GOLDEN, { recursive: true }).filter((n) => n.endsWith('.parquet')).sort();
if (cases.length === 0) errors.push(`no Parquet file in ${GOLDEN}`);
for (const name of cases) {
  const parquet = join(GOLDEN, name);
  expectExit(parquet, run('item', parquet, '--expect', parquet.replace(/\.parquet$/, '.json')), 0);
}
if (cases.length > 1) {
  const [a, b] = cases.map((n) => join(GOLDEN, n.replace(/\.parquet$/, '.json')));
  expectExit('compare of two different Items', run('compare', a, b), 1);
}
expectExit('item of a missing file', run('item', join(GOLDEN, 'missing.parquet')), 2);
if (cases.length > 1) {
  const [a, b] = cases.map((n) => join(GOLDEN, n));
  const expect = a.replace(/\.parquet$/, '.json');
  const sha256 = (await readDataFile(a)).footer.template.sha256;
  const templates = readdirSync('templates', { recursive: true }).filter((n) => n.endsWith('.json'))
    .map((n) => join('templates', n));
  const own = templates.find((path) => sha256Of(path) === sha256);
  const other = templates.find((path) => sha256Of(path) !== sha256);
  expectExit('item with its own --template', run('item', a, '--template', own, '--expect', expect), 0);
  expectExit('item with the --template of another board', run('item', a, '--template', other), 2);
  expectExit('item with an empty --expect', run('item', a, '--expect', ''), 2);
  expectExit('item with an empty --template', run('item', a, '--template', ''), 2);
  expectExit('item with --templates naming a file', run('item', a, '--templates', b), 2);
}

// A rebuild on a CPU that rounds Math.sin and its kin differently, with a cell whose centre then has other last bits.
// h3-js takes these functions when it loads, so a module loaded before it can move their results by one bit.
const folder = mkdtempSync(join(tmpdir(), 'opensensor-'));
try {
  for (const name of ['fixtures', 'footers', 'templates']) cpSync(name, join(folder, name), { recursive: true });
  const rows = join(folder, 'fixtures', readdirSync('fixtures', { recursive: true }).filter((n) => n.endsWith('.rows.json')).sort()[0]);
  const fixture = JSON.parse(readFileSync(rows, 'utf8'));
  fixture.rows.h3_cell_id = fixture.rows.h3_cell_id.map((cell) => cell && '88ac9c1583fffff');
  writeFileSync(rows, JSON.stringify(fixture));
  const otherCpu = `data:text/javascript,${encodeURIComponent(`for (const name of ['sin', 'cos', 'asin', 'atan2']) {
    const real = Math[name];
    Math[name] = (...args) => real(...args) * (1 + Number.EPSILON);
  }`)}`;
  const golden = join(folder, GOLDEN);
  const rebuild = (...args) => {
    const { status, stderr } = spawnSync(process.execPath, [...args, resolve('scripts/make-golden.mjs')], { cwd: folder, encoding: 'utf8' });
    if (status !== 0) errors.push(`make-golden in a copy exits ${status}\n${stderr}`.trimEnd());
    return Object.fromEntries(readdirSync(golden, { recursive: true }).filter((n) => /\.(json|parquet)$/.test(n)).sort()
      .map((n) => [n, sha256Of(join(golden, n))]));
  };
  const changed = (a, b) => Object.keys(a).filter((n) => a[n] !== b[n]);
  const first = rebuild();
  const again = changed(first, rebuild('--import', otherCpu));
  if (again.length > 0) errors.push(`a rebuild on another CPU changes ${again.join(' and ')}`);
  // Without the committed files the other CPU gives another Parquet file, or this test shows nothing.
  rmSync(golden, { recursive: true });
  if (!changed(first, rebuild('--import', otherCpu)).some((n) => n.endsWith('.parquet'))) errors.push('the other CPU gives the same centres');
} finally {
  rmSync(folder, { recursive: true, force: true });
}

if (errors.length > 0) {
  for (const e of errors) console.error(e);
  process.exit(1);
}
console.log(`Golden OK, ${cases.length} Parquet files give their Item, and another CPU rebuilds the same files`);
