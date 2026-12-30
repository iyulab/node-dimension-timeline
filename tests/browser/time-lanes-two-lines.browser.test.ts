import { afterEach, describe, expect, it } from 'vitest';
import '../../src/components/time-lanes/TimeLanes.js';
import type { TimeLanes } from '../../src/components/time-lanes/TimeLanes.js';

/** Two lines in a bar, the idle stretch, and the outline of the one to look at. */
afterEach(() => document.body.replaceChildren());

async function mount(lines?: string): Promise<TimeLanes> {
  const el = document.createElement('d-time-lanes');
  el.style.cssText = 'display:block;width:600px;--d-lanes-bar-size:56px';
  if (lines) el.setAttribute('label-lines', lines);
  el.axis = { start: 0, end: 60 };
  el.lanes = [{ id: 'p' }];
  el.segments = [
    { id: 'wide', lane: 'p', start: 0, end: 10, label: 'G-270552', shortLabel: '0552', caption: 'A customer with a long name' },
    { id: 'slim', lane: 'p', start: 10, end: 15, label: 'G-270650', shortLabel: '0650', caption: 'Harbour', flagged: 'warning' },
    { id: 'thin', lane: 'p', start: 15, end: 17, label: 'G-270160', shortLabel: '0160', shape: 'hatched', flagged: true },
  ];
  el.bands = [{ id: 'gap', lane: 'p', start: 30, end: 40, kind: 'idle', tone: 'warning', label: '1 h idle' }];
  document.body.append(el);
  await el.updateComplete;
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  await el.updateComplete;
  return el;
}
const seg = (el: TimeLanes, id: string) => el.shadowRoot!.querySelector<HTMLElement>(`[data-key="segment:${id}"]`)!;
const box = (e: Element) => e.getBoundingClientRect();

describe('d-time-lanes — two lines in a bar', () => {
  it('puts the caption under the label, inside the bar, and keeps the label whole', async () => {
    const el = await mount('2'), bar = seg(el, 'wide'), name = bar.querySelector('.long .name-line')!, cap = bar.querySelector('.long small')!;
    expect(bar.dataset.fit).toBe('long');
    expect(bar.querySelector('.long')!.textContent).toBe('G-270552 A customer with a long name'); // two words to a reader, not one
    expect(box(cap).top).toBeGreaterThanOrEqual(box(name).bottom - 1);
    expect(box(cap).left).toBeCloseTo(box(name).left, 0);
    expect(box(cap).right).toBeLessThanOrEqual(box(bar).right);
    expect(cap.scrollWidth).toBeGreaterThan(cap.clientWidth); // cut, not spilled
    expect(box(name).right).toBeLessThanOrEqual(box(bar).right);
  });
  it('goes to the short label with its caption, then to none', async () => {
    const el = await mount('2');
    expect(seg(el, 'slim').dataset.fit).toBe('short');
    expect(box(seg(el, 'slim').querySelector('.short small')!).height).toBeGreaterThan(0);
    expect(seg(el, 'thin').dataset.fit).toBe('none');
  });
  it('stays on one line by default: a caption that does not fit costs the label its place', async () => {
    const el = await mount();
    expect(seg(el, 'wide').dataset.fit).toBe('short');
    expect(el.shadowRoot!.querySelector('.name-line')).toBeNull();
  });
  it('an idle stretch stands in the row of the bars and says how long', async () => {
    const el = await mount('2'), band = el.shadowRoot!.querySelector<HTMLElement>('.band[data-kind="idle"]')!, bar = seg(el, 'wide');
    expect(band.textContent).toBe('1 h idle');
    expect(box(band).top).toBeCloseTo(box(bar).top, 0);
    expect(box(band).height).toBeCloseTo(box(bar).height, 0);
    expect(getComputedStyle(band).backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
  });
  it('the one to look at and the one that is wrong have different outlines', async () => {
    const el = await mount('2'), look = getComputedStyle(seg(el, 'slim')), wrong = getComputedStyle(seg(el, 'thin'));
    expect([look.outlineStyle, wrong.outlineStyle]).toEqual(['solid', 'solid']);
    expect(look.outlineColor).not.toBe(wrong.outlineColor);
    expect(getComputedStyle(seg(el, 'wide')).outlineStyle).toBe('none');
  });
  it('work under way: the words stand after the part that is done, on a flat paint, and count only the room left', async () => {
    const el = await mount('2');
    const run = async (progress: number) => {
      el.segments = [{ id: 'run', lane: 'p', start: 0, end: 12, label: 'G-270552', shortLabel: '0552', caption: 'Harbour', progress }];
      await el.updateComplete;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      await el.updateComplete;
      return seg(el, 'run');
    };
    const early = await run(0.2), at = box(early);
    expect(early.dataset.fit).toBe('long');
    expect(box(early.querySelector('.long .name-line')!).left).toBeGreaterThanOrEqual(at.left + at.width * 0.2);
    expect(getComputedStyle(early).backgroundImage).not.toContain('repeating');
    expect((await run(0.5)).dataset.fit).toBe('short');
    const late = await run(0.9);
    expect(late.dataset.fit).toBe('long');
    expect(box(late.querySelector('.long .name-line')!).left).toBeLessThan(box(late).left + 12);
  });
  it('a line that runs behind the bars does not cross them, and one that does not, does', async () => {
    const el = await mount('2');
    const top = async (behind: boolean) => {
      el.markers = [{ id: 'end', at: 5, behind }];
      await el.updateComplete;
      const line = el.shadowRoot!.querySelector<HTMLElement>('.line')!, at = box(line), bar = box(seg(el, 'wide'));
      line.style.pointerEvents = 'auto';
      return el.shadowRoot!.elementFromPoint(at.left + 0.5, bar.top + bar.height / 2)!.closest('.line, .seg')!.className;
    };
    expect(await top(true)).toBe('seg');
    el.segments = [{ id: 'wide', lane: 'p', start: 0, end: 10, shape: 'outline' }];
    await el.updateComplete;
    expect(getComputedStyle(seg(el, 'wide')).backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
    expect(await top(false)).toBe('line');
  });
});
