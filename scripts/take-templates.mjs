// Copies the board templates of a firmware checkout into templates/ and pins them, byte for byte.
//
// Usage: npm run take-templates -- <firmware checkout> [--commit <40 hex>]
//        npm run take-templates -- <firmware checkout> --pending
//
// It reads docs/shared/templates/ as the commit holds it, by default HEAD, never the working tree. Then it sets the
// SHA-256 and the href in registry/boards.json and in the footers, and rebuilds examples/ and fixtures/golden/.
// --pending takes the working tree of a firmware change that has no commit yet and pins the commit 000...0.
// npm run check-remote fails on that pin, so such a state cannot pass for a finished one.
// It stops when a board has other columns, since the fixtures then need new rows by hand.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { FOOTERS, rebuild } from './set-version.mjs';

const SHARED = 'docs/shared/templates';
const RAW = 'https://raw.githubusercontent.com/walkthru-earth/opensensor-space-firmware';
const { values, positionals: [checkout] } = parseArgs({
  allowPositionals: true,
  options: { commit: { type: 'string' }, pending: { type: 'boolean' } },
});
if (!checkout || (values.pending && values.commit)) {
  console.error('Usage: npm run take-templates -- <firmware checkout> [--commit <40 hex> | --pending]');
  process.exit(2);
}
const git = (...args) => execFileSync('git', ['-C', checkout, ...args], { maxBuffer: 1 << 26 });
const commit = values.pending ? '0'.repeat(40) : git('rev-parse', '--verify', `${values.commit ?? 'HEAD'}^{commit}`).toString().trim();
const bytesOf = (path) => (values.pending ? readFileSync(join(checkout, path)) : git('show', `${commit}:${path}`));

const { templates } = JSON.parse(bytesOf(`${SHARED}/index.json`));
const registry = JSON.parse(readFileSync('registry/boards.json', 'utf8'));
const taken = Object.entries(templates).map(([dict, { board, desc, href }]) => {
  const bytes = bytesOf(`${SHARED}/${href}`);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  if (sha256 !== desc) throw new Error(`${href} hashes to ${sha256}, index.json says ${desc}`);
  const copy = `templates/${board}/${dict}.json`;
  if (!existsSync(copy) || !registry.boards[board]) throw new Error(`${board} has other columns or is new, so its fixtures and docs come first`);
  return { board, bytes, copy, pin: { sha256, href: `${RAW}/${commit}/${SHARED}/${href}` } };
});
const missing = Object.keys(registry.boards).filter((board) => !taken.some((t) => t.board === board));
if (missing.length > 0) throw new Error(`the firmware has no template of ${missing.join(', ')}`);

const save = (file, doc) => writeFileSync(file, `${JSON.stringify(doc, null, 2)}\n`);
for (const { board, bytes, copy, pin } of taken) {
  writeFileSync(copy, bytes);
  registry.boards[board].first_template = pin;
  console.log(`${copy} ${pin.sha256}`);
}
save('registry/boards.json', registry);
for (const file of FOOTERS) {
  const footer = JSON.parse(readFileSync(file, 'utf8'));
  const { href, sha256 } = taken.find((t) => t.board === footer.thing.board).pin;
  save(file, { ...footer, template: { ...footer.template, href, sha256 } });
}
rebuild();
console.log(`Took ${taken.length} templates of ${commit}.`);
