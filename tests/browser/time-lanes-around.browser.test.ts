/// <reference types="@vitest/browser-playwright" />
import { describe, it, expect, afterEach } from 'vitest';
import { cdp } from 'vitest/browser';
import '../../src/components/time-lanes/TimeLanes.js';
import type { TimeLanes } from '../../src/components/time-lanes/TimeLanes.js';
import type { LaneSegment } from '../../src/lanes/types.js';

/**
 * One lane with its words around the bars (`label-placement="around"`) — the route of one order: the name above each
 * bar, how long it took and a note below it, a diamond where it is expected to end and the slack up to the due date.
 */

const media = (value: '' | 'active') =>
  (cdp() as unknown as { send(m: string, p: object): Promise<unknown> }).send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value }] });

afterEach(async () => {
  document.body.replaceChildren();
  await media('');
});

const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

const route: LaneSegment[] = [
  { id: 'proof', lane: 'o', start: 0, end: 2, label: 'Proof', caption: '2 days', note: 'usually 2' },
  { id: 'plate', lane: 'o', start: 2, end: 5, label: 'Plate', caption: '3 days', note: 'usually 1', overrunAt: 3 },
  { id: 'print', lane: 'o', start: 5, end: 8, label: 'Print', caption: 'day 5', note: 'usually 3', tone: 'danger', progress: 0.5, current: true },
  { id: 'bind', lane: 'o', start: 8, end: 13, label: 'Bind', caption: '5 days', shape: 'outline', tone: 'muted' },
];

async function mount(width: number, setup: (el: TimeLanes) => void = () => {}): Promise<TimeLanes> {
  const el = document.createElement('d-time-lanes');
  el.style.width = `${width}px`;
  el.labelPlacement = 'around';
  el.axisEdge = 'bottom';
  el.stackBelow = 500;
  el.lanes = [{ id: 'o' }];
  el.axis = { start: 0, end: 16, ticks: [0, 4, 8, 12].map((at) => ({ at, label: `day ${at}` })) };
  el.segments = route;
  el.markers = [{ id: 'end', at: 13, kind: 'diamond' }];
  el.bands = [{ id: 'slack', start: 13.3, end: 16, kind: 'slack', label: '3 days to spare' }];
  setup(el);
  document.body.append(el);
  for (let i = 0; i < 3; i++) { await el.updateComplete; await frame(); }
  return el;
}

const $ = (el: TimeLanes, selector: string) => el.shadowRoot!.querySelector<HTMLElement>(selector)!;
const seg = (el: TimeLanes, id: string) => $(el, `[data-key="segment:${id}"]`);
const middle = (el: Element) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; };
const color = (el: Element) => getComputedStyle(el).color;

describe('d-time-lanes — words around the bars', () => {
  it('the diamond and the slack stand in the row of the bars', async () => {
    for (const space of ['', '40px']) {
      const el = await mount(900, (e) => { if (space) e.style.setProperty('--d-lanes-around-space', space); });
      const row = middle(seg(el, 'proof'));
      expect(middle($(el, '.pin')), 'diamond').toBeCloseTo(row, 0);
      expect(middle($(el, '.band')), 'slack').toBeCloseTo(row, 0);
      el.remove();
    }
  });

  it('the note keeps clear of the axis under it, also with larger words', async () => {
    for (const size of ['', '18px']) {
      const el = await mount(1100, (e) => { if (size) e.style.setProperty('--d-lanes-text-size', size); });
      const note = seg(el, 'proof').querySelector('.around[data-at="below"]')!.getBoundingClientRect();
      expect(note.bottom).toBeLessThanOrEqual($(el, '.tick').getBoundingClientRect().top);
      el.remove();
    }
  });

  it('NEGATIVE — without notes the lane keeps its height', async () => {
    const el = await mount(900, (e) => { e.segments = route.map(({ note: _note, ...s }) => s); });
    // padding 10 + words 22 + bar 30 + words 22 + padding 10
    expect($(el, '.plot').getBoundingClientRect().height).toBeCloseTo(94, 0);
  });

  it('the words of a stretch that overran, or is in danger, take that colour; what is to come is quieter', async () => {
    const el = await mount(900);
    const below = (id: string) => color(seg(el, id).querySelector('.around[data-at="below"] b')!);
    const above = (id: string) => color(seg(el, id).querySelector('.around[data-at="above"]')!);
    expect(new Set([below('proof'), below('plate'), below('print')]).size, 'usual, overrun and danger are three colours').toBe(3);
    expect(above('bind')).not.toBe(above('proof'));
    expect(above('plate'), 'the name stays in ink').toBe(above('proof'));
  });

  it('as a list, a row carries the note and the same emphasis', async () => {
    const el = await mount(360);
    const rows = [...el.shadowRoot!.querySelectorAll('.stack li')];
    expect(rows.map((r) => r.querySelector('.cap')!.textContent)).toEqual(['2 days · usually 2', '3 days · usually 1', 'day 5 · usually 3', '5 days']);
    const cap = rows.map((r) => color(r.querySelector('.cap')!));
    expect(new Set(cap.slice(0, 3)).size).toBe(3);
    expect(cap[3], 'nothing stands out in what is to come').toBe(cap[0]);
    expect(rows.every((r) => r.getBoundingClientRect().right <= el.getBoundingClientRect().right + 0.5)).toBe(true);
  });

  it('in forced colours the words outside the bars take the system text colour', async () => {
    await media('active');
    const probe = document.createElement('i');
    probe.style.cssText = 'forced-color-adjust: none; color: CanvasText';
    document.body.append(probe);
    expect(matchMedia('(forced-colors: active)').matches).toBe(true);
    const el = await mount(900, (e) => { e.style.setProperty('--u-txt-color', 'rgb(1, 2, 3)'); });
    for (const word of el.shadowRoot!.querySelectorAll('.around, .around *')) expect(color(word), word.textContent!).toBe(color(probe));
    const under = await mount(300, (e) => { e.stackBelow = 0; e.labelPlacement = 'inside'; e.labelOverflow = 'below'; e.style.setProperty('--u-txt-color', 'rgb(1, 2, 3)'); });
    for (const word of under.shadowRoot!.querySelectorAll('.under')) expect(color(word)).toBe(color(probe));
  });
});
