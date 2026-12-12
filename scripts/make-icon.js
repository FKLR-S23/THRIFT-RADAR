#!/usr/bin/env node
'use strict';

// Generates build/icon.png (512x512) from the same radar glyph used in the
// sidebar (see src/renderer/js/icons.js). Pure Node: no image libraries.
// electron-builder converts this PNG to the Windows .ico at build time.
//
//   node scripts/make-icon.js

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const SIZE = 512;
const SS = 4; // supersampling per axis (anti-aliasing)
const BG = [20, 20, 22];
const BORDER = [44, 43, 40];
const BRASS = [195, 169, 120];

// Glyph lives in a 24x24 box (like the SVG); map it to the canvas.
const UNIT = 17; // pixels per glyph unit
const STROKE = 1.7 / 2; // half stroke width, glyph units
const CENTER = 12;
const toGlyph = (px) => (px - SIZE / 2) / UNIT + CENTER;

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

// Arc of radius r around the centre covering everything except the
// top-right quadrant (angles in (-90deg, 0deg) in screen coordinates).
function arcDist(px, py, r) {
  const dx = px - CENTER;
  const dy = py - CENTER;
  const a = Math.atan2(dy, dx);
  if (!(a > -Math.PI / 2 && a < 0)) return Math.abs(Math.hypot(dx, dy) - r);
  const top = Math.hypot(px - CENTER, py - (CENTER - r));
  const right = Math.hypot(px - (CENTER + r), py - CENTER);
  return Math.min(top, right);
}

function glyphHit(gx, gy) {
  if (Math.hypot(gx - CENTER, gy - CENTER) <= 1.35) return true;
  if (segDist(gx, gy, CENTER, CENTER, 19, 5) <= STROKE) return true;
  if (arcDist(gx, gy, 9) <= STROKE) return true;
  if (arcDist(gx, gy, 5) <= STROKE) return true;
  return false;
}

// Rounded square background with a 1px-ish border.
const RADIUS = SIZE * 0.22;
function roundedInside(x, y, inset) {
  const lo = inset;
  const hi = SIZE - inset;
  const r = RADIUS - inset;
  const cx = Math.min(Math.max(x, lo + r), hi - r);
  const cy = Math.min(Math.max(y, lo + r), hi - r);
  return Math.hypot(x - cx, y - cy) <= r && x >= lo && x <= hi && y >= lo && y <= hi;
}

const pixels = Buffer.alloc(SIZE * SIZE * 4);
for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    let r = 0;
    let g = 0;
    let b = 0;
    let a = 0;
    for (let sy = 0; sy < SS; sy++) {
      for (let sx = 0; sx < SS; sx++) {
        const fx = x + (sx + 0.5) / SS;
        const fy = y + (sy + 0.5) / SS;
        if (!roundedInside(fx, fy, 8)) continue;
        let c = roundedInside(fx, fy, 14) ? BG : BORDER;
        if (glyphHit(toGlyph(fx), toGlyph(fy))) c = BRASS;
        r += c[0];
        g += c[1];
        b += c[2];
        a += 255;
      }
    }
    const n = SS * SS;
    const i = (y * SIZE + x) * 4;
    const cov = a / 255;
    pixels[i] = cov ? Math.round(r / cov) : 0;
    pixels[i + 1] = cov ? Math.round(g / cov) : 0;
    pixels[i + 2] = cov ? Math.round(b / cov) : 0;
    pixels[i + 3] = Math.round(a / n);
  }
}

// --- minimal PNG encoder -------------------------------------------------
const CRC_TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA
const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE);
for (let y = 0; y < SIZE; y++) {
  raw[y * (SIZE * 4 + 1)] = 0; // filter: none
  pixels.copy(raw, y * (SIZE * 4 + 1) + 1, y * SIZE * 4, (y + 1) * SIZE * 4);
}
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);

const out = path.join(__dirname, '..', 'build', 'icon.png');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, png);
console.log(`Wrote ${path.relative(process.cwd(), out)} (${png.length} bytes)`);
