// Generates the extension's PNG icons without image dependencies (raw PNG via zlib).
// Design: navy rounded square, cyan shield outline, blue memory chip.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'apps', 'extension', 'public', 'icons');
mkdirSync(out, { recursive: true });

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, pixel) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixel(x, y);
      const i = y * (size * 4 + 1) + 1 + x * 4;
      raw[i] = r;
      raw[i + 1] = g;
      raw[i + 2] = b;
      raw[i + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const BG = [13, 23, 48];
const CYAN = [34, 211, 238];
const BLUE = [59, 130, 246];

// Signed distance to the shield shape in unit coordinates (0..1).
function shieldDist(u, v) {
  // Top: flat-ish band from v=0.18; sides straight to v=0.55; bottom: converges to point at v=0.88.
  const half = v < 0.55 ? 0.33 : 0.33 * Math.max(0, (0.88 - v) / 0.33);
  const dx = Math.abs(u - 0.5) - half;
  const dy = Math.max(0.18 - v, v - 0.88);
  return Math.max(dx, dy);
}

function render(size) {
  const ss = 4; // supersampling
  return png(size, (x, y) => {
    let acc = [0, 0, 0, 0];
    for (let sy = 0; sy < ss; sy++) {
      for (let sx = 0; sx < ss; sx++) {
        const u = (x + (sx + 0.5) / ss) / size;
        const v = (y + (sy + 0.5) / ss) / size;
        // Rounded square background.
        const r = 0.22;
        const qx = Math.max(Math.abs(u - 0.5) - (0.5 - r), 0);
        const qy = Math.max(Math.abs(v - 0.5) - (0.5 - r), 0);
        let color = null;
        if (Math.hypot(qx, qy) <= r) color = BG;
        const d = shieldDist(u, v);
        const stroke = size <= 16 ? 0.07 : 0.05;
        if (color && Math.abs(d) < stroke) color = CYAN;
        // Memory chip.
        if (color && Math.abs(u - 0.5) < 0.15 && Math.abs(v - 0.5) < 0.11 && !(Math.abs(u - 0.5) < 0.09 && Math.abs(v - 0.5) < 0.05)) color = BLUE;
        if (color) {
          acc[0] += color[0];
          acc[1] += color[1];
          acc[2] += color[2];
          acc[3] += 255;
        }
      }
    }
    const n = ss * ss;
    const a = acc[3] / n;
    return a === 0 ? [0, 0, 0, 0] : [acc[0] / (acc[3] / 255), acc[1] / (acc[3] / 255), acc[2] / (acc[3] / 255), a].map(Math.round);
  });
}

for (const size of [16, 32, 48, 128]) {
  writeFileSync(join(out, `icon-${size}.png`), render(size));
}
console.log(`Icons written to ${out}`);
