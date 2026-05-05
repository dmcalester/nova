# Helper / Component Dialect Mismatch — Triage

**Status:** Deferred. Decision pending on helper API shape.
**Related DX feedback:** `dx-feedback.md` §API friction #1
**Live demo:** `demos/temporal/helper-friction.html`

## Problem

The exported helpers in `js/nova-temporal/nova-temporal.js` do not speak the same currency as the components they accompany. The library is named `nova-temporal`, the README leads with "built on the Temporal API," and `.temporal` is advertised as the canonical currency — yet none of the exported helpers accept a Temporal object.

### Three currencies are in play

| Currency | Where it appears | Example |
|---|---|---|
| ISO strings | `value=""` attribute, `.value` getter, `FormData`, serialization | `"2026-02-09T14:30:00Z"` |
| Temporal objects | `.temporal` getter/setter, README-advertised canonical currency | `Temporal.PlainDateTime` |
| Records | Internal normalization, leaked through helper signatures | `{year, month, day}`, `{hour, minute, second}` |

### The helpers are internally inconsistent

Exported from `index.js`:

- `addDuration(date, time, duration)` — records
- `subtractDuration(date, time, duration)` — records
- `durationBetween(startDate, startTime, endDate, endTime)` — records
- `compareDateTime(dateA, timeA, dateB, timeB)` — records
- `compareDates(a, b)` — ISO strings
- `compareTimes(a, b)` — ISO strings

Two dialects under similar names, with no signal at the call site about which is which.

### The silent-wrong-result footgun

Passing `.temporal` into `durationBetween` does not fail loudly. Because `Temporal.PlainDateTime` exposes `.year` / `.month` / `.day` / `.hour` / `.minute` / `.second`, the helper's first call into `recordToPlainDateTime(startDate, startTime)` succeeds — constructing a valid-but-wrong datetime from A's date fields and A's time fields (both drawn from the same PlainDateTime). The throw only occurs on the second pair, where `endDate` / `endTime` are undefined.

**If a caller matches the full arity — `durationBetween(a.temporal, b.temporal, c.temporal, d.temporal)` — the helper returns a duration computed from scrambled date/time halves with no error and no diagnostic.** This is a latent bug in the current public API, not merely a dialect preference.

### Asymmetric internal bridges

`temporalToTimeRecord` and `temporalToDurationRecord` are exported from `index.js`. `dateToRecord` is not. A consumer attempting the manual conversion path — destructure `.temporal` into records before calling helpers — cannot do it through the public API without reaching into private source or hand-rolling the date conversion.

## Why this is deferred

The fix shape depends on an unresolved design question: what should the helpers *be*?

- **A Temporal-native computation layer** — mirrors `.temporal`, matches README positioning, preserves precision across chained calls, one parse at the boundary.
- **A string-based convenience layer** — mirrors `.value`, low-friction for the common case of "read a value off a component and pass it to a helper," no Temporal dependency at the call site.

Both are defensible. The record-based shape is defensible for neither — it's an internal detail that escaped through `index.js`.

## What must be true of any fix

Independent of which direction is chosen:

1. Record-based helpers must not be re-exported from `index.js`. They remain internal.
2. The silent-wrong-result failure mode in `durationBetween` (and any other helper with similar arity exposure) must be eliminated. Either the signature changes so Temporal objects can't be misinterpreted, or the helper validates input shape at entry.
3. The exported helper set must be internally consistent — one dialect, not two under similar names.
4. If any bridging helpers remain exported (e.g., `temporalToTimeRecord`), the set must be symmetric: if time has a public bridge, date does too.

## Open decisions for the revisit

1. **Helper dialect:** Temporal objects, ISO strings, or both (parallel APIs with clear names)?
2. **Breaking vs. additive:** Rewrite in place (pre-v1 allows this) or ship new names alongside?
3. **Input validation:** Runtime shape check at helper entry, or rely on signature design alone?
4. **Naming for any ambiguity that remains:** e.g., if both dialects ship, what's the naming convention?

## Artifacts to review

- `demos/temporal/helper-friction.html` — interactive walkthrough of five failure modes
- `js/nova-temporal/nova-temporal.js:309-371` — current helper implementations
- `js/nova-temporal/index.js` — current public export surface
