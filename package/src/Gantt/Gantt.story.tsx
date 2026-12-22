import React, { useState } from 'react';
import { MantineProvider } from '@mantine/core';
import { Gantt } from './Gantt';
import type { GanttTask } from './types';
import { useGanttHistory } from './use-gantt-history';
import { isWeekend } from './utils';

const mockTasks: GanttTask[] = [
  {
    id: '1',
    label: 'Project Planning',
    startDate: '2026-02-01',
    duration: 5,
    progress: 100,
    dependencies: [],
  },
  {
    id: '2',
    label: 'Requirements Analysis',
    startDate: '2026-02-03',
    duration: 7,
    progress: 80,
    dependencies: ['1'],
  },
  {
    id: '3',
    label: 'UI/UX Design',
    startDate: '2026-02-08',
    duration: 10,
    progress: 60,
    dependencies: ['2'],
    color: 'violet',
  },
  {
    id: '4',
    label: 'Database Schema Design',
    startDate: '2026-02-10',
    duration: 5,
    progress: 40,
    dependencies: ['2'],
    color: 'teal',
  },
  {
    id: '5',
    label: 'API Development',
    startDate: '2026-02-15',
    duration: 14,
    progress: 20,
    dependencies: ['4'],
    color: 'orange',
  },
  {
    id: '6',
    label: 'Frontend Development',
    startDate: '2026-02-18',
    duration: 18,
    progress: 10,
    dependencies: ['3'],
  },
  {
    id: '7',
    label: 'Integration Testing',
    startDate: '2026-03-05',
    duration: 7,
    progress: 0,
    dependencies: ['5', '6'],
    color: 'red',
  },
  {
    id: '8',
    label: 'User Acceptance Testing',
    startDate: '2026-03-12',
    duration: 5,
    progress: 0,
    dependencies: ['7'],
    color: 'pink',
  },
  {
    id: '9',
    label: 'Documentation',
    startDate: '2026-02-20',
    duration: 20,
    progress: 15,
    dependencies: ['2'],
    color: 'gray',
  },
  {
    id: '10',
    label: 'Deployment & Launch',
    startDate: '2026-03-17',
    duration: 3,
    progress: 0,
    dependencies: ['8'],
    color: 'green',
  },
];

export default { title: 'Gantt' };

export function Default() {
  return (
    <div style={{ padding: 20, height: 600 }}>
      <Gantt defaultTasks={mockTasks} />
    </div>
  );
}

export function Interactive() {
  const [tasks, setTasks] = useState<GanttTask[]>(mockTasks);

  const handleTaskUpdate = (updatedTask: GanttTask) => {
    // eslint-disable-next-line no-console
    console.log('Task updated:', updatedTask);
  };

  const handleTaskClick = (task: GanttTask) => {
    // eslint-disable-next-line no-console
    console.log('Task clicked:', task);
  };

  const handleLinkCreate = (fromTaskId: string, toTaskId: string) => {
    // eslint-disable-next-line no-console
    console.log('Link created:', fromTaskId, '->', toTaskId);
  };

  return (
    <div style={{ padding: 20, height: 600 }}>
      <Gantt
        tasks={tasks}
        onTasksChange={setTasks}
        onTaskUpdate={handleTaskUpdate}
        onTaskClick={handleTaskClick}
        onLinkCreate={handleLinkCreate}
      />
    </div>
  );
}

export function CustomLocale() {
  return (
    <div style={{ padding: 20, height: 600 }}>
      <Gantt defaultTasks={mockTasks} locale="pl" />
    </div>
  );
}

export function CustomColumnWidth() {
  return (
    <div style={{ padding: 20, height: 600 }}>
      <Gantt defaultTasks={mockTasks} columnWidth={60} rowHeight={50} />
    </div>
  );
}

export function NarrowTaskList() {
  return (
    <div style={{ padding: 20, height: 600 }}>
      <Gantt defaultTasks={mockTasks} taskListWidth={240} />
    </div>
  );
}

