// Checks that need only one document and the registries. scripts/check-profile.mjs and scripts/validate.mjs
// both import them, so the repository checks and the validator for outside files cannot drift.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { basename } from 'node:path';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { cellsToMultiPolygon, cellToBoundary, getResolution, gridDisk, isValidCell, latLngToCell } from 'h3-js';
import {
  FILE_NAME, RESOLUTION, TOLERANCE, bboxOf, differences, fileNameOf, itemIdOf, SLOT_S, windowOf, hhmmOf,
} from './canonical.mjs';

const repo = new URL('../', import.meta.url);
export const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
export const sha256 = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');
const readRepo = (path) => read(new URL(path, repo));

export const base = 'https://walkthru-earth.github.io/stac-opensensor/v0.2.1/';
// The checks of every schema. change is what to do to a schema before it is loaded.
const load = (change = (schema) => schema) => {
  const ajv = new Ajv({ allErrors: true, strict: false });
  addFormats(ajv);
  for (const name of ['schema', 'profile', 'template', 'footer', 'registry']) {
    ajv.addSchema(change(readRepo(`json-schema/${name}.json`)));
  }
  return {
    profile: ajv.getSchema(`${base}profile.json`),
    template: ajv.getSchema(`${base}template.json`),
    footer: ajv.getSchema(`${base}footer.json`),
    registry: ajv.getSchema(`${base}registry.json`),
    extension: ajv.getSchema(`${base}schema.json`),
    boardRegistry: ajv.getSchema(`${base}registry.json#/definitions/boardRegistry`),
  };
};
export const schemas = load();
// The same schemas, open to members they do not know, for a document of a later patch.
const openSchemas = load((schema) => JSON.parse(JSON.stringify(schema), (key, value) => (
  key === 'additionalProperties' && value === false ? undefined : value)));
// The versions of the OpenSensor schemas that a document names. The schemas take any patch of their minor.
export const versionsOf = (doc) => [...new Set((Array.isArray(doc.stac_extensions) ? doc.stac_extensions : [])
  .map((e) => /^https:\/\/walkthru-earth\.github\.io\/stac-opensensor\/v([0-9.]+)\/(?:schema|profile)\.json$/.exec(e)?.[1])
  .filter((v) => v !== undefined))];
// The version of a document, from its OpenSensor schemas, or of a template or a footer, which hold it in a field.
const versionOf = (doc) => ({
  item: () => versionsOf(doc)[0], collection: () => versionsOf(doc)[0], template: () => doc.template_version, footer: () => doc.version,
}[kindOf(doc)]?.());
const own = /\/v([0-9.]+)\/$/.exec(base)[1];
// A later patch of this minor can have a field that these schemas do not know, and that is no error of the document.
const isLater = (doc) => {
  const [major, minor, patch] = String(versionOf(doc)).split('.').map(Number);
  const [ownMajor, ownMinor, ownPatch] = own.split('.').map(Number);
  return major === ownMajor && minor === ownMinor && patch > ownPatch;
};
const schemasFor = (doc) => (isLater(doc) ? openSchemas : schemas);
// What a checker says of a later patch, as information. It names each member the closed schemas refuse. A member that only one
// branch of a oneOf refuses is known to the other branch.
const laterInfo = (doc) => {
  if (!isLater(doc)) return [];
  const refused = new Map();
  for (const validate of kindOf(doc) === 'template' ? [schemas.template] : [schemas.profile, schemas.extension]) {
    if (validate(doc)) continue;
    for (const { keyword, instancePath, schemaPath, params } of validate.errors) {
      if (keyword !== 'additionalProperties') continue;
      if (!refused.has(instancePath)) refused.set(instancePath, new Map());
      const places = refused.get(instancePath);
      places.set(schemaPath, [...(places.get(schemaPath) ?? []), params.additionalProperty]);
    }
  }
  const unknown = [...refused].flatMap(([path, places]) => {
    const [first, ...rest] = [...places.values()];
    return [...new Set(first)].filter((name) => rest.every((names) => names.includes(name))).map((name) => `${path}/${name}`);
  });
  return [`this is a document of version ${versionOf(doc)}, and these checks know ${own}, so they do not check what is new`,
    ...unknown.map((path) => `these checks do not know ${path}`)];
};
// Placement came with 0.2.1. The schemas of 0.2.0 refuse it in an Item and a Collection, and footer.json in a footer of 0.2.0.
const placementErrors = (version, placement) => (version === '0.2.0' && placement !== undefined
  ? ['placement came with 0.2.1, and this is a document of version 0.2.0'] : []);
// An Item or a Collection is of one version, the one of the footer it is built from.
export const documentVersionErrors = (doc) => {
  const versions = versionsOf(doc);
  return [...(versions.length > 1 ? [`stac_extensions names two versions of the OpenSensor schemas, ${versions.join(' and ')}`] : []),
    ...placementErrors(versions[0], (doc.type === 'Feature' ? doc.properties : doc)['opensensor:placement'])];
};
const writer = new Ajv();
export const schemaErrors = (validate, doc) => (validate(doc) ? [] : [writer.errorsText(validate.errors)]);

