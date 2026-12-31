# Changelog

## [Unreleased]

### Added

- **Two lines in a bar of `<d-time-lanes>`** — `label-lines="2"` sets the caption under the label. The bar shows its label when the label alone
  fits, and cuts the caption. On work under way the words stand after the part that is done, and the rest is a flat, lighter paint.
- **`LaneBand.kind: 'idle'`** — a stretch where nothing is planned, drawn as a block in the row of the bars with its label and tone.
- **`LaneSegment.flagged: 'warning'`** — an outline in the warning tone for the one to look at, such as the work another lane waits for.
- **`LaneMarker.behind`** — a line that runs behind the bars and leaves their words whole.
- **`scrollToTask(id, position)`** takes `'start'`, `'center'` (as before), `'end'` or `'nearest'`. `'nearest'` leaves the view alone when the
  task's start is already in it — for a list beside the timeline that picks the task to look at.

### Fixed

- **The stripes of `<d-time-lanes>` show in Firefox** — work that waits (`hatched`), slack and the lighter rest of a bar. Firefox lost most
  stripes of a repeating gradient whose colour is made with `color-mix()`, and a waiting bar was a flat grey.
- **The flag of a marker is no taller than its row**; a scrolling parent cut two pixels off its top.
- **A muted tick of `<d-time-lanes>` can be read.** It was drawn at 60% opacity, a contrast of 2.5:1; it now keeps the colour of the other
  ticks and is set apart by its regular weight.
- **`scrollToTask(id)` brings the task's row into view as well.** It only moved the time axis, so a task in a row below the fold stayed
  out of sight. A row that is already in view stays where it is.

## [0.11.0] - 2026-12-30

### Added

- **Rows follow the order of `dimensions[].values`.** A value that is not listed comes after them by name, and tasks without a value stay
  last unless `values` lists them (`(none)`). A dimension without `values` keeps the order by name. **Changes the order** where an app gave
  `values` for the names only — give them in the order the rows should have.
- **`rowPaddingTop` and `rowPaddingBottom`** set the room above and below the bars of a row (0 and 32px, as before).
- **`showEmptyRows`** (`show-empty-rows`) gives every value of `dimensions[].values` a row, also without tasks — an idle machine is where a
  plan drops the next job.
- **`renderRowLabel`** draws a row's name with the app's own template or element. The list draws only the rows on screen, so
  hundreds of rows scroll smoothly; the parts `row`, `row-label` and `row-count` can be styled from outside.
- **A drag the app takes part in.** `snapMinutes` or `snapDate` decide where a time belongs; `canDropInRow` lets a task move to another
  row; `resolveDrag` corrects or refuses the place under the pointer and names the tasks that move along. Those are drawn where they are
  going, listed as `followers` in the events, and saved together.
- **`foldedTimes`** leaves stretches out of the axis — nights, days off. Ticks, grid, bars and drags go from one evening to the next morning,
  with a line at the seam. `TimeScale.setFoldedTimes()` does the same for code that uses the scale alone.
- **`paintOverlay`** paints over the bars, with the places of times, rows and tasks — a line between two bars, a hint during a drag.
- **`<d-time-lanes>` can be chosen from, not only read.**
  - **An editable band** (`LaneBand.editable`, spanning every lane) gets two handles on the axis, each a slider: drag it,
    or move it with the arrow keys (one `axis.snap` step), Home and End. It stops at `minSpan` and `maxSpan` and at the
    ends of the axis. The element does not move the band — it fires `band-change` (`{ id, start, end }`) and draws what the
    app gives back; Escape during a drag asks for the range the drag started from. The handles are named by `startName` and
    `endName`, and `valueText` says how their values are read.
  - **The current lane**: `current-lane` draws a lane as the current one, with a mark at its start, and reads it as
    `aria-current`. A click on a lane that lands on no control and no segment fires `lane-activate` (`{ id }`).
  - **`sticky-axis`** keeps the axis header at the top of the box the element scrolls in, and the **`axis-end`** slot heads
    the column of end cells.
  - **`wrap-below`**: below that width, every lane puts its header and its end cell on one line over a plot of the whole
    width.
  - Arrow keys pressed in a control the app put in a slot stay with that control.

