import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, posix, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const distDir = resolve(rootDir, 'dist');
const releaseDir = resolve(rootDir, 'release');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function toDosDateTime(date) {
  const year = Math.max(1980, date.getUTCFullYear());
  const dosDate =
    ((year - 1980) << 9) | ((date.getUTCMonth() + 1) << 5) | date.getUTCDate();
  const dosTime =
    (date.getUTCHours() << 11) |
    (date.getUTCMinutes() << 5) |
    Math.floor(date.getUTCSeconds() / 2);
  return { dosDate, dosTime };
}

function collectFiles(dir) {
  const results = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = resolve(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(fullPath));
    } else if (entry.isFile()) {
      results.push(fullPath);
    }
  }
  return results;
}

function createZipBuffer(baseDir, filePaths) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  // Fixed deterministic timestamp (2025-01-01 00:00:00 UTC) for reproducible archives
  const { dosDate, dosTime } = toDosDateTime(new Date('2025-01-01T00:00:00Z'));

  const entries = filePaths
    .map((fullPath) => ({
      fullPath,
      archivePath: relative(baseDir, fullPath).split(sep).join(posix.sep),
    }))
    .sort((a, b) => a.archivePath.localeCompare(b.archivePath));

  for (const { fullPath, archivePath } of entries) {
    const nameBuf = Buffer.from(archivePath, 'utf8');
    const rawData = readFileSync(fullPath);
    const compressed = deflateRawSync(rawData, { level: 9 });
    const useStore = compressed.length >= rawData.length;
    const payload = useStore ? rawData : compressed;
    const method = useStore ? 0 : 8;
    const checksum = crc32(rawData);

    // Local file header (30 bytes + filename)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // signature
    localHeader.writeUInt16LE(20, 4); // version needed (2.0)
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(rawData.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra length

    localParts.push(localHeader, nameBuf, payload);

    // Central directory header (46 bytes + filename)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // signature
    centralHeader.writeUInt16LE((3 << 8) | 20, 4); // Unix + PKZIP 2.0
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 filename flag
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(rawData.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra length
    centralHeader.writeUInt16LE(0, 32); // comment length
    centralHeader.writeUInt16LE(0, 34); // disk number start
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE((0o100644 << 16) >>> 0, 38); // regular file -rw-r--r--
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralDirBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // EOCD signature
  eocd.writeUInt16LE(0, 4); // disk number
  eocd.writeUInt16LE(0, 6); // disk with central dir
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDirBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20); // comment length

  return Buffer.concat([...localParts, centralDirBuf, eocd]);
}

export function validateDistManifest(manifest) {
  const { version } = manifest;
  const parts = typeof version === 'string' ? version.split('.') : [];
  if (
    parts.length > 4 ||
    !parts.every((part) => /^(0|[1-9]\d{0,4})$/.test(part) && Number(part) <= 65535) ||
    !parts.some((part) => Number(part) > 0)
  ) {
    throw new Error(`Invalid manifest.json version: "${version}"`);
  }

  const requiredPaths = new Set();
  if (manifest.background?.service_worker) {
    requiredPaths.add(manifest.background.service_worker);
  }
  if (manifest.action?.default_popup) {
    requiredPaths.add(manifest.action.default_popup);
  }
  if (manifest.options_ui?.page) {
    requiredPaths.add(manifest.options_ui.page);
  }
  for (const iconPath of Object.values(manifest.icons ?? {})) {
    requiredPaths.add(iconPath);
  }
  for (const iconPath of Object.values(manifest.action?.default_icon ?? {})) {
    requiredPaths.add(iconPath);
  }
  for (const cs of manifest.content_scripts ?? []) {
    for (const jsPath of cs.js ?? []) requiredPaths.add(jsPath);
    for (const cssPath of cs.css ?? []) requiredPaths.add(cssPath);
  }

  for (const relPath of requiredPaths) {
    const target = resolve(distDir, relPath);
    if (!existsSync(target) || !statSync(target).isFile()) {
      throw new Error(`Missing build asset referenced by manifest.json: ${relPath}`);
    }
  }
}

export function packageExtension() {
  const manifestPath = resolve(distDir, 'manifest.json');
  if (!existsSync(manifestPath)) {
    throw new Error('dist/manifest.json not found. Run `npm run build` before packaging.');
  }

  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  validateDistManifest(manifest);

  const version = manifest.version;
  const zipFileName = `HNTranslate-v${version}.zip`;
  const shaFileName = `${zipFileName}.sha256`;

  if (existsSync(releaseDir)) {
    rmSync(releaseDir, { recursive: true, force: true });
  }
  mkdirSync(releaseDir, { recursive: true });

  const files = collectFiles(distDir);
  const zipBuf = createZipBuffer(distDir, files);
  const zipPath = resolve(releaseDir, zipFileName);
  writeFileSync(zipPath, zipBuf);

  const sha256 = createHash('sha256').update(zipBuf).digest('hex');
  const shaPath = resolve(releaseDir, shaFileName);
  writeFileSync(shaPath, `${sha256}  ${zipFileName}\n`, 'utf8');

  console.log(`Packaged ${files.length} files -> release/${zipFileName} (${zipBuf.length} bytes)`);
  console.log(`SHA-256: ${sha256}`);

  return { version, zipPath, shaPath, zipFileName, shaFileName, sha256 };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    packageExtension();
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
}