// An Item or a Collection against the profile and the extension.
const documentSchemaErrors = (doc) => {
  const { profile, extension } = schemasFor(doc);
  return [...schemaErrors(profile, doc), ...schemaErrors(extension, doc)];
};

// The registries of this repository, the ones a template is checked against.
export const loadRegistries = () => ({
  registry: readRepo('registry/properties.json'),
  scaleRegistry: readRepo('registry/scales.json'),
  boards: readRepo('registry/boards.json'),
  columnRegistry: readRepo('registry/columns.json'),
});

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
// Only ids a map declares itself count, so constructor or toString never name a scale.
const declares = (map, id) => isObject(map) && typeof id === 'string' && Object.hasOwn(map, id);
const same = (a, b) => differences(a, b).length === 0;
const close = (a, b) => differences(a, b, '', true).length === 0;
export const columnsOf = (doc) => doc.item_assets?.data?.['table:columns'] ?? [];

// The property and scale registries validate, and every default scale exists.
export const checkRegistry = (properties, scales) => {
  const errors = [...schemaErrors(schemas.registry, properties), ...schemaErrors(schemas.registry, scales)];
  for (const [uri, entry] of Object.entries(properties.properties ?? {})) {
    if (typeof entry.scale === 'string' && !declares(scales.scales, entry.scale)) {
      errors.push(`${uri} points at scale ${entry.scale}, which registry/scales.json does not have`);
    }
    // UCUM case sensitive codes are printable ASCII, ug/m3 and never µg/m³.
    if (typeof entry.unit === 'string' && !/^[\x21-\x7e]+$/.test(entry.unit)) {
      errors.push(`${uri} unit ${entry.unit} is not an ASCII UCUM code`);
    }
  }
  return errors;
};

// The members of a value that another one has too, at every depth.
const shared = (value, other) => {
  if (Array.isArray(value) && Array.isArray(other)) return value.map((v, i) => shared(v, other[i]));
  if (!isObject(value) || !isObject(other)) return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => Object.hasOwn(other, key)).map(([key, v]) => [key, shared(v, other[key])]));
};
// A scale id names one scale everywhere. A document that reuses a registry id must carry the same scale.
// The registry of a later patch can have more members than this one, so for such a document only the known ones count.
export const scaleErrors = (scales, scaleRegistry, later = false) => Object.entries(scales ?? {})
  .filter(([id, scale]) => declares(scaleRegistry.scales, id)
    && !same(later ? shared(scale, scaleRegistry.scales[id]) : scale, scaleRegistry.scales[id]))
  .map(([id]) => `scale ${id} differs from registry/scales.json`);

// Display hints in the template or the Collection. primary and scale must name what the document holds.
export const hintErrors = (doc, scaleRegistry) => {
  const errors = [];
  const columns = columnsOf(doc);
  const primary = doc['opensensor:primary'];
  if (primary !== undefined && !columns.some((c) => c.name === primary)) {
    errors.push(`opensensor:primary ${primary} is not a column`);
  }
  for (const column of columns) {
    const scale = column['opensensor:scale'];
    if (scale !== undefined && !declares(doc['opensensor:scales'], scale)) {
      errors.push(`column ${column.name} points at missing scale ${scale}`);
    }
    if ('classification:bitfields' in column && column.unit !== '{bitmask}') {
      errors.push(`column ${column.name} has classification:bitfields but its unit is not {bitmask}`);
    }
  }
  return [...errors, ...scaleErrors(doc['opensensor:scales'], scaleRegistry, isLater(doc))];
};

// Every column property is in the registry, with the same unit. A column whose role makes the property optional,
// such as the geometry coordinate, may leave it out. The schema requires it for a physical measurement.
export const registryErrors = (doc, registry) => {
  const errors = [];
  for (const column of columnsOf(doc)) {
    if (!('opensensor:property' in column)) continue;
    const entry = registry.properties[column['opensensor:property']];
    if (!entry) {
      errors.push(`column ${column.name} property ${column['opensensor:property']} is not in registry/properties.json`);
    } else if (entry.unit !== column.unit) {
      errors.push(`column ${column.name} unit ${column.unit} differs from the registry unit ${entry.unit}`);
    }
  }
  return errors;
};

// The app catalog ids of each place, as in firmware tools/plugin_contract.py APP_STEPS and APP_SECTIONS.
export const APP_CATALOG = {
  setup: new Set(['name', 'location', 'mobility', 'site', 'wifi', 'pairing', 'lan']),
  settings: new Set(['location', 'site', 'wifi', 'pairing', 'lan', 'bonds', 'sensor']),
};

