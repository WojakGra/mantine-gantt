import dayjs from 'dayjs';
import type { GanttTask } from './types';
import {
  addWorkingDays,
  applyAutoSchedule,
  barAnchors,
  buildSuccessorMap,
  buildTaskTree,
  calculateTimelineBounds,
  dateToPixel,
  durationToPixels,
  formatTaskDate,
  generateDayHeaders,
  generateWeekHeaders,
  getCriticalPath,
  getDropTarget,
  getDeadline,
  getEffectiveTask,
  getOffParts,
  getRowFinish,
  isTimeOff,
  calendarCells,
  hourCells,
  getSlack,
  getStepTarget,
  getTaskEndDate,
  getTaskSpan,
  isOverdue,
  isScheduled,
  isWeekend,
  moveTask,
  nextWorkingTime,
  normalizeDependency,
  pixelToDate,
  shiftTask,
  snapDelta,
  snapToGrid,
  visibleRowRange,
  wouldCreateCycle,
} from './utils';

describe('utils', () => {
  describe('dateToPixel', () => {
    it('returns 0 for same date as start', () => {
      const startDate = dayjs('2026-02-01');
      expect(dateToPixel('2026-02-01', startDate, 40)).toBe(0);
    });

    it('calculates correct pixel position for date after start', () => {
      const startDate = dayjs('2026-02-01');
      expect(dateToPixel('2026-02-05', startDate, 40)).toBe(160); // 4 days * 40px
    });

    it('handles negative positions for dates before start', () => {
      const startDate = dayjs('2026-02-05');
      expect(dateToPixel('2026-02-01', startDate, 40)).toBe(-160);
    });

    it('works with different column widths', () => {
      const startDate = dayjs('2026-02-01');
      expect(dateToPixel('2026-02-03', startDate, 60)).toBe(120); // 2 days * 60px
    });
  });

  describe('pixelToDate', () => {
    it('returns start date for position 0', () => {
      const startDate = dayjs('2026-02-01');
      const result = pixelToDate(0, startDate, 40);
      expect(result.isSame(startDate, 'day')).toBe(true);
    });

    it('calculates correct date from pixel position', () => {
      const startDate = dayjs('2026-02-01');
      const result = pixelToDate(160, startDate, 40); // 160px / 40 = 4 days
      expect(result.isSame(dayjs('2026-02-05'), 'day')).toBe(true);
    });

    it('rounds to nearest day', () => {
      const startDate = dayjs('2026-02-01');
      const result = pixelToDate(145, startDate, 40); // ~3.6 days -> 4 days
      expect(result.isSame(dayjs('2026-02-05'), 'day')).toBe(true);
    });
  });

  describe('snapToGrid', () => {
    it('snaps to nearest grid position', () => {
      expect(snapToGrid(45, 40)).toBe(40);
      expect(snapToGrid(55, 40)).toBe(40);
      expect(snapToGrid(60, 40)).toBe(80);
    });

    it('returns 0 for small values', () => {
      expect(snapToGrid(15, 40)).toBe(0);
    });

    it('handles negative values', () => {
      expect(snapToGrid(-45, 40)).toBe(-40);
    });
  });

  describe('durationToPixels', () => {
    it('calculates correct width from duration', () => {
      expect(durationToPixels(5, 40)).toBe(200);
      expect(durationToPixels(1, 40)).toBe(40);
      expect(durationToPixels(10, 60)).toBe(600);
    });
  });

  describe('generateDayHeaders', () => {
    it('generates correct number of headers', () => {
      const start = dayjs('2026-02-01');
      const end = dayjs('2026-02-07');
      const headers = generateDayHeaders(start, end);
      expect(headers.length).toBe(7);
    });

    it('includes weekend flag', () => {
      const start = dayjs('2026-02-01'); // Sunday
      const end = dayjs('2026-02-07');
      const headers = generateDayHeaders(start, end);

      // Feb 1, 2026 is a Sunday, Feb 7 is a Saturday
      expect(headers[0].isWeekend).toBe(true); // Sunday
      expect(headers[1].isWeekend).toBe(false); // Monday
      expect(headers[6].isWeekend).toBe(true); // Saturday
    });

    it('formats label as day number', () => {
      const start = dayjs('2026-02-01');
      const end = dayjs('2026-02-03');
      const headers = generateDayHeaders(start, end);
      expect(headers[0].label).toBe('1');
      expect(headers[1].label).toBe('2');
      expect(headers[2].label).toBe('3');
    });
  });

  describe('generateWeekHeaders', () => {
    it('generates week headers', () => {
      const start = dayjs('2026-02-01');
      const end = dayjs('2026-02-14');
      const headers = generateWeekHeaders(start, end);
      expect(headers.length).toBeGreaterThan(0);
    });

    it('calculates correct number of days per week', () => {
      // Use a full week Sunday to Saturday
      const start = dayjs('2026-02-01'); // Sunday
      const end = dayjs('2026-02-28');
      const headers = generateWeekHeaders(start, end);
      // Each full week should have days calculated
      expect(headers.length).toBeGreaterThan(0);
      // At least one week should have entries
      headers.forEach((week) => {
        expect(week.days).toBeGreaterThan(0);
        expect(week.days).toBeLessThanOrEqual(7);
      });
    });

    it('numbers Monday-based weeks with their ISO number', () => {
      const headers = generateWeekHeaders(dayjs('2026-01-26'), dayjs('2026-02-14'), 1);
      const week = headers.find((w) => w.startDate.format('YYYY-MM-DD') === '2026-02-02');
      expect(week?.weekNumber).toBe(6);
    });

    it('gives a Sunday-start week the ISO number of the Monday it contains', () => {
      const headers = generateWeekHeaders(dayjs('2026-01-25'), dayjs('2026-02-14'), 0);
      // Week of Sun Feb 1 .. Sat Feb 7 contains Mon Feb 2, which is ISO week 6.
      const week = headers.find((w) => w.startDate.format('YYYY-MM-DD') === '2026-02-01');
      expect(week?.weekNumber).toBe(6);
    });

    it('covers an inclusive end that falls on a week start', () => {
      // Mon Feb 2 .. Mon Feb 9 is 8 days; the last Monday opens a one-day week.
      const headers = generateWeekHeaders(dayjs('2026-02-02'), dayjs('2026-02-09'), 1);
      expect(headers.map((w) => w.days)).toEqual([7, 1]);
    });
  });

  describe('wouldCreateCycle', () => {
    const tasks: GanttTask[] = [
      {
        id: 'a',
        label: 'A',
        startDate: '2026-02-01',
        duration: 1,
        progress: 0,
        dependencies: ['b'],
      },
      { id: 'b', label: 'B', startDate: '2026-02-02', duration: 1, progress: 0 },
      { id: 'c', label: 'C', startDate: '2026-02-03', duration: 1, progress: 0 },
    ];

    it('detects a direct back-link', () => {
      // A already depends on B, so making B depend on A closes the loop.
      expect(wouldCreateCycle(tasks, 'a', 'b')).toBe(true);
    });

    it('detects a transitive back-link', () => {
      // D -> A -> B; making B depend on D closes the loop.
      const chain: GanttTask[] = [
        ...tasks,
        {
          id: 'd',
          label: 'D',
          startDate: '2026-02-04',
          duration: 1,
          progress: 0,
          dependencies: ['a'],
        },
      ];
      expect(wouldCreateCycle(chain, 'd', 'b')).toBe(true);
    });

    it('treats a self link as a cycle', () => {
      expect(wouldCreateCycle(tasks, 'a', 'a')).toBe(true);
    });

    it('allows an acyclic link', () => {
      expect(wouldCreateCycle(tasks, 'a', 'c')).toBe(false);
    });

    describe('through a parent', () => {
      const t = (id: string, over: Partial<GanttTask> = {}): GanttTask => ({
        id,
        label: id,
        startDate: '2026-02-02',
        duration: 1,
        progress: 0,
        ...over,
      });

      it('detects a link back to a (nested) child of the parent the source waits for', () => {
        const tree = [
          t('p'),
          t('q', { parentId: 'p' }),
          t('c', { parentId: 'q' }),
          t('b', { dependencies: ['p'] }),
          t('d', { dependencies: ['b'] }),
        ];
        expect(wouldCreateCycle(tree, 'b', 'c')).toBe(true);
        expect(wouldCreateCycle(tree, 'd', 'c')).toBe(true);
        expect(wouldCreateCycle(tree, 'c', 'd')).toBe(false);
      });

      it("a child's ignored dependency on its own parent does not block its siblings", () => {
        const tree = [
          t('p'),
          t('a', { parentId: 'p', dependencies: ['p'] }),
          t('c', { parentId: 'p' }),
        ];
        expect(wouldCreateCycle(tree, 'a', 'c')).toBe(false);
      });
    });
  });

  describe('calculateTimelineBounds', () => {
    it('returns provided dates when both are specified', () => {
      const start = new Date('2026-02-01');
      const end = new Date('2026-02-28');
      const bounds = calculateTimelineBounds([], start, end);
      expect(bounds.start.isSame(dayjs(start), 'day')).toBe(true);
      expect(bounds.end.isSame(dayjs(end), 'day')).toBe(true);
    });

    it('calculates bounds from tasks when no dates provided', () => {
      const tasks: GanttTask[] = [
        { id: '1', label: 'Task 1', startDate: '2026-02-05', duration: 5, progress: 50 },
        { id: '2', label: 'Task 2', startDate: '2026-02-10', duration: 10, progress: 25 },
      ];
      const bounds = calculateTimelineBounds(tasks);

      // Should be earliest task start - 7 days padding
      expect(bounds.start.isSame(dayjs('2026-01-29'), 'day')).toBe(true);
      // Latest task end (Feb 10 + 10 days inclusive = Feb 19) + 7 days padding
      expect(bounds.end.isSame(dayjs('2026-02-26'), 'day')).toBe(true);
    });

    it('treats duration as inclusive of the start day', () => {
      const tasks: GanttTask[] = [
        { id: '1', label: 'Task 1', startDate: '2026-02-01', duration: 5, progress: 0 },
      ];
      const bounds = calculateTimelineBounds(tasks);
      // Task ends Feb 5 (inclusive), + 7 days padding
      expect(bounds.end.format('YYYY-MM-DD')).toBe('2026-02-12');
    });

    it('returns default range for empty tasks', () => {
      const bounds = calculateTimelineBounds([]);
      const today = dayjs();
      expect(bounds.start.isBefore(today)).toBe(true);
      expect(bounds.end.isAfter(today)).toBe(true);
    });

    it('starts and ends the default range at midnight, like task dates', () => {
      jest.useFakeTimers({ now: new Date(2026, 1, 20, 14, 30) });
      try {
        const { start, end } = calculateTimelineBounds([]);
        expect(start.format('YYYY-MM-DD HH:mm')).toBe('2026-02-13 00:00');
        expect(end.format('YYYY-MM-DD HH:mm')).toBe('2026-03-29 00:00');
      } finally {
        jest.useRealTimers();
      }
    });

    it('respects provided dates with an empty task list', () => {
      const bounds = calculateTimelineBounds([], new Date(2026, 1, 1), undefined);
      expect(bounds.start.format('YYYY-MM-DD')).toBe('2026-02-01');
      // The missing bound still falls back to today.
      expect(bounds.end.isAfter(dayjs())).toBe(true);

      const endOnly = calculateTimelineBounds([], undefined, new Date(2026, 11, 31));
      expect(endOnly.end.format('YYYY-MM-DD')).toBe('2026-12-31');
    });

    it('includes baseline dates in bounds', () => {
      const tasks: GanttTask[] = [
        {
          id: '1',
          label: 'a',
          startDate: '2026-02-10',
          duration: 3,
          progress: 0,
          baseline: { startDate: '2026-02-01', duration: 20 },
        },
      ];
      const { start, end } = calculateTimelineBounds(tasks);
      // default padding = 7 days around the baseline span (Feb 1 .. Feb 20 inclusive)
      expect(start.format('YYYY-MM-DD')).toBe('2026-01-25');
      expect(end.format('YYYY-MM-DD')).toBe('2026-02-27');
    });

    it('aligns a local-component Date startDate with string-based task/baseline dates', () => {
      const tasks: GanttTask[] = [
        {
          id: '1',
          label: 'Task',
          startDate: '2026-02-05',
          duration: 5,
          progress: 0,
          baseline: { startDate: '2026-02-01', duration: 5 },
        },
      ];
      // Local-midnight construction, as documented on GanttBaseProps.startDate.
      const start = new Date(2026, 0, 25);
      const bounds = calculateTimelineBounds(tasks, start);
      expect(bounds.start.format('YYYY-MM-DD')).toBe('2026-01-25');
      // Baseline start (Feb 1) should be exactly 7 days after bounds.start.
      expect(dayjs('2026-02-01').diff(bounds.start, 'day')).toBe(7);
    });
  });

  describe('formatTaskDate', () => {
    it('formats date correctly', () => {
      expect(formatTaskDate('2026-02-15')).toBe('Feb 15, 2026');
    });

    it('handles Date objects', () => {
      expect(formatTaskDate(new Date('2026-03-01'))).toBe('Mar 1, 2026');
    });

    it('formats in the given locale', () => {
      expect(formatTaskDate('2026-03-01', 'de')).toBe('1. März 2026');
      expect(generateWeekHeaders(dayjs('2026-05-04'), dayjs('2026-05-10'), 1, 'pl')[0].label).toBe(
        'maj'
      );
    });
  });

  describe('getTaskEndDate', () => {
    it('calculates end date from start and duration', () => {
      const endDate = getTaskEndDate('2026-02-01', 5);
      expect(endDate.isSame(dayjs('2026-02-05'), 'day')).toBe(true);
    });

    it('handles duration of 1', () => {
      const endDate = getTaskEndDate('2026-02-01', 1);
      expect(endDate.isSame(dayjs('2026-02-01'), 'day')).toBe(true);
    });
  });

  describe('getCriticalPath', () => {
    const task = (id: string, duration: number, dependencies?: string[]): GanttTask => ({
      id,
      label: id,
      startDate: '2026-02-01',
      duration,
      progress: 0,
      dependencies,
    });

    it('marks every task in a simple chain as critical', () => {
      const result = getCriticalPath([task('a', 2), task('b', 3, ['a']), task('c', 1, ['b'])]);
      expect(result).toEqual(new Set(['a', 'b', 'c']));
    });

    it('excludes a branch with slack', () => {
      // a(2) -> b(5) -> d(1) is the long path (8); a -> c(1) -> d has slack
      const result = getCriticalPath([
        task('a', 2),
        task('b', 5, ['a']),
        task('c', 1, ['a']),
        task('d', 1, ['b', 'c']),
      ]);
      expect(result).toEqual(new Set(['a', 'b', 'd']));
    });

    it('with no dependencies, only the longest task(s) are critical', () => {
      const result = getCriticalPath([task('a', 3), task('b', 7), task('c', 7)]);
      expect(result).toEqual(new Set(['b', 'c']));
    });

    it('ignores unknown dependency ids', () => {
      const result = getCriticalPath([task('a', 2, ['ghost']), task('b', 1, ['a'])]);
      expect(result).toEqual(new Set(['a', 'b']));
    });

    it('does not crash or hang on cyclic input', () => {
      const result = getCriticalPath([task('a', 2, ['b']), task('b', 3, ['a'])]);
      expect(result.size).toBeGreaterThan(0);
    });

    it('returns an empty set for no tasks', () => {
      expect(getCriticalPath([])).toEqual(new Set());
    });

    it('never marks a parent, but a dependency on it waits for its children', () => {
      const tasks: GanttTask[] = [
        { id: 'p', label: 'p', startDate: '2026-03-02', duration: 1, progress: 0 },
        { id: 'c', label: 'c', parentId: 'p', startDate: '2026-03-02', duration: 10, progress: 0 },
        {
          id: 'x',
          label: 'x',
          startDate: '2026-03-02',
          duration: 3,
          progress: 0,
          dependencies: ['p'],
        },
      ];
      expect(getCriticalPath(tasks)).toEqual(new Set(['c', 'x']));
    });

    describe('with a parent predecessor', () => {
      const child = (id: string, duration: number, parentId = 'p', deps?: string[]) => ({
        ...task(id, duration, deps),
        parentId,
      });

      it('leaves slack on the children that finish before the last one', () => {
        const tasks = [
          task('p', 1),
          child('q', 1),
          child('long', 5, 'q'),
          child('short', 2),
          task('x', 3, ['p']),
        ];
        expect(getCriticalPath(tasks)).toEqual(new Set(['long', 'x']));
      });

      it('SS on a parent follows its first child, not the later ones', () => {
        const x = { ...task('x', 20), dependencies: [{ taskId: 'p', type: 'SS' as const }] };
        // first starts after a, second after first: only first delays x.
        const tasks = [
          task('a', 2),
          task('p', 1),
          child('first', 3, 'p', ['a']),
          child('second', 3, 'p', ['first']),
          x,
        ];
        expect(getCriticalPath(tasks)).toEqual(new Set(['a', 'first', 'x']));
      });

      it('survives a cycle that runs through the hierarchy', () => {
        const tasks = [task('p', 1), child('c', 5, 'p', ['x']), task('x', 3, ['p'])];
        expect(getCriticalPath(tasks)).toEqual(new Set(['c']));
      });
    });
  });
});

