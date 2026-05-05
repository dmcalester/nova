# Nova Temporal v1-Preview DX Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Land three DX improvements before v1 preview: remove the range-ordering assumption from `nova-temporal-group`, warn on malformed `output` slot markup, and delete the `css-sync` tooling along with its scaffolding.

**Architecture:** Three independent parts (A, B, C), one PR per part. No shared files between parts. TDD throughout — each behavior change gets a failing test first, then implementation, then verification. Commit at the end of each part.

**Tech Stack:** Vanilla web components (Temporal API, ElementInternals, constructable stylesheets). Playwright for all tests (`unit`, `integration`, `visual` projects). No bundler, no framework.

**Spec reference:** `docs/superpowers/specs/2026-04-23-nova-temporal-dx-fixes-design.md`

**Preflight for the executor:**
- Working directory: `/Users/dmac/Developer/nova`
- The repo's main branch has uncommitted modifications in the working tree (`README.md`, `demos/temporal/index.html`, `js/nova-temporal/README.md`, `js/nova-temporal/nova-segment-input-base.js`, `js/nova-temporal/nova-temporal-group.js`, `tests/integration/nova-temporal-group.spec.js`). These are unrelated to this plan. Do not stash, revert, or incorporate them. Stage only files you touch per each task's file list.
- Run Playwright with the dev server already managed by the config (`webServer` in `playwright.config.js`). No manual server setup required.

---

## Part A — §5: Remove range-ordering assumption

### Task A1: Probe `formatDurationHuman` with a negative-duration record

**Purpose:** Verify the current output is sane before proceeding. Spec requires this probe step explicitly; the decision to touch `formatDurationHuman` depends on what it returns.

**Files:**
- Read only: `js/nova-temporal/nova-temporal.js:280-291`
- Reference fixture: `tests/fixtures/nova-temporal-utils.html` (already exposes `window.formatDurationHuman`)

- [ ] **Step 1: Write a one-off probe test**

Create a temporary probe test at `tests/unit/_probe-negative-duration.spec.js`:

```javascript
import { test, expect } from '../helpers/coverage.js';

test.beforeEach(async ({ page }) => {
  await page.goto('/tests/fixtures/nova-temporal-utils.html');
  await page.waitForFunction(() => window.__temporalReady === true);
});

test('probe: formatDurationHuman with negative components', async ({ page }) => {
  const r = await page.evaluate(() =>
    window.formatDurationHuman({ days: 0, hours: -2, minutes: -15, seconds: 0 })
  );
  console.log('PROBE RESULT:', JSON.stringify(r));
  expect(typeof r).toBe('string');
});
```

- [ ] **Step 2: Run the probe and capture output**

Run: `npx playwright test tests/unit/_probe-negative-duration.spec.js --project=unit --reporter=list`

Expected behavior from reading the source: the function iterates signed integer fields and concatenates; negative values render as e.g. `"-2h -15m"`. Capture the actual string from the test log.

- [ ] **Step 3: Decide: is the output sane?**

"Sane" means: a non-empty string that a human can read as a negative duration. Examples of sane: `"-2h -15m"`, `"-2h 15m"` (single leading sign). Examples of insane: empty, `"NaN"`, garbled Unicode, thrown error.

- If sane (expected): record the exact output shape in the task's commit message. No fix needed. Skip Step 4.
- If insane: proceed to Step 4.

- [ ] **Step 4 (conditional — only if Step 3 shows insane output): Fix `formatDurationHuman`**

Only do this if the probe showed malformed output. The fix shape depends on what was broken; do the minimal change that produces a sane string. Do NOT add an absolute-value shim — preserve the sign.

- [ ] **Step 5: Delete the probe test**

```bash
rm tests/unit/_probe-negative-duration.spec.js
```

- [ ] **Step 6: No commit yet** — this was investigation. If Step 4 ran, include those changes in the Task A6 commit.

---

### Task A2: Invert the existing ordering-validation test (failing state)

**Files:**
- Modify: `tests/integration/nova-temporal-group.spec.js:14-26`

- [ ] **Step 1: Rewrite the test to express the new behavior**

Replace the existing test block (currently at lines 14-26) with:

