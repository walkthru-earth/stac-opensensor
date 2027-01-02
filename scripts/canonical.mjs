// Reference builder for the canonical File Item and Thing Collection of PROFILE.md.
// The board, the phone and an indexer must produce documents equal to these under `differences`.
// Inputs are the rows of one file, its footer, its board template, the file facts and the owner config.
import { cellsToMultiPolygon, getResolution, isValidCell } from 'h3-js';

export const RESOLUTION = 8;
export const TOLERANCE = 1e-9;
export const EXT = {
  table: 'https://stac-extensions.github.io/table/v1.3.0/schema.json',
  cf: 'https://stac-extensions.github.io/cf/v1.0.0/schema.json',
  classification: 'https://stac-extensions.github.io/classification/v2.0.0/schema.json',
  file: 'https://stac-extensions.github.io/file/v2.1.0/schema.json',
  grid: 'https://stac-extensions.github.io/grid/v1.1.0/schema.json',
  anon: 'https://stac-extensions.github.io/anonymized-location/v1.0.0/schema.json',
  contacts: 'https://stac-extensions.github.io/contacts/v0.1.1/schema.json',
  partition: 'https://schemas.portolan-sdi.org/incubating/partition/v1.0.0/schema.json',
  storage: 'https://stac-extensions.github.io/storage/v2.0.0/schema.json',
  // The newest published Portolan schema, and the one rashid 0.5.2 applies. The v0.4.0 draft on portolan-spec main
  // has the same rules but no published schema yet.
  portolan: 'https://schemas.portolan-sdi.org/portolan/v0.3.0/schema.json',
};
// The OpenSensor extension and this profile, in the version of the footer that a document is built from. So a file that
// a board wrote before an update keeps the version of its time. Any patch of this minor is the same contract.
const VERSION = "^0\\.2\\.[0-9]+$";
const schemasOf = (footer) => {
  if (!new RegExp(VERSION).test(footer.version)) throw new Error(`footer version ${footer.version} is not ${VERSION}`);
  return ['schema', 'profile'].map((n) => `https://walkthru-earth.github.io/stac-opensensor/v${footer.version}/${n}.json`);
};
// The placement of a fixed Thing, left out when its owner was not asked. A moving Thing has none.
const placementOf = ({ mobility, placement }) => (mobility === 'fixed' && placement !== undefined
  ? { 'opensensor:placement': placement } : {});
export const ANON_SIZE = 0.01;
export const WARNING = {
  fixed: 'The geometry is the H3 cell chosen by the owner, not the device position.',
  moving: 'The geometry is the H3 cells the device visited, not its track.',
};
// The title and description of the Item data asset, the same for every file.
export const DATA_TITLE = 'Parquet data file';
export const DATA_DESCRIPTION = 'One rotation window of the Thing samples, one row per sample, with a native GEOMETRY point column.';
const NUMERIC = new Set(['int8', 'int16', 'int32', 'int64', 'uint8', 'uint16', 'uint32', 'uint64', 'float', 'double']);
const INTEGER = new Set(['int8', 'int16', 'int32', 'int64', 'uint8', 'uint16', 'uint32', 'uint64']);
const MEASUREMENT = new Set(['physicalMeasurement', 'modelResult']);
const pad = (n, width = 2) => String(n).padStart(width, '0');

// Half away from zero to 2 decimals, in IEEE 754 doubles.
export const round2 = (v) => Math.sign(v) * Math.floor(Math.abs(v) * 100 + 0.5) / 100;

// RFC 3339 in UTC with Z. Whole seconds have no fraction, otherwise the microseconds with trailing zeros removed.
export const rfc3339 = (us) => {
  const seconds = Math.floor(us / 1e6);
  const micros = us - seconds * 1e6;
  const text = new Date(seconds * 1000).toISOString().slice(0, 19);
  return micros === 0 ? `${text}Z` : `${text}.${pad(micros, 6).replace(/0+$/, '')}Z`;
};

// Reads an RFC 3339 UTC datetime back to int64 microseconds, so times compare as instants, never as text.
export const microsOf = (text) => {
  const match = /^(.{19})(?:\.([0-9]{1,6}))?Z$/.exec(text);
  if (!match) return NaN;
  return Date.parse(`${match[1]}Z`) * 1000 + Number((match[2] ?? '').padEnd(6, '0'));
};

// The earliest of RFC 3339 datetimes, compared as instants. 13:00:00Z comes before 13:00:00.5Z.
export const earliest = (texts) => texts.reduce((a, b) => (microsOf(b) < microsOf(a) ? b : a));

