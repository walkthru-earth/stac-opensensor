// Runs the catalog host job on a local copy of examples/ and checks what it writes and what it leaves alone.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { loadRegistries, validateDocument } from './checks.mjs';

const HOST = 'fixtures/host.json';
const [OSU, CAIRO, RIDGE] = ['3f2b9c1e-6a7d-4e58-9b1c-2d4f6a8e0c13', '7c1e4b9a-3d52-4f86-a0b7-e9d2c5f81a46',
  'b4d9e2a7-5c31-4f08-9e6a-1a7c3f2d8e54'].map((id) => `thing=${id}`);
const HOST_FILES = /^(thing=[^/]+\/year=[^/]+\/(month=[^/]+\/)?)?(catalog\.json|README\.md|AGENTS\.md)$/;

const run = (store, ...args) => {
  const { status, stdout, stderr } = spawnSync(process.execPath, ['scripts/catalog-host.mjs', store, ...args],
    { encoding: 'utf8', env: { ...process.env, INIT_CWD: process.cwd() } });
  return { status, stdout, stderr };
};
const write = (store, ...args) => {
  const result = run(store, '--host', HOST, '--write', ...args);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
};
const wrote = (out) => out.split('\n').filter((l) => l.startsWith('wrote ')).map((l) => l.slice(6).split(',')[0]).sort();
const treeOf = (dir) => Object.fromEntries(readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile())
  .map((e) => join(e.parentPath, e.name).slice(dir.length + 1)).sort().map((path) => [path, readFileSync(join(dir, path), 'latin1')]));
const pick = (tree, host) => Object.fromEntries(Object.entries(tree).filter(([path]) => HOST_FILES.test(path) === host));
const readJson = (...path) => JSON.parse(readFileSync(join(...path), 'utf8'));
const childrenOf = (dir) => readJson(dir, 'catalog.json').links.filter((l) => l.rel === 'child').map((l) => l.href);

// What boards alone leave in a store. examples/ without the host files, with a Parquet file beside each Item.
const boardStore = (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'catalog-host-'));
  t.after(() => rmSync(dir, { recursive: true }));
  cpSync('examples', dir, { recursive: true });
  for (const path of Object.keys(treeOf(dir))) {
    if (HOST_FILES.test(path)) rmSync(join(dir, path));
    else if (/\/data_[^/]+\.json$/.test(path)) writeFileSync(join(dir, path.replace(/\.json$/, '.parquet')), 'PAR1');
  }
  return dir;
};

// Follows every link of the Catalogs and Collections from the root, as a reader with only GET does.
const walk = (dir) => {
  const items = [];
  const visit = (path) => {
    const doc = readJson(dir, path);
    for (const link of doc.links.filter((l) => l.href.startsWith('.'))) {
      const target = join(dirname(path), link.href);
      assert.ok(existsSync(join(dir, target)), `${path} links ${target}, which is missing`);
      if (link.rel === 'child') visit(target);
      if (link.rel === 'item') items.push(target);
    }
  };
  visit('catalog.json');
  return items.sort();
};

test('a store with only board files becomes examples/, byte for byte', (t) => {
  const dir = boardStore(t);
  const before = treeOf(dir);
  const dry = run(dir, '--host', HOST);
  assert.equal(dry.status, 0, dry.stderr);
  assert.match(dry.stdout, /3 Things linked, 21 files to write, 0 unchanged/);
  assert.deepEqual(treeOf(dir), before, 'a dry run writes nothing');

  const out = write(dir);
  assert.equal(wrote(out).length, 21);
  assert.deepEqual(pick(treeOf(dir), true), pick(treeOf('examples'), true));
  assert.deepEqual(pick(treeOf(dir), false), before, 'the board files are untouched');
  assert.deepEqual(walk(dir), Object.keys(before).filter((p) => /\/data_[^/]+\.json$/.test(p)));
  assert.deepEqual(wrote(write(dir)), [], 'a rerun writes nothing');
});

test('a new File Item changes only its month, and other JSON in a day folder is not an Item', (t) => {
  const dir = boardStore(t);
  write(dir);
  const month = `${OSU}/year=2026/month=10`;
  const name = `data_1315_${'0'.repeat(32)}_1-9-0.json`;
  writeFileSync(join(dir, month, 'day=24', name), '{}');
  for (const other of ['_items.json', 'items.json', 'data_index.json', 'data_unsynced_1.json']) writeFileSync(join(dir, month, 'day=24', other), '{}');
  assert.deepEqual(wrote(write(dir)), [`${month}/README.md`, `${month}/catalog.json`]);
  const items = readJson(dir, month, 'catalog.json').links.filter((l) => l.rel === 'item');
  assert.equal(items.length, 2);
  assert.equal(items[1].href, `./day=24/${name}`);
  assert.equal(items[1].title, '24 October 2026, window from 13:15 UTC');
});

test('an Item from a year the Collection does not link yet is reported', (t) => {
  const dir = boardStore(t);
  mkdirSync(join(dir, OSU, 'year=2027/month=01/day=01'), { recursive: true });
  writeFileSync(join(dir, OSU, `year=2027/month=01/day=01/data_0000_${'0'.repeat(32)}_1-9-0.json`), '{}');
  assert.match(write(dir), new RegExp(`${OSU} has 1 File Items from a year`));
  walk(dir);
});

