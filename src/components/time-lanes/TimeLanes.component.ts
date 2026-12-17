import { html, nothing, LitElement, type CSSResultGroup, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { styleMap } from 'lit/directives/style-map.js';

import { styles } from './TimeLanes.styles.js';
import { createLaneScale, laneBox, laneTime, placeMarkerLabels, type LabelPlacement, type LaneScale } from '../../lanes/LaneScale.js';
import type { Lane, LaneAxis, LaneBand, LaneMarker, LaneSegment, LaneTick, LaneTrack } from '../../lanes/types.js';

/** Detail of `item-focus`: what the pointer or the keyboard focus is on, or `null` when it left. */
export interface LaneItemFocusDetail {
  kind: 'segment' | 'marker';
  id: string;
}

/** The events `<d-time-lanes>` fires, by name. */
export interface TimeLanesEventMap {
  'item-focus': CustomEvent<LaneItemFocusDetail | null>;
  'segment-activate': CustomEvent<{ id: string }>;
}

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
 * @slot head-{laneId} - Replaces a lane's header (label and caption).
 * @slot end-{laneId} - A cell after a lane's plot.
 * @slot detail-{laneId} - A full-width row under a lane.
 * @slot empty - Shown over the plot when there are no lanes.
 *
 * @fires item-focus - The pointer or the focus entered a segment or a marker (`detail`: kind and id), or left (`detail`: `null`).
 * @fires segment-activate - A segment was clicked or activated from the keyboard (`detail`: `{ id }`).
 *
 * @csspart root - The grid that holds the axis and the lanes.
 * @csspart axis - The axis header.
 * @csspart lane - One lane row.
 * @csspart segment - A segment.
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

  /** Where the tick labels sit. */
  @property({ type: String, attribute: 'axis-edge' }) axisEdge: 'top' | 'bottom' = 'top';

  /**
   * Below this width (in pixels) a single lane is drawn as a list — one row per segment, its bar as long as its
   * share of the longest. `0` (default) never stacks.
   */
  @property({ type: Number, attribute: 'stack-below' }) stackBelow = 0;

  @state() private _placements: LabelPlacement[] = [];
  @state() private _stacked = false;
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
    if (stacked !== this._stacked) {
      this._stacked = stacked;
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
      const room = seg.clientWidth;
      if (long.scrollWidth + 16 <= room) return 'long';
      const short = seg.querySelector<HTMLElement>('.short');
      return short && short.offsetWidth + 4 <= room ? 'short' : 'none';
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

  // ── render ────────────────────────────────────────────────────────────

  private _segment(scale: LaneScale, s: LaneSegment, stackShare?: number): TemplateResult | typeof nothing {
    const box = stackShare === undefined ? laneBox(scale, s.start, s.end) : { left: 0, width: stackShare, cutStart: false, cutEnd: false };
    if (!box) return nothing;
    const key = `segment:${s.id}`;
    const lit = !this.highlight || this.highlight.includes(s.id);
    const span = laneTime(s.end) - laneTime(s.start);
    const overrun = s.overrunAt !== undefined && span > 0 ? (laneTime(s.overrunAt) - laneTime(s.start)) / span : undefined;
    const style = {
      insetInlineStart: pct(box.left),
      width: `max(${pct(box.width)} - 2px, 3px)`,
      '--_value': s.value !== undefined ? String(Math.min(Math.max(s.value, 0), 1)) : undefined,
      '--_p': s.progress !== undefined ? pct(Math.min(Math.max(s.progress, 0), 1)) : undefined,
      '--_o': overrun !== undefined ? pct(Math.min(Math.max(overrun, 0), 1)) : undefined,
    };
    const around = this.labelPlacement === 'around' && stackShare === undefined;
    const text = s.slim || s.value !== undefined || stackShare !== undefined
      ? nothing
      : around
        ? html`${s.label ? html`<span class="around" data-at="above">${s.label}</span>` : nothing}${s.caption || s.note
            ? html`<span class="around" data-at="below"><b>${s.caption ?? ''}</b>${s.note ? html`<span>${s.note}</span>` : nothing}</span>`
            : nothing}`
        : html`${s.changed ? html`<span class="dot"></span>` : nothing}${s.label
            ? html`<span class="txt long">${s.label}${s.caption ? html`<small>${s.caption}</small>` : nothing}</span>`
            : nothing}${s.shortLabel ? html`<span class="txt short">${s.shortLabel}</span>` : nothing}${this.labelOverflow === 'below' && s.label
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
      ?data-overrun=${overrun !== undefined}
      ?data-open-end=${s.openEnd}
      ?data-flagged=${s.flagged}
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
      style=${styleMap(style)}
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
      style=${styleMap({ insetInlineStart: pct(box.left), width: pct(box.width) })}
    >${b.label ?? nothing}</div>`;
  }

  private _marker(scale: LaneScale, m: LaneMarker): TemplateResult | typeof nothing {
    const t = laneTime(m.at);
    if (t < scale.start || t > scale.end) return nothing;
    const at = pct(scale.at(t));
    const kind = m.kind ?? 'line';
    if (kind === 'line') {
      return html`<div class="line" data-tone=${m.tone ?? nothing} ?data-dashed=${m.dashed} style=${styleMap({ insetInlineStart: at })}></div>`;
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
      style=${styleMap({ insetInlineStart: at })}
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
          return html`<span class="tick" data-cell ?data-current=${t.current} ?data-muted=${t.muted} style=${styleMap({ insetInlineStart: pct(at), width: pct(width) })}>${t.label}</span>`;
        }
        const edge = at <= 0.001 ? 'start' : at >= 0.999 ? 'end' : nothing;
        return html`<span class="tick" data-edge=${edge} ?data-current=${t.current} ?data-muted=${t.muted} style=${styleMap({ insetInlineStart: pct(at) })}>${t.label}</span>`;
      })}
    </div>`;
    const marks = html`<div class="marks" style=${styleMap({ height: `${markRows * 18}px` })}>
      ${labelled.map((m) => {
        const place = this._placements.find((p) => p.id === m.id);
        return html`<span
          class="mark-label"
          data-id=${m.id}
          data-tone=${m.tone ?? nothing}
          data-side=${place?.side ?? 'end'}
          ?data-flag=${m.flag}
          style=${styleMap({ insetInlineStart: pct(scale.at(m.at)), bottom: `${(place?.row ?? 0) * 18}px` })}
          >${m.label}</span
        >`;
      })}
    </div>`;
    const bottom = this.axisEdge === 'bottom';
    return html`${bottom
        ? html`<div class="axis-row"><div class="axis" aria-hidden="true">${marks}</div></div>`
        : nothing}
      <div class="axis-row" data-edge=${this.axisEdge} part="axis">
        <div class="corner"><slot name="corner"></slot></div>
        <div class="axis" aria-hidden="true">${bottom ? nothing : marks}${rows.map(tickRow)}</div>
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
    return html`<div class="lane" part="lane" role="listitem" data-lane=${lane.id} aria-label=${lane.label ?? nothing}>
      <div class="lane-head">
        <slot name="head-${sid}">
          ${lane.label ? html`<div class="lane-label">${lane.label}</div>` : nothing}
          ${lane.caption ? html`<div class="lane-caption">${lane.caption}</div>` : nothing}
        </slot>
      </div>
      <div class="plot">
        ${this.bands.filter((b) => b.lane === undefined || b.lane === lane.id).map((b) => this._band(scale, b))}
        ${rules.map((t) => html`<div class="rule" style=${styleMap({ insetInlineStart: pct(scale.at(t.at)) })}></div>`)}
        ${tracks.map(
          (track) => html`<div class="track" data-track=${track.id} ?data-main=${track.id === last} style=${styleMap({ '--_size': track.size ? `${track.size}px` : undefined })}>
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
        (s) => html`<li ?data-current=${s.progress !== undefined}>
          <span class="name" aria-hidden="true">${s.label ?? s.name ?? ''}</span>
          <span class="meter">${this._segment(scale, s, Math.max((laneTime(s.end) - laneTime(s.start)) / longest, 0.06))}</span>
          <span class="cap" aria-hidden="true">${s.caption ?? ''}</span>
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
      ?data-headless=${headless}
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
        ? html`<div class="tip" role="presentation" style=${styleMap({ insetInlineStart: `${this._tip.x}px`, top: `${this._tip.y}px` })}>${this._tip.text}</div>`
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
