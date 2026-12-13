import dayjs, { Dayjs } from 'dayjs';
import isoWeek from 'dayjs/plugin/isoWeek.js';
import type { GanttDependency, GanttDragType, GanttTask, GanttTreeRow } from './types';

dayjs.extend(isoWeek);

const formatters = new Map<string, Intl.DateTimeFormat>();

/**
 * Locale-aware date formatting on native Intl; formatters are cached because constructing one is slow
 */
export function formatDate(
  date: string | Date | Dayjs,
  locale: string,
  options: Intl.DateTimeFormatOptions
): string {
  const key = locale + JSON.stringify(options);
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, options);
    formatters.set(key, formatter);
  }
  return formatter.format(dayjs(date).toDate());
}

/**
 * Convert a date to pixel position relative to timeline start
 */
export function dateToPixel(
  date: string | Date | Dayjs,
  startDate: Dayjs,
  columnWidth: number
): number {
  const d = dayjs(date);
  const diffDays = d.diff(startDate, 'day');
  return diffDays * columnWidth;
}

/**
 * Convert pixel position to date
 */
export function pixelToDate(x: number, startDate: Dayjs, columnWidth: number): Dayjs {
  const days = Math.round(x / columnWidth);
  return startDate.add(days, 'day');
}

/**
 * Snap a value to the nearest grid cell
 */
export function snapToGrid(value: number, gridSize: number): number {
  return Math.round(value / gridSize) * gridSize;
}

/**
 * Calculate pixel width from duration
 */
export function durationToPixels(duration: number, columnWidth: number): number {
  return duration * columnWidth;
}

/**
 * Left/right x of a task's visual: bar edges, or the diamond tips of a milestone.
 * `.milestone` is (rowHeight - 16) * 0.7 square, rotated 45° and centered in a column-wide box,
 * so its tips sit ±(side / √2) from the column center.
 */
export function barAnchors(
  task: Pick<GanttTask, 'type' | 'startDate' | 'duration'>,
  timelineStart: Dayjs,
  columnWidth: number,
  rowHeight: number
): { left: number; right: number } {
  const left = dateToPixel(task.startDate, timelineStart, columnWidth);
  if (task.type === 'milestone') {
    const center = left + columnWidth / 2;
    const diamondHalf = ((rowHeight - 16) * 0.7) / Math.SQRT2;
    return { left: center - diamondHalf, right: center + diamondHalf };
  }
  return { left, right: left + durationToPixels(task.duration, columnWidth) };
}

/**
 * Live edges of a bar dragged by a continuous `deltaX`: a move slides both edges, a resize
 * moves one and never shrinks the bar below one column. Shared by the bar and its arrows,
 * so the two can't drift apart.
 */
export function dragEdges(
  edges: { left: number; right: number },
  type: GanttDragType | null | undefined,
  deltaX: number,
  columnWidth: number
): { left: number; right: number } {
  const { left, right } = edges;
  if (type === 'move') {
    return { left: left + deltaX, right: right + deltaX };
  }
  if (type === 'resize-end') {
    return { left, right: Math.max(left + columnWidth, right + deltaX) };
  }
  if (type === 'resize-start') {
    return { left: Math.min(left + deltaX, right - columnWidth), right };
  }
  return edges;
}

/** Default `isNonWorkingDay`: Saturday and Sunday. */
export function isWeekend(date: Date): boolean {
  const day = date.getDay();
  return day === 0 || day === 6;
}

/**
 * Generate timeline header data for days
 */
export function generateDayHeaders(
  startDate: Dayjs,
  endDate: Dayjs,
  isNonWorkingDay: (date: Date) => boolean = isWeekend
): Array<{ date: Dayjs; label: string; isWeekend: boolean }> {
  const headers: Array<{ date: Dayjs; label: string; isWeekend: boolean }> = [];
  let current = startDate;

  while (current.isBefore(endDate) || current.isSame(endDate, 'day')) {
    headers.push({
      date: current,
      label: current.format('D'),
      isWeekend: isNonWorkingDay(current.toDate()),
    });
    current = current.add(1, 'day');
  }

  return headers;
}

