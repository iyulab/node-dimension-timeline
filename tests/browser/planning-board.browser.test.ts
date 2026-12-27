import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../src/components/DimensionTimeline.js';
import type { DimensionTimeline } from '../../src/components/DimensionTimeline.js';
import { ArrayDataSource } from '../../src/data/ArrayDataSource.js';
import type { Task, TimelineOverlay } from '../../src/types/index.js';

/**
 * A board people plan on: rows in the order the app gives, room above and below the bars, names drawn only for the rows on
 * screen, and a drag the app can snap, refuse, carry to another row and carry other tasks along with. Drags are real mouse events.
 */
const at = (h: number, m = 0, d = 5) => new Date(2026, 9, d, h, m);
const task = (id: string, worker: string | string[] | undefined, from: number, to: number): Task => ({
  id, label: id, start: at(from), end: at(to), dimensions: (worker === undefined ? {} : { worker }) as Task['dimensions'],
});

const frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30)));

beforeEach(() => { document.body.style.margin = '0'; });
afterEach(() => { document.body.replaceChildren(); });

type Board = DimensionTimeline & { dataSource: ArrayDataSource };

async function mount(tasks: Task[], set: Partial<DimensionTimeline> = {}, values?: string[]): Promise<Board> {
  const el = document.createElement('d-dimension-timeline') as Board;
  el.style.cssText = 'display:block; width:900px; height:400px;';
  Object.assign(el, { scale: 'hour', realtimeInterval: 0 }, set);
  document.body.append(el);
  el.dataSource = new ArrayDataSource(tasks);
  el.dimensions = [{ key: 'worker', label: 'Worker', values: values?.map((key) => ({ key, label: key })) }];
  el.activeDimension = 'worker';
  await el.updateComplete;
  await frame();
  el.scrollToDate(at(8), 'start');
  await frame();
  await frame();
  return el;
}

const area = (el: Board) => el.shadowRoot!.querySelector('.canvas-area')!.getBoundingClientRect();
const list = (el: Board) => el.shadowRoot!.querySelector('d-dimension-selector')!.shadowRoot!;
const rows = (el: Board) => [...list(el).querySelectorAll('.value-label')].map((r) => r.textContent!.trim());
const stored = async (el: Board, id: string) => (await el.dataSource.getById(id))!;

/** The box of a task as the overlay is told it — the same numbers the bar is drawn with. */
async function rectOf(el: Board, id: string, row?: string) {
  let rect: ReturnType<TimelineOverlay['taskRect']> = null;
  const before = el.paintOverlay;
  el.paintOverlay = (o) => { rect = o.taskRect(id, row); };
  await el.updateComplete;
  await frame();
  el.paintOverlay = before;
  await el.updateComplete;
  return rect! as { x: number; y: number; width: number; height: number };
}

const mouse = (type: string, target: EventTarget, x: number, y: number) =>
  target.dispatchEvent(new MouseEvent(type, { bubbles: true, composed: true, clientX: x, clientY: y, button: 0 }));

/** Presses in the middle of a bar and moves by (dx, dy); the returned function lets go. */
async function drag(el: Board, id: string, dx: number, dy: number, grip: 'body' | 'end' = 'body') {
  const box = await rectOf(el, id);
  const origin = area(el);
  const canvas = el.shadowRoot!.querySelector('d-timeline-canvas')!.shadowRoot!.querySelector('canvas')!;
  const x = origin.left + box.x + (grip === 'end' ? box.width - 4 : box.width / 2);
  const y = origin.top + box.y + box.height / 2;
  mouse('mousedown', canvas, x, y);
  mouse('mousemove', canvas, x + dx, y + dy);
  await frame();
  return () => { mouse('mouseup', canvas, x + dx, y + dy); return frame(); };
}

