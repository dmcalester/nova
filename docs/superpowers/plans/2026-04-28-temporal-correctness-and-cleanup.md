# Temporal Correctness and Cleanup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix three correctness bugs in the Temporal helper layer, delete unused/redundant exports, replace non-idiomatic Temporal calls with native methods, and centralize the ordinal-date arithmetic that's currently inlined four places.

**Architecture:** Surgical, file-local changes to `js/nova-temporal/nova-temporal.js` plus three component files. No changes to the segment-input base class, the segment descriptors, the temporal-group component, or the form-association layer. This plan does not change the public `Temporal` type that components expose — that decision is being deferred to a separate plan after architectural brainstorming.

**Tech Stack:**
- Vanilla ES modules; no build step
- Web Components (Custom Elements, Shadow DOM, Form-Associated)
- Temporal API (Chrome 137+, Firefox 139+)
- Playwright for unit + integration + visual tests
- Tests run against fixture HTML pages that import the real source modules

---

## Out of scope (deferred to other plans)

These items from `temporal-review.md` are intentionally not in this plan:

| Review section | Why deferred |
|----------------|--------------|
| §1 — datetime Temporal type | Architectural decision. Needs brainstorming, not coding. Drives several later items. |
| §2.4 — failed programmatic assignment | Behavior change visible to consumers; needs design choice (throw / clear / `badInput`). |
| §4 — reduce records pipeline | Major refactor; benefits from §1 type decision landing first. |
| §6.3 — hoist `_compareValues` | Requires new `_parseTemporalValue(str)` hook; cleaner after §1. |
| §7 — public/internal export split | Larger surgery; do after §4 settles the helper surface. |

---

## File structure

| File | Role | Tasks that touch it |
|------|------|---------------------|
| `js/nova-temporal/nova-temporal.js` | Helper module | 1, 2, 5, 6, 7, 8, 9, 10 |
| `js/nova-temporal/index.js` | Public barrel | 5, 7, 8 |
| `js/nova-temporal/nova-clock.js` | Clock component | 9 |
| `js/nova-temporal/nova-datetime.js` | Datetime component | 9, 10 |
| `js/nova-temporal/nova-ordinal-date.js` | Ordinal-date component | 3, 9, 10 |
| `js/nova-temporal/README.md` | Component-level docs | 5 |
| `demos/temporal/helper-friction.html` | Helper demo page | 5 |
| `tests/unit/parsing.spec.js` | Parsing unit tests | 1 |
| `tests/unit/formatting.spec.js` | Formatting unit tests | 2 |
| `tests/unit/arithmetic.spec.js` | Arithmetic-wrapper tests | 5 (delete) |
| `tests/unit/validation.spec.js` | Validity-wrapper tests | 6 (delete sections) |
| `tests/integration/readme-examples.spec.js` | README example tests | 5 (delete some) |
| `tests/integration/nova-ordinal-date.spec.js` | Ordinal component tests | 3 |

---

## Test infrastructure context

For tasks that add unit tests on `nova-temporal.js` exports:

- Unit specs live in `tests/unit/*.spec.js` and import `from '../helpers/coverage.js'`
- They navigate to `tests/fixtures/nova-temporal-utils.html`, which exposes every export from `nova-temporal.js` on `window` after `window.__temporalReady === true`
- Helpers are then invoked from inside `page.evaluate(...)` blocks
- Reference pattern: `tests/unit/parsing.spec.js`

For tasks that add integration tests on components, follow the existing pattern in `tests/integration/nova-ordinal-date.spec.js`.

---

## Task 1: Fix `parseDuration` to reject calendar-relative durations

`Temporal.Duration.from("P1M")` parses successfully, but the current `durationToRecord` only copies days/hours/minutes/seconds/sub-seconds — `years`, `months`, `weeks` are silently dropped. So `parseDuration("P1M")` returns essentially zero. The components don't support calendar-relative durations; the fix is explicit rejection.

**Files:**
- Modify: `js/nova-temporal/nova-temporal.js:247-254`
- Modify: `tests/unit/parsing.spec.js`

- [ ] **Step 1: Write the failing tests**

Add at the bottom of `tests/unit/parsing.spec.js`:

```javascript
// ── parseDuration: calendar-relative rejection ──────────────────────────────

test('parseDuration: rejects months ("P1M")', async ({ page }) => {
  const r = await page.evaluate(() => window.parseDuration('P1M'));
  expect(r).toBeNull();
});

test('parseDuration: rejects weeks ("P1W")', async ({ page }) => {
  const r = await page.evaluate(() => window.parseDuration('P1W'));
  expect(r).toBeNull();
});

test('parseDuration: rejects years ("P1Y")', async ({ page }) => {
  const r = await page.evaluate(() => window.parseDuration('P1Y'));
  expect(r).toBeNull();
});

test('parseDuration: rejects mixed calendar + clock ("P1MT1H")', async ({ page }) => {
  const r = await page.evaluate(() => window.parseDuration('P1MT1H'));
  expect(r).toBeNull();
});

test('parseDuration: still accepts days+clock ("P1DT2H")', async ({ page }) => {
  const r = await page.evaluate(() => window.parseDuration('P1DT2H'));
  expect(r).toEqual(expect.objectContaining({ days: 1, hours: 2 }));
});

test('parseDuration: still accepts pure clock ("PT1H30M")', async ({ page }) => {
  const r = await page.evaluate(() => window.parseDuration('PT1H30M'));
  expect(r).toEqual(expect.objectContaining({ hours: 1, minutes: 30 }));
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx playwright test tests/unit/parsing.spec.js -g "parseDuration: rejects" --project=unit`
Expected: 4 failures — `parseDuration("P1M")`, `("P1W")`, `("P1Y")`, `("P1MT1H")` currently return non-null records (with the calendar fields dropped). The two "still accepts" tests should pass.

- [ ] **Step 3: Implement the fix**

Replace lines 247–254 of `js/nova-temporal/nova-temporal.js`:

```javascript
// Accepts ISO 8601: PnDTnHnMnS, PnDTnHnMn.fffffffffS
// Rejects calendar-relative units (years, months, weeks) — components do not
// support them and silently dropping them would lose precision.
export function parseDuration(str) {
   if (!str) return null;
   try {
      const td = Temporal.Duration.from(str.trim());
      if (td.years || td.months || td.weeks) return null;
      return durationToRecord(td);
   } catch {
      return null;
   }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx playwright test tests/unit/parsing.spec.js --project=unit`
Expected: all `parseDuration` tests pass.

- [ ] **Step 5: Run full unit + integration suite**

Run: `npm test`
Expected: 161 tests still pass (6 new tests bring it to 167).

- [ ] **Step 6: Commit**

```bash
git add js/nova-temporal/nova-temporal.js tests/unit/parsing.spec.js
git commit -m "$(cat <<'EOF'
Reject calendar-relative durations in parseDuration

Temporal.Duration.from accepts P1M / P1W / P1Y but the existing record
converter dropped years/months/weeks silently, returning effectively
zero for calendar-relative inputs. Components don't support these
units; explicit rejection is more honest than silent truncation.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 2: Replace validation-by-normalization in `recordToPlainDate`

`recordToPlainDate` currently silently coerces invalid input: `{year: 2026, month: 13, day: 1}` becomes `2026-12-01`; `{year: 2026, month: 2, day: 31}` becomes `2026-02-28`. This makes the downstream `isValidDate` a misnomer (it checks coercibility, not validity) and masks bugs in callers that pass invalid records.

The fix: drop the silent normalization. Components already pre-clamp before calling `formatCalendarDate`, so this won't affect their behavior. Direct callers passing invalid records will now get an exception, which is the correct signal.

**Files:**
- Modify: `js/nova-temporal/nova-temporal.js:85-90`
- Modify: `tests/unit/formatting.spec.js`

- [ ] **Step 1: Write the failing tests**

Add to `tests/unit/formatting.spec.js`:

```javascript
// ── formatCalendarDate: strict validation ───────────────────────────────────

test('formatCalendarDate: throws on invalid month', async ({ page }) => {
  const threw = await page.evaluate(() => {
    try {
      window.formatCalendarDate({ year: 2026, month: 13, day: 1 });
      return false;
    } catch {
      return true;
    }
  });
  expect(threw).toBe(true);
});

test('formatCalendarDate: throws on invalid day for month', async ({ page }) => {
  const threw = await page.evaluate(() => {
    try {
      window.formatCalendarDate({ year: 2026, month: 2, day: 31 });
      return false;
    } catch {
      return true;
    }
  });
  expect(threw).toBe(true);
});