describe('buildTaskTree', () => {
  const t = (id: string, over: Partial<GanttTask> = {}): GanttTask => ({
    id,
    label: id,
    startDate: '2026-03-02',
    duration: 2,
    progress: 0,
    ...over,
  });
  const NONE = new Set<string>();

  it('orders rows depth-first with children under their parent, stable sibling order', () => {
    const rows = buildTaskTree(
      [t('p'), t('a', { parentId: 'p' }), t('q'), t('b', { parentId: 'p' })],
      NONE
    );
    expect(rows.map((r) => r.task.id)).toEqual(['p', 'a', 'b', 'q']);
    expect(rows.map((r) => r.depth)).toEqual([0, 1, 1, 0]);
    expect(rows.map((r) => r.hasChildren)).toEqual([true, false, false, false]);
  });

  it('omits collapsed subtrees', () => {
    const rows = buildTaskTree([t('p'), t('a', { parentId: 'p' }), t('q')], new Set(['p']));
    expect(rows.map((r) => r.task.id)).toEqual(['p', 'q']);
  });

  it('hides grandchildren when a mid-level parent is collapsed', () => {
    const rows = buildTaskTree(
      [t('p'), t('a', { parentId: 'p' }), t('x', { parentId: 'a' })],
      new Set(['a'])
    );
    expect(rows.map((r) => r.task.id)).toEqual(['p', 'a']);
  });

  it('demotes unknown, self-referencing and cyclic parentIds to roots', () => {
    const rows = buildTaskTree(
      [
        t('u', { parentId: 'ghost' }),
        t('s', { parentId: 's' }),
        t('a', { parentId: 'b' }),
        t('b', { parentId: 'a' }),
      ],
      NONE
    );
    expect(rows.map((r) => r.task.id)).toEqual(['u', 's', 'a', 'b']);
    expect(rows.every((r) => r.depth === 0 && !r.hasChildren)).toBe(true);
  });

  it('computes parent envelope dates, duration and duration-weighted progress', () => {
    const rows = buildTaskTree(
      [
        t('p', { startDate: '2020-01-01', duration: 99, progress: 99 }), // own values ignored
        t('c1', { parentId: 'p', startDate: '2026-03-02', duration: 3, progress: 100 }),
        t('c2', { parentId: 'p', startDate: '2026-03-06', duration: 2, progress: 25 }),
      ],
      NONE
    );
    const parent = rows[0];
    expect(parent.task.id).toBe('p');
    expect(parent.startDate).toBe('2026-03-02');
    expect(parent.duration).toBe(6); // Mar 2 → Mar 8 (exclusive end)
    expect(parent.progress).toBe(70); // (100*3 + 25*2) / 5
  });

  it('propagates envelopes through nested parents', () => {
    const rows = buildTaskTree(
      [
        t('p'),
        t('a', { parentId: 'p' }),
        t('x', { parentId: 'a', startDate: '2026-03-10', duration: 5, progress: 40 }),
      ],
      NONE
    );
    expect(rows[0]).toMatchObject({ startDate: '2026-03-10', duration: 5, progress: 40 });
    expect(rows[1]).toMatchObject({ startDate: '2026-03-10', duration: 5, progress: 40 });
  });

  it('keeps own schedule for leaf rows', () => {
    const rows = buildTaskTree(
      [t('a', { startDate: '2026-03-05', duration: 4, progress: 30 })],
      NONE
    );
    expect(rows[0]).toMatchObject({
      startDate: '2026-03-05',
      duration: 4,
      progress: 30,
      hasChildren: false,
    });
  });
});

