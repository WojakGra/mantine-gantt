import type { Dayjs } from 'dayjs';
import React, { useMemo } from 'react';
import type { GetStylesApi } from '@mantine/core';
import type { GanttDurationUnit, GanttFactory } from './types';
import { calendarCells, dateToPixel, getOffParts, isWeekend, startOfWeek } from './utils';

interface TimelineGridProps {
  startDate: Dayjs;
  endDate: Dayjs;
  columnWidth: number;
  rowCount: number;
  rowHeight: number;
  getStyles: GetStylesApi<GanttFactory>;
  /** The smallest thing drawn; equal to `unit` when every column is. */
  viewMode: 'hour' | 'day' | 'week' | 'month';
  unit: GanttDurationUnit;
  weekStart: 0 | 1;
  isNonWorkingDay?: (date: Date) => boolean;
  /** Columns `[firstDay, lastDay)` whose shading is rendered. */
  firstDay: number;
  lastDay: number;
}

function TimelineGridComponent({
  startDate,
  endDate,
  columnWidth,
  rowCount,
  rowHeight,
  getStyles,
  viewMode,
  unit,
  weekStart,
  isNonWorkingDay = isWeekend,
  firstDay,
  lastDay,
}: TimelineGridProps) {
  // Non-working time to shade: only the visible columns, and only when columns are drawn.
  const offParts = useMemo(
    () =>
      viewMode === unit
        ? Array.from({ length: Math.max(0, lastDay - firstDay) }, (_, i) => firstDay + i).flatMap(
            (column) =>
              getOffParts(startDate.add(column, unit), isNonWorkingDay, unit).map(
                ([from, length]) => ({ from: column + from, length })
              )
          )
        : [],
    [viewMode, unit, firstDay, lastDay, startDate, isNonWorkingDay]
  );

  // The next tier is a line, the one after it a major line: days within weeks, weeks within
  // months. Columns come from CSS, so there the major lines are the only ones here.
  const [lines, majorLines] = useMemo(() => {
    const starts = (by: 'day' | 'week' | 'month') =>
      calendarCells(startDate, endDate, by, unit, weekStart)
        .filter(({ date }) =>
          date.isSame(by === 'week' ? startOfWeek(date, weekStart) : date.startOf(by))
        )
        .map(({ date }) => dateToPixel(date, startDate, columnWidth, unit));
    if (viewMode === unit) {
      return [[], starts(unit === 'hour' ? 'day' : 'week')];
    }
    return viewMode === 'day' ? [starts('day'), starts('week')] : [starts('week'), starts('month')];
  }, [viewMode, unit, startDate, endDate, columnWidth, weekStart]);

  const totalHeight = rowCount * rowHeight;

  return (
    <div {...getStyles('timelineGrid', { style: { height: totalHeight } })}>
      {/* Weekend backgrounds (only when every column is drawn) */}
      {offParts.map(({ from, length }) => (
        <div
          key={`weekend-${from}`}
          {...getStyles('weekendBackground', {
            style: { left: from * columnWidth, width: length * columnWidth, height: totalHeight },
          })}
        />
      ))}

      {/* A line per column is one element with a repeating CSS mask instead of a div each. */}
      {viewMode === unit && (
        <div
          {...getStyles('gridLine', {
            // The variable on the root is the width before the view's scale.
            style: { height: totalHeight, ['--gantt-column-width' as string]: `${columnWidth}px` },
          })}
          data-days
        />
      )}

      {/* Regular grid lines */}
      {lines.map((x, index) => (
        <div
          key={`line-${index}`}
          {...getStyles('gridLine', { style: { left: x - 1, height: totalHeight } })}
        />
      ))}

      {/* Major grid lines */}
      {majorLines.map((x, index) => (
        <div
          key={`major-${index}`}
          {...getStyles('majorGridLine', { style: { left: x - 1, height: totalHeight } })}
        />
      ))}
    </div>
  );
}

export const TimelineGrid = React.memo(TimelineGridComponent);

TimelineGrid.displayName = 'TimelineGrid';
