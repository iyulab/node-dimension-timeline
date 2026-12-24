/// <reference types="@vitest/browser-playwright" />
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { userEvent } from 'vitest/browser';
import '../../src/components/time-lanes/TimeLanes.js';
import type { TimeLanes } from '../../src/components/time-lanes/TimeLanes.js';
import type { LaneSegment } from '../../src/lanes/types.js';
import { axActive, axTree } from './ax.js';

/**
 * The read layer of `<d-time-lanes>`: where things are drawn, what assistive technology receives, and how the
 * keyboard moves. Geometry is read from boxes, names from Chromium's accessibility tree, keys are real key presses.
 */

beforeEach(async () => {
  window.scrollTo(0, 0);
  await new Promise((r) => setTimeout(r, 50));
});
afterEach(() => {
  document.body.replaceChildren();
});

const frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30)));

async function mount(width: number, setup: (el: TimeLanes) => void): Promise<TimeLanes> {
  const before = document.createElement('button');
  before.textContent = 'before';
  document.body.appendChild(before);
  const el = document.createElement('d-time-lanes');
  el.style.width = `${width}px`;
  setup(el);
  document.body.appendChild(el);
  await el.updateComplete;
  await frame();
  await el.updateComplete;
  await frame();
  return el;
}

const seg = (el: TimeLanes, id: string) => el.shadowRoot!.querySelector<HTMLElement>(`[data-key="segment:${id}"]`)!;
const plot = (el: TimeLanes, lane: string) => el.shadowRoot!.querySelector<HTMLElement>(`[data-lane="${lane}"] .plot`)!;

/** A route of four steps over 16 days, one lane — the shape of a single order's progress. */
const route: LaneSegment[] = [
  { id: 'proof', lane: 'o', start: 0, end: 2, label: 'Proof', caption: '2 days', description: 'Proof took 2 days, as usual' },
  { id: 'plate', lane: 'o', start: 2, end: 5, label: 'Plate', caption: '3 days', overrunAt: 3 },
  { id: 'print', lane: 'o', start: 5, end: 8, label: 'Print', caption: 'day 2', tone: 'now', progress: 0.5 },
  { id: 'bind', lane: 'o', start: 8, end: 13, label: 'Bind', caption: '5 days', shape: 'outline' },
];

