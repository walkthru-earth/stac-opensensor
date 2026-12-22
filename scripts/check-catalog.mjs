// Runs the catalog host job on a local copy of examples/ and checks what it writes and what it leaves alone.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { applyPlan, localStore, planOf, s3Store } from './catalog-host.mjs';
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
const writeExit = (code, store, ...args) => {
  const result = run(store, '--host', HOST, '--write', ...args);
  assert.equal(result.status, code, result.stdout + result.stderr);
  return result.stdout;
};
const write = (store, ...args) => writeExit(0, store, ...args);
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
  const names = ['data_1300_02.json', 'data_1315.json', `data_1330_${'0'.repeat(32)}_1-9-0.json`];
  for (const name of names) writeFileSync(join(dir, month, 'day=24', name), '{}');
  for (const other of ['_items.json', 'items.json', 'data_index.json', 'data_unsynced_1.json',
    'data_1300_01.json', 'data_1305.json', 'data_1300_2.json',
    `data_9999_${'0'.repeat(32)}_1-9-0.json`, `../day=99/data_1300_${'0'.repeat(32)}_1-9-0.json`]) {
    mkdirSync(dirname(join(dir, month, 'day=24', other)), { recursive: true });
    writeFileSync(join(dir, month, 'day=24', other), '{}');
  }
  assert.deepEqual(wrote(write(dir)), [`${month}/README.md`, `${month}/catalog.json`]);
  const items = readJson(dir, month, 'catalog.json').links.filter((l) => l.rel === 'item');
  assert.deepEqual(items.map((l) => l.href), ['data_1300.json', ...names].map((name) => `./day=24/${name}`));
  assert.deepEqual(items.map((l) => l.title), ['13:00 UTC', '13:00 UTC, file 2', '13:15 UTC', '13:30 UTC']
    .map((at) => `24 October 2026, window from ${at}`));
});

test('an Item from a year the Collection does not link yet is reported', (t) => {
  const dir = boardStore(t);
  mkdirSync(join(dir, OSU, 'year=2027/month=01/day=01'), { recursive: true });
  writeFileSync(join(dir, OSU, `year=2027/month=01/day=01/data_0000_${'0'.repeat(32)}_1-9-0.json`), '{}');
  assert.match(write(dir), new RegExp(`${OSU} has 1 File Items from a year`));
  walk(dir);
});

const breakCollection = (dir, thing, mutate) => {
  const doc = readJson(dir, thing, 'collection.json');
  mutate(doc);
  writeFileSync(join(dir, thing, 'collection.json'), JSON.stringify(doc));
};

test('a new Thing with no valid Collection is named in the README and never linked', (t) => {
  const dir = boardStore(t);
  rmSync(join(dir, OSU, 'collection.json'));
  assert.match(write(dir), new RegExp(`note ${OSU} has 1 File Items and no collection.json. It is not linked`));
  breakCollection(dir, CAIRO, (doc) => { delete doc.license; });
  rmSync(join(dir, 'catalog.json'));
  assert.match(writeExit(4, dir), new RegExp(`warning ${CAIRO} has 1 File Items and a collection.json that is not valid`));
  assert.deepEqual(childrenOf(dir), [`./${RIDGE}/collection.json`]);
  const readme = readFileSync(join(dir, 'README.md'), 'utf8');
  for (const id of [OSU, CAIRO]) assert.ok(readme.includes(`- \`${id.slice(6)}\``));
  walk(dir);
  assert.deepEqual(wrote(writeExit(4, dir)), [], 'the root with a waiting list is still the job\'s own');
});

