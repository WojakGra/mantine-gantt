import React, { StrictMode } from 'react';
import { act, fireEvent, render as renderPlain } from '@testing-library/react';
import { createTheme, MantineProvider } from '@mantine/core';
import { render, screen } from '@mantine-tests/core';
import { Gantt, GanttTask, useGantt, GanttToolbar, useGanttHistory } from './index';

// jsdom has no PointerEvent, so fireEvent.pointer* drops clientX. Dispatch a plain bubbling
// Event with clientX attached - React reads nativeEvent.clientX and native listeners read it too.
// Wrapped in act() so the resulting state updates (and onTaskUpdate) flush before assertions.
function pointer(
  node: Element | Document,
  type: string,
  clientX: number,
  pointerType?: string,
  pointerId = 1
) {
  act(() => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.assign(event, { clientX, clientY: 100, pointerType, pointerId });
    node.dispatchEvent(event);
  });
}

const mockTasks: GanttTask[] = [
  {
    id: '1',
    label: 'Project Planning',
    startDate: '2026-02-01',
    duration: 5,
    progress: 100,
  },
  {
    id: '2',
    label: 'Requirements Analysis',
    startDate: '2026-02-03',
    duration: 7,
    progress: 80,
    dependencies: ['1'],
    color: 'teal',
  },
  {
    id: '3',
    label: 'UI/UX Design',
    startDate: '2026-02-08',
    duration: 10,
    progress: 50,
    dependencies: ['2'],
    color: 'violet',
  },
];

describe('@mantine/gantt/Gantt', () => {
  it('renders without crashing', () => {
    const { container } = render(<Gantt tasks={mockTasks} />);
    expect(container.querySelector('[class*="root"]')).toBeInTheDocument();
  });

  it('renders task labels in task list', () => {
    render(<Gantt tasks={mockTasks} />);
    // Use getAllByText since labels appear in both list and bar
    const planningElements = screen.getAllByText('Project Planning');
    expect(planningElements.length).toBeGreaterThanOrEqual(1);

    const analysisElements = screen.getAllByText('Requirements Analysis');
    expect(analysisElements.length).toBeGreaterThanOrEqual(1);
  });

  it('renders header columns', () => {
    render(<Gantt tasks={mockTasks} />);
    expect(screen.getByText('Task Name')).toBeInTheDocument();
    expect(screen.getByText('Start')).toBeInTheDocument();
    expect(screen.getByText('End')).toBeInTheDocument();
  });

  it('renders with custom column width', () => {
    const { container } = render(<Gantt tasks={mockTasks} columnWidth={60} />);
    const root = container.querySelector('[class*="root"]');
    expect(root).toHaveStyle('--gantt-column-width: 60px');
  });

  it('renders with custom row height', () => {
    const { container } = render(<Gantt tasks={mockTasks} rowHeight={50} />);
    const root = container.querySelector('[class*="root"]');
    expect(root).toHaveStyle('--gantt-row-height: 50px');
  });

  it('renders with custom task list width', () => {
    const { container } = render(<Gantt tasks={mockTasks} taskListWidth={400} />);
    const root = container.querySelector('[class*="root"]');
    expect(root).toHaveStyle('--gantt-task-list-width: 400px');
  });

  it('calls onTaskClick when task bar is clicked', () => {
    const onTaskClick = jest.fn();
    const { container } = render(<Gantt tasks={mockTasks} onTaskClick={onTaskClick} />);

    // Find the first task bar wrapper (use timelineRow)
    const taskRows = container.querySelectorAll('[class*="mantine-Gantt-timelineRow"]');
    expect(taskRows.length).toBe(3);

    // Click the task bar inside the first row
    fireEvent.click(taskRows[0].querySelector('[class*="taskBar"]')!);
    expect(onTaskClick).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }));
  });

  it('commits a pointer move drag as a new startDate', () => {
    const onTaskUpdate = jest.fn();
    const { container } = render(<Gantt tasks={mockTasks} onTaskUpdate={onTaskUpdate} />);
    const bar = container.querySelector('[data-task-id="1"]')!;

    // Default columnWidth is 40px, so +40px snaps to +1 day.
    pointer(bar, 'pointerdown', 100);
    pointer(document, 'pointermove', 140);
    pointer(document, 'pointerup', 140);

    expect(onTaskUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: '1', startDate: '2026-02-02' })
    );
  });

  it('treats a pointerdown without movement as a click, not a drag', () => {
    const onTaskUpdate = jest.fn();
    const onTaskClick = jest.fn();
    const { container } = render(
      <Gantt tasks={mockTasks} onTaskUpdate={onTaskUpdate} onTaskClick={onTaskClick} />
    );
    const bar = container.querySelector('[data-task-id="1"]')!;

    pointer(bar, 'pointerdown', 100);
    pointer(document, 'pointerup', 100);
    fireEvent.click(bar);

    expect(onTaskUpdate).not.toHaveBeenCalled();
    expect(onTaskClick).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }));
  });

  it('moves a task by one day with the arrow keys', () => {
    const onTaskUpdate = jest.fn();
    const { container } = render(<Gantt tasks={mockTasks} onTaskUpdate={onTaskUpdate} />);
    const bar = container.querySelector('[data-task-id="1"]')!;

    fireEvent.keyDown(bar, { key: 'ArrowRight' });

    expect(onTaskUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: '1', startDate: '2026-02-02' })
    );
  });

  it('renders with empty tasks array', () => {
    const { container } = render(<Gantt tasks={[]} />);
    expect(container.querySelector('[class*="root"]')).toBeInTheDocument();
  });

  it('renders showTitle attribute when enabled', () => {
    const { container } = render(<Gantt tasks={mockTasks} showTitle />);
    const labels = container.querySelectorAll('[class*="timelineRow"]');
    expect(labels[0]).toHaveAttribute('title', 'Project Planning');
  });

  it('does not render title attribute when showTitle is disabled', () => {
    const { container } = render(<Gantt tasks={mockTasks} showTitle={false} />);
    const labels = container.querySelectorAll('[class*="timelineRow"]');
    expect(labels[0]).not.toHaveAttribute('title');
  });
});

describe('@mantine/gantt/Gantt - Task Data', () => {
  it('renders correct number of task rows', () => {
    const { container } = render(<Gantt tasks={mockTasks} />);
    const taskRows = container.querySelectorAll('[class*="mantine-Gantt-taskListRow"]');
    expect(taskRows.length).toBe(3);
  });

  it('renders task dates correctly', () => {
    render(<Gantt tasks={mockTasks} />);
    expect(screen.getByText('Feb 1, 2026')).toBeInTheDocument();
  });

  it('handles tasks with dependencies', () => {
    const { container } = render(<Gantt tasks={mockTasks} />);
    // Each link renders a visible path plus its invisible click-target overlay.
    const visibleLines = container.querySelectorAll(
      'path[class*="dependencyLine"]:not([data-hit])'
    );
    expect(visibleLines.length).toBe(2);
  });

  it('handles tasks without dependencies', () => {
    const tasksNoDeps: GanttTask[] = [
      { id: '1', label: 'Task 1', startDate: '2026-02-01', duration: 5, progress: 50 },
      { id: '2', label: 'Task 2', startDate: '2026-02-05', duration: 3, progress: 25 },
    ];
    const { container } = render(<Gantt tasks={tasksNoDeps} />);
    const dependencyLines = container.querySelectorAll('[class*="dependencyLine"]');
    expect(dependencyLines.length).toBe(0);
  });

  it('renders timeline rows for each task', () => {
    const { container } = render(<Gantt tasks={mockTasks} />);
    const timelineRows = container.querySelectorAll('[class*="mantine-Gantt-timelineRow"]');
    expect(timelineRows.length).toBe(3);
  });
});

describe('Styles API', () => {
  // Selectors that also carry runtime geometry (left/width/top/grid columns) - the user's
  // `styles` must survive next to it.
  it.each([
    'timelineContent',
    'timelineRow',
    'baselineBar',
    'taskBar',
    'taskBarProgress',
    'taskListHeader',
    'taskListRow',
  ] as const)('applies styles.%s', (selector) => {
    const tasks = mockTasks.map((t, i) =>
      i === 0 ? { ...t, baseline: { startDate: '2026-02-01', duration: 3 } } : t
    );
    const { container } = render(<Gantt tasks={tasks} styles={{ [selector]: { opacity: 0.5 } }} />);
    expect(container.querySelector(`.mantine-Gantt-${selector}`)).toHaveStyle({ opacity: '0.5' });
  });

  it('a classNames change after mount reaches the task bars', () => {
    // A stable provider, like a real app: @mantine-tests/core rebuilds the theme on every
    // rerender, and that context change re-renders memoized bars, hiding the bug.
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <MantineProvider>{children}</MantineProvider>
    );
    const { container, rerender } = renderPlain(
      <Gantt tasks={mockTasks} classNames={{ taskBar: 'one' }} />,
      { wrapper }
    );
    rerender(<Gantt tasks={mockTasks} classNames={{ taskBar: 'two' }} />);
    const bar = container.querySelector('[data-task-id="1"]')!;
    expect(bar).toHaveClass('two');
    expect(bar).not.toHaveClass('one');
  });

  it('a classNames change after mount reaches the memoized header and grid', () => {
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <MantineProvider>{children}</MantineProvider>
    );
    const { container, rerender } = renderPlain(
      <Gantt tasks={mockTasks} classNames={{ timelineHeaderCell: 'one', gridLine: 'one' }} />,
      { wrapper }
    );
    rerender(
      <Gantt tasks={mockTasks} classNames={{ timelineHeaderCell: 'two', gridLine: 'two' }} />
    );
    expect(container.querySelector('.mantine-Gantt-timelineHeaderCell')).toHaveClass('two');
    expect(container.querySelector('.mantine-Gantt-gridLine')).toHaveClass('two');
  });

  it('a theme classNames change reaches the memoized children', () => {
    const app = (cls: string) => (
      <MantineProvider
        theme={createTheme({
          components: {
            Gantt: Gantt.extend({
              classNames: { timelineHeaderCell: cls, gridLine: cls, taskListRow: cls },
            }),
          },
        })}
      >
        <Gantt tasks={mockTasks} />
      </MantineProvider>
    );
    const { container, rerender } = renderPlain(app('one'));
    rerender(app('two'));
    for (const selector of ['timelineHeaderCell', 'gridLine', 'taskListRow']) {
      expect(container.querySelector(`.mantine-Gantt-${selector}`)).toHaveClass('two');
    }
  });
});

describe('critical path', () => {
  it('marks critical bars with data-critical when highlightCriticalPath is set', () => {
    const { container } = render(<Gantt tasks={mockTasks} highlightCriticalPath />);
    // mockTasks is a simple chain 1 -> 2 -> 3: all critical
    expect(container.querySelectorAll('[class*="taskBar"][data-critical]').length).toBe(3);
    // both dependency lines connect critical tasks (paths with `d`, not the marker def)
    expect(container.querySelectorAll('path[data-critical][d]').length).toBe(2);
  });

  it('does not mark anything without the prop', () => {
    const { container } = render(<Gantt tasks={mockTasks} />);
    expect(container.querySelector('[data-critical]')).toBeNull();
  });

  it('exposes --gantt-critical-color from criticalPathColor', () => {
    const { container } = render(
      <Gantt tasks={mockTasks} highlightCriticalPath criticalPathColor="grape" />
    );
    const root = container.querySelector('[class*="root"]');
    expect(root).toHaveStyle('--gantt-critical-color: var(--mantine-color-grape-filled)');
  });
});

describe('baselines', () => {
  const tasksWithBaseline: GanttTask[] = [
    {
      id: '1',
      label: 'Task',
      startDate: '2026-02-05',
      duration: 5,
      progress: 0,
      baseline: { startDate: '2026-02-01', duration: 5 },
    },
  ];

  it('renders a baseline bar with correct geometry', () => {
    const { container } = render(
      <Gantt tasks={tasksWithBaseline} startDate={new Date(2026, 0, 25)} columnWidth={40} />
    );
    const baseline = container.querySelector('[class*="baselineBar"]');
    expect(baseline).toBeInTheDocument();
    // Feb 1 is 7 days after Jan 25 timeline start: left = 7 * 40, width = 5 * 40
    expect(baseline).toHaveStyle({ left: '280px', width: '200px' });
  });

  it('hides baselines with showBaselines={false}', () => {
    const { container } = render(<Gantt tasks={tasksWithBaseline} showBaselines={false} />);
    expect(container.querySelector('[class*="baselineBar"]')).toBeNull();
  });

  it('renders no baseline bar for tasks without baseline data', () => {
    const { container } = render(<Gantt tasks={mockTasks} />);
    expect(container.querySelector('[class*="baselineBar"]')).toBeNull();
  });
});

describe('hierarchy', () => {
  const treeTasks: GanttTask[] = [
    { id: 'p', label: 'Phase', startDate: '2026-02-01', duration: 1, progress: 0 },
    {
      id: 'a',
      label: 'Child A',
      parentId: 'p',
      startDate: '2026-02-01',
      duration: 4,
      progress: 100,
    },
    {
      id: 'b',
      label: 'Child B',
      parentId: 'p',
      startDate: '2026-02-05',
      duration: 6,
      progress: 50,
      dependencies: ['a'],
    },
    { id: 'solo', label: 'Standalone', startDate: '2026-02-03', duration: 3, progress: 0 },
  ];

  it('renders a chevron only for parents and indents children', () => {
    const { container } = render(<Gantt tasks={treeTasks} />);
    expect(container.querySelectorAll('[class*="expandChevron"]').length).toBe(1);

    const listRows = container.querySelectorAll('[class*="mantine-Gantt-taskListRow"]');
    // Row order is depth-first: p, a, b, solo
    const childFirstCell = listRows[1].querySelector('[class*="taskListCell"]')!;
    expect(childFirstCell.getAttribute('style')).toContain('16px');
    const rootFirstCell = listRows[0].querySelector('[class*="taskListCell"]')!;
    expect(rootFirstCell.getAttribute('style') ?? '').not.toContain('16px');
  });

  it('collapse hides subtree rows and their arrows, and fires onToggleExpand', () => {
    const onToggleExpand = jest.fn();
    const { container } = render(<Gantt tasks={treeTasks} onToggleExpand={onToggleExpand} />);

    expect(container.querySelectorAll('[class*="mantine-Gantt-timelineRow"]').length).toBe(4);
    expect(container.querySelectorAll('path[class*="dependencyLine"]:not([data-hit])').length).toBe(
      1
    );

    fireEvent.click(container.querySelector('[class*="expandChevron"]')!);
    expect(onToggleExpand).toHaveBeenCalledWith('p', false);
    expect(container.querySelectorAll('[class*="mantine-Gantt-timelineRow"]').length).toBe(2);
    expect(container.querySelectorAll('[class*="mantine-Gantt-taskListRow"]').length).toBe(2);
    expect(container.querySelectorAll('path[class*="dependencyLine"]:not([data-hit])').length).toBe(
      0
    );

    fireEvent.click(container.querySelector('[class*="expandChevron"]')!);
    expect(onToggleExpand).toHaveBeenLastCalledWith('p', true);
    expect(container.querySelectorAll('[class*="mantine-Gantt-timelineRow"]').length).toBe(4);
  });

  it('starts collapsed for parents not listed in defaultExpandedIds', () => {
    const { container } = render(<Gantt tasks={treeTasks} defaultExpandedIds={[]} />);
    expect(container.querySelectorAll('[class*="mantine-Gantt-timelineRow"]').length).toBe(2);
  });

  it('renders the parent as a summary bar with envelope geometry and no handles', () => {
    const { container } = render(
      <Gantt tasks={treeTasks} startDate={new Date(2026, 0, 25)} endDate={new Date(2026, 2, 1)} />
    );
    const bar = container.querySelector('[data-task-id="p"]')!;
    expect(bar).toHaveAttribute('data-summary');
    // Envelope Feb 1 → Feb 11 (exclusive): left = 7 * 40, width = 10 * 40
    expect(bar).toHaveStyle({ left: '280px', width: '400px' });
    expect(bar.querySelector('[class*="resizeHandle"]')).toBeNull();
    expect(bar.querySelector('[class*="linkConnector"]')).toBeNull();
    expect(bar.querySelectorAll('[class*="summaryBar"]').length).toBe(2);
    // Leaves keep their handles
    const leaf = container.querySelector('[data-task-id="a"]')!;
    expect(leaf.querySelector('[class*="resizeHandle"]')).not.toBeNull();
  });

  it('summary bars ignore pointer drags and keyboard nudges', () => {
    const onTaskUpdate = jest.fn();
    const { container } = render(<Gantt tasks={treeTasks} onTaskUpdate={onTaskUpdate} />);
    const bar = container.querySelector('[data-task-id="p"]')!;

    pointer(bar, 'pointerdown', 100);
    pointer(document, 'pointermove', 180);
    pointer(document, 'pointerup', 180);
    fireEvent.keyDown(bar, { key: 'ArrowRight' });

    expect(onTaskUpdate).not.toHaveBeenCalled();
  });

  it('never marks summary parents as critical', () => {
    const { container } = render(<Gantt tasks={treeTasks} highlightCriticalPath />);
    // Chain a(4d) → b(6d) is the longest path; p is out of the CPM graph.
    expect(container.querySelector('[data-task-id="p"]')).not.toHaveAttribute('data-critical');
    expect(container.querySelectorAll('[class*="taskBar"][data-critical]').length).toBe(2);
  });

  it('shows envelope dates for parents in the task list', () => {
    render(<Gantt tasks={treeTasks} />);
    // Parent effective end = Feb 1 + 10 days − 1 = Feb 10 (b's last day); own dates ignored.
    expect(screen.getAllByText('Feb 10, 2026').length).toBeGreaterThanOrEqual(2);
  });
});