### Changed

- **Words around the bars follow the bar** (`label-placement="around"`): the caption of a `warning` or `danger` segment
  takes that colour, as an overrun already did, and a `muted` segment — what has not come yet — has a quieter name.
- **The stacked list says as much as the lane**: a row carries the segment's `note` after its caption, the colour of an
  overrun, a warning or a danger, and a quieter name for a `muted` segment.

### Fixed

- **Moving a task keeps its length.** Both ends were snapped on their own, so a task that did not start and end on a step
  became longer or shorter when it was moved.
- **A press without a move is not a move.** It raised `timeline-task-move` with the times the task already had, and wrote them.
- **The list of rows follows a change of the data.** After a task was changed, added or removed in the data source, the names on the left
  stayed those of the first load.
- **`maxEditScale` with a word that is no scale turned dragging off without a word.** It warns and reads as `hour`; the type lists the scales.
- **`timeline-canvas-dblclick` says which row was double-clicked** when no bar is there; `dimensionValue` was always `null`.
- **Marker labels and band words in a tone can be read.** `success`, `warning` and `danger` wrote their words in the colour of
  the fill — amber on white was about 2:1. They take the text step of the same tone now (4.5:1 or more, light and dark); lines,
  pins and hatching keep the fill colour.
- **With labels around the bars, a slack band and a pin without a track stand in the row of the bars**, not above it, and a
  second line under a bar (`note`) keeps clear of the axis.
- **In forced colours, words outside the bars are read in the system text colour.** They kept the page's own ink, which can
  be invisible on the colours the user chose.
- **Both elements are laid out under a strict content security policy.** Bars, ticks, markers, the time axis and the rows of
  the dimension list got their place from `style` attributes, which `style-src 'self'` refuses; they are set as properties
  now, so a page needs no `'unsafe-inline'` for them.

## [0.10.0] - 2026-12-23

### Added

- **`<d-time-lanes>`: `--d-lanes-text-size` sets the size of the words in the picture** — segment labels inside, under and
  around the bars, marker labels and bands. A dense picture can use the size of its ticks. Unset, nothing changes.

## [0.9.0] - 2026-12-16

### Added

- **A pin can stand in a track of its own.** `LaneMarker.track` puts a pin or diamond in that track's row — an events
  row over the bars. Without it a pin sits on the first track, as before.

## [0.8.0] - 2026-12-10

### Added

- **`<d-time-lanes>` — lanes on a time axis, drawn in the DOM.** Rows that mean something (a machine, a record, one order)
  hold segments in tracks, with markers (now, due, an event) and bands (time off, a window, slack) over them. Every segment
  is a button with its own accessible name, arrow keys move between them, and the element is a named group whose `summary`
  is its description. Segments take a shape (`fill`, `outline`, `dashed`, `hatched`), a tone, progress, an overrun point, a
  slim form and a bucket `value`; the axis is plain numbers or dates, can fold a daily stretch away (`fold`), and knows no
  calendar — days, shifts and weekends arrive as ticks and bands. A bar too narrow for its label falls back to
  `shortLabel`, then to nothing, and says what it is on hover and focus — or, with `label-overflow="below"`, is named
  under the bar where there is room. With `stack-below`, a single lane narrower than
  that width becomes a list. This is the read layer: `item-focus` and `segment-activate` are the only events, and nothing
  is selected or moved yet. The scale is exported on its own (`createLaneScale`, `laneBox`, `placeMarkerLabels`).

### Fixed

- **The timeline mounts where `ResizeObserver` is missing** (a test DOM such as jsdom). It threw a `ReferenceError` while
  connecting and again after its first render; it now renders and does not follow size changes there.

## [0.7.0] - 2026-12-07

### Fixed

- **The sample data's bar colors carry their white label.** `DataSourceFactory.createSampleData` drew its bars in colors as light as amber and lime, where the white label read 2.1:1 to 2.5:1; its palette is now the darker shades of the same eight hues, every one at least 4.5:1 against white. Only the generated sample changes; a task's own `color` is drawn as given.
- **Task bars move with the axis when the zoom buttons are used.** The zoom-in and zoom-out buttons rescaled the time axis
  but left every bar at the position and width it had at the previous zoom, so bars no longer lined up with their times
  (Ctrl+wheel zoom already laid them out again). Both paths now lay the bars out after the scale changes.

