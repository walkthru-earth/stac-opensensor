// The Portolan side of the profile. PROFILE.md, Portolan, has the rules.
// 1. accessOf reads where a Thing's files are from its Collection, the glob and the Storage extension scheme.
// 2. The board renders the Collection README.md and AGENTS.md. renderCollectionReadme and renderCollectionAgents are
//    the reference. Other renderers MAY word them differently but MUST keep the sections markdownErrors checks.
// 3. The catalog host writes the root Catalog, one Catalog per year and per month of a Thing, their README.md and
//    AGENTS.md, and the Thing thumbnail. The month Catalog links every File Item of its month.
// Every function here takes documents and returns documents or text, so the board, the phone and a host tool
// can follow it without this repository.
import { deflateSync } from 'node:zlib';
import { EXT, LICENSE_LINK, microsOf } from './canonical.mjs';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October',
  'November', 'December'];
const pad = (n) => String(n).padStart(2, '0');

// The required sections of each Markdown file, as level 2 headings in this order. Other sections MAY follow them.
export const SECTIONS = {
  collectionReadme: ['Data', 'Columns', 'Reading', 'License', 'Provenance'],
  collectionAgents: ['Access', 'Schema', 'Quality', 'Queries', 'Related'],
  catalogReadme: ['Contents', 'License', 'Provenance'],
  catalogAgents: ['Access', 'Layout'],
};

// Where the files of a Collection live. The bucket, the folder of the Thing under it, a public https base of that folder
// and the store name, all from partition:glob and storage:schemes. Returns undefined for a glob it cannot read.
export { duckdbSecret };
export const accessOf = (collection) => {
  const match = /^(s3|gs|az):\/\/([^/]+)\/(.+)\/year=\*\/month=\*\/day=\*\/\*\.parquet$/.exec(collection['partition:glob'] ?? '');
  if (!match) return undefined;
  const [, scheme, bucket, folder] = match;
  const entry = Object.values(collection['storage:schemes'] ?? {}).find((s) => (scheme === 'az' ? s.container : s.bucket) === bucket);
  if (scheme === 'gs') {
    return { scheme, bucket, folder, store: 'Google Cloud Storage', https: `https://storage.googleapis.com/${bucket}/${folder}/` };
  }
  if (scheme === 'az' && entry?.type === 'ms-azure' && entry.account) {
    return { scheme, bucket, folder, store: 'Azure Blob Storage', entry,
      https: `https://${entry.account}.blob.core.windows.net/${bucket}/${folder}/` };
  }
  if (scheme === 's3' && entry?.type === 'aws-s3' && entry.region) {
    return { scheme, bucket, folder, store: 'Amazon S3', entry,
      https: `https://${bucket}.s3.${entry.region}.amazonaws.com/${folder}/` };
  }
  if (scheme === 's3' && entry?.type === 'custom-s3' && /^https?:\/\//.test(entry.platform ?? '')) {
    const endpoint = entry.platform.replace('{bucket}', bucket);
    const base = entry.platform.includes('{bucket}') ? endpoint : `${endpoint}/${bucket}`;
    return { scheme, bucket, folder, store: entry.title ?? 'S3 compatible object storage', entry, endpoint,
      https: `${base}/${folder}/` };
  }
  return undefined;
};

// A value and a column name in the DuckDB text. Each is quoted by the SQL rules here, whatever a schema checked before.
// A control character, such as a line break, has no place in the text, so the document is not written.
const sqlSafe = (value) => {
  const text = String(value);
  if (/\p{Cc}/u.test(text)) throw new Error(`a control character in ${JSON.stringify(text)}, a value of the DuckDB text`);
  return text;
};
const sqlText = (value) => `'${sqlSafe(value).replaceAll("'", "''")}'`;
const sqlName = (name) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) ? name : `"${sqlSafe(name).replaceAll('"', '""')}"`);

