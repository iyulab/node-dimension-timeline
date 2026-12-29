/**
 * DimensionTimeline 메인 컴포넌트
 */

import { html, PropertyValues, nothing, LitElement, CSSResultGroup } from 'lit';
import { property, state, query } from 'lit/decorators.js';

import { styles } from './DimensionTimeline.styles.js';
import type {
  Task, Dimension, TimeScaleUnit, TimeRange, TimeRegion, TimelineLabels,
  DragState, HitArea, LayoutedTask, DragCandidate, DragResolution, TimelineOverlay,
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

type TaskBox = { x: number; y: number; width: number; height: number };

/** `snapDate` 가 받는 것 — 무엇의 어느 끝을 붙이는가 */
export interface DragSnapContext<T = unknown> {
  task: Task<T>;
  mode: DragCandidate<T>['mode'];
  /** 붙일 끝 — 옮길 때는 `start` 만 묻고 끝은 길이를 지켜 따라간다 */
  edge: 'start' | 'end';
  /** 놓일 줄 */
  dimensionValue: string;
}

/**
 * 작업을 고정된 행이 아닌 **관심 차원(Dimension)** 기준으로 시간축에 배치하는 타임라인 — 작업이 겹칠 때만 시각적으로 개행되며
 * 행 자체는 의미를 가지지 않는다. 시간축 · 차원 선택기 · 차원 값별 조각 · 캔버스를 한 요소로 묶는다.
 *
 * @csspart row - 왼쪽 목록의 한 줄
 * @csspart row-label - 줄 이름
 * @csspart row-count - 줄의 작업 수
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

  /** 끌 때 붙는 간격(분) — `15` 면 15분 단위. `0` 이면 보이는 척도가 정한다 */
  @property({ type: Number, attribute: 'snap-minutes' })
  snapMinutes: number = 0;

  /** 끌 때 시각을 붙이는 함수 — 근무 시작 · 앞 작업의 끝처럼 규칙이 간격이 아닐 때. `snapMinutes` 보다 앞선다 */
  @property({ attribute: false })
  snapDate: ((date: Date, context: DragSnapContext<T>) => Date) | null = null;

  /**
   * 작업을 다른 줄로 옮길 수 있는가 — 그 줄이 받으면 `true`. 주지 않으면 작업은 제 줄 안에서만 움직인다.
   * 놓으면 작업의 활성 Dimension 값이 그 줄의 값으로 바뀐다.
   */
  @property({ attribute: false })
  canDropInRow: ((task: Task<T>, dimensionValue: string) => boolean) | null = null;

  /**
   * 끄는 동안 매번 불리는 함수 — 후보 자리를 고치거나(`start` · `end` · `dimensionValue`), 막거나(`false`), 함께 움직일 작업의
   * 자리(`followers`)를 돌려준다. 따라가는 작업은 끄는 동안 옮겨 갈 자리에 그려지고, 놓으면 함께 저장된다.
   */
  @property({ attribute: false })
  resolveDrag: ((candidate: DragCandidate<T>) => DragResolution) | null = null;

  /** 캔버스 위에 겹쳐 그리는 함수 — 작업을 잇는 선, 끄는 동안의 안내. 다시 그릴 때마다 불린다 */
  @property({ attribute: false })
  paintOverlay: ((overlay: TimelineOverlay) => void) | null = null;

  /** 이동/리사이즈 비활성화 줌 레벨 임계치 (이 값 이하면 선택만 가능) */
  @property({ type: Number, attribute: 'disable-edit-zoom-threshold' })
  disableEditZoomThreshold: number = 0.6;

  /**
   * 이동 · 리사이즈를 할 수 있는 가장 넓은 눈금 — `10min` `30min` `hour` `6hour` `12hour` `day` `week` `month` 중 하나.
   * 이보다 넓게(zoom-out) 보이면 선택만 된다. 그 밖의 값은 경고를 내고 `hour` 로 읽는다.
   */
  @property({ type: String, attribute: 'max-edit-scale' })
  maxEditScale: TimeScaleUnit = 'hour';

  /** `dimensions[].values` 의 값은 작업이 없어도 줄을 갖는다 — 비어 있는 설비 · 사람의 줄로 끌어다 놓을 수 있다 */
  @property({ type: Boolean, attribute: 'show-empty-rows' })
  showEmptyRows: boolean = false;

  /** 템플릿 */
  @property({ type: String })
  template: string = 'default';

  /** Task 높이 */
  @property({ type: Number, attribute: 'task-height' })
  taskHeight: number = 32;

  /** Task 간격 */
  @property({ type: Number, attribute: 'task-gap' })
  taskGap: number = 4;

  /** 줄(차원 값)의 위 여백(px) — 첫 막대 위 */
  @property({ type: Number, attribute: 'row-padding-top' })
  rowPaddingTop: number = 0;

  /** 줄(차원 값)의 아래 여백(px) — 마지막 막대 아래. 줄 이름이 막대 하나보다 높으면 이만큼이 자리를 준다 */
  @property({ type: Number, attribute: 'row-padding-bottom' })
  rowPaddingBottom: number = 32;

  /**
   * 줄 이름을 그리는 함수 — 줄의 `key` · `label` · `color` · `count` 를 받아 lit 템플릿이나 DOM 요소를 돌려준다. 보이는 줄마다 불린다.
   * 없으면 `label` 을 그린다. 바깥에서는 `::part(row-label)` 로 꾸민다.
   */
  @property({ attribute: false })
  renderRowLabel: ((row: DimensionValueWithCount) => unknown) | null = null;

  /** 로딩 상태 */
  @property({ type: Boolean, reflect: true })
  loading: boolean = false;

  /** 타임 영역 목록 (공휴일, 근무시간대 등) */
  @property({ attribute: false })
  timeRegions: TimeRegion[] = [];

  /**
   * 축에서 접을 구간들 — 밤 · 휴일처럼 쓰지 않는 시간. 눈금 · 격자 · 막대 · 끌기가 그 구간을 건너뛰고, 이음매에 선이 선다.
   * 보일 기간만큼의 구간을 준다(되풀이는 앱이 편다).
   */
  @property({ attribute: false })
  foldedTimes: TimeRange[] = [];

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

    // 줄의 차례는 정의 값의 차례다
    if (changedProperties.has('showEmptyRows') || ((this.layoutResult || this.showEmptyRows) && changedProperties.has('dimensions'))) this.recalculateLayout();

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
    if (['taskHeight', 'taskGap', 'rowPaddingTop', 'rowPaddingBottom', 'locale'].some(key => changedProperties.has(key))) {
      this.layoutEngine.setOptions({
        taskHeight: this.taskHeight,
        taskGap: this.taskGap,
        rowPaddingTop: this.rowPaddingTop,
        rowPaddingBottom: this.rowPaddingBottom,
      });
      this.recalculateLayout();
    }

    // 겹그리기 함수가 바뀌면 다시 그린다 — 캔버스에는 늘 같은 함수가 가 있다
    if (changedProperties.has('paintOverlay')) {
      this.canvasEl?.requestRender();
    }

    // 접은 구간 변경
    if (changedProperties.has('foldedTimes') && (this.foldedTimes.length > 0 || !this.viewportManager.timeScale.folded.empty)) {
      this.viewportManager.setFoldedTimes(this.foldedTimes);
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
            .datePosition=${this.datePosition}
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
            .viewportHeight=${this.viewportManager.height}
            .renderRowLabel=${this.renderRowLabel}
            exportparts="row, row-label, row-count"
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
              .overlay=${this.paintOverlay ? this.drawOverlay : null}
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

      this.recalculateLayout();
    } finally {
      this.loading = false;
    }
  }

  /**
   * 왼쪽 줄 목록 — **캔버스의 맥락과 같은 줄**이다. 작업이 있으면 레이아웃의 맥락(= 작업이 있는 값)마다 한 줄이고,
   * `dimensions[].values` 는 그 줄의 이름 · 색을 정하는 이름표일 뿐 작업이 없는 값의 줄을 만들지 않는다(`showEmptyRows` 면 만든다).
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
    if ((this.tasks.length === 0 && !this.showEmptyRows) || !this.activeDimension) {
      this.layoutResult = null;
      this.contextPositions.clear();
      this.contextColors = [];
      this.dimensionValues = this.calculateDimensionValues();
      return;
    }

    // NOTE: visibleRange를 전달하지 않아 모든 Task를 레이아웃
    // 렌더링 시 뷰포트 필터링이 적용됨
    const definedValues = this.dimensions.find(d => d.key === this.activeDimension)?.values ?? [];
    this.layoutResult = this.layoutEngine.layout(
      this.tasks,
      this.activeDimension,
      this.viewportManager.timeScale,
      undefined, // visibleRange
      this.viewportManager.zoomY, // Y축 줌 레벨
      this.locale || this.closest('[lang]')?.getAttribute('lang') || undefined, // 행 묶음의 글자 순서
      definedValues.map(value => value.key),
      this.showEmptyRows,
    );

    // Context 위치 계산 및 색상 정보
    let currentY = 0;
    this.contextPositions.clear();
    this.contextColors = [];

    for (let i = 0; i < this.layoutResult.contexts.length; i++) {
      const context = this.layoutResult.contexts[i];
      const height = context.height;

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

    // 왼쪽 줄은 이 레이아웃의 맥락에서 나온다 — 작업이 줄을 옮기거나 사라지면 함께 바뀐다
    this.dimensionValues = this.calculateDimensionValues();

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
    let maxIdx = scaleOrder.indexOf(this.maxEditScale);
    if (maxIdx < 0) {
      console.warn(`[@iyulab/dimension-timeline] maxEditScale "${this.maxEditScale}" is no scale - set one of ${scaleOrder.join(', ')}; "hour" is used until then`);
      maxIdx = scaleOrder.indexOf('hour');
    }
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
      followers: [],
    };

    this.emit('timeline-drag-start', {
      task,
      mode,
      x,
      y,
    });
  }

  private updateDrag(clientX: number, clientY: number): void {
    const drag = this.dragState;
    if (!drag) return;

    const rect = this.canvasArea?.getBoundingClientRect();
    if (!rect) return;
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    const candidate = this.dragCandidate(drag, x, y);
    const resolution = this.resolveDrag?.(candidate);
    if (resolution !== false) {
      drag.snappedStart = resolution?.start ?? candidate.start;
      drag.snappedEnd = resolution?.end ?? candidate.end;
      drag.currentDimensionValue = resolution?.dimensionValue ?? candidate.dimensionValue;
      drag.followers = resolution?.followers ?? [];
    }

    const box = this.movedBox(drag.task.id, drag.snappedStart, drag.snappedEnd, drag.currentDimensionValue, drag.originalDimensionValue);
    const followers = new Map<string, TaskBox>();
    for (const follower of drag.followers) {
      const place = this.movedBox(follower.id, follower.start, follower.end, follower.dimensionValue);
      if (place) followers.set(follower.id, place);
    }
    this.canvasEl?.setDragging(
      drag.task.id,
      box,
      drag.currentDimensionValue === drag.originalDimensionValue ? null : drag.currentDimensionValue,
      followers,
    );

    this.emit('timeline-drag', {
      task: drag.task,
      mode: drag.mode,
      x,
      y,
      snappedStart: drag.snappedStart,
      snappedEnd: drag.snappedEnd,
      currentDimensionValue: drag.currentDimensionValue,
      followers: drag.followers,
    });
  }

  /** 포인터가 가리키는 자리 — 스냅하고, 옮기는 중이면 받을 수 있는 줄을 따라간다. */
  private dragCandidate(drag: DragState<T>, x: number, y: number): DragCandidate<T> {
    const mode = drag.mode as DragCandidate<T>['mode'];
    const deltaX = x - drag.startX;
    const shifted = (date: Date, edge: 'start' | 'end') => this.viewportManager.xToDate(this.viewportManager.dateToX(date) + deltaX, edge);
    const dimensionValue = mode === 'move' ? this.rowUnder(drag, y) : drag.originalDimensionValue;
    const snap = (date: Date, edge: 'start' | 'end') => this.snapDragDate(date, { task: drag.task, mode, edge, dimensionValue });

    let start = drag.originalStart;
    let end = drag.originalEnd;
    if (mode === 'move') {
      // 옮기는 것은 길이를 바꾸지 않는다 — 시작만 붙이고 끝은 따라간다.
      start = snap(shifted(start, 'start'), 'start');
      end = new Date(start.getTime() + drag.originalEnd.getTime() - drag.originalStart.getTime());
    } else if (mode === 'resize-start') {
      start = snap(shifted(start, 'start'), 'start');
      if (start >= end) start = drag.snappedStart;
    } else {
      end = snap(shifted(end, 'end'), 'end');
      if (end <= start) end = drag.snappedEnd;
    }
    return { task: drag.task, mode, start, end, dimensionValue, originalDimensionValue: drag.originalDimensionValue };
  }

  /** 포인터 아래의 줄 — 앱이 그 줄을 받지 않거나 줄 밖이면 직전 줄에 머문다. */
  private rowUnder(drag: DragState<T>, y: number): string {
    if (!this.canDropInRow) return drag.originalDimensionValue;
    const contentY = y + this.viewportManager.scrollY;
    for (const [value, row] of this.contextPositions) {
      if (contentY < row.y || contentY >= row.y + row.height) continue;
      if (value === drag.originalDimensionValue || this.canDropInRow(drag.task, value)) return value;
    }
    return drag.currentDimensionValue;
  }

  private snapDragDate(date: Date, context: DragSnapContext<T>): Date {
    if (this.snapDate) return this.snapDate(date, context);
    if (this.snapMinutes > 0) {
      // 자정부터 센다 — 시간대가 30분 · 45분 어긋난 곳에서도 눈금이 그 지역의 정각에 선다.
      const midnight = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
      const step = this.snapMinutes * 60_000;
      return new Date(midnight + Math.round((date.getTime() - midnight) / step) * step);
    }
    return snapToUnit(date, this.viewportManager.timeScale.getSnapUnit());
  }

  /** 옮겨 갈 막대의 상자(뷰포트 좌표) — 제 줄에서는 제 높이 자리에, 다른 줄에서는 그 줄의 첫 자리에 선다. */
  private movedBox(taskId: string, start: Date, end: Date, row?: string, home?: string): TaskBox | null {
    const own = this.findLayouted(taskId, home);
    if (!own) return null;
    const target = row !== undefined && row !== own.row ? this.contextPositions.get(row) : undefined;
    const x = this.viewportManager.dateToX(start);
    const y = target ? target.y + this.rowPaddingTop * this.viewportManager.zoomY : own.y;
    return {
      x,
      y: y - this.viewportManager.scrollY,
      width: Math.max(20, this.viewportManager.dateToX(end) - x), // 최소 너비 보장
      height: own.layouted.height,
    };
  }

  /** 놓인 막대 — `row` 를 주면 그 줄의 것, 아니면 처음 만나는 줄의 것(작업은 여러 줄에 설 수 있다). `y` 는 내용 좌표다. */
  private findLayouted(taskId: string, row?: string): { layouted: LayoutedTask<T>; row: string; y: number } | null {
    for (const context of this.layoutResult?.contexts ?? []) {
      if (row !== undefined && context.dimensionValue !== row) continue;
      const layouted = context.tasks.find(({ task }) => task.id === taskId);
      const position = this.contextPositions.get(context.dimensionValue);
      if (layouted && position) return { layouted, row: context.dimensionValue, y: position.y + layouted.y };
    }
    return null;
  }

  private datePosition = (date: Date): number => this.viewportManager.dateToX(date);

  /** 캔버스의 겹그리기 — 앱의 함수에 지금 좌표를 준다. 화면이 다시 그려질 때마다 불린다. */
  private drawOverlay = (ctx: CanvasRenderingContext2D, width: number, height: number): void => {
    const drag = this.dragState;
    this.paintOverlay?.({
      ctx,
      width,
      height,
      dateToX: date => this.viewportManager.dateToX(date),
      rowRect: value => {
        const row = this.contextPositions.get(value);
        return row ? { y: row.y - this.viewportManager.scrollY, height: row.height } : null;
      },
      taskRect: (id, row) => {
        if (drag?.task.id === id && (row === undefined || row === drag.originalDimensionValue)) {
          return this.movedBox(id, drag.snappedStart, drag.snappedEnd, drag.currentDimensionValue, drag.originalDimensionValue);
        }
        const follower = drag?.followers.find(f => f.id === id);
        if (follower) return this.movedBox(id, follower.start, follower.end, follower.dimensionValue, row);
        const own = this.findLayouted(id, row);
        return own && {
          x: own.layouted.x - this.viewportManager.scrollX,
          y: own.y - this.viewportManager.scrollY,
          width: own.layouted.width,
          height: own.layouted.height,
        };
      },
      drag: drag && {
        taskId: drag.task.id,
        start: drag.snappedStart,
        end: drag.snappedEnd,
        dimensionValue: drag.currentDimensionValue,
        followers: drag.followers,
      },
      resolveColor: color => this.canvasEl.resolveColor(color),
    });
  };

  private endDrag(cancelled: boolean): void {
    if (!this.dragState) return;

    const { task, mode, snappedStart, snappedEnd, originalStart, originalEnd,
            originalDimensionValue, currentDimensionValue, followers } = this.dragState;

    this.dragState = null;
    this.canvasEl?.setDragging(null, null);

    const changed = snappedStart.getTime() !== originalStart.getTime() || snappedEnd.getTime() !== originalEnd.getTime() ||
      currentDimensionValue !== originalDimensionValue || followers.length > 0;

    // 누르기만 한 것은 옮긴 것이 아니다
    if (!cancelled && changed) {
      const times = { task, originalStart, originalEnd, newStart: snappedStart, newEnd: snappedEnd, followers };
      const accepted = mode === 'move'
        ? this.emit('timeline-task-move', { ...times, originalDimensionValue, newDimensionValue: currentDimensionValue }, { cancelable: true })
        : this.emit('timeline-task-resize', { ...times, edge: mode === 'resize-start' ? 'start' : 'end' }, { cancelable: true });

      if (accepted) {
        // 이벤트가 취소되지 않았으면 DataSource 업데이트
        this.applyMove(task, snappedStart, snappedEnd, originalDimensionValue, currentDimensionValue);
        for (const follower of followers) {
          const own = this.findLayouted(follower.id);
          if (own) this.applyMove(own.layouted.task, follower.start, follower.end, own.row, follower.dimensionValue ?? own.row);
        }
      }
    }

    this.emit('timeline-drag-end', {
      task,
      mode,
      cancelled,
    });
  }

  private applyMove(task: Task<T>, start: Date, end: Date, from: string, to: string): void {
    void this.dataSource?.update(task.id, {
      start,
      end,
      ...(from === to ? {} : { dimensions: this.movedDimensions(task, from, to) }),
    });
  }

  /** 줄을 옮긴 작업의 값 — 값이 여럿이면 떠난 줄의 값만 바꾸고, «값 없음» 줄로 가면 값을 지운다. */
  private movedDimensions(task: Task<T>, from: string, to: string): Task<T>['dimensions'] {
    const { [this.activeDimension]: value, ...rest } = task.dimensions;
    const kept = Array.isArray(value) ? value.filter(v => v !== from && v !== to) : [];
    const next = to === NO_DIMENSION_VALUE ? kept : Array.isArray(value) ? value.flatMap(v => (v === from ? [to] : v === to ? [] : [v])) : to;
    return next.length === 0 ? rest : { ...rest, [this.activeDimension]: next };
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

  /**
   * Task로 스크롤 — 시작 시각을 `position` 자리로, 줄은 보이지 않을 때만 옮긴다. `'nearest'` 는 시작 시각도 보이지 않을 때만(가운데로) 옮긴다.
   * 선택은 바꾸지 않는다(고르려면 `selectTask`).
   */
  scrollToTask(taskId: string, position: 'start' | 'center' | 'end' | 'nearest' = 'center'): void {
    const task = this.tasks.find(t => t.id === taskId);
    if (!task) return;
    const own = this.findLayouted(taskId);
    if (own) {
      const { scrollX, scrollY, height } = this.viewportManager;
      const bottom = own.y + own.layouted.height;
      const y = own.y < scrollY ? own.y : bottom > scrollY + height ? Math.min(own.y, bottom - height) : scrollY;
      this.viewportManager.setScroll(scrollX, y);
    }
    if (position === 'nearest') {
      const x = this.viewportManager.dateToX(task.start);
      if (x >= 0 && x < this.viewportManager.width) return;
    }
    this.scrollToDate(task.start, position === 'nearest' ? 'center' : position);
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
