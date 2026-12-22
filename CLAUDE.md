# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

`mantine-gantt` - a single-component npm library: an interactive Gantt chart for [Mantine](https://mantine.dev/). React 19.2+, TypeScript, drag interactions on plain pointer events (no drag library), `dayjs` for dates. The published package lives in `package/`; `docs/` is a Next.js docs site. Yarn 4 (Berry, via Corepack - run `corepack enable` once) workspace, Node 24 (`.nvmrc`).

The root `package.json` (`name: m-90d2bb8`) is **not** published - it only holds scripts and devDependencies. The published manifest is `package/package.json`. Bump versions there (or via the release scripts), never in the root.

## Commands

Run from repo root unless noted.

- `yarn build` - Rollup build of `package/src` → `package/dist` (ESM + CJS + CSS), then generate `.d.ts` (`scripts/generate-dts`) and process CSS (`scripts/prepare-css`).
- `yarn test` - full CI gate: `syncpack` + `format:test` + `typecheck` + `lint` (oxlint + stylelint) + `jest`. Run this before claiming work is done.
- `yarn jest` - Jest only. Single file: `yarn jest package/src/Gantt/utils.test.ts`. Single test: `yarn jest -t 'snapToGrid'`.
- `yarn e2e` - Playwright tests of drags, scrolling and touch in Chromium, Firefox and WebKit (`e2e/`, charts in `e2e/app.tsx`). Not part of `yarn test`, but CI runs it as its own job; run it after changing an interaction or its CSS. One file, one browser: `yarn e2e touch --project=webkit`.
- `yarn typecheck` - `tsc --noEmit` for the package, then the docs site's own typecheck.
- `yarn oxlint` / `yarn stylelint` - lint TS/TSX and CSS separately.
- `yarn format:write` - format with oxfmt (config from `oxc-config-mantine`). oxfmt also sorts imports; let it sort, don't hand-order imports.
- `yarn dev` - run the docs site (Next.js) for manual testing.
- `yarn storybook` - Storybook on port 8271; stories are `package/src/**/*.story.tsx`.
- `yarn release:patch|minor|major` - bump `package/package.json`, publish, then build & deploy docs to GitHub Pages. Maintainer-only; don't run unprompted.

## Architecture

All source is one component family under `package/src/Gantt/`. `package/src/index.ts` is the public entry and re-exports everything from `Gantt/index.ts` - add public exports there.

**`Gantt.tsx` is the stateful orchestrator.** Everything else is a presentational child that receives a `getStyles` function and computed geometry. Key responsibilities living in `Gantt.tsx`:

- **Task state.** `useUncontrolled` over `tasks` / `defaultTasks` / `onTasksChange` - controlled or uncontrolled like any Mantine input. Every change (drag, resize, link, keyboard nudge) commits a full new list and also fires `onTaskUpdate` / `onLinkCreate` / `onLinkDelete`.
- **Drag lives in `use-gantt-drag.ts`.** One hook owns move / resize-start / resize-end / link on document pointer events, with edge auto-scroll and a 5px activation threshold. The live delta is continuous px; it snaps to whole days only on release (`commit`). `Gantt.tsx` only reads `drag.state` and passes geometry down.
- **Row virtualization.** `buildTaskTree` flattens the parent/child tree into visible rows; `visibleRowRange` slices them by the timeline's `scrollTop`, and both panes render only that slice (task list pads with `offsetTop`, timeline rows are absolutely positioned).
- **Grid snapping.** All horizontal deltas pass through `snapToGrid` (in `utils.ts`) against `effectiveColumnWidth`, then convert to whole-day deltas.
- **`viewMode` derives `effectiveColumnWidth`** from the `columnWidth` prop: `day` = full width, `week` = ÷2 (min 14px), `month` = ÷6 (min 7px). **Always use `effectiveColumnWidth`, not the raw `columnWidth` prop, for any pixel/date math** - children receive the effective value as their `columnWidth`.
- **`durationUnit` (`day` | `hour`) is what one column and one unit of `duration`/`lag` mean.** Date functions in `utils.ts` take it as the last argument, defaulting to `'day'`: pass it on, and never hardcode `'day'` in column math. With `hour`, the view scales come from `VIEW_SCALE` in `Gantt.tsx` and the header picks its cells by scale.
- **Stable bounds during drag.** Bounds come from `calculateTimelineBounds`; while a move/resize is active only the END may grow (by a 30-day buffer) so the axis never reflows under the cursor. A `useLayoutEffect` counter-scrolls when the origin shifts on drag end.
- **Scroll sync.** Manual scroll-handler wiring keeps the task list (vertical), timeline body, and timeline header (horizontal) aligned.

**Children:** `TaskList` (left pane), `TimelineHeader` (date columns), `TimelineGrid` (background grid + rows), `TaskBar` (a draggable bar with move/resize/link handles), `DependencyLinks` (SVG dependency arrows, redrawn live during drag using `dragDelta`). `types.ts` defines `GanttTask`, props, and the Mantine `GanttFactory`. `utils.ts` holds all pure date↔pixel math and is the most heavily unit-tested file.

## Mantine component conventions (important)

`Gantt` is a real Mantine component built with the Styles API - not a plain React component. Match these patterns when editing or adding components:

- Built with `factory<GanttFactory>(...)`; props resolved through `useProps('Gantt', defaultProps, _props)` so theme `Gantt.extend({ defaultProps })` works.
- Styling goes through `useStyles` + `getStyles('selector')`, never inline `className`/`style` on internal elements. CSS lives in `Gantt.module.css`; selectors are the `GanttStylesNames` union in `types.ts`.
- CSS variables (column width, row height, etc.) are produced by `createVarsResolver` (`--gantt-*`), not passed as inline styles.
- A new sub-component selector must be added to the `stylesNames` union in `types.ts` AND have a matching class in the CSS module.

The `.agents/skills/mantine-custom-components/` skill (SKILL.md + `references/`) is the authoritative reference for `factory`, `useProps`, `useStyles`, `createVarsResolver`, compound/polymorphic components, and theme integration. Consult it before changing the component's Mantine plumbing.

## Tests

Jest + jsdom + `@testing-library/react`, esbuild transform (`esbuild-jest`). CSS imports are mocked via `identity-obj-proxy`, so tests assert on selector class **names**, not computed styles. `utils.test.ts` covers the date/pixel math directly; `Gantt.test.tsx` is the component-level integration test.
