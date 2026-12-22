import dayjs from 'dayjs';
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import {
  Box,
  createVarsResolver,
  genericFactory,
  getThemeColor,
  useMantineTheme,
  useProps,
  useStyles,
  VisuallyHidden,
} from '@mantine/core';
import { useCallbackRef, useMergedRef, useUncontrolled } from '@mantine/hooks';
import { DependencyLinks } from './DependencyLinks';
import { DragControl } from './DragControl';
import { GanttToolbar } from './GanttToolbar';
import { defaultLabels } from './labels';
import { TaskBar } from './TaskBar';
import { defaultColumns, TaskList } from './TaskList';
import { TimelineGrid } from './TimelineGrid';
import { TimelineHeader } from './TimelineHeader';
import type {
  GanttChange,
  GanttColumn,
  GanttDependencyType,
  GanttDurationUnit,
  GanttFactory,
  GanttProps,
  GanttTask,
} from './types';
import { useGantt } from './use-gantt';
import { useGanttDrag } from './use-gantt-drag';
import { useRowReorder } from './use-row-reorder';
import {
  addWorkingDays,
  barAnchors,
  buildTaskTree,
  calculateTimelineBounds,
  dateToPixel,
  durationToPixels,
  formatTaskDate,
  getCriticalPath,
  getDeadline,
  getEffectiveTask,
  getRowFinish,
  getSlack,
  getTaskEndDate,
  getTaskSpan,
  hasTime,
  isOverdue,
  isScheduled,
  isWeekend,
  normalizeDependency,
  visibleRowRange,
} from './utils';
import classes from './Gantt.module.css';

// Right-side room (in columns) kept ahead of the dragged bar; the END grows dynamically by this much
// so dragging into the future is effectively unbounded.
const DRAG_BUFFER_COLUMNS = 30;

// A mouse pan grabs the pointer only after moving this far, so a click stays a click.
const PAN_CAPTURE_DISTANCE = 3;

// Below task list width + this much, the task list starts collapsed (phones in portrait).
const MIN_TIMELINE_WIDTH = 240;

// Row range to render before the timeline body has been measured (first render, SSR, jsdom).
const UNMEASURED_VIEWPORT_HEIGHT = 1200;

// Horizontal scroll is tracked in steps of this many px, so a pan re-renders only now and then.
const SCROLL_LEFT_STEP = 200;

// How many times narrower than `columnWidth` a column is in each view, and its least width. A week
// of hours has 168 columns, so there the overviews shrink them more.
const VIEW_SCALE = {
  day: { day: [1, 1], week: [2, 14], month: [6, 7] },
  hour: { day: [1, 1], week: [8, 2], month: [32, 0.5] },
} as const;

// Day columns kept rendered on each side of the visible ones.
const DAY_OVERSCAN_PX = 400;

// Stable empty set so the reference doesn't change on every render when the feature is off.
const EMPTY_CRITICAL = new Set<string>();

// Width given to a column that declares none, when the panel width is auto-sized.
const FLEX_COLUMN_WIDTH = 200;

// Floor for a flexible column when an explicit `taskListWidth` would squeeze it.
const FLEX_COLUMN_MIN_WIDTH = 100;

/** Panel width the columns need, giving each flexible (width-less) column `flexWidth`. */
function columnsWidth(columns: GanttColumn[], flexWidth: number) {
  return columns.reduce((sum, col) => sum + (col.width ?? flexWidth), 0);
}

/** Auto-sized when `taskListWidth` is omitted; an explicit value is clamped so the fixed
 *  columns never overflow the panel onto the timeline. */
function resolveTaskListWidth(
  taskListWidth: number | undefined,
  columnsProp: GanttColumn[] | undefined,
  unit: GanttDurationUnit = 'day'
) {
  const columns = columnsProp ?? defaultColumns[unit];
  return taskListWidth === undefined
    ? columnsWidth(columns, FLEX_COLUMN_WIDTH)
    : Math.max(taskListWidth, columnsWidth(columns, FLEX_COLUMN_MIN_WIDTH));
}

const defaultProps: Partial<GanttProps> = {
  columnWidth: 40,
  rowHeight: 44,
  showTitle: false,
  showTodayMarker: true,
  weekStart: 1,
  locale: 'en',
  highlightCriticalPath: false,
  criticalPathColor: 'red',
  showBaselines: true,
  autoSchedule: false,
  showDragLabel: true,
  withLinkDelete: true,
};

const varsResolver = createVarsResolver<GanttFactory>(
  (
    theme,
    {
      columnWidth,
      rowHeight,
      taskListWidth,
      columns,
      criticalPathColor,
      resizableTaskList,
      durationUnit,
    }
  ) => ({
    root: {
      // Same ≥1px floor as effectiveColumnWidth: the day header cells and the day-line mask
      // size themselves from this variable.
      '--gantt-column-width': `${Math.max(columnWidth ?? 40, 1)}px`,
      '--gantt-row-height': `${rowHeight}px`,
      '--gantt-header-height': '50px',
      '--gantt-task-list-width': `${resizableTaskList && taskListWidth !== undefined ? Math.max(100, taskListWidth) : resolveTaskListWidth(taskListWidth, columns, durationUnit)}px`,
      '--gantt-critical-color': getThemeColor(criticalPathColor, theme),
    },
  })
);

