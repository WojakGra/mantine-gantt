import { useCallback, useState, type KeyboardEvent } from 'react';
import type { GanttTask } from './types';

interface History<T> {
  past: T[][];
  tasks: T[];
  future: T[][];
}

/** What the toolbar's undo and redo buttons need; `useGanttHistory` returns it. */
export interface GanttHistoryControls {
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}

/** The newest `capacity` snapshots; `slice(-0)` would keep them all. */
const trim = <T>(past: T[][], capacity: number) => (capacity ? past.slice(-capacity) : []);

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
              past: trim([...h.past, h.tasks], capacity),
              tasks,
              future: [],
            }
      );
    },
    [capacity]
  );
  const undo = useCallback(
    () =>
      setHistory((h) => {
        // The limit may have dropped since these were recorded.
        const past = trim(h.past, capacity);
        return past.length
          ? {
              past: past.slice(0, -1),
              tasks: past[past.length - 1],
              future: [...h.future, h.tasks],
            }
          : h;
      }),
    [capacity]
  );
  const redo = useCallback(
    () =>
      setHistory((h) =>
        h.future.length
          ? {
              past: trim([...h.past, h.tasks], capacity),
              tasks: h.future[h.future.length - 1],
              future: h.future.slice(0, -1),
            }
          : h
      ),
    [capacity]
  );
  const reset = useCallback((tasks: T[]) => setHistory({ past: [], tasks, future: [] }), []);
  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (
        event.defaultPrevented ||
        event.altKey ||
        !(event.ctrlKey || event.metaKey) ||
        (event.target as HTMLElement).closest(
          'input,textarea,select,[contenteditable]:not([contenteditable=false])'
        )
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
  const controls: GanttHistoryControls = {
    undo,
    redo,
    canUndo: capacity > 0 && history.past.length > 0,
    canRedo: history.future.length > 0,
  };
  return {
    ...controls,
    tasks: history.tasks,
    setTasks,
    reset,
    onKeyDown,
    ganttProps: { tasks: history.tasks, onTasksChange: setTasks, onKeyDown, history: controls },
  };
}
