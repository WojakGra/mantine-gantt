import type { Dayjs } from 'dayjs';
import React, { useMemo } from 'react';
import type { GetStylesApi } from '@mantine/core';
import type { GanttDurationUnit, GanttFactory, GanttLabels } from './types';
import {
  calendarCells,
  formatDate,
  generateDayHeaders,
  generateWeekHeaders,
  hourCells,
  isTimeOff,
  isWeekend,
} from './utils';

interface TimelineHeaderProps {
  startDate: Dayjs;
  endDate: Dayjs;
  columnWidth: number;
  getStyles: GetStylesApi<GanttFactory>;
  totalWidth: number;
  /** The smallest cells to label. */
  viewMode: 'hour' | 'day' | 'week' | 'month';
  unit: GanttDurationUnit;
  weekStart: 0 | 1;
  locale: string;
  labels: GanttLabels;
  isNonWorkingDay?: (date: Date) => boolean;
  /** Columns `[firstDay, lastDay)` to render when each has a cell; the rest is padding. */
  firstDay: number;
  lastDay: number;
  /** `YYYY-MM-DD`, with the hour on an hour scale; a prop so the memoized header follows the date after midnight */
  today: string;
}

function TimelineHeaderComponent({
  startDate,
  endDate,
  columnWidth,
  getStyles,
  totalWidth,
  viewMode,
  unit,
  weekStart,
  locale,
  labels,
  isNonWorkingDay = isWeekend,
  firstDay,
  lastDay,
  today,
}: TimelineHeaderProps) {
  const dayHeaders = useMemo(
    () => (unit === 'day' ? generateDayHeaders(startDate, endDate, isNonWorkingDay) : []),
    [startDate, endDate, isNonWorkingDay, unit]
  );

  const weekHeaders = useMemo(
    () => generateWeekHeaders(startDate, endDate, weekStart, locale, unit),
    [startDate, endDate, weekStart, locale, unit]
  );

  const monthHeaders = useMemo(
    () =>
      calendarCells(startDate, endDate, 'month', unit).map(({ date, columns }) => {
        // A partial month at either edge can be much narrower than a full month.
        const width = columns * columnWidth;
        const fullLabel = formatDate(date, locale, { month: 'long', year: 'numeric' });
        const label =
          width >= 130
            ? fullLabel
            : formatDate(date, locale, {
                month: width < 40 ? 'narrow' : 'short',
                year: width >= 88 ? 'numeric' : undefined,
              });
        return { width, fullLabel, label };
      }),
    [startDate, endDate, locale, columnWidth, unit]
  );

  // Hour scale: the days, above the hours or as the smallest cells.
  const days = useMemo(
    () =>
      unit === 'hour' && (viewMode === 'hour' || viewMode === 'day')
        ? calendarCells(startDate, endDate, 'day', unit).map(({ date, columns }) => {
            const width = columns * columnWidth;
            const fullLabel = formatDate(date, locale, { dateStyle: 'full' });
            const label =
              width >= 170
                ? formatDate(date, locale, { weekday: 'short', day: 'numeric', month: 'long' })
                : width >= 60
                  ? formatDate(date, locale, { weekday: 'short', day: 'numeric' })
                  : date.format('D');
            const off = isTimeOff(date, columns, isNonWorkingDay);
            return { date, width, fullLabel, label, off };
          })
        : [],
    [unit, viewMode, startDate, endDate, columnWidth, locale, isNonWorkingDay]
  );

  const hours = useMemo(
    () => (viewMode === 'hour' ? hourCells(startDate, firstDay, lastDay, columnWidth) : []),
    [viewMode, startDate, firstDay, lastDay, columnWidth]
  );

  const topRow = viewMode === 'hour' ? days : monthHeaders;

  return (
    <div {...getStyles('timelineHeaderInner', { style: { width: totalWidth } })}>
      {/* Month row - the only row in month view. Above hours it shows the days. */}
      <div {...getStyles('weekHeader')} data-single-row={viewMode === 'month' || undefined}>
        {topRow.map((cell, index) => (
          <div
            key={index}
            title={cell.fullLabel}
            {...getStyles('weekHeaderCell', { style: { width: cell.width } })}
            data-sticky={viewMode === 'hour' || undefined}
          >
            {viewMode === 'hour' ? <span>{cell.label}</span> : cell.label}
          </div>
        ))}
      </div>

      {viewMode === 'week' && (
        <div {...getStyles('timelineHeaderRow')}>
          {weekHeaders.map((week, index) => (
            <div
              key={index}
              {...getStyles('timelineHeaderCell', { style: { width: week.days * columnWidth } })}
            >
              {labels.week(week.weekNumber)}
            </div>
          ))}
        </div>
      )}

      {viewMode === 'day' && unit === 'hour' && (
        <div {...getStyles('timelineHeaderRow')}>
          {days.map((day, index) => (
            <div
              key={index}
              title={day.fullLabel}
              {...getStyles('timelineHeaderCell', { style: { width: day.width } })}
              data-weekend={day.off || undefined}
              data-today={day.date.isSame(today, 'day') || undefined}
            >
              {day.label}
            </div>
          ))}
        </div>
      )}

      {viewMode === 'hour' && (
        <div
          {...getStyles('timelineHeaderRow', { style: { paddingLeft: firstDay * columnWidth } })}
        >
          {hours.map(({ date, columns }) => (
            <div
              key={date.valueOf()}
              {...getStyles('timelineHeaderCell', { style: { width: columns * columnWidth } })}
              data-weekend={isTimeOff(date, columns, isNonWorkingDay) || undefined}
              data-today={
                (!date.isAfter(today) && date.add(columns, 'hour').isAfter(today)) || undefined
              }
            >
              {formatDate(date, locale, { hour: 'numeric' })}
            </div>
          ))}
        </div>
      )}

      {viewMode === 'day' && unit === 'day' && (
        <div
          {...getStyles('timelineHeaderRow', { style: { paddingLeft: firstDay * columnWidth } })}
        >
          {dayHeaders.slice(firstDay, lastDay).map((day, index) => (
            <div
              key={firstDay + index}
              {...getStyles('timelineHeaderCell')}
              data-weekend={day.isWeekend || undefined}
              data-today={day.date.isSame(today, 'day') || undefined}
            >
              {day.label}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export const TimelineHeader = React.memo(TimelineHeaderComponent);

TimelineHeader.displayName = 'TimelineHeader';
