import type { KeyboardEvent } from 'react';

/** Index an arrow/Home/End key moves to among n points, or null for other keys. */
export function nextPointIndex(key: string, i: number, n: number): number | null {
  if (n === 0) return null;
  switch (key) {
    case 'ArrowRight': case 'ArrowDown': return (i + 1) % n;
    case 'ArrowLeft': case 'ArrowUp': return (i - 1 + n) % n;
    case 'Home': return 0;
    case 'End': return n - 1;
    default: return null;
  }
}

/** The one point that Tab reaches: a batch can plot 1,000, so not every dot is a stop. */
export function tabStopId(points: { id: string; isPrimary?: boolean }[], ...preferred: (string | undefined)[]) {
  return preferred.find((id) => id && points.some((p) => p.id === id))
    ?? (points.find((p) => p.isPrimary) ?? points[0])?.id;
}

/** Arrows move between the plotted points, Enter or Space selects, Escape hides the tooltip. */
export function handlePointKey(e: KeyboardEvent<SVGGElement>, select?: () => void, dismiss?: () => void) {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    select?.();
    return;
  }
  if (e.key === 'Escape') {
    dismiss?.();
    return;
  }
  const all = Array.from(e.currentTarget.ownerSVGElement?.querySelectorAll<SVGGElement>('[data-point]') ?? []);
  const next = nextPointIndex(e.key, all.indexOf(e.currentTarget), all.length);
  if (next === null) return;
  e.preventDefault();
  all[next].focus();
}
