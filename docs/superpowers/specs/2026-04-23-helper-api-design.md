# Helper API Design — ISO Strings as Primary Public Interface

**Status:** Approved design, ready for implementation in a fresh brainstorm → plan → execute cycle.
**Supersedes:** The "open design questions" section of `docs/superpowers/specs/2026-04-23-helper-dialect-triage.md`. The triage captures the problem; this document captures the resolution.
**Related artifacts:**
- `docs/superpowers/specs/2026-04-23-helper-dialect-triage.md` — problem analysis, three currencies in play, silent-wrong-result mechanism, asymmetric internal bridges.
- `demos/temporal/helper-friction.html` — live reproduction of five failure modes a developer hits following the current README.

## Problem recap

Three representation shapes exist in the library today:

| Shape | Where it lives | Example |
|---|---|---|
| ISO strings | `value=""` attributes, `.value` getter/setter, form submission, serialization | `"2026-04-09T14:30:00Z"` |
| Temporal objects | `.temporal` getter/setter, advertised in the README as "canonical currency" | `Temporal.PlainDateTime` |
| Records | Internal state for segmented input editing, clamping, partial-value representation — leaked into public helper API | `{year: 2026, month: 4, day: 9}` / `{hour: 14, minute: 30, second: 0}` |

The exported helpers in `js/nova-temporal/nova-temporal.js` accept records (mostly) or ISO strings (inconsistently). Developers following the README reach for `.temporal` and pass it to helpers, which produces silently-wrong results because Temporal objects structurally quack-match the record shape and get interpreted as partial field sources — see the triage doc for the detailed mechanism.

## Resolved direction

**ISO strings are the primary public interface. Records become internal-only. Temporal remains available on components as an opt-in advanced accessor.**

Concretely:

1. **The public helper API speaks ISO strings.** All exported helpers take ISO strings as arguments and return ISO strings (or numbers, for comparison helpers). No record arguments in the public surface.
2. **Records stay internal.** The record-based functions (`recordToPlainDateTime`, `dateToRecord`, `timeToRecord`, etc.) continue to exist in `js/nova-temporal/nova-temporal.js` because the components themselves use records for segmented input state, clamping, and partial-value handling. They stop being re-exported from `js/nova-temporal/index.js`.
3. **Components still expose both `.value` (ISO string) and `.temporal` (Temporal object).** No component API changes. Just a positioning shift in the documentation.
4. **The README repositions Temporal from "canonical currency" to "advanced opt-in."** `.value` becomes the documented default path. `.temporal` is a documented-but-secondary accessor for consumers who want to work directly with the Temporal API in their own code.

## Rationale

### Audience match

The library's target audience is ops-grade interfaces — aerospace, defense, broadcasting, scientific instrumentation, financial back-office, logistics. These consumers are almost always pulling from legacy APIs (XML SOAP, flat-file feeds, proprietary binary formats) with middleware converting to ISO strings at the boundary. Their codebases are unlikely to adopt the Temporal API as a first-class citizen; ISO 8601 strings are the web's lingua franca and the format their middleware already produces.

Forcing `.temporal` as the default path asks these consumers to adopt an additional modern JS API they didn't plan for. Defaulting to `.value` meets them where they are.

### Temporal remains the engine, not the currency

The library's correctness (nanosecond precision, UTC handling, calendar arithmetic) depends on using Temporal internally — that's what makes it accurate. But internal correctness does not require exposing Temporal at the public surface. ISO strings are a lossless exchange format; they carry nanoseconds (`"2026-04-09T14:30:00.123456789Z"`). Nothing is lost at the boundary.

This positioning — "powered by Temporal internally; public API is ISO" — is standard for mature libraries that use modern primitives without forcing them on consumers. It also preserves the Temporal-first pitch for consumers who do want to opt in via `.temporal`.

### Public API coherence

Today: README says use `.temporal`, helpers accept records, components expose both. Three shapes, one contradicted README.

Post-fix: README says use `.value`, helpers accept ISO strings, components expose ISO primarily. One shape as the documented default. `.temporal` remains for advanced consumers, positioned honestly as an alternative path.

### Arity collapse as a side benefit

