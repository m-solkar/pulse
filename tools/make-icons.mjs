// Draws the app icons as PNG files with no dependencies. Run: node tools/make-icons.mjs
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'icons');
fs.mkdirSync(out, { recursive: true });

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };

// Pulse line through the icon, in units of the icon size.
const PTS = [[0.14, 0.52], [0.34, 0.52], [0.42, 0.3], [0.54, 0.74], [0.62, 0.52], [0.86, 0.52]];
function dist(px, py) {
  let best = 9;
  for (let i = 0; i < PTS.length - 1; i++) {
    const [ax, ay] = PTS[i]; const [bx, by] = PTS[i + 1];
    const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
    best = Math.min(best, Math.hypot(px - (ax + t * (bx - ax)), py - (ay + t * (by - ay))));
  }
  return best;
}
function png(size) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const d = dist((x + 0.5) / size, (y + 0.5) / size);
      const a = Math.max(0, Math.min(1, (0.045 - d) * size * 0.5 + 0.5)); // soft edge
      const bg = [10 + 12 * (1 - y / size), 12 + 14 * (1 - y / size), 15 + 6 * (1 - y / size)];
      const fg = [198, 244, 50];
      const o = y * (size * 3 + 1) + 1 + x * 3;
      for (let k = 0; k < 3; k++) raw[o + k] = Math.round(bg[k] + (fg[k] - bg[k]) * a);
    }
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
for (const s of [180, 192, 512]) fs.writeFileSync(path.join(out, `icon-${s}.png`), png(s));
fs.writeFileSync(path.join(out, 'icon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#0a0c0f"/><polyline points="${PTS.map(([x, y]) => `${x * 100},${y * 100}`).join(' ')}" fill="none" stroke="#c6f432" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></svg>\n`);
console.log('icons written to', out);
