# Instant + ZonedDateTime Conversion — Design

**Date:** 2026-05-28
**Scope:** `js/nova-temporal/` — convert `<nova-datetime>`, `<nova-clock>`, and `<nova-elapsed>` from `Temporal.PlainDateTime` (canonical) to `Temporal.Instant` (canonical) with `Temporal.ZonedDateTime` used transiently for display. Remove the unzoned-string tolerance and its associated custom error path. Update README, JSDoc, and tests.

## Motivation

`Temporal.PlainDateTime` carries no zone — it is a wall-clock value with no notion of *when* it actually happened. The library has been using it as "UTC by convention," and the README still warns about the footgun of calling `.toZonedDateTime(nonUTC)` on the result. That footgun exists *because* the canonical type is wrong: an instant in time should be `Temporal.Instant`, which Temporal's own design treats as the universal-timeline primitive. With Instant as canonical, the same operation (`instant.toZonedDateTimeISO(zone)`) is correct by construction — no warning needed.

Zone handling is fixed-offset only (military single letters, numeric offsets like `-05:00`). IANA names are rejected at attribute-parse time. DST is excluded structurally, not avoided procedurally — the parser will not accept any zone identifier whose offset can change.

## Architecture

**Canonical type per affected component:**

| Component | Old canonical | New canonical |
|-----------|---------------|---------------|
| `<nova-datetime>` | `Temporal.PlainDateTime` | `Temporal.Instant` |
| `<nova-clock>` | (implicit `PlainDateTime`) | `Temporal.Instant` |
| `<nova-elapsed>` | `Temporal.PlainDateTime` for epoch | `Temporal.Instant` for epoch |

**Unchanged components:** `<nova-date>` (`PlainDate`), `<nova-ordinal-date>` (`PlainDate`), `<nova-time>` (`PlainTime`), `<nova-duration>` (`Duration`). These have no instant semantics and stay on their natural Plain* types.

**Display layer.** Components construct `Temporal.ZonedDateTime` on demand:
```
const zdt = instant.toZonedDateTimeISO(zoneId);
// read zdt.year, zdt.hour, etc. for segment rendering
```
The ZonedDateTime is never stored — it's a transient view derived per render.

**Zone identifier rules.** The `zone` attribute accepts:
- Military single letter: `Z`, `A`–`Y` excluding `J` (24 codes via `MILITARY_ZONES` table)
- Numeric offset: `+HH:MM` or `-HH:MM` (and `Z` is equivalent to `+00:00`)

A new `parseZone(str)` helper returns a Temporal-valid zone identifier string (`"UTC"`, `"+05:00"`, `"-09:00"`) or `null`. IANA names (`"America/Denver"`, `"Europe/London"`) fail parsing.

**Value-format attribute.** `<nova-datetime>` gains `value-format`:
- `z` (default) — `.value` emits `instant.toString()` → `2026-02-09T14:30:00Z`
- `offset` — `.value` emits the instant in the configured zone's offset → `2026-02-09T09:30:00-05:00` (bare offset, no `[zone]` bracket)

Both formats describe the same instant; the choice is operator preference for what crosses the wire.

## Per-component changes

### `<nova-datetime>`

- New attributes: `zone` (default `Z`), `value-format` (default `z`).
- `static get temporalType()` returns `"Instant"`.
- `_toTemporal()` returns `Temporal.Instant | null` built from segments via `Temporal.ZonedDateTime.from({ ...wallClock, timeZone: zoneId }).toInstant()`.
- `_formatTemporal(instant)` emits per `value-format`.
- `parseAndSet(str)` routes through `Temporal.Instant.from` (or the ordinal-date detour for `YYYY-DDDT…` forms). Unzoned input throws `RangeError`.
- Segment rendering derives wall-clock fields from `instant.toZonedDateTimeISO(zoneId)`.
- Editing a segment rebuilds the wall-clock record in the configured zone, converts to instant, becomes the new canonical value. Because zones are fixed-offset only, no disambiguation logic is needed (no DST gaps or overlaps to resolve).
- Changing the `zone` attribute re-renders segments without changing the underlying instant.
- New `invalid-zone` error code (mirrors `<nova-clock>` behavior) fired once per distinct invalid zone value.
- `_compareValues(a, b)` simplifies to `Temporal.Instant.compare(Instant.from(a), Instant.from(b))`.

### `<nova-clock>`