// The setup manifest. Every key a step or section lists is declared, ids are unique, a range runs upwards.
// A catalog id reuses the app's own screen, so it lists no keys. A board's own id carries a label, and a required one
// lists keys, since the app skips an own step with none and setup would stay pending.
// Shapes the schema rejects are skipped here, so their schema errors still reach the report.
export const manifestErrors = (firmware) => {
  const errors = [];
  const keys = isObject(firmware?.config_keys) ? firmware.config_keys : {};
  for (const list of ['setup', 'settings']) {
    const ids = new Set();
    for (const step of Array.isArray(firmware?.[list]) ? firmware[list] : []) {
      if (!isObject(step)) continue;
      if (ids.has(step.id)) errors.push(`firmware.${list} lists ${step.id} twice`);
      ids.add(step.id);
      const listed = Array.isArray(step.keys) ? step.keys : [];
      for (const key of listed) {
        if (!isObject(keys[key])) errors.push(`firmware.${list} ${step.id} shows ${key}, which firmware.config_keys does not declare`);
      }
      if (APP_CATALOG[list].has(step.id)) {
        if (listed.length > 0) errors.push(`firmware.${list} ${step.id} is an app catalog id and lists keys`);
        continue;
      }
      if (!('label' in step)) errors.push(`firmware.${list} ${step.id} is the board's own and has no label`);
      if (step.req === true && listed.length === 0) {
        errors.push(`firmware.${list} ${step.id} is required and the board's own, and lists no keys`);
      }
    }
  }
  for (const [key, spec] of Object.entries(keys)) {
    if (!isObject(spec) || !isObject(spec.values)) continue;
    const { min, max } = spec.values;
    if (min > max) errors.push(`firmware.config_keys ${key} range runs from ${min} down to ${max}`);
  }
  return errors;
};

// The columns of every board.
export const COMMON_COLUMNS = ['event_time_utc_us', 'boot_id', 'sequence', 'time_source', 'h3_cell_id', 'location_source',
  'geometry'];

// The column registry. Ids run 1, 2, 3 in the order of the list, so a new name can only go at the end.
export const columnRegistryErrors = (doc, registry) => {
  const schema = schemaErrors(schemas.registry, doc);
  if (schema.length > 0) return schema;
  const errors = [];
  Object.entries(doc.columns).forEach(([name, column], i) => {
    if (column.field_id !== i + 1) errors.push(`column ${name} has field_id ${column.field_id}, its place in the list is ${i + 1}`);
    if (!Object.hasOwn(registry.properties, column.property)) {
      errors.push(`column ${name} property ${column.property} is not in registry/properties.json`);
    } else if (registry.properties[column.property].unit !== column.unit) {
      errors.push(`column ${name} unit ${column.unit} differs from its property`);
    }
  });
  for (const [board, names] of Object.entries(doc.boards)) {
    for (const name of names) {
      if (!Object.hasOwn(doc.columns, name)) errors.push(`${board} lists ${name}, which is not in columns`);
    }
    for (const name of COMMON_COLUMNS) {
      if (!names.includes(name)) errors.push(`${board} does not list ${name}, a column of every board`);
    }
  }
  return errors;
};

// The column registry against an older copy of it. Files with the older ids exist, so a name keeps its id, type and unit for
// ever, and an id keeps its name. The property may change, since it is a link to the meaning and is not in the data.
export const columnHistoryErrors = (doc, before) => {
  const errors = [];
  const nameOf = new Map(Object.entries(doc.columns).map(([name, column]) => [column.field_id, name]));
  for (const [name, old] of Object.entries(before.columns)) {
    const holder = nameOf.get(old.field_id);
    if (holder !== undefined && holder !== name) errors.push(`id ${old.field_id} belongs to ${name} and is used again for ${holder}`);
    if (!Object.hasOwn(doc.columns, name)) {
      errors.push(`column ${name} was removed or renamed`);
      continue;
    }
    for (const key of ['field_id', 'type', 'unit']) {
      if (doc.columns[name][key] !== old[key]) errors.push(`column ${name} ${key} changed from ${old[key]} to ${doc.columns[name][key]}`);
    }
  }
  return errors;
};

// The columns of a template against the column registry.
export const templateColumnErrors = (doc, columnRegistry) => {
  const columns = columnsOf(doc);
  const errors = COMMON_COLUMNS.filter((name) => !columns.some((c) => c.name === name))
    .map((name) => `no column ${name}, a column of every board`);
  for (const column of columns) {
    if (!Object.hasOwn(columnRegistry.columns, column.name)) {
      errors.push(`column ${column.name} is not in registry/columns.json`);
      continue;
    }
    const want = columnRegistry.columns[column.name];
    const have = {
      field_id: column['opensensor:field_id'], type: column.type, unit: column.unit, property: column['opensensor:property'],
    };
    for (const key of Object.keys(have)) {
      if (have[key] !== want[key]) errors.push(`column ${column.name} ${key} ${have[key]} is not ${want[key]} of registry/columns.json`);
    }
  }
  return errors;
};

