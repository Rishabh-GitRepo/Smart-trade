import { useRef, type PointerEvent as ReactPointerEvent } from 'react';

interface SplitResizerProps {
  orientation: 'vertical' | 'horizontal';
  onDragDelta: (deltaPx: number) => void;
  onDragEnd?: () => void;
  onReset?: () => void;
  label?: string;
}

/**
 * Pointer-captured draggable divider so dragging over HTML5 canvases never loses tracking.
 */
export function SplitResizer({
  orientation,
  onDragDelta,
  onDragEnd,
  onReset,
  label = 'Resize panel',
}: SplitResizerProps) {
  const lastCoordRef = useRef<number | null>(null);
  const isVertical = orientation === 'vertical';

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    lastCoordRef.current = isVertical ? e.clientX : e.clientY;
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (lastCoordRef.current === null) return;
    const current = isVertical ? e.clientX : e.clientY;
    const delta = current - lastCoordRef.current;
    if (delta !== 0) {
      lastCoordRef.current = current;
      onDragDelta(delta);
    }
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (lastCoordRef.current === null) return;
    lastCoordRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    onDragEnd?.();
  };

  return (
    <div
      role="separator"
      aria-orientation={orientation}
      aria-label={label}
      title={`${label} (double-click to reset)`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onDoubleClick={onReset}
      className={`group shrink-0 select-none touch-none relative z-20 flex items-center justify-center transition-colors bg-[var(--tv-border)] hover:bg-[#2962ff] active:bg-[#2962ff] ${
        isVertical
          ? 'w-1 cursor-col-resize hidden md:flex'
          : 'h-1 cursor-row-resize w-full'
      }`}
    >
      {/* Expanded invisible hit area for effortless grabbing without visual bulk */}
      <div
        className={`absolute ${
          isVertical ? 'inset-y-0 -left-1 -right-1' : 'inset-x-0 -top-1 -bottom-1'
        }`}
      />
      <span
        className={`rounded-full bg-[var(--tv-text-dim)] group-hover:bg-white transition-colors pointer-events-none ${
          isVertical ? 'w-0.5 h-6' : 'h-0.5 w-6'
        }`}
      />
    </div>
  );
}