test('one bad Collection never stops the other Things', (t) => {
  for (const [what, mutate] of [
    ['a null link', (doc) => { doc.links.unshift(null); }],
    ['the id of another Thing', (doc) => { doc.id = CAIRO.slice(6); }],
    ['no license', (doc) => { delete doc.license; }],
  ]) {
    const dir = boardStore(t);
    breakCollection(dir, OSU, mutate);
    const out = writeExit(4, dir);
    assert.match(out, new RegExp(`warning ${OSU}`), what);
    assert.deepEqual(childrenOf(dir), [CAIRO, RIDGE].map((thing) => `./${thing}/collection.json`), what);
  }
  for (const body of ['{ half', 'null', '{"type":"Catalog","links":[],"stac_extensions":{}}']) {
    const dir = boardStore(t);
    writeFileSync(join(dir, OSU, 'collection.json'), body);
    writeExit(4, dir);
    assert.equal(childrenOf(dir).length, 2, body);
  }
});

test('a published Thing keeps its link until --drop names it', (t) => {
  const dir = boardStore(t);
  write(dir);
  const root = readFileSync(join(dir, 'catalog.json'), 'utf8');
  rmSync(join(dir, OSU, 'collection.json'));
  const out = writeExit(3, dir);
  assert.match(out, new RegExp(`warning ${OSU} has 1 File Items and no collection.json. Its published link is kept`));
  assert.deepEqual(wrote(out), []);
  breakCollection(dir, CAIRO, (doc) => { delete doc.license; });
  writeExit(3, dir);
  assert.equal(readFileSync(join(dir, 'catalog.json'), 'utf8'), root, 'nothing published is lost');

  // The other Thing is not named, so it stays.
  assert.deepEqual(wrote(writeExit(4, dir, '--drop', OSU.slice(6))), ['README.md', 'catalog.json']);
  assert.deepEqual(childrenOf(dir), [CAIRO, RIDGE].map((thing) => `./${thing}/collection.json`));
  // A Thing with a valid Collection is not dropped.
  assert.deepEqual(wrote(writeExit(4, dir, '--drop', RIDGE.slice(6))), []);
  assert.match(writeExit(4, dir, '--drop', CAIRO.slice(6), '--drop', '0'.repeat(8) + CAIRO.slice(14)), /names a Thing this store does not have/);
  assert.deepEqual(childrenOf(dir), [`./${RIDGE}/collection.json`]);
});

// A published store with two months, two Items in the first.
const published = (t) => {
  const dir = boardStore(t);
  const item = (month, day, hhmm) => `${OSU}/year=2026/month=${month}/day=${day}/data_${hhmm}_${'0'.repeat(32)}_1-9-0.json`;
  const added = [item('10', '24', '1315'), item('11', '01', '0000')];
  for (const path of added) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), '{}');
  }
  write(dir);
  return { dir, added };
};

test('a listing that ends early loses no link, whatever it misses', async (t) => {
  const { dir, added } = published(t);
  const store = localStore(dir);
  const before = treeOf(dir);
  // One new Item, so that each month and the root really are compared.
  for (const [what, cut] of [
    ['every Thing but one', { top: async () => ({ ...await store.top(), folders: [RIDGE] }) }],
    ['every Thing', { top: async () => ({ folders: [], files: new Map() }) }],
    ['every file', { filesOf: async () => new Map() }],
    ['a Collection', { filesOf: async (f) => new Map([...await store.filesOf(f)].filter(([p]) => !p.endsWith('/collection.json'))) }],
    ['an Item', { filesOf: async (f) => new Map([...await store.filesOf(f)].filter(([p]) => p !== added[0])) }],
    ['a month', { filesOf: async (f) => new Map([...await store.filesOf(f)].filter(([p]) => !p.includes('/month=11/'))) }],
  ]) {
    const plan = await planOf({ ...store, ...cut });
    assert.equal(plan.missing, true, what);
    assert.ok(plan.warnings.length > 0, what);
    assert.deepEqual(plan.writes.map((w) => w.path), [], what);
    assert.equal(plan.linked, 3, what);
  }
  assert.deepEqual(treeOf(dir), before);
});

