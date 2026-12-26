/**
 * Dimension Timeline 타입 정의
 */

// ============================================================================
// Task 관련 타입
// ============================================================================

/**
 * Task 상태
 */
export type TaskStatus = 'pending' | 'in-progress' | 'completed' | 'cancelled';

/**
 * Task 데이터 인터페이스
 * @template T - 메타데이터 타입
 */
export interface Task<T = unknown> {
  /** 고유 식별자 */
  id: string;
  /** 시작 시간 */
  start: Date;
  /** 종료 시간 */
  end: Date;
  /** Dimension 값 매핑 (key: dimension 이름, value: dimension 값 또는 배열) */
  dimensions: Record<string, string | string[]>;
  /** 표시 라벨 */
  label?: string;
  /** 색상 (CSS 색상 값) */
  color?: string;
  /** 상태 */
  status?: TaskStatus;
  /** 진행률 (0-100) */
  progress?: number;
  /**
   * 비교 기준 구간(계획 · 약속 · 예약 …) — 같은 줄에 막대 아래 윤곽으로 그려진다. `start` ~ `end` 가 «실제» 이고 `baseline` 이
   * «기준» 이다. 충돌 배치는 막대와 기준 구간의 합집합으로 겹침을 가려, 기준 구간이 옆 줄 작업에 겹쳐 그려지지 않는다.
   */
  baseline?: { start: Date; end: Date };
  /** 사용자 정의 메타데이터 */
  metadata?: T;
}

/**
 * Task 생성 시 필요한 데이터 (id 제외)
 */
export type TaskCreate<T = unknown> = Omit<Task<T>, 'id'>;

/**
 * Task 업데이트 시 변경 가능한 데이터
 */
export type TaskUpdate<T = unknown> = Partial<Omit<Task<T>, 'id'>>;

// ============================================================================
// Dimension 관련 타입
// ============================================================================

/**
 * Dimension 정의
 */
export interface Dimension {
  /** Dimension 식별자 (예: 'project', 'assignee') */
  key: string;
  /** 표시 라벨 */
  label: string;
  /** 아이콘 (선택) */
  icon?: string;
  /** Dimension 값 목록 (선택, 없으면 Task에서 자동 추출) */
  values?: DimensionValue[];
}

/**
 * Dimension 값 정의
 */
export interface DimensionValue {
  /** 값 식별자 */
  key: string;
  /** 표시 라벨 */
  label: string;
  /** 색상 (선택) */
  color?: string;
  /** 아이콘 (선택) */
  icon?: string;
}

// ============================================================================
// 시간 관련 타입
// ============================================================================

/**
 * 시간 범위
 */
export interface TimeRange {
  /** 시작 시간 */
  start: Date;
  /** 종료 시간 */
  end: Date;
}

/**
 * 타임 영역 타입
 */
export type TimeRegionType = 'holiday' | 'work-shift' | 'break' | 'custom';

/**
 * 타임 영역 (공휴일, 근무시간대 등)
 * 세로로 타임라인을 가로지르는 영역
 */
export interface TimeRegion {
  /** 고유 식별자 */
  id: string;
  /** 시작 시간 */
  start: Date;
  /** 종료 시간 */
  end: Date;
  /** 라벨 */
  label?: string;
  /** 영역 타입 */
  type: TimeRegionType;
  /** 배경 색상 */
  color?: string;
  /** 배경 투명도 (0-1) */
  opacity?: number;
  /** 반복 패턴 (선택) - daily, weekly 등 */
  recurring?: 'daily' | 'weekly' | 'monthly' | 'none';
  /** 반복 종료일 (recurring 사용 시) */
  recurringEnd?: Date;
}

/**
 * 시간 스케일 단위
 * 확장된 시간 단위: 30분, 1시간, 6시간, 12시간, 일, 주, 월
 */
export type TimeScaleUnit = '10min' | '30min' | 'hour' | '6hour' | '12hour' | 'day' | 'week' | 'month';

/**
 * 컴포넌트가 스스로 그리는 문구 전부 — 앱이 `labels` 로 일부만 바꿔 넘긴다(넘기지 않은 키는 기본값).
 * 기본값은 `DEFAULT_TIMELINE_LABELS`(영어) — 로캘 문구는 `registerTimelineLabels()` 로 등록한다(한국어 내장).
 */
export interface TimelineLabels {
  /** Dimension 고르기의 머리 */
  dimension: string;
  /** 고른 Dimension 이 없을 때 */
  select: string;
  /** 검색 칸의 접근 가능한 이름 */
  search: string;
  /** 검색 칸 자리표시 */
  searchPlaceholder: string;
  /** 값이 없을 때 */
  empty: string;
  /** 활성 Dimension 에 값이 없는 작업을 모은 줄의 이름 */
  unassigned: string;
  /** 검색 결과가 없을 때 */
  noResults: string;
  /** 확대 · 축소 단추 이름 */
  zoomIn: string;
  zoomOut: string;
  /** 스케일 표시 */
  scales: Record<TimeScaleUnit, string>;
  /** 시간축 눈금 문구 — `primary` 는 위 줄(큰 단위) */
  axisLabel: (date: Date, unit: TimeScaleUnit, primary: boolean) => string;
}

/**
 * 시간 스케일 설정
 */
export interface TimeScaleConfig {
  /** 현재 스케일 단위 */
  unit: TimeScaleUnit;
  /** 단위당 픽셀 수 */
  pixelsPerUnit: number;
  /** 최소 픽셀 수 (줌 아웃 한계) */
  minPixelsPerUnit: number;
  /** 최대 픽셀 수 (줌 인 한계) */
  maxPixelsPerUnit: number;
}

