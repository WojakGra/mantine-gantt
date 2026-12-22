import '@mantine/core/styles.css';

import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MantineProvider } from '@mantine/core';
import { Gantt, useGanttHistory, type GanttProps, type GanttTask } from '../package/src';

declare global {
  interface Window {
    /** Current task list. */
    tasks: GanttTask[];
    /** Type of every accepted change, and `click:<id>` for every task click. */
    log: string[];
    columnWidth?: number;
    setViewMode: (mode: GanttProps['viewMode']) => void;
  }
}

interface Scenario {
  tasks: GanttTask[];
  props?: Partial<GanttProps>;
}

const task = (
  id: string,
  startDate: string,
  duration: number,
  extra: Partial<GanttTask> = {}
): GanttTask => ({ id, label: id, startDate, duration, progress: 0, ...extra });

const isWeekend = (date: Date) => date.getDay() % 6 === 0;
const eightToFour = (date: Date) => isWeekend(date) || date.getHours() < 8 || date.getHours() >= 16;
/** Works 7:30-16:30 with a break at 12:15-12:45. */
const halfHours = (date: Date) => {
  const minutes = date.getHours() * 60 + date.getMinutes();
  return isWeekend(date) || minutes < 450 || minutes >= 990 || (minutes >= 735 && minutes < 765);
};

