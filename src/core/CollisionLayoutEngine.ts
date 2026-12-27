/**
 * CollisionLayoutEngine
 * Task 충돌 감지 및 자동 개행 레이아웃 엔진
 * Interval Partitioning (Greedy) 알고리즘 기반
 */

import type { Task, LayoutedTask, TimeRange } from '../types/index.js';
import { TimeScale } from './TimeScale.js';

/**
 * Context별 레이아웃 결과
 */
export interface ContextLayoutResult<T = unknown> {
  /** Dimension 값 */
  dimensionValue: string;
  /** 레이아웃된 Task 목록 */
  tasks: LayoutedTask<T>[];
  /** 사용된 행 수 */
  rowCount: number;
  /** 전체 높이 (픽셀) */
  height: number;
}

/**
 * 전체 레이아웃 결과
 */
export interface LayoutResult<T = unknown> {
  /** Context별 레이아웃 */
  contexts: ContextLayoutResult<T>[];
  /** 전체 높이 (픽셀) */
  totalHeight: number;
  /** 레이아웃 계산 시간 (ms) */
  layoutTime: number;
}

/**
 * 레이아웃 옵션
 */
export interface LayoutOptions {
  /** Task 높이 */
  taskHeight: number;
  /** Task 간 수직 간격 */
  taskGap: number;
  /** 최소 Task 너비 (너무 좁은 Task 방지) */
  minTaskWidth: number;
  /** Task 간 수평 간격 (충돌 감지용) */
  horizontalPadding: number;
  /** 행 묶음의 위 여백 — 첫 줄 막대 위 */
  rowPaddingTop: number;
  /** 행 묶음의 아래 여백 — 마지막 줄 막대 아래 */
  rowPaddingBottom: number;
}

const DEFAULT_LAYOUT_OPTIONS: LayoutOptions = {
  taskHeight: 32,
  taskGap: 4,
  minTaskWidth: 20,
  horizontalPadding: 2,
  rowPaddingTop: 0,
  rowPaddingBottom: 0,
};

/**
 * 차원 값(행 묶음 이름)의 글자 순서 — 숫자 구간은 수로(`팀2` < `팀10`), 대소문자 · 악센트는 같은 글자, 로캘은 호출자가
 * 정한 것(요소의 `locale` · `lang`)이며 브라우저 언어가 아니다 — 같은 화면의 행 순서가 사용자마다 다르지 않게 한다.
 * components 의 `compareText` 와 같은 규칙이지만 그 모듈을 import 하지 않는다: components 는 이 패키지의 선택적 peer 라
 * JS 를 싣지 않는다.
 * compare-ok: 이 패키지 자신의 로캘로 만든 collator — components 는 선택적 peer 라 JS import 가 불가능하다
 */
const collators = new Map<string, Intl.Collator>();
function textCollator(locale?: string): Intl.Collator {
  const tag = locale || 'en';
  let collator = collators.get(tag);
  if (!collator) {
    const options: Intl.CollatorOptions = { numeric: true, sensitivity: 'base' };
    try {
      collator = new Intl.Collator(tag, options); // compare-ok: 자기 로캘의 collator — components 는 선택적 peer 라 JS 를 import 할 수 없다
    } catch {
      collator = new Intl.Collator('en', options); // compare-ok: 같은 collator 의 영어 폴백
    }
    collators.set(tag, collator);
  }
  return collator;
}

/**
 * 활성 Dimension 에 값이 없는 작업을 모으는 묶음의 키. 화면 문구는 `labels.unassigned` 다.
 */
export const NO_DIMENSION_VALUE = '(none)';

/**
 * CollisionLayoutEngine 클래스
 * Task들의 시간 겹침을 감지하고 자동으로 행을 할당합니다.
 */
export class CollisionLayoutEngine {
  private options: LayoutOptions;

  constructor(options: Partial<LayoutOptions> = {}) {
    this.options = { ...DEFAULT_LAYOUT_OPTIONS, ...options };
  }

