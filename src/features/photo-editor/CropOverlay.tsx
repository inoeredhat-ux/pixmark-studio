import { useRef } from 'react';
import type { Rect } from '../../image-engine/types';

type Handle = 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w';

/**
 * Interactive crop rectangle (normalized 0..1 coordinates) laid over the
 * preview. `aspect` is the desired width/height ratio in pixels, or null.
 */
export function CropOverlay({
  rect,
  onChange,
  frameW,
  frameH,
  aspect,
}: {
  rect: Rect;
  onChange: (r: Rect) => void;
  frameW: number;
  frameH: number;
  aspect: number | null;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ handle: Handle; start: Rect; px: number; py: number } | null>(null);
  const MIN = 0.04;

  const apply = (handle: Handle, start: Rect, dx: number, dy: number): Rect => {
    let { x, y, w, h } = start;
    if (handle === 'move') {
      x = Math.min(1 - w, Math.max(0, x + dx));
      y = Math.min(1 - h, Math.max(0, y + dy));
      return { x, y, w, h };
    }
    if (handle.includes('w')) {
      const nx = Math.min(x + w - MIN, Math.max(0, x + dx));
      w += x - nx;
      x = nx;
    }
    if (handle.includes('e')) w = Math.min(1 - x, Math.max(MIN, w + dx));
    if (handle.includes('n')) {
      const ny = Math.min(y + h - MIN, Math.max(0, y + dy));
      h += y - ny;
      y = ny;
    }
    if (handle.includes('s')) h = Math.min(1 - y, Math.max(MIN, h + dy));
    if (aspect) {
      // Normalized ratio: (w·frameW)/(h·frameH) = aspect
      const k = aspect * (frameH / frameW);
      if (handle === 'n' || handle === 's') w = h * k;
      else h = w / k;
      if (x + w > 1) {
        w = 1 - x;
        h = w / k;
      }
      if (y + h > 1) {
        h = 1 - y;
        w = h * k;
      }
      if (handle.includes('n')) y = start.y + start.h - h;
      if (handle.includes('w')) x = start.x + start.w - w;
      x = Math.max(0, x);
      y = Math.max(0, y);
    }
    return { x, y, w, h };
  };

  const onDown = (handle: Handle) => (e: React.PointerEvent) => {
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { handle, start: rect, px: e.clientX, py: e.clientY };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    const box = ref.current?.getBoundingClientRect();
    if (!d || !box) return;
    onChange(apply(d.handle, d.start, (e.clientX - d.px) / box.width, (e.clientY - d.py) / box.height));
  };
  const onUp = () => (drag.current = null);

  const handles: { h: Handle; cls: string }[] = [
    { h: 'nw', cls: 'left-0 top-0 -translate-x-1/2 -translate-y-1/2 cursor-nwse-resize' },
    { h: 'ne', cls: 'right-0 top-0 translate-x-1/2 -translate-y-1/2 cursor-nesw-resize' },
    { h: 'sw', cls: 'left-0 bottom-0 -translate-x-1/2 translate-y-1/2 cursor-nesw-resize' },
    { h: 'se', cls: 'right-0 bottom-0 translate-x-1/2 translate-y-1/2 cursor-nwse-resize' },
    { h: 'n', cls: 'left-1/2 top-0 -translate-x-1/2 -translate-y-1/2 cursor-ns-resize' },
    { h: 's', cls: 'left-1/2 bottom-0 -translate-x-1/2 translate-y-1/2 cursor-ns-resize' },
    { h: 'w', cls: 'left-0 top-1/2 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize' },
    { h: 'e', cls: 'right-0 top-1/2 translate-x-1/2 -translate-y-1/2 cursor-ew-resize' },
  ];

  return (
    <div ref={ref} className="absolute inset-0 touch-none" onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
      <div
        className="absolute cursor-move border-2 border-white shadow-[0_0_0_9999px_rgb(6_15_34/0.55)]"
        style={{ left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.w * 100}%`, height: `${rect.h * 100}%` }}
        onPointerDown={onDown('move')}
        role="group"
        aria-label="Crop area"
      >
        {/* rule-of-thirds guides */}
        <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
          {Array.from({ length: 9 }, (_, i) => (
            <div key={i} className="border border-white/25" />
          ))}
        </div>
        {handles.map(({ h, cls }) => (
          <span
            key={h}
            onPointerDown={onDown(h)}
            className={`absolute h-6 w-6 rounded-full border-2 border-white bg-accent-500 shadow pointer-coarse:h-8 pointer-coarse:w-8 ${cls}`}
            aria-hidden="true"
          />
        ))}
      </div>
    </div>
  );
}
