import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  GanttChange,
  GanttDependencyType,
  GanttDragType,
  GanttDurationUnit,
  GanttLabels,
  GanttLinkEnd,
  GanttProps,
  GanttTask,
} from './types';
import {
  applyAutoSchedule,
  normalizeDependency,
  shiftTask,
  snapDelta,
  wouldCreateCycle,
  type IsNonWorkingDay,
} from './utils';

// Auto-scroll tuning (mirrors @mantine/schedule's use-auto-scroll-on-drag).
const EDGE_THRESHOLD = 50;
const MAX_SCROLL_SPEED = 12;
// Pointer must travel this far before a drag begins, so a plain click still fires onTaskClick.
const DRAG_ACTIVATION_DISTANCE = 5;
// Touch/pen: a swipe over a bar pans the timeline natively; holding still this long arms the
// drag instead. Moving further than the tolerance before that means "pan", so we bail out.
const LONG_PRESS_MS = 300;
const LONG_PRESS_TOLERANCE = 10;

/**
 * Task bar under a client point, via the DOM (`data-task-id`), and the end of it a link dropped
 * there is tied to: the start, unless the point is on the connector at the bar's finish.
 */
function linkTargetAt(clientX: number, clientY: number) {
  const el = document.elementFromPoint(clientX, clientY);
  const taskId = el?.closest<HTMLElement>('[data-task-id]')?.dataset.taskId;
  const end: GanttLinkEnd = el?.closest('[data-link-end="end"]') ? 'end' : 'start';
  return taskId === undefined ? null : { taskId, end };
}

/** Signed auto-scroll speed for a pointer this far from the start and end edge of a scroller. */
export function edgeScrollSpeed(fromStart: number, fromEnd: number): number {
  // 0 at the threshold, full speed at the edge - and no faster past it.
  const speed = (distance: number) =>
    Math.ceil(Math.min(1, 1 - distance / EDGE_THRESHOLD) * MAX_SCROLL_SPEED);
  if (fromStart < EDGE_THRESHOLD) {
    return -speed(fromStart);
  }
  return fromEnd < EDGE_THRESHOLD ? speed(fromEnd) : 0;
}

/** Push successors later so their dependencies hold after `taskId` (one or several) was edited or linked. */
export function cascade(
  tasks: GanttTask[],
  taskId: string | string[],
  {
    autoSchedule,
    isNonWorkingDay,
    unit,
  }: Pick<UseGanttDragOptions, 'autoSchedule' | 'isNonWorkingDay' | 'unit'>
) {
  return autoSchedule
    ? applyAutoSchedule(
        tasks,
        taskId,
        isNonWorkingDay,
        autoSchedule === true ? 'all' : autoSchedule,
        unit
      )
    : tasks;
}

/** Live drag state, shared with TaskBar (bar geometry) and DependencyLinks (arrows + link line). */
export interface GanttDragState {
  type: GanttDragType;
  taskId: string;
  /** Scroll-adjusted continuous px delta since drag start (not snapped until release). */
  deltaX: number;
  /** For a `link` drag: cursor position in timelineContent coordinates. */
  linkCursor: { x: number; y: number } | null;
  /** For a `link` drag: the end of the source bar it leaves from. */
  linkFrom: GanttLinkEnd;
  /** For a `link` drag: the task end currently under the cursor (never the source). */
  dropTarget: { taskId: string; end: GanttLinkEnd } | null;
}

