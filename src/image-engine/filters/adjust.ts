import type { Adjustments, FilterId } from '../types';

/** 3×4 colour matrix: rows produce R, G, B from [r, g, b, 1]. */
type Matrix = [number, number, number, number, number, number, number, number, number, number, number, number];

const IDENTITY: Matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

function saturationMatrix(s: number): Matrix {
  const lr = 0.2126 * (1 - s);
  const lg = 0.7152 * (1 - s);
  const lb = 0.0722 * (1 - s);
  return [lr + s, lg, lb, 0, lr, lg + s, lb, 0, lr, lg, lb + s, 0];
}

function contrastMatrix(c: number): Matrix {
  const t = 128 * (1 - c);
  return [c, 0, 0, t, 0, c, 0, t, 0, 0, c, t];
}

/** Compose a then b (b ∘ a). */
function multiply(b: Matrix, a: Matrix): Matrix {
  const out = new Array(12).fill(0) as Matrix;
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 4; col++) {
      let v = 0;
      for (let k = 0; k < 3; k++) v += b[row * 4 + k] * a[k * 4 + col];
      if (col === 3) v += b[row * 4 + 3];
      out[row * 4 + col] = v;
    }
  }
  return out;
}

const SEPIA: Matrix = [0.393, 0.769, 0.189, 0, 0.349, 0.686, 0.168, 0, 0.272, 0.534, 0.131, 0];

export const FILTERS: { id: FilterId; label: string }[] = [
  { id: 'none', label: 'Original' },
  { id: 'vivid', label: 'Vivid' },
  { id: 'warm', label: 'Warm' },
  { id: 'cool', label: 'Cool' },
  { id: 'sepia', label: 'Sepia' },
  { id: 'vintage', label: 'Vintage' },
  { id: 'fade', label: 'Fade' },
  { id: 'noir', label: 'Noir' },
];

export function filterMatrix(id: FilterId): Matrix {
  switch (id) {
    case 'vivid':
      return multiply(contrastMatrix(1.12), saturationMatrix(1.4));
    case 'warm':
      return [1.08, 0, 0, 6, 0, 1.01, 0, 2, 0, 0, 0.88, -4];
    case 'cool':
      return [0.9, 0, 0, -4, 0, 1.0, 0, 2, 0, 0, 1.1, 8];
    case 'sepia':
      return SEPIA;
    case 'vintage': {
      const s = blend(SEPIA, 0.45);
      return multiply([0.9, 0, 0, 22, 0, 0.88, 0, 18, 0, 0, 0.8, 14], s);
    }
    case 'fade':
      return multiply([0.82, 0, 0, 32, 0, 0.82, 0, 32, 0, 0, 0.82, 36], saturationMatrix(0.75));
    case 'noir':
      return multiply(contrastMatrix(1.35), saturationMatrix(0));
    default:
      return IDENTITY;
  }
}

function blend(m: Matrix, strength: number): Matrix {
  return m.map((v, i) => IDENTITY[i] + (v - IDENTITY[i]) * strength) as Matrix;
}

export function isNeutral(a: Adjustments): boolean {
  return (
    a.brightness === 0 &&
    a.contrast === 0 &&
    a.saturation === 0 &&
    a.sharpness === 0 &&
    !a.grayscale &&
    (a.filter === 'none' || a.filterStrength === 0)
  );
}

/** Build the colour matrix for every per-pixel colour adjustment. */
export function adjustmentMatrix(a: Adjustments): Matrix {
  let m: Matrix = IDENTITY;
  if (a.filter !== 'none' && a.filterStrength > 0) m = blend(filterMatrix(a.filter), a.filterStrength / 100);
  if (a.brightness !== 0) {
    const b = (a.brightness / 100) * 96;
    m = multiply([1, 0, 0, b, 0, 1, 0, b, 0, 0, 1, b], m);
  }
  if (a.contrast !== 0) {
    const c = a.contrast > 0 ? 1 + (a.contrast / 100) * 1.2 : 1 + a.contrast / 100;
    m = multiply(contrastMatrix(c), m);
  }
  const sat = a.grayscale ? 0 : 1 + a.saturation / 100;
  if (sat !== 1) m = multiply(saturationMatrix(Math.max(0, sat)), m);
  return m;
}

/**
 * Apply all adjustments in place on RGBA pixel data. Alpha is preserved.
 * Pure function: no canvas required (runs in workers and tests).
 */
export function applyAdjustments(data: Uint8ClampedArray, width: number, height: number, a: Adjustments): void {
  if (isNeutral(a)) return;
  const m = adjustmentMatrix(a);
  const colourChange = m.some((v, i) => Math.abs(v - IDENTITY[i]) > 1e-6);
  if (colourChange) {
    const [m0, m1, m2, m3, m4, m5, m6, m7, m8, m9, m10, m11] = m;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      data[i] = m0 * r + m1 * g + m2 * b + m3;
      data[i + 1] = m4 * r + m5 * g + m6 * b + m7;
      data[i + 2] = m8 * r + m9 * g + m10 * b + m11;
    }
  }
  if (a.sharpness > 0) sharpen(data, width, height, (a.sharpness / 100) * 1.6);
}

/** Unsharp mask with a 3×3 box blur: out = p + amount·(p − blur(p)). */
export function sharpen(data: Uint8ClampedArray, width: number, height: number, amount: number): void {
  if (amount <= 0 || width < 3 || height < 3) return;
  const src = new Uint8ClampedArray(data);
  const stride = width * 4;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * stride + x * 4;
      for (let c = 0; c < 3; c++) {
        const p = i + c;
        const sum =
          src[p - stride - 4] + src[p - stride] + src[p - stride + 4] +
          src[p - 4] + src[p] + src[p + 4] +
          src[p + stride - 4] + src[p + stride] + src[p + stride + 4];
        data[p] = src[p] + amount * (src[p] - sum / 9);
      }
    }
  }
}

/** Ordered-dither posterize to `bits` per channel. Shrinks lossless PNG output. */
export function posterize(data: Uint8ClampedArray, width: number, bits: number): void {
  if (bits >= 8) return;
  const levels = (1 << bits) - 1;
  const step = 255 / levels;
  const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  for (let i = 0, px = 0; i < data.length; i += 4, px++) {
    const x = px % width;
    const y = (px / width) | 0;
    const t = (bayer[(y & 3) * 4 + (x & 3)] / 16 - 0.5) * step;
    for (let c = 0; c < 3; c++) {
      const v = data[i + c] + t;
      data[i + c] = Math.round(Math.round(v / step) * step);
    }
  }
}

/** True if any pixel is not fully opaque. */
export function hasTransparency(data: Uint8ClampedArray): boolean {
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return true;
  return false;
}
