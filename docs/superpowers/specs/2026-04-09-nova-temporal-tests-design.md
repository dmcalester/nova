# Nova Temporal Test Suite — Design Spec

**Date:** 2026-04-09
**Status:** Approved

---

## Overview

A Playwright-based test suite for the nova-temporal custom element library. Three test tiers (unit, integration, visual regression) plus a set of edge-case HTML demos that serve as both human-readable stress tests and visual regression sources.

**Goal:** 100% code coverage. V1 focuses on date/temporal data quality — correctness of values in and out of every component, not cosmetic behavior.

---

## Technology

- **Test runner:** Playwright (single tool for all three tiers)
- **Browser:** Chromium (required for native Temporal API — Chrome 137+)
- **Coverage:** Playwright V8 coverage API → c8 report (HTML + lcov)
- **Static server:** Playwright `webServer` config (`npx serve .` on port 3000)

No build system required. Tests import directly from `js/nova-temporal/`.

---

## Directory Structure

```
playwright.config.js

tests/
  fixtures/                        HTML pages loaded by unit + integration tests
    nova-temporal-utils.html         imports nova-temporal.js, exposes utils globally
    nova-date.html
    nova-time.html
    nova-ordinal-date.html
    nova-duration.html
    nova-datetime.html
    nova-temporal-group-range.html
    nova-temporal-group-compute.html
    nova-clock.html

  unit/                            Pure function tests (nova-temporal.js)
    parsing.spec.js
    formatting.spec.js
    arithmetic.spec.js
    conversion.spec.js
    validation.spec.js

  integration/                     Component behavior tests
    nova-date.spec.js
    nova-time.spec.js
    nova-ordinal-date.spec.js
    nova-duration.spec.js
    nova-datetime.spec.js
    nova-temporal-group.spec.js
    nova-clock.spec.js
    form-association.spec.js

  edge-cases/                      Bar-fire demos — browser-openable, served statically
    01-long-labels.html
    02-mixed-date-formats.html
    03-leap-year-boundaries.html
    04-nanosecond-precision.html
    05-zero-and-max-duration.html
    06-min-equals-max.html
    07-enforce-backwards.html
    08-disabled-readonly.html
    09-validation-states.html
    10-cross-family-mixing.html
    11-deep-group-slots.html
    12-paste-chaos.html

  visual/
    snapshots/                     Committed baseline screenshots
    visual.spec.js                 Loads every edge-case page, screenshots each

demos/
  temporal/
    index.html                     Existing demo (unchanged)
```

---

## Playwright Configuration

Three projects in one config:

```js
// playwright.config.js
{
  webServer: { command: 'npx serve .', port: 3000, reuseExistingServer: true },
  projects: [
    { name: 'unit',        testMatch: 'tests/unit/**/*.spec.js' },
    { name: 'integration', testMatch: 'tests/integration/**/*.spec.js' },
    { name: 'visual',      testMatch: 'tests/visual/**/*.spec.js',
                           expect: { toHaveScreenshot: { maxDiffPixels: 10 } } }
  ]
}
```

A shared `baseFixture` in `tests/helpers/coverage.js` starts/stops V8 JS coverage in `beforeEach`/`afterEach` and writes output to `.nyc_output/`.

---

## Unit Tests

Tests run against `nova-temporal-utils.html`, which imports `nova-temporal.js` and exposes all exported functions on `window`. Tests call them via `page.evaluate()`.

**Organized around data contracts, not implementation:**

### `parsing.spec.js`
- Every input format the library claims to accept
- ISO 8601 edge cases: midnight, end-of-day (`23:59:59.999999999Z`), ordinal day 366 (leap) vs 365 (non-leap)
- Duration strings with only some fields: `PT30S`, `P1D`, `PT0S`
- Malformed inputs must return null or throw cleanly — never silently corrupt

### `formatting.spec.js`
- Round-trip fidelity: parse → format must produce identical output
- Nanosecond precision must survive without floating-point drift
- All resolutions (`minutes` through `nanoseconds`) produce correct fractional digit counts

### `arithmetic.spec.js`
- `addDuration`, `subtractDuration`, `durationBetween`
- Carries across second/minute/hour/day boundaries
- Adding zero duration returns unchanged value
- `durationBetween` of identical instants = `PT0S`

### `conversion.spec.js`
- `ordinalToCalendar` / `calendarToOrdinal`: every day of a leap year and a non-leap year
- Day 1, day 365, day 366
- Round-trip stability: calendar → ordinal → calendar
- `clampDay`: Jan 31 → Feb clamps to 28 (non-leap) or 29 (leap)

### `validation.spec.js`
- `isLeapYear`: known cases including 2000 (leap), 2100 (not leap)
- `daysInMonth`: all 12 months in both leap and non-leap years
- `daysInYear`, `isValidOrdinalDay`

---

## Integration Tests

Tests navigate to fixture pages via the static server. Each fixture is a minimal HTML page: one (or two) components, the required CSS tokens, nothing else. Tests interact via Playwright's keyboard/click API and assert `.value`, `.temporal`, and `ElementInternals` validity state.