describe('d-time-lanes — where things are drawn', () => {
  it('a segment starts and ends at its share of the axis', async () => {
    const el = await mount(800, (e) => {
      e.axis = { start: 0, end: 16 };
      e.lanes = [{ id: 'o' }];
      e.segments = route;
    });
    const p = plot(el, 'o').getBoundingClientRect();
    expect(p.width, 'the plot takes the whole width when no lane has a header').toBeCloseTo(800, 0);
    const print = seg(el, 'print').getBoundingClientRect();
    expect(print.left - p.left).toBeCloseTo((5 / 16) * 800, 0);
    // 2px shorter than its span, so neighbours do not touch
    expect(print.width).toBeCloseTo((3 / 16) * 800 - 2, 0);
  });

  it('a lane with a header gives it a column and the plots of every lane line up', async () => {
    const el = await mount(800, (e) => {
      e.axis = { start: 0, end: 10 };
      e.lanes = [
        { id: 'a', label: 'Press 1', caption: 'Day shift' },
        { id: 'b', label: 'Binding line 3' },
      ];
      e.segments = [
        { id: 's1', lane: 'a', start: 2, end: 4, label: 'A' },
        { id: 's2', lane: 'b', start: 2, end: 4, label: 'B' },
      ];
    });
    const a = plot(el, 'a').getBoundingClientRect();
    const b = plot(el, 'b').getBoundingClientRect();
    expect(a.left).toBeGreaterThan(el.getBoundingClientRect().left + 60);
    expect(a.left).toBe(b.left);
    expect(seg(el, 's1').getBoundingClientRect().left).toBe(seg(el, 's2').getBoundingClientRect().left);
    expect(seg(el, 's2').getBoundingClientRect().top).toBeGreaterThan(seg(el, 's1').getBoundingClientRect().bottom);
  });

  it('tracks stack inside a lane, in the order given, each at its own height', async () => {
    const el = await mount(600, (e) => {
      e.axis = { start: 0, end: 10 };
      e.lanes = [{ id: 'o' }];
      e.tracks = [{ id: 'plan', size: 8 }, { id: 'actual' }];
      e.segments = [
        { id: 'p', lane: 'o', track: 'plan', start: 1, end: 4, shape: 'outline', inert: true },
        { id: 'a', lane: 'o', start: 1, end: 5, label: 'Print' },
      ];
    });
    const p = seg(el, 'p').getBoundingClientRect();
    const a = seg(el, 'a').getBoundingClientRect();
    expect(p.height).toBeCloseTo(8, 0);
    expect(a.height).toBeCloseTo(30, 0);
    expect(a.top).toBeGreaterThanOrEqual(p.bottom);
  });

  it('a folded stretch of the axis takes no width', async () => {
    const H = 1;
    const el = await mount(640, (e) => {
      e.axis = { start: 0, end: 48 * H, fold: { period: 24 * H, from: 8 * H, to: 24 * H } };
      e.lanes = [{ id: 'm' }];
      e.segments = [
        { id: 'eve', lane: 'm', start: 20, end: 24, label: 'evening' },
        { id: 'morn', lane: 'm', start: 32, end: 36, label: 'morning' },
        { id: 'night', lane: 'm', start: 26, end: 30, label: 'night' },
      ];
    });
    const eve = seg(el, 'eve').getBoundingClientRect();
    const morn = seg(el, 'morn').getBoundingClientRect();
    // 20–24 of day one and 08–12 of day two are neighbours once the night is folded
    expect(morn.left - eve.right).toBeLessThanOrEqual(3);
    expect(el.shadowRoot!.querySelector('[data-key="segment:night"]'), 'a segment wholly inside the fold is not drawn').toBeNull();
  });

  it('a bucket value stands the bar that tall from the track floor', async () => {
    const el = await mount(400, (e) => {
      e.axis = { start: 0, end: 4 };
      e.lanes = [{ id: 'h' }];
      e.tracks = [{ id: 'count', size: 60 }];
      e.segments = [
        { id: 'full', lane: 'h', start: 0, end: 1, value: 1, name: '10 received' },
        { id: 'half', lane: 'h', start: 1, end: 2, value: 0.5, name: '5 received' },
      ];
    });
    const full = seg(el, 'full').getBoundingClientRect();
    const half = seg(el, 'half').getBoundingClientRect();
    expect(full.height).toBeCloseTo(60, 0);
    expect(half.height).toBeCloseTo(30, 0);
    expect(half.bottom).toBeCloseTo(full.bottom, 0);
  });

  it('text that does not fit gives way to the short label, then to nothing', async () => {
    const el = await mount(600, (e) => {
      e.axis = { start: 0, end: 60 };
      e.lanes = [{ id: 'm' }];
      e.segments = [
        { id: 'wide', lane: 'm', start: 0, end: 30, label: 'C-270160 Hanbit Stationery', shortLabel: '0160' },
        { id: 'mid', lane: 'm', start: 30, end: 36, label: 'C-270174 Haesol Accounting', shortLabel: '0174' },
        { id: 'tiny', lane: 'm', start: 36, end: 37, label: 'C-270181 Maru Trading', shortLabel: '0181' },
      ];
    });
    expect(seg(el, 'wide').dataset.fit).toBe('long');
    expect(seg(el, 'mid').dataset.fit).toBe('short');
    expect(seg(el, 'tiny').dataset.fit).toBe('none');
    const visible = (id: string, cls: string) => {
      const style = getComputedStyle(seg(el, id).querySelector(`.${cls}`)!);
      return style.display !== 'none' && style.visibility !== 'hidden';
    };
    expect([visible('wide', 'long'), visible('wide', 'short')]).toEqual([true, false]);
    expect([visible('mid', 'long'), visible('mid', 'short')]).toEqual([false, true]);
    expect([visible('tiny', 'long'), visible('tiny', 'short')]).toEqual([false, false]);
  });

  it('a marker label near the right edge sits before its line, and a second one that collides steps up', async () => {
    const el = await mount(500, (e) => {
      e.axis = { start: 0, end: 100 };
      e.lanes = [{ id: 'o' }];
      e.segments = [{ id: 's', lane: 'o', start: 10, end: 50, label: 'x' }];
      e.markers = [
        { id: 'today', at: 90, label: 'Today, Oct 23' },
        { id: 'due', at: 96, label: 'Due Oct 24', tone: 'danger', dashed: true },
      ];
    });
    const labels = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.mark-label')];
    const [today, due] = labels.map((l) => l.getBoundingClientRect());
    const host = el.getBoundingClientRect();
    expect(labels.map((l) => l.dataset.side)).toEqual(['start', 'start']);
    expect(today.right).toBeLessThanOrEqual(host.right);
    expect(due.right).toBeLessThanOrEqual(host.right);
    expect(due.bottom, 'the second label is a row above the first').toBeLessThanOrEqual(today.top + 1);
    const line = el.shadowRoot!.querySelector<HTMLElement>('.line')!.getBoundingClientRect();
    expect(line.left - plot(el, 'o').getBoundingClientRect().left).toBeCloseTo(0.9 * 500, 0);
  });

  it('highlight keeps the named segments and dims the rest', async () => {
    const el = await mount(600, (e) => {
      e.axis = { start: 0, end: 16 };
      e.lanes = [{ id: 'o' }];
      e.segments = route;
    });
    el.highlight = ['print'];
    await el.updateComplete;
    await new Promise((r) => setTimeout(r, 250));
    await expect.poll(() => getComputedStyle(seg(el, 'print')).opacity).toBe('1');
    await expect.poll(() => getComputedStyle(seg(el, 'bind')).opacity).toBe('0.25');
    el.highlight = null;
    await el.updateComplete;
    await new Promise((r) => setTimeout(r, 250));
    await expect.poll(() => getComputedStyle(seg(el, 'bind')).opacity).toBe('1');
  });

  it('below the stacking width a single lane becomes a list, one row per segment', async () => {
    const el = await mount(360, (e) => {
      e.axis = { start: 0, end: 16 };
      e.lanes = [{ id: 'o' }];
      e.segments = route;
      e.stackBelow = 480;
    });
    const rows = [...el.shadowRoot!.querySelectorAll('.stack li')];
    expect(rows.length).toBe(4);
    const tops = rows.map((r) => r.getBoundingClientRect().top);
    expect([...tops].sort((a, b) => a - b)).toEqual(tops);
    // the longest step (Bind, 5 days) fills the meter; Proof (2 days) is 2/5 of it
    const meter = rows[3].querySelector('.meter')!.getBoundingClientRect().width;
    expect(seg(el, 'bind').getBoundingClientRect().width).toBeCloseTo(meter - 2, 0);
    expect(seg(el, 'proof').getBoundingClientRect().width).toBeCloseTo(meter * 0.4 - 2, 0);
    expect(el.scrollWidth).toBeLessThanOrEqual(360);

    el.style.width = '700px';
    await frame();
    await el.updateComplete;
    await frame();
    expect(el.shadowRoot!.querySelector('.stack'), 'wide again, it is a strip again').toBeNull();
  });
});

