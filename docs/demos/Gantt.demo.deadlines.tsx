import React from 'react';
import { Gantt, type GanttTask } from 'mantine-gantt';
import { MantineDemo } from '@mantinex/demo';

const code = `
import { Gantt, type GanttTask } from 'mantine-gantt';

const tasks: GanttTask[] = [
  { id: '1', label: 'Research', startDate: '2026-02-02', duration: 4, progress: 100 },
  { id: '2', label: 'Copywriting', startDate: '2026-02-06', duration: 3, progress: 40, dependencies: ['1'], deadline: '2026-02-10' },
  { id: '3', label: 'Development', startDate: '2026-02-06', duration: 8, progress: 20, dependencies: ['1'] },
  { id: '4', label: 'Testing', startDate: '2026-02-14', duration: 4, progress: 0, dependencies: ['2', '3'], deadline: '2026-02-16' },
  { id: '5', label: 'Campaign', startDate: '2026-02-06', duration: 4, progress: 0, dependencies: ['1'], color: 'teal' },
  { id: '6', label: 'Launch', startDate: '2026-02-18', duration: 0, progress: 0, type: 'milestone', dependencies: ['4', '5'], deadline: '2026-02-20' },
];

const start = new Date(2026, 1, 1);

function Demo() {
  return <Gantt defaultTasks={tasks} showSlack columnWidth={18} startDate={start} />;
}
`;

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
    label: 'Campaign',
    startDate: '2026-02-06',
    duration: 4,
    progress: 0,
    dependencies: ['1'],
    color: 'teal',
  },
  {
    id: '6',
    label: 'Launch',
    startDate: '2026-02-18',
    duration: 0,
    progress: 0,
    type: 'milestone',
    dependencies: ['4', '5'],
    deadline: '2026-02-20',
  },
];

const start = new Date(2026, 1, 1);

function Demo() {
  return <Gantt defaultTasks={tasks} showSlack columnWidth={18} startDate={start} />;
}

export const deadlines: MantineDemo = {
  type: 'code',
  component: Demo,
  code,
  centered: true,
};
