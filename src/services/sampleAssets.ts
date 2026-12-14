/**
 * Locally generated sample content (no network): a demo photo for trying the
 * tools. (Watermark logos are the bundled brand logos, see features/brand.)
 */

function makeCanvas(w: number, h: number): HTMLCanvasElement | OffscreenCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

async function toBlob(c: HTMLCanvasElement | OffscreenCanvas, type: string, quality?: number): Promise<Blob> {
  if ('convertToBlob' in c) return c.convertToBlob({ type, quality });
  return new Promise((resolve, reject) =>
    (c as HTMLCanvasElement).toBlob((b) => (b ? resolve(b) : reject(new Error('encode failed'))), type, quality),
  );
}

/** A landscape demo photo (2400×1600 JPEG). */
export async function createSamplePhoto(variant = 0): Promise<File> {
  const W = 2400;
  const H = 1600;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d') as CanvasRenderingContext2D;
  const palettes = [
    ['#0b1b3a', '#2f6bff', '#ffb36b', '#1c2b4a', '#122036'],
    ['#2a0f3a', '#c2477a', '#ffd38a', '#3a1d48', '#24112f'],
    ['#06283d', '#1f8a9e', '#f6e7a1', '#0f3b4f', '#082331'],
  ];
  const [deep, mid, glow, hill1, hill2] = palettes[variant % palettes.length];
  const sky = ctx.createLinearGradient(0, 0, 0, H * 0.65);
  sky.addColorStop(0, deep);
  sky.addColorStop(0.6, mid);
  sky.addColorStop(1, glow);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  const sun = ctx.createRadialGradient(W * 0.68, H * 0.52, 10, W * 0.68, H * 0.52, 260);
  sun.addColorStop(0, 'rgba(255,248,220,1)');
  sun.addColorStop(0.35, 'rgba(255,220,150,0.9)');
  sun.addColorStop(1, 'rgba(255,200,120,0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, W, H);

  const ridge = (base: number, amp: number, color: string, seed: number) => {
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 20) {
      const y = base + Math.sin(x / 260 + seed) * amp + Math.sin(x / 90 + seed * 2) * amp * 0.25;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  };
  ridge(H * 0.6, 70, hill1, 1.3);
  ridge(H * 0.7, 50, hill2, 2.1);

  const water = ctx.createLinearGradient(0, H * 0.78, 0, H);
  water.addColorStop(0, 'rgba(47,107,255,0.55)');
  water.addColorStop(1, 'rgba(11,27,58,0.95)');
  ctx.fillStyle = water;
  ctx.fillRect(0, H * 0.78, W, H * 0.22);
  ctx.fillStyle = 'rgba(255,236,190,0.35)';
  for (let i = 0; i < 18; i++) ctx.fillRect(W * 0.6 + Math.sin(i) * 60, H * 0.8 + i * 16, 260 - i * 10, 4);

  const blob = await toBlob(c, 'image/jpeg', 0.9);
  return new File([blob], `sample-landscape-${variant + 1}.jpg`, { type: 'image/jpeg', lastModified: Date.now() });
}
