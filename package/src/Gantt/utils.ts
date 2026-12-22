import dayjs, { Dayjs } from 'dayjs';
import isoWeek from 'dayjs/plugin/isoWeek.js';
import type {
  GanttDependency,
  GanttDragType,
  GanttDurationUnit,
  GanttTask,
  GanttTreeRow,
} from './types';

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
  const parsed = dayjs(date);
  // Intl throws on an invalid date, which would take the whole chart down.
  return parsed.isValid() ? formatter.format(parsed.toDate()) : '';
}

/**
 * False for a task (or baseline) with an empty, malformed or half-typed date: it keeps its row,
 * but has no bar and no say in the timeline bounds. A year being typed into a date input arrives
 * as `0202-...`; taken literally it would stretch the timeline over eighteen centuries.
 */
export function isScheduled({ startDate }: Pick<GanttTask, 'startDate'>): boolean {
  if (/^0\d{3}-/.test(startDate) || !dayjs(startDate).isValid()) {
    return false;
  }
  // dayjs rolls 2026-02-30 over to March 2. Only the day is compared: a zone can shift the rest.
  const day = /^\d{4}-\d\d-\d\d/.exec(startDate)?.[0];
  return !day || dayjs(day).format('YYYY-MM-DD') === day;
}

/** Units from `from` to `to`: whole days, but exact hours, so 9:30 is drawn between two columns. */
function diffUnits(to: Dayjs, from: Dayjs, unit: GanttDurationUnit): number {
  return to.diff(from, unit, unit === 'hour');
}

/**
 * The form dates are stored in, local time without an offset.
 * shortcut: the hour repeated when clocks go back has one spelling, so nothing can start in its
 * second pass; fine unless somebody plans night shifts to the hour.
 */
function toStored(date: Dayjs, unit: GanttDurationUnit): string {
  return date.format(unit === 'hour' ? 'YYYY-MM-DDTHH:mm' : 'YYYY-MM-DD');
}

/**
 * Convert a date to pixel position relative to timeline start
 */
export function dateToPixel(
  date: string | Date | Dayjs,
  startDate: Dayjs,
  columnWidth: number,
  unit: GanttDurationUnit = 'day'
): number {
  return diffUnits(dayjs(date), startDate, unit) * columnWidth;
}

/**
 * Convert pixel position to date
 */
