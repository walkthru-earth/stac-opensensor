// Runs the catalog host job against moto, a local S3 server, then reads the result with pystac over plain HTTP GET.
// It needs uv on the PATH, which fetches both Python tools. No request leaves this machine for a bucket.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { CreateBucketCommand, ListObjectsV2Command, PutBucketPolicyCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { planOf, s3Store } from './catalog-host.mjs';

const BUCKET = 'things';
const PREFIX = 'open/data';
const HOST_FILES = /^(thing=[^/]+\/year=[^/]+\/(month=[^/]+\/)?)?(catalog\.json|README\.md|AGENTS\.md)$/;
// Dummy keys, passed the way the standard provider chain reads them. moto takes any.
Object.assign(process.env, { AWS_ACCESS_KEY_ID: 'test', AWS_SECRET_ACCESS_KEY: 'test', AWS_REGION: 'us-east-1' });
delete process.env.AWS_SESSION_TOKEN;
delete process.env.AWS_PROFILE;

let [server, endpoint, client] = [];
const put = (path, body) => client.send(new PutObjectCommand({ Bucket: BUCKET, Key: `${PREFIX}/${path}`, Body: body }));
const examples = readdirSync('examples', { recursive: true, withFileTypes: true }).filter((e) => e.isFile())
  .map((e) => join(e.parentPath, e.name).slice('examples/'.length));
const run = (...args) => {
  const result = spawnSync(process.execPath, ['scripts/catalog-host.mjs', `s3://${BUCKET}/${PREFIX}`, '--endpoint', endpoint,
    '--host', 'fixtures/host.json', ...args], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
};

before(async () => {
  const port = await new Promise((done) => {
    const probe = createServer().listen(0, '127.0.0.1', () => {
      const { port: free } = probe.address();
      probe.close(() => done(free));
    });
  });
  endpoint = `http://127.0.0.1:${port}`;
  server = spawn('uvx', ['--from', 'moto[server]==5.2.7', 'moto_server', '-H', '127.0.0.1', '-p', String(port)],
    { stdio: 'ignore', detached: true });
  client = new S3Client({ endpoint, forcePathStyle: true });
  for (let i = 0; ; i += 1) {
    try {
      await fetch(endpoint);
      break;
    } catch (e) {
      if (i > 240) throw e;
      await new Promise((done) => { setTimeout(done, 250); });
    }
  }
  await client.send(new CreateBucketCommand({ Bucket: BUCKET }));
  // Public read and list, as an open data bucket has.
  await client.send(new PutBucketPolicyCommand({ Bucket: BUCKET, Policy: JSON.stringify({ Version: '2012-10-17', Statement: [
    { Effect: 'Allow', Principal: '*', Action: ['s3:GetObject', 's3:ListBucket'], Resource: [`arn:aws:s3:::${BUCKET}`, `arn:aws:s3:::${BUCKET}/*`] },
  ] }) }));
  for (const path of examples.filter((p) => !HOST_FILES.test(p))) await put(path, readFileSync(join('examples', path)));
});
after(() => {
  client?.destroy();
  // uvx starts the server as a child, so the whole group goes.
  if (server?.pid) process.kill(-server.pid);
});

test('the job writes the host files of examples/ and a rerun writes none', async () => {
  assert.match(run(), /21 files to write/);
  const count = async () => (await client.send(new ListObjectsV2Command({ Bucket: BUCKET }))).KeyCount;
  const boards = await count();
  assert.match(run('--write'), /21 files written/);
  assert.equal(await count(), boards + 21);
  for (const path of examples) {
    const answer = await fetch(`${endpoint}/${BUCKET}/${PREFIX}/${path}`);
    assert.equal(answer.status, 200, path);
    assert.deepEqual(Buffer.from(await answer.arrayBuffer()), readFileSync(join('examples', path)), path);
  }
  assert.match(run('--write'), /0 files written, 21 unchanged/);
  assert.match(run('--anonymous'), /0 files to write, 21 unchanged/);
});

test('pystac reaches every Thing, month and Item from the root URL', () => {
  const code = `
import sys, pystac
root = pystac.Catalog.from_file(sys.argv[1])
things = list(root.get_children())
months = [m for t in things for y in t.get_children() for m in y.get_children()]
items = [i for m in months for i in m.get_items()]
assert all(i.get_collection().id in {t.id for t in things} for i in items)
print(len(things), len(months), len(items))
`;
  const result = spawnSync('uvx', ['--with', 'pystac==1.16.1', 'python', '-c', code, `${endpoint}/${BUCKET}/${PREFIX}/catalog.json`],
    { encoding: 'utf8' });
  assert.equal(result.stdout.trim(), '3 3 3', result.stderr);
});

test('a root that another writer changed after the read is not overwritten', async () => {
  const path = 'catalog.json';
  const url = `${endpoint}/${BUCKET}/${PREFIX}/${path}`;
  const original = readFileSync('examples/catalog.json');
  const stale = JSON.parse(original);
  stale.links = stale.links.filter((l) => l.rel !== 'child');
  await put(path, JSON.stringify(stale));
  const store = await s3Store(`s3://${BUCKET}/${PREFIX}`, { endpoint });
  const plan = await planOf(store);
  const write = plan.writes.find((w) => w.path === path);
  await put(path, original);
  await assert.rejects(store.write(write), /Another writer is at work/);
  assert.deepEqual(Buffer.from(await (await fetch(url)).arrayBuffer()), original);
  // The same holds for a file that did not exist when it was planned.
  await assert.rejects(store.write({ ...write, etag: undefined }), /Another writer is at work/);
});

test('a listing of more than one page is read to its end', async () => {
  const two = (n) => String(n).padStart(2, '0');
  const folder = 'thing=00000000-0000-4000-8000-000000000000/year=2026/month=01';
  const names = Array.from({ length: 1005 }, (_, i) => `${folder}/day=${two(1 + Math.floor(i / 96))}`
    + `/data_${two(Math.floor(i / 4) % 24)}${two((i % 4) * 15)}.json`);
  while (names.length > 0) await Promise.all(names.splice(0, 50).map((name) => put(name, '{}')));
  assert.match(run(), /has 1005 File Items and no collection\.json/);
});