// The page's hash picks one. Feb 2, 2026 is a Monday.
const scenarios: Record<string, Scenario> = {
  basic: {
    tasks: [
      task('A', '2026-02-02', 3, { progress: 40 }),
      task('P', '2026-02-02', 1),
      task('B', '2026-02-02', 2, { parentId: 'P' }),
      task('C', '2026-02-04', 2, { parentId: 'P' }),
      task('M', '2026-02-10', 0, { type: 'milestone' }),
      task('X', '2026-02-06', 2, { dependencies: ['P'] }),
    ],
    props: { withRowReorder: true, withProgressDrag: true, resizableTaskList: true },
  },
  autoSchedule: {
    tasks: [
      task('P', '2026-02-02', 1),
      task('B', '2026-02-02', 2, { parentId: 'P' }),
      task('L', '2026-02-09', 3),
      task('X', '2026-02-04', 2, { dependencies: ['P'] }),
    ],
    props: { withRowReorder: true, autoSchedule: true, withToolbar: true },
  },
  long: {
    tasks: [
      ...Array.from({ length: 300 }, (_, i) => task(`T${i}`, '2026-02-02', 3)),
      task('G', '2026-02-02', 1),
      ...Array.from({ length: 60 }, (_, i) => task(`g${i}`, '2026-02-02', 2, { parentId: 'G' })),
      task('Z', '2026-02-02', 2),
    ],
    props: { withRowReorder: true },
  },
  links: {
    tasks: [
      task('A', '2026-02-02', 5),
      task('B', '2026-02-02', 3),
      task('C', '2026-02-05', 2, { dependencies: ['B'] }),
    ],
    props: { autoSchedule: true },
  },
  cycle: {
    tasks: [
      task('P', '2026-02-02', 1),
      task('A', '2026-02-02', 5, { parentId: 'P' }),
      task('B', '2026-02-07', 3, { dependencies: ['P'] }),
    ],
    props: { autoSchedule: true },
  },
  badDates: {
    tasks: [
      task('ok', '2026-02-02', 3),
      task('empty', '', 3),
      task('bad', 'nope', 3, { dependencies: ['ok'] }),
      task('typing', '0202-02-02', 3, { baseline: { startDate: '', duration: 2 } }),
    ],
    props: { withRowReorder: true },
  },
  groupMilestone: {
    tasks: [
      task('P', '2026-02-02', 1),
      task('A', '2026-02-02', 3, { parentId: 'P' }),
      task('M', '2026-02-10', 0, { parentId: 'P', type: 'milestone' }),
    ],
  },
  criticalPath: {
    tasks: [
      task('P', '2026-02-02', 1),
      task('A', '2026-02-02', 5, { parentId: 'P' }),
      task('S', '2026-02-02', 2, { parentId: 'P' }),
      task('B', '2026-02-07', 3, { dependencies: ['P'] }),
    ],
    props: { highlightCriticalPath: true },
  },
  deadlines: {
    tasks: [
      task('A', '2026-02-02', 4),
      task('B', '2026-02-06', 3, { dependencies: ['A'], deadline: '2026-02-10' }),
      task('C', '2026-02-06', 8, { dependencies: ['A'] }),
      task('D', '2026-02-14', 4, { dependencies: ['B', 'C'], deadline: '2026-02-16' }),
      task('E', '2026-02-06', 4, { dependencies: ['A'] }),
      task('M', '2026-02-18', 0, {
        type: 'milestone',
        dependencies: ['D', 'E'],
        deadline: '2026-02-20',
      }),
      task('far', '2026-02-02', 1, { deadline: '2026-06-01' }),
      task('bad', '2026-02-02', 1, { deadline: 'nope' }),
    ],
    props: { showSlack: true, showTitle: true, withRowReorder: true },
  },
  hours: {
    tasks: [
      task('P', '2026-02-02', 1),
      task('A', '2026-02-02T08:00', 4, { parentId: 'P' }),
      task('B', '2026-02-02T12:00', 6, {
        parentId: 'P',
        dependencies: ['A'],
        deadline: '2026-02-03T12:00',
      }),
      task('C', '2026-02-02T09:30', 2, {
        deadline: '2026-02-02',
        baseline: { startDate: '2026-02-02T09:00', duration: 2 },
      }),
      task('M', '2026-02-03T10:00', 0, { type: 'milestone', dependencies: ['B'] }),
      task('F', '2026-02-06T14:00', 4),
    ],
    props: {
      durationUnit: 'hour',
      workingDays: true,
      isNonWorkingDay: eightToFour,
      autoSchedule: true,
      showSlack: true,
      showTitle: true,
      withToolbar: true,
      markers: [{ date: '2026-02-02T15:00', label: 'demo' }],
    },
  },
  quarters: {
    tasks: [
      task('A', '2026-02-06T14:00', 1),
      task('B', '2026-02-06T15:00', 0.5, { dependencies: ['A'] }),
      task('M', '2026-02-06T15:30', 0, { type: 'milestone', dependencies: ['B'] }),
      task('N', '2026-02-09T08:00', 1, { dependencies: ['M'] }),
    ],
    props: {
      durationUnit: 'hour',
      snapMinutes: 15,
      workingDays: true,
      isNonWorkingDay: eightToFour,
      autoSchedule: true,
      showSlack: true,
    },
  },
  halves: {
    tasks: [
      task('A', '2026-02-06T11:00', 2),
      task('B', '2026-02-06T15:30', 1.5, { deadline: '2026-02-09T09:00' }),
    ],
    props: {
      durationUnit: 'hour',
      snapMinutes: 30,
      workingDays: true,
      isNonWorkingDay: halfHours,
      showSlack: true,
    },
  },
};

const { tasks: initialTasks, props } = scenarios[window.location.hash.slice(1)];
window.log = [];

function App() {
  const history = useGanttHistory(initialTasks);
  const [viewMode, setViewMode] = useState<GanttProps['viewMode']>();
  window.tasks = history.tasks;
  window.setViewMode = setViewMode;

  return (
    <div style={{ height: 420 }}>
      <Gantt
        {...history.ganttProps}
        {...props}
        {...(viewMode && { viewMode })}
        onTasksChange={(tasks, change) => {
          window.log.push(change.type);
          history.setTasks(tasks);
        }}
        onTaskClick={(clicked) => window.log.push(`click:${clicked.id}`)}
        onColumnWidthChange={(width) => {
          window.columnWidth = width;
        }}
      />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <MantineProvider>
      <App />
    </MantineProvider>
  </React.StrictMode>
);