export const Gantt = genericFactory<GanttFactory>((_props) => {
  const props = useProps(
    'Gantt',
    defaultProps,
    _props as GanttProps & { ref?: React.Ref<HTMLDivElement> }
  );
  const theme = useMantineTheme();
  const {
    classNames,
    className,
    style,
    styles,
    unstyled,
    vars,
    attributes,
    tasks: tasksProp,
    defaultTasks,
    onTasksChange,
    columns,
    onTaskUpdate,
    onTaskClick,
    onLinkCreate,
    onLinkDelete,
    withLinkDelete,
    durationUnit: unit = 'day',
    snapMinutes = 60,
    columnWidth = 40,
    rowHeight = 44,
    taskListWidth,
    taskListCollapsed,
    defaultTaskListCollapsed,
    onTaskListCollapsedChange,
    showTitle,
    showTodayMarker,
    autoSchedule,
    startDate,
    endDate,
    viewMode: viewModeProp,
    weekStart = 1,
    locale = 'en',
    labels: labelsProp,
    highlightCriticalPath,
    criticalPathColor,
    showBaselines,
    showSlack,
    defaultExpandedIds,
    onToggleExpand,
    scrollTo,
    isNonWorkingDay,
    selectedTaskId: selectedIdProp,
    onSelectedTaskIdChange,
    controller: controllerProp,
    withToolbar,
    history,
    toolbarLabels,
    onViewModeChange,
    resizableColumns,
    resizableTaskList,
    onTaskListWidthChange,
    onColumnResize,
    withTaskDrag = true,
    withTaskResize = true,
    withProgressDrag = false,
    progressStep = 1,
    withLinkCreate = true,
    withRowReorder = false,
    canReorderTask,
    withZoom = true,
    withPan = true,
    highlightHoveredRow = true,
    highlightDependencies,
    canMoveTask,
    canResizeTask,
    canChangeProgress,
    canCreateLink,
    canDeleteLink,
    onBeforeTaskChange,
    onProgressChange,
    renderTaskBar,
    renderTaskTooltip,
    markers,
    readOnly,
    workingDays,
    onColumnWidthChange,
    showDragLabel,
    ref,
    ...others
  } = props;

  const localController = useGantt();
  const controller = controllerProp ?? localController;
  const [viewMode, setViewMode] = useUncontrolled<NonNullable<GanttProps['viewMode']>>({
    value: viewModeProp,
    finalValue: 'day',
    onChange: onViewModeChange,
  });
  useLayoutEffect(() => controller.publish(viewMode, withZoom), [controller, viewMode, withZoom]);
  const [panelWidth, setPanelWidth] = useState<number>();
  const [panelPreview, setPanelPreview] = useState<number | null>(null);
  useEffect(() => setPanelWidth(undefined), [taskListWidth]);
  const listWidth = resizableTaskList
    ? (panelPreview ??
      panelWidth ??
      Math.max(100, taskListWidth ?? resolveTaskListWidth(undefined, columns, unit)))
    : resolveTaskListWidth(taskListWidth, columns, unit);
  const [selectedTaskId, setSelectedId] = useUncontrolled<string | null>({
    value: selectedIdProp,
    finalValue: null,
    onChange: onSelectedTaskIdChange,
  });

  // Ctrl+wheel zoom; null = follow the prop. Reset whenever the prop itself changes.
  const [zoomWidth, setZoomWidth] = useState<number | null>(null);
  const [fit, setFit] = useState<{ base: number; viewMode: typeof viewMode } | null>(null);
  useEffect(() => {
    setZoomWidth(null);
    // A controlled parent can echo the width reported by fitToView.
    setFit((prev) => (prev?.base === columnWidth ? prev : null));
  }, [columnWidth]);
  useEffect(() => setFit(null), [viewMode]);
  const baseColumnWidth = zoomWidth ?? columnWidth;
  const [scale, minColumnWidth] = VIEW_SCALE[unit][viewMode];
  const fitting = fit?.viewMode === viewMode && fit.base === baseColumnWidth;

  const getStyles = useStyles<GanttFactory>({
    name: 'Gantt',
    classes,
    props: { ...props, viewMode, columnWidth: baseColumnWidth, taskListWidth: listWidth },
    className,
    style,
    classNames,
    styles,
    unstyled,
    vars,
    attributes,
    varsResolver,
  });

  // The children are memoized, but getStyles is a new function on every render. They get a
  // wrapper that always calls the latest one and changes identity only with the Styles API
  // inputs: a classNames/styles/theme change re-renders them, a drag or scroll frame does not.
  const getStylesRef = useRef(getStyles);
  getStylesRef.current = getStyles;
  const stableGetStyles = useCallback<typeof getStyles>(
    (...args) => getStylesRef.current(...args),
    [classNames, styles, unstyled, vars, attributes, theme]
  );

  // One step of an edit, in columns.
  const snap = unit === 'hour' ? snapMinutes / 60 : 1;

  // Calculate effective column width based on viewMode
  // Week view: narrower columns to show more days
  // Month view: even narrower to show more time range
  // The minimum also keeps columnWidth={0} from producing division-by-zero (deltaX / width).
  const effectiveColumnWidth = fitting
    ? baseColumnWidth / scale
    : Math.max(baseColumnWidth / scale, minColumnWidth);

  // At overview scales, group labels instead of squeezing one cell per day. Hours go by the scale
  // alone: a zoomed-in week has room for them.
  const dayWidth = effectiveColumnWidth * (unit === 'hour' ? 24 : 1);
  const headerMode =
    unit === 'hour' && effectiveColumnWidth >= 8
      ? 'hour'
      : (fitting || unit === 'hour') && dayWidth < 5
        ? 'month'
        : unit === 'hour'
          ? dayWidth < 20
            ? 'week'
            : 'day'
          : fitting && viewMode === 'day' && dayWidth < 20
            ? 'week'
            : viewMode;

  const labels = useMemo(() => ({ ...defaultLabels, ...labelsProp }), [labelsProp]);

  // Working-day calendar for all schedule math; undefined = durations are calendar days.
  const calendar = workingDays ? (isNonWorkingDay ?? isWeekend) : undefined;

  // Controlled (`tasks` + `onTasksChange`) or uncontrolled (`defaultTasks`) - in controlled
  // mode nothing is stored here, every change goes out through onTasksChange.
  const [tasks, setTasksUnstable] = useUncontrolled<GanttTask[]>({
    value: tasksProp,
    defaultValue: defaultTasks,
    finalValue: [],
    onChange: onTasksChange,
  });
  // useUncontrolled hands out a new setter every render; memoized children need stable callbacks.
  const setTasks = useCallbackRef(
    (next: GanttTask[], operation: Omit<GanttChange, 'updated' | 'previous'>) => {
      // All built-in edits share unchanged task objects, and all but a reorder keep their order.
      const byId = operation.type === 'reorder' ? new Map(tasks.map((t) => [t.id, t])) : null;
      const updated: GanttTask[] = [];
      const previous: GanttTask[] = [];
      next.forEach((task, index) => {
        const before = byId ? byId.get(task.id)! : tasks[index];
        if (
          (byId && task.id === operation.taskId) ||
          (before !== task &&
            (task.startDate !== before.startDate ||
              task.duration !== before.duration ||
              task.progress !== before.progress ||
              task.dependencies !== before.dependencies))
        ) {
          previous.push(before);
          updated.push(task);
        }
      });
      if (!updated.length) {
        return false;
      }
      if (readOnly) {
        return false;
      }
      const direct = tasks.find((task) => task.id === operation.taskId);
      if (!direct) {
        return false;
      }
      if (
        operation.type === 'move' &&
        (direct.locked || !withTaskDrag || canMoveTask?.(direct) === false)
      ) {
        return false;
      }
      if (
        operation.type === 'resize' &&
        (direct.locked || !withTaskResize || canResizeTask?.(direct) === false)
      ) {
        return false;
      }
      if (
        operation.type === 'progress' &&
        (direct.locked || !withProgressDrag || canChangeProgress?.(direct) === false)
      ) {
        return false;
      }
      const change = { ...operation, previous, updated };
      if (
        onBeforeTaskChange &&
        updated.some(
          (nextTask, i) => onBeforeTaskChange({ task: previous[i], nextTask, change }) === false
        )
      ) {
        return false;
      }
      setTasksUnstable(next, change);
      return true;
    }
  );

  const changeProgress = useCallbackRef(
    (id: string, progress: number, source: GanttChange['source']) => {
      const task = tasks.find((t) => t.id === id);
      if (!task || task.progress === progress) {
        return;
      }
      const updated = { ...task, progress };
      if (
        setTasks(
          tasks.map((t) => (t === task ? updated : t)),
          { type: 'progress', taskId: id, source }
        )
      ) {
        onProgressChange?.(updated, progress);
        onTaskUpdate?.(updated);
      }
    }
  );

  // Collapse state (uncontrolled). When defaultExpandedIds is given, every parent
  // not listed starts collapsed; otherwise everything starts expanded.
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => {
    if (!defaultExpandedIds) {
      return new Set();
    }
    const expanded = new Set(defaultExpandedIds);
    return new Set(
      buildTaskTree(tasksProp ?? defaultTasks ?? [], new Set())
        .filter((row) => row.hasChildren && !expanded.has(row.task.id))
        .map((row) => row.task.id)
    );
  });

  // Latest requested set: controller calls made in one handler build on each other before
  // React renders any of them.
  const collapsedRef = useRef(collapsedIds);
  const setExpanded = useCallbackRef((ids: string[], expanded: boolean) => {
    const changed = ids.filter((id) => collapsedRef.current.has(id) === expanded);
    if (!changed.length) {
      return;
    }
    const next = new Set(collapsedRef.current);
    changed.forEach((id) => (expanded ? next.delete(id) : next.add(id)));
    collapsedRef.current = next;
    setCollapsedIds(next);
    changed.forEach((id) => onToggleExpand?.(id, expanded));
  });
  const toggleExpand = useCallback(
    (taskId: string) => setExpanded([taskId], collapsedRef.current.has(taskId)),
    [setExpanded]
  );

  // Visible rows in render order; parents carry their computed envelope schedule.
  // Recomputed only when tasks settle (drag commits) or collapse toggles.
  const rows = useMemo(
    () => buildTaskTree(tasks, collapsedIds, calendar, unit),
    [tasks, collapsedIds, calendar, unit]
  );

  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const related = useMemo(() => {
    if (!highlightDependencies || hoveredId === null) {
      return null;
    }
    const ids = new Set([hoveredId]);
    for (const task of tasks) {
      for (const raw of task.dependencies ?? []) {
        const { taskId } = normalizeDependency(raw);
        if (taskId === hoveredId) {
          ids.add(task.id);
        }
        if (task.id === hoveredId) {
          ids.add(taskId);
        }
      }
    }
    return ids;
  }, [tasks, hoveredId, highlightDependencies]);
  const hover = highlightHoveredRow || highlightDependencies ? setHoveredId : undefined;
  // Critical path (CPM over dependencies) - only recomputed when tasks settle (drag commits),
  // not live during drag.
  const criticalIds = useMemo(
    () => (highlightCriticalPath ? getCriticalPath(tasks) : EMPTY_CRITICAL),
    [highlightCriticalPath, tasks]
  );
  const slack = useMemo(
    () => (showSlack ? getSlack(tasks, calendar, unit) : null),
    [showSlack, tasks, calendar, unit]
  );
  // Screen-reader announcement for drag/keyboard commits.
  const [announcement, setAnnouncement] = useState('');
  // Visible size of the timeline body: the width extends the grid/header to fill the screen
  // even when the tasks span fewer days than the viewport, the height drives row virtualization.
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [scrollTop, setScrollTop] = useState(0);
  const [scrollLeft, setScrollLeft] = useState(0);

  // Task list collapse: the user's (or consumer's) choice wins; until there is one, follow
  // the container width so a phone starts on the timeline instead of a clipped list.
  const [rootWidth, setRootWidth] = useState(0);
  const narrow = rootWidth > 0 && rootWidth < listWidth + MIN_TIMELINE_WIDTH;
  const [collapsedChoice, setCollapsedChoiceUnstable] = useUncontrolled<boolean | undefined>({
    value: taskListCollapsed,
    defaultValue: defaultTaskListCollapsed,
    onChange: onTaskListCollapsedChange as (value: boolean | undefined) => void,
  });
  const setCollapsedChoice = useCallbackRef(setCollapsedChoiceUnstable);
  const listCollapsed = collapsedChoice ?? narrow;
  const toggleListCollapsed = useCallback(
    () => setCollapsedChoice(!listCollapsed),
    [listCollapsed, setCollapsedChoice]
  );

  // Refs for scroll synchronization
  const timelineBodyRef = useRef<HTMLDivElement>(null);
  const taskListBodyRef = useRef<HTMLDivElement>(null);
  const timelineHeaderRef = useRef<HTMLDivElement>(null);
  const timelineContentRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const mergedRootRef = useMergedRef(ref, rootRef);

  // All drag interactions (move / resize / link) on plain pointer events - no @dnd-kit.
  const drag = useGanttDrag({
    tasks,
    commitTasks: setTasks,
    canLink: (from, to, type) =>
      !readOnly && withLinkCreate && !from.locked && canCreateLink?.(from, to, type) !== false,
    columnWidth: effectiveColumnWidth,
    bodyRef: timelineBodyRef,
    contentRef: timelineContentRef,
    onTaskUpdate,
    onLinkCreate,
    autoSchedule,
    isNonWorkingDay: calendar,
    unit,
    snap,
    announce: setAnnouncement,
    labels,
  });
  const active = drag.state;

  const reorder = useRowReorder({
    tasks,
    rows,
    rowHeight,
    bodyRef: taskListBodyRef,
    commitTasks: setTasks,
    canReorder: (task, parent) =>
      !readOnly && withRowReorder && canReorderTask?.(task, parent) !== false,
    expand: (id) => setExpanded([id], true),
    autoSchedule,
    isNonWorkingDay: calendar,
    unit,
    announce: setAnnouncement,
    labels,
  });
  const reorderable = withRowReorder && !readOnly;

  // Clicking a rendered dependency line deletes the link: the target's `dependencies`
  // loses the source id, mirroring how onLinkCreate adds it. Only the clicked type goes -
  // a pair may be tied by several dependencies of different types.
  const handleLinkDelete = useCallback(
    (
      fromTaskId: string,
      toTaskId: string,
      type: GanttDependencyType,
      source: GanttChange['source']
    ) => {
      const from = tasks.find((task) => task.id === fromTaskId);
      const to = tasks.find((task) => task.id === toTaskId);
      // Rechecked here: the answer may have changed since the hit area was rendered.
      if (!from || !to || canDeleteLink?.(from, to, type) === false) {
        return;
      }
      const accepted = setTasks(
        tasks.map((task) =>
          task.id === toTaskId
            ? {
                ...task,
                dependencies: (task.dependencies ?? []).filter((dep) => {
                  const normalized = normalizeDependency(dep);
                  return normalized.taskId !== fromTaskId || normalized.type !== type;
                }),
              }
            : task
        ),
        { type: 'link-delete', source, taskId: toTaskId }
      );
      if (accepted) {
        onLinkDelete?.(fromTaskId, toTaskId, type);
      }
    },
    [tasks, setTasks, onLinkDelete, canDeleteLink]
  );

  // Calculate timeline bounds
  const calculatedBounds = useMemo(
    () => calculateTimelineBounds(tasks, startDate, endDate, undefined, calendar, unit),
    [tasks, startDate, endDate, calendar, unit]
  );

  // Freeze bounds while dragging so the axis doesn't reflow under the cursor. The origin
  // (start) never moves during a drag; only the END grows so dragging into the future has
  // room to auto-scroll into. Computed purely in a memo - no ref writes during render.
  // The 30-day buffer dwarfs typical back-and-forth movement, so letting the end shrink
  // again when the pointer moves left is invisible in practice.
  const bounds = useMemo(() => {
    if (!active || active.type === 'link') {
      return calculatedBounds;
    }
    const task = tasks.find((t) => t.id === active.taskId);
    if (!task) {
      return calculatedBounds;
    }
    const startColumn = dayjs(task.startDate).diff(calculatedBounds.start, unit);
    const endColumn =
      startColumn +
      Math.ceil(getTaskSpan(task.startDate, task.duration, calendar, unit)) +
      Math.round(active.deltaX / effectiveColumnWidth);
    const needed = calculatedBounds.start.add(endColumn + DRAG_BUFFER_COLUMNS, unit);
    if (!needed.isAfter(calculatedBounds.end)) {
      return calculatedBounds;
    }
    return { start: calculatedBounds.start, end: needed };
  }, [calculatedBounds, active, tasks, effectiveColumnWidth, calendar, unit]);

  // Calculate total timeline width, extended to at least fill the visible viewport so
  // there is no empty area to the right of the last column.
  const fillDays =
    effectiveColumnWidth > 0 ? Math.ceil(viewport.width / effectiveColumnWidth - 1e-9) : 0;
  const totalDays = Math.max(bounds.end.diff(bounds.start, unit) + 1, fillDays);
  // Memoized: the header and grid key their column generation on this object's identity.
  const displayEnd = useMemo(
    () => bounds.start.add(totalDays - 1, unit),
    [bounds.start, totalDays, unit]
  );
  const timelineWidth = totalDays * effectiveColumnWidth;

  // Column virtualization for the per-column nodes (header cells, non-working shading), rendered
  // only while columns are wide enough to be told apart. Unmeasured (first render, jsdom): everything.
  const [firstDay, lastDay] =
    headerMode === unit && viewport.width > 0
      ? [
          Math.max(0, Math.floor((scrollLeft - DAY_OVERSCAN_PX) / effectiveColumnWidth)),
          Math.min(
            totalDays,
            Math.ceil(
              (scrollLeft + SCROLL_LEFT_STEP + viewport.width + DAY_OVERSCAN_PX) /
                effectiveColumnWidth
            )
          ),
        ]
      : [0, totalDays];

  // Row virtualization: rows are a fixed height, so the visible slice is pure arithmetic.
  // Both panes render only [firstRow, lastRow); the rest is padding/absolute offset, which
  // keeps scrollHeight - and therefore the scroll sync - unchanged.
  // Before the body is measured assume a tall screen rather than rendering every row: with
  // 1000 tasks an unvirtualized first render costs more than everything that follows.
  const [firstRow, lastRow] = visibleRowRange(
    scrollTop,
    viewport.height || UNMEASURED_VIEWPORT_HEIGHT,
    rowHeight,
    rows.length
  );
  const visibleRows = useMemo(() => rows.slice(firstRow, lastRow), [rows, firstRow, lastRow]);

  // Sync scroll between task list and timeline. The pane written to reports its own scroll event a
  // frame later, when the other one may have moved on: a smooth wheel scroll or the momentum in
  // Firefox and Safari. Writing that old position back would stop it, so the echo is recognized.
  const scrollEchoRef = useRef<{ pane: HTMLElement; top: number } | null>(null);
  const syncScrollTop = useCallback((from: HTMLElement, to: HTMLElement | null) => {
    const echo = scrollEchoRef.current;
    if (echo?.pane === from) {
      scrollEchoRef.current = null;
      if (echo.top === from.scrollTop) {
        return;
      }
    }
    if (to && to.scrollTop !== from.scrollTop) {
      to.scrollTop = from.scrollTop;
      scrollEchoRef.current = { pane: to, top: to.scrollTop };
    }
  }, []);
  const handleTimelineScroll = useCallback(() => {
    const body = timelineBodyRef.current;
    if (!body) {
      return;
    }
    syncScrollTop(body, taskListBodyRef.current);
    // Sync horizontal scroll with header
    if (timelineHeaderRef.current) {
      timelineHeaderRef.current.scrollLeft = body.scrollLeft;
    }
    // Both panes are kept in sync, so the timeline's scrollTop is the single source for
    // the virtualized row range. Snapped to whole rows: nothing rendered changes within a
    // row, so a sub-row (or purely horizontal) scroll must not commit.
    setScrollTop(Math.floor(body.scrollTop / rowHeight) * rowHeight);
    setScrollLeft(Math.floor(body.scrollLeft / SCROLL_LEFT_STEP) * SCROLL_LEFT_STEP);
  }, [rowHeight, syncScrollTop]);

  const handleTaskListScroll = useCallback(() => {
    if (taskListBodyRef.current) {
      syncScrollTop(taskListBodyRef.current, timelineBodyRef.current);
    }
  }, [syncScrollTop]);

  // Measure the timeline body so the grid can be widened to fill the viewport, and the root
  // to tell whether the task list still leaves room for a usable timeline. Layout effect: the
  // guessed row range above is corrected before the first paint.
  useLayoutEffect(() => {
    const node = timelineBodyRef.current;
    const root = rootRef.current;
    if (!node || !root) {
      return undefined;
    }
    setViewport({ width: node.clientWidth, height: node.clientHeight });
    // clientWidth is 0 before layout (and always in jsdom) - that is "unknown", not narrow.
    setRootWidth(root.clientWidth);
    if (typeof ResizeObserver === 'undefined') {
      return undefined;
    }
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (entry.target === root) {
          setRootWidth(width);
        } else {
          setViewport({ width, height });
        }
      }
    });
    observer.observe(node);
    observer.observe(root);
    return () => observer.disconnect();
  }, [listWidth]);

  // Ctrl+wheel zooms the day column width around the cursor. Native listener because React's
  // wheel handler is passive and cannot preventDefault the browser's page zoom.
  const zoomAnchorRef = useRef(0);
  // Wheel zoom not applied yet: the column width is whole pixels, and one event of a trackpad
  // pinch is usually worth less than that.
  const pendingZoomRef = useRef(1);
  const zoom = useCallbackRef((factor: number) => {
    if (!withZoom) {
      return false;
    }
    // Stay on the fitted scale when it falls below the usual mode minimum.
    const next = fitting
      ? Math.min(
          Math.max(200, baseColumnWidth),
          Math.max(Math.min(scale, baseColumnWidth), baseColumnWidth * factor)
        )
      : Math.min(200, Math.max(8, Math.round(baseColumnWidth * factor)));
    if (next === baseColumnWidth) {
      return false;
    }
    setFit(fitting ? { base: next, viewMode } : null);
    setZoomWidth(next);
    onColumnWidthChange?.(next);
    return true;
  });
  useEffect(() => {
    const body = timelineBodyRef.current;
    if (!body) {
      return undefined;
    }
    const onWheel = (e: WheelEvent) => {
      if (!withZoom || !e.ctrlKey) {
        return;
      }
      e.preventDefault();
      // A mouse wheel notch is ~100px (3 lines in Firefox) and zooms by the 10% cap; a pinch
      // sends many small deltas and zooms in proportion to them.
      const delta = e.deltaMode ? e.deltaY * 33 : e.deltaY;
      pendingZoomRef.current = Math.min(
        1.1,
        Math.max(1 / 1.1, pendingZoomRef.current * Math.exp(-delta / 100))
      );
      if (zoom(pendingZoomRef.current)) {
        pendingZoomRef.current = 1;
        zoomAnchorRef.current = e.clientX - body.getBoundingClientRect().left;
      }
    };
    body.addEventListener('wheel', onWheel, { passive: false });
    return () => body.removeEventListener('wheel', onWheel);
  }, [withZoom, zoom]);

  // When the column width changes (zoom, viewMode) keep the date under the zoom anchor
  // (cursor for wheel zoom, left edge otherwise) at the same screen position.
  const prevColumnWidthRef = useRef(effectiveColumnWidth);
  useLayoutEffect(() => {
    const prev = prevColumnWidthRef.current;
    if (prev === effectiveColumnWidth) {
      return;
    }
    prevColumnWidthRef.current = effectiveColumnWidth;
    const body = timelineBodyRef.current;
    if (body) {
      const anchor = zoomAnchorRef.current;
      body.scrollLeft = (body.scrollLeft + anchor) * (effectiveColumnWidth / prev) - anchor;
      // Now, not on the scroll event a frame later: the day columns to render follow it.
      handleTimelineScroll();
    }
    zoomAnchorRef.current = 0;
  }, [effectiveColumnWidth]);

  // Programmatic scroll: on mount and whenever `scrollTo` changes (by value, not identity).
  const scrollToKey =
    scrollTo instanceof Date
      ? scrollTo.getTime()
      : typeof scrollTo === 'object' && scrollTo
        ? `task:${scrollTo.taskId}`
        : scrollTo;
  // Task to scroll to once its collapsed ancestors have expanded.
  const pendingScroll = useRef<string | null>(null);
  const scroll = (scrollTo: GanttProps['scrollTo']) => {
    const body = timelineBodyRef.current;
    if (!scrollTo || !body) {
      return;
    }
    let date: dayjs.Dayjs;
    let rowIndex = -1;
    if (scrollTo === 'today') {
      date = dayjs();
    } else if (scrollTo instanceof Date) {
      date = dayjs(scrollTo);
    } else {
      rowIndex = rows.findIndex((r) => r.task.id === scrollTo.taskId);
      if (rowIndex === -1) {
        return;
      }
      date = dayjs(rows[rowIndex].startDate);
    }
    // A newer request replaces the pending one. A task is kept pending, because the expansion
    // about to render may move its row.
    if (pendingScroll.current !== null) {
      pendingScroll.current = rowIndex === -1 ? null : rows[rowIndex].task.id;
    }
    // One column of context to the left of the target. A task without a usable date has none.
    if (rowIndex === -1 || isScheduled(rows[rowIndex])) {
      body.scrollLeft =
        dateToPixel(date, bounds.start, effectiveColumnWidth, unit) - effectiveColumnWidth;
    }
    if (rowIndex >= 0) {
      // `body.clientHeight`, not `viewport.height`: on mount this render still holds the
      // unmeasured state (0).
      body.scrollTop = Math.max(0, rowIndex * rowHeight - (body.clientHeight - rowHeight) / 2);
    }
    handleTimelineScroll();
  };
  useEffect(() => scroll(scrollTo), [scrollToKey]);

  useLayoutEffect(() => {
    if (pendingScroll.current !== null) {
      scroll({ taskId: pendingScroll.current });
      pendingScroll.current = null;
    }
  }, [rows]);

  const parentIds = () =>
    buildTaskTree(tasks, new Set())
      .filter((row) => row.hasChildren)
      .map((row) => row.task.id);
  const searchCursor = useRef({ query: '', index: -1 });
  React.useImperativeHandle(controller.ref, () => ({
    setViewMode,
    search: (value) => {
      const query = value.trim().toLocaleLowerCase();
      if (!query) {
        setSelectedId(null);
        return true;
      }
      const matches = tasks.filter((t) => t.label.toLocaleLowerCase().includes(query));
      if (!matches.length) {
        return false;
      }
      const index =
        searchCursor.current.query === query
          ? (searchCursor.current.index + 1) % matches.length
          : 0;
      searchCursor.current = { query, index };
      const id = matches[index].id;
      setSelectedId(id);
      controller.scrollToTask(id);
      return true;
    },
    toggleFullscreen: () => {
      const root = rootRef.current;
      if (!root) {
        return;
      }
      const request =
        document.fullscreenElement === root
          ? document.exitFullscreen?.()
          : root.requestFullscreen?.();
      if (!request) {
        setAnnouncement(labels.fullscreenUnavailable ?? 'Fullscreen unavailable');
      }
      request?.catch(() =>
        setAnnouncement(labels.fullscreenUnavailable ?? 'Fullscreen unavailable')
      );
    },
    scrollToToday: () => scroll('today'),
    scrollToDate: (date) => scroll(date),
    scrollToTask: (id) => {
      if (rows.some((row) => row.task.id === id)) {
        scroll({ taskId: id });
        return;
      }
      const byId = new Map(tasks.map((t) => [t.id, t]));
      if (!byId.has(id)) {
        return;
      }
      const ancestors = new Set<string>();
      let parent = byId.get(id)?.parentId;
      while (parent && !ancestors.has(parent)) {
        ancestors.add(parent);
        parent = byId.get(parent)?.parentId;
      }
      pendingScroll.current = id;
      setExpanded([...ancestors], true);
    },
    expandAll: () => setExpanded(parentIds(), true),
    collapseAll: () => setExpanded(parentIds(), false),
    expandTask: (id) => {
      if (parentIds().includes(id)) {
        setExpanded([id], true);
      }
    },
    collapseTask: (id) => {
      if (parentIds().includes(id)) {
        setExpanded([id], false);
      }
    },
    selectTask: (id) => {
      if (tasks.some((t) => t.id === id)) {
        setSelectedId(id);
      }
    },
    clearSelection: () => setSelectedId(null),
    zoomIn: () => zoom(1.1),
    zoomOut: () => zoom(1 / 1.1),
    fitToView: () => {
      if (!withZoom) {
        return;
      }
      const body = timelineBodyRef.current;
      if (!body?.clientWidth) {
        return;
      }
      const days = Math.max(1, calculatedBounds.end.diff(calculatedBounds.start, unit) + 1);
      const width = body.clientWidth / days;
      const base = width * scale;
      zoomAnchorRef.current = 0;
      body.scrollLeft = 0;
      handleTimelineScroll();
      setFit({ base, viewMode });
      setZoomWidth(base);
      onColumnWidthChange?.(base);
    },
  }));

  // Stable so TaskBar's memo comparator can rely on reference equality. That comparator
  // only looks at what a bar draws, so the bar's own `task` can be stale (changed
  // dependencies, baseline, custom fields): hand out the current one.
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const handleTaskClick = useCallback(
    (task: GanttTask) => {
      const row = rowsRef.current.find((r) => r.task.id === task.id);
      onTaskClick?.(row ? getEffectiveTask(row) : task);
    },
    [onTaskClick]
  );

  // Drag-to-pan the timeline with the mouse (the scrollbar is hidden). Editable bars and handles
  // stopPropagation on pointerdown; inert ones (locked, summary, readOnly) let it through, so the
  // pointer is captured only once it really moves - capturing on press would retarget the
  // trailing click to the body and onTaskClick would never fire.
  // Touch/pen keep native scroll+momentum - only mouse lacks a grab affordance.
  // Middle button: hold-and-drag autoscroll (like Windows browsers do natively, but on every
  // platform) - the scroll speed grows with the distance from the press point.
  const panRef = useRef<{
    x: number;
    y: number;
    left: number;
    top: number;
    auto: boolean;
    raf: number | null;
    pointerId: number;
    captured: boolean;
  } | null>(null);
  const autoScrollTick = useCallback(() => {
    const pan = panRef.current;
    const body = timelineBodyRef.current;
    if (!pan?.auto || !body) {
      return;
    }
    // `left`/`top` hold the latest pointer position in auto mode. 8px dead zone, then
    // 1px per frame for every 4px of distance, capped at 30px per frame.
    const speed = (d: number) => Math.sign(d) * Math.min(30, Math.max(0, Math.abs(d) - 8) / 4);
    body.scrollLeft += speed(pan.left - pan.x);
    body.scrollTop += speed(pan.top - pan.y);
    pan.raf = requestAnimationFrame(autoScrollTick);
  }, []);
  // On the document: until it captures, the pan's release can land outside the body.
  const handlePanEnd = useCallback(function end() {
    document.removeEventListener('pointerup', end);
    document.removeEventListener('pointercancel', end);
    if (panRef.current?.raf !== null && panRef.current?.raf !== undefined) {
      cancelAnimationFrame(panRef.current.raf);
    }
    panRef.current = null;
    document.body.style.userSelect = '';
    if (timelineBodyRef.current) {
      timelineBodyRef.current.style.cursor = '';
    }
  }, []);
  const handlePanStart = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const body = timelineBodyRef.current;
      if (e.pointerType !== 'mouse' || !body || (e.button && e.button !== 1)) {
        return;
      }
      e.preventDefault(); // stop text/SVG selection (and the browser's own middle-click behavior)
      const auto = e.button === 1;
      panRef.current = {
        x: e.clientX,
        y: e.clientY,
        left: auto ? e.clientX : body.scrollLeft,
        top: auto ? e.clientY : body.scrollTop,
        auto,
        raf: null,
        pointerId: e.pointerId,
        captured: auto,
      };
      if (auto) {
        body.setPointerCapture?.(e.pointerId);
      }
      body.style.cursor = auto ? 'all-scroll' : 'grabbing';
      document.body.style.userSelect = 'none';
      document.addEventListener('pointerup', handlePanEnd);
      document.addEventListener('pointercancel', handlePanEnd);
      if (auto) {
        panRef.current.raf = requestAnimationFrame(autoScrollTick);
      }
    },
    [autoScrollTick, handlePanEnd]
  );
  const handlePanMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const pan = panRef.current;
    const body = timelineBodyRef.current;
    if (!pan || !body) {
      return;
    }
    if (pan.auto) {
      pan.left = e.clientX;
      pan.top = e.clientY;
      return;
    }
    if (!pan.captured && Math.hypot(e.clientX - pan.x, e.clientY - pan.y) >= PAN_CAPTURE_DISTANCE) {
      pan.captured = true;
      body.setPointerCapture?.(pan.pointerId);
    }
    body.scrollLeft = pan.left - (e.clientX - pan.x);
    body.scrollTop = pan.top - (e.clientY - pan.y);
  }, []);
  // Unmount mid-autoscroll: stop the rAF loop.
  useEffect(() => handlePanEnd, [handlePanEnd]);

  // Keep the viewport visually pinned whenever the timeline origin (bounds.start)
  // shifts - e.g. when bounds re-tighten on drag end. A date sits at pixel
  // (date - start) * columnWidth; if start moves by N days, every position shifts by
  // N * columnWidth, so counter-scroll by the same amount.
  const prevStartRef = useRef(bounds.start);
  useLayoutEffect(() => {
    const prev = prevStartRef.current;
    if (!prev.isSame(bounds.start, unit)) {
      const deltaDays = bounds.start.diff(prev, unit);
      const px = -deltaDays * effectiveColumnWidth;
      if (timelineBodyRef.current) {
        timelineBodyRef.current.scrollLeft += px;
      }
      if (timelineHeaderRef.current) {
        timelineHeaderRef.current.scrollLeft += px;
      }
      handleTimelineScroll();
      prevStartRef.current = bounds.start;
    }
  });

  // Live link-creation line (replaces the old DragOverlay), in content coordinates.
  const linkPreview = useMemo(() => {
    if (active?.type !== 'link' || !active.linkCursor) {
      return null;
    }
    const srcIndex = rows.findIndex((r) => r.task.id === active.taskId);
    if (srcIndex === -1) {
      return null;
    }
    // Anchor on the drawn bar: its calendar span, not its duration.
    const src = { ...getEffectiveTask(rows[srcIndex]), duration: rows[srcIndex].span };
    const x1 = barAnchors(src, bounds.start, effectiveColumnWidth, rowHeight, unit)[
      active.linkFrom === 'start' ? 'left' : 'right'
    ];
    const y1 = srcIndex * rowHeight + rowHeight / 2;
    return { x1, y1, x2: active.linkCursor.x, y2: active.linkCursor.y };
  }, [active, rows, bounds.start, effectiveColumnWidth, rowHeight, unit]);

  // On an hour scale the line moves while the chart is open.
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (unit !== 'hour' || !showTodayMarker) {
      return undefined;
    }
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, [unit, showTodayMarker]);

  // Calculate today line position
  const today = dayjs();
  const todayPosition = dateToPixel(today, bounds.start, effectiveColumnWidth, unit);
  // Whole columns: `today` carries a time of day, the bounds are where columns start.
  const showTodayLine =
    showTodayMarker && !today.isBefore(bounds.start, unit) && !today.isAfter(displayEnd, unit);

  return (
    <Box ref={mergedRootRef} {...getStyles('root')} {...others}>
      {withToolbar && (
        <GanttToolbar
          controller={controller}
          history={readOnly ? undefined : history}
          labels={toolbarLabels}
          {...getStyles('toolbar')}
        />
      )}
      <div {...getStyles('panes')}>
        {/* Left Pane - Task List */}
        <TaskList
          rows={visibleRows}
          listWidth={listWidth}
          resizableColumns={resizableColumns}
          onColumnResize={onColumnResize}
          hoveredId={highlightHoveredRow ? hoveredId : null}
          onHover={hover}
          unit={unit}
          columns={columns}
          locale={locale}
          labels={labels}
          getStyles={stableGetStyles}
          bodyRef={taskListBodyRef}
          onScroll={handleTaskListScroll}
          collapsedIds={collapsedIds}
          onToggleExpand={toggleExpand}
          offsetTop={firstRow * rowHeight}
          contentHeight={rows.length * rowHeight}
          selectedTaskId={selectedTaskId}
          collapsed={listCollapsed}
          onToggleCollapsed={toggleListCollapsed}
          onReorderStart={reorderable ? reorder.startReorder : undefined}
          onReorderStep={reorderable ? reorder.stepReorder : undefined}
          reorderState={reorder.state}
        />

        {resizableTaskList && !listCollapsed && (
          <DragControl
            {...getStyles('panelHandle')}
            role="separator"
            aria-orientation="vertical"
            aria-label={labels.resizePanel}
            value={listWidth}
            min={100}
            max={Math.max(listWidth, (rootWidth || 4096) - MIN_TIMELINE_WIDTH)}
            step={10}
            onPreview={setPanelPreview}
            onChange={(width) => {
              setPanelWidth(width);
              onTaskListWidthChange?.(width);
            }}
          />
        )}
        {/* Right Pane - Timeline */}
        <div {...getStyles('timeline')}>
          <div {...getStyles('timelineHeader')} ref={timelineHeaderRef}>
            <TimelineHeader
              startDate={bounds.start}
              endDate={displayEnd}
              columnWidth={effectiveColumnWidth}
              getStyles={stableGetStyles}
              totalWidth={timelineWidth}
              viewMode={headerMode}
              unit={unit}
              weekStart={weekStart}
              today={today.format(unit === 'hour' ? 'YYYY-MM-DDTHH:00' : 'YYYY-MM-DD')}
              locale={locale}
              labels={labels}
              isNonWorkingDay={isNonWorkingDay}
              firstDay={firstDay}
              lastDay={lastDay}
            />
          </div>

          <div
            {...getStyles('timelineBody')}
            ref={timelineBodyRef}
            onScroll={handleTimelineScroll}
            onPointerDown={withPan ? handlePanStart : undefined}
            onPointerMove={handlePanMove}
          >
            <div
              {...getStyles('timelineContent', {
                style: { width: timelineWidth, height: rows.length * rowHeight },
              })}
              ref={timelineContentRef}
            >
              <TimelineGrid
                startDate={bounds.start}
                endDate={displayEnd}
                columnWidth={effectiveColumnWidth}
                rowCount={rows.length}
                rowHeight={rowHeight}
                getStyles={stableGetStyles}
                viewMode={headerMode}
                unit={unit}
                weekStart={weekStart}
                isNonWorkingDay={isNonWorkingDay}
                firstDay={firstDay}
                lastDay={lastDay}
              />

              {/* Today line */}
              {showTodayLine && (
                <div {...getStyles('todayLine', { style: { left: todayPosition } })} />
              )}

              {markers?.map((marker, index) => {
                const date = dayjs(marker.date);
                if (
                  !date.isValid() ||
                  date.isBefore(bounds.start) ||
                  !date.isBefore(displayEnd.add(1, unit))
                ) {
                  return null;
                }
                return (
                  <div
                    // Markers have no id; date + color can repeat.
                    key={index}
                    {...getStyles('marker', {
                      style: {
                        left: dateToPixel(date, bounds.start, effectiveColumnWidth, unit),
                        ['--marker-color' as string]: getThemeColor(
                          marker.color ?? 'orange',
                          theme
                        ),
                      },
                    })}
                  >
                    {marker.label != null && (
                      <span {...getStyles('markerLabel')}>{marker.label}</span>
                    )}
                  </div>
                );
              })}

              {/* Task rows with bars */}
              {visibleRows.map((row, i) => {
                const index = firstRow + i;
                const task = getEffectiveTask(row);
                const isLocked = readOnly || task.locked;
                const editable = !isLocked && !row.hasChildren;
                const movable = editable && withTaskDrag && canMoveTask?.(task) !== false;
                const linkable = editable && withLinkCreate;
                const overdue = isOverdue(row, unit);
                const deadline = getDeadline(task, unit);
                const slackDays = slack?.get(task.id);
                const finish = getRowFinish(row, unit);
                const notes = [
                  deadline &&
                    labels.deadline?.(
                      formatTaskDate(
                        task.deadline!,
                        locale,
                        unit === 'hour' && hasTime(task.deadline!) ? 'hour' : 'day'
                      ),
                      overdue
                    ),
                  slackDays !== undefined && labels.slack?.(slackDays, unit),
                ]
                  .filter(Boolean)
                  .join(', ');
                const resizable =
                  editable &&
                  task.type !== 'milestone' &&
                  withTaskResize &&
                  canResizeTask?.(task) !== false;
                return (
                  <div
                    key={task.id}
                    {...getStyles('timelineRow', { style: { top: index * rowHeight } })}
                    data-hovered={(highlightHoveredRow && hoveredId === task.id) || undefined}
                    data-related={related?.has(task.id) || undefined}
                    data-dimmed={(related && !related.has(task.id)) || undefined}
                    onMouseEnter={() => hover?.(task.id)}
                    onMouseLeave={() => hover?.(null)}
                    data-first={index === Math.floor(scrollTop / rowHeight) || undefined}
                    title={showTitle && !renderTaskTooltip ? task.label : undefined}
                  >
                    {isScheduled(row) && (
                      <TaskBar
                        task={task}
                        movable={movable}
                        resizable={resizable}
                        linkable={linkable}
                        progressStep={Math.min(100, Math.max(1, Math.round(progressStep) || 1))}
                        changeProgress={
                          editable &&
                          withProgressDrag &&
                          task.type !== 'milestone' &&
                          canChangeProgress?.(task) !== false
                            ? changeProgress
                            : undefined
                        }
                        startDate={bounds.start}
                        columnWidth={effectiveColumnWidth}
                        getStyles={stableGetStyles}
                        span={row.span}
                        isNonWorkingDay={calendar}
                        unit={unit}
                        snap={snap}
                        isSummary={row.hasChildren}
                        isLocked={isLocked}
                        isDragging={active?.taskId === task.id && active.type !== 'link'}
                        isLinking={active?.type === 'link'}
                        linkTargetEnd={
                          active?.dropTarget?.taskId === task.id ? active.dropTarget.end : null
                        }
                        dragType={active?.taskId === task.id ? active.type : null}
                        dragDeltaX={active?.taskId === task.id ? active.deltaX : 0}
                        startDrag={drag.startDrag}
                        startLink={drag.startLink}
                        completeLink={drag.completeLink}
                        didDrag={drag.didDrag}
                        nudge={drag.nudge}
                        locale={locale}
                        labels={labels}
                        notes={notes}
                        isOverdue={overdue}
                        ariaLabel={`${labels.taskBar(
                          task,
                          row.hasChildren
                            ? 'summary'
                            : task.type === 'milestone'
                              ? 'milestone'
                              : 'task',
                          movable || resizable,
                          { movable, resizable, linkable },
                          unit
                        )}${notes && ` ${notes}.`}`}
                        onTaskClick={handleTaskClick}
                        isCritical={criticalIds.has(task.id)}
                        isSelected={task.id === selectedTaskId}
                        renderTaskBar={renderTaskBar}
                        renderTaskTooltip={renderTaskTooltip}
                        showTooltip={showTitle}
                        showDragLabel={showDragLabel}
                      />
                    )}

                    {!!slackDays && (
                      <div
                        {...getStyles('slackBar', {
                          style: {
                            left: dateToPixel(finish, bounds.start, effectiveColumnWidth, unit),
                            // Slack is in working days; the bar covers the days off in between.
                            width: dateToPixel(
                              addWorkingDays(
                                getTaskEndDate(
                                  task.startDate,
                                  task.type === 'milestone' ? 0 : task.duration,
                                  calendar,
                                  unit
                                ),
                                slackDays,
                                calendar,
                                unit
                              ).add(unit === 'day' ? 1 : 0, 'day'),
                              finish,
                              effectiveColumnWidth,
                              unit
                            ),
                          },
                        })}
                      />
                    )}

                    {deadline &&
                      deadline.isAfter(bounds.start) &&
                      !deadline.isAfter(displayEnd.add(1, unit)) && (
                        <div
                          {...getStyles('deadline', {
                            style: {
                              left: dateToPixel(deadline, bounds.start, effectiveColumnWidth, unit),
                            },
                          })}
                          data-overdue={overdue || undefined}
                        />
                      )}

                    {showBaselines && task.baseline && isScheduled(task.baseline) && (
                      <div
                        {...getStyles('baselineBar', {
                          style: {
                            left: dateToPixel(
                              task.baseline.startDate,
                              bounds.start,
                              effectiveColumnWidth,
                              unit
                            ),
                            width: durationToPixels(
                              getTaskSpan(
                                task.baseline.startDate,
                                task.baseline.duration,
                                calendar,
                                unit
                              ),
                              effectiveColumnWidth
                            ),
                          },
                        })}
                        data-task-id={task.id}
                      />
                    )}
                  </div>
                );
              })}

              {/* Dependency arrows + live link line */}
              <DependencyLinks
                rows={rows}
                startDate={bounds.start}
                unit={unit}
                snap={snap}
                columnWidth={effectiveColumnWidth}
                rowHeight={rowHeight}
                getStyles={stableGetStyles}
                activeDragId={active && active.type !== 'link' ? active.taskId : null}
                activeDragType={active && active.type !== 'link' ? active.type : null}
                dragDelta={active && active.type !== 'link' ? active.deltaX : 0}
                linkPreview={linkPreview}
                criticalIds={criticalIds}
                firstRow={firstRow}
                lastRow={lastRow}
                labels={labels}
                highlightedId={highlightDependencies ? hoveredId : null}
                canDeleteLink={canDeleteLink}
                onLinkClick={readOnly || !withLinkDelete ? undefined : handleLinkDelete}
              />
            </div>
          </div>
        </div>
      </div>
      <VisuallyHidden aria-live="polite">{announcement}</VisuallyHidden>
    </Box>
  );
});

Gantt.displayName = 'Gantt';
Gantt.classes = classes;