```javascript
test('range mode: t1 < t0 is valid and produces a negative duration', async ({ page }) => {
  await page.evaluate(() => {
    const t0 = document.querySelector('[slot="t0"]');
    const t1 = document.querySelector('[slot="t1"]');
    t0.value = '2026-04-09T15:00:00Z';
    t0.dispatchEvent(new Event('input', { bubbles: true }));
    t1.value = '2026-04-09T14:00:00Z';
    t1.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForTimeout(100);
  const { valid, output, hasInvalidAttr } = await page.evaluate(() => {
    const group = document.querySelector('nova-temporal-group');
    return {
      valid: group.checkValidity(),
      output: group.outputValue,
      hasInvalidAttr: group.hasAttribute('invalid'),
    };
  });
  expect(valid).toBe(true);
  expect(hasInvalidAttr).toBe(false);
  expect(output).toMatch(/-/); // output contains a minus sign somewhere (negative duration)
});
```

- [ ] **Step 2: Run it — expect FAIL**

Run: `npx playwright test tests/integration/nova-temporal-group.spec.js --project=integration --reporter=list -g "t1 < t0 is valid"`

Expected: FAIL. `valid` is `false` because `#validateRange` still enforces ordering.

---

### Task A3: Add failing test for label-preferring validity message

**Files:**
- Modify: `tests/integration/nova-temporal-group.spec.js` (append to end of file)

- [ ] **Step 1: Add the test**

Append to `tests/integration/nova-temporal-group.spec.js`:

```javascript
test('range mode: child-invalid message uses slotted label text when present', async ({ page }) => {
  // The range fixture already slots <label slot="t0-label">Start</label>
  // Force t0 into an invalid state with min/max constraint
  await page.evaluate(() => {
    const t0 = document.querySelector('[slot="t0"]');
    t0.setAttribute('min', '2026-04-09T16:00:00Z');
    t0.value = '2026-04-09T14:00:00Z';
    t0.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForTimeout(100);
  const message = await page.evaluate(() => {
    const group = document.querySelector('nova-temporal-group');
    group.checkValidity();
    return group.validationMessage;
  });
  expect(message).toContain('Start');
  expect(message).not.toMatch(/\bt0\b/);
});

test('range mode: child-invalid message falls back to slot name when no label is slotted', async ({ page }) => {
  const message = await page.evaluate(() => {
    return new Promise((resolve) => {
      const group = document.createElement('nova-temporal-group');
      const t0 = document.createElement('nova-datetime');
      t0.slot = 't0';
      t0.setAttribute('min', '2026-04-09T16:00:00Z');
      t0.value = '2026-04-09T14:00:00Z';
      const t1 = document.createElement('nova-datetime');
      t1.slot = 't1';
      t1.value = '2026-04-09T18:00:00Z';
      group.append(t0, t1);
      document.body.append(group);
      requestAnimationFrame(() => {
        group.checkValidity();
        resolve(group.validationMessage);
      });
    });
  });
  expect(message).toContain('t0');
});
```

- [ ] **Step 2: Run — expect the first test to FAIL, second to PASS**

Run: `npx playwright test tests/integration/nova-temporal-group.spec.js --project=integration --reporter=list -g "child-invalid message"`

Expected:
- "uses slotted label text" — FAIL (current code produces `"Invalid input in t0"`, which contains `t0`, failing the `not.toMatch` assertion)
- "falls back to slot name" — PASS (already contains `t0`)

If the fallback case fails, that means the existing message format doesn't include the slot name — verify this before moving on. Current message (line 691 of `nova-temporal-group.js`): `` `Invalid input in ${name}` `` — it does include the name, so the fallback test should pass pre-implementation.

---

### Task A4: Implement §5

**Files:**
- Modify: `js/nova-temporal/nova-temporal-group.js`

- [ ] **Step 1: Remove the range-ordering call site in `#validateGroup`**

Delete the block at `js/nova-temporal/nova-temporal-group.js:708-712`:

```javascript
      // Check range (t0 <= t1) in range mode
      if (this.#inferredMode === "range") {
         const rangeResult = this.#validateRange();
         if (!rangeResult.valid) return rangeResult;
      }
```

Leave the surrounding code intact.

- [ ] **Step 2: Delete the `#validateRange` method**

Delete the entire method in `js/nova-temporal/nova-temporal-group.js:758-790`. The method starts at `#validateRange() {` and ends at the matching closing brace before `#validateMinMax() {`.

- [ ] **Step 3: Update the child-invalid message to prefer slotted labels**

Replace the current block in `#validateGroup` (lines 685-694):