// A null or zero h3_cell_id is not located.
export const isLocated = (cell) => cell !== null && cell !== undefined && !/^0+$/.test(cell);

// The rotation window that holds a time, as the board names the file and its partition.
export const windowOf = (us, rotationSeconds) => {
  const seconds = Math.floor(us / 1e6);
  return new Date((seconds - (seconds % rotationSeconds)) * 1000);
};
export const partitionOf = (thing, window) => `thing=${thing}/year=${window.getUTCFullYear()}`
  + `/month=${pad(window.getUTCMonth() + 1)}/day=${pad(window.getUTCDate())}`;
export const hhmmOf = (window) => `${pad(window.getUTCHours())}${pad(window.getUTCMinutes())}`;

// The data file name without its extension. PROFILE.md, File names, has the rules.
// It is the UTC start of a 15 minute window, then _02 to _99 for a further file of the same window.
export const SLOT_S = 900;
export const FILE_NAME = 'data_(?:[01][0-9]|2[0-3])(?:00|15|30|45)(?:_(?:0[2-9]|[1-9][0-9]))?';
// data_1300 comes back every day, and STAC asks for an id that is unique in the Collection.
// So the Item id starts with the UTC date of the window, 2026-10-24_data_1300.
export const itemIdOf = (name, window) => `${window.toISOString().slice(0, 10)}_${name}`;
// The file name, without its extension, that an Item id stands for.
export const fileNameOf = (id) => id.slice(11);

// Orders two uploaded files for the Collection. Each is { name, window, end }, the file name without .parquet,
// the window start in ms and end_datetime in int64 microseconds. The later window start is newer,
// then the later end_datetime, then the greater name in byte order, so the board and an indexer pick the same file.
export const compareFiles = (a, b) => (a.window - b.window) || (a.end - b.end)
  || (a.name < b.name ? -1 : Number(a.name > b.name));
export const latestFile = (files) => files.reduce((a, b) => (compareFiles(b, a) > 0 ? b : a));

const gatePasses = (gate, rows, i) => {
  const values = rows[gate.column];
  if (values === undefined || values[i] === null || values[i] === undefined) return false;
  const v = values[i];
  if (gate.finite) return Number.isFinite(v);
  if ('equals' in gate) {
    if (typeof v === 'boolean') return v === (gate.equals !== 0);
    return v === gate.equals;
  }
  return false;
};

// Core statistics of every numeric measurement column the file has, in template order.
export const columnStatistics = (template, rows, rowCount) => {
  const out = [];
  for (const column of template.item_assets.data['table:columns']) {
    if (!MEASUREMENT.has(column.roles?.[0]) || !NUMERIC.has(column.type) || !(column.name in rows)) continue;
    const gate = column['opensensor:valid_when'];
    const widen = column.type === 'float' ? Math.fround : (v) => v;
    let count = 0;
    let sum = 0;
    let min = Infinity;
    let max = -Infinity;
    rows[column.name].forEach((raw, i) => {
      if (raw === null || raw === undefined) return;
      const v = widen(raw);
      if (!Number.isFinite(v) || (gate && !gatePasses(gate, rows, i))) return;
      count += 1;
      sum += v;
      min = Math.min(min, v);
      max = Math.max(max, v);
    });
    const statistics = count === 0
      ? { valid_percent: 0 }
      : { minimum: min, maximum: max, mean: round2(sum / count), valid_percent: round2((100 * count) / rowCount) };
    out.push({ name: column.name, type: column.type, statistics });
  }
  return out;
};

const closeRing = (ring) => {
  const [first] = ring;
  const last = ring[ring.length - 1];
  return first[0] === last[0] && first[1] === last[1] ? ring : [...ring, first];
};

// Geometry of the distinct cells, sorted ascending as 15 character lowercase hex.
export const geometryOf = (cells) => {
  const polygons = cellsToMultiPolygon([...new Set(cells)].sort(), true).map((p) => p.map(closeRing));
  return polygons.length === 1
    ? { type: 'Polygon', coordinates: polygons[0] }
    : { type: 'MultiPolygon', coordinates: polygons };
};
export const bboxOf = (geometry) => {
  const rings = geometry.type === 'Polygon' ? geometry.coordinates : geometry.coordinates.flat();
  const points = rings.flat();
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};

