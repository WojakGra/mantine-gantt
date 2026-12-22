import type { Dayjs } from 'dayjs';
import React from 'react';
import { getThemeColor, Tooltip, useMantineTheme, type GetStylesApi } from '@mantine/core';
import { DragControl } from './DragControl';
import type {
  GanttProps,
  GanttDragType,
  GanttDurationUnit,
  GanttFactory,
  GanttLabels,
  GanttLinkEnd,
  GanttTask,
} from './types';
import {
  dateToPixel,
  dragEdges,
  durationToPixels,
  formatTaskDate as formatDate,
  getTaskEndDate,
  shiftTask,
  snapDelta,
  type IsNonWorkingDay,
} from './utils';

interface TaskBarProps extends Pick<GanttProps, 'renderTaskBar' | 'renderTaskTooltip'> {
  task: GanttTask;
  movable: boolean;
  resizable: boolean;
  linkable: boolean;
  progressStep: number;
  changeProgress?: (id: string, value: number, source: 'pointer' | 'keyboard') => void;
  startDate: Dayjs;
  columnWidth: number;
  getStyles: GetStylesApi<GanttFactory>;
  isDragging?: boolean;
  /** True while a link is being created anywhere in the chart: every bar shows its ends. */
  isLinking?: boolean;
  /** End of this bar the link under the cursor would be tied to, null when it isn't the target. */
  linkTargetEnd?: GanttLinkEnd | null;
  isSelected?: boolean;
  /** Calendar days the bar covers (`GanttTreeRow.span`); differs from `duration` with `workingDays`. */
  span: number;
  /** Working-day calendar; set only when the chart counts durations in working days. */
  isNonWorkingDay?: IsNonWorkingDay;
  /** What one column stands for. */
  unit: GanttDurationUnit;
  /** Length of one step of an edit, in units. */
  snap: number;
  /** Deadline and slack in words, for the default tooltip. */
  notes: string;
  isOverdue?: boolean;
  /** True when this task is on the critical path. */
  isCritical?: boolean;
  /** True when this task has children and renders as a non-interactive summary bar. */
  isSummary?: boolean;
  /** True when the chart is `readOnly` or the task is `locked`: the bar takes no edits. */
  isLocked?: boolean;
  /** Show a Mantine Tooltip with the task's schedule on hover. */
  showTooltip?: boolean;
  /** Show the snapped schedule readout while this bar is dragged. */
  showDragLabel?: boolean;
  /** Active drag type when THIS bar is the one being dragged, else null. */
  dragType?: GanttDragType | null;
  /** Continuous, scroll-adjusted px delta for the active drag of THIS bar. */
  dragDeltaX?: number;
  startDrag: (
    type: GanttDragType,
    taskId: string,
    event: React.PointerEvent,
    linkFrom?: GanttLinkEnd
  ) => void;
  startLink: (taskId: string, from: GanttLinkEnd) => void;
  completeLink: (taskId: string, end: GanttLinkEnd) => void;
  didDrag: () => boolean;
  nudge: (taskId: string, action: 'move' | 'resize', direction: 1 | -1) => void;
  onTaskClick?: (task: GanttTask) => void;
  locale: string;
  labels: GanttLabels;
  /** Built by Gantt from the current task: this bar's memo ignores fields it does not draw. */
  ariaLabel: string;
}