/**
 * First day of the week containing `date`, for a given week start (0 = Sunday, 1 = Monday).
 */
export function startOfWeek(date: Dayjs, weekStart: 0 | 1 = 1): Dayjs {
  return date.subtract((date.day() - weekStart + 7) % 7, 'day').startOf('day');
}

/**
 * Generate week headers
 */
export function generateWeekHeaders(
  startDate: Dayjs,
  endDate: Dayjs,
  weekStart: 0 | 1 = 1,
  locale = 'en'
): Array<{ startDate: Dayjs; endDate: Dayjs; label: string; days: number; weekNumber: number }> {
  const weeks: Array<{
    startDate: Dayjs;
    endDate: Dayjs;
    label: string;
    days: number;
    weekNumber: number;
  }> = [];
  let current = startOfWeek(startDate, weekStart);

  // Inclusive end, like generateDayHeaders: an end on a week start still opens that week.
  while (current.isBefore(endDate) || current.isSame(endDate, 'day')) {
    const weekEnd = current.add(6, 'day').endOf('day');
    const actualEnd = weekEnd.isAfter(endDate) ? endDate : weekEnd;
    const actualStart = current.isBefore(startDate) ? startDate : current;
    const days = actualEnd.diff(actualStart, 'day') + 1;

    // Format label as just month abbreviation
    const label = formatDate(actualStart, locale, { month: 'short' });

    // isoWeek() numbers Monday-based weeks, so a Sunday-start week takes the number
    // of the Monday it contains - otherwise its Sunday would report the previous week.
    const weekNumber = current.add(weekStart === 0 ? 1 : 0, 'day').isoWeek();

    weeks.push({
      startDate: actualStart,
      endDate: actualEnd,
      label,
      days,
      weekNumber,
    });
    current = current.add(1, 'week');
  }

  return weeks;
}

/**
 * Calculate timeline bounds from tasks
 */
export function calculateTimelineBounds(
  tasks: GanttTask[],
  startDate?: Date,
  endDate?: Date,
  padding = 7,
  isNonWorkingDay?: IsNonWorkingDay
): { start: Dayjs; end: Dayjs } {
  // Task/baseline dates are bare "YYYY-MM-DD" strings, parsed by dayjs as local midnight.
  // A `Date` prop is expected to represent local midnight of the intended day (e.g. built
  // with `new Date(year, monthIndex, day)`), but may carry a non-midnight local time
  // (e.g. from `new Date('YYYY-MM-DD')`, which is UTC midnight). Normalize using the Date's
  // own local calendar-day getters so bounds line up with string-based task dates on the
  // same day, regardless of time-of-day drift.
  const normalize = (date: Date) =>
    dayjs(new Date(date.getFullYear(), date.getMonth(), date.getDate()));

  if (startDate && endDate) {
    return { start: normalize(startDate), end: normalize(endDate) };
  }

  if (tasks.length === 0) {
    // Today is only the fallback - an explicitly passed bound always wins. Midnight, like
    // every other bound: dateToPixel truncates, so a time of day shifts dates a column left.
    const today = dayjs().startOf('day');
    return {
      start: startDate ? normalize(startDate) : today.subtract(padding, 'day'),
      end: endDate ? normalize(endDate) : today.add(30 + padding, 'day'),
    };
  }

  // A parent's own dates are ignored - it renders its children's envelope, which the
  // children's own spans already cover. Its baseline is still drawn, so it still counts.
  const parents = new Set(
    buildTaskTree(tasks, new Set())
      .filter((row) => row.hasChildren)
      .map((row) => row.task.id)
  );
  const spans: Array<[startDate: string, duration: number]> = [];
  tasks.forEach((task) => {
    if (!parents.has(task.id)) {
      spans.push([task.startDate, task.duration]);
    }
    if (task.baseline) {
      spans.push([task.baseline.startDate, task.baseline.duration]);
    }
  });

  // Never empty: a parent chain always ends in a leaf.
  let earliest = dayjs(spans[0][0]);
  let latest = getTaskEndDate(spans[0][0], spans[0][1], isNonWorkingDay);
  spans.forEach(([start, duration]) => {
    const spanStart = dayjs(start);
    // getTaskEndDate clamps to ≥ start, so this can never move `latest` backwards.
    const spanEnd = getTaskEndDate(start, duration, isNonWorkingDay);
    if (spanStart.isBefore(earliest)) {
      earliest = spanStart;
    }
    if (spanEnd.isAfter(latest)) {
      latest = spanEnd;
    }
  });

  return {
    start: startDate ? normalize(startDate) : earliest.subtract(padding, 'day'),
    end: endDate ? normalize(endDate) : latest.add(padding, 'day'),
  };
}