// A footer on its own. A prefix points at the columns of one sensor, so no two sensors share it. The main sensor has the
// empty one and goes first. A board where only a second sensor answered has no main sensor.
export const footerErrors = (doc, columnRegistry) => {
  const schema = schemaErrors(schemasFor(doc).footer, doc);
  if (schema.length > 0) return schema;
  const prefixes = doc.sensors.map((s) => s.prefix);
  const errors = new Set(prefixes).size === prefixes.length ? [] : ['two sensors have the same prefix'];
  for (const prefix of prefixes) {
    if (!Object.keys(columnRegistry.columns).some((name) => name.startsWith(prefix))) {
      errors.push(`prefix ${prefix} starts no column of registry/columns.json`);
    }
  }
  if (prefixes.indexOf('') > 0) errors.push('the main sensor, with the empty prefix, is not first');
  return errors;
};

// A board template on its own. The dictionary link must carry the digest the firmware block names.
export const checkTemplate = (doc, { registry, scaleRegistry, columnRegistry }) => {
  const schema = schemaErrors(schemasFor(doc).template, doc);
  if (schema.length > 0) return schema;
  const errors = [...hintErrors(doc, scaleRegistry), ...registryErrors(doc, registry), ...manifestErrors(doc.firmware),
    ...templateColumnErrors(doc, columnRegistry)];
  if (doc.links?.some((l) => l === null || typeof l !== 'object' || Array.isArray(l))) {
    errors.push('links holds an entry that is not a link object');
  }
  const dictLink = doc.links?.find((l) => l?.rel === 'describedby' && l.type === 'text/plain');
  if (dictLink?.['file:checksum'] !== `1220${doc.firmware?.dict}`) {
    errors.push('describedby file:checksum does not match firmware.dict');
  }
  return errors;
};

// Columns of a Collection. Ids are unique, and every column a column names exists.
export const columnErrors = (doc) => {
  const errors = [];
  const columns = columnsOf(doc);
  const names = new Set(columns.map((c) => c.name));
  const data = doc.item_assets?.data ?? {};
  for (const key of ['table:primary_datetime', 'table:primary_geometry']) {
    if (key in data && !names.has(data[key])) {
      errors.push(`${key} ${data[key]} is not a column`);
    }
  }
  const ids = new Set();
  for (const column of columns) {
    const id = column['opensensor:field_id'];
    if (id !== undefined) {
      if (!Number.isInteger(id) || id < 1 || ids.has(id)) {
        errors.push(`column ${column.name} has a repeated or invalid field_id ${id}`);
      }
      ids.add(id);
    }
    const gate = column['opensensor:valid_when']?.column;
    if (gate !== undefined && !names.has(gate)) {
      errors.push(`column ${column.name} valid_when names missing column ${gate}`);
    }
    for (const from of column['opensensor:derived']?.from ?? []) {
      if (!names.has(from)) {
        errors.push(`column ${column.name} derived.from names missing column ${from}`);
      }
    }
  }
  return errors;
};

// A GeoJSON Polygon or MultiPolygon whose rings are closed arrays of numeric positions, the last the same as the
// first. The schema checks the type but not the nesting, and the cell checks below read every position.
const isPosition = (p) => Array.isArray(p) && p.length >= 2 && p.every((n) => typeof n === 'number' && Number.isFinite(n));
const isClosed = (ring) => ring[0].every((n, i) => n === ring[ring.length - 1][i]) && ring[0].length === ring[ring.length - 1].length;
const isPolygon = (rings) => Array.isArray(rings) && rings.length > 0
  && rings.every((ring) => Array.isArray(ring) && ring.length >= 4 && ring.every(isPosition) && isClosed(ring));
const wellFormed = (geometry) => (geometry?.type === 'Polygon' && isPolygon(geometry.coordinates))
  || (geometry?.type === 'MultiPolygon' && Array.isArray(geometry.coordinates) && geometry.coordinates.length > 0
    && geometry.coordinates.every(isPolygon));

const ringsOf = (geometry) => {
  if (geometry?.type === 'Polygon') return [geometry.coordinates];
  if (geometry?.type === 'MultiPolygon') return geometry.coordinates;
  return [];
};

// The cells of a File Item geometry are rebuilt from its boundary, in time linear in its positions and its cells.
// polygonToCells is not used, as its time grows with the bounds of a polygon times its positions. A long thin
// polygon or a ring with many positions could hold it for minutes.
//
// MAX_CELLS is a hard cap that does not grow with the number of positions. One file covers at most 15 minutes. A moving Thing writes the cell of each fix, so a file has at most one cell
// per fix, and a path crosses about one resolution 8 cell per 0.8 km. 10000 cells is more than 900 fixes at one
// per second, or 8000 km of path. A fixed Thing has one cell. A cell has 6 corners and up to 4 more where it
// crosses an icosahedron edge, which bounds the positions.
export const MAX_CELLS = 10000;
const MAX_POSITIONS = 10 * MAX_CELLS;
const RAD = Math.PI / 180;

