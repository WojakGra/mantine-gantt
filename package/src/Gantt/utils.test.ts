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
  getEffectiveTask,
  getTaskEndDate,
  getTaskSpan,
  isWeekend,
  normalizeDependency,
  pixelToDate,
  shiftTask,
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

    it('excludes summary parents and ignores dependencies pointing at them', () => {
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
      // p is a parent → out of the graph; x's dep on p behaves like an unknown id.
      expect(getCriticalPath(tasks)).toEqual(new Set(['c']));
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