export function SmallDataset() {
  const smallTasks: GanttTask[] = [
    {
      id: '1',
      label: 'Task A',
      startDate: '2026-02-01',
      duration: 3,
      progress: 100,
    },
    {
      id: '2',
      label: 'Task B',
      startDate: '2026-02-04',
      duration: 5,
      progress: 50,
      color: 'teal',
    },
    {
      id: '3',
      label: 'Task C',
      startDate: '2026-02-07',
      duration: 4,
      progress: 0,
      color: 'orange',
    },
  ];

  return (
    <div style={{ padding: 20, height: 300 }}>
      <Gantt defaultTasks={smallTasks} />
    </div>
  );
}

export function LargeDataset() {
  const largeTasks: GanttTask[] = Array.from({ length: 1000 }, (_, i) => {
    // Create some dependencies (each task depends on previous one in its group)
    const groupSize = 10;
    const dependencies: string[] = [];
    if (i % groupSize !== 0 && i > 0) {
      dependencies.push(String(i)); // depends on previous task
    }

    return {
      id: String(i + 1),
      label: `Task ${i + 1}: ${['Planning', 'Development', 'Testing', 'Review', 'Deployment'][i % 5]}`,
      startDate: new Date(2026, 1, 1 + Math.floor(i / 5) * 2).toISOString().split('T')[0],
      duration: 3 + (i % 7),
      progress: Math.floor(Math.random() * 100),
      color: ['blue', 'teal', 'violet', 'orange', 'pink', 'green', 'red'][i % 7],
      dependencies,
    };
  });

  return (
    <div style={{ padding: 20, height: 800 }}>
      <Gantt defaultTasks={largeTasks} />
    </div>
  );
}

export function WithMantineProvider() {
  return (
    <MantineProvider>
      <div style={{ padding: 20, height: 600 }}>
        <Gantt defaultTasks={mockTasks} />
      </div>
    </MantineProvider>
  );
}

export function DarkMode() {
  return (
    <MantineProvider forceColorScheme="dark">
      <div style={{ padding: 20, height: 600, backgroundColor: '#1a1b1e' }}>
        <Gantt defaultTasks={mockTasks} />
      </div>
    </MantineProvider>
  );
}

export function CompactView() {
  return (
    <div style={{ padding: 20, height: 400 }}>
      <Gantt defaultTasks={mockTasks} columnWidth={25} rowHeight={32} taskListWidth={400} />
    </div>
  );
}

export function WideView() {
  return (
    <div style={{ padding: 20, height: 700 }}>
      <Gantt defaultTasks={mockTasks} columnWidth={80} rowHeight={60} taskListWidth={400} />
    </div>
  );
}

export function NoDependencies() {
  const noDepsTask: GanttTask[] = [
    { id: '1', label: 'Independent Task 1', startDate: '2026-02-01', duration: 5, progress: 100 },
    {
      id: '2',
      label: 'Independent Task 2',
      startDate: '2026-02-03',
      duration: 8,
      progress: 60,
      color: 'violet',
    },
    {
      id: '3',
      label: 'Independent Task 3',
      startDate: '2026-02-10',
      duration: 4,
      progress: 30,
      color: 'teal',
    },
    {
      id: '4',
      label: 'Independent Task 4',
      startDate: '2026-02-05',
      duration: 12,
      progress: 10,
      color: 'orange',
    },
  ];

  return (
    <div style={{ padding: 20, height: 350 }}>
      <Gantt defaultTasks={noDepsTask} />
    </div>
  );
}

