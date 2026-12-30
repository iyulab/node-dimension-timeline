---
name: iyulab-dimension-timeline
description: Row-less timeline web component (<d-dimension-timeline>) that groups tasks by a chosen dimension (project, worker, equipment, tag) and lays overlapping tasks out automatically. Use when working with @iyulab/dimension-timeline to show tasks over time, switch the grouping dimension, drag or resize tasks, or react to timeline events.
license: MIT
compatibility: Browser environments only
metadata:
  author: iyulab
---

# @iyulab/dimension-timeline

A timeline whose lanes come from data, not from a fixed row model. Each task carries values for one or more
**dimensions**; the viewer picks the active dimension and the element draws one context per value, stacking tasks
into extra lines only where they overlap.

## Install

```bash
npm install @iyulab/dimension-timeline
```

Importing the package registers `<d-dimension-timeline>` (and its inner `d-*` parts). `lit` is a dependency.

## Minimal use

```html
<d-dimension-timeline id="timeline" style="height: 480px"></d-dimension-timeline>

<script type="module">
  import { ArrayDataSource } from '@iyulab/dimension-timeline';

  const timeline = document.getElementById('timeline');
  timeline.dataSource = new ArrayDataSource([
    { id: 't1', start: new Date('2026-10-01T09:00'), end: new Date('2026-10-01T12:00'),
      dimensions: { project: 'A', worker: 'Kim' }, label: 'Assembly' },
  ]);
  timeline.dimensions = [
    { key: 'project', label: 'Project' },
    { key: 'worker', label: 'Worker' },
  ];
  timeline.activeDimension = 'project';
  timeline.scale = 'hour';
</script>
```

Give the element a height through its container or style. Set `dataSource` and `dimensions` before expecting content.

## React

`@iyulab/dimension-timeline/react` exports `DimensionTimelineReact`, the element wrapped with `@lit/react` (`react` and `@lit/react` are
optional peers, needed only for this subpath). Object and boolean props go to the element as properties, and every event in
`TimelineEventMap` is an `onXxx` prop whose `detail` is typed (`onTaskSelect`, `onTaskMove`, `onTaskResize`, `onTaskHover`,
`onTaskDblclick`, `onTaskDeleteRequest`, `onDimensionChange`, `onDimensionValueClick`, `onBoundaryReached`, `onDragStart`, `onDrag`,
`onDragEnd`, `onCanvasDblclick`).

```tsx
import { DimensionTimelineReact } from '@iyulab/dimension-timeline/react';

<DimensionTimelineReact
  dataSource={dataSource}
  dimensions={dimensions}
  activeDimension="worker"
  tasksDraggable={false}
  onTaskSelect={(e) => setSelected(e.detail.task.id)}
/>
```

## Data model

```ts
type Task<T = unknown> = {
  id: string;
  start: Date;
  end: Date;
  dimensions: Record<string, string | string[]>; // dimension key -> value(s)
  label?: string;
  color?: string;
  status?: 'pending' | 'in-progress' | 'completed' | 'cancelled';
  progress?: number;                              // 0-100
  baseline?: { start: Date; end: Date };          // reference interval (plan / promise / booking), drawn as an outline under the bar
  metadata?: T;
};

type Dimension = { key: string; label: string; icon?: string; values?: { key: string; label: string; color?: string }[] };
```

Rows stand in the order of `values`; a value that is not listed follows by name, and tasks without a value come last. Only values that
have tasks get a row; `showEmptyRows` gives every listed value one.

A dimension is an attribute of the data, not a structure: do not give the lanes meaning of their own.

`baseline` compares an interval against a reference (planned vs actual, promised vs taken, booked vs used) inside one bar. It does not give
lanes a meaning: the lane layout also counts the baseline, so a baseline never overlaps a task on the next row. Colour: `--timeline-task-baseline`.

## Data sources

`dataSource` takes any object implementing `DataSource<T>` (`query`, `getById`, `getByIds`, `getInRange`, `add`,
`addBulk`, `update`, `delete`, `deleteBulk`, `subscribe`, `getDimensionValues`, `count`, `getTimeRange`, `dispose`).
`ArrayDataSource` is the in-memory implementation. Change tasks through the data source rather than by editing task
objects, so subscribers are notified.