describe('milestones inside a parent', () => {
  const t = (id: string, over: Partial<GanttTask> = {}): GanttTask => ({
    id,
    label: id,
    startDate: '2026-03-02',
    duration: 5,
    progress: 0,
    parentId: 'p',
    ...over,
  });
  const milestone = t('m', { type: 'milestone', startDate: '2026-03-10', duration: 0 });
  const parent = t('p', { parentId: undefined });

  it('the envelope covers the day of a closing milestone', () => {
    const [row] = buildTaskTree([parent, t('a'), milestone], new Set());
    expect(row).toMatchObject({ startDate: '2026-03-02', duration: 9, span: 9 });
  });

  it('a parent holding only a milestone spans that day; the milestone stays zero-length', () => {
    const rows = buildTaskTree([parent, milestone], new Set());
    expect(rows.map((r) => r.span)).toEqual([1, 0]);
  });
});

describe('tasks without a usable date', () => {
  const t = (id: string, startDate: string, over: Partial<GanttTask> = {}): GanttTask => ({
    id,
    label: id,
    startDate,
    duration: 3,
    progress: 0,
    ...over,
  });

  it('isScheduled rejects empty, malformed and half-typed dates', () => {
    expect(['', 'nope', '0202-02-02', '0002-02-02'].map((d) => isScheduled(t('a', d)))).toEqual([
      false,
      false,
      false,
      false,
    ]);
    expect(isScheduled(t('a', '2026-02-02'))).toBe(true);
    expect(isScheduled(t('a', '1812-06-24'))).toBe(true);
  });

  it('isScheduled rejects dates the calendar does not have, with or without a time', () => {
    const scheduled = (d: string) => isScheduled(t('a', d));
    expect(['2026-02-30', '2026-13-01', '2026-00-10', '2026-02-29T08:00'].map(scheduled)).toEqual([
      false,
      false,
      false,
      false,
    ]);
    expect(
      ['2028-02-29', '2026-12-31T23:30', '2026-03-01T00:30:00Z', '2026-03-01T23:30:00-11:00'].map(
        scheduled
      )
    ).toEqual([true, true, true, true]);
  });

  it('formats an invalid date as an empty string instead of throwing', () => {
    expect(formatTaskDate('nope')).toBe('');
  });

  it('are left out of the timeline bounds', () => {
    const valid = [t('b', '2026-02-10')];
    const bad = [t('a', ''), t('c', '0202-02-02'), t('d', 'nope')];
    expect(calculateTimelineBounds([...bad, ...valid])).toEqual(calculateTimelineBounds(valid));
    expect(calculateTimelineBounds(bad)).toEqual(calculateTimelineBounds([]));
  });

  it('are left out of the envelope of their parent', () => {
    const rows = buildTaskTree(
      [
        t('p', '2026-01-01'),
        t('bad', 'nope', { parentId: 'p' }),
        t('ok', '2026-02-10', { parentId: 'p' }),
        t('empty', '2026-01-01'),
        t('bad2', '', { parentId: 'empty' }),
      ],
      new Set()
    );
    expect(rows[0]).toMatchObject({ startDate: '2026-02-10', span: 3 });
    expect(rows[1]).toMatchObject({ startDate: 'nope', span: 0 });
    expect(rows[3]).toMatchObject({ startDate: '', span: 0 });
  });

  it('neither move nor push others in auto-scheduling, and do not hide a valid dependency', () => {
    const tasks = [
      t('bad', 'nope'),
      t('a', '2026-02-10'),
      t('b', '2026-02-10', { dependencies: ['bad', 'a'] }),
      t('typing', '0202-02-02', { dependencies: ['a'] }),
    ];
    expect(applyAutoSchedule(tasks, 'a').map((x) => x.startDate)).toEqual([
      'nope',
      '2026-02-10',
      '2026-02-13',
      '0202-02-02',
    ]);
  });
});

describe('getEffectiveTask', () => {
  const leaf: GanttTask = {
    id: 'a',
    label: 'a',
    startDate: '2026-03-02',
    duration: 2,
    progress: 10,
  };

  it('returns the task itself for leaves', () => {
    const rows = buildTaskTree([leaf], new Set());
    expect(getEffectiveTask(rows[0])).toBe(leaf);
  });

  it('overlays the envelope schedule for parents', () => {
    const parent: GanttTask = {
      id: 'p',
      label: 'p',
      startDate: '2020-01-01',
      duration: 1,
      progress: 0,
    };
    const child: GanttTask = {
      id: 'c',
      label: 'c',
      parentId: 'p',
      startDate: '2026-03-04',
      duration: 3,
      progress: 60,
    };
    const rows = buildTaskTree([parent, child], new Set());
    expect(getEffectiveTask(rows[0])).toEqual({
      ...parent,
      startDate: '2026-03-04',
      duration: 3,
      progress: 60,
    });
  });
});

describe('visibleRowRange', () => {
  it('renders everything when the viewport has not been measured', () => {
    expect(visibleRowRange(0, 0, 44, 500)).toEqual([0, 500]);
  });

  it('covers the viewport plus overscan on both sides', () => {
    // scrollTop 4400 = row 100; 440px viewport = 10 rows; overscan 5.
    expect(visibleRowRange(4400, 440, 44, 500)).toEqual([95, 115]);
  });

  it('clamps to the ends of the list', () => {
    expect(visibleRowRange(0, 440, 44, 500)).toEqual([0, 15]);
    expect(visibleRowRange(21560, 440, 44, 500)).toEqual([485, 500]);
  });

  it('keeps the same range across a small scroll, so rows do not re-mount mid-scroll', () => {
    // Both scroll positions sit inside the same block of `overscan` rows.
    const a = visibleRowRange(4410, 440, 44, 500);
    const b = visibleRowRange(4450, 440, 44, 500);
    expect(b).toEqual(a);
  });

  it('never returns an inverted range when scrolled past the end', () => {
    const [first, last] = visibleRowRange(100000, 440, 44, 500);
    expect(last).toBeGreaterThanOrEqual(first);
  });
});

describe('getTaskEndDate with milestones', () => {
  it('treats duration 0 as a same-day start and end', () => {
    expect(getTaskEndDate('2026-02-10', 0).isSame('2026-02-10', 'day')).toBe(true);
  });

  it('clamps negative durations to a same-day range', () => {
    expect(getTaskEndDate('2026-02-10', -3).isSame('2026-02-10', 'day')).toBe(true);
  });

  it('keeps inclusive semantics for positive durations', () => {
    expect(getTaskEndDate('2026-02-10', 1).isSame('2026-02-10', 'day')).toBe(true);
    expect(getTaskEndDate('2026-02-10', 3).isSame('2026-02-12', 'day')).toBe(true);
  });
});

describe('calculateTimelineBounds with milestones', () => {
  it('does not let a milestone shrink the bounds backwards', () => {
    const tasks: GanttTask[] = [
      { id: 'a', label: 'A', startDate: '2026-03-01', duration: 5, progress: 0 },
      { id: 'm', label: 'M', startDate: '2026-03-20', duration: 0, progress: 0 },
    ];
    const { start, end } = calculateTimelineBounds(tasks);
    expect(start.isSame('2026-02-22', 'day')).toBe(true); // earliest − 7
    expect(end.isSame('2026-03-27', 'day')).toBe(true); // milestone start + 7
  });
});

describe('calculateTimelineBounds with a hierarchy', () => {
  it("ignores a parent's own (stale) dates - it renders its children's envelope", () => {
    const tasks: GanttTask[] = [
      { id: 'p', label: 'P', startDate: '2020-01-01', duration: 1, progress: 0 },
      { id: 'c', label: 'C', startDate: '2026-03-10', duration: 5, progress: 0, parentId: 'p' },
    ];
    const { start, end } = calculateTimelineBounds(tasks);
    expect(start.format('YYYY-MM-DD')).toBe('2026-03-03'); // child start − 7
    expect(end.format('YYYY-MM-DD')).toBe('2026-03-21'); // child end (03-14) + 7
  });

  it("still fits a parent's baseline, which is drawn under the summary bar", () => {
    const tasks: GanttTask[] = [
      {
        id: 'p',
        label: 'P',
        startDate: '2020-01-01',
        duration: 1,
        progress: 0,
        baseline: { startDate: '2026-03-01', duration: 2 },
      },
      { id: 'c', label: 'C', startDate: '2026-03-10', duration: 5, progress: 0, parentId: 'p' },
    ];
    expect(calculateTimelineBounds(tasks).start.format('YYYY-MM-DD')).toBe('2026-02-22');
  });
});

describe('buildSuccessorMap', () => {
  const t = (id: string, over: Partial<GanttTask> = {}): GanttTask => ({
    id,
    label: id,
    startDate: '2026-03-02',
    duration: 2,
    progress: 0,
    ...over,
  });

  it('maps predecessors to their dependents', () => {
    const tasks = [t('a'), t('b', { dependencies: ['a'] }), t('c', { dependencies: ['a'] })];
    expect(buildSuccessorMap(tasks)).toEqual(new Map([['a', ['b', 'c']]]));
  });

  it('ignores unknown dependency ids', () => {
    const tasks = [t('a', { dependencies: ['ghost'] })];
    expect(buildSuccessorMap(tasks)).toEqual(new Map());
  });

  it('drops edges that would close a cycle, keeping the rest as a DAG', () => {
    // b depends on a; the back-edge a → b would close a loop and is skipped.
    const tasks = [t('a'), t('b', { dependencies: ['a'] }), t('a2', { dependencies: ['b'] })];
    tasks[0].dependencies = ['b'];
    const map = buildSuccessorMap(tasks);
    expect(map.get('b')).toEqual(['a2']);
    expect(map.get('a')).toBeUndefined();
  });

  it('returns an empty map for tasks without dependencies', () => {
    expect(buildSuccessorMap([t('a'), t('b')])).toEqual(new Map());
  });
});

