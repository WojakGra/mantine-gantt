import type { GanttDependencyType, GanttLabels } from './types';

const dependencyNames: Record<GanttDependencyType, string> = {
  FS: 'finish-to-start',
  SS: 'start-to-start',
  FF: 'finish-to-finish',
  SF: 'start-to-finish',
};

export const defaultLabels: GanttLabels = {
  fullscreenUnavailable: 'Fullscreen unavailable',
  resizePanel: 'Resize task list',
  resizeColumn: (index) => `Resize column ${index + 1}`,
  progressSlider: (label) => `${label} progress`,
  reorderTask: (label) => `Move ${label}. Up and Down change the order, Right and Left the level.`,
  taskReordered: (label, parentLabel) =>
    parentLabel === null ? `${label} moved` : `${label} moved, in ${parentLabel}`,
  reorderRefused: 'Task not moved',
  taskName: 'Task Name',
  start: 'Start',
  end: 'End',
  duration: 'Duration',
  days: (count) => `${count}d`,
  hours: (count) => `${Math.round(count * 100) / 100}h`,
  week: (weekNumber) => `Week ${weekNumber}`,
  expandTaskList: 'Expand task list',
  collapseTaskList: 'Collapse task list',
  expandTask: (label) => `Expand ${label}`,
  collapseTask: (label) => `Collapse ${label}`,
  taskBar: (task, kind, editable, permissions, unit = 'day') => {
    const start = task.startDate.replace('T', ' ');
    if (kind === 'summary') {
      return `${task.label}, summary, starts ${start}, ${task.duration} ${unit} duration.`;
    }
    const hints = [];
    if (permissions?.movable ?? editable) {
      hints.push('Arrow keys move');
    }
    if (kind !== 'milestone' && (permissions?.resizable ?? editable)) {
      hints.push('Shift+Arrow resize');
    }
    if (permissions?.linkable) {
      hints.push('L link');
    }
    if (kind === 'milestone') {
      return `${task.label}, milestone, ${start}.${hints.length ? ` ${hints.join(', ')}.` : ''}`;
    }
    return `${task.label}, starts ${start}, ${task.duration} ${unit} duration.${hints.length ? ` ${hints.join(', ')}.` : ''}`;
  },
  deadline: (date, overdue) => (overdue ? `Overdue, deadline ${date}` : `Deadline ${date}`),
  slack: (count, unit = 'day') => `${count} ${unit} slack`,
  taskUpdated: (task, unit = 'day') =>
    `${task.label} ${task.startDate.replace('T', ' ')}, ${task.duration} ${unit} duration`,
  linkCycle: 'Link not created: it would create a circular dependency',
  linkRefused: 'Link not created',
  linkStarted: (label, end) =>
    `Linking from the ${end === 'start' ? 'start' : 'finish'} of ${label}. Focus another task and press Enter to link to its start, Shift+Enter to its finish, Escape to cancel.`,
  linkCancelled: 'Linking cancelled',
  linkCreated: (fromLabel, toLabel, type) =>
    `Linked ${fromLabel} to ${toLabel}, ${dependencyNames[type]}`,
  deleteLink: (fromLabel, toLabel, type) =>
    `Delete ${dependencyNames[type]} dependency from ${fromLabel} to ${toLabel}`,
};
