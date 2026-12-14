/** Parse #rgb, #rrggbb, #rrggbbaa or rgb()/rgba() into RGBA components (alpha 0..1). */
export function parseColor(input: string): { r: number; g: number; b: number; a: number } {
  const s = input.trim().toLowerCase();
  if (s.startsWith('#')) {
    let hex = s.slice(1);
    if (hex.length === 3 || hex.length === 4) hex = [...hex].map((c) => c + c).join('');
    const n = (i: number) => parseInt(hex.slice(i, i + 2), 16);
    if (hex.length === 6 || hex.length === 8) {
      return { r: n(0), g: n(2), b: n(4), a: hex.length === 8 ? n(6) / 255 : 1 };
    }
  }
  const m = s.match(/rgba?\(([^)]+)\)/);
  if (m) {
    const parts = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    return { r: parts[0] ?? 0, g: parts[1] ?? 0, b: parts[2] ?? 0, a: parts[3] ?? 1 };
  }
  return { r: 0, g: 0, b: 0, a: 1 };
}

/** Return the colour as rgba() with its alpha multiplied by `alpha` (0..1). */
export function withAlpha(color: string, alpha: number): string {
  const c = parseColor(color);
  const a = Math.max(0, Math.min(1, c.a * alpha));
  return `rgba(${c.r},${c.g},${c.b},${+a.toFixed(4)})`;
}

export function toHex(color: string): string {
  const c = parseColor(color);
  const h = (v: number) => Math.round(v).toString(16).padStart(2, '0');
  return `#${h(c.r)}${h(c.g)}${h(c.b)}`;
}
