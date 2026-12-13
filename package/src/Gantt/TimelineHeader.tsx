import type { Dayjs } from 'dayjs';
import React, { useMemo } from 'react';
import type { GetStylesApi } from '@mantine/core';
import type { GanttFactory, GanttLabels } from './types';
import { formatDate, generateDayHeaders, generateWeekHeaders } from './utils';

interface TimelineHeaderProps {
  startDate: Dayjs;
  endDate: Dayjs;
  columnWidth: number;
  getStyles: GetStylesApi<GanttFactory>;
  totalWidth: number;
  viewMode: 'day' | 'week' | 'month';
  weekStart: 0 | 1;
  locale: string;
  labels: GanttLabels;
  isNonWorkingDay?: (date: Date) => boolean;
  /** Day columns `[firstDay, lastDay)` to render in day view; the rest is padding. */
  firstDay: number;
  lastDay: number;
  /** `YYYY-MM-DD`; a prop so the memoized header follows the date after midnight */
  today: string;
}

function TimelineHeaderComponent({
  startDate,
  endDate,
  columnWidth,
  getStyles,
  totalWidth,
  viewMode,
  weekStart,
  locale,
  labels,
  isNonWorkingDay,
  firstDay,
  lastDay,
  today,
}: TimelineHeaderProps) {
  const dayHeaders = useMemo(
    () => generateDayHeaders(startDate, endDate, isNonWorkingDay),
    [startDate, endDate, isNonWorkingDay]
  );

  const weekHeaders = useMemo(
    () => generateWeekHeaders(startDate, endDate, weekStart, locale),
    [startDate, endDate, weekStart, locale]
  );

  // Generate month headers for month view
  const monthHeaders = useMemo(() => {
    const months: Array<{ label: string; fullLabel: string; width: number }> = [];
    let current = startDate.startOf('month');

    while (current.isBefore(endDate) || current.isSame(endDate, 'month')) {
      const monthEnd = current.endOf('month');
      const actualEnd = monthEnd.isAfter(endDate) ? endDate : monthEnd;
      const actualStart = current.isBefore(startDate) ? startDate : current;
      const days = actualEnd.diff(actualStart, 'day') + 1;

      // A partial month at either edge can be much narrower than a full month.
      const width = days * columnWidth;
      const fullLabel = formatDate(current, locale, { month: 'long', year: 'numeric' });
      const label =
        width >= 130
          ? fullLabel
          : formatDate(current, locale, {
              month: width < 40 ? 'narrow' : 'short',
              year: width >= 88 ? 'numeric' : undefined,
            });
      months.push({ width, fullLabel, label });
      current = current.add(1, 'month').startOf('month');
    }

    return months;
  }, [startDate, endDate, locale, columnWidth]);

  return (
    <div {...getStyles('timelineHeaderInner', { style: { width: totalWidth } })}>
      {/* Month row - the only row in month view */}
      <div {...getStyles('weekHeader')} data-single-row={viewMode === 'month' || undefined}>
        {monthHeaders.map((month, index) => (
          <div
            key={index}
            title={month.fullLabel}
            {...getStyles('weekHeaderCell', { style: { width: month.width } })}
          >
            {month.label}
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

      {viewMode === 'day' && (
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