## Properties

| Property (attribute) | Type | Default | Purpose |
|---|---|---|---|
| `dataSource` | `DataSource<T> \| null` | `null` | Where tasks come from |
| `dimensions` | `Dimension[]` | `[]` | Dimensions the viewer can group by |
| `activeDimension` (`active-dimension`) | `string` | `''` | Dimension key currently grouping the view |
| `scale` | `TimeScaleUnit` | `'day'` | `'10min' \| '30min' \| 'hour' \| '6hour' \| '12hour' \| 'day' \| 'week' \| 'month'` |
| `zoomable` / `pannable` | `boolean` | `true` | Zoom and drag panning |
| `tasksDraggable` (`tasks-draggable`) / `tasksResizable` (`tasks-resizable`) | `boolean` | `true` | Move / resize tasks by pointer |
| `taskHeight` (`task-height`) / `taskGap` (`task-gap`) | `number` | `32` / `4` | Line height and gap in px |
| `rowPaddingTop` (`row-padding-top`) / `rowPaddingBottom` (`row-padding-bottom`) | `number` | `0` / `32` | Room above the first and below the last line of a row in px |
| `renderRowLabel` | `(row) => unknown` | `null` | Draws a row's name: gets `{ key, label, color, count }`, returns a lit template or an element. Called for the rows on screen; style with `::part(row-label)` |
| `snapMinutes` (`snap-minutes`) | `number` | `0` | Step a dragged time goes to; `0` follows the zoom |
| `snapDate` | `(date, { task, mode, edge, dimensionValue }) => Date` | `null` | Where a dragged time belongs, when a step is not the rule |
| `canDropInRow` | `(task, dimensionValue) => boolean` | `null` | Rows a task can be moved to; without it a task stays in its row |
| `resolveDrag` | `(candidate) => DragResolution` | `null` | Corrects, refuses or completes the place under the pointer; see below |
| `paintOverlay` | `(overlay) => void` | `null` | Paints over the bars; see below |
| `template` | `string` | `'default'` | Task template name (register custom ones with `TemplateRegistry`) |
| `timeRegions` | `TimeRegion[]` | `[]` | Shaded spans: `'holiday' \| 'work-shift' \| 'break' \| 'custom'`, optionally recurring |
| `foldedTimes` | `{ start: Date; end: Date }[]` | `[]` | Stretches the axis leaves out (nights, days off): ticks, bars and drags go over them, and a line stands at each seam. List every one in the period shown. A moved task keeps its elapsed length — use `resolveDrag` to count working time |
| `loading` | `boolean` | `false` | Shows the loading state |
| `locale` / `labels` | `string` / `Partial<TimelineLabels>` | `''` / `{}` | Built-in wording; see below |
| `hideDimensionDropdown` (`hide-dimension-dropdown`) | `boolean` | `false` | Hide the built-in dimension picker when the app has its own |
| `realtimeInterval` (`realtime-interval`) | `number` | `60000` | Now-marker refresh in ms |

