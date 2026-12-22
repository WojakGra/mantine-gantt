import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { GanttChange, GanttLabels, GanttTask, GanttTreeRow } from './types';
import { cascade, edgeScrollSpeed, type UseGanttDragOptions } from './use-gantt-drag';
import { getDropTarget, getStepTarget, moveTask, type RowDrop, type RowTarget } from './utils';

// Pointer must travel this far before a drag begins, so a press only focuses the handle.
const ACTIVATION_DISTANCE = 5;

export interface RowReorderState {
  taskId: string;
  /** Where the row would land; null over a place it can't go to (or wouldn't move from). */
  drop: RowDrop | null;
}

interface UseRowReorderOptions extends Pick<
  UseGanttDragOptions,
  'autoSchedule' | 'isNonWorkingDay' | 'unit' | 'commitTasks' | 'announce'
> {
  tasks: GanttTask[];
  /** Visible rows in render order. */
  rows: GanttTreeRow[];
  rowHeight: number;
  /** Scroll container of the task list. */
  bodyRef: React.RefObject<HTMLDivElement | null>;
  canReorder: (task: GanttTask, parent: GanttTask | null) => boolean;
  expand: (taskId: string) => void;
  labels: GanttLabels;
}

/** Changes the order and the parent of task list rows, by dragging a handle or with arrow keys. */
export function useRowReorder(options: UseRowReorderOptions) {
  const [state, setState] = useState<RowReorderState | null>(null);
  // Latest options, read inside document listeners that outlive a single render.
  const optsRef = useRef(options);
  optsRef.current = options;
  const cleanupRef = useRef<(() => void) | null>(null);
  const focusRef = useRef<string | null>(null);

  /** The list after the move: the same array when nothing changes, null when it's refused. */
  const resolve = useCallback((taskId: string, target: RowTarget) => {
    const { tasks, canReorder } = optsRef.current;
    const next = moveTask(tasks, taskId, target);
    if (!next || next === tasks) {
      return next;
    }
    const task = tasks.find((t) => t.id === taskId)!;
    const parent = tasks.find((t) => t.id === target.parentId) ?? null;
    // A milestone has no span to hold others in.
    const intoMilestone = parent?.type === 'milestone' && !next.includes(task);
    return !intoMilestone && canReorder(task, parent) ? next : null;
  }, []);

  const commit = useCallback(
    (taskId: string, target: RowTarget, source: GanttChange['source']) => {
      const { tasks, commitTasks, expand, announce, labels } = optsRef.current;
      const next = resolve(taskId, target);
      if (next === tasks) {
        return;
      }
      const task = tasks.find((t) => t.id === taskId);
      const moved = next?.find((t) => t.id === taskId);
      // Both the old and the new parent change span, and their successors wait for that. The new one
      // follows from the task itself. The order alone changes no dates.
      const changed = [taskId, task?.parentId ?? taskId];
      const accepted =
        next &&
        commitTasks(moved === task ? next : cascade(next, changed, optsRef.current), {
          type: 'reorder',
          source,
          taskId,
        });
      if (!accepted || !task) {
        announce?.(labels.reorderRefused ?? '');
        return;
      }
      if (target.parentId !== undefined) {
        expand(target.parentId);
      }
      const parent = tasks.find((t) => t.id === target.parentId);
      announce?.(labels.taskReordered?.(task.label, parent?.label ?? null) ?? '');
    },
    [resolve]
  );

  const startReorder = useCallback(
    (taskId: string, event: React.PointerEvent) => {
      if (event.button || cleanupRef.current) {
        return;
      }
      const { pointerId, clientX, clientY } = event;
      let y = clientY;
      let active = false;
      let target: RowDrop | null = null;
      let key: string | null = null;
      let speed = 0;
      let raf: number | null = null;

      const update = () => {
        const { bodyRef, rows, rowHeight } = optsRef.current;
        const body = bodyRef.current;
        if (!body) {
          return;
        }
        const offset = y - body.getBoundingClientRect().top + body.scrollTop;
        target = getDropTarget(rows, taskId, offset / rowHeight);
        const nextKey = target && `${target.rowId}:${target.side}:${target.depth}`;
        if (nextKey === key) {
          return;
        }
        key = nextKey;
        const next = target && resolve(taskId, target);
        setState({ taskId, drop: next && next !== optsRef.current.tasks ? target : null });
      };
      const tick = () => {
        const body = optsRef.current.bodyRef.current;
        if (!body || !speed) {
          raf = null;
          return;
        }
        body.scrollTop += speed;
        update();
        raf = requestAnimationFrame(tick);
      };
      const cleanup = () => {
        document.removeEventListener('pointermove', onMove);
        document.removeEventListener('pointerup', onUp);
        document.removeEventListener('pointercancel', onCancel);
        document.removeEventListener('keydown', onKeyDown);
        document.removeEventListener('contextmenu', keepDrag);
        document.removeEventListener('dragstart', keepDrag);
        if (raf !== null) {
          cancelAnimationFrame(raf);
        }
        document.body.style.userSelect = '';
        document.body.style.cursor = '';
        cleanupRef.current = null;
      };
      const end = () => {
        cleanup();
        setState(null);
      };
      const onMove = (e: PointerEvent) => {
        if (e.pointerId !== pointerId) {
          return;
        }
        if (!active) {
          if (Math.hypot(e.clientX - clientX, e.clientY - clientY) < ACTIVATION_DISTANCE) {
            return;
          }
          active = true;
          setState({ taskId, drop: null });
          document.body.style.userSelect = 'none';
          document.body.style.cursor = 'grabbing';
        }
        e.preventDefault();
        y = e.clientY;
        const rect = optsRef.current.bodyRef.current?.getBoundingClientRect();
        speed = rect ? edgeScrollSpeed(y - rect.top, rect.bottom - y) : 0;
        if (speed && raf === null) {
          raf = requestAnimationFrame(tick);
        }
        update();
      };
      const onUp = (e: PointerEvent) => {
        if (e.pointerId !== pointerId) {
          return;
        }
        end();
        if (active && target) {
          commit(taskId, target, 'pointer');
        }
      };
      const onCancel = (e: PointerEvent) => {
        if (e.pointerId === pointerId) {
          end();
        }
      };
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          end();
        }
      };
      // The menu of a finger resting on the handle would cancel the drag, and so would dragging
      // selected text.
      const keepDrag = (e: Event) => e.preventDefault();
      cleanupRef.current = cleanup;
      document.addEventListener('pointermove', onMove);
      document.addEventListener('pointerup', onUp);
      document.addEventListener('pointercancel', onCancel);
      document.addEventListener('keydown', onKeyDown);
      document.addEventListener('contextmenu', keepDrag);
      document.addEventListener('dragstart', keepDrag);
    },
    [commit, resolve]
  );
  useEffect(() => () => cleanupRef.current?.(), []);

  const stepReorder = useCallback(
    (taskId: string, key: string) => {
      const target = getStepTarget(optsRef.current.rows, taskId, key);
      if (target && !cleanupRef.current) {
        focusRef.current = taskId;
        commit(taskId, target, 'keyboard');
      }
    },
    [commit]
  );

  // Keep the row moved with the keyboard in view and its handle focused. A jump over a large
  // group can land outside the rendered rows: the scroll renders it, and a later run focuses it.
  useLayoutEffect(() => {
    const { bodyRef, rows, rowHeight } = optsRef.current;
    const body = bodyRef.current;
    const index = rows.findIndex((row) => row.task.id === focusRef.current);
    if (focusRef.current === null || !body || index === -1) {
      return;
    }
    // An unmounted handle drops focus to the page. Anywhere else, the user has moved on.
    const focused = document.activeElement as HTMLElement | null;
    if (focused && focused !== document.body && focused.dataset.reorderId !== focusRef.current) {
      focusRef.current = null;
      return;
    }
    const top = index * rowHeight;
    if (top < body.scrollTop) {
      body.scrollTop = top;
    } else if (body.clientHeight && top + rowHeight > body.scrollTop + body.clientHeight) {
      body.scrollTop = top + rowHeight - body.clientHeight;
    }
    const handle = Array.from(body.querySelectorAll<HTMLElement>('[data-reorder-id]')).find(
      (node) => node.dataset.reorderId === focusRef.current
    );
    if (handle) {
      focusRef.current = null;
      handle.focus({ preventScroll: true });
    }
  });

  return { state, startReorder, stepReorder };
}
