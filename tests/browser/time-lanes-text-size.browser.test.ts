import { describe, it, expect, afterEach } from 'vitest';
import '../../src/components/time-lanes/TimeLanes.js';
import type { TimeLanes } from '../../src/components/time-lanes/TimeLanes.js';

/** `--d-lanes-text-size` — one size for the words in the picture; what is not in the picture keeps its own. */

afterEach(() => document.body.replaceChildren());

async function mount(size?: string, around = false): Promise<TimeLanes> {
  const el = document.createElement('d-time-lanes');
  el.style.width = '600px';
  if (size) el.style.setProperty('--d-lanes-text-size', size);
  if (around) el.setAttribute('label-placement', 'around');
  el.axis = { start: 0, end: 16 };
  el.lanes = [{ id: 'o', label: 'Order' }];
  el.segments = [
    { id: 'a', lane: 'o', start: 0, end: 6, label: 'Plate', caption: '3 days' },
    { id: 'b', lane: 'o', start: 6, end: 7, label: 'A name too long for its bar' },
  ];
  el.markers = [{ id: 'due', at: 12, label: 'Due' }];
  el.bands = [{ id: 'off', start: 9, end: 11, kind: 'off', label: 'Closed' }];
  document.body.appendChild(el);
  await el.updateComplete;
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30)));
  await el.updateComplete;
  return el;
}
const sizes = (el: TimeLanes, sel: string) => [...new Set([...el.shadowRoot!.querySelectorAll(sel)].map((e) => getComputedStyle(e).fontSize))];

describe('d-time-lanes — the size of the words', () => {
  it.each(['.seg', '.mark-label', '.band'])('%s is 13px by default and takes the app size', async (sel) => {
    expect(sizes(await mount(), sel)).toEqual(['13px']);
    document.body.replaceChildren();
    expect(sizes(await mount('11px'), sel)).toEqual(['11px']);
  });

  it('labels around the bars follow it too', async () => {
    const el = await mount('11px', true);
    expect(el.shadowRoot!.querySelectorAll('.around').length).toBeGreaterThan(0);
    expect(sizes(el, '.around')).toEqual(['11px']);
  });

  it('leaves the lane header alone', async () => {
    expect(sizes(await mount('11px'), '.lane-label')).toEqual(['14px']);
  });
});
