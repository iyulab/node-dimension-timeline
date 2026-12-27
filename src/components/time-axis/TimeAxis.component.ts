/**
 * TimeAxis 컴포넌트
 * 시간축 헤더 렌더링
 */

import { html, PropertyValues, nothing, LitElement, CSSResultGroup } from 'lit';
import { property, state } from 'lit/decorators.js';

import { styles } from './TimeAxis.styles.js';
import type { TimeScaleUnit, TimeRange, TimelineLabels } from '../../types/index.js';
import { floorToUnit, addUnit, today } from '../../utilities/DateUtils.js';
import { defaultAxisLabel } from '../../utilities/Labels.js';

/**
 * 시간 라벨 정보
 */
interface TimeLabel {
  date: Date;
  x: number;
  width: number;
  text: string;
  major: boolean;
}

/**
 * 시간축 — 스케일 단위(`scale`)에 맞춘 주 · 보조 눈금 문구를 그리고, 오늘(`highlight-today`)과 현재 시각(`show-now`)을 표시한다.
 *
 * @customElement d-time-axis
 */
export class TimeAxis extends LitElement {
  static styles: CSSResultGroup = styles;

  static define(name: string) {
    if (!customElements.get(name)) {
      customElements.define(name, this);
    }
  }

  // =========================================================================
  // Properties
  // =========================================================================

  /** 현재 스케일 단위 */
  /** 눈금 문구 — 부모가 `labels.axisLabel` 을 넘긴다 */
  @property({ attribute: false })
  axisLabel: TimelineLabels['axisLabel'] = defaultAxisLabel;

  @property({ type: String })
  scale: TimeScaleUnit = 'day';

  /** 보이는 시간 범위 */
  @property({ attribute: false })
  visibleRange: TimeRange | null = null;

  /** 단위당 픽셀 수 */
  @property({ type: Number, attribute: 'pixels-per-unit' })
  pixelsPerUnit: number = 120;

  /** 시각의 가로 자리 — 부모가 척도를 넘긴다(접은 구간을 안다). 없으면 `visibleRange` 와 `pixelsPerUnit` 로 센다 */
  @property({ attribute: false })
  datePosition: ((date: Date) => number) | null = null;

  /** 스크롤 X 오프셋 */
  @property({ type: Number, attribute: 'scroll-x' })
  scrollX: number = 0;

  /** 현재 시간 표시 */
  @property({ type: Boolean, attribute: 'show-now' })
  showNow: boolean = true;

  /** 오늘 하이라이트 */
  @property({ type: Boolean, attribute: 'highlight-today' })
  highlightToday: boolean = true;

  /** 현재 시간 X 좌표 (외부에서 전달) */
  @property({ type: Number, attribute: 'now-x' })
  nowX: number | null = null;

  // =========================================================================
  // State
  // =========================================================================

  @state() private primaryLabels: TimeLabel[] = [];
  @state() private secondaryLabels: TimeLabel[] = [];
  @state() private todayRange: { x: number; width: number } | null = null;

  // =========================================================================
  // Lifecycle
  // =========================================================================

  /**
   * 눈금은 속성에서만 정해지는 값이라 그리기 **전에** 계산한다 — `updated()` 에서 계산하면 낡은 눈금을 한 번 그리고 곧바로 다시
   * 그린다(스크롤할 때마다 프레임당 두 번 · 한 프레임 늦은 눈금 · Lit 개발 모드 «갱신 뒤 갱신» 경고).
   */
  protected willUpdate(changedProperties: PropertyValues): void {
    super.willUpdate(changedProperties);

    const updateTriggers = ['scale', 'visibleRange', 'pixelsPerUnit', 'scrollX', 'nowX', 'highlightToday', 'axisLabel'];
    if (updateTriggers.some(key => changedProperties.has(key))) {
      this.updateLabels();
    }
  }

  // =========================================================================
  // Render
  // =========================================================================