test('formatCalendarDate: still accepts valid records', async ({ page }) => {
  const s = await page.evaluate(() =>
    window.formatCalendarDate({ year: 2026, month: 2, day: 9 }),
  );
  expect(s).toBe('2026-02-09');
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx playwright test tests/unit/formatting.spec.js -g "formatCalendarDate: " --project=unit`
Expected: the two "throws on invalid" tests fail (current code silently normalizes); the "still accepts valid records" test passes.

- [ ] **Step 3: Implement the fix**

Replace lines 85–90 of `js/nova-temporal/nova-temporal.js`:

```javascript
function recordToPlainDate(d) {
   return new Temporal.PlainDate(d.year, d.month, d.day);
}
```

(The function is now a one-line wrapper. It will be removed entirely when the records-pipeline refactor lands in a later plan; for now, keep the indirection so callers aren't disturbed.)

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx playwright test tests/unit/formatting.spec.js --project=unit`
Expected: all formatCalendarDate tests pass, including pre-existing ones.

- [ ] **Step 5: Run full suite to catch any caller relying on coercion**

Run: `npm test`
Expected: all tests still pass. If any fail, the failing caller was relying on silent clamping — fix the caller (most likely to add explicit `clampDay()` before calling `formatCalendarDate`).

- [ ] **Step 6: Commit**

```bash
git add js/nova-temporal/nova-temporal.js tests/unit/formatting.spec.js
git commit -m "$(cat <<'EOF'
Drop silent normalization in recordToPlainDate

Previously coerced invalid records into valid PlainDates by clamping
month to 1-12 and day to daysInMonth, which made isValidDate misleading
(it tested coercibility, not validity). Components already pre-clamp
before calling formatCalendarDate, so this only surfaces direct-caller
bugs that were previously hidden.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 3: Fix `<nova-ordinal-date>` day-only contract violation

`<nova-ordinal-date>` declares `static get temporalType() { return "PlainDate"; }`. The README contract promises that `.temporal` returns the type named by `temporalType`. But in day-only mode (no year segment), `_toTemporal()` returns `null` — there's no way to construct a `PlainDate` without year context. This violates the documented contract.

The base class already exposes `temporalType` as both a static and an instance getter (the instance one delegates to the static via `this.constructor.temporalType` — see `nova-segment-input-base.js:381-382`). The fix: override the *instance* getter on `nova-ordinal-date` to return `null` in day-only mode. Consumers should check `el.temporalType !== null` before reading `.temporal`.

**Files:**
- Modify: `js/nova-temporal/nova-ordinal-date.js`
- Modify: `tests/integration/nova-ordinal-date.spec.js`
- Modify: `js/nova-temporal/README.md` (contract table note)

- [ ] **Step 1: Write the failing tests**

Add to `tests/integration/nova-ordinal-date.spec.js`:

```javascript
test('temporalType: returns "PlainDate" in with-year mode', async ({ page }) => {
  await page.goto('/tests/fixtures/nova-ordinal-date.html');
  const t = await page.evaluate(() => {
    const el = document.createElement('nova-ordinal-date');
    el.setAttribute('value', '2026-040');
    document.body.appendChild(el);
    return el.temporalType;
  });
  expect(t).toBe('PlainDate');
});

test('temporalType: returns null in day-only mode', async ({ page }) => {
  await page.goto('/tests/fixtures/nova-ordinal-date.html');
  const t = await page.evaluate(() => {
    const el = document.createElement('nova-ordinal-date');
    el.setAttribute('value', '040');
    document.body.appendChild(el);
    return el.temporalType;
  });
  expect(t).toBeNull();
});

test('temporalType: temporal returns null when temporalType is null', async ({ page }) => {
  await page.goto('/tests/fixtures/nova-ordinal-date.html');
  const r = await page.evaluate(() => {
    const el = document.createElement('nova-ordinal-date');
    el.setAttribute('value', '040');
    document.body.appendChild(el);
    return { type: el.temporalType, temporal: el.temporal };
  });
  expect(r.type).toBeNull();
  expect(r.temporal).toBeNull();
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx playwright test tests/integration/nova-ordinal-date.spec.js -g "temporalType:" --project=integration`
Expected: the "with-year mode" test passes (current behavior). The "day-only mode" test fails — currently returns `"PlainDate"`. The third test partially fails (type is wrong, temporal is correctly null).

- [ ] **Step 3: Implement the fix**

In `js/nova-temporal/nova-ordinal-date.js`, after the existing `static get temporalType()` block (around line 36), add an instance getter override:

```javascript
   static get temporalType() {
      return "PlainDate";
   }

   // Day-only mode has no year, so this component can't produce a PlainDate.
   // Consumers must check temporalType !== null before reading .temporal.
   get temporalType() {
      return this.#hasYear ? "PlainDate" : null;
   }
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx playwright test tests/integration/nova-ordinal-date.spec.js --project=integration`
Expected: all three new tests pass; existing tests still pass.

- [ ] **Step 5: Update the README contract table**

In `js/nova-temporal/README.md`, find the Interface Contract section (around line 56–67). Update the `temporalType` row and add a note immediately below the table:

```markdown
| `temporalType` | string \| null | Type identifier: `'PlainDateTime'`, `'PlainDate'`, `'PlainTime'`, `'Duration'`, or `null` when the component is in a configuration that cannot produce a Temporal value (see `<nova-ordinal-date>` day-only mode) |
```

And add this paragraph after the existing prose under the table (before the code example):

```markdown
**Components in degenerate configurations may report `temporalType: null`.** `<nova-ordinal-date>` does this in day-only mode (`value="040"`) — it cannot produce a `Temporal.PlainDate` without year context. Consumers should check `el.temporalType !== null` before reading `el.temporal`.
```

- [ ] **Step 6: Run full suite**

Run: `npm test`
Expected: all tests pass.

- [ ] **Step 7: Commit**

```bash
git add js/nova-temporal/nova-ordinal-date.js tests/integration/nova-ordinal-date.spec.js js/nova-temporal/README.md
git commit -m "$(cat <<'EOF'
Make temporalType report null in ordinal day-only mode

Day-only nova-ordinal-date can't produce a PlainDate (no year context),
so its _toTemporal returns null. Previously temporalType still reported
"PlainDate", violating the documented .value/.temporal contract.
The instance getter now returns null in day-only mode, with a README
note that consumers must check before reading .temporal.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 4: Simplify `nowUTC` body

`Temporal.Now.zonedDateTimeISO("UTC").toPlainDateTime()` is a two-step that has a one-step equivalent: `Temporal.Now.plainDateTimeISO("UTC")`. Same return type, same value, less ceremony.

**Files:**
- Modify: `js/nova-temporal/nova-temporal.js:282-284`

- [ ] **Step 1: Verify behavior is preserved by existing tests**

Run: `npx playwright test --project=unit -g "nowUTC"`
Expected: the existing `nowUTC` tests pass (the test in `tests/integration/readme-examples.spec.js:99` covers this).

- [ ] **Step 2: Implement the change**

Replace lines 282–284 of `js/nova-temporal/nova-temporal.js`:

```javascript
// ── Now (UTC) ────────────────────────────────────────────────────────────────
export function nowUTC() {
   return Temporal.Now.plainDateTimeISO("UTC");
}
```

- [ ] **Step 3: Run full suite**

Run: `npm test`
Expected: all tests pass.

- [ ] **Step 4: Commit**

```bash
git add js/nova-temporal/nova-temporal.js
git commit -m "$(cat <<'EOF'
Simplify nowUTC to direct Temporal.Now.plainDateTimeISO call

Equivalent to the previous zonedDateTimeISO().toPlainDateTime() form
but uses the direct one-call entry point.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 5: Delete arithmetic wrappers

Per the project's stated philosophy in the README — "the library does not wrap `Temporal.*.from()` — it's the standard API" — `addDuration`, `subtractDuration`, and `durationBetween` are 1:1 wrappers that contradict that principle. Native equivalents: `dt.add(dur)`, `dt.subtract(dur)`, `start.until(end)`.

This task spans helper, barrel, README, demo, and tests.

**Files:**
- Delete: `tests/unit/arithmetic.spec.js`
- Modify: `tests/integration/readme-examples.spec.js` (remove three test blocks)
- Modify: `js/nova-temporal/nova-temporal.js` (remove three functions)
- Modify: `js/nova-temporal/index.js` (remove three exports)
- Modify: `js/nova-temporal/README.md` (replace Helpers → Arithmetic section)
- Modify: `demos/temporal/helper-friction.html` (use native methods)

- [ ] **Step 1: Delete the unit test file**

```bash
git rm tests/unit/arithmetic.spec.js
```

- [ ] **Step 2: Remove the README integration tests for these helpers**

Open `tests/integration/readme-examples.spec.js`. Delete the three test blocks (and their leading section comment if present):
- The block starting with `test('Helper: addDuration returns Temporal.PlainDateTime two hours later'...` (line ~56)
- The block starting with `test('Helper: subtractDuration'...` (line ~65)
- The block starting with `test('Helper: durationBetween yields 2h30m'...` (line ~74)
- The block starting with `test('Boundary parsing: durationBetween from two ISO strings via from()'...` (line ~123)

- [ ] **Step 3: Run tests to verify the deleted tests are gone**

Run: `npm test`
Expected: total test count drops by ~12 (8 unit tests + 4 integration tests). All remaining tests pass.

- [ ] **Step 4: Delete the wrapper functions from `nova-temporal.js`**

Remove lines 291–302 of `js/nova-temporal/nova-temporal.js` (the entire `// ── Temporal arithmetic ──` section):

```javascript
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

- [ ] **Step 5: Remove the three exports from the barrel**

In `js/nova-temporal/index.js`, remove `addDuration`, `subtractDuration`, and `durationBetween` from the `export { ... } from "./nova-temporal.js"` block (lines 21–23).

- [ ] **Step 6: Update the helper-friction demo**

In `demos/temporal/helper-friction.html`:

- Remove `durationBetween` and `addDuration` from the import line (around line 17–18)
- Replace each call to `durationBetween(a, b)` with `a.until(b)` (note: drops the `largestUnit: 'day'` opinion; if a specific call needs it, pass it explicitly: `a.until(b, { largestUnit: 'day' })`)
- Replace each call to `addDuration(a, dur)` with `a.add(dur)`
- Update the visible code blocks (`<pre>` tags around lines 182, 193, 217, 233) to show the native form
- Update the prose at line 209 (which currently mentions `durationBetween` "bakes in" a unit decision) to remove that reference

- [ ] **Step 7: Update the README helpers section**

In `js/nova-temporal/README.md`:

- Remove `addDuration`, `subtractDuration`, `durationBetween` from the import example (lines 602–605)
- Delete the entire `### Arithmetic` subsection (lines 612–626)
- Replace it with this paragraph immediately after the `import { ... }` example block:

```markdown
### Arithmetic

Use the native Temporal methods directly — the library does not wrap them.

```javascript
const start = document.querySelector('#start-time').temporal;

const end = start.add(Temporal.Duration.from('PT2H30M'));
// Temporal.PlainDateTime — start plus 2h30m

const beforeStart = start.subtract(Temporal.Duration.from('PT15M'));
// Temporal.PlainDateTime — start minus 15m

const dur = start.until(end);
// Temporal.Duration from start to end
```

If you want a specific largest unit in the result, pass it explicitly: `start.until(end, { largestUnit: 'day' })`.
```

- Update the "Boundary parsing" subsection (around line 654–664) to use `.until()` directly instead of `durationBetween`.

- [ ] **Step 8: Run the full suite**

Run: `npm test`
Expected: all remaining tests pass; no references to the deleted symbols.

- [ ] **Step 9: Confirm no stragglers**

Run: `grep -rn "addDuration\|subtractDuration\|durationBetween" js/ tests/ demos/ README.md`
Expected: no matches.

- [ ] **Step 10: Commit**

```bash
git add -A
git commit -m "$(cat <<'EOF'
Remove arithmetic wrappers in favor of native Temporal methods

addDuration / subtractDuration / durationBetween were 1:1 wrappers around
.add / .subtract / .until. The README already states the library does
not wrap Temporal where Temporal already does the job; arithmetic
falls under the same principle. README and demo now point at native
methods directly.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 6: Delete test-only validity wrappers

`isLeapYear`, `isValidTime`, `isValidDate`, and `isValidOrdinalDay` are not consumed by any production code in `js/`. They exist only as test fixtures. They reimplement Temporal's own validation — `isValidDate` in particular is broken (Task 2 noted it validates by coercion, not by strictness). Drop the four functions and the tests that test them.

**Files:**
- Modify: `js/nova-temporal/nova-temporal.js` (remove four functions)
- Modify: `js/nova-temporal/index.js` (remove two exports)
- Modify: `tests/unit/validation.spec.js` (remove sections; keep tests that exercise component behavior, if any)

- [ ] **Step 1: Survey what `tests/unit/validation.spec.js` actually tests**

Run: `grep -n "^test\|^// ──" tests/unit/validation.spec.js`
Expected: a list of test names. Identify which tests target the four wrappers (`isLeapYear`, `isValidTime`, `isValidDate`, `isValidOrdinalDay`) vs. anything that tests other behavior.

- [ ] **Step 2: Remove those test sections**

In `tests/unit/validation.spec.js`, delete every test whose name starts with `isLeapYear:`, `isValidTime:`, `isValidDate:`, or `isValidOrdinalDay:`, along with their section dividers (`// ── isLeapYear ────...`).

If after deletion the file is empty (no remaining tests), delete the whole file:

```bash
git rm tests/unit/validation.spec.js
```

If it has remaining tests, leave the file with just those.

- [ ] **Step 3: Run the suite to confirm the deletion is clean**

Run: `npm test`
Expected: total test count drops; all remaining tests pass.

- [ ] **Step 4: Delete the four functions from `nova-temporal.js`**

Remove these blocks from `js/nova-temporal/nova-temporal.js`:

- Lines 122–124 (`isLeapYear`)
- Lines 171–179 (`isValidTime`)
- Lines 197–205 (`isValidDate`)
- Lines 231–233 (`isValidOrdinalDay`)

- [ ] **Step 5: Remove the two exports from the barrel**

In `js/nova-temporal/index.js`, remove `isLeapYear` (line 17) and `isValidOrdinalDay` (line 18) from the export block.

- [ ] **Step 6: Run the full suite**

Run: `npm test`
Expected: all tests pass.

- [ ] **Step 7: Confirm no stragglers**

Run: `grep -rn "isLeapYear\|isValidTime\|isValidDate\|isValidOrdinalDay" js/ tests/ demos/ README.md`
Expected: no matches.

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "$(cat <<'EOF'
Remove test-only validity wrappers

isLeapYear, isValidTime, isValidDate, isValidOrdinalDay were not used
by any production code; they only existed to be tested. Temporal's
own from() / constructor validation does the same job at call sites.
isValidDate was also broken (validated by coercion, not strictness).

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 7: Delete dead exports

Three groups of exports have zero consumers across `js/`, `tests/`, and `demos/`:

- `NS_PER_SECOND`, `NS_PER_MS`, `NS_PER_US`, `NS_PER_DAY` — constants from a manual-BigInt era
- `monthDayToOrdinal`, `ordinalToMonthDay` — leftovers from the `calendarToOrdinal` removal
- `combineDateTimeISO` — uncalled

**Files:**
- Modify: `js/nova-temporal/nova-temporal.js`

- [ ] **Step 1: Confirm zero consumers**

Run:
```bash
grep -rn "NS_PER_SECOND\|NS_PER_MS\|NS_PER_US\|NS_PER_DAY" js/ tests/ demos/ README.md | grep -v "nova-temporal.js"
grep -rn "monthDayToOrdinal\|ordinalToMonthDay\|combineDateTimeISO" js/ tests/ demos/ README.md | grep -v "nova-temporal.js"
```
Expected: no matches in either invocation (excluding the definition file itself).

- [ ] **Step 2: Delete the exports**

Remove these blocks from `js/nova-temporal/nova-temporal.js`:

- Lines 12–15 (the four `NS_PER_*` constants)
- Lines 235–243 (the `// ── Ordinal ↔ Calendar conversion` section, both functions)
- Lines 286–289 (the `// ── Combine date + time into ISO string` section)

- [ ] **Step 3: Run the full suite**

Run: `npm test`
Expected: all tests pass.

- [ ] **Step 4: Confirm no stragglers**

Run the same `grep` invocations from Step 1.
Expected: no matches anywhere.

- [ ] **Step 5: Commit**

```bash
git add js/nova-temporal/nova-temporal.js
git commit -m "$(cat <<'EOF'
Remove unused exports

NS_PER_* nanosecond constants, monthDayToOrdinal / ordinalToMonthDay,
and combineDateTimeISO had no consumers in js/, tests/, or demos/.
The constants predate Temporal's native nanosecond handling; the
ordinal/calendar pair was left behind when the inverse helpers were
removed; combineDateTimeISO was never called.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 8: Replace `Temporal.PlainDate.from(plainDateTime)` with `.toPlainDate()`

Three sites pass a `Temporal.PlainDateTime` to `Temporal.PlainDate.from()`. The idiomatic conversion is `pdt.toPlainDate()` (and `pdt.toPlainTime()` for the time component). Same behavior, more direct.

**Files:**
- Modify: `js/nova-temporal/nova-clock.js:123`
- Modify: `js/nova-temporal/nova-ordinal-date.js:181`
- Modify: `js/nova-temporal/nova-datetime.js:311`

- [ ] **Step 1: Update `nova-clock.js`**

Replace line 123 of `js/nova-temporal/nova-clock.js`:

```javascript
const pd = now.toPlainDate();
```

- [ ] **Step 2: Update `nova-ordinal-date.js`**

Replace line 181 of `js/nova-temporal/nova-ordinal-date.js`:

```javascript
const pd = now.toPlainDate();
```

- [ ] **Step 3: Update `nova-datetime.js`**

Replace line 311 of `js/nova-temporal/nova-datetime.js`:

```javascript
const pd = now.toPlainDate();
```

- [ ] **Step 4: Run the full suite**

Run: `npm test`
Expected: all tests pass — the existing "set-to-now" tests for each component cover this code path.

- [ ] **Step 5: Confirm no stragglers**

Run: `grep -rn "Temporal\.PlainDate\.from(now)" js/`
Expected: no matches.

- [ ] **Step 6: Commit**

```bash
git add js/nova-temporal/nova-clock.js js/nova-temporal/nova-ordinal-date.js js/nova-temporal/nova-datetime.js
git commit -m "$(cat <<'EOF'
Use PlainDateTime.toPlainDate() instead of PlainDate.from(pdt)

Idiomatic conversion when the source is already a PlainDateTime.
Three call sites updated. No behavior change.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 9: Add `ordinalDateToPlainDate` internal helper, replace four inlined sites

The pattern `new Temporal.PlainDate(year, 1, 1).add({ days: dayOfYear - 1 })` is inlined four times. Temporal exposes `.dayOfYear` as a getter but has no constructor from `(year, dayOfYear)`, so the pattern is a genuine missing operation that warrants a one-line internal helper.

**Files:**
- Modify: `js/nova-temporal/nova-temporal.js`
- Modify: `js/nova-temporal/nova-ordinal-date.js`
- Modify: `js/nova-temporal/nova-datetime.js`

- [ ] **Step 1: Add the helper to `nova-temporal.js`**

In `js/nova-temporal/nova-temporal.js`, in the helpers area near the top (after `recordToDuration`, before `// ── Leap year / days ──` around line 120), add:

```javascript
// (year, dayOfYear) → PlainDate. Temporal exposes the inverse (.dayOfYear)
// but has no direct constructor from these two values.
function ordinalDateToPlainDate(year, dayOfYear) {
   return new Temporal.PlainDate(year, 1, 1).add({ days: dayOfYear - 1 });
}
```

The function is intentionally not exported — it's an internal helper, used only by the helper module and the components that import from it. (If components need it, the next step exports it via a focused named export, see Step 4.)

- [ ] **Step 2: Use the helper in `parseAnyDate`**

In `js/nova-temporal/nova-temporal.js`, replace the body of `parseAnyDate` (lines 311–323):

```javascript
export function parseAnyDate(str) {
   const ord = parseOrdinalDate(str);
   if (ord) {
      return ordinalDateToPlainDate(ord.year, ord.dayOfYear);
   }
   const cal = parseCalendarDate(str);
   if (cal) {
      return Temporal.PlainDate.from(cal);
   }
   return null;
}
```

- [ ] **Step 3: Use the helper in `parseAnyDatetime`**

The internal `#parseDatetime` of `nova-datetime.js` also uses the pattern (lines 292–296), but it lives in the component file. Export the helper so components can import it.

In `js/nova-temporal/nova-temporal.js`, change the helper's declaration to be exported:

```javascript
export function ordinalDateToPlainDate(year, dayOfYear) {
   return new Temporal.PlainDate(year, 1, 1).add({ days: dayOfYear - 1 });
}
```

(The leading `// (year, dayOfYear) → PlainDate.` comment stays.)

- [ ] **Step 4: Replace the inlined site in `nova-datetime.js`**

In `js/nova-temporal/nova-datetime.js`, add `ordinalDateToPlainDate` to the existing import block from `./nova-temporal.js` (lines 20–32), then replace lines 290–301 (`#parseDatetime`'s ordinal branch):

```javascript
   #parseDatetime(str) {
      const tIdx = str.indexOf("T");
      if (tIdx < 0) return null;
      const datePart = str.slice(0, tIdx);
      const timePart = str.slice(tIdx + 1);

      let date;
      const ordinal = parseOrdinalDate(datePart);
      if (ordinal) {
         date = ordinalDateToPlainDate(ordinal.year, ordinal.dayOfYear);
      } else {
         const cal = parseCalendarDate(datePart);
         if (!cal) return null;
         date = Temporal.PlainDate.from(cal);
      }

      const t = parseTime(timePart);
      if (!t) return null;
      const time = Temporal.PlainTime.from(t);
      return { date, time };
   }
```

- [ ] **Step 5: Replace the three inlined sites in `nova-ordinal-date.js`**

In `js/nova-temporal/nova-ordinal-date.js`, add `ordinalDateToPlainDate` to the existing import block from `./nova-temporal.js` (lines 19–25).

Replace `_compareValues` (lines 159–177) — specifically the two inlined PlainDate constructions inside the with-year branch:

```javascript
   _compareValues(a, b) {
      if (this.#hasYear) {
         const da = parseOrdinalDate(a);
         const db = parseOrdinalDate(b);
         if (!da || !db) return null;
         return Temporal.PlainDate.compare(
            ordinalDateToPlainDate(da.year, da.dayOfYear),
            ordinalDateToPlainDate(db.year, db.dayOfYear),
         );
      }
      const na = parseInt(a, 10);
      const nb = parseInt(b, 10);
      if (isNaN(na) || isNaN(nb)) return null;
      return na < nb ? -1 : na > nb ? 1 : 0;
   }
```

Replace the with-year branch of `_toTemporal` (lines 210–223):

```javascript
   _toTemporal() {
      if (this.#hasYear) {
         const d = parseOrdinalDate(this.formattedValue);
         if (!d) return null;
         return ordinalDateToPlainDate(d.year, d.dayOfYear);
      }
      // Day-only mode: can't produce a full PlainDate without year context
      return null;
   }
```

- [ ] **Step 6: Run the full suite**

Run: `npm test`
Expected: all tests pass.

- [ ] **Step 7: Confirm no stragglers**

Run: `grep -rn "PlainDate(.*1, 1).add" js/`
Expected: no matches outside `nova-temporal.js`'s `ordinalDateToPlainDate` definition.

Run: `grep -rn "month: 1, day: 1.*}).add" js/`
Expected: no matches outside `nova-temporal.js`.

- [ ] **Step 8: Commit**

```bash
git add js/nova-temporal/nova-temporal.js js/nova-temporal/nova-ordinal-date.js js/nova-temporal/nova-datetime.js
git commit -m "$(cat <<'EOF'
Centralize ordinal-date-to-PlainDate as a single helper

The pattern (year, dayOfYear) -> PlainDate was inlined four times across
nova-temporal.js, nova-ordinal-date.js, and nova-datetime.js. Temporal
exposes .dayOfYear as a getter but has no direct constructor from the
two values, so a small internal helper is the right call.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 10: Final cleanup verification

A consolidation/audit pass to make sure the cumulative state of `nova-temporal.js` is clean — no orphan internal converters that nothing calls anymore, no leftover comments referring to deleted symbols.

**Files:**
- Modify: `js/nova-temporal/nova-temporal.js` (only if orphans are found)

- [ ] **Step 1: Audit private converter usage**

Run:
```bash
grep -n "timeToRecord\|dateToRecord\|durationToRecord\|recordToPlainTime\|recordToPlainDate\|recordToPlainDateTime\|recordToDuration" js/nova-temporal/nova-temporal.js
```

For each match, confirm there is at least one call site in the same file. If any private converter has zero callers after the prior tasks landed, delete its definition.

- [ ] **Step 2: Audit comment/header consistency**

Open `js/nova-temporal/nova-temporal.js` and read the file end-to-end. Confirm:
- The opening doc comment (lines 1–9) still describes what the file does
- Section dividers (`// ── ... ──`) match the sections that still exist (no orphan headers for deleted sections)
- No mentions of removed exports (`addDuration`, `isLeapYear`, etc.) in comments

Fix any mismatches.

- [ ] **Step 3: Audit the public barrel**

Open `js/nova-temporal/index.js`. Confirm every export listed actually exists in `nova-temporal.js`. Run:
```bash
node --input-type=module -e "import * as m from './js/nova-temporal/index.js'; console.log(Object.keys(m).sort().join('\n'));"
```

The output should match a curated list with no surprises.

- [ ] **Step 4: Run the full suite one more time**

Run: `npm test`
Expected: all tests pass.

- [ ] **Step 5: Commit (only if Step 1 or Step 2 made changes)**

```bash
git add js/nova-temporal/nova-temporal.js js/nova-temporal/index.js
git commit -m "$(cat <<'EOF'
Sweep orphaned converters and stale section headers

Post-cleanup audit pass. Removes private converters whose only callers
were deleted in earlier tasks and any section dividers that no longer
correspond to live code.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

If no changes were made, skip the commit.

---

## Acceptance criteria (run after all tasks complete)

- [ ] `npm test` passes (all unit + integration + visual tests).
- [ ] `git log main..HEAD --oneline` shows one commit per task (Task 10 may be empty).
- [ ] `wc -l js/nova-temporal/nova-temporal.js` is materially smaller than the starting 362 lines (target: ≤270 lines after this plan; ≤150 lines after the deferred records-pipeline plan).
- [ ] `grep -rn "addDuration\|subtractDuration\|durationBetween\|isLeapYear\|isValidTime\|isValidDate\|isValidOrdinalDay\|monthDayToOrdinal\|ordinalToMonthDay\|combineDateTimeISO\|NS_PER_" js/ tests/ demos/ README.md` returns no matches.
- [ ] `grep -rn "Temporal\.PlainDate\.from(now)\|month: 1, day: 1.*}).add" js/` returns no matches.
- [ ] `js/nova-temporal/README.md` Helpers section no longer mentions the removed wrappers.
- [ ] `demos/temporal/helper-friction.html` runs without console errors and demonstrates the same scenarios using native Temporal methods.
- [ ] `<nova-ordinal-date>` in day-only mode reports `temporalType === null`.
- [ ] `parseDuration("P1M")` returns `null`; `parseDuration("PT1H30M")` still returns a populated record.
- [ ] `formatCalendarDate({year: 2026, month: 13, day: 1})` throws.
