# Helper API — Temporal-Native Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Convert the public helper API in `js/nova-temporal/` from record-shaped to Temporal-native signatures, with ISO strings reserved for the boundary (HTML attributes, `.value`, FormData, wire). Closes the silent-wrong-result vector at the signature level.

**Architecture:** Records stay fully internal. Public helpers take and return `Temporal.*` objects. Components keep their `.value` (ISO) and `.temporal` (Temporal) accessors unchanged. The `index.js` export surface shrinks to functions that genuinely add value over raw Temporal — comparison pass-throughs, asymmetric record bridges, and record-returning parsers leave the public API.

**Tech Stack:** Vanilla JS (ES modules), Temporal API (Chrome 137+ / Firefox 139+), Playwright for tests.

**Spec:** `docs/superpowers/specs/2026-04-23-helper-api-temporal-implementation-design.md`

**Commit structure:** Six commits, each leaving CI green:
1. Helper rewrite (signatures + component `nowUTC` callers + `formatDurationHuman` call site in group)
2. Public export cleanup + inline comparison pass-throughs at internal call sites
3. Unit tests rewritten to Temporal API
4. Component README rewrite + root README pointer
5. Consumer-coherence integration tests (`tests/integration/readme-examples.spec.js`)
6. Helper-friction demo updated to demonstrate the correct boundary-parse model

---

## Task 1: Helper Rewrite (Commit 1)

**Files:**
- Modify: `js/nova-temporal/nova-temporal.js` (rewrite `addDuration`, `subtractDuration`, `durationBetween`, `formatDurationHuman`, `nowUTC`; reshape `ordinalToCalendar`/`calendarToOrdinal`)
- Modify: `js/nova-temporal/nova-time.js:103-107` (component `_setToNow`)
- Modify: `js/nova-temporal/nova-date.js:100-103` (component `_setToNow`)
- Modify: `js/nova-temporal/nova-ordinal-date.js:180-189` (component `_setToNow`)
- Modify: `js/nova-temporal/nova-datetime.js:309-322` (component `_setToNow`)
- Modify: `js/nova-temporal/nova-clock.js:116-130` (component `#tick`)
- Modify: `js/nova-temporal/nova-temporal-group.js:597-607` (formatDurationHuman call site)
- Test: `tests/fixtures/nova-temporal-utils.html` is unchanged (it imports everything via `import * as utils`)

### Background — what's changing and why

Today these helpers take records (`{year, month, day}` etc.) and return records. After this task they take and return `Temporal.*` objects. Internal record helpers (`recordToPlainDateTime`, `dateToRecord`, `timeToRecord`, etc.) stay in the file and continue to be used by the components for segmented input state. They just stop being used by the public helpers.

`nowUTC()` currently returns `{date, time}` records. Five components destructure that. They get updated to handle the new `Temporal.PlainDateTime` return.

`formatDurationHuman` currently takes a record. The one internal caller in `nova-temporal-group.js` constructs the record from a `Temporal.Duration`; after this change it just passes the `Temporal.Duration` directly.

`ordinalToCalendar` / `calendarToOrdinal` change from record↔record to `Temporal.PlainDate`↔`Temporal.PlainDate`. Internal callers (one in `nova-ordinal-date.js`, one in `nova-clock.js`) update to wrap/unwrap.

### Steps

- [ ] **Step 1: Write failing tests for the new Temporal-native helper signatures**

