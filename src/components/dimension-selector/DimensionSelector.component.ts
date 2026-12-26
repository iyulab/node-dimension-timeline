/**
 * DimensionSelector 컴포넌트
 * Dimension 선택 및 값 목록 표시
 */

import { html, PropertyValues, nothing, LitElement, CSSResultGroup } from 'lit';
import { property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';

import { styles } from './DimensionSelector.styles.js';
import type { Dimension, DimensionValue, TimelineLabels } from '../../types/index.js';
import { DEFAULT_TIMELINE_LABELS } from '../../utilities/Labels.js';

/**
 * Dimension 값과 카운트
 */
export interface DimensionValueWithCount extends DimensionValue {
  count: number;
}

/**
 * 차원 값의 목록 — 활성 차원(`active-dimension`)의 값을 보여 주고, 검색(`show-search`) · 차원 드롭다운(`show-dimension-dropdown`) ·
 * 값 필터(`filterable`)로 고른다. 차원이 바뀌거나(`dimension-change`) 값을 거르거나 누르면(`dimension-filter` · `dimension-value-click`) 알린다.
 *
 * @csspart row - 한 줄
 * @csspart row-label - 줄 이름
 * @csspart row-count - 줄의 작업 수
 *
 * @customElement d-dimension-selector
 */
export class DimensionSelector extends LitElement {
  static styles: CSSResultGroup = styles;

  static define(name: string) {
    if (!customElements.get(name)) {
      customElements.define(name, this);
    }
  }

  protected emit(name: string, value?: unknown, options?: CustomEventInit): boolean {
    const event = new CustomEvent(name, {
      bubbles: true,
      // 부품의 이벤트는 호스트까지만 간다 — 섀도 경계를 넘으면 호스트가 같은 이름으로 다시 내는 것과 겹쳐 소비자가 두 번 받는다.
      // 소비자에게 닿아야 하는 것은 호출자가 `{ composed: true }` 로 명시한다.
      composed: false,
      cancelable: options?.cancelable ?? false,
      detail: value,
      ...options,
    });
    return this.dispatchEvent(event);
  }

  // =========================================================================
  // Properties
  // =========================================================================

  /** 사용 가능한 Dimension 목록 */
  @property({ attribute: false })
  dimensions: Dimension[] = [];

  /** 현재 선택된 Dimension 키 */
  @property({ type: String, attribute: 'active-dimension' })
  activeDimension: string = '';

  /** 현재 Dimension의 값 목록 (카운트 포함) */
  @property({ attribute: false })
  dimensionValues: DimensionValueWithCount[] = [];

  /** 검색 표시 */
  @property({ type: Boolean, attribute: 'show-search' })
  showSearch: boolean = true;

  /** Dimension 선택 드롭다운 표시 */
  @property({ type: Boolean, attribute: 'show-dimension-dropdown' })
  showDimensionDropdown: boolean = true;

  /** 값 클릭 시 필터링 */
  @property({ type: Boolean, attribute: 'filterable' })
  filterable: boolean = false;

  /** Context 위치 정보 (차트 영역과 동기화) */
  @property({ attribute: false })
  contextPositions: Map<string, { y: number; height: number }> = new Map();

  /** Y 스크롤 오프셋 (차트 영역과 동기화) */
  @property({ type: Number, attribute: 'scroll-y' })
  scrollY: number = 0;

  /** 보이는 높이(px) — 있으면 그 안의 줄만 그린다. 0 이면 전부 */
  @property({ type: Number, attribute: 'viewport-height' })
  viewportHeight: number = 0;

  /** 줄 이름을 그리는 함수 — 없으면 `label` 을 그린다 */
  @property({ attribute: false })
  renderRowLabel: ((row: DimensionValueWithCount) => unknown) | null = null;

  /** 동기화 모드 (헤더/검색 숨김) */
  @property({ type: Boolean, attribute: 'sync-mode' })
  syncMode: boolean = false;

  /** Context 색상 정보 (row 배경색) */
  @property({ attribute: false })
  contextColors: Map<string, string> = new Map();

  /** Y축 줌 레벨 (row 높이 조정) */
  @property({ type: Number, attribute: 'zoom-y' })
  zoomY: number = 1.0;

  /** 내장 문구 — 부모가 병합한 값을 넘긴다 */
  @property({ attribute: false })
  labels: TimelineLabels = DEFAULT_TIMELINE_LABELS;

  /** 선택된 Dimension 값 (row 강조용) */
  @property({ type: String, attribute: 'selected-dimension-value' })
  selectedDimensionValue: string | null = null;

  // =========================================================================
  // State
  // =========================================================================

  @state() private dropdownOpen: boolean = false;
  @state() private searchQuery: string = '';
  @state() private selectedValues: Set<string> = new Set();

  // =========================================================================
  // Lifecycle
  // =========================================================================

  protected updated(changedProperties: PropertyValues): void {
    super.updated(changedProperties);

    if (changedProperties.has('dropdownOpen')) {
      this.toggleAttribute('open', this.dropdownOpen);
    }

    // 외부 클릭으로 드롭다운 닫기
    if (changedProperties.has('dropdownOpen') && this.dropdownOpen) {
      const handler = (e: MouseEvent) => {
        if (!this.contains(e.target as Node)) {
          this.dropdownOpen = false;
          document.removeEventListener('click', handler);
        }
      };
      setTimeout(() => document.addEventListener('click', handler), 0);
    }
  }

  // =========================================================================
  // Render
  // =========================================================================

  render() {
    const activeDim = this.dimensions.find(d => d.key === this.activeDimension);
    const filteredValues = this.getFilteredValues();
    const hasContextPositions = this.contextPositions.size > 0;

    // 총 컨텐츠 높이 계산 (contextPositions가 있을 때)
    let totalHeight = 0;
    if (hasContextPositions) {
      for (const [, pos] of this.contextPositions) {
        const bottom = pos.y + pos.height;
        if (bottom > totalHeight) totalHeight = bottom;
      }
    }

    // 컨테이너 스타일
    const containerStyle = hasContextPositions
      ? `position: relative; height: ${totalHeight}px; overflow: hidden;`
      : '';

    return html`
      ${!this.syncMode ? html`
        <div class="selector-header">
          <span class="selector-title">${this.labels.dimension}</span>
          ${this.showDimensionDropdown ? this.renderDropdown(activeDim) : nothing}
        </div>

        ${this.showSearch ? html`
          <div class="search-box">
            <input
              type="text"
              class="search-input"
              aria-label=${this.labels.search}
              placeholder=${this.labels.searchPlaceholder}
              .value=${this.searchQuery}
              @input=${this.handleSearchInput}
            />
          </div>
        ` : nothing}
      ` : nothing}

      <div class="dimension-values" .style=${containerStyle}>
        ${filteredValues.length > 0 ? repeat(this.visibleRows(filteredValues), ({ value }) => value.key, ({ value, index }) => {
          const position = this.contextPositions.get(value.key);
          // 스크롤에 따라 뷰포트 내에 있는지 확인
          const itemY = position ? position.y - this.scrollY : 0;

          // 배경색 결정: dimension 색상 또는 짝수행 색상
          const bgColor = this.contextColors.get(value.key);
          const rowBg = bgColor
            ? this.applyAlpha(bgColor, 0.15)
            : (index % 2 === 1 ? 'rgba(0, 0, 0, 0.03)' : 'transparent');

          // 기본 높이에 zoomY 적용
          const baseHeight = 32 * this.zoomY;
          const isSelected = this.selectedDimensionValue === value.key;
          const itemStyle = hasContextPositions && position
            ? `position: absolute; top: ${itemY}px; left: 0; right: 0; height: ${position.height}px; background-color: ${rowBg};`
            : `min-height: ${baseHeight}px; background-color: ${rowBg};`;

          return html`
            <div
              part="row"
              class="dimension-value-item ${hasContextPositions ? 'synced' : ''} ${isSelected ? 'selected' : ''}"
              .style=${itemStyle}
              @click=${() => this.handleValueClick(value)}
            >
              ${value.color ? html`
                <div class="color-dot" .style=${`background-color: ${value.color}`}></div>
              ` : nothing}
              <span class="value-label" part="row-label">${this.renderRowLabel ? this.renderRowLabel(value) : value.label}</span>
              <span class="value-count" part="row-count">${value.count}</span>
              ${isSelected ? html`<div class="selection-indicator"></div>` : nothing}
            </div>
          `;
        }) : html`
          <div class="empty-state">
            ${this.searchQuery ? this.labels.noResults : this.labels.empty}
          </div>
        `}
      </div>
    `;
  }

  private renderDropdown(activeDim: Dimension | undefined) {
    return html`
      <div class="selector-dropdown">
        <button class="dropdown-trigger" @click=${this.toggleDropdown}>
          <span>${activeDim?.label ?? this.labels.select}</span>
          <svg class="icon" viewBox="0 0 12 12" fill="currentColor">
            <path d="M2 4l4 4 4-4H2z"/>
          </svg>
        </button>

        <div class="dropdown-menu">
          ${this.dimensions.map(dim => html`
            <div
              class="dropdown-item"
              ?data-selected=${dim.key === this.activeDimension}
              @click=${() => this.handleDimensionSelect(dim.key)}
            >
              ${dim.icon ? html`
                <span class="item-icon">${dim.icon}</span>
              ` : nothing}
              <span class="item-label">${dim.label}</span>
              <svg class="check-icon" viewBox="0 0 14 14" fill="currentColor">
                <path d="M11.5 4L5.5 10 2.5 7"/>
              </svg>
            </div>
          `)}
        </div>
      </div>
    `;
  }

  // =========================================================================
  // Event Handlers
  // =========================================================================

  private toggleDropdown(e: Event): void {
    e.stopPropagation();
    this.dropdownOpen = !this.dropdownOpen;
  }

  private handleDimensionSelect(key: string): void {
    this.dropdownOpen = false;

    if (key !== this.activeDimension) {
      this.activeDimension = key;
      this.searchQuery = '';
      this.selectedValues.clear();

      this.emit('dimension-change', {
        dimension: key,
      });
    }
  }

  private handleSearchInput(e: Event): void {
    const input = e.target as HTMLInputElement;
    this.searchQuery = input.value;
  }

  private handleValueClick(value: DimensionValueWithCount): void {
    if (this.filterable) {
      if (this.selectedValues.has(value.key)) {
        this.selectedValues.delete(value.key);
      } else {
        this.selectedValues.add(value.key);
      }
      this.requestUpdate();

      this.emit('dimension-filter', {
        dimension: this.activeDimension,
        selectedValues: Array.from(this.selectedValues),
      });
    }

    this.emit('dimension-value-click', {
      dimension: this.activeDimension,
      value: value.key,
      label: value.label,
    });
  }

  // =========================================================================
  // Private
  // =========================================================================

  private getFilteredValues(): DimensionValueWithCount[] {
    if (!this.searchQuery) {
      return this.dimensionValues;
    }

    const query = this.searchQuery.toLowerCase();
    return this.dimensionValues.filter(v =>
      v.label.toLowerCase().includes(query) ||
      v.key.toLowerCase().includes(query)
    );
  }

  /**
   * 그릴 줄 — 캔버스와 함께 스크롤하는 목록은 보이는 줄만 그린다(줄이 수백이면 스크롤마다 전부를 다시 놓는 값이 크다).
   * `index` 는 전체에서의 차례다 — 짝수 줄의 바탕이 스크롤해도 바뀌지 않는다.
   */
  private visibleRows(values: DimensionValueWithCount[]): { value: DimensionValueWithCount; index: number }[] {
    const rows = values.map((value, index) => ({ value, index }));
    if (this.contextPositions.size === 0 || this.viewportHeight <= 0) return rows;
    return rows.filter(({ value }) => {
      const position = this.contextPositions.get(value.key);
      if (!position) return true;
      const top = position.y - this.scrollY;
      return top + position.height > 0 && top < this.viewportHeight;
    });
  }

  /**
   * 색상에 alpha 적용
   */
  private applyAlpha(color: string, alpha: number): string {
    if (color.startsWith('rgba')) {
      return color;
    }
    if (color.startsWith('rgb(')) {
      return color.replace('rgb(', 'rgba(').replace(')', `, ${alpha})`);
    }
    if (color.startsWith('hsl(')) {
      return color.replace('hsl(', 'hsla(').replace(')', `, ${alpha})`);
    }
    if (color.startsWith('hsla')) {
      return color;
    }
    // hex 형식
    let hex = color.replace('#', '');
    if (hex.length === 3) {
      hex = hex.split('').map(c => c + c).join('');
    }
    const r = parseInt(hex.substring(0, 2), 16);
    const g = parseInt(hex.substring(2, 4), 16);
    const b = parseInt(hex.substring(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  // =========================================================================
  // Public API
  // =========================================================================

  /** 검색어 설정 */
  setSearch(query: string): void {
    this.searchQuery = query;
  }

  /** 검색어 초기화 */
  clearSearch(): void {
    this.searchQuery = '';
  }

  /** 선택된 값 설정 */
  setSelectedValues(values: string[]): void {
    this.selectedValues = new Set(values);
    this.requestUpdate();
  }

  /** 선택 초기화 */
  clearSelection(): void {
    this.selectedValues.clear();
    this.requestUpdate();
  }

  /** 선택된 값 가져오기 */
  getSelectedValues(): string[] {
    return Array.from(this.selectedValues);
  }
}
