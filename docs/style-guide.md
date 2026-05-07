# Nova Coding Style Guide

This guide captures the conventions and design philosophy used across the Nova
component packages (`nova-temporal/`, `nova-segment-input-base.js`,
`nova-stylesheets.js`, etc.). Follow it when adding components, extending
existing ones, or refactoring.

The guide is descriptive, not aspirational — every rule below is one the
existing code already follows. When the code and this guide disagree, the code
is wrong; fix the code.

---

## 1. Design Philosophy

These five principles drive every other decision in this document.

### Mirror the platform
Names, option values, error classes, default behavior, and ARIA properties
match the spec they wrap. If the Temporal API calls it `smallestUnit`, we call
it `smallestUnit`. If HTML calls it `readonly`, we call it `readonly`. No
synonyms, no "improvements," no abbreviations.

### ISO at the boundary, Temporal in memory
Strings are the wire/storage/attribute format. Temporal objects are the
programmatic format. Each component exposes both: `value` (ISO string) and
`temporal` (object). Parsing and formatting concentrate in shared utility
modules — never duplicated inside components.

### Strict at the surface, lenient internally, loud at boundaries
- Public methods called by the author throw.
- Internal compute paths that depend on incomplete user state return `null`.
- Calls into third-party APIs (Temporal arithmetic) that fail unexpectedly
  `console.warn` with a tagged prefix and degrade.

### Hooks, not configuration
Subclasses change behavior by overriding `_methods` and `static get` config —
not by setting flags or passing callbacks. The base class stays small.

### Document the footgun where the code is
Non-obvious decisions get a paragraph-length comment in the source, the same
caveat appears in the README, and JSDoc on the public method names what
throws. If a future reader could be surprised, explain it in place.

---

## 2. Naming Conventions

### Tag, file, class — one identifier, three forms

Same name across all three. One component per file. `customElements.define` is
the **last statement** in the file.

```
<nova-clock>          ↔ nova-clock.js          ↔ class NovaClock
<nova-temporal-group> ↔ nova-temporal-group.js ↔ class NovaTemporalGroup
```

### Casing across forms

| Context                        | Style              | Example                  |
|--------------------------------|--------------------|--------------------------|
| Tag, attribute, event, CSS var | `kebab-case`       | `smallest-unit`          |
| JS property / method / local   | `camelCase`        | `formattedValue`         |
| Class                          | `PascalCase`       | `NovaTemporalGroup`      |
| Module-level true constants    | `SCREAMING_SNAKE`  | `TYPE_FAMILY`, `FULL_RE` |

The transformation between attribute and JS form is mechanical:
`smallest-unit` ↔ `smallestUnit`. Never invent abbreviations or synonyms when
crossing forms.

### Same concept, same word

If a sibling component already has the concept, reuse the exact name.
`smallestUnit` is `smallestUnit` everywhere — not `granularity`, not
`min-unit`. `parseAndSet` is the universal verb for "parse a string and apply
it." `value`, `temporal`, `formattedValue` are the universal property triad on
inputs.

### Combined-word policy

`Datetime` (one capital) in JS class names. `DateTime` (two capitals) only
when referring to the Temporal spec type literally (`"PlainDateTime"`).

---

## 3. Visibility Tiers

Three tiers, distinguished by prefix. Pick the strictest one that works.

### `#name` — truly private
Per-instance state and helpers nothing outside the class touches. Use for
backing fields, internal caches, and helpers like `#updateDescriptors`,
`#emitPrecisionTruncated`.

### `_name` — protected (subclass hooks)
Methods overridden by subclasses; the base class invokes them as part of its
contract. Examples: `_toTemporal`, `_formatTemporal`, `_parseStrictValue`,
`_setToNow`, `_compareValues`, `_onPasteError`. Subclasses also fill in
protected slots like `_instanceDescriptors` and `_instanceSeparators` for the
base to read.

### Bare names — public
The minimum surface authors need. `value`, `temporal`, `temporalType`,
`formattedValue`, `parseAndSet`, plus form-association properties.

### Static config getters

Class-level configuration uses `static get`, with subclasses overriding:

```js
static get temporalType() { return "PlainDate"; }
static get observedAttributes() { return [...super.observedAttributes, "overflow"]; }
static get segmentDescriptors() { return CALENDAR_DATE_DESCRIPTORS; }
```

`observedAttributes` **always spreads parent**.

### Instance getter narrowing

An instance `get` may override a static config getter to narrow per-instance
(e.g. return `null` in a degenerate mode). Never widen.

---

## 4. Boolean Conventions

### Presence-attribute pattern

All boolean attributes use HTML presence semantics:

```js
get showDate()    { return this.hasAttribute("show-date"); }
set showDate(v)   {
  if (v) this.setAttribute("show-date", "");
  else   this.removeAttribute("show-date");
}
```