// Builds the File Item, or returns { none: reason } when the profile says the file gets no Item.
// file is { name, size, sha256 }. rows maps a column name to its values, null for a null cell.
// h3_cell_id values are 15 character hex strings, since an int64 cell does not fit a JSON number.
export const buildItem = ({ file, rows, footer, template }) => {
  const match = new RegExp(`^(${FILE_NAME})\\.parquet$`).exec(file.name);
  if (!match) return { none: 'not a dated data_HHMM file' };
  const name = match[1];
  const thing = footer?.thing?.id;
  const mobility = footer?.thing?.mobility;
  if (!thing || !mobility) return { none: 'no Thing id or mobility in the footer' };
  const rotation = footer?.file?.rotation_interval_s;
  if (rotation !== SLOT_S) return { none: `the rotation interval is not ${SLOT_S}` };
  const times = rows.event_time_utc_us ?? [];
  if (times.length === 0) return { none: 'no rows' };
  if (times.some((t) => t === null || t === undefined)) return { none: 'a row has no UTC time' };
  const located = (rows.h3_cell_id ?? []).filter(isLocated);
  if (located.length === 0) return { none: 'no located row' };
  const cells = [...new Set(located)].sort();
  if (cells.some((c) => !isValidCell(c) || getResolution(c) !== RESOLUTION)) {
    return { none: `a cell is not resolution ${RESOLUTION}` };
  }
  if (mobility === 'fixed' && cells.length > 1) return { none: 'a fixed Thing file holds more than one cell' };

  const start = Math.min(...times);
  const end = Math.max(...times);
  // HHMM names the window that holds the earliest row, so data_1300 may start at 13:07 but data_1315 may not.
  const window = windowOf(start, SLOT_S);
  if (name.slice(5, 9) !== hhmmOf(window)) {
    return { none: `HHMM in the file name is not ${hhmmOf(window)}, the start of the window of its earliest row` };
  }
  // The name holds only the time, so the Item carries the boot id, the row range and the file counter.
  const id = itemIdOf(name, window);
  const sequence = rows.sequence ?? [];
  if (!(Number.isInteger(footer.file.counter) && footer.file.counter >= 0)) {
    return { none: 'no file.counter of 0 or more in the footer' };
  }
  if (!/^[0-9a-f]{32}$/.test(footer.firmware?.boot_id ?? '')) return { none: 'no boot id in the footer' };
  if (sequence.length !== times.length || sequence.some((s) => s === null || s === undefined)) {
    return { none: 'a row has no sequence' };
  }
  const geometry = geometryOf(cells);
  const properties = {
    datetime: null,
    start_datetime: rfc3339(start),
    end_datetime: rfc3339(end),
    'opensensor:mobility': mobility,
    ...placementOf(footer.thing),
    'opensensor:sample_interval_s': footer.acquisition.sample_interval_ms / 1000,
    'opensensor:boot_id': footer.firmware.boot_id,
    'opensensor:sequence_range': [Math.min(...sequence), Math.max(...sequence)],
    'opensensor:file_counter': footer.file.counter,
  };
  if (mobility === 'fixed') properties['grid:code'] = `H3-${cells[0]}`;
  properties['anon:size'] = ANON_SIZE;
  properties['anon:warning'] = WARNING[mobility];

  const data = {
    href: `./${name}.parquet`,
    type: 'application/vnd.apache.parquet',
    roles: ['data'],
    title: DATA_TITLE,
    description: DATA_DESCRIPTION,
    'file:size': file.size,
    'file:checksum': `1220${file.sha256}`,
    'table:row_count': times.length,
  };
  const statistics = columnStatistics(template, rows, times.length);
  if (statistics.length > 0) data['table:columns'] = statistics;

  return {
    item: {
      type: 'Feature',
      stac_version: '1.1.0',
      stac_extensions: [EXT.table, EXT.file, ...(mobility === 'fixed' ? [EXT.grid] : []), EXT.anon,
        ...schemasOf(footer)],
      id,
      collection: thing,
      geometry,
      bbox: bboxOf(geometry),
      properties,
      links: [
        { rel: 'root', href: '../../../../catalog.json', type: 'application/json' },
        { rel: 'parent', href: '../catalog.json', type: 'application/json' },
        { rel: 'collection', href: '../../../collection.json', type: 'application/json' },
      ],
      assets: { data },
    },
    path: `${partitionOf(thing, window)}/${name}.json`,
  };
};

