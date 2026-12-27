/**
 * 시간 스케일 관리
 * 시간-픽셀 변환 및 스케일 전환 담당
 */

import type { TimeRange, TimeScaleUnit, TimeScaleConfig } from '../types/index.js';
import { FoldedTime } from './FoldedTime.js';
import { unitToMs, floorToUnit, addUnit } from '../utilities/DateUtils.js';

/**
 * 스케일별 기본 설정
 */
const SCALE_DEFAULTS: Record<TimeScaleUnit, Omit<TimeScaleConfig, 'unit'>> = {
  '10min': { pixelsPerUnit: 60, minPixelsPerUnit: 20, maxPixelsPerUnit: 200 },
  '30min': { pixelsPerUnit: 50, minPixelsPerUnit: 20, maxPixelsPerUnit: 180 },
  'hour': { pixelsPerUnit: 80, minPixelsPerUnit: 30, maxPixelsPerUnit: 300 },
  '6hour': { pixelsPerUnit: 60, minPixelsPerUnit: 25, maxPixelsPerUnit: 200 },
  '12hour': { pixelsPerUnit: 80, minPixelsPerUnit: 30, maxPixelsPerUnit: 250 },
  'day': { pixelsPerUnit: 120, minPixelsPerUnit: 40, maxPixelsPerUnit: 400 },
  'week': { pixelsPerUnit: 200, minPixelsPerUnit: 80, maxPixelsPerUnit: 600 },
  'month': { pixelsPerUnit: 300, minPixelsPerUnit: 100, maxPixelsPerUnit: 800 },
};

/**
 * 스케일 순서 (줌 인/아웃 시 전환용)
 * 10분 → 30분 → 1시간 → 6시간 → 12시간 → 일 → 주 → 월
 */
const SCALE_ORDER: TimeScaleUnit[] = ['10min', '30min', 'hour', '6hour', '12hour', 'day', 'week', 'month'];

/**
 * TimeScale 클래스
 * 시간과 픽셀 좌표 간의 변환을 담당합니다.
 */
export class TimeScale {
  private _config: TimeScaleConfig;
  private _origin: Date; // 기준 시간 (x=0)
  private _folded: FoldedTime = new FoldedTime();

  constructor(
    unit: TimeScaleUnit = 'day',
    origin?: Date,
    pixelsPerUnit?: number,
  ) {
    const defaults = SCALE_DEFAULTS[unit];
    this._config = {
      unit,
      pixelsPerUnit: pixelsPerUnit ?? defaults.pixelsPerUnit,
      minPixelsPerUnit: defaults.minPixelsPerUnit,
      maxPixelsPerUnit: defaults.maxPixelsPerUnit,
    };
    this._origin = origin ?? floorToUnit(new Date(), unit);
  }

  // =========================================================================
  // Getters
  // =========================================================================

  /** 현재 스케일 단위 */
  get unit(): TimeScaleUnit {
    return this._config.unit;
  }

  /** 단위당 픽셀 수 */
  get pixelsPerUnit(): number {
    return this._config.pixelsPerUnit;
  }

  /** 기준 시간 */
  get origin(): Date {
    return new Date(this._origin);
  }

  /** 현재 스케일 설정 */
  get config(): Readonly<TimeScaleConfig> {
    return { ...this._config };
  }

  /** 접은 구간 — 축에서 자리를 갖지 않는다 */
  get folded(): FoldedTime {
    return this._folded;
  }

  /** 축에서 접을 구간들(밤 · 휴일) — 겹치거나 차례가 섞여도 된다. 빈 배열이면 모두 편다 */
  setFoldedTimes(ranges: readonly TimeRange[]): void {
    this._folded = new FoldedTime(ranges);
  }

  // =========================================================================
  // 시간 → 픽셀 변환
  // =========================================================================

  /**
   * 날짜를 X 좌표(픽셀)로 변환
   */
  dateToX(date: Date): number {
    const ms = this._folded.toShown(date.getTime()) - this._folded.toShown(this._origin.getTime());
    const unitMs = unitToMs(this._config.unit);
    return (ms / unitMs) * this._config.pixelsPerUnit;
  }

  /**
   * 시간 범위를 픽셀 범위로 변환
   */
  rangeToPixels(range: TimeRange): { start: number; end: number; width: number } {
    const start = this.dateToX(range.start);
    const end = this.dateToX(range.end);
    return { start, end, width: end - start };
  }

  // =========================================================================
  // 픽셀 → 시간 변환
  // =========================================================================

