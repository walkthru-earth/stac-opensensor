// Writes examples/ from fixtures/, as a board and a catalog host would write them to object storage.
// The board part is each File Item, the Thing Collection and its README.md and AGENTS.md.
// The host part is the root Catalog, the year and month Catalogs of each Thing, their README.md and AGENTS.md,
// and the Thing thumbnail. fixtures/host.json holds the root Catalog id, title and description.
// The files are committed. Run `node scripts/make-examples.mjs` only to change them, then review the diff.
// A committed coordinate or thumbnail that is the same under scripts/committed.mjs stays, so any platform leaves no diff.
// scripts/check-profile.mjs rebuilds every file the same way and fails on any difference.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { buildCollection, buildItem, earliest, latestFile, microsOf, windowOf } from './canonical.mjs';
import { settled } from './committed.mjs';
import {
  buildRootCatalog, buildThingCatalogs, latestEnd, renderCatalogAgents, renderCatalogReadme, renderCollectionAgents,
  renderCollectionReadme, renderThumbnail, polygonsOfItems,
} from './portolan.mjs';

const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const write = (path, text) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  console.log(path);
};
const json = (doc) => `${JSON.stringify(doc, null, 2)}\n`;

const templates = new Map(readdirSync('templates', { recursive: true })
  .filter((n) => n.endsWith('.json'))
  .map((n) => [sha256(readFileSync(join('templates', n))), read(join('templates', n))]));

// Every File Item and the Thing it belongs to, from the rows of each fixture.
export const thingsOf = () => readdirSync('fixtures').filter((n) => n.startsWith('thing=')).sort().map((dir) => {
  const owner = read(join('fixtures', dir, 'owner.json'));
  const items = readdirSync(join('fixtures', dir)).filter((n) => n.endsWith('.rows.json')).sort().map((name) => {
    const fixture = read(join('fixtures', dir, name));
    const footer = read(fixture.footer);
    const template = templates.get(footer.template.sha256);
    const built = buildItem({ file: fixture.file, rows: fixture.rows, footer, template });
    if (!built.item) throw new Error(`${name} gets no Item, ${built.none}`);
    // built.path is thing=<uuid>/year=.../<file>.json, the Item path under the Thing is the rest.
    return { path: built.path.split('/').slice(1).join('/'), item: built.item, footer, template };
  });
  return { dir, owner, items };
});

// The board's Collection from its ledger, the union of every uploaded Item.
export const collectionOf = ({ owner, items }) => {
  const latest = latestFile(items.map((entry) => ({
    name: entry.item.id,
    window: windowOf(microsOf(entry.item.properties.start_datetime), entry.footer.file.rotation_interval_s).getTime(),
    end: microsOf(entry.item.properties.end_datetime),
    entry,
  }))).entry;
  const boxes = items.map(({ item }) => item.bbox);
  const ledger = {
    start: earliest(items.map(({ item }) => item.properties.start_datetime)),
    end: latestEnd(items),
    bbox: [0, 1].map((k) => Math.min(...boxes.map((b) => b[k]))).concat([2, 3].map((k) => Math.max(...boxes.map((b) => b[k])))),
  };
  return buildCollection({ template: latest.template, footer: latest.footer, owner, ledger });
};

// Every file of examples/ by path, JSON documents as text, Markdown as text and the thumbnail as bytes.
export const exampleFiles = () => {
  const files = new Map();
  const things = thingsOf().map((thing) => ({ ...thing, collection: collectionOf(thing) }));
  for (const { dir, items, collection } of things) {
    if (!collection) throw new Error(`${dir} owner config gives no Collection`);
    for (const { path, item } of items) files.set(`examples/${dir}/${path}`, json(item));
    files.set(`examples/${dir}/collection.json`, json(collection));
    files.set(`examples/${dir}/README.md`, renderCollectionReadme(collection));
    files.set(`examples/${dir}/AGENTS.md`, renderCollectionAgents(collection));
    files.set(`examples/${dir}/thumbnail.png`, renderThumbnail(polygonsOfItems(items)));
    for (const { path, catalog } of buildThingCatalogs(collection, items)) {
      files.set(`examples/${dir}/${path}`, json(catalog));
      files.set(`examples/${dir}/${dirname(path)}/README.md`, renderCatalogReadme(catalog));
      files.set(`examples/${dir}/${dirname(path)}/AGENTS.md`, renderCatalogAgents(catalog));
    }
  }
  const host = read('fixtures/host.json');
  const updated = things.map(({ collection }) => collection.updated).reduce((a, b) => (microsOf(b) > microsOf(a) ? b : a));
  const root = buildRootCatalog({ ...host, updated, things });
  files.set('examples/catalog.json', json(root));
  files.set('examples/README.md', renderCatalogReadme(root));
  files.set('examples/AGENTS.md', renderCatalogAgents(root));
  return files;
};

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  for (const [path, body] of exampleFiles()) write(path, settled(path, body));
}