```javascript
      // Check child validity
      for (const [name, el] of this.#slots) {
         if (name === "output") continue;
         if (el.validity && !el.validity.valid) {
            return {
               valid: false,
               flags: { customError: true },
               message: `Invalid input in ${name}`,
            };
         }
      }
```

With:

```javascript
      // Check child validity
      for (const [name, el] of this.#slots) {
         if (name === "output") continue;
         if (el.validity && !el.validity.valid) {
            const labelText = this.#getSlotLabelText(name);
            return {
               valid: false,
               flags: { customError: true },
               message: `Invalid input in ${labelText || name}`,
            };
         }
      }
```

- [ ] **Step 4: Add the `#getSlotLabelText` helper**

Add this method to the class in `nova-temporal-group.js`. Place it near `#getDefaultAriaLabel` (around line 516):

```javascript
   #getSlotLabelText(slotName) {
      const labelSlotName = `${slotName}-label`;
      for (const child of this.children) {
         if (child.getAttribute("slot") === labelSlotName) {
            const text = child.textContent?.trim();
            if (text) return text;
         }
      }
      return null;
   }
```

- [ ] **Step 5: Run Task A2 + A3 tests — expect PASS**

Run: `npx playwright test tests/integration/nova-temporal-group.spec.js --project=integration --reporter=list -g "t1 < t0 is valid|child-invalid message"`

Expected: all three tests PASS.

- [ ] **Step 6: Run the full group integration test file**

Run: `npx playwright test tests/integration/nova-temporal-group.spec.js --project=integration --reporter=list`

Expected: all tests PASS. If anything else broke, investigate — the change is narrow; breakage elsewhere is a signal, not noise.

---

### Task A5: Refresh visual baseline if needed

**Files:**
- Possibly update: `tests/visual/visual.spec.js-snapshots/11-deep-group-slots.html.png`

- [ ] **Step 1: Run the visual suite**

Run: `npx playwright test --project=visual --reporter=list`

- [ ] **Step 2: Review diffs**

If `11-deep-group-slots.html.png` fails, open the diff image in `test-results/` to inspect. The only expected visual change is: any group where `t1 < t0` previously had an `[invalid]` outline and now does not.

- [ ] **Step 3: Regenerate baseline if the diff is expected**

If and only if the diff matches the expected change, regenerate:

```bash
npx playwright test --project=visual --update-snapshots
```

Commit the updated baseline file in Task A6.

- [ ] **Step 4: If the diff is unexpected, stop and investigate**

Do not regenerate a baseline to hide a real regression.

---

### Task A6: Commit Part A

- [ ] **Step 1: Stage touched files**

```bash
git add js/nova-temporal/nova-temporal-group.js tests/integration/nova-temporal-group.spec.js
# If Task A1 Step 4 ran:
#   git add js/nova-temporal/nova-temporal.js
# If Task A5 Step 3 ran:
#   git add tests/visual/visual.spec.js-snapshots/
```

- [ ] **Step 2: Commit**

