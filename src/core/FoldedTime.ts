import type { TimeRange } from '../types/index.js';

/**
 * 접은 구간을 뺀 시간 — 밤 · 휴일처럼 축에 그리지 않는 구간의 목록을 들고, 실제 시각과 «보이는 시각»(접은 만큼 당겨진 ms)을
 * 오간다. 구간은 겹치거나 뒤섞여 와도 된다. 접은 구간 안의 시각은 모두 이음매 한 점이다.
 */
export class FoldedTime {
  private readonly folds: readonly { start: number; end: number; before: number }[];

  constructor(ranges: readonly TimeRange[] = []) {
    const folds: { start: number; end: number; before: number }[] = [];
    const sorted = ranges
      .map(({ start, end }) => ({ start: start.getTime(), end: end.getTime() }))
      .filter(({ start, end }) => end > start)
      .sort((a, b) => a.start - b.start);
    for (const { start, end } of sorted) {
      const last = folds.at(-1);
      if (last && start <= last.end) last.end = Math.max(last.end, end);
      else folds.push({ start, end, before: 0 });
    }
    let before = 0;
    for (const fold of folds) {
      fold.before = before;
      before += fold.end - fold.start;
    }
    this.folds = folds;
  }

  get empty(): boolean {
    return this.folds.length === 0;
  }

  /** 실제 시각 → 보이는 시각 */
  toShown(time: number): number {
    const fold = this.lastWhere(f => f.start < time);
    return fold ? fold.start - fold.before + Math.max(0, time - fold.end) : time;
  }

  /** 보이는 시각 → 실제 시각. 이음매는 접은 구간의 끝(`start`)이거나 시작(`end`)이다 */
  toTime(shown: number, edge: 'start' | 'end' = 'start'): number {
    const fold = this.lastWhere(f => (edge === 'start' ? f.start - f.before <= shown : f.start - f.before < shown));
    return fold ? shown + fold.before + fold.end - fold.start : shown;
  }

  /** `from` ~ `to` 에 걸친 접은 구간들 */
  within(from: number, to: number): { start: number; end: number }[] {
    return this.folds.filter(f => f.end >= from && f.start <= to);
  }

  /** `time` 이 접은 구간 안인가 — 끝 시각은 밖이다 */
  hides(time: number): boolean {
    const fold = this.lastWhere(f => f.start <= time);
    return fold !== undefined && time < fold.end;
  }

  /** 조건이 앞에서부터 참인 구간들의 마지막 — 구간이 차례로 서 있어 이분 탐색이 된다 */
  private lastWhere(test: (fold: { start: number; end: number; before: number }) => boolean) {
    let low = 0;
    let high = this.folds.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (test(this.folds[middle])) low = middle + 1;
      else high = middle;
    }
    return this.folds[low - 1];
  }
}
