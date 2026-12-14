// Trims transparent padding around a logo PNG (keeps a small safety margin).
// Usage: node scripts/trim-logo.mjs <input.png> <output.png> [padPx=4]
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { readFileSync, writeFileSync } from 'node:fs';

const [input, output, padArg] = process.argv.slice(2);
if (!input || !output) {
  console.error('Usage: node scripts/trim-logo.mjs <input.png> <output.png> [padPx]');
  process.exit(1);
}
const pad = Number(padArg ?? 4);
const img = await loadImage(readFileSync(input));
const src = createCanvas(img.width, img.height);
const sctx = src.getContext('2d');
sctx.drawImage(img, 0, 0);
const d = sctx.getImageData(0, 0, img.width, img.height).data;
let minX = img.width, minY = img.height, maxX = -1, maxY = -1;
for (let y = 0; y < img.height; y++) {
  for (let x = 0; x < img.width; x++) {
    if (d[(y * img.width + x) * 4 + 3] > 4) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
}
if (maxX < 0) throw new Error('Image is fully transparent');
minX = Math.max(0, minX - pad);
minY = Math.max(0, minY - pad);
maxX = Math.min(img.width - 1, maxX + pad);
maxY = Math.min(img.height - 1, maxY + pad);
const w = maxX - minX + 1;
const h = maxY - minY + 1;
const out = createCanvas(w, h);
out.getContext('2d').drawImage(src, minX, minY, w, h, 0, 0, w, h);
writeFileSync(output, out.toBuffer('image/png'));
console.log(`${input} ${img.width}x${img.height} -> ${output} ${w}x${h}`);
