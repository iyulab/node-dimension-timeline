import { describe, it, expect, afterEach } from 'vitest';
import darkSheet from '@iyulab/components/styles/dark.css?raw';
import lightSheet from '@iyulab/components/styles/light.css?raw';
import '../../src/components/time-lanes/TimeLanes.js';
import type { TimeLanes } from '../../src/components/time-lanes/TimeLanes.js';

/** A marker label and a band's words are written on the page, so a tone colours them in its text step (4.5:1), not its fill. */

const TONES = ['success', 'warning', 'danger'] as const;

afterEach(() => {
  document.body.replaceChildren();
  document.documentElement.removeAttribute('theme');
  document.getElementById('sheet')?.remove();
});

const rgb = (color: string): number[] => {
  const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d')!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 1, 1);
  return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
};
const lum = (c: number[]) => {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => {
  const [hi, lo] = [lum(rgb(a)), lum(rgb(b))].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

async function mount(theme: 'none' | 'light' | 'dark'): Promise<TimeLanes> {
  if (theme !== 'none') {
    document.documentElement.setAttribute('theme', theme);
    document.head.append(Object.assign(document.createElement('style'), { id: 'sheet', textContent: theme === 'dark' ? darkSheet : lightSheet }));
  }
  const el = document.createElement('d-time-lanes');
  el.style.width = '800px';
  el.axis = { start: 0, end: 40 };
  el.lanes = [{ id: 'o', label: 'Order' }];
  el.segments = [{ id: 'a', lane: 'o', start: 0, end: 2, label: 'Plate' }];
  el.markers = [
    ...TONES.map((tone, i) => ({ id: tone, at: 5 + i * 5, label: tone, tone })),
    { id: 'flag', at: 35, label: 'flag', tone: 'warning' as const, flag: true },
  ];
  el.bands = TONES.map((tone, i) => ({ id: `b-${tone}`, start: 20 + i * 4, end: 23 + i * 4, kind: 'slack' as const, label: tone, tone }));
  document.body.append(el);
  await el.updateComplete;
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30)));
  await el.updateComplete;
  return el;
}

describe('d-time-lanes — a tone in words', () => {
  it.each(['none', 'light', 'dark'] as const)('reads on the page (%s sheet)', async (theme) => {
    const el = await mount(theme);
    const probe = document.body.appendChild(document.createElement('i'));
    probe.style.background = 'var(--u-bg-color, #FFFFFF)';
    const page = getComputedStyle(probe).backgroundColor;
    const words = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.mark-label:not([data-flag]), .band')];
    expect(words).toHaveLength(6);
    const low = words.map((w) => [w.className, w.dataset.tone, ratio(getComputedStyle(w).color, page)] as const).filter(([, , r]) => r < 4.5);
    expect(low).toEqual([]);
    const flag = getComputedStyle(el.shadowRoot!.querySelector('.mark-label[data-flag]')!);
    expect(ratio(flag.color, flag.backgroundColor)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['none', 'light', 'dark'] as const)('a muted tick reads on the page too (%s sheet)', async (theme) => {
    const el = await mount(theme);
    el.axis = { start: 0, end: 40, ticks: [{ at: 0, end: 10, label: '24', muted: true }, { at: 10, end: 20, label: '25', muted: true, current: true }] };
    await el.updateComplete;
    const page = getComputedStyle(Object.assign(document.body.appendChild(document.createElement('i')), { style: 'background: var(--u-bg-color, #FFFFFF)' })).backgroundColor;
    const ticks = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.tick[data-muted]')];
    expect(ticks).toHaveLength(2);
    for (const tick of ticks) {
      expect(getComputedStyle(tick).opacity).toBe('1');
      expect(ratio(getComputedStyle(tick).color, page)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
