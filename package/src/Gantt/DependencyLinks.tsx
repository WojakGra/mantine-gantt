import type { Dayjs } from 'dayjs';
import React, { useId, useMemo } from 'react';
import type { GetStylesApi } from '@mantine/core';
import type {
  GanttDependencyType,
  GanttDragType,
  GanttDurationUnit,
  GanttFactory,
  GanttLabels,
  GanttTask,
  GanttTreeRow,
} from './types';
import { barAnchors, dragEdges, getEffectiveTask, isScheduled, normalizeDependency } from './utils';

// Horizontal stub before/after an elbow, and the default elbow rounding radius.
const CORNER_OFFSET = 10;
const ELBOW_RADIUS = 6;

interface DependencyLinksProps {
  /** Visible rows in render order - hidden tasks get no arrows. */
  rows: GanttTreeRow[];
  highlightedId?: string | null;
  canDeleteLink?: (from: GanttTask, to: GanttTask, type: GanttDependencyType) => boolean;
  startDate: Dayjs;
  unit: GanttDurationUnit;
  snap: number;
  columnWidth: number;
  rowHeight: number;
  getStyles: GetStylesApi<GanttFactory>;
  activeDragId?: string | null;
  activeDragType?: GanttDragType | null;
  /** Continuous, scroll-adjusted px delta of the active move/resize drag. */
  dragDelta?: number;
  /** Live link-creation line, in timelineContent coordinates. */
  linkPreview?: { x1: number; y1: number; x2: number; y2: number } | null;
  /** IDs of tasks on the critical path; a link is critical when both endpoints are. */
  criticalIds?: Set<string>;
  /** Virtualized row range `[firstRow, lastRow)`; links entirely above or below it are skipped. */
  firstRow?: number;
  lastRow?: number;
  labels: GanttLabels;
  /** Called with (fromTaskId, toTaskId, type) when a rendered dependency line is activated;
   *  omitted = links can't be deleted and get no hit area. */
  onLinkClick?: (
    fromTaskId: string,
    toTaskId: string,
    type: GanttDependencyType,
    source: 'pointer' | 'keyboard'
  ) => void;
}

