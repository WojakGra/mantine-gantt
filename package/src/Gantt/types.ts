import type { ReactNode, Ref } from 'react';
import type { BoxProps, ElementProps, Factory, MantineColor, StylesApiProps } from '@mantine/core';

/** A column in the left-hand task list */
export interface GanttColumn<T extends GanttTask = GanttTask> {
  /** Header label */
  header: ReactNode;
  /**
   * Cell content for a given task; `locale` is the chart's `locale` prop, `row` carries the
   * computed schedule (e.g. `row.span`, the calendar days the bar covers)
   */
  render: (task: T, locale: string, row: GanttTreeRow<T>) => ReactNode;
  /** Fixed column width in px; omit to flex (1fr, 200px when the panel width is auto-sized) */
  width?: number;
}

/**
 * Which ends a dependency ties together, predecessor first: finish-to-start (default),
 * start-to-start, finish-to-finish, start-to-finish.
 */
export type GanttDependencyType = 'FS' | 'SS' | 'FF' | 'SF';

/** What a column, and one unit of `duration`, `lag` and slack stand for */
export type GanttDurationUnit = 'day' | 'hour';

/** A dependency on another task, with an optional type and lag */
export interface GanttDependency {
  /** Id of the predecessor task */
  taskId: string;
  /** Default `'FS'` */
  type?: GanttDependencyType;
  /**
   * Gap in whole days, negative for a lead (overlap). Counts working days when the chart
   * has `workingDays` on, and hours with `durationUnit="hour"`. Default `0`.
   */
  lag?: number;
}

/** A vertical line marking a date on the timeline (deadline, release, sprint end) */
export interface GanttMarker {
  /**
   * Date in ISO format (YYYY-MM-DD, or YYYY-MM-DDTHH:mm with `durationUnit="hour"`); markers
   * outside the timeline are not rendered
   */
  date: string;
  /** Label shown at the top of the line */
  label?: ReactNode;
  /** Line and label color, default `orange` */
  color?: MantineColor;
}

/** Represents a single task in the Gantt chart */
export interface GanttTask {
  /** Unique identifier for the task */
  id: string;
  /** Display name of the task */
  label: string;
  /**
   * Start date in ISO format (YYYY-MM-DD). With an empty or invalid date (or a year below
   * 1000, as sent by a date input while the year is being typed) the task keeps its row in the
   * list but draws no bar. With `durationUnit="hour"` it takes a time: local YYYY-MM-DDTHH:mm,
   * without an offset. That is also the format edits write.
   */
  startDate: string;
  /**
   * Duration in days, or hours (`1.5` = 90 minutes) with `durationUnit="hour"` - only the working ones when the
   * chart has `workingDays` on
   */
  duration: number;
  /** Progress percentage (0-100) */
  progress: number;
  /**
   * Kind of row: a regular schedulable `'task'` (default) or a `'milestone'` - a
   * zero-length marker rendered as a diamond. Milestones cannot be resized (their
   * duration is ignored for rendering) but can be moved and linked like tasks.
   */
  type?: 'task' | 'milestone';
  /**
   * Tasks this task depends on. A plain id is shorthand for a finish-to-start dependency
   * with no lag; use a `GanttDependency` object for another type or a lag.
   */
  dependencies?: (string | GanttDependency)[];
  /** Custom color for the task bar */
  color?: MantineColor;
  /** Id of the parent task; a task that has children renders as a summary bar */
  parentId?: string;
  /**
   * Freeze this task's schedule: no drag, resize, keyboard nudge or outgoing link. It can
   * still be a link target, and `autoSchedule` still shifts it to keep successors valid.
   */
  locked?: boolean;
  /**
   * Last acceptable day in ISO format (YYYY-MM-DD), marked on the row. A task (or a parent, by its
   * children) that ends later is overdue. It is only shown: nothing is moved to meet it. With
   * `durationUnit="hour"` it can have a time; without one it is the end of that day.
   */
  deadline?: string;
  /** Planned (baseline) schedule to compare against the actual bar */
  baseline?: {
    /** Baseline start date in ISO format (YYYY-MM-DD) */
    startDate: string;
    /** Baseline duration in the same unit as the task's */
    duration: number;
  };
}