describe('applyAutoSchedule', () => {
  const t = (id: string, over: Partial<GanttTask> = {}): GanttTask => ({
    id,
    label: id,
    startDate: '2026-03-02',
    duration: 2,
    progress: 0,
    ...over,
  });

  it('limits scheduling to the edited branch including summary successors', () => {
    const tasks = [
      t('p'),
      t('c', { parentId: 'p' }),
      t('s', { dependencies: ['p'] }),
      t('x'),
      t('y', { dependencies: ['x'] }),
    ];
    const next = applyAutoSchedule(tasks, 'c', undefined, 'successors');
    expect(next[2].startDate).toBe('2026-03-04');
    expect(next[4]).toBe(tasks[4]);
    expect(applyAutoSchedule(tasks, 'c', undefined, 'all')[4].startDate).toBe('2026-03-04');
  });

  it('processes long dependency chains without recursive calls', () => {
    const tasks = Array.from({ length: 10000 }, (_, i) =>
      t(String(i), { dependencies: i ? [String(i - 1)] : [] })
    );
    expect(getCriticalPath(tasks).size).toBe(tasks.length);
  });

  it('pushes a successor that starts before its predecessor ends', () => {
    // a: Mar 2–3; b starts Mar 2 → cascaded to Mar 4 (day after a's end).
    const tasks = [t('a'), t('b', { dependencies: ['a'], startDate: '2026-03-02' })];
    const result = applyAutoSchedule(tasks, 'a');
    expect(result.find((x) => x.id === 'b')!.startDate).toBe('2026-03-04');
    // Predecessor untouched.
    expect(result.find((x) => x.id === 'a')!.startDate).toBe('2026-03-02');
  });

  it('leaves an already-compliant successor in place (and returns the same array)', () => {
    const tasks = [t('a'), t('b', { dependencies: ['a'], startDate: '2026-03-04' })];
    expect(applyAutoSchedule(tasks, 'a')).toBe(tasks);
  });

  it('cascades transitively through a chain', () => {
    const tasks = [
      t('a'),
      t('b', { dependencies: ['a'], startDate: '2026-03-02' }),
      t('c', { dependencies: ['b'], startDate: '2026-03-02' }),
    ];
    const result = applyAutoSchedule(tasks, 'a');
    expect(result.find((x) => x.id === 'b')!.startDate).toBe('2026-03-04');
    expect(result.find((x) => x.id === 'c')!.startDate).toBe('2026-03-06');
  });

  it('uses the latest predecessor when a task has several dependencies', () => {
    const tasks = [
      t('a'), // Mar 2–3
      t('long', { startDate: '2026-03-05', duration: 5 }), // Mar 5–9
      t('b', { dependencies: ['a', 'long'], startDate: '2026-03-02' }),
    ];
    const result = applyAutoSchedule(tasks, 'long');
    expect(result.find((x) => x.id === 'b')!.startDate).toBe('2026-03-10');
  });

  it('respects milestones as zero-length predecessors', () => {
    const tasks = [
      t('m', { type: 'milestone', duration: 0 }),
      t('b', { dependencies: ['m'], startDate: '2026-03-02' }),
    ];
    const result = applyAutoSchedule(tasks, 'm');
    // Milestone occupies only its start day; successor may start the next day.
    expect(result.find((x) => x.id === 'b')!.startDate).toBe('2026-03-03');
  });

  it('tolerates cyclic input without hanging', () => {
    const tasks = [
      t('a', { dependencies: ['b'] }),
      t('b', { dependencies: ['a'], startDate: '2026-03-01' }),
    ];
    expect(() => applyAutoSchedule(tasks, 'a')).not.toThrow();
  });

  it('ignores unknown dependency ids', () => {
    const tasks = [t('b', { dependencies: ['ghost'] })];
    expect(applyAutoSchedule(tasks, 'b')).toBe(tasks);
  });

  describe('with a parent predecessor', () => {
    it("pushes the successor past the parent's envelope, not its own stale dates", () => {
      const tasks = [
        t('p', { startDate: '2026-03-01', duration: 1 }), // own dates: ignored
        t('c', { parentId: 'p', startDate: '2026-03-10', duration: 5 }), // envelope Mar 10–14
        t('b', { dependencies: ['p'], startDate: '2026-03-05' }),
      ];
      const result = applyAutoSchedule(tasks, 'c');
      expect(result.find((x) => x.id === 'b')!.startDate).toBe('2026-03-15');
    });

    it("carries a child's push on to the parent's successor", () => {
      const tasks = [
        t('p'),
        t('x'), // Mar 2–3
        t('c', { parentId: 'p', dependencies: ['x'], duration: 5 }), // pushed to Mar 4–8
        t('b', { dependencies: ['p'], startDate: '2026-03-05' }),
      ];
      const result = applyAutoSchedule(tasks, 'x');
      expect(result.find((x) => x.id === 'c')!.startDate).toBe('2026-03-04');
      expect(result.find((x) => x.id === 'b')!.startDate).toBe('2026-03-09');
    });

    it("a child's dependency on its own parent doesn't stall the cascade", () => {
      const tasks = [
        t('p'),
        t('c', {
          parentId: 'p',
          startDate: '2026-03-10', // Mar 10–11
          dependencies: [{ taskId: 'p', type: 'SS' }],
        }),
        t('d', { dependencies: ['c'], startDate: '2026-03-05' }),
      ];
      const result = applyAutoSchedule(tasks, 'c');
      expect(result.find((x) => x.id === 'c')!.startDate).toBe('2026-03-10');
      expect(result.find((x) => x.id === 'd')!.startDate).toBe('2026-03-12');
    });

    it("never rewrites a parent's own dates for its own dependencies", () => {
      const tasks = [
        t('x'), // Mar 2–3
        t('p', { startDate: '2026-03-01', dependencies: ['x'] }),
        t('c', { parentId: 'p', startDate: '2026-03-10' }),
      ];
      expect(applyAutoSchedule(tasks, 'x')).toBe(tasks);
    });

    it.each(['all', 'successors'] as const)(
      "a parent's ignored dependency doesn't cancel the link back to it (%s)",
      (scope) => {
        const tasks = [
          t('x', { startDate: '2026-03-05', dependencies: ['p'] }),
          t('c', { parentId: 'p', startDate: '2026-03-10' }), // Mar 10–11
          t('p', { startDate: '2026-03-01', dependencies: ['x'] }),
        ];
        expect(applyAutoSchedule(tasks, 'c', undefined, scope)[0].startDate).toBe('2026-03-12');
      }
    );
  });

  it('schedules tasks with a cyclic parentId as the leaves they render as', () => {
    const tasks = [
      t('x'), // Mar 2–3
      t('a', { parentId: 'b', dependencies: ['x'] }),
      t('b', { parentId: 'a' }),
    ];
    expect(applyAutoSchedule(tasks, 'x')[1].startDate).toBe('2026-03-04');
  });
});

describe('barAnchors', () => {
  const start = dayjs('2024-01-01');

  it('uses bar edges for tasks and diamond tips for milestones', () => {
    const base = { startDate: '2024-01-03', duration: 2 };
    expect(barAnchors({ ...base, type: 'task' }, start, 40, 40)).toEqual({ left: 80, right: 160 });
    const m = barAnchors({ ...base, type: 'milestone', duration: 0 }, start, 40, 40);
    // Column center is 100; half-diagonal = (24 * 0.7) / √2 ≈ 11.88
    expect(m.left).toBeCloseTo(100 - 11.88, 1);
    expect(m.right).toBeCloseTo(100 + 11.88, 1);
  });
});

// February 2026: Sun 1, Mon 2 ... Fri 6, Sat 7, Sun 8, Mon 9 ... Thu 12.
describe('working-day math', () => {
  const fmt = (d: dayjs.Dayjs) => d.format('YYYY-MM-DD');

  it('addWorkingDays without a calendar is plain day arithmetic', () => {
    expect(fmt(addWorkingDays(dayjs('2026-02-06'), 3))).toBe('2026-02-09');
  });

  it('addWorkingDays skips non-working days in both directions', () => {
    expect(fmt(addWorkingDays(dayjs('2026-02-06'), 1, isWeekend))).toBe('2026-02-09');
    expect(fmt(addWorkingDays(dayjs('2026-02-09'), -1, isWeekend))).toBe('2026-02-06');
    // Zero days from a Saturday still lands on a working day.
    expect(fmt(addWorkingDays(dayjs('2026-02-07'), 0, isWeekend))).toBe('2026-02-09');
  });

  it('a 5-day task started on Friday ends on Thursday and spans 7 calendar days', () => {
    expect(fmt(getTaskEndDate('2026-02-06', 5, isWeekend))).toBe('2026-02-12');
    expect(getTaskSpan('2026-02-06', 5, isWeekend)).toBe(7);
    expect(getTaskSpan('2026-02-06', 5)).toBe(5);
    expect(getTaskSpan('2026-02-06', 0, isWeekend)).toBe(0);
  });

  it('buildTaskTree carries the calendar span on each row', () => {
    const tasks: GanttTask[] = [
      { id: 'a', label: 'a', startDate: '2026-02-06', duration: 5, progress: 0 },
    ];
    expect(buildTaskTree(tasks, new Set())[0].span).toBe(5);
    expect(buildTaskTree(tasks, new Set(), isWeekend)[0].span).toBe(7);
  });
});