// ============================================================================
// 뷰포트 관련 타입
// ============================================================================

/**
 * 뷰포트 상태
 */
export interface ViewportState {
  /** 보이는 시간 범위 */
  visibleRange: TimeRange;
  /** 스크롤 오프셋 X (픽셀) */
  scrollX: number;
  /** 스크롤 오프셋 Y (픽셀) */
  scrollY: number;
  /** 줌 레벨 (1.0 = 기본) */
  zoom: number;
}

// ============================================================================
// 레이아웃 관련 타입
// ============================================================================

/**
 * 레이아웃된 Task 정보
 */
export interface LayoutedTask<T = unknown> {
  /** 원본 Task 데이터 */
  task: Task<T>;
  /** X 좌표 (픽셀) */
  x: number;
  /** Y 좌표 (픽셀) - Context 내 상대 좌표 */
  y: number;
  /** 너비 (픽셀) */
  width: number;
  /** 높이 (픽셀) */
  height: number;
  /** 할당된 행 번호 (충돌 레이아웃 결과) */
  row: number;
  /** 기준 구간(`task.baseline`)의 X 좌표 · 너비(픽셀) — `x` 와 같은 좌표계 */
  baseline?: { x: number; width: number };
}

/**
 * Context (Dimension 값별 그룹) 레이아웃 정보
 */
export interface ContextLayout {
  /** Dimension 값 */
  dimensionValue: string;
  /** 표시 라벨 */
  label: string;
  /** Y 시작 좌표 (픽셀) */
  y: number;
  /** 전체 높이 (픽셀) */
  height: number;
  /** 행 수 */
  rowCount: number;
  /** 접힘 상태 */
  collapsed: boolean;
}

// ============================================================================
// 히트 테스트 타입
// ============================================================================

/**
 * 히트 테스트 영역 타입
 */
export type HitArea = 'body' | 'resize-start' | 'resize-end' | 'none';

/**
 * 히트 테스트 결과
 */
export interface HitTestResult<T = unknown> {
  /** 히트된 Task (없으면 null) */
  task: Task<T> | null;
  /** 히트된 영역 */
  area: HitArea;
  /** Dimension 값 */
  dimensionValue: string | null;
}

// ============================================================================
// 드래그 관련 타입
// ============================================================================

/**
 * 드래그 모드
 */
export type DragMode = 'move' | 'resize-start' | 'resize-end' | 'none';

/**
 * 드래그 상태
 */
export interface DragState<T = unknown> {
  /** 드래그 중인 Task */
  task: Task<T>;
  /** 드래그 모드 */
  mode: DragMode;
  /** 시작 X 좌표 */
  startX: number;
  /** 시작 Y 좌표 */
  startY: number;
  /** 시작 시 Task 시작 시간 */
  originalStart: Date;
  /** 시작 시 Task 종료 시간 */
  originalEnd: Date;
  /** 시작 시 Dimension 값 */
  originalDimensionValue: string;
  /** 현재 스냅된 시작 시간 */
  snappedStart: Date;
  /** 현재 스냅된 종료 시간 */
  snappedEnd: Date;
  /** 현재 Dimension 값 */
  currentDimensionValue: string;
  /** 함께 움직이는 작업들 */
  followers: DragFollower[];
}

/** 끄는 중의 후보 자리 — `resolveDrag` 가 받는다. 스냅은 이미 거쳤다 */
export interface DragCandidate<T = unknown> {
  /** 끄는 작업(원래 자리 그대로) */
  task: Task<T>;
  /** 옮기는가, 어느 끝을 늘리는가 */
  mode: 'move' | 'resize-start' | 'resize-end';
  /** 놓으면 될 시작 */
  start: Date;
  /** 놓으면 될 끝 */
  end: Date;
  /** 놓으면 될 줄 */
  dimensionValue: string;
  /** 끌기를 시작한 줄 */
  originalDimensionValue: string;
}

/** 끄는 작업을 따라 함께 움직이는 작업의 자리 */
export interface DragFollower {
  /** 작업의 식별자 */
  id: string;
  start: Date;
  end: Date;
  /** 옮겨 갈 줄 — 비우면 제 줄에 있다 */
  dimensionValue?: string;
}

/** `resolveDrag` 의 답 — 준 것만 후보를 고친다. `false` 는 그 자리를 막는다(직전 자리에 머문다) */
export type DragResolution = {
  start?: Date;
  end?: Date;
  dimensionValue?: string;
  /** 함께 움직일 작업들. 매번 전부를 준다 — 빠진 작업은 제자리로 돌아간다 */
  followers?: DragFollower[];
} | false | undefined | void;

/** 캔버스 위에 겹쳐 그리는 함수(`paintOverlay`)가 받는 것 — 좌표는 캔버스의 왼쪽 위에서 잰 CSS 픽셀 */
export interface TimelineOverlay {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  /** 시각의 가로 자리 */
  dateToX(date: Date): number;
  /** 줄의 세로 자리 — 그런 줄이 없으면 `null`. 화면 밖이어도 준다 */
  rowRect(dimensionValue: string): { y: number; height: number } | null;
  /** 작업 막대의 상자 — 끄는 중인 작업과 따라가는 작업은 옮겨 갈 자리. 작업이 여러 줄에 있으면 줄을 준다 */
  taskRect(taskId: string, dimensionValue?: string): { x: number; y: number; width: number; height: number } | null;
  /** 끄는 중이면 지금 후보와 따라가는 작업들 */
  drag: { taskId: string; start: Date; end: Date; dimensionValue: string; followers: readonly DragFollower[] } | null;
  /** `var(--…)` 같은 색 표현을 칠할 색으로 */
  resolveColor(color: string): string;
}
