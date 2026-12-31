import { css } from 'lit';

export const styles = css`
  :host {
    display: block;
    min-width: 0;
    font-family: var(--u-font-base, system-ui, sans-serif);
    color: var(--u-txt-color, #212121);

    --_ink: var(--u-txt-color, #212121);
    --_on-ink: var(--u-bg-color, #FFFFFF);
    --_weak: var(--u-txt-color-weak, #616161);
    --_line: var(--u-border-color-weak, #EEEEEE);
    --_line-strong: var(--u-border-color-strong, #BDBDBD);
    --_sunken: var(--u-canvas-bg-color, #F5F5F5);
    --_surface: var(--u-bg-color, #FFFFFF);
    --_now: var(--d-lanes-now-color, var(--_ink));

    --_bar: var(--d-lanes-bar-size, 30px);
    --_slim: var(--d-lanes-slim-size, 10px);
    --_gap: var(--d-lanes-track-gap, 8px);
    --_pad: var(--d-lanes-lane-padding, 10px);
    --_radius: var(--d-lanes-bar-radius, 5px);
    --_head: var(--d-lanes-head-width, max-content);
  }
  :host([hidden]) {
    display: none;
  }

  .root {
    position: relative;
    display: grid;
    grid-template-columns: [head] var(--_head) [plot] minmax(0, 1fr) [end] auto;
    min-width: 0;
  }
  .root[data-headless] {
    grid-template-columns: [head] 0 [plot] minmax(0, 1fr) [end] auto;
  }

  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  /* ── axis header ─────────────────────────────────────────────────────── */
  .axis-row {
    display: grid;
    grid-template-columns: subgrid;
    grid-column: 1 / -1;
  }
  .axis-row[data-edge='bottom'] {
    order: 99;
  }
  .corner {
    grid-column: head;
    align-self: end;
    font-size: var(--u-text-label-size, 13px);
    color: var(--_weak);
  }
  .axis {
    grid-column: plot;
    position: relative;
    min-width: 0;
  }
  .marks {
    position: relative;
  }
  .mark-label {
    position: absolute;
    bottom: 0;
    white-space: nowrap;
    font-size: var(--d-lanes-text-size, var(--u-text-label-size, 13px));
    font-weight: 600;
    line-height: 18px;
    color: var(--_tone-words, var(--_tone, var(--_ink)));
  }
  .mark-label[data-flag] {
    padding: 0 8px;
    border-radius: 6px;
    border-end-start-radius: 0;
    background: var(--_tone, var(--_ink));
    color: var(--d-lanes-flag-color, var(--_on-ink));
    line-height: 18px; /* no taller than its row: a scrolling parent would cut the top */
    translate: 0 0;
  }
  .mark-label[data-flag][data-tone='warning'] {
    background: var(--_tone-words);
  }
  .mark-label[data-flag][data-side='start'] {
    border-end-start-radius: 6px;
    border-end-end-radius: 0;
    translate: -100% 0;
  }
  .mark-label[data-side='start']:not([data-flag]) {
    translate: calc(-100% - 6px) 0;
  }
  .mark-label[data-side='end']:not([data-flag]) {
    translate: 6px 0;
  }
  .ticks {
    position: relative;
    height: 18px;
    font-size: var(--u-text-overline-size, 11px);
    font-weight: 500;
    line-height: 18px;
    color: var(--_weak);
  }
  .tick {
    position: absolute;
    top: 0;
    white-space: nowrap;
    translate: -50% 0;
  }
  .tick[data-cell] {
    translate: none;
    overflow: hidden;
    text-align: center;
  }
  .tick[data-edge='start'] {
    translate: none;
  }
  .tick[data-edge='end'] {
    translate: -100% 0;
  }
  .tick[data-current] {
    color: var(--_ink);
    font-weight: 700;
  }
  /* Lighter by weight, not by opacity: a small label at 60% falls to 2.5:1 on its ground. */
  .tick[data-muted] {
    color: var(--_weak);
    font-weight: 400;
  }
  .tick[data-muted][data-current] {
    font-weight: 700;
  }

  /* ── lanes ───────────────────────────────────────────────────────────── */
  .lanes {
    display: grid;
    grid-template-columns: subgrid;
    grid-column: 1 / -1;
  }
  .group {
    grid-column: 1 / -1;
    padding: 6px 0;
    font-size: var(--u-text-label-size, 13px);
    font-weight: 600;
    color: var(--_weak);
  }
  .lane {
    display: grid;
    grid-template-columns: subgrid;
    grid-column: 1 / -1;
    border-top: var(--d-lanes-lane-rule, 0 solid transparent);
  }
  .lane-head {
    grid-column: head;
    align-self: center;
    min-width: 0;
    padding-inline-end: 12px;
    overflow: hidden;
  }
  .root[data-headless] .lane-head {
    padding: 0;
  }
  .lane-label {
    font-size: var(--u-text-body-size, 14px);
    font-weight: 600;
    white-space: nowrap;
  }
  .lane-caption {
    font-size: var(--u-text-label-size, 13px);
    color: var(--_weak);
    white-space: nowrap;
  }
  .plot {
    grid-column: plot;
    position: relative;
    min-width: 0;
    padding-block: var(--_pad);
    display: flex;
    flex-direction: column;
    gap: var(--_gap);
  }
  .lane-end {
    grid-column: end;
    align-self: center;
  }
  .lane-detail {
    grid-column: 1 / -1;
  }

  .track {
    position: relative;
    height: var(--_size, var(--_bar));
  }
  .root[data-labels='around'] {
    --_around: var(--d-lanes-around-space, 22px);
  }
  .root[data-labels='around'] .track {
    margin-block: var(--_around);
  }
  /* a note is a second line under the bar */
  .root[data-labels='around'][data-notes] .track {
    margin-block-end: calc(var(--_around) + 1.3 * var(--d-lanes-text-size, var(--u-text-label-size, 13px)));
  }

  /* tick lines and bands sit behind the tracks, markers in front */
  .rule {
    position: absolute;
    inset-block: 0;
    width: 1px;
    background: var(--_line);
    pointer-events: none;
  }
  .band {
    position: absolute;
    inset-block: 0;
    pointer-events: none;
    display: grid;
    place-items: center;
    overflow: hidden;
    font-size: var(--d-lanes-text-size, var(--u-text-label-size, 13px));
    font-weight: 600;
    white-space: nowrap;
    color: var(--_tone-words, var(--_tone, var(--_weak)));
  }
  .band[data-kind='off'] {
    background: var(--_sunken);
  }
  .band[data-kind='past'] {
    background: color-mix(in srgb, var(--_sunken) 55%, transparent);
    z-index: 3;
  }
  .band[data-kind='window'] {
    background: var(--u-primary-bg-color, #E3F2FD);
  }
  .band[data-kind='slack'] {
    inset-block: auto;
    top: calc(var(--_pad) + var(--_around, 0px));
    height: var(--_bar);
    border-radius: var(--_radius);
    background: repeating-linear-gradient(
      135deg in srgb,
      color-mix(in srgb, var(--_tone, var(--u-success-color, #2E7D32)) 16%, transparent) 0 5px,
      transparent 5px 10px
    );
    color: var(--_tone-words, var(--_tone, var(--u-success-color-strong, #1B5E20)));
  }
  .band[data-kind='idle'] {
    inset-block: auto;
    top: calc(var(--_pad) + var(--_around, 0px));
    height: var(--_bar);
    border-radius: var(--_radius);
    background: var(--_sunken);
  }
  .band[data-kind='idle'][data-tone] {
    background: color-mix(in srgb, var(--_tone) 14%, var(--_surface));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--_tone) 40%, var(--_surface));
  }
  .band[data-kind='clash'] {
    inset-block: 4px;
    border: 1.5px solid var(--_tone, var(--u-danger-color, #D32F2F));
    border-radius: var(--_radius);
    background: color-mix(in srgb, var(--_tone, var(--u-danger-color, #D32F2F)) 14%, transparent);
    z-index: 2;
  }
  .band[data-kind='unknown'] {
    background: repeating-linear-gradient(90deg in srgb, var(--_sunken) 0 6px, transparent 6px 12px);
  }

  /* ── segments ────────────────────────────────────────────────────────── */
  .seg {
    position: absolute;
    bottom: 0;
    height: 100%;
    box-sizing: border-box;
    margin: 0;
    padding: 0 8px;
    border: 0;
    border-radius: var(--_radius);
    background: var(--_paint);
    color: var(--_on);
    font: inherit;
    font-size: var(--d-lanes-text-size, var(--u-text-label-size, 13px));
    font-weight: 600;
    line-height: 1.25;
    text-align: start;
    cursor: default;
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    z-index: 1;

    --_paint: var(--_ink);
    --_on: var(--_on-ink);
    --_edge: var(--_ink);
    --_soft: color-mix(in srgb, var(--_paint) 30%, var(--_surface));
  }
  .seg[data-tone='accent'] {
    --_paint: var(--u-primary-color, #1976D2);
    --_on: var(--u-primary-txt-color, #FFFFFF);
    --_edge: var(--u-primary-color, #1976D2);
  }
  .seg[data-tone='now'] {
    --_paint: var(--_now);
    --_edge: var(--_now);
  }
  .seg[data-tone='success'] {
    --_paint: var(--u-success-color, #2E7D32);
    --_on: var(--u-success-txt-color, #FFFFFF);
    --_edge: var(--u-success-color, #2E7D32);
  }
  .seg[data-tone='warning'] {
    --_paint: var(--u-warning-color, #FDD835);
    --_on: var(--u-warning-txt-color, #000000);
    --_edge: var(--u-warning-color, #FDD835);
  }
  .seg[data-tone='danger'] {
    --_paint: var(--u-danger-color, #D32F2F);
    --_on: var(--u-danger-txt-color, #FFFFFF);
    --_edge: var(--u-danger-color, #D32F2F);
  }
  .seg[data-tone='muted'] {
    --_paint: var(--_sunken);
    --_on: var(--_weak);
    --_edge: var(--_line-strong);
  }
  .seg[data-cut-start] {
    border-start-start-radius: 0;
    border-end-start-radius: 0;
  }
  .seg[data-cut-end] {
    border-start-end-radius: 0;
    border-end-end-radius: 0;
  }

  .seg[data-shape='outline'],
  .seg[data-shape='dashed'],
  .seg[data-shape='hatched'] {
    background: transparent;
    color: var(--_ink);
    border: 1.5px solid var(--_edge);
  }
  /* a line behind the bars: they have a face of their own, or it shows through */
  .root[data-behind] .seg:is([data-shape='outline'], [data-shape='dashed']) {
    background: var(--_surface);
  }
  .seg[data-shape='outline'][data-tone='neutral'],
  .seg[data-shape='dashed'][data-tone='neutral'],
  .seg[data-shape='hatched'][data-tone='neutral'] {
    border-color: var(--_line-strong);
  }
  .seg[data-shape='dashed'] {
    border-style: dashed;
  }
  .seg[data-shape='hatched'] {
    background: repeating-linear-gradient(
      135deg in srgb,
      var(--_surface) 0 4px,
      color-mix(in srgb, var(--_edge) 22%, var(--_surface)) 4px 6px
    );
  }
  .seg[data-slim] {
    height: var(--_slim);
    bottom: calc((100% - var(--_slim)) / 2);
    border-radius: 999px;
    padding: 0;
    z-index: 2;
  }
  .seg[data-value] {
    height: calc(var(--_value) * 100%);
    padding: 0;
  }
  /* done part solid, the rest lighter with ruled lines — reads without colour */
  .seg[data-progress] {
    background:
      linear-gradient(90deg, var(--_paint) 0 var(--_p), transparent var(--_p)),
      repeating-linear-gradient(90deg in srgb, var(--_paint) 0 4px, color-mix(in srgb, var(--_paint) 55%, var(--_surface)) 4px 6px);
    color: var(--_on);
  }
  .seg[data-overrun] {
    background: linear-gradient(
      90deg,
      var(--_paint) 0 var(--_o),
      var(--u-warning-color, #FDD835) var(--_o) 100%
    );
  }
  .seg[data-open-end] {
    border-inline-end: 0;
    border-start-end-radius: 0;
    border-end-end-radius: 0;
    mask-image: linear-gradient(90deg, #000 calc(100% - 28px), transparent);
  }
  .seg[data-flagged] {
    outline: 2px solid var(--u-danger-color, #D32F2F);
    outline-offset: 1px;
  }
  .seg[data-flagged='warning'] {
    outline-color: var(--u-warning-color, #FDD835);
    outline-width: 3px;
  }
  .seg[data-selected] {
    box-shadow: 0 0 0 2px var(--_surface), 0 0 0 4px var(--_ink);
    z-index: 4;
  }
  .seg[data-late]::after {
    content: '';
    position: absolute;
    inset-block: 0;
    inset-inline-end: 0;
    width: 5px;
    border-start-end-radius: var(--_radius);
    border-end-end-radius: var(--_radius);
    background: var(--u-danger-color, #D32F2F);
  }
  .dot {
    flex: none;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: currentColor;
  }
  .seg:focus-visible,
  .pin:focus-visible,
  .knob:focus-visible {
    outline: 2px solid var(--u-focus-ring-color, #1565C0);
    outline-offset: 2px;
    z-index: 5;
  }
  .seg[inert] {
    z-index: 0;
  }

  .txt {
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis; /* ellipsis-ok: a label that does not fit gives way to the short one, and hover or focus shows the full text in the tip */
  }
  .txt small {
    font-size: inherit;
    font-weight: 400;
    opacity: 0.85;
    margin-inline-start: 6px;
  }
  /* two lines: the label at its natural width (measured), the caption under it cut to the bar */
  .root[data-two] .txt {
    display: grid;
    justify-items: start;
  }
  .root[data-two] .name-line {
    width: max-content;
  }
  .root[data-two] .txt small {
    margin: 0;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis; /* ellipsis-ok: the accessible name and the tip carry the caption in full */
    font-size: var(--d-lanes-caption-size, 0.92em);
    line-height: 1.35;
  }
  .root[data-two] .seg[data-fit='short'] {
    justify-content: flex-start;
    padding-inline: 5px 2px;
  }
  /* on a hatched bar both lines stand on the plain ground */
  /* words cover the part still to do: a flat, lighter paint there — stripes would run through them */
  .root[data-two] .seg[data-progress][data-tone='neutral'] {
    background: linear-gradient(90deg, var(--_paint) 0 var(--_p), color-mix(in srgb, var(--_paint) 72%, var(--_surface)) var(--_p));
  }
  .root[data-two] .seg[data-early] .txt {
    padding-inline-start: var(--_p);
  }
  .root[data-two] .seg[data-shape='hatched'] :is(.name-line, small) {
    padding-inline-end: 4px;
    background: var(--_surface);
  }
  /* the short label stays measurable while it is not the one shown */
  .seg .short {
    position: absolute;
    visibility: hidden;
  }
  .seg[data-fit='short'] .long,
  .seg[data-fit='none'] .long {
    display: none;
  }
  .seg[data-fit='short'] .short {
    position: static;
    visibility: visible;
  }
  .seg[data-fit='short'],
  .seg[data-fit='none'] {
    padding-inline: 2px;
    justify-content: center;
  }

  /* a label that fits no way inside is written under its bar */
  .seg .under {
    position: absolute;
    inset-block-start: calc(100% + 4px);
    inset-inline-start: 0;
    white-space: nowrap;
    font-size: var(--d-lanes-text-size, var(--u-text-caption-size, 12px));
    font-weight: 500;
    color: var(--_weak);
    visibility: hidden;
    pointer-events: none;
  }
  .seg[data-fit='under'] .under {
    visibility: visible;
  }
  .seg[data-fit='under'] .long {
    display: none;
  }
  .seg[data-fit='under'] {
    padding-inline: 2px;
  }
  .root[data-overflow='below'] .track[data-main] {
    margin-block-end: var(--d-lanes-under-space, 20px);
  }

  /* labels around the bar: name above, caption below, both anchored to the segment start */
  .around {
    position: absolute;
    inset-inline-start: 0;
    white-space: nowrap;
    color: var(--_ink);
    pointer-events: none;
  }
  .around[data-at='above'] {
    bottom: calc(100% + 4px);
    font-size: var(--d-lanes-text-size, var(--u-text-label-size, 13px));
    font-weight: 600;
  }
  .around[data-at='below'] {
    top: calc(100% + 4px);
    display: grid;
    font-size: var(--d-lanes-text-size, var(--u-text-label-size, 13px));
    font-weight: 400;
    line-height: 1.3;
    color: var(--_weak);
  }
  .around[data-at='below'] b {
    font-size: var(--d-lanes-caption-size, var(--d-lanes-text-size, 13px));
    font-weight: 700;
    color: var(--_ink);
  }
  /* what stands out in the bar stands out in its words; what has not come yet is quieter */
  .seg[data-overrun] .around[data-at='below'] b,
  .seg[data-tone='warning'] .around[data-at='below'] b,
  .stack li:is([data-overrun], [data-tone='warning']) .cap {
    color: var(--u-warning-color-strong, #8A4A00);
  }
  .seg[data-tone='danger'] .around[data-at='below'] b,
  .stack li[data-tone='danger'] .cap {
    color: var(--u-danger-color-strong, #C62828);
  }
  .seg[data-tone='muted'] .around[data-at='above'],
  .seg[data-tone='muted'] .around b,
  .stack li[data-tone='muted'] .name {
    font-weight: 500;
    color: var(--_weak);
  }
  .seg[data-fit='none'] .around {
    visibility: hidden;
  }
  .seg[data-current] .around[data-at='above'] {
    font-size: var(--d-lanes-text-size, var(--u-text-body-size, 14px));
  }

  /* ── markers ─────────────────────────────────────────────────────────── */
  .line {
    position: absolute;
    inset-block: 0;
    width: 0;
    border-inline-start: 1.5px solid var(--_tone, var(--_ink));
    pointer-events: none;
    z-index: 3;
  }
  .line[data-behind] {
    z-index: 0;
  }
  .line[data-dashed] {
    border-inline-start-style: dashed;
  }
  .pin {
    position: absolute;
    top: calc(var(--_pad) + var(--_around, 0px) + var(--_bar) / 2);
    width: 14px;
    height: 14px;
    margin: 0;
    padding: 0;
    translate: -50% -50%;
    border: 2px solid var(--_tone, var(--_ink));
    border-radius: 50%;
    background: var(--_tone, var(--_ink));
    z-index: 4;
  }
  /* a pin given a track stands in the middle of that track's row */
  .track > .pin {
    top: 50%;
  }
  .pin[data-kind='diamond'] {
    width: 16px;
    height: 16px;
    border-width: 3px;
    border-radius: 3px;
    background: var(--_surface);
    rotate: 45deg;
  }
  .pin[data-hollow] {
    background: var(--_surface);
  }

  [data-tone='accent'] {
    --_tone: var(--u-primary-color, #1976D2);
  }
  [data-tone='now'] {
    --_tone: var(--_now);
  }
  /* a tone's fill is too light to write with — its words take the text step of the same tone */
  [data-tone='success'] {
    --_tone: var(--u-success-color, #2E7D32);
    --_tone-words: var(--u-success-color-strong, #1B5E20);
  }
  [data-tone='warning'] {
    --_tone: var(--u-warning-color, #FDD835);
    --_tone-words: var(--u-warning-color-strong, #8A4A00);
  }
  [data-tone='danger'] {
    --_tone: var(--u-danger-color, #D32F2F);
    --_tone-words: var(--u-danger-color-strong, #C62828);
  }
  [data-tone='muted'] {
    --_tone: var(--_weak);
  }

  /* ── dimming when some items are highlighted ─────────────────────────── */
  .root[data-dim] .seg:not([data-lit]) {
    opacity: 0.25;
  }
  .seg {
    transition: opacity var(--u-duration-fast, 140ms) ease;
  }
  @media (prefers-reduced-motion: reduce) {
    .seg {
      transition: none;
    }
  }

  /* ── choosing: the current lane, the editable band, the sticking axis ── */
  .lane[data-current] {
    background: var(--d-lanes-current-bg, var(--u-bg-color-raised, #FAFAFA));
    box-shadow: inset 3px 0 0 var(--d-lanes-current-mark, var(--u-primary-color, #1976D2));
  }
  :host([sticky-axis]) .axis-row:not([data-edge='bottom']) {
    position: sticky;
    top: 0;
    z-index: 6;
    background: var(--d-lanes-axis-bg, var(--_surface));
  }
  .axis-end {
    grid-column: end;
    align-self: end;
    min-width: 0;
    font-size: var(--u-text-label-size, 13px);
    color: var(--_weak);
  }
  .axis-row[data-range] .axis {
    padding-block-end: 4px;
  }
  /* The range sits over the axis column; only the handles take the pointer. */
  .range {
    grid-column: plot;
    grid-row: 1;
    position: relative;
    min-width: 0;
    pointer-events: none;
  }
  .window {
    position: absolute;
    bottom: 3px;
    height: 20px;
    border-radius: var(--_radius);
    background: var(--u-primary-bg-color, #E3F2FD);
  }
  /* Window under the tick labels, handles over them; the labels let the pointer through to the handles. */
  .axis-row > * {
    grid-row: 1;
  }
  .window {
    z-index: 0;
  }
  .axis-row[data-range] .axis {
    z-index: 1;
    pointer-events: none;
  }
  .handle {
    position: absolute;
    bottom: 0;
    z-index: 2;
    width: 6px;
    height: 26px;
    margin-inline-start: -3px;
    border-radius: 3px;
    background: var(--u-primary-color, #1976D2);
    cursor: ew-resize;
    touch-action: none;
    pointer-events: auto;
  }
  /* A wider place to grab than the bar it draws. */
  .handle::after {
    content: '';
    position: absolute;
    inset: -4px -9px;
  }
  .handle:hover {
    box-shadow: 0 0 0 3px var(--u-primary-bg-color, #E3F2FD);
  }
  .handle:focus-visible {
    outline: 2px solid var(--u-focus-ring-color, #1565C0);
    outline-offset: 2px;
  }

  /* Wrapped: the header and the end cell share a line, the plot takes the whole width under them. */
  .root[data-wrapped] {
    grid-template-columns: [head] minmax(0, 1fr) [end] auto;
  }
  .root[data-wrapped] .corner,
  .root[data-wrapped] .axis-end {
    display: none;
  }
  .root[data-wrapped] .axis,
  .root[data-wrapped] .range {
    grid-column: 1 / -1;
  }
  .root[data-wrapped] .lane-head {
    grid-row: 1;
    padding-inline-end: 8px;
  }
  .root[data-wrapped] .lane-end {
    grid-row: 1;
  }
  .root[data-wrapped] .plot {
    grid-column: 1 / -1;
    grid-row: 2;
  }
  .root[data-wrapped] .lane-detail {
    grid-row: 3;
  }

  /* ── tip ─────────────────────────────────────────────────────────────── */
  .tip {
    position: absolute;
    z-index: 10;
    max-width: 280px;
    padding: 6px 10px;
    border-radius: var(--u-radius-md, 4px);
    background: var(--u-tooltip-bg-color, rgba(0, 0, 0, 0.75));
    color: var(--u-tooltip-txt-color, #FFFFFF);
    font-size: var(--u-text-label-size, 13px);
    line-height: 1.4;
    pointer-events: none;
    translate: -50% calc(-100% - 8px);
  }

  /* ── stacked: one lane read as a list ────────────────────────────────── */
  .stack {
    grid-column: 1 / -1;
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr) max-content;
    gap: 0 12px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .stack li {
    display: grid;
    grid-template-columns: subgrid;
    grid-column: 1 / -1;
    align-items: center;
    min-height: var(--d-lanes-stack-row, 34px);
  }
  .stack .name {
    font-size: var(--u-text-body-size, 14px);
    font-weight: 600;
  }
  .stack .meter {
    position: relative;
    height: var(--_slim);
  }
  .stack .seg {
    position: absolute;
    inset-inline-start: 0;
    bottom: 0;
    height: 100%;
    padding: 0;
    border-radius: 3px;
  }
  .stack .cap {
    font-size: var(--u-text-label-size, 13px);
    color: var(--_weak);
    white-space: nowrap;
  }
  .stack li:is([data-overrun], [data-tone='warning'], [data-tone='danger']) .cap {
    font-weight: 600;
  }
  .stack li[data-current] .name {
    color: var(--_ink);
  }

  @media (forced-colors: active) {
    .seg {
      border: 1.5px solid CanvasText;
      forced-color-adjust: none;
      background: Canvas;
      color: CanvasText;
    }
    .seg[data-shape='fill'],
    .seg[data-shape='fill'][data-progress] {
      background: CanvasText;
      color: Canvas;
    }
    .seg[data-shape='dashed'] {
      border-style: dashed;
    }
    /* words outside the bar are on the page, not on the bar's paint */
    .seg[data-shape][data-tone] :is(.around, .around b, .under) {
      color: CanvasText;
    }
    .seg[data-selected] {
      outline: 3px solid Highlight;
      box-shadow: none;
    }
    .line {
      border-color: CanvasText;
    }
    .band[data-kind='idle'] {
      border: 1px dotted CanvasText;
      box-shadow: none;
    }
    .band[data-kind='clash'] {
      border-color: CanvasText;
    }
    .handle {
      forced-color-adjust: none;
      background: Highlight;
    }
    .window {
      background: transparent;
      border: 1px solid Highlight;
    }
    .lane[data-current] {
      box-shadow: inset 3px 0 0 Highlight;
    }
  }
`;