Methods: `selectTask(id)`, `scrollToDate(date, position?)`, `scrollToTask(id, position?)`, `scrollToDimensionValue(value)`,
`setScale(scale)`, `setActiveDimension(key)`, `refresh()`, `refreshTheme()`. `selectTask(id)` sets the selection without raising
`timeline-task-select`, and `scrollToTask(id)` only scrolls (to the task's start and, when it is out of view, to its row; `'nearest'` moves only when the start is out of view) — the event is for the user's own selection.

## Events

`CustomEvent`s raised on the element. Type them with the exported `Timeline*Detail` interfaces.

| Event | `detail` |
|---|---|
| `timeline-task-select` | `{ task, previousTask, dimensionValue }` - the user selected a task (not raised by `selectTask()` / `scrollToTask()`) |
| `timeline-task-dblclick` | `TimelineTaskDoubleClickDetail` |
| `timeline-task-hover` | `TimelineTaskHoverDetail` - the pointer entered a task (not listed in the manifest: the inner canvas raises it) |
| `timeline-task-move` (cancelable) | `{ task, originalStart, originalEnd, newStart, newEnd, originalDimensionValue, newDimensionValue, followers }` |
| `timeline-task-resize` (cancelable) | `{ task, originalStart, originalEnd, newStart, newEnd, edge: 'start' \| 'end', followers }` |
| `timeline-task-delete-request` | `{ taskId }` - the Delete key on a selected task; the element deletes nothing itself |
| `timeline-drag-start` / `timeline-drag` / `timeline-drag-end` | `TimelineDragStartDetail` / `TimelineDragDetail` / `{ task, mode, cancelled }` |
| `timeline-dimension-change` | `{ previousDimension, newDimension }` |
| `timeline-dimension-value-click` | `{ dimension, value, label }` |
| `timeline-canvas-dblclick` | `TimelineCanvasDoubleClickDetail` |
| `timeline-boundary-reached` | `{ direction, currentStart, currentEnd }` - the viewport hit the edge of the loaded range |

After a move or resize the element writes the new `start` and `end` to the data source with `update()`. To veto or
replace that (validation, a server round trip), call `event.preventDefault()` on `timeline-task-move` or
`timeline-task-resize` and persist the change yourself.

## A board people plan on

```js
timeline.snapMinutes = 15;
timeline.canDropInRow = (task, machine) => machinesFor(task).has(machine);   // drag between rows
timeline.resolveDrag = ({ task, start, end, dimensionValue }) => {
  if (start < earliest(task)) return { start: earliest(task), end: new Date(+earliest(task) + (+end - +start)) }; // correct it
  if (isClosed(dimensionValue, start)) return false;                          // refuse it: the bar stays where it was
  return { followers: later(task).map(({ id, by }) => ({ id, start: by.start, end: by.end })) }; // carry others along
};
timeline.paintOverlay = ({ ctx, taskRect, resolveColor }) => {                 // a line between two bars
  const [a, b] = [taskRect('cut'), taskRect('fold')];
  if (!a || !b) return;
  ctx.strokeStyle = resolveColor('var(--u-border-color-strong)');
  ctx.beginPath();
  ctx.moveTo(a.x + a.width, a.y + a.height / 2);
  ctx.lineTo(b.x, b.y + b.height / 2);
  ctx.stroke();
};
```

- `resolveDrag` runs on every step of a drag, after snapping. Give all followers each time: one that is left out goes back. Followers are
  drawn where they are going, come in `followers` of the move, resize and drag events, and are saved together with the task.
- Moving keeps the length of a task: the start is snapped and the end follows.
- The rows keep their height during a drag. On a drop in another row the task's value of the active dimension changes; a task with several
  values trades only the one it left.
- Dragging works up to the scale `maxEditScale` (default `hour`): one of `10min`, `30min`, `hour`, `6hour`, `12hour`, `day`, `week`, `month`.
  Zoomed out further, a task can only be selected.
- `paintOverlay` gets canvas coordinates: `dateToX(date)`, `rowRect(value)`, `taskRect(id, value?)` — a dragged bar and its followers are
  where they are going — and `drag`. Set a new function to repaint when the app's own data changes.

## Wording and locale

Built-in wording defaults to English. Set `locale="ko"` for the bundled Korean, or leave `locale` empty to follow the
nearest ancestor's `lang`. Add a locale with `registerTimelineLabels('ja', { select: '...' })`; override single keys
for one instance with `timeline.labels = { dimension: 'Group by' }`. `labels.unassigned` names the lane of tasks that have no
value for the active dimension.

## Styling

Style it through CSS custom properties set on `d-dimension-timeline`: sizes such as `--time-axis-height`, and colours
grouped by area prefixes such as `--timeline-*`, `--time-axis-*` and `--context-*`. Every property has a fallback, so
nothing needs to be set. The full list is in the package `README.md`.

The canvas colours (bar per status, grid, now line, background) follow the app theme the same way: each is read as
`--timeline-*` knob, then the `@iyulab/components` token, then a built-in colour — for example `--timeline-canvas-bg`,
`--timeline-task-completed-bg`, `--timeline-now-marker`. They are resolved inside the element (`var()` chains and `light-dark()` work)
and re-resolved when the document root's `class` / `style` / `data-*` or `prefers-color-scheme` changes. If you change a variable on
another ancestor, call `refreshTheme()` (or `refresh()`). A task's `color` may be such an expression too (`var(--u-danger-color)`).

## Lanes on a time axis — `<d-time-lanes>`

A second element in the same package, for when the rows are known and mean something (a machine, a record, one
order) and the picture has to be read by everyone: it is drawn in the DOM, every segment is a button with its own
accessible name, and arrow keys move between segments. It lays out what it is given and knows no calendar — days,
shifts and weekends arrive as ticks and bands.

```html
<d-time-lanes id="route" label="Route of the order" label-placement="around" stack-below="520"></d-time-lanes>

<script type="module">
  import '@iyulab/dimension-timeline';

  const route = document.getElementById('route');
  route.summary = 'Proof took 2 days, printing is on day 2 of 3.';
  route.axis = { start: 0, end: 16, ticks: [{ at: 0, label: 'Oct 14' }, { at: 8, label: 'Oct 22' }] };
  route.lanes = [{ id: 'order' }];
  route.segments = [
    { id: 'proof', lane: 'order', start: 0, end: 2, label: 'Proof', caption: '2 days' },
    { id: 'print', lane: 'order', start: 5, end: 8, label: 'Print', caption: 'day 2', progress: 0.5, current: true },
    { id: 'bind', lane: 'order', start: 8, end: 12, label: 'Bind', shape: 'outline' },
  ];
  route.markers = [{ id: 'today', at: 6.5, label: 'Today' }, { id: 'due', at: 14, label: 'Due', tone: 'danger', dashed: true }];
  route.bands = [{ id: 'slack', start: 12, end: 14, kind: 'slack', label: '2 days to spare' }];
</script>
```

| Property | Type | Default | What it is |
|---|---|---|---|
| `label` | `string` | `''` | Accessible name of the element |
| `summary` | `string` | `''` | One sentence saying what the picture shows; the element's description |
| `axis` | `LaneAxis` | `{ start: 0, end: 1 }` | `start`, `end` (numbers or dates), `ticks`, and `fold` to leave a daily stretch out |
| `lanes` | `Lane[]` | `[]` | Rows: `id`, `label`, `caption`, `group` |
| `tracks` | `LaneTrack[]` | `[]` | Tracks every lane has, top to bottom (`id`, `size` in px); omitted, one track |
| `segments` | `LaneSegment[]` | `[]` | Bars: `lane`, `start`, `end`, `track`, `shape`, `tone`, `progress`, `overrunAt`, `slim`, `value`, `label`, `shortLabel`, `caption`, `name`, `description`, `inert` |
| `markers` | `LaneMarker[]` | `[]` | Points in time: a `line` (default), a `pin` or a `diamond`; `label`, `flag`, `tone`, `dashed`, `behind` (the line runs behind the bars). A pin with `track` stands in that track's row (an events row over the bars); with `description` it takes focus and shows it |
| `bands` | `LaneBand[]` | `[]` | Stretches behind the bars: `off`, `past`, `window`, `slack`, `clash`, `unknown`, `idle` (nothing planned: a block in the row of the bars, in its `tone`, with its label) |
| `highlight` | `string[] \| null` | `null` | Segment ids to keep at full strength; the others dim |
| `labelPlacement` (`label-placement`) | `'inside' \| 'around'` | `'inside'` | Text in the bar, or the label above and the caption below it |
| `labelLines` (`label-lines`) | `1 \| 2` | `1` | `2`: the caption stands under the label, for bars tall enough (`--d-lanes-bar-size`); the caption is cut to the bar |
| `labelOverflow` (`label-overflow`) | `'hide' \| 'below'` | `'hide'` | A label that fits no way in its bar: left out, or written under the bar |
| `axisEdge` (`axis-edge`) | `'top' \| 'bottom'` | `'top'` | Where the tick labels sit |
| `stackBelow` (`stack-below`) | `number` | `0` | Below this width a single lane is drawn as a list; `0` never |
| `wrapBelow` (`wrap-below`) | `number` | `0` | Below this width every lane puts its header and end cell on one line over a full-width plot; `0` never |
| `currentLane` (`current-lane`) | `string \| null` | `null` | The lane drawn as the current one, read as `aria-current` |
| `stickyAxis` (`sticky-axis`) | `boolean` | `false` | The axis header stays at the top of the box the element scrolls in |
| `valueText` | `((t: number, edge: 'start' \| 'end') => string) \| null` | `null` | How a handle's value is read, told which handle; default the number, or `YYYY-MM-DD` on a date axis. A band over whole days ends where its last day ends — read the end as `t - step` |

- **Names.** A segment's accessible name is `name`, or else its `label`, `caption` and `note` joined. Give `name` when the
  bar shows no text (a slim bar, a bucket with `value`). `description` is read after the name and shown in a tip on hover
  and focus. A segment with `inert: true` is decoration (a plan outline): not focusable, not in the accessibility tree.
- **Text that does not fit.** Inside a bar the `label` gives way to `shortLabel`, then to nothing; the tip then says what
  the bar is. With `label-overflow="below"` the label is written under the bar instead, from the bar's start — unless it
  would run into the label written before it or past the end of the lane, and then the tip names the bar as before.
- **Tones** are `neutral`, `accent`, `now`, `success`, `warning`, `danger`, `muted`; **shapes** are `fill`, `outline`,
  `dashed`, `hatched`. State is never carried by colour alone: use a shape, `progress`, or a label with it.
- **Events**: `item-focus` (`{ kind, id }`, or `null` when the pointer or focus leaves), `segment-activate` (`{ id }`),
  `lane-activate` (`{ id }` — a click on a lane that is not on a control or a segment) and `band-change` (`{ id, start, end }`).
- **A range the user sets.** Give one band that spans every lane `editable: true` (with `minSpan`, `maxSpan`, `startName`,
  `endName`): two handles stand on the axis, each a slider moved by dragging, the arrow keys (one `axis.snap` step), Home and
  End. The element never moves the band itself — answer `band-change` by setting `bands` again. Escape during a drag asks for
  the range it started from. Their numbers are read in steps from the axis start; `valueText` gives the words.
- **Keys**: Tab enters once; Left and Right move along a lane, Up and Down to the nearest segment of the next lane, Home
  and End to the ends of the lane, Enter or Space activates.
- **Slots**: `corner`, `axis-end`, `head-{laneId}`, `end-{laneId}`, `detail-{laneId}`, `empty`. Arrow keys pressed in a
  control in a slot stay with it.
- **Styling**: `--d-lanes-bar-size`, `--d-lanes-slim-size`, `--d-lanes-track-gap`, `--d-lanes-lane-padding`,
  `--d-lanes-bar-radius`, `--d-lanes-under-space`, `--d-lanes-head-width`, `--d-lanes-lane-rule`, `--d-lanes-now-color`,
  `--d-lanes-current-bg`, `--d-lanes-current-mark`, `--d-lanes-axis-bg`; parts `window` and `handle`; colours follow the
  `@iyulab/components` tokens when they are present and fall back to built-in ones.
- The scale is exported for an app that draws beside the element: `createLaneScale(axis)`, `laneBox(scale, start, end)`.
- It does not select, move or resize segments yet. React: `TimeLanesReact` from `@iyulab/dimension-timeline/react`
  (`onLaneActivate`, `onBandChange` among its events).

## Machine-readable reference

The element surface is also published as a Custom Elements Manifest: the file named by the `customElements` field of this package's `package.json` (`dist/custom-elements.json`). It lists every element's attributes, properties, events (with the type of their `detail`), slots, CSS parts and CSS custom properties, generated from the source at build time. Read it instead of parsing the source when you need the exact surface of an element.