describe('working time of groups', () => {
  const milestone = { label: 'm', type: 'milestone', duration: 0, progress: 0 } as const;
  const group = (id: string, from: string, to: string): GanttTask[] => [
    { id, label: id, startDate: from, duration: 1, progress: 0 },
    // Milestones: unlike a task, one stays on its day even when nobody works then.
    { ...milestone, id: `${id}-a`, parentId: id, startDate: from },
    { ...milestone, id: `${id}-b`, parentId: id, startDate: to },
  ];
  const lunchBreak = (date: Date) =>
    isWeekend(date) || date.getHours() < 8 || date.getHours() === 12 || date.getHours() >= 16;

  it('matches a day-by-day count for groups of any length', () => {
    const groups = Array.from({ length: 80 }, (_, i) => {
      const start = dayjs('2025-12-20').add(i % 40, 'day');
      const end = start.add(i * 2, 'day');
      let expected = 0;
      for (let d = start; !d.isAfter(end, 'day'); d = d.add(1, 'day')) {
        expected += isWeekend(d.toDate()) ? 0 : 1;
      }
      return { id: `g${i}`, start, end, expected };
    });
    const tasks = groups.flatMap(({ id, start, end }) =>
      group(id, start.format('YYYY-MM-DD'), end.format('YYYY-MM-DD'))
    );
    const rows = new Map(buildTaskTree(tasks, new Set(), isWeekend).map((r) => [r.task.id, r]));
    groups.forEach(({ id, expected }) => expect(rows.get(id)!.duration).toBe(expected));
  });

  it('matches a minute-by-minute count on an hour scale', () => {
    const groups = Array.from({ length: 40 }, (_, i) => {
      const start = dayjs('2026-02-05T07:50').add(i * 7, 'minute');
      const end = start.add(i * 95, 'minute');
      let minutes = 0;
      for (let d = start; d.isBefore(end); d = d.add(1, 'minute')) {
        minutes += lunchBreak(d.toDate()) ? 0 : 1;
      }
      return { id: `g${i}`, start, end, minutes };
    });
    const tasks = groups.flatMap(({ id, start, end }) =>
      group(id, start.format('YYYY-MM-DDTHH:mm'), end.format('YYYY-MM-DDTHH:mm'))
    );
    const rows = new Map(
      buildTaskTree(tasks, new Set(), lunchBreak, 'hour').map((r) => [r.task.id, r])
    );
    groups.forEach(({ id, minutes }) =>
      expect(rows.get(id)!.duration).toBeCloseTo(minutes / 60, 3)
    );
  });

  it.each(['day', 'hour'] as const)('shares calendar checks between groups by the %s', (unit) => {
    const tasks = Array.from({ length: 100 }, (_, i) => {
      const start = dayjs('2026-01-05').add(i, 'day');
      return group(`g${i}`, start.format('YYYY-MM-DD'), start.add(2, 'year').format('YYYY-MM-DD'));
    }).flat();
    // Counted separately, the groups would take 73,000 checks by the day, 7 million by the hour.
    const limit = unit === 'day' ? 6_000 : 100_000;
    const calendar = jest.fn(isWeekend);
    buildTaskTree(tasks, new Set(), calendar, unit);
    expect(calendar.mock.calls.length).toBeLessThan(limit);
    calendar.mockClear();
    applyAutoSchedule(tasks, 'g0-a', calendar, 'successors', unit);
    expect(calendar.mock.calls.length).toBeLessThan(limit);
  });

  it('asks the calendar again on the next call', () => {
    const tasks = group('g', '2026-01-05', '2026-12-31');
    let off = false;
    const calendar = () => off;
    const before = buildTaskTree(tasks, new Set(), calendar)[0].duration;
    off = true;
    expect(before).toBe(361);
    expect(buildTaskTree(tasks, new Set(), calendar)[0].duration).toBe(0);
  });
});

describe('shiftTask', () => {
  const task = { startDate: '2026-02-02', duration: 5 };

  it('calendar mode keeps the legacy arithmetic', () => {
    expect(shiftTask(task, 'move', 2)).toEqual({ startDate: '2026-02-04', duration: 5 });
    expect(shiftTask(task, 'resize-end', 2)).toEqual({ startDate: '2026-02-02', duration: 7 });
    expect(shiftTask(task, 'resize-start', 1)).toEqual({ startDate: '2026-02-03', duration: 4 });
    expect(shiftTask(task, 'resize-end', -9).duration).toBe(1);
  });

  it('calendar resize-start past the end clamps to a one-day task on the end date', () => {
    expect(shiftTask(task, 'resize-start', 10)).toEqual({ startDate: '2026-02-06', duration: 1 });
  });

  it('a move snaps to a working day in the direction of travel', () => {
    const thu = { startDate: '2026-02-05', duration: 1 };
    expect(shiftTask(thu, 'move', 2, isWeekend).startDate).toBe('2026-02-09');
    const mon = { startDate: '2026-02-09', duration: 1 };
    expect(shiftTask(mon, 'move', -1, isWeekend).startDate).toBe('2026-02-06');
  });

  it('resize-end recounts working days up to the new calendar end', () => {
    // Mon-Fri; dragging the end onto Sunday adds no working day, onto Monday adds one.
    expect(shiftTask(task, 'resize-end', 2, isWeekend).duration).toBe(5);
    expect(shiftTask(task, 'resize-end', 3, isWeekend).duration).toBe(6);
  });

  it('resize-start keeps the end and recounts', () => {
    expect(shiftTask(task, 'resize-start', 1, isWeekend)).toEqual({
      startDate: '2026-02-03',
      duration: 4,
    });
    // Past the end: clamps to a one-day task on the end date.
    expect(shiftTask(task, 'resize-start', 30, isWeekend)).toEqual({
      startDate: '2026-02-06',
      duration: 1,
    });
  });
});

describe('typed dependencies', () => {
  const t = (id: string, over: Partial<GanttTask> = {}): GanttTask => ({
    id,
    label: id,
    startDate: '2026-02-02',
    duration: 5,
    progress: 0,
    ...over,
  });
  const startOf = (tasks: GanttTask[], id: string) => tasks.find((x) => x.id === id)!.startDate;

  it('normalizeDependency expands the string shorthand', () => {
    expect(normalizeDependency('a')).toEqual({ taskId: 'a', type: 'FS', lag: 0 });
    expect(normalizeDependency({ taskId: 'a', type: 'SS' })).toEqual({
      taskId: 'a',
      type: 'SS',
      lag: 0,
    });
  });

  it('cycle detection and the successor map read object dependencies', () => {
    const tasks = [t('a'), t('b', { dependencies: [{ taskId: 'a', type: 'SS' }] })];
    expect(wouldCreateCycle(tasks, 'b', 'a')).toBe(true);
    expect(buildSuccessorMap(tasks).get('a')).toEqual(['b']);
  });

  it('FS with lag leaves a gap', () => {
    // a ends Feb 6; lag 1 → b may start Feb 8.
    const tasks = [t('a'), t('b', { dependencies: [{ taskId: 'a', lag: 1 }] })];
    expect(startOf(applyAutoSchedule(tasks, 'a'), 'b')).toBe('2026-02-08');
  });

  it('SS aligns starts (plus lag)', () => {
    const tasks = [t('a'), t('b', { dependencies: [{ taskId: 'a', type: 'SS', lag: 2 }] })];
    expect(startOf(applyAutoSchedule(tasks, 'a'), 'b')).toBe('2026-02-04');
  });

  it('FF aligns ends', () => {
    // a: Feb 2-11. b is 3 days, so it must start Feb 9 to end Feb 11.
    const tasks = [
      t('a', { duration: 10 }),
      t('b', { duration: 3, dependencies: [{ taskId: 'a', type: 'FF' }] }),
    ];
    expect(startOf(applyAutoSchedule(tasks, 'a'), 'b')).toBe('2026-02-09');
  });

  it('SF: the successor must finish the day before the predecessor starts, or later', () => {
    // a starts Feb 10 → b (3 days) must end Feb 9 at the earliest → start Feb 7.
    const tasks = [
      t('a', { startDate: '2026-02-10' }),
      t('b', { duration: 3, dependencies: [{ taskId: 'a', type: 'SF' }] }),
    ];
    expect(startOf(applyAutoSchedule(tasks, 'a'), 'b')).toBe('2026-02-07');
  });

  it('with a calendar, FS lands on the next working day and lag counts working days', () => {
    // a: Mon Feb 2 - Fri Feb 6.
    const plain = [t('a'), t('b', { dependencies: ['a'] })];
    expect(startOf(applyAutoSchedule(plain, 'a', isWeekend), 'b')).toBe('2026-02-09');
    const lagged = [t('a'), t('b', { dependencies: [{ taskId: 'a', lag: 1 }] })];
    expect(startOf(applyAutoSchedule(lagged, 'a', isWeekend), 'b')).toBe('2026-02-10');
  });

  it('critical path honours SS: a parallel short task is not critical', () => {
    const tasks = [
      t('a', { duration: 10 }),
      t('b', { duration: 3, dependencies: [{ taskId: 'a', type: 'SS' }] }),
      t('c', { duration: 2, dependencies: ['a'] }),
    ];
    expect([...getCriticalPath(tasks)].sort()).toEqual(['a', 'c']);
  });
});