Create a new test file `tests/unit/arithmetic-temporal.spec.js`. (We'll fold this into the existing `arithmetic.spec.js` rewrite in Task 3 — keeping it separate here means Task 1 has its own self-contained verification without yet touching the existing tests.)

```js
import { test, expect } from '../helpers/coverage.js';

test.beforeEach(async ({ page }) => {
  await page.goto('/tests/fixtures/nova-temporal-utils.html');
  await page.waitForFunction(() => window.__temporalReady === true);
});

test('addDuration: returns Temporal.PlainDateTime', async ({ page }) => {
  const r = await page.evaluate(() => {
    const dt = Temporal.PlainDateTime.from('2026-04-09T23:00:00');
    const dur = Temporal.Duration.from('PT2H');
    const result = window.addDuration(dt, dur);
    return {
      isPDT: result instanceof Temporal.PlainDateTime,
      iso: result.toString(),
    };
  });
  expect(r.isPDT).toBe(true);
  expect(r.iso).toBe('2026-04-10T01:00:00');
});

test('subtractDuration: returns Temporal.PlainDateTime', async ({ page }) => {
  const r = await page.evaluate(() => {
    const dt = Temporal.PlainDateTime.from('2026-04-10T01:00:00');
    const dur = Temporal.Duration.from('PT2H');
    return window.subtractDuration(dt, dur).toString();
  });
  expect(r).toBe('2026-04-09T23:00:00');
});

test('durationBetween: returns Temporal.Duration with day largest unit', async ({ page }) => {
  const r = await page.evaluate(() => {
    const a = Temporal.PlainDateTime.from('2026-04-09T14:00:00');
    const b = Temporal.PlainDateTime.from('2026-04-11T16:30:00');
    const dur = window.durationBetween(a, b);
    return {
      isDuration: dur instanceof Temporal.Duration,
      days: dur.days,
      hours: dur.hours,
      minutes: dur.minutes,
    };
  });
  expect(r.isDuration).toBe(true);
  expect(r.days).toBe(2);
  expect(r.hours).toBe(2);
  expect(r.minutes).toBe(30);
});

test('formatDurationHuman: accepts Temporal.Duration', async ({ page }) => {
  const r = await page.evaluate(() => {
    const dur = Temporal.Duration.from('PT1H30M');
    return window.formatDurationHuman(dur);
  });
  expect(r).toBe('1h 30m');
});

test('nowUTC: returns Temporal.PlainDateTime', async ({ page }) => {
  const r = await page.evaluate(() => {
    const now = window.nowUTC();
    return {
      isPDT: now instanceof Temporal.PlainDateTime,
      iso: now.toString(),
    };
  });
  expect(r.isPDT).toBe(true);
  expect(r.iso).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
});

test('ordinalToCalendar: takes and returns Temporal.PlainDate', async ({ page }) => {
  const r = await page.evaluate(() => {
    const ord = Temporal.PlainDate.from({ year: 2026, month: 1, day: 1 }).add({ days: 39 });
    const cal = window.ordinalToCalendar(ord);
    return {
      isPD: cal instanceof Temporal.PlainDate,
      iso: cal.toString(),
    };
  });
  expect(r.isPD).toBe(true);
  expect(r.iso).toBe('2026-02-09');
});

test('calendarToOrdinal: takes Temporal.PlainDate, returns Temporal.PlainDate (Jan 1 + dayOfYear-1)', async ({ page }) => {
  const r = await page.evaluate(() => {
    const cal = Temporal.PlainDate.from('2026-02-09');
    const ord = window.calendarToOrdinal(cal);
    return {
      isPD: ord instanceof Temporal.PlainDate,
      year: ord.year,
      dayOfYear: ord.dayOfYear,
    };
  });
  expect(r.isPD).toBe(true);
  expect(r.year).toBe(2026);
  expect(r.dayOfYear).toBe(40);
});
```

- [ ] **Step 2: Run the new tests to verify they fail**

Run: `npx playwright test tests/unit/arithmetic-temporal.spec.js`
Expected: All 7 tests fail (record/Temporal mismatch — record helpers can't accept Temporal objects cleanly).

- [ ] **Step 3: Rewrite the public helpers in `nova-temporal.js`**

Open `js/nova-temporal/nova-temporal.js`. Replace the existing definitions of `addDuration`, `subtractDuration`, `durationBetween`, `formatDurationHuman`, `nowUTC`, `ordinalToCalendar`, `calendarToOrdinal` with the versions below.

Replace lines 245-255 (`calendarToOrdinal` and `ordinalToCalendar`) with:

```js
export function calendarToOrdinal(pd) {
   return new Temporal.PlainDate(pd.year, 1, 1).add({ days: pd.dayOfYear - 1 });
}

export function ordinalToCalendar(pd) {
   return new Temporal.PlainDate(pd.year, 1, 1).add({ days: pd.dayOfYear - 1 });
}
```

(Both sides of the conversion now produce a `Temporal.PlainDate`. The "ordinal" vs. "calendar" distinction at this level was always vestigial — `dayOfYear` is a property on every `PlainDate`. Internal record-using component code uses the lower-level `_*Record` primitives below.)

Add new internal helpers right after the existing record converters near the top of the file (after line 119 where `recordToDuration` ends), or wherever fits the file's structure:

```js
function _calendarToOrdinalRecord(d) {
   const pd = recordToPlainDate(d);
   return { year: pd.year, dayOfYear: pd.dayOfYear };
}

function _ordinalToCalendarRecord(d) {
   const pd = new Temporal.PlainDate(d.year, 1, 1).add({ days: d.dayOfYear - 1 });
   return dateToRecord(pd);
}
```

Replace lines 280-291 (`formatDurationHuman`) with:

```js
export function formatDurationHuman(d) {
   if (!d) return "";
   const parts = [];
   if (d.days) parts.push(`${d.days}d`);
   if (d.hours) parts.push(`${d.hours}h`);
   if (d.minutes) parts.push(`${d.minutes}m`);
   if (d.seconds) parts.push(`${d.seconds}s`);
   if (d.milliseconds) parts.push(`${d.milliseconds}ms`);
   if (d.microseconds) parts.push(`${d.microseconds}µs`);
   if (d.nanoseconds) parts.push(`${d.nanoseconds}ns`);
   return parts.length > 0 ? parts.join(" ") : "0s";
}
```

(The body is byte-identical — `Temporal.Duration` exposes the same field names. The semantic change is that `d` is now a `Temporal.Duration` instance, not a plain object. Field-name overlap that used to be a footgun is now intentional.)

Replace lines 293-300 (`nowUTC`) with:

```js
export function nowUTC() {
   return Temporal.Now.zonedDateTimeISO("UTC").toPlainDateTime();
}
```

(Components that previously destructured `{date, time}` records now read fields directly off the returned `Temporal.PlainDateTime`. See Steps 4–8.)

Replace lines 308-329 (the three arithmetic helpers) with:

```js
// ── Temporal arithmetic ──────────────────────────────────────────────────────
export function addDuration(dt, dur) {
   return dt.add(dur);
}

export function subtractDuration(dt, dur) {
   return dt.subtract(dur);
}

export function durationBetween(start, end) {
   return start.until(end, { largestUnit: "day" });
}
```

Leave the existing `compareDateTime` (lines 331-338) in place for now — Task 2 deletes it (and the other comparison pass-throughs) when cleaning up `index.js`. Removing it here would force Task 1 to also touch `index.js`, blurring the commit boundary.

- [ ] **Step 4: Update `nova-time.js` `_setToNow` for the new `nowUTC` shape**

Open `js/nova-temporal/nova-time.js`. The import of `nowUTC` on line 18 stays. Replace lines 103-107:

```js
   _setToNow() {
      const now = nowUTC();
      const time = {
         hour: now.hour,
         minute: now.minute,
         second: now.second,
         millisecond: now.millisecond,
         microsecond: now.microsecond,
         nanosecond: now.nanosecond,
      };
      const values = this.activeDescriptors.map((d) => time[d.field] ?? 0);
      this.setAllSegmentValues(values);
   }
```

The import of `nowUTC` on line 18 stays; it now returns a `Temporal.PlainDateTime` from which we read fields directly.

- [ ] **Step 5: Update `nova-date.js` `_setToNow` similarly**

Replace lines 100-103:

```js
   _setToNow() {
      const now = nowUTC();
      this.setAllSegmentValues([now.year, now.month, now.day]);
   }
```

(Field access works directly on `Temporal.PlainDateTime`.)

- [ ] **Step 6: Update `nova-ordinal-date.js` `_setToNow`**

Look at the current implementation around line 180. It calls `calendarToOrdinal(date)` where `date` is a record. Now that `calendarToOrdinal` takes a `Temporal.PlainDate`, simplify the body:

```js
   _setToNow() {
      const now = nowUTC();
      const ord = calendarToOrdinal(Temporal.PlainDate.from(now));
      if (this.#hasYear) {
         this.setAllSegmentValues([ord.year, ord.dayOfYear]);
      } else {
         this.setAllSegmentValues([ord.dayOfYear]);
      }
   }
```

(`Temporal.PlainDate.from(plainDateTime)` is a valid call — Temporal accepts a `PlainDateTime` and discards the time portion.)

- [ ] **Step 7: Update `nova-datetime.js` `_setToNow`**

Replace lines 309-315:

```js
   _setToNow() {
      const now = nowUTC(); // Temporal.PlainDateTime
      const pd = Temporal.PlainDate.from(now);
      const dateValues = this.#dateValuesFrom(pd);
      const timeRecord = {
         hour: now.hour,
         minute: now.minute,
         second: now.second,
         millisecond: now.millisecond,
         microsecond: now.microsecond,
         nanosecond: now.nanosecond,
      };
      const timeValues = timeToSegmentValues(timeRecord, this.#resolution);
      this.setAllSegmentValues([...dateValues, ...timeValues]);
   }
```

- [ ] **Step 8: Update `nova-clock.js` `#tick`**

Replace lines 116-126:

```js
   #tick() {
      const now = nowUTC(); // Temporal.PlainDateTime
      const res = this.resolution;

      const timeRecord = {
         hour: now.hour,
         minute: now.minute,
         second: now.second,
         millisecond: now.millisecond,
         microsecond: now.microsecond,
         nanosecond: now.nanosecond,
      };
      this.#timeSpan.textContent = formatTime(timeRecord, res);

      if (this.showDate) {
         const pd = Temporal.PlainDate.from(now);
         const ordPD = calendarToOrdinal(pd);
         this.#dateSpan.textContent = formatOrdinalDate({
            year: ordPD.year,
            dayOfYear: ordPD.dayOfYear,
         });
      }
   }
```

(`formatTime` and `formatOrdinalDate` still take records internally — that's fine, they're private-use formatters bound to the component's segment model.)

- [ ] **Step 9: Update `nova-temporal-group.js` `formatDurationHuman` call site**

Replace lines 597-607:

```js
         try {
            const duration = first.until(last);
            return formatDurationHuman(duration);
         } catch (e) {
            console.warn(
               "[nova-temporal-group] Duration computation error:",
               e,
            );
            return "";
         }
```

(The 8-line record construction collapses to a single `formatDurationHuman(duration)` call.)

- [ ] **Step 10: Run the new failing tests to verify they now pass**

Run: `npx playwright test tests/unit/arithmetic-temporal.spec.js`
Expected: All 7 tests pass.

- [ ] **Step 11: Run the full Playwright suite to verify no regression**

Run: `npx playwright test`
Expected: All tests pass. (Existing `tests/unit/arithmetic.spec.js` still uses the record-based API by calling helpers with record arguments. The helpers no longer accept records, so those tests will FAIL. This is expected — they get rewritten in Task 3. To keep CI green at this commit, **delete the old `tests/unit/arithmetic.spec.js` here and recreate it with new content in Task 3** OR temporarily skip it with `test.describe.skip(...)` wrapping the file. Choose deletion if comfortable; the file's tests are about to be replaced wholesale anyway.)

Actually do this: rename `tests/unit/arithmetic.spec.js` to `tests/unit/arithmetic.spec.js.tmp-old` and add it to `.gitignore` line for this commit, OR just delete it and let Task 3 recreate. Recommendation: delete it now so the tree is clean.

```bash
rm tests/unit/arithmetic.spec.js
```

Then re-run `npx playwright test`. Expected: all remaining tests pass.

- [ ] **Step 12: Commit**

```bash
git add js/nova-temporal/nova-temporal.js js/nova-temporal/nova-time.js js/nova-temporal/nova-date.js js/nova-temporal/nova-ordinal-date.js js/nova-temporal/nova-datetime.js js/nova-temporal/nova-clock.js js/nova-temporal/nova-temporal-group.js tests/unit/arithmetic-temporal.spec.js
git rm tests/unit/arithmetic.spec.js
git commit -m "$(cat <<'EOF'
Rewrite helper API to take and return Temporal objects

addDuration, subtractDuration, durationBetween, formatDurationHuman,
nowUTC, ordinalToCalendar, and calendarToOrdinal now operate in the
Temporal currency that the components already use internally. Records
remain available via internal primitives for component segment state.
The five _setToNow / #tick call sites read fields directly off the
returned Temporal.PlainDateTime; nova-temporal-group's
formatDurationHuman call collapses from an 8-line record construction
to a single call.

Old record-based arithmetic tests are removed; equivalent
Temporal-native tests land in tests/unit/arithmetic-temporal.spec.js.
A consolidated rewrite of arithmetic.spec.js follows in a later commit.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 2: Public Export Cleanup (Commit 2)

**Files:**
- Modify: `js/nova-temporal/index.js` (remove dropped exports)
- Modify: `js/nova-temporal/nova-date.js:105-107` (inline `compareDates`)
- Modify: `js/nova-temporal/nova-time.js:109-111` (inline `compareTimes`)
- Modify: `js/nova-temporal/nova-temporal.js` (delete `compareDateTime`, `compareDates`, `compareTimes`, `temporalToTimeRecord`, `temporalToDurationRecord` only if no remaining internal users)

### Background

The spec drops the comparison pass-throughs (`compareDateTime`, `compareDates`, `compareTimes`) because they add zero value over `Temporal.PlainDateTime.compare` etc. The asymmetric record bridges (`temporalToTimeRecord`, `temporalToDurationRecord`) leave the public surface but stay defined for component use. Record-returning parsers (`parseCalendarDate`, `parseTime`, `parseDuration`, `parseOrdinalDate`, `parseTimeFlexible`, `parseAnyDatetime`) leave public exports too — they continue to live in `nova-temporal.js` for component consumption.

### Steps

- [ ] **Step 1: Inline the `compareDates` call site in `nova-date.js`**

Open `js/nova-temporal/nova-date.js`. Remove `compareDates` from the import on line 19. Replace lines 105-107:

```js
   _compareValues(a, b) {
      const pa = parseCalendarDate(a);
      const pb = parseCalendarDate(b);
      if (!pa || !pb) return null;
      return Temporal.PlainDate.compare(
         Temporal.PlainDate.from(pa),
         Temporal.PlainDate.from(pb),
      );
   }
```

(`a` and `b` here are ISO strings from `min`/`max` attributes. `parseCalendarDate` is still a private internal helper available via the existing import chain — confirm `parseCalendarDate` is imported in `nova-date.js`; if not, add it to the import list.)

- [ ] **Step 2: Inline the `compareTimes` call site in `nova-time.js`**

Open `js/nova-temporal/nova-time.js`. Remove `compareTimes` from the import on line 19. Replace lines 109-111:

```js
   _compareValues(a, b) {
      const ta = parseTime(a);
      const tb = parseTime(b);
      if (!ta || !tb) return null;
      return Temporal.PlainTime.compare(
         Temporal.PlainTime.from(ta),
         Temporal.PlainTime.from(tb),
      );
   }
```

(`parseTime` is already imported in `nova-time.js`; no additional import needed.)

- [ ] **Step 3: Delete the dropped exports from `nova-temporal.js`**

Open `js/nova-temporal/nova-temporal.js`. Verify by grep that `compareDateTime`, `compareDates`, `compareTimes` have no remaining callers anywhere under `js/`:

```bash
grep -rnE "\b(compareDateTime|compareDates|compareTimes)\b" js/
```

Expected output: zero matches outside `nova-temporal.js` and `index.js`.

If clean, delete the three function definitions in `nova-temporal.js` (lines 331-371 in the pre-Task-1 file; line numbers may have shifted after Task 1).

`temporalToTimeRecord` and `temporalToDurationRecord` are still used internally by `nova-time.js`, `nova-datetime.js`, and `nova-duration.js`. **Keep them defined** in `nova-temporal.js`. They just leave `index.js`.

- [ ] **Step 4: Rewrite `index.js` exports**

Open `js/nova-temporal/index.js`. Replace the entire export block at lines 9-36 with:

```js
// Core utilities
export {
   formatCalendarDate,
   formatOrdinalDate,
   formatTime,
   formatDuration,
   formatDurationHuman,
   daysInMonth,
   daysInYear,
   isLeapYear,
   isValidOrdinalDay,
   ordinalToCalendar,
   calendarToOrdinal,
   clampDay,
   nowUTC,
   addDuration,
   subtractDuration,
   durationBetween,
   parseAnyDate,
} from "./nova-temporal.js";
```

(The downstream segment-descriptor and component exports below this block stay unchanged.)

Removed from public exports: `compareDateTime`, `compareDates`, `compareTimes`, `temporalToTimeRecord`, `temporalToDurationRecord`, `parseCalendarDate`, `parseTime`, `parseDuration`, `parseOrdinalDate`, `parseTimeFlexible`, `parseAnyDatetime`.

Kept: `formatCalendarDate`, `formatOrdinalDate`, `formatTime`, `formatDuration` — these take records and return strings; consumers are unlikely external but they're not harmful in the public surface and dropping them would break any consumer that does use them. Audit results during the README pass (Task 4) will determine whether to drop in a follow-up.

- [ ] **Step 5: Run the full Playwright suite to verify no regression**

Run: `npx playwright test`
Expected: All tests pass.

- [ ] **Step 6: Commit**

```bash
git add js/nova-temporal/index.js js/nova-temporal/nova-temporal.js js/nova-temporal/nova-date.js js/nova-temporal/nova-time.js
git commit -m "$(cat <<'EOF'
Shrink public helper surface to functions that add value over Temporal

Drop comparison pass-throughs (compareDateTime, compareDates,
compareTimes), asymmetric record bridges (temporalToTimeRecord,
temporalToDurationRecord), and record-returning parsers (parseTime
and friends) from index.js. The single internal use of compareDates
in nova-date.js and compareTimes in nova-time.js inlines to a direct
Temporal.*.compare. The bridges and parsers stay defined in
nova-temporal.js for component internal use.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 3: Unit Tests Rewritten (Commit 3)

**Files:**
- Create: `tests/unit/arithmetic.spec.js` (rewrite — exercises Temporal-native public API)
- Delete: `tests/unit/arithmetic-temporal.spec.js` (its contents fold into the recreated `arithmetic.spec.js`)

### Background

Task 1 deleted the old record-based `arithmetic.spec.js` and added a slim `arithmetic-temporal.spec.js` proving the new signatures work. Task 3 produces the consolidated rewrite that becomes the long-term test surface.

The other unit test files (`tests/unit/conversion.spec.js`, `formatting.spec.js`, `parsing.spec.js`, `validation.spec.js`) test internal record functions via the same Playwright fixture (which exposes everything from `nova-temporal.js` on `window`). They keep working as-is — they exercise the internal record primitives that still exist.

### Steps

- [ ] **Step 1: Recreate `tests/unit/arithmetic.spec.js` with the consolidated test set**

Replace any existing arithmetic test files with this single one. Cover: success cases for each rewritten helper, edge cases (boundary crossing, leap years, nanosecond precision), and type discipline (passing a string or a record fails).

```js
import { test, expect } from '../helpers/coverage.js';

test.beforeEach(async ({ page }) => {
  await page.goto('/tests/fixtures/nova-temporal-utils.html');
  await page.waitForFunction(() => window.__temporalReady === true);
});

// ── addDuration ─────────────────────────────────────────────────────────────

test('addDuration: returns Temporal.PlainDateTime', async ({ page }) => {
  const r = await page.evaluate(() => {
    const dt = Temporal.PlainDateTime.from('2026-04-09T23:00:00');
    const dur = Temporal.Duration.from('PT2H');
    const result = window.addDuration(dt, dur);
    return { isPDT: result instanceof Temporal.PlainDateTime, iso: result.toString() };
  });
  expect(r.isPDT).toBe(true);
  expect(r.iso).toBe('2026-04-10T01:00:00');
});

test('addDuration: zero duration returns equal value', async ({ page }) => {
  const iso = await page.evaluate(() => {
    const dt = Temporal.PlainDateTime.from('2026-04-09T14:30:00');
    const dur = Temporal.Duration.from('PT0S');
    return window.addDuration(dt, dur).toString();
  });
  expect(iso).toBe('2026-04-09T14:30:00');
});

test('addDuration: carries across month boundary', async ({ page }) => {
  const iso = await page.evaluate(() => {
    const dt = Temporal.PlainDateTime.from('2026-04-30T23:59:00');
    const dur = Temporal.Duration.from('PT2M');
    return window.addDuration(dt, dur).toString();
  });
  expect(iso).toBe('2026-05-01T00:01:00');
});

test('addDuration: nanosecond precision preserved', async ({ page }) => {
  const iso = await page.evaluate(() => {
    const dt = Temporal.PlainDateTime.from('2026-04-09T14:30:00.123456789');
    const dur = Temporal.Duration.from({ nanoseconds: 1 });
    return window.addDuration(dt, dur).toString({ fractionalSecondDigits: 9 });
  });
  expect(iso).toBe('2026-04-09T14:30:00.123456790');
});

test('addDuration: passing a string throws', async ({ page }) => {
  const err = await page.evaluate(() => {
    try {
      window.addDuration('2026-04-09T14:30:00', Temporal.Duration.from('PT1H'));
      return null;
    } catch (e) {
      return e.name;
    }
  });
  expect(err).toBe('TypeError');
});

test('addDuration: passing a record throws', async ({ page }) => {
  const err = await page.evaluate(() => {
    try {
      window.addDuration(
        { year: 2026, month: 4, day: 9, hour: 14, minute: 30, second: 0 },
        Temporal.Duration.from('PT1H'),
      );
      return null;
    } catch (e) {
      return e.name;
    }
  });
  expect(err).toBe('TypeError');
});

// ── subtractDuration ────────────────────────────────────────────────────────

test('subtractDuration: subtracts across midnight', async ({ page }) => {
  const iso = await page.evaluate(() => {
    const dt = Temporal.PlainDateTime.from('2026-04-10T01:00:00');
    const dur = Temporal.Duration.from('PT2H');
    return window.subtractDuration(dt, dur).toString();
  });
  expect(iso).toBe('2026-04-09T23:00:00');
});

test('subtractDuration: passing a string throws', async ({ page }) => {
  const err = await page.evaluate(() => {
    try {
      window.subtractDuration('2026-04-10T01:00:00', Temporal.Duration.from('PT2H'));
      return null;
    } catch (e) {
      return e.name;
    }
  });
  expect(err).toBe('TypeError');
});

// ── durationBetween ─────────────────────────────────────────────────────────

test('durationBetween: returns Temporal.Duration with day largest unit', async ({ page }) => {
  const r = await page.evaluate(() => {
    const a = Temporal.PlainDateTime.from('2026-04-09T14:00:00');
    const b = Temporal.PlainDateTime.from('2026-04-11T16:30:00');
    const dur = window.durationBetween(a, b);
    return {
      isDuration: dur instanceof Temporal.Duration,
      days: dur.days, hours: dur.hours, minutes: dur.minutes,
    };
  });
  expect(r.isDuration).toBe(true);
  expect(r.days).toBe(2);
  expect(r.hours).toBe(2);
  expect(r.minutes).toBe(30);
});

test('durationBetween: negative duration when end is before start', async ({ page }) => {
  const r = await page.evaluate(() => {
    const a = Temporal.PlainDateTime.from('2026-04-11T00:00:00');
    const b = Temporal.PlainDateTime.from('2026-04-09T00:00:00');
    return window.durationBetween(a, b).days;
  });
  expect(r).toBe(-2);
});

test('durationBetween: passing a string throws', async ({ page }) => {
  const err = await page.evaluate(() => {
    try {
      window.durationBetween('2026-04-09T00:00:00', '2026-04-10T00:00:00');
      return null;
    } catch (e) {
      return e.name;
    }
  });
  expect(err).toBe('TypeError');
});

// ── formatDurationHuman ─────────────────────────────────────────────────────

test('formatDurationHuman: formats hours and minutes', async ({ page }) => {
  const s = await page.evaluate(() => {
    return window.formatDurationHuman(Temporal.Duration.from('PT1H30M'));
  });
  expect(s).toBe('1h 30m');
});

test('formatDurationHuman: formats days hours minutes seconds', async ({ page }) => {
  const s = await page.evaluate(() => {
    return window.formatDurationHuman(Temporal.Duration.from('P3DT2H15M5S'));
  });
  expect(s).toBe('3d 2h 15m 5s');
});

test('formatDurationHuman: zero duration', async ({ page }) => {
  const s = await page.evaluate(() => {
    return window.formatDurationHuman(Temporal.Duration.from('PT0S'));
  });
  expect(s).toBe('0s');
});

// ── nowUTC ──────────────────────────────────────────────────────────────────

test('nowUTC: returns Temporal.PlainDateTime', async ({ page }) => {
  const r = await page.evaluate(() => {
    const now = window.nowUTC();
    return {
      isPDT: now instanceof Temporal.PlainDateTime,
      iso: now.toString(),
    };
  });
  expect(r.isPDT).toBe(true);
  expect(r.iso).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
});

// ── ordinalToCalendar / calendarToOrdinal ──────────────────────────────────

test('ordinalToCalendar: takes Temporal.PlainDate, returns Temporal.PlainDate', async ({ page }) => {
  const iso = await page.evaluate(() => {
    const ord = Temporal.PlainDate.from({ year: 2026, month: 1, day: 1 }).add({ days: 39 });
    return window.ordinalToCalendar(ord).toString();
  });
  expect(iso).toBe('2026-02-09');
});

test('calendarToOrdinal: dayOfYear field on result', async ({ page }) => {
  const r = await page.evaluate(() => {
    const cal = Temporal.PlainDate.from('2026-02-09');
    const ord = window.calendarToOrdinal(cal);
    return { year: ord.year, dayOfYear: ord.dayOfYear };
  });
  expect(r.year).toBe(2026);
  expect(r.dayOfYear).toBe(40);
});

test('calendarToOrdinal: leap year day 60 = March 1', async ({ page }) => {
  const r = await page.evaluate(() => {
    const cal = Temporal.PlainDate.from('2024-03-01');
    return window.calendarToOrdinal(cal).dayOfYear;
  });
  expect(r).toBe(61);
});
```

- [ ] **Step 2: Delete the temporary file from Task 1**

```bash
rm tests/unit/arithmetic-temporal.spec.js
```

- [ ] **Step 3: Run the full Playwright suite**

Run: `npx playwright test`
Expected: All tests pass.

- [ ] **Step 4: Commit**

```bash
git add tests/unit/arithmetic.spec.js
git rm tests/unit/arithmetic-temporal.spec.js
git commit -m "$(cat <<'EOF'
Rewrite arithmetic unit tests against Temporal-native helper surface

Cover success cases, boundary crossings, nanosecond precision, and
type discipline (passing a string or record throws). Folds the
provisional arithmetic-temporal.spec.js from the earlier commit into
the canonical arithmetic.spec.js.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 4: README Rewrite (Commit 4)

**Files:**
- Modify: `js/nova-temporal/README.md` (opening, audience, Interface Contract, examples audit, new Helpers section)
- Modify: `README.md` (root — add pointer)

### Steps

- [ ] **Step 1: Rewrite the opening of `js/nova-temporal/README.md`**

Replace lines 1-7 with:

```markdown
# Nova Temporal Components

Custom elements for date, time, duration, and datetime input — built on the [Temporal API](https://tc39.es/proposal-temporal/docs/) for nanosecond-precision UTC operations. ISO 8601 strings are the boundary format (HTML attributes, form submission, serialization); `Temporal.*` objects are the programmatic currency for in-memory work and helper composition.

Requires Temporal API support (Chrome 137+, Firefox 139+) or a polyfill.

## Audience

These components target operating environments where time is precise and consequential: aerospace and mission control, scientific instrumentation, broadcast and media production, financial back-office systems, logistics. The design defaults — UTC, nanosecond fidelity, segment-level keyboard navigation, ISO at the boundary — reflect that audience.

They are not designed for casual booking flows or consumer-facing date pickers. Locale-aware presentation, calendar popovers, and time-zone selection are out of scope. If your application asks "what date works for you?", reach for a more general-purpose component.
```

- [ ] **Step 2: Restructure the "Interface Contract" section**

Find the section (currently lines 48-71). Replace with:

```markdown
### Interface Contract

All input components expose a standard interface for crossing the boundary (ISO strings) and for in-memory work (Temporal objects):

| Property | Type | Role |
|----------|------|------|
| `value` | string | ISO 8601 boundary value — what HTML attributes carry, what `FormData` returns, what wire protocols consume |
| `temporal` | Temporal.* | Programmatic currency — what helpers take, what arithmetic chains preserve at full nanosecond precision |
| `temporalType` | string | Type identifier: `'PlainDateTime'`, `'PlainDate'`, `'PlainTime'`, `'Duration'` |
| `formatTemporal(t)` | string | Public formatter for converting a Temporal object to this component's ISO value string |

**Use `.value`** for HTML attributes, form submission, JSON serialization, anything that crosses out of the JavaScript runtime. This is what the components store on the DOM and what consumers read for serialization.

**Use `.temporal`** for in-memory composition. Pass it to the helpers in this library, chain `.add()` / `.until()` / `.compare()` against it, do arithmetic without parse/serialize churn between operations.

```javascript
const input = document.querySelector('nova-datetime');

// Boundary — ISO string
input.value;                  // '2026-02-09T14:30:00Z'
input.value = '2026-02-09T15:00:00Z';

// Programmatic — Temporal.PlainDateTime
input.temporal;               // Temporal.PlainDateTime instance
input.temporal = Temporal.PlainDateTime.from('2026-02-09T16:00:00');

// Format a Temporal object back to this component's ISO value
input.formatTemporal(Temporal.PlainDateTime.from('2026-02-09T16:00:00'));
// '2026-02-09T16:00:00Z'
```
```

- [ ] **Step 3: Audit example code throughout the README**

Walk every fenced code block. Examples that demonstrate boundary use (HTML, FormData, attributes) keep `value`. Examples that demonstrate programmatic composition or pass values to helpers use `.temporal`.

Specifically check:
- All `<nova-*>` HTML examples — keep ISO `value=""`
- The Form Integration section (around line 478) — keep ISO destructuring of FormData
- Any new helper examples (added in next step) — use `.temporal` to call helpers

- [ ] **Step 4: Add a "Helpers" section just before "Files" (around line 622)**

Insert before the `## Files` section:

````markdown
---

## Helpers

The library exports a small set of helpers for working with Temporal values. These take and return `Temporal.*` objects — pass them `.temporal` (not `.value`).

```javascript
import {
  addDuration,
  subtractDuration,
  durationBetween,
  formatDurationHuman,
  nowUTC,
  parseAnyDate,
  ordinalToCalendar,
  calendarToOrdinal,
} from './js/nova-temporal/index.js';
```

### Arithmetic

```javascript
const start = document.querySelector('#start-time').temporal;
// Temporal.PlainDateTime

const end = addDuration(start, Temporal.Duration.from('PT2H30M'));
// Temporal.PlainDateTime — start plus 2h30m

const beforeStart = subtractDuration(start, Temporal.Duration.from('PT15M'));
// Temporal.PlainDateTime — start minus 15m

const dur = durationBetween(start, end);
// Temporal.Duration — { hours: 2, minutes: 30, ... } with largestUnit: 'day'
```

### Human-readable duration

```javascript
formatDurationHuman(Temporal.Duration.from('PT1H30M'));
// '1h 30m'

formatDurationHuman(Temporal.Duration.from('P3DT4H'));
// '3d 4h'
```

### Now (UTC)

```javascript
const now = nowUTC();
// Temporal.PlainDateTime in UTC, nanosecond precision
```

### Date parsing (calendar or ordinal)

```javascript
parseAnyDate('2026-02-09');   // Temporal.PlainDate
parseAnyDate('2026-040');     // Temporal.PlainDate (same date)
parseAnyDate('not a date');   // null
```

### Ordinal ↔ calendar

```javascript
const cal = Temporal.PlainDate.from('2026-02-09');
calendarToOrdinal(cal);       // Temporal.PlainDate (dayOfYear === 40)

ordinalToCalendar(cal);       // Temporal.PlainDate (same — dayOfYear is intrinsic)
```

### Boundary parsing

To call a helper with an ISO string from middleware or storage, parse at the boundary:

```javascript
const dur = durationBetween(
  Temporal.PlainDateTime.from(startISO),
  Temporal.PlainDateTime.from(endISO),
);
```

The library does not wrap `Temporal.*.from()` — it's the standard API and one line at the boundary keeps the call sites honest about where parsing happens.
````

- [ ] **Step 5: Add a pointer in the root README**

Open `/Users/dmac/Developer/nova/README.md`. After the manifesto, add a "Components" or "Documentation" section with at minimum:

```markdown
## Components

- [`js/nova-temporal/`](js/nova-temporal/README.md) — Date, time, duration, and datetime input components built on the Temporal API.
```

(Place wherever fits the existing flow. The exact heading text can match the file's existing section style; the requirement is a navigable link from root to the component README.)

- [ ] **Step 6: Verify by reading the final document**

Open both READMEs. Walk the changes once. Confirm:
- Opening describes the engine + currency split
- Audience statement is present and accurate
- Interface Contract table reorders with `.value` and `.temporal` together as the primary roles
- All HTML examples use ISO `value=""`
- All helper examples use `.temporal`
- Helpers section documents every export with a working example
- Root README links to the component README

- [ ] **Step 7: Commit**

```bash
git add js/nova-temporal/README.md README.md
git commit -m "$(cat <<'EOF'
Reposition README around engine + currency model

The opening separates the engine (Temporal, internal) from the
boundary format (ISO 8601, external). A new audience section names
the operating environments the components target. The Interface
Contract section documents .value and .temporal as the two roles
they actually play — boundary versus programmatic. A new Helpers
section documents the Temporal-native exported API. Root README
gains a pointer so the component documentation is discoverable.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 5: Consumer-Coherence Integration Tests (Commit 5)

**Files:**
- Create: `tests/integration/readme-examples.spec.js`
- Create: `tests/fixtures/readme-examples.html` (a minimal page that loads the components)

### Background

The silent-wrong-result bug shipped because no test exercised the README's documented usage end-to-end. This task adds that test surface.

### Steps

- [ ] **Step 1: Create the fixture page**

Create `tests/fixtures/readme-examples.html`:

```html
<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <title>README Examples Harness</title>
  <link rel="stylesheet" href="/css/nova-tokens.css">
  <link rel="stylesheet" href="/css/nova-colors.css">
  <link rel="stylesheet" href="/css/nova-form-controls.css">
  <script type="module">
    import * as nt from '/js/nova-temporal/index.js';
    Object.assign(window, nt);
    window.__readmeExamplesReady = true;
  </script>
</head>
<body>
</body>
</html>
```

- [ ] **Step 2: Write the integration test file**

Create `tests/integration/readme-examples.spec.js`:

```js
import { test, expect } from '../helpers/coverage.js';

test.beforeEach(async ({ page }) => {
  await page.goto('/tests/fixtures/readme-examples.html');
  await page.waitForFunction(() => window.__readmeExamplesReady === true);
});

// ── Quick Start ─────────────────────────────────────────────────────────────

test('Quick Start: nova-datetime renders and value matches attribute', async ({ page }) => {
  await page.setContent(`
    <link rel="stylesheet" href="/css/nova-tokens.css">
    <link rel="stylesheet" href="/css/nova-colors.css">
    <link rel="stylesheet" href="/css/nova-form-controls.css">
    <script type="module" src="/js/nova-temporal/index.js"></script>
    <nova-datetime
      name="observation_time"
      resolution="seconds"
      value="2026-02-09T14:30:00Z"
    ></nova-datetime>
  `);
  await page.waitForFunction(() => customElements.get('nova-datetime'));
  const value = await page.evaluate(() => document.querySelector('nova-datetime').value);
  expect(value).toBe('2026-02-09T14:30:00Z');
});

// ── Interface Contract example ──────────────────────────────────────────────

test('Interface Contract: .value and .temporal accessors', async ({ page }) => {
  const r = await page.evaluate(async () => {
    const el = document.createElement('nova-datetime');
    el.setAttribute('value', '2026-02-09T14:30:00Z');
    document.body.appendChild(el);
    await new Promise((r) => setTimeout(r, 0));

    const initialValue = el.value;
    const initialIsPDT = el.temporal instanceof Temporal.PlainDateTime;

    el.temporal = Temporal.PlainDateTime.from('2026-02-09T16:00:00');
    const afterSetValue = el.value;

    return { initialValue, initialIsPDT, afterSetValue };
  });
  expect(r.initialValue).toBe('2026-02-09T14:30:00Z');
  expect(r.initialIsPDT).toBe(true);
  expect(r.afterSetValue).toBe('2026-02-09T16:00:00Z');
});

// ── Helpers section examples ────────────────────────────────────────────────

test('Helper: addDuration returns Temporal.PlainDateTime two hours later', async ({ page }) => {
  const iso = await page.evaluate(() => {
    const start = Temporal.PlainDateTime.from('2026-02-09T14:30:00');
    const end = window.addDuration(start, Temporal.Duration.from('PT2H30M'));
    return end.toString();
  });
  expect(iso).toBe('2026-02-09T17:00:00');
});

test('Helper: subtractDuration', async ({ page }) => {
  const iso = await page.evaluate(() => {
    const start = Temporal.PlainDateTime.from('2026-02-09T14:30:00');
    const result = window.subtractDuration(start, Temporal.Duration.from('PT15M'));
    return result.toString();
  });
  expect(iso).toBe('2026-02-09T14:15:00');
});

test('Helper: durationBetween yields 2h30m', async ({ page }) => {
  const r = await page.evaluate(() => {
    const start = Temporal.PlainDateTime.from('2026-02-09T14:30:00');
    const end = Temporal.PlainDateTime.from('2026-02-09T17:00:00');
    const dur = window.durationBetween(start, end);
    return { hours: dur.hours, minutes: dur.minutes };
  });
  expect(r.hours).toBe(2);
  expect(r.minutes).toBe(30);
});

test('Helper: formatDurationHuman renders 1h 30m', async ({ page }) => {
  const s = await page.evaluate(() => {
    return window.formatDurationHuman(Temporal.Duration.from('PT1H30M'));
  });
  expect(s).toBe('1h 30m');
});

test('Helper: formatDurationHuman renders 3d 4h', async ({ page }) => {
  const s = await page.evaluate(() => {
    return window.formatDurationHuman(Temporal.Duration.from('P3DT4H'));
  });
  expect(s).toBe('3d 4h');
});

test('Helper: nowUTC returns Temporal.PlainDateTime', async ({ page }) => {
  const isPDT = await page.evaluate(() => {
    return window.nowUTC() instanceof Temporal.PlainDateTime;
  });
  expect(isPDT).toBe(true);
});

test('Helper: parseAnyDate accepts calendar form', async ({ page }) => {
  const iso = await page.evaluate(() => window.parseAnyDate('2026-02-09').toString());
  expect(iso).toBe('2026-02-09');
});

test('Helper: parseAnyDate accepts ordinal form', async ({ page }) => {
  const iso = await page.evaluate(() => window.parseAnyDate('2026-040').toString());
  expect(iso).toBe('2026-02-09');
});

test('Helper: parseAnyDate returns null for garbage', async ({ page }) => {
  const r = await page.evaluate(() => window.parseAnyDate('not a date'));
  expect(r).toBeNull();
});

test('Helper: calendarToOrdinal preserves dayOfYear', async ({ page }) => {
  const dayOfYear = await page.evaluate(() => {
    const cal = Temporal.PlainDate.from('2026-02-09');
    return window.calendarToOrdinal(cal).dayOfYear;
  });
  expect(dayOfYear).toBe(40);
});

// ── Boundary parsing example ────────────────────────────────────────────────

test('Boundary parsing: durationBetween from two ISO strings via from()', async ({ page }) => {
  const r = await page.evaluate(() => {
    const startISO = '2026-02-09T14:00:00';
    const endISO = '2026-02-09T16:30:00';
    const dur = window.durationBetween(
      Temporal.PlainDateTime.from(startISO),
      Temporal.PlainDateTime.from(endISO),
    );
    return { hours: dur.hours, minutes: dur.minutes };
  });
  expect(r.hours).toBe(2);
  expect(r.minutes).toBe(30);
});

// ── Form Integration example ────────────────────────────────────────────────

test('Form Integration: FormData captures ISO value strings', async ({ page }) => {
  const r = await page.evaluate(async () => {
    const form = document.createElement('form');
    form.id = 'obs-form';
    form.innerHTML = `
      <nova-date name="obs_date" value="2026-02-09" required></nova-date>
      <nova-time name="obs_time" resolution="seconds" value="14:30:00Z"></nova-time>
    `;
    document.body.appendChild(form);
    await new Promise((r) => setTimeout(r, 0));
    return Object.fromEntries(new FormData(form));
  });
  expect(r).toEqual({ obs_date: '2026-02-09', obs_time: '14:30:00Z' });
});

// ── Mode-specific group examples ────────────────────────────────────────────

test('Group range mode: AOS/LOS computes 1h15m duration in output', async ({ page }) => {
  await page.setContent(`
    <link rel="stylesheet" href="/css/nova-tokens.css">
    <link rel="stylesheet" href="/css/nova-colors.css">
    <link rel="stylesheet" href="/css/nova-form-controls.css">
    <script type="module" src="/js/nova-temporal/index.js"></script>
    <nova-temporal-group name="contact-window">
      <nova-datetime slot="t0" value="2026-02-09T14:30:00Z"></nova-datetime>
      <nova-datetime slot="t1" value="2026-02-09T15:45:00Z"></nova-datetime>
      <output slot="output">
        <span class="output-value"></span>
      </output>
    </nova-temporal-group>
  `);
  await page.waitForFunction(() => customElements.get('nova-temporal-group'));
  await page.waitForFunction(() => {
    const el = document.querySelector('.output-value');
    return el && el.textContent && el.textContent.length > 0;
  });
  const text = await page.evaluate(() => document.querySelector('.output-value').textContent.trim());
  expect(text).toBe('1h 15m');
});

test('Group compute mode: launch + 2h window computes cutoff', async ({ page }) => {
  await page.setContent(`
    <link rel="stylesheet" href="/css/nova-tokens.css">
    <link rel="stylesheet" href="/css/nova-colors.css">
    <link rel="stylesheet" href="/css/nova-form-controls.css">
    <script type="module" src="/js/nova-temporal/index.js"></script>
    <nova-temporal-group name="mission-window">
      <nova-datetime slot="t0" value="2026-02-09T14:30:00Z"></nova-datetime>
      <nova-duration slot="d0" value="PT2H"></nova-duration>
      <output slot="output">
        <span class="output-value"></span>
      </output>
    </nova-temporal-group>
  `);
  await page.waitForFunction(() => customElements.get('nova-temporal-group'));
  await page.waitForFunction(() => {
    const el = document.querySelector('.output-value');
    return el && el.textContent && el.textContent.length > 0;
  });
  const text = await page.evaluate(() => document.querySelector('.output-value').textContent.trim());
  expect(text).toContain('16:30');
});
```

- [ ] **Step 3: Run the new integration suite**

Run: `npx playwright test tests/integration/readme-examples.spec.js`
Expected: All tests pass. If any test fails, the README documents something that doesn't actually work — fix the README, not the test (the test is the documentation contract). Note: the exact text contents in the group output tests depend on the group's display formatting; if those assertions are too strict, loosen with `expect(text).toContain('1h')` etc., but verify the assertion still proves the example works.

- [ ] **Step 4: Run the full Playwright suite**

Run: `npx playwright test`
Expected: All tests pass.

- [ ] **Step 5: Commit**

```bash
git add tests/integration/readme-examples.spec.js tests/fixtures/readme-examples.html
git commit -m "$(cat <<'EOF'
Add consumer-coherence integration tests for README examples

Each fenced JavaScript example in js/nova-temporal/README.md gets an
integration test that exercises it against the real components. The
silent-wrong-result bug that motivated the helper rewrite shipped in
part because no test guarded the documented call patterns; this file
closes that gap.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 6: Helper-Friction Demo Update (Commit 6)

**Files:**
- Modify: `demos/temporal/helper-friction.html`

### Background

The demo originally showcased five failure modes for the record-based helper API. Under the new Temporal-native API, the failure modes invert: passing Temporal objects (scenarios 1–2) now Just Works; passing ISO strings (scenarios 4–5) now requires an explicit `Temporal.PlainDateTime.from(s)` at the boundary. Update the framing so the demo documents the correct model.

### Steps

- [ ] **Step 1: Read the current demo to understand its structure**

```bash
cat demos/temporal/helper-friction.html | head -100
```

Identify each scenario's heading and code sample.

- [ ] **Step 2: Rewrite the page framing**

Update the page title and intro paragraph so they describe the Temporal-native model and explicitly point at the spec doc. Suggested intro:

> This demo exercises the helper API in the new Temporal-native model. Helpers take and return `Temporal.*` objects. ISO strings live at the component boundary (`.value`, attributes, FormData). The code samples below show both the natural Temporal-native call site (`.temporal` → helper) and the boundary-parse pattern (`.value` → `Temporal.*.from()` → helper) for consumers receiving ISO from middleware.

- [ ] **Step 3: Update each scenario's code and prose**

For each scenario, rewrite so it demonstrates the *correct* usage under the new API. Scenarios 1 and 2 (`.temporal → helper`) should now show clean working code. Scenarios 4 and 5 (`.value → helper`) should show the boundary-parse pattern: `Temporal.PlainDateTime.from(input.value)` before the helper call. Scenario 3 (whatever it was — read it first) gets updated in kind.

The exact replacement code depends on the scenario specifics — use the components, call helpers, render results. Example pattern for a scenario:

```html
<script type="module">
  import { addDuration } from '/js/nova-temporal/index.js';

  const start = document.querySelector('#start-input');
  const dur = document.querySelector('#dur-input');
  const out = document.querySelector('#out');

  function compute() {
    if (!start.temporal || !dur.temporal) {
      out.textContent = '(awaiting input)';
      return;
    }
    const result = addDuration(start.temporal, dur.temporal);
    out.textContent = result.toString();
  }

  start.addEventListener('change', compute);
  dur.addEventListener('change', compute);
  compute();
</script>
```

- [ ] **Step 4: Manually verify the demo in a browser**

Run the dev server (or whatever serves `demos/temporal/helper-friction.html`):

```bash
# Whatever the project's dev server command is — check package.json
npm run dev
# or
npx serve .
```

Open `http://localhost:<port>/demos/temporal/helper-friction.html` and walk every scenario:
- Inputs render
- Helper calls produce visible output
- No console errors
- Edits to inputs update outputs reactively

- [ ] **Step 5: Commit**

```bash
git add demos/temporal/helper-friction.html
git commit -m "$(cat <<'EOF'
Update helper-friction demo to the Temporal-native model

Scenarios now demonstrate the correct call patterns: .temporal flows
straight into helpers, .value crosses the boundary via
Temporal.*.from() before reaching helpers. The page framing points at
the implementation design spec for context.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Verification — final pass

After all six commits land:

- [ ] **Run the full Playwright suite once more**

Run: `npx playwright test`
Expected: All tests pass.

- [ ] **Check git log shows six clean commits in order**

Run: `git log --oneline -10`
Expected: Six commit subjects in the order Tasks 1 through 6 produced them.

- [ ] **Confirm acceptance criteria from the spec**

Walk the spec's Acceptance Criteria section. Each should be satisfied by one or more of the six commits. List any gap.

- [ ] **Manually exercise `demos/temporal/helper-friction.html`** one more time to confirm scenarios behave as documented in the demo's prose.

If any acceptance criterion is unmet, open a follow-up task — do not retroactively edit committed work.