describe('rows', () => {
  const four = [task('a', 'eq-1', 9, 10), task('b', 'eq-2', 9, 10), task('c', 'eq-10', 9, 10), task('d', undefined, 9, 10)];

  it('stand in the order of the values given, the others after them by name, tasks without a value last', async () => {
    const el = await mount(four, {}, ['eq-10', 'eq-2']);
    expect(rows(el)).toEqual(['eq-10', 'eq-2', 'eq-1', 'Unassigned']);
    el.dimensions = [{ key: 'worker', label: 'Worker', values: [{ key: '(none)', label: 'Nobody' }, { key: 'eq-1', label: 'One' }] }];
    await el.updateComplete;
    await frame();
    expect(rows(el), 'a new order is followed at once').toEqual(['Nobody', 'One', 'eq-2', 'eq-10']);
    expect((await rectOf(el, 'd')).y).toBeLessThan((await rectOf(el, 'a')).y);
  });

  it('without values keep the order by name', async () => {
    expect(rows(await mount(four))).toEqual(['eq-1', 'eq-2', 'eq-10', 'Unassigned']);
  });

  it('are there for every value given when asked for, also without tasks, and take a drop', async () => {
    const el = await mount([task('a', 'one', 9, 10)], { canDropInRow: () => true }, ['idle', 'one', 'free']);
    expect(rows(el)).toEqual(['one']);
    el.showEmptyRows = true;
    await el.updateComplete;
    await frame();
    expect(rows(el)).toEqual(['idle', 'one', 'free']);
    expect((await rectOf(el, 'a')).y, 'below the empty row').toBe(64);
    await (await drag(el, 'a', 0, 64))();
    expect((await stored(el, 'a')).dimensions.worker).toBe('free');
    expect(rows(el), 'the row it left stays').toEqual(['idle', 'one', 'free']);
    el.showEmptyRows = false;
    await el.updateComplete;
    await frame();
    expect(rows(el)).toEqual(['free']);
  });

  it('are there before the first task when asked for', async () => {
    const el = await mount([], { showEmptyRows: true }, ['idle', 'one']);
    const at = el.shadowRoot!.querySelector('d-dimension-selector')!.shadowRoot!.querySelectorAll('.dimension-value-item');
    expect(rows(el)).toEqual(['idle', 'one']);
    expect(at[1].getBoundingClientRect().top - at[0].getBoundingClientRect().top).toBe(64);
  });

  it('take the room asked for above and below the bars', async () => {
    const plain = await mount(four);
    const step = (await rectOf(plain, 'b')).y - (await rectOf(plain, 'a')).y;
    expect([(await rectOf(plain, 'a')).y, step]).toEqual([0, 64]);
    plain.remove();
    const el = await mount(four, { rowPaddingTop: 6, rowPaddingBottom: 10 });
    expect([(await rectOf(el, 'a')).y, (await rectOf(el, 'b')).y - (await rectOf(el, 'a')).y]).toEqual([6, 48]);
    const first = list(el).querySelector('.dimension-value-item')!.getBoundingClientRect();
    expect(first.height).toBe(48);
  });

  it('are named only where they are on screen, and by the function of the app', async () => {
    const many = Array.from({ length: 300 }, (_, i) => task(`t${i}`, `row-${i}`, 9, 10));
    const asked = new Set<string>();
    const el = await mount(many, {
      renderRowLabel: (row) => {
        asked.add(row.key);
        const name = document.createElement('b');
        name.textContent = `${row.label} · ${row.count}`;
        return name;
      },
    });
    const drawn = rows(el);
    expect(drawn[0]).toBe('row-0 · 1');
    expect(drawn.length).toBeLessThan(10);
    expect(asked.size).toBeLessThan(10);
    el.scrollToDimensionValue('row-200');
    await el.updateComplete;
    await frame();
    expect(rows(el)[0]).toBe('row-200 · 1');
    const top = list(el).querySelector('.dimension-value-item')!.getBoundingClientRect().top;
    expect(Math.abs(top - area(el).top), 'the name stands beside its row').toBeLessThanOrEqual(1);
    expect(rows(el).length).toBeLessThan(10);
  });
});

