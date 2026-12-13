import { useCallback, useState, type KeyboardEvent } from 'react';
import type { GanttTask } from './types';

interface History<T> {
  past: T[][];
  tasks: T[];
  future: T[][];
}

/** One committed list (including all automatic changes) is one undo step. */
export function useGanttHistory<T extends GanttTask>(initialTasks: T[], { limit = 50 } = {}) {
  const capacity = Math.max(0, Math.floor(limit));
  const [history, setHistory] = useState<History<T>>({ past: [], tasks: initialTasks, future: [] });
  const setTasks = useCallback(
    (tasks: T[]) => {
      setHistory((h) =>
        h.tasks === tasks
          ? h
          : {
              past: capacity ? [...h.past, h.tasks].slice(-capacity) : [],
              tasks,
              future: [],
            }
      );
    },
    [capacity]
  );
  const undo = useCallback(
    () =>
      setHistory((h) =>
        h.past.length
          ? {
              past: h.past.slice(0, -1),
              tasks: h.past[h.past.length - 1],
              future: [...h.future, h.tasks],
            }
          : h
      ),
    []
  );
  const redo = useCallback(
    () =>
      setHistory((h) =>
        h.future.length
          ? {
              past: [...h.past, h.tasks],
              tasks: h.future[h.future.length - 1],
              future: h.future.slice(0, -1),
            }
          : h
      ),
    []
  );
  const reset = useCallback((tasks: T[]) => setHistory({ past: [], tasks, future: [] }), []);
  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (
        event.defaultPrevented ||
        event.altKey ||
        !(event.ctrlKey || event.metaKey) ||
        (event.target as HTMLElement).closest('input,textarea,select,[contenteditable=true]')
      ) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key !== 'z' && key !== 'y') {
        return;
      }
      event.preventDefault();
      if (key === 'y' || event.shiftKey) {
        redo();
      } else {
        undo();
      }
    },
    [undo, redo]
  );
  return {
    tasks: history.tasks,
    setTasks,
    undo,
    redo,
    reset,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    onKeyDown,
    ganttProps: { tasks: history.tasks, onTasksChange: setTasks, onKeyDown },
  };
}
