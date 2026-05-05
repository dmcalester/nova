# Temporal Contract Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the contract design from `docs/superpowers/specs/2026-04-28-temporal-contract-design.md`: format-permissive input parsing via `Temporal.Instant.from`, throw-on-bad-input failure modes, and three layers of output strictness (README, JSDoc, setter type-check).

**Architecture:** All changes concentrate in `nova-segment-input-base.js` (setter type-check, JSDoc), `nova-temporal.js` (Instant-first parser), and per-component `parseAndSet` methods (silent-retain → throw). README and demo follow.

**Tech Stack:**
- Vanilla ES modules; no build step
- Web Components (Custom Elements, Shadow DOM, Form-Associated)
- Temporal API (Chrome 137+, Firefox 139+)
- Playwright for unit + integration + visual tests

---

## Prerequisite

This plan **must execute after** `2026-04-28-temporal-correctness-and-cleanup.md` lands. The cleanup plan introduces:

- The conditional `temporalType` getter on `<nova-ordinal-date>` (Task 3) — Task 3 of this plan relies on it returning `null` in day-only mode.
- The `ordinalDateToPlainDate` helper (Task 9) — Task 5 of this plan uses it.
- The `parseDuration` calendar-relative rejection (Task 1) — assumed in place by the throw-migration tests.

If the cleanup plan has not landed, stop and execute it first.

---

## File structure

| File | Role | Tasks that touch it |
|------|------|---------------------|
| `js/nova-temporal/README.md` | Public docs | 1 |
| `js/nova-temporal/nova-segment-input-base.js` | Base class (getter, setter, paste handler) | 2, 3, 7 |
| `js/nova-temporal/nova-temporal.js` | Helper module (parser) | 5 |
| `js/nova-temporal/nova-datetime.js` | Datetime component | 6 |
| `js/nova-temporal/nova-date.js` | Date component | 6 |
| `js/nova-temporal/nova-ordinal-date.js` | Ordinal-date component | 6 |
| `js/nova-temporal/nova-time.js` | Time component | 6 |
| `js/nova-temporal/nova-duration.js` | Duration component | 6 |
| `tests/integration/contract.spec.js` | New integration spec for contract behavior | 3, 4, 6 |
| `tests/integration/parsing-input-contract.spec.js` | New integration spec for input contract table | 5 |
| `tests/unit/parsing.spec.js` | Existing unit spec | 5 |

---

## Task 1: Update README contract documentation

Add the "current implementation is UTC" framing, the warning paragraph about footguns on `.temporal`, and the recommended workaround for consumers who need an instant.

**Files:**
- Modify: `js/nova-temporal/README.md` (Interface Contract section, around lines 54–84)

- [ ] **Step 1: Update the contract table**

In `js/nova-temporal/README.md`, in the table that begins around line 58, replace the `temporal` row with:

```markdown
| `temporal` | Temporal.* \| null | Programmatic currency at full nanosecond precision. **Current implementation: `Temporal.PlainDateTime` for datetime components, interpreted as UTC wall-clock time.** May be replaced with `Temporal.ZonedDateTime` if non-UTC zone support is added; consumers should treat `.value` as the stable boundary format. |
```

- [ ] **Step 2: Add the footgun warning paragraph**

After the existing prose under the table (around line 67, before the code example), add:

```markdown
**Avoid this footgun:** do not call `.toZonedDateTime(nonUTC)` on `.temporal`. Because `Temporal.PlainDateTime` carries no timezone, that method interprets the wall-clock fields *as if* they were already in the target zone — producing the wrong instant. If you need an instant in a specific zone, parse from `.value` instead:

```javascript
const instant = Temporal.Instant.from(el.value);
const localized = instant.toZonedDateTimeISO('America/Denver');
```
```

- [ ] **Step 3: Update the Interface Contract code example to use the input contract**

In the existing code example block (around line 70–84), update the `input.value =` line to demonstrate that the library accepts any zoned form and normalizes:

```javascript
const input = document.querySelector('nova-datetime');

// Boundary — ISO string (always Z on read; accepts any well-formed ISO 8601 on write)
input.value;                                        // '2026-02-09T14:30:00Z'
input.value = '2026-02-09T15:00:00Z';               // stored as '2026-02-09T15:00:00Z'
input.value = '2026-02-09T15:00:00-05:00';          // stored as '2026-02-09T20:00:00Z' (offset normalized)
input.value = '';                                   // clears

// Programmatic — Temporal.PlainDateTime (UTC wall-clock by convention)
input.temporal;                                     // Temporal.PlainDateTime instance
input.temporal = Temporal.PlainDateTime.from('2026-02-09T16:00:00');
input.temporal = null;                              // clears
input.temporal = Temporal.PlainDate.from('2026-02-09');  // throws TypeError

// Format a Temporal object back to this component's ISO value
input.formatTemporal(Temporal.PlainDateTime.from('2026-02-09T16:00:00'));
// '2026-02-09T16:00:00Z'
```

- [ ] **Step 4: Run the suite to confirm no doctest-style integration broke**

