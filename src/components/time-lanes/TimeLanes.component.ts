import { html, nothing, LitElement, type CSSResultGroup, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';

import { styles } from './TimeLanes.styles.js';
import { createLaneScale, laneBox, laneTime, placeMarkerLabels, type LabelPlacement, type LaneScale } from '../../lanes/LaneScale.js';
import type { Lane, LaneAxis, LaneBand, LaneMarker, LaneSegment, LaneTick, LaneTrack } from '../../lanes/types.js';

/** Detail of `item-focus`: what the pointer or the keyboard focus is on, or `null` when it left. */
export interface LaneItemFocusDetail {
  kind: 'segment' | 'marker';
  id: string;
}

/** Detail of `band-change`: the range the user asks an editable band to take, in axis units (ms on a date axis). */
export interface LaneBandChangeDetail {
  id: string;
  start: number;
  end: number;
}

/** The events `<d-time-lanes>` fires, by name. */
export interface TimeLanesEventMap {
  'item-focus': CustomEvent<LaneItemFocusDetail | null>;
  'segment-activate': CustomEvent<{ id: string }>;
  'lane-activate': CustomEvent<{ id: string }>;
  'band-change': CustomEvent<LaneBandChangeDetail>;
}

/** What a click must not land on to choose its lane — the app's own controls and the element's segments and handles. */
const INTERACTIVE = 'button, a[href], input, select, textarea, label, summary, [role="button"], [role="slider"], [contenteditable=""], [contenteditable="true"]';

const pct = (fraction: number) => `${+(fraction * 100).toFixed(4)}%`;

/** Slot names carry a lane id; anything outside this set would break the `slot` attribute match. */
const slotId = (id: string) => id.replace(/[^\w-]/g, '_');

/**
 * Lanes on a time axis — rows that mean something (a machine, a record, one order), each holding segments in
 * tracks, with markers (now, due, events) and bands (time off, a window, slack) over them.
 *
 * Every segment is a button in the accessibility tree with its own name; arrow keys move between them.
 * The element lays out what it is given and knows no calendar: days, shifts and weekends arrive as ticks and bands.
 *
 * @customElement d-time-lanes
 *
 * @slot corner - The cell above the lane headers, beside the axis.
 * @slot axis-end - The cell above the lanes' end cells, beside the axis — a heading for that column.
 * @slot head-{laneId} - Replaces a lane's header (label and caption).
 * @slot end-{laneId} - A cell after a lane's plot.
 * @slot detail-{laneId} - A full-width row under a lane.
 * @slot empty - Shown over the plot when there are no lanes.
 *
 * @fires item-focus - The pointer or the focus entered a segment or a marker (`detail`: kind and id), or left (`detail`: `null`).
 * @fires segment-activate - A segment was clicked or activated from the keyboard (`detail`: `{ id }`).
 * @fires lane-activate - A lane was clicked somewhere that is not a control or a segment (`detail`: `{ id }`). The app decides whether it becomes `current-lane`.
 * @fires band-change - A handle of the editable band was dragged or moved with a key (`detail`: `{ id, start, end }`). The element draws the band the app gives back; Escape during a drag asks for the range it started from.
 *
 * @csspart root - The grid that holds the axis and the lanes.
 * @csspart axis - The axis header.
 * @csspart lane - One lane row (also `lane-current` on the current lane).
 * @csspart segment - A segment.
 * @csspart window - The editable band's range drawn in the axis, under the tick labels.
 * @csspart handle - A handle of the editable band.
 *
 * @cssprop --d-lanes-bar-size - Height of a track without its own size. Default `30px`.
 * @cssprop --d-lanes-slim-size - Height of a slim segment. Default `10px`.
 * @cssprop --d-lanes-track-gap - Space between the tracks of a lane. Default `8px`.
 * @cssprop --d-lanes-lane-padding - Space above and below the tracks of a lane. Default `10px`.
 * @cssprop --d-lanes-bar-radius - Corner radius of a segment. Default `5px`.
 * @cssprop --d-lanes-head-width - Width of the lane header column. Default `max-content`.
 * @cssprop --d-lanes-lane-rule - Border between lanes. Default none.
 * @cssprop --d-lanes-now-color - Colour of the `now` tone. Default the text colour.
 * @cssprop --d-lanes-around-space - Room above and below a track for labels placed around the bars. Default `22px`.
 * @cssprop --d-lanes-under-space - Room under the main track for labels written below their bars (`label-overflow="below"`). Default `20px`.
 * @cssprop --d-lanes-text-size - Size of every word in the picture: segment labels (inside, under and around the bars), marker labels and bands. Axis ticks, lane headers and the tooltip keep theirs. Default: the label step, `13px`.
 * @cssprop --d-lanes-stack-row - Minimum row height of the stacked list. Default `34px`.
 * @cssprop --d-lanes-current-bg - Background of the current lane. Default the raised background.
 * @cssprop --d-lanes-current-mark - The bar at the start of the current lane. Default the primary colour.
 * @cssprop --d-lanes-axis-bg - Background of the axis header when it sticks (`sticky-axis`). Default the surface.
 */
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- typed event listeners (the interface below): the merged overloads are implemented by EventTarget
export class TimeLanes extends LitElement {
  static styles: CSSResultGroup = styles;

  static define(name: string) {
    if (!customElements.get(name)) customElements.define(name, this);
  }

  /** Accessible name of the whole element. */
  @property({ type: String }) label = '';

  /** A sentence that says what the picture shows; read as the description of the element. */
  @property({ type: String }) summary = '';

  @property({ attribute: false }) axis: LaneAxis = { start: 0, end: 1 };

  @property({ attribute: false }) lanes: Lane[] = [];

  /** Tracks every lane has, top to bottom. Omitted, one track. */
  @property({ attribute: false }) tracks: LaneTrack[] = [];

  @property({ attribute: false }) segments: LaneSegment[] = [];

  @property({ attribute: false }) markers: LaneMarker[] = [];

  @property({ attribute: false }) bands: LaneBand[] = [];

  /** Ids of segments to keep at full strength; the others dim. `null` dims nothing. */
  @property({ attribute: false }) highlight: string[] | null = null;

  /**
   * Where a segment's text goes. `inside` (default): in the bar — the label, else the short label, else nothing.
   * `around`: the label above the bar and the caption below it, hidden for a bar too narrow to carry them.
   */
  @property({ type: String, attribute: 'label-placement' }) labelPlacement: 'inside' | 'around' = 'inside';

  /**
   * What becomes of a label that fits neither in its bar nor as the short one (`label-placement="inside"`). `hide`
   * (default): the bar shows no text and the tip names it. `below`: the label is written under the bar, from the
   * bar's start, unless it would run into the label written before it or past the end of the lane.
   */
  @property({ type: String, attribute: 'label-overflow' }) labelOverflow: 'hide' | 'below' = 'hide';

  /**
   * Lines of text in a bar (`label-placement="inside"`). `1` (default): the caption follows the label. `2`: it stands
   * under the label — for bars tall enough — and the label fits when it alone does; the caption is cut to the bar.
   */
  @property({ type: Number, attribute: 'label-lines' }) labelLines: 1 | 2 = 1;

  /** Where the tick labels sit. */
  @property({ type: String, attribute: 'axis-edge' }) axisEdge: 'top' | 'bottom' = 'top';

  /**
   * Below this width (in pixels) a single lane is drawn as a list — one row per segment, its bar as long as its
   * share of the longest. `0` (default) never stacks.
   */
  @property({ type: Number, attribute: 'stack-below' }) stackBelow = 0;

  /**
   * Below this width (in pixels) every lane puts its header and its end cell on one line above its plot, and the plot
   * takes the whole width. `0` (default) never wraps.
   */
  @property({ type: Number, attribute: 'wrap-below' }) wrapBelow = 0;

  /** The lane drawn as the current one — read as `aria-current`. The app sets it, from `lane-activate` or its own keys. */
  @property({ type: String, attribute: 'current-lane' }) currentLane: string | null = null;

  /** The axis header stays at the top of the box the element scrolls in. */
  @property({ type: Boolean, attribute: 'sticky-axis', reflect: true }) stickyAxis = false;

  /**
   * Text read for a handle's value, told which handle it is. A band over whole days ends where its last day ends, so
   * the end handle of `[Oct 22, Oct 30)` is read as «Oct 29» by subtracting the step. Default: the number, or the date
   * (`YYYY-MM-DD`) on a date axis.
   */
  @property({ attribute: false }) valueText: ((t: number, edge: 'start' | 'end') => string) | null = null;

  @state() private _placements: LabelPlacement[] = [];
  @state() private _stacked = false;
  @state() private _wrapped = false;
  /** The handle being dragged and the range it started from (Escape goes back to it). */
  private _drag: { edge: 'start' | 'end'; pointer: number; from: [number, number] } | null = null;
  @state() private _tip: { text: string; x: number; y: number } | null = null;
  @state() private _active: string | null = null;

  private _resize?: ResizeObserver;

  connectedCallback(): void {
    super.connectedCallback();
    if (typeof ResizeObserver !== 'undefined') {
      this._resize = new ResizeObserver(() => this._measure());
      this._resize.observe(this);
    }
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this._endDrag();
    this._resize?.disconnect();
    this._resize = undefined;
  }

  /** Moves the focus to a segment. */
  focusSegment(id: string): void {
    const el = this._itemEl('segment', id);
    if (el) {
      this._active = `segment:${id}`;
      el.focus();
    }
  }

  // ── derived ───────────────────────────────────────────────────────────

  private get _scale(): LaneScale {
    return createLaneScale(this.axis);
  }

  private get _trackList(): LaneTrack[] {
    return this.tracks.length ? this.tracks : [{ id: 'main' }];
  }

  private _laneSegments(laneId: string): LaneSegment[] {
    return this.segments
      .filter((s) => s.lane === laneId)
      .sort((a, b) => laneTime(a.start) - laneTime(b.start));
  }

  /** Focusable items in reading order: lane by lane, by start. */
  private _order(): { key: string; lane: number; at: number }[] {
    const out: { key: string; lane: number; at: number }[] = [];
    this.lanes.forEach((lane, i) => {
      const items = [
        ...this._laneSegments(lane.id)
          .filter((s) => !s.inert)
          .map((s) => ({ key: `segment:${s.id}`, lane: i, at: laneTime(s.start) })),
        ...this.markers
          .filter((m) => m.description && (m.lane === lane.id || (m.lane === undefined && i === 0)))
          .map((m) => ({ key: `marker:${m.id}`, lane: i, at: laneTime(m.at) })),
      ].sort((a, b) => a.at - b.at);
      out.push(...items);
    });
    return out;
  }

  private _itemEl(kind: 'segment' | 'marker', id: string): HTMLElement | null {
    return this.renderRoot.querySelector<HTMLElement>(`[data-key="${kind}:${CSS.escape(id)}"]`);
  }

  // ── lifecycle ─────────────────────────────────────────────────────────

  protected willUpdate(changed: PropertyValues<this>): void {
    if (changed.has('segments') || changed.has('markers') || changed.has('lanes')) {
      const keys = this._order().map((o) => o.key);
      if (!this._active || !keys.includes(this._active)) this._active = keys[0] ?? null;
    }
  }

  protected updated(): void {
    this._measure();
  }

  /** Reads sizes and settles what depends on them: stacking, which text fits, where marker labels go. */
  private _measure(): void {
    const width = this.getBoundingClientRect().width;
    const stacked = this.stackBelow > 0 && this.lanes.length === 1 && width > 0 && width < this.stackBelow;
    const wrapped = this.wrapBelow > 0 && width > 0 && width < this.wrapBelow;
    if (stacked !== this._stacked || wrapped !== this._wrapped) {
      this._stacked = stacked;
      this._wrapped = wrapped;
      return;
    }
    if (stacked) return;

    // Reset, read every size, then write — one layout pass however many segments there are.
    const segs = [...this.renderRoot.querySelectorAll<HTMLElement>('.plot .seg')];
    const around = this.labelPlacement === 'around';
    if (!around) for (const seg of segs) if (seg.dataset.fit !== 'long') seg.dataset.fit = 'long';
    const fits = segs.map((seg): 'long' | 'short' | 'none' | 'under' => {
      if (around) {
        // Around the bar the text may run past the segment, but not into the next one's text.
        const next = seg.nextElementSibling instanceof HTMLElement && seg.nextElementSibling.classList.contains('seg') ? seg.nextElementSibling : null;
        const limit = next ? next.offsetLeft - seg.offsetLeft - 6 : Infinity;
        const widest = Math.max(...[...seg.querySelectorAll<HTMLElement>('.around')].map((a) => a.scrollWidth), 0);
        return widest <= limit ? 'long' : 'none';
      }
      const long = seg.querySelector<HTMLElement>('.long');
      if (!long) return 'long';
      // Early on, the words stand after the part that is done, clear of the now line.
      const done = seg.hasAttribute('data-early') ? parseFloat(getComputedStyle(seg).getPropertyValue('--_p')) / 100 : 0;
      const room = seg.clientWidth * (1 - done);
      // On two lines only the label has to fit: the caption under it is cut to the bar.
      const two = long.querySelector<HTMLElement>('.name-line');
      if ((two ? two.offsetWidth : long.scrollWidth) + 16 <= room) return 'long';
      const short = seg.querySelector<HTMLElement>('.short');
      const shortWords = short?.querySelector<HTMLElement>('.name-line') ?? short;
      return shortWords && shortWords.offsetWidth + 4 <= room ? 'short' : 'none';
    });
    if (!around && this.labelOverflow === 'below') {
      // Under the bar a label may run past its segment, but not into the one written before it in the same track.
      const taken = new Map<Element, number>();
      const boxes = segs.map((seg, k) => ({ k, track: seg.parentElement, from: seg.offsetLeft, width: seg.querySelector<HTMLElement>('.under')?.offsetWidth ?? 0 }));
      for (const b of boxes.filter((x) => fits[x.k] === 'none' && x.track && x.width).sort((x, y) => x.from - y.from)) {
        if (b.from < (taken.get(b.track!) ?? -Infinity) || b.from + b.width > b.track!.clientWidth) continue;
        taken.set(b.track!, b.from + b.width + 6);
        fits[b.k] = 'under';
      }
    }
    segs.forEach((seg, k) => {
      if (seg.dataset.fit !== fits[k]) seg.dataset.fit = fits[k];
    });

    const axis = this.renderRoot.querySelector<HTMLElement>('.marks');
    if (!axis) return;
    const plotWidth = axis.clientWidth;
    const labels = [...axis.querySelectorAll<HTMLElement>('.mark-label')].map((el) => ({
      id: el.dataset.id!,
      x: (parseFloat(el.style.insetInlineStart) / 100) * plotWidth,
      labelWidth: el.offsetWidth,
    }));
    const next = placeMarkerLabels(labels, plotWidth);
    if (JSON.stringify(next) !== JSON.stringify(this._placements)) this._placements = next;
  }

  // ── interaction ───────────────────────────────────────────────────────

  private _emitFocus(detail: LaneItemFocusDetail | null): void {
    this.dispatchEvent(new CustomEvent('item-focus', { detail, bubbles: true, composed: true }));
  }

  private _enter(e: Event, kind: 'segment' | 'marker', id: string, description?: string): void {
    this._emitFocus({ kind, id });
    // A bar too narrow for its label still has to say what it is.
    const el = e.currentTarget as HTMLElement;
    if (!description && kind === 'segment' && (el.dataset.fit === 'short' || el.dataset.fit === 'none')) description = el.getAttribute('aria-label') ?? undefined;
    if (!description) return;
    const root = this.renderRoot.querySelector<HTMLElement>('.root')!;
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const frame = root.getBoundingClientRect();
    const half = 140;
    const x = Math.min(Math.max(box.left + box.width / 2 - frame.left, Math.min(half, frame.width / 2)), Math.max(frame.width - half, frame.width / 2));
    this._tip = { text: description, x, y: box.top - frame.top };
  }

  private _leave(): void {
    this._emitFocus(null);
    this._tip = null;
  }

  private _onFocus(e: FocusEvent, kind: 'segment' | 'marker', id: string, description?: string): void {
    this._active = `${kind}:${id}`;
    this._enter(e, kind, id, description);
  }

  private _onKeydown(e: KeyboardEvent): void {
    // The handles and the app's own controls in the slots keep their keys.
    if (!(e.target instanceof Node) || !this.renderRoot.contains(e.target) || (e.target instanceof Element && e.target.closest('.handle'))) return;
    const order = this._order();
    const index = order.findIndex((o) => o.key === this._active);
    if (index < 0) return;
    const here = order[index];
    let target: (typeof order)[number] | undefined;
    const inline = getComputedStyle(this).direction === 'rtl' ? -1 : 1;
    const step = e.key === 'ArrowRight' ? inline : e.key === 'ArrowLeft' ? -inline : 0;
    if (step) {
      target = order[index + step];
      if (target && target.lane !== here.lane) target = undefined;
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const dir = e.key === 'ArrowDown' ? 1 : -1;
      for (let lane = here.lane + dir; lane >= 0 && lane < this.lanes.length && !target; lane += dir) {
        const row = order.filter((o) => o.lane === lane);
        target = row.sort((a, b) => Math.abs(a.at - here.at) - Math.abs(b.at - here.at))[0];
      }
    } else if (e.key === 'Home') {
      target = order.find((o) => o.lane === here.lane);
    } else if (e.key === 'End') {
      target = order.filter((o) => o.lane === here.lane).pop();
    } else if (e.key === 'Escape' && this._tip) {
      this._tip = null;
      return;
    } else {
      return;
    }
    e.preventDefault();
    if (!target || target.key === here.key) return;
    this._active = target.key;
    this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>(`[data-key="${CSS.escape(target.key)}"]`)?.focus());
  }

  private _activate(id: string): void {
    this.dispatchEvent(new CustomEvent('segment-activate', { detail: { id }, bubbles: true, composed: true }));
  }

  /** A click that lands on the lane itself — not on a segment, a handle or a control the app put in a slot. */
  private _onLaneClick(e: MouseEvent, id: string): void {
    for (const node of e.composedPath()) {
      if (node === e.currentTarget) break;
      if (node instanceof Element && node.matches(INTERACTIVE)) return;
    }
    this.dispatchEvent(new CustomEvent('lane-activate', { detail: { id }, bubbles: true, composed: true }));
  }

  // ── the editable band ─────────────────────────────────────────────────

  private get _editable(): LaneBand | undefined {
    return this.bands.find((b) => b.editable && b.lane === undefined);
  }

  /** How far one handle may go, given where the other one stands. */
  private _limits(b: LaneBand, edge: 'start' | 'end', scale: LaneScale): [number, number] {
    const start = laneTime(b.start);
    const end = laneTime(b.end);
    const min = Math.max(0, b.minSpan ?? 0);
    const max = b.maxSpan ?? Infinity;
    return edge === 'start' ? [Math.max(scale.start, end - max), end - min] : [start + min, Math.min(scale.end, start + max)];
  }

  private _moveHandle(edge: 'start' | 'end', t: number): void {
    const b = this._editable;
    if (!b) return;
    const [lo, hi] = this._limits(b, edge, this._scale);
    const v = Math.min(Math.max(t, lo), hi);
    const range: [number, number] = edge === 'start' ? [v, laneTime(b.end)] : [laneTime(b.start), v];
    if (range[0] === laneTime(b.start) && range[1] === laneTime(b.end)) return;
    this._emitRange(b.id, range);
  }

  private _emitRange(id: string, [start, end]: [number, number]): void {
    this.dispatchEvent(new CustomEvent('band-change', { detail: { id, start, end }, bubbles: true, composed: true }));
  }

  private _handleKey(e: KeyboardEvent, edge: 'start' | 'end'): void {
    const b = this._editable;
    if (!b) return;
    if (e.key === 'Escape' && this._drag) {
      this._emitRange(b.id, this._drag.from);
      this._endDrag();
      e.preventDefault();
      return;
    }
    const scale = this._scale;
    const step = this.axis.snap && this.axis.snap > 0 ? this.axis.snap : (scale.end - scale.start) / 100;
    const inline = getComputedStyle(this).direction === 'rtl' ? -1 : 1;
    const now = laneTime(edge === 'start' ? b.start : b.end);
    const [lo, hi] = this._limits(b, edge, scale);
    const to = ({ ArrowRight: now + step * inline, ArrowLeft: now - step * inline, ArrowUp: now + step, ArrowDown: now - step, Home: lo, End: hi } as Record<string, number>)[e.key];
    if (to === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    this._moveHandle(edge, to);
  }

  private _handleDown(e: PointerEvent, edge: 'start' | 'end'): void {
    const b = this._editable;
    if (!b || e.button !== 0) return;
    const handle = e.currentTarget as HTMLElement;
    handle.focus();
    this._drag = { edge, pointer: e.pointerId, from: [laneTime(b.start), laneTime(b.end)] };
    // The drag follows the pointer over the whole window until it is released — capture alone is not enough: the browser
    // may let it go (a frame boundary), and a 6px handle is left behind by the first move.
    window.addEventListener('pointermove', this._handleMove);
    window.addEventListener('pointerup', this._handleUp);
    window.addEventListener('pointercancel', this._handleUp);
    try {
      handle.setPointerCapture(e.pointerId);
    } catch {
      // A pointer the browser no longer knows cannot be captured; the window still hears it.
    }
    e.preventDefault();
  }

  private _handleMove = (e: PointerEvent): void => {
    if (!this._drag || e.pointerId !== this._drag.pointer) return;
    const axis = this.renderRoot.querySelector<HTMLElement>('.range');
    if (!axis) return;
    const box = axis.getBoundingClientRect();
    const rtl = getComputedStyle(this).direction === 'rtl';
    const fraction = Math.min(Math.max((rtl ? box.right - e.clientX : e.clientX - box.left) / box.width, 0), 1);
    const scale = this._scale;
    this._moveHandle(this._drag.edge, scale.snap(scale.invert(fraction)));
  };

  private _handleUp = (e: PointerEvent): void => {
    if (!this._drag || e.pointerId !== this._drag.pointer) return;
    // A cancelled pointer (the system took it) is not a choice: go back to where the drag started.
    if (e.type === 'pointercancel') {
      const b = this._editable;
      if (b) this._emitRange(b.id, this._drag.from);
    }
    this._endDrag();
  };

  private _endDrag(): void {
    this._drag = null;
    window.removeEventListener('pointermove', this._handleMove);
    window.removeEventListener('pointerup', this._handleUp);
    window.removeEventListener('pointercancel', this._handleUp);
  }

  private _valueText(t: number, edge: 'start' | 'end'): string {
    if (this.valueText) return this.valueText(t, edge);
    return this.axis.start instanceof Date ? new Date(t).toISOString().slice(0, 10) : String(+t.toFixed(4));
  }

  /** The editable band in the axis: its range under the tick labels and a slider at each end. */
  private _range(scale: LaneScale): TemplateResult | typeof nothing {
    const b = this._editable;
    if (!b) return nothing;
    const box = laneBox(scale, b.start, b.end);
    if (!box) return nothing;
    const name = b.label ?? b.id;
    // The numbers read out are steps from the start of the axis (snap steps, else axis units): assistive technology holds
    // them as small floats, where milliseconds since 1970 lose their last digits. What is spoken is the value text.
    const per = this.axis.snap && this.axis.snap > 0 ? this.axis.snap : 1;
    const unit = (t: number) => +((t - scale.start) / per).toFixed(4);
    const handle = (edge: 'start' | 'end') => {
      const t = laneTime(edge === 'start' ? b.start : b.end);
      const [lo, hi] = this._limits(b, edge, scale);
      return html`<div
        class="handle"
        part="handle"
        role="slider"
        tabindex="0"
        data-edge=${edge}
        aria-label=${(edge === 'start' ? b.startName : b.endName) ?? `${name} ${edge}`}
        aria-valuemin=${unit(lo)}
        aria-valuemax=${unit(hi)}
        aria-valuenow=${unit(t)}
        aria-valuetext=${this._valueText(t, edge)}
        .style=${`inset-inline-start: ${pct(scale.at(t))}`}
        @keydown=${(e: KeyboardEvent) => this._handleKey(e, edge)}
        @pointerdown=${(e: PointerEvent) => this._handleDown(e, edge)}
      ></div>`;
    };
    return html`<div class="range">
      <div class="window" part="window" .style=${`inset-inline-start: ${pct(box.left)}; width: ${pct(box.width)}`}></div>
      ${handle('start')}${handle('end')}
    </div>`;
  }

  // ── render ────────────────────────────────────────────────────────────

  private _segment(scale: LaneScale, s: LaneSegment, stackShare?: number): TemplateResult | typeof nothing {
    const box = stackShare === undefined ? laneBox(scale, s.start, s.end) : { left: 0, width: stackShare, cutStart: false, cutEnd: false };
    if (!box) return nothing;
    const key = `segment:${s.id}`;
    const lit = !this.highlight || this.highlight.includes(s.id);
    const span = laneTime(s.end) - laneTime(s.start);
    const overrun = s.overrunAt !== undefined && span > 0 ? (laneTime(s.overrunAt) - laneTime(s.start)) / span : undefined;
    const share = (value: number) => Math.min(Math.max(value, 0), 1);
    const style = [
      `inset-inline-start: ${pct(box.left)}`,
      `width: max(${pct(box.width)} - 2px, 3px)`,
      s.value !== undefined && `--_value: ${share(s.value)}`,
      s.progress !== undefined && `--_p: ${pct(share(s.progress))}`,
      overrun !== undefined && `--_o: ${pct(share(overrun))}`,
    ].filter(Boolean).join('; ');
    const around = this.labelPlacement === 'around' && stackShare === undefined;
    const two = Number(this.labelLines) === 2;
    const words = (label: string) => two
      ? html`<span class="name-line">${label}</span>${s.caption ? html` <small>${s.caption}</small>` : nothing}`
      : html`${label}`;
    const text = s.slim || s.value !== undefined || stackShare !== undefined
      ? nothing
      : around
        ? html`${s.label ? html`<span class="around" data-at="above">${s.label}</span>` : nothing}${s.caption || s.note
            ? html`<span class="around" data-at="below"><b>${s.caption ?? ''}</b>${s.note ? html`<span>${s.note}</span>` : nothing}</span>`
            : nothing}`
        : html`${s.changed ? html`<span class="dot"></span>` : nothing}${s.label
            ? html`<span class="txt long">${two ? words(s.label) : html`${s.label}${s.caption ? html`<small>${s.caption}</small>` : nothing}`}</span>`
            : nothing}${s.shortLabel ? html`<span class="txt short">${words(s.shortLabel)}</span>` : nothing}${this.labelOverflow === 'below' && s.label
            ? html`<span class="under">${s.label}</span>`
            : nothing}`;
    return html`<button
      type="button"
      class="seg"
      part="segment"
      data-key=${key}
      data-shape=${s.shape ?? 'fill'}
      data-tone=${s.tone ?? 'neutral'}
      ?data-slim=${s.slim}
      ?data-value=${s.value !== undefined}
      ?data-progress=${s.progress !== undefined}
      ?data-early=${two && s.progress !== undefined && s.progress <= 0.5}
      ?data-overrun=${overrun !== undefined}
      ?data-open-end=${s.openEnd}
      data-flagged=${s.flagged === 'warning' ? 'warning' : s.flagged ? '' : nothing}
      ?data-selected=${s.selected}
      ?data-late=${s.late}
      ?data-current=${s.current}
      ?data-cut-start=${box.cutStart}
      ?data-cut-end=${box.cutEnd}
      ?data-lit=${lit}
      ?inert=${s.inert}
      aria-hidden=${s.inert ? 'true' : nothing}
      tabindex=${s.inert ? nothing : this._active === key ? 0 : -1}
      aria-label=${s.name ?? ([s.label, s.caption, s.note].filter(Boolean).join(', ') || nothing)}
      aria-description=${s.description ?? nothing}
      aria-pressed=${s.selected === undefined ? nothing : String(s.selected)}
      .style=${style}
      @click=${() => this._activate(s.id)}
      @pointerenter=${(e: Event) => this._enter(e, 'segment', s.id, s.description)}
      @pointerleave=${this._leave}
      @focus=${(e: FocusEvent) => this._onFocus(e, 'segment', s.id, s.description)}
      @blur=${this._leave}
    >${text}</button>`;
  }

  private _band(scale: LaneScale, b: LaneBand): TemplateResult | typeof nothing {
    const box = laneBox(scale, b.start, b.end);
    if (!box) return nothing;
    return html`<div
      class="band"
      data-kind=${b.kind ?? 'off'}
      data-tone=${b.tone ?? nothing}
      .style=${`inset-inline-start: ${pct(box.left)}; width: ${pct(box.width)}`}
    >${b.label ?? nothing}</div>`;
  }

  private _marker(scale: LaneScale, m: LaneMarker): TemplateResult | typeof nothing {
    const t = laneTime(m.at);
    if (t < scale.start || t > scale.end) return nothing;
    const at = pct(scale.at(t));
    const kind = m.kind ?? 'line';
    if (kind === 'line') {
      return html`<div class="line" data-tone=${m.tone ?? nothing} ?data-dashed=${m.dashed} ?data-behind=${m.behind} .style=${`inset-inline-start: ${at}`}></div>`;
    }
    const key = `marker:${m.id}`;
    const focusable = !!m.description;
    return html`<button
      type="button"
      class="pin"
      data-key=${key}
      data-kind=${kind}
      data-tone=${m.tone ?? nothing}
      ?data-hollow=${m.hollow}
      tabindex=${focusable ? (this._active === key ? 0 : -1) : nothing}
      ?inert=${!focusable}
      aria-hidden=${focusable ? nothing : 'true'}
      aria-label=${m.name ?? m.label ?? nothing}
      aria-description=${m.description ?? nothing}
      .style=${`inset-inline-start: ${at}`}
      @pointerenter=${(e: Event) => this._enter(e, 'marker', m.id, m.description)}
      @pointerleave=${this._leave}
      @focus=${(e: FocusEvent) => this._onFocus(e, 'marker', m.id, m.description)}
      @blur=${this._leave}
    ></button>`;
  }

  private _axis(scale: LaneScale): TemplateResult {
    const ticks = (this.axis.ticks ?? []).filter((t) => laneTime(t.at) >= scale.start && laneTime(t.at) <= scale.end);
    const rows = ([1, 0] as const).map((row) => ticks.filter((t) => (t.row ?? 0) === row)).filter((r) => r.length);
    const labelled = this.markers.filter((m) => m.label && laneTime(m.at) >= scale.start && laneTime(m.at) <= scale.end);
    const markRows = Math.max(0, ...this._placements.map((p) => p.row + 1), labelled.length ? 1 : 0);
    const tickRow = (list: LaneTick[]) => html`<div class="ticks">
      ${list.map((t) => {
        if (!t.label) return nothing;
        const at = scale.at(t.at);
        if (t.end !== undefined) {
          const width = scale.at(t.end) - at;
          return html`<span class="tick" data-cell ?data-current=${t.current} ?data-muted=${t.muted} .style=${`inset-inline-start: ${pct(at)}; width: ${pct(width)}`}>${t.label}</span>`;
        }
        const edge = at <= 0.001 ? 'start' : at >= 0.999 ? 'end' : nothing;
        return html`<span class="tick" data-edge=${edge} ?data-current=${t.current} ?data-muted=${t.muted} .style=${`inset-inline-start: ${pct(at)}`}>${t.label}</span>`;
      })}
    </div>`;
    const marks = html`<div class="marks" .style=${`height: ${markRows * 18}px`}>
      ${labelled.map((m) => {
        const place = this._placements.find((p) => p.id === m.id);
        return html`<span
          class="mark-label"
          data-id=${m.id}
          data-tone=${m.tone ?? nothing}
          data-side=${place?.side ?? 'end'}
          ?data-flag=${m.flag}
          .style=${`inset-inline-start: ${pct(scale.at(m.at))}; bottom: ${(place?.row ?? 0) * 18}px`}
          >${m.label}</span
        >`;
      })}
    </div>`;
    const bottom = this.axisEdge === 'bottom';
    return html`${bottom
        ? html`<div class="axis-row"><div class="axis" aria-hidden="true">${marks}</div></div>`
        : nothing}
      <div class="axis-row" data-edge=${this.axisEdge} part="axis" ?data-range=${!!this._editable}>
        <div class="corner"><slot name="corner"></slot></div>
        <div class="axis" aria-hidden="true">${bottom ? nothing : marks}${rows.map(tickRow)}</div>
        ${this._range(scale)}
        <div class="axis-end"><slot name="axis-end"></slot></div>
      </div>`;
  }

  private _lane(scale: LaneScale, lane: Lane, first: boolean): TemplateResult {
    const tracks = this._trackList;
    const last = tracks[tracks.length - 1].id;
    const segments = this._laneSegments(lane.id);
    const rules = (this.axis.ticks ?? []).filter((t) => t.major && laneTime(t.at) > scale.start && laneTime(t.at) < scale.end);
    const sid = slotId(lane.id);
    const markers = this.markers.filter((m) => m.lane === lane.id || (m.lane === undefined && (first || (m.kind ?? 'line') === 'line')));
    const inTrack = (m: LaneMarker) => (m.kind ?? 'line') !== 'line' && m.track !== undefined && tracks.some((t) => t.id === m.track);
    const current = this.currentLane !== null && this.currentLane === lane.id;
    return html`<div
      class="lane"
      part=${current ? 'lane lane-current' : 'lane'}
      role="listitem"
      data-lane=${lane.id}
      ?data-current=${current}
      aria-current=${current ? 'true' : nothing}
      aria-label=${lane.label ?? nothing}
      @click=${(e: MouseEvent) => this._onLaneClick(e, lane.id)}
    >
      <div class="lane-head">
        <slot name="head-${sid}">
          ${lane.label ? html`<div class="lane-label">${lane.label}</div>` : nothing}
          ${lane.caption ? html`<div class="lane-caption">${lane.caption}</div>` : nothing}
        </slot>
      </div>
      <div class="plot">
        ${this.bands.filter((b) => b.lane === undefined || b.lane === lane.id).map((b) => this._band(scale, b))}
        ${rules.map((t) => html`<div class="rule" .style=${`inset-inline-start: ${pct(scale.at(t.at))}`}></div>`)}
        ${tracks.map(
          (track) => html`<div class="track" data-track=${track.id} ?data-main=${track.id === last} .style=${track.size ? `--_size: ${track.size}px` : ''}>
            ${segments.filter((s) => (s.track ?? last) === track.id).map((s) => this._segment(scale, s))}
            ${markers.filter((m) => inTrack(m) && m.track === track.id).map((m) => this._marker(scale, m))}
          </div>`,
        )}
        ${markers.filter((m) => !inTrack(m)).map((m) => this._marker(scale, m))}
      </div>
      <div class="lane-end"><slot name="end-${sid}"></slot></div>
      <div class="lane-detail"><slot name="detail-${sid}"></slot></div>
    </div>`;
  }

  /** One lane as a list: the main track's segments, each bar as long as its share of the longest. */
  private _stack(scale: LaneScale): TemplateResult {
    const lane = this.lanes[0];
    const last = this._trackList[this._trackList.length - 1].id;
    const rows = this._laneSegments(lane.id).filter((s) => (s.track ?? last) === last && !s.inert);
    const longest = Math.max(...rows.map((s) => laneTime(s.end) - laneTime(s.start)), 0) || 1;
    return html`<ul class="stack">
      ${rows.map(
        (s) => html`<li ?data-current=${s.current || s.progress !== undefined} ?data-overrun=${s.overrunAt !== undefined} data-tone=${s.tone ?? 'neutral'}>
          <span class="name" aria-hidden="true">${s.label ?? s.name ?? ''}</span>
          <span class="meter">${this._segment(scale, s, Math.max((laneTime(s.end) - laneTime(s.start)) / longest, 0.06))}</span>
          <span class="cap" aria-hidden="true">${[s.caption, s.note].filter(Boolean).join(' · ')}</span>
        </li>`,
      )}
    </ul>`;
  }

  protected render(): TemplateResult {
    const scale = this._scale;
    const headless = !this.lanes.some((l) => l.label || l.caption);
    let group: string | undefined;
    return html`<div
      class="root"
      part="root"
      role="group"
      aria-label=${this.label || nothing}
      aria-describedby=${this.summary ? 'summary' : nothing}
      data-labels=${this.labelPlacement}
      data-overflow=${this.labelOverflow}
      ?data-two=${Number(this.labelLines) === 2}
      ?data-behind=${this.markers.some((m) => m.behind)}
      ?data-notes=${this.segments.some((s) => s.note)}
      ?data-headless=${headless}
      ?data-wrapped=${this._wrapped}
      ?data-dim=${!!this.highlight}
      @keydown=${this._onKeydown}
    >
      ${this.summary ? html`<p id="summary" class="sr">${this.summary}</p>` : nothing}
      ${this._stacked
        ? this._stack(scale)
        : html`${this._axis(scale)}
            <div class="lanes" role="list">
              ${this.lanes.map((lane) => {
                const header = lane.group !== undefined && lane.group !== group ? html`<div class="group" role="presentation">${lane.group}</div>` : nothing;
                group = lane.group;
                return html`${header}${this._lane(scale, lane, lane === this.lanes[0])}`;
              })}
              ${this.lanes.length ? nothing : html`<slot name="empty"></slot>`}
            </div>`}
      ${this._tip
        ? html`<div class="tip" role="presentation" .style=${`inset-inline-start: ${this._tip.x}px; top: ${this._tip.y}px`}>${this._tip.text}</div>`
        : nothing}
    </div>`;
  }
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- see the class
export interface TimeLanes {
  addEventListener<K extends keyof TimeLanesEventMap>(type: K, listener: (this: TimeLanes, ev: TimeLanesEventMap[K]) => unknown, options?: boolean | AddEventListenerOptions): void;
  addEventListener<K extends keyof HTMLElementEventMap>(type: K, listener: (this: TimeLanes, ev: HTMLElementEventMap[K]) => unknown, options?: boolean | AddEventListenerOptions): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  removeEventListener<K extends keyof TimeLanesEventMap>(type: K, listener: (this: TimeLanes, ev: TimeLanesEventMap[K]) => unknown, options?: boolean | EventListenerOptions): void;
  removeEventListener<K extends keyof HTMLElementEventMap>(type: K, listener: (this: TimeLanes, ev: HTMLElementEventMap[K]) => unknown, options?: boolean | EventListenerOptions): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}
