# Helper API — ISO String Implementation Design

**Status:** Approved. Ready for implementation planning.
**Supersedes nothing; implements:** `docs/superpowers/specs/2026-04-23-helper-api-design.md`
**Closes the open questions in:** `docs/superpowers/specs/2026-04-23-helper-dialect-triage.md`

This document captures the implementation-ready design produced by the brainstorming pass that followed the approved API design. The prior design doc fixed the *direction* (ISO strings as the primary public interface, records internal-only, Temporal as advanced opt-in). This doc fixes the remaining decisions and lays out the concrete change set.

## Resolved open questions

The prior design flagged three points to resolve in the implementation thread.

### 1. `formatDurationHuman` signature

**Decision: ISO string only.**

```js
formatDurationHuman(durationISO: string): string
```

Internally parses with `Temporal.Duration.from(durationISO)` and produces the existing human-readable output (`"1d 2h 30m"`).

Polymorphic acceptance of `Temporal.Duration` was rejected — it would re-introduce the "two dialects under similar names" pattern the triage doc explicitly called out. Consumers holding a `Temporal.Duration` can call `.toString()` for one extra character.

### 2. Parser exports from `index.js`

**Decision: strict cleanup.**

Removed from public export:
- `parseCalendarDate` (returns record)
- `parseTime` (returns record)
- `parseDuration` (returns record)
- `parseOrdinalDate` (returns record)
- `parseTimeFlexible` (returns record)
- `parseAnyDatetime` (returns mixed `{date: PlainDate, time: record}`)

Kept in public export:
- `parseAnyDate` — returns `Temporal.PlainDate`, provides genuine value (calendar/ordinal flexibility) that Temporal's native parsers don't offer.

Consumers who need ad-hoc validation of an ISO string can use `Temporal.PlainTime.from(s)` etc. directly. The library's job is to add value above and beyond what Temporal already provides — it does not need to wrap Temporal's own parsers.

The removed parsers continue to live in `js/nova-temporal/nova-temporal.js` because the components use them internally. Only the public re-export is removed.

### 3. Runtime input validation

**Decision: strict `typeof === "string"` guard at every helper entry point.**

Without an explicit guard, `Temporal.PlainDateTime.from()` accepts both ISO strings and Temporal objects, which would let the silent-wrong-result vector survive the rewrite.

Implementation: a single shared internal helper.

```js
function requireISOString(value, paramName, helperName) {
  if (typeof value !== "string") {
    throw new TypeError(
      `${helperName}: expected an ISO string for "${paramName}", ` +
      `received ${value?.constructor?.name ?? typeof value}. ` +
      `If you have a Temporal object, call .toString() to convert.`
    );
  }
}
```

Called at the entry of `addDuration`, `subtractDuration`, `durationBetween`, `compareDateTime`, `formatDurationHuman`. (`compareDates` and `compareTimes` already use string-based parsing that returns `null` on failure — those keep their existing tolerant contract.)

## Public helper surface (post-change)

### Signatures

| Helper | Signature | Returns |
|---|---|---|
| `addDuration` | `(datetimeISO, durationISO)` | ISO datetime string |
| `subtractDuration` | `(datetimeISO, durationISO)` | ISO datetime string |
| `durationBetween` | `(startISO, endISO)` | ISO duration string |
| `compareDateTime` | `(aISO, bISO)` | `-1 \| 0 \| 1` |
| `compareDates` | `(aISO, bISO)` | `-1 \| 0 \| 1 \| null` (unchanged) |
| `compareTimes` | `(aISO, bISO)` | `-1 \| 0 \| 1 \| null` (unchanged) |
| `formatDurationHuman` | `(durationISO)` | human-readable string |
| `nowUTC` | `()` | ISO datetime string (nanosecond precision, `Z`-suffixed) |

### Internal-only (still in `nova-temporal.js`, removed from `index.js`)

- All record-based primitives (`recordToPlainDateTime`, `dateToRecord`, `timeToRecord`, `durationToRecord`, etc.)
- `temporalToTimeRecord`, `temporalToDurationRecord`
- All record-returning parsers
- New: `_nowUTCRecords()` — internal primitive returning `{date, time}` records for component use