describe('reordering rows', () => {
  const t = (id: string, parentId?: string, dependencies?: string[]): GanttTask => ({
    id,
    label: id,
    startDate: '2026-03-02',
    duration: 2,
    progress: 0,
    ...(parentId && { parentId }),
    ...(dependencies && { dependencies }),
  });
  // a, p(b, q(c, d)), e
  const tasks = [t('a'), t('p'), t('b', 'p'), t('q', 'p'), t('c', 'q'), t('d', 'q'), t('e')];
  const rows = buildTaskTree(tasks, new Set());
  /** The tree as it renders: `id` per row, a dot per level. */
  const tree = (list: GanttTask[] | null) =>
    list &&
    buildTaskTree(list, new Set())
      .map((r) => '.'.repeat(r.depth) + r.task.id)
      .join(' ');

  it.each([
    ['e', { beforeId: 'a' }, 'e a p .b .q ..c ..d'],
    ['a', {}, 'p .b .q ..c ..d e a'],
    ['a', { beforeId: 'e' }, 'p .b .q ..c ..d a e'],
    ['p', { beforeId: 'a' }, 'p .b .q ..c ..d a e'],
    ['a', { parentId: 'p', beforeId: 'q' }, 'p .b .a .q ..c ..d e'],
    ['a', { parentId: 'q' }, 'p .b .q ..c ..d ..a e'],
    ['a', { parentId: 'e' }, 'p .b .q ..c ..d e .a'],
    ['q', { beforeId: 'p' }, 'a q .c .d p .b e'],
    ['d', { parentId: 'q', beforeId: 'c' }, 'a p .b .q ..d ..c e'],
  ])('moves %s to %j', (id, target, expected) => {
    const next = moveTask(tasks, id, target);
    expect(tree(next)).toBe(expected);
    // Every other task keeps its identity.
    expect(tasks.filter((task) => !next!.includes(task)).length).toBeLessThanOrEqual(1);
  });

  it('returns the same array when nothing moves, even if siblings are interleaved', () => {
    expect(moveTask(tasks, 'a', { beforeId: 'p' })).toBe(tasks);
    expect(moveTask(tasks, 'e', {})).toBe(tasks);
    const mixed = [t('p'), t('x', 'p'), t('r'), t('y', 'p')];
    expect(moveTask(mixed, 'x', { parentId: 'p', beforeId: 'y' })).toBe(mixed);
    expect(moveTask(tasks, 'ghost', {})).toBe(tasks);
  });

  it('refuses the own subtree', () => {
    expect(moveTask(tasks, 'p', { parentId: 'p' })).toBeNull();
    expect(moveTask(tasks, 'p', { parentId: 'q' })).toBeNull();
  });

  it('refuses a parent that would wait for itself, but tolerates cycles already there', () => {
    // x waits for p, y waits for x: neither can go into p.
    const list = [t('p'), t('b', 'p'), t('x', undefined, ['p']), t('y', undefined, ['x'])];
    expect(moveTask(list, 'y', { parentId: 'p' })).toBeNull();
    // x's own dependency on p is ignored inside p, so it does not block the move.
    expect(moveTask(list, 'x', { parentId: 'p' })).not.toBeNull();
    // Taking the last child out makes p a leaf again, and its ignored dependency counts.
    const dormant = [t('p', undefined, ['x']), t('b', 'p'), t('x', undefined, ['p'])];
    expect(moveTask(dormant, 'b', {})).toBeNull();
    const broken = [...list, t('m', undefined, ['n']), t('n', undefined, ['m'])];
    expect(moveTask(broken, 'b', { beforeId: 'x' })).not.toBeNull();
  });

  it.each([
    // position in rows: a0 p1 b2 q3 c4 d5 e6
    [0.1, 'e', 'e a p .b .q ..c ..d'],
    [-3, 'e', 'e a p .b .q ..c ..d'],
    [0.5, 'e', 'a .e p .b .q ..c ..d'],
    [0.9, 'e', 'a e p .b .q ..c ..d'],
    [1.9, 'e', 'a p .e .b .q ..c ..d'], // the gap under an open parent
    [2.9, 'e', 'a p .b .e .q ..c ..d'],
    [5.9, 'a', 'p .b .q ..c ..d ..a e'],
    [7, 'a', 'p .b .q ..c ..d e a'],
    [99, 'c', 'a p .b .q ..d e c'],
  ])('a drop at %s of %s', (position, id, expected) => {
    const drop = getDropTarget(rows, id, position)!;
    expect(tree(moveTask(tasks, id, drop))).toBe(expected);
  });

  it('refuses a new cycle even when the move resolves another one', () => {
    // C (under P) and X wait for each other; under Q, X waits for C through Q instead.
    const cyclic = [t('p'), t('c', 'p', ['x']), t('q'), t('x', undefined, ['p', 'q'])];
    expect(moveTask(cyclic, 'c', { parentId: 'q' })).toBeNull();
    // Out of both it is free, and an old cycle elsewhere does not block a move.
    expect(moveTask(cyclic, 'c', {})).not.toBeNull();
    expect(moveTask([...cyclic, t('z')], 'z', { parentId: 'q' })).not.toBeNull();
  });

  it('refuses to empty a parent whose own dependencies would then close a cycle', () => {
    const list = [t('p', undefined, ['x']), t('c', 'p'), t('x', undefined, ['p'])];
    expect(moveTask(list, 'c', {})).toBeNull();
  });

  it('has no drop target over the dragged row and its subtree', () => {
    expect(getDropTarget(rows, 'p', 1.5)).toBeNull();
    expect(getDropTarget(rows, 'p', 5.9)).toBeNull();
    expect(getDropTarget(rows, 'p', 6.5)).not.toBeNull();
    expect(getDropTarget([], 'p', 0)).toBeNull();
  });

  it.each([
    ['ArrowUp', 'e', 'a e p .b .q ..c ..d'],
    ['ArrowDown', 'a', 'p .b .q ..c ..d a e'],
    ['ArrowDown', 'p', 'a e p .b .q ..c ..d'],
    ['ArrowRight', 'e', 'a p .b .q ..c ..d .e'],
    ['ArrowLeft', 'c', 'a p .b .q ..d .c e'],
    ['ArrowLeft', 'q', 'a p .b q .c .d e'],
  ])('%s on %s', (key, id, expected) => {
    expect(tree(moveTask(tasks, id, getStepTarget(rows, id, key)!))).toBe(expected);
  });

  it('has no step past the ends', () => {
    expect(getStepTarget(rows, 'a', 'ArrowUp')).toBeNull();
    expect(getStepTarget(rows, 'a', 'ArrowLeft')).toBeNull();
    expect(getStepTarget(rows, 'b', 'ArrowRight')).toBeNull();
    expect(getStepTarget(rows, 'd', 'ArrowDown')).toBeNull();
    expect(getStepTarget(rows, 'ghost', 'ArrowUp')).toBeNull();
  });
});

describe('isOverdue', () => {
  const row = (over: Partial<GanttTask>, calendar?: typeof isWeekend) =>
    buildTaskTree(
      [{ id: 'a', label: 'a', startDate: '2026-03-05', duration: 3, progress: 0, ...over }],
      new Set(),
      calendar
    )[0];

  it('counts the deadline day as on time', () => {
    // Thursday Mar 5 - Saturday Mar 7
    expect(isOverdue(row({ deadline: '2026-03-07' }))).toBe(false);
    expect(isOverdue(row({ deadline: '2026-03-06' }))).toBe(true);
    expect(isOverdue(row({}))).toBe(false);
    // With working days it ends on Monday Mar 9.
    expect(isOverdue(row({ deadline: '2026-03-08' }, isWeekend))).toBe(true);
    expect(isOverdue(row({ deadline: '2026-03-09' }, isWeekend))).toBe(false);
  });

  it('a milestone counts by its day, whatever its duration says', () => {
    const milestone = { type: 'milestone', deadline: '2026-03-05' } as const;
    expect(isOverdue(row({ ...milestone, duration: 0 }))).toBe(false);
    expect(isOverdue(row({ ...milestone, duration: 9 }))).toBe(false);
    expect(isOverdue(row({ ...milestone, duration: 0, startDate: '2026-03-06' }))).toBe(true);
  });

  it('ignores invalid dates on either side', () => {
    expect(isOverdue(row({ deadline: 'nope' }))).toBe(false);
    expect(isOverdue(row({ deadline: '' }))).toBe(false);
    expect(isOverdue(row({ deadline: '0202-01-01' }))).toBe(false);
    expect(isOverdue(row({ deadline: '2026-03-01', startDate: '' }))).toBe(false);
  });

  it('a parent is measured by its children, and the deadline is inside the timeline', () => {
    const base = { label: '', duration: 2, progress: 0 };
    const tasks = [
      { ...base, id: 'p', startDate: '2026-01-01', deadline: '2026-03-03' },
      { ...base, id: 'c', startDate: '2026-03-03', parentId: 'p' },
    ];
    expect(isOverdue(buildTaskTree(tasks, new Set())[0])).toBe(true);
    const late = [{ ...tasks[1], parentId: undefined, deadline: '2026-06-01' }];
    expect(calculateTimelineBounds(late).end.format('YYYY-MM-DD')).toBe('2026-06-08');
  });
});

/** Monday to Friday, 8:00-16:00. */
const officeHours = (date: Date) => isWeekend(date) || date.getHours() < 8 || date.getHours() >= 16;

/** Monday to Friday, 7:30-16:30 with a break 12:15-12:45. */
const halfHours = (date: Date) => {
  const minutes = date.getHours() * 60 + date.getMinutes();
  return isWeekend(date) || minutes < 450 || minutes >= 990 || (minutes >= 735 && minutes < 765);
};