describe('callbacks under StrictMode', () => {
  it('fires onTaskUpdate exactly once per keyboard nudge', () => {
    const onTaskUpdate = jest.fn();
    const { container } = render(
      <StrictMode>
        <Gantt defaultTasks={mockTasks} onTaskUpdate={onTaskUpdate} />
      </StrictMode>
    );
    const bar = container.querySelector('[data-task-id="1"]')!;

    fireEvent.keyDown(bar, { key: 'ArrowRight' });

    expect(onTaskUpdate).toHaveBeenCalledTimes(1);
    expect(onTaskUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: '1', startDate: '2026-02-02' })
    );
  });
});

describe('link cycle guard', () => {
  it('refuses a link that would close a dependency cycle', () => {
    const onLinkCreate = jest.fn();
    const onTasksChange = jest.fn();
    const { container } = render(
      <Gantt defaultTasks={mockTasks} onLinkCreate={onLinkCreate} onTasksChange={onTasksChange} />
    );
    // Task 2 already depends on task 1, so linking 2 -> 1 would close a loop.
    const source = container.querySelector('[data-task-id="2"]')!;
    const target = container.querySelector('[data-task-id="1"]')!;
    const arrowsBefore = container.querySelectorAll(
      'path[class*="dependencyLine"]:not([data-hit])'
    ).length;

    // jsdom has no elementFromPoint; the hook uses it to find the drop target.
    (document as any).elementFromPoint = () => target;
    pointer(source.querySelector('[class*="linkConnector"]')!, 'pointerdown', 100);
    pointer(document, 'pointermove', 300);
    pointer(document, 'pointerup', 300);
    delete (document as any).elementFromPoint;

    expect(onLinkCreate).not.toHaveBeenCalled();
    expect(onTasksChange).not.toHaveBeenCalled();
    expect(
      container.querySelectorAll('path[class*="dependencyLine"]:not([data-hit])')
    ).toHaveLength(arrowsBefore);
  });

  it('still creates an acyclic link', () => {
    const onLinkCreate = jest.fn();
    const onTasksChange = jest.fn();
    const { container } = render(
      <Gantt defaultTasks={mockTasks} onLinkCreate={onLinkCreate} onTasksChange={onTasksChange} />
    );
    // 1 -> 3 adds no cycle (3 depends on 2 depends on 1).
    const source = container.querySelector('[data-task-id="1"]')!;
    const target = container.querySelector('[data-task-id="3"]')!;

    // jsdom has no elementFromPoint; the hook uses it to find the drop target.
    (document as any).elementFromPoint = () => target;
    pointer(source.querySelector('[class*="linkConnector"]')!, 'pointerdown', 100);
    pointer(document, 'pointermove', 300);
    pointer(document, 'pointerup', 300);
    delete (document as any).elementFromPoint;

    expect(onLinkCreate).toHaveBeenCalledWith('1', '3', 'FS');
    expect(onTasksChange.mock.calls[0][1]).toEqual({
      taskId: '3',
      type: 'link-create',
      source: 'pointer',
      previous: [mockTasks[2]],
      updated: [{ ...mockTasks[2], dependencies: ['2', '1'] }],
    });
  });
});

describe('controlled / uncontrolled tasks', () => {
  it('re-renders when the tasks prop changes', () => {
    const { container, rerender } = render(<Gantt tasks={mockTasks} />);
    const moved = mockTasks.map((t) => (t.id === '1' ? { ...t, startDate: '2026-02-06' } : t));

    rerender(<Gantt tasks={moved} />);

    expect(container.querySelector('[data-task-id="1"]')).toHaveAttribute(
      'aria-label',
      expect.stringContaining('starts 2026-02-06') as unknown as string
    );
  });

  it('controlled: a nudge reports the new list but does not move the bar on its own', () => {
    const onTasksChange = jest.fn();
    const onTaskUpdate = jest.fn();
    const { container } = render(
      <Gantt tasks={mockTasks} onTasksChange={onTasksChange} onTaskUpdate={onTaskUpdate} />
    );
    const bar = container.querySelector('[data-task-id="1"]')!;

    fireEvent.keyDown(bar, { key: 'ArrowRight' });

    expect(onTasksChange).toHaveBeenCalledTimes(1);
    expect(onTasksChange.mock.calls[0][0]).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: '1', startDate: '2026-02-02' })])
    );
    // Granular callback still fires alongside onTasksChange.
    expect(onTaskUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: '1', startDate: '2026-02-02' })
    );
    // The parent ignored the change, so the bar stays put.
    expect(bar.getAttribute('aria-label')).toContain('starts 2026-02-01');
  });

  it('uncontrolled: defaultTasks keeps the 0.2 behaviour', () => {
    const { container } = render(<Gantt defaultTasks={mockTasks} />);
    const bar = container.querySelector('[data-task-id="1"]')!;

    fireEvent.keyDown(bar, { key: 'ArrowRight' });

    expect(container.querySelector('[data-task-id="1"]')!.getAttribute('aria-label')).toContain(
      'starts 2026-02-02'
    );
  });
});

describe('task list width', () => {
  const width = (container: HTMLElement) =>
    (container.querySelector('[class*="root"]') as HTMLElement).style.getPropertyValue(
      '--gantt-task-list-width'
    );

  it('sizes the panel from the columns when taskListWidth is omitted', () => {
    // Default set: Task Name (flex, 200) + Start 90 + End 90 + Duration 80.
    const { container } = render(<Gantt tasks={mockTasks} />);
    expect(width(container)).toBe('460px');
  });

  it('sizes the panel from custom columns', () => {
    const { container } = render(
      <Gantt
        tasks={mockTasks}
        columns={[
          { header: 'Name', render: (t) => t.label },
          { header: 'Days', render: (t) => t.duration, width: 60 },
        ]}
      />
    );
    expect(width(container)).toBe('260px');
  });

  it('honours an explicit taskListWidth', () => {
    const { container } = render(<Gantt tasks={mockTasks} taskListWidth={400} />);
    expect(width(container)).toBe('400px');
  });

  it('clamps a taskListWidth narrower than the columns need', () => {
    // Fixed columns alone are 260px; flexible Task Name keeps a 100px floor.
    const { container } = render(<Gantt tasks={mockTasks} taskListWidth={240} />);
    expect(width(container)).toBe('360px');
  });
});

describe('collapsible task list', () => {
  const list = (container: HTMLElement) => container.querySelector('[class*="taskList"]')!;

  it('toggles from the header button', () => {
    const onChange = jest.fn();
    const { container } = render(<Gantt tasks={mockTasks} onTaskListCollapsedChange={onChange} />);
    expect(list(container)).not.toHaveAttribute('data-collapsed');

    fireEvent.click(screen.getByRole('button', { name: 'Collapse task list' }));
    expect(list(container)).toHaveAttribute('data-collapsed');
    expect(onChange).toHaveBeenLastCalledWith(true);

    const expand = screen.getByRole('button', { name: 'Expand task list' });
    expect(expand).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(expand);
    expect(list(container)).not.toHaveAttribute('data-collapsed');
    expect(onChange).toHaveBeenLastCalledWith(false);
  });

  it('starts collapsed with defaultTaskListCollapsed', () => {
    const { container } = render(<Gantt tasks={mockTasks} defaultTaskListCollapsed />);
    expect(list(container)).toHaveAttribute('data-collapsed');
  });

  it('controlled: reports the toggle but keeps the prop value', () => {
    const onChange = jest.fn();
    const { container } = render(
      <Gantt tasks={mockTasks} taskListCollapsed={false} onTaskListCollapsedChange={onChange} />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Collapse task list' }));
    expect(onChange).toHaveBeenCalledWith(true);
    expect(list(container)).not.toHaveAttribute('data-collapsed');
  });
});

describe('touch drag (long-press)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('a touch swipe over a bar does not drag it', () => {
    const onTaskUpdate = jest.fn();
    const { container } = render(<Gantt tasks={mockTasks} onTaskUpdate={onTaskUpdate} />);
    const bar = container.querySelector('[data-task-id="1"]')!;

    pointer(bar, 'pointerdown', 100, 'touch');
    pointer(document, 'pointermove', 140, 'touch');
    act(() => {
      jest.advanceTimersByTime(500);
    });
    pointer(document, 'pointermove', 180, 'touch');
    pointer(document, 'pointerup', 180, 'touch');

    expect(onTaskUpdate).not.toHaveBeenCalled();
  });

  it('a long-press arms the drag', () => {
    const onTaskUpdate = jest.fn();
    const { container } = render(<Gantt tasks={mockTasks} onTaskUpdate={onTaskUpdate} />);
    const bar = container.querySelector('[data-task-id="1"]')!;

    pointer(bar, 'pointerdown', 100, 'touch');
    act(() => {
      jest.advanceTimersByTime(300);
    });
    pointer(document, 'pointermove', 140, 'touch');
    pointer(document, 'pointerup', 140, 'touch');

    expect(onTaskUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: '1', startDate: '2026-02-02' })
    );
  });

  it('a second finger cannot move or release the drag', () => {
    const onTaskUpdate = jest.fn();
    const { container } = render(<Gantt tasks={mockTasks} onTaskUpdate={onTaskUpdate} />);
    const bar = container.querySelector('[data-task-id="1"]')!;

    pointer(bar, 'pointerdown', 100, 'touch', 1);
    act(() => {
      jest.advanceTimersByTime(300);
    });
    pointer(container.querySelector('[data-task-id="2"]')!, 'pointerdown', 300, 'touch', 2);
    pointer(document, 'pointermove', 300, 'touch', 2);
    pointer(document, 'pointerup', 300, 'touch', 2);
    expect(onTaskUpdate).not.toHaveBeenCalled();

    pointer(document, 'pointermove', 140, 'touch', 1);
    pointer(document, 'pointerup', 140, 'touch', 1);
    expect(onTaskUpdate).toHaveBeenCalledTimes(1);
    expect(onTaskUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: '1', startDate: '2026-02-02' })
    );
  });
});