### `nowUTC()` migration

Five components currently destructure `{date, time}` from `nowUTC()`:
- `nova-time.js` (`_setToNow`)
- `nova-date.js` (`_setToNow`)
- `nova-ordinal-date.js` (`_setToNow`)
- `nova-datetime.js` (`_setToNow`)
- `nova-clock.js` (`#tick`)

Each is updated to import `_nowUTCRecords` from `./nova-temporal.js` and use that instead. The public `nowUTC()` returns an ISO string (nanosecond precision) and is consumed only by external callers / new helper composition.

## Code change checklist

### `js/nova-temporal/nova-temporal.js`

- [ ] Add `requireISOString(value, paramName, helperName)` private helper.
- [ ] Rewrite `addDuration(datetimeISO, durationISO)`:
  - Validate both inputs.
  - `Temporal.PlainDateTime.from(dtISO).add(Temporal.Duration.from(durISO)).toString()`.
- [ ] Rewrite `subtractDuration` symmetrically.
- [ ] Rewrite `durationBetween(startISO, endISO)`:
  - Validate both inputs.
  - `start.until(end, { largestUnit: "day" }).toString()`.
- [ ] Rewrite `compareDateTime(aISO, bISO)`:
  - Validate both inputs.
  - Return `Temporal.PlainDateTime.compare(...)`.
- [ ] Rewrite `formatDurationHuman(durationISO)`:
  - Validate input.
  - Parse with `Temporal.Duration.from`, format using existing field-based logic.
- [ ] Add `_nowUTCRecords()` (not exported beyond this file by name pattern but technically still exported — it must be reachable via the existing component imports). Keep the existing `nowUTC` body as `_nowUTCRecords`.
- [ ] Rewrite `nowUTC()` to return `Temporal.Now.zonedDateTimeISO("UTC").toPlainDateTime().toString({ fractionalSecondDigits: 9 }) + "Z"` (or equivalent that yields a `Z`-suffixed nanosecond-precision ISO datetime).

### `js/nova-temporal/index.js`

Remove from export list:
- `temporalToTimeRecord`, `temporalToDurationRecord`
- `parseCalendarDate`, `parseTime`, `parseDuration`, `parseOrdinalDate`, `parseTimeFlexible`, `parseAnyDatetime`

(Re-)export with new signatures or unchanged:
- `addDuration`, `subtractDuration`, `durationBetween`, `compareDateTime` (new ISO signatures)
- `formatDurationHuman` (new ISO signature)
- `nowUTC` (new ISO return)
- `compareDates`, `compareTimes` (unchanged)
- `parseAnyDate` (unchanged)
- `formatCalendarDate`, `formatOrdinalDate`, `formatTime`, `formatDuration` — keep; they format records to strings, not problematic in the ISO direction. (Audit during implementation; remove if any are unused externally.)
- `daysInMonth`, `daysInYear`, `isLeapYear`, `isValidOrdinalDay`, `ordinalToCalendar`, `calendarToOrdinal`, `clampDay` — keep; pure utility functions.

### Component files (5)

Update each to import `_nowUTCRecords` from `./nova-temporal.js` and call it where they currently call `nowUTC()`:

- `js/nova-temporal/nova-time.js`
- `js/nova-temporal/nova-date.js`
- `js/nova-temporal/nova-ordinal-date.js`
- `js/nova-temporal/nova-datetime.js`
- `js/nova-temporal/nova-clock.js`

No other component changes required. `.value` and `.temporal` accessors are unchanged.

### `js/nova-temporal/README.md`

- [ ] Rewrite the opening sentence to separate engine from interface:
  > "Custom elements for ISO 8601 date, time, and duration input — powered by the [Temporal API](https://tc39.es/proposal-temporal/docs/) internally for nanosecond-precision UTC arithmetic, with ISO strings as the primary public interface."