test('a new Item is added while a missing one keeps its link', async (t) => {
  const { dir, added } = published(t);
  const store = localStore(dir);
  const fresh = added[0].replace('data_1315', 'data_1330');
  writeFileSync(join(dir, fresh), '{}');
  const plan = await planOf({ ...store, filesOf: async (f) => new Map([...await store.filesOf(f)].filter(([p]) => p !== added[0])) });
  await applyPlan(store, plan.writes);
  const hrefs = readJson(dir, OSU, 'year=2026/month=10/catalog.json').links.filter((l) => l.rel === 'item').map((l) => l.href);
  assert.equal(hrefs.length, 3);
  assert.deepEqual(hrefs, hrefs.toSorted());
  assert.deepEqual(wrote(write(dir)), [], 'the same Catalogs as from a full listing');
});

test('a dead Item or month link goes only with --drop and a direct read', async (t) => {
  const { dir, added } = published(t);
  // --drop with a listing that hides a live Item changes nothing.
  const store = localStore(dir);
  const hidden = await planOf({ ...store, filesOf: async () => new Map() }, undefined, { drop: new Set([OSU.slice(6)]) });
  assert.deepEqual(hidden.writes, []);
  for (const path of added) rmSync(join(dir, path));
  assert.match(writeExit(3, dir), new RegExp(`${OSU} has 3 published links the listing misses`));
  assert.equal(readJson(dir, OSU, 'year=2026/catalog.json').links.filter((l) => l.rel === 'child').length, 2);
  const out = write(dir, '--drop', OSU.slice(6));
  assert.match(out, /is gone and its link is dropped/);
  assert.equal(readJson(dir, OSU, 'year=2026/catalog.json').links.filter((l) => l.rel === 'child').length, 1);
  assert.equal(walk(dir).length, 3);
  assert.deepEqual(wrote(write(dir)), []);
});

test('an S3 page that says there is more and gives no token stops the run', async (t) => {
  const server = createServer((request, response) => response.end(`<?xml version="1.0"?>
<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Name>b</Name><IsTruncated>true</IsTruncated>
<CommonPrefixes><Prefix>${OSU}/</Prefix></CommonPrefixes></ListBucketResult>`));
  await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
  t.after(() => { server.closeAllConnections(); server.close(); });
  const store = await s3Store('s3://b', { endpoint: `http://127.0.0.1:${server.address().port}`, region: 'us-east-1', anonymous: true });
  await assert.rejects(store.top(), /cut a listing short/);
});

test('a store error never counts as a missing file, so --drop refuses on it', async (t) => {
  const { dir, added } = published(t);
  const drop = new Set([OSU.slice(6)]);
  // An S3 server that answers each GET from the folder, but one path with an error.
  let fail = {};
  const server = createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url, 'http://s3').pathname).slice('/b/'.length);
    const [status, code] = path === fail.path ? fail.answer : existsSync(join(dir, path)) ? [200] : [404, 'NoSuchKey'];
    response.writeHead(status);
    response.end(code ? `<?xml version="1.0"?>\n<Error><Code>${code}</Code><Message>${code}</Message></Error>` : readFileSync(join(dir, path)));
  });
  await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
  t.after(() => { server.closeAllConnections(); server.close(); });
  const s3 = await s3Store('s3://b', { endpoint: `http://127.0.0.1:${server.address().port}`, region: 'us-east-1', anonymous: true });
  const local = localStore(dir);
  const store = { ...local, read: s3.read, filesOf: async (f) => new Map([...await local.filesOf(f)].filter(([p]) => p !== added[0])) };
  // Once for the Thing itself, once for an Item the listing misses.
  for (const path of [`${OSU}/collection.json`, added[0]]) {
    for (const answer of [[403, 'AccessDenied'], [500, 'InternalError'], [404, 'NoSuchBucket']]) {
      fail = { path, answer };
      await assert.rejects(planOf(store, undefined, { drop }), { name: answer[1] }, `${path} ${answer}`);
    }
    // The control. A key that is really gone does drop the link.
    fail = { path, answer: [404, 'NoSuchKey'] };
    const { writes } = await planOf(store, undefined, { drop });
    assert.ok(writes.some((w) => w.path.endsWith('catalog.json')), path);
  }

  // A local file that is there and cannot be read. Root reads any file, so the mode only counts for other users.
  const target = join(dir, OSU, 'collection.json');
  const before = readFileSync(join(dir, 'catalog.json'), 'utf8');
  const refuses = (what) => {
    assert.match(run(dir, '--write', '--drop', OSU.slice(6)).stderr, what);
    assert.equal(run(dir, '--write', '--drop', OSU.slice(6)).status, 1);
    assert.equal(readFileSync(join(dir, 'catalog.json'), 'utf8'), before);
  };
  if (process.getuid?.() !== 0) {
    chmodSync(target, 0);
    refuses(/EACCES/);
  }
  rmSync(target);
  mkdirSync(target);
  refuses(/EISDIR/);
});