### Changed

- **A week cell on the axis's top row is named by its first day, not by its month.** At the day scale the top row holds
  weeks; a week that starts on Nov 30 and runs into December was labelled `Nov 2026` (`2026년 11월`), so days in December sat
  under November. It now reads `Week of Nov 30, 2026` (`2026년 11월 30일 주`). The month scale's top row is unchanged. Apps
  that pass their own `labels.axisLabel` are not affected.

## [0.6.0] - 2026-11-29

### Fixed

- **The text on a task bar is readable at rest and on hover, in every status.** White labels sat on fills as low as 2.1:1
  — the pending and cancelled bars were drawn faded (opacity 0.8 and 0.6) and a hovered bar lightened every state further.
  States are told apart by colour only, a hovered bar gets a thicker border, and each state's label takes the colour paired
  with its fill (`--u-info-txt-color`, `--u-success-txt-color`, `--u-danger-txt-color`). Pending bars use
  `--u-neutral-600` with a `--u-neutral-700` border (was 500 and 600). To keep the faded look, set `opacity` on the state in
  the template's style configuration. The bar being dragged is still drawn translucent, so what lies under it stays
  visible.
- **The baseline outline stands out from the canvas.** It reads `--u-neutral-600` (was 500, under 3:1 against the canvas
  background).

### Changed

- **Without the `@iyulab/components` token sheet the default colours are now that sheet's light values**, the same colours an
  app with the sheet already sees: the canvas background is `#F5F5F5` (was white), grid lines and the context divider
  `#EEEEEE` / `#E0E0E0`, the now marker and the selection line `#D32F2F`, the selected border `#1565C0`, and the task bars
  `#1976D2`, `#757575`, `#2E7D32` and `#D32F2F`. Apps that set `--timeline-*` or `--u-*` variables see no change. To keep an
  old colour, set its `--timeline-*` variable.

## [0.5.0] - 2026-11-25

### Fixed

- **The zoom buttons show their icons.** The `+` and `−` were filled paths that are just lines, so they enclosed no area and
  drew nothing: the buttons looked empty. They are stroked now.
- **The top row of the time axis keeps its text on screen when a cell is wider than the viewport.** With `scale="hour"` a day cell is
  2,880px wide; only its left edge was clipped to the viewport, so the centred text sat far off screen. The cell is clipped to the
  visible range on both sides.
- **The left list has exactly the lanes the canvas draws.** A value defined in `dimensions[].values` that no task uses used to add a row
  on the left only, which stacked its label on top of another row. `dimensions[].values` now only names (and colours) the lanes that
  have tasks; with no tasks at all the defined values still show as the list to pick from.
- **Mounting the element where `canvas.getContext('2d')` returns `null`** (DOM-emulating test environments) no longer throws
  `Cannot read properties of null (reading 'clearRect')`. Nothing is drawn there.

### Added

- **`@iyulab/dimension-timeline/react` — a React entry.** `DimensionTimelineReact` is the element wrapped with `@lit/react`: object and
  boolean props are passed to the element as properties, and every name in `TimelineEventMap` is an `onXxx` prop whose `detail` is typed
  (`onTaskSelect`, `onTaskMove`, `onTaskResize`, `onTaskHover`, `onTaskDblclick`, `onTaskDeleteRequest`, `onDimensionChange`,
  `onDimensionValueClick`, `onBoundaryReached`, `onDragStart`, `onDrag`, `onDragEnd`, `onCanvasDblclick`). A compile-time check fails the
  build when the event map gains a name this list lacks. `react` and `@lit/react` are optional peer dependencies, needed only for this
  subpath.
- **`labels.unassigned` names the lane of tasks that have no value for the active dimension** (English `Unassigned`, Korean `미지정`).
  That lane used to be a row named `(none)` on the canvas with no row on the left; it now has both, and the name follows `locale` and
  `labels` like the other wording. `NO_DIMENSION_VALUE` is the key that lane groups under.

