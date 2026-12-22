import dayjs from 'dayjs';
import React from 'react';
import type { GetStylesApi } from '@mantine/core';
import { DragControl } from './DragControl';
import { defaultLabels } from './labels';
import type {
  GanttColumn,
  GanttDurationUnit,
  GanttFactory,
  GanttLabels,
  GanttTreeRow,
} from './types';
import type { RowReorderState } from './use-row-reorder';
import { formatTaskDate, getEffectiveTask, isOverdue } from './utils';

const getDefaultColumns = (labels: GanttLabels, unit: GanttDurationUnit): GanttColumn[] => [
  { header: labels.taskName, render: (t) => t.label },
  {
    header: labels.start,
    render: (t, locale) => formatTaskDate(t.startDate, locale, unit),
    width: unit === 'hour' ? 120 : 90,
  },
  {
    header: labels.end,
    // `span` is the calendar length of the bar, so this holds with `workingDays` too. A day is
    // named by itself, an hour by the time it is over.
    render: (t, locale, row) =>
      formatTaskDate(
        dayjs(t.startDate).add(unit === 'hour' ? row.span : Math.max(0, row.span - 1), unit),
        locale,
        unit
      ),
    width: unit === 'hour' ? 120 : 90,
  },
  {
    header: labels.duration,
    render: (t) => (unit === 'hour' && labels.hours ? labels.hours : labels.days)(t.duration),
    width: 80,
  },
];

/** English default sets - what `Gantt` sizes the panel from (labels don't change widths). */
export const defaultColumns = {
  day: getDefaultColumns(defaultLabels, 'day'),
  hour: getDefaultColumns(defaultLabels, 'hour'),
};

interface TaskListProps {
  unit: GanttDurationUnit;
  /** Only the rows in the visible range - see `offsetTop` / `contentHeight`. */
  rows: GanttTreeRow[];
  hoveredId: string | null;
  onHover?: (id: string | null) => void;
  resizableColumns?: boolean;
  listWidth: number;
  onColumnResize?: (index: number, width: number) => void;
  columns?: GanttColumn[];
  getStyles: GetStylesApi<GanttFactory>;
  bodyRef: React.RefObject<HTMLDivElement | null>;
  onScroll: () => void;
  collapsedIds: Set<string>;
  onToggleExpand: (taskId: string) => void;
  /** Height of the rows scrolled off above the visible range. */
  offsetTop: number;
  /** Height of the whole list, visible or not - keeps scrollHeight in sync with the timeline. */
  contentHeight: number;
  selectedTaskId?: string | null;
  locale: string;
  labels: GanttLabels;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  /** Omitted = rows can't be reordered and get no handle. */
  onReorderStart?: (taskId: string, event: React.PointerEvent) => void;
  onReorderStep?: (taskId: string, key: string) => void;
  reorderState: RowReorderState | null;
}

