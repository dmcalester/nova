# nova-temporal Contract Design

**Status:** Approved
**Date:** 2026-04-28
**Branch:** `feat/temporal-native-helpers`
**Related:** `temporal-review.md`, `docs/superpowers/plans/2026-04-28-temporal-correctness-and-cleanup.md`

---

## Background

`temporal-review.md` identified a type-correctness gap in the `nova-temporal` component library. Components serialize values as ISO 8601 strings with the `Z` suffix (e.g. `2026-02-09T14:30:00Z`) but expose them programmatically as `Temporal.PlainDateTime`. `Temporal.PlainDateTime` is wall-clock time without a timezone — neither an instant nor explicitly UTC. The codebase's own parsing strips `Z` cosmetically before handing strings to Temporal, which is a tell that the chosen type does not naturally represent the chosen serialization format.

The review proposed switching the programmatic type to `Temporal.ZonedDateTime` fixed to UTC. This spec resolves the type question for the MVP release while keeping the door open for a future ZonedDateTime migration. It also closes a related question about how the components handle parse failures and wrong-type assignments.

---

## Use-case context

The design is informed by the following framing:

- The components are display-and-edit widgets, not the system of record for absolute time math.
- The backend (Python services, telemetry pipelines) is the validator and source of truth. Submitted values are always re-validated downstream.
- 90%+ of use cases are UTC. Non-UTC display has not been a real-world request in the user's experience.
- The library's primary goal is to avoid the footguns inherent in JavaScript's legacy `Date` type. The Temporal API itself is the substantive value-add; the choice of *which* Temporal type is a refinement.

Given display-and-edit + backend-validates, the cost of a `.temporal` type that doesn't exactly match its serialized format is low — programmer mistakes get caught downstream. This permits a lighter-touch design than the review's full ZonedDateTime refactor would require.

---

## Scope

**In scope for this design:**

- The `.value` / `.temporal` interface contract for all input components
- Input parsing behavior across all assignment paths (`value`, `temporal`, HTML attribute)
- Failure-mode behavior (throws, clears)
- Documentation requirements (README, JSDoc, runtime guard)
- Forward-compatibility posture for future timezone support
- Testing requirements that flow from the above

**Deferred (other specs/plans):**

- Records-pipeline refactor (Section 4 of the review) — separate plan
- Hoist of `_compareValues` to the base class — separate plan
- Public/internal export curation — separate plan
- Type flip to `Temporal.ZonedDateTime` — revisit at the records-pipeline refactor

The MVP release ships with the design in this document. Items in the deferred list may revise type choices at the moment they're undertaken; this spec is explicit that they are not blocked by it.

---

## Decisions

### 1. `.temporal` returns `PlainDateTime` (UTC by convention)

For each input component, `.temporal` returns the appropriate Temporal type:

| Component | `.temporal` type |
|-----------|------------------|
| `<nova-datetime>` | `Temporal.PlainDateTime` (UTC wall-clock by convention) |
| `<nova-date>` | `Temporal.PlainDate` |
| `<nova-ordinal-date>` | `Temporal.PlainDate` — or `null` in day-only mode |
| `<nova-time>` | `Temporal.PlainTime` |
| `<nova-duration>` | `Temporal.Duration` |

"UTC by convention" means the wall-clock fields (year, month, day, hour, etc.) represent UTC. The library enforces the convention via its input and output behavior, not via the type system. Consumers reading `.temporal.year` get the UTC year. Consumers calling `.toZonedDateTime('America/Denver')` on `.temporal` get an incorrect instant — this is a documented footgun consumers must avoid.

**Rationale.** A full migration to `Temporal.ZonedDateTime` fixed to UTC was the review's recommendation and is the type-correct option. Two reasons it's not chosen for MVP:

1. The use case (display + edit, backend validates) does not exercise the cases where `PlainDateTime`'s ambiguity actually causes wrong answers. The ZonedDateTime refactor's correctness benefits are largely unrealized.
2. The records-pipeline refactor (deferred) will rewrite all the same files. Doing the type flip now means doing the work twice; doing it during the records-pipeline refactor folds the two changes together. The marginal cost of "and also it's now ZonedDateTime" is small once the pipeline is being rewritten.