- **`Task.baseline` — a reference interval drawn with the bar.** A task can carry `baseline: { start, end }` (planned vs actual, promised vs
  taken, booked vs used). The default template draws it as an outline under the bar (`--timeline-task-baseline`, or
  `TaskStyleConfig.baseline`), the layout counts the union of the bar and its baseline when it assigns rows — so a baseline never overlaps
  a task on the next row — and `LayoutedTask.baseline` gives its pixel range (`{ x, width }`) to custom templates. The baseline is not
  hit-tested and is not dragged with the bar.
- **The canvas follows the app theme.** Every colour painted on the canvas is now a CSS colour expression read as `--timeline-*` knob
  → `@iyulab/components` token → the previous built-in colour: the background (`--timeline-canvas-bg`), grid lines, the now line, row
  stripes, context dividers, the selection line, and the task bars per status (`--timeline-task-{bg,border,text}`,
  `--timeline-task-{pending,in-progress,completed,cancelled}-{bg,border,text}`, `--timeline-task-selected-border`). The expressions are
  resolved inside the element (`var()` chains, `light-dark()` and modern colour functions work) and re-resolved when the document root's
  `class`, `style` or `data-*` change or `prefers-color-scheme` flips; for a variable changed on another ancestor call
  `refreshTheme()` (also done by `refresh()`). `Task.color` and `TaskStyleConfig` colours may be such expressions, and
  `RenderContext.resolveColor` lets a custom template resolve them. With no knob and no token the colours are the same as before; where
  the tokens exist the bars, grid and now line follow them.

### Changed

- **The optional peer `@iyulab/components` now starts at `>=2.0.0`** (was `>=1.49.0`): the canvas background reads `--u-canvas-bg-color`, which that package defines from 2.0.0. Without it the canvas still falls back to its built-in white, so nothing breaks on an older install; the floor only states where the tokens are all defined.
- **Selecting from code no longer raises `timeline-task-select`.** `selectTask(id)` sets the selection quietly and `scrollToTask(id)`
  only scrolls — it no longer selects. The event is raised when the user selects (pointer press on a task). An app that updates its own
  state from the event and then calls `selectTask` no longer gets the event back. Code that relied on `scrollToTask` to select calls
  `selectTask(id)` as well; code that relied on `selectTask` to raise the event handles the state change where it makes it.

## [0.4.0] - 2026-11-18

### Added

- **`custom-elements.json` — a Custom Elements Manifest for every element.** The package ships `dist/custom-elements.json`
  (`@iyulab/dimension-timeline/dist/custom-elements.json`, declared in the `customElements` field of `package.json`) so editors,
  documentation tools and AI agents can read each element's attributes, properties, events and CSS parts without
  parsing the source. It is generated at build time (`npm run analyze`) and lists the events an element raises through
  `emit()` with a literal name. The five elements' class descriptions replace the placeholders and carry the tag name
  (`@customElement d-…`), which the analyzer needs because these elements are registered through `static define(name)`.
- **An agent skill (`skills/iyulab-dimension-timeline/SKILL.md`).** The package now ships the same kind of short usage guide as the other
  element packages: the data model, the properties and methods, the events with their `detail` shapes (including which ones can be
  cancelled), data sources, wording and locale, and a pointer to the Custom Elements Manifest.

### Removed

- **`InteractionManager`, `InteractionConfig` and `SelectionState` are no longer exported.** The element never used them (its drag and
  selection handling is its own), and the cross-dimension drag they sketched was never connected. Nothing in this package, its
  tests or its demo referred to them.
- **`cross-dimension-move` (`crossDimensionMove`) is gone from `<d-dimension-timeline>`.** The element never read it: dragging a task
  moved it in time only, `timeline-task-move`'s `newDimensionValue` always equalled `originalDimensionValue`, and the data source
  received `start` and `end` only. Setting the attribute had no effect, so removing it changes no behaviour.