function TaskBarComponent({
  task,
  movable,
  resizable,
  linkable,
  progressStep,
  changeProgress,
  startDate,
  columnWidth,
  getStyles,
  span,
  isNonWorkingDay,
  unit,
  snap,
  isDragging,
  isLinking,
  linkTargetEnd,
  notes,
  isOverdue,
  isCritical,
  isSummary,
  isLocked,
  isSelected,
  showTooltip,
  showDragLabel = true,
  dragType,
  dragDeltaX = 0,
  startDrag,
  startLink,
  completeLink,
  didDrag,
  nudge,
  onTaskClick,
  locale,
  labels,
  ariaLabel,
  renderTaskBar,
  renderTaskTooltip,
}: TaskBarProps) {
  const theme = useMantineTheme();
  const formatTaskDate = (date: string | Dayjs) => formatDate(date, locale, unit);
  const formatDuration = (count: number) =>
    (unit === 'hour' && labels.hours ? labels.hours : labels.days)(count);

  const isMilestone = task.type === 'milestone';
  // Summary and locked bars take no edits: no drag, handles, connector or keyboard nudge.
  const [preview, setPreview] = React.useState<number | null>(null);
  const progress = preview ?? task.progress;
  // Milestones are zero-length markers rendered as a fixed-size diamond.
  // By the hour they are moments, so the column-wide box is centered on the time.
  const baseLeft =
    dateToPixel(task.startDate, startDate, columnWidth, unit) -
    (isMilestone && unit === 'hour' ? columnWidth / 2 : 0);
  // A summary of nothing but such a milestone still has to be seen.
  const baseWidth = isMilestone
    ? columnWidth
    : durationToPixels(isSummary ? Math.max(1, span) : span, columnWidth);

  const barColor = task.color
    ? getThemeColor(task.color, theme)
    : 'var(--mantine-primary-color-filled)';

  // Live drag geometry. Delta is continuous px (snapped to whole days only on release), so
  // the bar tracks the pointer smoothly. Milestones only ever move.
  const edges = dragEdges(
    { left: baseLeft, right: baseLeft + baseWidth },
    isMilestone && dragType !== 'move' ? null : dragType,
    dragDeltaX,
    columnWidth * snap
  );
  const visualLeft = edges.left;
  const visualWidth = edges.right - edges.left;

  // Live schedule readout while dragging, snapped the same way `commit` will snap.
  let dragLabel: string | null = null;
  if (showDragLabel && dragType && dragType !== 'link' && dragDeltaX !== 0) {
    const days = snapDelta(dragDeltaX, columnWidth, snap);
    const next = shiftTask(task, dragType, days, isNonWorkingDay, unit, snap);
    const end = formatTaskDate(
      getTaskEndDate(next.startDate, next.duration, isNonWorkingDay, unit)
    );
    if (dragType === 'move') {
      dragLabel = isMilestone
        ? formatTaskDate(next.startDate)
        : `${formatTaskDate(next.startDate)} → ${end}`;
    } else if (dragType === 'resize-end') {
      dragLabel = `${end} (${formatDuration(next.duration)})`;
    } else {
      dragLabel = `${formatTaskDate(next.startDate)} (${formatDuration(next.duration)})`;
    }
  }

  const context = {
    task: preview === null ? task : { ...task, progress },
    span,
    isMilestone,
    isSummary: !!isSummary,
    isCritical: !!isCritical,
    isOverdue: !!isOverdue,
    isSelected: !!isSelected,
    isDragging: !!isDragging,
  };
  const tooltipLabel = renderTaskTooltip
    ? renderTaskTooltip(context)
    : isMilestone
      ? `${task.label} - ${formatTaskDate(task.startDate)}${notes && `, ${notes}`}`
      : `${task.label} - ${formatTaskDate(task.startDate)} → ${formatTaskDate(
          getTaskEndDate(task.startDate, task.duration, isNonWorkingDay, unit)
        )}${task.progress > 0 ? ` (${task.progress}%)` : ''}${notes && `, ${notes}`}`;

  const bar = (
    <div
      {...getStyles('taskBar', {
        style: { left: visualLeft, width: visualWidth, ['--task-bar-color' as string]: barColor },
      })}
      role="button"
      tabIndex={0}
      data-task-id={task.id}
      data-dragging={isDragging || undefined}
      data-linking={isLinking || undefined}
      data-link-target={linkTargetEnd || undefined}
      data-critical={isCritical || undefined}
      data-overdue={isOverdue || undefined}
      data-summary={isSummary || undefined}
      data-locked={isLocked || undefined}
      data-milestone={isMilestone || undefined}
      data-selected={isSelected || undefined}
      aria-label={ariaLabel}
      data-movable={movable || undefined}
      onPointerDown={!movable ? undefined : (e) => startDrag('move', task.id, e)}
      onClick={() => {
        if (didDrag()) {
          return;
        }
        onTaskClick?.(task);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (isLinking) {
            completeLink(task.id, e.shiftKey ? 'end' : 'start');
          } else {
            onTaskClick?.(task);
          }
        } else if (
          e.key.toLowerCase() === 'l' &&
          linkable &&
          !(e.ctrlKey || e.metaKey || e.altKey)
        ) {
          e.preventDefault();
          startLink(task.id, e.shiftKey ? 'start' : 'end');
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          const resize = e.shiftKey && !isMilestone;
          if (resize ? !resizable : !movable) {
            return;
          }
          e.preventDefault();
          nudge(task.id, resize ? 'resize' : 'move', e.key === 'ArrowLeft' ? -1 : 1);
        }
      }}
    >
      {/* Bracket end caps for summary bars */}
      {isSummary && (
        <>
          <div {...getStyles('summaryBar')} data-side="start" aria-hidden="true" />
          <div {...getStyles('summaryBar')} data-side="end" aria-hidden="true" />
        </>
      )}

      {/* Milestone diamond */}
      {isMilestone && <div {...getStyles('milestone')} aria-hidden="true" />}

      {/* Left resize handle */}
      {resizable && (
        <div
          {...getStyles('resizeHandleLeft')}
          aria-hidden="true"
          onPointerDown={(e) => startDrag('resize-start', task.id, e)}
        />
      )}

      {/* Progress indicator */}
      {!isMilestone && (
        <div {...getStyles('taskBarProgress', { style: { width: `${progress}%` } })} />
      )}

      {/* Label */}
      {!isMilestone &&
        (renderTaskBar && !isSummary ? (
          <div {...getStyles('taskBarLabel')}>{renderTaskBar(context)}</div>
        ) : (
          <span {...getStyles('taskBarLabel')}>{task.label}</span>
        ))}

      {/* Right resize handle */}
      {resizable && (
        <div
          {...getStyles('resizeHandle')}
          aria-hidden="true"
          onPointerDown={(e) => startDrag('resize-end', task.id, e)}
        />
      )}

      {dragLabel && (
        <div {...getStyles('dragLabel')} aria-hidden="true">
          {dragLabel}
        </div>
      )}

      {/* Link connectors. Bars that can't start a link still show them as drop points. */}
      {(linkable || isLinking) &&
        (['end', 'start'] as const).map((end) => (
          <div
            key={end}
            {...getStyles('linkConnector')}
            data-link-end={end}
            data-active={linkTargetEnd === end || undefined}
            aria-hidden="true"
            onPointerDown={linkable ? (e) => startDrag('link', task.id, e, end) : undefined}
          />
        ))}
    </div>
  );

  const tooltip =
    (!renderTaskTooltip && (!showTooltip || isSummary)) || tooltipLabel == null ? (
      bar
    ) : (
      <Tooltip
        label={tooltipLabel}
        withinPortal
        // While linking, the tooltip would cover the drop points of the row above.
        disabled={isDragging || isLinking || preview !== null}
      >
        {bar}
      </Tooltip>
    );
  return (
    <>
      {tooltip}
      {changeProgress && (
        <DragControl
          {...getStyles('progressHandle', {
            style: { left: visualLeft + (visualWidth * progress) / 100 },
          })}
          role="slider"
          aria-label={labels.progressSlider?.(task.label)}
          aria-valuetext={`${progress}%`}
          min={0}
          max={100}
          value={progress}
          step={progressStep}
          pixelsPerUnit={Math.max(1, visualWidth) / 100}
          onPreview={setPreview}
          onChange={(value, source) => changeProgress(task.id, value, source)}
        >
          {preview !== null && <span {...getStyles('dragLabel')}>{preview}%</span>}
        </DragControl>
      )}
    </>
  );
}

