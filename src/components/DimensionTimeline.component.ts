/**
 * DimensionTimeline 메인 컴포넌트
 */

import { html, PropertyValues, nothing, LitElement, CSSResultGroup } from 'lit';
import { property, state, query } from 'lit/decorators.js';

import { styles } from './DimensionTimeline.styles.js';
import type {
  Task, Dimension, TimeScaleUnit, TimeRegion, TimelineLabels,
  DragState, HitArea,
} from '../types/index.js';
import type { DataSource } from '../data/DataSource.js';
import type { TimelineEventMap } from '../events/TimelineEvents.js';
import type { LayoutResult } from '../core/CollisionLayoutEngine.js';
import { ViewportManager, type ViewportChangeEvent } from '../core/ViewportManager.js';
import { CollisionLayoutEngine, NO_DIMENSION_VALUE } from '../core/CollisionLayoutEngine.js';
import { IncrementalUpdater, LayoutCache } from '../core/IncrementalUpdater.js';
import { TimelineCanvas } from './timeline-canvas/TimelineCanvas.component.js';
import { TimeAxis } from './time-axis/TimeAxis.component.js';
import { DimensionSelector, type DimensionValueWithCount } from './dimension-selector/DimensionSelector.component.js';
import { ContextSlice } from './context-slice/ContextSlice.component.js';
import type { GridLine, RenderedTimeRegion, ContextColorInfo } from '../core/TaskRenderer.js';
import { snapToUnit } from '../utilities/DateUtils.js';
import { resolveLabels } from '../utilities/Labels.js';

/**
 * 작업을 고정된 행이 아닌 **관심 차원(Dimension)** 기준으로 시간축에 배치하는 타임라인 — 작업이 겹칠 때만 시각적으로 개행되며
 * 행 자체는 의미를 가지지 않는다. 시간축 · 차원 선택기 · 차원 값별 조각 · 캔버스를 한 요소로 묶는다.
 *
 * @customElement d-dimension-timeline
 */
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- typed event listeners (the interface below): the merged overloads are implemented by EventTarget
export class DimensionTimeline<T = unknown> extends LitElement {
  static styles: CSSResultGroup = styles;

  // Lit 개발 모드의 «갱신 뒤 갱신» 경고(`change-in-update`)를 이 요소에서 끈다 — 둘째 갱신이 본질이라서다: 캔버스 영역의 크기는 그린 뒤에야
  // 잴 수 있어(`firstUpdated` → `updateViewportSize`) 격자 · 시간 영역 · 현재 시각이 그 값으로 다시 정해지고, `loading` 표지는 데이터를 부르는
  // 동안 켜진다. 경고 문구 자신이 «다음 갱신이 이전 갱신의 부수 효과로만 예약될 수 있으면 예외» 라고 적는 경우다. 속성에서 도출되는 값은
  // 이 요소의 안쪽 부품(`d-time-axis`)처럼 `willUpdate()` 에서 계산한다. (개발 빌드에만 있는 정적 메서드라 옵셔널 호출.)
  static {
    this.disableWarning?.('change-in-update');
  }

  static define(name: string) {
    if (!customElements.get(name)) {
      // 종속 컴포넌트 등록
      TimelineCanvas.define('d-timeline-canvas');
      TimeAxis.define('d-time-axis');
      DimensionSelector.define('d-dimension-selector');
      ContextSlice.define('d-context-slice');
      customElements.define(name, this);
    }
  }

  protected emit(name: string, value?: unknown, options?: CustomEventInit): boolean {
    const event = new CustomEvent(name, {
      bubbles: true,
      composed: true,
      cancelable: options?.cancelable ?? false,
      detail: value,
      ...options,
    });
    return this.dispatchEvent(event);
  }

  // =========================================================================
  // Properties
  // =========================================================================

  /** DataSource */
  @property({ attribute: false })
  dataSource: DataSource<T> | null = null;

  /** Dimension 목록 */
  @property({ attribute: false })
  dimensions: Dimension[] = [];

  /** 활성 Dimension */
  @property({ type: String, attribute: 'active-dimension' })
  activeDimension: string = '';

  /** 스케일 단위 */
  @property({ type: String })
  scale: TimeScaleUnit = 'day';

  /** 줌 가능 */
  @property({ type: Boolean })
  zoomable: boolean = true;

  /** 팬 가능 */
  @property({ type: Boolean })
  pannable: boolean = true;

  /** Task 드래그 가능 */
  @property({ type: Boolean, attribute: 'tasks-draggable' })
  tasksDraggable: boolean = true;

  /** Task 리사이즈 가능 */
  @property({ type: Boolean, attribute: 'tasks-resizable' })
  tasksResizable: boolean = true;

  /** 이동/리사이즈 비활성화 줌 레벨 임계치 (이 값 이하면 선택만 가능) */
  @property({ type: Number, attribute: 'disable-edit-zoom-threshold' })
  disableEditZoomThreshold: number = 0.6;