```bash
git commit -m "$(cat <<'EOF'
Remove range-ordering assumption from nova-temporal-group

§5 of the v1-preview DX fixes. Negative durations are legitimate
output for countdown and ops-grade use cases. Deletes #validateRange
and its call site; child-validity messages now prefer slotted label
text over raw slot names.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Part B — §6: Warn on malformed output slot

### Task B1: Write failing test — warn when `slot="output"` is not an `<output>` element

**Files:**
- Modify: `tests/integration/nova-temporal-group.spec.js` (append)

- [ ] **Step 1: Add the test**

Append to `tests/integration/nova-temporal-group.spec.js`:

```javascript
test('output slot: warns when slotted element is not <output>', async ({ page }) => {
  const warnings = [];
  page.on('console', (msg) => {
    if (msg.type() === 'warning') warnings.push(msg.text());
  });

  await page.evaluate(() => {
    return new Promise((resolve) => {
      const group = document.createElement('nova-temporal-group');
      const t0 = document.createElement('nova-datetime');
      t0.slot = 't0';
      t0.value = '2026-04-09T14:00:00Z';
      const t1 = document.createElement('nova-datetime');
      t1.slot = 't1';
      t1.value = '2026-04-09T15:00:00Z';
      const out = document.createElement('div');
      out.slot = 'output';
      const val = document.createElement('span');
      val.className = 'output-value';
      out.append(val);
      group.append(t0, t1, out);
      document.body.append(group);
      requestAnimationFrame(resolve);
    });
  });
  await page.waitForTimeout(50);

  const matching = warnings.filter(w => w.includes('[nova-temporal-group]') && w.includes('<output>'));
  expect(matching.length).toBe(1);
});
```

- [ ] **Step 2: Run — expect FAIL**

Run: `npx playwright test tests/integration/nova-temporal-group.spec.js --project=integration --reporter=list -g "not <output>"`

Expected: FAIL (no warning emitted today).

---

### Task B2: Write failing test — warn when `<output>` is missing `.output-value`

**Files:**
- Modify: `tests/integration/nova-temporal-group.spec.js` (append)

- [ ] **Step 1: Add the test**

```javascript
test('output slot: warns when <output> is missing .output-value descendant', async ({ page }) => {
  const warnings = [];
  page.on('console', (msg) => {
    if (msg.type() === 'warning') warnings.push(msg.text());
  });

  await page.evaluate(() => {
    return new Promise((resolve) => {
      const group = document.createElement('nova-temporal-group');
      const t0 = document.createElement('nova-datetime');
      t0.slot = 't0';
      t0.value = '2026-04-09T14:00:00Z';
      const t1 = document.createElement('nova-datetime');
      t1.slot = 't1';
      t1.value = '2026-04-09T15:00:00Z';
      const out = document.createElement('output');
      out.slot = 'output';
      const lbl = document.createElement('span');
      lbl.className = 'output-label';
      lbl.textContent = 'Duration';
      out.append(lbl);
      group.append(t0, t1, out);
      document.body.append(group);
      requestAnimationFrame(resolve);
    });
  });
  await page.waitForTimeout(50);

  const matching = warnings.filter(w => w.includes('[nova-temporal-group]') && w.includes('.output-value'));
  expect(matching.length).toBe(1);
});
```

- [ ] **Step 2: Run — expect FAIL**

Run: `npx playwright test tests/integration/nova-temporal-group.spec.js --project=integration --reporter=list -g "missing .output-value"`

Expected: FAIL.

---

### Task B3: Write failing test — no warn on well-formed or absent slot

**Files:**
- Modify: `tests/integration/nova-temporal-group.spec.js` (append)

- [ ] **Step 1: Add the tests**

```javascript
test('output slot: well-formed slot does not warn', async ({ page }) => {
  // Default fixture uses <output slot="output"><span class="output-label">…</span><span class="output-value"></span></output>
  const warnings = [];
  page.on('console', (msg) => {
    if (msg.type() === 'warning') warnings.push(msg.text());
  });

  await page.goto('/tests/fixtures/nova-temporal-group-range.html');
  await page.waitForFunction(() => customElements.get('nova-temporal-group') !== undefined);
  await page.waitForTimeout(100);

  const matching = warnings.filter(w => w.includes('[nova-temporal-group]') && (w.includes('<output>') || w.includes('.output-value')));
  expect(matching.length).toBe(0);
});

