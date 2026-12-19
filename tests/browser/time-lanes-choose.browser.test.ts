/// <reference types="@vitest/browser-playwright" />
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { cdp, userEvent } from 'vitest/browser';
import '../../src/components/time-lanes/TimeLanes.js';
import type { LaneBandChangeDetail, TimeLanes } from '../../src/components/time-lanes/TimeLanes.js';
import type { LaneBand } from '../../src/lanes/types.js';
import { axTree, axProp } from './ax.js';

/**
 * The choosing layer of `<d-time-lanes>`: the editable band's two handles, the current lane, the axis that sticks, the
 * wrapped layout of a narrow element. Keys are real key presses, drags are real mouse events (CDP), names come from
 * Chromium's accessibility tree.
 */

beforeEach(async () => {
  window.scrollTo(0, 0);
  await new Promise((r) => setTimeout(r, 50));
});
afterEach(() => {
  document.body.replaceChildren();
});

const frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30)));
const DAY = 864e5;
const T0 = Date.UTC(2026, 9, 22);

/** Sixteen days, a request window of 8 days that may run 2 to 15, and the app that answers `band-change` by taking it. */
async function mount(width: number, setup?: (el: TimeLanes) => void, host: HTMLElement = document.body) {
  const el = document.createElement('d-time-lanes');
  el.style.width = `${width}px`;
  el.axis = { start: new Date(T0), end: new Date(T0 + 16 * DAY), snap: DAY, ticks: Array.from({ length: 16 }, (_, d) => ({ at: T0 + d * DAY, end: T0 + (d + 1) * DAY, label: String(22 + d > 31 ? d - 9 : 22 + d) })) };
  el.lanes = [{ id: 'a', label: 'Supply agreement' }, { id: 'b', label: 'Case file' }];
  el.segments = [{ id: 'held', lane: 'b', start: T0 + 4 * DAY, end: T0 + 9 * DAY, shape: 'hatched', label: 'Held' }];
  el.bands = [{ id: 'ask', start: T0, end: T0 + 8 * DAY, kind: 'window', editable: true, minSpan: 2 * DAY, maxSpan: 15 * DAY, startName: 'Take from', endName: 'Return by' }];
  el.valueText = (t, edge) => new Date(edge === 'end' ? t - DAY : t).toISOString().slice(5, 10);
  const seen: LaneBandChangeDetail[] = [];
  el.addEventListener('band-change', (e) => {
    seen.push(e.detail);
    el.bands = el.bands.map((b) => (b.id === e.detail.id ? { ...b, start: e.detail.start, end: e.detail.end } : b));
  });
  setup?.(el);
  host.appendChild(el);
  await el.updateComplete;
  await frame();
  await el.updateComplete;
  return { el, seen, band: () => el.bands[0] as LaneBand & { start: number; end: number } };
}

const handle = (el: TimeLanes, edge: 'start' | 'end') => el.shadowRoot!.querySelector<HTMLElement>(`.handle[data-edge="${edge}"]`)!;
const days = (t: number) => Math.round((t - T0) / DAY);

/** A real mouse event at the middle of a box, or at an x inside it given as a fraction of its width. */
async function mouse(type: 'mouseMoved' | 'mousePressed' | 'mouseReleased', target: Element, fraction?: number): Promise<void> {
  const r = target.getBoundingClientRect();
  const f = (window.frameElement as HTMLElement | null)?.getBoundingClientRect();
  const scale = f ? f.width / window.innerWidth : 1;
  await cdp().send('Input.dispatchMouseEvent', {
    type,
    x: (f?.left ?? 0) + (r.left + (fraction ?? 0.5) * r.width) * scale,
    y: (f?.top ?? 0) + (r.top + r.height / 2) * scale,
    button: type === 'mouseMoved' ? 'none' : 'left',
    buttons: type === 'mouseReleased' || (type === 'mouseMoved' && !mouse.down) ? 0 : 1,
    clickCount: type === 'mouseMoved' ? 0 : 1,
  });
  if (type === 'mousePressed') mouse.down = true;
  if (type === 'mouseReleased') mouse.down = false;
}
mouse.down = false;