// The upload target of the owner config, as the Collection publishes it. Returns the partition glob and the Storage
// extension schemes, or { error }.
// kind s3 with flavor aws, generic or gcs, sourcecoop, or azure_sas. No secret is ever part of the target.
export const SOURCE_COOP = { platform: 'https://data.source.coop', region: 'us-west-2' };
const BUCKET = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;
// The rule of profile.json for the region of a scheme, and region_ok of the firmware.
const REGION = /^[a-z0-9-]{1,32}$/;
const isRegion = (value) => typeof value === 'string' && REGION.test(value);
const SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const ENDPOINT = /^https?:\/\/(\{bucket\}\.)?[a-z0-9.-]+(:[0-9]{1,5})?$/;
// The address people read a generic store at when the board uploads to another one, such as a gateway. The host is a DNS
// name of two or more labels and the last one starts with a letter, so it is never an IP address. Always path style.
const LABEL = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
const PUBLIC_ENDPOINT = new RegExp(`^https://(?:${LABEL}\\.)+(?=[a-z])${LABEL}(?::([1-9][0-9]{0,4}))?$`);
const PUBLIC_ENDPOINT_MAX = 96;
const isPublicEndpoint = (value) => {
  if (typeof value !== 'string' || value.length > PUBLIC_ENDPOINT_MAX) return false;
  const match = PUBLIC_ENDPOINT.exec(value);
  // 443 is the default, so writing it would give two forms of one address.
  return match !== null && (match[1] === undefined || (match[1] !== '443' && Number(match[1]) <= 65535));
};
const sourceCoopScheme = (bucket) => ({ type: 'custom-s3', platform: SOURCE_COOP.platform, bucket,
  region: SOURCE_COOP.region, title: 'Source Cooperative' });
export const targetOf = (target, thing) => {
  if (!target || typeof target !== 'object') return { error: 'no upload target' };
  const prefix = target.prefix ?? '';
  if (typeof prefix !== 'string' || (prefix !== '' && !prefix.split('/').every((p) => SEGMENT.test(p)))) {
    return { error: 'prefix is not empty or slash separated segments with no leading, trailing or double slash' };
  }
  const path = [prefix, `thing=${thing}`].filter((p) => p !== '').join('/');
  const tail = `${path}/year=*/month=*/day=*/*.parquet`;
  const { kind, flavor } = target;
  if (target.public_endpoint !== undefined) {
    if (kind !== 's3' || flavor !== 'generic') return { error: 'public_endpoint belongs to a generic S3 target only' };
    if (!isPublicEndpoint(target.public_endpoint)) {
      return { error: `public_endpoint is not https with a DNS name, an optional port and nothing after it, in ${PUBLIC_ENDPOINT_MAX} bytes` };
    }
  }
  if (kind === 's3' && flavor === 'aws') {
    if (!BUCKET.test(target.bucket ?? '') || !isRegion(target.region)) {
      return { error: 'an aws target needs a bucket and a region of 1 to 32 lower case letters, digits and hyphens' };
    }
    return {
      glob: `s3://${target.bucket}/${tail}`,
      schemes: { upload: { type: 'aws-s3', platform: 'https://{bucket}.s3.{region}.amazonaws.com', bucket: target.bucket,
        region: target.region, title: 'Amazon S3' } },
    };
  }
  if (kind === 's3' && flavor === 'generic') {
    if (!BUCKET.test(target.bucket ?? '') || !ENDPOINT.test(target.endpoint ?? '')) {
      return { error: 'a generic S3 target needs a bucket and an http or https endpoint with no path' };
    }
    // An empty region is no region, as on the board.
    if (target.region !== undefined && target.region !== '' && !isRegion(target.region)) {
      return { error: 'the region of a generic S3 target is not 1 to 32 lower case letters, digits and hyphens' };
    }
    // The first segment of the prefix is the product. With no prefix thing=<uuid> would be the product.
    if ((target.public_endpoint ?? target.endpoint) === SOURCE_COOP.platform && prefix === '') {
      return { error: `the endpoint ${SOURCE_COOP.platform} needs a prefix that starts with the product` };
    }
    // The scheme says where people read, and the region of Source Cooperative is known whatever region the upload signs for.
    if (target.public_endpoint === SOURCE_COOP.platform) {
      return { glob: `s3://${target.bucket}/${tail}`, schemes: { upload: sourceCoopScheme(target.bucket) } };
    }
    return {
      glob: `s3://${target.bucket}/${tail}`,
      schemes: { upload: { type: 'custom-s3', platform: target.public_endpoint ?? target.endpoint, bucket: target.bucket,
        ...(target.region ? { region: target.region } : {}), title: 'S3 compatible object storage' } },
    };
  }
  if (kind === 's3' && flavor === 'gcs') {
    if (!BUCKET.test(target.bucket ?? '')) return { error: 'a gcs target needs a bucket' };
    return {
      glob: `gs://${target.bucket}/${tail}`,
      schemes: undefined,
    };
  }
  if (kind === 'sourcecoop') {
    // The account is the bucket of the glob, so it follows the bucket rule of the profile schema.
    if (!BUCKET.test(target.account ?? '') || !SEGMENT.test(target.product ?? '')) {
      return { error: 'a sourcecoop target needs an account named like a bucket and a product' };
    }
    const where = `${target.product}/${path}`;
    return {
      glob: `s3://${target.account}/${where}/year=*/month=*/day=*/*.parquet`,
      schemes: { upload: sourceCoopScheme(target.account) },
    };
  }
  if (kind === 'azure_sas') {
    if (!/^[a-z0-9]{3,24}$/.test(target.account ?? '') || !/^[a-z0-9](?!.*--)[a-z0-9-]{1,61}[a-z0-9]$/.test(target.container ?? '')) {
      return { error: 'an azure_sas target needs a storage account and a container' };
    }
    return {
      glob: `az://${target.container}/${tail}`,
      schemes: { upload: { type: 'ms-azure', platform: 'https://{account}.blob.core.windows.net', account: target.account,
        container: target.container, title: 'Azure Blob Storage' } },
    };
  }
  return { error: `unknown target kind ${kind}${flavor ? ` and flavor ${flavor}` : ''}` };
};