test('only catalog host names are ever written, and a bad name stops the whole plan', async () => {
  const written = [];
  const store = { write: async ({ path }) => written.push(path) };
  const good = ['catalog.json', 'README.md', 'AGENTS.md', `${OSU}/year=2026/catalog.json`, `${OSU}/year=2026/month=10/AGENTS.md`];
  await applyPlan(store, good.map((path) => ({ path })));
  assert.deepEqual(written, good);
  const day = `${OSU}/year=2026/month=10/day=24`;
  for (const path of [`${OSU}/collection.json`, `${OSU}/README.md`, `${OSU}/AGENTS.md`, `${day}/_items.json`, `${day}/data.parquet`,
    `${day}/data_1300_x.json`, `${day}/catalog.json`, `${OSU}/thumbnail.png`, `${OSU}/year=2026/month=13/catalog.json`, 'openaq/catalog.json',
    '../catalog.json', '/catalog.json', 'catalog.json.tmp', 'catalog.json\n', `${OSU}/year=2026/../catalog.json`]) {
    written.length = 0;
    await assert.rejects(applyPlan(store, [{ path: 'catalog.json' }, { path }]), /not a catalog host file/, path);
    assert.deepEqual(written, [], path);
  }
});

test('each document is written before the one that links it, and the root last', async (t) => {
  const { writes } = await planOf(localStore(boardStore(t)), readJson(HOST));
  const at = (path) => writes.findIndex((w) => w.path === path);
  assert.equal(at('catalog.json'), writes.length - 1);
  for (const thing of [OSU, CAIRO, RIDGE]) {
    const year = at(`${thing}/year=2026/catalog.json`);
    const month = writes.findIndex((w) => w.path.startsWith(`${thing}/year=2026/month=`) && w.path.endsWith('catalog.json'));
    assert.ok(month >= 0 && month < year, thing);
  }
});

test('nothing is written through a symlink', (t) => {
  const dir = boardStore(t);
  const outside = mkdtempSync(join(tmpdir(), 'catalog-host-outside-'));
  t.after(() => rmSync(outside, { recursive: true }));
  const victim = join(outside, 'victim.parquet');
  writeFileSync(victim, 'PAR1');
  const year = `${OSU}/year=2026`;
  // The old fixed temporary name, then the target itself.
  symlinkSync(victim, join(dir, year, 'catalog.json.tmp'));
  write(dir);
  assert.equal(readFileSync(victim, 'utf8'), 'PAR1');
  for (const path of ['catalog.json', `${year}/README.md`]) {
    rmSync(join(dir, path));
    symlinkSync(join(outside, 'new.json'), join(dir, path));
    assert.match(run(dir, '--host', HOST, '--write').stderr, /is a symlink/, path);
    rmSync(join(dir, path));
    write(dir);
  }
  // A year folder that is a symlink, and a Thing folder that is one.
  cpSync(join(dir, year), join(outside, 'year'), { recursive: true });
  rmSync(join(dir, year), { recursive: true });
  symlinkSync(join(outside, 'year'), join(dir, year));
  const before = treeOf(outside);
  rmSync(join(dir, 'catalog.json'));
  writeFileSync(join(outside, 'year', 'README.md'), 'old');
  before['year/README.md'] = 'old';
  assert.match(run(dir, '--host', HOST, '--write').stderr, /is a symlink/);
  assert.deepEqual(treeOf(outside), before);
  symlinkSync(outside, join(dir, `thing=${'0'.repeat(8)}${OSU.slice(14)}`));
  assert.match(run(dir, '--host', HOST).stdout, /left out, it is a symlink/);
});

