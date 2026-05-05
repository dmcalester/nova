# CSS Drift Prevention — Deferred Design

**Status:** Deferred. No active work. This document captures what was considered, what was removed, and what a future attempt needs to account for.
**Context:** Written alongside the v1-preview DX fixes plan that removes the `scripts/css-sync/` tooling.

## Problem

Nova's shadow DOM components style inner wrapper elements for visual chrome (border, background, hover/focus/disabled colors, focus-ring offsets). The same visual states exist as page-level CSS targeting `.nova-input` in `css/nova-form-controls.css` for consumers styling native form elements in the Nova visual language.

These two sources must stay in sync or `<input class="nova-input">` next to `<nova-datetime>` renders visibly differently. Drift is silent — no error, no console message, just a subtle mismatch nobody notices until someone puts them side by side.

The surface is narrow — roughly 8 annotated rules across `nova-stylesheets.js`, `nova-segment-input-base.js`, and `nova-temporal-group.js` — but the failure mode is hard to detect and easy to introduce.

## What was tried and removed

`scripts/css-sync/lib.js` + `scripts/css-sync.js` implemented a build-time lint-and-patch tool:

- Each shadow DOM rule that mirrors a page CSS rule carried a `/* @native-equivalent: <selector> — <file> */` comment.
- `npm run css-sync:lint` parsed both sources with postcss, compared declarations for annotated rules, and reported mismatches.
- `npm run css-sync:update` auto-patched the JS side to match the CSS side.

Why it was removed for v1:

1. The tool wasn't wired into CI or a pre-commit hook, so drift could still ship.
2. The `@native-equivalent:` annotation format, the `replaceSync()` string-in-JS parsing, and the postcss-based diff together formed a bespoke stack that was hard to reason about for contributors who hadn't written it.
3. The comments in `nova-stylesheets.js` promised a "future CSSObserver pattern" that was never built, creating false expectations.
4. The approach needed a rethink and was blocking v1 preview.

## The core constraint: DOM shape differs

A naive "one CSS file, imported in both places" fix does not work here.

- Page CSS targets `.nova-input` on native HTML elements.
- Shadow CSS targets `:host([disabled])`, `.wrapper:focus-visible`, and similar shadow-specific selectors on inner elements that do not have class `.nova-input`.

CSS Module Scripts (`import sheet from './foo.css' with { type: 'css' }`) share whole stylesheets. They cannot express "the same declarations, applied via different selectors in different DOM shapes." Any future solution must either:

- Refactor shadow DOM to expose elements with matching classnames, or
- Share *values* rather than *rules*, or
- Tolerate parallel selectors and enforce declaration-level parity via tooling.

## Options considered

### Option α — Lint-only, wired into CI

Keep a version of the css-sync tool; integrate it with CI and/or a pre-commit hook so drift cannot land. Structurally equivalent to the removed implementation; the difference is enforcement.

**Strengths:** Lowest refactor cost. Annotations stay close to the code they document.
**Weaknesses:** Drift is still *possible* between runs. The bespoke stack remains. Contributors still need to understand the annotation format.

### Option β — Custom-property inversion

Extract the drifting declaration values into CSS custom properties defined in page CSS on `:root` (e.g., `--nova-input-disabled-border-color`, `--nova-input-focus-ring-offset`). Both `.nova-input:disabled` and `:host([disabled]) .wrapper` reference the same `var(--nova-input-disabled-border-color)`.

Custom properties already cross the shadow DOM boundary — Nova uses this mechanism for design tokens (`--input-*`, `--space-*`, `--font-*`). This extends that mechanism to cover drift-prone declarations.

**Strengths:** Values become structurally single-source. No tooling required. Pure CSS, fits the library's zero-build posture.
**Weaknesses:** Not all declarations are token-shaped. `cursor: not-allowed`, `pointer-events: none`, structural flex/grid properties are not natural custom-property candidates — moving them adds ceremony without value. Refactor touches ~25-40 declarations.

### Option γ — Combined (β + α narrowed)

Do β for token-shaped declarations (colors, spacings, radii, typography). Keep a lint tool for whatever declaration-level parity remains (cursors, pointer-events, a few structural rules). The lint surface shrinks because most declarations now reference shared variables.

**Strengths:** Best structural coverage. Tooling scope is smaller, easier to maintain or discard if it stops earning its keep.
**Weaknesses:** Two mechanisms, not one. Still carries some bespoke tooling.

## Recommendation for a future attempt

Begin with **β narrow** — extract only the declarations where a token-shaped value already exists in the design system. Audit what remains. If the residual drift surface is small (say, <5 declarations across the codebase), leave it as manual-sync with clear comments. If it's larger, consider γ with a much simpler lint tool than the one we removed.

Do not attempt a wholesale CSSObserver-style runtime watcher. Page stylesheet mutation at runtime is rare in the library's target use cases; the cost of a runtime mechanism exceeds the value.

## Implementation notes for whoever picks this up

- Audit the files where `/* mirrors <selector> in <file> */` breadcrumbs appear. Those are the current drift-prone declarations, inherited from the removed annotation format.
- Check whether `css/nova-tokens.css` and `css/nova-tokens--semantic.css` already define tokens that cover the drift-prone declarations. If so, the refactor is mostly a rename-and-reference pass.
- Verify the custom-property inheritance path for shadow DOM. Existing tokens work; do not assume without testing.
- The removed tool's logic for extracting annotations and diffing declarations (`scripts/css-sync/lib.js`, pre-deletion) may be worth consulting in git history as a reference for what the diff surface looks like, even though the approach is being replaced.

## What this document is not

This is not an approved plan. It's a note for the next person to pick up the problem. A future brainstorm should produce a proper spec with acceptance criteria, a testing plan, and sequencing before any of this becomes code.