/**
 * Format date for display in task list
 */
export function formatTaskDate(date: string | Date | Dayjs, locale = 'en'): string {
  return formatDate(date, locale, { month: 'short', day: 'numeric', year: 'numeric' });
}

/**
 * Working-day calendar: returns true for days nobody works. Every function below takes it
 * as an optional last argument - omitted means calendar-day mode, where every day counts.
 */
export type IsNonWorkingDay = (date: Date) => boolean;

/** Nearest working day at or after (`step` 1) / at or before (`step` -1) `date`. */
function snapToWorkingDay(date: Dayjs, step: 1 | -1, isNonWorkingDay: IsNonWorkingDay): Dayjs {
  let d = date;
  // ponytail: a calendar with no working day at all would loop forever; give up after a year.
  for (let i = 0; i < 366 && isNonWorkingDay(d.toDate()); i++) {
    d = d.add(step, 'day');
  }
  return d;
}

/**
 * Shift a date by `days` working days (negative = backwards). The result is always a
 * working day, so 0 days from a Saturday is the following Monday.
 */
export function addWorkingDays(
  date: Dayjs,
  days: number,
  isNonWorkingDay?: IsNonWorkingDay
): Dayjs {
  if (!isNonWorkingDay) {
    return date.add(days, 'day');
  }
  const step = days < 0 ? -1 : 1;
  let d = snapToWorkingDay(date, step, isNonWorkingDay);
  for (let left = Math.abs(days); left > 0; left--) {
    d = snapToWorkingDay(d.add(step, 'day'), step, isNonWorkingDay);
  }
  return d;
}

/** Working days in `[start, end]`, both inclusive. */
function countWorkingDays(start: Dayjs, end: Dayjs, isNonWorkingDay: IsNonWorkingDay): number {
  let count = 0;
  for (let d = start; !d.isAfter(end); d = d.add(1, 'day')) {
    if (!isNonWorkingDay(d.toDate())) {
      count++;
    }
  }
  return count;
}

/**
 * Calculate end date from start date and duration. Duration is inclusive of the start
 * day; a milestone (duration 0) starts and ends on the same day.
 */
export function getTaskEndDate(
  startDate: string,
  duration: number,
  isNonWorkingDay?: IsNonWorkingDay
): Dayjs {
  return addWorkingDays(dayjs(startDate), Math.max(0, duration - 1), isNonWorkingDay);
}

/**
 * Calendar days a task's bar covers. Equals `duration` in calendar-day mode; with a
 * working-day calendar it also includes the non-working days in between.
 */
export function getTaskSpan(
  startDate: string,
  duration: number,
  isNonWorkingDay?: IsNonWorkingDay
): number {
  if (!isNonWorkingDay || duration <= 0) {
    return duration;
  }
  return getTaskEndDate(startDate, duration, isNonWorkingDay).diff(dayjs(startDate), 'day') + 1;
}