### Polarity is always positive

`disabled`, `readonly`, `required`, `stopped`, `show-date`, `expanded`,
`invalid`. Never `enabled`, `not-disabled`, `hide-date`.

### Prefix only when needed

`is*`/`has*` prefixes are reserved for private fields where the bare name
would read as a noun (`#hasYear`). Past participles don't need a prefix
(`#userInteracted`).

### Validity is exposed twice on purpose

`[invalid]` reflected attribute for CSS targeting, **and**
`internals.states.add("invalid")` for `:state(invalid)`. Pseudo-classes don't
reliably work on custom elements yet, so we duplicate.

`aria-invalid` is set only after user interaction.

---

## 5. Event Contracts

### Naming

- Past tense for things that happened: `precision-truncated`.
- Concept-noun for state-change broadcasts: `temporal-change`.
- `kebab-case` always.

### Detail shape — flat vs bag

Stated as policy in source comments and the README:

> Fixed-schema events use **flat keys**; events with dynamic keys (e.g.
> per-slot data) **nest them under a bag key** like `slots`.

```js
// Flat — schema is fixed
detail: { smallestUnit, input, parsedRecord }

// Bag — keys are dynamic per instance
detail: { mode, invalid, slots: { t0: {...}, t1: {...} } }
```

### Bubbling

User-facing custom events always carry `bubbles: true, composed: true`.

### When to fire a custom event

Only when it carries information not derivable from `.value`. Plain value
changes ride the existing `input` event.

---

## 6. Accessor Symmetry

### The input triad

Every temporal input exposes:
- `value` — ISO string (boundary form, inherited from segment base)
- `temporal` — `Temporal.*` object
- `formattedValue` — pretty display string
- `_rawFormattedValue()` — raw segment dump used for copy-on-invalid

### Parser/formatter pairs

In the shared utility module, parser and formatter come as a pair:
`parseCalendarDate` ↔ `formatCalendarDate`, `parseTime` ↔ `formatTime`. If
you add one, add the other (acknowledging exceptions like
`formatDurationHuman` which is one-way by design).

### setX / getX naming

When the base exposes a setter, expose a parallel getter:
`setSegmentValueByName` ↔ `getSegmentValueByName`. Asymmetric pairs are fine
when intentional (`setAllSegmentValues` has no `getAll` — read via
`getSegmentValueByName`); document why if asymmetric.

### Attribute ↔ property reflection — two patterns

1. **Direct read-through** when no precomputation is needed:
   ```js
   get smallestUnit() { return this.getAttribute("smallest-unit") ?? "second"; }
   ```
2. **Backing private field synced in `attributeChangedCallback`** when the
   value drives expensive recomputation:
   ```js
   #smallestUnit = "second";
   attributeChangedCallback(name, oldV, newV) {
     if (name === "smallest-unit") {
       this.#smallestUnit = newV ?? "second";
       this.#updateDescriptors();
     }
     super.attributeChangedCallback(name, oldV, newV);
   }
   ```

Pick (2) only when the attribute drives a derived structure — otherwise (1).

---

## 7. Module Organization

### One component per file
The file ends with `customElements.define("nova-x", NovaX);`.

### Layered base classes
- `NovaSegmentInputBase` — domain-neutral segment-input scaffolding.
- `NovaTemporalInputBase` — adds the Temporal-typed contract.
- Concrete components extend the closer base. Coordinator components
  (`nova-clock`, `nova-temporal-group`) extend `HTMLElement` directly.

### Pure utility separated from components
Parsing/formatting/comparison helpers live in `nova-temporal.js`. Descriptor
constants and builders live in `nova-temporal-segments.js`. Stylesheet
factories live in `nova-stylesheets.js`. None of these import a component.

### Imports are explicit and named
No default exports. No namespace imports. Multi-line named lists:
```js
import {
  parseCalendarDate,
  formatCalendarDate,
  nowUTC,
} from "./nova-temporal.js";
```

### `index.js` is a flat re-export barrel
Grouped by section comments. Importing a component from its own file is what
**registers** it; `index.js` is a convenience.

### Section banners inside long files
Use the box-drawing style consistently:
```
// ── Helpers ─────────────────────────────────────────────────────────────────
// ── DOM construction ───────────────────────────────────────────────────────
// ── Validation ─────────────────────────────────────────────────────────────
// ── Public API ─────────────────────────────────────────────────────────────
// ── Form Integration ───────────────────────────────────────────────────────
// ── Interface contract ─────────────────────────────────────────────────────
```

### Subclass file layout

Concrete temporal components follow this order:

1. `static get temporalType()`
2. `static get observedAttributes()` (spreading super)
3. `static get segmentDescriptors()` / `separators()` / `suffix()`
4. Per-instance fields and getters
5. `connectedCallback()` (super last)
6. `attributeChangedCallback()` (super last)
7. `get formattedValue()` and `_rawFormattedValue()`
8. `parseAndSet`, then `_parseStrictValue` and `_parsePasteValue`
9. `_setToNow`
10. `_compareValues`
11. `// ── Interface contract ──` banner, then `_toTemporal` and
    `_formatTemporal`

---

## 8. JSDoc

### Document this
- Every public getter/setter.
- Every protected hook the base declares.
- Every public method, including overrides.
- Module-level helpers.
- Custom typedefs at the top of the file (`@typedef`).

### Tag style
- `@param {Type} name - description` (with hyphen).
- `@returns {Type} description` (description optional).
- `@throws {ErrorClass} message` — required when the method can throw.
- `@template T` for generics.

### File header
Every component file opens with a comment listing the tag, what it is, and
all observed attributes with accepted values and defaults.

```js
/**
 * <nova-time> — UTC/Zulu time input with configurable smallest unit
 *
 * Attributes:
 *   value         — ISO time string: "HH:MM:SS.fffffffffZ"
 *   smallest-unit — minute | second | millisecond | microsecond | nanosecond
 *   ...
 */
```

### Inline rationale comments
Use multi-line comments above non-obvious code to explain trade-offs and name
the constraint. Use words like "footgun" plainly when the API is sharp.
Comments that explain WHAT the code does are noise — the code already says
what. Only explain WHY something non-obvious is the way it is.

---

## 9. Error Handling

### Three-tier policy

| Surface                              | Behavior                          |
|--------------------------------------|-----------------------------------|
| Public API called by author          | **Throw** (`RangeError`/`TypeError`) |
| Internal compute on partial state    | Catch, return `null`, leave UI as-is |
| External API (Temporal arithmetic)   | Catch, `console.warn` tagged, degrade |

### Error class choice

