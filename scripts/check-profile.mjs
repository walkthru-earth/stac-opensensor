// Checks the Thing profile, the board templates and the footers beyond what stac-node-validator does.
// JSON Schema holds the structural rules. This script holds the rules that need more than one document.
// 0. The property, scale and column registries in registry/ validate and agree with each other.
// 1. Board templates in templates/ validate, sit at templates/<board>/<firmware.dict>.json, name their dictionary,
//    use only properties of the registry, with its units and its scales, and declare every setup key they show.
//    Their columns are those of registry/columns.json, with its ids and types.
// 2. The root Catalog links every Thing Collection by a relative href.
// 3. Every Collection validates, matches its template, and equals the canonical Collection that
//    scripts/canonical.mjs rebuilds from the template, the footer, the owner config and the ledger.
// 4. Every Item validates, sits in the partition and HHMM of its rotation window, has a geometry made of
//    resolution 8 H3 cells, and equals the canonical Item rebuilt from its rows in fixtures/.
// 5. Footers and their GeoParquet geo keys validate and agree with their template, Collection and rows.
// 6. Every board slug in templates/, footers/ and examples/ is in registry/boards.json.
// 7. scripts/validate.mjs passes every document of this repository on its own.
// 8. Broken documents must fail, so the checks above cannot pass by accident.
// 9. Portolan. Every file a board or a catalog host writes to the store equals what scripts/make-examples.mjs
//    builds, each README.md and AGENTS.md holds its sections, and broken Portolan documents fail.
import { readdirSync, readFileSync, writeFileSync, existsSync, mkdtempSync, copyFileSync, rmSync } from 'node:fs';
import { deflateSync, inflateSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { isDeepStrictEqual } from 'node:util';
import { dirname, join, basename, relative } from 'node:path';
import {
  polygonToCells, cellsToMultiPolygon, cellToLatLng, cellToParent, cellToCenterChild, getResolution, gridDisk, isValidCell,
  latLngToCell,
} from 'h3-js';
import {
  RESOLUTION, TOLERANCE, EXT, bboxOf, geometryOf, buildItem, buildCollection, differences, windowOf, partitionOf, hhmmOf,
  earliest, isLocated, microsOf, latestFile, fileNameOf, targetOf,
  SOURCE_COOP,
} from './canonical.mjs';
import * as shared from './checks.mjs';
import {
  accessOf, chunk, duckdbSecret, latestEnd, markdownErrors, renderCollectionAgents, renderCollectionReadme, PNG_SIGNATURE,
  polygonsOfItems, renderThumbnail,
} from './portolan.mjs';
import { keepDigits, pngChunks, pngDifferences, settled } from './committed.mjs';
import { collectionOf as rebuildThing, exampleFiles, thingsOf } from './make-examples.mjs';
import { versionErrors } from './set-version.mjs';

const { read, sha256, schemaErrors, checkRegistry, columnErrors, columnsOf } = shared;
const {
  profile, footer: footerSchema, registry: registrySchema, boardRegistry: boardRegistrySchema,
} = shared.schemas;
const isRelative = (href) => !/^([a-zA-Z][a-zA-Z0-9+.-]*:|\/)/.test(href);
const hasScheme = (href) => /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(href);

let failures = 0;
const report = (file, errors) => {
  for (const message of errors) {
    failures += 1;
    console.error(`${file}: ${message}`);
  }
};
const warn = (file, message) => console.warn(`warning ${file}: ${message}`);

// The shared version. A document of the minor before or after it is another contract, and a patch is not.
const { version } = read('package.json');
const [major, minor, patchNumber] = version.split('.').map(Number);
const patchVersion = `${major}.${minor}.7`;
const otherMinors = [minor + 1, ...(minor > 0 ? [minor - 1] : [])].map((m) => `${major}.${m}.0`);
const atVersion = (extensions, other) => extensions.map((e) => e.replace(shared.base, shared.base.replace(`/v${version}/`, `/v${other}/`)));
report('package.json', versionErrors(version));

// 0. Registries
const registry = read('registry/properties.json');
const scaleRegistry = read('registry/scales.json');
report('registry/', checkRegistry(registry, scaleRegistry));
const columnRegistry = read('registry/columns.json');
report('registry/columns.json', shared.columnRegistryErrors(columnRegistry, registry));

// The single document checks live in checks.mjs, shared with scripts/validate.mjs.
const hintErrors = (doc) => shared.hintErrors(doc, scaleRegistry);
const registryErrors = (doc) => shared.registryErrors(doc, registry);

// 1. Templates
const checkTemplate = (doc) => shared.checkTemplate(doc, { registry, scaleRegistry, columnRegistry });
// A template has exactly the columns of its board.
const boardColumnErrors = (doc, board) => {
  const names = columnsOf(doc).map((c) => c.name);
  const want = columnRegistry.boards[board] ?? [];
  return [...want.filter((n) => !names.includes(n)).map((n) => `${board} has no column ${n}`),
    ...names.filter((n) => !want.includes(n)).map((n) => `${board} does not list column ${n} in registry/columns.json`)];
};
const templates = new Map();
// Every template file with its folder, kept apart from the digest-keyed map, so identical copies all count.
const templateFolders = [];
for (const name of readdirSync('templates', { recursive: true }).filter((n) => n.endsWith('.json'))) {
  const file = `templates/${name}`;
  const doc = read(file);
  const errors = [...checkTemplate(doc), ...boardColumnErrors(doc, name.split('/')[0])];
  if (!/^[a-z0-9-]+\/[0-9a-f]{64}\.json$/.test(name) || !name.endsWith(`/${doc.firmware?.dict}.json`)) {
    errors.push('path is not templates/<board>/<firmware.dict>.json');
  }
  report(file, errors);
  templates.set(`1220${sha256(file)}`, { file, doc, board: name.split('/')[0] });
  templateFolders.push([file, name.split('/')[0]]);
}

// Shared helpers
// The display hints a Collection may change. Every other column member is the template's.
const HINTS = ['title', 'description', 'opensensor:title_i18n', 'opensensor:description_i18n', 'opensensor:decimals',
  'opensensor:group', 'opensensor:scale'];
const publicColumn = (column) => JSON.stringify(Object.fromEntries(Object.entries(column)
  .filter(([key]) => !HINTS.includes(key))));
const describedby = (doc, type) => (doc.links ?? []).filter((l) => l.rel === 'describedby' && l.type === type);
const close = (a, b) => differences(a, b, '', true).length === 0;
const checkLinks = (file, doc) => {
  const errors = [];
  for (const link of doc.links ?? []) {
    if (!hasScheme(link.href) && !existsSync(join(dirname(file), link.href))) {
      errors.push(`${link.rel} link ${link.href} does not resolve`);
    }
  }
  return errors;
};

// Fixtures. fixtures/thing=<uuid>/owner.json is the owner config, <file>.rows.json the rows of one file.
const fixtureOf = (thing, id) => {
  const path = `fixtures/thing=${thing}/${id}.rows.json`;
  if (!existsSync(path)) return undefined;
  const fixture = read(path);
  return { path, ...fixture, footerDoc: read(fixture.footer) };
};
const ownerOf = (thing) => {
  const path = `fixtures/thing=${thing}/owner.json`;
  return existsSync(path) ? read(path) : undefined;
};

// 3. Collections
const checkCollection = (file, doc) => {
  const errors = [...schemaErrors(profile, doc), ...checkLinks(file, doc), ...hintErrors(doc), ...shared.portolanErrors(doc)];
  for (const [key, asset] of Object.entries(doc.assets ?? {})) {
    if (typeof asset?.href === 'string' && !hasScheme(asset.href) && !existsSync(join(dirname(file), asset.href))) {
      errors.push(`asset ${key} ${asset.href} does not resolve`);
    }
  }
  if (basename(dirname(file)) !== `thing=${doc.id}`) {
    errors.push(`Collection does not sit in thing=${doc.id}/`);
  }
  if (!doc['partition:glob']?.includes(`/thing=${doc.id}/`)) {
    errors.push('partition:glob does not name this Thing');
  }
  const entry = describedby(doc, 'application/json').map((l) => templates.get(l['file:checksum'])).find(Boolean);
  if (!entry) {
    errors.push('no application/json describedby link whose file:checksum matches a template in templates/');
    return errors;
  }
  const dictLinks = describedby(doc, 'text/plain');
  if (dictLinks.length !== 1 || dictLinks[0]['file:checksum'] !== `1220${entry.doc.firmware.dict}`) {
    errors.push(`text/plain describedby link is not the dictionary of ${entry.file}`);
  }
  const columns = columnsOf(doc);
  if (JSON.stringify(columns.map(publicColumn)) !== JSON.stringify(columnsOf(entry.doc).map(publicColumn))) {
    errors.push(`columns differ from ${entry.file} beyond the display hints`);
  }
  for (const key of ['keywords', 'instruments', 'opensensor:sample_interval_s']) {
    if (JSON.stringify(doc[key]) !== JSON.stringify(entry.doc[key])) {
      errors.push(`${key} differs from ${entry.file}`);
    }
  }
  errors.push(...columnErrors(doc));
  return errors;
};

// The file of an Item for latestFile, its name, window start and end_datetime.
const fileOf = (entry) => {
  const [, item, fixture] = entry;
  return {
    name: item.id,
    window: windowOf(microsOf(item.properties.start_datetime), fixture.footerDoc.file.rotation_interval_s).getTime(),
    end: microsOf(item.properties.end_datetime),
    entry,
  };
};
const latestOf = (mine) => latestFile(mine.map(fileOf)).entry;

// The canonical Collection from the template, the footer of the latest file, the owner config and the ledger.
// The examples hold every uploaded Item, so the ledger is the union of their boxes and their earliest start.
// The start is the earliest instant, so 13:00:00Z comes before 13:00:00.5Z although it sorts after it as text.
// Another mobility than that of the latest file is only a warning, since a reader can see a new file before the new Collection.
// The placement and the version are the same. The rest is then compared under the three the Collection names, which its default description holds too.
const rebuildCollection = (doc, items, warnOf = (message) => warn(doc.id, message)) => {
  const owner = ownerOf(doc.id);
  const mine = items.filter(([, item]) => item.collection === doc.id);
  if (!owner || mine.length === 0) return ['no owner config or no Item in fixtures/ to rebuild the Collection from'];
  const latest = latestOf(mine)[2].footerDoc;
  const mobility = doc['opensensor:mobility'];
  if (mobility !== latest.thing.mobility) warnOf('opensensor:mobility differs from thing.mobility in the footer of the latest file');
  const placement = doc['opensensor:placement'];
  if (placement !== latest.thing.placement) warnOf('opensensor:placement differs from thing.placement in the footer of the latest file');
  const [named = latest.version] = shared.versionsOf(doc);
  if (named !== latest.version) warnOf(`names version ${named}, not ${latest.version} as the footer of the latest file`);
  const footer = { ...latest, version: named, thing: { ...latest.thing, mobility, placement } };
  const entry = templates.get(`1220${footer.template?.sha256}`);
  if (!entry) return ['the footer names no template in templates/'];
  const boxes = mine.map(([, item]) => item.bbox);
  const ledger = {
    start: earliest(mine.map(([, item]) => item.properties.start_datetime)),
    end: latestEnd(mine.map(([, item]) => ({ item }))),
    bbox: [0, 1].map((k) => Math.min(...boxes.map((b) => b[k]))).concat([2, 3].map((k) => Math.max(...boxes.map((b) => b[k])))),
  };
  const built = buildCollection({ template: entry.doc, footer, owner, ledger });
  if (!built) return ['the owner config gives no Collection, no valid target or a mirror with no source_url'];
  return differences(built, doc).map((d) => `not the canonical Collection, ${d}`);
};

// 4. Items
const checkItem = (file, doc, collection, footer) => {
  const errors = [...shared.itemErrors(file, doc), ...checkLinks(file, doc)];
  if (!collection || collection.id !== doc.collection) {
    errors.push('collection link does not reach the Collection named by collection');
    return errors;
  }
  if (!footer || footer.thing?.id !== doc.collection || doc.properties['opensensor:boot_id'] !== footer.firmware?.boot_id) {
    errors.push('no footer of this Thing and boot');
    return errors;
  }
  const props = doc.properties ?? {};
  // Not the Collection, which names the mobility of the latest file and not of this one.
  if (props['opensensor:mobility'] !== footer.thing.mobility) {
    errors.push('opensensor:mobility differs from thing.mobility in the footer of its own file');
  }
  if (props['opensensor:placement'] !== footer.thing.placement) {
    errors.push('opensensor:placement differs from thing.placement in the footer of its own file');
  }
  for (const named of shared.versionsOf(doc).filter((v) => v !== footer.version)) {
    errors.push(`names version ${named}, not ${footer.version} as the footer of its own file`);
  }
  // HHMM and the partition come from the rotation window that holds the earliest row, as the board writes them.
  const start = new Date(props.start_datetime);
  const window = windowOf(start.getTime() * 1000, footer.file.rotation_interval_s);
  const partition = partitionOf(doc.collection, window);
  if (!dirname(file).endsWith(partition)) {
    errors.push(`Item does not sit in ${partition}, the UTC date of its rotation window`);
  }
  if (fileNameOf(doc.id).slice(0, 9) !== `data_${hhmmOf(window)}`) {
    errors.push(`HHMM in the file name is not ${hhmmOf(window)}, the start of the rotation window of start_datetime`);
  }
  if (props['opensensor:sample_interval_s'] * 1000 !== footer.acquisition?.sample_interval_ms) {
    errors.push('opensensor:sample_interval_s is not the footer sample_interval_ms over 1000');
  }

  const covered = (collection.extent?.spatial?.bbox ?? []).some(
    (b) => b[0] <= doc.bbox[0] && b[1] <= doc.bbox[1] && b[2] >= doc.bbox[2] && b[3] >= doc.bbox[3],
  );
  if (!covered) {
    errors.push('Collection spatial extent does not cover the Item bbox');
  }
  const [from, to] = collection.extent?.temporal?.interval?.[0] ?? [];
  if (new Date(from) > start || (to !== null && new Date(to) < new Date(props.end_datetime))) {
    errors.push('Collection temporal extent does not cover the Item');
  }
  const names = new Set(columnsOf(collection).map((c) => c.name));
  for (const column of doc.assets?.data?.['table:columns'] ?? []) {
    if (!names.has(column.name)) {
      errors.push(`statistics name missing column ${column.name}`);
    }
  }
  return errors;
};

// The canonical Item from the rows. Its partition path must also be where the Item sits.
const rebuildItem = (file, doc, fixture) => {
  const entry = templates.get(`1220${fixture.footerDoc.template?.sha256}`);
  const built = buildItem({ file: fixture.file, rows: fixture.rows, footer: fixture.footerDoc, template: entry?.doc });
  if (!built.item) return [`the rows give no Item, ${built.none}`];
  const errors = differences(built.item, doc).map((d) => `not the canonical Item, ${d}`);
  if (!file.endsWith(built.path)) errors.push(`the canonical path is ${built.path}`);
  return errors;
};

// Location columns of the rows. A row with no location has null in all of them, and a located row is resolution 8.
// A row column boot_id is the first 64 bits of the footer firmware.boot_id.
const checkRows = (fixture) => {
  const errors = [];
  const { rows } = fixture;
  const bootHex = fixture.footerDoc.firmware.boot_id.slice(0, 16);
  rows.event_time_utc_us.forEach((_, i) => {
    if (rows.boot_id && BigInt.asUintN(64, BigInt(rows.boot_id[i])).toString(16).padStart(16, '0') !== bootHex) {
      errors.push(`row ${i} boot_id is not the first 64 bits of firmware.boot_id`);
    }
    const cell = rows.h3_cell_id?.[i] ?? null;
    const set = [cell, rows.location_source?.[i] ?? null];
    if (set.every((v) => v === null)) return;
    if (set.some((v) => v === null)) errors.push(`row ${i} has a partial location`);
    else if (!isValidCell(cell) || getResolution(cell) !== RESOLUTION) {
      errors.push(`row ${i} cell is not resolution ${RESOLUTION}`);
    } else if (![1, 2, 3].includes(rows.location_source[i])) {
      errors.push(`row ${i} location_source ${rows.location_source[i]} is not 1, 2 or 3`);
    }
  });
  return errors;
};

// 2. Walk examples/
const files = readdirSync('examples', { recursive: true }).filter((n) => n.endsWith('.json')).sort()
  .map((n) => `examples/${n}`);
const docs = new Map(files.map((file) => [file, read(file)]));
// Source Cooperative hosts the files at source.coop (OD-2026-12-28-3). Only the examples are held to it and not
// npm run validate, since a published Collection names the old host until the settings of its board change.
const hostErrors = (doc) => {
  if (!Object.values(doc['storage:schemes'] ?? {}).some((s) => s.platform === SOURCE_COOP.platform)) return [];
  const [account, product] = doc['partition:glob'].replace('s3://', '').split('/');
  const host = doc.providers.find((p) => p.roles.includes('host'));
  return host?.name === 'Source Cooperative' && host.url === `https://source.coop/${account}/${product}` ? []
    : ['the host of files at source.coop is not Source Cooperative with the page of the product'];
};
const collections = new Map();
for (const [file, doc] of docs) {
  if (doc.type === 'Collection') {
    report(file, [...checkCollection(file, doc), ...hostErrors(doc)]);
    collections.set(doc.id, [file, doc]);
  }
}

const checkCatalog = (file, doc) => {
  const errors = [...checkLinks(file, doc), ...shared.catalogErrors(doc)];
  const children = (doc.links ?? []).filter((l) => l.rel === 'child');
  for (const link of children) {
    if (!isRelative(link.href) || !/^\.\/thing=[0-9a-f-]{36}\/collection\.json$/.test(link.href)) {
      continue;
    } else if (docs.get(join(dirname(file), link.href))?.type !== 'Collection') {
      errors.push(`child link ${link.href} is not a Collection`);
    }
  }
  for (const [collectionFile] of collections.values()) {
    if (!children.some((l) => join(dirname(file), l.href) === collectionFile)) {
      errors.push(`no child link to ${collectionFile}`);
    }
  }
  return errors;
};
const catalogFile = 'examples/catalog.json';
const catalog = docs.get(catalogFile);
report(catalogFile, checkCatalog(catalogFile, catalog));
// The year and month Catalogs of each Thing, written by the catalog host.
const timeCatalogs = [...docs].filter(([file, doc]) => doc.type === 'Catalog' && file !== catalogFile);
for (const [file, doc] of timeCatalogs) {
  report(file, [...checkLinks(file, doc), ...shared.catalogErrors(doc)]);
}
// Every File Item on disk is an item link of the month Catalog above its day folder, and every item link is a File
// Item on disk. Read from the files, not from the code that writes the Catalogs.
const itemFiles = [...docs].filter(([, doc]) => doc.type === 'Feature').map(([file]) => file);
const monthInventoryErrors = (file, month) => {
  const dir = dirname(file);
  const want = itemFiles.filter((f) => dirname(dirname(f)) === dir).map((f) => `./${relative(dir, f)}`);
  const have = (month.links ?? []).filter((l) => l?.rel === 'item').map((l) => l.href);
  return [...want.filter((h) => !have.includes(h)).map((h) => `File Item ${h} is not an item link`),
    ...have.filter((h) => !want.includes(h)).map((h) => `item link ${h} is no File Item on disk`)];
};
for (const [file, doc] of timeCatalogs.filter(([, d]) => /-[0-9]{4}-[0-9]{2}$/.test(d.id))) report(file, monthInventoryErrors(file, doc));
for (const file of itemFiles.filter((f) => !docs.has(join(dirname(dirname(f)), 'catalog.json')))) {
  report(file, ['no month Catalog above its day folder']);
}

const collectionOf = (file, doc) => {
  const link = doc.links?.find((l) => l.rel === 'collection');
  return link ? docs.get(join(dirname(file), link.href)) : undefined;
};
const items = [];
for (const [file, doc] of docs) {
  if (doc.type === 'Feature') {
    const fixture = fixtureOf(doc.collection, doc.id);
    if (!fixture) {
      report(file, [`no rows in fixtures/thing=${doc.collection}/${doc.id}.rows.json`]);
      continue;
    }
    report(file, [
      ...checkItem(file, doc, collectionOf(file, doc), fixture.footerDoc),
      ...rebuildItem(file, doc, fixture),
    ]);
    report(fixture.path, checkRows(fixture));
    items.push([file, doc, fixture]);
  }
}
for (const [file, doc] of collections.values()) {
  report(file, rebuildCollection(doc, items));
}

// 5. Footers and geo keys
// Every footer names a template of its own. Only the footer of the latest file sets the Collection template link,
// so an older footer may name an older template after a firmware update.
const latestFooterOf = (thing) => {
  const mine = items.filter(([, item]) => item.collection === thing);
  return mine.length > 0 ? latestOf(mine)[2].footer : undefined;
};
const checkFooter = (doc, latest = true) => {
  const errors = shared.footerErrors(doc, columnRegistry);
  const entry = templates.get(`1220${doc.template?.sha256}`);
  if (!entry) {
    errors.push('template.sha256 matches no template in templates/');
  } else {
    if (doc.dictionary?.sha256 !== entry.doc.firmware.dict) {
      errors.push(`dictionary.sha256 differs from firmware.dict in ${entry.file}`);
    }
    if (doc.firmware?.schema !== entry.doc.id || doc.thing?.board !== entry.board) {
      errors.push(`firmware.schema or thing.board differs from ${entry.file}`);
    }
    // Any immutable URL is allowed. The two known layouts key the template by dictionary or by its own digest.
    const href = doc.template.href;
    if (!href.endsWith(`/${entry.board}/${entry.doc.firmware.dict}.json`) && !href.endsWith(`/${entry.board}/${doc.template.sha256}.json`)) {
      warn(entry.file, `template.href ${href} is neither <board>/<dict>.json nor <board>/<template sha256>.json`);
    }
  }
  const [, collection] = collections.get(doc.thing?.id) ?? [];
  if (!collection) {
    errors.push('thing.id names no Thing Collection in examples/');
  } else {
    const link = describedby(collection, 'application/json').some((l) => l['file:checksum'] === `1220${doc.template?.sha256}`);
    if (latest && !link) {
      errors.push('template.sha256 differs from the Collection template link');
    }
    if (collection['opensensor:sample_interval_s'] * 1000 !== doc.acquisition?.sample_interval_ms) {
      warn(doc.thing.id, 'footer sample_interval_ms differs from the template default in the Collection');
    }
    if (!items.some(([, item]) => item.collection === doc.thing.id && item.properties['opensensor:boot_id'] === doc.firmware?.boot_id)) {
      errors.push('no Item of this Thing carries firmware.boot_id');
    }
  }
  return errors;
};

// The GeoParquet 2.0.0 geo key. Its bbox is over the cell centres of the located rows. A null or zero cell is not located.
const checkGeo = (geo, rows) => {
  const errors = shared.geoKeyErrors(geo);
  const column = geo.columns?.geometry ?? {};
  const centres = (rows.h3_cell_id ?? []).filter(isLocated).map((c) => cellToLatLng(c));
  if (centres.length === 0) {
    if ('bbox' in column) errors.push('a file with no located row has a bbox');
    return errors;
  }
  const lons = centres.map((p) => p[1]);
  const lats = centres.map((p) => p[0]);
  const want = [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
  if (!Array.isArray(column.bbox) || column.bbox.length !== 4 || !close(column.bbox, want)) {
    errors.push('bbox is not the bbox of the cell centres of the located rows');
  }
  return errors;
};

const footerFiles = readdirSync('footers').filter((n) => n.endsWith('.json') && !n.endsWith('.geo.json'));
for (const name of footerFiles) {
  const file = `footers/${name}`;
  const doc = read(file);
  report(file, checkFooter(doc, latestFooterOf(doc.thing?.id) === file));
  const geoFile = file.replace(/\.json$/, '.geo.json');
  const fixture = items.map(([, , f]) => f).find((f) => f.footer === file);
  if (!existsSync(geoFile) || !fixture) {
    report(file, ['no geo key example or no rows of this footer']);
  } else {
    report(geoFile, checkGeo(read(geoFile), fixture.rows));
  }
}

// 6. Board slugs. Every slug in use is registered, and a registered first template sits under its own slug.
const boards = read('registry/boards.json');
const slugOfHref = (href) => href.match(/\/([a-z0-9]+(?:-[a-z0-9]+)*)\/[0-9a-f]{64}\.json$/)?.[1];
const slugUses = [
  ...templateFolders,
  ...footerFiles.flatMap((name) => [[`footers/${name}`, name.replace(/\.json$/, '')],
    [`footers/${name} thing.board`, read(`footers/${name}`).thing?.board]]),
  ...[...collections.values()].flatMap(([file, doc]) => describedby(doc, 'application/json')
    .map((l) => [`${file} template link`, slugOfHref(l.href)])),
];
const slugErrors = (registryDoc, uses) => {
  const errors = [...schemaErrors(registrySchema, registryDoc), ...schemaErrors(boardRegistrySchema, registryDoc)];
  const known = registryDoc.boards ?? {};
  for (const [where, slug] of uses) {
    if (!Object.hasOwn(known, slug)) errors.push(`${where} uses board ${slug}, which registry/boards.json does not list`);
  }
  for (const [slug, entry] of Object.entries(known)) {
    const template = templates.get(`1220${entry.first_template?.sha256}`);
    if (!template) {
      errors.push(`${slug} first template sha256 matches no template copy in templates/`);
    } else if (template.board !== slug) {
      errors.push(`${slug} first template is ${template.file}, under another board`);
    }
    if (entry.first_template && slugOfHref(entry.first_template.href) !== slug) {
      errors.push(`${slug} first template href does not end in /${slug}/<sha256>.json`);
    }
  }
  return errors;
};
report('registry/boards.json', slugErrors(boards, slugUses));

// 7. The validator for outside files passes every document here.
const regs = { registry, scaleRegistry, boards, columnRegistry };
const allDocuments = ['templates', 'footers', 'examples', 'registry']
  .flatMap((dir) => readdirSync(dir, { recursive: true }).filter((n) => n.endsWith('.json')).map((n) => `${dir}/${n}`));
for (const file of allDocuments) {
  const { kind, errors } = shared.validateDocument(file, read(file), regs);
  report(file, errors.map((e) => `validate.mjs ${kind}, ${e}`));
}

// 8. Broken documents must fail
let rejected = 0;
const mustFail = (file, what, errors, expect) => {
  const hit = expect ? errors.some((e) => e.includes(expect)) : errors.length > 0;
  if (hit) rejected += 1;
  else report(file, [`${what} passed the checks`]);
};
const itemOf = (mobility) => items.find(([, doc]) => doc.properties['opensensor:mobility'] === mobility);
const brokenItems = {
  fixed: {
    'a resolution 7 cell': (doc) => {
      doc.properties['grid:code'] = 'H3-877576970ffffff';
      [doc.geometry.coordinates] = cellsToMultiPolygon(['877576970ffffff'], true);
      doc.bbox = bboxOf(doc.geometry);
    },
    'an absolute data href': (doc) => {
      doc.assets.data.href = `https://data.source.coop/walkthru-earth/opensensor-space/${fileNameOf(doc.id)}.parquet`;
    },
    'a datetime': (doc) => {
      doc.properties.datetime = doc.properties.start_datetime;
    },
    'a coarser anon:size': (doc) => {
      doc.properties['anon:size'] = 0.03;
    },
    'an absolute collection link': (doc) => {
      doc.links.find((l) => l.rel === 'collection').href = 'https://example.com/collection.json';
    },
    'a root relative root link': (doc) => {
      doc.links.find((l) => l.rel === 'root').href = '/catalog.json';
    },
    'no file:checksum': (doc) => {
      delete doc.assets.data['file:checksum'];
    },
  },
  moving: {
    'the Grid extension': (doc) => {
      doc.stac_extensions.splice(2, 0, EXT.grid);
      doc.properties['grid:code'] = 'H3-883e628e67fffff';
    },
    'a resolution 7 union': (doc) => {
      doc.geometry = { type: 'Polygon', coordinates: cellsToMultiPolygon(['873e628e6ffffff'], true)[0] };
      doc.bbox = bboxOf(doc.geometry);
    },
    'an absolute data href': (doc) => {
      doc.assets.data.href = `s3://walkthru-earth/opensensor-space/${fileNameOf(doc.id)}.parquet`;
    },
    'the fixed warning': (doc) => {
      doc.properties['anon:warning'] = 'The geometry is the H3 cell chosen by the owner, not the device position.';
    },
  },
};
for (const [mobility, cases] of Object.entries(brokenItems)) {
  const [file, item, fixture] = itemOf(mobility);
  for (const [what, mutate] of Object.entries(cases)) {
    const doc = structuredClone(item);
    mutate(doc);
    mustFail(file, `a ${mobility} Item with ${what}`, checkItem(file, doc, collectionOf(file, item), fixture.footerDoc));
  }
}

for (const other of otherMinors) {
  const [file, item, fixture] = itemOf('fixed');
  const old = { ...item, stac_extensions: atVersion(item.stac_extensions, other) };
  mustFail(file, `an Item of version ${other}`, checkItem(file, old, collectionOf(file, item), fixture.footerDoc), 'stac_extensions');
}
mustFail('package.json', 'a version that one place does not name', versionErrors(version, (file) => {
  const text = readFileSync(file, 'utf8');
  return file === 'PROFILE.md' ? text.replace(`| Version | ${version} |`, '| Version | 9.9.9 |') : text;
}), 'PROFILE.md');

// HHMM is the window start, not the earliest row. A board that boots at 13:07 still writes data_1300.
{
  const [file, item, fixture] = itemOf('fixed');
  const late = structuredClone(item);
  late.properties.start_datetime = '2026-10-24T13:07:42.5Z';
  report(file, checkItem(file, late, collectionOf(file, item), fixture.footerDoc)
    .map((e) => `a data_1300 Item whose earliest row is 13:07:42 fails, ${e}`));
  const id = item.id.replace('data_1300', 'data_1315');
  const renamed = { ...late, id, assets: { data: { ...late.assets.data, href: './data_1315.parquet' } } };
  mustFail(file, 'a data_1315 Item whose window starts at 13:00', checkItem(join(dirname(file), 'data_1315.json'), renamed,
    collectionOf(file, item), fixture.footerDoc), 'HHMM');
}

// The rebuild catches a change that every structural check allows.
const brokenRebuilds = {
  'a mean off by 0.01': (doc) => {
    doc.assets.data['table:columns'][0].statistics.mean += 0.01;
  },
  'Table and File swapped in stac_extensions': (doc) => {
    [doc.stac_extensions[0], doc.stac_extensions[1]] = [doc.stac_extensions[1], doc.stac_extensions[0]];
  },
  'a whole second end_datetime': (doc) => {
    doc.properties.end_datetime = doc.properties.end_datetime.replace(/\.[0-9]+Z$/, 'Z');
  },
  'a geometry moved by 1e-7 degrees': (doc) => {
    doc.geometry.coordinates[0][0][0] += 1e-7;
  },
};
{
  const [file, item, fixture] = itemOf('fixed');
  for (const [what, mutate] of Object.entries(brokenRebuilds)) {
    const doc = structuredClone(item);
    mutate(doc);
    mustFail(file, `an Item with ${what}`, rebuildItem(file, doc, fixture), 'not the canonical Item');
  }
  const shifted = structuredClone(item);
  shifted.geometry.coordinates[0][0][0] += TOLERANCE / 10;
  report(file, rebuildItem(file, shifted, fixture).map((e) => `a geometry within ${TOLERANCE} fails, ${e}`));
}
// A fixed CoreS3 has only whole numbers in its Item, which a float32 holds, so this one takes the moving Thing.
{
  const [file, item, fixture] = itemOf('moving');
  const doc = structuredClone(item);
  const column = doc.assets.data['table:columns'].find((c) => c.type === 'float' && !Number.isInteger(c.statistics.minimum));
  column.statistics.minimum = Number(Math.fround(column.statistics.minimum).toPrecision(7));
  mustFail(file, 'an Item with a float minimum written as its float32 decimal', rebuildItem(file, doc, fixture), 'not the canonical Item');
}

// Files that get no Item.
const noItem = {
  'a fixed file with two cells': (f) => {
    f.rows.h3_cell_id[5] = '887576970ffffff';
  },
  'a resolution 7 cell': (f) => {
    f.rows.h3_cell_id = f.rows.h3_cell_id.map(() => '877576970ffffff');
  },
  'no located row': (f) => {
    f.rows.h3_cell_id = f.rows.h3_cell_id.map(() => null);
  },
  'only zero cells': (f) => {
    f.rows.h3_cell_id = f.rows.h3_cell_id.map(() => '000000000000000');
  },
  'a row with no UTC time': (f) => {
    f.rows.event_time_utc_us[3] = null;
  },
  'an undated name': (f) => {
    f.file.name = 'unsynced_0001.parquet';
  },
  'a data_1315 name for rows of the 13:00 window': (f) => {
    f.file.name = f.file.name.replace('data_1300', 'data_1315');
  },
  'a rotation of 1200 s': (f) => {
    f.footerDoc.file.rotation_interval_s = 1200;
  },
  'a rotation of 1800 s': (f) => {
    f.footerDoc.file.rotation_interval_s = 1800;
  },
  'a data_1310 name, a slot is always 15 minutes': (f) => {
    f.file.name = 'data_1310.parquet';
    f.footerDoc.file.rotation_interval_s = 600;
    f.rows.event_time_utc_us = f.rows.event_time_utc_us.map((t) => t + 600e6);
  },
  'a data_1300_01 name': (f) => {
    f.file.name = 'data_1300_01.parquet';
  },
  'a data_1300_100 name': (f) => {
    f.file.name = 'data_1300_100.parquet';
  },
  'a data_1305 name, no window starts there': (f) => {
    f.file.name = 'data_1305.parquet';
  },
  'a name with a boot id': (f) => {
    f.file.name = `data_1300_${f.footerDoc.firmware.boot_id}_2881-2970-0.parquet`;
  },
  'no file.counter in the footer': (f) => {
    delete f.footerDoc.file.counter;
  },
  'a negative file.counter': (f) => {
    f.footerDoc.file.counter = -1;
  },
  'no boot id in the footer': (f) => {
    delete f.footerDoc.firmware.boot_id;
  },
  'no sequence column': (f) => {
    delete f.rows.sequence;
  },
  'a row that has no sequence': (f) => {
    f.rows.sequence[3] = null;
  },
};
{
  const [file, , fixture] = itemOf('fixed');
  const entry = templates.get(`1220${fixture.footerDoc.template.sha256}`);
  for (const [what, mutate] of Object.entries(noItem)) {
    const f = structuredClone(fixture);
    mutate(f);
    const built = buildItem({ file: f.file, rows: f.rows, footer: f.footerDoc, template: entry.doc });
    mustFail(file, `the rows of ${what}`, built.item ? [] : [built.none]);
  }
  // A board that boots at 13:07 still writes data_1300, and its rows still give an Item.
  const late = structuredClone(fixture);
  late.rows.event_time_utc_us = late.rows.event_time_utc_us.map((t) => t + 420e6);
  const built = buildItem({ file: late.file, rows: late.rows, footer: late.footerDoc, template: entry.doc });
  if (!built.item) report(file, [`data_1300 rows that start at 13:07 give no Item, ${built.none}`]);
}

// The name form. A further file of a window ends in _02 to _99 and gets an Item of its own.
{
  const [file, item, fixture] = itemOf('fixed');
  const { doc: template } = templates.get(`1220${fixture.footerDoc.template.sha256}`);
  const build = (name) => buildItem({ file: { ...fixture.file, name: `${name}.parquet` }, rows: fixture.rows,
    footer: fixture.footerDoc, template }).item;
  const slotFields = ['boot_id', 'sequence_range', 'file_counter'].map((k) => `opensensor:${k}`);
  const second = build('data_1300_02');
  report(file, second ? checkItem(file.replace('data_1300', 'data_1300_02'), second, collectionOf(file, item), fixture.footerDoc)
    .map((e) => `a data_1300_02 Item fails, ${e}`) : ['data_1300_02 gives no Item']);
  for (const key of slotFields) {
    const without = structuredClone(item);
    delete without.properties[key];
    mustFail(file, `an Item with no ${key}`, schemaErrors(profile, without), key);
  }
  const broken = {
    'a short boot id': ['opensensor:boot_id', '0f3a'],
    'a reversed sequence range': ['opensensor:sequence_range', [2970, 2881]],
    'a sequence range shorter than its rows': ['opensensor:sequence_range', [2881, 2969]],
    'a negative file counter': ['opensensor:file_counter', -1],
  };
  for (const [what, [key, value]] of Object.entries(broken)) {
    const doc = structuredClone(item);
    doc.properties[key] = value;
    mustFail(file, `an Item with ${what}`, shared.itemErrors(file, doc));
  }
  mustFail(file, 'an Item id with data_1310', shared.itemErrors(file.replace('data_1300', 'data_1310'),
    JSON.parse(JSON.stringify(item).replaceAll('data_1300', 'data_1310'))));
  // The date in the id keeps it unique, since data_1300 comes back every day.
  for (const [what, id] of [['no date in its id', 'data_1300'], ['the next date in its id', '2026-10-25_data_1300']]) {
    mustFail(file, `an Item with ${what}`, shared.itemErrors(file, { ...item, id }));
  }
  // profile.json alone refuses a name with a boot id, in the id, in the href or in both, with or without the three fields.
  const old = `data_1300_${fixture.footerDoc.firmware.boot_id}_2881-2970-0`;
  const forms = { id: [old, './data_1300.parquet'], href: [item.id, `./${old}.parquet`], 'id and href': [old, `./${old}.parquet`],
    'dated id': [`2026-10-24_${old}`, './data_1300.parquet'] };
  for (const [what, [id, href]] of Object.entries(forms)) {
    const doc = structuredClone(item);
    doc.id = id;
    doc.assets.data.href = href;
    mustFail(file, `an Item with a boot id in its ${what}, by profile.json`, schemaErrors(profile, doc));
    for (const key of slotFields) delete doc.properties[key];
    mustFail(file, `an Item with a boot id in its ${what} and no slot fields, by profile.json`, schemaErrors(profile, doc));
  }
  // Names in byte order are in time order, the plain name of a window before its further files.
  const names = ['data_1245_99', 'data_1300', 'data_1300_02', 'data_1300_10', 'data_1315'].map((n) => `${n}.parquet`);
  if (JSON.stringify([...names].reverse().sort()) !== JSON.stringify(names)) report(file, ['file names do not sort by time']);
}

// The Collection takes its footer from the latest window start, then the latest end_datetime, then the greater name.
{
  const order = [
    [{ name: 'b', window: 2, end: 1 }, { name: 'a', window: 1, end: 9 }],
    [{ name: 'a', window: 1, end: 9 }, { name: 'b', window: 1, end: 8 }],
    [{ name: 'b', window: 1, end: 8 }, { name: 'a', window: 1, end: 8 }],
  ];
  for (const pair of order) {
    for (const files of [pair, [...pair].reverse()]) {
      if (latestFile(files) !== pair[0]) report('scripts/canonical.mjs', [`latestFile does not pick ${pair[0].name}`]);
    }
  }
}

// An older footer may name an older template. Only the footer of the latest file must match the Collection link.
{
  const [, , fixture] = itemOf('fixed');
  const older = read(fixture.footer);
  const key = `1220${'a'.repeat(64)}`;
  templates.set(key, templates.get(`1220${older.template.sha256}`));
  older.template.sha256 = 'a'.repeat(64);
  report(fixture.footer, checkFooter(older, false).map((e) => `an older footer with an older template fails, ${e}`));
  mustFail(fixture.footer, 'a latest footer whose template is not the Collection link', checkFooter(older, true),
    'Collection template link');
  templates.delete(key);
}

// A change of mobility. An Item has the mobility of its own footer, and the Collection that of the latest file.
{
  const [file, item, fixture] = itemOf('fixed');
  const collection = collectionOf(file, item);
  const { doc: template } = templates.get(`1220${fixture.footerDoc.template.sha256}`);
  // The same Thing in the window before or after, when it was moving.
  const movingAt = (minutes) => {
    const other = structuredClone(fixture);
    other.footerDoc.thing.mobility = 'moving';
    other.rows.event_time_utc_us = other.rows.event_time_utc_us.map((t) => t + minutes * 60e6);
    const window = windowOf(Math.min(...other.rows.event_time_utc_us), other.footerDoc.file.rotation_interval_s);
    other.file.name = `data_${hhmmOf(window)}.parquet`;
    const built = buildItem({ file: other.file, rows: other.rows, footer: other.footerDoc, template });
    return [built.path, built.item, other];
  };
  const mobilityErrors = (errors) => errors.filter((e) => e.includes('mobility'));
  const warningsOf = (doc, list) => {
    const warnings = [];
    const errors = mobilityErrors(rebuildCollection(doc, list, (message) => warnings.push(message)));
    return { warnings, errors };
  };
  const older = movingAt(-15);
  const newer = movingAt(15);
  report(file, mobilityErrors(checkItem(older[0], older[1], collection, older[2].footerDoc))
    .map((e) => `an older moving Item under a fixed Collection fails, ${e}`));
  report(fixture.footer, checkFooter(older[2].footerDoc, false).map((e) => `an older moving footer under a fixed Collection fails, ${e}`));
  mustFail(file, 'a fixed Item whose own footer says moving', checkItem(file, item, collection, older[2].footerDoc), 'footer of its own file');
  mustFail(file, 'a moving Item whose own footer says fixed', checkItem(older[0], older[1], collection, fixture.footerDoc),
    'footer of its own file');
  // A Thing that became moving and has no fix yet. Its newer files have no Item, so the Collection still says fixed.
  const noFix = structuredClone(newer[2]);
  for (const name of ['h3_cell_id', 'location_source', 'geometry']) {
    if (noFix.rows[name]) noFix.rows[name] = noFix.rows[name].map(() => null);
  }
  if (buildItem({ file: noFix.file, rows: noFix.rows, footer: noFix.footerDoc, template }).item) report(file, ['rows with no fix give an Item']);
  report(fixture.footer, checkFooter(noFix.footerDoc, false).map((e) => `a newer moving footer with no Item under a fixed Collection fails, ${e}`));
  // Only the latest file counts for the Collection, and a difference there is a warning and never an error.
  const same = warningsOf(collection, [...items, older]);
  if (same.warnings.length + same.errors.length > 0) report(file, ['a fixed Collection with an older moving file gets a mobility finding']);
  const behind = warningsOf(collection, [...items, newer]);
  mustFail(file, 'a fixed Collection whose latest file is moving', behind.warnings, 'footer of the latest file');
  report(file, behind.errors.map((e) => `a Collection behind its latest file is an error and not a warning, ${e}`));
  const ahead = warningsOf({ ...collection, 'opensensor:mobility': 'moving' }, items);
  mustFail(file, 'a moving Collection whose latest file is fixed', ahead.warnings, 'footer of the latest file');
  report(file, ahead.errors.map((e) => `a Collection ahead of its latest file is an error and not a warning, ${e}`));
}

// Placement, indoor or outdoor, for a fixed Thing only. Like the mobility, an Item has that of its own footer and the
// Collection that of the latest file. No field means not known.
{
  const ITEM = 'opensensor:placement differs from thing.placement in the footer of its own file';
  const LATEST = 'opensensor:placement differs from thing.placement in the footer of the latest file';
  const [file, item, fixture] = itemOf('fixed');
  const collection = collectionOf(file, item);
  const { doc: template } = templates.get(`1220${fixture.footerDoc.template.sha256}`);
  const single = (path, doc) => shared.validateDocument(path, doc, { registry, scaleRegistry, columnRegistry }).errors;
  const footerOf = (placement, mobility = 'fixed', of = version) => {
    const { placement: own, ...thing } = fixture.footerDoc.thing;
    return { ...fixture.footerDoc, version: of, thing: { ...thing, mobility, ...(placement ? { placement } : {}) } };
  };
  // The same Thing in this window or another one, with another answer.
  const fileWith = (footerDoc, minutes = 0) => {
    const other = { ...structuredClone(fixture), footerDoc };
    other.rows.event_time_utc_us = other.rows.event_time_utc_us.map((t) => t + minutes * 60e6);
    other.file.name = `data_${hhmmOf(windowOf(Math.min(...other.rows.event_time_utc_us), footerDoc.file.rotation_interval_s))}.parquet`;
    const built = buildItem({ file: other.file, rows: other.rows, footer: footerDoc, template });
    return [built.path, built.item, other];
  };
  const with_ = (doc, placement) => {
    const { 'opensensor:placement': own, ...rest } = doc;
    return placement ? { ...rest, 'opensensor:placement': placement } : rest;
  };
  const itemWith = (doc, placement) => ({ ...doc, properties: with_(doc.properties, placement) });
  // Of any version, since another answer does not change what the Collection is built from otherwise.
  const warningsOf = (doc, list) => {
    const warnings = [];
    const errors = rebuildCollection(doc, list, (message) => warnings.push(message)).filter((e) => e.includes('placement'));
    return { warnings, errors };
  };

  for (const placement of ['indoor', 'outdoor', undefined]) {
    const what = placement ?? 'no';
    const footerDoc = footerOf(placement);
    const [path, built, own] = fileWith(footerDoc);
    report(file, checkFooter(footerDoc).map((e) => `a footer with ${what} placement fails, ${e}`));
    report(file, [...checkItem(file, built, collection, footerDoc), ...rebuildItem(file, built, own), ...single(path, built)]
      .map((e) => `an Item with ${what} placement fails, ${e}`));
    if (built.properties['opensensor:placement'] !== placement || 'opensensor:placement' in built.properties !== (placement !== undefined)) {
      report(file, [`the builder gives an Item with ${what} placement ${built.properties['opensensor:placement']}`]);
    }
    const doc = with_(collection, placement);
    report(file, [...checkCollection(collections.get(doc.id)[0], doc), ...single('collection.json', doc)]
      .map((e) => `a Collection with ${what} placement fails, ${e}`));
    const { warnings, errors } = warningsOf(doc, [[file, built, own]]);
    report(file, [...warnings, ...errors].map((e) => `a Collection like its latest file with ${what} placement gets a finding, ${e}`));
    // Every other answer is an error in an Item and a warning in a Collection, also none where there is one.
    for (const other of ['indoor', 'outdoor', undefined].filter((p) => p !== placement)) {
      mustFail(file, `an Item with ${other ?? 'no'} placement whose own footer has ${what}`,
        checkItem(file, itemWith(built, other), collection, footerDoc), ITEM);
      const differs = warningsOf(with_(collection, other), [[file, built, own]]);
      mustFail(file, `a Collection with ${other ?? 'no'} placement whose latest file has ${what}`, differs.warnings, LATEST);
      report(file, differs.errors.map((e) => `a Collection with another placement is an error and not a warning, ${e}`));
    }
  }
  // Only the latest file counts for the Collection.
  const older = fileWith(footerOf('indoor'), -15);
  const latest = fileWith(footerOf('outdoor'));
  const moved = warningsOf(with_(collection, 'outdoor'), [older, latest]);
  report(file, [...moved.warnings, ...moved.errors].map((e) => `a Collection with an older file of another placement gets a finding, ${e}`));
  report(file, checkItem(older[0], older[1], with_(collection, 'outdoor'), older[2].footerDoc).filter((e) => e.includes('placement'))
    .map((e) => `an older indoor Item under an outdoor Collection fails, ${e}`));

  // No third word, and nobody writes that it is not known.
  for (const word of ['unknown', 'balcony', 'Indoor', '', null, 1, true]) {
    const what = JSON.stringify(word);
    const footerDoc = footerOf('indoor');
    footerDoc.thing.placement = word;
    mustFail(file, `a footer with placement ${what}`, checkFooter(footerDoc), '/thing/placement');
    const broken = structuredClone(item);
    broken.properties['opensensor:placement'] = word;
    mustFail(file, `an Item with placement ${what}`, single(file, broken), 'opensensor:placement');
    mustFail(file, `a Collection with placement ${what}`, single('collection.json', { ...collection, 'opensensor:placement': word }),
      'opensensor:placement');
  }

  // A moving Thing has none.
  const [movingFile, movingItem, movingFixture] = itemOf('moving');
  const movingCollection = collectionOf(movingFile, movingItem);
  for (const placement of ['indoor', 'outdoor']) {
    const footerDoc = structuredClone(movingFixture.footerDoc);
    footerDoc.thing.placement = placement;
    mustFail(movingFile, `a moving footer with ${placement} placement`, checkFooter(footerDoc), 'must NOT be valid');
    mustFail(movingFile, `a moving Item with ${placement} placement`, single(movingFile, itemWith(movingItem, placement)), 'must NOT be valid');
    mustFail(movingFile, `a moving Collection with ${placement} placement`, single('collection.json', with_(movingCollection, placement)),
      'must NOT be valid');
  }

  // v0.2.0 has no placement, and its schemas refuse the field.
  const first = `${major}.${minor}.0`;
  if (first === '0.2.0') {
    mustFail(file, 'a v0.2.0 footer with placement', checkFooter(footerOf('indoor', 'fixed', first)), 'must NOT be valid');
    mustFail(file, 'a v0.2.0 footer with placement, by footer.json', schemaErrors(footerSchema, footerOf('indoor', 'fixed', first)),
      'must NOT be valid');
    const old = { ...itemWith(item, 'indoor'), stac_extensions: atVersion(item.stac_extensions, first) };
    mustFail(file, 'a v0.2.0 Item with placement', single(file, old), 'came with 0.2.1');
    const oldThing = { ...with_(collection, 'indoor'), stac_extensions: atVersion(collection.stac_extensions, first) };
    mustFail(file, 'a v0.2.0 Collection with placement', single('collection.json', oldThing), 'came with 0.2.1');
    mustFail(file, 'a v0.2.0 Collection with placement and a properties object', single('collection.json', { ...oldThing, properties: {} }),
      'came with 0.2.1');
  }
}

// Every patch of the minor is readable, before and after this one. A document names the version of the footer it is built
// from, so an Item that a board of 0.2.0 wrote stays as it is under a newer Collection.
for (const patch of [`${major}.${minor}.0`, patchVersion, `${major}.${minor}.12`].filter((v) => v !== version)) {
  const [file, item, fixture] = itemOf('moving');
  const collection = collectionOf(file, item);
  const { doc: template } = templates.get(`1220${fixture.footerDoc.template.sha256}`);
  const regs = { registry, scaleRegistry, columnRegistry };
  const footerDoc = { ...fixture.footerDoc, version: patch };
  const own = { ...fixture, footerDoc };
  const { item: built } = buildItem({ file: fixture.file, rows: fixture.rows, footer: footerDoc, template });
  if (!isDeepStrictEqual(built.stac_extensions, atVersion(item.stac_extensions, patch))) {
    report(file, [`a ${patch} footer gives an Item that names ${built.stac_extensions.slice(-2).join(' and ')}`]);
  }
  report(file, [...checkItem(file, built, collection, footerDoc), ...rebuildItem(file, built, own), ...shared.validateDocument(file, built, regs).errors]
    .map((e) => `a ${patch} Item fails, ${e}`));
  const old = { ...collection, stac_extensions: atVersion(collection.stac_extensions, patch) };
  report(file, [...checkCollection(collections.get(collection.id)[0], old), ...shared.validateDocument('collection.json', old, regs).errors,
    ...rebuildCollection(old, [[file, built, own]])].map((e) => `a ${patch} Collection fails, ${e}`));
  mustFail(file, `a ${version} Item whose own footer says ${patch}`, checkItem(file, item, collection, footerDoc),
    `names version ${version}, not ${patch}`);
  const half = { ...item, stac_extensions: item.stac_extensions.map((e, i, all) => (i === all.length - 1 ? atVersion([e], patch)[0] : e)) };
  mustFail(file, `an Item with the extension of ${version} and the profile of ${patch}`, shared.validateDocument(file, half, regs).errors,
    'two versions');
}
// A board that was updated publishes its first file of the new version a little before its new Collection. So another version
// than that of the latest file is a warning, in both directions, and the rest is compared under the version the Collection names.
for (const mobility of ['fixed', 'moving']) {
  const [file, item, fixture] = itemOf(mobility);
  const collection = collectionOf(file, item);
  for (const patch of [`${major}.${minor}.0`, `${major}.${minor}.${patchNumber + 1}`].filter((v) => v !== version)) {
    const warnings = [];
    const other = { ...collection, stac_extensions: atVersion(collection.stac_extensions, patch) };
    const errors = rebuildCollection(other, [[file, item, fixture]], (message) => warnings.push(message));
    mustFail(file, `a ${patch} Collection whose latest file is of ${version}`, warnings,
      `names version ${patch}, not ${version} as the footer of the latest file`);
    if (warnings.length !== 1) report(file, [`a ${patch} Collection whose latest file is of ${version} has ${warnings.length} warnings`]);
    report(file, errors.map((e) => `a Collection of another version than its latest file is an error and not a warning, ${e}`));
  }
  const warnings = [];
  rebuildCollection(collection, [[file, item, fixture]], (message) => warnings.push(message));
  report(file, warnings.map((e) => `a Collection of the version of its latest file gets a warning, ${e}`));
}

// A later patch than this one can have a field that these checks do not know. They say so as information and not as an error,
// in every place where the schemas are closed. The same field in a document of this version or an older one stays an error.
{
  const regs = { registry, scaleRegistry, columnRegistry };
  const later = `${major}.${minor}.${patchNumber + 1}`;
  const [file, item] = itemOf('fixed');
  const [collectionFile, collection] = [...collections.values()].find(([, doc]) => doc['opensensor:scales']);
  const { file: templateFile, doc: template } = [...templates.values()]
    .find(({ doc }) => doc.firmware.config_keys && doc.firmware.setup && doc.firmware.settings);
  const gated = (doc) => columnsOf(doc).find((c) => c['opensensor:valid_when']);
  const firstOf = (map) => Object.values(map)[0];
  const places = [
    ['an Item', file, item, (doc) => doc.properties],
    ['a Collection', collectionFile, collection, (doc) => doc],
    ['a column of a Collection', collectionFile, collection, (doc) => columnsOf(doc)[0]],
    ['a scale of a Collection', collectionFile, collection, (doc) => firstOf(doc['opensensor:scales'])],
    ['a scale step of a Collection', collectionFile, collection, (doc) => firstOf(doc['opensensor:scales']).steps[0]],
    ['the firmware block of a template', templateFile, template, (doc) => doc.firmware],
    ['a setup step of a template', templateFile, template, (doc) => doc.firmware.setup[0]],
    ['a settings section of a template', templateFile, template, (doc) => doc.firmware.settings[0]],
    ['a config key of a template', templateFile, template, (doc) => firstOf(doc.firmware.config_keys)],
  ];
  const gatedCollection = [...collections.values()].find(([, doc]) => gated(doc));
  if (gatedCollection) places.push(['a gate of a Collection', ...gatedCollection, (doc) => gated(doc)['opensensor:valid_when']]);
  const to = (doc, v) => (doc.template_version ? { ...structuredClone(doc), template_version: v }
    : { ...structuredClone(doc), stac_extensions: atVersion(doc.stac_extensions, v) });
  for (const [what, path, doc, place] of places) {
    for (const v of [version, later]) {
      const changed = to(doc, v);
      place(changed)['opensensor:new_field'] = 'x';
      const { errors, info } = shared.validateDocument(path, changed, regs);
      if (v === version) {
        mustFail(path, `${what} of ${v} with an unknown field`, errors, 'additional properties');
        report(path, (info ?? ['no info list']).map((e) => `${what} of ${v} gets information, ${e}`));
      } else {
        report(path, errors.map((e) => `${what} of ${v} with an unknown field fails, ${e}`));
        mustFail(path, `${what} of ${v} with an unknown field, as information`, info ?? [], 'opensensor:new_field');
        if (info?.length !== 2) report(path, [`${what} of ${v} gets other information too, ${info?.join(', ')}`]);
      }
    }
  }
  for (const list of ['x', null, { a: 1 }]) {
    mustFail(file, `an Item whose stac_extensions is ${JSON.stringify(list)}`,
      shared.validateDocument(file, { ...item, stac_extensions: list }, regs).errors, 'stac_extensions');
  }
  // It also says so with no unknown field, and what it does know is checked as before.
  const footerDoc = { ...read(`footers/${footerFiles[0]}`), version: later };
  for (const [what, path, doc] of [['an Item', file, to(item, later)], ['a Collection', collectionFile, to(collection, later)],
    ['a template', templateFile, to(template, later)], ['a footer', footerFiles[0], footerDoc]]) {
    const { errors, info } = shared.validateDocument(path, doc, regs);
    report(path, errors.map((e) => `${what} of ${later} fails, ${e}`));
    mustFail(path, `${what} of ${later}, as information`, info ?? [], `version ${later}, and these checks know ${version}`);
  }
  const wrong = to(item, later);
  wrong.properties['opensensor:placement'] = 'balcony';
  mustFail(file, `an Item of ${later} with a wrong placement`, shared.validateDocument(file, wrong, regs).errors, 'opensensor:placement');
  const wrongScale = to(collection, later);
  firstOf(wrongScale['opensensor:scales']).steps[0].upper += 1;
  mustFail(collectionFile, `a Collection of ${later} with another limit in a registry scale`,
    shared.validateDocument(collectionFile, wrongScale, regs).errors, 'differs from registry/scales.json');
  const later12 = to(item, `${major}.${minor}.${patchNumber + 11}`);
  later12.properties['opensensor:new_field'] = 'x';
  report(file, shared.validateDocument(file, later12, regs).errors.map((e) => `a patch with two digits is not seen as later, ${e}`));
  // Another minor stays refused, also when its patch number is greater.
  for (const other of otherMinors) {
    const far = to(item, other.replace(/0$/, '9'));
    mustFail(file, `an Item of ${other.replace(/0$/, '9')}, by the single checks`, shared.validateDocument(file, far, regs).errors, 'stac_extensions');
  }
  // A plain version member of a Collection is that of the STAC Version extension and not ours.
  const versioned = { ...structuredClone(collection), version: later, 'opensensor:new_field': 'x' };
  mustFail(collectionFile, 'a Collection with a version member of its own and an unknown field',
    shared.validateDocument(collectionFile, versioned, regs).errors, 'additional properties');
  // The command prints it and still exits 0.
  const folder = mkdtempSync(join(tmpdir(), 'later-'));
  try {
    const path = join(folder, basename(file));
    writeFileSync(path, JSON.stringify(later12));
    const run = (...args) => spawnSync(process.execPath, ['scripts/validate.mjs', ...args, path], { encoding: 'utf8' });
    const plain = run();
    mustFail(file, 'validate.mjs with a later patch', plain.status === 0 ? [plain.stdout] : [], 'info, ');
    const asJson = run('--json');
    mustFail(file, 'validate.mjs --json with a later patch', asJson.status === 0 ? JSON.parse(asJson.stdout)[0].info : [], 'opensensor:new_field');
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
// The builder refuses a footer of another minor, since it cannot know what a document of that version looks like.
for (const other of [...otherMinors, undefined]) {
  const [file, , fixture] = itemOf('fixed');
  const { doc: template } = templates.get(`1220${fixture.footerDoc.template.sha256}`);
  let refused = [];
  try {
    buildItem({ file: fixture.file, rows: fixture.rows, footer: { ...fixture.footerDoc, version: other }, template });
  } catch (e) {
    refused = [e.message];
  }
  mustFail(file, `an Item built from a footer of version ${other}`, refused, `footer version ${other}`);
}

const brokenCollections = {
  'a column the template does not have': (doc) => {
    columnsOf(doc)[0] = { ...columnsOf(doc)[0], unit: 'mg/m3' };
  },
  'a closed temporal interval': (doc) => {
    doc.extent.temporal.interval[0][1] = '2026-10-25T00:00:00Z';
  },
  'a root relative parent link': (doc) => {
    doc.links.find((l) => l.rel === 'parent').href = '/catalog.json';
  },
  'a protocol relative root link': (doc) => {
    doc.links.find((l) => l.rel === 'root').href = '//example.com/catalog.json';
  },
  'a scale with no period': (doc) => {
    for (const scale of Object.values(doc['opensensor:scales'] ?? {})) {
      delete scale.period;
    }
  },
};
for (const [file, collection] of collections.values()) {
  for (const [what, mutate] of Object.entries(brokenCollections)) {
    const doc = structuredClone(collection);
    mutate(doc);
    mustFail(file, `a Collection with ${what}`, checkCollection(file, doc));
  }
  for (const other of otherMinors) {
    const old = { ...collection, stac_extensions: atVersion(collection.stac_extensions, other) };
    mustFail(file, `a Collection of version ${other}`, checkCollection(file, old), 'stac_extensions');
  }
  const shrunk = structuredClone(collection);
  shrunk.extent.temporal.interval[0][0] = '2026-10-24T14:00:00Z';
  mustFail(file, 'a Collection with a shrunk extent', rebuildCollection(shrunk, items), 'not the canonical Collection');
  // A later Item in the same second. Its start sorts first as text, but the ledger compares instants.
  const start = collection.extent.temporal.interval[0][0];
  const first = items.find(([, item]) => item.collection === collection.id && item.properties.start_datetime === start);
  if (first && /:[0-9]{2}Z$/.test(start)) {
    const later = structuredClone(first);
    later[1].properties.start_datetime = start.replace(/Z$/, '.5Z');
    report(file, rebuildCollection(collection, [...items, later]).map((e) => `a same second ledger start, ${e}`));
  }
}

const brokenFooters = {
  'a template.sha256 of no template': (doc) => {
    doc.template.sha256 = '0'.repeat(64);
  },
  'a rotation of 1800 s': (doc) => {
    doc.file.rotation_interval_s = 1800;
  },
  'no file.counter': (doc) => {
    delete doc.file.counter;
  },
  'no clock': (doc) => {
    delete doc.clock;
  },
  'a clock with no anchor_mono_us': (doc) => {
    delete doc.clock.anchor_mono_us;
  },
  'no sensors': (doc) => {
    delete doc.sensors;
  },
  'a sensor with no model': (doc) => {
    delete doc.sensors[0].model;
  },
  'a prefix with no underscore': (doc) => {
    doc.sensors[0].prefix = 'sen6x';
  },
  'two sensors of one prefix': (doc) => {
    doc.sensors.push({ model: 'SPS30', prefix: doc.sensors[0].prefix });
  },
  'a prefix of no column': (doc) => {
    doc.sensors.push({ model: 'BME680', prefix: 'bme680_' });
  },
  'the main sensor after a second one': (doc) => {
    doc.sensors.unshift({ model: 'SEN63C', prefix: 'sen6x_' });
  },
  'no health': (doc) => {
    delete doc.health;
  },
  'a negative counter in health': (doc) => {
    doc.health.rows_dropped = -1;
  },
};
for (const name of footerFiles) {
  const file = `footers/${name}`;
  for (const [what, mutate] of Object.entries(brokenFooters)) {
    const doc = read(file);
    mutate(doc);
    mustFail(file, `a footer with ${what}`, checkFooter(doc));
  }
  const patch = read(file);
  patch.version = patchVersion;
  report(file, checkFooter(patch).map((e) => `a ${patchVersion} footer fails, ${e}`));
  for (const other of otherMinors) mustFail(file, `a footer of version ${other}`, checkFooter({ ...read(file), version: other }), '/version');
}
{
  const [, , fixture] = itemOf('moving');
  const geoFile = fixture.footer.replace(/\.json$/, '.geo.json');
  const brokenGeo = {
    'a crs': (geo) => {
      geo.columns.geometry.crs = 'OGC:CRS84';
    },
    'a bbox over cell polygons': (geo) => {
      geo.columns.geometry.bbox[0] -= 0.004;
    },
    'a Polygon type': (geo) => {
      geo.columns.geometry.geometry_types = ['Polygon'];
    },
  };
  for (const [what, mutate] of Object.entries(brokenGeo)) {
    const geo = read(geoFile);
    mutate(geo);
    mustFail(geoFile, `a geo key with ${what}`, checkGeo(geo, fixture.rows));
  }
  // A zero cell is not located, so the bbox stays over the other rows' cell centres.
  const zero = structuredClone(fixture.rows);
  zero.h3_cell_id[0] = '000000000000000';
  report(geoFile, checkGeo(read(geoFile), zero).map((e) => `a zero cell moved the bbox, ${e}`));
  const partial = structuredClone(fixture);
  partial.rows.location_source[0] = 2;
  mustFail(fixture.path, 'a row with a partial location', checkRows(partial));

  const otherBoot = structuredClone(fixture);
  otherBoot.rows.boot_id[0] = '5';
  mustFail(fixture.path, 'a row boot_id of another boot', checkRows(otherBoot), 'first 64 bits');
  const coarse = structuredClone(fixture);
  const located = coarse.rows.h3_cell_id.findIndex(isLocated);
  coarse.rows.h3_cell_id[located] = cellToParent(coarse.rows.h3_cell_id[located], 7);
  mustFail(fixture.path, 'a resolution 7 row', checkRows(coarse), `not resolution ${RESOLUTION}`);
}

// The column registry, and a template of the new columns built from it.
{
  const file = 'registry/columns.json';
  const brokenColumns = {
    'an id used twice': [(doc) => { doc.columns.boot_id.field_id = 1; }, 'its place in the list'],
    'a name put in the middle': [(doc) => {
      const names = Object.entries(doc.columns);
      names.splice(3, 0, ['new_name', { ...doc.columns.sequence, field_id: names.length + 1 }]);
      doc.columns = Object.fromEntries(names);
    }, 'its place in the list'],
    'a property of no registry entry': [(doc) => { doc.columns.boot_id.property = 'urn:x:none'; }, 'is not in registry/properties.json'],
    'a unit that differs from its property': [(doc) => { doc.columns.co2_ppm.unit = '%'; }, 'differs from its property'],
    'a board column of no entry': [(doc) => { doc.boards['m5stack-cores3'].push('pms_status'); }, 'is not in columns'],
    'a board with no boot_id': [(doc) => {
      doc.boards['m5stack-cores3'] = doc.boards['m5stack-cores3'].filter((n) => n !== 'boot_id');
    }, 'a column of every board'],
  };
  for (const [what, [mutate, expect]] of Object.entries(brokenColumns)) {
    const doc = read(file);
    mutate(doc);
    mustFail(file, `a column registry with ${what}`, shared.columnRegistryErrors(doc, registry), expect);
  }
  // The list against an older copy. scripts/check-columns.mjs runs the same rule against main.
  const later = {
    'a renamed column': [(c) => Object.fromEntries(Object.entries(c).map(([n, v]) => [n === 'co2_ppm' ? 'co2' : n, v])), 'co2_ppm was removed or renamed'],
    'an id used again': [(c) => Object.fromEntries(Object.entries(c).map(([n, v]) => [n === 'co2_ppm' ? 'co2' : n, v])), 'is used again for co2'],
    'another type': [(c) => ({ ...c, co2_ppm: { ...c.co2_ppm, type: 'float' } }), 'type changed from int32 to float'],
    'another unit': [(c) => ({ ...c, co2_ppm: { ...c.co2_ppm, unit: '%' } }), 'unit changed'],
    'another id': [(c) => ({ ...c, co2_ppm: { ...c.co2_ppm, field_id: 999 } }), 'field_id changed'],
    'a removed last column': [(c) => Object.fromEntries(Object.entries(c).slice(0, -1)), 'was removed or renamed'],
  };
  for (const [what, [change, expect]] of Object.entries(later)) {
    const doc = { ...columnRegistry, columns: change(columnRegistry.columns) };
    mustFail(file, `a later column registry with ${what}`, shared.columnHistoryErrors(doc, columnRegistry), expect);
  }
  const longer = structuredClone(columnRegistry);
  longer.columns.new_name = { ...longer.columns.sequence, field_id: Object.keys(longer.columns).length + 1 };
  report(file, shared.columnHistoryErrors(longer, columnRegistry).map((e) => `a new name at the end fails, ${e}`));

  // The shared check, which npm run validate uses too, finds a missing common column on its own.
  mustFail(file, 'a template with no columns', shared.templateColumnErrors({}, columnRegistry), 'no column boot_id,');
  for (const [board, names] of Object.entries(columnRegistry.boards)) {
    const template = () => ({
      item_assets: {
        data: {
          'table:columns': names.map((name) => {
            const { field_id: id, property, ...rest } = columnRegistry.columns[name];
            return { name, ...rest, 'opensensor:field_id': id, 'opensensor:property': property };
          }),
        },
      },
    });
    const errorsOf = (doc) => [...shared.templateColumnErrors(doc, columnRegistry), ...boardColumnErrors(doc, board)];
    report(file, errorsOf(template()).map((e) => `a template of the new columns fails, ${e}`));
    const brokenTemplates = {
      'an id by position': [(c) => { c.at(-1)['opensensor:field_id'] = 999; }, 'field_id 999 is not'],
      'an int64 sequence': [(c) => { c[2].type = 'int64'; }, 'type int64 is not int32'],
      'an old column name': [(c) => { c[7].name = 'pms_status'; }, 'pms_status is not in registry/columns.json'],
      'a missing column': [(c) => { c.pop(); }, 'has no column'],
      'boot_id_hi in place of boot_id': [(c) => { c[1].name = 'boot_id_hi'; }, 'boot_id_hi is not in registry/columns.json'],
    };
    for (const [what, [mutate, expect]] of Object.entries(brokenTemplates)) {
      const doc = template();
      mutate(doc.item_assets.data['table:columns']);
      mustFail(file, `a ${board} template with ${what}`, errorsOf(doc), expect);
    }
  }
}

// Display hints and the registry. A template may carry every hint, and a wrong hint must fail.
const SEN6X_STATUS_BITS = [
  [4, 'fan-error', 'Fan on but its speed is 0 RPM. Sticky.'],
  [6, 'rht-error', 'Humidity and temperature sensor error. Sticky.'],
  [11, 'pm-error', 'Particulate sensor error. Sticky.'],
  [12, 'co2-error', 'CO2 sensor error. Sticky.'],
  [21, 'fan-speed-warning', 'Fan speed off target. Clears itself.'],
].map(([offset, name, description]) => ({
  offset, length: 1, name, description, classes: [{ value: 0, name: 'ok' }, { value: 1, name: 'set' }],
}));
SEN6X_STATUS_BITS[0]['opensensor:title_i18n'] = { ar: 'خطأ المروحة' };
SEN6X_STATUS_BITS[0].classes[1]['opensensor:title_i18n'] = { ar: 'مرفوع' };
// A setup manifest in the shape of firmware decision 0003. The key names are a sketch, not the firmware's.
const CROWPANEL_MANIFEST = {
  setup: [
    { id: 'name', req: false },
    { id: 'location', req: true },
    { id: 'wifi', req: false },
    {
      id: 'panel', req: false, label: 'Display', label_i18n: { ar: 'الشاشة' }, keys: ['panel.theme', 'panel.start_page'],
    },
  ],
  settings: [
    { id: 'location' },
    { id: 'wifi' },
    { id: 'panel', label: 'Display', keys: ['panel.theme', 'panel.refresh_s', 'panel.start_page', 'panel.label'] },
    {
      id: 'air', label: 'Air sensor', label_i18n: { ar: 'مستشعر الهواء' }, keys: ['sen6x.co2_asc', 'sen6x.fan_clean'],
    },
  ],
  config_keys: {
    'panel.theme': {
      type: 'enum', values: ['light', 'dark'], applies: 'immediately', page: 7, label: 'Theme', label_i18n: { ar: 'المظهر' },
    },
    'panel.refresh_s': { type: 'integer', values: { min: 60, max: 3600 }, applies: 'next sample', page: 7, label: 'Refresh' },
    'panel.start_page': { type: 'enum', values: [0, 1, 2], applies: 'next boot', page: 7, label: 'Start page' },
    'panel.label': { type: 'text', values: { min: 0, max: 24 }, applies: 'immediately', page: 7, label: 'Panel label' },
    'sen6x.co2_asc': { type: 'boolean', applies: 'next boot', page: 7, label: 'CO2 self calibration' },
    'sen6x.fan_clean': { type: 'boolean', applies: 'action', page: 7, label: 'Clean the fan' },
  },
};
const hinted = (() => {
  const entry = [...templates.values()].find((t) => t.board === 'elecrow-crowpanel-epaper-42');
  const doc = structuredClone(entry.doc);
  const column = (name) => columnsOf(doc).find((c) => c.name === name);
  doc['opensensor:primary'] = 'pm25_ug_m3';
  // The template copy already names its scales, such as who-2021-pm10, so keep them.
  doc['opensensor:scales'] = { ...doc['opensensor:scales'], 'who-2021-pm25': scaleRegistry.scales['who-2021-pm25'] };
  Object.assign(column('pm25_ug_m3'), {
    title: 'PM2.5',
    description: 'Fine particles from the SEN63C.',
    'opensensor:title_i18n': { ar: 'الجسيمات الدقيقة PM2.5' },
    'opensensor:description_i18n': { en: 'Fine particles from the SEN63C.' },
    'opensensor:decimals': 1,
    'opensensor:group': 'particulate',
    'opensensor:scale': 'who-2021-pm25',
  });
  column('sensor_flags')['classification:bitfields'] = SEN6X_STATUS_BITS;
  Object.assign(column('sensor_status')['classification:classes'].find((c) => c.name === 'warming'), {
    title: 'Warming up',
    'opensensor:title_i18n': { ar: 'قيد التسخين' },
    'opensensor:description_i18n': { en: 'The sensor is still settling.' },
  });
  Object.assign(doc.firmware, structuredClone(CROWPANEL_MANIFEST));
  return { file: entry.file, doc };
})();
report(hinted.file, checkTemplate(hinted.doc).map((e) => `the template with every display hint fails, ${e}`));
{
  const [file, collection] = [...collections.values()][0];
  const doc = structuredClone(collection);
  const column = columnsOf(doc).find((c) => c.unit === 'ug/m3');
  Object.assign(column, {
    description: 'Owner note on this column.',
    'opensensor:title_i18n': { en: 'Fine dust' },
    'opensensor:decimals': 0,
    'opensensor:group': 'particulate',
  });
  report(file, checkCollection(file, doc).map((e) => `a Collection with owner display hints fails, ${e}`));
}
const brokenTemplates = {
  'a primary that is not a column': (doc) => {
    doc['opensensor:primary'] = 'pm3_ug_m3';
  },
  'a property the registry does not have': (doc) => {
    columnsOf(doc)[0]['opensensor:property'] = 'urn:walkthru-earth:property:unknown';
  },
  'a unit that differs from the registry': (doc) => {
    columnsOf(doc).find((c) => c.name === 'co2_ppm').unit = 'ppm';
  },
  'a scale the template does not hold': (doc) => {
    delete doc['opensensor:scales'];
  },
  'a WHO scale with another guideline': (doc) => {
    doc['opensensor:scales']['who-2021-pm25'] = { ...doc['opensensor:scales']['who-2021-pm25'], guideline: 10 };
  },
  'a scale with no period': (doc) => {
    const { period, ...rest } = doc['opensensor:scales']['who-2021-pm25'];
    doc['opensensor:scales']['who-2021-pm25'] = rest;
  },
  'a scale period that is not an ISO 8601 duration': (doc) => {
    doc['opensensor:scales']['who-2021-pm25'] = { ...doc['opensensor:scales']['who-2021-pm25'], period: '24h' };
  },
  'a WHO scale with another period': (doc) => {
    doc['opensensor:scales']['who-2021-pm25'] = { ...doc['opensensor:scales']['who-2021-pm25'], period: 'P1Y' };
  },
  'decimals of -1': (doc) => {
    columnsOf(doc).find((c) => c.name === 'pm25_ug_m3')['opensensor:decimals'] = -1;
  },
  'a group outside the vocabulary': (doc) => {
    columnsOf(doc).find((c) => c.name === 'pm25_ug_m3')['opensensor:group'] = 'weather';
  },
  'an upper case language code': (doc) => {
    columnsOf(doc).find((c) => c.name === 'pm25_ug_m3')['opensensor:title_i18n'] = { EN: 'PM2.5' };
  },
  'bit fields on a column that is not {bitmask}': (doc) => {
    columnsOf(doc).find((c) => c.name === 'sensor_status')['classification:bitfields'] = SEN6X_STATUS_BITS;
  },
  'an upper case language code on a class': (doc) => {
    columnsOf(doc).find((c) => c.name === 'sensor_status')['classification:classes'][1]['opensensor:title_i18n'] = { AR: 'x' };
  },
  'an empty translation on a bit field': (doc) => {
    columnsOf(doc).find((c) => c.name === 'sensor_flags')['classification:bitfields'][0]['opensensor:title_i18n'] = {};
  },
  'a setup step the app owns': (doc) => {
    doc.firmware.setup.unshift({ id: 'pair', req: true });
  },
  'a settings section only setup may use': (doc) => {
    doc.firmware.settings.push({ id: 'mobility' });
  },
  'a setup step only settings may use': (doc) => {
    doc.firmware.setup.push({ id: 'bonds', label: 'Bonds' });
  },
  'a setup step listed twice': (doc) => {
    doc.firmware.setup.push({ id: 'wifi' });
  },
  'a step that shows an undeclared key': (doc) => {
    doc.firmware.settings[2].keys.push('panel.sleep_s');
  },
  'more than 31 setup steps': (doc) => {
    doc.firmware.setup = Array.from({ length: 32 }, (_, i) => ({ id: `step_${i}`, label: `Step ${i}` }));
  },
  'a secret config key': (doc) => {
    doc.firmware.config_keys['wifi.psk'] = { type: 'text', applies: 'immediately', page: 7, label: 'Password' };
  },
  'a config key under a reserved prefix': (doc) => {
    doc.firmware.config_keys['sensor.model'] = { type: 'text', applies: 'immediately', page: 7, label: 'Model' };
  },
  'a config key under ntp.': (doc) => {
    doc.firmware.config_keys['ntp.server1'] = { type: 'text', applies: 'immediately', page: 3, label: 'NTP server' };
  },
  'a config key with one part': (doc) => {
    doc.firmware.config_keys.theme = doc.firmware.config_keys['panel.theme'];
  },
  'a config key that holds a value': (doc) => {
    doc.firmware.config_keys['panel.theme'].value = 'dark';
  },
  'a config key with a default': (doc) => {
    doc.firmware.config_keys['panel.theme'].default = 'light';
  },
  'a decimal config key': (doc) => {
    doc.firmware.config_keys['panel.refresh_s'].type = 'number';
  },
  'an action that is not a boolean': (doc) => {
    doc.firmware.config_keys['panel.refresh_s'].applies = 'action';
  },
  'an integer key with no range': (doc) => {
    delete doc.firmware.config_keys['panel.refresh_s'].values;
  },
  'an integer key with a fractional bound': (doc) => {
    doc.firmware.config_keys['panel.refresh_s'].values = { min: 0.5, max: 10 };
  },
  'a range that runs downwards': (doc) => {
    doc.firmware.config_keys['panel.refresh_s'].values = { min: 3600, max: 60 };
  },
  'an enum key with no values': (doc) => {
    delete doc.firmware.config_keys['panel.theme'].values;
  },
  'an enum key with a range': (doc) => {
    doc.firmware.config_keys['panel.theme'].values = { min: 0, max: 1 };
  },
  'an enum key that repeats a value': (doc) => {
    doc.firmware.config_keys['panel.theme'].values = ['light', 'light'];
  },
  'a boolean key with values': (doc) => {
    doc.firmware.config_keys['sen6x.co2_asc'].values = [0, 1];
  },
  'a null config key': (doc) => {
    doc.firmware.config_keys['panel.theme'] = null;
  },
  'a null setup step': (doc) => {
    doc.firmware.setup.push(null);
  },
  'a setup step with a label that is not a string': (doc) => {
    doc.firmware.setup[3].label = 7;
  },
  'a settings section with an empty label': (doc) => {
    doc.firmware.settings[3].label = '';
  },
  'a step label translation keyed by an upper case tag': (doc) => {
    doc.firmware.setup[3].label_i18n = { AR: 'x' };
  },
  'a text key longer than 64 bytes': (doc) => {
    doc.firmware.config_keys['panel.label'].values = { min: 0, max: 65 };
  },
  'a config key with no page': (doc) => {
    delete doc.firmware.config_keys['panel.theme'].page;
  },
  'a config key with no label': (doc) => {
    delete doc.firmware.config_keys['panel.theme'].label;
  },
  'an applies outside the vocabulary': (doc) => {
    doc.firmware.config_keys['panel.theme'].applies = 'later';
  },
};
for (const [what, mutate] of Object.entries(brokenTemplates)) {
  const doc = structuredClone(hinted.doc);
  mutate(doc);
  mustFail(hinted.file, `a template with ${what}`, checkTemplate(doc));
}
for (const other of otherMinors) {
  mustFail(hinted.file, `a template of version ${other}`, checkTemplate({ ...hinted.doc, template_version: other }), 'template_version');
}
// The setup step rules of issue #29. The template schema refuses each one, and so does manifestErrors on its own,
// with the message that names the rule. Each layer is asserted alone, so neither can hide a gap in the other.
const brokenSteps = {
  'a required board step with no keys': ['is required and the board\'s own, and lists no keys', (doc) => {
    doc.firmware.setup.push({ id: 'calibrate', req: true, label: 'Calibrate' });
  }],
  'a required board step with empty keys': ['is required and the board\'s own, and lists no keys', (doc) => {
    doc.firmware.setup.push({ id: 'calibrate', req: true, label: 'Calibrate', keys: [] });
  }],
  'a catalog setup step that lists keys': ['wifi is an app catalog id and lists keys', (doc) => {
    doc.firmware.setup.find((s) => s.id === 'wifi').keys = ['panel.theme'];
  }],
  'a catalog settings section that lists keys': ['location is an app catalog id and lists keys', (doc) => {
    doc.firmware.settings.find((s) => s.id === 'location').keys = ['panel.theme'];
  }],
  'a board setup step with no label': ['panel is the board\'s own and has no label', (doc) => {
    delete doc.firmware.setup.find((s) => s.id === 'panel').label;
  }],
  'a board settings section with no label': ['air is the board\'s own and has no label', (doc) => {
    delete doc.firmware.settings.find((s) => s.id === 'air').label;
  }],
};
for (const [what, [expect, mutate]] of Object.entries(brokenSteps)) {
  const doc = structuredClone(hinted.doc);
  mutate(doc);
  mustFail(hinted.file, `the template schema with ${what}`, schemaErrors(shared.schemas.template, doc));
  mustFail(hinted.file, `a manifest with ${what}`, shared.manifestErrors(doc.firmware), expect);
}
{
  // An inherited member of the scales map is not a scale the template holds.
  const doc = structuredClone(hinted.doc);
  columnsOf(doc).find((c) => c.name === 'pm25_ug_m3')['opensensor:scale'] = 'constructor';
  mustFail(hinted.file, 'a template with a column scale named constructor', checkTemplate(doc), 'missing scale constructor');
}
for (const [file, collection] of collections.values()) {
  const primary = structuredClone(collection);
  primary['opensensor:primary'] = 'pm3_ug_m3';
  mustFail(file, 'a Collection whose primary is not a column', checkCollection(file, primary), 'opensensor:primary');
}
const brokenRegistries = {
  'a scale it does not hold': (properties) => {
    Object.values(properties.properties)[0].scale = 'who-2005-pm25';
  },
  'a label with no English': (properties) => {
    Object.values(properties.properties)[0].label = { ar: 'الوقت' };
  },
  'a group outside the vocabulary': (properties) => {
    Object.values(properties.properties)[0].group = 'weather';
  },
  'a unit with a micro sign': (properties) => {
    Object.values(properties.properties)[0].unit = 'µg/m³';
  },
};
for (const [what, mutate] of Object.entries(brokenRegistries)) {
  const doc = structuredClone(registry);
  mutate(doc);
  mustFail('registry/properties.json', `a registry with ${what}`, checkRegistry(doc, scaleRegistry));
}
{
  const doc = structuredClone(registry);
  Object.values(doc.properties)[0].scale = 'constructor';
  mustFail('registry/properties.json', 'a registry with a default scale named constructor', checkRegistry(doc, scaleRegistry),
    'scale constructor, which registry/scales.json does not have');
}
const brokenBoards = {
  'a template folder it does not list': (doc, uses) => uses.push(['templates/acme-probe/x.json', 'acme-probe']),
  'a footer board it does not list': (doc, uses) => uses.push(['footers/x.json thing.board', 'cores3']),
  'a slug with an upper case letter': (doc) => {
    doc.boards['M5stack-cores3'] = doc.boards['m5stack-cores3'];
  },
  'a slug with an underscore': (doc) => {
    doc.boards.acme_probe = doc.boards['m5stack-cores3'];
  },
  'an entry with no home': (doc) => {
    delete doc.boards['m5stack-cores3'].home;
  },
  'a home that is not https': (doc) => {
    doc.boards['m5stack-cores3'].home = 'http://example.com/templates/m5stack-cores3';
  },
  'a first template of another board': (doc) => {
    doc.boards['m5stack-cores3'].first_template = doc.boards['waveshare-esp32-s3-sim7670g'].first_template;
  },
  'a first template that is not a SHA-256': (doc) => {
    doc.boards['m5stack-cores3'].first_template.sha256 = 'cores3';
  },
  'a first template with no copy in templates/': (doc) => {
    doc.boards['m5stack-cores3'].first_template.sha256 = '0'.repeat(64);
  },
  'a first template on a GitHub branch': (doc) => {
    const entry = doc.boards['m5stack-cores3'].first_template;
    entry.href = entry.href.replace(/\/[0-9a-f]{40}\//, '/main/');
  },
  // A port, an upper case host or a trailing dot names the same GitHub host, so none may skip the commit check.
  'a first template on a GitHub branch behind an explicit port': (doc) => {
    const entry = doc.boards['m5stack-cores3'].first_template;
    entry.href = entry.href.replace(/\/[0-9a-f]{40}\//, '/main/').replace('githubusercontent.com/', 'githubusercontent.com:443/');
  },
  'a first template on a GitHub branch behind an upper case host': (doc) => {
    const entry = doc.boards['m5stack-cores3'].first_template;
    entry.href = entry.href.replace(/\/[0-9a-f]{40}\//, '/main/').replace('https://raw.', 'https://RAW.');
  },
  'a first template on a GitHub branch behind a trailing dot host': (doc) => {
    const entry = doc.boards['m5stack-cores3'].first_template;
    entry.href = entry.href.replace(/\/[0-9a-f]{40}\//, '/main/').replace('githubusercontent.com/', 'githubusercontent.com./');
  },
  'a first template on a pinned GitHub commit behind an explicit port': (doc) => {
    const entry = doc.boards['m5stack-cores3'].first_template;
    entry.href = entry.href.replace('githubusercontent.com/', 'githubusercontent.com:443/');
  },
  'a first template on another host with a port': (doc) => {
    doc.boards['m5stack-cores3'].first_template.href = `https://templates.example.org:8443/m5stack-cores3/${'0'.repeat(64)}.json`;
  },
  'a first template on another host with an upper case letter': (doc) => {
    doc.boards['m5stack-cores3'].first_template.href = `https://Templates.example.org/m5stack-cores3/${'0'.repeat(64)}.json`;
  },
  'a first template on another host after user info': (doc) => {
    doc.boards['m5stack-cores3'].first_template.href = `https://user@templates.example.org/m5stack-cores3/${'0'.repeat(64)}.json`;
  },
  // A dot segment after the commit resolves back onto a branch, so the GitHub path refuses it in any spelling.
  'a first template that climbs from the GitHub commit to a branch': (doc) => {
    const entry = doc.boards['m5stack-cores3'].first_template;
    entry.href = entry.href.replace(/\/([0-9a-f]{40})\//, '/$1/../main/');
  },
  'a first template that climbs from the GitHub commit with %2e%2e': (doc) => {
    const entry = doc.boards['m5stack-cores3'].first_template;
    entry.href = entry.href.replace(/\/([0-9a-f]{40})\//, '/$1/%2e%2e/main/');
  },
  'a first template that climbs from the GitHub commit with backslashes': (doc) => {
    const entry = doc.boards['m5stack-cores3'].first_template;
    entry.href = entry.href.replace(/\/([0-9a-f]{40})\//, '/$1\\..\\main/');
  },
  'a first template with a dot segment for the GitHub repo': (doc) => {
    const entry = doc.boards['m5stack-cores3'].first_template;
    entry.href = entry.href.replace('/opensensor-space-firmware/', '/./');
  },
  'a slug with no model': (doc) => {
    doc.boards.acme = doc.boards['m5stack-cores3'];
  },
  'a template folder named after an Object member': (doc, uses) => uses.push(['templates/constructor/x.json', 'constructor']),
};
for (const [what, mutate] of Object.entries(brokenBoards)) {
  const doc = structuredClone(boards);
  const uses = [...slugUses];
  mutate(doc, uses);
  mustFail('registry/boards.json', `a board registry with ${what}`, slugErrors(doc, uses));
}
// The forms a first template href may take. A pinned GitHub commit and a lower case host with no port pass the schema.
for (const [what, href] of Object.entries({
  'a pinned GitHub commit': boards.boards['m5stack-cores3'].first_template.href,
  'a pinned GitHub commit of a repo with a dot in its name': boards.boards['m5stack-cores3'].first_template.href
    .replace('/opensensor-space-firmware/', '/firmware.boards/'),
  'another lower case host': `https://templates.example.org/m5stack-cores3/${'0'.repeat(64)}.json`,
  'another host with a hyphen and a deep path': `https://data.acme-sensors.example/a/b/m5stack-cores3/${'0'.repeat(64)}.json`,
})) {
  const doc = structuredClone(boards);
  doc.boards['m5stack-cores3'].first_template.href = href;
  report('registry/boards.json', schemaErrors(boardRegistrySchema, doc).map((e) => `a board registry with ${what} fails, ${e}`));
}
// A moving Item has no grid:code, so only its geometry shows the resolution.
const [movingFile, movingItem] = itemOf('moving');
const movingPolygons = movingItem.geometry.type === 'Polygon' ? [movingItem.geometry.coordinates] : movingItem.geometry.coordinates;
const movingCells = [...new Set(movingPolygons.flatMap((p) => polygonToCells(p, RESOLUTION, true)))];
for (const [what, cells] of Object.entries({
  'resolution 7 cells': [...new Set(movingCells.map((c) => cellToParent(c, 7)))],
  'resolution 9 cells': movingCells.map((c) => cellToCenterChild(c, 9)),
})) {
  const doc = structuredClone(movingItem);
  doc.geometry = geometryOf(cells);
  doc.bbox = bboxOf(doc.geometry);
  mustFail(movingFile, `validate.mjs with a moving Item built from ${what}`,
    shared.validateDocument(movingFile, doc, regs).errors, `union of resolution ${RESOLUTION}`);
}
{
  // An end a microsecond before the start, in the same millisecond, fails. The same instant passes this check.
  const doc = structuredClone(movingItem);
  doc.properties.start_datetime = '2026-10-24T13:00:00.412305Z';
  doc.properties.end_datetime = '2026-10-24T13:00:00.412304Z';
  mustFail(movingFile, 'validate.mjs with an end a microsecond before the start',
    shared.validateDocument(movingFile, doc, regs).errors, 'end_datetime is before start_datetime');
  doc.properties.start_datetime = '2026-10-24t13:00:00.412305z';
  doc.properties.end_datetime = '2026-10-24t13:00:00.412304z';
  mustFail(movingFile, 'validate.mjs with an end a microsecond before the start, with a lowercase t',
    shared.validateDocument(movingFile, doc, regs).errors, 'end_datetime is before start_datetime');
  // The same instant written three ways passes, whatever the case of the t and the number of trailing zeros.
  for (const [start, end] of [
    ['2026-10-24T13:00:00.412305Z', '2026-10-24T13:00:00.4123050Z'],
    ['2026-10-24T13:00:00.412305Z', '2026-10-24t13:00:00.412305Z'],
    ['2026-10-24T13:00:00.4123050000000Z', '2026-10-24T13:00:00.412305Z'],
  ]) {
    doc.properties.start_datetime = start;
    doc.properties.end_datetime = end;
    const same = shared.validateDocument(movingFile, doc, regs).errors.filter((e) => e.includes('before start_datetime'));
    report(movingFile, same.map((e) => `an end ${end} equal to the start ${start} fails, ${e}`));
  }
}
// The cell that holds a pole, and the cells round it, rebuild from a ring that goes round the pole.
for (const lat of [90, -90]) {
  const pole = latLngToCell(lat, 0, RESOLUTION);
  for (const [what, cells] of [[`the cell ${pole} at ${lat}`, [pole]], [`the 7 cells round ${pole}`, gridDisk(pole, 1)]]) {
    const doc = structuredClone(movingItem);
    doc.geometry = geometryOf(cells);
    doc.bbox = bboxOf(doc.geometry);
    const union = shared.validateDocument(movingFile, doc, regs).errors.filter((e) => e.includes('union of resolution'));
    report(movingFile, union.map((e) => `a moving Item of ${what} fails, ${e}`));
  }
}
const unknownKind = shared.validateDocument('x.json', { type: 'Thing' }, regs);
mustFail('x.json', 'validate.mjs with a document of no known kind', unknownKind.errors);
// Geometries that once made the cell check slow or ran it out of memory. Each must be rejected within 2 s.
const subdivided = (n) => {
  const corners = [[0, 0], [20, 0], [20, 20], [0, 20]];
  const ring = corners.flatMap(([x, y], k) => {
    const [x2, y2] = corners[(k + 1) % 4];
    return Array.from({ length: n }, (_, i) => [x + ((x2 - x) * i) / n, y + ((y2 - y) * i) / n]);
  });
  return [...ring, ring[0]];
};
const zigzag = (n) => {
  const up = Array.from({ length: n + 1 }, (_, i) => [(2 * i) / n, (2 * i) / n + (i % 2 ? 0.002 : 0)]);
  const down = Array.from({ length: n + 1 }, (_, i) => [(2 * (n - i)) / n + 0.004, (2 * (n - i)) / n]);
  return [...up, ...down, up[0]];
};
const geometryChild = `
import { readFileSync } from 'node:fs';
import { loadRegistries, validateDocument } from ${JSON.stringify(new URL('./checks.mjs', import.meta.url).href)};
const { file, doc } = JSON.parse(readFileSync(0, 'utf8'));
const regs = loadRegistries();
const started = Date.now();
const { errors } = validateDocument(file, doc, regs);
console.log(JSON.stringify({ errors, ms: Date.now() - started }));
`;
const disk = (k) => geometryOf(gridDisk(latLngToCell(30, 31, RESOLUTION), k));
for (const [what, geometry] of [
  ['a region-size rectangle', { type: 'Polygon', coordinates: [[[0, 0], [20, 0], [20, 20], [0, 20], [0, 0]]] }],
  ['a region-size rectangle whose edges are cut into 649 positions', { type: 'Polygon', coordinates: [subdivided(162)] }],
  ['a thin zigzag of 40003 positions', { type: 'Polygon', coordinates: [zigzag(20000)] }],
  [`a union of ${gridDisk(latLngToCell(30, 31, RESOLUTION), 60).length} cells, more than MAX_CELLS`, disk(60)],
]) {
  // Each case runs in its own process, so one that stalls or runs out of memory is killed and reported, and the
  // next case still runs. The child times the check itself, so its start up does not count against the 2 s, and
  // the 60 s kill only catches a stall on a busy machine.
  const doc = structuredClone(movingItem);
  doc.geometry = geometry;
  doc.bbox = bboxOf(geometry);
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', geometryChild], {
    input: JSON.stringify({ file: movingFile, doc }), encoding: 'utf8', timeout: 60000, maxBuffer: 1 << 24,
  });
  let out;
  try {
    out = child.status === 0 ? JSON.parse(child.stdout) : undefined;
  } catch {
    out = undefined;
  }
  if (out === undefined) {
    report(movingFile, [`validate.mjs with ${what} did not finish, ${child.error?.message ?? child.signal ?? child.stderr}`]);
  } else {
    mustFail(movingFile, `validate.mjs with ${what}`, out.errors, `union of resolution ${RESOLUTION}`);
    if (out.ms > 2000) report(movingFile, [`${what} took ${out.ms} ms to reject, more than 2 s`]);
  }
}
{
  // A closed ring of more positions than MAX_POSITIONS is refused before any cell is computed.
  const n = 100000;
  const ring = Array.from({ length: n }, (_, i) => [Math.cos((2 * Math.PI * i) / n), Math.sin((2 * Math.PI * i) / n)]);
  const doc = structuredClone(movingItem);
  doc.geometry = { type: 'Polygon', coordinates: [[...ring, ring[0]]] };
  // The ring is the unit circle. bboxOf would spread 100001 positions into Math.min.
  doc.bbox = [-1, -1, 1, 1];
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', geometryChild], {
    input: JSON.stringify({ file: movingFile, doc }), encoding: 'utf8', timeout: 60000, maxBuffer: 1 << 26,
  });
  let out;
  try {
    out = child.status === 0 ? JSON.parse(child.stdout) : undefined;
  } catch {
    out = undefined;
  }
  if (out === undefined) {
    report(movingFile, [`validate.mjs with a ring of ${n + 1} positions did not finish, ${child.error?.message ?? child.signal ?? child.stderr}`]);
  } else {
    mustFail(movingFile, `validate.mjs with a ring of ${n + 1} positions`, out.errors, 'positions, so it is not a union');
    if (out.ms > 2000) report(movingFile, [`a ring of ${n + 1} positions took ${out.ms} ms to reject, more than 2 s`]);
  }
}
{
  // A ring whose last position is not its first.
  const doc = structuredClone(movingItem);
  const ring = disk(1).coordinates[0];
  doc.geometry = { type: 'Polygon', coordinates: [[...ring.slice(0, -1), ring[1]]] };
  doc.bbox = bboxOf(doc.geometry);
  mustFail(movingFile, 'validate.mjs with a ring that is not closed', shared.validateDocument(movingFile, doc, regs).errors,
    'closed rings');
}
{
  const doc = structuredClone(catalog);
  doc.links.find((l) => l.rel === 'root').href = './other.json';
  mustFail(catalogFile, 'validate.mjs with a Catalog whose root is not itself', shared.validateDocument(catalogFile, doc, regs).errors,
    'root link is not ./catalog.json');
}
for (const [what, kind, mutate, expect] of [
  ['Collection with table:columns as an object', 'Collection', (doc) => { doc.item_assets.data['table:columns'] = {}; }],
  ['template with links as an object', 'OpenSensorTemplate', (doc) => { doc.links = {}; }],
  ['Item with a null geometry', 'Feature', (doc) => { doc.geometry = null; }],
  ['Item with a Polygon without coordinates', 'Feature', (doc) => { doc.geometry = { type: 'Polygon' }; }],
  ['Item with a MultiPolygon of bare numbers', 'Feature', (doc) => { doc.geometry = { type: 'MultiPolygon', coordinates: [1, 2] }; }],
  ['Item with a numeric grid:code', 'Feature', (doc) => { doc.properties['grid:code'] = 8; }],
  ['template with a null link first', 'OpenSensorTemplate', (doc) => { doc.links.unshift(null); }],
  ['Collection with a sample interval of 0', 'Collection', (doc) => { doc['opensensor:sample_interval_s'] = 0; }],
  ['Collection with derived.from as an object', 'Collection', (doc) => {
    doc.item_assets.data['table:columns'][0]['opensensor:derived'] = {
      from: {}, method: 'urn:walkthru-earth:method:airgradient_20260408_count_candidate_v1',
    };
  }, '/from'],
  ['Catalog with a child href in an array', 'Catalog', (doc) => {
    const link = doc.links.find((l) => l.rel === 'child');
    link.href = [link.href];
  }],
  ['Catalog with a child that is not a UUID', 'Catalog', (doc) => {
    // 36 lowercase hex digits without hyphens, the length of a UUID but not its form.
    doc.links.find((l) => l.rel === 'child').href = `./thing=${'0123456789abcdef'.repeat(3).slice(0, 36)}/collection.json`;
  }],
  ['Catalog with a child link without ./', 'Catalog', (doc) => {
    const link = doc.links.find((l) => l.rel === 'child');
    link.href = link.href.replace(/^\.\//, '');
  }, 'is not ./thing=<uuid>/collection.json'],
  ['Catalog with an absolute child link to another dataset', 'Catalog', (doc) => {
    doc.links.find((l) => l.rel === 'child').href = 'https://example.com/openaq/collection.json';
  }, 'is not ./thing=<uuid>/collection.json'],
  ['Catalog with a child link that leaves the root', 'Catalog', (doc) => {
    doc.links.find((l) => l.rel === 'child').href = './../openaq/collection.json';
  }, 'is not ./thing=<uuid>/collection.json'],
  ['Catalog with a child link that leaves the root in percent encoding', 'Catalog', (doc) => {
    doc.links.find((l) => l.rel === 'child').href = './a/%2e%2e/%2e%2e/collection.json';
  }, 'is not ./thing=<uuid>/collection.json'],
  ['Catalog with a child link that leaves the root by backslashes', 'Catalog', (doc) => {
    doc.links.find((l) => l.rel === 'child').href = './a\\..\\..\\openaq/collection.json';
  }, 'is not ./thing=<uuid>/collection.json'],
  ['Catalog with a child UUID in capitals', 'Catalog', (doc) => {
    const link = doc.links.find((l) => l.rel === 'child');
    link.href = link.href.toUpperCase().replace('./THING=', './thing=').replace('/COLLECTION.JSON', '/collection.json');
  }],
]) {
  const [file, source] = [...docs, ...[...templates.values()].map((t) => [t.file, read(t.file)])]
    .find(([, doc]) => doc.type === kind);
  const doc = structuredClone(source);
  mutate(doc);
  let errors;
  try {
    ({ errors } = shared.validateDocument(file, doc, regs));
  } catch (e) {
    errors = [];
    report(file, [`validate.mjs threw on a ${what}, ${e.message}`]);
  }
  mustFail(file, `validate.mjs with a ${what}`, errors, expect);
}
{
  // A root shared with other datasets links them beside the Things.
  const doc = structuredClone(catalog);
  doc.links.push({ rel: 'child', href: './openaq/collection.json', type: 'application/json', title: 'OpenAQ' });
  report(catalogFile, shared.validateDocument(catalogFile, doc, regs).errors.map((e) => `with another dataset, ${e}`));
}
{
  // A coordinate column may leave out its property, so the registry is not asked for one.
  const [file, source] = [...docs].find(([, doc]) => doc.type === 'Collection');
  const doc = structuredClone(source);
  for (const column of shared.columnsOf(doc).filter((c) => c.roles?.includes('coordinate'))) delete column['opensensor:property'];
  report(file, shared.validateDocument(file, doc, regs).errors.map((e) => `with a coordinate column without a property, ${e}`));
}
{
  // The dictionary link is the text/plain describedby link, wherever it sits.
  const { file } = [...templates.values()][0];
  const doc = read(file);
  doc.links.unshift({ rel: 'describedby', href: 'https://example.com/readme.html', type: 'text/html' });
  report(file, shared.validateDocument(file, doc, regs).errors.map((e) => `with a second describedby link first, ${e}`));
}
{
  // The command line. A wrong or missing digest fails, and a digest in capitals still matches.
  const { file } = [...templates.values()][0];
  const digest = sha256(file);
  // validate.mjs resolves its arguments against INIT_CWD, which npm sets, so pin it to this directory.
  const run = (...args) => spawnSync(process.execPath, ['scripts/validate.mjs', ...args], {
    encoding: 'utf8', env: { ...process.env, INIT_CWD: process.cwd() },
  });
  const wrong = run('--sha256', '0'.repeat(64), file);
  mustFail(file, 'validate.mjs with a wrong --sha256', wrong.status === 1 ? [wrong.stdout] : [],
    'SHA-256 of the bytes is');
  const bare = run(file, '--sha256');
  mustFail(file, 'validate.mjs with --sha256 and no digest', bare.status === 2 ? [bare.stderr] : [], 'usage');
  const upper = run('--sha256', digest.toUpperCase(), file);
  if (upper.status !== 0) report(file, [`validate.mjs rejected the digest in capitals, ${upper.stdout}${upper.stderr}`]);
  const unchecked = run('--json', catalogFile, 'x-missing.json');
  const results = unchecked.status === 1 ? JSON.parse(unchecked.stdout) : [];
  const [first, second] = results;
  if (results.length !== 2 || first.file !== catalogFile || first.kind !== 'catalog' || first.errors.length > 0
    || second.file !== 'x-missing.json' || second.kind !== 'unreadable' || !/ENOENT/.test(second.errors.join())) {
    report(catalogFile, [`validate.mjs did not report each file, ${unchecked.stdout}${unchecked.stderr}`]);
  }
  const footerFile = `footers/${footerFiles[0]}`;
  const footerOnly = run('--sha256', digest, footerFile);
  mustFail(footerFile, 'validate.mjs with --sha256 and only a footer', footerOnly.status === 1 ? [footerOnly.stderr] : [],
    'no file is a template');
  const footerPlain = run(footerFile);
  if (footerPlain.status !== 0) report(footerFile, [`validate.mjs rejected a footer, ${footerPlain.stdout}`]);
  // A relative argument resolves against INIT_CWD, not the directory the command runs in.
  const elsewhere = mkdtempSync(join(tmpdir(), 'validate-'));
  try {
    copyFileSync(catalogFile, join(elsewhere, 'sample.json'));
    const moved = spawnSync(process.execPath, ['scripts/validate.mjs', './sample.json'], {
      encoding: 'utf8', env: { ...process.env, INIT_CWD: elsewhere },
    });
    if (moved.status !== 0) report(catalogFile, [`validate.mjs did not read ./sample.json from INIT_CWD, ${moved.stdout}${moved.stderr}`]);
  } finally {
    rmSync(elsewhere, { recursive: true, force: true });
  }
}
const noPeriod = structuredClone(scaleRegistry);
delete noPeriod.scales['who-2021-pm10'].period;
mustFail('registry/scales.json', 'a scale registry with a scale that has no period', checkRegistry(registry, noPeriod));

// 9. Portolan
// Every file under examples/ is one a board or the catalog host writes, rebuilt from fixtures/, and no other.
const built = exampleFiles();
const onDisk = readdirSync('examples', { recursive: true }).filter((n) => /\.(json|md|png)$/.test(n)).map((n) => `examples/${n}`);
for (const [file, body] of built) {
  if (!existsSync(file)) {
    report(file, ['missing, scripts/make-examples.mjs writes it']);
  } else if (file.endsWith('.json')) {
    report(file, differences(JSON.parse(body), read(file)).map((d) => `not what the board or host writes, ${d}`));
  } else if (file.endsWith('.png')) {
    report(file, pngDifferences(body, readFileSync(file)).map((d) => `not the picture scripts/make-examples.mjs draws, ${d}`));
  } else if (!Buffer.from(body).equals(readFileSync(file))) {
    report(file, ['not the bytes scripts/make-examples.mjs writes, run it and review the diff']);
  }
}
for (const file of onDisk.filter((f) => !built.has(f))) report(file, ['no board or host writes this file']);

// The README.md and AGENTS.md beside each Collection and Catalog hold their sections.
const markdownKind = (file) => {
  const dir = dirname(file);
  const doc = docs.get(join(dir, 'collection.json')) ?? docs.get(join(dir, 'catalog.json'));
  const kind = `${doc?.type === 'Collection' ? 'collection' : 'catalog'}${basename(file) === 'README.md' ? 'Readme' : 'Agents'}`;
  return { kind, doc };
};
for (const file of onDisk.filter((f) => /\/(README|AGENTS)\.md$/.test(f))) {
  const { kind, doc } = markdownKind(file);
  report(file, doc ? markdownErrors(kind, readFileSync(file, 'utf8'), doc) : ['no collection.json or catalog.json beside it']);
}
for (const file of onDisk.filter((f) => f.endsWith('.png'))) {
  if (!readFileSync(file).subarray(0, 8).equals(PNG_SIGNATURE)) report(file, ['not a PNG file']);
}

// The way a PNG is compressed is free, since it depends on the zlib of the Node build. Everything else in the file counts.
{
  const [file, png] = [...built].find(([name]) => name.endsWith('.png'));
  const [header, image] = pngChunks(png);
  const pngOf = (...chunks) => Buffer.concat([PNG_SIGNATURE, ...chunks]);
  const [ihdr, iend] = [chunk('IHDR', header.body), chunk('IEND', Buffer.alloc(0))];
  const idat = (data, level = 9) => chunk('IDAT', deflateSync(data, { level }));
  for (const level of [0, 1, 6]) {
    report(file, pngDifferences(png, pngOf(ihdr, idat(image.body, level), iend)).map((d) => `compressed at level ${level}, ${d}`));
  }
  const edited = (body, at) => {
    const copy = Buffer.from(body);
    copy[at] ^= 1;
    return copy;
  };
  const brokenPngs = {
    'one colour of one pixel changed by 1': [pngOf(ihdr, idat(edited(image.body, 1)), iend), 'IDAT chunk holds other data'],
    'another height': [pngOf(chunk('IHDR', edited(header.body, 7)), idat(image.body), iend), 'IHDR chunk holds other data'],
    'a text chunk': [pngOf(ihdr, chunk('tEXt', Buffer.from('a')), idat(image.body), iend), 'its chunks are'],
    'no end chunk': [pngOf(ihdr, idat(image.body)), 'its chunks are'],
    'a wrong checksum': [edited(png, png.length - 1), 'wrong checksum'],
    'a byte after the end chunk': [Buffer.concat([png, Buffer.alloc(1)]), 'cut short'],
    'a byte after the image data': [pngOf(ihdr, chunk('IDAT', Buffer.concat([deflateSync(image.body), Buffer.alloc(1)])), iend),
      'bytes after the image data'],
    'no PNG signature': [edited(png, 0), 'not a PNG file'],
  };
  for (const [what, [broken, expect]] of Object.entries(brokenPngs)) {
    mustFail(file, `a thumbnail with ${what}`, pngDifferences(png, broken), expect);
  }
}

// A rebuild keeps a committed coordinate within the tolerance and writes every other change.
{
  const [file, item] = itemOf('moving');
  const kept = (edit) => {
    const fresh = structuredClone(item);
    edit(fresh);
    return { fresh: JSON.stringify(fresh), out: JSON.stringify(keepDigits(fresh, item)) };
  };
  const { fresh, out } = kept((doc) => { doc.geometry.coordinates[0][0][0] += TOLERANCE / 10; });
  if (fresh === JSON.stringify(item) || out !== JSON.stringify(item)) report(file, ['a rebuild rewrites a coordinate within the tolerance']);
  const changes = {
    'a coordinate past the tolerance': (doc) => { doc.geometry.coordinates[0][0][0] += TOLERANCE * 2; },
    'a bbox past the tolerance': (doc) => { doc.bbox[0] += TOLERANCE * 2; },
    'one more position': (doc) => { doc.geometry.coordinates[0].push(doc.geometry.coordinates[0][0]); },
    'a small change outside the geometry': (doc) => { doc.properties['anon:size'] += TOLERANCE / 10; },
    'a new member': (doc) => { doc.properties.added = 1; },
    'a removed member': (doc) => { delete doc.properties['anon:size']; },
    'another key order': (doc) => {
      const { id, ...rest } = doc;
      for (const key of Object.keys(doc)) delete doc[key];
      Object.assign(doc, rest, { id });
    },
  };
  for (const [what, edit] of Object.entries(changes)) {
    const change = kept(edit);
    mustFail(file, `a rebuild that drops ${what}`, change.out === change.fresh && change.out !== JSON.stringify(item) ? ['kept'] : []);
  }
  // A rebuild replaces a file it cannot read.
  const folder = mkdtempSync(join(tmpdir(), 'opensensor-'));
  try {
    const body = `${JSON.stringify(item, null, 2)}\n`;
    for (const [name, text] of [['item.json', `<<<<<<< HEAD\n${body}`], ['thumbnail.png', 'not a picture']]) {
      const path = join(folder, name);
      const fresh = name.endsWith('.png') ? [...built].find(([n]) => n.endsWith('.png'))[1] : body;
      writeFileSync(path, text);
      if (settled(path, fresh) !== fresh) report(file, [`a rebuild does not replace a broken ${name}`]);
    }
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

// Each upload target gives a Collection that passes, with its glob and Storage extension scheme.
const things = thingsOf();
const osu = things.find((t) => t.dir === 'thing=3f2b9c1e-6a7d-4e58-9b1c-2d4f6a8e0c13');
const osuFile = `examples/${osu.dir}/collection.json`;
const targets = {
  'Amazon S3': [{ kind: 's3', flavor: 'aws', bucket: 'my-sensors', region: 'eu-west-1' }, 's3://my-sensors/', 'aws-s3'],
  'Cloudflare R2': [{ kind: 's3', flavor: 'generic', bucket: 'sensors', endpoint: 'https://0123456789abcdef.r2.cloudflarestorage.com',
    region: 'auto' }, 's3://sensors/', 'custom-s3'],
  'MinIO on the LAN': [{ kind: 's3', flavor: 'generic', bucket: 'sensors', endpoint: 'http://minio.local:9000', prefix: 'aq/home' },
    's3://sensors/aq/home/', 'custom-s3'],
  'virtual host style store': [{ kind: 's3', flavor: 'generic', bucket: 'sensors', endpoint: 'https://{bucket}.objects.example.org' },
    's3://sensors/', 'custom-s3'],
  'Google Cloud Storage': [{ kind: 's3', flavor: 'gcs', bucket: 'my-sensors' }, 'gs://my-sensors/', undefined],
  'Source Cooperative': [{ kind: 'sourcecoop', account: 'my-org', product: 'air' }, 's3://my-org/air/', 'custom-s3'],
  'Azure Blob Storage': [{ kind: 'azure_sas', account: 'mysensors', container: 'opensensor' }, 'az://opensensor/', 'ms-azure'],
};
for (const [what, [target, prefix, type]] of Object.entries(targets)) {
  const doc = rebuildThing({ ...osu, owner: { ...osu.owner, target } });
  if (!doc) {
    report(osuFile, [`a ${what} target gives no Collection`]);
    continue;
  }
  const errors = [...schemaErrors(profile, doc), ...shared.portolanErrors(doc)];
  if (!doc['partition:glob'].startsWith(`${prefix}thing=${doc.id}/`)) errors.push(`glob ${doc['partition:glob']} does not start ${prefix}`);
  if (Object.values(doc['storage:schemes'] ?? {})[0]?.type !== type) errors.push(`storage scheme is not ${type}`);
  if (!accessOf(doc)) errors.push('accessOf cannot read the glob and scheme');
  else {
    errors.push(...markdownErrors('collectionReadme', renderCollectionReadme(doc), doc));
    errors.push(...markdownErrors('collectionAgents', renderCollectionAgents(doc), doc));
  }
  // DuckDB puts the bucket in front of a vhost endpoint itself, so the endpoint never holds the bucket.
  const secret = accessOf(doc) ? duckdbSecret(accessOf(doc)).join('') : '';
  if (/ENDPOINT '[^']*\{bucket\}|ENDPOINT 'sensors\./.test(secret)) errors.push(`the DuckDB secret names the bucket in ENDPOINT, ${secret}`);
  if (what === 'virtual host style store' && !secret.includes("ENDPOINT 'objects.example.org', URL_STYLE 'vhost'")) {
    errors.push(`the DuckDB secret is not vhost style at objects.example.org, ${secret}`);
  }
  report(osuFile, errors.map((e) => `a ${what} target, ${e}`));
}
{
  // The Storage extension listed with no storage:schemes, on a target that needs none.
  const doc = rebuildThing({ ...osu, owner: { ...osu.owner, target: targets['Google Cloud Storage'][0] } });
  doc.stac_extensions.splice(doc.stac_extensions.indexOf(shared.PORTOLAN), 0, 'https://stac-extensions.github.io/storage/v2.0.0/schema.json');
  mustFail(osuFile, 'a gs Collection that lists the Storage extension with no storage:schemes', shared.portolanErrors(doc),
    'Storage extension');
}
// The golden upload targets, which the firmware and the app load too. An accepted one gives exactly its glob, its scheme
// and its https folder. A refused one gives no Collection.
const goldenTargets = read('fixtures/upload-targets.json');
const documentsOf = (target, thing = osu) => {
  const doc = rebuildThing({ ...thing, owner: { ...thing.owner, target } });
  return doc && [JSON.stringify(doc), renderCollectionReadme(doc), renderCollectionAgents(doc)];
};
for (const { name, target, partition_glob: glob, storage_schemes: schemes, https } of goldenTargets.accepted) {
  const doc = rebuildThing({ ...osu, owner: { ...osu.owner, target } });
  const got = targetOf(target, goldenTargets.thing);
  const errors = got.error ? [got.error] : differences({ glob, schemes }, got);
  if (!doc) {
    errors.push('it gives no Collection');
  } else {
    errors.push(...schemaErrors(profile, doc), ...shared.portolanErrors(doc));
    if (accessOf(doc)?.https !== https) errors.push(`the https folder is ${accessOf(doc)?.https}, not ${https}`);
    // Readers never see where the board uploads to, unless they read there too.
    const upload = target.public_endpoint && target.public_endpoint !== target.endpoint && target.endpoint.replace(/^https?:\/\/(\{bucket\}\.)?/, '');
    if (upload && documentsOf(target).some((text) => text.includes(upload))) errors.push(`a document names the upload endpoint ${upload}`);
  }
  report('fixtures/upload-targets.json', errors.map((e) => `${name}, ${e}`));
}
// A gateway in front of Source Cooperative gives the same bytes as a sourcecoop target for the same place, for each Thing.
const gateways = goldenTargets.accepted.filter(({ target }) => target.public_endpoint === 'https://data.source.coop');
if (gateways.length < 3) report('fixtures/upload-targets.json', [`${gateways.length} gateways in front of Source Cooperative, not 3 or more`]);
for (const { name, target } of gateways) {
  const [product, ...rest] = target.prefix.split('/');
  const direct = { kind: 'sourcecoop', account: target.bucket, product, ...(rest.length > 0 ? { prefix: rest.join('/') } : {}) };
  for (const thing of things) {
    const [ours, theirs] = [target, direct].map((t) => documentsOf(t, thing));
    if (!ours || JSON.stringify(ours) !== JSON.stringify(theirs)) {
      report('fixtures/upload-targets.json', [`${name}, the documents of ${thing.dir} are not those of a sourcecoop target`]);
    }
  }
}
for (const { name, target } of goldenTargets.refused) {
  mustFail('fixtures/upload-targets.json', `an upload target with ${name}`, [targetOf(target, goldenTargets.thing).error ?? ''],
    name.startsWith('a region') ? 'region' : 'endpoint');
}
// A region that is no text never reaches a board, so it is not in the golden file. An empty one is no region.
for (const region of [null, 1, ['us-east-1']]) {
  for (const what of ['Cloudflare R2', 'Amazon S3']) {
    mustFail('scripts/canonical.mjs', `a ${what} target with the region ${JSON.stringify(region)}`,
      [targetOf({ ...targets[what][0], region }, goldenTargets.thing).error ?? ''], 'region');
  }
}
{
  const scheme = targetOf({ ...targets['Cloudflare R2'][0], region: '' }, goldenTargets.thing).schemes?.upload;
  if (!scheme || 'region' in scheme) report('scripts/canonical.mjs', ['a generic target with an empty region does not give a scheme with no region']);
}

const brokenOwners = {
  'an ftp target': (o) => { o.target = { kind: 'ftp', bucket: 'sensors' }; },
  'a generic endpoint with a path': (o) => { o.target = { kind: 's3', flavor: 'generic', bucket: 'b1', endpoint: 'https://s3.example.com/x' }; },
  'an aws target with no region': (o) => { o.target = { kind: 's3', flavor: 'aws', bucket: 'my-sensors' }; },
  'an azure account in capitals': (o) => { o.target = { kind: 'azure_sas', account: 'MySensors', container: 'opensensor' }; },
  'a prefix with a double slash': (o) => { o.target = { ...o.target, prefix: 'a//b' }; },
  'a mirror with no source_url': (o) => { delete o.source_url; },
  'a mirror with an http source_url': (o) => { o.source_url = 'http://opensensor.space'; },
  'a Source Cooperative account with capitals and an underscore': (o) => {
    o.target = { kind: 'sourcecoop', account: 'My_Org', product: 'air' };
  },
  'a Source Cooperative account of two characters': (o) => { o.target = { kind: 'sourcecoop', account: 'ab', product: 'air' }; },
};
for (const [what, mutate] of Object.entries(brokenOwners)) {
  const owner = structuredClone(osu.owner);
  mutate(owner);
  mustFail(`fixtures/${osu.dir}/owner.json`, `an owner config with ${what}`, rebuildThing({ ...osu, owner }) ? [] : ['no Collection']);
}

// Broken Portolan Collections. Each Collection gets the cases that apply to its target and providers.
const drop = (doc, rel, type) => { doc.links = doc.links.filter((l) => !(l.rel === rel && (!type || l.type === type))); };
const hostOf = (doc) => doc.providers.find((p) => p.roles.includes('host'));
const brokenPortolan = {
  'no Portolan schema URI': (doc) => { doc.stac_extensions = doc.stac_extensions.filter((e) => e !== shared.PORTOLAN); },
  'an empty title': (doc) => { doc.title = ''; },
  'a blank description': (doc) => { doc.description = '   '; },
  'license proprietary': (doc) => { doc.license = 'proprietary'; },
  'no updated': (doc) => { delete doc.updated; },
  'an updated before the extent start': (doc) => { doc.updated = '2020-01-01T00:00:00Z'; },
  'no README link': (doc) => drop(doc, 'describedby', 'text/markdown'),
  'a README link of type text/plain': (doc) => { doc.links.find((l) => l.href === './README.md').type = 'text/plain'; },
  'no agents link': (doc) => drop(doc, 'agents'),
  'no thumbnail': (doc) => { delete doc.assets; },
  'an SVG thumbnail': (doc) => { doc.assets.thumbnail.type = 'image/svg+xml'; },
  'a thumbnail that is not there': (doc) => { doc.assets.thumbnail.href = './preview.png'; },
  'no year child link': (doc) => drop(doc, 'child'),
  'a year child link with no title': (doc) => { delete doc.links.find((l) => l.rel === 'child').title; },
  'a second host': (doc) => { doc.providers.push({ name: 'Another host', roles: ['host'], url: 'https://example.net' }); },
  'a host with no url or email': (doc) => { delete hostOf(doc).url; delete hostOf(doc).email; },
  'a host with a null email and no url': (doc) => { delete hostOf(doc).url; hostOf(doc).email = null; },
  'a host with an empty url': (doc) => { delete hostOf(doc).email; hostOf(doc).url = ''; },
  'a license that is no SPDX identifier': (doc) => { doc.license = 'definitely-not-an-SPDX-license'; },
  'a title with a line break': (doc) => { doc.title = `${doc.title}\n## Injected`; },
  'a description with a control character': (doc) => { doc.description = `${doc.description}\u0007`; },
  'the storage entry naming the glob bucket in the wrong member': (doc) => {
    const entry = Object.values(doc['storage:schemes'])[0];
    if (entry.bucket) {
      entry.container = entry.bucket;
      delete entry.bucket;
    } else {
      entry.bucket = entry.container;
      delete entry.container;
    }
  },
  'an https glob': (doc) => { doc['partition:glob'] = doc['partition:glob'].replace(/^[a-z0-9]+:\/\//, 'https://'); },
  'a relative glob': (doc) => { doc['partition:glob'] = doc['partition:glob'].replace(/^[a-z0-9]+:\/\/[^/]+\//, './'); },
  'storage:schemes with no Storage extension': (doc) => {
    doc.stac_extensions = doc.stac_extensions.filter((e) => !e.includes('/storage/'));
  },
  'no storage:schemes': (doc) => {
    delete doc['storage:schemes'];
    doc.stac_extensions = doc.stac_extensions.filter((e) => !e.includes('/storage/'));
  },
  'a storage scheme for another bucket': (doc) => {
    const entry = Object.values(doc['storage:schemes'])[0];
    if (entry.bucket) entry.bucket = 'another-bucket';
    else entry.container = 'another-container';
  },
};
// The platform rule of a custom-s3 scheme. It is about the form only, so a store of another writer may have any host.
const platforms = ['http://minio.local:9000', 'http://minio_1:9000', 'http://10.0.0.5', 'http://[2001:db8::1]:9000', 'https://S3.Example.com',
  'https://réad.example.org', 'https://{bucket}.objects.example.org', 'https://{bucket}.{region}.example.com', 'https://s3.{region}.example.com',
  'https://данные.example.org'];
const brokenPlatforms = ['https://user@s3.example.com', 'https://user:pass@s3.example.com', 'https://s3.example.com?x=1',
  'https://s3.example.com#x', 'https://s3.example.com/', 'https://s3.example.com/bucket', 'https://s3.example.com\\bucket',
  'https://s3.example .com', 'https://s3.example.com:', 'https://s3.example.com:port', 'https://s3.example.com:123456', 'https://:9000',
  'https://', 's3://bucket', 's3.example.com', 'https://s3.{}.example.com', 'https://s3.{region.example.com',
  ...["'", '"', '`', '<', '>', '|', ';', '$', '(', ')', '%', '&', ',', '\n', '\u0000', '\u0007', '\u007f', '\u0085', '\u00a0', '\u2028']
    .map((sign) => `https://s3${sign}a.example.com`)];
for (const platform of platforms) {
  const doc = rebuildThing({ ...osu, owner: { ...osu.owner, target: targets['MinIO on the LAN'][0] } });
  doc['storage:schemes'].upload.platform = platform;
  report(osuFile, [...schemaErrors(profile, doc), ...shared.portolanErrors(doc)].map((e) => `the custom-s3 platform ${platform}, ${e}`));
}
// The region rule holds for every scheme of a Collection, whoever wrote it.
for (const [what, region, ok] of [['of 32 bytes', 'a'.repeat(32), true], ['auto', 'auto', true], ['of 33 bytes', 'a'.repeat(33)], ['that is empty', ''],
  ['in capitals', 'RegionOne'], ['with a quote', "us-east-1'"], ['with a line break at the end', 'us-east-1\n'], ['that is a number', 1]]) {
  for (const name of ['Cloudflare R2', 'Amazon S3', 'Source Cooperative']) {
    const doc = rebuildThing({ ...osu, owner: { ...osu.owner, target: targets[name][0] } });
    doc['storage:schemes'].upload.region = region;
    const errors = [...schemaErrors(profile, doc), ...shared.portolanErrors(doc)];
    if (ok) report(osuFile, errors.map((e) => `a ${name} scheme with a region ${what}, ${e}`));
    else mustFail(osuFile, `a ${name} scheme with a region ${what}`, errors, 'region');
  }
}
for (const [what, change] of Object.entries({
  'Walkthru.Earth as the host of files at source.coop': { name: 'Walkthru.Earth', url: 'https://walkthru.earth' },
  'the page of another product as the host url': { url: 'https://source.coop/walkthru-earth/indices' },
})) {
  const doc = structuredClone(docs.get(osuFile));
  Object.assign(hostOf(doc), change);
  mustFail(osuFile, `a Collection with ${what}`, hostErrors(doc));
}
for (const [file, collection] of collections.values()) {
  const mirror = !collection.providers.some((p) => p.roles.includes('producer') && p.roles.includes('host'));
  const cases = {
    ...brokenPortolan,
    ...(collection.providers.length > 1 ? { 'the host not last': (doc) => { doc.providers.reverse(); } } : {}),
    ...(mirror ? { 'a mirror with no via link': (doc) => drop(doc, 'via') }
      : { 'a via link on an official Collection': (doc) => {
        doc.links.push({ rel: 'via', href: 'https://example.com', type: 'text/html', title: 'Source' });
      } }),
    ...(collection['partition:glob'].startsWith('az://')
      ? { 'an Azure glob with an aws-s3 scheme': (doc) => { Object.values(doc['storage:schemes'])[0].type = 'aws-s3'; } }
      : { 'a custom-s3 platform with a path': (doc) => {
        Object.assign(Object.values(doc['storage:schemes'])[0], { type: 'custom-s3', platform: 'https://s3.example.com/bucket' });
      } }),
    ...Object.fromEntries(brokenPlatforms.map((platform) => [`the custom-s3 platform ${JSON.stringify(platform)}`, (doc) => {
      doc['storage:schemes'].other = { type: 'custom-s3', platform, bucket: 'another-bucket' };
    }])),
  };
  for (const [what, mutate] of Object.entries(cases)) {
    const doc = structuredClone(collection);
    mutate(doc);
    mustFail(file, `a Portolan Collection with ${what}`, checkCollection(file, doc));
  }
}

// Broken File Items, Catalogs and Markdown files.
{
  const [file, item, fixture] = itemOf('fixed');
  // The month Catalog is the one parent. profile.json refuses the Collection as the parent, alone or beside it.
  const parent = structuredClone(item);
  parent.links.find((l) => l.rel === 'parent').href = '../../../collection.json';
  const twice = structuredClone(item);
  twice.links.push({ rel: 'parent', href: '../../../collection.json', type: 'application/json' });
  for (const [what, doc] of [['the Collection as its parent', parent], ['a second parent', twice]]) {
    mustFail(file, `an Item with ${what}`, shared.itemLinkErrors(doc), 'parent link');
    mustFail(file, `an Item with ${what}, by profile.json`, schemaErrors(profile, doc));
  }
  const untitled = structuredClone(item);
  delete untitled.assets.data.title;
  mustFail(file, 'an Item whose data asset has no title', shared.itemErrors(file, untitled));
  const undescribed = structuredClone(item);
  delete undescribed.assets.data.description;
  mustFail(file, 'an Item whose data asset has no description', schemaErrors(profile, undescribed));
}
const brokenCatalogs = {
  'no Portolan schema URI': (doc) => { delete doc.stac_extensions; },
  'no title': (doc) => { delete doc.title; },
  'no agents link': (doc) => drop(doc, 'agents'),
  'a README link of type text/plain': (doc) => { doc.links.find((l) => l.href === './README.md').type = 'text/plain'; },
  'a child or item link with no title': (doc) => {
    delete doc.links.find((l) => l.rel === 'child' || l.rel === 'item').title;
  },
};
for (const [file, doc] of [[catalogFile, catalog], ...timeCatalogs]) {
  for (const [what, mutate] of Object.entries(brokenCatalogs)) {
    const broken = structuredClone(doc);
    mutate(broken);
    mustFail(file, `a Catalog with ${what}`, [...checkLinks(file, broken), ...shared.catalogErrors(broken)]);
  }
}
{
  const [file, doc] = timeCatalogs.find(([, d]) => d.links.some((l) => l.rel === 'item'));
  const json = structuredClone(doc);
  json.links.find((l) => l.rel === 'item').type = 'application/json';
  mustFail(file, 'a month Catalog with an application/json item link', shared.catalogErrors(json), 'item link');
  const up = structuredClone(doc);
  up.links.find((l) => l.rel === 'parent').href = '../../collection.json';
  mustFail(file, 'a month Catalog whose parent is the Collection', shared.catalogErrors(up), 'parent link');
  // A month Catalog that misses a File Item on disk, or links one that is not there.
  const fewer = structuredClone(doc);
  fewer.links.splice(fewer.links.findIndex((l) => l.rel === 'item'), 1);
  mustFail(file, 'a month Catalog with a File Item left out', monthInventoryErrors(file, fewer), 'is not an item link');
  const extra = structuredClone(doc);
  extra.links.push({ ...doc.links.find((l) => l.rel === 'item'), href: './day=31/data_0000_missing.json' });
  mustFail(file, 'a month Catalog with an item link to no File Item', monthInventoryErrors(file, extra), 'no File Item on disk');
}
{
  const [file, collection] = collections.get('3f2b9c1e-6a7d-4e58-9b1c-2d4f6a8e0c13');
  const readme = renderCollectionReadme(collection);
  const agents = renderCollectionAgents(collection);
  const brokenMarkdown = [
    ['collectionReadme', 'a README with no Provenance section', readme.replace('## Provenance', '## Source'), 'Provenance'],
    ['collectionReadme', 'a README with no License section', readme.replace('## License', '## Terms'), 'License'],
    ['collectionReadme', 'a README that leaves out a column', readme.replace('`sensor_status`', '`sensor`'), 'sensor_status'],
    ['collectionReadme', 'a README with the title of another Thing', readme.replace(/^# .*/, '# Cairo bike sensor'), 'title'],
    ['collectionReadme', 'a README with sections out of order',
      readme.replace('## Data', '## Swap').replace('## Columns', '## Data').replace('## Swap', '## Columns'), 'section'],
    ['collectionAgents', 'an AGENTS.md with no glob', agents.replaceAll(collection['partition:glob'], 's3://x/*.parquet'), 'glob'],
    ['collectionAgents', 'an AGENTS.md with no Queries section', agents.replace('## Queries', '## Examples'), 'Queries'],
    ['collectionAgents', 'an AGENTS.md that does not explain hive_types',
      agents.replaceAll('hive_types', 'types'), 'hive_types'],
    ['catalogReadme', 'a root README with no Contents section',
      readFileSync('examples/README.md', 'utf8').replace('## Contents', '## Things'), 'Contents'],
  ];
  for (const [kind, what, text, expect] of brokenMarkdown) {
    mustFail(file, what, markdownErrors(kind, text, kind.startsWith('catalog') ? catalog : collection), expect);
  }
}

// Owner text lands escaped, so a title or a provider name never turns into HTML, a link or a table cell.
{
  const [file, collection] = collections.get('7c1e4b9a-3d52-4f86-a0b7-e9d2c5f81a46');
  const hostile = 'Lab <b>x</b> | [y](z)';
  const escaped = 'Lab \\<b\\>x\\</b\\> \\| \\[y\\](z)';
  const doc = structuredClone(collection);
  doc.title = hostile;
  doc.providers.at(-1).name = hostile;
  const rawOwnerText = (text) => (text.includes(hostile) || /(^|[^\\])<b>/.test(text) ? [`owner text ${hostile} is not escaped`] : []);
  const rendered = [['collectionReadme', renderCollectionReadme(doc)], ['collectionAgents', renderCollectionAgents(doc)]];
  for (const [kind, text] of rendered) {
    const errors = [...rawOwnerText(text), ...markdownErrors(kind, text, doc)];
    if (!text.startsWith(`# ${escaped}`)) errors.push(`the first line is not # ${escaped}`);
    report(file, errors.map((e) => `a ${kind} with the title ${hostile}, ${e}`));
    mustFail(file, `a ${kind} with raw owner text`, rawOwnerText(text.replaceAll(escaped, hostile)), 'not escaped');
  }
}

// The renderers quote each value of the DuckDB text themselves, also one the schema refuses. A control character gives no file.
{
  const [file, collection] = collections.get('3f2b9c1e-6a7d-4e58-9b1c-2d4f6a8e0c13');
  const withTarget = (name) => rebuildThing({ ...osu, owner: { ...osu.owner, target: targets[name][0] } });
  const rename = (doc, from, to) => {
    const data = doc.item_assets.data;
    for (const c of data['table:columns']) {
      if (c.name === from) c.name = to;
      if (c['opensensor:valid_when']?.column === from) c['opensensor:valid_when'].column = to;
    }
    if (doc['opensensor:primary'] === from) doc['opensensor:primary'] = to;
    if (data['table:primary_datetime'] === from) data['table:primary_datetime'] = to;
  };
  const time = collection.item_assets.data['table:primary_datetime'];
  const primary = collection['opensensor:primary'];
  // Each case sets one value to a text and names what the README.md and the AGENTS.md then hold.
  const values = {
    'custom-s3 platform': ['MinIO on the LAN', (doc, v) => { doc['storage:schemes'].upload.platform = `http://${v}`; },
      "ENDPOINT 'a''b\"c'", "ENDPOINT 'a''b\"c'"],
    'custom-s3 region': ['Cloudflare R2', (doc, v) => { doc['storage:schemes'].upload.region = v; }, "REGION 'a''b\"c'", "REGION 'a''b\"c'"],
    'aws-s3 region': ['Amazon S3', (doc, v) => { doc['storage:schemes'].upload.region = v; }, "REGION 'a''b\"c'", "REGION 'a''b\"c'"],
    'ms-azure account': ['Azure Blob Storage', (doc, v) => { doc['storage:schemes'].upload.account = v; },
      "ACCOUNT_NAME 'a''b\"c'", "ACCOUNT_NAME 'a''b\"c'"],
    'glob bucket': ['MinIO on the LAN', (doc, v) => {
      doc['storage:schemes'].upload.bucket = v;
      doc['partition:glob'] = doc['partition:glob'].replace('sensors', () => v);
    }, "  's3://a''b\"c/aq/", "  's3://a''b\"c/aq/"],
    'glob prefix': ['MinIO on the LAN', (doc, v) => { doc['partition:glob'] = doc['partition:glob'].replace('/aq/', () => `/${v}/`); },
      "  's3://sensors/a''b\"c/", "  's3://sensors/a''b\"c/"],
    'time column': ['MinIO on the LAN', (doc, v) => rename(doc, time, v), 'ORDER BY "a\'b""c";', 'date_trunc(\'hour\', "a\'b""c")'],
    'primary column': ['MinIO on the LAN', (doc, v) => rename(doc, primary, v), undefined, 'avg("a\'b""c")'],
    'gate column': ['MinIO on the LAN', (doc, v) => {
      doc.item_assets.data['table:columns'].find((c) => c.name === primary)['opensensor:valid_when'] = { column: v, equals: true };
    }, undefined, 'WHERE "a\'b""c" = true)'],
    'gate value': ['MinIO on the LAN', (doc, v) => {
      doc.item_assets.data['table:columns'].find((c) => c.name === primary)['opensensor:valid_when'] = { column: 'ok', equals: v };
    }, undefined, "WHERE ok = 'a''b\"c')"],
  };
  for (const [what, [name, set, ...wants]] of Object.entries(values)) {
    for (const [at, render] of [renderCollectionReadme, renderCollectionAgents].entries()) {
      if (wants[at] === undefined) continue;
      const doc = withTarget(name);
      set(doc, 'a\'b"c');
      if (!render(doc).includes(wants[at])) report(file, [`${render.name} does not quote the ${what} as ${wants[at]}`]);
      const control = withTarget(name);
      set(control, 'a\nb');
      const errors = [];
      try { render(control); } catch (e) { errors.push(e.message); }
      mustFail(file, `${render.name} with a line break in the ${what}`, errors);
    }
  }
}

// The thumbnail is the union of the Item cells. Twice the Items, or one cell passed twice with no dedupe, gives the same
// bytes as once, and the cell is filled.
{
  const FILL = [0x2f, 0x7d, 0x6d];
  const filledPixels = (png) => {
    const raw = inflateSync(png.subarray(41, 41 + png.readUInt32BE(33)));
    const size = png.readUInt32BE(16);
    let filled = 0;
    for (let row = 0; row < size; row += 1) {
      for (let col = 0; col < size; col += 1) {
        const at = row * (size * 3 + 1) + 1 + col * 3;
        if (raw[at] === FILL[0] && raw[at + 1] === FILL[1] && raw[at + 2] === FILL[2]) filled += 1;
      }
    }
    return filled;
  };
  for (const thing of things) {
    const file = `examples/${thing.dir}/thumbnail.png`;
    const once = renderThumbnail(polygonsOfItems(thing.items));
    const polygon = polygonsOfItems(thing.items)[0];
    const errors = [];
    if (!renderThumbnail(polygonsOfItems([...thing.items, ...thing.items])).equals(once)) {
      errors.push('the Items listed twice do not give the bytes of the Items listed once');
    }
    const single = renderThumbnail([polygon]);
    const twice = renderThumbnail([polygon, polygon]);
    if (filledPixels(single) === 0) errors.push('one cell gives no filled pixel');
    if (filledPixels(twice) !== filledPixels(single)) {
      errors.push(`one cell passed twice fills ${filledPixels(twice)} pixels, once fills ${filledPixels(single)}`);
    }
    report(file, errors);
  }
}

if (failures > 0) {
  process.exit(1);
}
console.log(`Profile OK. ${templates.size} templates, ${collections.size} Collections, ${items.length} Items `
  + `rebuilt from rows, ${footerFiles.length} footers with geo keys, ${built.size} Portolan files rebuilt, `
  + `${Object.keys(targets).length + goldenTargets.accepted.length} upload targets, ${rejected} broken cases rejected`);