describe('d-time-lanes — what assistive technology receives', () => {
  it('the element is a named group with its summary as the description; each segment is a button with its own name', async () => {
    await mount(800, (e) => {
      e.label = 'Route of order C-270629';
      e.summary = 'Proof took 2 days, plate making is on day 3, printing is expected to take 3 days.';
      e.axis = { start: 0, end: 16 };
      e.lanes = [{ id: 'o' }];
      e.segments = [...route, { id: 'deco', lane: 'o', start: 13, end: 14, inert: true, shape: 'outline' }];
      e.markers = [{ id: 'now', at: 6.5, label: 'Today' }];
    });
    const nodes = (await axTree()).filter((n) => !n.ignored);
    const group = nodes.find((n) => n.role?.value === 'group' && n.name?.value === 'Route of order C-270629');
    expect(group, 'a group with the label as its name').toBeTruthy();
    expect(group!.description?.value).toContain('plate making is on day 3');
    const buttons = nodes.filter((n) => n.role?.value === 'button' && n.name?.value !== 'before');
    // with no `name`, the label and the caption together are the name
    expect(buttons.map((b) => b.name?.value).sort()).toEqual(['Bind, 5 days', 'Plate, 3 days', 'Print, day 2', 'Proof, 2 days']);
    expect(buttons.find((b) => b.name?.value === 'Proof, 2 days')!.description?.value).toBe('Proof took 2 days, as usual');
    expect(nodes.some((n) => n.role?.value === 'listitem')).toBe(true);
  });

  it('a pin with a description is a button; a bare line is not in the tree', async () => {
    await mount(600, (e) => {
      e.axis = { start: 8, end: 18 };
      e.lanes = [{ id: 'day' }];
      e.segments = [{ id: 'h8', lane: 'day', start: 8, end: 9, value: 0.4, name: '08:00, 4 received' }];
      e.markers = [
        { id: 'now', at: 10.4, label: 'Now' },
        { id: 'box', at: 14, kind: 'pin', hollow: true, name: 'Box B-0142 arrives', description: '14:00 — 36 records from the branch office' },
      ];
    });
    const buttons = (await axTree()).filter((n) => !n.ignored && n.role?.value === 'button' && n.name?.value !== 'before');
    // The flat node list is not promised in document order — compare as a set.
    expect(buttons.map((b) => b.name?.value).sort()).toEqual(['08:00, 4 received', 'Box B-0142 arrives']);
    expect(buttons.find((b) => b.name?.value === 'Box B-0142 arrives')!.description?.value).toBe('14:00 — 36 records from the branch office');
  });
});