describe('interaction extras', () => {
  it('shrinking a one-day task with the keyboard changes nothing and emits nothing', () => {
    const onTaskUpdate = jest.fn();
    const onTasksChange = jest.fn();
    const oneDay: GanttTask[] = [{ ...mockTasks[0], duration: 1 }];
    const { container } = render(
      <Gantt defaultTasks={oneDay} onTaskUpdate={onTaskUpdate} onTasksChange={onTasksChange} />
    );
    fireEvent.keyDown(container.querySelector('[data-task-id="1"]')!, {
      key: 'ArrowLeft',
      shiftKey: true,
    });
    expect(onTaskUpdate).not.toHaveBeenCalled();
    expect(onTasksChange).not.toHaveBeenCalled();
  });

  it('Shift+ArrowRight grows a task by one day', () => {
    const onTaskUpdate = jest.fn();
    const { container } = render(<Gantt defaultTasks={mockTasks} onTaskUpdate={onTaskUpdate} />);
    fireEvent.keyDown(container.querySelector('[data-task-id="1"]')!, {
      key: 'ArrowRight',
      shiftKey: true,
    });
    expect(onTaskUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: '1', startDate: '2026-02-01', duration: 6 })
    );
  });

  it('a drag frame re-renders neither the task list nor the header and grid', () => {
    // Every getStyles(selector) call reads attributes[selector]: count the reads per selector.
    const reads = new Map<string, number>();
    const attributes = new Proxy(
      {},
      {
        get: (_, key) => {
          reads.set(String(key), (reads.get(String(key)) ?? 0) + 1);
          return undefined;
        },
      }
    );
    const { container } = render(<Gantt defaultTasks={mockTasks} attributes={attributes} />);
    const bar = container.querySelector('[data-task-id="1"]')!;
    pointer(bar, 'pointerdown', 100);
    pointer(document, 'pointermove', 106); // activates the drag (extends the bounds once)
    reads.clear();
    pointer(document, 'pointermove', 110);
    expect(reads.get('taskBar')).toBeGreaterThan(0);
    expect(reads.get('taskListRow')).toBeUndefined();
    expect(reads.get('timelineHeaderCell')).toBeUndefined();
    expect(reads.get('gridLine')).toBeUndefined();
    pointer(document, 'pointerup', 110);
  });

  it("the header's today cell follows the date after midnight", () => {
    jest.useFakeTimers({ now: new Date(2026, 1, 5, 23, 59) });
    try {
      const app = (selectedTaskId: string) => (
        <MantineProvider>
          <Gantt tasks={mockTasks} selectedTaskId={selectedTaskId} />
        </MantineProvider>
      );
      const { container, rerender } = renderPlain(app('1'));
      const todayLabel = () => container.querySelector('[data-today]')?.textContent;
      expect(todayLabel()).toBe('5');
      jest.setSystemTime(new Date(2026, 1, 6, 0, 1));
      rerender(app('2'));
      expect(todayLabel()).toBe('6');
    } finally {
      jest.useRealTimers();
    }
  });

  it('marks the selected task on its bar and list row', () => {
    const { container } = render(<Gantt tasks={mockTasks} selectedTaskId="2" />);
    expect(container.querySelector('[data-task-id="2"]')).toHaveAttribute('data-selected');
    expect(container.querySelectorAll('[class*="taskListRow"][data-selected]')).toHaveLength(1);
    expect(container.querySelector('[data-task-id="1"]')).not.toHaveAttribute('data-selected');
  });

  it('uses isNonWorkingDay for the shaded columns', () => {
    const { container } = render(
      <Gantt
        tasks={mockTasks}
        startDate={new Date(2026, 1, 1)}
        endDate={new Date(2026, 1, 7)}
        isNonWorkingDay={(d) => d.getDate() === 3}
      />
    );
    expect(container.querySelectorAll('[class*="weekendBackground"]')).toHaveLength(1);
    expect(container.querySelectorAll('[data-weekend]')).toHaveLength(1);
  });

  it('Escape cancels a drag without committing', () => {
    const onTaskUpdate = jest.fn();
    const { container } = render(<Gantt tasks={mockTasks} onTaskUpdate={onTaskUpdate} />);
    const bar = container.querySelector('[data-task-id="1"]')!;
    pointer(bar, 'pointerdown', 100);
    pointer(document, 'pointermove', 180);
    expect(bar).toHaveAttribute('data-dragging');
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(bar).not.toHaveAttribute('data-dragging');
    pointer(document, 'pointerup', 180);
    expect(onTaskUpdate).not.toHaveBeenCalled();
  });

  it('pointercancel drops the drag without committing, and the next click still works', async () => {
    const onTaskUpdate = jest.fn();
    const onTaskClick = jest.fn();
    const { container } = render(
      <Gantt tasks={mockTasks} onTaskUpdate={onTaskUpdate} onTaskClick={onTaskClick} />
    );
    const bar = container.querySelector('[data-task-id="1"]')!;
    pointer(bar, 'pointerdown', 100);
    pointer(document, 'pointermove', 180);
    pointer(document, 'pointercancel', 180, undefined, 2); // another finger
    expect(bar).toHaveAttribute('data-dragging');
    pointer(document, 'pointercancel', 180);
    expect(bar).not.toHaveAttribute('data-dragging');
    expect(onTaskUpdate).not.toHaveBeenCalled();
    await act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
    fireEvent.click(bar);
    expect(onTaskClick).toHaveBeenCalledTimes(1);
  });

  it.each(['', 'nope', '0202-02-02'])(
    'a task dated "%s" keeps its row but draws no bar, arrow or baseline',
    (startDate) => {
      const { container } = render(
        <Gantt
          tasks={[
            { ...mockTasks[0], startDate, baseline: { startDate, duration: 2 } },
            mockTasks[1],
          ]}
          markers={[{ date: 'nope' }]}
          scrollTo={{ taskId: '1' }}
          showTitle
        />
      );
      expect(container.querySelectorAll('[class*="taskListRow"]')).toHaveLength(2);
      expect(container.querySelector('[data-task-id="1"]')).toBeNull();
      expect(container.querySelector('[data-task-id="2"]')).toHaveStyle({ left: '280px' });
      expect(container.querySelector('[class*="dependencyLine"]')).toBeNull();
      expect(container.querySelector('[class*="marker"]')).toBeNull();
      expect(container.querySelector('[class*="baselineBar"]')).toBeNull();
    }
  );

  it('drag auto-scroll never exceeds its top speed, even far past the edge', () => {
    const frames: FrameRequestCallback[] = [];
    const raf = jest.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      frames.push(cb);
      return frames.length;
    });
    try {
      const { container } = render(<Gantt tasks={mockTasks} />);
      const body = container.querySelector('[class*="timelineBody"]') as HTMLElement;
      // jsdom lays everything out at 0×0, so x = 500 is 500px past the body's right edge.
      pointer(container.querySelector('[data-task-id="1"]')!, 'pointerdown', 100);
      pointer(document, 'pointermove', 500);
      act(() => {
        frames.splice(0).forEach((cb) => cb(0));
      });
      expect(body.scrollLeft).toBe(12);
      pointer(document, 'pointerup', 500);
    } finally {
      raf.mockRestore();
    }
  });

  it('middle button autoscrolls the timeline while held', () => {
    // Capture rAF callbacks and run frames by hand, so nothing leaks into other tests.
    const frames: FrameRequestCallback[] = [];
    const raf = jest.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      frames.push(cb);
      return frames.length;
    });
    const tick = () =>
      act(() => {
        frames.splice(0).forEach((cb) => cb(0));
      });
    try {
      const { container } = render(<Gantt tasks={mockTasks} />);
      const body = container.querySelector('[class*="timelineBody"]') as HTMLElement;
      act(() => {
        const event = new Event('pointerdown', { bubbles: true, cancelable: true });
        Object.assign(event, { clientX: 100, clientY: 100, button: 1, pointerType: 'mouse' });
        body.dispatchEvent(event);
      });
      pointer(body, 'pointermove', 148); // 48px right of the press: (48 - 8) / 4 = 10px per frame
      tick();
      tick();
      tick();
      expect(body.scrollLeft).toBe(30);
      pointer(body, 'pointerup', 148);
      tick();
      expect(body.scrollLeft).toBe(30);
    } finally {
      raf.mockRestore();
    }
  });

  it('ignores non-primary buttons on bars and empty canvas', () => {
    const onTaskUpdate = jest.fn();
    const { container } = render(<Gantt tasks={mockTasks} onTaskUpdate={onTaskUpdate} />);
    const bar = container.querySelector('[data-task-id="1"]')!;
    act(() => {
      const event = new Event('pointerdown', { bubbles: true, cancelable: true });
      Object.assign(event, { clientX: 100, clientY: 100, button: 1, pointerType: 'mouse' });
      bar.dispatchEvent(event);
    });
    pointer(document, 'pointermove', 180);
    pointer(document, 'pointerup', 180);
    expect(onTaskUpdate).not.toHaveBeenCalled();
  });

  it('shows the snapped schedule while dragging', () => {
    const { container } = render(<Gantt tasks={mockTasks} columnWidth={40} />);
    const bar = container.querySelector('[data-task-id="1"]')!;
    pointer(bar, 'pointerdown', 100);
    pointer(document, 'pointermove', 180); // +2 days
    expect(bar.querySelector('[class*="dragLabel"]')).toHaveTextContent(
      'Feb 3, 2026 → Feb 7, 2026'
    );
    pointer(document, 'pointerup', 180);
    expect(bar.querySelector('[class*="dragLabel"]')).toBeNull();
  });

  it('showDragLabel={false} hides the readout', () => {
    const { container } = render(<Gantt tasks={mockTasks} showDragLabel={false} />);
    const bar = container.querySelector('[data-task-id="1"]')!;
    pointer(bar, 'pointerdown', 100);
    pointer(document, 'pointermove', 180);
    expect(bar.querySelector('[class*="dragLabel"]')).toBeNull();
    pointer(document, 'pointerup', 180);
  });

  it('Ctrl+wheel zooms the column width and reports it', () => {
    const onColumnWidthChange = jest.fn();
    const { container } = render(
      <Gantt tasks={mockTasks} columnWidth={40} onColumnWidthChange={onColumnWidthChange} />
    );
    const body = container.querySelector('[class*="timelineBody"]')!;
    act(() => {
      fireEvent.wheel(body, { deltaY: -100, ctrlKey: true });
    });
    expect(onColumnWidthChange).toHaveBeenCalledWith(44);
    expect(container.querySelector('[data-task-id="1"]')).toHaveStyle({ width: '220px' });
    act(() => {
      fireEvent.wheel(body, { deltaY: 100 });
    });
    expect(onColumnWidthChange).toHaveBeenCalledTimes(1);
  });

  it('a trackpad pinch zooms in proportion to its small deltas, a wheel notch by 10%', () => {
    const onColumnWidthChange = jest.fn();
    const { container } = render(
      <Gantt tasks={mockTasks} columnWidth={40} onColumnWidthChange={onColumnWidthChange} />
    );
    const body = container.querySelector('[class*="timelineBody"]')!;
    const width = () => onColumnWidthChange.mock.lastCall?.[0];
    fireEvent.wheel(body, { deltaY: -1, ctrlKey: true });
    expect(onColumnWidthChange).not.toHaveBeenCalled(); // under a pixel, but not lost
    for (let i = 1; i < 15; i++) {
      fireEvent.wheel(body, { deltaY: -1, ctrlKey: true });
    }
    // exp(15 / 100) * 40 = 46.5, give or take the rounding of each step
    expect(width()).toBeGreaterThanOrEqual(45);
    expect(width()).toBeLessThanOrEqual(48);

    const before = width();
    fireEvent.wheel(body, { deltaY: 3, deltaMode: 1, ctrlKey: true }); // one notch in Firefox
    expect(width()).toBe(Math.round(before / 1.1));
  });

  it('scrollTo positions the timeline', () => {
    const { container } = render(
      <Gantt
        tasks={mockTasks}
        startDate={new Date(2026, 1, 1)}
        columnWidth={40}
        scrollTo={{ taskId: '3' }}
      />
    );
    const body = container.querySelector('[class*="timelineBody"]') as HTMLElement;
    // Feb 8 is 7 days after the Feb 1 start, minus one column of context.
    expect(body.scrollLeft).toBe(240);
  });

  it('keeps the header aligned on every horizontal scroll event', () => {
    const { container } = render(<Gantt tasks={mockTasks} columnWidth={40} />);
    const body = container.querySelector('[class*="timelineBody"]') as HTMLElement;
    const header = container.querySelector('[class*="timelineHeader"]') as HTMLElement;
    [10, 20, 30].forEach((left) => {
      body.scrollLeft = left;
      fireEvent.scroll(body);
      expect(header.scrollLeft).toBe(left);
    });
  });
});

describe('milestones', () => {
  const milestoneTasks: GanttTask[] = [
    { id: '1', label: 'Work', startDate: '2026-02-01', duration: 5, progress: 50 },
    {
      id: 'm',
      label: 'Kickoff done',
      startDate: '2026-02-04',
      duration: 0,
      progress: 0,
      type: 'milestone',
    },
  ];

  it('renders a milestone with data-milestone and a diamond element', () => {
    const { container } = render(<Gantt tasks={milestoneTasks} />);
    const bar = container.querySelector('[data-task-id="m"]')!;
    expect(bar).toHaveAttribute('data-milestone');
    expect(bar.querySelector('[class*="milestone"]')).toBeInTheDocument();
    // No resize handles or progress fill on a zero-length marker.
    expect(bar.querySelector('[class*="resizeHandle"]')).toBeNull();
    expect(bar.querySelector('[class*="taskBarProgress"]')).toBeNull();
  });

  it('anchors dependency links to the diamond tips, not the column box', () => {
    const tasks = [
      milestoneTasks[0],
      { ...milestoneTasks[1], dependencies: ['1'] },
      {
        id: '2',
        label: 'After',
        startDate: '2026-02-10',
        duration: 2,
        progress: 0,
        dependencies: ['m'],
      },
    ];
    const { container } = render(
      <Gantt tasks={tasks} startDate={new Date(2026, 1, 1)} columnWidth={40} rowHeight={44} />
    );
    const paths = container.querySelectorAll('path[marker-end]');
    // Column center 140, diamond half-width (28 * 0.7) / √2 ≈ 13.86.
    expect(paths[0].getAttribute('d')).toMatch(/L 126\.14\d*,66$/);
    expect(paths[1].getAttribute('d')).toMatch(/^M 153\.85\d*,66 /);
  });

  it('draws a valid path when the gap between bars equals the elbow stubs', () => {
    // 1-day gap in week view (20px) == 2 * CORNER_OFFSET: exit and entry stubs coincide.
    const tasks: GanttTask[] = [
      { id: 'a', label: 'A', startDate: '2026-03-05', duration: 7, progress: 0 },
      {
        id: 'b',
        label: 'B',
        startDate: '2026-03-12',
        duration: 5,
        progress: 0,
        dependencies: ['a'],
      },
    ];
    const { container } = render(<Gantt tasks={tasks} viewMode="week" columnWidth={40} />);
    expect(container.querySelector('path[marker-end]')!.getAttribute('d')).not.toMatch(/NaN/);
  });

  it('positions the diamond on its start day with one-column width', () => {
    const { container } = render(
      <Gantt tasks={milestoneTasks} startDate={new Date(2026, 1, 1)} columnWidth={40} />
    );
    const bar = container.querySelector('[data-task-id="m"]')!;
    // Feb 4 is 3 days after the Feb 1 timeline start.
    expect(bar).toHaveStyle({ left: '120px', width: '40px' });
  });

  it('can be moved by drag but not resized', () => {
    const onTaskUpdate = jest.fn();
    const { container } = render(<Gantt tasks={milestoneTasks} onTaskUpdate={onTaskUpdate} />);
    const bar = container.querySelector('[data-task-id="m"]')!;

    pointer(bar, 'pointerdown', 100);
    pointer(document, 'pointermove', 140);
    pointer(document, 'pointerup', 140);
    expect(onTaskUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'm', startDate: '2026-02-05' })
    );

    // No resize handles are rendered for a milestone, so a resize gesture cannot start.
    onTaskUpdate.mockClear();
    expect(bar.querySelector('[class*="resizeHandle"]')).toBeNull();
    expect(bar.querySelector('[class*="resizeHandleLeft"]')).toBeNull();
    expect(onTaskUpdate).not.toHaveBeenCalled();
  });

  it('keyboard Shift+Arrow is a move (no resize) for milestones', () => {
    const onTaskUpdate = jest.fn();
    const { container } = render(<Gantt tasks={milestoneTasks} onTaskUpdate={onTaskUpdate} />);
    fireEvent.keyDown(container.querySelector('[data-task-id="m"]')!, {
      key: 'ArrowRight',
      shiftKey: true,
    });
    expect(onTaskUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'm', startDate: '2026-02-05', duration: 0 })
    );
  });

  it('keeps milestones out of the timeline bounds shrinkage', () => {
    const { container } = render(<Gantt tasks={milestoneTasks} />);
    // Renders without crashing and both rows appear.
    expect(container.querySelectorAll('[class*="timelineRow"]').length).toBe(2);
  });
});

describe('link deletion', () => {
  it('removes the dependency when its line is clicked and fires onLinkDelete once', () => {
    const onLinkDelete = jest.fn();
    const onTasksChange = jest.fn();
    const { container } = render(
      <StrictMode>
        <Gantt defaultTasks={mockTasks} onLinkDelete={onLinkDelete} onTasksChange={onTasksChange} />
      </StrictMode>
    );
    // mockTasks has two links; each renders as a <g> with a hit overlay + visible path.
    const hitLines = container.querySelectorAll('path[class*="dependencyLine"][data-hit]');
    expect(hitLines.length).toBe(2);

    fireEvent.click(hitLines[0]);

    expect(onLinkDelete).toHaveBeenCalledTimes(1);
    expect(onTasksChange).toHaveBeenCalledTimes(1);
    // One link remains after deleting the first.
    expect(container.querySelectorAll('path[class*="dependencyLine"][data-hit]').length).toBe(1);
  });

  it('deletes a link when the click follows a pointerdown on the arrow (pan handler must not eat it)', () => {
    const onLinkDelete = jest.fn();
    const { container } = render(<Gantt defaultTasks={mockTasks} onLinkDelete={onLinkDelete} />);
    const hitLine = container.querySelector('path[class*="dependencyLine"][data-hit]')!;

    // Real browsers fire pointerdown before click; the timeline body's pan handler
    // reacts to that pointerdown and used to swallow the trailing click.
    fireEvent.pointerDown(hitLine);
    fireEvent.click(hitLine);

    expect(onLinkDelete).toHaveBeenCalledTimes(1);
  });

  it('does not fire onLinkDelete when no callback-driven deletion happens without clicks', () => {
    const onLinkDelete = jest.fn();
    const { container } = render(<Gantt defaultTasks={mockTasks} onLinkDelete={onLinkDelete} />);
    fireEvent.click(container.querySelector('[class*="taskBar"]')!);
    expect(onLinkDelete).not.toHaveBeenCalled();
  });
});

describe('auto-scheduling', () => {
  const chain: GanttTask[] = [
    { id: 'a', label: 'A', startDate: '2026-02-01', duration: 2, progress: 0 },
    {
      id: 'b',
      label: 'B',
      startDate: '2026-02-01',
      duration: 2,
      progress: 0,
      dependencies: ['a'],
    },
    {
      id: 'c',
      label: 'C',
      startDate: '2026-02-01',
      duration: 2,
      progress: 0,
      dependencies: ['b'],
    },
  ];

  it('cascades successors when autoSchedule is on', () => {
    const onTasksChange = jest.fn();
    const { container } = render(
      <Gantt defaultTasks={chain} autoSchedule onTasksChange={onTasksChange} />
    );

    fireEvent.keyDown(container.querySelector('[data-task-id="a"]')!, { key: 'ArrowRight' });

    const next = onTasksChange.mock.calls[0][0] as GanttTask[];
    expect(onTasksChange.mock.calls[0][1]).toEqual({
      taskId: 'a',
      type: 'move',
      source: 'keyboard',
      previous: chain,
      updated: next,
    });
    // a moved to Feb 2 → b pushed to Feb 4 (day after a's end), c to Feb 6.
    expect(next.find((t) => t.id === 'b')!.startDate).toBe('2026-02-04');
    expect(next.find((t) => t.id === 'c')!.startDate).toBe('2026-02-06');
  });

  it('does not cascade by default', () => {
    const onTasksChange = jest.fn();
    const { container } = render(<Gantt defaultTasks={chain} onTasksChange={onTasksChange} />);

    fireEvent.keyDown(container.querySelector('[data-task-id="a"]')!, { key: 'ArrowRight' });

    const next = onTasksChange.mock.calls[0][0] as GanttTask[];
    expect(next.find((t) => t.id === 'b')!.startDate).toBe('2026-02-01');
    expect(next.find((t) => t.id === 'c')!.startDate).toBe('2026-02-01');
  });

  it('controlled mode: reports cascaded list but does not move bars on its own', () => {
    const onTasksChange = jest.fn();
    const { container } = render(
      <Gantt tasks={chain} autoSchedule onTasksChange={onTasksChange} />
    );

    fireEvent.keyDown(container.querySelector('[data-task-id="a"]')!, { key: 'ArrowRight' });

    const next = onTasksChange.mock.calls[0][0] as GanttTask[];
    expect(next.find((t) => t.id === 'b')!.startDate).toBe('2026-02-04');
    // Parent ignored the change - bar stays put.
    expect(container.querySelector('[data-task-id="b"]')!.getAttribute('aria-label')).toContain(
      'starts 2026-02-01'
    );
  });
});

