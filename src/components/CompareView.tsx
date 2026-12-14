import { useRef, useState, type ReactNode } from 'react';

/**
 * Before / after comparison with a draggable divider (mouse, touch, keyboard).
 * Both layers are laid out identically so they align pixel-for-pixel.
 */
export function CompareView({ before, after, beforeLabel = 'Before', afterLabel = 'After' }: { before: ReactNode; after: ReactNode; beforeLabel?: string; afterLabel?: string }) {
  const [pos, setPos] = useState(50);
  const ref = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const move = (clientX: number) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    setPos(Math.min(100, Math.max(0, ((clientX - r.left) / r.width) * 100)));
  };
  return (
    <div
      ref={ref}
      className="relative h-full w-full touch-none select-none"
      onPointerDown={(e) => {
        dragging.current = true;
        (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
        move(e.clientX);
      }}
      onPointerMove={(e) => dragging.current && move(e.clientX)}
      onPointerUp={() => (dragging.current = false)}
      onPointerCancel={() => (dragging.current = false)}
    >
      <div className="absolute inset-0">{before}</div>
      <div className="absolute inset-0" style={{ clipPath: `inset(0 0 0 ${pos}%)` }}>
        {after}
      </div>
      <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_0_1px_rgb(0_0_0/0.25)]" style={{ left: `${pos}%` }}>
        <div className="absolute top-1/2 left-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-ink-700 shadow-md">⇆</div>
      </div>
      <span className="pointer-events-none absolute top-2 left-2 rounded bg-navy-900/80 px-2 py-0.5 text-[11px] font-medium text-white">{beforeLabel}</span>
      <span className="pointer-events-none absolute top-2 right-2 rounded bg-accent-500/90 px-2 py-0.5 text-[11px] font-medium text-white">{afterLabel}</span>
      <input
        type="range"
        min={0}
        max={100}
        value={pos}
        onChange={(e) => setPos(Number(e.target.value))}
        className="sr-only"
        aria-label="Comparison divider position"
      />
    </div>
  );
}