### Per-component tests (`nova-date`, `nova-time`, `nova-ordinal-date`)
- Initial `value` attribute round-trips correctly through `.value` and `.temporal`
- Digit entry auto-advances segments and produces correct `.value`
- ArrowUp/Down nudges; month wraps 12→1; day clamps to month length
- Backspace clears segment to placeholder
- Paste: compatible format extracts correct part; `pattern` attribute blocks incompatible formats
- `min`/`max`: sets `rangeUnderflow`/`rangeOverflow` on the `validity` object
- `required` + empty field: sets `valueMissing`
- `disabled`: field excluded from FormData
- `readonly`: focus and copy work; edits are blocked

### `nova-datetime.spec.js`
- Everything above plus:
- `format="ordinal"` produces `YYYY-DDDThh:mm:ssZ`
- Cross-format paste converts correctly (ordinal datetime → calendar field)
- `resolution` controls segment presence and `.value` precision

### `nova-duration.spec.js`
- Digit entry across all segments
- `.value` is always valid ISO 8601
- `PT0S` is valid, not empty
- `min`/`max` comparison is duration comparison (not string comparison)
- `resolution` controls segment presence

### `nova-temporal-group.spec.js`
**Range mode:**
- Duration output updates when either temporal changes
- Ordering validation fires when t1 < t0
- `min`/`max` as duration constraints set `rangeUnderflow`/`rangeOverflow`

**Compute mode:**
- Output updates as t0 or any duration changes
- `enforce` writes computed value back to last t-slot
- Multi-duration accumulation: t0 + d0 + d1 + d2 = correct result

**Type family enforcement:**
- `nova-datetime` + `nova-date` in same group produces console warning and validity error
- Date family mixing (`nova-date` + `nova-ordinal-date`) is allowed

**State propagation:**
- `disabled`/`readonly` on group propagates to all children
- `temporal-change` event fires with correct `{ mode, slots, invalid }` detail

### `nova-clock.spec.js`
- `stopped` attribute halts updates
- `resolution` controls displayed segment count
- `show-date` prepends ordinal date

### `form-association.spec.js`
- A `<form>` with one of each component submits correct `FormData` entries
- `form.checkValidity()` fails when any required component is empty
- `formResetCallback` clears user-interaction state (`user-invalid` → cleared)

---

## Visual Regression Tests

`visual.spec.js` iterates over every file in `tests/edge-cases/`, navigates to each via the static server, waits for components to be defined and rendered, then takes a full-page screenshot.

Baseline snapshots committed to `tests/visual/snapshots/`. Updates require explicit `--update-snapshots` flag — not automatic. `maxDiffPixels: 10` tolerance for sub-pixel anti-aliasing variance.

---

## Edge-Case Demos (`tests/edge-cases/`)

Each demo is a self-contained HTML page. Browser-openable for manual inspection. Served by the static server for visual regression. Every page loads the full Nova CSS token stack.

| File | Scenario | What breaks if this demo breaks |
|------|----------|--------------------------------|
| `01-long-labels.html` | 150–200 char slot labels | Layout overflow, label truncation, group alignment |
| `02-mixed-date-formats.html` | `nova-date` + `nova-ordinal-date` in same group | Type family logic, group output with heterogeneous date types |
| `03-leap-year-boundaries.html` | Feb 29 valid/invalid, ordinal day 365/366 | Day clamping, leap year detection, ordinal conversion |
| `04-nanosecond-precision.html` | All components at `resolution="nanoseconds"` | Floating-point drift, segment width, arithmetic precision |
| `05-zero-and-max-duration.html` | `PT0S`, `P999DT23H59M59.999999999S`, midnight landing | Duration boundary handling, overflow, zero-value validity |
| `06-min-equals-max.html` | `min` = `max` — only one valid value | Range validation when constraint range is zero-width |
| `07-enforce-backwards.html` | Compute group where t0 > computed result | `enforce` with paradoxical input, backwards range validation |
| `08-disabled-readonly.html` | All disabled; all readonly; mixed | State propagation from group to children |
| `09-validation-states.html` | Every validity flag set simultaneously | Form validity, custom state CSS, multi-error layout |
| `10-cross-family-mixing.html` | `nova-datetime` + `nova-date` in same group | Cross-family warning, validation error, no crash |
| `11-deep-group-slots.html` | t0 + d0–d4 + enforce | Multi-duration accumulation, slot layout at max depth |
| `12-paste-chaos.html` | "Tuesday", Unix timestamp, emoji, SSN pasted in | Graceful parse failure — no crash, no silent corruption |

---

## Coverage Target

**V1 target:** 100% coverage of `nova-temporal.js` (pure functions). Full component coverage is the end-state goal.

Coverage commands:
```bash
npx playwright test                # run all tests
npx c8 report --reporter=html      # generate HTML coverage report
npx c8 report --reporter=text      # terminal summary
```
