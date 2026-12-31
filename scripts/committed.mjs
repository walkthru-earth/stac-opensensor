// Compares a rebuilt file with the committed one, so a rebuild gives the same result on every platform.
// Two things differ between machines and mean nothing. The CPU changes the last bits of an H3 coordinate, since Math.sin
// and its kin round differently on arm64 and x64. The zlib of the Node build changes the compressed bytes of a PNG.
import { existsSync, readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { parquetReadObjects } from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import { differences } from './canonical.mjs';
import { PNG_SIGNATURE, crc32 } from './portolan.mjs';

// The chunks of a PNG file, with its image data inflated. It throws on a wrong checksum and on any byte that is not the image.
export const pngChunks = (png) => {
  if (!png.subarray(0, 8).equals(PNG_SIGNATURE)) throw new Error('not a PNG file');
  const chunks = [];
  for (let at = 8; at < png.length;) {
    if (at + 12 > png.length) throw new Error('a PNG chunk is cut short');
    const end = at + 8 + png.readUInt32BE(at);
    if (end + 4 > png.length) throw new Error('a PNG chunk is cut short');
    const type = png.toString('latin1', at + 4, at + 8);
    if (crc32(png.subarray(at + 4, end)) !== png.readUInt32BE(end)) throw new Error(`the ${type} chunk has a wrong checksum`);
    let body = png.subarray(at + 8, end);
    if (type === 'IDAT') {
      const { buffer, engine } = inflateSync(body, { info: true });
      if (engine.bytesWritten !== body.length) throw new Error('the IDAT chunk has bytes after the image data');
      body = buffer;
    }
    chunks.push({ type, body });
    at = end + 4;
  }
  return chunks;
};

// Where a PNG differs from the rebuilt one. Everything counts but the way the image data is compressed.
export const pngDifferences = (built, png) => {
  try {
    const [want, got] = [pngChunks(built), pngChunks(png)];
    const names = (chunks) => chunks.map((c) => c.type).join(' ');
    if (names(want) !== names(got)) return [`its chunks are ${names(got)}, not ${names(want)}`];
    return want.flatMap(({ type, body }, i) => (body.equals(got[i].body) ? [] : [`its ${type} chunk holds other data`]));
  } catch (error) {
    return [error.message];
  }
};

// The rebuilt document with each committed number that is the same under the canonical rules. Only a geometry, a bbox and
// a spatial extent have a tolerance there, so every other change is kept. A committed file with an edit inside the
// tolerance stays as it is. Delete the file first to write it fresh.
export const keepDigits = (built, committed, path = '') => {
  if (typeof built === 'number' && typeof committed === 'number') {
    return differences(built, committed, path).length === 0 ? committed : built;
  }
  if (Array.isArray(built)) {
    if (!Array.isArray(committed) || built.length !== committed.length) return built;
    return built.map((v, i) => keepDigits(v, committed[i], `${path}[${i}]`));
  }
  if (built && committed && typeof built === 'object' && typeof committed === 'object') {
    return Object.fromEntries(Object.entries(built)
      .map(([k, v]) => [k, Object.hasOwn(committed, k) ? keepDigits(v, committed[k], `${path}.${k}`) : v]));
  }
  return built;
};

// A committed file that is not JSON, such as one with merge conflict markers, has nothing to keep.
const parsed = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

// What a rebuild writes to a path that may already hold the same document or picture.
export const settled = (path, body) => {
  if (!existsSync(path)) return body;
  const committed = readFileSync(path);
  if (path.endsWith('.png')) return pngDifferences(body, committed).length === 0 ? committed : body;
  if (path.endsWith('.json')) return `${JSON.stringify(keepDigits(JSON.parse(body), parsed(committed)), null, 2)}\n`;
  return body;
};

// The points of a geometry column, each as the committed Parquet file has it when it is the same. It settles the points and
// not the file, so equal points give an equal file, and its checksum in the Item stays too.
export const settledPoints = async (path, points) => {
  if (!existsSync(path)) return points;
  const bytes = readFileSync(path);
  const file = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  let committed;
  try {
    committed = (await parquetReadObjects({ file, columns: ['geometry'], compressors })).map((row) => row.geometry);
  } catch {
    return points; // Not a Parquet file with a geometry, so there is nothing to keep.
  }
  return keepDigits(points, committed, '.geometry');
};
