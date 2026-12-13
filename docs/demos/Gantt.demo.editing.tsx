import React, { useState } from 'react';
import { Gantt, useGanttHistory, type GanttTask } from 'mantine-gantt';
import { Button, Group, Stack, Text } from '@mantine/core';
import { MantineDemo } from '@mantinex/demo';

const code = `
import { useState } from 'react';
import { Gantt, useGanttHistory, type GanttTask } from 'mantine-gantt';
import { Button, Group, Stack, Text } from '@mantine/core';

const initialTasks: GanttTask[] = [
  { id: 'release', label: 'Release', startDate: '2026-03-02', duration: 12, progress: 0 },
  { id: 'plan', parentId: 'release', label: 'Plan', startDate: '2026-03-02', duration: 3, progress: 100 },
  { id: 'build', parentId: 'release', label: 'Build', startDate: '2026-03-05', duration: 5, progress: 40, dependencies: ['plan'], color: 'teal' },
  { id: 'test', parentId: 'release', label: 'Test', startDate: '2026-03-10', duration: 4, progress: 0, dependencies: ['build'], color: 'grape' },
];

function Demo() {
  const history = useGanttHistory(initialTasks, { limit: 50 });
  const [message, setMessage] = useState('');

  return (
    <Stack>
      <Group gap="xs">
        <Button size="xs" variant="default" disabled={!history.canUndo} onClick={history.undo}>Undo</Button>
        <Button size="xs" variant="default" disabled={!history.canRedo} onClick={history.redo}>Redo</Button>
        <Text size="sm" role="status">{message}</Text>
      </Group>
      <Gantt
        {...history.ganttProps}
        withToolbar
        resizableTaskList
        resizableColumns
        withProgressDrag
        progressStep={5}
        highlightDependencies
        autoSchedule="successors"
        columnWidth={24}
        columns={[
          { header: 'Task', render: (task) => task.label },
          { header: 'Done', width: 80, render: (task) => [task.progress, '%'].join('') },
        ]}
        canMoveTask={(task) => task.progress < 100}
        canResizeTask={(task) => task.progress < 100}
        onBeforeTaskChange={({ nextTask }) => {
          const valid = nextTask.duration <= 10;
          setMessage(valid ? '' : 'Tasks can take up to 10 days.');
          return valid;
        }}
      />
    </Stack>
  );
}
`;

const initialTasks: GanttTask[] = [
  { id: 'release', label: 'Release', startDate: '2026-03-02', duration: 12, progress: 0 },
  {
    id: 'plan',
    parentId: 'release',
    label: 'Plan',
    startDate: '2026-03-02',
    duration: 3,
    progress: 100,
  },
  {
    id: 'build',
    parentId: 'release',
    label: 'Build',
    startDate: '2026-03-05',
    duration: 5,
    progress: 40,
    dependencies: ['plan'],
    color: 'teal',
  },
  {
    id: 'test',
    parentId: 'release',
    label: 'Test',
    startDate: '2026-03-10',
    duration: 4,
    progress: 0,
    dependencies: ['build'],
    color: 'grape',
  },
];

function Demo() {
  const history = useGanttHistory(initialTasks, { limit: 50 });
  const [message, setMessage] = useState('');

  return (
    <Stack>
      <Group gap="xs">
        <Button size="xs" variant="default" disabled={!history.canUndo} onClick={history.undo}>
          Undo
        </Button>
        <Button size="xs" variant="default" disabled={!history.canRedo} onClick={history.redo}>
          Redo
        </Button>
        <Text size="sm" role="status">
          {message}
        </Text>
      </Group>
      <Gantt
        {...history.ganttProps}
        withToolbar
        resizableTaskList
        resizableColumns
        withProgressDrag
        progressStep={5}
        highlightDependencies
        autoSchedule="successors"
        columnWidth={24}
        columns={[
          { header: 'Task', render: (task) => task.label },
          { header: 'Done', width: 80, render: (task) => [task.progress, '%'].join('') },
        ]}
        canMoveTask={(task) => task.progress < 100}
        canResizeTask={(task) => task.progress < 100}
        onBeforeTaskChange={({ nextTask }) => {
          const valid = nextTask.duration <= 10;
          setMessage(valid ? '' : 'Tasks can take up to 10 days.');
          return valid;
        }}
      />
    </Stack>
  );
}

export const editing: MantineDemo = { type: 'code', component: Demo, code };