function DependencyLinksComponent({
  rows,
  startDate,
  unit,
  snap,
  columnWidth,
  rowHeight,
  getStyles,
  activeDragId,
  activeDragType,
  dragDelta = 0,
  linkPreview = null,
  criticalIds,
  firstRow = 0,
  lastRow = Infinity,
  labels,
  onLinkClick,
  highlightedId,
  canDeleteLink,
}: DependencyLinksProps) {
  // Marker id must be unique per instance: two charts on one page would otherwise share
  // `url(#...)` references and resolve them to the first SVG in the document.
  const uid = useId();
  const arrowMarkerId = `${uid}-dep-arrow`;

  const taskMap = useMemo(() => {
    const map = new Map<string, { task: GanttTask; index: number }>();
    rows.forEach((row, index) => {
      // No bar to attach an arrow to.
      if (!isScheduled(row)) {
        return;
      }
      // Anchors are geometry: measure the bar by its calendar span, not its duration.
      map.set(row.task.id, { task: { ...getEffectiveTask(row), duration: row.span }, index });
    });
    return map;
  }, [rows]);

  const links = useMemo(() => {
    const result: Array<{
      key: string;
      fromId: string;
      toId: string;
      type: GanttDependencyType;
      label: string;
      points: string;
      critical: boolean;
    }> = [];
    // Bar is vertically centered in the row, so midY is simply rowHeight / 2
    const barMidYOffset = rowHeight / 2;
    // A dragged bar's anchors follow it exactly as the bar itself does.
    const anchors = (task: GanttTask) =>
      dragEdges(
        barAnchors(task, startDate, columnWidth, rowHeight, unit),
        activeDragId === task.id ? activeDragType : null,
        dragDelta,
        columnWidth * snap
      );

    rows.forEach((toRow) => {
      const deps = toRow.task.dependencies;
      const toData = taskMap.get(toRow.task.id);
      if (!deps || deps.length === 0 || !toData) {
        return;
      }
      const { task: toTask, index: toIndex } = toData;

      deps.forEach((dependency) => {
        const { taskId: fromId, type } = normalizeDependency(dependency);
        const fromData = taskMap.get(fromId);
        if (!fromData) {
          // Unknown id, no usable date, or hidden inside a collapsed subtree → no arrow.
          return;
        }

        const { task: fromTask, index: fromIndex } = fromData;

        // Both endpoints on the same side of the viewport → nothing of the arrow is on screen.
        // One above and one below still draws vertical segments across it, so keep those.
        if (
          (fromIndex < firstRow && toIndex < firstRow) ||
          (fromIndex >= lastRow && toIndex >= lastRow)
        ) {
          return;
        }

        // The type names the ends it ties together, predecessor first: S = start (left
        // edge), F = finish (right edge).
        const fromSide = type[0] === 'S' ? 'left' : 'right';
        const toSide = type[1] === 'S' ? 'left' : 'right';
        const fromX = anchors(fromTask)[fromSide];
        const fromBarMidY = fromIndex * rowHeight + barMidYOffset;
        const toX = anchors(toTask)[toSide];
        const toBarMidY = toIndex * rowHeight + barMidYOffset;

        // Generate polyline points
        const points = generateLinkPoints(
          fromX,
          fromBarMidY,
          fromSide === 'left' ? -1 : 1,
          toX,
          toBarMidY,
          toSide === 'left' ? -1 : 1,
          fromIndex,
          toIndex,
          rowHeight
        );

        result.push({
          // Two dependencies between one pair are legal when their types differ.
          key: `${fromId}~${toTask.id}~${type}`,
          fromId,
          toId: toTask.id,
          type,
          label: labels.deleteLink(fromTask.label, toTask.label, type),
          // Path data ("M ... Q ..."), rendered into a <path d>.
          points,
          critical: (criticalIds?.has(fromId) && criticalIds?.has(toTask.id)) || false,
        });
      });
    });

    return result;
  }, [
    rows,
    taskMap,
    startDate,
    unit,
    snap,
    columnWidth,
    rowHeight,
    activeDragId,
    activeDragType,
    dragDelta,
    criticalIds,
    firstRow,
    lastRow,
    labels,
  ]);

  if (links.length === 0 && !linkPreview) {
    return null;
  }

  return (
    <svg {...getStyles('dependencyLinks')}>
      <defs>
        {/* A single marker: the arrowhead paints itself with `context-stroke` (see CSS),
            so it always matches the referencing line - base color, :hover and critical
            alike. markerUnits=userSpaceOnUse keeps the head the same size regardless of
            stroke-width, so thicker critical lines don't get oversized heads. */}
        <marker
          id={arrowMarkerId}
          markerWidth="8"
          markerHeight="8"
          refX="7"
          refY="4"
          orient="auto"
          markerUnits="userSpaceOnUse"
        >
          <path d="M0,0.5 L7,4 L0,7.5 Z" {...getStyles('linkArrow')} />
        </marker>
      </defs>

      {links.map((link) => {
        const { fromId, toId, type } = link;
        const highlighted = highlightedId === fromId || highlightedId === toId;
        const deletable =
          onLinkClick &&
          (!canDeleteLink ||
            canDeleteLink(
              rows[taskMap.get(fromId)!.index].task,
              rows[taskMap.get(toId)!.index].task,
              type
            ));
        return (
          <g key={link.key}>
            {/* Invisible fat stroke: the visible line is 1.5–2.5px, far too thin to click
                reliably. This overlay widens the hit area without changing the look.
                pointerdown must not reach .timelineBody: a pan started there can capture the
                pointer, which would retarget the trailing click to the body and the
                link deletion would never fire. */}
            {deletable && (
              <path
                {...getStyles('dependencyLine')}
                data-hit
                d={link.points}
                role="button"
                tabIndex={0}
                aria-label={link.label}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => onLinkClick(fromId, toId, type, 'pointer')}
                onKeyDown={(e) => {
                  if (['Delete', 'Backspace', 'Enter', ' '].includes(e.key)) {
                    e.preventDefault();
                    onLinkClick(fromId, toId, type, 'keyboard');
                  }
                }}
              />
            )}
            <path
              {...getStyles('dependencyLine')}
              data-highlighted={highlighted || undefined}
              data-dimmed={(highlightedId != null && !highlighted) || undefined}
              data-critical={link.critical || undefined}
              d={link.points}
              markerEnd={`url(#${arrowMarkerId})`}
            />
          </g>
        );
      })}

      {linkPreview && (
        <line
          {...getStyles('dependencyLine')}
          data-preview
          x1={linkPreview.x1}
          y1={linkPreview.y1}
          x2={linkPreview.x2}
          y2={linkPreview.y2}
          markerEnd={`url(#${arrowMarkerId})`}
        />
      )}
    </svg>
  );
}

