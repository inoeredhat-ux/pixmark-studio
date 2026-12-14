import { useEffect, useRef } from 'react';
import { useElementSize } from '../../hooks/useDebounced';
import type { AssetMap, Ctx2D, EngineCanvas, WatermarkLayer } from '../../image-engine/types';
import { hitTestBox } from '../../image-engine/watermark/layout';
import { drawSelection, renderWatermark, type LayerHit } from '../../image-engine/watermark/render';

/** Helper canvases for logo downscaling and tinting in the live preview. */
function domCanvas(w: number, h: number): EngineCanvas {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c as unknown as EngineCanvas;
}

/**
 * Real-time watermark preview on a downscaled proxy. Because every watermark
 * length is relative to the image (u / em), the preview is an exact scaled
 * version of what the export produces at full resolution.
 */
export function WatermarkCanvas({
  bitmap,
  layers,
  assets,
  selectedId,
  onSelect,
  onMove,
  interactive = true,
}: {
  bitmap: ImageBitmap;
  layers: WatermarkLayer[];
  assets: AssetMap;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  onMove?: (id: string, pos: { x: number; y: number }) => void;
  interactive?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hitsRef = useRef<LayerHit[]>([]);
  const drag = useRef<{ id: string; dx: number; dy: number; pointer: number } | null>(null);
  const [boxRef, box] = useElementSize<HTMLDivElement>();
  const frame = useRef(0);

  // Fit the canvas inside its container while keeping the aspect ratio.
  const scale = box.width && box.height ? Math.min(box.width / bitmap.width, box.height / bitmap.height) : 0;
  const cssW = Math.max(1, Math.floor(bitmap.width * scale));
  const cssH = Math.max(1, Math.floor(bitmap.height * scale));
  // Canvas pixels per screen pixel, for selection outlines. Clamped: while the
  // layout is still 0×0 an unclamped value made the outline cover the image.
  const outlineScale = scale > 0 ? Math.min(8, Math.max(1, 1 / scale)) : 1;

  // Draw (coalesced to one paint per animation frame).
  useEffect(() => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const c = canvasRef.current;
      if (!c) return;
      if (c.width !== bitmap.width || c.height !== bitmap.height) {
        c.width = bitmap.width;
        c.height = bitmap.height;
      }
      const ctx = c.getContext('2d') as Ctx2D;
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.drawImage(bitmap, 0, 0);
      hitsRef.current = renderWatermark(ctx, c.width, c.height, layers, assets, { createCanvas: domCanvas });
      if (interactive && selectedId) {
        const hit = hitsRef.current.find((h) => h.id === selectedId);
        if (hit) drawSelection(ctx, hit, outlineScale);
      }
    });
    return () => cancelAnimationFrame(frame.current);
  }, [bitmap, layers, assets, selectedId, interactive, outlineScale]);

  const toImage = (e: React.PointerEvent) => {
    const c = canvasRef.current!;
    const r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height };
  };

  const hitAt = (p: { x: number; y: number }): LayerHit | undefined => {
    const c = canvasRef.current!;
    const slop = (c.width / Math.max(1, c.getBoundingClientRect().width)) * 8;
    const hits = hitsRef.current;
    const sel = hits.find((h) => h.id === selectedId);
    if (sel && hitTestBox(p, sel, sel.w, sel.h, sel.rotation, slop)) return sel;
    for (let i = hits.length - 1; i >= 0; i--) {
      const h = hits[i];
      if (hitTestBox(p, h, h.w, h.h, h.rotation, slop)) return h;
    }
    return undefined;
  };

  return (
    <div ref={boxRef} className="absolute inset-3 flex items-center justify-center sm:inset-5">
      <canvas
        ref={canvasRef}
        tabIndex={interactive ? 0 : -1}
        aria-label="Watermark preview. Drag a watermark to move it; use arrow keys to nudge the selected layer."
        style={{ width: cssW, height: cssH, touchAction: interactive ? 'none' : 'auto' }}
        className={`checker rounded-sm shadow-lg ${interactive ? 'cursor-crosshair' : ''}`}
        onPointerDown={(e) => {
          if (!interactive) return;
          const p = toImage(e);
          const hit = hitAt(p);
          onSelect?.(hit?.id ?? null);
          if (hit && onMove) {
            drag.current = { id: hit.id, dx: p.x - hit.x, dy: p.y - hit.y, pointer: e.pointerId };
            (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId);
            (e.target as HTMLCanvasElement).style.cursor = 'grabbing';
          }
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || d.pointer !== e.pointerId) {
            if (interactive && canvasRef.current) canvasRef.current.style.cursor = hitAt(toImage(e)) ? 'grab' : 'crosshair';
            return;
          }
          const c = canvasRef.current!;
          const p = toImage(e);
          onMove?.(d.id, {
            x: Math.min(1, Math.max(0, (p.x - d.dx) / c.width)),
            y: Math.min(1, Math.max(0, (p.y - d.dy) / c.height)),
          });
        }}
        onPointerUp={(e) => {
          drag.current = null;
          (e.target as HTMLCanvasElement).style.cursor = 'crosshair';
        }}
        onPointerCancel={() => (drag.current = null)}
        onKeyDown={(e) => {
          if (!selectedId || !onMove) return;
          const hit = hitsRef.current.find((h) => h.id === selectedId);
          const c = canvasRef.current;
          if (!hit || !c) return;
          const step = (e.shiftKey ? 10 : 1) / 100;
          const map: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
          const m = map[e.key];
          if (!m) return;
          e.preventDefault();
          onMove(selectedId, { x: Math.min(1, Math.max(0, hit.x / c.width + m[0])), y: Math.min(1, Math.max(0, hit.y / c.height + m[1])) });
        }}
      />
    </div>
  );
}