export function ComplexDependencies() {
  const complexTasks: GanttTask[] = [
    { id: '1', label: 'Project Kickoff', startDate: '2026-02-01', duration: 1, progress: 100 },
    {
      id: '2',
      label: 'Research Phase',
      startDate: '2026-02-02',
      duration: 5,
      progress: 100,
      dependencies: ['1'],
    },
    {
      id: '3',
      label: 'Design Sprint 1',
      startDate: '2026-02-07',
      duration: 5,
      progress: 80,
      dependencies: ['2'],
      color: 'violet',
    },
    {
      id: '4',
      label: 'Design Sprint 2',
      startDate: '2026-02-12',
      duration: 5,
      progress: 50,
      dependencies: ['3'],
      color: 'violet',
    },
    {
      id: '5',
      label: 'Backend Setup',
      startDate: '2026-02-07',
      duration: 3,
      progress: 100,
      dependencies: ['2'],
      color: 'teal',
    },
    {
      id: '6',
      label: 'API Development',
      startDate: '2026-02-10',
      duration: 10,
      progress: 40,
      dependencies: ['5'],
      color: 'teal',
    },
    {
      id: '7',
      label: 'Frontend Setup',
      startDate: '2026-02-12',
      duration: 3,
      progress: 60,
      dependencies: ['3'],
      color: 'orange',
    },
    {
      id: '8',
      label: 'UI Implementation',
      startDate: '2026-02-15',
      duration: 12,
      progress: 20,
      dependencies: ['4', '7'],
      color: 'orange',
    },
    {
      id: '9',
      label: 'Integration',
      startDate: '2026-02-20',
      duration: 5,
      progress: 0,
      dependencies: ['6', '8'],
      color: 'red',
    },
    {
      id: '10',
      label: 'Testing',
      startDate: '2026-02-25',
      duration: 7,
      progress: 0,
      dependencies: ['9'],
      color: 'pink',
    },
    {
      id: '11',
      label: 'Documentation',
      startDate: '2026-02-15',
      duration: 18,
      progress: 15,
      dependencies: ['2'],
      color: 'gray',
    },
    {
      id: '12',
      label: 'Launch',
      startDate: '2026-03-04',
      duration: 2,
      progress: 0,
      dependencies: ['10', '11'],
      color: 'green',
    },
  ];

  return (
    <div style={{ padding: 20, height: 600 }}>
      <Gantt defaultTasks={complexTasks} />
    </div>
  );
}

export function AllColors() {
  const colors = [
    'red',
    'pink',
    'grape',
    'violet',
    'indigo',
    'blue',
    'cyan',
    'teal',
    'green',
    'lime',
    'yellow',
    'orange',
  ];
  const colorTasks: GanttTask[] = colors.map((color, i) => ({
    id: String(i + 1),
    label: `${color.charAt(0).toUpperCase() + color.slice(1)} Task`,
    startDate: new Date(2026, 1, 1 + i).toISOString().split('T')[0],
    duration: 5,
    progress: Math.floor((i / colors.length) * 100),
    color,
    dependencies: i > 0 ? [String(i)] : [],
  }));

  return (
    <div style={{ padding: 20, height: 600 }}>
      <Gantt defaultTasks={colorTasks} />
    </div>
  );
}

export function VariableDurations() {
  const varTasks: GanttTask[] = [
    { id: '1', label: '1 Day Task', startDate: '2026-02-01', duration: 1, progress: 100 },
    {
      id: '2',
      label: '3 Day Task',
      startDate: '2026-02-03',
      duration: 3,
      progress: 80,
      color: 'teal',
    },
    {
      id: '3',
      label: '7 Day Task',
      startDate: '2026-02-06',
      duration: 7,
      progress: 60,
      color: 'violet',
    },
    {
      id: '4',
      label: '14 Day Task',
      startDate: '2026-02-13',
      duration: 14,
      progress: 40,
      color: 'orange',
    },
    {
      id: '5',
      label: '30 Day Task',
      startDate: '2026-02-27',
      duration: 30,
      progress: 20,
      color: 'pink',
    },
  ];

  return (
    <div style={{ padding: 20, height: 400 }}>
      <Gantt defaultTasks={varTasks} />
    </div>
  );
}

export function WithHoverTitle() {
  return (
    <div style={{ padding: 20, height: 600 }}>
      <Gantt defaultTasks={mockTasks} showTitle />
    </div>
  );
}