- [ ] Add an audience statement (5 sentences) near the top describing the target use cases (aerospace, mission control, scientific instrumentation, financial back-office, broadcasting) and what it's not for (consumer booking flows, casual date pickers).
- [ ] Restructure the "Interface Contract" section:
  - Property table with `.value` listed first, `.temporal` second.
  - Primary subsection on `.value` with examples.
  - Secondary subsection labeled "Advanced: Temporal-native access via `.temporal`" — explains when to use it (custom Temporal arithmetic outside the helpers) and that it's optional.
- [ ] Audit example code; default examples to `.value`. Examples that specifically demonstrate Temporal-native workflows keep `.temporal`.
- [ ] Add a new "Helpers" section documenting each exported helper's ISO-string signature with an example.

### `README.md` (repo root)

- [ ] Add a one-line pointer to `js/nova-temporal/README.md` so the component documentation is discoverable from the repository entry point.

### Tests

- [ ] Convert `tests/unit/arithmetic.spec.js` to exercise the ISO-string public surface. Existing record-based assertions are dropped or moved into a new `tests/unit/internal-records.spec.js` only for invariants that matter at the record level (clamping, partial state).
- [ ] Add `tests/integration/readme-examples.spec.js` that exercises each fenced JavaScript code block in `js/nova-temporal/README.md`, asserting the documented output. This closes the consumer-coherence gap that allowed the silent-wrong-result bug to ship.
- [ ] Add a small unit test asserting that each rewritten helper throws `TypeError` when passed a `Temporal.PlainDateTime` / `Temporal.Duration` / a record.
- [ ] Verify `demos/temporal/helper-friction.html` scenarios:
  - Scenarios 1 and 2 (Temporal object → helper): now throw loud errors instead of returning silently wrong results.
  - Scenarios 4 and 5 (`.value` → helper): work correctly using the new ISO path.

## Commit structure

The handoff note from the prior design doc explicitly called out that bundling unrelated changes into one commit creates disclosure problems. The plan should preserve clean separation:

1. **Helpers + internal primitive** — `nova-temporal.js` rewrite (`requireISOString`, four rewritten helpers, `formatDurationHuman` reshape, `nowUTC` ISO return + `_nowUTCRecords` primitive). Component files updated to import `_nowUTCRecords`. Existing tests updated minimally to keep CI green at this commit.
2. **Public export cleanup** — `index.js` removes record-shaped re-exports.
3. **Unit tests rewritten + validation tests added** — `tests/unit/arithmetic.spec.js` rewritten against ISO surface, new error-on-Temporal-input tests added.
4. **README rewrite** — component README rewrite (opening, audience, Interface Contract restructure, examples audit, new Helpers section). Root README pointer added.
5. **Consumer-coherence integration tests** — new `tests/integration/readme-examples.spec.js`.
6. **Helper-friction demo verification** — small touchups if needed; otherwise just a verification pass.

Each commit independently leaves CI green.

## Acceptance criteria (carried from prior design)

- [ ] `durationBetween`, `addDuration`, `subtractDuration`, `compareDateTime` accept ISO strings and return ISO strings (or numbers for comparison).
- [ ] The four renamed helpers produce correct output for all documented example cases.
- [ ] Passing a `Temporal.PlainDateTime` (or any non-string) into any of the rewritten helpers produces a loud `TypeError`, not a silent wrong result.
- [ ] `js/nova-temporal/index.js` does not export any record-based function.
- [ ] The internal record-based primitives still exist and are still used by components.
- [ ] README positions `.value` as the default, `.temporal` as an advanced opt-in.
- [ ] README has an audience statement at the top.
- [ ] Existing Playwright suite passes.
- [ ] New ISO-string helper signatures have unit test coverage.
- [ ] `demos/temporal/helper-friction.html` scenarios behave as documented above.

## Out of scope

Inherited from the prior design — repeated here to prevent scope creep:

- ZonedDateTime support / `<nova-zoned-datetime>`
- Calendar popover / `<nova-date-picker>`
- Locale-aware output via `Intl.DurationFormat`
- Live-updating binding attributes
- SSR / declarative shadow DOM
- Cross-field declarative validation
- Semantic slot aliases
- Strict-ordering opt-in on groups
- CSS drift prevention rebuild
- Hand-maintained `.d.ts` files
- Generalizing the readme-examples integration test pattern beyond `nova-temporal`
