# Instant + ZonedDateTime Conversion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Convert `<nova-datetime>`, `<nova-clock>`, `<nova-elapsed>` from `Temporal.PlainDateTime` (canonical) to `Temporal.Instant` (canonical), with `Temporal.ZonedDateTime` as a transient display layer. Restrict zones to fixed offsets (military single letter + numeric offset). Remove the unzoned-string tolerance and the `datetime-parse-error` code. Update README, JSDoc, and tests.

**Architecture:** `Temporal.Instant` is the in-memory currency for any "moment in time" component. Wall-clock segments are derived on demand via `instant.toZonedDateTimeISO(zoneId)`. The `zone` attribute on `<nova-datetime>`/`<nova-clock>` accepts only military letters and numeric offsets — never IANA names — which structurally excludes DST. Calendar arithmetic (years/months/days) on an Instant t0 is rejected by `<nova-temporal-group>` rather than routed through ZonedDateTime.

**Tech Stack:** Vanilla JS Custom Elements (no build), `Temporal` API (Chrome 144+), Playwright for tests, c8 for coverage.

**Spec:** `../docs/superpowers/specs/2026-05-28-instant-zoneddatetime-conversion-design.md`

---

## File Map

**Modified:**
- `js/nova-temporal/nova-temporal.js` — add `parseZone`, `instantToZonedRecord`; rewrite `parseAnyDatetime` (returns Instant); update `parseConstraintByType` case; remove `nowUTC`.
- `js/nova-temporal/nova-temporal-errors.js` — no code change; the error-code table in the README is the authoritative list.
- `js/nova-temporal/nova-temporal-input-base.js` — JSDoc/typedef updates.
- `js/nova-temporal/nova-datetime.js` — canonical type swap; `zone` and `value-format` attributes; segment ↔ instant conversion via ZonedDateTime; `invalid-zone` reporting.
- `js/nova-temporal/nova-clock.js` — zone parser extended; internal source becomes Instant.
- `js/nova-temporal/nova-elapsed.js` — epoch parsed as Instant; unzoned epoch rejected.
- `js/nova-temporal/nova-temporal-group.js` — `Instant` family entry; compute-mode guard for calendar units on Instant t0; JSDoc unions.
- `js/nova-temporal/nova-date.js`, `nova-ordinal-date.js`, `nova-time.js` — replace `nowUTC()` call with native `Temporal.Now.plainDateISO("UTC")` / `plainTimeISO("UTC")`.
- `js/nova-temporal/README.md` — major rewrites per design spec §Documentation.

**Tests modified:**
- `tests/unit/parsing.spec.js` — `parseAnyDatetime` return shape + unzoned rejection.
- `tests/unit/formatting.spec.js` — `nowUTC` references removed.
- `tests/unit/conversion.spec.js` — datetime cases use Instant.
- `tests/unit/validation.spec.js` — `parseConstraintByType` for `"Instant"`.
- `tests/integration/nova-datetime.spec.js` — zone toggling, value-format, invalid-zone, instant round-trips.
- `tests/integration/nova-clock.spec.js` — numeric offset zones.
- `tests/integration/nova-elapsed.spec.js` — Instant epoch; unzoned rejected.
- `tests/integration/nova-temporal-group.spec.js` — Instant family; calendar-units compute-error.
- `tests/integration/contract.spec.js` — `PlainDateTime` → `Instant`.
- `tests/integration/readme-examples.spec.js` — regenerated from rewritten README.

**Tests added:**
- `tests/unit/zone-parsing.spec.js` — `parseZone` coverage.
- `tests/edge-cases/dst-zones-rejected.spec.js` — IANA names rejected at zone parsing.

---

## Phase 1 — Helper layer

The helpers are the foundation. Doing them first lets every component task call into a stable surface. Each task includes a failing test, the implementation, and a passing run before commit.

### Task 1: Add `parseZone` helper

**Files:**
- Modify: `js/nova-temporal/nova-temporal.js` (add after `militaryZoneLetter`, ~line 442)
- Create: `tests/unit/zone-parsing.spec.js`

- [ ] **Step 1: Write the failing tests**

Create `tests/unit/zone-parsing.spec.js`:

```javascript
import { test, expect } from '../helpers/coverage.js';

test.beforeEach(async ({ page }) => {
  await page.goto('/tests/fixtures/nova-temporal-utils.html');
  await page.waitForFunction(() => window.__temporalReady === true);
});

const call = (page, fn, ...args) => page.evaluate(
  ([f, a]) => window[f](...a), [fn, args]
);

test('parseZone: "Z" returns "UTC"', async ({ page }) => {
  expect(await call(page, 'parseZone', 'Z')).toBe('UTC');
});

test('parseZone: lowercase "z" returns "UTC"', async ({ page }) => {
  expect(await call(page, 'parseZone', 'z')).toBe('UTC');
});

test('parseZone: military letter "A" returns "+01:00"', async ({ page }) => {
  expect(await call(page, 'parseZone', 'A')).toBe('+01:00');
});

test('parseZone: military letter "N" returns "-01:00"', async ({ page }) => {
  expect(await call(page, 'parseZone', 'N')).toBe('-01:00');
});

test('parseZone: military letter "M" returns "+12:00"', async ({ page }) => {
  expect(await call(page, 'parseZone', 'M')).toBe('+12:00');
});

test('parseZone: military letter "J" is excluded', async ({ page }) => {
  expect(await call(page, 'parseZone', 'J')).toBe(null);
});

test('parseZone: numeric offset "+05:00" passes through', async ({ page }) => {
  expect(await call(page, 'parseZone', '+05:00')).toBe('+05:00');
});

test('parseZone: numeric offset "-09:30" passes through', async ({ page }) => {
  expect(await call(page, 'parseZone', '-09:30')).toBe('-09:30');
});

test('parseZone: IANA name returns null', async ({ page }) => {
  expect(await call(page, 'parseZone', 'America/Denver')).toBe(null);
});

test('parseZone: empty string returns null', async ({ page }) => {
  expect(await call(page, 'parseZone', '')).toBe(null);
});

test('parseZone: garbage returns null', async ({ page }) => {
  expect(await call(page, 'parseZone', 'XYZ')).toBe(null);
});

test('parseZone: bad numeric "+25:00" returns null', async ({ page }) => {
  expect(await call(page, 'parseZone', '+25:00')).toBe(null);
});

test('parseZone: result is accepted by Temporal.Instant.toZonedDateTimeISO', async ({ page }) => {
  const ok = await page.evaluate(() => {
    const zone = window.parseZone('+05:00');
    try {
      Temporal.Instant.from('2026-02-09T14:30:00Z').toZonedDateTimeISO(zone);
      return true;
    } catch { return false; }
  });
  expect(ok).toBe(true);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd nova && npx playwright test tests/unit/zone-parsing.spec.js --project=unit`
Expected: FAIL — `parseZone is not a function`.

- [ ] **Step 3: Add `parseZone` to `nova-temporal.js`**

Add after the existing `militaryZoneLetter` function (~line 442):

