# Project Backlog

Ideas and known-but-deferred issues for nova. Newest first.

---

## 2026-08-17: nova-date-picker "today" marker uses UTC, not the operator's local day

The today dot in `<nova-date-picker>` marks `Temporal.Now.plainDateISO("UTC")`.
So does the `n` hotkey, and so does `nova-input-date`'s own now-behavior. That
is deliberate and consistent with the library's Zulu-first default — but it
means an operator working near local midnight sees "today" on what they would
call tomorrow (or yesterday, west of Greenwich).

Not a bug against the current spec: zone-aware display was explicitly deferred
across the whole component in the design spec (2026-08-14), which has no `zone`
attribute and no zone-correct today marker. Recording it because the deferral
now has a *visible* consequence it didn't have before the marker existed — the
component draws a claim about "now" that can disagree with the wall clock in
the room.

Options if this is ever picked up:
- Add a `zone` attribute mirroring `nova-input-datetime`'s (military letters +
  numeric offsets, fixed-offset only, no IANA/DST) and resolve today through it.
- Leave UTC and document it harder in the UI itself (e.g. a "Z" affordance near
  the month label) so the operator can see which day-boundary is being used.
- Leave as-is. Defensible for a Zulu-first ops library; the ambiguity window is
  a few hours a day and operators in these environments generally think in Z.

Related: `js/nova-temporal/README.md` documents the caveat in the
`nova-date-picker` → Day states section.

---
