import React, { useState } from 'react';
import { Gantt, useGantt, type GanttTask } from 'mantine-gantt';
import { Button, Group, Stack, Text } from '@mantine/core';
import { MantineDemo } from '@mantinex/demo';

const code = `
import { useState } from 'react';
import { Gantt, useGantt, type GanttTask } from 'mantine-gantt';
import { Button, Group, Stack, Text } from '@mantine/core';

interface ProjectTask extends GanttTask {
  owner: string;
}

const tasks: ProjectTask[] = [
  { id: 'a', label: 'Design', owner: 'Jo', startDate: '2026-03-02', duration: 6, progress: 80 },
  { id: 'b', label: 'Build', owner: 'Sam', startDate: '2026-03-08', duration: 9, progress: 20, dependencies: ['a'], color: 'teal' },
  { id: 'c', label: 'Review', owner: 'Alex', startDate: '2026-03-17', duration: 5, progress: 0, dependencies: ['b'] },
];

function Demo() {
  const gantt = useGantt();
  const [changes, setChanges] = useState<string[]>([]);

  return (
    <Stack>
      <Group gap="xs">
        <Button size="xs" onClick={gantt.fitToView}>Fit to view</Button>
        <Button size="xs" variant="light" onClick={gantt.zoomIn}>Zoom in</Button>
        <Button size="xs" variant="light" onClick={gantt.zoomOut}>Zoom out</Button>
        <Button size="xs" variant="light" onClick={() => gantt.scrollToTask('c')}>Go to review</Button>
      </Group>
      <Gantt<ProjectTask>
        controller={gantt}
        defaultTasks={tasks}
        autoSchedule="successors"
        columns={[{ header: 'Task', render: (task) => task.label }]}
        renderTaskBar={({ task }) => <strong>{task.owner} · {task.label}</strong>}
        renderTaskTooltip={({ task }) => <span>{task.owner} · {task.progress}%</span>}
        onTaskClick={(task) => gantt.selectTask(task.id)}
        onTasksChange={(_, change) => setChanges(change.updated.map((task) => task.label))}
      />
      <Text size="sm" aria-live="polite">
        {changes.length ? ['Updated tasks', changes.join(', ')].join(': ') : 'Move Design to the right to reschedule its successors.'}
      </Text>
    </Stack>
  );
}
`;

interface ProjectTask extends GanttTask {
  owner: string;
}

const tasks: ProjectTask[] = [
  { id: 'a', label: 'Design', owner: 'Jo', startDate: '2026-03-02', duration: 6, progress: 80 },
  {
    id: 'b',
    label: 'Build',
    owner: 'Sam',
    startDate: '2026-03-08',
    duration: 9,
    progress: 20,
    dependencies: ['a'],
    color: 'teal',
  },
  {
    id: 'c',
    label: 'Review',
    owner: 'Alex',
    startDate: '2026-03-17',
    duration: 5,
    progress: 0,
    dependencies: ['b'],
  },
];

function Demo() {
  const gantt = useGantt();
  const [changes, setChanges] = useState<string[]>([]);

  return (
    <Stack>
      <Group gap="xs">
        <Button size="xs" onClick={gantt.fitToView}>
          Fit to view
        </Button>
        <Button size="xs" variant="light" onClick={gantt.zoomIn}>
          Zoom in
        </Button>
        <Button size="xs" variant="light" onClick={gantt.zoomOut}>
          Zoom out
        </Button>
        <Button size="xs" variant="light" onClick={() => gantt.scrollToTask('c')}>
          Go to review
        </Button>
      </Group>
      <Gantt<ProjectTask>
        controller={gantt}
        defaultTasks={tasks}
        autoSchedule="successors"
        columns={[{ header: 'Task', render: (task) => task.label }]}
        renderTaskBar={({ task }) => (
          <strong>
            {task.owner} · {task.label}
          </strong>
        )}
        renderTaskTooltip={({ task }) => (
          <span>
            {task.owner} · {task.progress}%
          </span>
        )}
        onTaskClick={(task) => gantt.selectTask(task.id)}
        onTasksChange={(_, change) => setChanges(change.updated.map((task) => task.label))}
      />
      <Text size="sm" aria-live="polite">
        {changes.length
          ? ['Updated tasks', changes.join(', ')].join(': ')
          : 'Move Design to the right to reschedule its successors.'}
      </Text>
    </Stack>
  );
}

export const controller: MantineDemo = { type: 'code', component: Demo, code };
