# nova-temporal review — 2026-04-30

Reviewed every JS file in `js/nova-temporal/` for Temporal API misuse via the `temporal-reviewer` agent. Findings below were verified by the main thread (empirical Temporal behavior + call-site reachability) before being captured here.

## Yellow footguns

### 1. `CURRENT_YEAR` leaks local timezone

**File:** `js/nova-temporal/nova-temporal-segments.js:12`

```js
const CURRENT_YEAR = new Date().getFullYear();
```

Legacy `Date` reads the *local* calendar year at module-load time. Near the December/January boundary this disagrees with UTC, which is the codebase's source of truth (e.g. Jan 1 02:00 UTC, a user in Honolulu still sees the previous year from `new Date().getFullYear()`). The default value seeds segment defaults that disagree with `nowUTC()`.

**Fix:**

```js
const CURRENT_YEAR = Temporal.Now.plainDateISO("UTC").year;
```

### 2. Compute-mode silently drops day-bearing durations against a PlainTime anchor

**File:** `js/nova-temporal/nova-temporal-group.js:617-625`

```js
let result = temporal0;
for (const slotName of this.#durationSlots) {
   const dEl = this.#slots.get(slotName);
   if (!dEl) continue;
   const dur = dEl.temporal;
   if (!dur) return "";
   result = result.add(dur);
}
```

When `t0` is a `<nova-time>` (PlainTime) and a `<nova-duration>` carries days/weeks/months/years, `PlainTime.prototype.add` **silently drops the day-or-larger components** and wraps at midnight. Verified empirically:

```
PlainTime.from('14:30:00').add(Duration.from('P1DT2H')) → 16:30:00
```

The existing type-compatibility guard (`#checkTypeCompatibility`, lines 398-423) only compares temporal slots against each other; durations live in a separate `TYPE_FAMILY` and are never gated against the anchor type. So the silent-drop path is reachable in normal use.

In an ops-center context where backends are the source of truth, a wrong-but-plausible output is the exact failure mode the library is built to prevent.

**Fix shape (preferred):** before the compute loop, if `temporal0` is a `Temporal.PlainTime` and any `#durationSlots` entry has nonzero `years`/`months`/`weeks`/`days`, mark the group invalid via the existing validity machinery and return `""` instead of computing. A console-warning-only fix is softer but leaves a wrong value visible.

### 3. Wide `try/catch` around `Instant.from` masks validity errors

**File:** `js/nova-temporal/nova-temporal.js:298-311`

```js
try {
   const inst = Temporal.Instant.from(str);
   const pdt = inst.toZonedDateTimeISO("UTC").toPlainDateTime();
   return {
      date: pdt.toPlainDate(),
      time: temporalToTimeRecord(pdt),
   };
} catch {
   // Fall through to unzoned / ordinal handling.
```

`Temporal.Instant.from` accepts only offset-bearing strings (`Z` or `±HH:MM`). The `try/catch` swallows failure for *any* malformed input and falls into the manual T-split path. Behavior happens to be safe today because downstream parsers reject invalid records, but the flow obscures real Instant errors during debugging.

**Fix shape:** narrow the catch to the unzoned/ordinal shape (no trailing `Z`, no offset present) so true Instant validity errors surface instead of silently routing through the fallback parser.

## Blue redundancies

### 4. `NovaDatetime.#parseDatetime` duplicates `parseAnyDatetime`

**Files:** `js/nova-temporal/nova-datetime.js:346-366` vs `js/nova-temporal/nova-temporal.js:298-326`

`NovaDatetime.#parseDatetime` re-implements a subset of `parseAnyDatetime` (no Instant fast-path, no offset handling) and is used only by `_compareValues` and `_toTemporal` reading `this.formattedValue`. Since `formattedValue` always emits `...Z`, both call sites can route through `parseAnyDatetime` and the duplicate can be dropped.

### 5. Positional `new Temporal.PlainTime(...)` / `new Temporal.Duration(...)` constructors

**File:** `js/nova-temporal/nova-temporal.js:68-77, 83-96`

`new Temporal.PlainTime(hour, minute, ...)` and `new Temporal.Duration(years, months, ...)` are slightly hostile to read at call sites. `Temporal.PlainTime.from(record)` and `Temporal.Duration.from(record)` accept the record verbatim and are the idiomatic forms used elsewhere in this file. Pure cleanup, no behavior change.

## Clean files

`index.js`, `nova-clock.js`, `nova-date.js`, `nova-time.js`, `nova-duration.js`, `nova-ordinal-date.js`, `nova-segment-input-base.js`.

## Notes on review process

This review was a re-run after the temporal-reviewer agent was tightened with a "Verify before flagging" rule. The first pass produced two false positives — claims about `PlainDateTime.until` defaulting to `largestUnit: "hour"` (it defaults to `"day"`) and `Duration.compare` requiring `relativeTo` for day/hour mixes (only required for calendar units). Both were dropped by the tightened agent; current findings were spot-checked empirically before capture.

---

# Second pass — 2026-04-30

Re-ran the full agent sweep with explicit instructions to find what the first pass missed. Each finding below was verified empirically (Temporal polyfill via `node -e`) and against current line numbers before capture.

## Yellow footguns (second pass)

### 6. `PlainTime.until` wraps modulo 24h in range mode

**File:** `js/nova-temporal/nova-temporal-group.js:597-606`

```js
try {
   const duration = first.until(last);
   return formatDurationHuman(duration);
} catch (e) {
   console.warn("[nova-temporal-group] Duration computation error:", e);
   return "";
}
```

When both endpoints in a range-mode group are `<nova-time>` (PlainTime), `first.until(last)` wraps modulo 24 hours and can flip sign. Verified:

```
PlainTime.from("23:00:00").until(PlainTime.from("01:00:00")) → -PT22H
```