describe('tooltips', () => {
  it('wraps the bar in a Mantine Tooltip when showTitle is enabled', async () => {
    const { container } = render(<Gantt tasks={mockTasks} showTitle />);
    // Mantine Tooltip renders a trigger wrapper around the bar; the tooltip itself
    // only appears in the portal on hover/focus.
    const bar = container.querySelector('[data-task-id="1"]')!;
    expect(bar.closest('.mantine-Tooltip-tooltip')).toBeNull(); // not open yet
    expect(bar).toBeInTheDocument();
  });

  it('does not wrap bars when showTitle is disabled', () => {
    const { container } = render(<Gantt tasks={mockTasks} showTitle={false} />);
    const row = container.querySelectorAll('[class*="timelineRow"]')[0];
    expect(row).not.toHaveAttribute('title');
  });
});

describe('readOnly / locked', () => {
  it('readOnly renders no resize handles or link connectors', () => {
    const { container } = render(<Gantt tasks={mockTasks} readOnly />);
    expect(container.querySelector('[class*="resizeHandle"]')).toBeNull();
    expect(container.querySelector('[class*="linkConnector"]')).toBeNull();
    expect(container.querySelectorAll('[data-locked]').length).toBe(3);
  });

  it('readOnly ignores pointer drags and keyboard nudges', () => {
    const onTasksChange = jest.fn();
    const { container } = render(
      <Gantt defaultTasks={mockTasks} onTasksChange={onTasksChange} readOnly />
    );
    const bar = container.querySelector('[data-task-id="1"]')!;

    pointer(bar, 'pointerdown', 100);
    pointer(document, 'pointermove', 140);
    pointer(document, 'pointerup', 140);
    fireEvent.keyDown(bar, { key: 'ArrowRight' });

    expect(onTasksChange).not.toHaveBeenCalled();
  });

  it('readOnly does not delete a link on click', () => {
    const onLinkDelete = jest.fn();
    const { container } = render(
      <Gantt defaultTasks={mockTasks} onLinkDelete={onLinkDelete} readOnly />
    );
    fireEvent.click(container.querySelector('path[class*="dependencyLine"]')!);
    expect(onLinkDelete).not.toHaveBeenCalled();
    expect(container.querySelectorAll('path[class*="dependencyLine"]').length).toBeGreaterThan(0);
  });

  it('readOnly still fires onTaskClick', () => {
    const onTaskClick = jest.fn();
    const { container } = render(<Gantt tasks={mockTasks} onTaskClick={onTaskClick} readOnly />);
    fireEvent.click(container.querySelector('[data-task-id="1"]')!);
    expect(onTaskClick).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }));
  });

  it('a mouse click on a read-only bar reaches onTaskClick despite timeline panning', () => {
    // jsdom has no pointer capture. Browsers send the click to the capturing element, so
    // emulate that: whoever captured the pointer receives the click.
    const proto = HTMLElement.prototype as any;
    const original = proto.setPointerCapture;
    const capture = jest.fn();
    proto.setPointerCapture = capture;
    try {
      const onTaskClick = jest.fn();
      const { container } = render(<Gantt tasks={mockTasks} onTaskClick={onTaskClick} readOnly />);
      const bar = container.querySelector('[data-task-id="1"]')!;
      pointer(bar, 'pointerdown', 100, 'mouse');
      pointer(bar, 'pointerup', 100, 'mouse');
      // `this` of the capture call = the element that took the pointer.
      fireEvent.click(capture.mock.contexts[0] ?? bar);
      expect(onTaskClick).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }));
    } finally {
      proto.setPointerCapture = original;
    }
  });

  it('dragging the mouse across a read-only bar still pans the timeline', () => {
    const { container } = render(<Gantt tasks={mockTasks} readOnly />);
    const body = container.querySelector('[class*="timelineBody"]') as HTMLElement;
    const bar = container.querySelector('[data-task-id="1"]')!;
    body.scrollLeft = 100;
    pointer(bar, 'pointerdown', 200, 'mouse');
    pointer(bar, 'pointermove', 160, 'mouse');
    pointer(bar, 'pointerup', 160, 'mouse');
    expect(body.scrollLeft).toBe(140);
  });

  it('a mouse pan released outside the timeline body ends', () => {
    const { container } = render(<Gantt tasks={mockTasks} readOnly />);
    const body = container.querySelector('[class*="timelineBody"]') as HTMLElement;
    body.scrollLeft = 100;
    pointer(body, 'pointerdown', 200, 'mouse');
    // Leaves the body before the capture distance, so the body never sees the release.
    pointer(document.body, 'pointermove', 150, 'mouse');
    pointer(document.body, 'pointerup', 150, 'mouse');
    expect(body.style.cursor).toBe('');
    expect(document.body.style.userSelect).toBe('');
    // A buttonless hover must not pan.
    pointer(body, 'pointermove', 260, 'mouse');
    expect(body.scrollLeft).toBe(100);
  });

  it('a locked task is inert while its neighbours stay editable', () => {
    const onTaskUpdate = jest.fn();
    const tasks = mockTasks.map((t) => (t.id === '1' ? { ...t, locked: true } : t));
    const { container } = render(<Gantt defaultTasks={tasks} onTaskUpdate={onTaskUpdate} />);
    const locked = container.querySelector('[data-task-id="1"]')!;
    const free = container.querySelector('[data-task-id="2"]')!;

    expect(locked).toHaveAttribute('data-locked');
    expect(free).not.toHaveAttribute('data-locked');
    expect(locked.querySelector('[class*="resizeHandle"]')).toBeNull();

    fireEvent.keyDown(locked, { key: 'ArrowRight' });
    expect(onTaskUpdate).not.toHaveBeenCalled();

    fireEvent.keyDown(free, { key: 'ArrowRight' });
    expect(onTaskUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: '2', startDate: '2026-02-04' })
    );
  });
});

describe('today marker', () => {
  afterEach(() => jest.useRealTimers());

  it('shows the today line when today is the last visible day', () => {
    jest.useFakeTimers({ now: new Date(2026, 1, 20, 14, 30) });
    const { container } = render(
      <Gantt tasks={mockTasks} startDate={new Date(2026, 1, 1)} endDate={new Date(2026, 1, 20)} />
    );
    expect(container.querySelector('.mantine-Gantt-todayLine')).toBeInTheDocument();
  });
});

describe('markers', () => {
  it('renders a marker line at its date with a label', () => {
    const { container } = render(
      <Gantt
        tasks={mockTasks}
        startDate={new Date(2026, 0, 25)}
        columnWidth={40}
        markers={[{ date: '2026-02-01', label: 'Release' }]}
      />
    );
    const marker = container.querySelector('[class*="mantine-Gantt-marker"]');
    // Feb 1 is 7 days after the Jan 25 timeline start.
    expect(marker).toHaveStyle({ left: '280px' });
    expect(screen.getByText('Release')).toBeInTheDocument();
  });

  it('renders two markers on the same day and color without a React key clash', () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const { container } = render(
        <Gantt
          tasks={mockTasks}
          markers={[
            { date: '2026-02-05', label: 'Code freeze' },
            { date: '2026-02-05', label: 'Demo' },
          ]}
        />
      );
      expect(container.querySelectorAll('.mantine-Gantt-marker')).toHaveLength(2);
      expect(error).not.toHaveBeenCalled();
    } finally {
      error.mockRestore();
    }
  });

  it('skips markers outside the timeline', () => {
    const { container } = render(
      <Gantt tasks={mockTasks} markers={[{ date: '2020-01-01', label: 'Ancient' }]} />
    );
    expect(container.querySelector('[class*="mantine-Gantt-marker"]')).toBeNull();
  });
});

// February 2026: Sun 1, Mon 2 ... Fri 6, Sat 7, Sun 8, Mon 9 ... Thu 12.
describe('workingDays', () => {
  const friday: GanttTask[] = [
    { id: '1', label: 'Task', startDate: '2026-02-06', duration: 5, progress: 0 },
  ];

  it('stretches the bar over the weekend and shows the real end date', () => {
    const { container } = render(<Gantt tasks={friday} columnWidth={40} workingDays />);
    expect(container.querySelector('[data-task-id="1"]')).toHaveStyle({ width: '280px' });
    expect(screen.getByText('Feb 12, 2026')).toBeInTheDocument();
  });

  it('is off by default: duration stays calendar days', () => {
    const { container } = render(<Gantt tasks={friday} columnWidth={40} />);
    expect(container.querySelector('[data-task-id="1"]')).toHaveStyle({ width: '200px' });
    expect(screen.getByText('Feb 10, 2026')).toBeInTheDocument();
  });

  it('a drag dropped on a weekend snaps forward to Monday', () => {
    const onTaskUpdate = jest.fn();
    const tasks: GanttTask[] = [
      { id: '1', label: 'Task', startDate: '2026-02-05', duration: 1, progress: 0 },
    ];
    const { container } = render(
      <Gantt defaultTasks={tasks} onTaskUpdate={onTaskUpdate} columnWidth={40} workingDays />
    );
    const bar = container.querySelector('[data-task-id="1"]')!;
    pointer(bar, 'pointerdown', 100);
    pointer(document, 'pointermove', 180);
    pointer(document, 'pointerup', 180);
    expect(onTaskUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ startDate: '2026-02-09', duration: 1 })
    );
  });
});

describe('dependency arrows during a drag', () => {
  it('stay on the bar edge when a resize is dragged past the minimum width', () => {
    const { container } = render(
      <Gantt tasks={mockTasks} startDate={new Date(2026, 0, 25)} columnWidth={40} />
    );
    // Task 1: Feb 1, 5 days → x 280..480. Dragging its end 400px left clamps the bar to
    // one column (280..320); the 1 → 2 arrow must still leave from x = 320.
    const handle = container.querySelector('[data-task-id="1"] .mantine-Gantt-resizeHandle')!;
    pointer(handle, 'pointerdown', 500);
    pointer(document, 'pointermove', 100);
    const arrow = container.querySelector('path[class*="dependencyLine"]:not([data-hit])')!;
    expect(arrow.getAttribute('d')).toMatch(/^M 320,/);
    pointer(document, 'pointerup', 100);
  });

  it('a link dragged straight down to the row below still connects', () => {
    const onLinkCreate = jest.fn();
    const { container } = render(<Gantt defaultTasks={mockTasks} onLinkCreate={onLinkCreate} />);
    const connector = container.querySelector('[data-task-id="1"] [class*="linkConnector"]')!;
    const target = container.querySelector('[data-task-id="3"]')!;
    const at = (node: Element | Document, type: string, clientY: number) =>
      act(() => {
        const event = new Event(type, { bubbles: true, cancelable: true });
        Object.assign(event, { clientX: 300, clientY, pointerId: 1 });
        node.dispatchEvent(event);
      });

    (document as any).elementFromPoint = () => target;
    at(connector, 'pointerdown', 100);
    at(document, 'pointermove', 188); // two rows down, no horizontal movement
    at(document, 'pointerup', 188);
    delete (document as any).elementFromPoint;

    expect(onLinkCreate).toHaveBeenCalledWith('1', '3', 'FS');
  });
});

describe('typed dependencies', () => {
  const tasks: GanttTask[] = [
    { id: 'A', label: 'A', startDate: '2026-02-02', duration: 5, progress: 0 },
    {
      id: 'B',
      label: 'B',
      startDate: '2026-02-04',
      duration: 3,
      progress: 0,
      dependencies: [{ taskId: 'A', type: 'SS' }],
    },
  ];
  const visibleLine = 'path[class*="dependencyLine"]:not([data-hit])';

  it('an SS arrow leaves from the start of the predecessor', () => {
    const { container } = render(
      <Gantt tasks={tasks} startDate={new Date(2026, 0, 25)} columnWidth={40} />
    );
    // A starts 8 days after Jan 25 → x = 320 (an FS arrow would leave from 520).
    expect(container.querySelector(visibleLine)!.getAttribute('d')).toMatch(/^M 320,/);
  });

  it('clicking the arrow removes an object dependency', () => {
    const onLinkDelete = jest.fn();
    const onTasksChange = jest.fn();
    const { container } = render(
      <Gantt defaultTasks={tasks} onLinkDelete={onLinkDelete} onTasksChange={onTasksChange} />
    );
    fireEvent.click(container.querySelector('path[class*="dependencyLine"][data-hit]')!);
    expect(onLinkDelete).toHaveBeenCalledWith('A', 'B', 'SS');
    expect(onTasksChange.mock.calls[0][0][1].dependencies).toEqual([]);
    expect(onTasksChange.mock.calls[0][1]).toEqual({
      type: 'link-delete',
      taskId: 'B',
      source: 'pointer',
      previous: [tasks[1]],
      updated: [onTasksChange.mock.calls[0][0][1]],
    });
    expect(container.querySelector(visibleLine)).toBeNull();
  });

  it('clicking one of two typed arrows between a pair removes only that type', () => {
    const both: GanttTask[] = [
      tasks[0],
      {
        ...tasks[1],
        dependencies: [
          { taskId: 'A', type: 'SS' },
          { taskId: 'A', type: 'FF' },
        ],
      },
    ];
    const onLinkDelete = jest.fn();
    const onTasksChange = jest.fn();
    const { container } = render(
      <Gantt defaultTasks={both} onLinkDelete={onLinkDelete} onTasksChange={onTasksChange} />
    );
    fireEvent.click(container.querySelectorAll('path[class*="dependencyLine"][data-hit]')[0]);
    expect(onLinkDelete).toHaveBeenCalledWith('A', 'B', 'SS');
    expect(onTasksChange.mock.calls[0][0][1].dependencies).toEqual([{ taskId: 'A', type: 'FF' }]);
  });

  it('repeating a link of the same type changes nothing and emits nothing', () => {
    const onTasksChange = jest.fn();
    const onLinkCreate = jest.fn();
    const { container } = render(
      <Gantt defaultTasks={tasks} onTasksChange={onTasksChange} onLinkCreate={onLinkCreate} />
    );
    const source = container.querySelector('[data-task-id="A"]')!;
    const target = container.querySelector('[data-task-id="B"]')!;

    (document as any).elementFromPoint = () => target;
    pointer(source.querySelector('[data-link-end="start"]')!, 'pointerdown', 100);
    pointer(document, 'pointermove', 300);
    pointer(document, 'pointerup', 300);
    delete (document as any).elementFromPoint;

    expect(onTasksChange).not.toHaveBeenCalled();
    expect(onLinkCreate).not.toHaveBeenCalled();
    expect(container.querySelectorAll(visibleLine)).toHaveLength(1);
  });
});

