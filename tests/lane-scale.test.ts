import { describe, expect, test } from 'vitest';
import { createLaneScale, laneBox, placeMarkerLabels } from '../src/lanes/LaneScale.js';

const H = 3_600_000;
const D = 24 * H;

describe('createLaneScale — a plain axis', () => {
  const scale = createLaneScale({ start: 0, end: 16, snap: 1 });

  test('a time sits at its share of the range', () => {
    expect(scale.at(0)).toBe(0);
    expect(scale.at(4)).toBe(0.25);
    expect(scale.at(16)).toBe(1);
  });

  test('times outside the range clamp to the edges', () => {
    expect(scale.at(-3)).toBe(0);
    expect(scale.at(40)).toBe(1);
  });

  test('invert is the inverse of at', () => {
    expect(scale.invert(0.25)).toBe(4);
    expect(scale.invert(scale.at(11))).toBe(11);
  });

  test('snap rounds to the step, measured from the start', () => {
    expect(scale.snap(3.4)).toBe(3);
    expect(scale.snap(3.5)).toBe(4);
    expect(createLaneScale({ start: 0.5, end: 9, snap: 2 }).snap(3)).toBe(2.5);
    expect(createLaneScale({ start: 0, end: 9 }).snap(3.4)).toBe(3.4);
  });

  test('a Date is read as its time', () => {
    const s = createLaneScale({ start: new Date(2026, 9, 22), end: new Date(2026, 9, 24) });
    expect(s.at(new Date(2026, 9, 23))).toBeCloseTo(0.5, 6);
  });

  test('an empty range puts everything at the start instead of dividing by zero', () => {
    const s = createLaneScale({ start: 5, end: 5 });
    expect(s.at(5)).toBe(0);
    expect(s.at(9)).toBe(0);
  });
});

describe('createLaneScale — a folded axis (08:00 to 24:00 of every day)', () => {
  const day0 = 100 * D;
  const scale = createLaneScale({ start: day0, end: day0 + 2 * D, fold: { period: D, from: 8 * H, to: 24 * H } });

  test('the visible span counts only the window', () => {
    expect(scale.span).toBe(32 * H);
  });

  test('the folded night takes no width', () => {
    expect(scale.at(day0)).toBe(0);
    expect(scale.at(day0 + 8 * H)).toBe(0);
    expect(scale.at(day0 + 16 * H)).toBe(0.25);
    expect(scale.at(day0 + D)).toBe(0.5);
    expect(scale.at(day0 + D + 3 * H)).toBe(0.5);
    expect(scale.at(day0 + D + 8 * H)).toBe(0.5);
    expect(scale.at(day0 + D + 16 * H)).toBe(0.75);
  });

  test('invert lands inside the window', () => {
    expect(scale.invert(0.25)).toBe(day0 + 16 * H);
    expect(scale.invert(0.75)).toBe(day0 + D + 16 * H);
    // The fold itself maps to the start of the next window — the earliest visible moment there.
    expect(scale.invert(0.5)).toBe(day0 + D + 8 * H);
  });

  test('a range that lies wholly in the fold is not shown', () => {
    expect(scale.shows(day0 + 1 * H, day0 + 7 * H)).toBe(false);
    expect(scale.shows(day0 + 1 * H, day0 + 9 * H)).toBe(true);
    expect(laneBox(scale, day0 + 1 * H, day0 + 7 * H)).toBeNull();
  });

  test('a fold with its own origin', () => {
    const s = createLaneScale({ start: day0 + 12 * H, end: day0 + D + 12 * H, fold: { period: D, from: 8 * H, to: 24 * H, origin: day0 } });
    expect(s.span).toBe(16 * H);
    expect(s.at(day0 + D + 8 * H)).toBe(0.75);
  });
});

describe('laneBox', () => {
  const scale = createLaneScale({ start: 10, end: 20 });

  test('a range inside the axis', () => {
    expect(laneBox(scale, 12, 15)).toEqual({ left: 0.2, width: 0.3, cutStart: false, cutEnd: false });
  });

  test('a range that runs past either edge is cut there and says so', () => {
    expect(laneBox(scale, 5, 12)).toEqual({ left: 0, width: 0.2, cutStart: true, cutEnd: false });
    const tail = laneBox(scale, 18, 30)!;
    expect(tail.left).toBeCloseTo(0.8, 9);
    expect(tail.width).toBeCloseTo(0.2, 9);
    expect(tail.cutEnd).toBe(true);
  });

  test('nothing to draw outside the axis, for a reversed range, or for a point', () => {
    expect(laneBox(scale, 1, 9)).toBeNull();
    expect(laneBox(scale, 20, 25)).toBeNull();
    expect(laneBox(scale, 15, 12)).toBeNull();
    expect(laneBox(scale, 15, 15)).toBeNull();
  });
});

describe('placeMarkerLabels', () => {
  test('a label does not cross the line of the marker after it: it flips to the start side', () => {
    // «today» at 500 and «due» at 530: after its line, today's text would run through the due line.
    const placed = placeMarkerLabels([{ id: 'today', x: 500, labelWidth: 60 }, { id: 'due', x: 530, labelWidth: 60 }], 800);
    expect(placed.find((p) => p.id === 'today')).toEqual({ id: 'today', side: 'start', row: 0 });
    expect(placed.find((p) => p.id === 'due')).toEqual({ id: 'due', side: 'end', row: 0 });
    // With no room on the start side it stays after its line, as before.
    expect(placeMarkerLabels([{ id: 'a', x: 20, labelWidth: 60 }, { id: 'b', x: 50, labelWidth: 60 }], 800)[0]).toEqual({ id: 'a', side: 'end', row: 0 });
  });

  test('a label sits after its line when there is room', () => {
    expect(placeMarkerLabels([{ id: 'now', x: 100, labelWidth: 60 }], 400)).toEqual([{ id: 'now', side: 'end', row: 0 }]);
  });

  test('a label that would run past the right edge flips to the other side', () => {
    expect(placeMarkerLabels([{ id: 'due', x: 380, labelWidth: 60 }], 400)).toEqual([{ id: 'due', side: 'start', row: 0 }]);
  });

  test('two labels that would overlap: the later one flips if that clears it, else it steps up a row', () => {
    const flipped = placeMarkerLabels(
      [
        { id: 'today', x: 100, labelWidth: 70 },
        { id: 'due', x: 300, labelWidth: 70 },
      ],
      340,
    );
    expect(flipped).toEqual([
      { id: 'today', side: 'end', row: 0 },
      { id: 'due', side: 'start', row: 0 },
    ]);

    const stepped = placeMarkerLabels(
      [
        { id: 'today', x: 300, labelWidth: 70 },
        { id: 'due', x: 330, labelWidth: 70 },
      ],
      340,
    );
    expect(stepped).toEqual([
      { id: 'today', side: 'start', row: 0 },
      { id: 'due', side: 'start', row: 1 },
    ]);
  });

  test('a label wider than the whole axis still gets a place', () => {
    expect(placeMarkerLabels([{ id: 'x', x: 10, labelWidth: 500 }], 100)).toEqual([{ id: 'x', side: 'end', row: 0 }]);
  });

  test('placements come back in axis order whatever the input order', () => {
    const out = placeMarkerLabels(
      [
        { id: 'b', x: 200, labelWidth: 20 },
        { id: 'a', x: 50, labelWidth: 20 },
      ],
      400,
    );
    expect(out.map((p) => p.id)).toEqual(['a', 'b']);
  });
});
