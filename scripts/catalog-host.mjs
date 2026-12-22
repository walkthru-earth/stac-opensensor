#!/usr/bin/env node
// The catalog host job. It lists one store prefix and writes the root Catalog and the year and month Catalogs of each
// Thing, each with its README.md and AGENTS.md. PROFILE.md, Catalog host documents, has the rules, and
// docs/catalog-host.md says how to run it.
//   npm run --silent catalog -- <folder or s3://bucket/prefix> [--host <host.json>] [--endpoint <url>] [--region <name>]
//     [--anonymous] [--join] [--write]
// Without --write it only prints the plan. It never deletes, and HOST_FILE is the only set of names it can write,
// so a Parquet file, a File Item, a day index or a board's Collection, README.md or AGENTS.md is out of its reach.
// A root Catalog it did not create is left alone. --join lets it add the Thing links there and change nothing else.
// S3 credentials come only from the standard AWS provider chain. --anonymous reads a public store with none.
// The exit code is 0 when the plan is printed or written, 1 on a failure and 2 on a usage error.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { microsOf } from './canonical.mjs';
import { catalogErrors, loadRegistries, validateDocument } from './checks.mjs';
import {
  HOST_AGENTS_LINE, HOST_README_LINE, buildRootCatalog, buildThingCatalogs, renderCatalogAgents, renderCatalogReadme,
} from './portolan.mjs';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const THING_FOLDER = new RegExp(`^thing=(${UUID})$`);
// A File Item under its Thing folder. Any other JSON of a day folder, such as the _items.json index, is not one.
const ITEM_FILE = /^year=[0-9]{4}\/month=(0[1-9]|1[0-2])\/day=[0-9]{2}\/data_[0-9]{4}_[0-9a-f]{32}_[0-9]+-[0-9]+-[0-9]+\.json$/;
const HOST_FILE = new RegExp(`^(thing=${UUID}/year=[0-9]{4}/(month=[0-9]{2}/)?)?(catalog\\.json|README\\.md|AGENTS\\.md)$`);

const md5 = (bytes) => createHash('md5').update(bytes).digest('hex');
const jsonOf = (doc) => `${JSON.stringify(doc, null, 2)}\n`;