- **Eight names are gone from `TimelineEventMap`, with their detail types** — `timeline-task-contextmenu`, `timeline-dimension-filter`,
  `timeline-view-change`, `timeline-zoom`, `timeline-scale-change`, `timeline-canvas-click`, `timeline-context-toggle` and
  `timeline-context-drop` (`TimelineTaskContextMenuDetail`, `TimelineDimensionFilterDetail`, `TimelineViewChangeDetail`,
  `TimelineZoomDetail`, `TimelineScaleChangeDetail`, `TimelineCanvasClickDetail`, `TimelineContextToggleDetail`,
  `TimelineContextDropDetail`). Nothing raised them, so a listener typed through the map waited for an event that never came. A test
  now fails when the map lists a name no `emit()` call raises. Types only; nothing changes at runtime.

### Fixed

- **A double-click reaches your listener once.** `timeline-task-dblclick` and `timeline-canvas-dblclick` arrived twice per double-click: the
  inner canvas raised the event across the shadow boundary and the element raised it again under the same name, so a handler (open an
  editor, create a task) ran twice, and the second `timeline-canvas-dblclick` had no `date`. Parts now keep their events inside the
  element, so the page sees only what the element raises. The same boundary stops the parts' unprefixed `dimension-change`,
  `dimension-value-click`, `dimension-filter`, `context-toggle` and `context-drop` and the canvas's `timeline-canvas-mousemove`,
  `timeline-canvas-mousedown`, `timeline-task-mousedown` and `timeline-canvas-resize` from reaching the document — none was documented.
  `timeline-task-hover` still reaches the page.
- **`timeline-task-delete-request` and `timeline-boundary-reached` are typed on the element.** The element has always raised both
  (the Delete key on a selected task; the viewport reaching the edge of the loaded range), but `TimelineEventMap` did not list them, so
  `addEventListener('timeline-task-delete-request', e => …)` gave `e` the plain `Event` type and `e.detail` did not compile. They now
  carry `TimelineTaskDeleteRequestDetail` (`{ taskId }`) and `TimelineBoundaryReachedDetail`. Types only; nothing changes at runtime.
- **The row groups are ordered by the element's locale, with numbers inside a name read as numbers.** The dimension values that name the rows were ordered with the browser's default string comparison: `Team 10` stood before `Team 2`, and whether Hangul names came before or after Latin ones followed each user's browser language, so the same timeline showed its rows in a different order to two users. The rows now follow the `locale` attribute (or the nearest `lang`), then English, never the browser language: `Team 2` before `Team 10`, case and accents compare as the same letter. Rows that start with an unassigned value still come last.
- **The time axis computes its labels before it draws, and the elements no longer log Lit's «scheduled an update after an update completed».**
  `d-time-axis` derived its labels in `updated()`, so every change of the visible range, scroll offset or scale drew stale labels once and
  then drew again — twice per scroll frame, with the labels one frame late. They are now computed in `willUpdate()`: one draw, current
  labels. Turning `highlight-today` on after it started off, and changing `axisLabel`, also refresh the labels now (neither did). In a development
  build of Lit, mounting a timeline logged the warning for `d-time-axis` and `d-dimension-timeline` in the console of every app;
  the timeline's second draw is inherent (it measures its canvas after the first draw), so that element turns the warning off.



## [0.3.2] - 2026-11-11

### Fixed

- **In a right-to-left page the chrome follows the reading direction and the time axis stays left to right.** The dimension
  selector column and the corner header stand at the start side (the right), the corner header's border faces the time axis,
  the selector's dropdown, its chevron and the selected-value mark sit on the logical start/end sides. Time runs from left to
  right in any page direction — the axis, the canvas, the ticks, the now marker, the scrollbar and the zoom buttons are one
  plot region that keeps physical coordinates, so the arrow keys still pan toward earlier (left) or later (right) time.
  Left-to-right rendering is unchanged.
- **Dimension value names and context labels wrap instead of ending in «…».** In the 200px dimension selector a long
  value name lost its tail with no way to read it.

## [0.3.1] - 2026-10-27

The first release of these changes — the `v0.3.0` tag was made, but its publish job stopped before publishing
(the release workflow ran the browser tests without installing a browser), so 0.3.0 was never on the registry.

### Added

- `locale` — the language of the built-in text. `registerTimelineLabels(locale, labels)` adds a language;
  `resolveLabels(labels, locale)` takes the locale as its second argument.