- `zone` attribute parser extends to accept numeric offsets in addition to military letters.
- Internal source becomes `Temporal.Now.instant().toZonedDateTimeISO(zoneId)` (previously `Temporal.Now.zonedDateTimeISO(offsetToTimeZone(offset)).toPlainDateTime()`).
- The local `offsetToTimeZone(hours)` helper is superseded by `parseZone`.

### `<nova-elapsed>`

- `epoch` attribute parses via `Temporal.Instant.from` directly (no `parseAnyDatetime` wrapper).
- Unzoned epoch values are rejected — fire existing `invalid-epoch` code, render placeholder.
- `elapsed = Temporal.Now.instant().since(epoch)` produces the running `Temporal.Duration`. Threshold comparison and freeze/continue/warn behavior unchanged.
- The current `parsed.date.toPlainDateTime(Temporal.PlainTime.from(parsed.time))` block is replaced with the direct Instant parse.

### `<nova-temporal-group>`

- Type-compatibility table: `<nova-datetime>` moves from a `PlainDateTime` family to an `Instant` family.
- The `PlainDateTime: "datetime"` entry in the `TEMPORAL_TYPE_TO_FAMILY` map becomes `Instant: "datetime"`.
- Compute-mode gains a guard: if `t0.temporalType === "Instant"` and any `d[n]` duration has `years`, `months`, or `days`, fire `compute-error` and surface `customError`. No ZonedDateTime ever appears in the compute path.
- Range mode for two Instant t0/t1: `b.since(a)` directly returns a `Duration`. No conversion needed.
- JSDoc unions throughout: `Temporal.Instant` replaces `Temporal.PlainDateTime` in datetime-slot type annotations.

### `NovaTemporalInputBase`

- `TemporalTypeName` typedef adds `"Instant"`, removes `"PlainDateTime"` (no remaining users after this work).
- `.temporal` getter JSDoc: drop the "UTC wall-clock by convention" + footgun paragraph. Replace with a one-line type statement.
- The setter's `Temporal[expected]` lookup works unchanged because `Temporal.Instant` is a real constructor.

## Helper layer (`nova-temporal.js`)

**Removed:**
- `nowUTC()` — callers shift to `Temporal.Now.instant()`. The README's "we don't wrap Temporal" stance applies.
- `DURATION_COMPARE_ANCHOR` — verify no remaining users; remove if orphaned.

**Rewritten:**
- `parseAnyDatetime(str)` — return shape changes to `Temporal.Instant | null`. Primary path: `Temporal.Instant.from(str)`. Fallback only for ordinal-date forms (`YYYY-DDDT…`) which Temporal's native parser doesn't understand: detect the `YYYY-DDD` prefix, convert it to calendar form via `parseAnyDate(prefix).toString()`, splice that back into the original string (leaving the time/offset suffix intact), then pass the result to `Temporal.Instant.from`. Unzoned input returns `null`.
- `parseConstraintByType(str, "Instant")` — replaces the `"PlainDateTime"` case. Returns `Temporal.Instant`.

**Added:**
- `parseZone(str)` — accepts a military letter, `Z`, or numeric offset. Returns a Temporal-valid zone identifier or `null`.
- `instantToZonedRecord(instant, zoneId)` — convenience returning `{ date: PlainDate, time: TimeRecord }` for segment rendering. Tiny wrapper around `instant.toZonedDateTimeISO(zoneId)` + `temporalToTimeRecord`.

**Unchanged:** All Plain*/Duration parsing/formatting helpers, `MILITARY_ZONES`, `militaryZoneOffset`, `militaryZoneLetter`, `temporalToTimeRecord`, `temporalToDurationRecord`, `ordinalDateToPlainDate`, `daysInMonth`, `daysInYear`, `clampDay`, `normalizeTimeSmallestUnit`, `exceedsTimeSmallestUnit`, `parseTimeFlexible`.

## Error handling