// A position is a corner of a resolution 8 cell. The cell that holds it, or one of its neighbours, has it as a
// boundary vertex.
const isCellCorner = ([lng, lat]) => {
  const holder = latLngToCell(lat, lng, RESOLUTION);
  const corner = (cell) => cellToBoundary(cell, true)
    .some(([x, y]) => Math.abs(x - lng) <= TOLERANCE && Math.abs(y - lat) <= TOLERANCE);
  return corner(holder) || gridDisk(holder, 1).some(corner);
};

const wrap = (dLng) => (dLng > 180 ? dLng - 360 : dLng < -180 ? dLng + 360 : dLng);

// Twice the signed area of a ring on the sphere, by the trapezoid rule on longitude and sine of latitude.
// It is negative when the ring runs counterclockwise.
const signedArea = (ring) => ring.slice(1).reduce((sum, b, i) => sum
  + wrap(b[0] - ring[i][0]) * RAD * (Math.sin(ring[i][1] * RAD) + Math.sin(b[1] * RAD)), 0);

// The sum of the longitude steps of a ring. It is 0 for a ring that does not go round a pole, and 360 or -360 for
// one that does, as H3 gives for the cell that holds a pole.
const winding = (ring) => ring.slice(1).reduce((sum, b, i) => sum + wrap(b[0] - ring[i][0]), 0);

// Whether the region a ring encloses is on its left. That region is the one away from the antimeridian, or the one
// that holds the pole when the ring goes round a pole. Going east round the North Pole or west round the South
// Pole puts the pole on the left.
const enclosedOnLeft = (ring) => {
  const turn = winding(ring);
  if (Math.abs(turn) < 180) return signedArea(ring) < 0;
  return (turn > 0) === (ring[0][1] > 0);
};

// A position as a point on the unit sphere, and back.
const toVector = ([lng, lat]) => [
  Math.cos(lat * RAD) * Math.cos(lng * RAD), Math.cos(lat * RAD) * Math.sin(lng * RAD), Math.sin(lat * RAD),
];
const toLatLng = ([x, y, z]) => [Math.atan2(z, Math.hypot(x, y)) / RAD, Math.atan2(y, x) / RAD];

// The cells on each side of every boundary edge, found off the middle of the edge by 2 % of its length. An H3 edge is
// an arc of a great circle, so the middle and the side are taken on the sphere, where they also hold near a pole.
// Inside is the enclosed side of an outer ring and the other side of a hole.
const sideCells = (polygons) => {
  const inside = new Set();
  const outside = new Set();
  for (const rings of polygons) {
    rings.forEach((ring, index) => {
      const leftIsInside = enclosedOnLeft(ring) === (index === 0);
      for (let i = 0; i < ring.length - 1; i += 1) {
        if (ring[i][0] === ring[i + 1][0] && ring[i][1] === ring[i + 1][1]) continue;
        const [ax, ay, az] = toVector(ring[i]);
        const [bx, by, bz] = toVector(ring[i + 1]);
        // The middle of the edge, and the normal of its great circle, which points to the left of the edge.
        const mid = [ax + bx, ay + by, az + bz];
        const size = Math.hypot(...mid);
        const normal = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
        const side = (sign) => latLngToCell(...toLatLng(mid.map((m, k) => m / size + sign * 0.02 * normal[k])), RESOLUTION);
        const [left, right] = [side(1), side(-1)];
        inside.add(leftIsInside ? left : right);
        outside.add(leftIsInside ? right : left);
      }
    });
  }
  return { inside, outside };
};

// The cells a union of resolution 8 cells holds. The cells just inside its boundary, and every cell reached from
// them without crossing to a cell just outside. Empty when the positions are not cell corners or there are more
// than MAX_CELLS cells, and the exact comparison then fails.
const cellsOf = (polygons) => {
  const positions = polygons.flat(2);
  if (positions.length > MAX_POSITIONS || !positions.every(isCellCorner)) return [];
  const { inside, outside } = sideCells(polygons);
  const found = new Set(inside);
  const queue = [...inside];
  while (queue.length > 0) {
    if (found.size > MAX_CELLS) return [];
    for (const next of gridDisk(queue.pop(), 1)) {
      if (!found.has(next) && !outside.has(next)) {
        found.add(next);
        queue.push(next);
      }
    }
  }
  return found.size > MAX_CELLS ? [] : [...found].sort();
};