/**
 * New schedule after a move / resize by `days` CALENDAR days (what a pointer drag yields).
 * The one place this math lives: the drag commit, the keyboard move and the live drag
 * label all call it, so what the label shows is what gets committed.
 */
export function shiftTask(
  task: Pick<GanttTask, 'startDate' | 'duration'>,
  action: 'move' | 'resize-start' | 'resize-end',
  days: number,
  isNonWorkingDay?: IsNonWorkingDay
): Pick<GanttTask, 'startDate' | 'duration'> {
  const start = dayjs(task.startDate);
  const format = (d: Dayjs) => d.format('YYYY-MM-DD');

  if (action === 'move') {
    const moved = start.add(days, 'day');
    // Snap in the direction of travel, or a one-day nudge off a Monday would bounce back.
    const snapped = isNonWorkingDay
      ? snapToWorkingDay(moved, days < 0 ? -1 : 1, isNonWorkingDay)
      : moved;
    return { startDate: format(snapped), duration: task.duration };
  }

  if (!isNonWorkingDay) {
    return action === 'resize-end'
      ? { startDate: task.startDate, duration: Math.max(1, task.duration + days) }
      : // resize-start: shift start, keep the right edge (duration shrinks/grows by -days).
        // Like the working-day branch, the start can never pass the end.
        {
          startDate: format(start.add(Math.min(days, task.duration - 1), 'day')),
          duration: Math.max(1, task.duration - days),
        };
  }

  const end = getTaskEndDate(task.startDate, task.duration, isNonWorkingDay);
  if (action === 'resize-end') {
    const newEnd = end.add(days, 'day');
    return {
      startDate: task.startDate,
      duration: Math.max(1, countWorkingDays(start, newEnd, isNonWorkingDay)),
    };
  }
  // resize-start: the end is a working day, so snapping forward can never pass it.
  const moved = start.add(days, 'day');
  const newStart = snapToWorkingDay(moved.isAfter(end) ? end : moved, 1, isNonWorkingDay);
  return {
    startDate: format(newStart),
    duration: Math.max(1, countWorkingDays(newStart, end, isNonWorkingDay)),
  };
}

/** Expand the string shorthand (`'id'` = finish-to-start, no lag) into the full object. */
export function normalizeDependency(
  dependency: string | GanttDependency
): Required<GanttDependency> {
  return typeof dependency === 'string'
    ? { taskId: dependency, type: 'FS', lag: 0 }
    : { taskId: dependency.taskId, type: dependency.type ?? 'FS', lag: dependency.lag ?? 0 };
}

/** Ids of the tasks `task` depends on, whatever shape each dependency is written in. */
function dependencyIds(task: GanttTask | undefined): string[] {
  return (task?.dependencies ?? []).map((dep) => normalizeDependency(dep).taskId);
}

/**
 * True when making `toId` depend on `fromId` would close a dependency cycle - i.e. `fromId`
 * already depends on `toId`, directly or transitively. Self-links count as a cycle. Tolerates
 * an already-cyclic input graph (visited set), unknown ids are ignored.
 */
export function wouldCreateCycle(tasks: GanttTask[], fromId: string, toId: string): boolean {
  if (fromId === toId) {
    return true;
  }
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const visited = new Set<string>();
  const stack = [fromId];
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (id === toId) {
      return true;
    }
    if (visited.has(id)) {
      continue;
    }
    visited.add(id);
    stack.push(...dependencyIds(byId.get(id)));
  }
  return false;
}

/**
 * Task id → parent id, for the links that actually form the tree: unknown and self-referencing
 * ones are dropped, as is every link whose chain of parents loops back on itself.
 */