test('output slot: absent slot does not warn (headless configuration)', async ({ page }) => {
  const warnings = [];
  page.on('console', (msg) => {
    if (msg.type() === 'warning') warnings.push(msg.text());
  });

  await page.evaluate(() => {
    return new Promise((resolve) => {
      const group = document.createElement('nova-temporal-group');
      const t0 = document.createElement('nova-datetime');
      t0.slot = 't0';
      t0.value = '2026-04-09T14:00:00Z';
      const t1 = document.createElement('nova-datetime');
      t1.slot = 't1';
      t1.value = '2026-04-09T15:00:00Z';
      group.append(t0, t1);
      document.body.append(group);
      requestAnimationFrame(resolve);
    });
  });
  await page.waitForTimeout(50);

  const matching = warnings.filter(w => w.includes('[nova-temporal-group]') && (w.includes('<output>') || w.includes('.output-value')));
  expect(matching.length).toBe(0);
});
```

- [ ] **Step 2: Run — expect PASS**

Run: `npx playwright test tests/integration/nova-temporal-group.spec.js --project=integration --reporter=list -g "well-formed slot|absent slot"`

Expected: PASS (no warnings fire today, and no warning code is being added yet).

---

### Task B4: Write failing test — warn fires at most once per distinct element

**Files:**
- Modify: `tests/integration/nova-temporal-group.spec.js` (append)

- [ ] **Step 1: Add the test**

```javascript
test('output slot: warn fires at most once per assigned element across re-validations', async ({ page }) => {
  const warnings = [];
  page.on('console', (msg) => {
    if (msg.type() === 'warning') warnings.push(msg.text());
  });

  await page.evaluate(() => {
    return new Promise((resolve) => {
      const group = document.createElement('nova-temporal-group');
      const t0 = document.createElement('nova-datetime');
      t0.slot = 't0';
      t0.value = '2026-04-09T14:00:00Z';
      const t1 = document.createElement('nova-datetime');
      t1.slot = 't1';
      t1.value = '2026-04-09T15:00:00Z';
      const out = document.createElement('output');
      out.slot = 'output';
      // intentionally missing .output-value
      group.append(t0, t1, out);
      document.body.append(group);
      requestAnimationFrame(() => {
        // Trigger another slot rebuild by mutating a child
        t0.value = '2026-04-09T13:00:00Z';
        t0.dispatchEvent(new Event('input', { bubbles: true }));
        setTimeout(resolve, 50);
      });
    });
  });
  await page.waitForTimeout(50);

  const matching = warnings.filter(w => w.includes('[nova-temporal-group]') && w.includes('.output-value'));
  expect(matching.length).toBe(1);
});
```

- [ ] **Step 2: Run — expect FAIL**

Run: `npx playwright test tests/integration/nova-temporal-group.spec.js --project=integration --reporter=list -g "at most once"`

Expected: FAIL (no warning code exists; will be part of B5 implementation).

---

### Task B5: Implement the output-slot validation

**Files:**
- Modify: `js/nova-temporal/nova-temporal-group.js`

- [ ] **Step 1: Add instance state for warning tracking**

In the class private fields declaration block (near the top of the class, alongside `#temporalSlots`, `#slots`, etc.), add:

```javascript
   #warnedOutputElement = null; // WeakRef-not-needed: reset when slot assignment changes
```

- [ ] **Step 2: Add the validation helper**

Add a private method near `#updateOutput`:

```javascript
   #validateOutputSlotShape() {
      const out = this.#slots.get("output");
      if (!out) {
         this.#warnedOutputElement = null;
         return;
      }
      if (this.#warnedOutputElement === out) return;

      const id = this.id ? ` #${this.id}` : "";
      if (out.tagName !== "OUTPUT") {
         console.warn(
            `[nova-temporal-group]${id}: slot="output" should be an <output> element (got <${out.tagName.toLowerCase()}>) — native form semantics and assistive-tech announcement depend on it.`,
         );
         this.#warnedOutputElement = out;
         return;
      }
      if (!out.querySelector(".output-value")) {
         console.warn(
            `[nova-temporal-group]${id}: slot="output" is missing a .output-value descendant; the computed value will overwrite sibling content. Add <span class="output-value"></span> inside the <output>.`,
         );
         this.#warnedOutputElement = out;
         return;
      }
      // Well-formed — remember so we don't warn later if unchanged
      this.#warnedOutputElement = out;
   }
```

- [ ] **Step 3: Wire the check into `#onSlotChange`**

Insert the validation call after `this.#discoverSlots()` and before `#computeOutputValue()`. In the current `#onSlotChange` (around line 458):

```javascript
   #onSlotChange = () => {
      const oldOrder = [...this.#slotOrder];
      this.#discoverSlots();

      const orderChanged =
         oldOrder.length !== this.#slotOrder.length ||
         oldOrder.some((name, i) => name !== this.#slotOrder[i]);

      if (orderChanged) {
         this.#buildSlots();
      }

      this.#suppressChildFocusRings();
      this.#checkTypeCompatibility();
      this.#validateOutputSlotShape();  // ← add this line
      const outputValue = this.#computeOutputValue();
      this.#updateOutput(outputValue);
      this.#syncFormValue(outputValue);
   };
```

- [ ] **Step 4: Run Part B tests — expect all PASS**

Run: `npx playwright test tests/integration/nova-temporal-group.spec.js --project=integration --reporter=list -g "output slot"`

Expected: all five Part B tests PASS.

- [ ] **Step 5: Run full group integration test file**

Run: `npx playwright test tests/integration/nova-temporal-group.spec.js --project=integration --reporter=list`

Expected: all tests PASS, including unchanged pre-existing ones.

---

### Task B6: Commit Part B

- [ ] **Step 1: Stage and commit**