// The DuckDB settings a reader needs for the store, before the read_parquet call. Anonymous, public read.
const duckdbSecret = (access) => {
  if (access.scheme === 'az') {
    return [`CREATE SECRET (TYPE azure, ACCOUNT_NAME ${sqlText(access.entry.account)});`];
  }
  if (access.scheme === 'gs') return [];
  if (access.entry?.type === 'custom-s3') {
    // DuckDB puts the bucket in front of the endpoint itself in vhost style, so the endpoint drops {bucket}.
    const vhost = access.entry.platform.includes('{bucket}');
    const host = access.entry.platform.replace(/^https?:\/\//, '').replace('{bucket}.', '');
    return [`CREATE SECRET (TYPE s3, ENDPOINT ${sqlText(host)}, URL_STYLE '${vhost ? 'vhost' : 'path'}'`
      + `${access.entry.region ? `, REGION ${sqlText(access.entry.region)}` : ''}${access.endpoint.startsWith('http://') ? ', USE_SSL false' : ''});`];
  }
  return [`CREATE SECRET (TYPE s3, REGION ${sqlText(access.entry.region)});`];
};

// The GDAL path of one file and the config options for anonymous read. GDAL takes no glob, so it opens one file.
const gdalOf = (access) => {
  const file = `${access.bucket}/${access.folder}/year=YYYY/month=MM/day=DD/<file>.parquet`;
  if (access.scheme === 'gs') return [`/vsigs/${file}`, '`GS_NO_SIGN_REQUEST=YES`'];
  if (access.scheme === 'az') {
    return [`/vsiaz/${file}`, `\`AZURE_STORAGE_ACCOUNT=${access.entry.account}\` and \`AZURE_NO_SIGN_REQUEST=YES\``];
  }
  if (access.entry.type === 'aws-s3') return [`/vsis3/${file}`, `\`AWS_REGION=${access.entry.region}\` and \`AWS_NO_SIGN_REQUEST=YES\``];
  const vhost = access.entry.platform.includes('{bucket}');
  const host = access.entry.platform.replace(/^https?:\/\//, '').replace('{bucket}.', '');
  const options = [`AWS_S3_ENDPOINT=${host}`, `AWS_VIRTUAL_HOSTING=${vhost ? 'TRUE' : 'FALSE'}`,
    ...(access.entry.platform.startsWith('http://') ? ['AWS_HTTPS=NO'] : []),
    ...(access.entry.region ? [`AWS_REGION=${access.entry.region}`] : []), 'AWS_NO_SIGN_REQUEST=YES'];
  return [`/vsis3/${file}`, list(options.map((o) => `\`${o}\``))];
};

const readParquet = (glob) => [
  'SELECT * FROM read_parquet(',
  `  ${sqlText(glob)},`,
  '  hive_partitioning = true,',
  "  hive_types = {'year': 'INTEGER', 'month': 'INTEGER', 'day': 'INTEGER'},",
  '  union_by_name = true)',
];

// Wraps prose and list lines at WIDTH characters, never inside a code span or a link, as the Markdown lint asks.
// A continuation line of a list item is indented by two spaces. Headings, tables and code blocks stay as they are.
const WIDTH = 120;
const tokens = (line) => {
  const out = [];
  let [word, code, depth] = ['', false, 0];
  for (const ch of line) {
    if (ch === '`') code = !code;
    if (!code && (ch === '[' || ch === '(')) depth += 1;
    if (!code && (ch === ']' || ch === ')')) depth = Math.max(0, depth - 1);
    if (ch === ' ' && !code && depth === 0) {
      if (word) out.push(word);
      word = '';
    } else {
      word += ch;
    }
  }
  return word ? [...out, word] : out;
};
const wrapLine = (line) => {
  if (line.length <= WIDTH) return [line];
  const indent = line.startsWith('- ') ? '  ' : '';
  const out = [];
  let current = '';
  for (const word of tokens(line)) {
    if (current && current.length + 1 + word.length > WIDTH) {
      out.push(current);
      current = `${indent}${word}`;
    } else {
      current = current ? `${current} ${word}` : word;
    }
  }
  return [...out, current];
};
const markdown = (lines) => {
  let fenced = false;
  return lines.flatMap((line) => {
    if (line.startsWith('```')) fenced = !fenced;
    return fenced || line.startsWith('```') || line.startsWith('|') || line.startsWith('#') ? [line] : wrapLine(line);
  }).join('\n');
};

const linkOf = (collection, rel, type) => collection.links.find((l) => l.rel === rel && (!type || l.type === type));
// Owner text in Markdown. <, >, |, [, ] and \ are escaped, so a title or a name never turns into HTML, a link or a
// broken table row.
export const escapeText = (text) => String(text ?? '').replace(/[<>|[\]\\]/g, (ch) => `\\${ch}`);
const cell = escapeText;
// The quantity a column measures. Its title, else a link to its property URI named by its CF standard name,
// else the last part of a urn property.
const quantity = (column) => {
  const property = column['opensensor:property'] ?? '';
  if (column.title) return cell(column.title);
  if (/^https?:\/\//.test(property)) return `[${column['cf:standard_name'] ?? 'definition'}](${property})`;
  return cell(property.split(':').at(-1));
};
const names = (providers, role) => providers.filter((p) => p.roles?.includes(role)).map((p) => escapeText(p.name));
const list = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

// README.md of a Thing Collection, rendered by the board from its Collection. Plain Markdown with no HTML.
export const renderCollectionReadme = (collection) => {
  const access = accessOf(collection);
  const data = collection.item_assets.data;
  const columns = data['table:columns'];
  const dictionary = linkOf(collection, 'describedby', 'text/plain');
  const template = linkOf(collection, 'describedby', 'application/json');
  const host = collection.providers.at(-1);
  const contact = host.url ? `<${host.url}>` : `<${host.email}>`;
  const [start] = collection.extent.temporal.interval[0];
  return markdown([
    `# ${escapeText(collection.title)}`,
    '',
    escapeText(collection.description),
    '',
    '## Data',
    '',
    `- Thing id \`${collection.id}\`, a ${collection['opensensor:mobility']} Thing with one row every ${collection['opensensor:sample_interval_s']} s.`,
    `- Data from ${start} on, last updated ${collection.updated}.`,
    `- Parquet files with a native GEOMETRY point column, in ${access.store}, at \`${collection['partition:glob']}\`.`,
    `- Over https at <${access.https}>. Each file has a STAC Item beside it with the same name and \`.json\`.`,
    '- Folders are `year=YYYY/month=MM/day=DD/`, the UTC date of the file window, zero padded.',
    `- The time column is \`${data['table:primary_datetime']}\` and the geometry column is \`${data['table:primary_geometry'] ?? 'geometry'}\`.`,
    '',
    '## Columns',
    '',
    '| Column | Type | Unit | Role | Quantity |',
    '| --- | --- | --- | --- | --- |',
    ...columns.map((c) => `| \`${c.name}\` | ${c.type} | ${c.unit === undefined ? '' : `\`${c.unit}\``} | ${c.roles?.[0] ?? ''} | ${quantity(c)} |`),
    '',
    '## Reading',
    '',
    '```sql',
    ...duckdbSecret(access),
    ...readParquet(collection['partition:glob']),
    `ORDER BY ${sqlName(data['table:primary_datetime'])};`,
    '```',
    '',
    'Read the year, month and day keys as integers and union the files by column name,',
    'because files from older firmware can have other columns.',
    '',
    '## License',
    '',
    `License ${collection.license}, <${LICENSE_LINK.href}>.`,
    `Credit ${list(names(collection.providers, 'licensor'))} when you use the data.`,
    '',
    '## Provenance',
    '',
    `- Producer ${list(names(collection.providers, 'producer'))}. Host ${escapeText(host.name)}, ${contact}.`,
    `- Measured by the board the [board template](${template.href}) describes.`,
    `- Columns from the [firmware column dictionary](${dictionary.href}).`,
    '- The board wrote this README, the [Collection](./collection.json) and every File Item.',
    '- Locations are H3 resolution 8 cells, never the device position.',
    '',
  ]);
};

// AGENTS.md of a Thing Collection, rendered by the board. It tells an AI agent how to read the files well.
export const renderCollectionAgents = (collection) => {
  const access = accessOf(collection);
  const data = collection.item_assets.data;
  const columns = data['table:columns'];
  const measured = columns.filter((c) => c.roles?.[0] === 'physicalMeasurement').map((c) => `\`${c.name}\``);
  const primary = collection['opensensor:primary'];
  // The hourly mean counts a primary value only when it passes its gate, as the Quality section says.
  const gate = columns.find((c) => c.name === primary)?.['opensensor:valid_when'];
  const literal = (v) => (typeof v === 'number' || typeof v === 'boolean' ? String(v) : sqlText(v));
  const condition = gate && (gate.finite ? `isfinite(${sqlName(gate.column)})` : `${sqlName(gate.column)} = ${literal(gate.equals)}`);
  const filter = condition ? ` FILTER (WHERE ${condition})` : '';
  const time = data['table:primary_datetime'];
  return markdown([
    `# ${escapeText(collection.title)}, guide for AI agents`,
    '',
    `This folder is one OpenSensor Thing, \`${collection.id}\`. Its metadata is in [collection.json](./collection.json).`,
    '',
    '## Access',
    '',
    `- List and read the Parquet files with the glob \`${collection['partition:glob']}\`, anonymous read.`,
    `- The store is ${access.store}${access.entry ? `, described by \`storage:schemes\` in collection.json` : ''}.`,
    `- One file over https is \`${access.https}year=YYYY/month=MM/day=DD/<file>.parquet\`.`,
    '- `<file>` is `data_HHMM`, the UTC start of its 15 minute window. More files of the window are `data_HHMM_02`, `data_HHMM_03` and so on.',
    '- Without a listing, ask for each `.parquet` in turn and stop after two in a row are missing. This is a quick look.',
    '  Numbers can be skipped, so it can miss a file. Only a listing finds every file.',
    '- `updated` in collection.json counts only files with an Item, and a file can arrive weeks late. List the day folders again.',
    '- Set `hive_types` so the zero padded keys read as integers, and `union_by_name = true`.',
    `- GDAL opens one file at a time as \`${gdalOf(access)[0]}\` with ${gdalOf(access)[1]}.`,
    '- A file with a location has a STAC Item beside it, `<file>.json`, with row count, time range and column statistics.',
    '',
    '## Schema',
    '',
    `- \`${time}\` is the sample time in UTC microseconds, \`TIMESTAMP(MICROS, UTC)\`.`,
    `- \`${data['table:primary_geometry'] ?? 'geometry'}\` is the centre of the H3 resolution 8 cell, never the device position.`,
    `- Measurement columns are ${list(measured)}.`,
    ...(primary ? [`- The main metric is \`${primary}\`.`] : []),
    '- Units are UCUM codes in `unit` of each column in collection.json. `opensensor:property` names the quantity.',
    '- A null value means no valid reading. A missing reading is never written as zero.',
    '',
    '## Quality',
    '',
    '- A value counts only when it is not null and passes the `opensensor:valid_when` gate of its column.',
    '- `opensensor:settle_s` is the warm-up after power on. It removes no row, so skip those seconds yourself when needed.',
    '- `opensensor:plausible_range` flags suspect values. It does not mark them missing.',
    '- `opensensor:aggregate` says how a column rolls up over time, such as mean or mode.',
    '- One window can hold more than one file, after a reboot for example. Read them all.',
    '- A repeated row has the same Thing, boot id and `sequence`. Drop repeats by those and never by time.',
    '',
    '## Queries',
    '',
    '```sql',
    ...duckdbSecret(access),
    `SELECT date_trunc('hour', ${sqlName(time)}) AS hour,`,
    `  ${primary ? `avg(${sqlName(primary)})${filter} AS ${sqlName(`mean_${primary}`)}` : 'count(*) AS rows'}`,
    'FROM read_parquet(',
    `  ${sqlText(collection['partition:glob'])},`,
    '  hive_partitioning = true,',
    "  hive_types = {'year': 'INTEGER', 'month': 'INTEGER', 'day': 'INTEGER'},",
    '  union_by_name = true)',
    'GROUP BY hour ORDER BY hour;',
    '```',
    '',
    '## Related',
    '',
    '- [README.md](./README.md) for people, with license and provenance.',
    '- The [root catalog](../catalog.json) lists every Thing of this store.',
    '- The [OpenSensor profile](https://github.com/walkthru-earth/stac-opensensor) defines every `opensensor:` field.',
    '',
  ]);
};

// The headings, the title and the facts a Markdown file must hold. kind is a key of SECTIONS, doc is its STAC document.
export const markdownErrors = (kind, text, doc) => {
  const errors = [];
  const lines = text.split('\n');
  const title = kind.endsWith('Agents') ? new RegExp(`^# .+`) : new RegExp(`^# ${escapeText(doc.title).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
  if (!title.test(lines[0] ?? '')) errors.push(`the first line is not the title heading # ${doc.title}`);
  const headings = lines.filter((l) => l.startsWith('## ')).map((l) => l.slice(3).trim());
  let at = -1;
  for (const section of SECTIONS[kind]) {
    const next = headings.indexOf(section, at + 1);
    if (next < 0) errors.push(`no ## ${section} section after the ones before it`);
    else at = next;
  }
  if (kind === 'collectionReadme' || kind === 'collectionAgents') {
    if (!text.includes(`\`${doc['partition:glob']}\``) && !text.includes(`'${doc['partition:glob']}'`)) {
      errors.push('the partition glob is not given');
    }
  }
  if (kind === 'collectionReadme') {
    if (!text.includes(doc.license)) errors.push(`the license ${doc.license} is not named`);
    for (const column of doc.item_assets?.data?.['table:columns'] ?? []) {
      if (!text.includes(`\`${column.name}\``)) errors.push(`column ${column.name} is not listed`);
    }
  }
  if (kind === 'collectionAgents' && !(text.includes('hive_types') && text.includes('union_by_name'))) {
    errors.push('hive_types and union_by_name are not explained');
  }
  return errors;
};

// The catalog host's documents. A Thing Collection links one Catalog per UTC year, see yearsOf in canonical.mjs.
// A year Catalog links one Catalog per month that holds a File Item, and a month Catalog links each File Item.
const hostLinks = (root, parent) => [
  { rel: 'root', href: root, type: 'application/json' },
  { rel: 'parent', href: parent, type: 'application/json' },
  { rel: 'describedby', href: './README.md', type: 'text/markdown', title: 'README' },
  { rel: 'agents', href: './AGENTS.md', type: 'text/markdown', title: 'Guide for AI agents' },
];

// items is [{ path, item }], each File Item with its path under thing=<uuid>/. Returns [{ path, catalog }].
export const buildThingCatalogs = (collection, items) => {
  const years = collection.links.filter((l) => l.rel === 'child').map((l) => Number(/year=([0-9]{4})/.exec(l.href)[1]));
  const out = [];
  for (const year of years) {
    const ofYear = items.filter(({ path }) => path.startsWith(`year=${year}/`));
    const months = [...new Set(ofYear.map(({ path }) => Number(/month=([0-9]{2})/.exec(path)[1])))].sort((a, b) => a - b);
    out.push({
      path: `year=${year}/catalog.json`,
      catalog: {
        type: 'Catalog',
        stac_version: '1.1.0',
        stac_extensions: [EXT.portolan],
        id: `${collection.id}-${year}`,
        title: `${collection.title}, ${year}`,
        description: `Files of ${collection.title} from UTC year ${year}, one child Catalog per month with files.`,
        links: [
          ...hostLinks('../../catalog.json', '../collection.json'),
          ...months.map((m) => ({ rel: 'child', href: `./month=${pad(m)}/catalog.json`, type: 'application/json',
            title: `${MONTHS[m - 1]} ${year}` })),
        ],
      },
    });
    for (const month of months) {
      const ofMonth = ofYear.filter(({ path }) => path.startsWith(`year=${year}/month=${pad(month)}/`))
        .sort((a, b) => (a.path < b.path ? -1 : Number(a.path > b.path)));
      out.push({
        path: `year=${year}/month=${pad(month)}/catalog.json`,
        catalog: {
          type: 'Catalog',
          stac_version: '1.1.0',
          stac_extensions: [EXT.portolan],
          id: `${collection.id}-${year}-${pad(month)}`,
          title: `${collection.title}, ${MONTHS[month - 1]} ${year}`,
          description: `File Items of ${collection.title} from ${MONTHS[month - 1]} ${year} UTC, one item link per uploaded file.`,
          links: [
            ...hostLinks('../../../catalog.json', '../catalog.json'),
            ...ofMonth.map(({ path }) => ({
              rel: 'item',
              href: `./${path.split('/').slice(2).join('/')}`,
              type: 'application/geo+json',
              title: itemTitle(path),
            })),
          ],
        },
      });
    }
  }
  return out;
};

// A File Item link title, the UTC day and the start of its window, from the file name and its partition.
const itemTitle = (path) => {
  const [, year, month, day] = /year=([0-9]{4})\/month=([0-9]{2})\/day=([0-9]{2})/.exec(path);
  const [, hh, mm, piece] = /^data_([0-9]{2})([0-9]{2})(?:_([0-9]{2})\.)?/.exec(path.split('/').at(-1));
  return `${Number(day)} ${MONTHS[Number(month) - 1]} ${year}, window from ${hh}:${mm} UTC${piece ? `, file ${Number(piece)}` : ''}`;
};

// The root Catalog. things is [{ collection }], updated the publish time of the host.
export const buildRootCatalog = ({ id, title, description, updated, things }) => ({
  type: 'Catalog',
  stac_version: '1.1.0',
  stac_extensions: [EXT.portolan],
  id,
  title,
  description,
  updated,
  links: [
    { rel: 'root', href: './catalog.json', type: 'application/json' },
    { rel: 'describedby', href: './README.md', type: 'text/markdown', title: 'README' },
    { rel: 'agents', href: './AGENTS.md', type: 'text/markdown', title: 'Guide for AI agents' },
    ...things.map(({ collection }) => ({ rel: 'child', href: `./thing=${collection.id}/collection.json`,
      type: 'application/json', title: collection.title })),
    LICENSE_LINK,
  ],
});

// The line that marks a root README.md or AGENTS.md as the host's own, so the host may write it again.
export const HOST_README_LINE = 'The catalog host wrote this Catalog from the files in the store.';
export const HOST_AGENTS_LINE = 'This is an OpenSensor catalog. Each child is one Thing, a sensor device fixed in one place or moving.';

// README.md and AGENTS.md of a host Catalog, the root or one of a Thing. waiting is the ids of the Things with files
// in the store and no valid Collection. The root README names them, since the Catalog cannot link them.
export const renderCatalogReadme = (catalog, waiting = []) => {
  const children = catalog.links.filter((l) => l.rel === 'child');
  const items = catalog.links.filter((l) => l.rel === 'item');
  return markdown([
    `# ${escapeText(catalog.title)}`,
    '',
    escapeText(catalog.description),
    '',
    '## Contents',
    '',
    ...children.map((l) => `- [${escapeText(l.title)}](${l.href})`),
    ...(items.length > 0 ? [`- ${items.length} File ${items.length === 1 ? 'Item' : 'Items'}, listed as item links in [catalog.json](./catalog.json).`] : []),
    ...(children.length + items.length === 0 ? ['- Nothing to link yet.'] : []),
    '',
    '## License',
    '',
    `The data is licensed CC-BY-4.0, <${LICENSE_LINK.href}>, unless a Thing Collection says otherwise.`,
    '',
    '## Provenance',
    '',
    'Each Thing board wrote its Parquet files, their File Items and its Collection.',
    HOST_README_LINE,
    '',
    ...(waiting.length > 0 ? [
      '## Things without a Collection',
      '',
      'These Things have files in this store and no valid `collection.json`.',
      'Without it there is no license, no credit and no unit for their data, so this Catalog does not link them.',
      'A Thing is linked once its board uploads a valid Collection.',
      '',
      ...waiting.map((id) => `- \`${id}\``),
      '',
    ] : []),
  ]);
};

export const renderCatalogAgents = (catalog) => {
  const root = catalog.links.some((l) => l.rel === 'root' && l.href === './catalog.json');
  return markdown([
    `# ${escapeText(catalog.title)}, guide for AI agents`,
    '',
    root
      ? HOST_AGENTS_LINE
      : 'This Catalog only groups the File Items of one Thing by time. The data is described by its Thing Collection.',
    '',
    '## Access',
    '',
    root
      ? '- Open a Thing `collection.json`, then read all its Parquet files at once with its `partition:glob`.'
      : '- Read the files of the whole Thing with the `partition:glob` of the Collection, not item by item.',
    '- Each Thing folder has its own AGENTS.md with the glob, the store and a DuckDB query.',
    '',
    '## Layout',
    '',
    '- `thing=<uuid>/collection.json` is a Thing, its columns, units and location extent.',
    '- `thing=<uuid>/year=YYYY/month=MM/day=DD/<file>.parquet` is one file of samples, `<file>.json` its File Item.',
    '- `thing=<uuid>/year=YYYY/catalog.json` and `month=MM/catalog.json` group the File Items by UTC year and month.',
    '',
  ]);
};

// A PNG thumbnail of the Thing's cells, drawn by the host. polygons is a list of polygons, each a list of rings of
// [lng, lat] positions. Equirectangular, scaled to fit with a margin. Each polygon is filled on its own with even odd
// scan lines and the polygons are joined, so the picture is their union however many Items share a cell.
// Deterministic pixels. The compressed bytes depend on the zlib of the Node build.
const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
export const crc32 = (bytes) => {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
export const chunk = (type, body) => {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
  return Buffer.concat([head, body, crc]);
};
export const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
export const renderThumbnail = (polygons, size = 256) => {
  const points = polygons.flat(2);
  const [minX, maxX] = [Math.min(...points.map((p) => p[0])), Math.max(...points.map((p) => p[0]))];
  const [minY, maxY] = [Math.min(...points.map((p) => p[1])), Math.max(...points.map((p) => p[1]))];
  const scale = (size * 0.8) / Math.max(maxX - minX, maxY - minY);
  const toPixel = ([x, y]) => [size / 2 + (x - (minX + maxX) / 2) * scale, size / 2 - (y - (minY + maxY) / 2) * scale];
  const pixelPolygons = polygons.map((polygon) => polygon.map((ring) => ring.map(toPixel)));
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let row = 0; row < size; row += 1) {
    const y = row + 0.5;
    const crossingsOf = pixelPolygons.map((polygon) => {
      const crossings = [];
      for (const ring of polygon) {
        for (let i = 0; i + 1 < ring.length; i += 1) {
          const [[x1, y1], [x2, y2]] = [ring[i], ring[i + 1]];
          if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) crossings.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
        }
      }
      return crossings;
    });
    const offset = row * (size * 3 + 1);
    raw[offset] = 0;
    for (let col = 0; col < size; col += 1) {
      const x = col + 0.5;
      const inside = crossingsOf.some((crossings) => crossings.filter((c) => c < x).length % 2 === 1);
      const [r, g, b] = inside ? [0x2f, 0x7d, 0x6d] : [0xf4, 0xf1, 0xea];
      raw.set([r, g, b], offset + 1 + col * 3);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([PNG_SIGNATURE, chunk('IHDR', header), chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))]);
};

// The polygons of every Item geometry, each once, for renderThumbnail. A fixed Thing repeats its cell in every Item.
export const polygonsOfItems = (items) => {
  const polygons = items.flatMap(({ item }) => (item.geometry.type === 'Polygon'
    ? [item.geometry.coordinates] : item.geometry.coordinates));
  return [...new Map(polygons.map((polygon) => [JSON.stringify(polygon), polygon])).values()];
};

// Whether a Collection updated time is the latest end_datetime of its Items, compared as instants.
export const latestEnd = (items) => items.map(({ item }) => item.properties.end_datetime)
  .reduce((a, b) => (microsOf(b) > microsOf(a) ? b : a));
