import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';
import { constants, link, lstat, open, realpath, unlink } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Timestamp } from 'firebase-admin/firestore';

// None of the CLI's messages may include names, UIDs, paths or cloud error bodies.
export class OperatorError extends Error {}
export function ensure(ok, message = 'Invalid archive contents.') {
  if (!ok) throw new OperatorError(message);
}

const magic = Buffer.from('GALO-SPARK-1\n');
const maximum = 64 * 1024 * 1024;

// Explicit tags make every map (including keys named "bytes" or "time") round-trip.
export function encode(value) {
  if (value instanceof Timestamp) return ['time', value.seconds, value.nanoseconds];
  if (Buffer.isBuffer(value)) return ['bytes', value.toString('base64')];
  if (Array.isArray(value)) return ['list', value.map(encode)];
  if (value !== null && typeof value === 'object') {
    ensure(Object.getPrototypeOf(value) === Object.prototype, 'Unsupported Firestore value.');
    return ['map', Object.keys(value).sort().map(key => [key, encode(value[key])])];
  }
  ensure(value === null || typeof value === 'boolean' || typeof value === 'string' ||
    Number.isSafeInteger(value), 'Unsupported Firestore value.');
  return value;
}

function decode(value) {
  if (!Array.isArray(value)) {
    ensure(value === null || typeof value === 'boolean' || typeof value === 'string' || Number.isSafeInteger(value));
    return value;
  }
  const [tag, data, nanos] = value;
  if (tag === 'time') {
    ensure(value.length === 3 && Number.isInteger(data) && Number.isInteger(nanos));
    return new Timestamp(data, nanos);
  }
  ensure(value.length === 2);
  if (tag === 'bytes') {
    ensure(typeof data === 'string');
    const bytes = Buffer.from(data, 'base64');
    ensure(bytes.toString('base64') === data);
    return bytes;
  }
  ensure(Array.isArray(data));
  if (tag === 'list') return data.map(decode);
  ensure(tag === 'map');
  return Object.fromEntries(data.map(([key, item], index) => {
    ensure(typeof key === 'string' && key !== '__proto__' && (index === 0 || data[index - 1][0] < key));
    return [key, decode(item)];
  }));
}

export function seal(snapshot, key) {
  const plain = Buffer.from(JSON.stringify(encode(snapshot)));
  ensure(plain.length < maximum - 128, 'Household exceeds the local backup limit. No backup written.');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(magic);
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([magic, iv, encrypted, cipher.getAuthTag()]);
}

export function unseal(archive, key) {
  try {
    ensure(archive.length < maximum && archive.subarray(0, magic.length).equals(magic));
    const start = magic.length + 12;
    const decipher = createDecipheriv('aes-256-gcm', key, archive.subarray(magic.length, start));
    decipher.setAAD(magic);
    decipher.setAuthTag(archive.subarray(-16));
    const plain = Buffer.concat([decipher.update(archive.subarray(start, -16)), decipher.final()]);
    return decode(JSON.parse(plain.toString('utf8')));
  } catch {
    throw new OperatorError('Cannot verify archive. Check the file and encryption key.');
  }
}

const repo = fileURLToPath(new URL('../../', import.meta.url));
const privateMode = 'Use a private directory outside the checkout (0700), with private files (0600).';
function own(stat) {
  return stat.uid === process.getuid() && (stat.mode & 0o077) === 0;
}

async function privateDirectory(path) {
  ensure(path && isAbsolute(path), privateMode);
  const dir = await realpath(path);
  const info = await lstat(path);
  ensure(relative(repo, dir).startsWith('..' + sep) && info.isDirectory() && own(info), privateMode);
  return dir;
}

export async function privateRead(path, key = false) {
  ensure(path && isAbsolute(path), privateMode);
  await privateDirectory(dirname(path));
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const details = await file.stat();
    ensure(details.isFile() && own(details) && details.nlink === 1, privateMode);
    ensure(key ? details.size === 32 : details.size < maximum, 'Invalid key or archive size.');
    return await file.readFile();
  } finally {
    await file.close();
  }
}

export async function writeArchive(directory, keyFile, snapshot) {
  const dir = await privateDirectory(directory);
  ensure(await realpath(dirname(keyFile)) !== dir, 'Keep the encryption key separate from the archives.');
  const key = await privateRead(keyFile, true);
  const data = seal(snapshot, key);
  const id = randomUUID();
  const path = join(dir, '.' + id + '.tmp');
  const stamp = new Date().toISOString().replaceAll(':', '-');
  const target = join(dir, stamp + '-' + id + '.galo');
  const file = await open(path, 'wx', 0o600);
  try {
    await file.writeFile(data);
    await file.sync();
    await file.close();
    // Verify the actual stored bytes before making the backup visible.
    const stored = await privateRead(path);
    ensure(stored.equals(data), 'Stored archive failed verification.');
    unseal(stored, key);
    await link(path, target); // create-only, even if a name collision occurs
  } finally {
    await file.close();
    await unlink(path);
  }
  return target;
}