export function ScrollToToday() {
  const today = new Date();
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const tasks: GanttTask[] = [
    { id: '1', label: 'Long ago', startDate: '2025-01-06', duration: 10, progress: 100 },
    { id: '2', label: 'Now', startDate: iso(today), duration: 5, progress: 20 },
  ];
  const [target, setTarget] = useState<'today' | { taskId: string }>('today');
  return (
    <div style={{ padding: 20, height: 400 }}>
      <button type="button" onClick={() => setTarget('today')}>
        Today
      </button>{' '}
      <button type="button" onClick={() => setTarget({ taskId: '1' })}>
        Task "Long ago"
      </button>
      <Gantt defaultTasks={tasks} scrollTo={target} />
    </div>
  );
}

export function NonWorkingDays() {
  // Fridays off + one holiday.
  const isNonWorkingDay = (d: Date) =>
    d.getDay() === 5 ||
    d.getDay() === 0 ||
    d.getDay() === 6 ||
    d.toDateString() === 'Mon Feb 16 2026';
  return (
    <div style={{ padding: 20, height: 600 }}>
      <Gantt defaultTasks={mockTasks} isNonWorkingDay={isNonWorkingDay} />
    </div>
  );
}

export function Selection() {
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>('2');
  return (
    <div style={{ padding: 20, height: 600 }}>
      <p>Selected: {selectedTaskId ?? 'none'}</p>
      <Gantt
        defaultTasks={mockTasks}
        selectedTaskId={selectedTaskId}
        onTaskClick={(task) => setSelectedTaskId((id) => (id === task.id ? null : task.id))}
      />
    </div>
  );
}

export function ZoomAndAutoscroll() {
  const [columnWidth, setColumnWidth] = useState(40);
  return (
    <div style={{ padding: 20, height: 600 }}>
      <p>
        Ctrl+wheel over the timeline to zoom (column width: {columnWidth}px). Hold the middle mouse
        button and move to autoscroll. Escape cancels a drag.
      </p>
      <Gantt
        defaultTasks={mockTasks}
        columnWidth={columnWidth}
        onColumnWidthChange={setColumnWidth}
      />
    </div>
  );
}

export function WeekView() {
  return (
    <div style={{ padding: 20, height: 600 }}>
      <Gantt defaultTasks={mockTasks} viewMode="week" />
    </div>
  );
}

export function MonthView() {
  return (
    <div style={{ padding: 20, height: 600 }}>
      <Gantt defaultTasks={mockTasks} viewMode="month" />
    </div>
  );
}

export function CriticalPathAndBaselines() {
  const tasks: GanttTask[] = [
    {
      id: '1',
      label: 'Planning',
      startDate: '2026-02-02',
      duration: 4,
      progress: 100,
      baseline: { startDate: '2026-02-02', duration: 3 },
    },
    {
      id: '2',
      label: 'Backend',
      startDate: '2026-02-06',
      duration: 8,
      progress: 60,
      dependencies: ['1'],
      baseline: { startDate: '2026-02-05', duration: 7 },
    },
    {
      id: '3',
      label: 'Design',
      startDate: '2026-02-06',
      duration: 3,
      progress: 100,
      dependencies: ['1'],
      color: 'teal',
      baseline: { startDate: '2026-02-05', duration: 3 },
    },
    {
      id: '4',
      label: 'Integration',
      startDate: '2026-02-16',
      duration: 5,
      progress: 0,
      dependencies: ['2', '3'],
      baseline: { startDate: '2026-02-12', duration: 5 },
    },
  ];
  return (
    <div style={{ padding: 20, height: 400 }}>
      <Gantt defaultTasks={tasks} highlightCriticalPath />
    </div>
  );
}

export function Controlled() {
  // The external store is the single source of truth: bars only move once this state changes.
  const [tasks, setTasks] = useState<GanttTask[]>(mockTasks);
  const [frozen, setFrozen] = useState(false);

  return (
    <div style={{ padding: 20, height: 600 }}>
      <label style={{ display: 'block', marginBottom: 10 }}>
        <input
          type="checkbox"
          checked={frozen}
          onChange={(e) => setFrozen(e.currentTarget.checked)}
        />{' '}
        Ignore changes (bars should snap back)
      </label>
      <Gantt tasks={tasks} onTasksChange={(next) => !frozen && setTasks(next)} />
    </div>
  );
}

