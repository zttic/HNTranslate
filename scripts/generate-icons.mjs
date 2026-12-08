import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { deflateSync } from 'node:zlib';

// Minimal zero-dependency PNG encoder for crisp HN-themed icons (#ff6600 background with white "Y/译" mark)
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

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function createPng(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const radius = size * 0.18;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter type 0
    for (let x = 0; x < size; x++) {
      const px = rowStart + 1 + x * 4;

      // Rounded square mask
      let dx = 0;
      let dy = 0;
      if (x < radius) dx = radius - x;
      else if (x >= size - radius) dx = x - (size - radius - 1);
      if (y < radius) dy = radius - y;
      else if (y >= size - radius) dy = y - (size - radius - 1);
      const outside = dx * dx + dy * dy > radius * radius;

      if (outside) {
        raw[px] = 0;
        raw[px + 1] = 0;
        raw[px + 2] = 0;
        raw[px + 3] = 0;
        continue;
      }

      // Normalized coordinates [0, 1]
      const nx = (x + 0.5) / size;
      const ny = (y + 0.5) / size;

      // Draw crisp white "Y" + subtle translation bar motif
      const stroke = Math.max(0.085, 1.3 / size);
      const inLeftArm =
        ny >= 0.2 && ny <= 0.54 && Math.abs((nx - 0.25) - (ny - 0.2) * (0.25 / 0.34)) < stroke;
      const inRightArm =
        ny >= 0.2 && ny <= 0.54 && Math.abs((0.75 - nx) - (ny - 0.2) * (0.25 / 0.34)) < stroke;
      const inStem = ny >= 0.5 && ny <= 0.78 && Math.abs(nx - 0.5) < stroke * 0.9;
      const inUnderline = ny >= 0.83 && ny <= 0.89 && nx >= 0.26 && nx <= 0.74;

      if (inLeftArm || inRightArm || inStem || inUnderline) {
        // White
        raw[px] = 255;
        raw[px + 1] = 255;
        raw[px + 2] = 255;
        raw[px + 3] = 255;
      } else {
        // Hacker News Orange (#ff6600) with subtle vertical gradient
        const g = Math.round(102 - ny * 18);
        raw[px] = 255;
        raw[px + 1] = g;
        raw[px + 2] = 0;
        raw[px + 3] = 255;
      }
    }
  }

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

export function generateIcons(targetDir) {
  mkdirSync(targetDir, { recursive: true });
  for (const size of [16, 48, 128]) {
    writeFileSync(resolve(targetDir, `icon${size}.png`), createPng(size));
  }
}