// The owner's providers with the one host listed last, as Portolan asks. Other providers keep the owner's order.
export const providersOf = (providers) => [
  ...providers.filter((p) => !p.roles?.includes('host')),
  ...providers.filter((p) => p.roles?.includes('host')),
];

// A Collection is a Portolan mirror when no producer has the host's name, compared trimmed and case folded.
const nameKey = (provider) => (typeof provider?.name === 'string' ? provider.name.trim().toLowerCase() : undefined);
export const isMirror = (providers) => {
  const hosts = providers.filter((p) => p.roles?.includes('host'));
  return hosts.length === 1 && !providers.some((p) => p.roles?.includes('producer') && nameKey(p) === nameKey(hosts[0]));
};

// The title and description when the owner gives none. Both are never empty, as Portolan asks.
export const titleOf = (owner, template) => (owner.title?.trim() ? owner.title : template.title);
export const descriptionOf = (owner, template, mobility) => (owner.description?.trim() ? owner.description
  : `A ${mobility} Thing, ${template.title}. Each Item is one Parquet file of ${template['opensensor:sample_interval_s']} second samples.`);

// One child link per UTC year from the year of the extent start through the year of updated.
// The catalog host writes year=YYYY/catalog.json for each, see Catalog layout in PROFILE.md.
export const yearsOf = (start, updated) => {
  const from = new Date(microsOf(start) / 1000).getUTCFullYear();
  const to = new Date(microsOf(updated) / 1000).getUTCFullYear();
  return Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);
};