export function Uncontrolled() {
  // No `tasks` prop: the component owns the list, like 0.2.x did.
  return (
    <div style={{ padding: 20, height: 600 }}>
      <Gantt defaultTasks={mockTasks} />
    </div>
  );
}

const groupedTasks: GanttTask[] = [
  { id: 'design', label: 'Design', startDate: '2026-02-02', duration: 1, progress: 0 },
  {
    id: 'wireframes',
    label: 'Wireframes',
    startDate: '2026-02-02',
    duration: 4,
    progress: 100,
    parentId: 'design',
  },
  {
    id: 'visuals',
    label: 'Visual design',
    startDate: '2026-02-06',
    duration: 6,
    progress: 60,
    parentId: 'design',
    color: 'violet',
  },
  { id: 'build', label: 'Build', startDate: '2026-02-12', duration: 1, progress: 0 },
  {
    id: 'api',
    label: 'API',
    startDate: '2026-02-12',
    duration: 8,
    progress: 40,
    parentId: 'build',
    dependencies: ['wireframes'],
    color: 'orange',
  },
  {
    id: 'ui',
    label: 'UI',
    startDate: '2026-02-16',
    duration: 10,
    progress: 10,
    parentId: 'build',
    dependencies: ['visuals'],
  },
  {
    id: 'auth',
    label: 'Auth screens',
    startDate: '2026-02-16',
    duration: 5,
    progress: 0,
    parentId: 'ui',
    color: 'teal',
  },
  {
    id: 'launch',
    label: 'Launch',
    startDate: '2026-02-26',
    duration: 2,
    progress: 0,
    dependencies: ['ui'],
    color: 'green',
  },
];

export function Grouping() {
  return (
    <div style={{ padding: 20, height: 600 }}>
      <Gantt defaultTasks={groupedTasks} />
    </div>
  );
}

export function GroupingCollapsed() {
  // Only 'design' is expanded initially; 'build' (and its subtree) starts collapsed.
  return (
    <div style={{ padding: 20, height: 600 }}>
      <Gantt defaultTasks={groupedTasks} defaultExpandedIds={['design']} />
    </div>
  );
}

const milestoneTasks: GanttTask[] = [
  { id: '1', label: 'Requirements', startDate: '2026-04-01', duration: 5, progress: 100 },
  {
    id: '2',
    label: 'Design review',
    startDate: '2026-04-06',
    duration: 3,
    progress: 60,
    dependencies: ['1'],
    color: 'violet',
  },
  {
    id: 'm1',
    label: 'Design approved',
    startDate: '2026-04-09',
    duration: 0,
    progress: 0,
    type: 'milestone',
    dependencies: ['2'],
    color: 'grape',
  },
  {
    id: '3',
    label: 'Implementation',
    startDate: '2026-04-10',
    duration: 8,
    progress: 10,
    dependencies: ['m1'],
    color: 'teal',
  },
  {
    id: 'm2',
    label: 'Go live',
    startDate: '2026-04-18',
    duration: 0,
    progress: 0,
    type: 'milestone',
    dependencies: ['3'],
    color: 'red',
  },
];

export function Milestones() {
  return (
    <div style={{ padding: 20, height: 400 }}>
      <Gantt defaultTasks={milestoneTasks} showTitle />
    </div>
  );
}

export function MarkersAndLocks() {
  const [readOnly, setReadOnly] = useState(false);
  return (
    <div style={{ padding: 20, height: 400 }}>
      <label>
        <input type="checkbox" checked={readOnly} onChange={(e) => setReadOnly(e.target.checked)} />{' '}
        readOnly
      </label>
      <Gantt
        defaultTasks={milestoneTasks.map((t) => (t.id === '1' ? { ...t, locked: true } : t))}
        readOnly={readOnly}
        markers={[
          { date: '2026-04-08', label: 'Code freeze' },
          { date: '2026-04-20', label: 'Release', color: 'green' },
        ]}
      />
    </div>
  );
}

