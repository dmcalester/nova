# nova-date-picker — design spec

Date: 2026-08-14
Status: draft, pending review

Note: `docs/superpowers/specs/` didn't exist in the current working tree
before this file (checked both `work` and `main` — the directory was lost
somewhere in the repo's history, unrelated to this feature). Recreated here
per the project's existing convention (see prior specs referenced in commits
`2506f3a`, `887b9d6`).

## Motivation

Operators dislike GUI-only time entry, but a visual calendar grid genuinely
helps for *browsing/picking a day* — filtering logs by date, jumping to a day
in a pass schedule, cross-checking a typed date — as opposed to composing a
precise instant, which is faster typed. `nova-date-picker` is that browsing
aid: a standalone calendar-grid custom element that can pair with a
`nova-input-date` field (bidirectional sync) or be used entirely on its own,
bound to a bare `Temporal.PlainDate`.

## Scope (MVP)

In scope:
- Standalone calendar grid, `Temporal.PlainDate`-backed
- Optional bidirectional sync with a `nova-input-date` via `for="<id>"`
- Display toggle: Gregorian / ordinal (day-of-year) / both
- `min`/`max` bounds
- Configurable week-start (Monday default)
- Full keyboard support (ARIA APG grid pattern)
- `hotkeys` "jump to today" (`n`), matching the rest of the library's convention

Explicitly deferred (not this iteration):
- Popover/anchor-positioned trigger button, `<dialog>` month/year jump — the
  whole "packaging" layer discussed earlier. This spec is the bare grid only.
- Zone-awareness (a zone-correct "today" marker, etc.)
- Range/multi-date selection
- Arbitrary disabled-date lists (only contiguous min/max)
- Pairing with `nova-input-duration` or `nova-input-temporal-group` — plausible
  future work (a range mode pairing with two group children), not designed here

## Component contract

- Tag: `<nova-date-picker>`
- Extends `HTMLElement` directly — same precedent as `nova-clock` and
  `nova-elapsed` (both `extends HTMLElement`, not `NovaSegmentInputBase` /
  `NovaTemporalInputBase`). There's no text-segment editing model here, so the
  segment-input base classes don't fit; this is the third "display/interactive,
  not text-entry" component in the library, not the sixth segmented input.
- **Not form-associated.** No `name`, no `ElementInternals`, no participation
  in `FormData`. When paired via `for`, the referenced `nova-input-date` is
  the actual form field and already handles that; the picker is purely a
  view/controller on top of it. This is a real simplification versus the
  segmented-input family.
- File: `js/nova-temporal/nova-date-picker.js`

### Attributes

| Attribute | Values | Default | Description |
|---|---|---|---|
| `value` | calendar date string | — | Selected date, e.g. `"2026-02-09"` |
| `for` | element id | — | Id of a `nova-input-date` to sync with, bidirectionally |
| `format` | `gregorian` `ordinal` `both` | `gregorian` | Day-cell display mode |
| `week-start` | `monday` `sunday` | `monday` | First day of the displayed week |
| `min` | calendar date string | — | Earliest selectable date. Out-of-range days stay visible in the grid (dimmed, `aria-disabled`), not hidden — an operator paging through a month should still see it's the 9th, just not a pickable one. Month/year paging is unrestricted; only *selection* is bounded. |
| `max` | calendar date string | — | Latest selectable date. Same visibility/paging rule as `min`. |
| `hotkeys` | boolean | — | Enables `n` (jump to today) |
| `disabled` | boolean | — | Grid is inert, dimmed |
| `readonly` | boolean | — | Grid is visible and focusable but no selection can be made |

### Properties

| Property | Type | Description |
|---|---|---|
| `value` | string | Same as the `value` attribute, kept live |
| `temporal` | `Temporal.PlainDate \| null` | Typed accessor, mirrors the `.temporal` contract convention used elsewhere in the library even though this component doesn't extend `NovaTemporalInputBase` |

### Events

| Event | Detail | Description |
|---|---|---|
| `change` | — | Fires when the selected date changes via user interaction (click or keyboard commit). Bubbles, composed — matches native `<input>` semantics so it's predictable to listen for. |

## Binding model (`for`)

On `connectedCallback`, if `for` is set:
1. Resolve the referenced element by id (document-scoped lookup, not limited
   to light-DOM children — same flexibility as `<label for>`).
2. Read its current `.value`, use it as the grid's initial displayed month
   and selection.
3. Add **both** an `input` and a `change` listener on the referenced input;
   on fire, re-read `.value` and update the grid's display (guarded against
   feedback loops while the grid is writing back). Both are required because
   `nova-input-date`'s event contract is: keyboard edits fire `input` only
   and never `change`; paste fires both; a programmatic `.value =` fires
   neither. A `change` listener alone would miss every keyboard edit, and
   paste's double-fire is harmless since re-reading the same value is a
   no-op.

