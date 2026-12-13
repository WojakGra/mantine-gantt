import type { Dayjs } from 'dayjs';
import React from 'react';
import { getThemeColor, Tooltip, useMantineTheme, type GetStylesApi } from '@mantine/core';
import { DragControl } from './DragControl';
import type { GanttProps, GanttDragType, GanttFactory, GanttLabels, GanttTask } from './types';
import {
  dateToPixel,
  dragEdges,
  durationToPixels,
  formatTaskDate as formatDate,
  getTaskEndDate,
  shiftTask,
  snapToGrid,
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
  /** True when this bar is the current link drop target (highlight it). */
  isLinkTarget?: boolean;
  isSelected?: boolean;
  /** Calendar days the bar covers (`GanttTreeRow.span`); differs from `duration` with `workingDays`. */
  span: number;
  /** Working-day calendar; set only when the chart counts durations in working days. */
  isNonWorkingDay?: IsNonWorkingDay;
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
  startDrag: (type: GanttDragType, taskId: string, event: React.PointerEvent) => void;
  didDrag: () => boolean;
  nudge: (taskId: string, action: 'move' | 'resize', days: number) => void;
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
  isDragging,
  isLinkTarget,
  isCritical,
  isSummary,
  isLocked,
  isSelected,
  showTooltip,
  showDragLabel = true,
  dragType,
  dragDeltaX = 0,
  startDrag,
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
  const formatTaskDate = (date: string | Dayjs) => formatDate(date, locale);

  const isMilestone = task.type === 'milestone';
  // Summary and locked bars take no edits: no drag, handles, connector or keyboard nudge.
  const [preview, setPreview] = React.useState<number | null>(null);
  const progress = preview ?? task.progress;
  // Milestones are zero-length markers rendered as a fixed-size diamond.
  const baseLeft = dateToPixel(task.startDate, startDate, columnWidth);
  const baseWidth = isMilestone ? columnWidth : durationToPixels(span, columnWidth);

  const barColor = task.color
    ? getThemeColor(task.color, theme)
    : 'var(--mantine-primary-color-filled)';

  // Live drag geometry. Delta is continuous px (snapped to whole days only on release), so
  // the bar tracks the pointer smoothly. Milestones only ever move.
  const edges = dragEdges(
    { left: baseLeft, right: baseLeft + baseWidth },
    isMilestone && dragType !== 'move' ? null : dragType,
    dragDeltaX,
    columnWidth
  );
  const visualLeft = edges.left;
  const visualWidth = edges.right - edges.left;

  // Live schedule readout while dragging, snapped the same way `commit` will snap.
  let dragLabel: string | null = null;
  if (showDragLabel && dragType && dragType !== 'link' && dragDeltaX !== 0) {
    const days = Math.round(snapToGrid(dragDeltaX, columnWidth) / columnWidth);
    const next = shiftTask(task, dragType, days, isNonWorkingDay);
    const end = formatTaskDate(getTaskEndDate(next.startDate, next.duration, isNonWorkingDay));
    if (dragType === 'move') {
      dragLabel = isMilestone
        ? formatTaskDate(next.startDate)
        : `${formatTaskDate(next.startDate)} → ${end}`;
    } else if (dragType === 'resize-end') {
      dragLabel = `${end} (${labels.days(next.duration)})`;
    } else {
      dragLabel = `${formatTaskDate(next.startDate)} (${labels.days(next.duration)})`;
    }
  }

  const context = {
    task: preview === null ? task : { ...task, progress },
    span,
    isMilestone,
    isSummary: !!isSummary,
    isCritical: !!isCritical,
    isSelected: !!isSelected,
    isDragging: !!isDragging,
  };
  const tooltipLabel = renderTaskTooltip
    ? renderTaskTooltip(context)
    : isMilestone
      ? `${task.label} - ${formatTaskDate(task.startDate)}`
      : `${task.label} - ${formatTaskDate(task.startDate)} → ${formatTaskDate(
          getTaskEndDate(task.startDate, task.duration, isNonWorkingDay)
        )}${task.progress > 0 ? ` (${task.progress}%)` : ''}`;

  const bar = (
    <div
      {...getStyles('taskBar', {
        style: { left: visualLeft, width: visualWidth, ['--task-bar-color' as string]: barColor },
      })}
      role="button"
      tabIndex={0}
      data-task-id={task.id}
      data-dragging={isDragging || undefined}
      data-link-target={isLinkTarget || undefined}
      data-critical={isCritical || undefined}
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
          onTaskClick?.(task);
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

      {/* Link connector (right side) */}
      {linkable && (
        <div
          {...getStyles('linkConnector')}
          aria-hidden="true"
          onPointerDown={(e) => startDrag('link', task.id, e)}
        />
      )}
    </div>
  );

  const tooltip =
    (!renderTaskTooltip && (!showTooltip || isSummary)) || tooltipLabel == null ? (
      bar
    ) : (
      <Tooltip label={tooltipLabel} withinPortal disabled={isDragging || preview !== null}>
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
    prevProps.isDragging === nextProps.isDragging &&
    prevProps.isLinkTarget === nextProps.isLinkTarget &&
    prevProps.isCritical === nextProps.isCritical &&
    prevProps.isSelected === nextProps.isSelected &&
    prevProps.isSummary === nextProps.isSummary &&
    prevProps.isLocked === nextProps.isLocked &&
    prevProps.showTooltip === nextProps.showTooltip &&
    prevProps.showDragLabel === nextProps.showDragLabel &&
    prevProps.dragType === nextProps.dragType &&
    prevProps.dragDeltaX === nextProps.dragDeltaX &&
    prevProps.startDrag === nextProps.startDrag &&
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