describe('dragging', () => {
  it('keeps the length and goes to the step asked for', async () => {
    const el = await mount([{ ...task('a', 'x', 9, 10), end: at(9, 40) }], { snapMinutes: 15 });
    const drop = await drag(el, 'a', 80 * 1.2, 0); // an hour is 80px → 1h12
    await drop();
    expect([(await stored(el, 'a')).start, (await stored(el, 'a')).end]).toEqual([at(10, 15), at(10, 55)]);
  });

  it('an unknown maxEditScale is told and does not turn dragging off', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = await mount([task('a', 'x', 9, 10)], { snapMinutes: 60, maxEditScale: 'hours' as 'hour' });
    await (await drag(el, 'a', 80, 0))();
    expect((await stored(el, 'a')).start).toEqual(at(10));
    expect(warn.mock.calls.flat().join()).toContain('maxEditScale "hours"');
    warn.mockRestore();
  });

  it('asks the app where a time belongs', async () => {
    const asked: string[] = [];
    const el = await mount([task('a', 'x', 9, 11)], {
      snapDate: (date, { edge, mode, dimensionValue }) => { asked.push(`${mode} ${edge} ${dimensionValue}`); return date > at(12) ? at(13) : at(11, 30); },
    });
    const drop = await drag(el, 'a', 200, 0, 'end');
    await drop();
    expect((await stored(el, 'a')).end).toEqual(at(13));
    expect(new Set(asked)).toEqual(new Set(['resize-end end x']));
  });

  it('a press without a move changes nothing and says nothing', async () => {
    const el = await mount([task('a', 'x', 9, 10)]);
    let moves = 0;
    el.addEventListener('timeline-task-move', () => { moves += 1; });
    const drop = await drag(el, 'a', 0, 0);
    await drop();
    expect(moves).toBe(0);
  });

  it('carries others along, draws them where they go, and saves them together', async () => {
    const el = await mount([task('a', 'x', 9, 10), task('b', 'y', 10, 11), task('c', 'z', 12, 13)], {
      resolveDrag: ({ end }) => ({ followers: end > at(10) ? [{ id: 'b', start: end, end: new Date(end.getTime() + 3600_000), dimensionValue: 'z' }] : [] }),
    });
    const z = await rectOf(el, 'c');
    const details: { newStart: Date; followers: { id: string }[] }[] = [];
    el.addEventListener('timeline-task-move', (e) => details.push(e.detail));
    const drop = await drag(el, 'a', 80, 0);
    const [a, b] = [await rectOf(el, 'a'), await rectOf(el, 'b')];
    expect([b.x - a.x, b.y]).toEqual([a.width, z.y]);
    await drop();
    expect(details.map((d) => [d.newStart, d.followers.map((f) => f.id)])).toEqual([[at(10), ['b']]]);
    const [ta, tb] = [await stored(el, 'a'), await stored(el, 'b')];
    expect([ta.start, tb.start, tb.end, tb.dimensions]).toEqual([at(10), at(11), at(12), { worker: 'z' }]);
  });

  it('stays at the last place when the app refuses the next one', async () => {
    const el = await mount([task('a', 'x', 9, 10)], { resolveDrag: ({ start }) => (start > at(10) ? false : undefined) });
    const drop = await drag(el, 'a', 80, 0);
    const canvas = el.shadowRoot!.querySelector('d-timeline-canvas')!.shadowRoot!.querySelector('canvas')!;
    const origin = area(el);
    mouse('mousemove', canvas, origin.left + 500, origin.top + 10);
    await frame();
    await drop();
    expect((await stored(el, 'a')).start).toEqual(at(10));
  });

  it('goes to a row that takes it, and keeps the rows where they are meanwhile', async () => {
    const tasks = [task('a', 'x', 9, 10), task('b', 'y', 9, 10), task('c', 'z', 9, 10)];
    const el = await mount(tasks, { canDropInRow: (_, row) => row !== 'y' });
    const [y, z] = [await rectOf(el, 'b'), await rectOf(el, 'c')];
    const refused = await drag(el, 'a', 0, y.y);
    expect((await rectOf(el, 'a')).y, 'a row that does not take it').toBe(0);
    await refused();
    const drop = await drag(el, 'a', 0, z.y);
    expect((await rectOf(el, 'a')).y).toBe(z.y);
    expect([(await rectOf(el, 'b')).y, (await rectOf(el, 'c')).y]).toEqual([y.y, z.y]);
    await drop();
    expect((await stored(el, 'a')).dimensions).toEqual({ worker: 'z' });
    await expect.poll(() => rows(el)).toEqual(['y', 'z']);
  });

  it('without canDropInRow a task stays in its row', async () => {
    const el = await mount([task('a', 'x', 9, 10), task('b', 'y', 9, 10)]);
    const drop = await drag(el, 'a', 80, 64);
    await drop();
    expect([(await stored(el, 'a')).start, (await stored(el, 'a')).dimensions]).toEqual([at(10), { worker: 'x' }]);
  });

  it('a task with several values trades only the one it left; the row of no value takes it away', async () => {
    const el = await mount([task('a', ['x', 'y'], 9, 10), task('b', 'z', 9, 10), task('c', undefined, 9, 10)], { canDropInRow: () => true });
    await (await drag(el, 'a', 0, (await rectOf(el, 'b')).y))();
    expect((await stored(el, 'a')).dimensions).toEqual({ worker: ['z', 'y'] });
    await expect.poll(() => rows(el)).toEqual(['y', 'z', 'Unassigned']);
    const from = await rectOf(el, 'b');
    await (await drag(el, 'b', 0, (await rectOf(el, 'c')).y - from.y))();
    expect((await stored(el, 'b')).dimensions).toEqual({});
  });

  it('Escape gives everything back', async () => {
    const el = await mount([task('a', 'x', 9, 10)]);
    const drop = await drag(el, 'a', 160, 0);
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await drop();
    expect((await stored(el, 'a')).start).toEqual(at(9));
  });
});

