import React, { useState, useSyncExternalStore } from 'react';
import {
  Box,
  Button,
  TextInput,
  factory,
  useProps,
  useStyles,
  type BoxProps,
  type ElementProps,
  type Factory,
  type StylesApiProps,
} from '@mantine/core';
import type { GanttController } from './use-gantt';
import type { GanttHistoryControls } from './use-gantt-history';
import classes from './GanttToolbar.module.css';

const defaultLabels = {
  undo: 'Undo',
  redo: 'Redo',
  today: 'Today',
  fit: 'Fit to view',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  day: 'Day',
  week: 'Week',
  month: 'Month',
  expand: 'Expand all',
  collapse: 'Collapse all',
  fullscreen: 'Fullscreen',
  search: 'Find task',
  noMatch: 'No matching task',
};
export type GanttToolbarLabels = typeof defaultLabels;

export interface GanttToolbarProps
  extends BoxProps, StylesApiProps<GanttToolbarFactory>, ElementProps<'div'> {
  controller: GanttController;
  /** Show undo and redo buttons, e.g. the value returned by `useGanttHistory`. */
  history?: GanttHistoryControls;
  labels?: Partial<GanttToolbarLabels>;
}
export type GanttToolbarFactory = Factory<{
  props: GanttToolbarProps;
  ref: HTMLDivElement;
  stylesNames: 'root' | 'search';
}>;

export const GanttToolbar = factory<GanttToolbarFactory>((_props) => {
  const props = useProps('GanttToolbar', {}, _props);
  const {
    controller,
    history,
    labels: overrides,
    className,
    classNames,
    style,
    styles,
    unstyled,
    vars,
    attributes,
    ref,
    ...others
  } = props;
  const getStyles = useStyles<GanttToolbarFactory>({
    name: 'GanttToolbar',
    classes,
    props,
    className,
    classNames,
    style,
    styles,
    unstyled,
    vars,
    attributes,
  });
  const labels = { ...defaultLabels, ...overrides };
  const [mode, zoom] = useSyncExternalStore(
    controller.subscribe,
    controller.snapshot,
    controller.snapshot
  ).split(':');
  const [missing, setMissing] = useState(false);
  return (
    <Box ref={ref} {...getStyles('root')} {...others}>
      {/* data-disabled, not disabled: undoing the last step must not drop focus out of the
          chart, or the Ctrl+Y that follows would go nowhere. */}
      {history && (
        <Button.Group>
          <Button
            size="xs"
            variant="default"
            data-disabled={!history.canUndo || undefined}
            aria-disabled={!history.canUndo}
            onClick={() => history.canUndo && history.undo()}
          >
            {labels.undo}
          </Button>
          <Button
            size="xs"
            variant="default"
            data-disabled={!history.canRedo || undefined}
            aria-disabled={!history.canRedo}
            onClick={() => history.canRedo && history.redo()}
          >
            {labels.redo}
          </Button>
        </Button.Group>
      )}
      <Button size="xs" variant="light" onClick={controller.scrollToToday}>
        {labels.today}
      </Button>
      {zoom === 'true' && (
        <Button.Group>
          <Button
            size="xs"
            variant="default"
            aria-label={labels.zoomOut}
            onClick={controller.zoomOut}
          >
            −
          </Button>
          <Button size="xs" variant="default" onClick={controller.fitToView}>
            {labels.fit}
          </Button>
          <Button
            size="xs"
            variant="default"
            aria-label={labels.zoomIn}
            onClick={controller.zoomIn}
          >
            +
          </Button>
        </Button.Group>
      )}
      <Button.Group>
        {(['day', 'week', 'month'] as const).map((item) => (
          <Button
            key={item}
            size="xs"
            aria-pressed={mode === item}
            variant={mode === item ? 'filled' : 'default'}
            onClick={() => controller.setViewMode(item)}
          >
            {labels[item]}
          </Button>
        ))}
      </Button.Group>
      <Button.Group>
        <Button size="xs" variant="default" onClick={controller.expandAll}>
          {labels.expand}
        </Button>
        <Button size="xs" variant="default" onClick={controller.collapseAll}>
          {labels.collapse}
        </Button>
      </Button.Group>
      <Button size="xs" variant="subtle" onClick={controller.toggleFullscreen}>
        {labels.fullscreen}
      </Button>
      <TextInput
        {...getStyles('search')}
        size="xs"
        type="search"
        aria-label={labels.search}
        placeholder={labels.search}
        error={missing ? labels.noMatch : undefined}
        onChange={() => setMissing(false)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            setMissing(!controller.search(event.currentTarget.value));
          }
        }}
      />
    </Box>
  );
});
GanttToolbar.displayName = 'GanttToolbar';
GanttToolbar.classes = classes;