// A store lists the folders and files directly under it, lists every file of one folder, reads and writes.
// Paths are relative to the store. A listed file maps to its S3 ETag, or to undefined in a local folder.
const localStore = (root) => {
  if (!statSync(root).isDirectory()) throw new Error(`${root} is not a folder`);
  return {
    top: async () => {
      const entries = readdirSync(root, { withFileTypes: true });
      return {
        folders: entries.filter((e) => e.isDirectory()).map((e) => e.name),
        files: new Map(entries.filter((e) => e.isFile()).map((e) => [e.name, undefined])),
      };
    },
    filesOf: async (folder) => new Map(readdirSync(join(root, folder), { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile()).map((e) => [join(e.parentPath, e.name).slice(join(root, '/').length), undefined])),
    read: async (path) => ({ body: readFileSync(join(root, path)) }),
    // Written beside the target and renamed, so a stopped run never leaves half a Catalog.
    write: async ({ path, body }) => {
      const target = join(root, path);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(`${target}.tmp`, body);
      renameSync(`${target}.tmp`, target);
    },
  };
};

export const s3Store = async (url, { endpoint, region, anonymous }) => {
  const { GetObjectCommand, PutObjectCommand, S3Client, paginateListObjectsV2 } = await import('@aws-sdk/client-s3');
  const [, bucket, rest] = /^s3:\/\/([^/]+)\/?(.*)$/.exec(url);
  const prefix = rest.replace(/\/+$/, '') && `${rest.replace(/\/+$/, '')}/`;
  const client = new S3Client({
    // Many S3 compatible stores do not know the newer default checksums of the SDK.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    ...(region ? { region } : {}),
    ...(endpoint ? { endpoint, forcePathStyle: true } : {}),
    ...(anonymous ? { credentials: { accessKeyId: '', secretAccessKey: '' }, signer: { sign: async (request) => request } } : {}),
  });
  const list = async (input) => {
    const [folders, files] = [[], new Map()];
    for await (const page of paginateListObjectsV2({ client }, { Bucket: bucket, ...input })) {
      for (const { Prefix } of page.CommonPrefixes ?? []) folders.push(basename(Prefix));
      for (const { Key, ETag } of page.Contents ?? []) files.set(Key.slice(prefix.length), ETag);
    }
    return { folders, files };
  };
  return {
    top: () => list({ Prefix: prefix, Delimiter: '/' }),
    filesOf: async (folder) => (await list({ Prefix: `${prefix}${folder}/` })).files,
    read: async (path) => {
      const answer = await client.send(new GetObjectCommand({ Bucket: bucket, Key: `${prefix}${path}` }));
      return { body: Buffer.from(await answer.Body.transformToByteArray()), etag: answer.ETag };
    },
    // The write holds only while the object is still the one the plan read, so another writer's root is never lost.
    write: async ({ path, body, etag }) => {
      try {
        await client.send(new PutObjectCommand({
          Bucket: bucket,
          Key: `${prefix}${path}`,
          Body: body,
          ContentType: path.endsWith('.json') ? 'application/json' : 'text/markdown; charset=utf-8',
          ...(etag ? { IfMatch: etag } : { IfNoneMatch: '*' }),
        }));
      } catch (e) {
        if (e.$metadata?.httpStatusCode !== 412) throw e;
        throw new Error(`${path} changed after it was read. Another writer is at work, so run the job again`);
      }
    },
  };
};

const isChild = (link) => link?.rel === 'child';
const isThingLink = (link) => isChild(link) && /^(\.\/)?thing=/i.test(link.href);

// The Thing links of a root Catalog replaced by today's. Every other field and link stays as it is, in its place.
const mergeRoot = (existing, fresh) => {
  const others = existing.links.filter((l) => !isThingLink(l));
  const things = fresh.links.filter(isThingLink);
  const license = others.findIndex((l) => l?.rel === 'license');
  const lastChild = others.findLastIndex(isChild);
  // Where the Thing links were, else after the other datasets, else before the license as in a new root.
  const at = [existing.links.findIndex(isThingLink), lastChild < 0 ? license : lastChild + 1, others.length].find((i) => i >= 0);
  const shared = lastChild >= 0 && existing.updated;
  const updated = !fresh.updated || (shared && microsOf(existing.updated) > microsOf(fresh.updated))
    ? existing.updated : fresh.updated;
  return { ...existing, ...(updated ? { updated } : {}), links: others.toSpliced(at, 0, ...things) };
};

// Reads the store and returns { writes, unchanged, linked, notes }. The writes are in the order they must happen,
// a document before the one that links it and the root Catalog last, so a stopped run leaves no dead link.
export const planOf = async (store, host, join = false) => {
  const plan = { writes: [], unchanged: 0, linked: 0, notes: [] };
  const compare = async (path, text, files, current) => {
    const body = Buffer.from(text);
    // The ETag of a plain upload is the MD5 of its bytes. When it is something else the bytes are read.
    const same = files.has(path) && files.get(path)?.replaceAll('"', '') === md5(body);
    const now = files.has(path) && !same ? current ?? await store.read(path) : undefined;
    if (same || now?.body.equals(body)) plan.unchanged += 1;
    else plan.writes.push({ path, body, etag: now?.etag });
  };

  const top = await store.top();
  const regs = loadRegistries();
  const [things, waiting] = [[], []];
  for (const folder of top.folders.filter((f) => f.startsWith('thing=')).sort()) {
    const id = THING_FOLDER.exec(folder)?.[1];
    if (!id) {
      plan.notes.push(`${folder} left out, the folder is not thing= and a lower case UUID`);
      continue;
    }
    const files = await store.filesOf(folder);
    const items = [...files.keys()].map((path) => path.slice(folder.length + 1)).filter((path) => ITEM_FILE.test(path))
      .map((path) => ({ path, item: { id: basename(path, '.json') } }));
    const leaveOut = (why) => {
      waiting.push(id);
      plan.notes.push(`${folder} not linked, ${why}. It has ${items.length} File Items`);
    };
    if (!files.has(`${folder}/collection.json`)) {
      leaveOut('it has no collection.json');
      continue;
    }
    let collection;
    let errors;
    try {
      collection = JSON.parse((await store.read(`${folder}/collection.json`)).body.toString('utf8'));
      const checked = validateDocument('collection.json', collection, regs);
      errors = checked.kind === 'collection' ? checked.errors : ['it is not a Collection'];
      if (errors.length === 0 && collection.id !== id) errors = [`its id ${collection.id} is not the folder's`];
    } catch (e) {
      if (!(e instanceof SyntaxError)) throw e;
      errors = [e.message];
    }
    if (errors.length > 0) {
      leaveOut(`its collection.json is not valid, ${errors.join(', ')}`);
      continue;
    }
    things.push({ collection });
    const catalogs = buildThingCatalogs(collection, items);
    const listed = catalogs.flatMap(({ catalog }) => catalog.links).filter((l) => l.rel === 'item').length;
    if (listed < items.length) {
      plan.notes.push(`${folder} has ${items.length - listed} File Items from a year its Collection does not link yet`);
    }
    // buildThingCatalogs gives a year before its months, so the reverse writes each month first.
    for (const { path, catalog } of catalogs.reverse()) {
      const at = `${folder}/${dirname(path)}`;
      await compare(`${at}/README.md`, renderCatalogReadme(catalog), files);
      await compare(`${at}/AGENTS.md`, renderCatalogAgents(catalog), files);
      await compare(`${at}/catalog.json`, jsonOf(catalog), files);
    }
  }
  plan.linked = things.length;
  if (things.length + waiting.length === 0) {
    plan.notes.push('no Thing folder here, so there is nothing to write. Check the prefix');
    return plan;
  }

  const current = top.files.has('catalog.json') ? await store.read('catalog.json') : undefined;
  const existing = current && JSON.parse(current.body.toString('utf8'));
  if (existing && (existing.type !== 'Catalog' || !Array.isArray(existing.links))) {
    throw new Error('the root catalog.json is not a STAC Catalog, so it is left alone');
  }
  if (!existing && !host) throw new Error('there is no root catalog.json yet. Give its id, title and description with --host');
  const updated = things.map(({ collection }) => collection.updated)
    .reduce((a, b) => (a && microsOf(a) >= microsOf(b) ? a : b), undefined);
  const fresh = buildRootCatalog({ ...host, updated, things });
  const root = existing ? mergeRoot(existing, fresh) : fresh;
  const readme = top.files.has('README.md') ? await store.read('README.md') : undefined;
  // The job writes the README.md before the root, so a root of its own always has one with this line and links only Things.
  const own = !existing || (readme?.body.includes(HOST_README_LINE) && !root.links.some((l) => isChild(l) && !isThingLink(l)));
  if (!own && !join) {
    plan.linked = existing.links.filter(isThingLink).length;
    plan.notes.push(`the root catalog.json, ${existing.id}, is not from this job and is left alone. --join adds the Thing links to it`);
    return plan;
  }
  for (const [path, line, text, page] of [
    ['README.md', HOST_README_LINE, renderCatalogReadme(root, waiting), readme],
    ['AGENTS.md', HOST_AGENTS_LINE, renderCatalogAgents(root),
      top.files.has('AGENTS.md') ? await store.read('AGENTS.md') : undefined],
  ]) {
    // Pages of a joined root, or pages worded by someone else, belong to their author.
    if (own && (!page || page.body.includes(line))) await compare(path, text, top.files, page);
    else plan.notes.push(`the root ${path} ${page ? 'has another author and is left alone' : 'is missing and its author must add it'}`);
  }
  if (isDeepStrictEqual(root, existing)) plan.unchanged += 1;
  else await compare('catalog.json', jsonOf(root), top.files, current);
  for (const e of catalogErrors(root)) plan.notes.push(`the root Catalog does not follow the profile, ${e}`);
  return plan;
};

const usage = `usage: npm run --silent catalog -- <folder or s3://bucket/prefix> [--host <host.json>] [--endpoint <url>]
  [--region <name>] [--anonymous] [--join] [--write]`;
const optionsOf = () => {
  try {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: {
        host: { type: 'string' },
        endpoint: { type: 'string' },
        region: { type: 'string' },
        anonymous: { type: 'boolean' },
        join: { type: 'boolean' },
        write: { type: 'boolean' },
      },
    });
    if (positionals.length !== 1) throw new Error('give one store');
    if (/^[a-z0-9]+:\/\//.test(positionals[0]) && !/^s3:\/\/[^/]+/.test(positionals[0])) throw new Error('a store is a folder or an s3:// URL');
    if (values.anonymous && values.write) throw new Error('--anonymous only reads, so it does not go with --write');
    const from = process.env.INIT_CWD ?? process.cwd();
    const host = values.host && JSON.parse(readFileSync(resolve(from, values.host), 'utf8'));
    if (host && !['id', 'title', 'description'].every((k) => typeof host[k] === 'string' && host[k].trim())) {
      throw new Error('--host needs a JSON file with id, title and description');
    }
    return { ...values, host, store: positionals[0].startsWith('s3://') ? positionals[0] : resolve(from, positionals[0]) };
  } catch (e) {
    console.error(`${e.message}\n${usage}`);
    return undefined;
  }
};

const main = async () => {
  const options = optionsOf();
  if (!options) return 2;
  try {
    const store = options.store.startsWith('s3://') ? await s3Store(options.store, options) : localStore(options.store);
    const { writes, unchanged, linked, notes } = await planOf(store, options.host, options.join);
    for (const note of notes) console.log(`note ${note}`);
    for (const write of writes) {
      if (!HOST_FILE.test(write.path)) throw new Error(`${write.path} is not a catalog host file`);
      if (options.write) await store.write(write);
      console.log(`${options.write ? 'wrote' : 'would write'} ${write.path}, ${write.body.length} bytes`);
    }
    console.log(`${linked} Things linked, ${writes.length} files ${options.write ? 'written' : 'to write'}, ${unchanged} unchanged`);
    if (!options.write) console.log('Dry run, nothing was written. Add --write to write.');
    return 0;
  } catch (e) {
    console.error(`failed, ${e.message}`);
    return 1;
  }
};

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) process.exitCode = await main();