// The geometry of a File Item is cellsToMultiPolygon of its distinct resolution 8 cells in ascending order,
// so every writer gets the same JSON. A fixed Item is the one polygon of its grid:code.
export const geometryErrors = (doc) => {
  if (!wellFormed(doc.geometry)) return ['geometry is not a Polygon or MultiPolygon of closed rings of positions'];
  const polygons = ringsOf(doc.geometry);
  if (polygons.flat(2).length > MAX_POSITIONS) {
    return [`geometry has more than ${MAX_POSITIONS} positions, so it is not a union of at most ${MAX_CELLS} cells`];
  }
  const errors = [];
  const cells = cellsOf(polygons);
  if (cells.length === 0 || !close(cellsToMultiPolygon(cells, true), polygons)) {
    errors.push(`geometry is not a union of resolution ${RESOLUTION} H3 cells`);
  }
  const code = doc.properties?.['grid:code'];
  if (code !== undefined && typeof code !== 'string') {
    errors.push('grid:code is not a string');
  } else if (code !== undefined) {
    const cell = code.replace(/^H3-/, '');
    if (!isValidCell(cell) || getResolution(cell) !== RESOLUTION) {
      errors.push(`grid:code ${code} is not a resolution ${RESOLUTION} H3 cell`);
    } else if (doc.geometry?.type !== 'Polygon' || !close(cellsToMultiPolygon([cell], true), [doc.geometry.coordinates])) {
      errors.push('geometry is not the polygon of grid:code');
    }
  }
  if (!Array.isArray(doc.bbox) || !close(doc.bbox, bboxOf(doc.geometry))) {
    errors.push('bbox is not the bbox of the geometry');
  }
  return errors;
};

// Whether datetime a is before datetime b. Date.parse keeps milliseconds, so the digits after them, the
// microseconds and below, break a tie.
export const before = (a, b) => {
  const [ma, mb] = [Date.parse(a), Date.parse(b)];
  if (Number.isNaN(ma) || Number.isNaN(mb)) return false;
  if (ma !== mb) return ma < mb;
  const below = (value) => (/[Tt]\d{2}:\d{2}:\d{2}\.(\d+)/.exec(value)?.[1] ?? '').slice(3);
  const [fa, fb] = [below(a), below(b)];
  const width = Math.max(fa.length, fb.length);
  return fa.padEnd(width, '0') < fb.padEnd(width, '0');
};

// A File Item on its own. Its id is the UTC date and its file name, and its data sits beside it.
export const itemErrors = (file, doc) => {
  const schema = documentSchemaErrors(doc);
  if (schema.length > 0) return schema;
  const errors = geometryErrors(doc);
  const stem = basename(file, '.json');
  if (fileNameOf(doc.id) !== stem) {
    errors.push(`id ${doc.id} is not that of the file name ${stem}`);
  }
  if (doc.assets?.data?.href !== `./${stem}.parquet`) {
    errors.push(`data href is not ./${stem}.parquet`);
  }
  if (before(doc.properties?.end_datetime, doc.properties?.start_datetime)) {
    errors.push('end_datetime is before start_datetime');
  }
  errors.push(...slotErrors(doc), ...documentVersionErrors(doc));
  return [...errors, ...itemLinkErrors(doc)];
};
// The rules of the name and its fields that profile.json cannot hold.
export const slotErrors = (doc) => {
  const name = fileNameOf(doc.id);
  const errors = [];
  const props = doc.properties;
  const window = windowOf(Date.parse(props.start_datetime) * 1000, SLOT_S);
  if (name.slice(5, 9) !== hhmmOf(window)) {
    errors.push(`HHMM in the file name is not ${hhmmOf(window)}, the start of the 15 minute window of start_datetime`);
  } else if (doc.id !== itemIdOf(name, window)) {
    errors.push(`id ${doc.id} does not start with the UTC date of its rotation window`);
  }
  // One file holds rows of one boot, and a boot never repeats a sequence number.
  const [first, last] = props['opensensor:sequence_range'];
  if (last - first + 1 < doc.assets.data['table:row_count']) {
    errors.push('opensensor:sequence_range is out of order or shorter than table:row_count');
  }
  return errors;
};
// The link rules of a File Item. The month Catalog of the host is the parent, so Portolan finds an item link to every Item.
export const itemLinkErrors = (doc) => {
  const errors = [];
  for (const [rel, href] of Object.entries(ITEM_LINKS)) {
    const links = doc.links.filter((l) => l.rel === rel);
    if (links.length !== 1 || links[0].href !== href) errors.push(`${rel} link is not one link to ${href}`);
  }
  return errors;
};
export const ITEM_LINKS = { root: '../../../../catalog.json', parent: '../catalog.json', collection: '../../../collection.json' };