function getParentLinks(tasks: GanttTask[]): Map<string, string> {
  const ids = new Set(tasks.map((t) => t.id));
  const parentOf = new Map<string, string>();
  tasks.forEach((t) => {
    if (t.parentId && t.parentId !== t.id && ids.has(t.parentId)) {
      parentOf.set(t.id, t.parentId);
    }
  });

  const isCyclic = (id: string): boolean => {
    const seen = new Set<string>([id]);
    let current = parentOf.get(id);
    while (current !== undefined) {
      if (seen.has(current)) {
        return true;
      }
      seen.add(current);
      current = parentOf.get(current);
    }
    return false;
  };
  return new Map(Array.from(parentOf).filter(([id]) => !isCyclic(id)));
}

/**
 * Build the ordered list of visible rows from the flat task list. Depth-first:
 * parent, then its children recursively, stable within siblings by input order.
 * An unknown, self-referencing, or cycle-closing parentId demotes the task to a
 * root (same tolerance as unknown dependency ids in getCriticalPath). Rows inside
 * a collapsed subtree are omitted.
 */
export function buildTaskTree(
  tasks: GanttTask[],
  collapsedIds: Set<string>,
  isNonWorkingDay?: IsNonWorkingDay
): GanttTreeRow[] {
  const parentOf = getParentLinks(tasks);
  const childrenOf = new Map<string, GanttTask[]>();
  const roots: GanttTask[] = [];
  tasks.forEach((t) => {
    const parentId = parentOf.get(t.id);
    if (parentId !== undefined) {
      const children = childrenOf.get(parentId) ?? [];
      children.push(t);
      childrenOf.set(parentId, children);
    } else {
      roots.push(t);
    }
  });

  // Effective schedule: own dates for leaves; subtree envelope + duration-weighted
  // progress for parents. Memoized per task id.
  interface Envelope {
    start: Dayjs;
    end: Dayjs;
    duration: number;
    progress: number;
  }
  const envelopes = new Map<string, Envelope>();
  const getEnvelope = (task: GanttTask): Envelope => {
    const cached = envelopes.get(task.id);
    if (cached) {
      return cached;
    }
    const children = childrenOf.get(task.id) ?? [];
    let env: Envelope;
    if (children.length === 0) {
      const start = dayjs(task.startDate);
      env = {
        start,
        end: start.add(getTaskSpan(task.startDate, task.duration, isNonWorkingDay), 'day'),
        duration: task.duration,
        progress: task.progress,
      };
    } else {
      const childEnvelopes = children.map(getEnvelope);
      let { start, end } = childEnvelopes[0];
      let weighted = 0;
      let total = 0;
      childEnvelopes.forEach((e) => {
        if (e.start.isBefore(start)) {
          start = e.start;
        }
        if (e.end.isAfter(end)) {
          end = e.end;
        }
        weighted += e.progress * e.duration;
        total += e.duration;
      });
      env = {
        start,
        end,
        // `end` is exclusive, hence the day subtracted for the inclusive count.
        duration: isNonWorkingDay
          ? countWorkingDays(start, end.subtract(1, 'day'), isNonWorkingDay)
          : end.diff(start, 'day'),
        progress: total > 0 ? Math.round(weighted / total) : 0,
      };
    }
    envelopes.set(task.id, env);
    return env;
  };

  const rows: GanttTreeRow[] = [];
  const visit = (task: GanttTask, depth: number) => {
    const children = childrenOf.get(task.id) ?? [];
    const env = getEnvelope(task);
    rows.push({
      task,
      depth,
      hasChildren: children.length > 0,
      startDate: env.start.format('YYYY-MM-DD'),
      duration: env.duration,
      span: env.end.diff(env.start, 'day'),
      progress: env.progress,
    });
    if (!collapsedIds.has(task.id)) {
      children.forEach((child) => visit(child, depth + 1));
    }
  };
  roots.forEach((root) => visit(root, 0));
  return rows;
}

/** Task with the row's effective schedule applied (identity for leaves). */
export function getEffectiveTask(row: GanttTreeRow): GanttTask {
  if (!row.hasChildren) {
    return row.task;
  }
  return { ...row.task, startDate: row.startDate, duration: row.duration, progress: row.progress };
}

