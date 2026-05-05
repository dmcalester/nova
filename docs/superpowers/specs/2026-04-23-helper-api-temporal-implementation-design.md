# Helper API — Temporal-Native Implementation Design

**Status:** Approved direction. Ready for implementation planning.
**Supersedes:**
- `docs/superpowers/specs/2026-04-23-helper-api-design.md` (original "ISO as primary" design)
- `docs/superpowers/specs/2026-04-23-helper-api-iso-implementation-design.md` (the ISO-string implementation spec — wrong premise, retained as historical record but not to be implemented)

**Closes the open questions in:** `docs/superpowers/specs/2026-04-23-helper-dialect-triage.md`

## Direction shift

The prior approved design picked ISO strings as the primary public interface on audience-match grounds: ops consumers receive ISO from middleware, the library shouldn't force them to learn a new type. On reflection, that reasoning conflated two different surfaces:

- **The boundary** — HTML attributes, `value=""`, `.value`, form submission, wire protocols, serialized event payloads. Here ISO is the right shape, period.
- **The programmatic helper API** — `addDuration`, `durationBetween`, etc. The only consumers reaching for these are *already* doing programmatic time arithmetic. They've crossed into the domain where Temporal is the right tool.

Forcing the helper API to speak ISO strings adds a parse layer at every call where bugs can hide, defeats Temporal's BigInt-nanosecond representation when chaining operations, collapses the `PlainDateTime` / `ZonedDateTime` / `Instant` distinctions that matter in mission-grade codebases, and demotes the library's own "built on Temporal" thesis to make room for a hypothetical consumer profile that doesn't reflect the actual primary use case.

The clean separation:

- **Records** — fully internal. Never cross the library boundary. (Unchanged from prior designs.)
- **ISO strings** — boundary format only. HTML attributes in, `.value` reads, `FormData`, serialized events, submit payloads.
- **Temporal objects** — programmatic currency. In-memory manipulation, helper inputs, helper outputs, `.temporal` accessor.

Components parse ISO once on ingestion, operate in Temporal throughout, serialize back to ISO on egress. The helpers operate in the same currency the components do internally.

## Resolved decisions

### 1. Helper signatures

Helpers take Temporal objects and return Temporal objects (or numbers for comparisons, strings for human-readable formatters).

| Helper | Signature | Returns |
|---|---|---|
| `addDuration` | `(dt: Temporal.PlainDateTime, dur: Temporal.Duration)` | `Temporal.PlainDateTime` |
| `subtractDuration` | `(dt: Temporal.PlainDateTime, dur: Temporal.Duration)` | `Temporal.PlainDateTime` |
| `durationBetween` | `(start: Temporal.PlainDateTime, end: Temporal.PlainDateTime)` | `Temporal.Duration` (largestUnit: `"day"`) |
| `formatDurationHuman` | `(d: Temporal.Duration)` | `string` |
| `nowUTC` | `()` | `Temporal.PlainDateTime` |

Comparisons require a sub-decision (see §2 below).

### 2. Comparison helpers — drop or keep?

`compareDateTime`, `compareDates`, `compareTimes` under the Temporal model are pure pass-throughs to `Temporal.PlainDateTime.compare`, `Temporal.PlainDate.compare`, `Temporal.PlainTime.compare`. They add zero value over the standard library.

**Decision: drop from public exports.** Keep internally for any consumer code in `nova-temporal-group.js` if simpler than direct Temporal calls; otherwise inline. This shrinks the public surface to only those helpers that add value over raw Temporal: opinionated arithmetic (`durationBetween` with `day` largest unit), human-readable formatting (`formatDurationHuman`), library-encoded conventions (`nowUTC` = UTC PlainDateTime), and library-specific parsing (`parseAnyDate` for ordinal/calendar flexibility).

### 3. Parser exports

Strict cleanup. Removed from public export:
- `parseCalendarDate`, `parseTime`, `parseDuration`, `parseOrdinalDate`, `parseTimeFlexible`, `parseAnyDatetime` (all return records or mixed shapes)

Kept in public export:
- `parseAnyDate` — returns `Temporal.PlainDate`, provides genuine value (calendar/ordinal format flexibility) Temporal's native parsers don't offer.

Removed parsers continue to live in `nova-temporal.js` for component internal use.

### 4. Silent-wrong-result vector

Closed at the signature level, not at runtime. Helpers accept Temporal objects directly; passing an ISO string fails on the first `.add()` / `.until()` / `.compare()` because strings don't have those methods. Passing a record fails similarly. No `requireISOString`-style runtime guard is needed — Temporal's own methods are the type check.

### 5. `nowUTC()` and component internal callers

Public `nowUTC()` returns `Temporal.PlainDateTime` (UTC, nanosecond precision).

Five components currently destructure `{date, time}` records from `nowUTC()`:
- `nova-time.js`, `nova-date.js`, `nova-ordinal-date.js`, `nova-datetime.js`, `nova-clock.js`