- Typed `addEventListener` / `removeEventListener` overloads for the `timeline-*` events (`TimelineEventMap`).

### Changed

- README: a section on the CSS custom properties — the size handles with their defaults, the colour handles by area.

- **The built-in text defaults to English** (`DEFAULT_TIMELINE_LABELS`). The Korean text ships with the package and
  is chosen with `locale="ko"`; with `locale` empty, the component follows the nearest `lang` (including the
  document's), so a page with `<html lang="ko">` keeps the Korean text. To keep Korean on a page without `lang`, set
  `locale="ko"`.
- The sample data from `DataSourceFactory` uses English task names.
- Transition durations read `--u-duration-*` (fallbacks 80 / 140 / 220 ms — before: 100 / 150 / 200 ms) and the
  dimension menu reads `--u-layer-floating` (1000) — with the `@iyulab/components` theme loaded, they follow its timing
  and reduced-motion setting.
  `@iyulab/components` (>=1.49.0, the release that added `--u-layer-*`) is an optional peer — nothing changes
  without it.

### Removed

- `TimelineOptions` and `DEFAULT_OPTIONS` — exported but read by nothing; setting them changed nothing. The element's
  properties and the CSS custom properties are the configuration.
- `d-time-axis`'s `height` property — give the element a height in CSS instead (it fills the box it is placed in).

### Fixed

- **The timeline and its context slices keep their borders and backgrounds under a document-wide CSS reset**
  (Tailwind's preflight and the like). `d-dimension-timeline` draws its box on its own container and `d-context-slice`
  on a new `base` part, inside the shadow root where a document rule cannot reach them.
- **The viewport and pointer positions follow the drawn area.** The timeline took its viewport as the host box less a
  fixed 200px selector and 48px time axis, so with `--dimension-selector-width` or `--time-axis-height` changed — or
  just the container's border — the visible range, Ctrl+wheel zoom centre and drag positions were off by the
  difference. Both now come from the task area itself, which is also watched for size changes.
- **The time axis fills its row.** It was drawn 48px tall whatever `--time-axis-height` said; it now takes the row's
  height. `d-context-slice`'s `getTotalHeight()` counts its drawn header (`--context-header-height` and its border)
  instead of a fixed 32px.

- `IntervalTree.delete()` could miss an interval whose start equals another's once the tree had rebalanced, and
  with identical intervals it could remove a different one than the predicate named.
- `CollisionLayoutEngine.layout()` with no tasks reports a `totalHeight` of 0 instead of minus one gap.
- The published package now declares `sideEffects`, so bundlers keep the modules that register the custom elements
  and can tree-shake the rest. The package entry is among them: it imports the registrations for their effect only, and
  a bundler drops such an import inside a module it treats as free of side effects — without the entry declared, an
  app that imported only types and `ArrayDataSource` from the package shipped no `<d-dimension-timeline>` at all. It also declares `engines.node` and ships this changelog.
- Comments inside the component stylesheets are no longer shipped in `dist`.

## [0.2.0] - 2026-10-19

### Added

- `labels` — every string the component draws itself (dimension header, empty-selection text, search name and
  placeholder, empty and no-result text, zoom buttons, scale names, time-axis tick text via `axisLabel`) can be
  overridden; keys not given keep the defaults (`DEFAULT_TIMELINE_LABELS`, Korean). `resolveLabels` merges a partial
  object over the defaults.
- `hide-dimension-dropdown` — hides the built-in dimension picker in the top-left corner, for apps that choose
  `activeDimension` with their own control.
- The zoom buttons now carry an accessible name (`aria-label`), not only a tooltip.

## [0.1.0] - 2026-10-18

First public release.

### Added

- `<d-dimension-timeline>` — places tasks on a time axis grouped by a chosen dimension (project, assignee,
  equipment, …) instead of fixed rows; a lane only breaks when tasks overlap.
- Dimension selector, time axis (hour / day / week / month scales), context slice, and drag / resize editing
  (the demo shows an undo stack built on the edit events).
- `ArrayDataSource` and `DataSourceFactory` for feeding tasks; typed events for selection and edits.
