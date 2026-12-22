// Runs docs/examples/query-by-property.sql on the golden Parquet files, once per measured property, and expects the
// mean and the counted rows each File Item gives for that column. The example then cannot drift from the contract.
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DuckDBInstance } from '@duckdb/node-api';
import { round2 } from './canonical.mjs';

const SQL = readFileSync('docs/examples/query-by-property.sql', 'utf8');
const PM25 = 'http://vocab.nerc.ac.uk/collection/P07/current/YUDG9DXK/';
const errors = [];
const golden = 'fixtures/golden';
const columnsOf = new Map(readdirSync('templates', { recursive: true }).filter((n) => n.endsWith('.json')).map((n) => {
  const bytes = readFileSync(join('templates', n));
  return [createHash('sha256').update(bytes).digest('hex'), JSON.parse(bytes).item_assets.data['table:columns']];
}));

const connection = await (await DuckDBInstance.create()).connect();
const setVariable = (sql, name, value) => {
  const line = new RegExp(`^SET VARIABLE ${name} = '.*';$`, 'm');
  if (!line.test(sql)) throw new Error(`the example does not set ${name}`);
  return sql.replace(line, () => `SET VARIABLE ${name} = '${value}';`);
};
const query = async (sql) => (await connection.runAndReadAll(sql)).getRowObjectsJson();

// property to the statistics the Items give, one entry per Thing and column.
const expected = new Map();
for (const name of readdirSync(golden, { recursive: true }).filter((n) => n.endsWith('.json'))) {
  const item = JSON.parse(readFileSync(join(golden, name), 'utf8'));
  const path = join(golden, name.replace(/\.json$/, '.parquet'));
  const [{ thing, template }] = await query(`SELECT decode(value)::JSON->>'$.thing.id' AS thing,
    decode(value)::JSON->>'$.template.sha256' AS template FROM parquet_kv_metadata('${path}') WHERE decode(key) = 'opensensor'`);
  const { 'table:row_count': rows, 'table:columns': columns } = item.assets.data;
  for (const { name: column, statistics } of columns) {
    const { 'opensensor:property': property, 'opensensor:procedure': procedure, unit } = columnsOf.get(template).find((c) => c.name === column);
    if (!property) continue;
    if (!expected.has(property)) expected.set(property, []);
    expected.get(property).push({ thing, column, procedure, unit, rows, statistics });
  }
}

let compared = 0;
for (const [property, entries] of expected) {
  const result = await query(setVariable(SQL, 'property', property));
  // One row for each column and no other, so two sensors of one property never merge.
  if (result.filter((r) => r.column_name !== null).length !== entries.length) {
    errors.push(`${property} gives ${result.length} rows for ${entries.length} columns`);
  }
  for (const { thing, column, procedure, unit, rows, statistics } of entries) {
    // Every golden file lies in one UTC hour, so each column gives one row.
    const got = result.filter((r) => r.thing === thing && r.column_name === column);
    const percent = got.length === 1 ? round2((100 * Number(got[0].valid_rows)) / rows) : undefined;
    if (got.length !== 1 || Number(got[0].row_count) !== rows || percent !== statistics.valid_percent
      || got[0].unit !== (unit ?? null) || got[0].procedure !== procedure
      || Math.abs((got[0].mean ?? 0) - (statistics.mean ?? 0)) > 0.0051) {
      errors.push(`${property} of ${thing} ${column} gives ${JSON.stringify(got)}, the Item has ${JSON.stringify({ procedure, unit, rows, ...statistics })}`);
    }
    compared += 1;
  }
}

// The point of the example, one property under several column names in one result.
const pm25 = await query(SQL);
const names = new Set(pm25.map((r) => r.column_name));
if (!SQL.includes(PM25) || [...names].sort().join() !== 'pm25_atmospheric_ug_m3,pm25_mass_ug_m3,sps30_pm25_mass_ug_m3') {
  errors.push(`the PM2.5 example gives the columns ${[...names]}`);
}
// Three sensors of one board measure PM2.5. Each has its own row, told apart by procedure, with a mean of its own.
const sensors = pm25.filter((r) => r.board === 'waveshare-esp32-s3-sim7670g');
if (sensors.map((r) => r.procedure).sort().join() !== 'pms5003t,sen63c,sps30' || new Set(sensors.map((r) => r.mean)).size !== 3) {
  errors.push(`the three PM2.5 sensors of one board do not stay apart, ${JSON.stringify(sensors)}`);
}
// A file whose template is missing stays visible, with no column name and no value.
const partial = await query(setVariable(SQL, 'templates', 'templates/m5stack-cores3/*.json'));
if (partial.length !== 3 || partial.filter((r) => r.column_name === null && r.mean === null && Number(r.valid_rows) === 0).length !== 2) {
  errors.push(`files with no template do not stay in the result, ${JSON.stringify(partial)}`);
}

// A copy repeats rows under another name of either form, and a template can sit in two folders. Neither counts twice.
const once = JSON.stringify(await query(SQL));
const copies = mkdtempSync(join(tmpdir(), 'check-query-'));
try {
  cpSync(golden, join(copies, 'data'), { recursive: true });
  for (const name of readdirSync(golden, { recursive: true }).filter((n) => n.endsWith('.parquet'))) {
    cpSync(join(golden, name), join(copies, 'data', name.replace(/-0\.parquet$|\.parquet$/, (end) => (end === '.parquet' ? '_02.parquet' : '-1.parquet'))));
  }
  for (const folder of ['templates-a', 'templates-b']) cpSync('templates', join(copies, folder), { recursive: true });
  // The geometry column is a SHOULD, so a store may have none.
  for (const [i, name] of readdirSync(golden, { recursive: true }).filter((n) => n.endsWith('.parquet')).entries()) {
    const path = join(golden, name);
    const [{ footer }] = await query(`SELECT decode(value) AS footer FROM parquet_kv_metadata('${path}') WHERE decode(key) = 'opensensor'`);
    await connection.run(`COPY (SELECT * EXCLUDE (geometry) FROM '${path}') TO '${join(copies, `flat-${i}.parquet`)}'
      (FORMAT parquet, KV_METADATA {opensensor: '${footer.replaceAll("'", "''")}'})`);
  }
  for (const [what, name, glob] of [['a store with no geometry column', 'data', 'flat-*.parquet'], ['a copy of every file', 'data', 'data/*/*.parquet'], ['a template in two folders', 'templates', 'templates-*/*/*.json']]) {
    const got = JSON.stringify(await query(setVariable(SQL, name, join(copies, glob))));
    if (got !== once) errors.push(`${what} changes the result to ${got}`);
  }
} finally {
  rmSync(copies, { recursive: true });
}

if (errors.length > 0) {
  for (const e of errors) console.error(e);
  process.exit(1);
}
console.log(`Query OK, ${expected.size} properties, ${compared} columns match their Items`);