test('a Thing with no valid Collection is named in the README and never linked', (t) => {
  const dir = boardStore(t);
  write(dir);
  const years = treeOf(join(dir, OSU));
  rmSync(join(dir, OSU, 'collection.json'));
  const broken = readJson(dir, CAIRO, 'collection.json');
  delete broken.license;
  writeFileSync(join(dir, CAIRO, 'collection.json'), JSON.stringify(broken));
  const out = write(dir);
  assert.match(out, new RegExp(`${OSU} not linked, it has no collection.json. It has 1 File Items`));
  assert.match(out, new RegExp(`${CAIRO} not linked, its collection.json is not valid`));
  assert.deepEqual(wrote(out), ['README.md', 'catalog.json']);
  assert.deepEqual(childrenOf(dir), [`./${RIDGE}/collection.json`]);
  const readme = readFileSync(join(dir, 'README.md'), 'utf8');
  for (const id of [OSU, CAIRO]) assert.ok(readme.includes(`- \`${id.slice(6)}\``));
  delete years['collection.json'];
  assert.deepEqual(treeOf(join(dir, OSU)), years, 'nothing is deleted');
  walk(dir);
});

test('a store whose only Thing has no Collection gets a root with no child', (t) => {
  const dir = boardStore(t);
  for (const thing of [CAIRO, RIDGE]) rmSync(join(dir, thing), { recursive: true });
  rmSync(join(dir, OSU, 'collection.json'));
  assert.deepEqual(wrote(write(dir)), ['AGENTS.md', 'README.md', 'catalog.json']);
  assert.deepEqual(validateDocument('catalog.json', readJson(dir, 'catalog.json'), loadRegistries()).errors, []);
  assert.deepEqual(childrenOf(dir), []);
  assert.deepEqual(wrote(write(dir)), []);
});

test('a root shared with other datasets keeps their links, its fields and its pages', (t) => {
  const dir = boardStore(t);
  // The shape of the public root of 2026-12-22.
  const root = {
    description: 'Copies of air quality observations.',
    id: 'air-quality-archive',
    links: [
      { rel: 'root', href: './catalog.json', type: 'application/json', title: 'Air Quality Archive' },
      { rel: 'child', href: './openaq/collection.json', type: 'application/json', title: 'OpenAQ Station Measurements' },
      { rel: 'child', href: './openaq-aggregates/collection.json', type: 'application/json', title: 'OpenAQ Aggregates' },
      { rel: 'agents', href: './AGENTS.md', type: 'text/markdown', title: 'Guidance for AI agents' },
      { rel: 'describedby', href: './README.md', type: 'text/markdown', title: 'Documentation' },
    ],
    stac_extensions: ['https://schemas.portolan-sdi.org/portolan/v0.3.0/schema.json'],
    stac_version: '1.1.0',
    title: 'Air Quality Archive',
    type: 'Catalog',
    updated: '2026-12-11T23:07:14.177772Z',
  };
  writeFileSync(join(dir, 'catalog.json'), JSON.stringify(root));
  writeFileSync(join(dir, 'README.md'), '# Air Quality Archive\n');
  writeFileSync(join(dir, 'AGENTS.md'), '# Agent guide\n');
  const alone = write(dir);
  assert.match(alone, /air-quality-archive, is not from this job and is left alone/);
  assert.match(alone, /^0 Things linked/m);
  assert.deepEqual(readJson(dir, 'catalog.json'), root);

  const out = write(dir, '--join');
  assert.match(out, /the root README.md has another author/);
  assert.equal(readFileSync(join(dir, 'README.md'), 'utf8'), '# Air Quality Archive\n');
  assert.equal(readFileSync(join(dir, 'AGENTS.md'), 'utf8'), '# Agent guide\n');
  const merged = readJson(dir, 'catalog.json');
  const things = readJson('examples/catalog.json').links.filter((l) => l.rel === 'child');
  assert.deepEqual(merged, { ...root, links: root.links.toSpliced(3, 0, ...things) }, 'the later updated stays');
  assert.deepEqual(Object.keys(merged), Object.keys(root));
  assert.deepEqual(validateDocument('catalog.json', merged, loadRegistries()).errors, []);
  assert.deepEqual(wrote(write(dir, '--join')), []);
  // With no Thing left to link, the other datasets are still there.
  for (const thing of [OSU, CAIRO, RIDGE]) rmSync(join(dir, thing, 'collection.json'));
  write(dir, '--join');
  assert.deepEqual(readJson(dir, 'catalog.json'), root);
});

test('a root of another author with no child is left alone too', (t) => {
  const dir = boardStore(t);
  const root = { type: 'Catalog', stac_version: '1.1.0', id: 'mine', description: 'Mine.', links: [] };
  writeFileSync(join(dir, 'catalog.json'), JSON.stringify(root));
  assert.match(write(dir), /mine, is not from this job/);
  assert.deepEqual(readJson(dir, 'catalog.json'), root);
  assert.equal(existsSync(join(dir, 'README.md')), false);
});

test('it refuses to guess', (t) => {
  const dir = boardStore(t);
  const before = treeOf(dir);
  const noHost = run(dir, '--write');
  assert.equal(noHost.status, 1);
  assert.match(noHost.stderr, /--host/);
  assert.deepEqual(treeOf(dir), before);
  for (const body of ['{"type":"Collection","links":[]}', '{ half a file']) {
    writeFileSync(join(dir, 'catalog.json'), body);
    assert.equal(run(dir, '--host', HOST, '--write').status, 1);
    assert.deepEqual(treeOf(dir), { ...before, 'catalog.json': body });
  }
  const empty = join(dir, 'empty');
  mkdirSync(empty);
  assert.match(write(empty), /no Thing folder here/);
  assert.deepEqual(readdirSync(empty), []);
  for (const args of [[], [dir, dir], ['gs://bucket'], [dir, '--delete'], ['s3://bucket', '--anonymous', '--write'], [dir, '--host', 'package.json']]) {
    assert.equal(run(...(args.length ? args : ['--write'])).status, 2, args.join(' '));
  }
});
