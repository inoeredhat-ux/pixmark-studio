import type { DecodedImage, EngineCanvas, EngineEnv } from './types';

/** True when OffscreenCanvas with a 2D context and convertToBlob is available. */
export function supportsOffscreen(): boolean {
  try {
    if (typeof OffscreenCanvas === 'undefined') return false;
    const c = new OffscreenCanvas(1, 1);
    return !!c.getContext('2d') && typeof c.convertToBlob === 'function';
  } catch {
    return false;
  }
}

async function decodeBlob(data: Blob): Promise<DecodedImage> {
  // `from-image` applies EXIF orientation, as required.
  const bmp = await createImageBitmap(data, { imageOrientation: 'from-image' });
  let closed = false;
  return {
    image: bmp,
    width: bmp.width,
    height: bmp.height,
    close() {
      if (!closed) {
        closed = true;
        bmp.close();
      }
    },
  };
}

/** Engine environment for Web Workers and modern main threads (OffscreenCanvas). */
export function createOffscreenEnv(): EngineEnv {
  return {
    appliesExifOrientation: true,
    createCanvas: (w, h) => new OffscreenCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h))) as unknown as EngineCanvas,
    decode: decodeBlob,
    encode: (canvas, mime, quality) =>
      (canvas as unknown as OffscreenCanvas).convertToBlob({ type: mime, quality }),
  };
}

/** Fallback environment using <canvas> elements (main thread only). */
export function createDomEnv(): EngineEnv {
  return {
    appliesExifOrientation: true,
    createCanvas: (w, h) => {
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w));
      c.height = Math.max(1, Math.round(h));
      return c as unknown as EngineCanvas;
    },
    decode: async (data) => {
      if (typeof createImageBitmap === 'function') return decodeBlob(data);
      const url = URL.createObjectURL(data);
      try {
        const img = new Image();
        img.decoding = 'async';
        img.src = url;
        await img.decode();
        return { image: img as unknown as EngineCanvas, width: img.naturalWidth, height: img.naturalHeight, close() {} };
      } finally {
        URL.revokeObjectURL(url);
      }
    },
    encode: (canvas, mime, quality) =>
      new Promise<Blob>((resolve, reject) =>
        (canvas as unknown as HTMLCanvasElement).toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Encoding failed (image may be too large for this browser).'))),
          mime,
          quality,
        ),
      ),
  };
}

export function createBrowserEnv(): EngineEnv {
  return supportsOffscreen() ? createOffscreenEnv() : createDomEnv();
}
