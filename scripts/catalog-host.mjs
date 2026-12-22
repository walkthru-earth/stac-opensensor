#!/usr/bin/env node
// The catalog host job. It lists one store prefix and writes the root Catalog and the year and month Catalogs of each
// Thing, each with its README.md and AGENTS.md. PROFILE.md, Catalog host documents, has the rules, and
// docs/catalog-host.md says how to run it.
//   npm run --silent catalog -- <folder or s3://bucket/prefix> [--host <host.json>] [--endpoint <url>] [--region <name>]
//     [--anonymous] [--join] [--drop <uuid>] [--write]
// Without --write it only prints the plan. It never deletes, and HOST_FILE is the only set of names it can write,
// so a Parquet file, a File Item, a day index or a board's Collection, README.md or AGENTS.md is out of its reach.
// A root Catalog it did not create is left alone. --join lets it add the Thing links there and change nothing else.
// S3 credentials come only from the standard AWS provider chain. --anonymous reads a public store with none.
// A listing only ever adds links. A link a published Catalog already has stays when the listing misses its target.
// --drop <uuid> takes out the dead links of one Thing, each only after a direct read finds nothing there.
// The exit code is 0 when all is well, 1 on a failure and 2 on a usage error. The plan is printed or written with
// 3 when the listing misses something that is published, and with 4 when a Collection is not valid.
import { createHash, randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { microsOf } from './canonical.mjs';
import { before, catalogErrors, loadRegistries, validateDocument } from './checks.mjs';
import {
  HOST_AGENTS_LINE, HOST_README_LINE, buildRootCatalog, buildThingCatalogs, renderCatalogAgents, renderCatalogReadme,
} from './portolan.mjs';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const THING_FOLDER = new RegExp(`^thing=(${UUID})$`);
// A File Item under its Thing folder. Any other JSON of a day folder, such as the _items.json index, is not one.
const ITEM_FILE = /^year=[0-9]{4}\/month=(0[1-9]|1[0-2])\/day=(0[1-9]|[12][0-9]|3[01])\/data_([01][0-9]|2[0-3])[0-5][0-9]_[0-9a-f]{32}_[0-9]+-[0-9]+-[0-9]+\.json$/;
const HOST_FILE = new RegExp(`^(thing=${UUID}/year=[0-9]{4}/(month=(0[1-9]|1[0-2])/)?)?(catalog\\.json|README\\.md|AGENTS\\.md)$`);

const md5 = (bytes) => createHash('md5').update(bytes).digest('hex');
const jsonOf = (doc) => `${JSON.stringify(doc, null, 2)}\n`;

// A store lists the folders and files directly under it, lists every file of one folder, reads and writes.
// A read gives undefined when nothing is there.
// Paths are relative to the store. A listed file maps to its S3 ETag, or to undefined in a local folder.
export const localStore = (root) => {
  if (!statSync(root).isDirectory()) throw new Error(`${root} is not a folder`);
  return {
    top: async () => {
      const entries = readdirSync(root, { withFileTypes: true });
      return {
        folders: entries.filter((e) => e.isDirectory()).map((e) => e.name),
        symlinks: entries.filter((e) => e.isSymbolicLink()).map((e) => e.name),
        files: new Map(entries.filter((e) => e.isFile()).map((e) => [e.name, undefined])),
      };
    },
    filesOf: async (folder) => (lstatSync(join(root, folder), { throwIfNoEntry: false })?.isDirectory()
      ? new Map(readdirSync(join(root, folder), { recursive: true, withFileTypes: true })
        .filter((e) => e.isFile()).map((e) => [join(e.parentPath, e.name).slice(join(root, '/').length), undefined]))
      : new Map()),
    read: async (path) => {
      try {
        return { body: readFileSync(join(root, path)) };
      } catch (e) {
        if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return undefined;
        throw e;
      }
    },
    // Written beside the target under a new name and renamed, so a stopped run never leaves half a Catalog.
    // Neither the target nor a folder above it may be a symlink, since the write could land outside the store.
    write: async ({ path, body }) => {
      const parts = path.split('/');
      for (const [i] of parts.entries()) {
        const at = parts.slice(0, i + 1).join('/');
        if (lstatSync(join(root, at), { throwIfNoEntry: false })?.isSymbolicLink()) {
          throw new Error(`${at} is a symlink, and the job does not write through one`);
        }
      }
      const target = join(root, path);
      mkdirSync(dirname(target), { recursive: true });
      const temporary = `${target}.${randomUUID()}.tmp`;
      writeFileSync(temporary, body, { flag: 'wx' });
      renameSync(temporary, target);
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
      // The SDK takes a page with no token for the last one, also when the store says there is more.
      if (page.IsTruncated && !page.NextContinuationToken) {
        throw new Error('the store cut a listing short and gave no token for the rest');
      }
      for (const { Prefix } of page.CommonPrefixes ?? []) folders.push(basename(Prefix));
      for (const { Key, ETag } of page.Contents ?? []) files.set(Key.slice(prefix.length), ETag);
    }
    return { folders, files };
  };
  return {
    top: () => list({ Prefix: prefix, Delimiter: '/' }),
    filesOf: async (folder) => (await list({ Prefix: `${prefix}${folder}/` })).files,
    read: async (path) => {
      try {
        const answer = await client.send(new GetObjectCommand({ Bucket: bucket, Key: `${prefix}${path}` }));
        return { body: Buffer.from(await answer.Body.transformToByteArray()), etag: answer.ETag };
      } catch (e) {
        if (e.$metadata?.httpStatusCode === 404 && e.name !== 'NoSuchBucket') return undefined;
        throw e;
      }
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
const THING_LINK = new RegExp(`^(?:\\./)?thing=(${UUID})/collection\\.json$`);
const thingOf = (link) => (isChild(link) ? THING_LINK.exec(link.href)?.[1] : undefined);

// A root README.md of the host ends with its line, or with the list of Things without a Collection after it.
const OWN_README = new RegExp(`(^|\\n)${HOST_README_LINE.replaceAll('.', '\\.')}\\n(\\n## Things without a Collection\\n[^]*)?$`);
const isOwnReadme = (page) => OWN_README.test(page.body.toString('utf8'));
const isOwnAgents = (page) => page.body.toString('utf8').split('\n')[2] === HOST_AGENTS_LINE;

// The Thing links of a root Catalog replaced by today's. Every other field and link stays as it is, in its place.
// forward keeps the later updated of the two.
const mergeRoot = (existing, fresh, forward) => {
  const others = existing.links.filter((l) => !thingOf(l));
  const license = others.findIndex((l) => l?.rel === 'license');
  const lastChild = others.findLastIndex(isChild);
  // Where the Thing links were, else after the other datasets, else before the license as in a new root.
  const at = [existing.links.findIndex(thingOf), lastChild < 0 ? license : lastChild + 1, others.length].find((i) => i >= 0);
  const updated = !fresh.updated || (forward && existing.updated && !before(existing.updated, fresh.updated))
    ? existing.updated : fresh.updated;
  return { ...existing, ...(updated ? { updated } : {}), links: others.toSpliced(at, 0, ...fresh.links.filter(thingOf)) };
};

const parseCatalog = (page, path) => {
  let doc;
  try {
    doc = JSON.parse(page.body.toString('utf8'));
  } catch (e) {
    throw new Error(`${path} is not JSON, ${e.message}, so it is left alone`);
  }
  if (doc?.type !== 'Catalog' || !Array.isArray(doc.links)) throw new Error(`${path} is not a STAC Catalog, so it is left alone`);
  return doc;
};

// Reads the store and returns { writes, unchanged, linked, notes, warnings, missing, invalid }. The writes are in the
// order they must happen, a document before the one that links it and the root Catalog last, so a stopped run leaves
// no dead link. drop is a Set of Thing ids.
export const planOf = async (store, host, { join: joining = false, drop = new Set() } = {}) => {
  const plan = { writes: [], unchanged: 0, linked: 0, notes: [], warnings: [], missing: false, invalid: false };
  const missing = (text) => {
    plan.missing = true;
    plan.warnings.push(text);
  };
  const pages = new Map();
  const read = async (path) => {
    if (!pages.has(path)) pages.set(path, await store.read(path));
    return pages.get(path);
  };
  // The ETag of a plain upload is the MD5 of its bytes, so an equal one saves the read.
  const isPublished = (path, text, files) => files.get(path)?.replaceAll('"', '') === md5(text);
  const compare = async (path, text, files) => {
    const body = Buffer.from(text);
    const now = isPublished(path, body, files) ? { body } : await read(path);
    if (now?.body.equals(body)) plan.unchanged += 1;
    else plan.writes.push({ path, body, etag: now?.etag });
  };

  const top = await store.top();
  const current = await read('catalog.json');
  const existing = current && parseCatalog(current, 'the root catalog.json');
  const published = new Map((existing?.links ?? []).filter(thingOf).map((l) => [thingOf(l), l]));
  for (const folder of [...top.folders, ...top.symlinks ?? []].filter((f) => f.startsWith('thing=')).sort()) {
    if (!THING_FOLDER.test(folder)) plan.notes.push(`${folder} left out, the folder is not thing= and a lower case UUID`);
    else if (top.symlinks?.includes(folder)) plan.notes.push(`${folder} left out, it is a symlink`);
  }
  const listed = new Set(top.folders.map((f) => THING_FOLDER.exec(f)?.[1]).filter(Boolean));
  const regs = loadRegistries();
  const [things, waiting] = [[], []];
  let keptThings = 0;

  for (const id of [...new Set([...listed, ...published.keys()])].sort()) {
    const folder = `thing=${id}`;
    const files = await store.filesOf(folder);
    const items = [...files.keys()].map((path) => path.slice(folder.length + 1)).filter((path) => ITEM_FILE.test(path));
    const page = await read(`${folder}/collection.json`);
    // A Thing with no valid Collection. A published link stays until someone drops it, a new one is not made.
    const leaveOut = (why) => {
      const text = `${folder} has ${items.length} File Items and ${why}`;
      if (published.has(id) && !drop.has(id)) {
        things.push({ collection: { id, title: published.get(id).title } });
        keptThings += 1;
        const kept = `${text}. Its published link is kept. To take it out, run with --drop ${id}`;
        if (page) plan.warnings.push(kept);
        else missing(kept);
        return;
      }
      if (listed.has(id)) waiting.push(id);
      (page ? plan.warnings : plan.notes).push(`${text}. It is not linked`);
    };
    if (!page) {
      leaveOut('no collection.json');
      continue;
    }
    if (!files.has(`${folder}/collection.json`)) missing(`${folder}/collection.json is there but not in the listing, so the listing is not complete`);

    let collection;
    let build;
    let catalogs;
    try {
      collection = JSON.parse(page.body.toString('utf8'));
      if (collection?.type !== 'Collection') throw new Error('it is not a Collection');
      const { errors } = validateDocument('collection.json', collection, regs);
      if (errors.length > 0) throw new Error(errors.join(', '));
      if (collection.id !== id) throw new Error(`its id ${collection.id} is not the one of its folder`);
      build = (paths) => buildThingCatalogs(collection, paths.map((path) => ({ path, item: { id: basename(path, '.json') } })));
      catalogs = build(items);
    } catch (e) {
      // Whatever a board uploads, one bad Collection never stops the other Things.
      plan.invalid = true;
      leaveOut(`a collection.json that is not valid, ${e.message}`);
      continue;
    }

    // The links the published Catalogs have and the listing misses. A lost month brings the Items of its own Catalog.
    const [lostItems, lostMonths] = [new Set(), new Map()];
    const linksOf = async (path) => {
      const now = await read(`${folder}/${path}`);
      return now ? parseCatalog(now, `${folder}/${path}`).links : [];
    };
    const loseItems = async (month) => {
      for (const link of await linksOf(`${month}/catalog.json`)) {
        const path = link?.rel === 'item' && join(month, String(link.href));
        if (path && ITEM_FILE.test(path) && !items.includes(path)) lostItems.add(path);
      }
    };
    try {
      for (const { path, catalog } of catalogs) {
        if (isPublished(`${folder}/${path}`, jsonOf(catalog), files)) continue;
        if (path.includes('/month=')) {
          await loseItems(dirname(path));
          continue;
        }
        for (const link of (await linksOf(path)).filter(isChild)) {
          if (!/^\.\/month=(0[1-9]|1[0-2])\/catalog\.json$/.test(link.href) || catalog.links.some((l) => l.href === link.href)) continue;
          lostMonths.set(join(dirname(path), link.href), link);
          await loseItems(dirname(join(dirname(path), link.href)));
        }
      }
    } catch (e) {
      if (!e.message.includes('so it is left alone')) throw e;
      plan.invalid = true;
      plan.warnings.push(`${folder} is not updated, ${e.message.replace(`${folder}/`, '')}`);
      things.push({ collection });
      continue;
    }
    if (lostItems.size + lostMonths.size > 0) {
      const gone = [];
      if (drop.has(id)) {
        for (const lost of [lostItems, lostMonths]) {
          for (const path of [...lost.keys()]) {
            if (await read(`${folder}/${path}`)) continue;
            lost.delete(path);
            gone.push(path);
          }
        }
        // A month whose Items are all gone has nothing left to link.
        for (const path of [...lostMonths.keys()]) {
          if ([...lostItems].some((item) => item.startsWith(`${dirname(path)}/`))) continue;
          lostMonths.delete(path);
          gone.push(path);
        }
      }
      for (const path of gone) plan.notes.push(`${folder}/${path} is gone and its link is dropped`);
      const kept = [...lostItems, ...lostMonths.keys()].sort();
      if (kept.length > 0) {
        missing(`${folder} has ${kept.length} published links the listing misses, first ${kept[0]}. They are kept. `
          + `If they are really gone, run with --drop ${id}`);
      }
      catalogs = build([...items, ...lostItems]);
      for (const [path, link] of lostMonths) {
        const { links } = catalogs.find((c) => c.path === `${path.split('/')[0]}/catalog.json`).catalog;
        if (links.some((l) => l.href === link.href)) continue;
        const next = links.findIndex((l) => isChild(l) && l.href > link.href);
        links.splice(next < 0 ? links.length : next, 0, link);
      }
    }

    things.push({ collection });
    const years = new Set(catalogs.map(({ path }) => path.split('/')[0]));
    const later = items.filter((path) => !years.has(path.split('/')[0])).length;
    if (later > 0) plan.notes.push(`${folder} has ${later} File Items from a year its Collection does not link yet`);
    // buildThingCatalogs gives a year before its months, so the reverse writes each month first.
    for (const { path, catalog } of catalogs.reverse()) {
      const at = `${folder}/${dirname(path)}`;
      await compare(`${at}/README.md`, renderCatalogReadme(catalog), files);
      await compare(`${at}/AGENTS.md`, renderCatalogAgents(catalog), files);
      await compare(`${at}/catalog.json`, jsonOf(catalog), files);
    }
  }
  const unlisted = [...published.keys()].filter((id) => !listed.has(id) && !drop.has(id));
  if (unlisted.length > 0) missing(`the listing misses ${unlisted.length} published Things, ${unlisted.join(', ')}`);
  for (const id of drop) {
    if (!listed.has(id) && !published.has(id)) plan.notes.push(`--drop ${id} names a Thing this store does not have`);
  }
  if (things.length + waiting.length + published.size === 0) {
    plan.notes.push('no Thing folder here, so there is nothing to write. Check the prefix');
    return plan;
  }

  if (!existing && !host) throw new Error('there is no root catalog.json yet. Give its id, title and description with --host');
  const readme = await read('README.md');
  // The job writes the README.md before the root, so a root of its own always has one, and it links only Things.
  const own = !existing || (readme && isOwnReadme(readme) && existing.links.every((l) => !isChild(l) || thingOf(l)));
  if (!own && !joining) {
    plan.linked = published.size;
    plan.notes.push(`the root catalog.json, ${existing.id}, is not from this job and is left alone. --join adds the Thing links to it`);
    return plan;
  }
  plan.linked = things.length;
  const updated = things.map(({ collection }) => collection.updated).filter(Boolean)
    .reduce((a, b) => (a && microsOf(a) >= microsOf(b) ? a : b), undefined);
  const fresh = buildRootCatalog({ ...host, updated, things });
  const root = existing ? mergeRoot(existing, fresh, !own || keptThings > 0) : fresh;
  // A root of its own carries updated only while it links a Thing.
  if (own && things.length === 0) delete root.updated;
  const agents = await read('AGENTS.md');
  for (const [path, text, page, mine] of [
    ['README.md', renderCatalogReadme(root, waiting), readme, readme && isOwnReadme(readme)],
    ['AGENTS.md', renderCatalogAgents(root), agents, agents && isOwnAgents(agents)],
  ]) {
    // Pages of a joined root, or pages worded by someone else, belong to their author.
    if (own && (!page || mine)) await compare(path, text, top.files);
    else plan.notes.push(`the root ${path} ${page ? 'has another author and is left alone' : 'is missing and its author must add it'}`);
  }
  if (isDeepStrictEqual(root, existing)) plan.unchanged += 1;
  else await compare('catalog.json', jsonOf(root), top.files);
  for (const e of catalogErrors(root)) plan.notes.push(`the root Catalog does not follow the profile, ${e}`);
  return plan;
};

// Writes a plan in its order. Every name is checked before the first write.
export const applyPlan = async (store, writes) => {
  for (const { path } of writes) {
    if (!HOST_FILE.test(path)) throw new Error(`${path} is not a catalog host file, so nothing was written`);
  }
  for (const write of writes) await store.write(write);
};

const usage = `usage: npm run --silent catalog -- <folder or s3://bucket/prefix> [--host <host.json>] [--endpoint <url>]
  [--region <name>] [--anonymous] [--join] [--drop <uuid>] [--write]`;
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
        drop: { type: 'string', multiple: true, default: [] },
        write: { type: 'boolean' },
      },
    });
    if (positionals.length !== 1) throw new Error('give one store');
    if (/^[a-z0-9]+:\/\//.test(positionals[0]) && !/^s3:\/\/[^/]+/.test(positionals[0])) throw new Error('a store is a folder or an s3:// URL');
    if (values.anonymous && values.write) throw new Error('--anonymous only reads, so it does not go with --write');
    if (/(^|\/)thing=[^/]*\/*$/.test(positionals[0])) throw new Error('a store is the folder above the thing= folders');
    const notThing = values.drop.find((id) => !THING_FOLDER.test(`thing=${id}`));
    if (notThing !== undefined) throw new Error(`--drop takes the lower case UUID of a Thing, not ${notThing}`);
    const from = process.env.INIT_CWD ?? process.cwd();
    const host = values.host && JSON.parse(readFileSync(resolve(from, values.host), 'utf8'));
    if (host && !['id', 'title', 'description'].every((k) => typeof host[k] === 'string' && host[k].trim())) {
      throw new Error('--host needs a JSON file with id, title and description');
    }
    return { ...values, drop: new Set(values.drop), host, store: positionals[0].startsWith('s3://') ? positionals[0] : resolve(from, positionals[0]) };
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
    const { writes, unchanged, linked, notes, warnings, missing, invalid } = await planOf(store, options.host, options);
    for (const note of notes) console.log(`note ${note}`);
    for (const warning of warnings) console.log(`warning ${warning}`);
    if (options.write) await applyPlan(store, writes);
    for (const { path, body } of writes) console.log(`${options.write ? 'wrote' : 'would write'} ${path}, ${body.length} bytes`);
    console.log(`${linked} Things linked, ${writes.length} files ${options.write ? 'written' : 'to write'}, ${unchanged} unchanged`);
    if (!options.write) console.log('Dry run, nothing was written. Add --write to write.');
    if (missing) return 3;
    return invalid ? 4 : 0;
  } catch (e) {
    console.error(`failed, ${e.message}`);
    return 1;
  }
};

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) process.exitCode = await main();