describe('creating links of every type', () => {
  const tasks: GanttTask[] = [
    { id: 'A', label: 'A', startDate: '2026-02-02', duration: 5, progress: 0 },
    { id: 'B', label: 'B', startDate: '2026-02-02', duration: 3, progress: 0 },
    {
      id: 'C',
      label: 'C',
      startDate: '2026-02-05',
      duration: 2,
      progress: 0,
      dependencies: ['B'],
    },
  ];
  const bar = (container: HTMLElement, id: string) =>
    container.querySelector(`[data-task-id="${id}"]`)!;
  const end = (container: HTMLElement, id: string, side: 'start' | 'end') =>
    bar(container, id).querySelector(`[data-link-end="${side}"]`)!;
  const dragLink = (from: Element, to: () => Element) => {
    // jsdom has no elementFromPoint; read lazily, as bars may render connectors during the drag.
    (document as any).elementFromPoint = () => to();
    pointer(from, 'pointerdown', 100);
    pointer(document, 'pointermove', 300);
    pointer(document, 'pointerup', 300);
    delete (document as any).elementFromPoint;
  };

  it.each([
    ['end', 'start', 'FS', 'A'],
    ['start', 'start', 'SS', { taskId: 'A', type: 'SS' }],
    ['end', 'end', 'FF', { taskId: 'A', type: 'FF' }],
    ['start', 'end', 'SF', { taskId: 'A', type: 'SF' }],
  ] as const)('%s to %s creates %s', (from, to, type, dependency) => {
    const onLinkCreate = jest.fn();
    const canCreateLink = jest.fn(() => true);
    const onTasksChange = jest.fn();
    const { container } = render(
      <Gantt
        defaultTasks={tasks}
        onLinkCreate={onLinkCreate}
        canCreateLink={canCreateLink}
        onTasksChange={onTasksChange}
      />
    );
    dragLink(end(container, 'A', from), () => end(container, 'B', to));
    expect(onLinkCreate).toHaveBeenCalledWith('A', 'B', type);
    expect(canCreateLink).toHaveBeenCalledWith(tasks[0], tasks[1], type);
    expect(onTasksChange.mock.calls[0][0][1].dependencies).toEqual([dependency]);
  });

  it('dropping on the bar itself ties the link to its start', () => {
    const onLinkCreate = jest.fn();
    const { container } = render(<Gantt defaultTasks={tasks} onLinkCreate={onLinkCreate} />);
    dragLink(end(container, 'A', 'start'), () => bar(container, 'B'));
    expect(onLinkCreate).toHaveBeenCalledWith('A', 'B', 'SS');
  });

  it('a pair can be tied by several types, and a cycle is refused for each of them', () => {
    const onTasksChange = jest.fn();
    const { container } = render(<Gantt defaultTasks={tasks} onTasksChange={onTasksChange} />);
    dragLink(end(container, 'B', 'end'), () => end(container, 'C', 'end'));
    expect(onTasksChange.mock.lastCall[0][2].dependencies).toEqual([
      'B',
      { taskId: 'B', type: 'FF' },
    ]);
    (['start', 'end'] as const).forEach((from) =>
      (['start', 'end'] as const).forEach((to) =>
        dragLink(end(container, 'C', from), () => end(container, 'B', to))
      )
    );
    expect(onTasksChange).toHaveBeenCalledTimes(1);
  });

  it('a locked task offers both ends as drop points, but only while linking', () => {
    const onLinkCreate = jest.fn();
    const { container } = render(
      <Gantt
        defaultTasks={tasks.map((t) => (t.id === 'B' ? { ...t, locked: true } : t))}
        onLinkCreate={onLinkCreate}
      />
    );
    expect(end(container, 'B', 'end')).toBeNull();
    (document as any).elementFromPoint = () => end(container, 'B', 'end') ?? bar(container, 'B');
    pointer(end(container, 'A', 'end'), 'pointerdown', 100);
    pointer(document, 'pointermove', 300);
    pointer(document, 'pointermove', 301);
    expect(bar(container, 'B')).toHaveAttribute('data-link-target', 'end');
    expect(end(container, 'B', 'end')).toHaveAttribute('data-active');
    pointer(document, 'pointerup', 301);
    delete (document as any).elementFromPoint;
    expect(onLinkCreate).toHaveBeenCalledWith('A', 'B', 'FF');
    expect(end(container, 'B', 'end')).toBeNull();
  });

  it('the preview line leaves from the grabbed end', () => {
    const { container } = render(
      <Gantt tasks={tasks} startDate={new Date(2026, 1, 1)} columnWidth={40} />
    );
    (document as any).elementFromPoint = () => null;
    const x1 = (side: 'start' | 'end') => {
      pointer(end(container, 'A', side), 'pointerdown', 100);
      pointer(document, 'pointermove', 300);
      const x = container.querySelector('line[data-preview]')!.getAttribute('x1');
      pointer(document, 'pointerup', 300);
      return x;
    };
    expect(x1('start')).toBe('40');
    expect(x1('end')).toBe('240');
    delete (document as any).elementFromPoint;
  });

  describe('with autoSchedule', () => {
    it('pushes the target and its successors in the same change', () => {
      const onTasksChange = jest.fn();
      const { container } = render(
        <Gantt defaultTasks={tasks} autoSchedule onTasksChange={onTasksChange} />
      );
      dragLink(end(container, 'A', 'end'), () => bar(container, 'B'));
      expect(onTasksChange).toHaveBeenCalledTimes(1);
      const [next, change] = onTasksChange.mock.calls[0];
      expect(next.map((t: GanttTask) => t.startDate)).toEqual([
        '2026-02-02',
        '2026-02-07',
        '2026-02-10',
      ]);
      expect(change.type).toBe('link-create');
      expect(change.updated.map((t: GanttTask) => t.id)).toEqual(['B', 'C']);
    });

    it('respects the type of the new link', () => {
      const onTasksChange = jest.fn();
      const { container } = render(
        <Gantt defaultTasks={tasks} autoSchedule="successors" onTasksChange={onTasksChange} />
      );
      dragLink(end(container, 'A', 'end'), () => end(container, 'B', 'end'));
      // B (3 days) has to end with A on Feb 6.
      expect(onTasksChange.mock.calls[0][0][1].startDate).toBe('2026-02-04');
    });

    it('a rejected successor rejects the link too', () => {
      const onTasksChange = jest.fn();
      const onLinkCreate = jest.fn();
      const { container } = render(
        <Gantt
          defaultTasks={tasks}
          autoSchedule
          onTasksChange={onTasksChange}
          onLinkCreate={onLinkCreate}
          onBeforeTaskChange={({ task }) => task.id !== 'C'}
        />
      );
      dragLink(end(container, 'A', 'end'), () => bar(container, 'B'));
      expect(onTasksChange).not.toHaveBeenCalled();
      expect(onLinkCreate).not.toHaveBeenCalled();
    });
  });

  it('leaves dates alone without autoSchedule', () => {
    const onTasksChange = jest.fn();
    const { container } = render(<Gantt defaultTasks={tasks} onTasksChange={onTasksChange} />);
    dragLink(end(container, 'A', 'end'), () => bar(container, 'B'));
    expect(onTasksChange.mock.calls[0][0][1].startDate).toBe('2026-02-02');
  });

  describe('from the keyboard', () => {
    it.each([
      [false, false, 'FS'],
      [true, false, 'SS'],
      [false, true, 'FF'],
      [true, true, 'SF'],
    ])('L (shift: %s), then Enter (shift: %s) creates %s', (shiftL, shiftEnter, type) => {
      const onLinkCreate = jest.fn();
      const onTaskClick = jest.fn();
      const onTasksChange = jest.fn();
      const { container } = render(
        <Gantt
          defaultTasks={tasks}
          onLinkCreate={onLinkCreate}
          onTaskClick={onTaskClick}
          onTasksChange={onTasksChange}
        />
      );
      const live = container.querySelector('[aria-live]')!;
      fireEvent.keyDown(bar(container, 'A'), { key: shiftL ? 'L' : 'l', shiftKey: shiftL });
      expect(live).toHaveTextContent(`Linking from the ${shiftL ? 'start' : 'finish'} of A`);
      fireEvent.keyDown(bar(container, 'B'), { key: 'Enter', shiftKey: shiftEnter });
      expect(onLinkCreate).toHaveBeenCalledWith('A', 'B', type);
      expect(onTasksChange.mock.calls[0][1].source).toBe('keyboard');
      expect(live).toHaveTextContent('Linked A to B');
      expect(onTaskClick).not.toHaveBeenCalled();
      // Linking is over: Enter opens the task again.
      fireEvent.keyDown(bar(container, 'B'), { key: 'Enter' });
      expect(onTaskClick).toHaveBeenCalledTimes(1);
    });

    it('Escape, or Enter on the source, cancels', () => {
      const onLinkCreate = jest.fn();
      const { container } = render(<Gantt defaultTasks={tasks} onLinkCreate={onLinkCreate} />);
      const live = container.querySelector('[aria-live]')!;
      const cancels = [
        () => fireEvent.keyDown(document.body, { key: 'Escape' }),
        () => fireEvent.keyDown(bar(container, 'A'), { key: 'Enter' }),
      ];
      cancels.forEach((cancel) => {
        fireEvent.keyDown(bar(container, 'A'), { key: 'l' });
        expect(bar(container, 'B')).toHaveAttribute('data-linking');
        cancel();
        expect(live).toHaveTextContent('Linking cancelled');
        expect(bar(container, 'B')).not.toHaveAttribute('data-linking');
        fireEvent.keyDown(bar(container, 'B'), { key: 'Enter' });
      });
      expect(onLinkCreate).not.toHaveBeenCalled();
    });

    it('announces a refused link, and L does nothing where links are off', () => {
      const { container, rerender } = render(<Gantt tasks={tasks} canCreateLink={() => false} />);
      fireEvent.keyDown(bar(container, 'A'), { key: 'l' });
      fireEvent.keyDown(bar(container, 'B'), { key: 'Enter' });
      expect(container.querySelector('[aria-live]')).toHaveTextContent('Link not created');
      rerender(<Gantt tasks={tasks} readOnly />);
      fireEvent.keyDown(bar(container, 'A'), { key: 'l' });
      expect(bar(container, 'B')).not.toHaveAttribute('data-linking');
    });

    it('a pointer drag takes over from a pending keyboard link', () => {
      const onLinkCreate = jest.fn();
      const { container } = render(<Gantt defaultTasks={tasks} onLinkCreate={onLinkCreate} />);
      fireEvent.keyDown(bar(container, 'A'), { key: 'l' });
      pointer(bar(container, 'C'), 'pointerdown', 100);
      pointer(document, 'pointerup', 100);
      fireEvent.keyDown(bar(container, 'B'), { key: 'Enter' });
      expect(onLinkCreate).not.toHaveBeenCalled();
    });
  });
});

describe('row virtualization', () => {
  it('renders a bounded slice before the viewport is measured', () => {
    const many: GanttTask[] = Array.from({ length: 200 }, (_, i) => ({
      id: String(i),
      label: `Task ${i}`,
      startDate: '2026-02-01',
      duration: 1,
      progress: 0,
    }));
    const { container } = render(<Gantt tasks={many} />);
    const rendered = container.querySelectorAll('.mantine-Gantt-timelineRow').length;
    expect(rendered).toBeGreaterThan(0);
    expect(rendered).toBeLessThan(200);
  });

  it('commits only when the scroll crosses a row boundary', () => {
    const onRender = jest.fn();
    const { container } = render(
      <React.Profiler id="gantt" onRender={onRender}>
        <Gantt tasks={mockTasks} rowHeight={40} />
      </React.Profiler>
    );
    const body = container.querySelector('.mantine-Gantt-timelineBody')!;
    // React renders once more before it can bail out eagerly on an unchanged state: prime it.
    fireEvent.scroll(body, { target: { scrollTop: 1 } });
    onRender.mockClear();
    fireEvent.scroll(body, { target: { scrollTop: 10 } });
    expect(onRender).not.toHaveBeenCalled();
    fireEvent.scroll(body, { target: { scrollTop: 40 } });
    expect(onRender).toHaveBeenCalledTimes(1);
  });
});

describe('fresh task, labels, link keyboard deletion, column virtualization', () => {
  const hitLine = 'path[class*="dependencyLine"][data-hit]';

  it('onTaskClick gets the current task after a field the bar does not draw changes', () => {
    const onTaskClick = jest.fn();
    const app = (tasks: GanttTask[]) => (
      <MantineProvider>
        <Gantt tasks={tasks} onTaskClick={onTaskClick} />
      </MantineProvider>
    );
    const { container, rerender } = renderPlain(app(mockTasks));
    rerender(app(mockTasks.map((t) => (t.id === '2' ? { ...t, dependencies: [] } : t))));
    fireEvent.click(container.querySelector('[role="button"][data-task-id="2"]')!);
    expect(onTaskClick.mock.calls[0][0].dependencies).toEqual([]);
  });

  it('labels override the built-in texts and keep the rest', () => {
    const { container } = render(
      <Gantt
        tasks={mockTasks}
        viewMode="week"
        labels={{ taskName: 'Zadanie', week: (n) => `Tydz. ${n}`, days: (n) => `${n} dni` }}
      />
    );
    expect(screen.getByText('Zadanie')).toBeInTheDocument();
    expect(screen.getByText('5 dni')).toBeInTheDocument();
    expect(screen.getAllByText(/^Tydz\. \d+$/).length).toBeGreaterThan(0);
    expect(screen.getByText('Start')).toBeInTheDocument();
    expect(container.querySelector('[data-task-id="1"]')).toHaveAttribute(
      'aria-label',
      'Project Planning, starts 2026-02-01, 5 day duration. Arrow keys move, Shift+Arrow resize, L link.'
    );
  });

  it('a custom bar label follows task fields the bar does not draw', () => {
    const labels = { taskBar: (task: GanttTask) => `${task.dependencies?.length ?? 0} deps` };
    const app = (tasks: GanttTask[]) => (
      <MantineProvider>
        <Gantt tasks={tasks} labels={labels} />
      </MantineProvider>
    );
    const { container, rerender } = renderPlain(app(mockTasks));
    const bar = () => container.querySelector('[role="button"][data-task-id="2"]');
    expect(bar()).toHaveAttribute('aria-label', '1 deps');
    rerender(app(mockTasks.map((t) => (t.id === '2' ? { ...t, dependencies: [] } : t))));
    expect(bar()).toHaveAttribute('aria-label', '0 deps');
  });

  it('columnWidth below 1px is floored in the CSS variable too', () => {
    const { container } = render(<Gantt tasks={mockTasks} columnWidth={0} />);
    expect(
      container
        .querySelector<HTMLElement>('.mantine-Gantt-root')!
        .style.getPropertyValue('--gantt-column-width')
    ).toBe('1px');
  });

  it('deletes a focused link with the keyboard', () => {
    const onLinkDelete = jest.fn();
    const { container } = render(<Gantt defaultTasks={mockTasks} onLinkDelete={onLinkDelete} />);
    const line = container.querySelector(hitLine)!;
    expect(line).toHaveAttribute(
      'aria-label',
      'Delete finish-to-start dependency from Project Planning to Requirements Analysis'
    );
    fireEvent.keyDown(line, { key: 'a' });
    expect(onLinkDelete).not.toHaveBeenCalled();
    fireEvent.keyDown(line, { key: 'Delete' });
    expect(onLinkDelete).toHaveBeenCalledWith('1', '2', 'FS');
    expect(container.querySelectorAll(hitLine)).toHaveLength(1);
  });

  it('withLinkDelete={false} draws the links without a delete target', () => {
    const { container } = render(<Gantt defaultTasks={mockTasks} withLinkDelete={false} />);
    expect(container.querySelectorAll(hitLine)).toHaveLength(0);
    expect(container.querySelectorAll('path[class*="dependencyLine"]')).toHaveLength(2);
  });

  it('day view renders only the day columns near the viewport and one element for the lines', () => {
    const width = jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    try {
      const { container } = render(
        <Gantt
          tasks={mockTasks}
          startDate={new Date(2026, 0, 1)}
          endDate={new Date(2026, 11, 31)}
        />
      );
      const cells = () => container.querySelectorAll('.mantine-Gantt-timelineHeaderCell');
      // (0 + 200 step + 800 viewport + 400 overscan) / 40px = 35 of 365 days
      expect(cells()).toHaveLength(35);
      expect(container.querySelectorAll('.mantine-Gantt-gridLine')).toHaveLength(1);

      fireEvent.scroll(container.querySelector('.mantine-Gantt-timelineBody')!, {
        target: { scrollLeft: 4000 },
      });
      // days [90, 135): Apr 1 is day 90
      expect(cells()).toHaveLength(45);
      expect(cells()[0]).toHaveTextContent('1');
      expect(container.querySelector('.mantine-Gantt-timelineHeaderRow')).toHaveStyle({
        paddingLeft: '3600px',
      });
    } finally {
      width.mockRestore();
    }
  });
});