  /**
   * X 좌표(픽셀)를 날짜로 변환
   * @param edge 접은 구간의 이음매가 뜻하는 것 — 시작을 물으면 구간이 끝난 시각(아침), 끝을 물으면 시작된 시각(저녁)
   */
  xToDate(x: number, edge: 'start' | 'end' = 'start'): Date {
    const unitMs = unitToMs(this._config.unit);
    const ms = (x / this._config.pixelsPerUnit) * unitMs;
    return new Date(this._folded.toTime(this._folded.toShown(this._origin.getTime()) + ms, edge));
  }

  /**
   * 픽셀 범위를 시간 범위로 변환
   */
  pixelsToRange(startX: number, endX: number): TimeRange {
    return {
      start: this.xToDate(startX),
      end: this.xToDate(endX),
    };
  }

  // =========================================================================
  // 스케일 조작
  // =========================================================================

  /**
   * 줌 레벨 설정 (1.0 = 기본)
   */
  setZoom(zoom: number, focusX?: number): void {
    const defaults = SCALE_DEFAULTS[this._config.unit];
    const newPixelsPerUnit = defaults.pixelsPerUnit * zoom;

    // 범위 제한
    const clamped = Math.max(
      this._config.minPixelsPerUnit,
      Math.min(this._config.maxPixelsPerUnit, newPixelsPerUnit),
    );

    // 포커스 지점 유지
    if (focusX !== undefined) {
      const focusDate = this.xToDate(focusX);
      this._config.pixelsPerUnit = clamped;
      const newFocusX = this.dateToX(focusDate);
      this._origin = this.xToDate(newFocusX - focusX);
    } else {
      this._config.pixelsPerUnit = clamped;
    }
  }

  /**
   * 현재 줌 레벨 가져오기
   */
  getZoom(): number {
    const defaults = SCALE_DEFAULTS[this._config.unit];
    return this._config.pixelsPerUnit / defaults.pixelsPerUnit;
  }

  /**
   * 스케일 단위 변경
   */
  setUnit(unit: TimeScaleUnit, preserveView: boolean = true): void {
    if (unit === this._config.unit) return;

    // 현재 보이는 중앙 시간 저장
    const centerDate = preserveView ? this._origin : undefined;

    const defaults = SCALE_DEFAULTS[unit];
    this._config = {
      unit,
      pixelsPerUnit: defaults.pixelsPerUnit,
      minPixelsPerUnit: defaults.minPixelsPerUnit,
      maxPixelsPerUnit: defaults.maxPixelsPerUnit,
    };

    // 기준점 재설정
    this._origin = centerDate
      ? floorToUnit(centerDate, unit)
      : floorToUnit(new Date(), unit);
  }

  /**
   * 줌 인 (더 세밀한 스케일로)
   */
  zoomIn(focusX?: number): boolean {
    const currentIndex = SCALE_ORDER.indexOf(this._config.unit);

    // 먼저 현재 스케일 내에서 줌
    const newZoom = this.getZoom() * 1.2;
    const maxZoom = this._config.maxPixelsPerUnit / SCALE_DEFAULTS[this._config.unit].pixelsPerUnit;

    if (newZoom <= maxZoom) {
      this.setZoom(newZoom, focusX);
      return true;
    }

    // 최대 줌에 도달했고 더 세밀한 스케일이 있으면 전환
    if (currentIndex > 0) {
      const centerDate = focusX !== undefined ? this.xToDate(focusX) : this._origin;
      this.setUnit(SCALE_ORDER[currentIndex - 1]);
      this._origin = floorToUnit(centerDate, this._config.unit);
      return true;
    }

    return false;
  }

  /**
   * 줌 아웃 (더 넓은 스케일로)
   */
  zoomOut(focusX?: number): boolean {
    const currentIndex = SCALE_ORDER.indexOf(this._config.unit);

    // 먼저 현재 스케일 내에서 줌
    const newZoom = this.getZoom() / 1.2;
    const minZoom = this._config.minPixelsPerUnit / SCALE_DEFAULTS[this._config.unit].pixelsPerUnit;

    if (newZoom >= minZoom) {
      this.setZoom(newZoom, focusX);
      return true;
    }

    // 최소 줌에 도달했고 더 넓은 스케일이 있으면 전환
    if (currentIndex < SCALE_ORDER.length - 1) {
      const centerDate = focusX !== undefined ? this.xToDate(focusX) : this._origin;
      this.setUnit(SCALE_ORDER[currentIndex + 1]);
      this._origin = floorToUnit(centerDate, this._config.unit);
      return true;
    }

    return false;
  }