```bash
git add js/nova-temporal/nova-temporal-group.js tests/integration/nova-temporal-group.spec.js
git commit -m "$(cat <<'EOF'
Warn on malformed output slot in nova-temporal-group

§6 of the v1-preview DX fixes. Emits a one-time console.warn when the
slotted "output" element is not an <output> tag, or when the <output>
lacks a .output-value descendant. Well-formed slots and the headless
(no slot) configuration produce no warnings. Warning state resets when
the slot assignment changes.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Part C — §7: Remove CSS sync tooling

### Task C1: Delete the tooling files

**Files:**
- Delete: `scripts/css-sync.js`
- Delete: `scripts/css-sync/lib.js`
- Delete: `scripts/css-sync/` (now empty)
- Delete: `tests/scripts/css-sync.test.js`
- Delete: `tests/scripts/` (if now empty — verify with `ls tests/scripts`)

- [ ] **Step 1: Remove files**

```bash
rm scripts/css-sync.js
rm scripts/css-sync/lib.js
rmdir scripts/css-sync
rm tests/scripts/css-sync.test.js
```

- [ ] **Step 2: Check whether `tests/scripts/` is empty**

```bash
ls tests/scripts/
```

If empty: `rmdir tests/scripts`. If it contains other files: leave it.

---

### Task C2: Update `package.json` and regenerate lockfile

**Files:**
- Modify: `package.json`
- Modify: `package-lock.json` (regenerated)

- [ ] **Step 1: Remove npm scripts and postcss dependency**

Edit `package.json` to remove these lines:

```json
    "css-sync:lint": "node scripts/css-sync.js --lint",
    "css-sync:update": "node scripts/css-sync.js --update"
```

And remove the `postcss` entry from `dependencies`:

```json
  "dependencies": {
    "postcss": "^8.5.9"
  }