  render() {
    return html`
      <div class="time-axis-container">
        <!-- 상단 (Primary) 라벨 -->
        <div class="primary-labels">
          ${this.primaryLabels.map(label => {
            // 보이는 범위로 양쪽을 자른다 — 칸이 화면보다 넓어도(`hour` 로 하루를 볼 때) 글자가 보이는 쪽에 선다.
            // 아직 잰 폭이 없으면(첫 그리기) 오른쪽은 자르지 않는다.
            const clampedLeft = Math.max(0, label.x);
            const clampedRight = this.clientWidth > 0 ? Math.min(label.x + label.width, this.clientWidth) : label.x + label.width;
            const clampedWidth = Math.max(0, clampedRight - clampedLeft);
            return html`
              <div
                class="time-label primary"
                .style=${`left: ${clampedLeft}px; width: ${clampedWidth}px`}
              >
                ${label.text}
              </div>
            `;
          })}
        </div>

        <!-- 하단 (Secondary) 라벨 -->
        <div class="secondary-labels">
          ${this.secondaryLabels.map(label => html`
            <div
              class="time-label ${label.major ? 'major' : 'minor'}"
              .style=${`left: ${label.x}px; width: ${label.width}px`}
            >
              ${label.text}
            </div>
          `)}

          <!-- 오늘 하이라이트 -->
          ${this.highlightToday && this.todayRange ? html`
            <div
              class="today-highlight"
              .style=${`left: ${this.todayRange.x}px; width: ${this.todayRange.width}px`}
            ></div>
          ` : nothing}
        </div>

        <!-- 현재 시간 표시 -->
        ${this.showNow && this.nowX !== null ? html`
          <div class="now-indicator" .style=${`left: ${this.nowX}px`}></div>
        ` : nothing}
      </div>
    `;
  }

  // =========================================================================
  // Private
  // =========================================================================

  private updateLabels(): void {
    if (!this.visibleRange) {
      this.primaryLabels = [];
      this.secondaryLabels = [];
      this.todayRange = null;
      return;
    }

    const { primaryUnit, secondaryUnit } = this.getUnitsForScale(this.scale);

    // Primary 라벨 생성
    this.primaryLabels = this.generateLabels(primaryUnit, true);

    // Secondary 라벨 생성
    this.secondaryLabels = this.generateLabels(secondaryUnit, false);

    // nowX는 외부에서 전달받으므로 여기서 계산하지 않음

    // 오늘 범위
    if (this.highlightToday && (this.scale === 'day' || this.scale === 'week')) {
      const todayStart = today();
      const todayEnd = addUnit(todayStart, 'day', 1);
      const x = this.dateToX(todayStart);
      const width = this.dateToX(todayEnd) - x;
      this.todayRange = { x, width };
    } else {
      this.todayRange = null;
    }
  }

  private generateLabels(unit: TimeScaleUnit, primary: boolean): TimeLabel[] {
    if (!this.visibleRange) return [];

    const labels: TimeLabel[] = [];
    let current = floorToUnit(this.visibleRange.start, unit);

    while (current.getTime() <= this.visibleRange.end.getTime()) {
      const next = addUnit(current, unit, 1);
      const x = this.dateToX(current);
      const width = this.dateToX(next) - x;

      // 통째로 접힌 칸은 자리가 없다
      if (width >= 1 && x + width > 0 && x < this.clientWidth + 100) {
        labels.push({
          date: current,
          x,
          width,
          text: this.axisLabel(current, unit, primary),
          major: primary,
        });
      }

      current = next;
    }

    return labels;
  }

  private getUnitsForScale(scale: TimeScaleUnit): {
    primaryUnit: TimeScaleUnit;
    secondaryUnit: TimeScaleUnit;
  } {
    switch (scale) {
      case '10min':
        return { primaryUnit: 'hour', secondaryUnit: '10min' };
      case '30min':
        return { primaryUnit: 'hour', secondaryUnit: '30min' };
      case 'hour':
        return { primaryUnit: 'day', secondaryUnit: 'hour' };
      case '6hour':
        return { primaryUnit: 'day', secondaryUnit: '6hour' };
      case '12hour':
        return { primaryUnit: 'day', secondaryUnit: '12hour' };
      case 'day':
        return { primaryUnit: 'week', secondaryUnit: 'day' };
      case 'week':
        return { primaryUnit: 'month', secondaryUnit: 'week' };
      case 'month':
        return { primaryUnit: 'month', secondaryUnit: 'week' };
      default:
        return { primaryUnit: 'week', secondaryUnit: 'day' };
    }
  }

  private dateToX(date: Date): number {
    if (this.datePosition) return this.datePosition(date);
    if (!this.visibleRange) return 0;

    const msPerUnit = this.getMsPerUnit(this.scale);
    const originMs = this.visibleRange.start.getTime();
    const dateMs = date.getTime();

    // visibleRange.start가 이미 scroll 위치를 반영하므로 scrollX 차감 불필요
    return ((dateMs - originMs) / msPerUnit) * this.pixelsPerUnit;
  }

  private getMsPerUnit(unit: TimeScaleUnit): number {
    switch (unit) {
      case '10min': return 10 * 60 * 1000;
      case '30min': return 30 * 60 * 1000;
      case 'hour': return 60 * 60 * 1000;
      case '6hour': return 6 * 60 * 60 * 1000;
      case '12hour': return 12 * 60 * 60 * 1000;
      case 'day': return 24 * 60 * 60 * 1000;
      case 'week': return 7 * 24 * 60 * 60 * 1000;
      case 'month': return 30 * 24 * 60 * 60 * 1000;
    }
  }
}
