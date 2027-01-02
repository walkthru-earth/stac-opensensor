// Moves the version that the extension, profile, template and footer share.
//
// Usage: npm run set-version -- 0.2.0
//
// It rewrites every place below. Each one must hold the present version as often as it says, or nothing is written.
// It does not touch templates/, whose bytes come from the firmware, see scripts/take-templates.mjs, nor docs/, which
// tells the history. CHANGELOG.md moves only while its section of the version says `Not released yet`.
// examples/ and fixtures/golden/ follow from their own generators, which it runs.
// scripts/check-profile.mjs runs versionErrors, so a place that was missed fails the checks.
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const FOOTERS = ['elecrow-crowpanel-epaper-42', 'm5stack-cores3', 'waveshare-esp32-s3-sim7670g'].map((n) => `footers/${n}.json`);
const url = (v) => `https://walkthru-earth.github.io/stac-opensensor/v${v}/`;
const minor = (v) => v.split('.').slice(0, 2).join('.');
const field = (v) => `"version": "${v}",`;
const pattern = (v) => `"^${minor(v).replace('.', '\\\\.')}\\\\.[0-9]+$"`;

// A document may name any patch of the minor.
const urlPattern = (v) => `/stac-opensensor/v${minor(v).replace('.', '\\\\.')}\\\\.[0-9]+/`;

// [file, text for a version, how often the file holds it]
const PLACES = [
  ...['schema', 'profile', 'template', 'footer', 'registry'].map((n) => [`json-schema/${n}.json`, url, 1]),
  ...['template', 'footer'].map((n) => [`json-schema/${n}.json`, pattern, 1]),
  ['json-schema/schema.json', urlPattern, 1],
  ['json-schema/profile.json', urlPattern, 2],
  ...['boards', 'columns', 'properties', 'scales'].map((n) => [`registry/${n}.json`, url, 1]),
  ['scripts/canonical.mjs', pattern, 1],
  ['scripts/checks.mjs', url, 1],
  ['package.json', url, 4],
  ['package.json', field, 1],
  ['package-lock.json', (v) => `"name": "stac-opensensor",\n  ${field(v)}`, 1],
  ['package-lock.json', (v) => `"name": "stac-opensensor",\n      ${field(v)}`, 1],
  ...FOOTERS.map((file) => [file, (v) => `{\n  ${field(v)}`, 1]),
  ['README.md', url, 1],
  ['PROFILE.md', url, 3],
  ['PROFILE.md', (v) => `| Version | ${v} |`, 1],
  ['PROFILE.md', (v) => `share one version, now ${v}.`, 1],
  ['PROFILE.md', (v) => `\`${minor(v)}.\` then the patch, such as \`"${v}"\``, 2],
];
const count = (text, part) => text.split(part).length - 1;

export const versionErrors = (version, read = (file) => readFileSync(file, 'utf8')) => PLACES.flatMap(([file, text, times]) => {
  const found = count(read(file), text(version));
  return found === times ? [] : [`${file} holds ${JSON.stringify(text(version))} ${found} times, not ${times}`];
});

const run = (script, ...args) => {
  const { status } = spawnSync(process.execPath, [script, ...args], { stdio: ['ignore', 'ignore', 'inherit'] });
  if (status !== 0) throw new Error(`${script} failed`);
};

export const rebuild = () => {
  run('scripts/make-examples.mjs');
  run('scripts/make-golden.mjs');
  const { status } = spawnSync('npm', ['run', '--silent', 'format-examples'], { stdio: ['ignore', 'ignore', 'inherit'] });
  if (status !== 0) throw new Error('npm run format-examples failed');
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const from = JSON.parse(readFileSync('package.json', 'utf8')).version;
  const to = process.argv[2] ?? '';
  if (!/^(0|[1-9][0-9]*)(\.(0|[1-9][0-9]*)){2}$/.test(to)) {
    console.error('Usage: npm run set-version -- <major.minor.patch>');
    process.exit(2);
  }
  const errors = versionErrors(from);
  if (errors.length > 0) {
    for (const error of errors) console.error(error);
    process.exit(1);
  }
  for (const [file, text] of PLACES) writeFileSync(file, readFileSync(file, 'utf8').replaceAll(text(from), text(to)));
  const changelog = readFileSync('CHANGELOG.md', 'utf8');
  if (changelog.includes(`## [v${from}] - Not released yet\n`)) {
    // Portolan has a version of its own, which can be the same number.
    const named = new RegExp(`(?<!Portolan )\\b(v?)${from.replaceAll('.', '\\.')}\\b`, 'g');
    writeFileSync('CHANGELOG.md', changelog.replace(named, (all, v) => `${v}${to}`));
  }
  rebuild();
  console.log(`Moved ${from} to ${to}.`);
  if (minor(from) !== minor(to)) {
    console.log('templates/ now needs firmware templates of this version, see scripts/take-templates.mjs.');
  }
}