/** Every text the chart renders or announces; override any of them through `labels` */
export interface GanttLabels<T extends GanttTask = GanttTask> {
  fullscreenUnavailable?: string;
  resizePanel?: string;
  resizeColumn?: (index: number) => string;
  progressSlider?: (label: string) => string;
  /** `aria-label` of a row's reorder handle */
  reorderTask?: (label: string) => string;
  /** Screen-reader announcements after a reorder; `parentLabel` is null at the root level */
  taskReordered?: (label: string, parentLabel: string | null) => string;
  reorderRefused?: string;
  /** Default column headers */
  taskName: string;
  start: string;
  end: string;
  duration: string;
  /** Short duration: the default Duration column and the drag readout */
  days: (count: number) => string;
  /** The same with `durationUnit="hour"` */
  hours?: (count: number) => string;
  /** Week header cell */
  week: (weekNumber: number) => string;
  /** `aria-label` of the task list toggle */
  expandTaskList: string;
  collapseTaskList: string;
  /** `aria-label` of a parent row's chevron */
  expandTask: (label: string) => string;
  collapseTask: (label: string) => string;
  /** `aria-label` of a bar; `editable` is false for summary, locked and read-only bars */
  taskBar: (
    task: T,
    kind: 'task' | 'milestone' | 'summary',
    editable: boolean,
    permissions?: { movable: boolean; resizable: boolean; linkable?: boolean },
    /** The unit of `task.duration` */
    unit?: GanttDurationUnit
  ) => string;
  /**
   * Added to a bar's `aria-label` and default tooltip when the task has a `deadline` (`date` is
   * already formatted), and when the chart has `showSlack`
   */
  deadline?: (date: string, overdue: boolean) => string;
  slack?: (count: number, unit?: GanttDurationUnit) => string;
  /** Screen-reader announcement after a move or resize */
  taskUpdated: (task: T, unit?: GanttDurationUnit) => string;
  /** Screen-reader announcement when a link is refused because it would close a cycle */
  linkCycle: string;
  /** Screen-reader announcement when a link is refused for any other reason */
  linkRefused?: string;
  /** Screen-reader announcements of linking with the keyboard; `end` is where the link leaves */
  linkStarted?: (label: string, end: 'start' | 'end') => string;
  linkCancelled?: string;
  linkCreated?: (fromLabel: string, toLabel: string, type: GanttDependencyType) => string;
  /**
   * `aria-label` of a dependency line; activating the line deletes the link. Include `type`:
   * one pair of tasks can be tied by several links that differ only by it.
   */
  deleteLink: (fromLabel: string, toLabel: string, type: GanttDependencyType) => string;
}

/** A visible row produced by buildTaskTree: the original task plus its effective schedule */
export interface GanttTreeRow<T extends GanttTask = GanttTask> {
  task: T;
  /** Nesting level, 0 for roots */
  depth: number;
  hasChildren: boolean;
  /**
   * Effective start (YYYY-MM-DD): own for leaves, subtree envelope for parents; an empty
   * string for a parent whose children have no valid dates
   */
  startDate: string;
  /** Effective duration in the chart's `durationUnit`: own for leaves, envelope length for parents */
  duration: number;
  /** Calendar days (or hours) the bar covers; differs from `duration` only with `workingDays` */
  span: number;
  /** Effective progress: own for leaves, duration-weighted child average for parents */
  progress: number;
}

export type GanttStylesNames =
  | 'root'
  | 'panes'
  | 'toolbar'
  | 'panelHandle'
  | 'columnHandle'
  | 'progressHandle'
  | 'taskList'
  | 'taskListHeader'
  | 'taskListBody'
  | 'taskListContent'
  | 'taskListRow'
  | 'taskListCell'
  | 'taskListToggle'
  | 'expandChevron'
  | 'reorderHandle'
  | 'dropIndicator'
  | 'timeline'
  | 'timelineHeader'
  | 'timelineHeaderInner'
  | 'timelineHeaderRow'
  | 'timelineHeaderCell'
  | 'weekHeader'
  | 'weekHeaderCell'
  | 'timelineBody'
  | 'timelineContent'
  | 'timelineRow'
  | 'timelineGrid'
  | 'gridLine'
  | 'majorGridLine'
  | 'weekendBackground'
  | 'todayLine'
  | 'marker'
  | 'markerLabel'
  | 'taskBar'
  | 'taskBarLabel'
  | 'taskBarProgress'
  | 'milestone'
  | 'baselineBar'
  | 'slackBar'
  | 'deadline'
  | 'summaryBar'
  | 'resizeHandle'
  | 'resizeHandleLeft'
  | 'linkConnector'
  | 'dragLabel'
  | 'dependencyLinks'
  | 'dependencyLine'
  | 'linkArrow';

export type GanttCssVariables = {
  root:
    | '--gantt-column-width'
    | '--gantt-row-height'
    | '--gantt-header-height'
    | '--gantt-task-list-width'
    | '--gantt-critical-color';
};