/**
 * Critical path (CPM) over the dependency graph, honouring each dependency's type and
 * lag; unit is days (working days when the chart counts those - the math is the same);
 * startDate is ignored (durations + graph only). Tasks with zero total slack are critical. Edges that would close a
 * cycle are skipped, unknown dependency ids are ignored. Tasks with children
 * (summary parents) are excluded from the graph entirely.
 */
export function getCriticalPath(tasks: GanttTask[]): Set<string> {
  // Summary parents are excluded from the CPM graph - only leaves carry a real
  // schedule. A dependency edge pointing at a parent id then behaves like an
  // unknown id and is ignored.
  const leafTasks = buildTaskTree(tasks, new Set())
    .filter((row) => !row.hasChildren)
    .map((row) => row.task);

  const byId = new Map(leafTasks.map((t) => [t.id, t]));

  // Reduce to a DAG once (unknown ids and cycle-closing edges dropped) and use the same
  // typed edges for both passes, so earliest/latest finish stay consistent on cyclic input.
  interface Edge extends Required<GanttDependency> {
    to: string;
  }
  const successors = buildSuccessorMap(leafTasks);
  const validTargets = new Map(Array.from(successors, ([id, ids]) => [id, new Set(ids)]));
  const incoming = new Map<string, Edge[]>(leafTasks.map((t) => [t.id, []]));
  const outgoing = new Map<string, Edge[]>(leafTasks.map((t) => [t.id, []]));
  leafTasks.forEach((task) =>
    (task.dependencies ?? []).forEach((raw) => {
      const edge = { ...normalizeDependency(raw), to: task.id };
      if (validTargets.get(edge.taskId)?.has(task.id)) {
        incoming.get(task.id)!.push(edge);
        outgoing.get(edge.taskId)!.push(edge);
      }
    })
  );
  const duration = (id: string) => byId.get(id)!.duration;

  const order = topologicalOrder(leafTasks, successors);
  const earliestFinish = new Map<string, number>();
  let projectEnd = 0;
  for (const id of order) {
    let es = 0;
    for (const edge of incoming.get(id)!) {
      const from =
        earliestFinish.get(edge.taskId)! - (edge.type[0] === 'S' ? duration(edge.taskId) : 0);
      es = Math.max(es, from + edge.lag - (edge.type[1] === 'F' ? duration(id) : 0));
    }
    earliestFinish.set(id, es + duration(id));
    projectEnd = Math.max(projectEnd, es + duration(id));
  }

  const latestFinish = new Map<string, number>();
  for (const id of order.reverse()) {
    let lf = projectEnd;
    for (const edge of outgoing.get(id)!) {
      const to = latestFinish.get(edge.to)! - (edge.type[1] === 'S' ? duration(edge.to) : 0);
      lf = Math.min(lf, to - edge.lag + (edge.type[0] === 'S' ? duration(id) : 0));
    }
    latestFinish.set(id, lf);
  }

  const critical = new Set<string>();
  leafTasks.forEach((t) => {
    if (latestFinish.get(t.id)! === earliestFinish.get(t.id)!) {
      critical.add(t.id);
    }
  });
  return critical;
}

/**
 * Map of task id → ids of tasks that depend on it (successors). Unknown dependency ids
 * are ignored; edges that would close a cycle are skipped, so the result is always a DAG
 * even for cyclic input. Shared by CPM and auto-scheduling.
 */
