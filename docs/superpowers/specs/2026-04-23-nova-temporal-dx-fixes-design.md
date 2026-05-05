# Nova Temporal — v1-preview DX Fixes

**Status:** Approved design, ready for implementation plan.
**Source:** `dx-feedback.md` (one-session build report, "Ground Station" demo).
**Related artifacts:**
- `docs/superpowers/specs/2026-04-23-helper-dialect-triage.md` — deferred
- `docs/superpowers/specs/2026-04-23-css-drift-prevention-deferred.md` — deferred
- `demos/temporal/helper-friction.html` — live walkthrough of helper rough edges

## Scope

Four items from the DX feedback are in scope. Three are active implementation work; one is deferred to its own triage.

| # | Item | Status |
|---|---|---|
| §5 | Range-ordering assumption | Remove for v1 |
| §6 | Output slot malformed-markup warning | Add |
| §7 | CSS sync tooling | Remove |
| §1 | Helper / component dialect mismatch | Deferred (triage written) |

Out of scope:

- §2, §3 — README documentation changes (JS-integration pattern, edge-behavior reference)
- §4 — Theming minimum-viable path (already in development per library author)
- Strategic observations (positioning, onboarding tutorial, marketing demo link)
- Wishlist v2 features (ZonedDateTime, calendar popover, locale formatting, live binding, SSR, cross-field validation)
- Semantic slot aliases (`slot="start"` / `slot="end"`)

## §5 — Remove range-ordering assumption

### Problem

`nova-temporal-group.js` currently enforces that temporal slots must be in non-decreasing order in range mode (`#validateRange`, lines 758-790). When `t0 > t1`, the group sets `setValidity({customError: true}, "t0 must be before or equal to t1.")` and the `[invalid]` attribute flips on.

This assumption is wrong for the library's target audience. Ops, aerospace, and countdown contexts routinely express time as "T-minus N" — a negative duration from a reference point. Enforcing `t0 <= t1` treats a legitimate use case as a validation failure.

The DX report framed the issue as "silent wrong result" (the computed duration rendered as negative before validation fired). That framing imported a booking.com-era assumption. The correct response is not to make the invalid-state louder; it is to remove the invalid state.

### Design

1. Delete `#validateRange` from `js/nova-temporal/nova-temporal-group.js`.
2. Remove its call site in `#validateGroup` (lines 708-712).
3. Leave `#computeOutputValue` unchanged. Negative durations flow through `first.until(last)` → `formatDurationHuman` as-is.
4. Verify `formatDurationHuman` renders negative durations with a reasonable token (e.g. `"-2h 15m"`). The implementation plan must include an explicit probe step — call `formatDurationHuman` with a negative-duration record and check output before deciding whether a fix is needed. If malformed (NaN, empty, nonsensical), fix the formatter in place; do not add a sign-hiding shim elsewhere.
5. Improve the `"Invalid input in ${name}"` message in `#validateGroup` (line 691) to prefer the slotted label text. Resolution order: slotted label's `textContent` (trimmed) → raw slot name. Label slots follow the `${slotName}-label` convention already used in `#buildSlots`.
6. Leave all other validity messages (`#validateStructure`, `#validateMinMax`) as-is. Those fire on markup-configuration errors where the developer is the audience and slot vocabulary is correct.

### Future work

Strict ordering may be desirable for specific use cases (e.g., booking-shaped ranges where negative is definitionally wrong). Capture as a post-v1 opt-in attribute — likely `enforce-order` or `strict-range` — with its own design pass. Questions to answer at that time:

- How does strict ordering interact with `min`/`max`?
- Do `min`/`max` durations become signed when strict mode is off?
- Does strict mode apply to n-ary ranges, or only the 2-slot common case?

Do not build strict ordering now. Do not leave the current `#validateRange` in place behind a feature flag — delete it and rebuild cleanly when the design question is answered.

### Testing

- Integration test: swap `t0` and `t1` values so the group computes a negative duration. Assert: `validity.valid === true`, no `[invalid]` attribute, output renders a negative duration.
- Integration test: child input in invalid state, label slotted as `<span slot="t0-label">Contact start</span>`. Assert the group's validationMessage contains "Contact start", not "t0".
- Integration test: same as above with no label slotted. Assert validationMessage falls back to "t0".
- Visual regression: `nova-temporal-group` in range mode with `t1 < t0`. The baseline needs to be refreshed to reflect the non-invalid rendering.

## §6 — Warn on malformed output slot

### Problem

`#updateOutput` in `nova-temporal-group.js` (lines 633-640) assumes two contracts on the slotted `<output>` element:

1. It is an `<output>` element.
2. It contains a `.output-value` descendant.

Neither is enforced. When either assumption is violated, the group silently writes `textContent` to the `<output>` element itself — wiping any `.output-label` the consumer included. The failure mode is invisible to the consumer.

Three cases exist; only two should warn:

| Case | Behavior today | v1 posture |
|---|---|---|
| No `[slot="output"]` at all | Silent no-op | Valid headless configuration; no warning |
| `<output slot="output">` without `.output-value` | Wipes any label silently | **Warn** |
| Non-`<output>` element with `slot="output"` | Works but loses native semantics | **Warn** |

### Design

Add a one-time-per-instance diagnostic check in `nova-temporal-group.js`. Implementation shape:

1. After slot collection, when the `output` slot is populated (or its assigned element changes), run a validation pass:
   - If the slotted element's `tagName` is not `OUTPUT` → warn.
   - If the slotted element has no descendant matching `.output-value` → warn.