If timezone support becomes a real requirement before the records-pipeline refactor, the type flip moves up in priority. The wire format (`Z` ISO strings) is forward-compatible with both `PlainDateTime` and `ZonedDateTime`.

### 2. Input contract: format-permissive, validity-strict

`.value =` assignment accepts any well-formed ISO 8601 form and normalizes to UTC:

| Input | Stored as |
|-------|-----------|
| `2026-02-09T14:30:00Z` | `2026-02-09T14:30:00Z` |
| `2026-02-09T14:30:00-05:00` | `2026-02-09T19:30:00Z` (offset converted) |
| `2026-02-09T14:30:00+00:00[UTC]` | `2026-02-09T14:30:00Z` (annotation stripped) |
| `2026-02-09T14:30:00` (unzoned) | `2026-02-09T14:30:00Z` (UTC by convention) |
| `2026-040T14:30:00Z` (ordinal datetime) | `2026-02-09T14:30:00Z` for `<nova-datetime>`; ordinal form preserved for `<nova-ordinal-date>` |
| `""` or `null` | empty state |
| Anything else | throws |

**Implementation approach for datetime types.** Try `Temporal.Instant.from(str)` first — Temporal's instant parser is itself format-permissive and accepts `Z`, `±HH:MM`, and `[zone]` forms natively. On success, convert to UTC via `instant.toZonedDateTimeISO("UTC").toPlainDateTime()`. On a `Temporal.Instant.from` parse failure, fall back to `Temporal.PlainDateTime.from(str)` for the unzoned case, and to the existing ordinal-date helper (`ordinalDateToPlainDate`, introduced in the cleanup plan) for the ordinal case.

**Implementation for non-datetime types.** `<nova-date>`, `<nova-time>`, `<nova-ordinal-date>`, and `<nova-duration>` parse directly via the relevant `Temporal.X.from` (with the existing trailing-`Z` strip retained for `<nova-time>`, since time-only ISO strings can carry `Z`).

**Rationale (the format axis).** Two distinct meanings of "permissive" come up here:

- **Format permissiveness:** accepting different valid ISO 8601 representations (`Z`, `±HH:MM`, `[zone]`, unzoned, ordinal). Temporal's own `Temporal.Instant.from` is permissive in this sense.
- **Validity permissiveness:** accepting malformed strings and producing something anyway. Temporal explicitly rejects this; it's one of the JS `Date` footguns Temporal was designed to fix.

This design is permissive about format and strict about validity. A consumer pulling data from a service that emits `-05:00` offsets pipes `el.value = serviceData.timestamp` and the library does the right thing — they don't have to know or care that the service uses offset notation. A consumer passing `"not a date"` gets a Temporal exception at the call site.

This also fixes a current bug: existing `parseTime` and `parseAnyDatetime` strip a trailing `Z` cosmetically without doing offset conversion, so `2026-02-09T14:30:00-05:00` would currently display as 14:30 UTC instead of the correct 19:30 UTC. The Instant-first parse path normalizes correctly.

### 3. Failure modes (throw)

| Path | Behavior on bad input |
|------|----------------------|
| `el.value = "garbage"` | throw (`Temporal.X.from` exception propagates) |
| `el.value = ""` or `null` | clear, no throw |
| `el.temporal = wrongType` | throw `TypeError` naming the expected type |
| `el.temporal = null` | clear, no throw |
| `el.setAttribute('value', 'garbage')` | throw (synchronous via `attributeChangedCallback` per the custom-elements spec) |
| `<el value="garbage">` in markup | throw caught and logged by the browser's error handler; component starts in empty state |
| Operator typing in segments | not reachable — segment-level validators (range, wrap, clamp) constrain what can be entered; the assembled value is valid by construction |

The `badInput` validity flag does not appear in this design. The existing validity flags (`valueMissing`, `rangeUnderflow`, `rangeOverflow`) continue to handle the cases they already handle.

**Rationale.** The Temporal API itself is strict about validity — `Temporal.PlainDate.from('not a date')` throws, `Temporal.Duration.from('garbage')` throws. This is a deliberate design choice contrasting with `new Date('garbage')` returning `NaN`. The library must respect that philosophy: at no point should the library accept obviously invalid input and silently produce something. Format normalization is fine; validity tolerance is not.