describe('getSlack', () => {
  const t = (
    id: string,
    startDate: string,
    duration: number,
    over: Partial<GanttTask> = {}
  ): GanttTask => ({ id, label: id, startDate, duration, progress: 0, ...over });
  const slack = (tasks: GanttTask[], calendar?: typeof isWeekend) =>
    Object.fromEntries(getSlack(tasks, calendar));

  it('measures gaps between the actual dates', () => {
    // a Mar 2-3, gap of 3 days, b Mar 7-8; c alone Mar 2, project ends Mar 8.
    const tasks = [
      t('a', '2026-03-02', 2),
      t('b', '2026-03-07', 2, { dependencies: ['a'] }),
      t('c', '2026-03-02', 1),
    ];
    expect(slack(tasks)).toEqual({ a: 3, b: 0, c: 6 });
    // The critical path looks at durations alone, so the gap is invisible to it.
    expect(getCriticalPath(tasks)).toEqual(new Set(['a', 'b']));
  });

  it('counts working days', () => {
    // Friday Mar 6, then Wednesday Mar 11: Monday and Tuesday are free.
    const tasks = [t('a', '2026-03-06', 1), t('b', '2026-03-11', 1, { dependencies: ['a'] })];
    expect(slack(tasks, isWeekend)).toEqual({ a: 2, b: 0 });
    expect(slack(tasks)).toEqual({ a: 4, b: 0 });
  });

  it('ignores the duration of a milestone', () => {
    const milestone = (duration: number) => [
      t('m', '2026-03-02', duration, { type: 'milestone' }),
      t('a', '2026-03-04', 1, { dependencies: ['m'] }),
      t('b', '2026-03-02', 2),
    ];
    expect(slack(milestone(5))).toEqual(slack(milestone(0)));
    expect(getSlack(milestone(5), undefined, 'hour')).toEqual(
      getSlack(milestone(0), undefined, 'hour')
    );
    expect(getCriticalPath(milestone(5))).toEqual(getCriticalPath(milestone(0)));
  });

  it('a broken dependency leaves 0 and does not eat into the tasks before it', () => {
    const tasks = [
      t('u', '2026-03-02', 1), // Mar 2, then free until Mar 6
      t('p', '2026-03-07', 3, { dependencies: ['u'] }), // Mar 7-9
      t('s', '2026-03-08', 5, { dependencies: ['p'] }), // starts too early
    ];
    expect(slack(tasks)).toEqual({ u: 4, p: 0, s: 0 });
  });

  it('a deadline limits the task, the tasks before it and the children of a parent', () => {
    const end = t('end', '2026-03-30', 1);
    expect(
      slack([
        t('a', '2026-03-02', 1),
        t('b', '2026-03-05', 1, { dependencies: ['a'], deadline: '2026-03-07' }),
        end,
      ])
    ).toEqual({ a: 4, b: 2, end: 0 });
    expect(
      slack([
        t('p', '', 1, { deadline: '2026-03-04' }),
        t('c', '2026-03-02', 1, { parentId: 'p' }),
        end,
      ])
    ).toEqual({ c: 2, end: 0 });
    expect(slack([t('late', '2026-03-05', 3, { deadline: '2026-03-04' }), end]).late).toBe(0);
  });

  it('skips tasks without a date and survives cycles', () => {
    expect(slack([t('a', '', 1), t('b', 'nope', 1)])).toEqual({});
    expect(getSlack([])).toEqual(new Map());
    const cyclic = [
      t('a', '2026-03-02', 1, { dependencies: ['b', 'x'] }),
      t('b', '2026-03-05', 1, { dependencies: ['a'] }),
      t('x', '', 1),
    ];
    expect(slack(cyclic)).toEqual({ a: 3, b: 0 });
  });

  // The definition itself, checked against the scheduler: a task can slip by its slack without
  // moving the project end or breaking a deadline, and not by a day more.
  it.each([
    ['calendar days', undefined, 'day'],
    ['working days', isWeekend, 'day'],
    ['hours', undefined, 'hour'],
    ['working hours', officeHours, 'hour'],
    ['working half hours', halfHours, 'hour'],
  ] as const)('agrees with auto-scheduling on random projects (%s)', (_name, calendar, unit) => {
    let seed = 7;
    const random = (n: number) => {
      seed = (seed * 48271) % 2147483647;
      return seed % n;
    };
    const iso = (d: dayjs.Dayjs) => d.format(unit === 'day' ? 'YYYY-MM-DD' : 'YYYY-MM-DDTHH:mm');
    const shift = (date: string, days: number) => {
      const moved = addWorkingDays(dayjs(date), days, calendar, unit);
      return iso(unit === 'hour' ? nextWorkingTime(moved, calendar) : moved);
    };
    // By the hour everything goes in quarters: starts, durations, lags and deadlines.
    const step = unit === 'hour' ? 0.25 : 1;
    let checked = 0;
    for (let round = 0; round < 150; round++) {
      const parents = ['p0', 'p1'].map((id) => t(id, '2026-03-02', 1));
      const leaves = Array.from({ length: 7 }, (_, i) =>
        t(`t${i}`, shift('2026-03-05', random(12 / step) * step), (1 + random(4 / step)) * step, {
          // By the hour a milestone is a moment: worth mixing in.
          ...(unit === 'hour' && random(5) === 0 ? { type: 'milestone', duration: 0 } : {}),
          parentId: [undefined, 'p0', 'p1'][random(3)],
          dependencies: Array.from({ length: random(3) }, () => ({
            taskId: random(4) === 0 ? `p${random(2)}` : `t${random(7)}`,
            type: (['FS', 'SS', 'FF', 'SF'] as const)[random(4)],
            lag: random(4 / step) * step - 1,
          })),
        })
      );
      // Add dependencies one by one, keeping the graph acyclic, then settle the schedule.
      let tasks: GanttTask[] = [...parents, ...leaves.map((l) => ({ ...l, dependencies: [] }))];
      leaves.forEach((leaf) =>
        leaf.dependencies!.forEach((dep) => {
          const { taskId } = normalizeDependency(dep);
          if (!wouldCreateCycle(tasks, taskId, leaf.id)) {
            tasks = tasks.map((x) =>
              x.id === leaf.id ? { ...x, dependencies: [...x.dependencies!, dep] } : x
            );
          }
        })
      );
      tasks = applyAutoSchedule(tasks, 't0', calendar, 'all', unit);
      const rowsOf = (list: GanttTask[]) => buildTaskTree(list, new Set(), calendar, unit);
      const end = (list: GanttTask[]) =>
        Math.max(...rowsOf(list).map((r) => getRowFinish(r, unit).valueOf()));
      tasks = tasks.map((task) => {
        const row = rowsOf(tasks).find((r) => r.task.id === task.id)!;
        return random(4) === 0
          ? { ...task, deadline: iso(getRowFinish(row, unit).add(random(5 / step) * step, unit)) }
          : task;
      });
      const limit = end(tasks);
      const breaks = (id: string, days: number) => {
        const next = applyAutoSchedule(
          tasks.map((x) =>
            x.id !== id || days === 0
              ? x
              : {
                  ...x,
                  // A milestone lands where the work stops rather than where it resumes.
                  startDate:
                    x.duration === 0
                      ? iso(getTaskEndDate(x.startDate, days, calendar, unit))
                      : shift(x.startDate, days),
                }
          ),
          id,
          calendar,
          'all',
          unit
        );
        if (unit === 'day') {
          return end(next) > limit || rowsOf(next).some((r) => isOverdue(r));
        }
        // Slack is working time: a milestone pushed from closing time to the next opening, which
        // is the same moment by that measure, is not later.
        const isLater = (time: dayjs.Dayjs, than: dayjs.Dayjs) =>
          time.isAfter(nextWorkingTime(than, calendar));
        return (
          isLater(dayjs(end(next)), dayjs(limit)) ||
          rowsOf(next).some((r) => {
            const deadline = getDeadline(r.task, unit);
            return deadline !== null && isLater(getRowFinish(r, unit), deadline);
          })
        );
      };
      getSlack(tasks, calendar, unit).forEach((days, id) => {
        expect([round, id, days, breaks(id, days), breaks(id, days + step)]).toEqual([
          round,
          id,
          days,
          false,
          true,
        ]);
        checked++;
      });
    }
    expect(checked).toBeGreaterThan(900);
  });
});