```javascript
const NUMERIC_OFFSET_REGEX = /^([+-])(\d{2}):(\d{2})$/;

/**
 * Parse a zone identifier accepted by nova-datetime / nova-clock attributes.
 *
 * Accepted inputs:
 *   - Military single letter (Z, A–Y excluding J), case-insensitive
 *   - Numeric offset "+HH:MM" or "-HH:MM" (with valid HH 00–23, MM 00–59)
 *
 * IANA names ("America/Denver", "Europe/London") are rejected: the library
 * is fixed-offset only, which structurally excludes DST.
 *
 * @param {string} str
 * @returns {string|null} A Temporal-valid zone identifier ("UTC", "+05:00",
 *   "-09:00") or null if `str` is not an accepted zone.
 */
export function parseZone(str) {
   if (typeof str !== "string" || str.length === 0) return null;

   if (str.length === 1) {
      const offset = militaryZoneOffset(str);
      if (offset == null) return null;
      if (offset === 0) return "UTC";
      const sign = offset > 0 ? "+" : "-";
      return `${sign}${String(Math.abs(offset)).padStart(2, "0")}:00`;
   }

   const m = NUMERIC_OFFSET_REGEX.exec(str);
   if (!m) return null;
   const hh = parseInt(m[2], 10);
   const mm = parseInt(m[3], 10);
   if (hh > 23 || mm > 59) return null;
   return `${m[1]}${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd nova && npx playwright test tests/unit/zone-parsing.spec.js --project=unit`
Expected: 13 passed.

- [ ] **Step 5: Commit**

```bash
git add nova/js/nova-temporal/nova-temporal.js nova/tests/unit/zone-parsing.spec.js
git commit -m "Add parseZone helper for military and numeric offset zones"
```

---

### Task 2: Add `instantToZonedRecord` helper

**Files:**
- Modify: `js/nova-temporal/nova-temporal.js` (add after `parseZone`)
- Modify: `tests/unit/conversion.spec.js`

- [ ] **Step 1: Write the failing test**

Append to `tests/unit/conversion.spec.js`:

```javascript
test('instantToZonedRecord: UTC produces wall-clock matching the instant', async ({ page }) => {
  const r = await page.evaluate(() => {
    const inst = Temporal.Instant.from('2026-02-09T14:30:45.123456789Z');
    return window.instantToZonedRecord(inst, 'UTC');
  });
  expect(r.date).toMatchObject({ year: 2026, month: 2, day: 9 });
  expect(r.time).toMatchObject({
    hour: 14, minute: 30, second: 45,
    millisecond: 123, microsecond: 456, nanosecond: 789,
  });
});

test('instantToZonedRecord: -05:00 shifts wall-clock back five hours', async ({ page }) => {
  const r = await page.evaluate(() => {
    const inst = Temporal.Instant.from('2026-02-09T14:30:00Z');
    return window.instantToZonedRecord(inst, '-05:00');
  });
  expect(r.date).toMatchObject({ year: 2026, month: 2, day: 9 });
  expect(r.time).toMatchObject({ hour: 9, minute: 30, second: 0 });
});

test('instantToZonedRecord: +05:30 across date boundary', async ({ page }) => {
  const r = await page.evaluate(() => {
    const inst = Temporal.Instant.from('2026-02-09T23:00:00Z');
    return window.instantToZonedRecord(inst, '+05:30');
  });
  expect(r.date).toMatchObject({ year: 2026, month: 2, day: 10 });
  expect(r.time).toMatchObject({ hour: 4, minute: 30, second: 0 });
});

test('instantToZonedRecord: date.dayOfYear available for ordinal rendering', async ({ page }) => {
  const doy = await page.evaluate(() => {
    const inst = Temporal.Instant.from('2026-02-09T00:00:00Z');
    return window.instantToZonedRecord(inst, 'UTC').date.dayOfYear;
  });
  expect(doy).toBe(40);
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd nova && npx playwright test tests/unit/conversion.spec.js --project=unit -g 'instantToZonedRecord'`
Expected: FAIL — `instantToZonedRecord is not a function`.

- [ ] **Step 3: Implement**

Add after `parseZone` in `nova-temporal.js`:

```javascript
/**
 * Project an Instant into a fixed-offset zone and return its wall-clock
 * fields as a date + time record pair. Used by Instant-canonical components
 * (nova-datetime, nova-clock) for segment rendering.
 *
 * @param {Temporal.Instant} instant
 * @param {string} zoneId  Temporal-valid zone identifier (output of parseZone)
 * @returns {{date: Temporal.PlainDate, time: TimeRecord}}
 */
export function instantToZonedRecord(instant, zoneId) {
   const zdt = instant.toZonedDateTimeISO(zoneId);
   return {
      date: zdt.toPlainDate(),
      time: temporalToTimeRecord(zdt),
   };
}
```

- [ ] **Step 4: Run to verify pass**

Run: `cd nova && npx playwright test tests/unit/conversion.spec.js --project=unit -g 'instantToZonedRecord'`
Expected: 4 passed.

- [ ] **Step 5: Commit**

```bash
git add nova/js/nova-temporal/nova-temporal.js nova/tests/unit/conversion.spec.js
git commit -m "Add instantToZonedRecord helper for segment rendering"
```

---

### Task 3: Rewrite `parseAnyDatetime` to return Instant

This breaks every caller of `parseAnyDatetime`. The call sites are: `nova-datetime.js` (4×), `nova-elapsed.js` (1×), `parseConstraintByType` in this same file (1×). All must be updated in this single commit or the build is broken.

**Files:**
- Modify: `js/nova-temporal/nova-temporal.js` (function body, ~lines 477–521, plus `parseConstraintByType` ~line 556)
- Modify: `js/nova-temporal/nova-datetime.js` (4 call sites)
- Modify: `js/nova-temporal/nova-elapsed.js` (1 call site)
- Modify: `tests/unit/parsing.spec.js` (rewrite `parseAnyDatetime` block)

- [ ] **Step 1: Update tests first (failing)**

In `tests/unit/parsing.spec.js`, replace the `parseAnyDatetime` block (~lines 119–245) with:

```javascript
// ── parseAnyDatetime returns Temporal.Instant ────────────────────────────

test('parseAnyDatetime: Z form returns Instant', async ({ page }) => {
  const epoch = await page.evaluate(() =>
    window.parseAnyDatetime('2026-02-09T14:30:00Z').epochNanoseconds.toString()
  );
  expect(epoch).toBe(
    Temporal.Instant.from('2026-02-09T14:30:00Z').epochNanoseconds.toString()
  );
});

test('parseAnyDatetime: negative offset normalizes', async ({ page }) => {
  const ok = await page.evaluate(() => {
    const a = window.parseAnyDatetime('2026-02-09T14:30:00-05:00');
    const b = Temporal.Instant.from('2026-02-09T19:30:00Z');
    return a.equals(b);
  });
  expect(ok).toBe(true);
});

test('parseAnyDatetime: bracketed [UTC] form accepted', async ({ page }) => {
  const ok = await page.evaluate(() => {
    const a = window.parseAnyDatetime('2026-02-09T14:30:00+00:00[UTC]');
    const b = Temporal.Instant.from('2026-02-09T14:30:00Z');
    return a.equals(b);
  });
  expect(ok).toBe(true);
});

test('parseAnyDatetime: ordinal-with-Z accepted via fallback', async ({ page }) => {
  const ok = await page.evaluate(() => {
    const a = window.parseAnyDatetime('2026-040T14:30:00Z');
    const b = Temporal.Instant.from('2026-02-09T14:30:00Z');
    return a.equals(b);
  });
  expect(ok).toBe(true);
});

test('parseAnyDatetime: ordinal-with-offset accepted via fallback', async ({ page }) => {
  const ok = await page.evaluate(() => {
    const a = window.parseAnyDatetime('2026-040T14:30:00-05:00');
    const b = Temporal.Instant.from('2026-02-09T19:30:00Z');
    return a.equals(b);
  });
  expect(ok).toBe(true);
});

test('parseAnyDatetime: unzoned string returns null', async ({ page }) => {
  const r = await page.evaluate(() => window.parseAnyDatetime('2026-02-09T14:30:00'));
  expect(r).toBe(null);
});

test('parseAnyDatetime: garbage returns null', async ({ page }) => {
  const r = await page.evaluate(() => window.parseAnyDatetime('not a datetime'));
  expect(r).toBe(null);
});

test('parseAnyDatetime: missing T returns null', async ({ page }) => {
  const r = await page.evaluate(() => window.parseAnyDatetime('2026-02-09'));
  expect(r).toBe(null);
});

test('parseAnyDatetime: no longer fires datetime-parse-error', async ({ page }) => {
  const events = await page.evaluate(() => {
    const seen = [];
    const handler = (e) => seen.push(e.detail.code);
    document.addEventListener('nova-error', handler);
    window.parseAnyDatetime('definitely not iso');
    document.removeEventListener('nova-error', handler);
    return seen;
  });
  expect(events).not.toContain('datetime-parse-error');
});
```

- [ ] **Step 2: Run to verify failures**

Run: `cd nova && npx playwright test tests/unit/parsing.spec.js --project=unit -g 'parseAnyDatetime'`
Expected: multiple failures (return shape, unzoned no longer permitted).

- [ ] **Step 3: Rewrite `parseAnyDatetime` in `nova-temporal.js`**

Replace the existing function (lines 466–521) with:

```javascript
/**
 * Parse an ISO 8601 datetime string into a `Temporal.Instant`.
 *
 * Accepted forms:
 *   - Z form:              "2026-02-09T14:30:00Z"
 *   - Numeric offset:      "2026-02-09T14:30:00-05:00"
 *   - Bracketed offset:    "2026-02-09T14:30:00+00:00[UTC]"
 *   - Ordinal Z form:      "2026-040T14:30:00Z"
 *   - Ordinal w/ offset:   "2026-040T14:30:00-05:00"
 *
 * Unzoned input ("2026-02-09T14:30:00", no Z or offset) returns `null` —
 * the library is fixed-offset-only and does not infer a zone.
 *
 * @param {string} str
 * @returns {Temporal.Instant|null}
 */
export function parseAnyDatetime(str) {
   if (!str) return null;

   const isOrdinal = /^\d{4}-\d{3}T/.test(str);
   if (isOrdinal) {
      // Native Temporal.Instant.from doesn't understand YYYY-DDD; convert
      // the ordinal prefix to calendar form and splice back into the
      // original string, leaving the offset/zone suffix intact.
      const tIdx = str.indexOf("T");
      const prefix = str.slice(0, tIdx);
      const suffix = str.slice(tIdx);
      const pd = parseAnyDate(prefix);
      if (!pd) return null;
      try {
         return Temporal.Instant.from(`${pd.toString()}${suffix}`);
      } catch {
         return null;
      }
   }

   try {
      return Temporal.Instant.from(str);
   } catch {
      return null;
   }
}
```

Note: `reportNovaError` is still imported but no longer used by this function. Leave the import — other helpers may need it (verify next step).

- [ ] **Step 4: Verify `reportNovaError` still used elsewhere in `nova-temporal.js`**

Run: `grep -n 'reportNovaError' nova/js/nova-temporal/nova-temporal.js`
If no other usage, remove the import line at the top of the file.
(As of this writing, `parseAnyDatetime` was the only user — expect the import to be removable.)

- [ ] **Step 5: Update `parseConstraintByType` "PlainDateTime" → "Instant"**

In `nova-temporal.js`, find:
```javascript
case "PlainDateTime": {
   const parsed = parseAnyDatetime(str);
   if (!parsed) fail();
   return parsed.date.toPlainDateTime(parsed.time);
}
```

Replace with:
```javascript
case "Instant": {
   const inst = parseAnyDatetime(str);
   if (!inst) fail();
   return inst;
}
```

Also update the JSDoc `@param` for `temporalType` and the `@returns` union to swap `"PlainDateTime"` for `"Instant"` and `Temporal.PlainDateTime` for `Temporal.Instant`.

- [ ] **Step 6: Update `nova-datetime.js` `parseAnyDatetime` consumers**

There are four call sites in `nova-datetime.js`. All currently destructure `parsed.date` / `parsed.time`. They now receive a `Temporal.Instant`. The component still needs to extract date+time for segment values, but it must do so via the configured zone.

For Task 3 only, **adapt minimally** — pass the instant through `instantToZonedRecord(inst, "UTC")` everywhere so the shape match holds. The zone-aware behavior comes in Task 8.

At the top of `nova-datetime.js`, add `instantToZonedRecord` to the import list and remove `parseAnyDate` if unused:

```javascript
import {
   parseCalendarDate,
   formatCalendarDate,
   parseOrdinalDate,
   formatOrdinalDate,
   parseTime,
   formatTime,
   nowUTC,
   parseAnyDate,
   parseAnyDatetime,
   instantToZonedRecord,
   temporalToTimeRecord,
   exceedsTimeSmallestUnit,
} from "./nova-temporal.js";
```

Update each call site. Replace:
```javascript
const parsed = parseAnyDatetime(s);
if (parsed) {
   this.#applyParsedDatetime(parsed, s);
   return;
}
```
With:
```javascript
const inst = parseAnyDatetime(s);
if (inst) {
   this.#applyParsedDatetime(instantToZonedRecord(inst, "UTC"), s);
   return;
}
```

Apply the same shape adaptation at the other three call sites (`_parsePasteValue`, `_compareValues`, `_toTemporal`):

`_compareValues`:
```javascript
_compareValues(a, b) {
   const ia = parseAnyDatetime(a);
   const ib = parseAnyDatetime(b);
   if (!ia || !ib) return null;
   return Temporal.Instant.compare(ia, ib);
}
```

`_toTemporal`: leave the temporal contract as-is for now (still returns `PlainDateTime`). Task 7 swaps it. For Task 3, adapt the parse:
```javascript
_toTemporal() {
   const inst = parseAnyDatetime(this.formattedValue);
   if (!inst) return null;
   const { date, time } = instantToZonedRecord(inst, "UTC");
   return date.toPlainDateTime(Temporal.PlainTime.from(time));
}
```

- [ ] **Step 7: Update `nova-elapsed.js` `parseAnyDatetime` consumer**

In `nova-elapsed.js`, replace:
```javascript
const parsed = epochRaw == null ? null : parseAnyDatetime(epochRaw);
if (!parsed) { ... }

const epochPDT = parsed.date.toPlainDateTime(
   Temporal.PlainTime.from(parsed.time),
);
const exact = epochPDT.until(nowUTC(), {
   largestUnit: this.largestUnit,
});
```

With:
```javascript
const epochInstant = epochRaw == null ? null : parseAnyDatetime(epochRaw);
if (!epochInstant) { ... }

const exact = epochInstant.until(Temporal.Now.instant(), {
   largestUnit: this.largestUnit,
});
```

Also update the import line at the top of `nova-elapsed.js`:
```javascript
import { parseAnyDatetime, parseDuration } from "./nova-temporal.js";
```
(drop `nowUTC`.)

- [ ] **Step 8: Run all unit and integration tests**

Run: `cd nova && npx playwright test --project=unit`
Then: `cd nova && npx playwright test --project=integration`
Expected: parsing.spec passes; some integration tests may still pass because the UTC default keeps behavior identical. Note any failures — they're expected to be addressed by later tasks but should not be silent.

- [ ] **Step 9: Commit**

```bash
git add nova/js/nova-temporal/nova-temporal.js nova/js/nova-temporal/nova-datetime.js nova/js/nova-temporal/nova-elapsed.js nova/tests/unit/parsing.spec.js
git commit -m "Rewrite parseAnyDatetime to return Temporal.Instant"
```

---

### Task 4: Remove `nowUTC()` and migrate callers

Five files import `nowUTC`. Two have already been touched (Task 3 for `nova-elapsed`; `nova-datetime`'s `_setToNow` will be handled here). The other three (`nova-date`, `nova-ordinal-date`, `nova-time`) need a native replacement that returns the right Plain* type.

**Files:**
- Modify: `js/nova-temporal/nova-temporal.js` (remove `nowUTC` and its JSDoc, ~lines 396–406)
- Modify: `js/nova-temporal/nova-date.js`, `nova-ordinal-date.js`, `nova-time.js`, `nova-datetime.js`
- Modify: `tests/unit/formatting.spec.js` if any `nowUTC` test exists

- [ ] **Step 1: Find all `nowUTC` callers**

Run: `grep -rn 'nowUTC' nova/js/ nova/tests/`
Confirm callers: `nova-date.js:107`, `nova-ordinal-date.js:198`, `nova-time.js:166`, `nova-datetime.js:410`, and any test file. Plan replacement per call site.

- [ ] **Step 2: Update `nova-date.js`**

Top of file imports list — drop `nowUTC`. In `_setToNow()`:
```javascript
_setToNow() {
   const now = Temporal.Now.plainDateISO("UTC");
   this.setAllSegmentValues([now.year, now.month, now.day]);
}
```

- [ ] **Step 3: Update `nova-ordinal-date.js`**

Drop `nowUTC` from imports. In `_setToNow()`:
```javascript
_setToNow() {
   const now = Temporal.Now.plainDateISO("UTC");
   // The component decides whether to use [year, dayOfYear] or [dayOfYear]
   // based on its current mode — preserve whatever existing logic surrounds
   // this call. Only the source of `now` changes.
   ...
}
```
Read the existing `_setToNow` body in `nova-ordinal-date.js` first to preserve any conditional layout — only change the `nowUTC()` call.

- [ ] **Step 4: Update `nova-time.js`**

Drop `nowUTC` from imports. In `_setToNow()`:
```javascript
_setToNow() {
   const now = Temporal.Now.plainTimeISO("UTC");
   // Preserve the rest of the existing function body — just swap the source.
}
```

- [ ] **Step 5: Update `nova-datetime.js` `_setToNow`**

Replace:
```javascript
_setToNow() {
   const now = nowUTC();
   const pd = now.toPlainDate();
   ...
}
```
With:
```javascript
_setToNow() {
   const inst = Temporal.Now.instant();
   const { date: pd, time: timeRecord } = instantToZonedRecord(inst, "UTC");
   const dateValues = this.#dateValuesFrom(pd);
   const timeValues = timeToSegmentValues(timeRecord, this.#smallestUnit);
   this.setAllSegmentValues([...dateValues, ...timeValues]);
}
```
Also drop `nowUTC` from the import list.

- [ ] **Step 6: Remove `nowUTC` from `nova-temporal.js`**

Delete the function and its JSDoc block (lines beginning around 396). Verify no references remain:

Run: `grep -rn 'nowUTC' nova/`
Expected: only matches in this plan document, none in `nova/js/` or `nova/tests/`.

- [ ] **Step 7: Run all tests**

Run: `cd nova && npx playwright test`
Expected: all tests that previously passed still pass; no new failures.

- [ ] **Step 8: Commit**

```bash
git add nova/js/nova-temporal/
git commit -m "Remove nowUTC helper; callers use native Temporal.Now methods"
```

---

## Phase 2 — Components

### Task 5: Update `<nova-clock>` zone parser and Instant source

`<nova-clock>` already has the `zone` attribute with military-letter support. Extend its parsing to accept numeric offsets via `parseZone`, and swap its internal source from `Temporal.Now.zonedDateTimeISO(...).toPlainDateTime()` to `Temporal.Now.instant()`.

**Files:**
- Modify: `js/nova-temporal/nova-clock.js`
- Modify: `tests/integration/nova-clock.spec.js`

- [ ] **Step 1: Write failing tests**

Append to `tests/integration/nova-clock.spec.js`:

```javascript
test('nova-clock: zone="-05:00" displays UTC minus five hours', async ({ page }) => {
  await page.goto('/tests/fixtures/nova-clock.html');
  const result = await page.evaluate(() => {
    document.body.innerHTML = '<nova-clock zone="-05:00" smallest-unit="second"></nova-clock>';
    const el = document.querySelector('nova-clock');
    const utcHour = Temporal.Now.instant().toZonedDateTimeISO('UTC').hour;
    const displayedTime = el.shadowRoot.querySelector('.time').textContent;
    return { utcHour, displayedTime };
  });
  // Displayed hour should be (utcHour - 5 + 24) % 24
  const expectedHour = (result.utcHour - 5 + 24) % 24;
  expect(result.displayedTime.startsWith(String(expectedHour).padStart(2, '0'))).toBe(true);
});

test('nova-clock: zone="+09:30" shows half-hour offset in time', async ({ page }) => {
  await page.goto('/tests/fixtures/nova-clock.html');
  const minuteSuffix = await page.evaluate(() => {
    document.body.innerHTML = '<nova-clock zone="+09:30" smallest-unit="minute"></nova-clock>';
    const el = document.querySelector('nova-clock');
    const utcMin = Temporal.Now.instant().toZonedDateTimeISO('UTC').minute;
    const displayedTime = el.shadowRoot.querySelector('.time').textContent;
    return { utcMin, displayedTime };
  });
  // Sufficient that the displayed minute is offset by 30 mod 60 from UTC minute
  const m = parseInt(minuteSuffix.displayedTime.split(':')[1], 10);
  expect(m).toBe((minuteSuffix.utcMin + 30) % 60);
});

test('nova-clock: IANA zone reports invalid-zone', async ({ page }) => {
  await page.goto('/tests/fixtures/nova-clock.html');
  const code = await page.evaluate(async () => {
    document.body.innerHTML = '<nova-clock zone="America/Denver"></nova-clock>';
    return new Promise((resolve) => {
      document.addEventListener('nova-error', (e) => resolve(e.detail.code), { once: true });
    });
  });
  expect(code).toBe('invalid-zone');
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd nova && npx playwright test tests/integration/nova-clock.spec.js --project=integration -g 'zone='`
Expected: failures — current parser only handles single letters; numeric offset and IANA produce placeholder.

- [ ] **Step 3: Rewrite the `#tick` method in `nova-clock.js`**

In `nova-clock.js`, update the imports:
```javascript
import {
   formatTime,
   formatCalendarDate,
   formatOrdinalDate,
   temporalToTimeRecord,
   parseZone,
   instantToZonedRecord,
} from "./nova-temporal.js";
```
(drop `militaryZoneOffset`.)

Delete the local helper `offsetToTimeZone(hours)` near the top of the file.

Replace the `#tick` method's zone-resolution section:
```javascript
#tick() {
   const rawZone = this.zone;
   const zoneId = parseZone(rawZone);

   if (zoneId == null) {
      if (this.#lastReportedInvalidZone !== rawZone) {
         this.#lastReportedInvalidZone = rawZone;
         reportNovaError(
            this,
            "invalid-zone",
            `Invalid zone "${rawZone}" — showing placeholders`,
            { zone: rawZone },
         );
      }
      this.#timeSpan.textContent =
         TIME_PLACEHOLDERS[this.smallestUnit] ?? TIME_PLACEHOLDERS.second;
      this.#suffixSpan.textContent = "?";
      this.#display.removeAttribute("datetime");
      if (!this.hideDate) {
         const placeholders = DATE_PLACEHOLDERS[this.format];
         this.#dateSpan.textContent = this.hideYear
            ? placeholders.noYear
            : placeholders.full;
      } else {
         this.#dateSpan.textContent = "";
      }
      return;
   }

   this.#lastReportedInvalidZone = null;

   const inst = Temporal.Now.instant();
   const { date: pd, time: timeRecord } = instantToZonedRecord(inst, zoneId);
   const unit = this.smallestUnit;

   const timeText = formatTime(timeRecord, unit);
   this.#timeSpan.textContent = timeText;
   this.#suffixSpan.textContent = rawZone;

   const dateText =
      this.format === "date"
         ? formatCalendarDate({ year: pd.year, month: pd.month, day: pd.day })
         : formatOrdinalDate({ year: pd.year, dayOfYear: pd.dayOfYear });

   if (!this.hideDate) {
      this.#dateSpan.textContent = this.hideYear
         ? dateText.slice(dateText.indexOf("-") + 1)
         : dateText;
   }

   this.#display.setAttribute(
      "datetime",
      this.hideDate
         ? `${timeText}${rawZone}`
         : `${dateText}T${timeText}${rawZone}`,
   );
}
```

- [ ] **Step 4: Run all clock tests**

Run: `cd nova && npx playwright test tests/integration/nova-clock.spec.js --project=integration`
Expected: all passing including the three new tests.

- [ ] **Step 5: Commit**

```bash
git add nova/js/nova-temporal/nova-clock.js nova/tests/integration/nova-clock.spec.js
git commit -m "nova-clock: accept numeric offset zones; use Instant source"
```

---

### Task 6: Convert `<nova-elapsed>` epoch to Instant-canonical

Task 3 already adapted the call site. This task tightens the JSDoc on the `epoch` attribute, ensures unzoned epoch is rejected with a clear `invalid-epoch` event, and adds the integration test for it.

**Files:**
- Modify: `js/nova-temporal/nova-elapsed.js` (header JSDoc)
- Modify: `tests/integration/nova-elapsed.spec.js`

- [ ] **Step 1: Write failing test**

Append to `tests/integration/nova-elapsed.spec.js`:

```javascript
test('nova-elapsed: unzoned epoch reports invalid-epoch and renders placeholder', async ({ page }) => {
  await page.goto('/tests/fixtures/nova-elapsed.html');
  const result = await page.evaluate(() => {
    return new Promise((resolve) => {
      document.addEventListener('nova-error', (e) => {
         resolve({
            code: e.detail.code,
            text: document.querySelector('nova-elapsed').shadowRoot.textContent.trim(),
         });
      }, { once: true });
      document.body.innerHTML = '<nova-elapsed epoch="2026-02-09T14:30:00"></nova-elapsed>';
   });
  });
  expect(result.code).toBe('invalid-epoch');
  expect(result.text.length).toBeGreaterThan(0); // placeholder rendered
});

test('nova-elapsed: epoch with offset (e.g. -05:00) accepted', async ({ page }) => {
  await page.goto('/tests/fixtures/nova-elapsed.html');
  const rendered = await page.evaluate(() => {
    document.body.innerHTML = '<nova-elapsed epoch="2020-01-01T00:00:00-05:00" threshold-behavior="continue"></nova-elapsed>';
    const el = document.querySelector('nova-elapsed');
    return el.shadowRoot.textContent.trim();
  });
  // Any non-placeholder rendered output is sufficient
  expect(rendered).not.toContain('?');
  expect(rendered).not.toMatch(/^-+$/);
});

test('nova-elapsed: ordinal epoch with offset accepted', async ({ page }) => {
  await page.goto('/tests/fixtures/nova-elapsed.html');
  const rendered = await page.evaluate(() => {
    document.body.innerHTML = '<nova-elapsed epoch="2020-001T00:00:00Z" threshold-behavior="continue"></nova-elapsed>';
    const el = document.querySelector('nova-elapsed');
    return el.shadowRoot.textContent.trim();
  });
  expect(rendered).not.toContain('?');
});
```

- [ ] **Step 2: Run to verify**

Run: `cd nova && npx playwright test tests/integration/nova-elapsed.spec.js --project=integration -g 'epoch'`
Expected: first test may already pass (parseAnyDatetime now returns null for unzoned); confirm. If `invalid-epoch` event doesn't fire because the existing `#reportOnce` already handles it, this only validates behavior.

- [ ] **Step 3: Update header JSDoc in `nova-elapsed.js`**

In the file header comment, change:
```
 *   epoch              — ISO-8601 datetime; the reference instant the count runs from
```
to:
```
 *   epoch              — ISO-8601 datetime with Z suffix or numeric offset
 *                        (e.g. "2026-02-09T14:30:00Z" or "...-05:00").
 *                        Unzoned input is rejected (invalid-epoch).
```

- [ ] **Step 4: Run all nova-elapsed tests**

Run: `cd nova && npx playwright test tests/integration/nova-elapsed.spec.js --project=integration`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add nova/js/nova-temporal/nova-elapsed.js nova/tests/integration/nova-elapsed.spec.js
git commit -m "nova-elapsed: document Instant epoch contract; reject unzoned"
```

---

### Task 7: Convert `<nova-datetime>` canonical type to Instant

This is the largest single change. The component's `_toTemporal` / `_formatTemporal` / `temporalType` move to Instant. No `zone` attribute yet (Task 8 adds it) — `<nova-datetime>` continues to display UTC wall-clock by passing `"UTC"` to `instantToZonedRecord`. The behavior visible to existing consumers is unchanged except the type of `.temporal`.

**Files:**
- Modify: `js/nova-temporal/nova-datetime.js`
- Modify: `tests/integration/nova-datetime.spec.js`
- Modify: `tests/integration/contract.spec.js`

- [ ] **Step 1: Write failing tests**

Append to `tests/integration/nova-datetime.spec.js`:

```javascript
test('nova-datetime: temporal getter returns Temporal.Instant', async ({ page }) => {
  await page.goto('/tests/fixtures/nova-datetime.html');
  const isInstant = await page.evaluate(() => {
    document.body.innerHTML = '<nova-datetime value="2026-02-09T14:30:00Z"></nova-datetime>';
    const el = document.querySelector('nova-datetime');
    return el.temporal instanceof Temporal.Instant;
  });
  expect(isInstant).toBe(true);
});

test('nova-datetime: temporal setter accepts Temporal.Instant', async ({ page }) => {
  await page.goto('/tests/fixtures/nova-datetime.html');
  const value = await page.evaluate(() => {
    document.body.innerHTML = '<nova-datetime></nova-datetime>';
    const el = document.querySelector('nova-datetime');
    el.temporal = Temporal.Instant.from('2026-02-09T14:30:00Z');
    return el.value;
  });
  expect(value).toBe('2026-02-09T14:30:00Z');
});

test('nova-datetime: temporalType is "Instant"', async ({ page }) => {
  await page.goto('/tests/fixtures/nova-datetime.html');
  const type = await page.evaluate(() => {
    document.body.innerHTML = '<nova-datetime value="2026-02-09T14:30:00Z"></nova-datetime>';
    return document.querySelector('nova-datetime').temporalType;
  });
  expect(type).toBe('Instant');
});

test('nova-datetime: temporal setter rejects PlainDateTime with TypeError', async ({ page }) => {
  await page.goto('/tests/fixtures/nova-datetime.html');
  const msg = await page.evaluate(() => {
    document.body.innerHTML = '<nova-datetime></nova-datetime>';
    const el = document.querySelector('nova-datetime');
    try {
      el.temporal = Temporal.PlainDateTime.from('2026-02-09T14:30:00');
      return null;
    } catch (e) {
      return e.message;
    }
  });
  expect(msg).toMatch(/Instant/);
});

test('nova-datetime: setting value with unzoned string throws', async ({ page }) => {
  await page.goto('/tests/fixtures/nova-datetime.html');
  const threw = await page.evaluate(() => {
    document.body.innerHTML = '<nova-datetime></nova-datetime>';
    const el = document.querySelector('nova-datetime');
    try {
      el.value = '2026-02-09T14:30:00';
      return false;
    } catch (e) {
      return e instanceof RangeError;
    }
  });
  expect(threw).toBe(true);
});
```

In `tests/integration/contract.spec.js`, the existing test (`nova-datetime.temporal = PlainDateTime sets the value`) and the regex on line 27 (`expect(r.msg).toMatch(/PlainDateTime/)`) must be flipped. Read lines 20–30 and 110–130 first, then replace `PlainDateTime` with `Instant` and adjust the assertion to construct an Instant.

```javascript
// Line ~27
expect(r.msg).toMatch(/Instant/);

// Line ~113
test('nova-datetime.temporal = Instant sets the value', async ({ page }) => {
  ...
  el.temporal = Temporal.Instant.from('2026-02-09T14:30:00Z');
  ...
});
```

In `tests/integration/readme-examples.spec.js` around lines 40–45, swap:
```javascript
const initialIsPDT = el.temporal instanceof Temporal.PlainDateTime;
...
el.temporal = Temporal.PlainDateTime.from('2026-02-09T16:00:00');
```
to:
```javascript
const initialIsInstant = el.temporal instanceof Temporal.Instant;
...
el.temporal = Temporal.Instant.from('2026-02-09T16:00:00Z');
```
Rename `initialIsPDT` to `initialIsInstant` consistently in the same file.

- [ ] **Step 2: Run to verify failures**

Run: `cd nova && npx playwright test tests/integration/nova-datetime.spec.js tests/integration/contract.spec.js tests/integration/readme-examples.spec.js --project=integration`
Expected: failures — `temporalType` still returns `"PlainDateTime"`, etc.

- [ ] **Step 3: Update `nova-datetime.js` temporal contract**

Change:
```javascript
static get temporalType() {
   return "PlainDateTime";
}
```
to:
```javascript
static get temporalType() {
   return "Instant";
}
```

Replace `_toTemporal`:
```javascript
/** @returns {Temporal.Instant|null} */
_toTemporal() {
   return parseAnyDatetime(this.formattedValue);
}
```

Replace `_formatTemporal`:
```javascript
/**
 * @param {Temporal.Instant} t
 * @returns {string}
 */
_formatTemporal(t) {
   // Instant.toString() emits Z form; #formatDateFrom handles ordinal mode
   // by deriving the date part from the UTC projection.
   const { date: pd, time: timeRecord } = instantToZonedRecord(t, "UTC");
   const datePart = this.#formatDateFrom(pd);
   const timePart = formatTime(timeRecord, this.#smallestUnit);
   return `${datePart}T${timePart}Z`;
}
```

Remove the `parseAnyDate` import if no other references remain in this file:
```bash
grep -n 'parseAnyDate' nova/js/nova-temporal/nova-datetime.js
```
If only the import line references it, remove that line from the import block.

- [ ] **Step 4: Run all integration tests**

Run: `cd nova && npx playwright test --project=integration`
Expected: all pass (UTC default keeps observable behavior intact; only the type contract changed).

- [ ] **Step 5: Commit**

```bash
git add nova/js/nova-temporal/nova-datetime.js nova/tests/integration/
git commit -m "nova-datetime: canonical type is Temporal.Instant"
```

---

### Task 8: Add `zone` attribute to `<nova-datetime>`

Adds the `zone` attribute (default `Z`). Segments display wall-clock fields in the configured zone. Editing a segment composes back to an Instant using the configured zone. Changing the `zone` attribute re-renders segments without changing the underlying Instant.

**Files:**
- Modify: `js/nova-temporal/nova-datetime.js`
- Modify: `tests/integration/nova-datetime.spec.js`

- [ ] **Step 1: Write failing tests**

Append to `tests/integration/nova-datetime.spec.js`:

```javascript
test('nova-datetime: zone="-05:00" shifts displayed segments back five hours', async ({ page }) => {
  await page.goto('/tests/fixtures/nova-datetime.html');
  const result = await page.evaluate(() => {
    document.body.innerHTML =
      '<nova-datetime zone="-05:00" value="2026-02-09T14:30:00Z"></nova-datetime>';
    const el = document.querySelector('nova-datetime');
    return {
      formatted: el.formattedValue,
      temporalISO: el.temporal.toString(),
    };
  });
  // formattedValue still emits Z-suffixed (default value-format = "z").
  // We assert via formattedValue separately in Task 9; here check temporal.
  expect(result.temporalISO).toBe('2026-02-09T14:30:00Z');
});

test('nova-datetime: zone change preserves canonical instant', async ({ page }) => {
  await page.goto('/tests/fixtures/nova-datetime.html');
  const result = await page.evaluate(() => {
    document.body.innerHTML =
      '<nova-datetime value="2026-02-09T14:30:00Z"></nova-datetime>';
    const el = document.querySelector('nova-datetime');
    const before = el.temporal.epochNanoseconds.toString();
    el.setAttribute('zone', '-05:00');
    const after = el.temporal.epochNanoseconds.toString();
    return { before, after };
  });
  expect(result.before).toBe(result.after);
});

test('nova-datetime: IANA zone reports invalid-zone', async ({ page }) => {
  await page.goto('/tests/fixtures/nova-datetime.html');
  const code = await page.evaluate(async () => {
    return new Promise((resolve) => {
      document.addEventListener('nova-error', (e) => {
        if (e.detail.code === 'invalid-zone') resolve(e.detail.code);
      }, { once: true });
      document.body.innerHTML =
        '<nova-datetime zone="America/Denver" value="2026-02-09T14:30:00Z"></nova-datetime>';
    });
  });
  expect(code).toBe('invalid-zone');
});

test('nova-datetime: editing a segment in non-UTC zone recomposes correct instant', async ({ page }) => {
  await page.goto('/tests/fixtures/nova-datetime.html');
  const iso = await page.evaluate(() => {
    document.body.innerHTML =
      '<nova-datetime zone="-05:00" value="2026-02-09T14:30:00Z"></nova-datetime>';
    const el = document.querySelector('nova-datetime');
    // Display reads 09:30 in -05:00. Nudge minute from 30 to 31 (display 09:31).
    el.setSegmentValueByName('minute', 31, true);
    return el.temporal.toString();
  });
  expect(iso).toBe('2026-02-09T14:31:00Z');
});
```

- [ ] **Step 2: Run to verify failures**

Run: `cd nova && npx playwright test tests/integration/nova-datetime.spec.js --project=integration -g 'zone'`
Expected: the second test passes vacuously today (component hasn't started using zone yet); the rest may fail. Use output to confirm.

- [ ] **Step 3: Add `zone` attribute plumbing to `nova-datetime.js`**

Add `parseZone` and `reportNovaError` to the imports:
```javascript
import {
   parseCalendarDate,
   formatCalendarDate,
   parseOrdinalDate,
   formatOrdinalDate,
   parseTime,
   formatTime,
   parseAnyDatetime,
   instantToZonedRecord,
   temporalToTimeRecord,
   exceedsTimeSmallestUnit,
   parseZone,
} from "./nova-temporal.js";
import { reportNovaError } from "./nova-temporal-errors.js";
```

In `observedAttributes`:
```javascript
static get observedAttributes() {
   return [
      ...super.observedAttributes,
      "format",
      "smallest-unit",
      "overflow",
      "zone",
   ];
}
```

Add a private field and getter:
```javascript
#zone = "Z";
#lastReportedInvalidZone = null;

get zone() {
   return this.getAttribute("zone") || "Z";
}
```

Add resolution helper:
```javascript
#zoneId() {
   const raw = this.zone;
   const zid = parseZone(raw);
   if (zid == null) {
      if (this.#lastReportedInvalidZone !== raw) {
         this.#lastReportedInvalidZone = raw;
         reportNovaError(
            this,
            "invalid-zone",
            `Invalid zone "${raw}" — falling back to UTC`,
            { zone: raw },
         );
      }
      return "UTC";
   }
   this.#lastReportedInvalidZone = null;
   return zid;
}
```

In `connectedCallback`, after the existing `#format`/`#smallestUnit` reads:
```javascript
this.#zone = this.getAttribute("zone") || "Z";
```

In `attributeChangedCallback`, add handling for `zone`:
```javascript
if (name === "zone" && oldVal !== newVal) {
   this.#zone = newVal || "Z";
   // Preserve canonical instant: re-parse the current value through the new
   // zone projection.
   const currentValue = this.value;
   if (currentValue) this.parseAndSet(currentValue);
}
```

Add `ordinalDateToPlainDate` to the import list from `./nova-temporal.js`.

Replace `_toTemporal` with a zone-aware version:
```javascript
_toTemporal() {
   const zid = this.#zoneId();

   let wall;
   if (this.#isOrdinal) {
      const pd = ordinalDateToPlainDate(
         this.getSegmentValueByName("year"),
         this.getSegmentValueByName("dayOfYear"),
      );
      wall = { year: pd.year, month: pd.month, day: pd.day };
   } else {
      wall = {
         year: this.getSegmentValueByName("year"),
         month: this.getSegmentValueByName("month"),
         day: this.getSegmentValueByName("day"),
      };
   }

   const timeRecord = buildTimeRecordFromSegments(
      (n) => this.getSegmentValueByName(n),
   );

   try {
      return Temporal.ZonedDateTime.from({
         ...wall,
         ...timeRecord,
         timeZone: zid,
      }).toInstant();
   } catch {
      return null;
   }
}
```

Update `_formatTemporal` and `parseAndSet`'s `#applyParsedDatetime` to use the configured zone for projection. Pass `this.#zoneId()` instead of `"UTC"` to `instantToZonedRecord`.

Update `_setToNow`:
```javascript
_setToNow() {
   const inst = Temporal.Now.instant();
   const { date: pd, time: timeRecord } = instantToZonedRecord(inst, this.#zoneId());
   const dateValues = this.#dateValuesFrom(pd);
   const timeValues = timeToSegmentValues(timeRecord, this.#smallestUnit);
   this.setAllSegmentValues([...dateValues, ...timeValues]);
}
```

- [ ] **Step 4: Run all integration tests**

Run: `cd nova && npx playwright test --project=integration`
Expected: all pass, including the four new zone tests.

- [ ] **Step 5: Commit**

```bash
git add nova/js/nova-temporal/nova-datetime.js nova/tests/integration/nova-datetime.spec.js
git commit -m "nova-datetime: add zone attribute for ZonedDateTime display"
```

---

### Task 9: Add `value-format` attribute to `<nova-datetime>`

Default `z` (current behavior — `.value` emits Z form). When `value-format="offset"`, `.value` emits the instant with the configured zone's offset suffix, no `[zone]` bracket.

**Files:**
- Modify: `js/nova-temporal/nova-datetime.js`
- Modify: `tests/integration/nova-datetime.spec.js`

- [ ] **Step 1: Write failing tests**

Append:

```javascript
test('nova-datetime: value-format="offset" emits with configured offset', async ({ page }) => {
  await page.goto('/tests/fixtures/nova-datetime.html');
  const value = await page.evaluate(() => {
    document.body.innerHTML =
      '<nova-datetime zone="-05:00" value-format="offset" value="2026-02-09T14:30:00Z"></nova-datetime>';
    return document.querySelector('nova-datetime').value;
  });
  expect(value).toBe('2026-02-09T09:30:00-05:00');
});

test('nova-datetime: value-format="z" (default) emits Z form regardless of zone', async ({ page }) => {
  await page.goto('/tests/fixtures/nova-datetime.html');
  const value = await page.evaluate(() => {
    document.body.innerHTML =
      '<nova-datetime zone="-05:00" value="2026-02-09T14:30:00Z"></nova-datetime>';
    return document.querySelector('nova-datetime').value;
  });
  expect(value).toBe('2026-02-09T14:30:00Z');
});

test('nova-datetime: offset emission omits [zone] bracket', async ({ page }) => {
  await page.goto('/tests/fixtures/nova-datetime.html');
  const value = await page.evaluate(() => {
    document.body.innerHTML =
      '<nova-datetime zone="+05:00" value-format="offset" value="2026-02-09T14:30:00Z"></nova-datetime>';
    return document.querySelector('nova-datetime').value;
  });
  expect(value).toBe('2026-02-09T19:30:00+05:00');
  expect(value).not.toContain('[');
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd nova && npx playwright test tests/integration/nova-datetime.spec.js --project=integration -g 'value-format|offset'`
Expected: failures — `value-format` not implemented.

- [ ] **Step 3: Implement**

Add to `observedAttributes`:
```javascript
"value-format",
```

Add accessor:
```javascript
/** @returns {"z"|"offset"} */
get valueFormat() {
   return this.getAttribute("value-format") === "offset" ? "offset" : "z";
}
```

Override `formattedValue` (or extend `_formatTemporal` and the `formattedValue` getter). Cleanest:

```javascript
get formattedValue() {
   const inst = this._toTemporal();
   if (!inst) {
      // No valid instant — fall back to raw segment formatting (preserves the
      // current "render in flight" behavior).
      return this._rawFormattedValue();
   }
   return this._formatTemporal(inst);
}
```

Update `_formatTemporal` to branch on `valueFormat`:
```javascript
_formatTemporal(t) {
   if (this.valueFormat === "offset") {
      const zid = this.#zoneId();
      const { date: pd, time: timeRecord } = instantToZonedRecord(t, zid);
      // Build offset suffix from the zone identifier. parseZone returned
      // either "UTC" or a "+HH:MM"/"-HH:MM" string.
      const offsetSuffix = zid === "UTC" ? "+00:00" : zid;
      return `${this.#formatDateFrom(pd)}T${formatTime(timeRecord, this.#smallestUnit)}${offsetSuffix}`;
   }
   // Z form — always derived from UTC projection regardless of display zone.
   const { date: pd, time: timeRecord } = instantToZonedRecord(t, "UTC");
   return `${this.#formatDateFrom(pd)}T${formatTime(timeRecord, this.#smallestUnit)}Z`;
}
```

Wire `value-format` change to a re-render:
In `attributeChangedCallback`:
```javascript
if (name === "value-format" && oldVal !== newVal) {
   // No re-parse needed — just re-emit. The displayed segments don't change.
   // No-op beyond triggering observers / validity refresh if needed.
}
```

- [ ] **Step 4: Run all tests**

Run: `cd nova && npx playwright test --project=integration`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add nova/js/nova-temporal/nova-datetime.js nova/tests/integration/nova-datetime.spec.js
git commit -m "nova-datetime: add value-format attribute (z|offset)"
```

---

## Phase 3 — Base and group

### Task 10: Update `NovaTemporalInputBase` JSDoc/typedef

**Files:**
- Modify: `js/nova-temporal/nova-temporal-input-base.js`

- [ ] **Step 1: Update the typedef**

Replace:
```javascript
/**
 * @typedef {"PlainDateTime"|"PlainDate"|"PlainTime"|"Duration"|null} TemporalTypeName
 */
```
with:
```javascript
/**
 * @typedef {"Instant"|"PlainDate"|"PlainTime"|"Duration"|null} TemporalTypeName
 */
```

- [ ] **Step 2: Rewrite the `.temporal` getter docblock**

Replace the existing 20-line docblock (with the footgun warning and "UTC wall-clock by convention" prose) with:

```javascript
/**
 * Get the current value as a Temporal object.
 *
 * Per-subclass type:
 *   <nova-datetime>     → Temporal.Instant
 *   <nova-date> /
 *   <nova-ordinal-date> → Temporal.PlainDate
 *   <nova-time>         → Temporal.PlainTime
 *   <nova-duration>     → Temporal.Duration
 *
 * Returns `null` when empty, or — for <nova-ordinal-date> in day-only mode
 * — when the component cannot produce a Temporal value at all.
 *
 * @returns {Temporal.Instant|Temporal.PlainDate|Temporal.PlainTime|Temporal.Duration|null}
 */
```

Update the union in the JSDoc for `_toTemporal` and `_formatTemporal` similarly: drop `Temporal.PlainDateTime`, add `Temporal.Instant`.

Update the `static get temporalType()` comment to list `'Instant'` in place of `'PlainDateTime'`.

- [ ] **Step 3: Verify no behavior change**

Run: `cd nova && npx playwright test --project=integration`
Expected: still all pass — this task is documentation only.

- [ ] **Step 4: Commit**

```bash
git add nova/js/nova-temporal/nova-temporal-input-base.js
git commit -m "NovaTemporalInputBase: docs reflect Instant canonical type"
```

---

### Task 11: Update `<nova-temporal-group>` family map + JSDoc

**Files:**
- Modify: `js/nova-temporal/nova-temporal-group.js`

- [ ] **Step 1: Update the family map**

Find:
```javascript
const TEMPORAL_TYPE_TO_FAMILY = {
   PlainDateTime: "datetime",
   PlainDate: "date",
   PlainTime: "time",
   Duration: "duration",
};
```
(or similar near line 89). Replace `PlainDateTime` with `Instant`:
```javascript
const TEMPORAL_TYPE_TO_FAMILY = {
   Instant: "datetime",
   PlainDate: "date",
   PlainTime: "time",
   Duration: "duration",
};
```

- [ ] **Step 2: Sweep JSDoc unions**

In the same file, replace every occurrence of `Temporal.PlainDateTime` with `Temporal.Instant` in `@param`, `@returns`, `@template`, and `@typedef` annotations. Use:

```bash
grep -n 'Temporal.PlainDateTime' nova/js/nova-temporal/nova-temporal-group.js
```

For each line, swap the type. There are ~8 occurrences (see the spec's file-map task list).

Also update the human-readable docblock comment near the top:
```
 *   - PlainDateTime family: nova-datetime
```
to:
```
 *   - Instant family: nova-datetime
```

And the parameter doc near line 1310:
```javascript
* @param {string} temporalType  - "Instant" | "PlainDate" | "PlainTime" | "Duration"
```

- [ ] **Step 3: Run all group tests**

Run: `cd nova && npx playwright test tests/integration/nova-temporal-group.spec.js --project=integration`
Expected: all pass (no behavior change yet — Task 12 adds the compute-mode guard).

- [ ] **Step 4: Commit**

```bash
git add nova/js/nova-temporal/nova-temporal-group.js
git commit -m "nova-temporal-group: map Instant -> datetime family"
```

---

### Task 12: Add compute-mode guard for calendar units on Instant t0

When `t0.temporalType === "Instant"` and any `d[n]` carries `years`, `months`, or `days`, fire `compute-error` and surface `customError`.

**Files:**
- Modify: `js/nova-temporal/nova-temporal-group.js`
- Modify: `tests/integration/nova-temporal-group.spec.js`

- [ ] **Step 1: Write the failing test**

Append to `tests/integration/nova-temporal-group.spec.js`:

```javascript
test('group: compute mode rejects P1D duration on Instant t0', async ({ page }) => {
  await page.goto('/tests/fixtures/nova-temporal-group-compute.html');
  const result = await page.evaluate(async () => {
    return new Promise((resolve) => {
      document.addEventListener('nova-error', (e) => {
        if (e.detail.code === 'compute-error') {
          const g = document.querySelector('nova-temporal-group');
          resolve({
            code: e.detail.code,
            invalid: g.validity.customError === true,
          });
        }
      }, { once: true });
      document.body.innerHTML = `
        <nova-temporal-group>
          <nova-datetime slot="t0" value="2026-02-09T14:30:00Z"></nova-datetime>
          <nova-duration slot="d0" value="P1D"></nova-duration>
        </nova-temporal-group>`;
    });
  });
  expect(result.code).toBe('compute-error');
  expect(result.invalid).toBe(true);
});

test('group: compute mode accepts PT24H duration on Instant t0', async ({ page }) => {
  await page.goto('/tests/fixtures/nova-temporal-group-compute.html');
  const computed = await page.evaluate(() => {
    document.body.innerHTML = `
      <nova-temporal-group>
        <nova-datetime slot="t0" value="2026-02-09T14:30:00Z"></nova-datetime>
        <nova-duration slot="d0" value="PT24H"></nova-duration>
        <output slot="output"><span class="output-value"></span></output>
      </nova-temporal-group>`;
    return new Promise((resolve) =>
      requestAnimationFrame(() => {
        const g = document.querySelector('nova-temporal-group');
        resolve({
          formatted: g.formattedValue,
          invalid: g.validity.customError === true,
        });
      })
    );
  });
  expect(computed.formatted).toBe('2026-02-10T14:30:00Z');
  expect(computed.invalid).toBe(false);
});

test('group: compute mode rejects P1Y on Instant t0', async ({ page }) => {
  await page.goto('/tests/fixtures/nova-temporal-group-compute.html');
  const code = await page.evaluate(async () => {
    return new Promise((resolve) => {
      document.addEventListener('nova-error', (e) => {
        if (e.detail.code === 'compute-error') resolve(e.detail.code);
      }, { once: true });
      document.body.innerHTML = `
        <nova-temporal-group>
          <nova-datetime slot="t0" value="2026-02-09T14:30:00Z"></nova-datetime>
          <nova-duration slot="d0" value="P1Y"></nova-duration>
        </nova-temporal-group>`;
    });
  });
  expect(code).toBe('compute-error');
});

test('group: range mode between two nova-datetime returns Duration', async ({ page }) => {
  await page.goto('/tests/fixtures/nova-temporal-group-range.html');
  const dur = await page.evaluate(() => {
    document.body.innerHTML = `
      <nova-temporal-group>
        <nova-datetime slot="t0" value="2026-02-09T14:00:00Z"></nova-datetime>
        <nova-datetime slot="t1" value="2026-02-09T15:30:00Z"></nova-datetime>
        <output slot="output"><span class="output-value"></span></output>
      </nova-temporal-group>`;
    return new Promise((resolve) =>
      requestAnimationFrame(() => {
        resolve(document.querySelector('nova-temporal-group').formattedValue);
      })
    );
  });
  expect(dur).toBe('PT1H30M');
});
```

- [ ] **Step 2: Run to verify failures**

Run: `cd nova && npx playwright test tests/integration/nova-temporal-group.spec.js --project=integration -g 'compute mode|range mode'`
Expected: the compute-mode guards fail; range mode may pass already.

- [ ] **Step 3: Find the compute-mode arithmetic site**

Run: `grep -n 'compute\|\\.add(' nova/js/nova-temporal/nova-temporal-group.js | head -20`

Locate the function that performs `t0.add(d[0]).add(d[1])…`. Read its body before editing.

- [ ] **Step 4: Add the guard**

Before the `.add()` chain, insert:
```javascript
if (anchor instanceof Temporal.Instant) {
   for (const dur of durations) {
      if (dur.years || dur.months || dur.days) {
         reportNovaError(
            this,
            "compute-error",
            "Calendar-unit durations (years, months, days) cannot be applied to an Instant. Use PT-form (hours/minutes/seconds) instead.",
            { duration: dur.toString() },
         );
         this.#internals.setValidity(
            { customError: true },
            "Calendar-unit duration on Instant t0",
         );
         return null; // or whatever the surrounding contract uses for compute failure
      }
   }
}
```

The exact integration shape depends on the existing compute helper — match the surrounding pattern for invalid-result handling (the file already has a `compute-error` path; mirror it).

For pure-time durations on an Instant, `instant.add({ hours: H, minutes: M, seconds: S, ... })` works directly. No ZonedDateTime needed.

- [ ] **Step 5: Run all group tests**

Run: `cd nova && npx playwright test tests/integration/nova-temporal-group.spec.js --project=integration`
Expected: all pass including the four new ones.

- [ ] **Step 6: Commit**

```bash
git add nova/js/nova-temporal/nova-temporal-group.js nova/tests/integration/nova-temporal-group.spec.js
git commit -m "nova-temporal-group: reject calendar units on Instant t0 in compute mode"
```

---

## Phase 4 — Tests sweep

### Task 13: Add `dst-zones-rejected` edge-case

**Files:**
- Create: `tests/edge-cases/dst-zones-rejected.spec.js`

- [ ] **Step 1: Write the test**

```javascript
import { test, expect } from '../helpers/coverage.js';

test.describe('DST-bearing zones are structurally rejected', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/tests/fixtures/nova-temporal-utils.html');
    await page.waitForFunction(() => window.__temporalReady === true);
  });

  for (const iana of [
    'America/Denver',
    'Europe/London',
    'Asia/Tokyo',
    'Australia/Sydney',
    'Pacific/Auckland',
  ]) {
    test(`parseZone("${iana}") returns null`, async ({ page }) => {
      const r = await page.evaluate((z) => window.parseZone(z), iana);
      expect(r).toBe(null);
    });
  }

  test('nova-clock with IANA zone reports invalid-zone', async ({ page }) => {
    const code = await page.evaluate(async () => {
      return new Promise((resolve) => {
        document.addEventListener('nova-error', (e) => {
          if (e.detail.code === 'invalid-zone') resolve(e.detail.code);
        }, { once: true });
        document.body.innerHTML = '<nova-clock zone="Europe/London"></nova-clock>';
      });
    });
    expect(code).toBe('invalid-zone');
  });

  test('nova-datetime with IANA zone reports invalid-zone', async ({ page }) => {
    const code = await page.evaluate(async () => {
      return new Promise((resolve) => {
        document.addEventListener('nova-error', (e) => {
          if (e.detail.code === 'invalid-zone') resolve(e.detail.code);
        }, { once: true });
        document.body.innerHTML =
          '<nova-datetime zone="America/Denver" value="2026-02-09T14:30:00Z"></nova-datetime>';
      });
    });
    expect(code).toBe('invalid-zone');
  });
});
```

Note: the second and third tests live in `tests/edge-cases/`, which currently runs under the `unit` project per Playwright config (verify). If the project structure routes edge-cases differently, move the component tests to `tests/integration/` and keep only the helper-level tests in this file.

- [ ] **Step 2: Run**

Run: `cd nova && npx playwright test tests/edge-cases/dst-zones-rejected.spec.js`
Expected: all pass.

- [ ] **Step 3: Commit**

```bash
git add nova/tests/edge-cases/dst-zones-rejected.spec.js
git commit -m "edge-cases: DST-bearing zones structurally rejected"
```

---

### Task 14: Sweep tests for residual `PlainDateTime` references

Tests in `parsing.spec.js`, `formatting.spec.js`, `conversion.spec.js`, `validation.spec.js`, `contract.spec.js`, and `readme-examples.spec.js` have been touched in earlier tasks. Sweep for any lingering references and update.

**Files:** Whatever the grep finds.

- [ ] **Step 1: Find remaining references**

```bash
grep -rn 'PlainDateTime\|nowUTC\|datetime-parse-error' nova/tests/
```

- [ ] **Step 2: Update each match**

- `PlainDateTime` in test assertions → `Instant`
- Construct via `Temporal.Instant.from('...Z')` (always include the Z or offset)
- `nowUTC` → drop; use `Temporal.Now.instant()` directly
- `datetime-parse-error` assertions → remove (the code is gone)

If `parseConstraintByType` validation tests reference `"PlainDateTime"` as a string, swap to `"Instant"`.

- [ ] **Step 3: Run all tests**

Run: `cd nova && npx playwright test`
Expected: all pass.

- [ ] **Step 4: Commit**

```bash
git add nova/tests/
git commit -m "tests: sweep residual PlainDateTime references"
```

---

## Phase 5 — Documentation

### Task 15: Rewrite README

This is mechanical but spans many sections. Reuse the design spec's §Documentation section as a checklist.

**Files:**
- Modify: `js/nova-temporal/README.md`

- [ ] **Step 1: Rewrite the top `>[!NOTE]` block**

Replace lines 13–14 with:
```
>[!NOTE]
> Nova's instant-bearing temporal components (`<nova-datetime>`, `<nova-clock>`, `<nova-elapsed>`) use [Temporal.Instant](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Temporal/Instant) as their canonical type. Display happens via on-demand `instant.toZonedDateTimeISO(zoneId)`. The `zone` attribute accepts fixed-offset zones only — military single letters (`Z`, `A`–`Y` excluding `J`) and numeric offsets (`±HH:MM`). IANA names are rejected. DST is excluded by construction.
```

- [ ] **Step 2: Rewrite the Interface Contract table row**

In the table that lists `value`/`temporal`/`temporalType`/`formatTemporal`, change the row for `temporal`:
```
| `temporal` | Temporal.* \| null | `<nova-datetime>` exposes `Temporal.Instant`. `<nova-date>`/`<nova-ordinal-date>` expose `Temporal.PlainDate`. `<nova-time>` exposes `Temporal.PlainTime`. `<nova-duration>` exposes `Temporal.Duration`. |
```

Delete the "footgun" paragraph (the `do not call .toZonedDateTime(nonUTC)` warning) and the example block that follows it. Replace the wider example block with:

````
```javascript
const input = document.querySelector('nova-datetime');

// Boundary — ISO string (always Z on read by default; configurable via value-format)
input.value;                                        // '2026-02-09T14:30:00Z'
input.value = '2026-02-09T15:00:00Z';
input.value = '2026-02-09T15:00:00-05:00';          // stored as '2026-02-09T20:00:00Z'
input.value = '';                                    // clears

// Programmatic — Temporal.Instant
input.temporal;                                     // Temporal.Instant
input.temporal = Temporal.Instant.from('2026-02-09T16:00:00Z');
input.temporal = null;                              // clears
input.temporal = Temporal.PlainDate.from('2026-02-09');  // throws TypeError
```
````

- [ ] **Step 3: Update `## nova-datetime` section**

Add to the attribute table:
```
| `zone` | military letter or numeric offset | `Z` | Display zone (e.g. `Z`, `A`, `-05:00`, `+09:30`). IANA names rejected. |
| `value-format` | `z` `offset` | `z` | `.value` emission format. `z` is always UTC; `offset` reflects the configured zone. |
```

Add a short subsection after the existing Value Format paragraph:
```markdown
### Zone & value-format

The `zone` attribute shifts the displayed wall-clock segments without changing the canonical instant. Setting `zone="-05:00"` on a component with value `2026-02-09T14:30:00Z` displays segments showing `2026-02-09T09:30:00`; `.temporal` still returns the same Instant.

`value-format="offset"` emits `.value` with the configured zone's offset suffix (e.g. `2026-02-09T09:30:00-05:00`), no `[zone]` bracket. `value-format="z"` (default) always emits the canonical Z form.
```

- [ ] **Step 4: Update `## nova-clock` section**

Change the `zone` row description to:
```
| `zone` | military letter or numeric offset | `Z` (UTC) | Display zone (e.g. `Z`, `A`, `-05:00`, `+09:30`). |
```

- [ ] **Step 5: Update `## nova-elapsed` section**

Add under the existing `epoch` row description:
```
The epoch string must include `Z` or a numeric offset; unzoned input is rejected (`invalid-epoch`).
```

- [ ] **Step 6: Update `## nova-temporal-group` section**

Type Compatibility table — change the DateTime row:
```
| DateTime | `nova-datetime` | Only with itself. Canonical type is `Temporal.Instant`. |
```

Error Reporting table — extend the `compute-error` row:
```
| `compute-error` | `<nova-temporal-group>` | A `Temporal.*` op throws while computing the group's output (e.g. `PlainDate.add({ months: 1 }, { overflow: "reject" })`); OR a calendar-unit duration (years/months/days) is applied to an Instant t0 (use `PT`-form durations instead). |
```

Remove the `datetime-parse-error` row from the same table.

- [ ] **Step 7: Update `## Helpers` section**

Remove `nowUTC` from the example import block. Update the boundary-parsing example:
```javascript
const dur = Temporal.Instant.from(startISO).until(Temporal.Instant.from(endISO));
```

If `parseZone` should be advertised, add a brief subsection:
```markdown
### Zone parsing

```javascript
parseZone('Z');         // 'UTC'
parseZone('A');         // '+01:00'
parseZone('-05:00');    // '-05:00'
parseZone('America/Denver'); // null — IANA rejected
```
```

- [ ] **Step 8: Update `## Error Reporting` table**

- Remove the `datetime-parse-error` row.
- Add:
```
| `invalid-zone` | `<nova-datetime>`, `<nova-clock>` | The `zone` attribute is not a military letter, `Z`, or numeric offset. Components render placeholders until corrected. |
```

- [ ] **Step 9: Update `## Architecture` paragraph**

Replace the description of `NovaTemporalInputBase`:
```
`NovaTemporalInputBase` adds the typed-value contract: `temporal` getter/setter, `temporalType`, `formatTemporal()`, and the `_toTemporal` / `_formatTemporal` hooks the five widgets implement. Per-subclass `temporal` type: `Temporal.Instant` for `<nova-datetime>`; `Temporal.PlainDate` for the date components; `Temporal.PlainTime` for `<nova-time>`; `Temporal.Duration` for `<nova-duration>`.
```

- [ ] **Step 10: Run readme-examples test**

Run: `cd nova && npx playwright test tests/integration/readme-examples.spec.js --project=integration`
Expected: pass. If the snippet syntax was tightened, the test fixture (`tests/fixtures/readme-examples.html`) may need a refresh — examine and update.

- [ ] **Step 11: Commit**

```bash
git add nova/js/nova-temporal/README.md nova/tests/fixtures/readme-examples.html
git commit -m "README: Instant canonical type; zone and value-format; remove footgun"
```

---

### Task 16: Sweep demos for unzoned datetimes

**Files:** under `nova/demo/`

- [ ] **Step 1: Find candidates**

```bash
grep -rn 'value="[0-9]\{4\}-[0-9]' nova/demo/ | grep -v 'Z"\|[+-][0-9]\{2\}:[0-9]\{2\}"'
```

Identify any `<nova-datetime>` or `<nova-elapsed>` whose `value` / `epoch` is an unzoned datetime. Edit each to append `Z`.

- [ ] **Step 2: Verify in browser**

If the demos are served locally, run `npm start` (or whatever serves `nova/`) and visit affected pages to confirm the components render without `invalid-epoch` / `RangeError` in the console.

- [ ] **Step 3: Commit**

```bash
git add nova/demo/
git commit -m "demos: zone-suffix datetimes for Instant-canonical components"
```

---

## Self-Review Checklist

After completing all tasks, run:

```bash
cd nova && npx playwright test
```

All projects (unit, integration, visual) should be green.

Then:

```bash
grep -rn 'PlainDateTime\|nowUTC\|datetime-parse-error' nova/js/ nova/tests/ nova/demo/ nova/js/nova-temporal/README.md
```

Expected: no matches. Any residual `PlainDateTime` reference in source code or documentation is a bug.

Finally, confirm the design-spec mapping:

- §Architecture (canonical-type swap, zone format, value-format, unzoned removal): Tasks 1–9, 15.
- §Per-component (datetime/clock/elapsed): Tasks 5, 6, 7, 8, 9.
- §Helper layer (parseZone, instantToZonedRecord, parseAnyDatetime rewrite, parseConstraintByType, nowUTC removal): Tasks 1, 2, 3, 4.
- §Error handling (remove datetime-parse-error, keep paste-*, add invalid-zone, new compute-error trigger): Tasks 3, 8, 12, 15.
- §Group (Instant family, compute-mode guard, JSDoc): Tasks 11, 12.
- §Base typedef/JSDoc: Task 10.
- §Testing: Tasks 1, 2, 3, 5, 6, 7, 8, 9, 12, 13, 14.
- §Documentation: Tasks 10, 11, 15, 16.

`DURATION_COMPARE_ANCHOR` is retained (used by `nova-duration.js` and `nova-temporal-group.js`'s range-mode duration compare — verified non-orphaned during planning).