describe('d-time-lanes — the editable band', () => {
  it('puts two sliders on the axis, named and read with their values', async () => {
    await mount(400);
    const sliders = (await axTree()).filter((n) => n.role?.value === 'slider');
    expect(sliders.map((n) => n.name?.value)).toEqual(['Take from', 'Return by']);
    // The numbers are steps (days) from the start of the axis: the tree holds them as small floats, and milliseconds since
    // 1970 would arrive with their last digits changed.
    expect(sliders.map((n) => [n.value?.value, axProp(n, 'valuemin'), axProp(n, 'valuemax')])).toEqual([[0, 0, 6], [8, 2, 15]]);
    // What is spoken. Chromium's CDP tree reports `valuetext` empty for these even with the attribute set, so it is read
    // from the attribute, as the other suites of this repository do.
    expect([...document.querySelector('d-time-lanes')!.shadowRoot!.querySelectorAll('.handle')].map((h) => h.getAttribute('aria-valuetext'))).toEqual(['10-22', '10-29']);
  });

  it('stands its handles on the band ends and draws the range under the ticks', async () => {
    const { el } = await mount(400, (e) => { e.lanes = [{ id: 'a' }]; });
    const axis = el.shadowRoot!.querySelector<HTMLElement>('.range')!.getBoundingClientRect();
    const end = handle(el, 'end').getBoundingClientRect();
    expect(end.left + end.width / 2 - axis.left).toBeCloseTo((8 / 16) * axis.width, 0);
    const win = el.shadowRoot!.querySelector<HTMLElement>('[part="window"]')!.getBoundingClientRect();
    expect(win.width).toBeCloseTo((8 / 16) * axis.width, 0);
  });

  it('moves a day per arrow key and stops at the longest span and at the shortest', async () => {
    const { el, seen, band } = await mount(400);
    await userEvent.click(handle(el, 'end'));
    await userEvent.keyboard('{ArrowRight}');
    expect(days(band().end), 'a day later').toBe(9);
    expect(seen.at(-1)).toEqual({ id: 'ask', start: T0, end: T0 + 9 * DAY });
    await userEvent.keyboard('{End}');
    expect(days(band().end), 'the longest span from the start, inside the axis').toBe(15);
    await userEvent.keyboard('{ArrowRight}');
    expect(days(band().end), 'no further').toBe(15);
    await userEvent.keyboard('{Home}');
    expect(days(band().end), 'the shortest span').toBe(2);
    const before = seen.length;
    await userEvent.keyboard('{ArrowLeft}');
    expect(seen.length, 'nothing asked past the shortest').toBe(before);
    expect(el.shadowRoot!.activeElement, 'the handle keeps the focus as the band is redrawn').toBe(handle(el, 'end'));
  });

  it('keeps the arrow keys on the handle — they do not move along the segments', async () => {
    const { el } = await mount(400);
    await userEvent.click(handle(el, 'start'));
    await userEvent.keyboard('{ArrowDown}');
    expect(el.shadowRoot!.activeElement).toBe(handle(el, 'start'));
  });

  it('follows a drag in whole steps, and Escape during the drag asks for where it started', async () => {
    const { el, band } = await mount(400);
    const range = el.shadowRoot!.querySelector<HTMLElement>('.range')!;
    await mouse('mousePressed', handle(el, 'end'));
    await mouse('mouseMoved', range, 11.3 / 16);
    await el.updateComplete;
    expect(days(band().end), 'snapped to the nearest day').toBe(11);
    await userEvent.keyboard('{Escape}');
    await mouse('mouseReleased', range, 11.3 / 16);
    await el.updateComplete;
    expect(days(band().end), 'back where the drag started').toBe(8);

    await mouse('mousePressed', handle(el, 'start'));
    await mouse('mouseMoved', range, 3 / 16);
    await mouse('mouseReleased', range, 3 / 16);
    await el.updateComplete;
    expect([days(band().start), days(band().end)]).toEqual([3, 8]);
  });
});