Each is updated to either:
- Call a new internal `_nowUTCRecords()` primitive in `nova-temporal.js`, or
- Call the new `nowUTC()` and convert the resulting `Temporal.PlainDateTime` into the records they need via the existing internal record helpers.

Recommendation: prefer the second approach where it's a one-liner — fewer named primitives in the file. Add `_nowUTCRecords()` only if multiple components want the exact same destructuring.

## Public helper surface (post-change)

```
addDuration(dt, dur) -> Temporal.PlainDateTime
subtractDuration(dt, dur) -> Temporal.PlainDateTime
durationBetween(start, end) -> Temporal.Duration
formatDurationHuman(d) -> string
nowUTC() -> Temporal.PlainDateTime
parseAnyDate(str) -> Temporal.PlainDate | null
```

Plus pure utility functions that don't touch records or strings problematically:
- `daysInMonth`, `daysInYear`, `isLeapYear`, `isValidOrdinalDay`, `clampDay`
- `ordinalToCalendar`, `calendarToOrdinal` — these currently take/return records; reshape to take/return `Temporal.PlainDate` for consistency. Internal record-using component code calls the internal record functions instead.
- `formatCalendarDate`, `formatOrdinalDate`, `formatTime`, `formatDuration` — these currently take records and return strings (used internally by components for serialization). Audit during implementation: if any have external callers expecting record input, reshape to take Temporal; if all callers are internal, remove from public exports.

## Code change checklist

### `js/nova-temporal/nova-temporal.js`

- [ ] Rewrite `addDuration(dt, dur)`: `return dt.add(dur)`.
- [ ] Rewrite `subtractDuration(dt, dur)`: `return dt.subtract(dur)`.
- [ ] Rewrite `durationBetween(start, end)`: `return start.until(end, { largestUnit: "day" })`.
- [ ] Rewrite `formatDurationHuman(d)`: read fields off the `Temporal.Duration` directly (existing logic uses field access; works without modification once input is a `Temporal.Duration`).
- [ ] Rewrite `nowUTC()`: `return Temporal.Now.zonedDateTimeISO("UTC").toPlainDateTime()`.
- [ ] Add `_nowUTCRecords()` only if multiple internal callers need it (otherwise inline conversion at call sites).
- [ ] Reshape `ordinalToCalendar` and `calendarToOrdinal` to take/return `Temporal.PlainDate`. Keep record-based internal versions if components rely on them.
- [ ] Delete `compareDateTime` (no longer exported, no internal users — verify and remove). Inline `Temporal.PlainDateTime.compare` at the one call site in `nova-temporal-group.js`. Same for `compareDates` and `compareTimes` if not used internally elsewhere.
- [ ] Remove the now-unused `temporalToTimeRecord` and `temporalToDurationRecord` exports — these were the asymmetric internal bridges, and once helpers take Temporal directly there's no consumer for them.

### `js/nova-temporal/index.js`

Public export list, post-change:
- `addDuration`, `subtractDuration`, `durationBetween`
- `formatDurationHuman`, `formatDuration` (audit), `formatCalendarDate` (audit), `formatOrdinalDate` (audit), `formatTime` (audit)
- `nowUTC`
- `parseAnyDate`
- `daysInMonth`, `daysInYear`, `isLeapYear`, `isValidOrdinalDay`, `ordinalToCalendar`, `calendarToOrdinal`, `clampDay`

Removed:
- `compareDateTime`, `compareDates`, `compareTimes` (pure Temporal pass-throughs — consumers use `Temporal.PlainDateTime.compare` etc. directly)
- `temporalToTimeRecord`, `temporalToDurationRecord`
- `parseCalendarDate`, `parseTime`, `parseDuration`, `parseOrdinalDate`, `parseTimeFlexible`, `parseAnyDatetime`

### Component files (5)

Update each `_setToNow` / `#tick` to handle the new `Temporal.PlainDateTime` return from `nowUTC()`. Either inline a `dateToRecord` / `timeToRecord` conversion, or call `_nowUTCRecords()` if added.

Other component code is unaffected. `.value` and `.temporal` accessors are unchanged. Forms, attributes, paste, validation — all unchanged.

If `nova-temporal-group.js` uses `compareDateTime` / `compareDates`, replace with the equivalent `Temporal.*.compare` call.

### `js/nova-temporal/README.md`

- [ ] Rewrite the opening sentence to reinforce the engine + currency model:
  > "Custom elements for date, time, duration, and datetime input — built on the [Temporal API](https://tc39.es/proposal-temporal/docs/) for nanosecond-precision UTC operations. ISO strings are the boundary format (HTML attributes, form submission, serialization); Temporal objects are the programmatic currency for in-memory work and helper composition."