Current helper signatures split each logical datetime into a date record and a time record — four arguments for "compare two datetimes." This split was the second condition (alongside JavaScript's structural-typing behavior) that enabled the silent-wrong-result bug. Collapsing to one argument per logical datetime — one ISO string per datetime — closes that vector independently of the type change.

- Before: `durationBetween(startDate, startTime, endDate, endTime)` — 4 arguments
- After: `durationBetween(start, end)` — 2 arguments, each a complete ISO datetime string

## Specific changes

### Code: `js/nova-temporal/nova-temporal.js`

Four helpers gain ISO-string signatures via a thin parse-in / compute / serialize-out wrapper around the existing Temporal-native computation cores:

**`durationBetween(startISO, endISO): string`**
- Parse both arguments as `Temporal.PlainDateTime`
- Compute `start.until(end)` — existing logic
- Serialize the resulting `Temporal.Duration` to ISO string format
- Return the ISO duration string (e.g., `"PT1H30M"`)

**`addDuration(datetimeISO, durationISO): string`**
- Parse datetime and duration from ISO
- Compute `dt.add(dur)` — existing logic
- Serialize result to ISO datetime string
- Return the ISO datetime string

**`subtractDuration(datetimeISO, durationISO): string`**
- Symmetric to `addDuration`. Use `dt.subtract(dur)`.

**`compareDateTime(aISO, bISO): number`**
- Parse both as `Temporal.PlainDateTime`
- Return `Temporal.PlainDateTime.compare(a, b)` — existing logic returns -1/0/1
- No serialization step

Two helpers need no change:

- **`compareDates(a, b): number`** — already takes ISO date strings. Working correctly.
- **`compareTimes(a, b): number`** — already takes ISO time strings. Working correctly.

One helper works by accident and should be tightened:

- **`formatDurationHuman(d): string`** — currently takes a record-shaped argument; accidentally accepts `Temporal.Duration` because field names overlap. Change signature to take an ISO duration string, parse internally, preserving the existing human-readable output. Alternatively: accept both (polymorphic) with a type check at entry. Decision to be made in the new thread's brainstorming step.

**`nowUTC()` return shape**

Currently returns `{date, time}` records. For consistency with the new public API, should return an ISO string. Existing internal callers that depend on the record shape should be updated to call the internal record-based primitive directly (not through `nowUTC`).

### Code: `js/nova-temporal/index.js`

Remove from export list:
- `addDuration`, `subtractDuration`, `durationBetween`, `compareDateTime` — will be re-added under the same names with new signatures
- `temporalToTimeRecord`, `temporalToDurationRecord` — internal bridges no longer needed in public API

Export remains or is added:
- `addDuration`, `subtractDuration`, `durationBetween`, `compareDateTime` — new ISO-string versions
- `compareDates`, `compareTimes` — unchanged
- `formatDurationHuman` — signature decided during brainstorming
- `nowUTC` — new ISO-string return shape
- Parse helpers (`parseCalendarDate`, `parseTime`, `parseDuration`, etc.) — decide case by case; most parse strings into records, which may or may not belong in the public API once records are removed. Likely keep parsers that produce Temporal objects, remove those that produce records.

### Documentation: `js/nova-temporal/README.md`

1. **Opening description** — rephrase to separate engine from interface. Example:
   > "Components for ISO 8601 date, time, and duration input — powered by the Temporal API internally for nanosecond-precision UTC arithmetic, with ISO strings as the primary public interface."

2. **Add an audience statement** — five sentences near the top describing who the library is for (ops-grade interfaces, mission control, aerospace, scientific instrumentation, back-office systems) and who it is not for (consumer booking flows, casual date pickers). The DX review flagged this gap independently; this is the right moment to close it.

3. **Restructure the "Interface Contract" section:**
   - Primary subsection: `.value` as the documented accessor. Examples use `.value`.
   - Secondary subsection: "Advanced: Temporal-native access via `.temporal`." Explains when to use it (custom Temporal arithmetic), how to use it, and that it's optional.
   - Property table reorders `.value` first, `.temporal` second.

4. **Examples audit** — change default example code across the README to use `.value`. Examples that specifically demonstrate Temporal-native workflows keep `.temporal`.

5. **Helper function documentation** — add a "Helpers" section documenting each exported helper's new ISO-string signature with an example. The current README documents helpers minimally; this is where the new signatures get their canonical documentation.

### Documentation: `README.md` (repo root)

Optional but recommended: add a one-line pointer to `js/nova-temporal/README.md`. The root README is a 31-line manifesto with no path to the component documentation. Even a single link closes a discoverability gap.

## Out of scope

Explicitly excluded from this design:

- **Adding ZonedDateTime support** (`<nova-zoned-datetime>`). Timezone awareness is on the v2 wishlist; not coupled to this fix.
- **Calendar popover companion** (`<nova-date-picker>`). v2 wishlist.
- **Locale-aware output formatting** (via `Intl.DurationFormat`). v2 wishlist.
- **Live-updating binding** (`live`, `update-every` attributes). v2 wishlist.
- **SSR / declarative shadow DOM story.** v2 wishlist.
- **Cross-field declarative validation.** v2 wishlist.
- **Semantic slot aliases** (`slot="start"` / `slot="end"`). Considered in prior design pass, deferred independently.
- **Strict-ordering opt-in** (`enforce-order` attribute on groups). Deferred from §5 of the v1-preview DX fixes.
- **CSS drift prevention rebuild.** Covered by `docs/superpowers/specs/2026-04-23-css-drift-prevention-deferred.md`.
- **Hand-maintained `.d.ts` files.** The DX review suggested these; they'd independently have prevented the Temporal-object footgun at compile time for TypeScript consumers. Worth adding in a separate pass; not coupled to this design.
- **README examples as tests.** The "tests miss consumer-coherence bugs" observation from this conversation pointed at this gap. Also worth a separate pass.

Keep the new thread's scope tight. The goal is one cohesive change — helpers speak strings, records leave public API, README repositions — landed cleanly. Every item above is a legitimate v1.x or v2 candidate; none belong in this pass.

## Test implications

### Unit tests

The existing unit tests in `tests/unit/arithmetic.spec.js` (and related files) exercise the record-based helpers with record inputs. Because the internal record functions are not being deleted — only removed from the public export — those tests can continue to exist and continue to pass if they import the internal functions directly. Alternatively, and more cleanly: update them to exercise the new ISO-string public surface, deleting or minimizing the record-level tests.

Recommendation: convert the existing tests to exercise the ISO-string API (they're the public surface now) and add a thin set of internal-record tests only for the specific invariants that matter at the record level (clamping, partial-state handling).

### Integration tests

Integration tests use component-level APIs (`.value`, attributes, events). They should not be affected by helper signature changes unless they call helpers directly. Check `tests/integration/` for any direct helper calls and update signatures.

### New consumer-coherence test file (recommended)

Add `tests/integration/readme-examples.spec.js` that exercises each code example in the README, verifying it produces correct output. This is the DX-review-suggested pattern that would have caught the current bug's root cause. Small addition; large payoff for preventing this class of drift in future.

## Acceptance criteria

- [ ] `durationBetween`, `addDuration`, `subtractDuration`, `compareDateTime` accept ISO strings and return ISO strings (or numbers for comparison)
- [ ] The four renamed helpers produce correct output for all documented example cases
- [ ] Passing a `Temporal.PlainDateTime` into any of the rewritten helpers produces a loud error, not a silent wrong result
- [ ] `js/nova-temporal/index.js` does not export any record-based function
- [ ] The internal record-based primitives still exist and are still used by components
- [ ] README positions `.value` as the default, `.temporal` as an advanced opt-in
- [ ] README has an audience statement at the top
- [ ] Existing Playwright suite passes
- [ ] New ISO-string helper signatures have unit test coverage
- [ ] `demos/temporal/helper-friction.html` scenarios 1 and 2 now produce loud errors; scenarios 4 and 5 work correctly using the new ISO path

## Handoff notes for the new thread

- Start with the brainstorming skill to confirm this design still holds. Expected confirmation but there may be wrinkles this doc didn't anticipate.
- The triage doc (`docs/superpowers/specs/2026-04-23-helper-dialect-triage.md`) and the helper-friction demo are the best context sources for understanding the before state.
- The v1-preview DX fixes design (`docs/superpowers/specs/2026-04-23-nova-temporal-dx-fixes-design.md`) is a good template for the implementation plan's shape.
- The plan should be broken into parts (helpers, exports, documentation) that can each ship as their own commit. Prior DX work demonstrated that bundling unrelated changes into one commit creates disclosure problems — structure the plan to avoid that pattern.
- Test-driven development throughout: new signatures get failing tests first, then implementation, then passing tests.
- Expect the documentation portion to be at least half the work. Prose changes have no automated verification and benefit from the same care as code.