// Builds the Thing Collection from the template, the footer of latestFile, the owner config and the ledger summary.
// ledger is { start, end, bbox }, the earliest uploaded start_datetime, the latest uploaded end_datetime and the
// union of uploaded Item boxes. Returns undefined when the owner config has no valid upload target, or when the
// Collection is a Portolan mirror and the owner config has no https source_url for its via link.
export const buildCollection = ({ template, footer, owner, ledger }) => {
  const thing = footer.thing.id;
  const target = targetOf(owner.target, thing);
  if (target.error) return undefined;
  const providers = providersOf(owner.providers);
  const mirror = isMirror(providers);
  if (mirror && !/^https:\/\/[^/?#]+/.test(owner.source_url ?? '')) return undefined;
  const columns = template.item_assets.data['table:columns'].map((column) => {
    const extra = owner.columns?.[column.name];
    return extra ? { ...column, ...extra } : column;
  });
  // The owner may override the display hints of the template. Only the scales a column uses are published.
  const primary = owner.primary ?? template['opensensor:primary'];
  const known = { ...template['opensensor:scales'], ...owner.scales };
  const used = [...new Set(columns.map((c) => c['opensensor:scale']).filter((id) => id !== undefined))];
  const scales = Object.fromEntries(Object.entries(known).filter(([id]) => used.includes(id)));
  const collection = {
    type: 'Collection',
    stac_version: '1.1.0',
    stac_extensions: [EXT.table, EXT.cf, EXT.classification, EXT.file, EXT.partition,
      ...(target.schemes ? [EXT.storage] : []), ...(owner.contacts ? [EXT.contacts] : []), EXT.portolan,
      ...schemasOf(footer)],
    id: thing,
    title: titleOf(owner, template),
    description: descriptionOf(owner, template, footer.thing.mobility),
    license: 'CC-BY-4.0',
    keywords: template.keywords,
    instruments: template.instruments,
    providers,
    ...(owner.contacts ? { contacts: owner.contacts } : {}),
    updated: ledger.end,
    extent: {
      spatial: { bbox: [ledger.bbox] },
      temporal: { interval: [[ledger.start, null]] },
    },
    'opensensor:sample_interval_s': template['opensensor:sample_interval_s'],
    'opensensor:mobility': footer.thing.mobility,
    ...placementOf(footer.thing),
    ...(primary ? { 'opensensor:primary': primary } : {}),
    'partition:scheme': 'hive',
    'partition:strategy': 'temporal',
    'partition:keys': ['year', 'month', 'day'].map((name) => ({
      name,
      type: 'int32',
      description: `UTC ${name} of the file window, zero padded on disk`,
    })),
    'partition:glob': target.glob,
    ...(target.schemes ? { 'storage:schemes': target.schemes } : {}),
    ...(used.length > 0 ? { 'opensensor:scales': scales } : {}),
    assets: { thumbnail: THUMBNAIL },
    item_assets: { data: { ...template.item_assets.data, 'table:columns': columns } },
    links: [
      { rel: 'root', href: '../catalog.json', type: 'application/json' },
      { rel: 'parent', href: '../catalog.json', type: 'application/json' },
      README_LINK,
      AGENTS_LINK,
      template.links.find((l) => l.rel === 'describedby' && l.type === 'text/plain'),
      {
        rel: 'describedby',
        href: footer.template.href,
        type: 'application/json',
        title: 'Board template',
        'file:checksum': `1220${footer.template.sha256}`,
      },
      ...(mirror ? [{ rel: 'via', href: owner.source_url, type: 'text/html', title: 'Thing source' }] : []),
      LICENSE_LINK,
      ...yearsOf(ledger.start, ledger.end).map((year) => ({
        rel: 'child', href: `./year=${year}/catalog.json`, type: 'application/json', title: `Files of ${year}`,
      })),
    ],
  };
  return collection;
};

// The links and the asset every Thing Collection carries the same way.
export const README_LINK = { rel: 'describedby', href: './README.md', type: 'text/markdown', title: 'README' };
export const AGENTS_LINK = { rel: 'agents', href: './AGENTS.md', type: 'text/markdown', title: 'Guide for AI agents' };
export const LICENSE_LINK = { rel: 'license', href: 'https://creativecommons.org/licenses/by/4.0/', type: 'text/html', title: 'CC BY 4.0' };
export const THUMBNAIL = {
  href: './thumbnail.png',
  type: 'image/png',
  roles: ['thumbnail'],
  title: 'Map preview',
  description: 'The H3 cells of the Thing, drawn by the catalog host.',
};

// Lists where two documents differ under the canonical rules. Key order does not matter, array order does.
// Numbers compare as IEEE 754 doubles. Geometry coordinates and bbox compare within 1e-9 degrees,
// because H3 libraries differ in the last bits.
export const differences = (a, b, path = '', loose = false) => {
  const here = path || '(root)';
  const near = loose || /^\.(geometry|bbox)|\.extent\.spatial/.test(path);
  if (typeof a === 'number' && typeof b === 'number') {
    const same = near ? Math.abs(a - b) <= TOLERANCE : a === b;
    return same ? [] : [`${here} ${a} != ${b}`];
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b)) return [`${here} is an array on one side only`];
    if (a.length !== b.length) return [`${here} has ${a.length} entries, not ${b.length}`];
    return a.flatMap((v, i) => differences(v, b[i], `${path}[${i}]`, near));
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    return [...keys].flatMap((k) => {
      if (!(k in a) || !(k in b)) return [`${path}.${k} is on one side only`];
      return differences(a[k], b[k], `${path}.${k}`, near);
    });
  }
  return a === b ? [] : [`${here} ${JSON.stringify(a)} != ${JSON.stringify(b)}`];
};