export function buildSuccessorMap(tasks: GanttTask[]): Map<string, string[]> {
  const predecessors = new Map(tasks.map((t) => [t.id, dependencyIds(t)]));
  const successors = new Map<string, string[]>();
  for (const [id, deps] of predecessors) {
    for (const dep of deps) {
      if (!predecessors.has(dep)) {
        continue;
      }
      const list = successors.get(dep) ?? [];
      list.push(id);
      successors.set(dep, list);
    }
  }

  // Kosaraju's two passes identify all cycle edges in O(tasks + links).
  // Use explicit stacks so a long chain does not exhaust the JS call stack.
  const seen = new Set<string>();
  const finished: string[] = [];
  for (const root of predecessors.keys()) {
    if (seen.has(root)) {
      continue;
    }
    const stack = [{ id: root, index: 0 }];
    seen.add(root);
    while (stack.length) {
      const frame = stack[stack.length - 1];
      const next = successors.get(frame.id)?.[frame.index++];
      if (next === undefined) {
        finished.push(frame.id);
        stack.pop();
      } else if (!seen.has(next)) {
        seen.add(next);
        stack.push({ id: next, index: 0 });
      }
    }
  }
  const component = new Map<string, string>();
  for (const root of finished.reverse()) {
    if (component.has(root)) {
      continue;
    }
    const stack = [root];
    component.set(root, root);
    while (stack.length) {
      for (const dep of predecessors.get(stack.pop()!)!) {
        if (predecessors.has(dep) && !component.has(dep)) {
          component.set(dep, root);
          stack.push(dep);
        }
      }
    }
  }
  for (const [id, list] of successors) {
    const valid = list.filter((to) => component.get(id) !== component.get(to));
    if (valid.length) {
      successors.set(id, valid);
    } else {
      successors.delete(id);
    }
  }
  return successors;
}

function topologicalOrder(tasks: GanttTask[], edges: Map<string, string[]>) {
  const indegree = new Map<string, number>();
  edges.forEach((list) => list.forEach((id) => indegree.set(id, (indegree.get(id) ?? 0) + 1)));
  const order = tasks.filter((t) => !indegree.has(t.id)).map((t) => t.id);
  for (let i = 0; i < order.length; i++) {
    for (const id of edges.get(order[i]) ?? []) {
      const remaining = indegree.get(id)! - 1;
      indegree.set(id, remaining);
      if (remaining === 0) {
        order.push(id);
      }
    }
  }
  return order;
}

/**
 * Auto-scheduling cascade: after `movedTaskId` moved/resized, push every transitive
 * successor later until its dependencies (any type, with lag) hold again. The default
 * scope also repairs unrelated branches for compatibility. Never pulls a
 * task earlier. Only leaves
 * are cascaded - summary parents derive their schedule from children. Returns the input
 * array unchanged when nothing needs to move. Assumes an acyclic dependency graph
 * (guaranteed upstream by wouldCreateCycle); tolerates cyclic input without hanging by
 * cascading only the DAG-reachable, topologically ordered part.
 */