export function pixelToDate(
  x: number,
  startDate: Dayjs,
  columnWidth: number,
  unit: GanttDurationUnit = 'day'
): Dayjs {
  return startDate.add(Math.round(x / columnWidth), unit);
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
 * so its tips sit ±(side / √2) from the column center. On an hour scale a milestone is a moment, so
 * the diamond is centered on it.
 */
export function barAnchors(
  task: Pick<GanttTask, 'type' | 'startDate' | 'duration'>,
  timelineStart: Dayjs,
  columnWidth: number,
  rowHeight: number,
  unit: GanttDurationUnit = 'day'
): { left: number; right: number } {
  const left = dateToPixel(task.startDate, timelineStart, columnWidth, unit);
  if (task.type === 'milestone') {
    const center = left + (unit === 'day' ? columnWidth / 2 : 0);
    const diamondHalf = ((rowHeight - 16) * 0.7) / Math.SQRT2;
    return { left: center - diamondHalf, right: center + diamondHalf };
  }
  return { left, right: left + durationToPixels(task.duration, columnWidth) };
}

/**
 * Live edges of a bar dragged by a continuous `deltaX`: a move slides both edges, a resize
 * moves one and never shrinks the bar below one step (`columnWidth`, or a part of it when edits
 * snap to minutes). Shared by the bar and its arrows,
 * so the two can't drift apart.
 */
export function dragEdges(
  edges: { left: number; right: number },
  type: GanttDragType | null | undefined,
  deltaX: number,
  columnWidth: number
): { left: number; right: number } {
  const { left, right } = edges;
  // A bar shorter than a step stays as it is instead of growing.
  const least = right > left ? Math.min(columnWidth, right - left) : columnWidth;
  if (type === 'move') {
    return { left: left + deltaX, right: right + deltaX };
  }
  if (type === 'resize-end') {
    return { left, right: Math.max(left + least, right + deltaX) };
  }
  if (type === 'resize-start') {
    return { left: Math.min(left + deltaX, right - least), right };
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
 * Calendar days, weeks or months from `start` to `end` (the last column, inclusive), each with the
 * date it starts on and its width in columns. The first and the last one may be partial.
 */
export function calendarCells(
  start: Dayjs,
  end: Dayjs,
  by: 'day' | 'week' | 'month',
  unit: GanttDurationUnit = 'day',
  weekStart: 0 | 1 = 1
): Array<{ date: Dayjs; columns: number }> {
  const cells: Array<{ date: Dayjs; columns: number }> = [];
  const finish = end.add(1, unit);
  for (let date = start; date.isBefore(finish); ) {
    const next = (by === 'week' ? startOfWeek(date, weekStart) : date.startOf(by)).add(1, by);
    cells.push({
      date,
      columns: diffUnits(next.isAfter(finish) ? finish : next, date, unit),
    });
    date = next;
  }
  return cells;
}

/**
 * Hour labels for columns `[first, last)`: every hour, or every 2, 3, 6 or 12 when the columns are
 * too narrow for a label each. Counted from midnight, so the cells don't shift while scrolling.
 */
export function hourCells(
  start: Dayjs,
  first: number,
  last: number,
  columnWidth: number
): Array<{ date: Dayjs; columns: number }> {
  const step = [1, 2, 3, 6, 12].find((hours) => hours * columnWidth >= 40) ?? 12;
  const cells: Array<{ date: Dayjs; columns: number }> = [];
  for (let i = first; i < last; i++) {
    const date = start.add(i, 'hour');
    if (!cells.length || date.hour() % step === 0) {
      cells.push({ date, columns: 0 });
    }
    cells[cells.length - 1].columns++;
  }
  return cells;
}

/**
 * Generate week headers
 */
export function generateWeekHeaders(
  startDate: Dayjs,
  endDate: Dayjs,
  weekStart: 0 | 1 = 1,
  locale = 'en',
  unit: GanttDurationUnit = 'day'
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
    const days = actualEnd.diff(actualStart, unit) + 1;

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
  isNonWorkingDay?: IsNonWorkingDay,
  unit: GanttDurationUnit = 'day'
): { start: Dayjs; end: Dayjs } {
  // Task/baseline dates are bare "YYYY-MM-DD" strings, parsed by dayjs as local midnight.
  // A `Date` prop is expected to represent local midnight of the intended day (e.g. built
  // with `new Date(year, monthIndex, day)`), but may carry a non-midnight local time
  // (e.g. from `new Date('YYYY-MM-DD')`, which is UTC midnight). Normalize using the Date's
  // own local calendar-day getters so bounds line up with string-based task dates on the
  // same day, regardless of time-of-day drift.
  const normalize = (date: Date) =>
    dayjs(new Date(date.getFullYear(), date.getMonth(), date.getDate()));

  // The end is the last column: that day, or its last hour.
  const normalizeEnd = (date: Date) => normalize(date).add(1, 'day').subtract(1, unit);

  if (startDate && endDate) {
    return { start: normalize(startDate), end: normalizeEnd(endDate) };
  }

  // A parent's own dates are ignored - it renders its children's envelope, which the
  // children's own spans already cover. Its baseline is still drawn, so it still counts.
  const parents = new Set(getParentLinks(tasks).values());
  const spans: Array<[start: Dayjs, end: Dayjs]> = [];
  const addSpan = (startDate: string, duration: number) =>
    spans.push([dayjs(startDate), getTaskEndDate(startDate, duration, isNonWorkingDay, unit)]);
  tasks.forEach((task) => {
    if (!parents.has(task.id) && isScheduled(task)) {
      addSpan(task.startDate, task.duration);
    }
    if (task.baseline && isScheduled(task.baseline)) {
      addSpan(task.baseline.startDate, task.baseline.duration);
    }
    const limit = getDeadline(task, unit)?.subtract(1, unit);
    if (limit) {
      spans.push([limit, limit]);
    }
  });

  if (spans.length === 0) {
    // Today is only the fallback - an explicitly passed bound always wins. Midnight, like
    // every other bound: dateToPixel truncates, so a time of day shifts dates a column left.
    const today = dayjs().startOf('day');
    return {
      start: startDate ? normalize(startDate) : today.subtract(padding, unit),
      end: endDate ? normalizeEnd(endDate) : today.add(30 + padding, unit),
    };
  }

  let [earliest, latest] = spans[0];
  spans.forEach(([spanStart, spanEnd]) => {
    if (spanStart.isBefore(earliest)) {
      earliest = spanStart;
    }
    if (spanEnd.isAfter(latest)) {
      latest = spanEnd;
    }
  });

  return {
    // Columns start on full hours, whatever the minutes of the first task.
    start: startDate
      ? normalize(startDate)
      : (unit === 'hour' ? earliest.startOf('hour') : earliest).subtract(padding, unit),
    end: endDate
      ? normalizeEnd(endDate)
      : (unit === 'hour' ? latest.startOf('hour') : latest).add(padding, unit),
  };
}

/**
 * Format date for display in task list. The hour format drops the year to fit the time.
 */
export function formatTaskDate(
  date: string | Date | Dayjs,
  locale = 'en',
  unit: GanttDurationUnit = 'day'
): string {
  return formatDate(
    date,
    locale,
    unit === 'hour'
      ? { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }
      : { month: 'short', day: 'numeric', year: 'numeric' }
  );
}

/**
 * Working-day calendar: returns true for days nobody works. Every function below takes it
 * as an optional argument - omitted means calendar-day mode, where every day counts. With unit
 * `'hour'` it is asked about every quarter of an hour, and "day" in the names below reads "hour".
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

const HOUR = 3_600_000;
// On an hour scale the calendar is asked about every quarter, so work can stop at 16:30.
const SLOTS_PER_HOUR = 4;
const SLOT = HOUR / SLOTS_PER_HOUR;
// Same limit as above: a calendar with no working time at all.
const MAX_IDLE_SLOTS = 366 * 24 * SLOTS_PER_HOUR;

/** Start of the quarter `time` is in. Every time zone is a whole number of quarters off UTC. */
const slotStart = (time: number) => Math.floor(time / SLOT) * SLOT;

/** Move by working time, to the minute. Going forward it may stop right where the work does. */
function addWorkingHours(date: Dayjs, hours: number, isNonWorkingDay?: IsNonWorkingDay): Dayjs {
  let left = Math.abs(Math.round(hours * 60) * 60_000);
  const direction = hours < 0 ? -1 : 1;
  let time = date.valueOf();
  for (let idle = 0; isNonWorkingDay && left > 0 && idle < MAX_IDLE_SLOTS; ) {
    const slot = slotStart(direction === 1 ? time : time - 1);
    const edge = direction === 1 ? slot + SLOT : slot;
    if (isNonWorkingDay(new Date(slot))) {
      time = edge;
      idle++;
    } else {
      const used = Math.min(left, Math.abs(edge - time));
      time += direction * used;
      left -= used;
      idle = 0;
    }
  }
  return dayjs(time + direction * left);
}

const CHUNK = 32;
/**
 * Working steps (days or quarters) in each whole chunk counted so far, by the chunk's first step.
 * Share one only within a single calculation: the calendar may answer differently in the next.
 */
type WorkingChunks = Map<number, number>;

/** Working steps in `[from, to)`. Ranges that overlap share the chunks they both cover. */
function countWorkingSteps(
  from: number,
  to: number,
  isWorking: (step: number) => boolean,
  chunks: WorkingChunks
): number {
  let total = 0;
  for (let i = from; i < to; ) {
    if (i % CHUNK !== 0 || i + CHUNK > to) {
      total += isWorking(i) ? 1 : 0;
      i++;
      continue;
    }
    let count = chunks.get(i);
    if (count === undefined) {
      count = 0;
      for (let step = i; step < i + CHUNK; step++) {
        count += isWorking(step) ? 1 : 0;
      }
      chunks.set(i, count);
    }
    total += count;
    i += CHUNK;
  }
  return total;
}

/** Working hours between two moments; all of them without a calendar. */
function countWorkingHours(
  start: Dayjs,
  end: Dayjs,
  isNonWorkingDay?: IsNonWorkingDay,
  chunks: WorkingChunks = new Map()
): number {
  const time = start.valueOf();
  const last = end.valueOf();
  let total = last - time;
  if (isNonWorkingDay && total <= 0) {
    total = 0;
  } else if (isNonWorkingDay) {
    const isWorking = (slot: number) => !isNonWorkingDay(new Date(slot * SLOT));
    const from = Math.floor(time / SLOT);
    const to = Math.ceil(last / SLOT);
    total = countWorkingSteps(from, to, isWorking, chunks) * SLOT;
    // The first and the last quarter may be covered only in part.
    if (total > 0 && isWorking(from)) {
      total -= time - from * SLOT;
    }
    if (total > 0 && isWorking(to - 1)) {
      total -= to * SLOT - last;
    }
  }
  // 20 minutes is a third of an hour: enough digits to get the minutes back.
  return Math.round((total / HOUR) * 10_000) / 10_000;
}

/** When work resumes: `date` itself during it, else the start of the next working quarter. */
export function nextWorkingTime(date: Dayjs, isNonWorkingDay?: IsNonWorkingDay): Dayjs {
  let slot = slotStart(date.valueOf());
  if (!isNonWorkingDay?.(new Date(slot))) {
    return date;
  }
  for (let i = 0; i < MAX_IDLE_SLOTS && isNonWorkingDay(new Date(slot)); i++) {
    slot += SLOT;
  }
  return dayjs(slot);
}

/** Non-working parts of the column that starts at `date`: `[from, length]` in columns. */
export function getOffParts(
  date: Dayjs,
  isNonWorkingDay: IsNonWorkingDay,
  unit: GanttDurationUnit = 'day'
): Array<[from: number, length: number]> {
  if (unit === 'day') {
    return isNonWorkingDay(date.toDate()) ? [[0, 1]] : [];
  }
  const parts: Array<[from: number, length: number]> = [];
  for (let i = 0; i < SLOTS_PER_HOUR; i++) {
    if (!isNonWorkingDay(new Date(date.valueOf() + i * SLOT))) {
      continue;
    }
    const from = i / SLOTS_PER_HOUR;
    const last = parts.at(-1);
    if (last && last[0] + last[1] === from) {
      last[1] += 1 / SLOTS_PER_HOUR;
    } else {
      parts.push([from, 1 / SLOTS_PER_HOUR]);
    }
  }
  return parts;
}

/** True when nobody works in any of the `hours` from `date` on. */
export function isTimeOff(date: Dayjs, hours: number, isNonWorkingDay: IsNonWorkingDay): boolean {
  for (let i = 0; i < hours * SLOTS_PER_HOUR; i++) {
    if (!isNonWorkingDay(new Date(date.valueOf() + i * SLOT))) {
      return false;
    }
  }
  return true;
}

/**
 * Shift a date by `days` working days (negative = backwards). The result is always a
 * working day, so 0 days from a Saturday is the following Monday. With unit `'hour'` it is the
 * moment that much working time away, which may be the one when the work stops.
 */
export function addWorkingDays(
  date: Dayjs,
  days: number,
  isNonWorkingDay?: IsNonWorkingDay,
  unit: GanttDurationUnit = 'day'
): Dayjs {
  if (unit === 'hour') {
    return addWorkingHours(date, days, isNonWorkingDay);
  }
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
function countWorkingDays(
  start: Dayjs,
  end: Dayjs,
  isNonWorkingDay: IsNonWorkingDay,
  chunks: WorkingChunks = new Map()
): number {
  // Days are numbered in UTC, where each has 24 hours, but the calendar gets local midnight.
  const dayNumber = (d: Dayjs) => Date.UTC(d.year(), d.month(), d.date()) / (24 * HOUR);
  const isWorking = (day: number) => {
    const utc = new Date(day * 24 * HOUR);
    return !isNonWorkingDay(new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate()));
  };
  return countWorkingSteps(dayNumber(start), dayNumber(end) + 1, isWorking, chunks);
}

/**
 * Calculate end date from start date and duration. Duration is inclusive of the start
 * day; a milestone (duration 0) starts and ends on the same day. With unit `'hour'` this is the
 * time the task is over.
 */
export function getTaskEndDate(
  startDate: string,
  duration: number,
  isNonWorkingDay?: IsNonWorkingDay,
  unit: GanttDurationUnit = 'day'
): Dayjs {
  // By the hour a milestone is a moment; by the day it takes its day.
  const steps = Math.max(0, unit === 'hour' ? duration : duration - 1);
  return addWorkingDays(dayjs(startDate), steps, isNonWorkingDay, unit);
}

/**
 * Calendar days a task's bar covers. Equals `duration` in calendar-day mode; with a
 * working-day calendar it also includes the non-working days in between.
 */
export function getTaskSpan(
  startDate: string,
  duration: number,
  isNonWorkingDay?: IsNonWorkingDay,
  unit: GanttDurationUnit = 'day'
): number {
  if (!isNonWorkingDay || duration <= 0) {
    return duration;
  }
  const end = getTaskEndDate(startDate, duration, isNonWorkingDay, unit);
  return diffUnits(end, dayjs(startDate), unit) + (unit === 'day' ? 1 : 0);
}

/** Whole steps in a drag of `deltaX` px, in the chart's unit; `snap` is the length of one step. */
export function snapDelta(deltaX: number, columnWidth: number, snap: number): number {
  return Math.round(deltaX / (columnWidth * snap)) * snap;
}

/** The hour version of `shiftTask`. */
function shiftTaskByHours(
  task: Pick<GanttTask, 'startDate' | 'duration'>,
  action: 'move' | 'resize-start' | 'resize-end',
  hours: number,
  isNonWorkingDay: IsNonWorkingDay | undefined,
  snap: number
): Pick<GanttTask, 'startDate' | 'duration'> {
  const start = dayjs(task.startDate);
  const moved = addWorkingHours(start, hours);

  if (action === 'move') {
    const isOff = (time: number) => !!isNonWorkingDay?.(new Date(slotStart(time)));
    let next = moved;
    // A milestone may also stand right where the work stops.
    if (isOff(moved.valueOf()) && (task.duration > 0 || isOff(moved.valueOf() - 1))) {
      next =
        hours < 0
          ? // Back over the time off, to one step before it.
            addWorkingHours(moved, -snap, isNonWorkingDay)
          : nextWorkingTime(moved, isNonWorkingDay);
    }
    return { startDate: toStored(next, 'hour'), duration: task.duration };
  }

  // Never below one step, but a task that is already shorter doesn't grow when shrunk.
  const least = Math.min(snap, task.duration);
  const end = getTaskEndDate(task.startDate, task.duration, isNonWorkingDay, 'hour');
  if (action === 'resize-end') {
    const duration = countWorkingHours(start, addWorkingHours(end, hours), isNonWorkingDay);
    return { startDate: task.startDate, duration: Math.max(least, duration) };
  }
  // resize-start: keep the end, and stop short of it.
  const latest = addWorkingHours(end, -least, isNonWorkingDay);
  const next = nextWorkingTime(moved.isAfter(latest) ? latest : moved, isNonWorkingDay);
  return {
    startDate: toStored(next, 'hour'),
    duration: countWorkingHours(next, end, isNonWorkingDay),
  };
}

/**
 * New schedule after a move / resize by `days` CALENDAR days (what a pointer drag yields).
 * The one place this math lives: the drag commit, the keyboard move and the live drag
 * label all call it, so what the label shows is what gets committed. `snap` is the length of one
 * step on an hour scale, in hours.
 */
export function shiftTask(
  task: Pick<GanttTask, 'startDate' | 'duration'>,
  action: 'move' | 'resize-start' | 'resize-end',
  days: number,
  isNonWorkingDay?: IsNonWorkingDay,
  unit: GanttDurationUnit = 'day',
  snap = 1
): Pick<GanttTask, 'startDate' | 'duration'> {
  if (unit === 'hour') {
    return shiftTaskByHours(task, action, days, isNonWorkingDay, snap);
  }
  const start = dayjs(task.startDate);
  const format = (d: Dayjs) => toStored(d, 'day');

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

/** Length of a task without children: a milestone has none, whatever its `duration` says. */
const leafDuration = (task: GanttTask) => (task.type === 'milestone' ? 0 : task.duration);

/** Ids of the tasks `task` depends on, whatever shape each dependency is written in. */
function dependencyIds(task: GanttTask | undefined): string[] {
  return (task?.dependencies ?? []).map((dep) => normalizeDependency(dep).taskId);
}

/**
 * True when making `toId` depend on `fromId` would close a dependency cycle - i.e. `fromId`
 * already depends on `toId`, directly or transitively. Depending on a parent means waiting for
 * all of its descendants, so those count too. Self-links count as a cycle. Tolerates an
 * already-cyclic input graph (visited set), unknown ids are ignored.
 */
export function wouldCreateCycle(tasks: GanttTask[], fromId: string, toId: string): boolean {
  if (fromId === toId) {
    return true;
  }
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const { childrenOf, isAncestor } = getHierarchy(tasks);
  const visited = new Set<string>();
  // Same as `visited`, for the pass over a parent's children: the parent itself may have been
  // reached first through a dependency that does not wait for them.
  const expanded = new Set<string>();
  const stack = [{ id: fromId, expand: true }];
  while (stack.length > 0) {
    const { id, expand } = stack.pop()!;
    if (id === toId) {
      return true;
    }
    if (expand && !expanded.has(id)) {
      expanded.add(id);
      childrenOf.get(id)?.forEach((child) => stack.push({ id: child, expand: true }));
    }
    if (visited.has(id)) {
      continue;
    }
    visited.add(id);
    // A parent's own dependencies are ignored by scheduling.
    if (childrenOf.has(id)) {
      continue;
    }
    // A dependency on one's own ancestor is ignored by scheduling: it waits for no one.
    dependencyIds(byId.get(id)).forEach((dep) =>
      stack.push({ id: dep, expand: !isAncestor(dep, id) })
    );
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

/** The tree the rows are rendered from, in the shape the dependency graph functions need. */
function getHierarchy(tasks: GanttTask[]) {
  const parentOf = getParentLinks(tasks);
  const childrenOf = new Map<string, string[]>();
  parentOf.forEach((parentId, id) => {
    const children = childrenOf.get(parentId) ?? [];
    children.push(id);
    childrenOf.set(parentId, children);
  });
  const isAncestor = (ancestorId: string, id: string) => {
    for (let p = parentOf.get(id); p !== undefined; p = parentOf.get(p)) {
      if (p === ancestorId) {
        return true;
      }
    }
    return false;
  };
  return { parentOf, childrenOf, isAncestor };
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
  isNonWorkingDay?: IsNonWorkingDay,
  unit: GanttDurationUnit = 'day',
  chunks: WorkingChunks = new Map()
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
  // null: nothing in the subtree has a usable date (see isScheduled).
  const envelopes = new Map<string, Envelope | null>();
  const getEnvelope = (task: GanttTask): Envelope | null => {
    const cached = envelopes.get(task.id);
    if (cached !== undefined) {
      return cached;
    }
    const children = childrenOf.get(task.id) ?? [];
    const childEnvelopes = children.map(getEnvelope).filter((e) => e !== null);
    let env: Envelope | null;
    if (children.length ? !childEnvelopes.length : !isScheduled(task)) {
      env = null;
    } else if (children.length === 0) {
      const start = dayjs(task.startDate);
      env = {
        start,
        end: start.add(
          getTaskSpan(task.startDate, leafDuration(task), isNonWorkingDay, unit),
          unit
        ),
        duration: leafDuration(task),
        progress: task.progress,
      };
    } else {
      let { start, end } = childEnvelopes[0];
      let weighted = 0;
      let total = 0;
      childEnvelopes.forEach((e) => {
        if (e.start.isBefore(start)) {
          start = e.start;
        }
        // A zero-length milestone is still drawn in the column of its day (not of its hour).
        const drawnEnd = unit === 'hour' || e.end.isAfter(e.start) ? e.end : e.start.add(1, 'day');
        if (drawnEnd.isAfter(end)) {
          end = drawnEnd;
        }
        weighted += e.progress * e.duration;
        total += e.duration;
      });
      env = {
        start,
        end,
        // `end` is exclusive, hence the day subtracted for the inclusive count.
        duration:
          unit === 'hour'
            ? countWorkingHours(start, end, isNonWorkingDay, chunks)
            : isNonWorkingDay
              ? countWorkingDays(start, end.subtract(1, 'day'), isNonWorkingDay, chunks)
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
      startDate: env ? toStored(env.start, unit) : children.length ? '' : task.startDate,
      duration: env ? env.duration : children.length ? 0 : task.duration,
      span: env ? diffUnits(env.end, env.start, unit) : 0,
      progress: env ? env.progress : children.length ? 0 : task.progress,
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

/** Where a row's bar ends, exclusive; a milestone takes its whole day, or a moment by the hour. */
export function getRowFinish(row: GanttTreeRow, unit: GanttDurationUnit = 'day'): Dayjs {
  const span = row.task.type === 'milestone' && !row.hasChildren ? 0 : row.span;
  return dayjs(row.startDate).add(Math.max(unit === 'day' ? 1 : 0, span), unit);
}

/** True for a date written with a time of day. */
export const hasTime = (date: string) => /\d:\d/.test(date);

/**
 * The moment a task's `deadline` passes: the end of that day, or the given time on an hour scale.
 * Null without a usable deadline.
 */
export function getDeadline(
  { deadline }: Pick<GanttTask, 'deadline'>,
  unit: GanttDurationUnit = 'day'
): Dayjs | null {
  if (deadline === undefined || !isScheduled({ startDate: deadline })) {
    return null;
  }
  const date = dayjs(deadline);
  return unit === 'hour' && hasTime(deadline) ? date : date.startOf('day').add(1, 'day');
}

/** True when the row ends after its task's `deadline`, the last acceptable day. */
export function isOverdue(row: GanttTreeRow, unit: GanttDurationUnit = 'day'): boolean {
  const deadline = getDeadline(row.task, unit);
  return (
    deadline !== null &&
    isScheduled(row) &&
    getRowFinish(row, unit).isAfter(deadline, unit === 'day' ? 'day' : 'minute')
  );
}

/** Half-open: `finish` is the first day (or hour) after the task. */
interface CpmSpan {
  start: number;
  finish: number;
}

/**
 * Both passes of the critical path method over the dependency graph, honouring each dependency's
 * type and lag. Without `actual`, every task starts as early as its dependencies allow; with it,
 * tasks stay where they are and only the latest dates are computed (tasks missing from
 * `actual.starts` are left out).
 *
 * Edges that would close a cycle are skipped, unknown dependency ids are ignored. As in
 * auto-scheduling, a parent stands for the span of its children: a dependency on it waits for
 * them, and its own dependencies are ignored, as is a child's dependency on its own ancestor.
 */
function computeCpm(
  tasks: GanttTask[],
  actual?: { starts: Map<string, number>; limits: Map<string, number>; minLength: number }
) {
  const { parentOf, childrenOf, isAncestor } = getHierarchy(tasks);
  const byId = new Map(tasks.map((t) => [t.id, t]));
  // At its actual date even a milestone takes a day (not an hour): what follows starts the next one.
  const lengthOf = (id: string) => Math.max(actual?.minLength ?? 0, leafDuration(byId.get(id)!));
  const dependencies = new Map(
    tasks.map((t) => [
      t.id,
      childrenOf.has(t.id)
        ? []
        : (t.dependencies ?? [])
            .map(normalizeDependency)
            .filter((dep) => !isAncestor(dep.taskId, t.id)),
    ])
  );

  // Reduce to a DAG once (unknown ids and cycle-closing edges dropped) and use the same
  // edges for both passes, so earliest/latest finish stay consistent on cyclic input. A parent
  // depends on its children here: it is settled after them.
  const successors = buildSuccessorMap(
    tasks.map((t) => ({ ...t, dependencies: childrenOf.get(t.id) ?? dependencies.get(t.id) }))
  );
  const targets = new Map(Array.from(successors, ([id, ids]) => [id, new Set(ids)]));
  const isEdge = (from: string, to: string) => targets.get(from)?.has(to) ?? false;
  const order = topologicalOrder(tasks, successors);

  const outgoing = new Map<string, Array<Required<GanttDependency> & { to: string }>>();
  const earliest = new Map<string, CpmSpan>();
  let projectEnd = 0;
  for (const id of order) {
    let start = actual ? actual.starts.get(id) : 0;
    let finish: number;
    if (childrenOf.has(id)) {
      const spans = childrenOf
        .get(id)!
        .filter((child) => isEdge(child, id) && earliest.has(child))
        .map((child) => earliest.get(child)!);
      if (!spans.length) {
        continue;
      }
      start = spans.reduce((min, s) => Math.min(min, s.start), Infinity);
      finish = spans.reduce((max, s) => Math.max(max, s.finish), 0);
    } else {
      if (start === undefined) {
        continue;
      }
      for (const dep of dependencies.get(id)!) {
        const from = earliest.get(dep.taskId);
        if (!from || !isEdge(dep.taskId, id)) {
          continue;
        }
        if (!actual) {
          const bound = (dep.type[0] === 'S' ? from.start : from.finish) + dep.lag;
          start = Math.max(start, bound - (dep.type[1] === 'F' ? lengthOf(id) : 0));
        }
        const list = outgoing.get(dep.taskId) ?? [];
        list.push({ ...dep, to: id });
        outgoing.set(dep.taskId, list);
      }
      finish = start + lengthOf(id);
    }
    earliest.set(id, { start, finish });
    projectEnd = Math.max(projectEnd, finish);
  }

  const latest = new Map<string, CpmSpan>();
  for (const id of order.reverse()) {
    const own = earliest.get(id);
    if (!own) {
      continue;
    }
    let start = Infinity;
    let finish = projectEnd;
    for (const edge of outgoing.get(id) ?? []) {
      const to = latest.get(edge.to)!;
      const bound = (edge.type[1] === 'S' ? to.start : to.finish) - edge.lag;
      if (edge.type[0] === 'S') {
        start = Math.min(start, bound);
      } else {
        finish = Math.min(finish, bound);
      }
    }
    // The parent ends with its last child, so its latest finish holds for each of them. It
    // starts with the first one: only a child whose siblings all start too late can delay that.
    const parentId = parentOf.get(id);
    if (parentId !== undefined && isEdge(id, parentId)) {
      const parent = latest.get(parentId)!;
      finish = Math.min(finish, parent.finish);
      if (
        parent.start < Infinity &&
        childrenOf
          .get(parentId)!
          .every(
            (child) => child === id || !((earliest.get(child)?.start ?? Infinity) <= parent.start)
          )
      ) {
        start = Math.min(start, parent.start);
      }
    }
    if (!childrenOf.has(id)) {
      finish = Math.min(finish, start + lengthOf(id));
    }
    // A dependency already broken by the actual dates leaves no slack; it must not eat into the
    // slack of the tasks before it. A deadline is a promise, so it does.
    finish = Math.min(Math.max(finish, own.finish), actual?.limits.get(id) ?? Infinity);
    start = childrenOf.has(id) ? Math.max(start, own.start) : finish - lengthOf(id);
    latest.set(id, { start, finish });
  }
  return { earliest, latest, leaves: order.filter((id) => !childrenOf.has(id)) };
}

/**
 * Critical path: the leaves with zero total slack. Based on durations and dependencies only
 * (`startDate` is ignored), in days - working days when the chart counts those, the math is the
 * same. Parents are never critical themselves.
 */
export function getCriticalPath(tasks: GanttTask[]): Set<string> {
  const { earliest, latest, leaves } = computeCpm(tasks);
  return new Set(leaves.filter((id) => latest.get(id)!.finish === earliest.get(id)!.finish));
}

/**
 * Total slack of every leaf at its current dates: how many days it can slip before it delays the
 * end of the project or breaks a `deadline` (its own, a successor's or a parent's), with the
 * tasks after it moving along as their dependencies require. Working days when given a calendar.
 * A task that is late or already breaks a dependency has 0. Tasks without a valid date are left out.
 * With unit `'hour'` everything is in hours, to the minute.
 */
export function getSlack(
  tasks: GanttTask[],
  isNonWorkingDay?: IsNonWorkingDay,
  unit: GanttDurationUnit = 'day'
): Map<string, number> {
  const parents = new Set(getParentLinks(tasks).values());
  const starts = new Map<string, Dayjs>();
  const limits = new Map<string, Dayjs>();
  tasks.forEach((task) => {
    if (!parents.has(task.id) && isScheduled(task)) {
      starts.set(task.id, dayjs(task.startDate));
    }
    const deadline = getDeadline(task, unit);
    if (deadline) {
      limits.set(task.id, deadline);
    }
  });
  if (!starts.size) {
    return new Map();
  }
  const dates = [...starts.values(), ...limits.values()];
  const origin = dates.reduce((min, d) => (d.isBefore(min) ? d : min)).startOf('day');
  const last = dates.reduce((max, d) => (d.isAfter(max) ? d : max));
  // Working days before each day since the origin: turns dates into numbers CPM can add up.
  // By the hour the steps are quarters.
  const steps = unit === 'hour' ? SLOTS_PER_HOUR : 1;
  const workingDaysBefore = [0];
  if (isNonWorkingDay) {
    for (let i = 0; i <= diffUnits(last, origin, unit) * steps; i++) {
      const date =
        unit === 'hour' ? new Date(origin.valueOf() + i * SLOT) : origin.add(i, 'day').toDate();
      workingDaysBefore.push(workingDaysBefore[i] + (isNonWorkingDay(date) ? 0 : 1 / steps));
    }
  }
  const toNumbers = (map: Map<string, Dayjs>) =>
    new Map(
      Array.from(map, ([id, date]) => {
        const units = diffUnits(date, origin, unit);
        if (!isNonWorkingDay) {
          return [id, units];
        }
        // Part of a step counts only when that step is a working one.
        const whole = Math.floor(units * steps);
        const before = workingDaysBefore[whole];
        const after = workingDaysBefore[whole + 1] ?? before;
        return [id, before + (units * steps - whole) * (after - before)];
      })
    );

  const { earliest, latest, leaves } = computeCpm(tasks, {
    starts: toNumbers(starts),
    limits: toNumbers(limits),
    minLength: unit === 'day' ? 1 : 0,
  });
  return new Map(
    leaves
      .filter((id) => earliest.has(id))
      // Rounding absorbs float error in fractions of an hour.
      .map((id) => [
        id,
        Math.max(0, Math.round((latest.get(id)!.finish - earliest.get(id)!.finish) * 1e4) / 1e4),
      ])
  );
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

/** What each task waits for when scheduled: a parent for its children, a leaf for its dependencies. */
function getWaitsFor(tasks: GanttTask[]): Map<string, Set<string>> {
  const { childrenOf, isAncestor } = getHierarchy(tasks);
  return new Map(
    tasks.map((task) => [
      task.id,
      new Set(
        childrenOf.get(task.id) ?? dependencyIds(task).filter((dep) => !isAncestor(dep, task.id))
      ),
    ])
  );
}

/** True when `next` has a scheduling cycle that `tasks` did not: one through a new edge. */
function addsCycle(tasks: GanttTask[], next: GanttTask[]): boolean {
  const before = getWaitsFor(tasks);
  const after = getWaitsFor(next);
  const reaches = (from: string, to: string) => {
    // A Set can grow while it is being iterated.
    const seen = new Set([from]);
    for (const id of seen) {
      if (id === to) {
        return true;
      }
      after.get(id)?.forEach((other) => seen.add(other));
    }
    return false;
  };
  return Array.from(after).some(([id, targets]) =>
    Array.from(targets).some((target) => !before.get(id)!.has(target) && reaches(target, id))
  );
}

/** A place in the tree: before a sibling, or last under the parent (undefined = root). */
export interface RowTarget {
  parentId?: string;
  beforeId?: string;
}

/**
 * Move a task to another place in the tree; its subtree follows through `parentId`, so only the
 * task itself moves in the array. Returns the same array when nothing changes, and null when the
 * target is inside the task's own subtree or would close a scheduling cycle.
 */
export function moveTask<T extends GanttTask>(
  tasks: T[],
  id: string,
  { parentId, beforeId }: RowTarget
): T[] | null {
  const task = tasks.find((t) => t.id === id);
  if (!task) {
    return tasks;
  }
  const { parentOf, isAncestor } = getHierarchy(tasks);
  if (parentId !== undefined && (parentId === id || isAncestor(id, parentId))) {
    return null;
  }
  const sameParent = parentOf.get(id) === parentId;
  const rest = tasks.filter((t) => t !== task);
  // Last under the parent = after its last child, or right after the parent itself.
  let index = rest.findIndex((t) => t.id === (beforeId ?? parentId));
  if (beforeId === undefined) {
    index++;
    rest.forEach((t, i) => {
      if (parentOf.get(t.id) === parentId) {
        index = i + 1;
      }
    });
  }
  const next = [
    ...rest.slice(0, index),
    sameParent ? task : { ...task, parentId },
    ...rest.slice(index),
  ];
  if (!sameParent) {
    return addsCycle(tasks, next) ? null : next;
  }
  const siblings = (list: T[]) => list.filter((t) => parentOf.get(t.id) === parentId);
  const before = siblings(tasks);
  return siblings(next).every((t, i) => t === before[i]) ? tasks : next;
}

const rowParentId = (row: GanttTreeRow) => (row.depth > 0 ? row.task.parentId : undefined);

/** Id of the first row after `index` at `depth` within the same parent, ignoring `skipId`. */
function nextAtDepth(rows: GanttTreeRow[], index: number, depth: number, skipId: string) {
  for (let i = index + 1; i < rows.length && rows[i].depth >= depth; i++) {
    if (rows[i].depth === depth && rows[i].task.id !== skipId) {
      return rows[i].task.id;
    }
  }
  return undefined;
}

/** Drop place under a pointer, with what is needed to draw it: the row, its side and the level. */
export interface RowDrop extends RowTarget {
  rowId: string;
  side: 'before' | 'inside' | 'after';
  depth: number;
}

/**
 * Where a row dragged to `position` (in row heights from the top of the list) would land. The
 * outer quarters of a row mean before / after it, the middle means into it. Below the last row
 * is the end of the root level. Null over the dragged row and its own subtree.
 */
export function getDropTarget(rows: GanttTreeRow[], id: string, position: number): RowDrop | null {
  if (rows.length === 0) {
    return null;
  }
  if (position >= rows.length) {
    return { rowId: rows[rows.length - 1].task.id, side: 'after', depth: 0 };
  }
  const index = Math.max(0, Math.floor(position));
  const row = rows[index];
  const from = rows.findIndex((r) => r.task.id === id);
  if (from !== -1 && index >= from) {
    const end = rows.findIndex((r, i) => i > from && r.depth <= rows[from].depth);
    if (end === -1 || index < end) {
      return null;
    }
  }
  const rowId = row.task.id;
  const fraction = position - index;
  if (fraction < 0.25) {
    return { rowId, side: 'before', depth: row.depth, parentId: rowParentId(row), beforeId: rowId };
  }
  if (fraction <= 0.75) {
    return { rowId, side: 'inside', depth: row.depth, parentId: rowId };
  }
  // The gap below an open parent is above its first child, so that is where the row goes.
  const open = rows[index + 1]?.depth > row.depth;
  const depth = open ? row.depth + 1 : row.depth;
  return {
    rowId,
    side: 'after',
    depth,
    parentId: open ? rowId : rowParentId(row),
    beforeId: nextAtDepth(rows, index, depth, id),
  };
}

/** Target of one keyboard step: Up / Down among siblings, Right into the previous one, Left out. */
export function getStepTarget(rows: GanttTreeRow[], id: string, key: string): RowTarget | null {
  const index = rows.findIndex((r) => r.task.id === id);
  if (index === -1) {
    return null;
  }
  const { depth } = rows[index];
  const parentId = rowParentId(rows[index]);
  // Nearest row above at this level or higher: the previous sibling, or the parent.
  let above = index - 1;
  while (above >= 0 && rows[above].depth > depth) {
    above--;
  }
  const previousId = rows[above]?.depth === depth ? rows[above].task.id : undefined;

  if (key === 'ArrowUp' && previousId !== undefined) {
    return { parentId, beforeId: previousId };
  }
  if (key === 'ArrowRight' && previousId !== undefined) {
    return { parentId: previousId };
  }
  if (key === 'ArrowDown') {
    const nextId = nextAtDepth(rows, index, depth, id);
    const next = rows.findIndex((r) => r.task.id === nextId);
    return next === -1 ? null : { parentId, beforeId: nextAtDepth(rows, next, depth, id) };
  }
  if (key === 'ArrowLeft' && parentId !== undefined) {
    const parent = rows.findIndex((r) => r.task.id === parentId);
    return {
      parentId: rowParentId(rows[parent]),
      beforeId: nextAtDepth(rows, parent, depth - 1, id),
    };
  }
  return null;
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
 * Auto-scheduling cascade: after `movedTaskId` (one or several tasks) moved/resized, push every transitive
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
  movedTaskId: string | string[],
  isNonWorkingDay?: IsNonWorkingDay,
  scope: 'successors' | 'all' = 'all',
  unit: GanttDurationUnit = 'day'
): T[] {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const next = new Map(byId);
  // The same links the rows are rendered from, so a task drawn as a leaf is scheduled as one.
  // A dependency on one's own ancestor is self-referential (the envelope contains the task)
  // and would close a cycle with the child → parent edges below: ignored.
  const { parentOf, childrenOf: children, isAncestor } = getHierarchy(tasks);

  // Successor edges, plus child → parent: a child is settled before its parent's envelope is
  // read, so before anything that depends on the parent. Ignored dependencies go first: left
  // in, they could close a cycle and take a valid edge down with them.
  const edges = buildSuccessorMap(
    tasks.map((t) => ({
      ...t,
      dependencies: children.has(t.id)
        ? []
        : t.dependencies?.filter((dep) => !isAncestor(normalizeDependency(dep).taskId, t.id)),
    }))
  );
  parentOf.forEach((parentId, id) => edges.set(id, [...(edges.get(id) ?? []), parentId]));

  const order = topologicalOrder(tasks, edges);
  const affected = new Set([movedTaskId].flat());
  // Once all direct children settle, compute their parent's schedule just once.
  const summaries = new Map<string, GanttTask>();
  const chunks: WorkingChunks = new Map();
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
        isNonWorkingDay,
        unit,
        chunks
      );
      summaries.set(id, getEffectiveTask(rows[0]));
    }
    if (scope === 'successors') {
      if (!affected.has(id)) {
        continue;
      }
      edges.get(id)?.forEach((successor) => affected.add(successor));
    }
    if (group || !isScheduled(task)) {
      continue;
    }
    const duration = leafDuration(task);
    // Earliest allowed start: the latest of what each dependency demands.
    let earliestStart: Dayjs | null = null;
    for (const raw of task.dependencies ?? []) {
      const { taskId, type, lag } = normalizeDependency(raw);
      const dep = isAncestor(taskId, id) ? undefined : schedule(taskId);
      if (!dep || !isScheduled(dep)) {
        continue;
      }
      const from =
        type[0] === 'F'
          ? getTaskEndDate(
              dep.startDate,
              summaries.has(taskId) ? dep.duration : leafDuration(dep),
              isNonWorkingDay,
              unit
            )
          : dayjs(dep.startDate);
      let minStart: Dayjs;
      if (unit === 'hour') {
        // Ends are moments here: each type simply ties one to another. Two with no working time
        // between them (Friday 16:00, Monday 8:00) count as the same one, as in getSlack.
        minStart = addWorkingHours(from, lag, isNonWorkingDay);
        // A milestone may stay where the work stops, anything longer waits until it resumes.
        if (duration > 0) {
          minStart = nextWorkingTime(
            type[1] === 'F' ? addWorkingHours(minStart, -duration, isNonWorkingDay) : minStart,
            isNonWorkingDay
          );
        }
      } else {
        // Days are inclusive, so "after the finish" is end + 1 and "before the start" is
        // start - 1: FS start >= end + 1, SS start >= start, FF end >= end, SF end >= start - 1.
        const offset = lag + (type === 'FS' ? 1 : 0) - (type === 'SF' ? 1 : 0);
        minStart = addWorkingDays(from, offset, isNonWorkingDay);
        if (type[1] === 'F') {
          // The constraint is on the end: walk back by the task's own length.
          minStart = addWorkingDays(minStart, -Math.max(0, duration - 1), isNonWorkingDay);
        }
      }
      if (!earliestStart || minStart.isAfter(earliestStart)) {
        earliestStart = minStart;
      }
    }
    if (!earliestStart) {
      continue;
    }
    if (dayjs(task.startDate).isBefore(earliestStart)) {
      next.set(id, { ...task, startDate: toStored(earliestStart, unit) });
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