// Custom comparison to prevent re-renders when task data hasn't changed. Every callback is
// compared too - they are part of the props contract, and skipping them would let a bar
// keep calling a stale closure (e.g. an old onTaskClick) after its parent re-rendered.
// `getStyles` only changes with the Styles API props (see Gantt.tsx).
function arePropsEqual(prevProps: TaskBarProps, nextProps: TaskBarProps): boolean {
  return (
    prevProps.movable === nextProps.movable &&
    prevProps.resizable === nextProps.resizable &&
    prevProps.linkable === nextProps.linkable &&
    prevProps.changeProgress === nextProps.changeProgress &&
    prevProps.progressStep === nextProps.progressStep &&
    prevProps.renderTaskBar === nextProps.renderTaskBar &&
    prevProps.renderTaskTooltip === nextProps.renderTaskTooltip &&
    (!(nextProps.renderTaskBar || nextProps.renderTaskTooltip) ||
      prevProps.task === nextProps.task) &&
    prevProps.task.id === nextProps.task.id &&
    prevProps.task.startDate === nextProps.task.startDate &&
    prevProps.task.duration === nextProps.task.duration &&
    prevProps.task.progress === nextProps.task.progress &&
    prevProps.task.label === nextProps.task.label &&
    prevProps.task.color === nextProps.task.color &&
    prevProps.task.type === nextProps.task.type &&
    prevProps.columnWidth === nextProps.columnWidth &&
    prevProps.span === nextProps.span &&
    prevProps.isNonWorkingDay === nextProps.isNonWorkingDay &&
    prevProps.unit === nextProps.unit &&
    prevProps.snap === nextProps.snap &&
    prevProps.isDragging === nextProps.isDragging &&
    prevProps.isLinking === nextProps.isLinking &&
    prevProps.linkTargetEnd === nextProps.linkTargetEnd &&
    prevProps.notes === nextProps.notes &&
    prevProps.isOverdue === nextProps.isOverdue &&
    prevProps.isCritical === nextProps.isCritical &&
    prevProps.isSelected === nextProps.isSelected &&
    prevProps.isSummary === nextProps.isSummary &&
    prevProps.isLocked === nextProps.isLocked &&
    prevProps.showTooltip === nextProps.showTooltip &&
    prevProps.showDragLabel === nextProps.showDragLabel &&
    prevProps.dragType === nextProps.dragType &&
    prevProps.dragDeltaX === nextProps.dragDeltaX &&
    prevProps.startDrag === nextProps.startDrag &&
    prevProps.startLink === nextProps.startLink &&
    prevProps.completeLink === nextProps.completeLink &&
    prevProps.didDrag === nextProps.didDrag &&
    prevProps.nudge === nextProps.nudge &&
    prevProps.onTaskClick === nextProps.onTaskClick &&
    prevProps.locale === nextProps.locale &&
    prevProps.labels === nextProps.labels &&
    prevProps.ariaLabel === nextProps.ariaLabel &&
    prevProps.getStyles === nextProps.getStyles &&
    prevProps.startDate.isSame(nextProps.startDate)
  );
}

export const TaskBar = React.memo(TaskBarComponent, arePropsEqual);

TaskBar.displayName = 'TaskBar';