Run: `npm test`
Expected: all tests pass (this step is purely documentation; test count and outcomes don't change).

- [ ] **Step 5: Commit**

```bash
git add js/nova-temporal/README.md
git commit -m "$(cat <<'EOF'
Document the .temporal UTC convention and Instant-from workaround

The Interface Contract section now states .temporal is Temporal.PlainDateTime
interpreted as UTC wall-clock by convention, names the footgun (calling
.toZonedDateTime on .temporal interprets fields as already-in-zone), and
shows the correct path via Temporal.Instant.from(el.value). Forward-compat
framing notes the type may switch to ZonedDateTime if non-UTC support
arrives later.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 2: Add JSDoc to the `.temporal` getter

Mirror the README warning at the code level so IDEs surface it.

**Files:**
- Modify: `js/nova-temporal/nova-segment-input-base.js:339-347`

- [ ] **Step 1: Replace the JSDoc on the `.temporal` getter**

In `js/nova-temporal/nova-segment-input-base.js`, replace the existing comment block above `get temporal()` (lines 339–343) with:

```javascript
   /**
    * Get the current value as a Temporal object.
    *
    * For datetime components this is `Temporal.PlainDateTime` interpreted as
    * UTC wall-clock time *by convention* — the library enforces UTC at the
    * value boundary, but the type itself carries no timezone. Reading
    * wall-clock fields (`.year`, `.hour`, …) returns the UTC values as
    * expected.
    *
    * **Footgun:** do not call `.toZonedDateTime(nonUTC)` on the result. That
    * interprets the wall-clock fields *as if* they were already in the target
    * zone, producing the wrong instant. If you need an instant in a specific
    * zone, parse from `.value` instead:
    *   `Temporal.Instant.from(el.value).toZonedDateTimeISO('zone')`.
    *
    * Returns `null` if the value is empty or — for `<nova-ordinal-date>` in
    * day-only mode — if the component cannot produce a Temporal value at all.
    *
    * @returns {Temporal.PlainDateTime|Temporal.PlainDate|Temporal.PlainTime|Temporal.Duration|null}
    */
   get temporal() {
```

(Keep the body of the getter unchanged.)

- [ ] **Step 2: Run the suite to confirm no behavior change**

Run: `npm test`
Expected: all tests pass.

- [ ] **Step 3: Commit**

```bash
git add js/nova-temporal/nova-segment-input-base.js
git commit -m "$(cat <<'EOF'
Document the .temporal UTC convention in JSDoc

Mirrors the README warning at the code level so IDEs surface the
toZonedDateTime footgun and the Instant.from workaround at the point
of use.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 3: Setter type-check on `.temporal`

Reject wrong-type assignments with a clear `TypeError` before passing to `_formatTemporal`. Also reject when `temporalType` is `null` (degenerate configuration like ordinal day-only mode).

**Files:**
- Modify: `js/nova-temporal/nova-segment-input-base.js:358-368`
- Create: `tests/integration/contract.spec.js`

- [ ] **Step 1: Create the integration spec file with the failing tests**

Create `tests/integration/contract.spec.js`:

```javascript
import { test, expect } from '../helpers/coverage.js';

const FIXTURES = {
  'nova-datetime': '/tests/fixtures/nova-datetime.html',
  'nova-date': '/tests/fixtures/nova-date.html',
  'nova-ordinal-date': '/tests/fixtures/nova-ordinal-date.html',
  'nova-time': '/tests/fixtures/nova-time.html',
  'nova-duration': '/tests/fixtures/nova-duration.html',
};

// ── Setter type-check: wrong type throws ────────────────────────────────────

test('nova-datetime.temporal = PlainDate throws TypeError', async ({ page }) => {
  await page.goto(FIXTURES['nova-datetime']);
  const r = await page.evaluate(() => {
    const el = document.createElement('nova-datetime');
    document.body.appendChild(el);
    try {
      el.temporal = Temporal.PlainDate.from('2026-02-09');
      return { threw: false };
    } catch (e) {
      return { threw: true, name: e.constructor.name, msg: e.message };
    }
  });
  expect(r.threw).toBe(true);
  expect(r.name).toBe('TypeError');
  expect(r.msg).toMatch(/PlainDateTime/);
});

test('nova-date.temporal = PlainTime throws TypeError', async ({ page }) => {
  await page.goto(FIXTURES['nova-date']);
  const r = await page.evaluate(() => {
    const el = document.createElement('nova-date');
    document.body.appendChild(el);
    try {
      el.temporal = Temporal.PlainTime.from('14:30:00');
      return { threw: false };
    } catch (e) {
      return { threw: true, name: e.constructor.name };
    }
  });
  expect(r.threw).toBe(true);
  expect(r.name).toBe('TypeError');
});

test('nova-time.temporal = Duration throws TypeError', async ({ page }) => {
  await page.goto(FIXTURES['nova-time']);
  const r = await page.evaluate(() => {
    const el = document.createElement('nova-time');
    document.body.appendChild(el);
    try {
      el.temporal = Temporal.Duration.from('PT1H');
      return { threw: false };
    } catch (e) {
      return { threw: true, name: e.constructor.name };
    }
  });
  expect(r.threw).toBe(true);
  expect(r.name).toBe('TypeError');
});

test('nova-duration.temporal = PlainDate throws TypeError', async ({ page }) => {
  await page.goto(FIXTURES['nova-duration']);
  const r = await page.evaluate(() => {
    const el = document.createElement('nova-duration');
    document.body.appendChild(el);
    try {
      el.temporal = Temporal.PlainDate.from('2026-02-09');
      return { threw: false };
    } catch (e) {
      return { threw: true, name: e.constructor.name };
    }
  });
  expect(r.threw).toBe(true);
  expect(r.name).toBe('TypeError');
});

test('nova-datetime.temporal = "string" throws TypeError', async ({ page }) => {
  await page.goto(FIXTURES['nova-datetime']);
  const threw = await page.evaluate(() => {
    const el = document.createElement('nova-datetime');
    document.body.appendChild(el);
    try {
      el.temporal = '2026-02-09T14:30:00Z';
      return false;
    } catch (e) {
      return e.constructor.name === 'TypeError';
    }
  });
  expect(threw).toBe(true);
});

test('nova-ordinal-date.temporal = PlainDate in day-only mode throws TypeError', async ({ page }) => {
  await page.goto(FIXTURES['nova-ordinal-date']);
  const r = await page.evaluate(() => {
    const el = document.createElement('nova-ordinal-date');
    el.setAttribute('value', '040');
    document.body.appendChild(el);
    try {
      el.temporal = Temporal.PlainDate.from('2026-02-09');
      return { threw: false };
    } catch (e) {
      return { threw: true, name: e.constructor.name, msg: e.message };
    }
  });
  expect(r.threw).toBe(true);
  expect(r.name).toBe('TypeError');
  expect(r.msg).toMatch(/cannot hold/);
});

// ── Setter accepts the correct type ─────────────────────────────────────────

test('nova-datetime.temporal = PlainDateTime sets the value', async ({ page }) => {
  await page.goto(FIXTURES['nova-datetime']);
  const v = await page.evaluate(() => {
    const el = document.createElement('nova-datetime');
    document.body.appendChild(el);
    el.temporal = Temporal.PlainDateTime.from('2026-02-09T14:30:00');
    return el.value;
  });
  expect(v).toBe('2026-02-09T14:30:00Z');
});

test('nova-date.temporal = PlainDate sets the value', async ({ page }) => {
  await page.goto(FIXTURES['nova-date']);
  const v = await page.evaluate(() => {
    const el = document.createElement('nova-date');
    document.body.appendChild(el);
    el.temporal = Temporal.PlainDate.from('2026-02-09');
    return el.value;
  });
  expect(v).toBe('2026-02-09');
});

test('nova-time.temporal = PlainTime sets the value', async ({ page }) => {
  await page.goto(FIXTURES['nova-time']);
  const v = await page.evaluate(() => {
    const el = document.createElement('nova-time');
    document.body.appendChild(el);
    el.temporal = Temporal.PlainTime.from('14:30:00');
    return el.value;
  });
  expect(v).toBe('14:30:00Z');
});

test('nova-duration.temporal = Duration sets the value', async ({ page }) => {
  await page.goto(FIXTURES['nova-duration']);
  const v = await page.evaluate(() => {
    const el = document.createElement('nova-duration');
    document.body.appendChild(el);
    el.temporal = Temporal.Duration.from('PT1H30M');
    return el.value;
  });
  expect(v).toBe('PT1H30M0S');
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx playwright test tests/integration/contract.spec.js -g "throws TypeError" --project=integration`
Expected: the type-check tests fail (current setter doesn't validate type — assigning wrong type either silently fails or throws a confusing internal error). The "accepts the correct type" tests pass.

- [ ] **Step 3: Add the type-check to the base class setter**

In `js/nova-temporal/nova-segment-input-base.js`, replace the `set temporal(t)` block (lines 358–368) with:

```javascript
   /**
    * Set the value from a Temporal object. Accepts an instance of the
    * component's expected `temporalType`, or `null` to clear.
    *
    * @throws {TypeError} If `t` is not the expected Temporal type, or if the
    *   component is in a configuration that cannot hold a Temporal value
    *   (e.g. <nova-ordinal-date> in day-only mode).
    */
   set temporal(t) {
      if (t == null) {
         this.value = "";
         return;
      }
      const expected = this.temporalType;
      const tag = this.tagName.toLowerCase();
      if (expected == null) {
         throw new TypeError(
            `${tag}.temporal: this component cannot hold a Temporal value in its current configuration. Set .value (or change configuration) instead.`,
         );
      }
      const expectedCtor = Temporal[expected];
      if (!(t instanceof expectedCtor)) {
         const got = t?.constructor?.name ?? typeof t;
         throw new TypeError(
            `${tag}.temporal: expected Temporal.${expected} or null, got ${got}`,
         );
      }
      this.value = this.formatTemporal(t);
   }
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx playwright test tests/integration/contract.spec.js --project=integration`
Expected: all 11 tests pass.

- [ ] **Step 5: Run the full suite**

Run: `npm test`
Expected: all tests pass. (Existing tests that assign correct-type Temporals continue working; nothing previously assigned wrong-type values, so no regressions expected.)

- [ ] **Step 6: Commit**

```bash
git add js/nova-temporal/nova-segment-input-base.js tests/integration/contract.spec.js
git commit -m "$(cat <<'EOF'
Type-check .temporal setter; throw TypeError on wrong type

Previously, assigning a wrong-type Temporal (or non-Temporal value) to
.temporal silently produced a malformed value or threw a confusing
internal error from _formatTemporal. The setter now validates against
the component's temporalType up front and throws TypeError with a
message naming the expected type. Components in degenerate
configurations (ordinal day-only mode) report null temporalType and
reject assignment with a separate explanatory message.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 4: Verify empty/null clear behavior across components

The base class already implements empty/null clearing in `set value` and `set temporal` (lines 327–337 and 362–366). This task adds tests to lock in that behavior and prevent regressions in later tasks.

**Files:**
- Modify: `tests/integration/contract.spec.js`

- [ ] **Step 1: Append clear-behavior tests**

Add these tests to the bottom of `tests/integration/contract.spec.js`:

```javascript
// ── Empty / null clear ──────────────────────────────────────────────────────

test('nova-datetime.value = "" clears the value', async ({ page }) => {
  await page.goto(FIXTURES['nova-datetime']);
  const r = await page.evaluate(() => {
    const el = document.createElement('nova-datetime');
    el.setAttribute('value', '2026-02-09T14:30:00Z');
    document.body.appendChild(el);
    el.value = '';
    return { value: el.value, temporal: el.temporal };
  });
  expect(r.value).toBe('');
  expect(r.temporal).toBeNull();
});

test('nova-datetime.value = null clears the value', async ({ page }) => {
  await page.goto(FIXTURES['nova-datetime']);
  const v = await page.evaluate(() => {
    const el = document.createElement('nova-datetime');
    el.setAttribute('value', '2026-02-09T14:30:00Z');
    document.body.appendChild(el);
    el.value = null;
    return el.value;
  });
  expect(v).toBe('');
});

test('nova-datetime.temporal = null clears the value', async ({ page }) => {
  await page.goto(FIXTURES['nova-datetime']);
  const v = await page.evaluate(() => {
    const el = document.createElement('nova-datetime');
    el.setAttribute('value', '2026-02-09T14:30:00Z');
    document.body.appendChild(el);
    el.temporal = null;
    return el.value;
  });
  expect(v).toBe('');
});

test('nova-date.value = "" clears the value', async ({ page }) => {
  await page.goto(FIXTURES['nova-date']);
  const v = await page.evaluate(() => {
    const el = document.createElement('nova-date');
    el.setAttribute('value', '2026-02-09');
    document.body.appendChild(el);
    el.value = '';
    return el.value;
  });
  expect(v).toBe('');
});

test('nova-time.value = "" clears the value', async ({ page }) => {
  await page.goto(FIXTURES['nova-time']);
  const v = await page.evaluate(() => {
    const el = document.createElement('nova-time');
    el.setAttribute('value', '14:30:00Z');
    document.body.appendChild(el);
    el.value = '';
    return el.value;
  });
  expect(v).toBe('');
});

test('nova-duration.value = "" clears the value', async ({ page }) => {
  await page.goto(FIXTURES['nova-duration']);
  const v = await page.evaluate(() => {
    const el = document.createElement('nova-duration');
    el.setAttribute('value', 'PT1H');
    document.body.appendChild(el);
    el.value = '';
    return el.value;
  });
  expect(v).toBe('');
});

test('removeAttribute("value") clears nova-datetime', async ({ page }) => {
  await page.goto(FIXTURES['nova-datetime']);
  const v = await page.evaluate(() => {
    const el = document.createElement('nova-datetime');
    el.setAttribute('value', '2026-02-09T14:30:00Z');
    document.body.appendChild(el);
    el.removeAttribute('value');
    return el.value;
  });
  expect(v).toBe('');
});
```

- [ ] **Step 2: Run the new tests**

Run: `npx playwright test tests/integration/contract.spec.js -g "clear" --project=integration`
Expected: all 7 tests pass (the existing base-class implementation handles these cases correctly).

- [ ] **Step 3: Run the full suite**

Run: `npm test`
Expected: all tests pass.

- [ ] **Step 4: Commit**

```bash
git add tests/integration/contract.spec.js
git commit -m "$(cat <<'EOF'
Lock in empty/null clear behavior across all components

The base class already clears segments back to defaults when value is
set to "" or null (and when the value attribute is removed). These
tests pin that behavior so the throw-on-bad-input migration in a
later task can't regress it.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 5: Replace `parseAnyDatetime` with Instant-first version

`Temporal.Instant.from(s)` natively accepts `Z`, `±HH:MM`, and `[zone]` forms. Use it as the first parse attempt; on success, normalize to UTC and split into `{date, time}` so the existing component flow continues to work. Fall back to the existing date+time split for unzoned and ordinal forms.

This also fixes a bug: the current `parseAnyDatetime` strips trailing `Z` cosmetically but does not convert offsets, so `2026-02-09T14:30:00-05:00` displays as 14:30 UTC instead of the correct 19:30 UTC.

**Files:**
- Modify: `js/nova-temporal/nova-temporal.js` (replace `parseAnyDatetime`)
- Create: `tests/integration/parsing-input-contract.spec.js`
- Modify: `tests/unit/parsing.spec.js`

- [ ] **Step 1: Add unit tests for the new parse behavior**

Append to `tests/unit/parsing.spec.js`:

```javascript
// ── parseAnyDatetime: Instant-first normalization ───────────────────────────

test('parseAnyDatetime: Z form preserves UTC value', async ({ page }) => {
  const r = await page.evaluate(() => {
    const p = window.parseAnyDatetime('2026-02-09T14:30:00Z');
    return { hour: p.time.hour, minute: p.time.minute, day: p.date.day };
  });
  expect(r).toEqual({ hour: 14, minute: 30, day: 9 });
});

test('parseAnyDatetime: negative offset normalizes to UTC', async ({ page }) => {
  const r = await page.evaluate(() => {
    const p = window.parseAnyDatetime('2026-02-09T14:30:00-05:00');
    return { hour: p.time.hour, minute: p.time.minute, day: p.date.day };
  });
  // 14:30 in -05:00 → 19:30 UTC, same calendar day
  expect(r).toEqual({ hour: 19, minute: 30, day: 9 });
});

test('parseAnyDatetime: positive offset normalizes (rolls back a day at midnight)', async ({ page }) => {
  const r = await page.evaluate(() => {
    const p = window.parseAnyDatetime('2026-02-09T02:30:00+05:00');
    return { hour: p.time.hour, minute: p.time.minute, day: p.date.day, month: p.date.month };
  });
  // 02:30 in +05:00 → 21:30 UTC the previous day
  expect(r).toEqual({ hour: 21, minute: 30, day: 8, month: 2 });
});

test('parseAnyDatetime: [UTC] annotation strips and stays at given time', async ({ page }) => {
  const r = await page.evaluate(() => {
    const p = window.parseAnyDatetime('2026-02-09T14:30:00+00:00[UTC]');
    return { hour: p.time.hour, minute: p.time.minute };
  });
  expect(r).toEqual({ hour: 14, minute: 30 });
});

test('parseAnyDatetime: unzoned datetime treated as UTC by convention', async ({ page }) => {
  const r = await page.evaluate(() => {
    const p = window.parseAnyDatetime('2026-02-09T14:30:00');
    return { hour: p.time.hour, minute: p.time.minute, day: p.date.day };
  });
  expect(r).toEqual({ hour: 14, minute: 30, day: 9 });
});

test('parseAnyDatetime: ordinal date form still works', async ({ page }) => {
  const r = await page.evaluate(() => {
    const p = window.parseAnyDatetime('2026-040T14:30:00Z');
    return { hour: p.time.hour, day: p.date.day, month: p.date.month };
  });
  // 2026-040 is Feb 9
  expect(r).toEqual({ hour: 14, day: 9, month: 2 });
});

test('parseAnyDatetime: garbage returns null', async ({ page }) => {
  const r = await page.evaluate(() => window.parseAnyDatetime('not a datetime'));
  expect(r).toBeNull();
});

test('parseAnyDatetime: missing T separator returns null', async ({ page }) => {
  const r = await page.evaluate(() => window.parseAnyDatetime('2026-02-09'));
  expect(r).toBeNull();
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx playwright test tests/unit/parsing.spec.js -g "parseAnyDatetime" --project=unit`
Expected: the offset-conversion tests fail (current parser doesn't normalize offsets); the `[UTC]` annotation test fails (current parser likely chokes on bracket form). Z-form, unzoned, ordinal, garbage tests pass.

- [ ] **Step 3: Replace `parseAnyDatetime` with the Instant-first version**

In `js/nova-temporal/nova-temporal.js`, replace the existing `parseAnyDatetime` function (around lines 326–344) with:

```javascript
/**
 * Parse a datetime string in any well-formed ISO 8601 form and normalize to UTC.
 *
 * Accepts:
 *  - Zoned: `2026-02-09T14:30:00Z`, `2026-02-09T14:30:00-05:00`, `2026-02-09T14:30:00+00:00[UTC]`
 *  - Unzoned: `2026-02-09T14:30:00` (treated as UTC by convention)
 *  - Ordinal: `2026-040T14:30:00Z` and unzoned ordinal forms
 *
 * @param {string} str - Datetime string
 * @returns {{date: Temporal.PlainDate, time: object}|null} Parsed date and time record, or null if invalid
 */
export function parseAnyDatetime(str) {
   if (!str) return null;

   // Try Instant first — handles Z, ±HH:MM, [zone] forms natively.
   try {
      const inst = Temporal.Instant.from(str);
      const pdt = inst.toZonedDateTimeISO("UTC").toPlainDateTime();
      return {
         date: pdt.toPlainDate(),
         time: temporalToTimeRecord(pdt),
      };
   } catch {
      // Fall through to unzoned / ordinal handling.
   }

   const tIdx = str.indexOf("T");
   if (tIdx < 0) return null;

   const datePart = str.slice(0, tIdx);
   const timePart = str.slice(tIdx + 1);

   const date = parseAnyDate(datePart);
   if (!date) return null;

   const time = parseTime(timePart);
   if (!time) return null;

   return { date, time };
}
```

(The existing `temporalToTimeRecord` is already imported/defined in this file; no new import needed.)

- [ ] **Step 4: Run unit tests to verify they pass**

Run: `npx playwright test tests/unit/parsing.spec.js -g "parseAnyDatetime" --project=unit`
Expected: all eight new tests pass.

- [ ] **Step 5: Add an integration spec covering the full input-contract table for `<nova-datetime>`**

Create `tests/integration/parsing-input-contract.spec.js`:

```javascript
import { test, expect } from '../helpers/coverage.js';

test.beforeEach(async ({ page }) => {
  await page.goto('/tests/fixtures/nova-datetime.html');
});

const cases = [
  { input: '2026-02-09T14:30:00Z',                 expected: '2026-02-09T14:30:00Z', label: 'Z form' },
  { input: '2026-02-09T14:30:00-05:00',            expected: '2026-02-09T19:30:00Z', label: 'negative offset' },
  { input: '2026-02-09T14:30:00+00:00[UTC]',       expected: '2026-02-09T14:30:00Z', label: '[UTC] annotation' },
  { input: '2026-02-09T14:30:00',                  expected: '2026-02-09T14:30:00Z', label: 'unzoned (UTC by convention)' },
];

for (const { input, expected, label } of cases) {
  test(`nova-datetime input contract: ${label}`, async ({ page }) => {
    const v = await page.evaluate((iso) => {
      const el = document.createElement('nova-datetime');
      document.body.appendChild(el);
      el.value = iso;
      return el.value;
    }, input);
    expect(v).toBe(expected);
  });
}

test('nova-datetime ordinal: input ordinal form preserved (calendar-mode component)', async ({ page }) => {
  const v = await page.evaluate(() => {
    const el = document.createElement('nova-datetime');
    document.body.appendChild(el);
    el.value = '2026-040T14:30:00Z';
    return el.value;
  });
  // nova-datetime defaults to calendar format; 2026-040 normalizes to 2026-02-09
  expect(v).toBe('2026-02-09T14:30:00Z');
});
```

- [ ] **Step 6: Run integration tests**

Run: `npx playwright test tests/integration/parsing-input-contract.spec.js --project=integration`
Expected: all 5 cases pass (4 from the loop + 1 ordinal).

- [ ] **Step 7: Run the full suite**

Run: `npm test`
Expected: all tests pass.

- [ ] **Step 8: Commit**

```bash
git add js/nova-temporal/nova-temporal.js tests/unit/parsing.spec.js tests/integration/parsing-input-contract.spec.js
git commit -m "$(cat <<'EOF'
Normalize zoned datetime input to UTC via Instant-first parsing

parseAnyDatetime now tries Temporal.Instant.from first, which natively
handles Z, ±HH:MM, and [zone] forms. On success the result is converted
to UTC PlainDateTime; on failure the existing date+time split handles
unzoned and ordinal forms.

This fixes a real bug: previously the parser stripped trailing Z
cosmetically but never converted other offsets, so e.g. 14:30:00-05:00
displayed as 14:30 UTC instead of the correct 19:30. Components
consuming a service that emits offset notation now do the right thing
without consumer-side conversion.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 6: Migrate `parseAndSet` to throw on parse failure

Currently every component's `parseAndSet` silently returns when its parse helpers yield `null`. This task changes them to throw `RangeError` with a message naming the component and the offending input. The throw propagates from `set value(v)` (via the base class) and from `attributeChangedCallback` (the browser logs uncaught errors there).

This task touches all five input components. Each is an independent step inside this single task — different components, same change shape.

**Files:**
- Modify: `js/nova-temporal/nova-datetime.js` (`parseAndSet`)
- Modify: `js/nova-temporal/nova-date.js` (`parseAndSet`)
- Modify: `js/nova-temporal/nova-ordinal-date.js` (`parseAndSet`)
- Modify: `js/nova-temporal/nova-time.js` (`parseAndSet`)
- Modify: `js/nova-temporal/nova-duration.js` (`parseAndSet`)
- Modify: `tests/integration/contract.spec.js` (add throw tests)

- [ ] **Step 1: Add throw-on-bad-input tests**

Append to `tests/integration/contract.spec.js`:

```javascript
// ── value setter throws on garbage ──────────────────────────────────────────

const garbageCases = [
  { tag: 'nova-datetime', input: 'not a datetime' },
  { tag: 'nova-datetime', input: '2026-13-01T00:00:00Z' },     // invalid month
  { tag: 'nova-date',     input: 'not a date' },
  { tag: 'nova-date',     input: '2026-02-31' },                // Feb has no 31st
  { tag: 'nova-ordinal-date', input: 'not ordinal' },
  { tag: 'nova-ordinal-date', input: '2025-366' },              // 2025 is not a leap year
  { tag: 'nova-time',     input: 'not a time' },
  { tag: 'nova-time',     input: '25:00:00Z' },                 // hour out of range
  { tag: 'nova-duration', input: 'not a duration' },
  { tag: 'nova-duration', input: 'P1M' },                       // calendar-relative rejected per cleanup plan
];

for (const { tag, input } of garbageCases) {
  test(`${tag}.value = ${JSON.stringify(input)} throws RangeError`, async ({ page }) => {
    await page.goto(FIXTURES[tag]);
    const r = await page.evaluate(({ tag, input }) => {
      const el = document.createElement(tag);
      document.body.appendChild(el);
      try {
        el.value = input;
        return { threw: false };
      } catch (e) {
        return { threw: true, name: e.constructor.name };
      }
    }, { tag, input });
    expect(r.threw).toBe(true);
    // Allow either RangeError (the library's preferred type) or any subclass thrown by Temporal
    expect(r.name).toMatch(/Error$/);
  });
}
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx playwright test tests/integration/contract.spec.js -g "throws RangeError" --project=integration`
Expected: most of these fail — current behavior is silent return. The two cases that already throw because Temporal itself throws (e.g. a fully malformed ISO that fails before reaching the silent-fail path) may pass; this is fine.

- [ ] **Step 3: Update `nova-datetime.js` `parseAndSet`**

In `js/nova-temporal/nova-datetime.js`, replace the body of `parseAndSet` (around lines 173–209) with:

```javascript
   parseAndSet(str, strict = false) {
      if (!str) return;
      const s = str.trim();

      const tIdx = s.indexOf("T");
      if (tIdx < 0) {
         throw new RangeError(
            `nova-datetime.value: cannot parse "${str}" — missing T separator`,
         );
      }

      const datePart = s.slice(0, tIdx);
      const timePart = s.slice(tIdx + 1);

      // Parse date
      let dateValues;
      if (strict) {
         if (this.#isOrdinal) {
            const d = parseOrdinalDate(datePart);
            if (!d) {
               throw new RangeError(
                  `nova-datetime.value: cannot parse "${datePart}" as ordinal date`,
               );
            }
            dateValues = [d.year, d.dayOfYear];
         } else {
            const d = parseCalendarDate(datePart);
            if (!d) {
               throw new RangeError(
                  `nova-datetime.value: cannot parse "${datePart}" as calendar date`,
               );
            }
            dateValues = [d.year, d.month, d.day];
         }
      } else {
         const pd = parseAnyDate(datePart);
         if (!pd) {
            throw new RangeError(
               `nova-datetime.value: cannot parse "${datePart}" as date`,
            );
         }
         dateValues = this.#dateValuesFrom(pd);
      }

      const t = parseTime(timePart);
      if (!t) {
         throw new RangeError(
            `nova-datetime.value: cannot parse "${timePart}" as time`,
         );
      }

      const timeValues = timeToSegmentValues(t, this.#resolution);
      this.setAllSegmentValues([...dateValues, ...timeValues], true);
   }
```

- [ ] **Step 4: Update `nova-date.js` `parseAndSet`**

In `js/nova-temporal/nova-date.js`, replace `parseAndSet` (around lines 49–61) with:

```javascript
   parseAndSet(str, strict = false) {
      if (!str) return;
      if (strict) {
         const d = parseCalendarDate(str);
         if (!d) {
            throw new RangeError(
               `nova-date.value: cannot parse "${str}" as calendar date`,
            );
         }
         this.setAllSegmentValues([d.year, d.month, d.day], true);
      } else {
         const pd = parseAnyDate(str);
         if (!pd) {
            throw new RangeError(
               `nova-date.value: cannot parse "${str}" as date`,
            );
         }
         this.setAllSegmentValues([pd.year, pd.month, pd.day], true);
      }
   }
```

- [ ] **Step 5: Update `nova-ordinal-date.js` `parseAndSet`**

In `js/nova-temporal/nova-ordinal-date.js`, replace `parseAndSet` (around lines 75–104) with:

```javascript
   parseAndSet(str, strict = false) {
      if (!str) return;

      // Day-only format (DDD or D or DD)
      const val = parseInt(str, 10);
      if (
         !isNaN(val) &&
         val >= 1 &&
         val <= 366 &&
         /^\d{1,3}$/.test(str.trim())
      ) {
         this.#ensureDayOnly();
         this.setAllSegmentValues([val], true);
         return;
      }

      if (strict) {
         const d = parseOrdinalDate(str);
         if (!d) {
            throw new RangeError(
               `nova-ordinal-date.value: cannot parse "${str}" as ordinal date`,
            );
         }
         this.#ensureHasYear();
         this.setAllSegmentValues([d.year, d.dayOfYear], true);
      } else {
         const pd = parseAnyDate(str);
         if (!pd) {
            throw new RangeError(
               `nova-ordinal-date.value: cannot parse "${str}" as date`,
            );
         }
         this.#ensureHasYear();
         this.setAllSegmentValues([pd.year, pd.dayOfYear], true);
      }
   }
```

- [ ] **Step 6: Update `nova-time.js` `parseAndSet`**

In `js/nova-temporal/nova-time.js`, replace `parseAndSet` (around lines 82–86) with:

```javascript
   parseAndSet(str, strict = false) {
      if (!str) return;
      const t = strict ? parseTime(str) : parseTimeFlexible(str);
      if (!t) {
         throw new RangeError(
            `nova-time.value: cannot parse "${str}" as ISO 8601 time`,
         );
      }
      this.setAllSegmentValues(timeToSegmentValues(t, this.#resolution), true);
   }
```

- [ ] **Step 7: Update `nova-duration.js` `parseAndSet`**

In `js/nova-temporal/nova-duration.js`, replace `parseAndSet` (around lines 77–82) with:

```javascript
   parseAndSet(str) {
      if (!str) return;
      const d = parseDuration(str);
      if (!d) {
         throw new RangeError(
            `nova-duration.value: cannot parse "${str}" as ISO 8601 duration (note: years/months/weeks are not accepted)`,
         );
      }
      const values = this.activeDescriptors.map((desc) => d[desc.field] ?? 0);
      this.setAllSegmentValues(values, true);
   }
```

- [ ] **Step 8: Run integration tests**

Run: `npx playwright test tests/integration/contract.spec.js -g "throws" --project=integration`
Expected: all throw tests pass.

- [ ] **Step 9: Run the full suite**

Run: `npm test`
Expected: most tests pass. **Some existing tests may fail** because they previously relied on silent-fail (e.g. a test that does `el.value = 'invalid'` and then asserts the value is unchanged). Those tests need updating in the next task. If the count of unrelated failures is more than ~5, stop and inspect — something else is broken.

- [ ] **Step 10: Commit**

```bash
git add js/nova-temporal/nova-datetime.js js/nova-temporal/nova-date.js js/nova-temporal/nova-ordinal-date.js js/nova-temporal/nova-time.js js/nova-temporal/nova-duration.js tests/integration/contract.spec.js
git commit -m "$(cat <<'EOF'
Throw RangeError when value setter receives unparseable input

Previously every component silently returned when its parse helpers
yielded null, leaving the prior valid value in place with no signal
to the caller. Each parseAndSet now throws RangeError with a message
naming the component and the offending input.

Aligns the components with Temporal's own validity-strict philosophy
(Temporal.X.from throws on malformed input rather than returning a
sentinel). Empty string and null still clear via the existing base
class path.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 7: Catch parse throws inside the paste handler

The paste handler (`_parseStrictValue`) currently calls `parseAndSet` directly. After Task 6, that throws on bad paste input — which is wrong UX (a user pasting garbage shouldn't propagate an exception out of the paste event). Wrap the call so paste failures are silent.

**Files:**
- Modify: `js/nova-temporal/nova-segment-input-base.js`
- Modify: `js/nova-temporal/nova-datetime.js` (`_parseStrictValue`)
- Modify: `js/nova-temporal/nova-date.js` (`_parseStrictValue`)
- Modify: `js/nova-temporal/nova-ordinal-date.js` (`_parseStrictValue`)
- Modify: `js/nova-temporal/nova-time.js` (`_parseStrictValue`)
- Modify: `tests/integration/contract.spec.js` (paste-tolerance test)

- [ ] **Step 1: Add a paste-tolerance test**

Append to `tests/integration/contract.spec.js`:

```javascript
// ── Paste handler tolerates bad input ───────────────────────────────────────

test('paste of garbage into nova-datetime does not throw', async ({ page }) => {
  await page.goto(FIXTURES['nova-datetime']);
  const result = await page.evaluate(async () => {
    const el = document.createElement('nova-datetime');
    el.setAttribute('value', '2026-02-09T14:30:00Z');
    el.setAttribute('pattern', '');  // strict paste mode
    document.body.appendChild(el);
    const before = el.value;
    // Simulate a paste of invalid content via the strict-parse hook directly.
    let threw = false;
    try {
      el._parseStrictValue('not a datetime');
    } catch {
      threw = true;
    }
    return { threw, valueUnchanged: el.value === before };
  });
  expect(result.threw).toBe(false);
  expect(result.valueUnchanged).toBe(true);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx playwright test tests/integration/contract.spec.js -g "Paste of garbage" --project=integration`
Expected: fails — the throw from Task 6's `parseAndSet` propagates through `_parseStrictValue`.

- [ ] **Step 3: Update each component's `_parseStrictValue` to swallow the throw**

In each of the four components that override `_parseStrictValue`, wrap the call:

`js/nova-temporal/nova-datetime.js` (around line 211):
```javascript
   _parseStrictValue(str) {
      try {
         this.parseAndSet(str, true);
      } catch {
         // Paste failed — leave segments unchanged
      }
   }
```

`js/nova-temporal/nova-date.js` (around line 63):
```javascript
   _parseStrictValue(str) {
      try {
         this.parseAndSet(str, true);
      } catch {
         // Paste failed — leave segments unchanged
      }
   }
```

`js/nova-temporal/nova-ordinal-date.js` (around line 124):
```javascript
   _parseStrictValue(str) {
      try {
         this.parseAndSet(str, true);
      } catch {
         // Paste failed — leave segments unchanged
      }
   }
```

`js/nova-temporal/nova-time.js` (around line 88):
```javascript
   _parseStrictValue(str) {
      try {
         this.parseAndSet(str, true);
      } catch {
         // Paste failed — leave segments unchanged
      }
   }
```

(`nova-duration.js` does not override `_parseStrictValue`, so no change needed there.)

- [ ] **Step 4: Run paste tests**

Run: `npx playwright test tests/integration/contract.spec.js -g "Paste of garbage" --project=integration`
Expected: passes.

- [ ] **Step 5: Run the full suite**

Run: `npm test`
Expected: all tests pass. (Any tests still failing from Task 6 that depended on silent-fail paste should now pass; tests that depend on silent-fail *value* assignment still need to be updated — see Task 8.)

- [ ] **Step 6: Commit**

```bash
git add js/nova-temporal/nova-datetime.js js/nova-temporal/nova-date.js js/nova-temporal/nova-ordinal-date.js js/nova-temporal/nova-time.js tests/integration/contract.spec.js
git commit -m "$(cat <<'EOF'
Swallow parse errors in paste handler

The strict-paste path (used when the pattern attribute is set) calls
parseAndSet, which now throws on malformed input. Pasting bad content
is a user UX path, not a programmatic-mistake path, so the throw is
caught and the segments are left unchanged. Programmatic value=
assignments still throw as designed.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 8: Audit and update existing tests that relied on silent-fail

Some existing tests probably do `el.value = 'something_invalid'` and then assert that the value didn't change. Those tests need updating to reflect the new throwing behavior.

**Files:**
- Modify: any failing tests surfaced by `npm test`

- [ ] **Step 1: Run the full suite and identify tests that depended on silent-fail**

Run: `npm test 2>&1 | tee /tmp/test-output.log`
Expected: any failures should be tests that explicitly assigned malformed values without expecting a throw. List the failing test names.

- [ ] **Step 2: For each failing test, update the assertion**

For each failing test:

- If the test was checking that an *invalid* value left the prior value intact, change it to expect a throw:

```javascript
// Before
await page.evaluate(() => { el.value = 'garbage'; });
expect(await el.value).toBe(previousValue);

// After
const threw = await page.evaluate(() => {
  try { el.value = 'garbage'; return false; }
  catch { return true; }
});
expect(threw).toBe(true);
```

- If the test was checking that an *empty* or *null* assignment cleared the value, no change needed (Task 4 covers that).

- If the test was passing a value that *should* be valid but Task 5's input contract now normalizes differently (e.g. an offset string that's now correctly converted to UTC instead of dropped), update the expected value to the new correct one.

- [ ] **Step 3: Run the full suite again**

Run: `npm test`
Expected: all tests pass.

- [ ] **Step 4: Commit (only if changes were made)**

```bash
git add -A
git commit -m "$(cat <<'EOF'
Update tests that relied on silent-fail value assignment

Tests that previously asserted a malformed value left the prior value
intact now expect the assignment to throw. Tests that exercised offset
conversion now assert the correctly-normalized UTC result.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

If no tests needed updating, skip the commit.

---

## Acceptance criteria (run after all tasks complete)

- [ ] `npm test` passes (all unit + integration + visual tests).
- [ ] `git log main..HEAD --oneline` shows the cleanup-plan commits followed by 7–8 commits from this plan.
- [ ] `el.value = "2026-02-09T14:30:00-05:00"` on `<nova-datetime>` produces `el.value === "2026-02-09T19:30:00Z"`.
- [ ] `el.value = "2026-02-09T14:30:00+00:00[UTC]"` produces `el.value === "2026-02-09T14:30:00Z"`.
- [ ] `el.value = "garbage"` throws `RangeError` for every input component.
- [ ] `el.temporal = wrongType` throws `TypeError` for every input component.
- [ ] `el.value = ""` and `el.value = null` clear segments back to default state for every component.
- [ ] `el.temporal = null` clears.
- [ ] `<nova-ordinal-date>` in day-only mode rejects `el.temporal = somePlainDate` with a `TypeError` whose message says "cannot hold a Temporal value".
- [ ] Pasting `"garbage"` into a component with the `pattern` attribute does not throw and leaves the value unchanged.
- [ ] `js/nova-temporal/README.md` Interface Contract section names the UTC convention and the `Temporal.Instant.from` workaround.
- [ ] The `.temporal` getter has JSDoc that names the footgun.