describe('d-time-lanes — markers across lanes', () => {
  it('a pin with no lane is drawn once, a line with no lane crosses every lane', async () => {
    const el = await mount(600, (e) => {
      e.axis = { start: 0, end: 10 };
      e.lanes = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }];
      e.segments = [{ id: 's', lane: 'b', start: 1, end: 3, label: 'x' }];
      e.markers = [
        { id: 'now', at: 5 },
        { id: 'ship', at: 7, kind: 'diamond', name: 'Ships', description: 'Ships on day 7' },
      ];
    });
    expect(el.shadowRoot!.querySelectorAll('.pin').length).toBe(1);
    expect(el.shadowRoot!.querySelectorAll('.line').length).toBe(3);
    const pins = (await axTree()).filter((n) => !n.ignored && n.role?.value === 'button' && n.name?.value === 'Ships');
    expect(pins.length).toBe(1);
  });

  it('a label inside a segment with little progress still reads against what is behind it', async () => {
    const el = await mount(600, (e) => {
      e.axis = { start: 0, end: 10 };
      e.lanes = [{ id: 'a' }];
      e.segments = [{ id: 's', lane: 'a', start: 0, end: 8, label: 'Printing', progress: 0.1 }];
    });
    // the part not done yet is the same fill with lighter rules, not a pale surface: no stop of it is the plain surface
    const bg = getComputedStyle(seg(el, 's')).backgroundImage;
    expect(bg).not.toContain('rgb(255, 255, 255) 4px');
    expect(bg).toContain('repeating-linear-gradient');
  });
});