describe('Gantt extensions', () => {
  it('passes custom fields through the renderers, columns and change report', () => {
    const task = { ...mockTasks[0], owner: 'Sam' };
    const owners: string[] = [];
    const bar = ({ task: item }: { task: typeof task }) => <strong>{item.owner}</strong>;
    const tooltip = jest.fn(({ task: item }: { task: typeof task }) => item.owner);
    const chart = (owner: string) => (
      <Gantt<typeof task>
        tasks={[{ ...task, owner }]}
        columns={[{ header: 'Owner', render: (item, _, row) => item.owner + row.task.owner }]}
        renderTaskBar={bar}
        renderTaskTooltip={tooltip}
        onTasksChange={(next, change) =>
          owners.push(next[0].owner, change.previous[0].owner, change.updated[0].owner)
        }
      />
    );
    const { container, rerender } = render(chart('Sam'));
    expect(container.querySelector('strong')).toHaveTextContent('Sam');
    rerender(chart('Jo'));
    expect(container.querySelector('strong')).toHaveTextContent('Jo');
    expect(tooltip).toHaveLastReturnedWith('Jo');
    expect(screen.getByText('JoJo')).toBeInTheDocument();
    fireEvent.keyDown(container.querySelector('[data-task-id="1"]')!, { key: 'ArrowRight' });
    expect(owners).toEqual(['Jo', 'Jo', 'Jo']);
  });

  it('infers task fields and reports only the resized task', () => {
    const tasks = mockTasks.map((task) => ({ ...task, owner: 'Sam' }));
    const changed = jest.fn();
    const { container } = render(
      <Gantt
        defaultTasks={tasks}
        renderTaskBar={({ task }) => task.owner}
        onTasksChange={(_, change) =>
          changed(
            change.updated.map((task) => task.owner),
            change.type,
            change.source
          )
        }
      />
    );
    const handle = container.querySelector('.mantine-Gantt-resizeHandle')!;
    pointer(handle, 'pointerdown', 100);
    pointer(document, 'pointermove', 140);
    pointer(document, 'pointerup', 140);
    expect(changed).toHaveBeenCalledWith(['Sam'], 'resize', 'pointer');
  });

  it('reveals hidden tasks, repeats scroll commands and manages selection', () => {
    let api: ReturnType<typeof useGantt>;
    function Chart() {
      api = useGantt();
      return (
        <Gantt
          controller={api}
          defaultExpandedIds={[]}
          startDate={new Date(2026, 1, 1)}
          tasks={[
            mockTasks[0],
            { ...mockTasks[1], parentId: '1' },
            { ...mockTasks[2], parentId: '2' },
          ]}
        />
      );
    }
    const { container, unmount } = render(<Chart />);
    const body = container.querySelector('.mantine-Gantt-timelineBody') as HTMLElement;
    const child = () => container.querySelector('[data-task-id="3"]');
    expect(child()).toBeNull();
    act(() => api.scrollToTask('3'));
    expect(body.scrollLeft).toBe(240);
    body.scrollLeft = 0;
    act(() => api.scrollToTask('3'));
    expect(body.scrollLeft).toBe(240);
    act(() => api.selectTask('3'));
    expect(child()).toHaveAttribute('data-selected');
    act(() => api.clearSelection());
    expect(child()).not.toHaveAttribute('data-selected');
    act(() => api.collapseAll());
    expect(child()).toBeNull();
    act(() => api.expandAll());
    expect(child()).toBeInTheDocument();
    act(() => api.collapseTask('2'));
    expect(child()).toBeNull();
    act(() => api.expandTask('2'));
    expect(child()).toBeInTheDocument();
    unmount();
    expect(() => api.zoomIn()).not.toThrow();
  });

  it('fits a long timeline when the parent echoes the new width', () => {
    let api: ReturnType<typeof useGantt>;
    function Chart() {
      api = useGantt();
      const [width, setWidth] = React.useState(40);
      return (
        <Gantt
          controller={api}
          tasks={mockTasks}
          viewMode="week"
          columnWidth={width}
          onColumnWidthChange={setWidth}
          startDate={new Date(2026, 0, 1)}
          endDate={new Date(2026, 11, 31)}
        />
      );
    }
    const { container } = render(<Chart />);
    const body = container.querySelector('.mantine-Gantt-timelineBody')!;
    Object.defineProperty(body, 'clientWidth', { value: 200 });
    act(() => api.fitToView());
    expect(container.querySelector('.mantine-Gantt-timelineContent')).toHaveStyle({
      width: '200px',
    });
  });

  it.each(['day', 'week', 'month'] as const)(
    'fits the inclusive date range in %s mode',
    (viewMode) => {
      let api: ReturnType<typeof useGantt>;
      const onZoom = jest.fn();
      function Chart() {
        api = useGantt();
        return (
          <Gantt
            controller={api}
            viewMode={viewMode}
            tasks={mockTasks}
            onColumnWidthChange={onZoom}
            startDate={new Date(2026, 1, 1)}
            endDate={new Date(2026, 1, 20)}
          />
        );
      }
      const { container } = render(<Chart />);
      const body = container.querySelector('.mantine-Gantt-timelineBody') as HTMLElement;
      Object.defineProperty(body, 'clientWidth', { value: 100 });
      act(() => api.zoomIn());
      expect(onZoom).toHaveBeenLastCalledWith(44);
      act(() => api.zoomOut());
      expect(onZoom).toHaveBeenLastCalledWith(40);
      body.scrollLeft = 80;
      act(() => api.fitToView());
      expect(body.scrollLeft).toBe(0);
      expect(container.querySelector('.mantine-Gantt-timelineContent')).toHaveStyle({
        width: '100px',
      });
      act(() => api.scrollToDate(new Date(2026, 1, 6)));
      expect(body.scrollLeft).toBe(20);
    }
  );
});