When the grid's own selection changes (user picks a day):
1. Update the grid's own `value`/`temporal` and dispatch its own `change`.
2. If bound via `for`, write the new value to the referenced input's
   `.value` setter. This routes through the input's own `parseAndSet`,
   so validity/clamping stays owned by the input, not duplicated in the grid.

With no `for` attribute, the grid works purely off its own `value`
attribute/property — this is the standalone use case (e.g. a bare date
filter control with no paired text field), and it's tested as a first-class
scenario, not an incidental side effect of the sync design.

## Display: Gregorian / ordinal / both

The grid is always laid out as a standard month grid (weeks × 7 columns) —
there's no sane way to render a picker without Gregorian month/week structure,
even in ordinal mode. `format` only changes what number is drawn in each cell
and the header:

- `format="gregorian"` (default): cell shows day-of-month (`9`). Header shows
  Gregorian month + year (`February 2026`).
- `format="ordinal"`: cell shows day-of-year, zero-padded (`040`). Header
  still shows Gregorian month + year for navigation context — ordinal dates
  have no native sub-year navigation unit, so anchoring the grid's paging to
  months is a usability compromise, not a format purity one. A small `DOY`
  label near the header clarifies the cell numbers aren't days-of-month.
- `format="both"`: cell shows day-of-month as the primary (larger) number,
  with day-of-year as a smaller corner/subscript badge — e.g. a large `9`
  with a small `040` beneath it. Header unchanged from the above.

Because the underlying value is always a `Temporal.PlainDate`, switching
`format` is purely a re-render — never touches the stored value, and (per the
binding model above) never touches the paired input's own display format
either. A grid in `format="ordinal"` can happily sync with a
`nova-input-date` that's rendering plain calendar digits.

## Keyboard interaction (ARIA APG grid pattern)

Roving tabindex: only the focused/selected cell has `tabindex="0"`, all
others `-1`. Tabbing into the grid lands on the selected date (or today, if
nothing's selected); tabbing out moves to the next focusable element on the
page as normal — there's no popover to trap focus in for this iteration.

| Key | Action |
|---|---|
| `ArrowRight` / `ArrowLeft` | ±1 day |
| `ArrowDown` / `ArrowUp` | ±7 days (one week) |
| `Home` | First day of the visible week (respects `week-start`) |
| `End` | Last day of the visible week |
| `PageUp` / `PageDown` | ±1 month (same day-of-month, clamped) |
| `Shift+PageUp` / `Shift+PageDown` | ±1 year |
| `Enter` / `Space` | Commit the focused date as the selection |
| `n` (if `hotkeys`) | Set to now — select today (UTC calendar day) and move focus to it, same convention as `nova-input-date`'s own now-behavior. Unlike the navigation keys this DOES commit and fires `change`; `n` is a command, not navigation. When `readonly`, or when today is outside `min`/`max`, it navigates without selecting. |

Moving focus (arrows/Home/End/PageUp/PageDown) does **not** commit a
selection or fire `change` by itself — only `Enter`/`Space` (or a mouse
click) commits, consistent with the APG grid-as-picker pattern and avoiding
spurious `change` events while browsing.

`n` is deliberately outside that rule. It is a command key, not a navigation
key, and across this library `n` means "set to now" and sets a value. Making
the picker's `n` move focus only was an inconsistency — it left a bound
`nova-input-date` untouched, so the calendar and the field silently
disagreed.

## Styling

Styles live in an inline constructable `CSSStyleSheet` inside the module,
adopted via `createNovaStyleSheets()` — the same arrangement as
`js/nova-temporal/nova-clock.js`. A light-DOM file under `css/components/`
would not work: a linked stylesheet cannot reach into a shadow root, so the
grid would render unstyled.

The sheet still uses the shared `--input-*` custom properties from
`css/nova-form-controls.css` rather than inventing a parallel token set;
custom properties inherit through the shadow boundary, so page-level theming
continues to apply.

## Testing plan

- `tests/fixtures/nova-date-picker.html` / `tests/integration/nova-date-picker.spec.js`,
  same Playwright pattern as the other components.
- Standalone (no `for`): value round-trip, min/max clamping/rejection,
  keyboard navigation, format switching.
- Paired (`for="..."`): grid→input and input→grid sync in both directions,
  no feedback-loop double-fire, format independence (grid in one format,
  input in another).
- Keyboard: each APG binding above, roving tabindex behavior.
- `disabled`/`readonly` states.

## Open questions for implementation

- Exact DOM structure for the "both" mode's corner badge (CSS-only via a
  `data-`/pseudo-element, or a second text node per cell) — an
  implementation detail, not a contract question; left to the plan/build step.