  /**
   * Task 목록을 레이아웃
   * @param zoomY Y축 줌 레벨 (기본 1.0)
   * @param locale 행 묶음(차원 값)의 글자 순서를 정하는 로캘 — 없으면 영어. 브라우저 언어가 아니다
   * @param order 앞에 설 행 묶음의 키 — 이 차례대로 서고, 없는 값은 글자 순서로 그 뒤에 선다
   * @param emptyRows `order` 의 값은 작업이 없어도 줄을 갖는다
   */
  layout<T = unknown>(
    tasks: Task<T>[],
    dimensionKey: string,
    timeScale: TimeScale,
    visibleRange?: TimeRange,
    zoomY: number = 1.0,
    locale?: string,
    order?: readonly string[],
    emptyRows: boolean = false,
  ): LayoutResult<T> {
    const startTime = performance.now();

    // 줌이 적용된 높이/간격
    const scaledTaskHeight = this.options.taskHeight * zoomY;
    const scaledTaskGap = this.options.taskGap * zoomY;
    const paddingTop = this.options.rowPaddingTop * zoomY;
    const paddingBottom = this.options.rowPaddingBottom * zoomY;

    // Dimension 값별로 그룹화
    const grouped = this.groupByDimension(tasks, dimensionKey, locale, order, emptyRows);

    // 각 그룹별로 레이아웃 계산
    const contexts: ContextLayoutResult<T>[] = [];
    let currentY = 0;

    for (const [dimensionValue, groupTasks] of grouped) {
      // 보이는 범위 필터링 (선택적 최적화)
      const filteredTasks = visibleRange
        ? groupTasks.filter(t =>
            t.start.getTime() < visibleRange.end.getTime() &&
            t.end.getTime() > visibleRange.start.getTime()
          )
        : groupTasks;

      // 행 할당
      const rowAssignments = this.assignRows(filteredTasks, timeScale);
      const rowCount = Math.max(1, ...Array.from(rowAssignments.values()).map(r => r + 1));

      // LayoutedTask 생성
      const layoutedTasks: LayoutedTask<T>[] = [];

      for (const task of filteredTasks) {
        const row = rowAssignments.get(task.id) ?? 0;
        const { start: x, width } = timeScale.rangeToPixels({
          start: task.start,
          end: task.end,
        });

        layoutedTasks.push({
          task,
          x,
          y: paddingTop + row * (scaledTaskHeight + scaledTaskGap),
          width: Math.max(this.options.minTaskWidth, width),
          height: scaledTaskHeight,
          row,
          baseline: this.baselinePixels(task, timeScale),
        });
      }

      const height = paddingTop + rowCount * (scaledTaskHeight + scaledTaskGap) - scaledTaskGap + paddingBottom;

      contexts.push({
        dimensionValue,
        tasks: layoutedTasks,
        rowCount,
        height: Math.max(scaledTaskHeight, height),
      });

      currentY += height + scaledTaskGap;
    }

    return {
      contexts,
      // 문맥 사이에만 간격이 있다 — 문맥이 없으면 0(간격 하나를 빼 음수가 되지 않게)
      totalHeight: contexts.length > 0 ? currentY - scaledTaskGap : 0,
      layoutTime: performance.now() - startTime,
    };
  }

  /**
   * 단일 Context 레이아웃 (최적화)
   */
  layoutContext<T = unknown>(
    tasks: Task<T>[],
    timeScale: TimeScale,
  ): ContextLayoutResult<T> {
    const rowAssignments = this.assignRows(tasks, timeScale);
    const rowCount = Math.max(1, ...Array.from(rowAssignments.values()).map(r => r + 1));

    const layoutedTasks: LayoutedTask<T>[] = [];

    for (const task of tasks) {
      const row = rowAssignments.get(task.id) ?? 0;
      const { start: x, width } = timeScale.rangeToPixels({
        start: task.start,
        end: task.end,
      });

      layoutedTasks.push({
        task,
        x,
        y: row * (this.options.taskHeight + this.options.taskGap),
        width: Math.max(this.options.minTaskWidth, width),
        height: this.options.taskHeight,
        row,
        baseline: this.baselinePixels(task, timeScale),
      });
    }

    const height = rowCount * (this.options.taskHeight + this.options.taskGap) - this.options.taskGap;

    return {
      dimensionValue: '',
      tasks: layoutedTasks,
      rowCount,
      height: Math.max(this.options.taskHeight, height),
    };
  }

  /**
   * Dimension 값별 그룹화
   */
  private groupByDimension<T>(
    tasks: Task<T>[],
    dimensionKey: string,
    locale?: string,
    order: readonly string[] = [],
    emptyRows: boolean = false,
  ): Map<string, Task<T>[]> {
    const collator = textCollator(locale);
    const place = new Map(order.map((key, index) => [key, index]));
    const grouped = new Map<string, Task<T>[]>(emptyRows ? order.map((key) => [key, []]) : []);

    for (const task of tasks) {
      const value = task.dimensions[dimensionKey];
      const values = value === undefined ? [NO_DIMENSION_VALUE]
        : Array.isArray(value) ? value : [value];

      for (const v of values) {
        if (!grouped.has(v)) {
          grouped.set(v, []);
        }
        grouped.get(v)!.push(task);
      }
    }

    // 정해 준 차례가 먼저, 그 밖의 값은 글자 순서로 뒤에 (_unassigned_ · 값 없음 묶음은 맨 뒤)
    return new Map([...grouped.entries()].sort((a, b) => {
      const aP = place.get(a[0]) ?? Infinity;
      const bP = place.get(b[0]) ?? Infinity;
      if (aP !== bP) return aP - bP;
      const isSpecial = (k: string) => !k || k.startsWith('_unassigned') || k === NO_DIMENSION_VALUE;
      const aS = isSpecial(a[0]) ? 1 : 0;
      const bS = isSpecial(b[0]) ? 1 : 0;
      if (aS !== bS) return aS - bS;
      return collator.compare(a[0] ?? '', b[0] ?? '');
    }));
  }