export function applyAutoSchedule<T extends GanttTask>(
  tasks: T[],
  movedTaskId: string,
  isNonWorkingDay?: IsNonWorkingDay,
  scope: 'successors' | 'all' = 'all'
): T[] {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const next = new Map(byId);
  // The same links the rows are rendered from, so a task drawn as a leaf is scheduled as one.
  const parentOf = getParentLinks(tasks);
  const parents = new Set(parentOf.values());
  const children = new Map<string, string[]>();
  // A dependency on one's own ancestor is self-referential (the envelope contains the task)
  // and would close a cycle with the child → parent edges below: ignored.
  const isAncestor = (ancestorId: string, id: string) => {
    for (let p = parentOf.get(id); p !== undefined; p = parentOf.get(p)) {
      if (p === ancestorId) {
        return true;
      }
    }
    return false;
  };

  // Successor edges, plus child → parent: a child is settled before its parent's envelope is
  // read, so before anything that depends on the parent. Ignored dependencies go first: left
  // in, they could close a cycle and take a valid edge down with them.
  const edges = buildSuccessorMap(
    tasks.map((t) => ({
      ...t,
      dependencies: parents.has(t.id)
        ? []
        : t.dependencies?.filter((dep) => !isAncestor(normalizeDependency(dep).taskId, t.id)),
    }))
  );
  parentOf.forEach((parentId, id) => {
    const group = children.get(parentId) ?? [];
    group.push(id);
    children.set(parentId, group);
    edges.set(id, [...(edges.get(id) ?? []), parentId]);
  });

  const order = topologicalOrder(tasks, edges);
  const affected = new Set([movedTaskId]);
  // Once all direct children settle, compute their parent's schedule just once.
  const summaries = new Map<string, GanttTask>();
  const schedule = (id: string) => summaries.get(id) ?? next.get(id);
  let changed = false;
  for (const id of order) {
    const task = next.get(id)!;
    const group = children.get(id);
    if (group) {
      const rows = buildTaskTree(
        [
          { ...task, parentId: undefined },
          ...group.map((child) => ({ ...schedule(child)!, parentId: id })),
        ],
        new Set([id]),
        isNonWorkingDay
      );
      summaries.set(id, getEffectiveTask(rows[0]));
    }
    if (scope === 'successors') {
      if (!affected.has(id)) {
        continue;
      }
      edges.get(id)?.forEach((successor) => affected.add(successor));
    }
    if (group) {
      continue;
    }
    // Earliest allowed start: the latest of what each dependency demands.
    let earliestStart: Dayjs | null = null;
    for (const raw of task.dependencies ?? []) {
      const { taskId, type, lag } = normalizeDependency(raw);
      const dep = isAncestor(taskId, id) ? undefined : schedule(taskId);
      if (!dep) {
        continue;
      }
      // Days are inclusive, so "after the finish" is end + 1 and "before the start" is
      // start - 1: FS start >= end + 1, SS start >= start, FF end >= end, SF end >= start - 1.
      const from =
        type[0] === 'F'
          ? getTaskEndDate(dep.startDate, dep.duration, isNonWorkingDay)
          : dayjs(dep.startDate);
      const offset = lag + (type === 'FS' ? 1 : 0) - (type === 'SF' ? 1 : 0);
      let minStart = addWorkingDays(from, offset, isNonWorkingDay);
      if (type[1] === 'F') {
        // The constraint is on the end: walk back by the task's own length.
        minStart = addWorkingDays(minStart, -Math.max(0, task.duration - 1), isNonWorkingDay);
      }
      if (!earliestStart || minStart.isAfter(earliestStart)) {
        earliestStart = minStart;
      }
    }
    if (!earliestStart) {
      continue;
    }
    if (dayjs(task.startDate).isBefore(earliestStart)) {
      next.set(id, { ...task, startDate: earliestStart.format('YYYY-MM-DD') });
      changed = true;
    }
  }

  return changed ? tasks.map((t) => next.get(t.id) ?? t) : tasks;
}

/**
 * Row range `[first, last)` to render for a scroller of fixed-height rows.
 *
 * Both ends are aligned to blocks of `overscan` rows, with one extra block of slack on each
 * side: the rendered set then only changes every `overscan` rows of scrolling instead of on
 * every scroll event, which is what keeps rows from flickering as they come into view.
 *
 * `viewportHeight <= 0` renders everything rather than nothing. Gantt never hits it: it
 * passes a fallback height until the body is measured.
 */
export function visibleRowRange(
  scrollTop: number,
  viewportHeight: number,
  rowHeight: number,
  rowCount: number,
  overscan = 5
): [number, number] {
  if (viewportHeight <= 0 || rowHeight <= 0) {
    return [0, rowCount];
  }
  const firstVisible = Math.max(0, scrollTop) / rowHeight;
  const lastVisible = (Math.max(0, scrollTop) + viewportHeight) / rowHeight;
  const first = Math.max(0, (Math.floor(firstVisible / overscan) - 1) * overscan);
  const last = Math.min(rowCount, (Math.ceil(lastVisible / overscan) + 1) * overscan);
  return [Math.min(first, last), last];
}