  /** 이동/리사이즈 허용 최대 스케일 단위 (이 스케일 이상 zoom-out 시 선택만 가능) */
  @property({ type: String, attribute: 'max-edit-scale' })
  maxEditScale: string = 'hour';

  /** 템플릿 */
  @property({ type: String })
  template: string = 'default';

  /** Task 높이 */
  @property({ type: Number, attribute: 'task-height' })
  taskHeight: number = 32;

  /** Task 간격 */
  @property({ type: Number, attribute: 'task-gap' })
  taskGap: number = 4;

  /** 로딩 상태 */
  @property({ type: Boolean, reflect: true })
  loading: boolean = false;

  /** 타임 영역 목록 (공휴일, 근무시간대 등) */
  @property({ attribute: false })
  timeRegions: TimeRegion[] = [];

  /** 내장 문구 — 바꿀 키만 넘긴다(나머지는 `locale` 의 등록 문구, 없으면 영어 기본값 `DEFAULT_TIMELINE_LABELS`) */
  @property({ attribute: false })
  labels: Partial<TimelineLabels> = {};

  /**
   * 내장 문구의 로캘(`ko` · `ko-KR` …) — 비우면 가장 가까운 조상의 `lang`, 그것도 없으면 문서의 `lang`.
   * 등록된 로캘이 아니면 영어 기본값. 문구 등록은 `registerTimelineLabels()`.
   */
  @property({ type: String })
  locale: string = '';

  /** 좌상단 Dimension 고르기를 숨긴다 — 앱이 자기 고르기로 `active-dimension` 을 정할 때 */
  @property({ type: Boolean, attribute: 'hide-dimension-dropdown' })
  hideDimensionDropdown: boolean = false;

  /** 실시간 현재시간 마커 업데이트 간격 (ms, 0이면 비활성화) */
  @property({ type: Number, attribute: 'realtime-interval' })
  realtimeInterval: number = 60000; // 기본 1분

  // =========================================================================
  // State
  // =========================================================================

  @state() private tasks: Task<T>[] = [];
  @state() private layoutResult: LayoutResult<T> | null = null;
  @state() private contextPositions: Map<string, { y: number; height: number }> = new Map();
  @state() private dimensionValues: DimensionValueWithCount[] = [];
  @state() private selectedTaskId: string | null = null;
  @state() private selectedDimensionValue: string | null = null;
  @state() private gridLines: GridLine[] = [];
  @state() private nowX: number | null = null;
  @state() private renderedTimeRegions: RenderedTimeRegion[] = [];
  @state() private contextColors: ContextColorInfo[] = [];
  @state() private dimensionDropdownOpen: boolean = false;

  // =========================================================================
  // Private
  // =========================================================================

  @query('d-timeline-canvas') private canvasEl!: TimelineCanvas<T>;
  /** 작업이 그려지는 영역 — 뷰포트 크기와 포인터 좌표의 기준(축 높이 · 선택기 폭 · 맥락 라벨 폭을 뺀 자리). */
  @query('.canvas-area') private canvasArea?: HTMLElement;

  private viewportManager: ViewportManager = new ViewportManager();
  private layoutEngine: CollisionLayoutEngine = new CollisionLayoutEngine();
  private incrementalUpdater: IncrementalUpdater<T> = new IncrementalUpdater();
  private layoutCache: LayoutCache<T> = new LayoutCache();

  private dataSourceUnsubscribe: (() => void) | null = null;
  private viewportUnsubscribe: (() => void) | null = null;
  private realtimeTimer: number | null = null;

  private dragState: DragState<T> | null = null;
  private collapsedContexts: Set<string> = new Set();
  private resizeObserver: ResizeObserver | null = null;

  // =========================================================================
  // Lifecycle
  // =========================================================================

  connectedCallback(): void {
    super.connectedCallback();

    // 뷰포트 변경 구독
    this.viewportUnsubscribe = this.viewportManager.subscribe(event => {
      this.handleViewportChange(event);
    });

    // 증분 업데이트 구독
    this.incrementalUpdater.onUpdate(async region => {
      // DataSource에서 최신 데이터 가져오기
      if (this.dataSource) {
        const result = await this.dataSource.query();
        this.tasks = result.tasks;
      }

      if (region.fullRecalculate) {
        this.recalculateLayout();
      } else {
        this.layoutCache.invalidateMany(region.dimensionValues);
        this.recalculateLayout();
      }
    });

    // 키보드 이벤트
    this.addEventListener('keydown', this.handleKeyDown);

    // 휠 이벤트
    this.addEventListener('wheel', this.handleWheel, { passive: false });

    // Window mouseup (드래그 중 canvas 영역 밖에서 마우스를 놓는 경우 처리)
    window.addEventListener('mouseup', this.handleWindowMouseUp);

    // 실시간 타이머 시작
    this.startRealtimeTimer();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();

    this.dataSourceUnsubscribe?.();
    this.viewportUnsubscribe?.();
    this.stopRealtimeTimer();
    this.resizeObserver?.disconnect();

    this.removeEventListener('keydown', this.handleKeyDown);
    this.removeEventListener('wheel', this.handleWheel);
    window.removeEventListener('mouseup', this.handleWindowMouseUp);
  }