- `RangeError` for parse/validity failures (matches Temporal's own choice).
- `TypeError` for wrong-type API misuse (e.g. assigning the wrong Temporal
  subtype to `temporal`).

### Error message shape

```
<tag>.<property>: <verb phrase> "<input>" as <expected>
```

Examples:
```
nova-date.value: cannot parse "2026-13-40" as calendar date
nova-time.value: input precision exceeds smallest-unit="second"
nova-datetime.value: cannot parse "2026-05-07 12:00:00Z" — missing T separator
```

Vocabulary: `cannot parse`, `exceeds`, `expected … got …`, `missing X`. Avoid
`invalid`, `bad`, `wrong`.

### Swallowed errors must carry an inline comment

```js
try {
  /* paste-handling */
} catch {
  // Paste failed — leave segments unchanged
}
```

### Group-level warnings

All `console.warn` calls in coordinating components prefix the tag in
brackets, optionally with the id:

```js
console.warn(`[nova-temporal-group] #${this.id}: …`);
```

### Validation surfacing

Use `ElementInternals.setValidity(flags, message)` for form validity. Use
`internals.states.add(...)` / `delete(...)` for `:state(...)` selectors.
Compose child validity into parent validity for coordinating components.

---

## 10. Spec Alignment

### Use spec names verbatim
- Temporal type tags: `"PlainDateTime"`, `"PlainDate"`, `"PlainTime"`,
  `"Duration"`.
- Temporal options: `largestUnit`, `smallestUnit`, `overflow: "constrain" |
  "reject"`, unit names from `year` to `nanosecond`.
- HTML form props: `value`, `name`, `disabled`, `readonly`, `required`,
  `min`, `max`, `form`, `validity`, `validationMessage`, `willValidate`,
  `checkValidity()`, `reportValidity()`, `formResetCallback`,
  `formDisabledCallback`.
- ARIA: set on `internals` (`ariaDisabled`, `ariaReadOnly`, `ariaRequired`,
  `ariaLabel`, `role`) rather than via `setAttribute("aria-*", …)`.

### Don't wrap what's fine to call directly
The library does not re-export `Temporal.PlainDate.from`, `compare`, `add`,
`until`, etc. Authors call these directly on the Temporal namespace.
`index.js` exports only what genuinely simplifies (parsers, formatters,
descriptors, base classes, components).

### ISO 8601 at every boundary
`"YYYY-MM-DD"`, `"YYYY-DDD"`, `"HH:MM:SS.fffffffffZ"`, `"P…"` durations,
full datetime with `T` separator and `Z` suffix.

### UTC-only stance
`nowUTC()` everywhere. Always emit `Z`. We use `PlainDateTime` and treat all
datetimes as UTC. `ZonedDateTime` is intentionally out of scope — see the
README rationale before reopening that question.

### Validity-strict matches Temporal
Author-supplied bounds (`min`/`max`) must parse — unparseable bounds throw
`RangeError`. `add()` is called with `overflow: "reject"` so impossible
arithmetic refuses rather than silently clamps.

---

## 11. CSS Custom Properties

### Prefix by ownership

| Prefix                  | Owner                                   |
|-------------------------|-----------------------------------------|
| `--input-*`             | Per-input chrome (segment-base inputs)  |
| `--group-*`             | `nova-temporal-group` chrome            |
| `--label-*`             | Slotted label chrome                    |
| `--temporal-output-*`   | Computed output display in group        |
| `--space-*`, `--font-*`, `--color-*`, `--border-width-*`, `--transition-*` | Global page-scale tokens — components consume, never define |

Mark global token reads with `/* global prop */`.

### State variants — double-dash modifier

```
--<concept>-<property>--<state>
```

Examples: `--input-border-color--hover`, `--group-border-color--invalid`,
`--input-background-color--disabled`, `--group-label-text-color--disabled`.

### Stylesheet construction

Build a `CSSStyleSheet` at module scope, `replaceSync` once, then compose with
the shared factory in the constructor:

```js
const localSheet = new CSSStyleSheet();
localSheet.replaceSync(`...`);

constructor() {
  super();
  this.attachShadow({ mode: "open" });
  this.shadowRoot.adoptedStyleSheets = createNovaStyleSheets(localSheet);
}
```

### `:host(...)` for state chrome
Use `:host([disabled])`, `:host(:focus-within)` etc. for outer chrome.
Document why `:focus-within` was picked over `:focus-visible` (or vice versa)
where it isn't obvious.

---

## 12. Form Association

### The pattern

```js
static formAssociated = true;

constructor() {
  super();
  this.#internals = this.attachInternals();
}
```

### Surface the spec API
`form`, `name`, `validity`, `validationMessage`, `willValidate`,
`checkValidity()`, `reportValidity()`, `required`, `formResetCallback`,
`formDisabledCallback`. Names and shapes match HTML, no creative variations.

### `formResetCallback` resets interaction
Clear the user-interacted flag. Forward to children that implement the
callback.

### Disabled means no participation
`internals.setFormValue(null)` when disabled — not an empty string.

### User-interacted gating
Visual invalid markers (`[invalid]` attribute, `aria-invalid`,
`[data-invalid]` on labels, `:state(user-invalid)`) engage **only** after the
user has interacted, OR a form-submit `invalid` event has fired.
Required-but-empty doesn't shout on first paint.

---

## 13. Component-Level Patterns

### Constructor builds DOM, `connectedCallback` starts work
Imperative DOM construction in the constructor is fine. Layout-dependent
work, slot discovery, and timers go in `connectedCallback`. Defer initial
computation that needs measured slots to `requestAnimationFrame`.

### Slot conventions on coordinators
- Indexed slot families: `t0`, `t1`, … and `d0`, `d1`, ….
- Per-slot label slot: `${slotName}-label`.
- Reserved slot names (e.g. `output`) get shape-validated at runtime; warn
  once per assigned element if shape is wrong.

### Mode is inferred, not configured
Coordinating components figure out their mode from their slot population.
Don't add a `mode` attribute that has to agree with what's slotted in.

### Type compatibility is checked at coordination time
Mismatched child types warn, they don't throw. The component still functions
in degraded form.

---

## 14. Quick Checklist

Before opening a PR for a new component or feature:

- [ ] Tag, file, class share one identifier.
- [ ] `customElements.define` is the last statement.
- [ ] All attributes are listed in the file header comment with values and
      defaults.
- [ ] Every boolean attribute uses presence semantics and is positively named.
- [ ] Public API throws `RangeError`/`TypeError` with a `<tag>.<prop>: …`
      message.
- [ ] Internal compute returns `null` on partial state — never throws upward.
- [ ] External API calls are wrapped in try/catch with
      `[<tag>] …` warnings.
- [ ] `value` (ISO) and `temporal` (object) both exposed where applicable.
- [ ] `static get observedAttributes()` spreads parent.
- [ ] CSS custom properties scoped under the right prefix; state variants
      use `--…--state`.
- [ ] Stylesheet composed via the shared factory.
- [ ] If form-associated: `formAssociated = true`, `attachInternals()`,
      `setFormValue(null)` when disabled, `formResetCallback` clears
      interaction state.
- [ ] Custom events `bubbles: true, composed: true`, flat or bag detail per
      schema rules, named past-tense or concept-noun.
- [ ] JSDoc on every public and protected member; `@throws` where it applies.
- [ ] Section banners separate Helpers / DOM / Validation / Public API / Form
      Integration / Interface contract in long files.
- [ ] No new wrapper around a Temporal API that just calls through.
- [ ] No backwards-compat shims, dead `_unused` vars, or "removed" comments.