export function WorkingDaysAndTypedLinks() {
  // February 2026: the 6th is a Friday.
  const typed: GanttTask[] = [
    { id: '1', label: 'Backend', startDate: '2026-02-02', duration: 5, progress: 60 },
    {
      id: '2',
      label: 'Frontend (SS +2)',
      startDate: '2026-02-04',
      duration: 5,
      progress: 30,
      color: 'teal',
      dependencies: [{ taskId: '1', type: 'SS', lag: 2 }],
    },
    {
      id: '3',
      label: 'Docs (FF)',
      startDate: '2026-02-09',
      duration: 2,
      progress: 0,
      color: 'grape',
      dependencies: [{ taskId: '2', type: 'FF' }],
    },
    {
      id: '4',
      label: 'Release (FS)',
      startDate: '2026-02-12',
      duration: 1,
      progress: 0,
      color: 'red',
      dependencies: ['2'],
    },
  ];
  return (
    <div style={{ padding: 20, height: 400 }}>
      <Gantt defaultTasks={typed} workingDays autoSchedule highlightCriticalPath />
    </div>
  );
}

export function AutoSchedule() {
  const chainTasks: GanttTask[] = [
    { id: '1', label: 'Foundation', startDate: '2026-05-04', duration: 5, progress: 100 },
    {
      id: '2',
      label: 'Framing',
      startDate: '2026-05-04',
      duration: 6,
      progress: 40,
      dependencies: ['1'],
      color: 'teal',
    },
    {
      id: '3',
      label: 'Roofing',
      startDate: '2026-05-04',
      duration: 4,
      progress: 0,
      dependencies: ['2'],
      color: 'orange',
    },
    {
      id: '4',
      label: 'Interior',
      startDate: '2026-05-04',
      duration: 8,
      progress: 0,
      dependencies: ['3'],
      color: 'violet',
    },
  ];

  return (
    <div style={{ padding: 20, height: 400 }}>
      {/* Drag or resize any task - its successors shift to keep the chain valid. */}
      <Gantt defaultTasks={chainTasks} autoSchedule showTitle />
    </div>
  );
}

export function LinkDeletion() {
  return (
    <div style={{ padding: 20, height: 500 }}>
      {/* Click a dependency arrow to delete that link. */}
      <Gantt
        defaultTasks={mockTasks}
        showTitle
        onLinkDelete={(from, to) => {
          // eslint-disable-next-line no-console
          console.log('Link deleted:', from, '->', to);
        }}
      />
    </div>
  );
}

export function MilestoneCriticalPath() {
  // A milestone on the critical path is painted with criticalPathColor like any task.
  return (
    <div style={{ padding: 20, height: 400 }}>
      <Gantt defaultTasks={milestoneTasks} highlightCriticalPath criticalPathColor="red" />
    </div>
  );
}

export function ToolbarAndHistory() {
  // The history's props bring the undo and redo buttons; Ctrl+Z and Ctrl+Y work too.
  const history = useGanttHistory(mockTasks);
  return (
    <div style={{ padding: 20, height: 600 }}>
      <Gantt {...history.ganttProps} withToolbar />
    </div>
  );
}

export function ResizingAndProgress() {
  // Drag the divider, the column edges, or the handle under a bar.
  return (
    <div style={{ padding: 20, height: 600 }}>
      <Gantt
        defaultTasks={mockTasks}
        resizableTaskList
        resizableColumns
        withProgressDrag
        highlightDependencies
      />
    </div>
  );
}

export function RowReorder() {
  // Drag a row by its handle, or focus the handle and use the arrow keys.
  const history = useGanttHistory(groupedTasks);
  return (
    <div style={{ padding: 20, height: 600 }}>
      <Gantt {...history.ganttProps} withRowReorder withToolbar autoSchedule />
    </div>
  );
}