export interface UseGanttDragOptions {
  tasks: GanttTask[];
  canLink: (from: GanttTask, to: GanttTask, type: GanttDependencyType) => boolean;
  /** Commit a fully computed task list. The hook never assumes the state is local. */
  commitTasks: (next: GanttTask[], operation: Omit<GanttChange, 'updated' | 'previous'>) => boolean;
  /** Effective column width in px (already adjusted for viewMode). */
  columnWidth: number;
  /** Scroll container - drives scroll-adjusted delta and auto-scroll. */
  bodyRef: React.RefObject<HTMLDivElement | null>;
  /** Positioned content - its rect maps client coords to timeline pixels. */
  contentRef: React.RefObject<HTMLDivElement | null>;
  onTaskUpdate?: (task: GanttTask) => void;
  onLinkCreate?: GanttProps['onLinkCreate'];
  /** Cascade successors after a move/resize/link commit. */
  autoSchedule?: GanttProps['autoSchedule'];
  /** Working-day calendar; set only when the chart counts durations in working days. */
  isNonWorkingDay?: IsNonWorkingDay;
  /** What one column stands for. */
  unit: GanttDurationUnit;
  /** Length of one step of an edit, in units. */
  snap: number;
  /** Push a message to the aria-live region (drag/keyboard commits). */
  announce?: (message: string) => void;
  labels: GanttLabels;
}

interface DragRef {
  type: GanttDragType;
  taskId: string;
  linkFrom: GanttLinkEnd;
  /** Pointer that owns the drag; events from any other pointer (a second finger) are ignored. */
  pointerId: number;
  startClientX: number;
  startClientY: number;
  startScrollLeft: number;
  lastClientX: number;
  lastClientY: number;
  moved: boolean;
  /** Touch/pen pointer: activates by long-press, not by distance. */
  touch: boolean;
}

export interface UseGanttDragReturn {
  state: GanttDragState | null;
  /** Begin a drag from a pointerdown on the bar / a resize handle / the link connector. */
  startDrag: (
    type: GanttDragType,
    taskId: string,
    event: React.PointerEvent,
    linkFrom?: GanttLinkEnd
  ) => void;
  /** Keyboard linking: pick the source end, then complete on another task (Escape cancels). */
  startLink: (taskId: string, from: GanttLinkEnd) => void;
  completeLink: (taskId: string, end: GanttLinkEnd) => void;
  /** True for one frame after a real drag, so the trailing click doesn't fire onTaskClick. */
  didDrag: () => boolean;
  /** Keyboard nudge: move / resize a task by one step (1 or -1) and announce it. */
  nudge: (taskId: string, action: 'move' | 'resize', direction: 1 | -1) => void;
}

/**
 * Owns every drag interaction (move / resize-start / resize-end / link) on plain pointer
 * events - no @dnd-kit. pointerdown → document pointermove → pointerup, snapping to whole
 * days only on release. Auto-scrolls the viewport near its edges and keeps delta correct
 * across that scroll, so the bar follows the cursor. Modeled on @mantine/schedule's
 * use-horizontal-event-resize + use-auto-scroll-on-drag.
 */
