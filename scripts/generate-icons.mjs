// Generates the PWA icons in public/icons from vector drawing code.
// Run with: npm run icons   (uses @napi-rs/canvas, a dev dependency)
import { createCanvas } from '@napi-rs/canvas';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
mkdirSync(out, { recursive: true });

const NAVY = '#0b1b3a';
const BLUE = '#2f6bff';

/** Draw the mark on a 64-unit grid, scaled to `size`. `pad` shrinks it for maskable icons. */
function draw(size, { maskable = false, rounded = true } = {}) {
  const c = createCanvas(size, size);
  const ctx = c.getContext('2d');
  const s = size / 64;
  ctx.fillStyle = NAVY;
  if (maskable || !rounded) ctx.fillRect(0, 0, size, size);
  else {
    ctx.beginPath();
    ctx.roundRect(0, 0, size, size, 15 * s);
    ctx.fill();
  }
  ctx.save();
  if (maskable) {
    // Keep the mark inside the 80% safe zone.
    ctx.translate(size * 0.14, size * 0.14);
    ctx.scale(0.72, 0.72);
  }
  ctx.scale(s, s);
  // "P"
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.moveTo(20, 50);
  ctx.lineTo(20, 14);
  ctx.lineTo(35.5, 14);
  ctx.bezierCurveTo(43, 14, 48, 18.8, 48, 26);
  ctx.bezierCurveTo(48, 33.2, 43, 38, 35.5, 38);
  ctx.lineTo(28, 38);
  ctx.lineTo(28, 50);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = NAVY;
  ctx.beginPath();
  ctx.moveTo(28, 21.5);
  ctx.lineTo(35, 21.5);
  ctx.bezierCurveTo(38, 21.5, 40, 23.3, 40, 26);
  ctx.bezierCurveTo(40, 28.7, 38, 30.5, 35, 30.5);
  ctx.lineTo(28, 30.5);
  ctx.closePath();
  ctx.fill();
  // blue badge with check
  ctx.fillStyle = BLUE;
  ctx.beginPath();
  ctx.arc(47, 47, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(43.5, 47);
  ctx.lineTo(45.9, 49.4);
  ctx.lineTo(50.5, 44.6);
  ctx.stroke();
  ctx.restore();
  return c.toBuffer('image/png');
}

writeFileSync(join(out, 'icon-192.png'), draw(192));
writeFileSync(join(out, 'icon-512.png'), draw(512));
writeFileSync(join(out, 'maskable-512.png'), draw(512, { maskable: true }));
writeFileSync(join(out, 'apple-touch-icon.png'), draw(180, { rounded: false }));

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="15" fill="${NAVY}"/><path d="M20 50V14h15.5C43 14 48 18.8 48 26s-5 12-12.5 12H28v12z" fill="#fff"/><path d="M28 21.5h7c3 0 5 1.8 5 4.5s-2 4.5-5 4.5h-7z" fill="${NAVY}"/><circle cx="47" cy="47" r="8" fill="${BLUE}"/><path d="M43.5 47l2.4 2.4 4.6-4.8" stroke="#fff" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>\n`;
writeFileSync(join(out, 'favicon.svg'), svg);
console.log('Icons written to', out);
