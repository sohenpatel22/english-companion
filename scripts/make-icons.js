import { writeFileSync } from "node:fs";
import { deflateSync, crc32 } from "node:zlib";

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(size) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const bubble = ((u - 0.5) / 0.3) ** 2 + ((v - 0.47) / 0.25) ** 2 <= 1 ||
        (v > 0.62 && v < 0.8 && u > 0.32 && u < 0.32 + (0.8 - v));
      const dot = [0.37, 0.5, 0.63].some((cx) => Math.hypot(u - cx, v - 0.47) < 0.045);
      raw.set(bubble && !dot ? [255, 255, 255] : [15, 118, 110], y * (size * 3 + 1) + 1 + x * 3);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0)),
  ]);
}

for (const size of [192, 512]) writeFileSync(new URL(`../public/icon-${size}.png`, import.meta.url), png(size));