The split between programmatic assignment (throws) and HTML markup (browser logs) is not a deliberate policy difference — it's just where the throw lands. Both paths fail loudly. Both surface the problem to the developer.

### 4. Output strictness (three layers)

To prevent consumers from misusing `.temporal` in ways the type system can't catch, three layers of guard rail:

**A. README documentation.** The Interface Contract section adds a paragraph stating:

> `.temporal` is `Temporal.PlainDateTime` interpreted as UTC wall-clock time. The library may replace this with `Temporal.ZonedDateTime` if non-UTC zone support is added; consumers should treat `.value` as the stable boundary format. Do not call `.toZonedDateTime(nonUTC)` on `.temporal` — that interprets the wall-clock fields *as if* they were already in the target zone, producing a wrong instant. If you need an instant in a specific zone, parse from `.value` instead: `Temporal.Instant.from(el.value).toZonedDateTimeISO('zone')`.

**B. JSDoc on the `.temporal` getter.** Same warning, in code, where IDEs surface it.

**C. Setter type-check.** `set temporal(t)` validates that `t` is the expected Temporal type for this component (or `null` to clear). On wrong type, throw `TypeError` with a message naming the expected type:

```javascript
set temporal(t) {
   if (t == null) { /* clear */ return; }
   if (!(t instanceof Temporal.PlainDateTime)) {
      throw new TypeError(
         `nova-datetime.temporal: expected Temporal.PlainDateTime or null, got ${
            t?.constructor?.name ?? typeof t
         }`,
      );
   }
   /* set from t */
}
```

All three layers are implemented. They serve different audiences (docs read by humans skimming the README, JSDoc surfaced at the IDE during autocomplete, runtime type-check caught when the wrong assignment actually executes) and don't duplicate each other.

### 5. Forward-compat hedge for future timezone support

To keep the option of timezone support open without paying for it now:

- The README framing uses *"current implementation is UTC"* rather than *"library is UTC-only"* — sets expectation that this may change.
- The wire format already carries `Z` as semantic (not cosmetic) zone info, so timezone-aware parsing is a future additive change, not a format break.
- No `timezone` attribute is introduced now. YAGNI. When timezone support is built, it's purely additive.
- The records-pipeline refactor (deferred) is the natural moment to revisit the type choice. By then, MVP will have shipped, real consumer patterns will be observable, and the refactor itself touches all the same files.

### 6. Testing requirements

The implementation must add tests for:

- Each row of the input-contract table — parse + normalize for `Z`, `±HH:MM`, `[UTC]`, unzoned, ordinal-form datetime
- Setter throws for garbage strings on every component's `.value`
- Setter throws `TypeError` for wrong-type assignments on every component's `.temporal` (e.g. assigning `PlainDate` to `<nova-datetime>.temporal`)
- Empty-string and `null` clear behavior on both `.value` and `.temporal`
- HTML attribute parse path produces a console error and empty component when given garbage markup
- Existing `tests/integration/readme-examples.spec.js` examples continue to pass — the public examples must remain valid

Existing tests that depend on silent-fail behavior in `parseAndSet` need to be updated to expect throws. (The cleanup plan task that tightens `recordToPlainDate` will surface some of these; this spec's implementation will surface the rest.)

---

## Open questions

None at this time.

---

## Implementation notes

This spec produces an implementation plan separate from the cleanup plan already written (`2026-04-28-temporal-correctness-and-cleanup.md`). The cleanup plan must land first, because:

- Task 1 of the cleanup plan fixes `parseDuration`'s lossy behavior — the contract design assumes that fix is in place.
- Task 3 of the cleanup plan introduces the conditional `temporalType` getter for `<nova-ordinal-date>` — this design refers to it.
- Task 9 introduces the `ordinalDateToPlainDate` helper — this design's input parsing relies on it.

Once cleanup is merged, a new plan implements:

1. Setter type-check on `.temporal` (output strictness layer C)
2. JSDoc on the `.temporal` getter (output strictness layer B)
3. README documentation update (output strictness layer A + forward-compat framing)
4. `Temporal.Instant.from`-first parse path in the input handlers
5. Throw-on-bad-input migration (from silent-retain to throw)
6. Empty/null explicit-clear handling
7. Test additions per Section 6