export function useGanttDrag(options: UseGanttDragOptions): UseGanttDragReturn {
  const [state, setState] = useState<GanttDragState | null>(null);

  // Latest options, read inside document listeners that outlive a single render.
  const optsRef = useRef(options);
  optsRef.current = options;

  const dragRef = useRef<DragRef | null>(null);
  // Source of a link started from the keyboard, waiting for its target.
  const keyboardLinkRef = useRef<{ taskId: string; from: GanttLinkEnd } | null>(null);
  // Latest endDrag, so the document listeners below can stay referentially stable.
  const endDragRef = useRef<(commitDrag: boolean, stillPressed?: boolean) => void>(() => {});
  const rafRef = useRef<number | null>(null);
  const scrollVec = useRef({ x: 0, y: 0 });
  const didDragRef = useRef(false);
  const longPressRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopAutoScroll = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    scrollVec.current = { x: 0, y: 0 };
  }, []);

  // Rebuild live state from the last pointer position and the current scroll offset.
  const recompute = useCallback(() => {
    const drag = dragRef.current;
    const body = optsRef.current.bodyRef.current;
    const content = optsRef.current.contentRef.current;
    if (!drag || !body) {
      return;
    }

    if (drag.type === 'link') {
      const rect = content?.getBoundingClientRect();
      const x = rect ? drag.lastClientX - rect.left : 0;
      const y = rect ? drag.lastClientY - rect.top : 0;
      // ponytail: elementFromPoint per move is fine; cache row rects on drag start if it ever shows up hot.
      const target = linkTargetAt(drag.lastClientX, drag.lastClientY);
      setState({
        type: 'link',
        taskId: drag.taskId,
        deltaX: 0,
        linkCursor: { x, y },
        linkFrom: drag.linkFrom,
        dropTarget: target && target.taskId !== drag.taskId ? target : null,
      });
      return;
    }

    const deltaX = drag.lastClientX - drag.startClientX + (body.scrollLeft - drag.startScrollLeft);
    setState({
      type: drag.type,
      taskId: drag.taskId,
      deltaX,
      linkCursor: null,
      linkFrom: drag.linkFrom,
      dropTarget: null,
    });
  }, []);

  const autoScrollTick = useCallback(() => {
    const body = optsRef.current.bodyRef.current;
    const v = scrollVec.current;
    if (!body || (v.x === 0 && v.y === 0)) {
      rafRef.current = null;
      return;
    }
    body.scrollLeft += v.x;
    body.scrollTop += v.y;
    recompute();
    rafRef.current = requestAnimationFrame(autoScrollTick);
  }, [recompute]);

  // Update auto-scroll velocity from the pointer's proximity to the viewport edges.
  const updateAutoScroll = useCallback(
    (clientX: number, clientY: number, allowVertical: boolean) => {
      const body = optsRef.current.bodyRef.current;
      if (!body) {
        return;
      }
      const rect = body.getBoundingClientRect();
      const vx = edgeScrollSpeed(clientX - rect.left, rect.right - clientX);
      const vy = allowVertical ? edgeScrollSpeed(clientY - rect.top, rect.bottom - clientY) : 0;

      scrollVec.current = { x: vx, y: vy };
      if ((vx !== 0 || vy !== 0) && rafRef.current === null) {
        rafRef.current = requestAnimationFrame(autoScrollTick);
      }
    },
    [autoScrollTick]
  );

  const handlePointerMove = useCallback(
    (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) {
        return;
      }
      // Enforce the activation threshold so a click without real movement is not a drag.
      if (!drag.moved) {
        if (drag.touch) {
          // Not armed yet: real movement is a pan, not a drag.
          if (
            Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY) >
            LONG_PRESS_TOLERANCE
          ) {
            endDragRef.current(false);
          }
          return;
        }
        // Only horizontal travel moves/resizes a bar, but a link may go straight down.
        const dx = e.clientX - drag.startClientX;
        const travel =
          drag.type === 'link' ? Math.hypot(dx, e.clientY - drag.startClientY) : Math.abs(dx);
        if (travel < DRAG_ACTIVATION_DISTANCE) {
          return;
        }
        drag.moved = true;
        didDragRef.current = true;
        document.body.style.userSelect = 'none';
        document.body.style.cursor = drag.type === 'link' ? 'crosshair' : 'grabbing';
      }
      e.preventDefault();
      drag.lastClientX = e.clientX;
      drag.lastClientY = e.clientY;
      updateAutoScroll(e.clientX, e.clientY, drag.type === 'link');
      recompute();
    },
    [recompute, updateAutoScroll]
  );

  const createLink = useCallback(
    (
      source: { taskId: string; from: GanttLinkEnd },
      target: { taskId: string; end: GanttLinkEnd },
      via: GanttChange['source']
    ) => {
      const options = optsRef.current;
      const { tasks, commitTasks, onLinkCreate, announce, labels } = options;
      const from = tasks.find((t) => t.id === source.taskId);
      const to = tasks.find((t) => t.id === target.taskId);
      if (!from || !to) {
        return;
      }
      if (wouldCreateCycle(tasks, from.id, to.id)) {
        announce?.(labels.linkCycle);
        return;
      }
      const type: GanttDependencyType = `${source.from === 'start' ? 'S' : 'F'}${target.end === 'start' ? 'S' : 'F'}`;
      const deps = to.dependencies ?? [];
      // Already linked this way: nothing changes, so nothing is emitted.
      const exists = deps.some((dep) => {
        const normalized = normalizeDependency(dep);
        return normalized.taskId === from.id && normalized.type === type;
      });
      if (exists || !options.canLink(from, to, type)) {
        announce?.(labels.linkRefused ?? '');
        return;
      }
      const dependency = type === 'FS' ? from.id : { taskId: from.id, type };
      const next = tasks.map((task) =>
        task === to ? { ...task, dependencies: [...deps, dependency] } : task
      );
      const accepted = commitTasks(cascade(next, to.id, options), {
        type: 'link-create',
        source: via,
        taskId: to.id,
      });
      if (accepted) {
        onLinkCreate?.(from.id, to.id, type);
        announce?.(labels.linkCreated?.(from.label, to.label, type) ?? '');
      } else {
        announce?.(labels.linkRefused ?? '');
      }
    },
    []
  );

  // Callbacks fire here, never inside a state updater - React StrictMode invokes updaters
  // twice, which would double-fire onTaskUpdate/onLinkCreate for a single drag.
  const commit = useCallback(
    (drag: DragRef) => {
      const {
        tasks,
        commitTasks,
        columnWidth,
        onTaskUpdate,
        isNonWorkingDay,
        unit,
        snap,
        announce,
        labels,
        bodyRef,
      } = optsRef.current;

      if (drag.type === 'link') {
        const target = linkTargetAt(drag.lastClientX, drag.lastClientY);
        if (target && target.taskId !== drag.taskId) {
          createLink({ taskId: drag.taskId, from: drag.linkFrom }, target, 'pointer');
        }
        return;
      }

      const body = bodyRef.current;
      const deltaX =
        drag.lastClientX - drag.startClientX + (body ? body.scrollLeft - drag.startScrollLeft : 0);
      const days = snapDelta(deltaX, columnWidth, snap);
      if (days === 0) {
        return;
      }

      const dragged = tasks.find((t) => t.id === drag.taskId);
      // Milestones have no length: resize is a no-op (TaskBar hides the handles too).
      if (!dragged || (dragged.type === 'milestone' && drag.type !== 'move')) {
        return;
      }

      const dragType = drag.type;
      const shifted = shiftTask(dragged, dragType, days, isNonWorkingDay, unit, snap);
      // Clamped to the same schedule (a one-day task can't shrink): nothing to emit or cascade.
      if (shifted.startDate === dragged.startDate && shifted.duration === dragged.duration) {
        return;
      }
      const next = cascade(
        tasks.map((task) => (task === dragged ? { ...task, ...shifted } : task)),
        drag.taskId,
        optsRef.current
      );

      const changed = commitTasks(next, {
        type: dragType === 'move' ? 'move' : 'resize',
        source: 'pointer',
        taskId: drag.taskId,
      });

      const updated = next.find((t) => t.id === drag.taskId);
      if (changed && updated) {
        onTaskUpdate?.(updated);
        announce?.(labels.taskUpdated(updated, unit));
      }
    },
    [createLink]
  );

  const handlePointerUp = useCallback((e: PointerEvent) => {
    if (e.pointerId === dragRef.current?.pointerId) {
      endDragRef.current(true);
    }
  }, []);
  // The OS/browser took the gesture over (touch scrolling, alerts): the user never released
  // the bar there, so nothing is committed.
  const handlePointerCancel = useCallback((e: PointerEvent) => {
    if (e.pointerId === dragRef.current?.pointerId) {
      endDragRef.current(false);
    }
  }, []);
  // Escape cancels the drag: the bar snaps back and nothing is committed.
  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      if (keyboardLinkRef.current) {
        optsRef.current.announce?.(optsRef.current.labels.linkCancelled ?? '');
      }
      endDragRef.current(false, true);
    }
  }, []);

  const detach = useCallback(() => {
    if (longPressRef.current !== null) {
      clearTimeout(longPressRef.current);
      longPressRef.current = null;
    }
    document.removeEventListener('pointermove', handlePointerMove);
    document.removeEventListener('pointerup', handlePointerUp);
    document.removeEventListener('pointercancel', handlePointerCancel);
    document.removeEventListener('keydown', handleKeyDown);
    stopAutoScroll();
    document.body.style.userSelect = '';
    document.body.style.cursor = '';
  }, [handlePointerMove, handlePointerUp, handlePointerCancel, handleKeyDown, stopAutoScroll]);

  const endDrag = useCallback(
    (commitDrag: boolean, stillPressed = false) => {
      const drag = dragRef.current;
      detach();
      // Release the drag before `commit`: a consumer callback that throws there must not leave
      // it owned, or no later drag could start.
      dragRef.current = null;
      keyboardLinkRef.current = null;
      setState(null);

      if (drag && drag.moved) {
        if (!stillPressed) {
          // Swallow the click that follows a real drag (see didDrag).
          requestAnimationFrame(() => {
            didDragRef.current = false;
          });
          if (commitDrag) {
            commit(drag);
          }
        } else {
          // Cancelled by Escape: the pointer is still down, so swallow the click that
          // follows the eventual pointerup instead.
          const reset = () => {
            document.removeEventListener('pointerup', reset);
            document.removeEventListener('pointercancel', reset);
            requestAnimationFrame(() => {
              didDragRef.current = false;
            });
          };
          document.addEventListener('pointerup', reset);
          document.addEventListener('pointercancel', reset);
        }
      } else {
        didDragRef.current = false;
      }
    },
    [commit, detach]
  );
  endDragRef.current = endDrag;

  const startDrag = useCallback(
    (
      type: GanttDragType,
      taskId: string,
      event: React.PointerEvent,
      linkFrom: GanttLinkEnd = 'end'
    ) => {
      // Only the primary button drags; middle/right bubble up (browser autoscroll, context menu).
      if (event.button) {
        return;
      }
      event.stopPropagation();
      // A second finger landing on a bar must not replace the drag already in progress.
      if (dragRef.current) {
        return;
      }
      // The pointer takes over from a link started with the keyboard.
      if (keyboardLinkRef.current) {
        endDragRef.current(false);
      }
      const body = optsRef.current.bodyRef.current;
      dragRef.current = {
        type,
        taskId,
        linkFrom,
        pointerId: event.pointerId,
        startClientX: event.clientX,
        startClientY: event.clientY,
        startScrollLeft: body ? body.scrollLeft : 0,
        lastClientX: event.clientX,
        lastClientY: event.clientY,
        moved: false,
        touch: event.pointerType === 'touch' || event.pointerType === 'pen',
      };
      if (dragRef.current.touch) {
        longPressRef.current = setTimeout(() => {
          longPressRef.current = null;
          const drag = dragRef.current;
          if (!drag) {
            return;
          }
          drag.moved = true;
          didDragRef.current = true;
          document.body.style.userSelect = 'none';
          navigator.vibrate?.(10);
          // Publish the (zero-delta) drag state so the bar shows it is armed.
          recompute();
        }, LONG_PRESS_MS);
      }
      document.addEventListener('pointermove', handlePointerMove);
      document.addEventListener('pointerup', handlePointerUp);
      document.addEventListener('pointercancel', handlePointerCancel);
      document.addEventListener('keydown', handleKeyDown);
    },
    [handlePointerMove, handlePointerUp, handlePointerCancel, handleKeyDown, recompute]
  );

  // An armed touch drag must stop the browser from panning. The listener has to exist before
  // the gesture starts: iOS Safari ignores preventDefault from one added after touchstart.
  // The browser's long-press menu would cancel the drag too.
  useEffect(() => {
    const content = optsRef.current.contentRef.current;
    if (!content) {
      return undefined;
    }
    const keepGesture = (e: Event) => {
      if (dragRef.current?.moved) {
        e.preventDefault();
      }
    };
    // Selected text under the bar would be dragged instead of it, and the browser then reports no
    // release. In Safari a press on a bar starts a selection, so the next press would hit it.
    const keepSelection = (e: Event) => {
      if (dragRef.current) {
        e.preventDefault();
      }
    };
    content.addEventListener('touchmove', keepGesture, { passive: false });
    content.addEventListener('contextmenu', keepGesture);
    document.addEventListener('selectstart', keepSelection);
    document.addEventListener('dragstart', keepSelection);
    return () => {
      content.removeEventListener('touchmove', keepGesture);
      content.removeEventListener('contextmenu', keepGesture);
      document.removeEventListener('selectstart', keepSelection);
      document.removeEventListener('dragstart', keepSelection);
    };
  }, []);

  const didDrag = useCallback(() => didDragRef.current, []);

  // Unmount mid-drag (view switch etc.): drop document listeners and stop auto-scroll,
  // otherwise they leak and keep firing setState on a dead component.
  useEffect(
    () => () => {
      if (dragRef.current || keyboardLinkRef.current) {
        dragRef.current = null;
        keyboardLinkRef.current = null;
        detach();
      }
    },
    [detach]
  );

  const startLink = useCallback(
    (taskId: string, from: GanttLinkEnd) => {
      const { tasks, announce, labels } = optsRef.current;
      const task = tasks.find((t) => t.id === taskId);
      if (!task || dragRef.current) {
        return;
      }
      keyboardLinkRef.current = { taskId, from };
      setState({
        type: 'link',
        taskId,
        deltaX: 0,
        linkCursor: null,
        linkFrom: from,
        dropTarget: null,
      });
      document.addEventListener('keydown', handleKeyDown);
      announce?.(labels.linkStarted?.(task.label, from) ?? '');
    },
    [handleKeyDown]
  );

  const completeLink = useCallback(
    (taskId: string, end: GanttLinkEnd) => {
      const source = keyboardLinkRef.current;
      if (!source) {
        return;
      }
      endDragRef.current(false);
      if (source.taskId === taskId) {
        optsRef.current.announce?.(optsRef.current.labels.linkCancelled ?? '');
        return;
      }
      createLink(source, { taskId, end }, 'keyboard');
    },
    [createLink]
  );

  const nudge = useCallback((taskId: string, action: 'move' | 'resize', direction: 1 | -1) => {
    const { tasks, commitTasks, onTaskUpdate, isNonWorkingDay, unit, snap, announce, labels } =
      optsRef.current;
    const days = direction * snap;
    const dragged = tasks.find((t) => t.id === taskId);
    // Milestones have no length: resize is a no-op (TaskBar ignores Shift+Arrow too).
    if (!dragged || (action === 'resize' && dragged.type === 'milestone')) {
      return;
    }
    // Keyboard resize changes the duration itself: a one-calendar-day step from a Friday
    // would land on Saturday and add no working day.
    const shifted =
      action === 'move'
        ? shiftTask(dragged, 'move', days, isNonWorkingDay, unit, snap)
        : {
            startDate: dragged.startDate,
            duration: Math.max(Math.min(snap, dragged.duration || snap), dragged.duration + days),
          };
    // Clamped to the same schedule (a one-day task can't shrink): nothing to emit.
    if (shifted.startDate === dragged.startDate && shifted.duration === dragged.duration) {
      return;
    }
    const next = cascade(
      tasks.map((task) => (task === dragged ? { ...task, ...shifted } : task)),
      taskId,
      optsRef.current
    );
    const changed = commitTasks(next, { type: action, source: 'keyboard', taskId });

    const updated = next.find((t) => t.id === taskId);
    if (changed && updated) {
      onTaskUpdate?.(updated);
      announce?.(labels.taskUpdated(updated, unit));
    }
  }, []);

  return { state, startDrag, startLink, completeLink, didDrag, nudge };
}