The user expressed a forward 2-hour interval; the group renders `-PT22H`. `TYPE_FAMILY.PlainTime = "time"` is an explicitly supported family (line 49), so this path is reachable in normal use.

**Fix shape:** in range mode, if both endpoints are PlainTime, lift to PlainDateTime via a synthetic anchor date before `.until()`, or document that nova-time range groups assume both endpoints share a wall-clock day.

### 7. PlainDate anchor silently truncates sub-day durations

**File:** `js/nova-temporal/nova-temporal-group.js:617-625`

Same compute loop as finding #2, mirror failure on the other side. With a PlainDate anchor, sub-day duration components are silently dropped. Verified:

```
PlainDate.from("2026-02-09").add(Duration.from({hours: 25}))  → 2026-02-10  (drops 1h)
PlainDate.from("2026-02-09").add(Duration.from({hours: 23}))  → 2026-02-09  (drops 23h)
PlainDate.from("2026-02-09").add(Duration.from({hours: 47}))  → 2026-02-10  (drops 23h)
```

Same operational class of bug as #2: a wrong-but-plausible value reaches the user.

**Fix shape:** extend the validity guard in #2's fix to also flag PlainDate anchors with any nonzero sub-day duration components (`hours`/`minutes`/`seconds`/`milliseconds`/`microseconds`/`nanoseconds`).

### 8. `#validateMinMaxTemporal` duplicates the compute loop and inherits #2/#7

**File:** `js/nova-temporal/nova-temporal-group.js:853-872`

```js
#validateMinMaxTemporal(minAttr, maxAttr) {
   const t0 = this.#slots.get("t0");
   if (!t0) return { valid: true };
   let computedTemporal = t0.temporal;
   if (!computedTemporal) return { valid: true };
   try {
      for (const slotName of this.#durationSlots) {
         const dEl = this.#slots.get(slotName);
         if (!dEl) continue;
         const dur = dEl.temporal;
         if (!dur) return { valid: true };
         computedTemporal = computedTemporal.add(dur);
      }
   } catch (e) {
      return { valid: true };
   }
   ...
```

Second copy of the compute loop. Carries the same PlainTime-drops-days and PlainDate-drops-sub-day truncation, meaning min/max validation passes values that the user-visible output silently rounded. The catch returns `{ valid: true }` on Temporal error — a malformed duration silently satisfies the constraint.

**Fix shape:** factor the compute loop into a single helper used by both `#computeOutputValue` and `#validateMinMaxTemporal`. Apply the #2/#7 guard in the helper.

### 9. `#parseTemporalConstraint` and `#compareTemporal` are missing the `Duration` branch

**Files:** `js/nova-temporal/nova-temporal-group.js:928-947`, `949-962`

```js
#parseTemporalConstraint(str, temporalType) {
   try {
      if (temporalType === "PlainDateTime") { ... }
      else if (temporalType === "PlainDate") { ... }
      else if (temporalType === "PlainTime") { ... }
   } catch (e) { /* Parse failed */ }
   return null;
}
```

`TYPE_FAMILY` (line 46-51) accepts `Duration` as a valid temporal slot type, and `Duration.add(Duration)` works. With a `<nova-duration>` in `t0` and a `min`/`max` attribute set, this helper returns `null`, `#validateMinMaxTemporal` no-ops, and the constraint is silently ignored. `#compareTemporal` has the same gap.

**Fix shape:** add `Duration` cases — parse via `parseDuration` + `Temporal.Duration.from`, compare via `Temporal.Duration.compare`. Days-only is safe without `relativeTo` (`Duration.compare(P1D, PT24H) === 0` verified); reject calendar-unit durations at parse time as `parseDuration` already does.

### 10. Bare `catch (e) {}` blocks return "valid" on real Temporal errors

**File:** `js/nova-temporal/nova-temporal-group.js:843-845, 870-872, 921-923, 958-960`

Four catch blocks discard the error and return `{ valid: true }` (or `null` for the comparator). Combined with #7/#8, a malformed min/max attribute or any Temporal API failure leaves the group looking valid when it isn't. Same anti-pattern family as #3 (wide try/catch in `nova-temporal.js`).

**Fix shape:** at minimum, `console.warn` like the compute path at line 601 already does. Better: surface as `customError` on the group's validity state so the failure is visible to consumers rather than being swallowed.

## Blue redundancies (second pass)

### 11. `timeToRecord`/`temporalToTimeRecord` and `durationToRecord`/`temporalToDurationRecord` are byte-identical pairs

**File:** `js/nova-temporal/nova-temporal.js:12-21` vs `42-51`, and `27-37` vs `56-66`

Each pair has identical bodies; the difference is private-vs-exported. Collapse each pair to a single exported function and delete the private duplicate.

### 12. Unnecessary round-trip through `Temporal.PlainTime.from` in `#parseTemporalConstraint`

**File:** `js/nova-temporal/nova-temporal-group.js:933-935`

```js
return parsed.date.toPlainDateTime(
   Temporal.PlainTime.from(parsed.time),
);
```

`parseAnyDatetime` returns `time` as a record, and `PlainDate.prototype.toPlainDateTime` accepts that record directly. `nova-datetime.js:336` already uses the simpler form. Pure cleanup.

## Verification log

Empirical claims confirmed via `temporal-polyfill` on Node v22.14.0:

```
PlainTime.until 23->01: -PT22H
PlainDate + 25h: 2026-02-10
PlainDate + 23h: 2026-02-09
PlainDate + 47h: 2026-02-10
Duration.compare P1D vs PT24H: 0
```

All file/line references in the second-pass findings were spot-checked against the current working tree (no uncommitted changes to `nova-temporal-group.js` or `nova-temporal.js` in the relevant ranges).