export interface GanttTaskRenderContext<T extends GanttTask = GanttTask> {
  /** Effective schedule for summaries, original task for leaves. */
  task: T;
  span: number;
  isSelected: boolean;
  isCritical: boolean;
  /** The task ends after its `deadline`. */
  isOverdue: boolean;
  isDragging: boolean;
  isSummary: boolean;
  isMilestone: boolean;
}

export interface GanttChange<T extends GanttTask = GanttTask> {
  type: 'move' | 'resize' | 'progress' | 'link-create' | 'link-delete' | 'reorder';
  source: 'pointer' | 'keyboard';
  /** Directly edited task (the target for a link). */
  taskId: string;
  /**
   * Changed tasks in list order, including automatic changes. A `'reorder'` always includes the
   * moved task, even when only its place in the list is new.
   */
  updated: T[];
  /** Corresponding tasks before the operation. */
  previous: T[];
}

export interface GanttBaseProps<T extends GanttTask = GanttTask> {
  /** Show the built-in navigation and search toolbar. */
  withToolbar?: boolean;
  /**
   * Add undo and redo buttons to the built-in toolbar. Part of `ganttProps` from
   * `useGanttHistory`; with your own store, pass the four fields yourself. Hidden in `readOnly`.
   */
  history?: import('./use-gantt-history').GanttHistoryControls;
  /** Translations for toolbar buttons and search. */
  toolbarLabels?: Partial<import('./GanttToolbar').GanttToolbarLabels>;
  /** Called when the toolbar changes the controlled view mode. */
  onViewModeChange?: (mode: 'day' | 'week' | 'month') => void;
  /** Allow resizing the left panel. */
  resizableTaskList?: boolean;
  /** Allow dragging column boundaries in the list header. */
  resizableColumns?: boolean;
  /** Report the panel width in pixels. */
  onTaskListWidthChange?: (width: number) => void;
  /** Report the resized column index and width in pixels. */
  onColumnResize?: (index: number, width: number) => void;
  /** Highlight the matching list and timeline rows on hover. Default true. */
  highlightHoveredRow?: boolean;
  /** Emphasize direct predecessors, successors and their links on hover. */
  highlightDependencies?: boolean;
  /** Allow moving bars with pointer or keyboard. Default true. */
  withTaskDrag?: boolean;
  /** Allow resizing bars with pointer or keyboard. Default true. */
  withTaskResize?: boolean;
  /** Enable the progress slider on regular tasks. */
  withProgressDrag?: boolean;
  /** Progress step in percentage points. Default 1. */
  progressStep?: number;
  /**
   * Allow changing the order and the parent of tasks in the task list, by dragging a row's handle
   * or with the arrow keys on it. Reported through `onTasksChange` with change type `'reorder'`:
   * the order of the list and `parentId` change, dates do not (except what `autoSchedule` pushes
   * when the parent changes). Works for `locked` tasks too. Default false.
   */
  withRowReorder?: boolean;
  /**
   * Check a place in the task list before a reorder; `parent` is null at the root level. Places
   * that would close a dependency cycle, and milestones as parents, are always refused.
   */
  canReorderTask?: (task: T, parent: T | null) => boolean;
  /** Allow creating dependency links. Default true. */
  withLinkCreate?: boolean;
  /** Enable zoom and fit controls. Default true. */
  withZoom?: boolean;
  /** Enable mouse drag and middle-button panning. Default true. */
  withPan?: boolean;
  /** Permission for direct moves. */
  canMoveTask?: (task: T) => boolean;
  /** Permission for direct duration edits. */
  canResizeTask?: (task: T) => boolean;
  /** Permission for progress edits. */
  canChangeProgress?: (task: T) => boolean;
  /** Check a link before creation. */
  canCreateLink?: (from: T, to: T, type: GanttDependencyType) => boolean;
  /** Check a link before deletion. */
  canDeleteLink?: (from: T, to: T, type: GanttDependencyType) => boolean;
  /** Return false for any affected task to reject the whole operation synchronously. */
  onBeforeTaskChange?: (context: {
    task: T;
    nextTask: T;
    change: GanttChange<T>;
  }) => boolean | void;
  /** Called after an accepted progress edit. */
  onProgressChange?: (task: T, progress: number) => void;

  /** Connect a controller returned by useGantt. */
  controller?: import('./use-gantt').GanttController;

  /** Custom content inside regular task bars. */
  renderTaskBar?: (context: GanttTaskRenderContext<T>) => ReactNode;

  /** Custom tooltip for any bar. Enables tooltips even without showTitle. */
  renderTaskTooltip?: (context: GanttTaskRenderContext<T>) => ReactNode;