function TaskListComponent({
  locale,
  hoveredId,
  onHover,
  listWidth,
  resizableColumns,
  onColumnResize,
  labels,
  rows,
  unit,
  columns = getDefaultColumns(labels, unit),
  getStyles,
  bodyRef,
  onScroll,
  collapsedIds,
  onToggleExpand,
  offsetTop,
  contentHeight,
  selectedTaskId,
  collapsed,
  onToggleCollapsed,
  onReorderStart,
  onReorderStep,
  reorderState,
}: TaskListProps) {
  // Freeze sibling tracks while resizing so a flexible column to the left
  // cannot absorb the delta and keep the dragged boundary stationary.
  const [sizes, setSizes] = React.useState<number[]>();
  const [preview, setPreview] = React.useState<number[]>();
  const fixed = columns.reduce((total, col) => total + (col.width ?? 0), 0);
  const flexCount = columns.filter((col) => col.width === undefined).length;
  const flexWidth = Math.max(100, Math.floor((listWidth - fixed) / Math.max(1, flexCount)));
  const manual =
    resizableColumns && (preview ?? sizes)?.length === columns.length
      ? (preview ?? sizes)
      : undefined;
  const widths = manual ?? columns.map((col) => col.width ?? flexWidth);
  const resize = (index: number, width: number) => widths.map((w, i) => (i === index ? width : w));
  const gridTemplateColumns = columns
    .map((col, i) => (manual || col.width !== undefined ? `${widths[i]}px` : '1fr'))
    .join(' ');
  const minWidth = Math.max(
    listWidth,
    widths.reduce((sum, w) => sum + w, 0)
  );

  return (
    <div {...getStyles('taskList')} data-collapsed={collapsed || undefined}>
      {/* Header */}
      <div
        {...getStyles('taskListHeader', {
          style: { gridTemplateColumns, minWidth: collapsed ? undefined : minWidth },
        })}
      >
        {columns.map((col, i) => (
          <div key={i} {...getStyles('taskListCell')}>
            {col.header}
            {resizableColumns && !collapsed && (
              <DragControl
                {...getStyles('columnHandle')}
                role="separator"
                aria-orientation="vertical"
                aria-label={labels.resizeColumn?.(i)}
                value={widths[i]}
                min={i === 0 ? 64 : 48}
                max={2000}
                step={8}
                onPreview={(width) => setPreview(width === null ? undefined : resize(i, width))}
                onChange={(width) => {
                  setSizes(resize(i, width));
                  onColumnResize?.(i, width);
                }}
              />
            )}
          </div>
        ))}
        <button
          type="button"
          {...getStyles('taskListToggle')}
          aria-expanded={!collapsed}
          aria-label={collapsed ? labels.expandTaskList : labels.collapseTaskList}
          onClick={onToggleCollapsed}
        >
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
            <polyline
              points="6.5,2 3.5,5 6.5,8"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            />
          </svg>
        </button>
      </div>

      {/* Body */}
      <div
        {...getStyles('taskListBody', { style: { minWidth: collapsed ? undefined : minWidth } })}
        ref={bodyRef}
        onScroll={onScroll}
      >
        <div
          {...getStyles('taskListContent', {
            style: { height: contentHeight, paddingTop: offsetTop },
          })}
        >
          {rows.map((row) => {
            const task = getEffectiveTask(row);
            const collapsed = collapsedIds.has(row.task.id);
            const drop = reorderState?.drop?.rowId === row.task.id ? reorderState.drop : null;
            return (
              <div
                key={row.task.id}
                {...getStyles('taskListRow', { style: { gridTemplateColumns } })}
                data-hovered={hoveredId === task.id || undefined}
                onMouseEnter={() => onHover?.(task.id)}
                onMouseLeave={() => onHover?.(null)}
                data-selected={row.task.id === selectedTaskId || undefined}
                data-overdue={isOverdue(row, unit) || undefined}
                data-reorderable={!!onReorderStart || undefined}
                data-dragging={reorderState?.taskId === row.task.id || undefined}
              >
                {columns.map((col, i) => {
                  const content = col.render(task, locale, row);
                  const indent =
                    i === 0 && row.depth > 0
                      ? {
                          style: {
                            paddingLeft: `calc(var(--mantine-spacing-sm) + var(--gantt-indent))`,
                            ['--gantt-indent' as string]: `${row.depth * 16}px`,
                          },
                        }
                      : undefined;
                  return (
                    <div
                      key={i}
                      {...getStyles('taskListCell', indent)}
                      title={typeof content === 'string' ? content : undefined}
                    >
                      {i === 0 && row.hasChildren && (
                        <button
                          type="button"
                          {...getStyles('expandChevron')}
                          data-collapsed={collapsed || undefined}
                          aria-expanded={!collapsed}
                          aria-label={
                            collapsed
                              ? labels.expandTask(task.label)
                              : labels.collapseTask(task.label)
                          }
                          onClick={() => onToggleExpand(row.task.id)}
                        >
                          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                            <polyline
                              points="2,3.5 5,6.5 8,3.5"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.5"
                            />
                          </svg>
                        </button>
                      )}
                      {content}
                    </div>
                  );
                })}
                {/* Not divs: the last cell is styled through :last-of-type. */}
                {onReorderStart && (
                  <button
                    type="button"
                    {...getStyles('reorderHandle')}
                    data-reorder-id={task.id}
                    aria-label={labels.reorderTask?.(task.label)}
                    onPointerDown={(e) => onReorderStart(task.id, e)}
                    onKeyDown={(e) => {
                      if (e.key.startsWith('Arrow')) {
                        e.preventDefault();
                        onReorderStep?.(task.id, e.key);
                      }
                    }}
                  >
                    <svg width="8" height="14" viewBox="0 0 8 14" aria-hidden="true">
                      <path
                        d="M2 2h.01M6 2h.01M2 7h.01M6 7h.01M2 12h.01M6 12h.01"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                    </svg>
                  </button>
                )}
                {drop && (
                  <span
                    {...getStyles('dropIndicator', {
                      style: { ['--gantt-indent' as string]: `${drop.depth * 16}px` },
                    })}
                    data-side={drop.side}
                    aria-hidden="true"
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export const TaskList = React.memo(TaskListComponent);

TaskList.displayName = 'TaskList';