  // =========================================================================
  // 팬 (스크롤)
  // =========================================================================

  /**
   * 기준점 이동 (팬)
   */
  pan(deltaX: number): void {
    this._origin = this.xToDate(-deltaX);
  }

  /**
   * 특정 날짜로 스크롤
   */
  scrollToDate(date: Date, offsetX: number = 0): void {
    this._origin = date;
    this._origin = this.xToDate(-offsetX);
  }

  // =========================================================================
  // 유틸리티
  // =========================================================================

  /**
   * 주어진 너비에 들어가는 시간 범위 계산
   */
  getVisibleRange(width: number, startX: number = 0): TimeRange {
    return {
      start: this.xToDate(startX),
      end: this.xToDate(startX + width),
    };
  }

  /**
   * 보이는 영역 내의 그리드 라인 위치 생성
   */
  generateGridLines(
    range: TimeRange,
    includeMinor: boolean = true,
  ): Array<{ x: number; date: Date; major: boolean }> {
    const lines: Array<{ x: number; date: Date; major: boolean }> = [];
    const start = floorToUnit(range.start, this._config.unit);

    // 주요 그리드 라인
    let current = start;
    while (current.getTime() <= range.end.getTime()) {
      lines.push({
        x: this.dateToX(current),
        date: new Date(current),
        major: true,
      });
      current = addUnit(current, this._config.unit, 1);
    }

    // 보조 그리드 라인 (더 세밀한 단위)
    if (includeMinor) {
      const minorUnit = this.getMinorUnit();
      if (minorUnit) {
        current = floorToUnit(range.start, minorUnit);
        while (current.getTime() <= range.end.getTime()) {
          // 주요 라인과 겹치지 않는 경우만 추가
          const isOnMajor = lines.some(l => l.date.getTime() === current.getTime());
          if (!isOnMajor) {
            lines.push({
              x: this.dateToX(current),
              date: new Date(current),
              major: false,
            });
          }
          current = addUnit(current, minorUnit, 1);
        }
      }
    }

    lines.sort((a, b) => a.x - b.x);
    if (this._folded.empty) return lines;

    // 접은 구간 안의 선은 이음매로 모인다 — 이음매에는 굵은 선 하나만 둔다(시간이 건너뛴 자리임을 보이게).
    const shown = lines.filter(line => !this._folded.hides(line.date.getTime()));
    const seams = this._folded.within(range.start.getTime(), range.end.getTime())
      .map(({ end }) => ({ x: this.dateToX(new Date(end)), date: new Date(end), major: true }));
    const atSeam = new Set(seams.map(seam => seam.date.getTime()));
    return [...shown.filter(line => !atSeam.has(line.date.getTime())), ...seams].sort((a, b) => a.x - b.x);
  }

  /**
   * 보조 그리드 단위 가져오기
   */
  private getMinorUnit(): TimeScaleUnit | null {
    const currentIndex = SCALE_ORDER.indexOf(this._config.unit);
    return currentIndex > 0 ? SCALE_ORDER[currentIndex - 1] : null;
  }

  /**
   * 복제
   */
  clone(): TimeScale {
    const clone = new TimeScale(this._config.unit, this._origin, this._config.pixelsPerUnit);
    clone._folded = this._folded;
    return clone;
  }

  /**
   * 현재 줌 레벨에 맞는 스냅 단위 가져오기
   * 줌이 축소될수록 더 큰 단위로 스냅
   */
  getSnapUnit(): TimeScaleUnit {
    const zoom = this.getZoom();
    const unit = this._config.unit;
    const idx = SCALE_ORDER.indexOf(unit);

    if (zoom >= 1.0) {
      // 줌 인/기본: 한 단계 세밀한 단위 (최소 10min)
      return idx > 0 ? SCALE_ORDER[idx - 1] : unit;
    } else if (zoom >= 0.7) {
      return unit;
    } else {
      return idx < SCALE_ORDER.length - 1 ? SCALE_ORDER[idx + 1] : unit;
    }
  }

  /**
   * 스냅 간격을 밀리초로 가져오기
   * 최소 10분 간격 보장
   */
  getSnapIntervalMs(): number {
    const snapUnit = this.getSnapUnit();
    const ms = unitToMs(snapUnit);

    // 최소 10분 간격 보장
    const minInterval = 10 * 60 * 1000; // 10분
    return Math.max(ms, minInterval);
  }
}