```

After removal, `dependencies` should be empty or absent. If empty, either keep it as `"dependencies": {}` or remove the key entirely — match whatever `npm install` produces.

- [ ] **Step 2: Regenerate the lockfile**

```bash
npm install
```

This updates `package-lock.json` to drop postcss and its transitive deps.

- [ ] **Step 3: Verify postcss is gone from `node_modules`**

```bash
ls node_modules/ | grep postcss || echo "postcss removed"
```

Expected: `postcss removed`. If the directory still exists, run `rm -rf node_modules && npm install` to force a clean state.

---

### Task C3: Convert `@native-equivalent` annotations to plain breadcrumbs

**Files:**
- Modify: `js/nova-stylesheets.js`
- Modify: `js/nova-temporal/nova-segment-input-base.js`
- Modify: `js/nova-temporal/nova-temporal-group.js`

For each file: replace every comment matching `/* @native-equivalent: <selector> — <file> */` with `/* mirrors <selector> in <file> */`. Same line position, same selector and filename, just different prefix. Also remove any file-level comments that describe the `@native-equivalent` format or reference the tooling.

- [ ] **Step 1: `js/nova-stylesheets.js` — rewrite the file-level header**

Replace lines 15-42 (the "CSS Mapping Contract" block, everything between the opening `*` line before "── CSS Mapping Contract ──" and the closing `*/` that ends the header) with the text below. The concrete example in the "Rules that mirror…" sentence cannot include a literal `*/` (that would terminate the outer block comment), so the example is quoted inline instead:

```javascript
 * ── Shadow / Page CSS Duplication ─────────────────────────────────────────────
 *
 * Shadow DOM components cannot inherit structural CSS rules from the page —
 * only custom property values cross the boundary. Visual states that exist in
 * both places (nova-form-controls.css for native elements, this file and each
 * component's local sheet for shadow DOM) are duplicated by hand.
 *
 * Rules that mirror a page-level counterpart are marked with a plain inline
 * comment of the form: "mirrors <selector> in <file>".
 *
 * Drift prevention is deferred to post-v1. See
 * docs/superpowers/specs/2026-04-23-css-drift-prevention-deferred.md
 * for the design notes.
 *
 * What lives in novaInputStatesSheet:
 *   Host-level cursor and interaction states that are identical across all
 *   Nova input-like components.
 *
 * What lives in each component's local sheet:
 *   Visual chrome (border, background, color on disabled/hover/focus) —
 *   because some components style :host directly, others style an inner
 *   wrapper element.
 */
```

- [ ] **Step 2: `js/nova-stylesheets.js` — convert the two annotations**

Replace (around line 101):
```
  /* @native-equivalent: .nova-input:disabled — nova-form-controls.css */
```
with:
```
  /* mirrors .nova-input:disabled in nova-form-controls.css */
```

Replace (around line 107):
```
  /* @native-equivalent: .nova-input:read-only — nova-form-controls.css */
```
with:
```
  /* mirrors .nova-input:read-only in nova-form-controls.css */
```

- [ ] **Step 3: `js/nova-temporal/nova-segment-input-base.js` — remove obsolete comment and convert annotations**

Delete line 27 (the explanatory comment `// Visual chrome rules are annotated @native-equivalent pointing to their…`).

Replace the three `/* @native-equivalent: <selector> — nova-form-controls.css */` comments (around lines 91, 106, 120) with `/* mirrors <selector> in nova-form-controls.css */` equivalents. Use the exact selectors from the originals.

- [ ] **Step 4: `js/nova-temporal/nova-temporal-group.js` — remove obsolete comment and convert annotations**

Delete line 67 (same explanatory comment as above).

Replace the three `/* @native-equivalent: <selector> — nova-form-controls.css */` comments (around lines 89, 95, 109) with `/* mirrors <selector> in nova-form-controls.css */` equivalents.

- [ ] **Step 5: Verify no `@native-equivalent` references remain**

Run the Grep tool or:

```bash
grep -rn "@native-equivalent" js/ css/ || echo "all annotations removed"
```

Expected: `all annotations removed`. If any remain, convert them using the same pattern.

---

### Task C4: Run the full test suite

- [ ] **Step 1: Unit + integration**

Run: `npx playwright test --project=unit --project=integration --reporter=list`

Expected: all tests PASS. The deleted `tests/scripts/css-sync.test.js` is no longer discovered; Playwright's glob doesn't match the `tests/scripts/` path under any project, so this is a non-event in the test count.

- [ ] **Step 2: Visual**

Run: `npx playwright test --project=visual --reporter=list`

Expected: all tests PASS, no diffs. The shadow CSS strings are unchanged (only comments were touched), so visual output is bit-identical.

- [ ] **Step 3: If any test fails, stop and investigate**

Do not force-skip or regenerate baselines to hide a failure. The change is comments-only for production code; failure indicates either a mistake in the comment conversion (syntactically malformed comment) or an unrelated flake.

---

### Task C5: Commit Part C

- [ ] **Step 1: Stage touched and deleted files**

```bash
git add -u scripts/ tests/scripts/ package.json package-lock.json js/nova-stylesheets.js js/nova-temporal/nova-segment-input-base.js js/nova-temporal/nova-temporal-group.js
# -u picks up deletions; verify with:
git status
```

Make sure staged changes include:
- Deletions: `scripts/css-sync.js`, `scripts/css-sync/lib.js`, `tests/scripts/css-sync.test.js`
- Modifications: `package.json`, `package-lock.json`, three JS files

- [ ] **Step 2: Commit**

```bash
git commit -m "$(cat <<'EOF'
Remove css-sync tooling and @native-equivalent annotations

§7 of the v1-preview DX fixes. The lint-and-patch approach needs a
rethink before it earns its maintenance cost; deferring the full
design to post-v1 (see
docs/superpowers/specs/2026-04-23-css-drift-prevention-deferred.md).

Deletes scripts/css-sync/, the css-sync:* npm scripts, the postcss
dependency, and the tool's test file. Converts machine-readable
@native-equivalent annotations to plain-text breadcrumbs so the
information survives for the next attempt.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Post-plan verification

After all three parts land:

- [ ] Run the full suite one more time: `npm test`
- [ ] Spot-check `git log --oneline -5` — three new commits, one per part
- [ ] Confirm the helper-friction demo still loads: open `demos/temporal/helper-friction.html` in a browser; interact with the inputs; scenarios still render as expected (§1 is untouched in this plan)
- [ ] Confirm the range-mode demo fixture still looks correct: open `tests/fixtures/nova-temporal-group-range.html`; set `t1` earlier than `t0`; the group should render a negative duration and remain in the valid state

## Scope reminders

This plan does NOT:
- Touch §1 (helper dialect mismatch) — deferred, triage at `docs/superpowers/specs/2026-04-23-helper-dialect-triage.md`
- Touch README files — explicitly out of scope per the design doc
- Add semantic slot aliases (`slot="start"` / `slot="end"`) — deferred
- Rebuild ordering validation behind an opt-in attribute — deferred to post-v1
- Add any v2 wishlist features