// The Portolan rules of a Thing Collection that the profile schema cannot hold. PROFILE.md, Portolan, has them.
export const PORTOLAN = 'https://schemas.portolan-sdi.org/portolan/v0.3.0/schema.json';
const STORAGE = 'https://stac-extensions.github.io/storage/v2.0.0/schema.json';
const nameKey = (p) => (typeof p?.name === 'string' ? p.name.trim().toLowerCase() : undefined);
export const portolanErrors = (doc) => {
  const errors = [];
  const providers = doc.providers ?? [];
  const hosts = providers.filter((p) => p?.roles?.includes('host'));
  if (hosts.length !== 1) errors.push(`${hosts.length} host providers, Portolan asks for exactly one`);
  else if (providers.at(-1) !== hosts[0]) errors.push('the host provider is not the last provider');
  const mirror = hosts.length === 1 && !providers.some((p) => p?.roles?.includes('producer') && nameKey(p) === nameKey(hosts[0]));
  const via = (doc.links ?? []).filter((l) => l?.rel === 'via');
  if (mirror && !via.some((l) => l.type === 'text/html' && /^https:\/\/[^/?#]+/.test(l.href ?? ''))) {
    errors.push('a mirror, its host is no producer, has no https text/html via link to its source');
  }
  if (!mirror && via.length > 0) errors.push('a via link on a Collection whose host is a producer');
  // The glob names a bucket or container that a storage:schemes entry describes, so a client knows the endpoint.
  const glob = /^(s3|gs|az):\/\/([^/]+)\//.exec(doc['partition:glob'] ?? '');
  const schemes = Object.values(doc['storage:schemes'] ?? {});
  if (glob) {
    const [, scheme, bucket] = glob;
    // An s3 or gs glob names a bucket, an az glob names a container of the account.
    const entry = schemes.find((s) => (scheme === 'az' ? s?.container : s?.bucket) === bucket);
    if (scheme === 's3' && !['aws-s3', 'custom-s3'].includes(entry?.type)) {
      errors.push(`no aws-s3 or custom-s3 storage:schemes entry for bucket ${bucket} of the s3 glob`);
    } else if (scheme === 's3' && entry.type === 'custom-s3' && !/^https?:\/\/[^/]+$/.test(entry.platform ?? '')) {
      errors.push('the custom-s3 platform is not an http or https endpoint with no path');
    } else if (scheme === 's3' && entry.type === 'aws-s3' && !entry.region) {
      errors.push('the aws-s3 storage:schemes entry has no region');
    } else if (scheme === 'az' && (entry?.type !== 'ms-azure' || !/^[a-z0-9]{3,24}$/.test(entry.account ?? ''))) {
      errors.push(`no ms-azure storage:schemes entry with an account for container ${bucket} of the az glob`);
    } else if (scheme === 'gs' && entry) {
      errors.push('a storage:schemes entry for a gs glob, Google Cloud Storage needs none');
    }
  }
  if (schemes.length > 0 !== (doc.stac_extensions ?? []).includes(STORAGE)) {
    errors.push('the Storage extension is declared exactly when storage:schemes is present');
  }
  // One child link per UTC year from the extent start to updated, to the year Catalog the host writes.
  const start = doc.extent?.temporal?.interval?.[0]?.[0];
  const years = (doc.links ?? []).filter((l) => l?.rel === 'child');
  const from = Number(String(start).slice(0, 4));
  const to = Number(String(doc.updated).slice(0, 4));
  const want = Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => `./year=${from + i}/catalog.json`);
  if (JSON.stringify(years.map((l) => l.href)) !== JSON.stringify(want)) {
    errors.push(`child links are not one ./year=YYYY/catalog.json per year from ${from} to ${to}`);
  }
  for (const link of years) {
    if (link.type !== 'application/json' || typeof link.title !== 'string' || link.title === '') {
      errors.push(`child link ${link.href} has no application/json type or no title`);
    }
  }
  if (before(doc.updated, start)) errors.push('updated is before the extent start');
  return errors;
};

// The GeoParquet 2.0.0 geo key of a data file. Its bbox needs the rows, so check-profile.mjs checks that.
export const geoKeyErrors = (geo) => {
  const errors = [];
  if (geo.version !== '2.0.0' || geo.primary_column !== 'geometry') {
    errors.push('version is not 2.0.0 or primary_column is not geometry');
  }
  const column = geo.columns?.geometry ?? {};
  if (column.encoding !== 'WKB' || JSON.stringify(column.geometry_types) !== '["Point"]' || 'crs' in column) {
    errors.push('geometry is not WKB Point with no crs');
  }
  return errors;
};

// The kind of a document, from its type or, for a footer, from its members.
export const kindOf = (doc) => {
  if (doc?.type === 'OpenSensorTemplate') return 'template';
  if (doc?.type === 'OpenSensorPropertyRegistry' || doc?.type === 'OpenSensorScaleRegistry') return 'registry';
  if (doc?.type === 'OpenSensorBoardRegistry') return 'board registry';
  if (doc?.type === 'OpenSensorColumnRegistry') return 'column registry';
  if (doc?.type === 'Collection') return 'collection';
  if (doc?.type === 'Feature') return 'item';
  if (doc?.type === 'Catalog') return 'catalog';
  if (doc && typeof doc === 'object' && 'primary_column' in doc && 'columns' in doc) return 'geo key';
  if (doc && typeof doc === 'object' && 'thing' in doc && 'template' in doc && 'dictionary' in doc) return 'footer';
  return 'unknown';
};

// A Catalog on its own. The profile schema covers Collections and Items only, and stac-node-validator covers STAC
// core, so this checks what the profile and Portolan add. The root Catalog's root is itself and each child is a
// thing= Collection beside it, or another dataset of a shared root.
// A Thing time Catalog links its year or month Catalogs, or its File Items.
// That each child exists and that every Collection is listed needs the other documents, so check-profile.mjs checks that.
export const catalogErrors = (doc) => {
  if (!Array.isArray(doc.links)) return ['links is not an array'];
  const links = doc.links;
  const errors = [];
  for (const key of ['id', 'title', 'description']) {
    if (typeof doc[key] !== 'string' || doc[key].trim() === '') errors.push(`${key} is not a non-empty string`);
  }
  if (!(doc.stac_extensions ?? []).includes(PORTOLAN)) errors.push(`stac_extensions does not name ${PORTOLAN}`);
  for (const [rel, href] of [['describedby', './README.md'], ['agents', './AGENTS.md']]) {
    if (!links.some((l) => l?.rel === rel && l.href === href && l.type === 'text/markdown')) {
      errors.push(`no ${rel} link to ${href} of type text/markdown`);
    }
  }
  for (const link of links.filter((l) => l?.rel === 'child' || l?.rel === 'item')) {
    if (typeof link.title !== 'string' || link.title === '') errors.push(`${link.rel} link ${link.href} has no title`);
  }
  // A Thing time Catalog, thing=<uuid>/year=YYYY/ or year=YYYY/month=MM/, groups File Items for Portolan.
  const time = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})-([0-9]{4})(-[0-9]{2})?$/.exec(doc.id ?? '');
  if (time) {
    const month = time[3] !== undefined;
    const [root, parent] = month ? ['../../../catalog.json', '../catalog.json'] : ['../../catalog.json', '../collection.json'];
    if (!links.some((l) => l?.rel === 'root' && l.href === root)) errors.push(`root link is not ${root}`);
    if (!links.some((l) => l?.rel === 'parent' && l.href === parent)) errors.push(`parent link is not ${parent}`);
    const child = month ? new RegExp(`^\\./day=[0-9]{2}/${FILE_NAME}\\.json$`) : /^\.\/month=[0-9]{2}\/catalog\.json$/;
    const rel = month ? 'item' : 'child';
    const type = month ? 'application/geo+json' : 'application/json';
    for (const link of links.filter((l) => l?.rel === rel)) {
      if (!child.test(link.href ?? '') || link.type !== type) errors.push(`${rel} link ${link.href} is not a ${type} link to ${child.source}`);
    }
    if (links.some((l) => l?.rel === (month ? 'child' : 'item'))) errors.push(`a ${month ? 'month' : 'year'} Catalog with ${month ? 'child' : 'item'} links`);
    return errors;
  }
  if (!links.some((l) => l?.rel === 'root' && l.href === './catalog.json')) {
    errors.push('root link is not ./catalog.json');
  }
  const childPath = /^\.\/thing=[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/collection\.json$/;
  // A root shared with other datasets links them too, each by a path below the root.
  // The path is checked as a URL reader resolves it, so %2e%2e and a backslash cannot leave the root.
  const otherPath = /^(?!thing=)([^/.?#][^/?#]*\/)+(catalog|collection)\.json$/i;
  const isOther = (href) => {
    const at = 'https://store.invalid/root/';
    return href.startsWith('./') && URL.canParse(href, at) && new URL(href, at).href.startsWith(at)
      && otherPath.test(new URL(href, at).href.slice(at.length));
  };
  for (const link of links.filter((l) => l?.rel === 'child')) {
    if (typeof link.href !== 'string') {
      errors.push('a child link href is not a string');
    } else if (!childPath.test(link.href) && !isOther(link.href)) {
      errors.push(`child link ${link.href} is not ./thing=<uuid>/collection.json`);
    }
  }
  return errors;
};

// The schema first, since the other checks of a kind assume its shape.
const afterSchema = (schema, checks) => (schema.length > 0 ? schema : checks());

// Every single document check, picked by kind. info is what is worth saying and no error, such as a later patch than this one. Checks that join documents stay in check-profile.mjs.
export const validateDocument = (file, doc, regs) => {
  const kind = kindOf(doc);
  const errors = {
    template: () => checkTemplate(doc, regs),
    registry: () => afterSchema(schemaErrors(schemas.registry, doc), () => (doc.type === 'OpenSensorPropertyRegistry'
      ? checkRegistry(doc, regs.scaleRegistry) : [])),
    'board registry': () => schemaErrors(schemas.boardRegistry, doc),
    'column registry': () => columnRegistryErrors(doc, regs.registry),
    collection: () => afterSchema(documentSchemaErrors(doc), () => [...hintErrors(doc, regs.scaleRegistry),
      ...columnErrors(doc), ...registryErrors(doc, regs.registry), ...portolanErrors(doc), ...documentVersionErrors(doc)]),
    item: () => itemErrors(file, doc),
    catalog: () => catalogErrors(doc),
    footer: () => footerErrors(doc, regs.columnRegistry),
    'geo key': () => geoKeyErrors(doc),
    unknown: () => ['not a template, registry, Collection, Item, Catalog, footer or geo key'],
  }[kind]();
  return { kind, errors, info: laterInfo(doc) };
};
