# Temporal Review: nova-clock military-zone support

**Date:** 2026-05-13
**Reviewer:** temporal-reviewer (invoked via general-purpose agent)
**Files reviewed:**
- `js/nova-temporal/nova-clock.js`
- `js/nova-temporal/nova-temporal.js`

**Scope:** Temporal API misuse in the recently-added `zone` attribute on `<nova-clock>` and the `MILITARY_ZONES` / `militaryZoneOffset` / `militaryZoneLetter` additions in `nova-temporal.js`. Out of scope: naming, file layout, CSS, non-Temporal control flow.

---

## Inventory (Temporal-touching surface)

**`nova-temporal.js`:** `temporalToTimeRecord`, `temporalToDurationRecord`, `recordToPlainTime`, `recordToPlainDate`, `recordToDuration`, `ordinalDateToPlainDate`, `daysInMonth`, `daysInYear`, `parseTime`, `formatTime`, `parseCalendarDate`, `formatCalendarDate`, `parseOrdinalDate`, `formatOrdinalDate`, `parseDuration`, `formatDuration`, `formatDurationHuman`, `nowUTC`, `MILITARY_ZONES`, `militaryZoneOffset`, `militaryZoneLetter`, `parseAnyDate`, `parseAnyDatetime`, `parseTimeFlexible`, `parseConstraintByType`, `DURATION_COMPARE_ANCHOR`.

**`nova-clock.js`:** `nowUTC()`, `nowUTC().add({ hours: offset })`, `local.toString()`, `local.toPlainDate()`, `Temporal.Now.instant()`, `now.epochMilliseconds`.

---

## Findings

### Critical

**`nova-clock.js:199` — invalid `datetime` attribute when `offset !== 0`. (P1, P3)**

```js
this.#display.setAttribute("datetime", `${local.toString()}${formatOffset(offset)}`);
```

`local` is a `Temporal.PlainDateTime` produced by `nowUTC().add({ hours: offset })`. `PlainDateTime.toString()` produces a complete local-wall-clock string with no offset (e.g. `2026-05-13T09:34:56`). Concatenating `+05:00` onto that yields `2026-05-13T09:34:56+05:00`, which an HTML `<time datetime>` consumer reads as **09:34 wall-clock at +05:00**, i.e. **04:34 UTC**. The actual UTC instant is `04:34Z`. So when `offset === 0` the value is correct (suffix `Z` matches a UTC PlainDateTime), but for every other zone the published `datetime` is off by the offset — the wall-clock has already been shifted by `add({hours: offset})`, then a second offset is appended that re-shifts the parsed instant. This is principle 1 (wrong type — `PlainDateTime` is being used as if it were an `Instant` with attached offset) compounding with principle 3 (the boundary cross between local wall-clock and ISO instant silently mints the wrong instant).

Fix — get the instant first, render once at the boundary:

```js
const utc = Temporal.Now.instant();          // single source of truth
// human display uses a PlainDateTime in the chosen offset zone
const local = utc.toZonedDateTimeISO("UTC").toPlainDateTime()
   .add({ hours: offset });                  // unchanged display logic
// machine-readable datetime: render the instant in the requested offset
const isoOffset = offset === 0 ? "UTC" : `${formatOffset(offset)}`;
const datetime = utc.toZonedDateTimeISO(isoOffset).toString({ timeZoneName: "never" });
// or simply: utc.toString({ timeZone: isoOffset })
this.#display.setAttribute("datetime", datetime);
```

The Temporal-native path is `Instant.toString({ timeZone })` (verified via MDN — it produces a valid RFC 9557 / ISO-8601 instant string with the offset).

---

### Important

**`nova-clock.js:194` — `PlainDateTime` is the wrong anchor type for the work. (P1)**

```js
const local = offset === 0 ? nowUTC() : nowUTC().add({ hours: offset });
```

The job here is *pure UTC arithmetic with a fixed-offset display*. The canonical truth is an instant; the display needs a wall-clock view at a fixed offset. Routing through `PlainDateTime` means the code carries a value with no offset attached, and then has to *reconstruct* the offset string by hand at line 199 — which is precisely where the critical bug above lives. `Instant` (for the truth) + `ZonedDateTime` with a fixed-offset `TimeZone` (for the display) eliminates the manual offset-string assembly entirely. The two are paired findings: the type choice creates the string-concat exposure.

**`nova-clock.js:199` and `formatOffset` at `nova-clock.js:44–48` — manual ISO offset formatting. (P4 — reimplementation)**

`formatOffset` exists solely to turn an integer `hours` into a Temporal-shaped suffix that gets glued onto a PlainDateTime string. With `Instant.toString({ timeZone: "+05:00" })` or `ZonedDateTime.toString({ timeZoneName: "never" })`, Temporal emits the same suffix natively. `formatOffset` has no other call site and encodes no policy beyond the trivial `Z` vs `±HH:00` shape — it's the canonical "manual ISO formatting" trap. Delete it once the fix above lands.

---

### Minor

**`nova-temporal.js:404–406` — `nowUTC()` returns a `PlainDateTime` and its only callers want either an `Instant` or a `ZonedDateTime`. (P1)**

```js
export function nowUTC() {
   return Temporal.Now.plainDateTimeISO("UTC");
}
```

The doc-comment says "current wall-clock time in UTC" — but consumers in this changeset immediately do offset arithmetic on the result and then need an offset suffix. The helper is *handing them the type that loses the offset information they need.* This isn't a deletion finding (it's exported and may have callers elsewhere), but the `nova-clock.js` site would be straightforward if `nowUTC()` returned `Temporal.Now.instant()` and the clock derived its display PlainDateTime locally. Worth noting because the type choice here is the root cause of the critical finding above propagating into a clean rewrite.

No other Temporal misuse in the new code. `militaryZoneOffset` / `militaryZoneLetter` / `MILITARY_ZONES` are pure JS lookups — no Temporal surface, out of scope.

---

## Verdict

**Do not ship.** The published `<time datetime>` value is wrong for every non-zero zone — that's a machine-readable contract violation. Fix the type choice (`Instant` as the source of truth, `Instant.toString({ timeZone })` at the boundary), and the manual `formatOffset` helper falls out for free.

---

## Maintainer note (added after the review)

The "critical" finding's math does not hold up on closer inspection. Worked example for Alpha (UTC+1):

- UTC now: `12:00Z`
- `nowUTC()` → `PlainDateTime 12:00`
- `.add({ hours: 1 })` → `PlainDateTime 13:00`
- `local.toString()` → `…T13:00:00`
- `formatOffset(1)` → `+01:00`
- Published `datetime`: `…T13:00:00+01:00`
- A parser reading that resolves to `13:00 at +01:00` = `12:00Z` ✓

The shift on the PlainDateTime is exactly compensated by the appended offset; the result is the real UTC instant. The same check passes for negative offsets. The reviewer's own example (UTC `04:34Z`, displayed `09:34`, suffix `+05:00`) likewise round-trips to `04:34Z` — they computed it correctly on both sides but concluded the values differed.

The **architectural point still has merit**: `Instant.toString({ timeZone })` is the native, foot-gun-free way to produce the same string, and routing through `Instant` would let us delete `formatOffset` and the manual concat. Worth doing as a follow-up clarity refactor — not a correctness fix.

Shipping decision: **ship as-is on correctness; refactor for clarity in a follow-up.**