describe('d-time-lanes — keyboard', () => {
  const twoLanes = (e: TimeLanes) => {
    e.label = 'Machines';
    e.axis = { start: 0, end: 20 };
    e.lanes = [
      { id: 'a', label: 'Press 1' },
      { id: 'b', label: 'Press 2' },
    ];
    e.segments = [
      { id: 'a1', lane: 'a', start: 0, end: 4, label: 'A1' },
      { id: 'a2', lane: 'a', start: 5, end: 9, label: 'A2' },
      { id: 'a3', lane: 'a', start: 12, end: 16, label: 'A3' },
      { id: 'b1', lane: 'b', start: 1, end: 3, label: 'B1' },
      { id: 'b2', lane: 'b', start: 11, end: 15, label: 'B2' },
    ];
  };

  it('label-overflow="below" writes a label that does not fit under its bar, and never over the one before it', async () => {
    const setup = (overflow: 'hide' | 'below') => (el: TimeLanes) => {
      el.labelOverflow = overflow;
      el.axis = { start: 0, end: 100 };
      el.lanes = [{ id: 'a' }];
      el.segments = [
        { id: 'narrow', lane: 'a', start: 0, end: 3, label: 'Intake check' },
        { id: 'crowded', lane: 'a', start: 4, end: 7, label: 'Proof' },
        { id: 'wide', lane: 'a', start: 20, end: 60, label: 'Print' },
        { id: 'far', lane: 'a', start: 70, end: 73, label: 'Ship' },
      ];
    };
    const el = await mount(600, setup('below'));
    const under = (id: string) => seg(el, id).querySelector<HTMLElement>('.under')!;
    const shown = (id: string) => getComputedStyle(under(id)).visibility === 'visible';

    // The narrow bar's name is under it, starting where the bar starts; the wide bar keeps its name inside.
    expect(seg(el, 'narrow').dataset.fit).toBe('under');
    expect(shown('narrow')).toBe(true);
    expect(under('narrow').getBoundingClientRect().top).toBeGreaterThanOrEqual(seg(el, 'narrow').getBoundingClientRect().bottom);
    expect(Math.abs(under('narrow').getBoundingClientRect().left - seg(el, 'narrow').getBoundingClientRect().left)).toBeLessThan(1.5);
    expect(seg(el, 'wide').dataset.fit).toBe('long');
    expect(shown('wide')).toBe(false);
    // The next narrow bar starts inside the first one's label: it stays unnamed rather than overprint it.
    expect(under('narrow').getBoundingClientRect().right).toBeGreaterThan(seg(el, 'crowded').getBoundingClientRect().left);
    expect(seg(el, 'crowded').dataset.fit).toBe('none');
    expect(shown('crowded')).toBe(false);
    // Further along there is room again.
    expect(seg(el, 'far').dataset.fit).toBe('under');
    // The lane grows to hold the row of labels: nothing written under a bar leaves the lane.
    expect(under('far').getBoundingClientRect().bottom).toBeLessThanOrEqual(plot(el, 'a').getBoundingClientRect().bottom + 0.5);
    // The accessible name does not depend on where the text is drawn.
    const names = (await axTree()).filter((n) => !n.ignored && n.role?.value === 'button').map((n) => n.name?.value);
    expect(names).toEqual(expect.arrayContaining(['Intake check', 'Proof', 'Print', 'Ship']));

    document.body.replaceChildren();
    const plain = await mount(600, setup('hide'));
    expect(seg(plain, 'narrow').dataset.fit).toBe('none');
    expect(seg(plain, 'narrow').querySelector('.under')).toBeNull();
  });

  it('Tab stops once inside the element; arrows move along a lane and stop at its ends', async () => {
    const el = await mount(800, twoLanes);
    const seen: (string | null)[] = [];
    el.addEventListener('item-focus', (e) => seen.push((e as CustomEvent).detail?.id ?? null));
    (document.querySelector('button') as HTMLElement).focus();
    await userEvent.keyboard('{Tab}');
    expect((await axActive())?.name).toBe('A1');
    await userEvent.keyboard('{ArrowRight}');
    await frame();
    expect((await axActive())?.name).toBe('A2');
    await userEvent.keyboard('{ArrowRight}{ArrowRight}');
    await frame();
    expect((await axActive())?.name, 'the end of the lane holds').toBe('A3');
    expect(seen.filter(Boolean)).toEqual(['a1', 'a2', 'a3']);
    await userEvent.keyboard('{Tab}');
    expect(el.shadowRoot!.activeElement, 'one more Tab leaves the element').toBeNull();
  });

  it('down goes to the segment of the next lane that starts nearest; up comes back; Home and End jump', async () => {
    const el = await mount(800, twoLanes);
    el.focusSegment('a3');
    await frame();
    await userEvent.keyboard('{ArrowDown}');
    await frame();
    expect((await axActive())?.name).toBe('B2');
    await userEvent.keyboard('{Home}');
    await frame();
    expect((await axActive())?.name).toBe('B1');
    await userEvent.keyboard('{ArrowUp}');
    await frame();
    expect((await axActive())?.name).toBe('A1');
    await userEvent.keyboard('{End}');
    await frame();
    expect((await axActive())?.name).toBe('A3');
  });

  it('Enter on a segment fires segment-activate; focus shows its description and Escape puts it away', async () => {
    const el = await mount(800, (e) => {
      e.axis = { start: 0, end: 16 };
      e.lanes = [{ id: 'o' }];
      e.segments = route;
    });
    const activated: string[] = [];
    el.addEventListener('segment-activate', (e) => activated.push((e as CustomEvent).detail.id));
    (document.querySelector('button') as HTMLElement).focus();
    await userEvent.keyboard('{Tab}');
    await frame();
    const tip = () => el.shadowRoot!.querySelector<HTMLElement>('.tip');
    expect(tip()?.textContent).toBe('Proof took 2 days, as usual');
    const box = tip()!.getBoundingClientRect();
    expect(box.left).toBeGreaterThanOrEqual(el.getBoundingClientRect().left - 1);
    await userEvent.keyboard('{Escape}');
    await frame();
    expect(tip()).toBeNull();
    await userEvent.keyboard('{Enter}');
    expect(activated).toEqual(['proof']);
  });
});

