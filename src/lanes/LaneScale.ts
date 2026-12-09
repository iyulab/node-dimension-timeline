/**
 * Time ↔ position for the lanes: a linear axis with an optional fold (a daily window that stays visible).
 * Pure — no DOM.
 */

import type { LaneAxis, LaneFold, LaneTime } from './types.js';

export const laneTime = (t: LaneTime): number => (t instanceof Date ? t.getTime() : t);

/** Visible axis units between the fold origin and `t` (negative before the origin). */
function visibleBefore(t: number, fold: LaneFold, origin: number): number {
  const window = fold.to - fold.from;
  const rel = t - origin;
  const periods = Math.floor(rel / fold.period);
  const inside = rel - periods * fold.period;
  return periods * window + Math.min(Math.max(inside - fold.from, 0), window);
}

/** The axis time that has `v` visible units before it (the inverse of `visibleBefore`, earliest such time). */
function timeAtVisible(v: number, fold: LaneFold, origin: number): number {
  const window = fold.to - fold.from;
  const periods = Math.floor(v / window);
  const inside = v - periods * window;
  return origin + periods * fold.period + fold.from + inside;
}

export interface LaneScale {
  readonly start: number;
  readonly end: number;
  /** Visible axis units across the whole range (the range itself without a fold). */
  readonly span: number;
  /** Position of `t` as a fraction of the width, clamped to `0`–`1`. A folded-away time sits at the fold. */
  at(t: LaneTime): number;
  /** The axis time at a fraction of the width. */
  invert(fraction: number): number;
  /** `t` moved to the nearest snap step (measured from the axis start); unchanged without a snap. */
  snap(t: LaneTime): number;
  /** Whether any part of `[a, b)` is visible. */
  shows(a: LaneTime, b: LaneTime): boolean;
}

export function createLaneScale(axis: LaneAxis): LaneScale {
  const start = laneTime(axis.start);
  const end = Math.max(laneTime(axis.end), start);
  const fold = axis.fold && axis.fold.to > axis.fold.from && axis.fold.period > 0 ? axis.fold : undefined;
  const origin = fold?.origin !== undefined ? laneTime(fold.origin) : start;

  const visible = (t: number) => (fold ? visibleBefore(t, fold, origin) : t);
  const v0 = visible(start);
  const span = visible(end) - v0;

  const at = (t: LaneTime) => {
    if (span <= 0) return 0;
    const f = (visible(laneTime(t)) - v0) / span;
    return Math.min(Math.max(f, 0), 1);
  };

  return {
    start,
    end,
    span,
    at,
    invert(fraction) {
      const v = v0 + Math.min(Math.max(fraction, 0), 1) * span;
      return fold ? timeAtVisible(v, fold, origin) : v;
    },
    snap(t) {
      const n = laneTime(t);
      if (!axis.snap || axis.snap <= 0) return n;
      return start + Math.round((n - start) / axis.snap) * axis.snap;
    },
    shows(a, b) {
      const x0 = laneTime(a);
      const x1 = laneTime(b);
      if (x1 <= start || x0 >= end) return false;
      return !fold || at(x1) > at(x0) || x1 === x0;
    },
  };
}

/** A box to draw: start and width as fractions of the width, already clipped to the visible range. */
export interface LaneBox {
  left: number;
  width: number;
  /** The range starts before the axis does (or ends after it) — the box is cut there. */
  cutStart: boolean;
  cutEnd: boolean;
}

/** The box of `[a, b)` on the scale, or `null` when none of it is visible. */
export function laneBox(scale: LaneScale, a: LaneTime, b: LaneTime): LaneBox | null {
  const x0 = laneTime(a);
  const x1 = laneTime(b);
  if (x1 < x0 || x1 <= scale.start || x0 >= scale.end) {
    // A zero-length range exactly at the start still has nothing to draw.
    return null;
  }
  const left = scale.at(x0);
  const right = scale.at(x1);
  if (right <= left) return null;
  return { left, width: right - left, cutStart: x0 < scale.start, cutEnd: x1 > scale.end };
}

export interface LabelPlacement {
  id: string;
  /** Which side of its line the label sits on. */
  side: 'end' | 'start';
  /** `0` is the row nearest the lanes; a label that still collides steps up. */
  row: number;
}

/**
 * Places marker labels so they do not run past the edges or over each other.
 *
 * Each label wants to sit after its line (`end` side). One that would run past the right edge, or across another
 * marker's line, flips to `start` when it is clear there; one that still overlaps a label already placed on its row
 * steps up a row. Positions and widths are in pixels.
 */
export function placeMarkerLabels(
  markers: { id: string; x: number; labelWidth: number }[],
  width: number,
  gap = 6,
): LabelPlacement[] {
  const rows: { from: number; to: number }[][] = [];
  const out: LabelPlacement[] = [];
  for (const m of [...markers].sort((p, q) => p.x - q.x)) {
    const fitsEnd = m.x + gap + m.labelWidth <= width;
    const fitsStart = m.x - gap - m.labelWidth >= 0;
    const sides: ('end' | 'start')[] = fitsEnd || !fitsStart ? ['end', 'start'] : ['start', 'end'];
    let placed: LabelPlacement | null = null;
    for (let row = 0; !placed; row++) {
      const taken = (rows[row] ??= []);
      // First a side where the text crosses no other line, then any side that is free.
      for (const clear of [true, false]) {
        for (const side of sides) {
          if ((side === 'end' && !fitsEnd && fitsStart) || (side === 'start' && !fitsStart)) continue;
          const from = side === 'end' ? m.x + gap : m.x - gap - m.labelWidth;
          const to = from + m.labelWidth;
          if (clear && markers.some((o) => o !== m && o.x > from && o.x < to)) continue;
          if (taken.every((t) => to + gap <= t.from || from >= t.to + gap)) {
            taken.push({ from, to });
            placed = { id: m.id, side, row };
            break;
          }
        }
        if (placed) break;
      }
    }
    out.push(placed);
  }
  return out;
}