it('the overlay is painted over the bars', async () => {
  const el = await mount([task('a', 'x', 9, 11)], {
    paintOverlay: ({ ctx, taskRect, rowRect, dateToX }) => {
      const box = taskRect('a')!;
      ctx.fillStyle = 'rgb(255, 0, 255)';
      ctx.fillRect(dateToX(at(9)) + 20, rowRect('x')!.y + 4, box.width - 40, 10);
    },
  });
  await frame();
  const canvas = el.shadowRoot!.querySelector('d-timeline-canvas')!.shadowRoot!.querySelector('canvas')!;
  const dpr = canvas.width / canvas.getBoundingClientRect().width;
  const pixel = canvas.getContext('2d')!.getImageData((80 + 40) * dpr, 8 * dpr, 1, 1).data;
  expect([...pixel]).toEqual([255, 0, 255, 255]);
});

it('a double click on an empty place of a row says which row', async () => {
  const el = await mount([task('a', 'x', 9, 10), task('b', 'y', 9, 10)]);
  const said: unknown[] = [];
  el.addEventListener('timeline-canvas-dblclick', (e) => said.push(e.detail.dimensionValue));
  const canvas = el.shadowRoot!.querySelector('d-timeline-canvas')!.shadowRoot!.querySelector('canvas')!;
  mouse('dblclick', canvas, area(el).left + 400, area(el).top + 70);
  expect(said).toEqual(['y']);
});

describe('folded times', () => {
  // 18:00 ~ next day 09:00, and the whole of the 7th
  const nights = [3, 4, 5].map((d) => ({ start: at(18, 0, d), end: at(9, 0, d + 1) })).concat({ start: at(18, 0, 6), end: at(9, 0, 8) });

  it('take no room: the bars, the axis and the drag go from the evening to the morning', async () => {
    const el = await mount([task('a', 'x', 16, 18), { ...task('b', 'y', 9, 10), start: at(9, 0, 6), end: at(11, 0, 6) }], { foldedTimes: nights });
    el.scrollToDate(at(14), 'start');
    await frame();
    await frame();
    const [a, b] = [await rectOf(el, 'a'), await rectOf(el, 'b')];
    expect([Math.round(a.x), a.width, Math.round(b.x), b.width]).toEqual([160, 160, 320, 160]);
    const axis = [...el.shadowRoot!.querySelector('d-time-axis')!.shadowRoot!.querySelectorAll('.secondary-labels .time-label')];
    const hours = axis.map((l) => l.textContent!.trim());
    expect(hours.slice(0, 6)).toEqual(['14:00', '15:00', '16:00', '17:00', '9:00', '10:00']);
    expect(axis.every((l) => l.getBoundingClientRect().width > 1)).toBe(true);

    const drop = await drag(el, 'a', 80 * 3, 0);
    await drop();
    expect((await stored(el, 'a')).start).toEqual(at(10, 0, 6));
    // 끝을 이음매까지 끌면 아침이 아니라 저녁이다
    const back = await drag(el, 'b', 80 * 7, 0, 'end');
    await back();
    expect((await stored(el, 'b')).end).toEqual(at(18, 0, 6));
  });

  it('keep the middle of the view where it was, and open again', async () => {
    const el = await mount([task('a', 'x', 12, 13)]);
    el.scrollToDate(at(12), 'center');
    await frame();
    const before = (await rectOf(el, 'a')).x;
    el.foldedTimes = nights;
    await el.updateComplete;
    await frame();
    expect((await rectOf(el, 'a')).x).toBeCloseTo(before, 0);
    el.foldedTimes = [];
    await el.updateComplete;
    await frame();
    expect((await rectOf(el, 'a')).x).toBeCloseTo(before, 0);
  });
});