describe('hour scale', () => {
  const t = (startDate: string, duration: number, over: Partial<GanttTask> = {}): GanttTask => ({
    id: 'a',
    label: 'a',
    startDate,
    duration,
    progress: 0,
    ...over,
  });
  const at = (d: dayjs.Dayjs) => d.format('YYYY-MM-DD HH:mm');

  it('places times between the columns and reads them back', () => {
    const start = dayjs('2026-02-02T06:00');
    expect(dateToPixel('2026-02-02T09:30', start, 40, 'hour')).toBe(140);
    expect(at(pixelToDate(141, start, 40, 'hour'))).toBe('2026-02-02 10:00');
    // A milestone is centered on its time, not on the column after it.
    const { left, right } = barAnchors(
      t('2026-02-02T08:00', 0, { type: 'milestone' }),
      start,
      40,
      44,
      'hour'
    );
    expect((left + right) / 2).toBe(80);
  });

  it('ends when the last hour is over', () => {
    expect(at(getTaskEndDate('2026-02-02T08:00', 8, undefined, 'hour'))).toBe('2026-02-02 16:00');
    // Friday 14:00, four working hours: two on Friday, two on Monday.
    expect(at(getTaskEndDate('2026-02-06T14:00', 4, officeHours, 'hour'))).toBe('2026-02-09 10:00');
    expect(getTaskSpan('2026-02-06T14:00', 4, officeHours, 'hour')).toBe(68);
    // Ends with the working day, not at the start of the next one.
    expect(at(getTaskEndDate('2026-02-06T08:00', 8, officeHours, 'hour'))).toBe('2026-02-06 16:00');
  });

  it('moves and resizes by hours, keeping the minutes', () => {
    expect(shiftTask(t('2026-02-02T09:30', 2), 'move', 3, undefined, 'hour')).toEqual({
      startDate: '2026-02-02T12:30',
      duration: 2,
    });
    expect(shiftTask(t('2026-02-02', 2), 'move', -1, undefined, 'hour').startDate).toBe(
      '2026-02-01T23:00'
    );
    expect(shiftTask(t('2026-02-02T09:00', 4), 'resize-start', 1, undefined, 'hour')).toEqual({
      startDate: '2026-02-02T10:00',
      duration: 3,
    });
    // Friday 15:00 + 1 h is after work: Monday 8:00. Also from an odd minute.
    expect(shiftTask(t('2026-02-06T15:00', 1), 'move', 1, officeHours, 'hour').startDate).toBe(
      '2026-02-09T08:00'
    );
    expect(shiftTask(t('2026-02-06T15:30', 1), 'move', 1, officeHours, 'hour').startDate).toBe(
      '2026-02-09T08:00'
    );
    // Stretched over the weekend only the working hours count.
    expect(shiftTask(t('2026-02-06T14:00', 2), 'resize-end', 66, officeHours, 'hour')).toEqual({
      startDate: '2026-02-06T14:00',
      duration: 4,
    });
  });

  it('counts working time to the minute', () => {
    // Friday 15:30, 45 minutes: half an hour on Friday, the rest on Monday.
    expect(at(getTaskEndDate('2026-02-06T15:30', 0.75, officeHours, 'hour'))).toBe(
      '2026-02-09 08:15'
    );
    expect(getTaskSpan('2026-02-02T09:00', 0.25, undefined, 'hour')).toBe(0.25);
    // A third of an hour is no exact number, its minutes are.
    expect(at(getTaskEndDate('2026-02-02T09:00', 0.3333, undefined, 'hour'))).toBe(
      '2026-02-02 09:20'
    );
  });

  it('stops and resumes work on the half hour, and skips breaks', () => {
    const end = (start: string, duration: number) =>
      at(getTaskEndDate(start, duration, halfHours, 'hour')).slice(8);
    expect(end('2026-02-02T08:00', 8)).toBe('02 16:30');
    expect(end('2026-02-02T12:00', 1)).toBe('02 13:30');
    // Friday 16:00: half an hour there, the other half on Monday from 7:30.
    expect(end('2026-02-06T16:00', 1)).toBe('09 08:00');
    const move = (start: string, hours: number) =>
      shiftTask(t(start, 1), 'move', hours, halfHours, 'hour', 0.5).startDate.slice(8);
    expect(move('2026-02-06T16:00', 0.5)).toBe('09T07:30');
    expect(move('2026-02-09T07:30', -0.5)).toBe('06T16:00');
    expect(move('2026-02-02T12:00', 0.5)).toBe('02T12:45');
    // Hours that end between the half hours of the start still count to the minute.
    expect(shiftTask(t('2026-02-02T15:00', 1), 'resize-end', 5, halfHours, 'hour').duration).toBe(
      1.5
    );
  });

  it('finds the non-working parts of an hour', () => {
    const parts = (time: string) => getOffParts(dayjs(`2026-02-02T${time}`), halfHours, 'hour');
    expect(parts('16:00')).toEqual([[0.5, 0.5]]);
    expect(parts('07:00')).toEqual([[0, 0.5]]);
    expect(parts('12:00')).toEqual([[0.25, 0.5]]);
    expect([parts('09:00'), parts('20:00')]).toEqual([[], [[0, 1]]]);
    expect(isTimeOff(dayjs('2026-02-02T16:00'), 1, halfHours)).toBe(false);
    expect(isTimeOff(dayjs('2026-02-02T17:00'), 14, halfHours)).toBe(true);
    expect(isTimeOff(dayjs('2026-02-02T17:00'), 15, halfHours)).toBe(false);
  });

  it('moves and resizes by 15 minutes', () => {
    const shift = (
      startDate: string,
      duration: number,
      action: 'move' | 'resize-start' | 'resize-end',
      minutes: number,
      snap = 15
    ) => {
      const next = shiftTask(
        t(startDate, duration),
        action,
        minutes / 60,
        officeHours,
        'hour',
        snap / 60
      );
      return [next.startDate.slice(5), next.duration];
    };
    expect(shift('2026-02-06T09:00', 1, 'move', 15)).toEqual(['02-06T09:15', 1]);
    // Off the end of Friday, and back to its last quarter (or half) from Monday.
    expect(shift('2026-02-06T15:45', 1, 'move', 15)).toEqual(['02-09T08:00', 1]);
    expect(shift('2026-02-09T08:00', 1, 'move', -15)).toEqual(['02-06T15:45', 1]);
    expect(shift('2026-02-09T08:00', 1, 'move', -30, 30)).toEqual(['02-06T15:30', 1]);
    expect(shift('2026-02-06T09:00', 1, 'resize-end', -15)).toEqual(['02-06T09:00', 0.75]);
    expect(shift('2026-02-06T09:00', 1, 'resize-start', -30)).toEqual(['02-06T08:30', 1.5]);
    // Down to one step, from either side.
    expect(shift('2026-02-06T09:00', 1, 'resize-end', -600)).toEqual(['02-06T09:00', 0.25]);
    expect(shift('2026-02-06T09:00', 1, 'resize-start', 600)).toEqual(['02-06T09:45', 0.25]);
    // A task shorter than the step keeps its length instead of growing.
    expect(shift('2026-02-06T09:00', 0.25, 'resize-end', -60, 60)).toEqual(['02-06T09:00', 0.25]);
  });

  it('snaps pointer distances to steps', () => {
    expect([24, 26, -14, 4].map((px) => snapDelta(px, 40, 0.25))).toEqual([0.5, 0.75, -0.25, 0]);
    expect(snapDelta(60, 40, 1)).toBe(2);
  });

  it('gives up on a calendar without working hours', () => {
    const never = () => true;
    expect(getTaskEndDate('2026-02-02T09:00', 2, never, 'hour').isValid()).toBe(true);
    expect(shiftTask(t('2026-02-02T09:00', 2), 'move', 1, never, 'hour').duration).toBe(2);
  });

  it('a milestone is a moment, and may stand where the work stops', () => {
    const milestone = t('2026-02-06T16:00', 0, { type: 'milestone' });
    expect(
      shiftTask({ ...milestone, startDate: '2026-02-06T15:00' }, 'move', 1, officeHours, 'hour')
        .startDate
    ).toBe('2026-02-06T16:00');
    const tasks = [
      t('2026-02-06T12:00', 4, { id: 'work' }), // until 16:00
      { ...milestone, id: 'done', startDate: '2026-02-06T09:00', dependencies: ['work'] },
      t('2026-02-06T08:00', 1, { id: 'next', dependencies: ['done'] }),
    ];
    const starts = (calendar?: typeof officeHours) =>
      applyAutoSchedule(tasks, 'work', calendar, 'all', 'hour').map((x) => x.startDate);
    expect(starts(officeHours)).toEqual([
      '2026-02-06T12:00',
      '2026-02-06T16:00',
      '2026-02-09T08:00',
    ]);
    // Without a calendar the next task starts at the milestone, not an hour later.
    expect(starts()).toEqual(['2026-02-06T12:00', '2026-02-06T16:00', '2026-02-06T16:00']);
  });

  it('a parent spans its children to the minute', () => {
    const rows = buildTaskTree(
      [
        t('', 1, { id: 'p' }),
        t('2026-02-02T09:30', 2, { id: 'x', parentId: 'p' }),
        t('2026-02-02T14:00', 1, { id: 'y', parentId: 'p' }),
      ],
      new Set(),
      undefined,
      'hour'
    );
    expect(rows[0]).toMatchObject({ startDate: '2026-02-02T09:30', duration: 5.5, span: 5.5 });
  });

  it('a deadline is the given time, or the end of the day without one', () => {
    const overdue = (duration: number, deadline: string) =>
      isOverdue(
        buildTaskTree(
          [t('2026-02-02T08:00', duration, { deadline })],
          new Set(),
          undefined,
          'hour'
        )[0],
        'hour'
      );
    expect(overdue(8, '2026-02-02T16:00')).toBe(false);
    expect(overdue(8, '2026-02-02T15:30')).toBe(true);
    expect(overdue(16, '2026-02-02')).toBe(false);
    expect(overdue(17, '2026-02-02')).toBe(true);
    const slack = getSlack(
      [t('2026-02-02T08:30', 2, { deadline: '2026-02-02T16:00' }), t('2026-02-04', 1, { id: 'z' })],
      undefined,
      'hour'
    );
    // 10:30 to 16:00
    expect(slack.get('a')).toBe(5.5);
  });

  it('bounds start on full hours and cover whole days when given', () => {
    const { start, end } = calculateTimelineBounds(
      [t('2026-02-02T09:30', 2)],
      undefined,
      undefined,
      7,
      undefined,
      'hour'
    );
    expect([at(start), at(end)]).toEqual(['2026-02-02 02:00', '2026-02-02 18:00']);
    const day = new Date(2026, 1, 2);
    const given = calculateTimelineBounds([], day, day, 7, undefined, 'hour');
    expect([at(given.start), at(given.end)]).toEqual(['2026-02-02 00:00', '2026-02-02 23:00']);
    // Monday's milestone stays inside, though the working hour before it is on Friday.
    const milestone = [t('2026-02-09T08:00', 0, { type: 'milestone' })];
    const bounds = calculateTimelineBounds(milestone, undefined, undefined, 7, officeHours, 'hour');
    expect(at(bounds.end)).toBe('2026-02-09 15:00');
  });

  it('splits the header into calendar cells and evenly labelled hours', () => {
    const start = dayjs('2026-02-02T22:00');
    const cells = calendarCells(start, start.add(29, 'hour'), 'day', 'hour');
    expect(cells.map((c) => c.columns)).toEqual([2, 24, 4]);
    const labels = (first: number, width: number) =>
      hourCells(start, first, 12, width).map((c) => [c.date.hour(), c.columns]);
    expect(labels(8, 40)).toEqual([
      [6, 1],
      [7, 1],
      [8, 1],
      [9, 1],
    ]);
    // Every third hour from midnight, wherever the visible range starts.
    expect(labels(0, 14)).toEqual([
      [22, 2],
      [0, 3],
      [3, 3],
      [6, 3],
      [9, 1],
    ]);
    expect(labels(3, 14)).toEqual([
      [1, 2],
      [3, 3],
      [6, 3],
      [9, 1],
    ]);
  });

  // Runs in every zone; only means something where clocks change (CI is UTC).
  it('keeps the axis continuous when clocks change', () => {
    for (const day of ['2026-03-08', '2026-03-29', '2026-10-25', '2026-11-01']) {
      const start = dayjs(day);
      const hours = start.add(1, 'day').diff(start, 'hour');
      expect(calendarCells(start, start.add(47, 'hour'), 'day', 'hour')[0].columns).toBe(hours);
      expect(dateToPixel(start.add(1, 'day'), start, 10, 'hour')).toBe(hours * 10);
      expect(hourCells(start, 0, hours, 40)).toHaveLength(hours);
    }
  });
});

describe('scheduling around parents and milestones', () => {
  const t = (id: string, startDate: string, over: Partial<GanttTask> = {}): GanttTask => ({
    id,
    label: id,
    startDate,
    duration: 1,
    progress: 0,
    ...over,
  });
  const startOf = (tasks: GanttTask[], id: string) => tasks.find((x) => x.id === id)!.startDate;

  it('a dependency written on a parent does not count towards a cycle', () => {
    // G > P > C. P has children, so its dependency on X is ignored and X may wait for B.
    const tasks = [
      t('g', '2026-03-02'),
      t('p', '2026-03-02', { parentId: 'g', dependencies: ['x'] }),
      t('c', '2026-03-02', { parentId: 'p' }),
      t('b', '2026-03-03', { dependencies: ['g'] }),
      t('x', '2026-03-04'),
    ];
    expect(wouldCreateCycle(tasks, 'b', 'x')).toBe(false);
    // On the child it is real.
    const real = tasks.map((x) => (x.id === 'c' ? { ...x, dependencies: ['x'] } : x));
    expect(wouldCreateCycle(real, 'b', 'x')).toBe(true);
  });

  it('starts the cascade from several tasks', () => {
    const tasks = [
      t('a', '2026-03-05'),
      t('b', '2026-03-05'),
      t('x', '2026-03-02', { dependencies: ['a'] }),
      t('y', '2026-03-02', { dependencies: ['b'] }),
    ];
    const one = applyAutoSchedule(tasks, 'a', undefined, 'successors');
    expect([startOf(one, 'x'), startOf(one, 'y')]).toEqual(['2026-03-06', '2026-03-02']);
    const both = applyAutoSchedule(tasks, ['a', 'b'], undefined, 'successors');
    expect([startOf(both, 'x'), startOf(both, 'y')]).toEqual(['2026-03-06', '2026-03-06']);
  });

  it.each(['day', 'hour'] as const)('ignores the duration of a milestone by the %s', (unit) => {
    const tasks = (duration: number) => [
      t('m', '2026-03-05T08:00', { type: 'milestone', duration }),
      t('g', '2026-03-05T08:00'),
      t('m2', '2026-03-05T08:00', { type: 'milestone', duration, parentId: 'g' }),
      t('x', '2026-03-02T08:00', { dependencies: ['m'] }),
      t('y', '2026-03-02T08:00', { dependencies: ['g'] }),
      t('z', '2026-03-02T08:00', {
        type: 'milestone',
        duration,
        dependencies: [{ taskId: 'x', type: 'FF' }],
      }),
    ];
    const starts = (list: GanttTask[]) => list.map((x) => x.startDate);
    expect(starts(applyAutoSchedule(tasks(4), 'm', undefined, 'all', unit))).toEqual(
      starts(applyAutoSchedule(tasks(0), 'm', undefined, 'all', unit))
    );
  });

  it('by the hour, ends with no working time between them count as the same moment', () => {
    // Office hours: B ends Fri 16:00 and A Mon 08:00. Slack is measured the same way.
    const office = (d: Date) => isWeekend(d) || d.getHours() < 8 || d.getHours() >= 16;
    const tasks = [
      t('a', '2026-03-09T08:00', { type: 'milestone', duration: 0 }),
      t('b', '2026-03-06T15:00', { dependencies: [{ taskId: 'a', type: 'FF' }] }),
    ];
    expect(applyAutoSchedule(tasks, 'a', office, 'all', 'hour')).toBe(tasks);
    expect(getSlack(tasks, office, 'hour').get('a')).toBe(0);
  });
});
