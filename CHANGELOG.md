# Changelog

Breaking changes and migration notes per release. Everything else is in the
[GitHub release history](https://github.com/WojakGra/mantine-gantt/releases).

## Unreleased

### Added

- Undo and redo buttons in the toolbar. A chart that spreads `history.ganttProps` and has
  `withToolbar` gets them automatically: remove your own buttons, or pass `history={undefined}`
  after the spread to keep only yours. `GanttToolbar` and `Gantt` accept the same `history` prop
  for other stores.
- Links of every type can be created in the chart. Each bar has a connector at both ends: dragging
  from the start gives SS or SF, dropping on the connector at the target's finish gives FF or SF.
  Dropping on the bar itself still ties the link to its start. `onLinkCreate` and `canCreateLink`
  receive the type as a third argument.
- `withRowReorder` (off by default): change the order and the parent of tasks by dragging rows in the
  task list, or with the arrow keys on a row's handle. Reported through `onTasksChange` with the new
  change type `reorder`. `canReorderTask(task, parent)` limits where a task can go.
- Links can be created with the keyboard: L or Shift+L on a bar, then Enter or Shift+Enter on
  another one. While linking, Enter does not call `onTaskClick`.
- `deadline` on a task: a marker on its row, and `data-overdue` on the bar and list row when the
  task ends later. The timeline grows to include it. Custom bars and tooltips receive `isOverdue`.
- `showSlack` (off by default) draws how far each task can slip without delaying the project or
  breaking a deadline. `getSlack` returns the same numbers.
- `durationUnit="hour"`: a column per hour, dates with a time (`2026-02-02T08:00`), durations, lags
  and slack in hours. `isNonWorkingDay` is then asked about every quarter of an hour, so
  `workingDays` can follow working hours like 8:00-16:30. The default stays `'day'`, and existing
  charts don't change.
- `snapMinutes` (15, 30 or the default 60): the step of moves and resizes on the hour scale.

### Changed

- With `autoSchedule`, a new link moves its target (and the tasks after it) right away, in the same
  `onTasksChange`. Before, the conflict stayed until the next edit.
- Objects can now appear in `dependencies` after a user edit, so read them with
  `normalizeDependency`. Until now, linking in the chart only wrote plain ids.
- A pair of tasks linked with one type can be linked again with another.
- Each bar renders two `linkConnector` elements, told apart by `data-link-end="start" | "end"`.

### Fixed

- A link that closes a cycle through a parent is refused: from a task that depends on a parent
  back to one of the parent's children. It used to be created and silently stopped `autoSchedule`
  for those tasks. `wouldCreateCycle` returns `true` for it.
- A task with an empty, invalid or half-typed (`0202-02-02`) `startDate` no longer crashes or
  freezes the chart. It keeps its row in the task list and draws no bar. The same goes for a day the
  calendar does not have (`2026-02-30`), which used to be drawn as March 2.
- A `duration` left on a milestone no longer pushes its successors with `autoSchedule`, stretches its
  parent's bar or changes the critical path.
- A drag interrupted by the browser or OS (`pointercancel`) is dropped instead of committed.
- A parent's bar covers the day of a milestone that closes it. `row.duration` and `row.span` of
  such a parent grow by a day, and `autoSchedule` places its successors after the milestone.
- The critical path follows dependencies on parent tasks, so more tasks can be highlighted than
  before.
- Clicking exactly on a dependency line or its arrowhead deletes the link. Only clicks right beside
  the line used to work.
- In the month view a milestone keeps its shape. It used to be squeezed into the 7px column, and only
  that strip could be grabbed.
- Bars narrower than 20px can be moved with the mouse. The resize handles used to cover them whole.
- Wheel scrolling over the task list or the timeline no longer gets cut short in Safari and Firefox.
  Each pane used to push its old position back to the other one while it was still moving.
- On touch screens in Chrome, a long press on the end of a bar resizes it. The touch used to land on
  the link connector beside it and start a link.
- Resting a finger on a bar or handle for longer than half a second before dragging no longer opens
  the browser's menu, which cancelled the drag.
- Bars and handles can be dragged while text on the page is selected. The browser used to drag the
  text instead, and the bar stayed stuck to the pointer. In Safari resizing a bar twice was enough.
- Pinching on a trackpad zooms in proportion to the gesture. A mouse wheel notch is still 10%.

## 0.8.0

### Breaking

**React 19.2 is the declared minimum.** The peer range said `^18 || ^19`, but Mantine 9 already
requires `^19.2.0`, so React 18 never worked with 0.7.0.

**Day view draws its day lines as one element.** `gridLine` is a single full-width element with
a repeating CSS mask instead of one `div` per day. `background-color` on `gridLine` still sets
the line color; a `left`/`width` override no longer applies in day view. Week and month views
are unchanged.

**Day header cells and non-working-day shading are virtualized.** Once the timeline is measured,
only the columns near the viewport are rendered. jsdom never measures, so tests see every column.

**A link that cannot be deleted has no hit area.** With `readOnly` or `withLinkDelete={false}`
the invisible `data-hit` path is not rendered.

### Added

- `labels` prop: translate the column headers, week header, `aria-label`s and announcements.
- `withLinkDelete` prop, and keyboard deletion of a focused link (Delete, Backspace, Enter, Space).
- `isWeekend` is exported: the default `isNonWorkingDay`, to extend with your own holidays.

### Fixed

- The ESM build imports `dayjs/plugin/isoWeek.js` with its extension, so it loads in native Node
  ESM (SSR, Vitest) instead of failing with `ERR_MODULE_NOT_FOUND`.
- `onTaskClick` receives the current task. It could hand out a stale object after a change the
  bar does not draw (`dependencies`, `baseline`, custom fields).

## 0.7.0

### Breaking

**Mantine 9 is required.** The peer range for `@mantine/core` and `@mantine/hooks` is now
`>=9.0.0`. Upgrade Mantine first, or stay on 0.6.1.

**Parent tasks no longer schedule from their own dates.** A parent renders the span of its
children, and the exported utilities now agree with it:

- `calculateTimelineBounds` skips a parent's own `startDate`/`duration`. A parent baseline still
  counts.
- `applyAutoSchedule` (and the `autoSchedule` prop) never moves a parent. A dependency on a
  parent waits for the parent's children. A parent's own dependencies are ignored, and so is a
  child's dependency on its own parent.

If you read a parent's dates to place things on the timeline, compute them from its children.

**The first render is virtualized.** Before the timeline is measured, the chart renders the
first 35 rows (at the default 44px `rowHeight`) instead of every row. jsdom never measures,
so a test that looks for a later row has to scroll the timeline body first.

### Changed

- Shrinking a one-day task with Shift+ArrowLeft and dragging a link that already exists are
  now no-ops. They no longer fire `onTaskUpdate`, `onLinkCreate` or `onTasksChange`.

## 0.6.0

### Breaking

**`GanttTask.dependencies` is now `(string | GanttDependency)[]`.** Your data does not change: a
plain id still means a finish-to-start link with no lag. What breaks is TypeScript code that
_reads_ the array as `string[]` (`deps.includes(id)`, passing it to a `string[]` parameter).
Normalize it first:

```diff
-const ids = task.dependencies ?? [];
+import { normalizeDependency } from 'mantine-gantt';
+const ids = (task.dependencies ?? []).map((dep) => normalizeDependency(dep).taskId);
```

If you store tasks that users edit in the chart, expect objects in `dependencies` only when you
put them there yourself. Dragging a link still writes a plain id.

**The today line is painted by `.todayLine::after`.** The line now runs behind the task bars
while its dot stays on top, which needed the background to move to a pseudo-element. A
`background-color` override on the `todayLine` selector no longer recolors the line:

```diff
-.myTodayLine { background-color: blue; }
+.myTodayLine::after, .myTodayLine::before { background-color: blue; }
```

### Added

- `workingDays` prop, off by default.
- `GanttColumn.render` receives a third `row` argument with the computed schedule. Existing
  two-argument renderers keep working.

## 0.3.0

### Breaking

**`tasks` is the controlled value.** It used to be an initial value that the component copied
into internal state. To keep the 0.2 behaviour, rename the prop:

```diff
-<Gantt tasks={tasks} />
+<Gantt defaultTasks={tasks} />
```

Keep `tasks` only if you also pass `onTasksChange` (or otherwise update the prop yourself).
Otherwise the bars will not move.