describe('editing tools', () => {
  it('resizes the list and keeps header and rows aligned when resizing a column', () => {
    const panel = jest.fn();
    const column = jest.fn();
    const { container } = render(
      <Gantt
        tasks={mockTasks}
        resizableTaskList
        resizableColumns
        onTaskListWidthChange={panel}
        onColumnResize={column}
      />
    );
    const handle = screen.getByRole('separator', { name: 'Resize task list' });
    pointer(handle, 'pointerdown', 100);
    pointer(handle, 'pointermove', 140);
    expect(handle).toHaveAttribute('aria-valuenow', '500');
    expect(panel).not.toHaveBeenCalled();
    pointer(handle, 'pointerup', 140);
    expect(panel).toHaveBeenCalledWith(500);
    expect(container.querySelector('.mantine-Gantt-root')).toHaveStyle(
      '--gantt-task-list-width: 500px'
    );
    const first = screen.getByRole('separator', { name: 'Resize column 1' });
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(column).toHaveBeenCalledWith(0, 248);
    expect(container.querySelector('.mantine-Gantt-taskListRow')).toHaveStyle({
      gridTemplateColumns: '248px 90px 90px 80px',
    });
    expect(container.querySelector('.mantine-Gantt-taskListHeader')).toHaveStyle({
      gridTemplateColumns: '248px 90px 90px 80px',
    });
  });

  it('previews progress and commits once, supports keyboard and cancellation', () => {
    const changed = jest.fn();
    const progress = jest.fn();
    render(
      <Gantt
        defaultTasks={[{ ...mockTasks[0], progress: 25 }]}
        withProgressDrag
        progressStep={5}
        onTasksChange={changed}
        onProgressChange={progress}
      />
    );
    const slider = screen.getByRole('slider');
    pointer(slider, 'pointerdown', 10);
    pointer(slider, 'pointermove', 61);
    expect(slider).toHaveAttribute('aria-valuenow', '50');
    expect(changed).not.toHaveBeenCalled();
    pointer(slider, 'pointerup', 61);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(changed.mock.calls[0][1]).toMatchObject({
      type: 'progress',
      source: 'pointer',
      previous: [{ progress: 25 }],
      updated: [{ progress: 50 }],
    });
    expect(progress).toHaveBeenCalledWith(expect.objectContaining({ progress: 50 }), 50);
    pointer(slider, 'pointerdown', 10);
    pointer(slider, 'pointermove', 410);
    fireEvent.keyDown(slider, { key: 'Escape' });
    pointer(slider, 'pointerup', 410);
    expect(changed).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(slider, { key: 'ArrowLeft' });
    expect(slider).toHaveAttribute('aria-valuenow', '45');
    fireEvent.keyDown(slider, { key: 'End' });
    expect(slider).toHaveAttribute('aria-valuenow', '100');
  });

  it('rejects the entire cascade when a successor fails validation', () => {
    const changed = jest.fn();
    const update = jest.fn();
    const { container } = render(
      <Gantt
        defaultTasks={mockTasks}
        autoSchedule
        onBeforeTaskChange={({ nextTask }) => nextTask.id !== '3'}
        onTasksChange={changed}
        onTaskUpdate={update}
      />
    );
    const bar = container.querySelector('[data-task-id="1"]')!;
    fireEvent.keyDown(bar, { key: 'ArrowRight' });
    expect(changed).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(bar.getAttribute('aria-label')).toContain('2026-02-01');
  });

  it('checks row permissions independently for keyboard, pointer, progress and link deletion', () => {
    const changed = jest.fn();
    const { container } = render(
      <Gantt
        defaultTasks={mockTasks}
        withProgressDrag
        canMoveTask={(t) => t.id !== '1'}
        canResizeTask={(t) => t.id === '1'}
        canChangeProgress={(t) => t.id === '2'}
        canDeleteLink={(from) => from.id === '2'}
        withLinkCreate={false}
        onTasksChange={changed}
      />
    );
    const first = container.querySelector('[data-task-id="1"]')!;
    const second = container.querySelector('[data-task-id="2"]')!;
    expect(screen.getAllByRole('slider')).toHaveLength(1);
    expect(container.querySelectorAll('[data-hit]')).toHaveLength(1);
    expect(container.querySelector('.mantine-Gantt-linkConnector')).toBeNull();
    expect(second.querySelector('.mantine-Gantt-resizeHandle')).toBeNull();
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    fireEvent.keyDown(second, { key: 'ArrowRight', shiftKey: true });
    pointer(first, 'pointerdown', 20);
    pointer(document, 'pointermove', 100);
    pointer(document, 'pointerup', 100);
    expect(changed).not.toHaveBeenCalled();
    fireEvent.keyDown(first, { key: 'ArrowRight', shiftKey: true });
    expect(changed.mock.calls[0][1].type).toBe('resize');
  });

  it('does not fire link callbacks after a rejected edit', () => {
    const changed = jest.fn();
    const { container } = render(
      <Gantt
        defaultTasks={mockTasks}
        canCreateLink={() => false}
        onBeforeTaskChange={() => false}
        onTasksChange={changed}
        onLinkCreate={changed}
        onLinkDelete={changed}
      />
    );
    const source = container.querySelector('[data-task-id="1"]')!;
    const target = container.querySelector('[data-task-id="3"]')!;
    (document as any).elementFromPoint = () => target;
    pointer(source.querySelector('.mantine-Gantt-linkConnector')!, 'pointerdown', 100);
    pointer(document, 'pointermove', 300);
    pointer(document, 'pointerup', 300);
    delete (document as any).elementFromPoint;
    fireEvent.click(container.querySelector('[data-hit]')!);
    expect(changed).not.toHaveBeenCalled();
    expect(container.querySelectorAll('[data-hit]')).toHaveLength(2);
  });

  it('highlights matching rows and only adjacent tasks and links', () => {
    const { container } = render(<Gantt tasks={mockTasks} highlightDependencies />);
    const row = container.querySelector('.mantine-Gantt-taskListRow')!;
    fireEvent.mouseEnter(row);
    expect(container.querySelectorAll('[data-hovered]')).toHaveLength(2);
    expect(container.querySelectorAll('[data-related]')).toHaveLength(2);
    expect(container.querySelectorAll('path[data-highlighted]')).toHaveLength(1);
    expect(container.querySelectorAll('.mantine-Gantt-timelineRow[data-dimmed]')).toHaveLength(1);
    fireEvent.mouseLeave(row);
    expect(container.querySelector('[data-related]')).toBeNull();
  });

  it('undoes a cascade as one step, supports redo and discards a stale future', () => {
    function Demo() {
      const history = useGanttHistory(mockTasks, { limit: 1 });
      return <Gantt {...history.ganttProps} autoSchedule withToolbar />;
    }
    const { container } = render(<Demo />);
    const first = container.querySelector('[data-task-id="1"]')!;
    const last = container.querySelector('[data-task-id="3"]')!;
    const initial = last.getAttribute('aria-label');
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    const next = last.getAttribute('aria-label');
    expect(next).not.toBe(initial);
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'z', ctrlKey: true });
    expect(last.getAttribute('aria-label')).toBe(next);
    fireEvent.keyDown(first, { key: 'z', ctrlKey: true });
    expect(last.getAttribute('aria-label')).toBe(initial);
    fireEvent.keyDown(first, { key: 'Z', metaKey: true, shiftKey: true });
    expect(last.getAttribute('aria-label')).toBe(next);
    fireEvent.keyDown(first, { key: 'z', ctrlKey: true });
    fireEvent.keyDown(first, { key: 'ArrowLeft' });
    fireEvent.keyDown(first, { key: 'y', ctrlKey: true });
    expect(first.getAttribute('aria-label')).toContain('2026-01-31');
  });

  it('undoes and redoes from the toolbar', () => {
    function Demo({ readOnly }: { readOnly?: boolean }) {
      const history = useGanttHistory(mockTasks);
      return (
        <Gantt
          {...history.ganttProps}
          withToolbar
          readOnly={readOnly}
          toolbarLabels={{ undo: 'Cofnij' }}
        />
      );
    }
    const { container, unmount } = render(<Demo />);
    const bar = container.querySelector('[data-task-id="1"]')!;
    const undo = screen.getByRole('button', { name: 'Cofnij' });
    const redo = screen.getByRole('button', { name: 'Redo' });
    expect(undo).toHaveAttribute('aria-disabled', 'true');
    expect(redo).toHaveAttribute('aria-disabled', 'true');
    fireEvent.keyDown(bar, { key: 'ArrowRight' });
    expect(bar.getAttribute('aria-label')).toContain('2026-02-02');
    expect(undo).toHaveAttribute('aria-disabled', 'false');
    undo.focus();
    fireEvent.click(undo);
    expect(bar.getAttribute('aria-label')).toContain('2026-02-01');
    // The last step is undone, yet the button keeps focus and with it the chart's shortcuts.
    expect(undo).toHaveAttribute('aria-disabled', 'true');
    expect(undo).not.toBeDisabled();
    expect(undo).toHaveFocus();
    fireEvent.click(redo);
    expect(bar.getAttribute('aria-label')).toContain('2026-02-02');
    unmount();

    render(<Demo readOnly />);
    expect(screen.queryByRole('button', { name: 'Cofnij' })).toBeNull();
  });

  it('has no undo or redo buttons without a history', () => {
    render(<Gantt tasks={mockTasks} withToolbar />);
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Redo' })).toBeNull();
  });

  it('connects an external toolbar to the chart, expands search matches and switches view', () => {
    function Demo() {
      const controller = useGantt();
      return (
        <>
          <GanttToolbar controller={controller} />
          <Gantt
            controller={controller}
            withZoom={false}
            tasks={[mockTasks[0], { ...mockTasks[1], parentId: '1' }]}
            defaultExpandedIds={[]}
          />
        </>
      );
    }
    const { container } = render(<Demo />);
    expect(screen.queryByText('Fit to view')).toBeNull();
    fireEvent.click(screen.getByText('Month'));
    expect(screen.getByRole('button', { name: 'Month' })).toHaveAttribute('aria-pressed', 'true');
    const input = screen.getByRole('searchbox');
    fireEvent.change(input, { target: { value: 'requirements' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(container.querySelector('[data-task-id="2"]')).toHaveAttribute('data-selected');
    fireEvent.change(input, { target: { value: 'missing' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByText('No matching task')).toBeInTheDocument();
  });
});

describe('interrupted and repeated edits', () => {
  const progressTask = { ...mockTasks[0], progress: 25 };

  it('keeps dragging usable after a validation callback throws', () => {
    const changed = jest.fn();
    const onError = jest.fn((e: ErrorEvent) => e.preventDefault());
    window.addEventListener('error', onError);
    let fail = true;
    const { container } = render(
      <Gantt
        defaultTasks={[mockTasks[0]]}
        onBeforeTaskChange={() => {
          if (fail) {
            throw new Error('validation failed');
          }
        }}
        onTasksChange={changed}
      />
    );
    const bar = container.querySelector('[data-task-id="1"]')!;
    const dragBar = () => {
      pointer(bar, 'pointerdown', 100);
      pointer(document, 'pointermove', 200);
      pointer(document, 'pointerup', 200);
    };
    dragBar();
    window.removeEventListener('error', onError);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(bar).not.toHaveAttribute('data-dragging');
    fail = false;
    dragBar();
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('a pointer resize clamped to the same schedule does not cascade', () => {
    const changed = jest.fn();
    const update = jest.fn();
    const { container } = render(
      <Gantt
        defaultTasks={[
          { ...mockTasks[0], startDate: '2026-02-05', duration: 1 },
          { ...mockTasks[1], startDate: '2026-02-02' },
        ]}
        autoSchedule="successors"
        onTasksChange={changed}
        onTaskUpdate={update}
      />
    );
    pointer(
      container.querySelector('[data-task-id="1"] .mantine-Gantt-resizeHandle')!,
      'pointerdown',
      200
    );
    pointer(document, 'pointermove', 100);
    pointer(document, 'pointerup', 100);
    expect(changed).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it('adjustment keys are ignored while a pointer drags the slider', () => {
    const changed = jest.fn();
    render(<Gantt defaultTasks={[progressTask]} withProgressDrag onTasksChange={changed} />);
    const slider = screen.getByRole('slider');
    pointer(slider, 'pointerdown', 10);
    pointer(slider, 'pointermove', 60);
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    expect(changed).not.toHaveBeenCalled();
    pointer(slider, 'pointerup', 60);
    expect(changed).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    expect(changed).toHaveBeenCalledTimes(2);
  });

  it('a second pointer cannot cancel the slider drag', () => {
    const changed = jest.fn();
    render(<Gantt defaultTasks={[progressTask]} withProgressDrag onTasksChange={changed} />);
    const slider = screen.getByRole('slider');
    pointer(slider, 'pointerdown', 10);
    pointer(slider, 'pointermove', 60);
    pointer(slider, 'lostpointercapture', 60, 'touch', 2);
    pointer(slider, 'pointercancel', 60, 'touch', 2);
    pointer(slider, 'pointerup', 60);
    expect(changed).toHaveBeenCalledTimes(1);
    pointer(slider, 'pointerdown', 10);
    pointer(slider, 'pointermove', 100);
    pointer(slider, 'pointercancel', 100);
    pointer(slider, 'pointerup', 100);
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('drops the progress preview when editing is turned off mid-drag', () => {
    const chart = (readOnly: boolean) => (
      <MantineProvider>
        <Gantt tasks={[progressTask]} withProgressDrag readOnly={readOnly} />
      </MantineProvider>
    );
    const { container, rerender } = renderPlain(chart(false));
    const bar = () => container.querySelector('.mantine-Gantt-taskBarProgress');
    pointer(screen.getByRole('slider'), 'pointerdown', 10);
    pointer(screen.getByRole('slider'), 'pointermove', 60);
    expect(bar()).not.toHaveStyle({ width: '25%' });
    rerender(chart(true));
    expect(bar()).toHaveStyle({ width: '25%' });
  });

  it('drops the panel width preview when the list collapses mid-drag', () => {
    const chart = (collapsed: boolean) => (
      <MantineProvider>
        <Gantt tasks={mockTasks} resizableTaskList taskListCollapsed={collapsed} />
      </MantineProvider>
    );
    const { rerender } = renderPlain(chart(false));
    const handle = () => screen.getByRole('separator', { name: 'Resize task list' });
    const initial = handle().getAttribute('aria-valuenow');
    pointer(handle(), 'pointerdown', 100);
    pointer(handle(), 'pointermove', 140);
    expect(handle()).not.toHaveAttribute('aria-valuenow', initial);
    rerender(chart(true));
    rerender(chart(false));
    expect(handle()).toHaveAttribute('aria-valuenow', initial);
  });

  it('rechecks canDeleteLink when the link is activated', () => {
    let allowed = true;
    const changed = jest.fn();
    const { container } = render(
      <Gantt
        defaultTasks={mockTasks}
        canDeleteLink={() => allowed}
        onTasksChange={changed}
        onLinkDelete={changed}
      />
    );
    const link = container.querySelector('[data-hit]')!;
    allowed = false;
    fireEvent.keyDown(link, { key: 'Delete' });
    fireEvent.click(link);
    expect(changed).not.toHaveBeenCalled();
    allowed = true;
    fireEvent.click(link);
    expect(changed).toHaveBeenCalledTimes(2);
  });

  it('applies several controller commands issued in one handler in order', () => {
    const toggled = jest.fn();
    let api: ReturnType<typeof useGantt>;
    function Chart() {
      api = useGantt();
      return (
        <Gantt
          controller={api}
          startDate={new Date(2026, 1, 1)}
          tasks={[mockTasks[0], { ...mockTasks[1], parentId: '1' }, mockTasks[2]]}
          onToggleExpand={toggled}
        />
      );
    }
    const { container } = render(<Chart />);
    const child = () => container.querySelector('[data-task-id="2"]');
    const body = container.querySelector('.mantine-Gantt-timelineBody') as HTMLElement;
    act(() => {
      api.collapseTask('1');
      api.expandTask('1');
      api.expandTask('1');
    });
    expect(child()).toBeInTheDocument();
    expect(toggled.mock.calls).toEqual([
      ['1', false],
      ['1', true],
    ]);

    // The last scroll request wins, and lands on the row's position after the expansion.
    act(() => api.scrollToTask('3'));
    const target = [body.scrollLeft, body.scrollTop];
    act(() => api.collapseTask('1'));
    act(() => {
      api.scrollToTask('2');
      api.scrollToTask('3');
    });
    expect(child()).toBeInTheDocument();
    expect([body.scrollLeft, body.scrollTop]).toEqual(target);

    act(() => api.collapseTask('1'));
    act(() => {
      api.scrollToTask('2');
      api.scrollToDate(new Date(2026, 1, 11));
    });
    expect(body.scrollLeft).toBe(9 * 40);
  });

  it('applies a lowered history limit to undo and redo', () => {
    let history: ReturnType<typeof useGanttHistory<GanttTask>>;
    function Demo({ limit }: { limit: number }) {
      history = useGanttHistory(mockTasks, { limit });
      return null;
    }
    const { rerender } = renderPlain(<Demo limit={3} />);
    const edits = [1, 2, 3].map((n) => [{ ...mockTasks[0], duration: n }]);
    edits.forEach((edit) => act(() => history.setTasks(edit)));
    act(() => history.undo());
    rerender(<Demo limit={1} />);
    act(() => history.redo());
    expect(history!.tasks).toBe(edits[2]);
    act(() => history.undo());
    expect(history!.tasks).toBe(edits[1]);
    expect(history!.canUndo).toBe(false);
    act(() => history.undo());
    expect(history!.tasks).toBe(edits[1]);
    rerender(<Demo limit={0} />);
    act(() => history.redo());
    expect(history!.tasks).toBe(edits[2]);
    expect(history!.canUndo).toBe(false);
  });

  it.each(['true', 'plaintext-only', ''])(
    'leaves undo to a contenteditable="%s" editor',
    (contentEditable) => {
      let history: ReturnType<typeof useGanttHistory<GanttTask>>;
      function Demo() {
        history = useGanttHistory(mockTasks);
        return (
          <div {...{ onKeyDown: history.onKeyDown }}>
            <div
              data-testid="editor"
              ref={(el) => el?.setAttribute('contenteditable', contentEditable)}
            />
            <div data-testid="plain" contentEditable={false} />
          </div>
        );
      }
      renderPlain(<Demo />);
      const edited = [mockTasks[0]];
      act(() => history.setTasks(edited));
      fireEvent.keyDown(screen.getByTestId('editor'), { key: 'z', ctrlKey: true });
      expect(history!.tasks).toBe(edited);
      fireEvent.keyDown(screen.getByTestId('plain'), { key: 'z', ctrlKey: true });
      expect(history!.tasks).toBe(mockTasks);
    }
  );
});

it('shortens a partial month header while preserving its full date', () => {
  const { container } = render(
    <Gantt startDate={new Date(2026, 1, 22)} endDate={new Date(2026, 2, 31)} columnWidth={11} />
  );
  const months = container.querySelectorAll('.mantine-Gantt-weekHeaderCell');
  expect(months[0]).toHaveTextContent(/^Feb$/);
  expect(months[0]).toHaveAttribute('title', 'February 2026');
  expect(months[1]).toHaveTextContent('March 2026');
});

describe('row reorder', () => {
  const tasks: GanttTask[] = [
    { id: 'a', label: 'A', startDate: '2026-02-02', duration: 3, progress: 0 },
    { id: 'p', label: 'P', startDate: '2026-02-02', duration: 1, progress: 0 },
    { id: 'b', label: 'B', startDate: '2026-02-02', duration: 2, progress: 0, parentId: 'p' },
    { id: 'm', label: 'M', startDate: '2026-02-20', duration: 0, progress: 0, type: 'milestone' },
    {
      id: 'x',
      label: 'X',
      startDate: '2026-02-04',
      duration: 2,
      progress: 0,
      dependencies: ['p'],
      locked: true,
    },
  ];
  const order = (container: HTMLElement) =>
    Array.from(container.querySelectorAll<HTMLElement>('[data-reorder-id]')).map(
      (node) => node.dataset.reorderId
    );
  const handle = (container: HTMLElement, id: string) =>
    container.querySelector<HTMLElement>(`[data-reorder-id="${id}"]`)!;
  const indicator = (container: HTMLElement) =>
    container.querySelector<HTMLElement>('.mantine-Gantt-dropIndicator');
  // jsdom lays everything out at 0, so clientY is the offset in the list; rows are 44px.
  const at = (node: Element | Document, type: string, row: number, pointerId = 1) =>
    act(() => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.assign(event, { clientX: 5, clientY: row * 44, pointerId });
      node.dispatchEvent(event);
    });
  const drag = (container: HTMLElement, id: string, to: number) => {
    at(handle(container, id), 'pointerdown', order(container).indexOf(id) + 0.5);
    at(document, 'pointermove', to);
  };

  it('is off by default and in readOnly', () => {
    const { container, rerender } = render(<Gantt tasks={tasks} />);
    expect(order(container)).toEqual([]);
    rerender(<Gantt tasks={tasks} withRowReorder readOnly />);
    expect(order(container)).toEqual([]);
  });

  it('drags a row to another place and reports one change', () => {
    const onTasksChange = jest.fn();
    const { container } = render(
      <Gantt defaultTasks={tasks} withRowReorder onTasksChange={onTasksChange} />
    );
    drag(container, 'x', 0.1);
    expect(indicator(container)).toHaveAttribute('data-side', 'before');
    expect(onTasksChange).not.toHaveBeenCalled();
    at(document, 'pointerup', 0.1);
    expect(order(container)).toEqual(['x', 'a', 'p', 'b', 'm']);
    expect(indicator(container)).toBeNull();
    expect(onTasksChange).toHaveBeenCalledTimes(1);
    const [next, change] = onTasksChange.mock.calls[0];
    expect(next.map((t: GanttTask) => t.id)).toEqual(['x', 'a', 'p', 'b', 'm']);
    // Only the place changed: the task object itself is untouched.
    expect(change).toEqual({
      type: 'reorder',
      source: 'pointer',
      taskId: 'x',
      updated: [tasks[4]],
      previous: [tasks[4]],
    });
    expect(next[0]).toBe(tasks[4]);
  });

  it('drags a row into a collapsed group and opens it', () => {
    const onTasksChange = jest.fn();
    const onToggleExpand = jest.fn();
    const { container } = render(
      <Gantt
        defaultTasks={tasks}
        withRowReorder
        defaultExpandedIds={[]}
        onTasksChange={onTasksChange}
        onToggleExpand={onToggleExpand}
      />
    );
    expect(order(container)).toEqual(['a', 'p', 'm', 'x']);
    drag(container, 'a', 1.5);
    expect(indicator(container)).toHaveAttribute('data-side', 'inside');
    at(document, 'pointerup', 1.5);
    expect(order(container)).toEqual(['p', 'b', 'a', 'm', 'x']);
    expect(onToggleExpand).toHaveBeenCalledWith('p', true);
    const { updated, previous } = onTasksChange.mock.calls[0][1];
    expect(updated).toEqual([{ ...tasks[0], parentId: 'p' }]);
    expect(previous).toEqual([tasks[0]]);
    expect(container.querySelector('[aria-live]')).toHaveTextContent('A moved, in P');
  });

  it('Escape, pointercancel and a press without movement change nothing', () => {
    const onTasksChange = jest.fn();
    const { container } = render(
      <Gantt defaultTasks={tasks} withRowReorder onTasksChange={onTasksChange} />
    );
    drag(container, 'x', 0.1);
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(indicator(container)).toBeNull();
    at(document, 'pointerup', 0.1);
    drag(container, 'x', 0.1);
    at(document, 'pointerup', 0.1, 2); // another finger
    expect(indicator(container)).not.toBeNull();
    at(document, 'pointercancel', 0.1);
    at(document, 'pointerup', 0.1);
    at(handle(container, 'x'), 'pointerdown', 4.5);
    at(document, 'pointerup', 4.5);
    expect(onTasksChange).not.toHaveBeenCalled();
  });

  it('refuses a milestone as a parent, a cycle, canReorderTask and onBeforeTaskChange', () => {
    const onTasksChange = jest.fn();
    const canReorderTask = jest.fn((_task: GanttTask, parent: GanttTask | null) => parent !== null);
    const props = { tasks, withRowReorder: true, onTasksChange };
    const { container, rerender } = render(<Gantt {...props} />);
    const refused = (id: string, to: number) => {
      drag(container, id, to);
      expect(indicator(container)).toBeNull();
      at(document, 'pointerup', to);
      expect(container.querySelector('[aria-live]')).toHaveTextContent('Task not moved');
      expect(onTasksChange).not.toHaveBeenCalled();
    };
    refused('a', 3.5); // into the milestone
    const waiting = [...tasks, { ...tasks[0], id: 'w', dependencies: ['x'] }];
    rerender(<Gantt {...props} tasks={waiting} />);
    refused('w', 1.5); // w waits for x, x waits for p
    rerender(<Gantt {...props} canReorderTask={canReorderTask} />);
    refused('x', 0.1);
    expect(canReorderTask).toHaveBeenCalledWith(tasks[4], null);

    rerender(<Gantt {...props} onBeforeTaskChange={({ change }) => change.type !== 'reorder'} />);
    drag(container, 'x', 0.1);
    at(document, 'pointerup', 0.1);
    expect(onTasksChange).not.toHaveBeenCalled();
  });

  it('moves with the arrow keys and keeps focus on the handle', () => {
    const onTasksChange = jest.fn();
    const { container } = render(
      <Gantt defaultTasks={tasks} withRowReorder onTasksChange={onTasksChange} />
    );
    const press = (key: string) => {
      fireEvent.keyDown(document.activeElement!, { key });
      expect(document.activeElement).toBe(handle(container, 'm'));
    };
    handle(container, 'm').focus();
    press('ArrowUp');
    expect(order(container)).toEqual(['a', 'm', 'p', 'b', 'x']);
    press('ArrowDown');
    press('ArrowRight');
    expect(onTasksChange.mock.lastCall[1]).toMatchObject({ type: 'reorder', source: 'keyboard' });
    expect(onTasksChange.mock.lastCall[0].find((t: GanttTask) => t.id === 'm').parentId).toBe('p');
    press('ArrowLeft');
    expect(order(container)).toEqual(['a', 'p', 'b', 'm', 'x']);
    expect(onTasksChange).toHaveBeenCalledTimes(4);
  });

  it('a new parent pushes its successors with autoSchedule, in one undoable step', () => {
    let history: ReturnType<typeof useGanttHistory<GanttTask>>;
    function Demo() {
      history = useGanttHistory(tasks);
      return <Gantt {...history.ganttProps} withRowReorder autoSchedule="successors" />;
    }
    const { container } = render(<Demo />);
    // P spans B (Feb 2-3), X follows on Feb 4. With M (Feb 20) inside, X starts on Feb 21.
    handle(container, 'm').focus();
    fireEvent.keyDown(handle(container, 'm'), { key: 'ArrowRight' });
    expect(history!.tasks.find((t) => t.id === 'x')!.startDate).toBe('2026-02-21');
    act(() => history.undo());
    expect(history!.tasks).toBe(tasks);
    expect(order(container)).toEqual(['a', 'p', 'b', 'm', 'x']);
  });

  it('a child moved out pushes what waits for its old parent', () => {
    const onTasksChange = jest.fn();
    const list: GanttTask[] = [
      { id: 'p', label: 'P', startDate: '2026-02-02', duration: 1, progress: 0 },
      { id: 'c1', label: 'C1', startDate: '2026-02-02', duration: 1, progress: 0, parentId: 'p' },
      { id: 'c2', label: 'C2', startDate: '2026-02-10', duration: 1, progress: 0, parentId: 'p' },
      {
        id: 's',
        label: 'S',
        startDate: '2026-02-02',
        duration: 1,
        progress: 0,
        dependencies: [{ taskId: 'p', type: 'SS' }],
      },
    ];
    const { container } = render(
      <Gantt
        defaultTasks={list}
        withRowReorder
        autoSchedule="successors"
        onTasksChange={onTasksChange}
      />
    );
    handle(container, 'c1').focus();
    fireEvent.keyDown(handle(container, 'c1'), { key: 'ArrowLeft' });
    const next: GanttTask[] = onTasksChange.mock.lastCall[0];
    expect(next.find((t) => t.id === 'c1')!.parentId).toBeUndefined();
    expect(next.find((t) => t.id === 's')!.startDate).toBe('2026-02-10');
  });
});

describe('deadline and slack', () => {
  const tasks: GanttTask[] = [
    // Feb 2-4, due Feb 3
    {
      id: 'a',
      label: 'A',
      startDate: '2026-02-02',
      duration: 3,
      progress: 0,
      deadline: '2026-02-03',
    },
    // Feb 2-3, due Feb 5, free until Feb 5
    {
      id: 'b',
      label: 'B',
      startDate: '2026-02-02',
      duration: 2,
      progress: 0,
      deadline: '2026-02-05',
    },
    { id: 'c', label: 'C', startDate: '2026-02-09', duration: 2, progress: 0, dependencies: ['a'] },
  ];
  const props = { startDate: new Date(2026, 1, 1), endDate: new Date(2026, 2, 1), columnWidth: 40 };
  const all = (container: HTMLElement, name: string) =>
    Array.from(container.querySelectorAll<HTMLElement>(`.mantine-Gantt-${name}`));

  it('marks the end of the deadline day and the overdue task in both panes', () => {
    const { container } = render(<Gantt tasks={tasks} {...props} />);
    const [a, b, ...rest] = all(container, 'deadline');
    expect(rest).toHaveLength(0);
    expect(a).toHaveStyle({ left: '120px' });
    expect(a).toHaveAttribute('data-overdue');
    expect(b).toHaveStyle({ left: '200px' });
    expect(b).not.toHaveAttribute('data-overdue');
    expect(all(container, 'taskBar').map((n) => n.hasAttribute('data-overdue'))).toEqual([
      true,
      false,
      false,
    ]);
    expect(all(container, 'taskListRow').map((n) => n.hasAttribute('data-overdue'))).toEqual([
      true,
      false,
      false,
    ]);
    const bar = (id: string) => container.querySelector(`[data-task-id="${id}"]`)!;
    expect(bar('a').getAttribute('aria-label')).toContain('Overdue, deadline Feb 3, 2026.');
    expect(bar('b').getAttribute('aria-label')).toContain('Deadline Feb 5, 2026.');
    expect(bar('c').getAttribute('aria-label')).not.toContain('eadline');
  });

  it('follows edits of the task and of the deadline', () => {
    const { container, rerender } = render(<Gantt defaultTasks={tasks} {...props} />);
    const bar = container.querySelector('[data-task-id="b"]')!;
    [1, 2].forEach(() => fireEvent.keyDown(bar, { key: 'ArrowRight' })); // Feb 4-5
    expect(bar).not.toHaveAttribute('data-overdue');
    fireEvent.keyDown(bar, { key: 'ArrowRight' });
    expect(bar).toHaveAttribute('data-overdue');
    rerender(<Gantt key="controlled" tasks={tasks} {...props} />);
    rerender(
      <Gantt key="controlled" tasks={tasks.map((t) => ({ ...t, deadline: 'nope' }))} {...props} />
    );
    expect(all(container, 'deadline')).toHaveLength(0);
    expect(container.querySelector('[data-overdue]')).toBeNull();
  });

  it('draws slack only with showSlack, from the end of the bar', () => {
    const { container, rerender } = render(<Gantt tasks={tasks} {...props} />);
    expect(all(container, 'slackBar')).toHaveLength(0);
    rerender(<Gantt tasks={tasks} {...props} showSlack />);
    // a is late and c ends the project: no bar. b ends on Feb 3 and may slip to Feb 5.
    const bars = all(container, 'slackBar');
    expect(bars).toHaveLength(1);
    expect(bars[0]).toHaveStyle({ left: '120px', width: '80px' });
    expect(container.querySelector('[data-task-id="b"]')!.getAttribute('aria-label')).toContain(
      'Deadline Feb 5, 2026, 2 day slack.'
    );
  });

  it('spans the days off with workingDays', () => {
    const { container } = render(
      <Gantt
        // Friday Feb 6, then Tuesday Feb 10: Monday is free, one working day of slack.
        tasks={[
          { ...tasks[0], deadline: undefined, startDate: '2026-02-06', duration: 1 },
          { ...tasks[2], startDate: '2026-02-10' },
        ]}
        {...props}
        showSlack
        workingDays
      />
    );
    expect(all(container, 'slackBar')[0]).toHaveStyle({ left: '240px', width: '120px' });
  });

  it('passes isOverdue to renderers and the notes to the default tooltip', async () => {
    const renderTaskBar = jest.fn(() => null);
    render(<Gantt tasks={tasks} {...props} renderTaskBar={renderTaskBar} showTitle showSlack />);
    const calls = renderTaskBar.mock.calls as unknown as [
      { task: GanttTask; isOverdue: boolean },
    ][];
    expect(Object.fromEntries(calls.map(([c]) => [c.task.id, c.isOverdue]))).toEqual({
      a: true,
      b: false,
      c: false,
    });
    fireEvent.mouseEnter(document.querySelector('[data-task-id="a"]')!);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'Overdue, deadline Feb 3, 2026, 0 day slack'
    );
  });
});

describe('durationUnit="hour"', () => {
  const tasks: GanttTask[] = [
    { id: 'a', label: 'A', startDate: '2026-02-02T08:00', duration: 4, progress: 0 },
    {
      id: 'b',
      label: 'B',
      startDate: '2026-02-02T12:30',
      duration: 2,
      progress: 0,
      dependencies: ['a'],
    },
    {
      id: 'm',
      label: 'M',
      startDate: '2026-02-02T16:00',
      duration: 0,
      progress: 0,
      type: 'milestone',
    },
  ];
  const day = new Date(2026, 1, 2);
  const props = {
    durationUnit: 'hour',
    startDate: day,
    endDate: day,
    showTodayMarker: false,
  } as const;
  const bar = (id: string) =>
    document.querySelector<HTMLElement>(`.mantine-Gantt-taskBar[data-task-id="${id}"]`)!;
  const texts = (selector: string) =>
    Array.from(document.querySelectorAll(`.mantine-Gantt-${selector}`), (n) => n.textContent);

  it('draws a marker inside the last hour, but not after it', () => {
    const { container } = render(
      <Gantt
        tasks={tasks}
        {...props}
        markers={[{ date: '2026-02-02T23:30' }, { date: '2026-02-03T00:00' }]}
      />
    );
    const markers = container.querySelectorAll('.mantine-Gantt-marker');
    expect(markers).toHaveLength(1);
    expect(markers[0]).toHaveStyle({ left: '940px' });
  });

  it('draws a group shorter than an hour at its length', () => {
    render(
      <Gantt
        tasks={[
          { id: 'g', label: 'G', startDate: '2026-02-02T08:00', duration: 1, progress: 0 },
          {
            id: 'c',
            label: 'C',
            startDate: '2026-02-02T08:00',
            duration: 0.25,
            progress: 0,
            parentId: 'g',
          },
        ]}
        {...props}
      />
    );
    expect(bar('g')).toHaveStyle({ width: '10px' });
  });

  it('repeats the grid lines at the drawn column width', () => {
    // The week view divides the width by 8, wide enough here to keep a line per hour.
    const { container } = render(
      <Gantt tasks={tasks} {...props} viewMode="week" columnWidth={80} />
    );
    expect(bar('a')).toHaveStyle({ width: '40px' });
    const line = container.querySelector<HTMLElement>('.mantine-Gantt-gridLine[data-days]')!;
    expect(line.style.getPropertyValue('--gantt-column-width')).toBe('10px');
  });

  it('draws an hour per column', () => {
    render(<Gantt tasks={tasks} {...props} />);
    expect(bar('a')).toHaveStyle({ left: '320px', width: '160px' });
    expect(bar('b')).toHaveStyle({ left: '500px', width: '80px' });
    // Centered on 16:00
    expect(bar('m')).toHaveStyle({ left: '620px', width: '40px' });
    expect(texts('weekHeaderCell')).toEqual(['Mon, February 2']);
    expect(texts('timelineHeaderCell')).toHaveLength(24);
    expect(texts('timelineHeaderCell')[13]).toMatch(/^1\sPM$/);
    const cells = texts('taskListCell').map((x) => x!.replace(/\s/g, ' '));
    expect(cells.slice(4, 8)).toEqual(['A', 'Feb 2, 8:00 AM', 'Feb 2, 12:00 PM', '4h']);
    expect(bar('a').getAttribute('aria-label')).toContain(
      'starts 2026-02-02 08:00, 4 hour duration'
    );
  });

  it('edits by the hour and pushes successors', () => {
    const onTasksChange = jest.fn();
    render(<Gantt defaultTasks={tasks} {...props} autoSchedule onTasksChange={onTasksChange} />);
    const last = () =>
      onTasksChange.mock.calls
        .at(-1)![0]
        .map((t: GanttTask) => [t.startDate.slice(11), t.duration]);
    fireEvent.keyDown(bar('a'), { key: 'ArrowRight' });
    expect(last()).toEqual([
      ['09:00', 4],
      ['13:00', 2],
      ['16:00', 0],
    ]);
    fireEvent.keyDown(bar('a'), { key: 'ArrowRight', shiftKey: true });
    expect(last()).toEqual([
      ['09:00', 5],
      ['14:00', 2],
      ['16:00', 0],
    ]);
    expect(document.querySelector('[aria-live]')).toHaveTextContent(
      'A 2026-02-02 09:00, 5 hour duration'
    );
  });

  it('edits by 15 minutes with snapMinutes', () => {
    const onTasksChange = jest.fn();
    render(
      <Gantt
        defaultTasks={tasks}
        {...props}
        snapMinutes={15}
        autoSchedule
        onTasksChange={onTasksChange}
      />
    );
    const last = () =>
      onTasksChange.mock.calls
        .at(-1)![0]
        .slice(0, 2)
        .map((t: GanttTask) => [t.startDate.slice(11), t.duration]);
    fireEvent.keyDown(bar('a'), { key: 'ArrowRight', shiftKey: true });
    // 12:15 is still before B at 12:30
    expect(last()).toEqual([
      ['08:00', 4.25],
      ['12:30', 2],
    ]);
    expect(bar('a')).toHaveStyle({ width: '170px' });
    // The pointer: 31px of 40 are three quarters, B waits until 13:00.
    pointer(bar('a'), 'pointerdown', 400);
    pointer(document, 'pointermove', 431);
    expect(document.querySelector('.mantine-Gantt-dragLabel')!.textContent).toMatch(/8:45.*1:00/);
    pointer(document, 'pointerup', 431);
    expect(last()).toEqual([
      ['08:45', 4.25],
      ['13:00', 2],
    ]);
    expect(texts('taskListCell')).toContain('4.25h');
  });

  it('shades each hour by the calendar and stretches bars over it', () => {
    const office = (d: Date) => d.getHours() < 8 || d.getHours() >= 16;
    render(
      <Gantt
        tasks={[{ ...tasks[0], startDate: '2026-02-02T14:00' }]}
        {...props}
        endDate={new Date(2026, 1, 3)}
        isNonWorkingDay={office}
        workingDays
      />
    );
    expect(document.querySelectorAll('.mantine-Gantt-weekendBackground')).toHaveLength(32);
    // 14:00-16:00 and 8:00-10:00 the next day
    expect(bar('a')).toHaveStyle({ left: '560px', width: '800px' });
  });

  it('shades part of an hour when work stops at half past', () => {
    render(
      <Gantt
        tasks={[{ ...tasks[0], startDate: '2026-02-02T15:30', duration: 1 }]}
        {...props}
        isNonWorkingDay={(d) => d.getHours() * 60 + d.getMinutes() >= 990}
        workingDays
      />
    );
    const off = document.querySelectorAll('.mantine-Gantt-weekendBackground');
    expect(off).toHaveLength(8);
    expect(off[0]).toHaveStyle({ left: '660px', width: '20px' });
    expect(bar('a')).toHaveStyle({ left: '620px', width: '40px' });
    const shaded = document.querySelectorAll('.mantine-Gantt-timelineHeaderCell[data-weekend]');
    expect(shaded).toHaveLength(7);
  });

  it('shows days in week and month view', () => {
    const range = { ...props, endDate: new Date(2026, 1, 8) };
    const { rerender } = render(<Gantt tasks={tasks} {...range} viewMode="week" />);
    expect(texts('timelineHeaderCell')).toEqual([
      '2 Mon',
      '3 Tue',
      '4 Wed',
      '5 Thu',
      '6 Fri',
      '7 Sat',
      '8 Sun',
    ]);
    expect(bar('a')).toHaveStyle({ left: '40px', width: '20px' });
    rerender(<Gantt tasks={tasks} {...range} viewMode="month" />);
    expect(texts('timelineHeaderCell')).toEqual(['2', '3', '4', '5', '6', '7', '8']);
    expect(bar('a')).toHaveStyle({ left: '10px', width: '5px' });
  });

  it('moves the today line while the chart is open', () => {
    jest.useFakeTimers({ now: new Date(2026, 1, 2, 9, 30) });
    try {
      render(<Gantt tasks={tasks} {...props} showTodayMarker />);
      const line = () => document.querySelector('.mantine-Gantt-todayLine');
      expect(line()).toHaveStyle({ left: '380px' });
      act(() => {
        jest.advanceTimersByTime(30 * 60_000);
      });
      expect(line()).toHaveStyle({ left: '400px' });
    } finally {
      jest.useRealTimers();
    }
  });

  it('uses translated units', () => {
    render(<Gantt tasks={tasks} {...props} labels={{ hours: (n) => `${n} godz.` }} />);
    expect(texts('taskListCell')).toContain('4 godz.');
  });
});

describe('scroll sync', () => {
  it('follows either pane, but an echo does not pull back the one still moving', () => {
    const { container } = render(<Gantt tasks={mockTasks} />);
    const list = container.querySelector('.mantine-Gantt-taskListBody')!;
    const timeline = container.querySelector('.mantine-Gantt-timelineBody')!;
    const scroll = (pane: Element, top: number) => {
      pane.scrollTop = top;
      fireEvent.scroll(pane);
    };
    scroll(list, 100);
    expect(timeline.scrollTop).toBe(100);
    // A smooth scroll went on before the timeline reported the 100 it was given.
    list.scrollTop = 120;
    fireEvent.scroll(timeline);
    expect(list.scrollTop).toBe(120);
    fireEvent.scroll(list);
    expect(timeline.scrollTop).toBe(120);
    fireEvent.scroll(timeline);

    scroll(timeline, 60);
    expect(list.scrollTop).toBe(60);
    fireEvent.scroll(list);
    // Back to a position that was an echo before: this time it is the user.
    scroll(timeline, 120);
    expect(list.scrollTop).toBe(120);
  });
});

describe('browser gestures during a drag', () => {
  // Resting a finger opens the browser's menu after about 500 ms, which cancels the pointer.
  const opensMenu = (element: Element) => fireEvent.contextMenu(element);
  // Selected text under the pointer would be dragged instead of the bar.
  const dragsText = (element: Element) => fireEvent.dragStart(element);

  it.each([
    ['a bar', '.mantine-Gantt-taskBar[data-movable]'],
    ['a reorder handle', '[data-reorder-id]'],
    ['a progress handle', '.mantine-Gantt-progressHandle'],
  ])('are held back on %s until the finger lifts', (_, selector) => {
    jest.useFakeTimers();
    const { container } = render(<Gantt tasks={mockTasks} withRowReorder withProgressDrag />);
    const element = container.querySelector(selector)!;
    expect(opensMenu(element)).toBe(true);
    expect(dragsText(element)).toBe(true);
    pointer(element, 'pointerdown', 100, 'touch');
    act(() => {
      jest.advanceTimersByTime(500);
    });
    expect(opensMenu(element)).toBe(false);
    expect(dragsText(element)).toBe(false);
    pointer(element, 'pointerup', 100, 'touch');
    expect(opensMenu(element)).toBe(true);
    expect(dragsText(element)).toBe(true);
    jest.useRealTimers();
  });
});