  /**
   * 실시간 타이머 시작
   */
  private startRealtimeTimer(): void {
    this.stopRealtimeTimer();
    if (this.realtimeInterval > 0) {
      this.realtimeTimer = window.setInterval(() => {
        this.updateNowMarker();
      }, this.realtimeInterval);
    }
  }

  /**
   * 실시간 타이머 중지
   */
  private stopRealtimeTimer(): void {
    if (this.realtimeTimer !== null) {
      clearInterval(this.realtimeTimer);
      this.realtimeTimer = null;
    }
  }

  /**
   * 현재 시간 마커 업데이트
   */
  private updateNowMarker(): void {
    this.nowX = this.viewportManager.dateToX(new Date());
  }

  protected firstUpdated(_changedProperties: PropertyValues): void {
    super.firstUpdated(_changedProperties);

    // 초기 크기 설정
    this.updateViewportSize();

    // ResizeObserver 설정 — 캔버스 영역을 잰다. 호스트 크기가 그대로여도 축 높이 · 선택기 폭
    // (`--time-axis-height` · `--dimension-selector-width`)이 바뀌면 캔버스 영역이 바뀐다.
    // 관찰자가 없는 곳(레이아웃이 없는 시험 환경 — jsdom)에는 따라갈 크기도 없다.
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.updateViewportSize();
      });
      this.resizeObserver.observe(this.canvasArea ?? this);
    }

    // 크기 설정 후 레이아웃 재계산
    if (this.tasks.length > 0) {
      this.recalculateLayout();
    }
  }

  /**
   * 뷰포트 크기 업데이트
   */
  private updateViewportSize(): void {
    const rect = this.canvasArea?.getBoundingClientRect();
    if (!rect) return;
    const { width, height } = rect;

    if (width > 0 && height > 0) {
      this.viewportManager.setSize(width, height);
      this.handleViewportChange({
        type: 'resize',
        viewport: this.viewportManager.state,
        scale: this.scale,
      });
    }
  }

  protected willUpdate(changedProperties: PropertyValues): void {
    super.willUpdate(changedProperties);

    // 줄 이름은 문구 · 정의 값에서 나온다 — 바뀌면 그리기 전에 다시 만든다
    if (this.layoutResult && (changedProperties.has('labels') || changedProperties.has('locale') || changedProperties.has('dimensions'))) {
      this.dimensionValues = this.calculateDimensionValues();
    }
  }

  protected updated(changedProperties: PropertyValues): void {
    super.updated(changedProperties);

    // DataSource 변경
    if (changedProperties.has('dataSource')) {
      this.setupDataSource();
    }

    // 활성 Dimension 변경
    if (changedProperties.has('activeDimension') && this.activeDimension) {
      this.loadData();
    }

    // 스케일 변경
    if (changedProperties.has('scale')) {
      this.viewportManager.setScale(this.scale);
    }

    // 레이아웃 옵션 변경
    if (changedProperties.has('taskHeight') || changedProperties.has('taskGap') || changedProperties.has('locale')) {
      this.layoutEngine.setOptions({
        taskHeight: this.taskHeight,
        taskGap: this.taskGap,
      });
      this.recalculateLayout();
    }

    // 타임 영역 변경
    if (changedProperties.has('timeRegions')) {
      this.updateRenderedTimeRegions();
    }

    // 실시간 타이머 간격 변경
    if (changedProperties.has('realtimeInterval')) {
      this.startRealtimeTimer();
    }
  }

  // =========================================================================
  // Render
  // =========================================================================

  render() {
    const labels = resolveLabels(this.labels, this.locale || this.closest('[lang]')?.getAttribute('lang') || undefined);

    const activeDim = this.dimensions.find(d => d.key === this.activeDimension);

    return html`
      <div class="timeline-container">
        <!-- 좌상단 코너: Dimension 선택 드롭다운 -->
        <div class="corner-header">
          ${this.hideDimensionDropdown ? nothing : html`
          <div class="dimension-dropdown">
            <button class="dropdown-trigger" @click=${this.toggleDimensionDropdown}>
              <span class="dropdown-label">${labels.dimension}</span>
              <span class="dropdown-value">${activeDim?.label ?? labels.select}</span>
              <svg class="dropdown-icon" viewBox="0 0 12 12" fill="currentColor">
                <path d="M2 4l4 4 4-4H2z"/>
              </svg>
            </button>
            ${this.dimensionDropdownOpen ? html`
              <div class="dropdown-menu">
                ${this.dimensions.map(dim => html`
                  <div
                    class="dropdown-item ${dim.key === this.activeDimension ? 'selected' : ''}"
                    @click=${() => this.handleCornerDimensionSelect(dim.key)}
                  >
                    ${dim.icon ? html`<span class="item-icon">${dim.icon}</span>` : nothing}
                    <span class="item-label">${dim.label}</span>
                    ${dim.key === this.activeDimension ? html`
                      <svg class="check-icon" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M11.5 4L5.5 10 2.5 7"/>
                      </svg>
                    ` : nothing}
                  </div>
                `)}
              </div>
            ` : nothing}
          </div>
          `}
          <slot name="corner-header"></slot>
        </div>

        <!-- 시간축 -->
        <div class="time-axis-area">
          <d-time-axis
            .scale=${this.scale}
            .visibleRange=${this.viewportManager.getVisibleRange()}
            .pixelsPerUnit=${this.viewportManager.timeScale.pixelsPerUnit}
            .scrollX=${this.viewportManager.scrollX}
            .nowX=${this.nowX}
            .axisLabel=${labels.axisLabel}
          ></d-time-axis>
        </div>

        <!-- Dimension 선택기 -->
        <div class="dimension-area">
          <d-dimension-selector
            .dimensions=${this.dimensions}
            .activeDimension=${this.activeDimension}
            .dimensionValues=${this.dimensionValues}
            .contextPositions=${this.contextPositions}
            .scrollY=${this.viewportManager.scrollY}
            .zoomY=${this.viewportManager.zoomY}
            .contextColors=${this.getContextColorsMap()}
            .selectedDimensionValue=${this.selectedDimensionValue}
            .labels=${labels}
            ?sync-mode=${this.contextPositions.size > 0}
            @dimension-change=${this.handleDimensionChange}
            @dimension-value-click=${this.handleDimensionValueClick}
          ></d-dimension-selector>
        </div>

        <!-- 메인 영역 -->
        <div class="main-area">
          <div class="canvas-area"
            @mousedown=${this.handleCanvasMouseDown}
            @mousemove=${this.handleCanvasMouseMove}
            @mouseup=${this.handleCanvasMouseUp}
          >
            <d-timeline-canvas
              .contexts=${this.layoutResult?.contexts ?? []}
              .contextPositions=${this.contextPositions}
              .gridLines=${this.gridLines}
              .nowX=${this.nowX}
              .scrollX=${this.viewportManager.scrollX}
              .scrollY=${this.viewportManager.scrollY}
              .selectedTaskId=${this.selectedTaskId}
              .selectedDimensionValue=${this.selectedDimensionValue}
              .template=${this.template}
              .timeRegions=${this.renderedTimeRegions}
              .contextColors=${this.contextColors}
              @timeline-task-mousedown=${this.handleTaskMouseDown}
              @timeline-task-dblclick=${this.handleTaskDoubleClick}
              @timeline-canvas-dblclick=${this.handleCanvasDoubleClick}
            ></d-timeline-canvas>
          </div>

          <!-- 줌 컨트롤 -->
          ${this.zoomable ? html`
            <div class="zoom-controls">
              <button class="zoom-button" @click=${this.handleZoomIn} title=${labels.zoomIn} aria-label=${labels.zoomIn}>
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">
                  <path d="M8 3v10M3 8h10"/>
                </svg>
              </button>
              <button class="zoom-button" @click=${this.handleZoomOut} title=${labels.zoomOut} aria-label=${labels.zoomOut}>
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">
                  <path d="M3 8h10"/>
                </svg>
              </button>
            </div>
          ` : nothing}

          <!-- 스케일 인디케이터 -->
          <div class="scale-indicator">${labels.scales[this.scale]}</div>
        </div>
      </div>
    `;
  }

  // =========================================================================
  // Data Management
  // =========================================================================

  private setupDataSource(): void {
    this.dataSourceUnsubscribe?.();

    if (this.dataSource) {
      this.dataSourceUnsubscribe = this.dataSource.subscribe(event => {
        this.incrementalUpdater.notifyChange(event);
      });
      this.loadData();
    }
  }

  private async loadData(): Promise<void> {
    if (!this.dataSource || !this.activeDimension) return;

    this.loading = true;

    try {
      const result = await this.dataSource.query();
      this.tasks = result.tasks;

      // 레이아웃 계산 — 왼쪽 줄은 이 레이아웃의 맥락에서 나온다
      this.recalculateLayout();

      // Dimension 값별 카운트 계산
      this.dimensionValues = this.calculateDimensionValues();
    } finally {
      this.loading = false;
    }
  }

  /**
   * 왼쪽 줄 목록 — **캔버스의 맥락과 같은 줄**이다. 작업이 있으면 레이아웃의 맥락(= 작업이 있는 값)마다 한 줄이고,
   * `dimensions[].values` 는 그 줄의 이름 · 색을 정하는 이름표일 뿐 작업이 없는 값의 줄을 만들지 않는다.
   * 값이 없는 작업의 줄은 `labels.unassigned` 로 이름 붙는다. 작업이 하나도 없으면(맥락이 없으면) 정의된 값이
   * 고를 수 있는 목록으로 남는다.
   */
  private calculateDimensionValues(): DimensionValueWithCount[] {
    const dimension = this.dimensions.find(d => d.key === this.activeDimension);
    const definedValues = dimension?.values ?? [];
    const contexts = this.layoutResult?.contexts ?? [];

    if (contexts.length === 0) {
      return definedValues.map(def => ({ ...def, count: 0 }));
    }

    const labels = resolveLabels(this.labels, this.locale || this.closest('[lang]')?.getAttribute('lang') || undefined);
    return contexts.map(context => {
      const def = definedValues.find(v => v.key === context.dimensionValue);
      const key = context.dimensionValue;
      return {
        ...(def ?? { key, label: key === NO_DIMENSION_VALUE ? labels.unassigned : key }),
        count: context.tasks.length,
      };
    });
  }

  // =========================================================================
  // Layout
  // =========================================================================

  private recalculateLayout(): void {
    if (this.tasks.length === 0 || !this.activeDimension) {
      this.layoutResult = null;
      this.contextPositions.clear();
      this.contextColors = [];
      return;
    }

    // NOTE: visibleRange를 전달하지 않아 모든 Task를 레이아웃
    // 렌더링 시 뷰포트 필터링이 적용됨
    this.layoutResult = this.layoutEngine.layout(
      this.tasks,
      this.activeDimension,
      this.viewportManager.timeScale,
      undefined, // visibleRange
      this.viewportManager.zoomY, // Y축 줌 레벨
      this.locale || this.closest('[lang]')?.getAttribute('lang') || undefined, // 행 묶음의 글자 순서
    );

    // Context 위치 계산 및 색상 정보
    let currentY = 0;
    this.contextPositions.clear();
    this.contextColors = [];

    const dimension = this.dimensions.find(d => d.key === this.activeDimension);
    const definedValues = dimension?.values ?? [];
    const zoomY = this.viewportManager.zoomY;
    const scaledHeaderHeight = 32 * zoomY; // 헤더 높이도 줌 적용

    for (let i = 0; i < this.layoutResult.contexts.length; i++) {
      const context = this.layoutResult.contexts[i];
      const collapsed = this.collapsedContexts.has(context.dimensionValue);
      const height = collapsed ? scaledHeaderHeight : context.height + scaledHeaderHeight;

      this.contextPositions.set(context.dimensionValue, {
        y: currentY,
        height,
      });

      // Context 색상 정보 추가
      const definedValue = definedValues.find(v => v.key === context.dimensionValue);
      this.contextColors.push({
        dimensionValue: context.dimensionValue,
        color: definedValue?.color,
        index: i,
      });

      currentY += height;
    }

    // 콘텐츠 높이를 ViewportManager에 설정 (경계 체크용)
    this.viewportManager.setContentBounds(currentY);

    // 그리드 라인 업데이트
    this.updateGridLines();

    // 타임 영역 업데이트
    this.updateRenderedTimeRegions();

    // 현재 시간 위치
    this.nowX = this.viewportManager.dateToX(new Date());
  }

  /**
   * 렌더링용 타임 영역 업데이트
   */
  private updateRenderedTimeRegions(): void {
    const visibleRange = this.viewportManager.getVisibleRange();
    this.renderedTimeRegions = [];

    for (const region of this.timeRegions) {
      // 보이는 범위와 겹치는지 확인
      if (region.end.getTime() < visibleRange.start.getTime() ||
          region.start.getTime() > visibleRange.end.getTime()) {
        continue;
      }

      const x = this.viewportManager.dateToX(region.start);
      const endX = this.viewportManager.dateToX(region.end);
      const width = endX - x;

      if (width > 0) {
        this.renderedTimeRegions.push({
          region,
          x,
          width,
        });
      }
    }
  }

  private updateGridLines(): void {
    this.gridLines = this.viewportManager.getGridLines();
  }

  // =========================================================================
  // Event Handlers
  // =========================================================================

  private handleViewportChange(event: ViewportChangeEvent): void {
    this.updateGridLines();
    this.updateRenderedTimeRegions();
    this.nowX = this.viewportManager.dateToX(new Date());

    // boundary-reached 이벤트 전파
    if (event.type === 'boundary-reached' && event.boundaryDirection) {
      this.emit('timeline-boundary-reached', {
        direction: event.boundaryDirection,
        currentStart: this.viewportManager.getVisibleRange().start,
        currentEnd: this.viewportManager.getVisibleRange().end,
      });
    }

    this.requestUpdate();
  }

  private handleDimensionChange(e: CustomEvent): void {
    const { dimension } = e.detail;
    this.changeDimension(dimension);
  }

  private toggleDimensionDropdown(e: Event): void {
    e.stopPropagation();
    this.dimensionDropdownOpen = !this.dimensionDropdownOpen;

    if (this.dimensionDropdownOpen) {
      // 외부 클릭으로 드롭다운 닫기
      const handler = (ev: MouseEvent) => {
        if (!this.contains(ev.target as Node) ||
            !(ev.target as Element).closest('.dimension-dropdown')) {
          this.dimensionDropdownOpen = false;
          document.removeEventListener('click', handler);
        }
      };
      setTimeout(() => document.addEventListener('click', handler), 0);
    }
  }

  private handleCornerDimensionSelect(key: string): void {
    this.dimensionDropdownOpen = false;
    this.changeDimension(key);
  }

  private changeDimension(dimension: string): void {
    if (dimension === this.activeDimension) return;

    const previousDimension = this.activeDimension;
    this.activeDimension = dimension;
    this.layoutCache.invalidateAll();

    this.emit('timeline-dimension-change', {
      previousDimension,
      newDimension: dimension,
    });
  }

  private handleDimensionValueClick(e: CustomEvent): void {
    const { dimension, value, label } = e.detail;
    this.emit('timeline-dimension-value-click', { dimension, value, label });
  }

  private handleTaskMouseDown(e: CustomEvent): void {
    const { task, area, dimensionValue, x, y, originalEvent } = e.detail;

    if (originalEvent.button !== 0) return; // 좌클릭만

    // 선택 — 사용자 상호작용이라 이벤트를 낸다
    this.selectByUser(task.id);

    // 줌 레벨이 임계치 이하면 선택만 가능 (이동/리사이즈 비활성화)
    const currentZoomY = this.viewportManager.zoomY;
    if (currentZoomY <= this.disableEditZoomThreshold) {
      return; // 선택만 하고 드래그 시작 안 함
    }

    // 스케일이 maxEditScale보다 zoom-out 되었으면 선택만 가능
    const scaleOrder = ['10min', '30min', 'hour', '6hour', '12hour', 'day', 'week', 'month'];
    const currentIdx = scaleOrder.indexOf(this.viewportManager.scaleUnit);
    const maxIdx = scaleOrder.indexOf(this.maxEditScale);
    if (currentIdx > maxIdx) {
      return; // 선택만 하고 드래그 시작 안 함
    }

    // 실적이 있는 태스크는 편집 불가 (pending만 조작 가능)
    if (task.status && task.status !== 'pending') {
      return; // 선택만 하고 드래그 시작 안 함
    }

    // 드래그 시작
    if ((area === 'body' && this.tasksDraggable) ||
        ((area === 'resize-start' || area === 'resize-end') && this.tasksResizable)) {

      this.startDrag(task, area, x, y, dimensionValue);
    }
  }

  private handleTaskDoubleClick(e: CustomEvent): void {
    this.emit('timeline-task-dblclick', e.detail);
  }

  private handleCanvasDoubleClick(e: CustomEvent): void {
    const { x, dimensionValue } = e.detail;
    const date = this.viewportManager.xToDate(x);

    this.emit('timeline-canvas-dblclick', {
      x,
      y: e.detail.y,
      date,
      dimensionValue,
    });
  }

  private handleCanvasMouseDown(e: MouseEvent): void {
    // 팬 시작
    if (this.pannable && !this.dragState) {
      this.viewportManager.startPan(e.clientX, e.clientY);
    }
  }

  private handleCanvasMouseMove(e: MouseEvent): void {
    if (this.dragState) {
      this.updateDrag(e.clientX, e.clientY);
    } else if (this.viewportManager.panning) {
      this.viewportManager.updatePan(e.clientX, e.clientY);
      this.requestUpdate();
    }
  }

  private handleCanvasMouseUp(_e: MouseEvent): void {
    if (this.dragState) {
      this.endDrag(false);
    }
    this.viewportManager.endPan();
  }

  private handleWindowMouseUp = (_e: MouseEvent): void => {
    // 드래그 중 canvas 영역 밖에서 마우스를 놓는 경우 처리
    if (this.dragState) {
      this.endDrag(false);
    }
    this.viewportManager.endPan();

    // Overscroll Bounce 시작
    this.viewportManager.startOverscrollBounce();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && this.dragState) {
      this.endDrag(true);
    }

    if (e.key === 'Delete' && this.selectedTaskId) {
      this.emit('timeline-task-delete-request', { taskId: this.selectedTaskId });
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    e.preventDefault();

    if (this.zoomable && e.ctrlKey) {
      // Ctrl+휠: 가로+세로 줌 — 캔버스 기준 좌표(드래그 · 히트 테스트와 같은 원점)
      const rect = this.canvasArea?.getBoundingClientRect();
      if (!rect) return;
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      this.viewportManager.handleWheelZoom(e.deltaY, x, y);
      this.applyZoom();
    } else if (e.shiftKey) {
      // Shift+휠: 좌우 스크롤
      this.viewportManager.scrollBy(e.deltaY, 0);
    } else {
      // 일반 휠: 상하 스크롤
      this.viewportManager.scrollBy(0, e.deltaY);
    }

    // 스크롤 경계 체크
    this.viewportManager.applyScrollBounds();
    this.requestUpdate();
  };

  private handleZoomIn(): void {
    if (this.viewportManager.zoomIn()) this.applyZoom();
  }

  private handleZoomOut(): void {
    if (this.viewportManager.zoomOut()) this.applyZoom();
  }

  /** 배율이 바뀐 뒤 — 막대는 레이아웃 때의 배율로 x · 폭을 가지므로 다시 놓는다(단추 · Ctrl+휠 공통). */
  private applyZoom(): void {
    this.scale = this.viewportManager.scaleUnit;
    this.recalculateLayout();
  }

  // =========================================================================
  // Drag & Drop
  // =========================================================================

  private startDrag(task: Task<T>, area: HitArea, x: number, y: number, dimensionValue: string): void {
    const mode = area === 'body' ? 'move' :
                 area === 'resize-start' ? 'resize-start' : 'resize-end';

    this.dragState = {
      task,
      mode,
      startX: x,
      startY: y,
      originalStart: task.start,
      originalEnd: task.end,
      originalDimensionValue: dimensionValue,
      snappedStart: task.start,
      snappedEnd: task.end,
      currentDimensionValue: dimensionValue,
    };

    this.emit('timeline-drag-start', {
      task,
      mode,
      x,
      y,
    });
  }

  private updateDrag(clientX: number, clientY: number): void {
    if (!this.dragState) return;

    const rect = this.canvasArea?.getBoundingClientRect();
    if (!rect) return;
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    const deltaX = x - this.dragState.startX;
    const deltaMs = (deltaX / this.viewportManager.timeScale.pixelsPerUnit) *
                    this.getMsPerUnit(this.scale);

    let newStart = this.dragState.originalStart;
    let newEnd = this.dragState.originalEnd;

    if (this.dragState.mode === 'move') {
      newStart = new Date(this.dragState.originalStart.getTime() + deltaMs);
      newEnd = new Date(this.dragState.originalEnd.getTime() + deltaMs);
    } else if (this.dragState.mode === 'resize-start') {
      newStart = new Date(this.dragState.originalStart.getTime() + deltaMs);
      if (newStart.getTime() >= newEnd.getTime()) {
        newStart = new Date(newEnd.getTime() - 60000); // 최소 1분
      }
    } else if (this.dragState.mode === 'resize-end') {
      newEnd = new Date(this.dragState.originalEnd.getTime() + deltaMs);
      if (newEnd.getTime() <= newStart.getTime()) {
        newEnd = new Date(newStart.getTime() + 60000);
      }
    }

    // 스냅 (줌 레벨에 맞는 단위로)
    const snapUnit = this.viewportManager.timeScale.getSnapUnit();
    this.dragState.snappedStart = snapToUnit(newStart, snapUnit);
    this.dragState.snappedEnd = snapToUnit(newEnd, snapUnit);

    // Canvas 업데이트
    if (this.canvasEl) {
      // 드래그 중인 Task의 뷰포트 좌표 계산
      const dragStartX = this.viewportManager.dateToX(this.dragState.snappedStart);
      const dragEndX = this.viewportManager.dateToX(this.dragState.snappedEnd);
      const dragWidth = dragEndX - dragStartX;

      const cached = this.canvasEl.getTaskById(this.dragState.task.id);
      const dragY = cached ? cached.absoluteY - this.viewportManager.scrollY : y;

      this.canvasEl.setDragging(this.dragState.task.id, {
        x: dragStartX,
        y: dragY,
        width: Math.max(20, dragWidth), // 최소 너비 보장
        height: cached?.layoutedTask.height ?? this.taskHeight,
      });
    }

    this.emit('timeline-drag', {
      task: this.dragState.task,
      mode: this.dragState.mode,
      x,
      y,
      snappedStart: this.dragState.snappedStart,
      snappedEnd: this.dragState.snappedEnd,
      currentDimensionValue: this.dragState.currentDimensionValue,
    });
  }

  private endDrag(cancelled: boolean): void {
    if (!this.dragState) return;

    const { task, mode, snappedStart, snappedEnd, originalStart, originalEnd,
            originalDimensionValue, currentDimensionValue } = this.dragState;

    if (this.canvasEl) {
      this.canvasEl.setDragging(null, null);
    }

    if (!cancelled) {
      if (mode === 'move') {
        const notCancelled = this.emit('timeline-task-move', {
          task,
          originalStart,
          originalEnd,
          newStart: snappedStart,
          newEnd: snappedEnd,
          originalDimensionValue,
          newDimensionValue: currentDimensionValue,
        }, { cancelable: true });

        if (notCancelled) {
          // 이벤트가 취소되지 않았으면 DataSource 업데이트
          this.dataSource?.update(task.id, {
            start: snappedStart,
            end: snappedEnd,
          });
        }
      } else {
        const notCancelled = this.emit('timeline-task-resize', {
          task,
          originalStart,
          originalEnd,
          newStart: snappedStart,
          newEnd: snappedEnd,
          edge: mode === 'resize-start' ? 'start' : 'end',
        }, { cancelable: true });

        if (notCancelled) {
          this.dataSource?.update(task.id, {
            start: snappedStart,
            end: snappedEnd,
          });
        }
      }
    }

    this.emit('timeline-drag-end', {
      task,
      mode,
      cancelled,
    });

    this.dragState = null;
  }

  // =========================================================================
  // Public API
  // =========================================================================

  /**
   * 작업을 고른 상태로 둔다. **코드 호출은 조용하다** — `timeline-task-select` 는 사용자가 고를 때만 나간다
   * (앱이 «선택 → 상태 갱신 → 요소에 선택 반영» 으로 이벤트를 되돌려 받지 않게).
   */
  selectTask(taskId: string | null): void {
    this.applySelection(taskId);
  }

  /** 사용자 상호작용으로 고른다 — 선택을 바꾸고 `timeline-task-select` 를 낸다. */
  private selectByUser(taskId: string): void {
    const detail = this.applySelection(taskId);
    if (detail) this.emit('timeline-task-select', detail);
  }

  /** 선택 상태를 바꾸고, 고른 작업이 있으면 이벤트 detail 을 돌려준다(내보내기는 부르는 쪽 몫). */
  private applySelection(taskId: string | null) {
    const previousTask = this.selectedTaskId
      ? this.tasks.find(t => t.id === this.selectedTaskId) ?? null
      : null;
    const task = taskId ? this.tasks.find(t => t.id === taskId) ?? null : null;

    this.selectedTaskId = taskId;

    // 선택된 Task의 dimensionValue 추적 (row 배경 강조용)
    if (!task) {
      this.selectedDimensionValue = null;
      return null;
    }
    const cached = this.canvasEl?.getTaskById(taskId!);
    this.selectedDimensionValue = cached?.dimensionValue ?? null;
    return {
      task,
      previousTask,
      dimensionValue: cached?.dimensionValue ?? '',
    };
  }

  /** 날짜로 스크롤 */
  scrollToDate(date: Date, position: 'start' | 'center' | 'end' = 'center'): void {
    this.viewportManager.scrollToDate(date, position);
    this.requestUpdate();
  }

  /** Task로 스크롤 — 보이게 옮길 뿐 선택은 바꾸지 않는다(고르려면 `selectTask`) */
  scrollToTask(taskId: string): void {
    const task = this.tasks.find(t => t.id === taskId);
    if (task) {
      this.scrollToDate(task.start, 'center');
    }
  }

  /** Dimension 값 위치로 스크롤 */
  scrollToDimensionValue(dimensionValue: string): void {
    const position = this.contextPositions.get(dimensionValue);
    if (position) {
      this.viewportManager.setScroll(this.viewportManager.scrollX, position.y);
      this.selectedDimensionValue = dimensionValue;
      this.requestUpdate();
    }
  }

  /** 스케일 설정 */
  setScale(scale: TimeScaleUnit): void {
    this.scale = scale;
    this.viewportManager.setScale(scale);
  }

  /** 활성 Dimension 설정 */
  setActiveDimension(dimension: string): void {
    this.activeDimension = dimension;
  }

  /** 데이터 새로고침 — 캔버스 색도 다시 푼다(조상에서 바꾼 테마 변수를 따른다) */
  async refresh(): Promise<void> {
    this.refreshTheme();
    await this.loadData();
  }

  /** 캔버스 색만 다시 푼다 — 문서 루트 밖에서 테마 변수를 바꾼 뒤 부른다 */
  refreshTheme(): void {
    this.canvasEl?.refreshTheme();
  }

  // =========================================================================
  // Private Helpers
  // =========================================================================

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

  /**
   * Context 색상 정보를 Map으로 변환 (DimensionSelector용)
   */
  private getContextColorsMap(): Map<string, string> {
    const map = new Map<string, string>();
    for (const info of this.contextColors) {
      if (info.color) {
        map.set(info.dimensionValue, info.color);
      }
    }
    return map;
  }
}

// 타입 있는 리스너 — DOM 의 `HTMLMediaElementEventMap` 과 같은 방식. 병합된 오버로드는 EventTarget 이 구현한다.
export interface DimensionTimeline<T = unknown> {
  addEventListener<K extends keyof TimelineEventMap>(type: K, listener: (this: DimensionTimeline<T>, ev: TimelineEventMap[K]) => unknown, options?: boolean | AddEventListenerOptions): void;
  addEventListener<K extends keyof HTMLElementEventMap>(type: K, listener: (this: DimensionTimeline<T>, ev: HTMLElementEventMap[K]) => unknown, options?: boolean | AddEventListenerOptions): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  removeEventListener<K extends keyof TimelineEventMap>(type: K, listener: (this: DimensionTimeline<T>, ev: TimelineEventMap[K]) => unknown, options?: boolean | EventListenerOptions): void;
  removeEventListener<K extends keyof HTMLElementEventMap>(type: K, listener: (this: DimensionTimeline<T>, ev: HTMLElementEventMap[K]) => unknown, options?: boolean | EventListenerOptions): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}