  /** Called when the controller selects a task or clears selection. */
  onSelectedTaskIdChange?: (id: string | null) => void;

  /**
   * Tasks to display - controlled mode. The component keeps no copy of its own: every
   * drag/resize/link/keyboard change is reported through `onTasksChange` and the bars only
   * move once this prop comes back updated.
   */
  tasks?: T[];

  /** Initial tasks - uncontrolled mode. The component owns the task list from then on. */
  defaultTasks?: T[];

  /** Called with the full new task list after any change (drag, resize, link, keyboard) */
  onTasksChange?: (tasks: T[], change: GanttChange<T>) => void;

  /** Columns shown in the left task list. Defaults to Name / Start / End / Duration. */
  columns?: GanttColumn<T>[];

  /** Callback after a direct move, resize or progress edit */
  onTaskUpdate?: (task: T) => void;

  /** Callback when a task is clicked */
  onTaskClick?: (task: T) => void;

  /** Callback when a dependency link is created (fromTaskId, toTaskId, type) */
  onLinkCreate?: (fromTaskId: string, toTaskId: string, type: GanttDependencyType) => void;

  /** Callback when a dependency link is deleted by clicking it (fromTaskId, toTaskId, type) */
  onLinkDelete?: (fromTaskId: string, toTaskId: string, type: GanttDependencyType) => void;

  /**
   * Let the user delete a dependency link by clicking its line, or by focusing it and
   * pressing Delete, Backspace, Enter or Space. `readOnly` turns it off too.
   * <br>Default: `true`
   */
  withLinkDelete?: boolean;

  /**
   * Automatically push dependent tasks later when a task is moved, resized or linked, or gets
   * another parent, so their dependencies (any type, with lag) hold again. Tasks are never pulled earlier. Only leaf
   * tasks move: a dependency on a parent uses the span of its children, while a parent's own
   * dependencies (and a child's dependency on its own parent) are ignored.
   * `true` or `'all'` checks the entire schedule. `'successors'` checks the edited task
   * and its downstream dependencies, including those through a summary.
   * <br>Default: `false`.
   */
  autoSchedule?: boolean | 'successors' | 'all';

  /**
   * What a column stands for, and the unit of `duration`, `baseline.duration`, `lag` and slack.
   * With `'hour'` dates carry a time (`2026-02-02T08:00`, local), edits snap to `snapMinutes` and
   * `isNonWorkingDay` is asked about every quarter of an hour, so it can describe working hours.
   * <br>Default: `'day'`
   */
  durationUnit?: GanttDurationUnit;

  /**
   * Step of moves and resizes with `durationUnit="hour"`, by pointer and keyboard. Below 60,
   * durations can be fractions of an hour: 15 minutes are `0.25`.
   * <br>Default: `60`
   */
  snapMinutes?: 15 | 30 | 60;

  /**
   * Width of each day (or hour) column in pixels
   * <br>Default: `40`
   */
  columnWidth?: number;

  /**
   * Height of each task row in pixels
   * <br>Default: `44`
   */
  rowHeight?: number;

  /**
   * Width of the task list panel in pixels. Omitted: computed from `columns` - fixed columns
   * at their `width`, flexible ones at 200px (so the default set gives 460px). Set it only to
   * override; a narrower value squeezes the flexible column down to 100px, below which the
   * width is clamped so the columns never overflow the panel.
   */
  taskListWidth?: number;

  /**
   * Collapsed state of the task list panel (controlled). Collapsed, the panel shrinks to a
   * narrow strip with the toggle button so the timeline gets the full width.
   */
  taskListCollapsed?: boolean;

  /**
   * Initial collapsed state (uncontrolled). Omitted: the panel follows the container width -
   * collapsed while the chart is too narrow to fit the list plus a usable timeline (phones),
   * until the user toggles it. Pass `false` to opt out of that.
   */
  defaultTaskListCollapsed?: boolean;

  /** Called when the user toggles the task list panel */
  onTaskListCollapsedChange?: (collapsed: boolean) => void;

  /**
   * Start date of the timeline, defaults to earliest task start - 7 days.
   * Interpreted as a local calendar day (its local getFullYear/getMonth/getDate), so
   * construct it with `new Date(year, monthIndex, day)` - or otherwise ensure it is local
   * midnight - rather than `new Date('YYYY-MM-DD')`, which is UTC midnight and can resolve
   * to the previous local day in timezones behind UTC.
   */
  startDate?: Date;

