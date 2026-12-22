import React from 'react';
import { Gantt, isWeekend, type GanttTask } from 'mantine-gantt';
import { MantineDemo } from '@mantinex/demo';

const code = `
import { Gantt, isWeekend, type GanttTask } from 'mantine-gantt';

// Monday to Friday, 8:00-16:30
const isNonWorkingDay = (date: Date) => {
  const minutes = date.getHours() * 60 + date.getMinutes();
  return isWeekend(date) || minutes < 8 * 60 || minutes >= 16 * 60 + 30;
};

const tasks: GanttTask[] = [
  { id: '1', label: 'Strip the old floor', startDate: '2026-02-02T08:00', duration: 4, progress: 100 },
  { id: '2', label: 'Level the base', startDate: '2026-02-02T12:00', duration: 3, progress: 40, dependencies: ['1'], color: 'teal' },
  { id: '3', label: 'Lay the panels', startDate: '2026-02-02T15:00', duration: 4.5, progress: 0, dependencies: ['2'] },
  { id: '4', label: 'Handover', startDate: '2026-02-03T11:00', duration: 0, progress: 0, type: 'milestone', dependencies: ['3'], deadline: '2026-02-03T14:00' },
];

const firstTask = { taskId: '1' };

function Demo() {
  return (
    <Gantt
      defaultTasks={tasks}
      durationUnit="hour"
      snapMinutes={30}
      workingDays
      isNonWorkingDay={isNonWorkingDay}
      autoSchedule
      columnWidth={24}
      scrollTo={firstTask}
      defaultTaskListCollapsed
    />
  );
}
`;

// Monday to Friday, 8:00-16:30
const isNonWorkingDay = (date: Date) => {
  const minutes = date.getHours() * 60 + date.getMinutes();
  return isWeekend(date) || minutes < 8 * 60 || minutes >= 16 * 60 + 30;
};

const tasks: GanttTask[] = [
  {
    id: '1',
    label: 'Strip the old floor',
    startDate: '2026-02-02T08:00',
    duration: 4,
    progress: 100,
  },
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

const firstTask = { taskId: '1' };

function Demo() {
  return (
    <Gantt
      defaultTasks={tasks}
      durationUnit="hour"
      snapMinutes={30}
      workingDays
      isNonWorkingDay={isNonWorkingDay}
      autoSchedule
      columnWidth={24}
      scrollTo={firstTask}
      defaultTaskListCollapsed
    />
  );
}

export const hours: MantineDemo = {
  type: 'code',
  component: Demo,
  code,
  centered: true,
};