  /**
   * 행 할당 (Interval Partitioning - Greedy)
   * O(n log n) 시간복잡도
   */
  private assignRows<T>(
    tasks: Task<T>[],
    timeScale: TimeScale,
  ): Map<string, number> {
    const assignments = new Map<string, number>();

    if (tasks.length === 0) return assignments;

    // 막대 + 기준 구간의 합집합 — 기준 구간이 옆 줄 작업과 겹쳐 그려지지 않게 한다(기준이 없으면 막대 그대로)
    const extents = new Map<string, { startX: number; endX: number }>();
    for (const task of tasks) {
      const taskStartX = timeScale.dateToX(task.start);
      const naturalWidth = timeScale.dateToX(task.end) - taskStartX;
      // minTaskWidth를 고려한 실제 종료 X 계산 — 겹침 판정은 실제 task 범위 기준 (padding 없이)
      let startX = taskStartX;
      let endX = taskStartX + Math.max(this.options.minTaskWidth, naturalWidth);
      if (task.baseline) {
        startX = Math.min(startX, timeScale.dateToX(task.baseline.start));
        endX = Math.max(endX, timeScale.dateToX(task.baseline.end));
      }
      extents.set(task.id, { startX, endX });
    }

    // 시작 위치 기준 정렬
    const sorted = [...tasks].sort((a, b) => extents.get(a.id)!.startX - extents.get(b.id)!.startX);

    // 각 행의 종료 위치 추적
    const rowEndTimes: number[] = [];

    for (const task of sorted) {
      const { startX, endX } = extents.get(task.id)!;

      // 사용 가능한 행 찾기 (비어 있는 가장 위 행 — 시작 순으로 놓으므로 행 수는 가장 깊은 겹침과 같다)
      let assignedRow = -1;

      for (let row = 0; row < rowEndTimes.length; row++) {
        if (rowEndTimes[row] <= startX) {
          assignedRow = row;
          break;
        }
      }

      // 사용 가능한 행이 없으면 새 행 추가
      if (assignedRow === -1) {
        assignedRow = rowEndTimes.length;
        rowEndTimes.push(0);
      }

      // 행 할당 및 종료 위치 업데이트
      assignments.set(task.id, assignedRow);
      rowEndTimes[assignedRow] = endX;
    }

    return assignments;
  }

  /** 기준 구간의 픽셀 범위 — 없으면 `undefined` */
  private baselinePixels<T>(task: Task<T>, timeScale: TimeScale): { x: number; width: number } | undefined {
    if (!task.baseline) return undefined;
    const { start, width } = timeScale.rangeToPixels(task.baseline);
    return { x: start, width };
  }

  /**
   * 충돌 검사 (두 Task가 겹치는지)
   */
  checkCollision<T>(
    taskA: Task<T>,
    taskB: Task<T>,
    timeScale: TimeScale,
  ): boolean {
    const padding = this.options.horizontalPadding;

    const aStart = timeScale.dateToX(taskA.start) - padding;
    const aEnd = timeScale.dateToX(taskA.end) + padding;
    const bStart = timeScale.dateToX(taskB.start) - padding;
    const bEnd = timeScale.dateToX(taskB.end) + padding;

    return aStart < bEnd && aEnd > bStart;
  }

  /**
   * 특정 위치에서 충돌하는 Task 찾기
   */
  findCollisionsAt<T>(
    tasks: LayoutedTask<T>[],
    x: number,
    y: number,
    row: number,
  ): LayoutedTask<T>[] {
    return tasks.filter(t =>
      t.row === row &&
      x >= t.x &&
      x <= t.x + t.width &&
      y >= t.y &&
      y <= t.y + t.height
    );
  }

  /**
   * 옵션 업데이트
   */
  setOptions(options: Partial<LayoutOptions>): void {
    this.options = { ...this.options, ...options };
  }

  /**
   * 현재 옵션 가져오기
   */
  getOptions(): Readonly<LayoutOptions> {
    return { ...this.options };
  }
}