export function LinkTypes() {
  // Drag from either end of a bar to either end of another: FS, SS, FF or SF.
  const tasks: GanttTask[] = [
    { id: '1', label: 'Pour concrete', startDate: '2026-05-04', duration: 5, progress: 0 },
    { id: '2', label: 'Cure', startDate: '2026-05-05', duration: 4, progress: 0, color: 'teal' },
    { id: '3', label: 'Inspect', startDate: '2026-05-06', duration: 3, progress: 0, color: 'red' },
  ];
  const history = useGanttHistory(tasks);
  return (
    <div style={{ padding: 20, height: 400 }}>
      <Gantt {...history.ganttProps} withToolbar autoSchedule />
    </div>
  );
}

export function DeadlinesAndSlack() {
  // Testing ends after its deadline; the hatched strips show how far a task can slip.
  const tasks: GanttTask[] = [
    { id: '1', label: 'Research', startDate: '2026-02-02', duration: 4, progress: 100 },
    {
      id: '2',
      label: 'Copywriting',
      startDate: '2026-02-06',
      duration: 3,
      progress: 40,
      dependencies: ['1'],
      deadline: '2026-02-10',
    },
    {
      id: '3',
      label: 'Development',
      startDate: '2026-02-06',
      duration: 8,
      progress: 20,
      dependencies: ['1'],
    },
    {
      id: '4',
      label: 'Testing',
      startDate: '2026-02-14',
      duration: 4,
      progress: 0,
      dependencies: ['2', '3'],
      deadline: '2026-02-16',
    },
    {
      id: '5',
      label: 'Launch',
      startDate: '2026-02-18',
      duration: 0,
      progress: 0,
      type: 'milestone',
      dependencies: ['4'],
      deadline: '2026-02-20',
    },
  ];
  return (
    <div style={{ padding: 20, height: 400 }}>
      <Gantt defaultTasks={tasks} showSlack />
    </div>
  );
}

/** Monday to Friday, 8:00-16:30. */
const isOffHours = (date: Date) => {
  const minutes = date.getHours() * 60 + date.getMinutes();
  return isWeekend(date) || minutes < 8 * 60 || minutes >= 16 * 60 + 30;
};

const shiftTasks: GanttTask[] = [
  { id: '1', label: 'Strip the floor', startDate: '2026-02-02T08:00', duration: 4, progress: 100 },
  {
    id: '2',
    label: 'Level the base',
    startDate: '2026-02-02T12:00',
    duration: 3,
    progress: 40,
    dependencies: ['1'],
    color: 'teal',
  },
  {
    id: '3',
    label: 'Lay the panels',
    startDate: '2026-02-02T15:00',
    duration: 4.5,
    progress: 0,
    dependencies: ['2'],
  },
  {
    id: '4',
    label: 'Handover',
    startDate: '2026-02-03T11:00',
    duration: 0,
    progress: 0,
    type: 'milestone',
    dependencies: ['3'],
    deadline: '2026-02-03T14:00',
  },
];

export function Hours() {
  const [snapMinutes, setSnapMinutes] = useState<15 | 30 | 60>(30);
  const history = useGanttHistory(shiftTasks);
  return (
    <div style={{ padding: 20, height: 400 }}>
      <label style={{ display: 'block', marginBottom: 10 }}>
        Snap to{' '}
        <select
          value={snapMinutes}
          onChange={(e) => setSnapMinutes(Number(e.currentTarget.value) as 15 | 30 | 60)}
        >
          <option value={15}>15 min</option>
          <option value={30}>30 min</option>
          <option value={60}>1 h</option>
        </select>
      </label>
      <Gantt
        {...history.ganttProps}
        withToolbar
        durationUnit="hour"
        snapMinutes={snapMinutes}
        workingDays
        isNonWorkingDay={isOffHours}
        autoSchedule
        showSlack
      />
    </div>
  );
}