/**
 * Orthogonal routing between two bar edges: step away from the source edge, route through
 * the gap between the two rows, step into the target edge. `fromDir` / `toDir` say which
 * way is "away from the bar" at each end (1 = right edge, -1 = left edge), so a
 * finish-to-start link exits right and enters left. Used for every link, including
 * backward ones (target starts before the source ends) - there the
 * horizontal segment simply runs behind the bars in between, which is fine because the
 * links SVG renders below the bars (z-index 1 vs 10).
 *
 * Corners are emitted as separate points; rounding is applied by `roundCorners`.
 */
function generateLinkPoints(
  fromX: number,
  fromMidY: number,
  fromDir: 1 | -1,
  toX: number,
  toMidY: number,
  toDir: 1 | -1,
  fromIndex: number,
  toIndex: number,
  rowHeight: number
): string {
  const points: Array<[number, number]> = [];
  // Route through the gap between rows (the row boundary), never across a bar.
  const routeY = Math.max(fromIndex, toIndex) * rowHeight;

  // Step off the source edge → row gap → step into the target edge.
  const exitX = fromX + fromDir * CORNER_OFFSET;
  points.push([fromX, fromMidY]);
  points.push([exitX, fromMidY]);
  points.push([exitX, routeY]);
  const entryX = toX + toDir * CORNER_OFFSET;
  points.push([entryX, routeY]);
  points.push([entryX, toMidY]);
  points.push([toX, toMidY]);
  return roundCorners(points, ELBOW_RADIUS);
}

/**
 * Replace each interior corner of an orthogonal polyline with a quadratic curve, giving
 * dependency lines smooth elbows instead of sharp right angles. Returns SVG path data
 * ("M x,y L x,y Q x,y x,y ...") for a `<path d>` attribute. The first/last points are
 * kept exactly (they anchor to the bars); corner radius shrinks to fit short segments.
 */
function roundCorners(points: Array<[number, number]>, radius = 6): string {
  if (points.length < 3) {
    return `M ${points.map((p) => p.join(',')).join(' L ')}`;
  }
  const parts: string[] = [`M ${points[0][0]},${points[0][1]}`];
  for (let i = 1; i < points.length - 1; i++) {
    const [prevX, prevY] = points[i - 1];
    const [x, y] = points[i];
    const [nextX, nextY] = points[i + 1];

    // Distance available on each side of the corner - clamp so a curve never eats a
    // whole short segment (e.g. the little stub before the arrowhead).
    const inLen = Math.hypot(x - prevX, y - prevY);
    const outLen = Math.hypot(nextX - x, nextY - y);
    // Zero-length segment (source end and target start exactly 2 * CORNER_OFFSET apart):
    // no corner to round, and dividing by the length would put NaN into the path.
    if (inLen === 0 || outLen === 0) {
      parts.push(`L ${x},${y}`);
      continue;
    }
    const r = Math.min(radius, inLen / 2, outLen / 2);

    const inX = x - ((x - prevX) / inLen) * r;
    const inY = y - ((y - prevY) / inLen) * r;
    const outX = x + ((nextX - x) / outLen) * r;
    const outY = y + ((nextY - y) / outLen) * r;

    parts.push(`L ${inX},${inY}`, `Q ${x},${y} ${outX},${outY}`);
  }
  const last = points[points.length - 1];
  parts.push(`L ${last[0]},${last[1]}`);
  return parts.join(' ');
}

export const DependencyLinks = React.memo(DependencyLinksComponent);

DependencyLinks.displayName = 'DependencyLinks';