test('a page of another author beside a root of the job stays', (t) => {
  const dir = boardStore(t);
  write(dir);
  const line = 'The catalog host wrote this Catalog from the files in the store.';
  const agents = '# Ours\n\nRead this first.\n\nThis is an OpenSensor catalog. Each child is one Thing, a sensor device fixed in one place or moving.\n';
  writeFileSync(join(dir, 'AGENTS.md'), agents);
  assert.match(write(dir), /the root AGENTS.md has another author/);
  assert.equal(readFileSync(join(dir, 'AGENTS.md'), 'utf8'), agents);
  // A README.md that only quotes the line is not the job's, so the root is not either.
  const readme = `# Ours\n\n${line}\n\nWe wrote the rest.\n`;
  writeFileSync(join(dir, 'README.md'), readme);
  rmSync(join(dir, OSU, 'collection.json'));
  assert.match(writeExit(3, dir), /is not from this job and is left alone/);
  assert.equal(readFileSync(join(dir, 'README.md'), 'utf8'), readme);
  // A new root beside it leaves it alone as well.
  rmSync(join(dir, 'catalog.json'));
  assert.match(write(dir), /the root README.md has another author/);
  assert.equal(readFileSync(join(dir, 'README.md'), 'utf8'), readme);
});

test('--join never moves updated back', (t) => {
  for (const [updated, want] of [['2030-01-01T00:00:00Z', '2030-01-01T00:00:00Z'], ['2026-12-11T23:07:14+00:00', '2026-12-11T23:07:14+00:00'],
    ['2020-01-01T00:00:00Z', readJson('examples/catalog.json').updated], [undefined, readJson('examples/catalog.json').updated]]) {
    const dir = boardStore(t);
    writeFileSync(join(dir, 'catalog.json'), JSON.stringify({ type: 'Catalog', stac_version: '1.1.0', id: 'mine', description: 'Mine.', links: [], updated }));
    write(dir, '--join');
    assert.equal(readJson(dir, 'catalog.json').updated, want);
  }
});

test('a root of the job that links no Thing any more has no updated', (t) => {
  const dir = boardStore(t);
  write(dir);
  const things = [OSU, CAIRO, RIDGE];
  for (const thing of things) rmSync(join(dir, thing, 'collection.json'));
  write(dir, ...things.flatMap((thing) => ['--drop', thing.slice(6)]));
  assert.deepEqual(childrenOf(dir), []);
  assert.equal('updated' in readJson(dir, 'catalog.json'), false);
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
  // With every Thing dropped, the other datasets are still there.
  for (const thing of [OSU, CAIRO, RIDGE]) rmSync(join(dir, thing, 'collection.json'));
  writeExit(3, dir, '--join');
  assert.deepEqual(readJson(dir, 'catalog.json'), merged);
  write(dir, '--join', ...[OSU, CAIRO, RIDGE].flatMap((thing) => ['--drop', thing.slice(6)]));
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
  for (const body of ['{"type":"Collection","links":[]}', '{ half a file', 'null', 'false', '0', '""']) {
    writeFileSync(join(dir, 'catalog.json'), body);
    assert.equal(run(dir, '--host', HOST, '--write').status, 1);
    assert.deepEqual(treeOf(dir), { ...before, 'catalog.json': body });
  }
  const empty = join(dir, 'empty');
  mkdirSync(empty);
  assert.match(write(empty), /no Thing folder here/);
  assert.deepEqual(readdirSync(empty), []);
  for (const args of [[], [dir, dir], ['gs://bucket'], [dir, '--delete'], ['s3://bucket', '--anonymous', '--write'], [dir, '--host', 'package.json'],
    [dir, '--drop', 'all'], [join(dir, OSU)]]) {
    assert.equal(run(...(args.length ? args : ['--write'])).status, 2, args.join(' '));
  }
});
