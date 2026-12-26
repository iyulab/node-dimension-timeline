import { describe, it, expect, beforeAll, afterEach } from 'vitest';
import '../../src/components/DimensionTimeline.js';
import '../../src/components/time-lanes/TimeLanes.js';
import '../../src/components/context-slice/ContextSlice.js';
import { ArrayDataSource } from '../../src/index.js';

/**
 * A page whose policy refuses inline style attributes (`style-src 'self'`) still gets bars and ticks in their places: moving values are
 * set as the `style` property (`.style=${…}` in a template), since a `style=` attribute is refused. The policy is added by a
 * `<meta>` for attributes only, because the test runner itself adds `<style>` elements.
 */
const violations: string[] = [];
const settle = () => new Promise((r) => setTimeout(r, 150));

beforeAll(() => {
  const meta = document.createElement('meta');
  meta.httpEquiv = 'Content-Security-Policy';
  meta.content = "style-src-attr 'none'";
  document.head.append(meta);
  document.addEventListener('securitypolicyviolation', (e) => violations.push(`${e.effectiveDirective} ${e.sample}`));
});
afterEach(() => { document.body.replaceChildren(); violations.length = 0; });

async function mount(tag: string, props: Record<string, unknown>): Promise<ShadowRoot> {
  const el = document.createElement(tag);
  el.style.cssText = 'display: block; width: 390px; height: 320px';
  Object.assign(el, props);
  document.body.append(el);
  await settle();
  await settle();
  return el.shadowRoot!;
}

describe('no element writes an inline style attribute', () => {
  it('⚪the policy is on: a style attribute is refused and reported', async () => {
    document.body.innerHTML = '<p style="color: red">x</p>';
    await settle();
    expect(violations.length).toBe(1);
  });

  it('🔴d-time-lanes: segments, markers, bands and tracks', async () => {
    const root = await mount('d-time-lanes', {
      axis: { start: 0, end: 10, ticks: [{ at: 0, label: '0' }, { at: 5, label: '5' }] },
      lanes: [{ id: 'l', label: 'Lane' }],
      tracks: [{ id: 't', size: 30 }],
      segments: [{ id: 's', lane: 'l', track: 't', start: 5, end: 10, label: 'S', progress: 0.5, overrunAt: 8 }],
      markers: [{ id: 'm', at: 5, label: 'Now', kind: 'line' }],
      bands: [{ id: 'b', start: 2, end: 4 }],
    });
    expect(violations).toEqual([]);
    const bar = root.querySelector<HTMLElement>('[data-key="segment:s"]')!;
    const plot = root.querySelector('.plot')!.getBoundingClientRect();
    expect((bar.getBoundingClientRect().left - plot.left) / plot.width).toBeCloseTo(0.5, 1);
    expect(bar.style.getPropertyValue('--_p')).toBe('50%');
    expect(root.querySelector('.track')!.getBoundingClientRect().height).toBeCloseTo(30, 0);
  });

  it('d-dimension-timeline: the axis and the dimension list', async () => {
    const root = await mount('d-dimension-timeline', {
      dataSource: new ArrayDataSource([
        { id: 't1', start: new Date(Date.now() - 3600_000), end: new Date(Date.now() + 3600_000), dimensions: { project: 'A' }, label: 'one' },
        { id: 't2', start: new Date(Date.now() - 3600_000), end: new Date(Date.now() + 3600_000), dimensions: { project: 'B' }, label: 'two' },
      ]),
      dimensions: [{ key: 'project', label: 'Project' }],
      activeDimension: 'project',
    });
    expect(violations).toEqual([]);
    // Row by row: on the first day of a week or month the upper label and the one below it start at the same place.
    const axis = root.querySelector('d-time-axis')!.shadowRoot!;
    const lefts = (row: string) => [...axis.querySelectorAll(`${row} .time-label`)].map((l) => l.getBoundingClientRect().left);
    for (const row of ['.primary-labels', '.secondary-labels']) expect(new Set(lefts(row)).size, row).toBe(lefts(row).length);
    expect(lefts('.secondary-labels').length).toBeGreaterThan(1);
    const rows = [...root.querySelector('d-dimension-selector')!.shadowRoot!.querySelectorAll('.dimension-value-item')].map((l) => l.getBoundingClientRect().top);
    expect(new Set(rows).size).toBe(2);
  });

  it('d-context-slice', async () => {
    await mount('d-context-slice', { color: 'rgb(1, 2, 3)' });
    expect(violations).toEqual([]);
  });
});