  /**
   * End date of the timeline, defaults to latest task end + 7 days.
   * Interpreted as a local calendar day - see `startDate` for construction guidance.
   */
  endDate?: Date;

  /**
   * View mode: 'day' | 'week' | 'month', default 'day'. With `durationUnit="hour"` the day view
   * has a column per hour, the week and month views show days.
   */
  viewMode?: 'day' | 'week' | 'month';

  /**
   * First day of the week - 0 = Sunday, 1 = Monday, default 1. Drives both the week numbers
   * in the header (ISO numbering) and the week separators in the grid.
   */
  weekStart?: 0 | 1;

  /**
   * BCP 47 locale for month names and dates, e.g. `'de'` or `navigator.language`
   * <br>Default: `'en'`
   */
  locale?: string;

  /**
   * Translations for the texts `locale` does not cover: column headers, the week header,
   * `aria-label`s and screen-reader announcements. Merged over the English defaults. Keep
   * the object stable (module constant or `useMemo`) - a new one re-renders every bar.
   */
  labels?: Partial<GanttLabels<T>>;

  /**
   * Whether to show task titles on hover
   * <br>Default: `false`
   * */
  showTitle?: boolean;

  /**
   * Whether to show today marker line
   * <br>Default: `true`
   * */
  showTodayMarker?: boolean;

  /**
   * Highlight the critical path (CPM over dependencies)
   * <br>Default: `false`
   */
  highlightCriticalPath?: boolean;

  /**
   * Color for critical bars and links
   * <br>Default: `red`
   */
  criticalPathColor?: MantineColor;

  /**
   * Whether to render baseline bars for tasks that define `baseline`
   * <br>Default: `true`
   */
  showBaselines?: boolean;

  /**
   * Draw how far each task can slip at its current dates before it delays the end of the project
   * or breaks a `deadline`
   * <br>Default: `false`
   */
  showSlack?: boolean;

  /** Ids of parents expanded initially; when omitted, all parents start expanded */
  defaultExpandedIds?: string[];

  /** Called when a parent row is expanded or collapsed via its chevron */
  onToggleExpand?: (taskId: string, expanded: boolean) => void;

  /**
   * Scroll the timeline to `'today'`, a date, or a task (`{ taskId }`) - applied on mount
   * and whenever the value changes. A task also scrolls its row into view; a task hidden
   * inside a collapsed parent is ignored (expand it first).
   */
  scrollTo?: 'today' | Date | { taskId: string };

  /**
   * Marks non-working days (shaded columns in the grid/header). With `durationUnit="hour"` it gets
   * the start of every quarter of an hour, so work can start or stop at 16:30.
   * <br>Default: `Saturday and Sunday`
   */
  isNonWorkingDay?: (date: Date) => boolean;

  /**
   * Count `duration`, `baseline.duration` and dependency `lag` in working days, as defined
   * by `isNonWorkingDay`: a 5-day task started on Friday ends the next Thursday, moved
   * tasks snap off non-working days, and `autoSchedule` skips them. With `durationUnit="hour"`
   * the same goes for hours.
   * <br>Default: `false`
   */
  workingDays?: boolean;

  /**
   * Show the snapped start/end readout above a bar while it is dragged
   * <br>Default: `true`
   */
  showDragLabel?: boolean;

  /** Extra vertical date lines next to the today marker */
  markers?: GanttMarker[];

  /**
   * Disable every edit: drag, resize, linking, link deletion and keyboard nudges. Clicks,
   * selection, expand/collapse, scrolling and zoom keep working.
   * <br>Default: `false`
   */
  readOnly?: boolean;

  /** Id of the selected task - its bar and list row get `data-selected` */
  selectedTaskId?: string | null;

  /**
   * Reports the base column width after wheel or controller zoom, including fitToView.
   */
  onColumnWidthChange?: (columnWidth: number) => void;
}

export type GanttFactory = Factory<{
  signature: <T extends GanttTask = GanttTask>(
    props: GanttProps<T> & { ref?: Ref<HTMLDivElement> }
  ) => ReactNode;
  props: GanttProps;
  ref: HTMLDivElement;
  stylesNames: GanttStylesNames;
  vars: GanttCssVariables;
}>;

export interface GanttProps<T extends GanttTask = GanttTask>
  extends
    BoxProps,
    StylesApiProps<GanttFactory>,
    ElementProps<'div', 'onChange'>,
    GanttBaseProps<T> {}

/** The end of a bar a link is tied to */
export type GanttLinkEnd = 'start' | 'end';

/** Kind of drag interaction driven by useGanttDrag */
export type GanttDragType = 'move' | 'resize-end' | 'resize-start' | 'link';
