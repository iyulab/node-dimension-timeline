/**
 * Time lanes — data the `<d-time-lanes>` element takes.
 *
 * The axis is a continuous number line (usually epoch milliseconds; a `Date` is read as its time). The element
 * knows nothing about calendars: what a day, a shift or a weekend is arrives as ticks and bands.
 */

/** A point on the axis — a number (usually epoch ms) or a `Date`. */
export type LaneTime = number | Date;

/**
 * A daily (or otherwise periodic) window that stays visible; the rest of each period is folded away and takes no
 * width. `{ period: 24h, from: 8h, to: 24h }` shows 08:00–24:00 of every day.
 */
export interface LaneFold {
  /** Length of one period, in axis units. */
  period: number;
  /** Start of the visible window inside a period, in axis units from the period start. */
  from: number;
  /** End of the visible window inside a period (exclusive). */
  to: number;
  /** Where period 0 starts. Defaults to the axis start. */
  origin?: LaneTime;
}

/** A label on the axis header. */
export interface LaneTick {
  at: LaneTime;
  label?: string;
  /** A major tick draws a full-height line through the lanes. */
  major?: boolean;
  /** Header row: `0` (default) is the row nearest the lanes, `1` the row above it. */
  row?: 0 | 1;
  /**
   * End of the stretch this label names. Given, the label sits in the middle of `[at, end)` (a day cell, a month
   * span); omitted, it sits on the tick.
   */
  end?: LaneTime;
  /** Emphasis for a tick that names the current period (today, this hour). */
  current?: boolean;
  /** Muted text — a day off. */
  muted?: boolean;
}

export interface LaneAxis {
  start: LaneTime;
  end: LaneTime;
  ticks?: LaneTick[];
  /**
   * `fit` (default) stretches the range across the available width. `scroll` gives every axis unit `unitSize`
   * pixels and lets the lanes scroll sideways.
   */
  mode?: 'fit' | 'scroll';
  /** Axis units in one step of `unitSize` (for `scroll`). An hour in ms, a day in ms, or `1` on a plain number axis. */
  unit?: number;
  /** Pixels for one `unit` in `scroll` mode. */
  unitSize?: number;
  /** Steps a moved or resized segment snaps to, in axis units. */
  snap?: number;
  fold?: LaneFold;
}

/** A named horizontal track inside every lane. Tracks stack from the top in the order given. */
export interface LaneTrack {
  id: string;
  /** Height in pixels. Omitted, the track takes the height the theme gives a bar. */
  size?: number;
}

export interface Lane {
  id: string;
  label?: string;
  /** A second, quieter line under the label. */
  caption?: string;
  /** Lanes with the same group sit under one group header. */
  group?: string;
  /** Keys a dragged segment must share (`LaneSegment.kind`) to be placed in this lane. Omitted, any segment may. */
  accepts?: string[];
}

export type LaneTone = 'neutral' | 'accent' | 'now' | 'success' | 'warning' | 'danger' | 'muted';

export type LaneShape = 'fill' | 'outline' | 'dashed' | 'hatched';

export interface LaneSegment {
  id: string;
  lane: string;
  start: LaneTime;
  /** Exclusive end. */
  end: LaneTime;
  /** Which track of the lane it sits in. Omitted, the last track (the main one). */
  track?: string;
  shape?: LaneShape;
  tone?: LaneTone;
  /** Thin: a slim bar centred in its track — a request drawn over a reservation. */
  slim?: boolean;
  /** `0`–`1`: how much of the segment is done; the rest is drawn lighter. */
  progress?: number;
  /** A point inside the segment past which it has overrun its allowance; the part after it takes the warning tone. */
  overrunAt?: LaneTime;
  /** The end is not known: the right edge fades out. */
  openEnd?: boolean;
  /** `0`–`1`: the bar stands this tall from the track floor (a count per bucket). Omitted, it fills the track. */
  value?: number;
  /** Text inside the bar. */
  label?: string;
  /** Text used when `label` does not fit. */
  shortLabel?: string;
  /** After the label inside the bar, or on a line of its own (`label-lines="2"`); the first to be cut when space runs out. */
  caption?: string;
  /** A quieter line under the caption, drawn when labels sit around the bar (`label-placement="around"`) and, after the caption, in the stacked list. */
  note?: string;
  /** The current one of its lane: its label is set a step larger when labels sit around the bar. */
  current?: boolean;
  /** Accessible name. Defaults to `label`. */
  name?: string;
  /** Longer text shown on hover and focus and read as the description. */
  description?: string;
  selected?: boolean;
  /** Changed and not yet saved — a dot at the start. */
  changed?: boolean;
  /**
   * An outline that stays in forced colours. `true`: something is wrong with it (danger). `'warning'`: the one to look
   * at — the piece of work another lane is waiting for.
   */
  flagged?: boolean | 'warning';
  /** Past its due point — a band at the end. */
  late?: boolean;
  /** `true`: cannot be moved or resized. `'start'`: only its length may change. */
  locked?: boolean | 'start';
  /** Matches `Lane.accepts`. */
  kind?: string;
  /** Not focusable, not announced on its own — decoration that the summary already covers. */
  inert?: boolean;
}

export type LaneMarkerKind = 'line' | 'pin' | 'diamond';

export interface LaneMarker {
  id: string;
  at: LaneTime;
  kind?: LaneMarkerKind;
  /** A lane id, or omitted for every lane. */
  lane?: string;
  /** A pin or diamond stands in this track's row — an events row over the bars. Omitted, it sits on the first track. A line ignores it. */
  track?: string;
  tone?: LaneTone;
  dashed?: boolean;
  /** Runs a line behind the bars, so that it does not cut through their words — the end of a shift, where work may run over. */
  behind?: boolean;
  /** Text beside the line. Labels that would collide flip to the other side, then step up a row. */
  label?: string;
  /** Draws the label as a flag on the line — a filled chip in the marker's tone — instead of plain text. */
  flag?: boolean;
  /** A pin drawn hollow — something that has not happened yet. */
  hollow?: boolean;
  /** Accessible name. Defaults to `label`. */
  name?: string;
  /** Shown on hover and focus. Given, the marker takes focus. */
  description?: string;
}

/** `idle` is a stretch where nothing is planned: a plain block in the row of the bars, in its tone, with its label in it. */
export type LaneBandKind = 'off' | 'past' | 'window' | 'slack' | 'clash' | 'unknown' | 'idle';

export interface LaneBand {
  id: string;
  start: LaneTime;
  end: LaneTime;
  kind?: LaneBandKind;
  /** A lane id, or omitted for every lane. */
  lane?: string;
  tone?: LaneTone;
  label?: string;
  /**
   * The band is a range the user sets: two handles on the axis, each a slider (drag, arrow keys, Home and End). The
   * element does not move the band itself — it fires `band-change` and draws the band the app gives back. Only the
   * first editable band of the element gets handles, and it must span every lane (no `lane`).
   */
  editable?: boolean;
  /** Shortest and longest span an editable band may take, in axis units. */
  minSpan?: number;
  maxSpan?: number;
  /** Accessible names of the two handles. Default: the label (or the id) followed by «start» and «end». */
  startName?: string;
  endName?: string;
}