describe('d-time-lanes — a pin in a track of its own', () => {
  const setup = (track?: string) => (el: TimeLanes) => {
    el.axis = { start: 0, end: 10 };
    el.lanes = [{ id: 'day' }];
    el.tracks = [{ id: 'events', size: 16 }, { id: 'bars', size: 60 }];
    el.segments = [{ id: 'a', lane: 'day', start: 2, end: 4, name: 'a' }];
    el.markers = [
      { id: 'p', at: 3, kind: 'pin', track, name: 'Import stopped', description: '08:40 Import stopped' },
      { id: 'now', at: 5, track: 'events', label: 'Now' },
    ];
  };
  const pin = (el: TimeLanes) => el.shadowRoot!.querySelector<HTMLElement>('[data-key="marker:p"]')!;
  const track = (el: TimeLanes, id: string) => el.shadowRoot!.querySelector<HTMLElement>(`.track[data-track="${id}"]`)!;
  const mid = (e: Element) => { const b = e.getBoundingClientRect(); return b.top + b.height / 2; };

  it('stands in the middle of the named track, clear of the bars, at its time', async () => {
    const el = await mount(600, setup('events'));
    expect(Math.abs(mid(pin(el)) - mid(track(el, 'events')))).toBeLessThanOrEqual(1);
    expect(pin(el).getBoundingClientRect().bottom).toBeLessThanOrEqual(seg(el, 'a').getBoundingClientRect().top + 1);
    const p = plot(el, 'day').getBoundingClientRect(), b = pin(el).getBoundingClientRect();
    expect(Math.abs((b.left + b.width / 2 - p.left) / p.width - 0.3)).toBeLessThan(0.01);
    // A line keeps the whole height of the lane whatever track it names.
    const line = el.shadowRoot!.querySelector<HTMLElement>('.line')!.getBoundingClientRect();
    expect(line.height).toBeGreaterThan(70);
  });

  it('without a track, or with one the element does not have, sits where it did', async () => {
    const a = await mount(600, setup());
    const top = pin(a).getBoundingClientRect().top - plot(a, 'day').getBoundingClientRect().top;
    document.body.replaceChildren();
    const b = await mount(600, setup('nowhere'));
    expect(pin(b).getBoundingClientRect().top - plot(b, 'day').getBoundingClientRect().top).toBeCloseTo(top, 0);
    expect(pin(b).parentElement!.classList.contains('plot')).toBe(true);
  });

  it('still takes focus and says what it is', async () => {
    const el = await mount(600, setup('events'));
    pin(el).focus();
    await frame();
    expect(el.shadowRoot!.activeElement).toBe(pin(el));
    expect(pin(el).getAttribute('aria-label')).toBe('Import stopped');
    expect(el.shadowRoot!.textContent).toContain('08:40 Import stopped');
  });
});