2. Warnings use a `[nova-temporal-group]` prefix (matching the existing `console.warn` at line 598) and include the host's `tagName` + `id` (if present) for findability.
3. Guard with an instance-level flag (e.g., `#outputSlotWarned`) so slot-changed events don't re-emit the same warning. Reset when the slot's assigned element changes to a different node.
4. No runtime behavior change otherwise. The existing `querySelector(".output-value") || out` fallback stays; warnings are advisory.

### Message shapes

- Non-`<output>` element: `"[nova-temporal-group]: slot=\"output\" should be an <output> element (got <div>) — native form semantics and assistive-tech announcement depend on it."`
- Missing `.output-value`: `"[nova-temporal-group]: slot=\"output\" is missing a .output-value descendant; the computed value will overwrite sibling content. Add <span class=\"output-value\"></span> inside the <output>."`

Tune wording during implementation; the shapes above are a starting point.

### Testing

- Integration test: group with `<div slot="output"><span class="output-value"></span></div>`. Assert `console.warn` called once with the non-output-element message.
- Integration test: group with `<output slot="output"><span class="output-label">Duration</span></output>` (no `.output-value`). Assert `console.warn` called once with the missing-descendant message.
- Integration test: well-formed output slot. Assert `console.warn` not called.
- Integration test: no output slot. Assert `console.warn` not called.
- Integration test: slot mutation — swap output contents twice. Assert warning fires at most once per distinct assigned element.

## §7 — Remove CSS sync tooling

### Problem

`scripts/css-sync/` provides a lint-and-patch tool for keeping `@native-equivalent:`-annotated shadow DOM rules in sync with their page CSS counterparts. The tool works, but:

1. It is brittle — the annotation format, the `replaceSync()` string parsing, and the postcss-based diff are all bespoke.
2. Its existence implies a drift-prevention guarantee that is not actually in place (no CI hook, no pre-commit enforcement).
3. The file-level comments it motivates promise a "future CSSObserver pattern" that is not being built.
4. It is blocking v1 preview because the approach needs a rethink.

The v1 posture: accept manual-sync drift risk, remove the tooling that implies otherwise, and capture the future direction in a separate deferred-design document.

### Design

**Files to delete:**

- `scripts/css-sync.js`
- `scripts/css-sync/lib.js`
- `scripts/css-sync/` (now empty)
- `tests/scripts/css-sync.test.js`

**`package.json` changes:**

- Remove scripts: `css-sync:lint`, `css-sync:update`
- Remove dependency: `postcss` (verified: only css-sync uses it)
- Regenerate `package-lock.json`

**JS file edits — annotations and prose:**

- `js/nova-stylesheets.js`: rewrite the header comment (lines 15-42). Drop the "CSS Mapping Contract" section, the `@native-equivalent:` format specification, and the "future CSSObserver pattern" paragraph. Replace with a short honest statement: shared visual states are duplicated by hand between page CSS and shadow CSS because the DOM shapes differ; drift prevention is deferred to post-v1 (see `docs/superpowers/specs/2026-04-23-css-drift-prevention-deferred.md`).
- All three files (`nova-stylesheets.js`, `nova-segment-input-base.js`, `nova-temporal-group.js`): convert each `/* @native-equivalent: <selector> — <file> */` comment into a plain breadcrumb: `/* mirrors <selector> in <file> */`. Same information, no implied tooling contract.
- Remove the leading file-comment line in `nova-segment-input-base.js` (line 27) and `nova-temporal-group.js` (line 67) that says "Visual chrome rules are annotated @native-equivalent pointing to their…" — obsolete reference.

### Testing

- `tests/scripts/css-sync.test.js` is deleted; no replacement needed.
- Full Playwright suite (`npm test`) must pass unchanged.
- Visual regression baselines do not change — the shadow CSS rules themselves are not being edited, only comments.

### Future work

See `docs/superpowers/specs/2026-04-23-css-drift-prevention-deferred.md` for the three options considered (lint-only, custom-property inversion, combined) and the DOM-shape constraint that rules out a naive CSS Module Scripts approach.

## Out-of-scope items (explicit exclusions)

**§1 — Helper / component dialect mismatch.** Deferred. Triage report at `docs/superpowers/specs/2026-04-23-helper-dialect-triage.md` captures the problem (three currencies in play, silent-wrong-result footgun in `durationBetween` when Temporal objects are passed, asymmetric internal-bridge exports). The fix direction is an open design question; a live demo exists at `demos/temporal/helper-friction.html`. Revisit as a separate brainstorm.

**Semantic slot aliases (`slot="start"` / `slot="end"`).** Independent DX nicety. Not built here because (a) it expands the slot-parsing surface, (b) it raises design questions for 3+ element ranges, and (c) it doesn't solve the typo problem any more robustly than existing labels do.

**Strict-ordering opt-in.** Future work per §5. Not built here.

**README changes.** Explicitly excluded from this scope cut.

**v2 wishlist.** Out of scope.

## Sequencing

The three active items are independent. No shared files. No dependencies between them. Each can ship as its own PR:

1. PR A — §5 ordering removal + child-validity label improvement
2. PR B — §6 output slot warnings
3. PR C — §7 css-sync tooling removal + doc

Order is flexible. All three should land before v1 preview.

## Acceptance criteria

- Negative durations render in `nova-temporal-group` without marking the group invalid.
- Child-validity messages reference slotted label text when available.
- Malformed output-slot markup produces a one-time `console.warn` with actionable message.
- Well-formed and absent output slots produce no warnings.
- `scripts/css-sync/`, the two `css-sync:*` npm scripts, and the `postcss` dependency are gone.
- `@native-equivalent:` annotations are replaced with plain-text breadcrumbs.
- Deferred-design document for CSS drift prevention is committed.
- Existing Playwright suite passes.
- No visual regression baseline updates required beyond §5's range-mode update.