**Removed:**
- `datetime-parse-error` code (from `nova-temporal-errors.js` table and `parseAnyDatetime`'s try/catch reporter).
- Unzoned-as-UTC fallback in `parseAnyDatetime`.
- The PlainDateTime footgun paragraph in `nova-temporal-input-base.js` JSDoc.

**Kept unchanged:** `paste-parse-error`, `paste-range`, `value-parse-error`, `constraint-parse-error`, `compute-error`, `type-incompatibility`, `output-slot-shape`, plus the dev/prod environment split.

**Added:**
- `invalid-zone` on `<nova-datetime>` (mirrors `<nova-clock>`'s existing behavior).
- New trigger condition for existing `compute-error`: calendar units on Instant t0.

**Throw behavior preserved:** `el.value = "<unparseable>"` still throws synchronously. `el.temporal = wrongType` still throws `TypeError`. The change is that unzoned datetime strings join the throw-set.

## Testing

**Unit (`tests/unit/nova-temporal/`):**
- `parsing.spec.js` — datetime parsing rewritten: unzoned returns `null`; cover `Z`, numeric offset, bracketed offset, ordinal-with-offset, ordinal-with-Z. Drop `datetime-parse-error` event assertions.
- `formatting.spec.js` — `instantToZonedRecord` cases; `nowUTC` references migrated to `Temporal.Now.instant()`.
- `conversion.spec.js` — Instant↔zoned-record replaces PlainDateTime↔record for datetime cases. Plain* cases unchanged.
- `validation.spec.js` — `parseConstraintByType("Instant", …)` replaces PlainDateTime cases.
- New `zone-parsing.spec.js` — `parseZone` for letter, numeric offset, invalid, J-excluded.

**Integration (`tests/integration/`):**
- `nova-datetime.spec.js` — `.value` round-trips per `value-format`; zone toggling preserves canonical instant; `.temporal` round-trip with `Temporal.Instant`; `invalid-zone` reported once then recovers; unzoned `.value` throws; min/max compares same-instant equal across `Z` and offset forms.
- `nova-clock.spec.js` — add numeric-offset zone cases.
- `nova-elapsed.spec.js` — epoch with `Z`, offset, ordinal-with-offset; unzoned epoch reports `invalid-epoch` and renders placeholder.
- `nova-temporal-group.spec.js` — compute-mode with calendar-bearing duration on Instant t0 fires `compute-error`; range-mode between two `<nova-datetime>` instants is correct regardless of each component's display zone.
- `contract.spec.js`, `form-association.spec.js`, `parsing-input-contract.spec.js`, `readme-examples.spec.js` — sweep + update PlainDateTime references.

**Edge cases (`tests/edge-cases/`):**
- New `dst-zones-rejected.spec.js` — IANA names fail at attribute parsing.
- Boundary-instant cases: instant at year boundaries when display zone shifts the wall-clock date.

**Visual (`tests/visual/`):** spot-check snapshots; defaults are `Z` so most should remain identical.

**Not adding:** DST-crossing tests (zone parser refuses IANA, so DST cannot reach internals — the negative test above is sufficient). No migration shims.

## Documentation

**README (`js/nova-temporal/README.md`):**
- Top `>[!NOTE]` block — rewrite for Instant canonical / ZonedDateTime display-only / fixed-offset zones / DST excluded by construction.
- Interface Contract table — `<nova-datetime>` `temporal` column → `Temporal.Instant`; `temporalType` → `"Instant"`; drop the footgun paragraph; rewrite the code-example block.
- `## nova-datetime` — add `zone` and `value-format` rows to the attribute table; update Value Format and Paste Behavior.
- `## nova-clock` — `zone` description: military letter or numeric offset.
- `## nova-elapsed` — `epoch` requires Z or numeric offset.
- `## nova-temporal-group` — Type Compatibility (Instant family); Error Reporting (new `compute-error` trigger).
- `## Helpers` — remove `nowUTC` from recommended imports; use `Temporal.Now.instant()` in examples; document `parseZone` if exported.
- `## Error Reporting` table — remove `datetime-parse-error`; add `invalid-zone`; extend `compute-error` description.
- `## Architecture` — drop PlainDateTime footgun paragraph.

**JSDoc in source files:**
- `nova-temporal-input-base.js` — rewrite `.temporal` getter docblock; update union.
- `nova-datetime.js` — class comment attribute list; `_toTemporal`/`_formatTemporal` types.
- `nova-clock.js` — `zone` attribute description.
- `nova-elapsed.js` — `epoch` requirement note.
- `nova-temporal-group.js` — type unions; `Instant: "datetime"` map entry.
- `nova-temporal.js` — `parseAnyDatetime` and `parseConstraintByType` docblocks; remove `nowUTC` docblock.

**Demos (`demo/`):** grep + fix unzoned datetimes in `value` attributes; add a numeric-offset `<nova-clock>` example; convert any compute-mode `<nova-temporal-group>` using a calendar-bearing duration on a `<nova-datetime>` t0.

**No new in-repo docs.** This spec lives in `../docs/superpowers/specs/`, not in `nova/`.