- [ ] Add an audience statement (5 sentences) near the top describing target use cases (aerospace, mission control, scientific instrumentation, financial back-office, broadcasting) and what it's not for (consumer booking flows, casual date pickers).
- [ ] Restructure the "Interface Contract" section:
  - Property table reorders: `temporalType`, `temporal`, `value`, `formatTemporal`. `temporal` is documented as the primary programmatic accessor, `value` as the ISO boundary accessor.
  - Add prose distinguishing the two roles: "Use `.value` when crossing the boundary (HTML, forms, wire). Use `.temporal` for in-memory work, helper composition, and any arithmetic."
- [ ] Audit examples: helper-call examples use `.temporal`; serialization / form / attribute examples use `.value`.
- [ ] Add a new "Helpers" section documenting each exported helper's Temporal signature with an example.

### `README.md` (repo root)

- [ ] Add a one-line pointer to `js/nova-temporal/README.md` so the component documentation is discoverable.

### Tests

- [ ] Convert `tests/unit/arithmetic.spec.js` to exercise the Temporal-native public surface. Existing record-based assertions are dropped or moved into `tests/unit/internal-records.spec.js` only for invariants that matter at the record level (clamping, partial state).
- [ ] Add `tests/integration/readme-examples.spec.js` exercising each fenced JavaScript code block in `js/nova-temporal/README.md`. This closes the consumer-coherence gap that allowed the silent-wrong-result bug to ship.
- [ ] Verify `demos/temporal/helper-friction.html` scenarios:
  - Scenarios 1 and 2 (Temporal object → helper): now succeed correctly using the new Temporal-native path.
  - Scenarios 4 and 5 (ISO string → helper): the demo's framing inverts — these should now demonstrate the boundary parse pattern (`Temporal.PlainDateTime.from(input.value)` then call helper). Update the demo prose accordingly so it documents the right model.
- [ ] No need for explicit "passing wrong type fails loudly" tests beyond a single sanity check per helper — the failure mode is built into Temporal's own methods.

## Commit structure

Preserve clean separation per the prior handoff note about disclosure problems:

1. **Helper rewrite** — `nova-temporal.js` rewritten helpers (`addDuration`, `subtractDuration`, `durationBetween`, `formatDurationHuman`, `nowUTC`), `ordinalToCalendar` / `calendarToOrdinal` reshape, internal record primitives reorganized as needed. Component `_setToNow` / `#tick` updates so the existing test suite still passes after this commit.
2. **Public export cleanup** — `index.js` removes record-shaped re-exports, comparison helpers, and asymmetric bridges. Inline the comparison calls at any internal use sites in this commit (likely `nova-temporal-group.js`).
3. **Unit tests rewritten** — `tests/unit/arithmetic.spec.js` against Temporal surface; new `tests/unit/internal-records.spec.js` if needed for the leftover record-level invariants.
4. **README rewrite** — component README rewrite (opening, audience, Interface Contract restructure, examples audit, new Helpers section). Root README pointer added.
5. **Consumer-coherence integration tests** — `tests/integration/readme-examples.spec.js`.
6. **Helper-friction demo update** — invert framing so the demo documents the correct boundary-parse model.

Each commit independently leaves CI green.

## Acceptance criteria

- [ ] `addDuration`, `subtractDuration`, `durationBetween` accept Temporal objects and return Temporal objects.
- [ ] `formatDurationHuman` accepts a `Temporal.Duration` and returns the same human-readable output it does today.
- [ ] `nowUTC()` returns a `Temporal.PlainDateTime` in UTC with nanosecond precision.
- [ ] Passing an ISO string, a record, or any non-Temporal value into any rewritten helper throws (via Temporal's own method dispatch — no library-level runtime guard required).
- [ ] `js/nova-temporal/index.js` does not export any record-based function and does not export the comparison pass-throughs.
- [ ] The internal record-based primitives still exist and are still used by components.
- [ ] README positions `.temporal` as the primary programmatic accessor, `.value` as the boundary accessor.
- [ ] README has an audience statement at the top.
- [ ] README has a Helpers section documenting each exported helper with a Temporal-native example.
- [ ] Existing Playwright suite passes.
- [ ] New unit tests exercise the Temporal-native public surface.
- [ ] New integration tests exercise every README JavaScript code example.
- [ ] `demos/temporal/helper-friction.html` is updated to demonstrate the correct model and its scenarios pass.

## Out of scope

Inherited from prior designs — repeated to prevent scope creep:

- ZonedDateTime support / `<nova-zoned-datetime>` (v2)
- Calendar popover / `<nova-date-picker>` (v2)
- Locale-aware output via `Intl.DurationFormat` (v2)
- Live-updating binding attributes (v2)
- SSR / declarative shadow DOM (v2)
- Cross-field declarative validation (v2)
- Semantic slot aliases (deferred)
- Strict-ordering opt-in on groups (deferred)
- CSS drift prevention rebuild (separate spec)
- Hand-maintained `.d.ts` files (separate pass — would meaningfully strengthen the type-safety story this design depends on, but not coupled to the rewrite)
- Generalizing the readme-examples integration test pattern beyond `nova-temporal` (worth doing later)