describe('d-time-lanes — the current lane', () => {
  it('a click on the lane asks for it; a click on a segment or on a control in a slot does not', async () => {
    const { el } = await mount(400, (e) => {
      const b = document.createElement('button');
      b.slot = 'end-a';
      b.textContent = 'Take off';
      e.append(b);
    });
    const asked: string[] = [];
    el.addEventListener('lane-activate', (e) => asked.push(e.detail.id));
    const plotA = el.shadowRoot!.querySelector<HTMLElement>('[data-lane="a"] .plot')!;
    await mouse('mousePressed', plotA, 0.9);
    await mouse('mouseReleased', plotA, 0.9);
    expect(asked).toEqual(['a']);
    await userEvent.click(el.querySelector('button')!);
    await userEvent.click(el.shadowRoot!.querySelector<HTMLElement>('[data-key="segment:held"]')!);
    expect(asked, 'the slotted button and the segment keep their clicks').toEqual(['a']);
  });

  it('is read as current and drawn with a mark at its start', async () => {
    const { el } = await mount(400, (e) => { e.currentLane = 'b'; });
    const b = el.shadowRoot!.querySelector<HTMLElement>('[data-lane="b"]')!;
    const a = el.shadowRoot!.querySelector<HTMLElement>('[data-lane="a"]')!;
    expect(getComputedStyle(b).boxShadow).not.toBe('none');
    expect(getComputedStyle(a).boxShadow).toBe('none');
    const item = (await axTree()).find((n) => n.role?.value === 'listitem' && n.name?.value === 'Case file');
    expect(item, 'the lane is an item named by its label').toBeTruthy();
    // CDP's tree has no `current` property to read, so the attribute is the evidence here.
    expect(b.getAttribute('aria-current')).toBe('true');
    expect(a.hasAttribute('aria-current')).toBe(false);
  });

  it('leaves the keys of a control in a slot alone', async () => {
    const { el } = await mount(400, (e) => {
      const input = document.createElement('input');
      input.slot = 'end-b';
      input.setAttribute('aria-label', 'Note');
      e.append(input);
      // Two segments in a lane, so an arrow key the element took would have somewhere to go.
      e.segments = [...e.segments, { id: 'later', lane: 'b', start: T0 + 11 * DAY, end: T0 + 13 * DAY, label: 'Out' }];
    });
    const input = el.querySelector('input')!;
    await userEvent.click(input);
    await userEvent.keyboard('ab{ArrowLeft}{ArrowRight}{End}');
    expect(document.activeElement).toBe(input);
    expect(el.shadowRoot!.activeElement).toBe(null);
    expect(input.selectionStart, 'the caret moved in the field').toBe(2);
  });
});

describe('d-time-lanes — layout', () => {
  it('sticky-axis keeps the axis at the top of the box it scrolls in', async () => {
    const box = document.createElement('div');
    box.style.cssText = 'height:200px;overflow:auto';
    document.body.append(box);
    const { el } = await mount(400, (e) => {
      e.stickyAxis = true;
      e.lanes = Array.from({ length: 30 }, (_, i) => ({ id: `l${i}`, label: `Record ${i}` }));
    }, box);
    box.scrollTop = 300;
    await frame();
    const axis = el.shadowRoot!.querySelector<HTMLElement>('[part="axis"]')!.getBoundingClientRect();
    expect(axis.top).toBeCloseTo(box.getBoundingClientRect().top, 0);
  });

  it('axis-end heads the column of end cells', async () => {
    const { el } = await mount(400, (e) => {
      const h = document.createElement('span');
      h.slot = 'axis-end';
      h.textContent = 'Back by';
      const c = document.createElement('span');
      c.slot = 'end-a';
      c.textContent = 'Oct 30 − +';
      e.append(h, c);
    });
    const h = el.querySelector('[slot="axis-end"]')!.getBoundingClientRect();
    const c = el.querySelector('[slot="end-a"]')!.getBoundingClientRect();
    expect(h.left).toBeCloseTo(c.left, 0);
    expect(h.bottom).toBeLessThanOrEqual(c.top);
  });

  it('wrap-below puts the header and the end cell on one line over a plot of the whole width', async () => {
    const { el } = await mount(360, (e) => {
      e.wrapBelow = 600;
      const c = document.createElement('span');
      c.slot = 'end-a';
      c.textContent = 'Oct 30';
      e.append(c);
    });
    await frame();
    const lane = el.shadowRoot!.querySelector<HTMLElement>('[data-lane="a"]')!;
    const head = lane.querySelector('.lane-head')!.getBoundingClientRect();
    const plot = lane.querySelector('.plot')!.getBoundingClientRect();
    const end = el.querySelector('[slot="end-a"]')!.getBoundingClientRect();
    expect(plot.width).toBeCloseTo(360, 0);
    expect(head.bottom).toBeLessThanOrEqual(plot.top + 1);
    expect(end.top).toBeLessThan(plot.top);
    expect(end.right).toBeLessThanOrEqual(el.getBoundingClientRect().right + 0.5);
    const axis = el.shadowRoot!.querySelector<HTMLElement>('.axis')!.getBoundingClientRect();
    expect(axis.width, 'the axis spans the plot').toBeCloseTo(360, 0);
  });
});
