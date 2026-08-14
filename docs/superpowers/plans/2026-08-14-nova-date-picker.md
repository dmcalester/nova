# nova-date-picker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `<nova-date-picker>`, a keyboard-navigable calendar grid backed by `Temporal.PlainDate`, usable standalone or bidirectionally synced to a `<nova-input-date>` field.

**Architecture:** A shadow-DOM custom element extending `HTMLElement` directly (matching the `nova-clock` / `nova-elapsed` precedent — it is a display/interaction component, not a segmented text input, so it does NOT extend `NovaSegmentInputBase` / `NovaTemporalInputBase`). It is deliberately **not form-associated**: when paired via `for`, the referenced `nova-input-date` remains the form field. The grid renders 42 day cells (6 fixed weeks) as a CSS Grid with ARIA grid roles, and holds three pieces of state: the selected date, the displayed month, and the roving-focus date.

**Tech Stack:** Vanilla JS (ES modules, no build step), Custom Elements v1, Shadow DOM, Constructable Stylesheets, `Temporal`, CSS Grid, Playwright.

**Spec:** `docs/superpowers/specs/2026-08-14-nova-date-picker-design.md`

## Global Constraints

- **No TypeScript, no transpile step.** Plain ES modules loaded directly by the browser. Types via JSDoc only.
- **Indentation: 3 spaces** in `js/` files — match the surrounding files exactly.
- **Tag name:** `nova-date-picker`. **Class name:** `NovaDatePicker`. **File:** `js/nova-temporal/nova-date-picker.js`.
- **Not form-associated.** No `name` attribute, no `ElementInternals`, no `FormData` participation, no `validity`. Do not add them.
- **Canonical value type is `Temporal.PlainDate`.** Never `Instant`, never `PlainDateTime`, never a zoned type. This component has no zone awareness in this iteration.
- **"Today" is always the UTC calendar day:** `Temporal.Now.plainDateISO("UTC")`. Never local time. (`nowUTC()` does NOT exist — it was removed in the `zoned` migration.)
- **Value string format is always `"YYYY-MM-DD"`** (via `plainDate.toString()`), regardless of the `format` display attribute.
- **Deferred, do NOT build:** popover/anchor positioning, trigger button, `<dialog>` month-year jump, zone awareness, range selection, arbitrary disabled-date lists, `nova-input-duration` / `nova-input-temporal-group` pairing.
- **Spec deviation (intentional):** the spec named `css/components/nova-date-picker.css`. That is wrong for a shadow-DOM component — a light-DOM stylesheet cannot reach into the shadow root. Styles live in an inline `CSSStyleSheet` inside the JS file, adopted via `createNovaStyleSheets(sheet)`, exactly as `nova-clock.js` does. `css/components/nova-card.css` is a light-DOM class component and is not the right precedent.

### Verified codebase APIs (use these exactly)

| API | Import from | Signature / behavior |
|---|---|---|
| `parseAnyDate(str)` | `./nova-temporal.js` | → `Temporal.PlainDate \| null`. Accepts BOTH `"2026-02-09"` and ordinal `"2026-040"`. Returns a real PlainDate, not a record. Never throws. |
| `parseCalendarDate(str)` | `./nova-temporal.js` | → `{year, month, day} \| null` (a plain record, NOT a PlainDate). Only accepts `"YYYY-MM-DD"`. |
| `reportNovaError(target, code, message, info)` | `./nova-temporal-errors.js` | Dispatches a bubbling `nova-error` event and logs by env. |
| `createNovaStyleSheets(componentSheet)` | `../nova-stylesheets.js` | → `CSSStyleSheet[]` for `shadowRoot.adoptedStyleSheets`. Use this one (NOT `createNovaInputStyleSheets`, which is for form-associated inputs). |

### Verified event behavior of `nova-input-date` (drives Task 6)

Confirmed by reading `js/nova-segment-input-base.js`:

- Keyboard editing (arrows, digits, Backspace) → `#syncAndNotify()` → fires **`input`** only, NOT `change`.
- Paste → fires **`change`** (lines 1049, 1077).
- Programmatic `el.value = "..."` → fires **NEITHER** event (setter at line 377 does not dispatch).

Consequences the implementation depends on:
1. The picker MUST listen for both `input` and `change` on the paired input, or keyboard edits will be missed.
2. The picker writing back via `.value =` cannot cause a feedback loop, because that path is silent. A `#syncing` guard is still included as defense-in-depth against future changes to the base class.

---

## File Structure

| File | Status | Responsibility |
|---|---|---|
| `js/nova-temporal/nova-date-picker.js` | Create | The entire component: state, grid math, render, keyboard, `for` binding, inline stylesheet. Single file, matching how `nova-clock.js` / `nova-elapsed.js` are organized. |
| `js/nova-temporal/index.js` | Modify | Add the `NovaDatePicker` export. |
| `tests/fixtures/nova-date-picker.html` | Create | Playwright fixture with the element in several configurations. |
| `tests/integration/nova-date-picker.spec.js` | Create | All integration tests. |
| `docs/temporal/dev.html` | Modify | Add a labeled playground instance (dark + light sections). |
| `js/nova-temporal/README.md` | Modify | Component docs section, components table row, files table row. |

Grid math (`buildMonthGrid`, weekday headers) lives as module-level pure functions in the component file rather than in `nova-temporal.js`. Rationale: they are view concerns specific to this component, and `nova-temporal.js` is the shared *parsing/formatting/arithmetic* utility module. If a second component ever needs month-grid math, promote it then.

---

## Task 1: Element skeleton, value contract, and month grid rendering

**Files:**
- Create: `js/nova-temporal/nova-date-picker.js`
- Create: `tests/fixtures/nova-date-picker.html`
- Create: `tests/integration/nova-date-picker.spec.js`

**Interfaces:**
- Consumes: `parseAnyDate` from `./nova-temporal.js`; `createNovaStyleSheets` from `../nova-stylesheets.js`.
- Produces: `class NovaDatePicker extends HTMLElement`, registered as `nova-date-picker`. Public: `get/set value` (string `"YYYY-MM-DD"` or `""`), `get/set temporal` (`Temporal.PlainDate|null`). Module-level pure function `buildMonthGrid(yearMonth, weekStart)` → `Temporal.PlainDate[]` of exactly 42 entries. Shadow DOM contract later tasks depend on: `.month-label` (text), `[role="grid"]`, `[role="gridcell"][data-date="YYYY-MM-DD"]`, `.nav-prev`, `.nav-next`.

- [ ] **Step 1: Write the failing test**

Create `tests/fixtures/nova-date-picker.html`:

```html
<!doctype html>
<html><head>
  <meta charset="utf-8">
  <link rel="stylesheet" href="/css/nova-tokens.css">
  <link rel="stylesheet" href="/css/nova-colors.css">
  <link rel="stylesheet" href="/css/nova-form-controls.css">
  <script type="module" src="/js/nova-temporal/nova-input-date.js"></script>
  <script type="module" src="/js/nova-temporal/nova-date-picker.js"></script>
</head><body>
  <nova-date-picker id="el" value="2026-02-09"></nova-date-picker>
  <nova-date-picker id="el-empty"></nova-date-picker>
  <nova-date-picker id="el-sunday" value="2026-02-09" week-start="sunday"></nova-date-picker>
</body></html>
```

Create `tests/integration/nova-date-picker.spec.js`:

```js
import { test, expect } from '../helpers/coverage.js';

const getVal = (page, sel = '#el') =>
  page.evaluate((s) => document.querySelector(s).value, sel);
const getTemporal = (page, sel = '#el') =>
  page.evaluate((s) => document.querySelector(s).temporal?.toString() ?? null, sel);
const cellDates = (page, sel = '#el') =>
  page.evaluate((s) => [...document.querySelector(s).shadowRoot
    .querySelectorAll('[role="gridcell"]')].map((c) => c.dataset.date), sel);
const monthLabel = (page, sel = '#el') =>
  page.evaluate((s) => document.querySelector(s).shadowRoot
    .querySelector('.month-label').textContent, sel);

test.beforeEach(async ({ page }) => {
  await page.goto('/tests/fixtures/nova-date-picker.html');
  await page.waitForFunction(() => customElements.get('nova-date-picker') !== undefined);
});

test('initial value round-trips through .value', async ({ page }) => {
  expect(await getVal(page)).toBe('2026-02-09');
});

test('initial value round-trips through .temporal', async ({ page }) => {
  expect(await getTemporal(page)).toBe('2026-02-09');
});

test('empty picker reports empty value and null temporal', async ({ page }) => {
  expect(await getVal(page, '#el-empty')).toBe('');
  expect(await getTemporal(page, '#el-empty')).toBe(null);
});

test('grid renders exactly 42 cells', async ({ page }) => {
  expect((await cellDates(page)).length).toBe(42);
});

test('monday-start grid for Feb 2026 begins on 2026-01-26', async ({ page }) => {
  // 2026-02-01 is a Sunday (dayOfWeek 7). Monday-start => back up 6 days.
  const cells = await cellDates(page);
  expect(cells[0]).toBe('2026-01-26');
  expect(cells[41]).toBe('2026-03-08');
});

test('sunday-start grid for Feb 2026 begins on 2026-02-01', async ({ page }) => {
  // 2026-02-01 is a Sunday, so a Sunday-start grid needs no lead-in.
  const cells = await cellDates(page, '#el-sunday');
  expect(cells[0]).toBe('2026-02-01');
});

test('month label shows the viewed month and year', async ({ page }) => {
  expect(await monthLabel(page)).toBe('February 2026');
});

test('setting .value to another month moves the view', async ({ page }) => {
  await page.evaluate(() => { document.querySelector('#el').value = '2026-07-04'; });
  expect(await monthLabel(page)).toBe('July 2026');
  expect(await getVal(page)).toBe('2026-07-04');
});

test('setting .value to empty string clears selection', async ({ page }) => {
  await page.evaluate(() => { document.querySelector('#el').value = ''; });
  expect(await getVal(page)).toBe('');
  expect(await getTemporal(page)).toBe(null);
});

test('unparseable value attribute leaves value empty and fires nova-error', async ({ page }) => {
  const r = await page.evaluate(async () => {
    const errors = [];
    document.addEventListener('nova-error', (e) => errors.push(e.detail.code));
    const el = document.createElement('nova-date-picker');
    el.setAttribute('value', 'not-a-date');
    document.body.append(el);
    await new Promise((r) => requestAnimationFrame(r));
    return { value: el.value, errors };
  });
  expect(r.value).toBe('');
  expect(r.errors).toContain('invalid-value');
});

test('.temporal setter accepts a PlainDate', async ({ page }) => {
  await page.evaluate(() => {
    document.querySelector('#el').temporal = Temporal.PlainDate.from('2027-12-25');
  });
  expect(await getVal(page)).toBe('2027-12-25');
});

test('.temporal setter rejects a non-PlainDate', async ({ page }) => {
  const r = await page.evaluate(() => {
    try {
      document.querySelector('#el').temporal = Temporal.Instant.from('2026-02-09T00:00:00Z');
      return { threw: false };
    } catch (e) {
      return { threw: true, name: e.constructor.name };
    }
  });
  expect(r.threw).toBe(true);
  expect(r.name).toBe('TypeError');
});

test('ordinal string is accepted by the value setter and normalized', async ({ page }) => {
  await page.evaluate(() => { document.querySelector('#el').value = '2026-040'; });
  expect(await getVal(page)).toBe('2026-02-09');
});

test('next-month button advances the view without changing the value', async ({ page }) => {
  await page.evaluate(() => {
    document.querySelector('#el').shadowRoot.querySelector('.nav-next').click();
  });
  expect(await monthLabel(page)).toBe('March 2026');
  expect(await getVal(page)).toBe('2026-02-09');
});

test('prev-month button rewinds the view without changing the value', async ({ page }) => {
  await page.evaluate(() => {
    document.querySelector('#el').shadowRoot.querySelector('.nav-prev').click();
  });
  expect(await monthLabel(page)).toBe('January 2026');
  expect(await getVal(page)).toBe('2026-02-09');
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx playwright test tests/integration/nova-date-picker.spec.js --project=integration`
Expected: FAIL — every test times out in `beforeEach` waiting for `customElements.get('nova-date-picker')`, because the module does not exist yet.

- [ ] **Step 3: Write the implementation**

Create `js/nova-temporal/nova-date-picker.js`:

```js
/**
 * <nova-date-picker> — Calendar grid for picking a single date.
 *
 * Backed by Temporal.PlainDate. Usable standalone, or bidirectionally synced
 * to a <nova-input-date> via the `for` attribute.
 *
 * Not form-associated: when paired via `for`, the referenced input remains the
 * form field. This component is a view/controller on top of it.
 *
 * Attributes:
 *   value      — selected date, "YYYY-MM-DD" (ordinal "YYYY-DDD" also accepted on input)
 *   for        — id of a <nova-input-date> to sync with
 *   format     — "gregorian" (default) | "ordinal" | "both"
 *   week-start — "monday" (default) | "sunday"
 *   min        — earliest selectable date
 *   max        — latest selectable date
 *   hotkeys    — enables `n` (jump to today)
 *   disabled   — grid is inert
 *   readonly   — grid is navigable but selection cannot change
 */

import { createNovaStyleSheets } from "../nova-stylesheets.js";
import { parseAnyDate } from "./nova-temporal.js";
import { reportNovaError } from "./nova-temporal-errors.js";

const MONTH_NAMES = [
   "January", "February", "March", "April", "May", "June",
   "July", "August", "September", "October", "November", "December",
];

// Index 0 = Monday, matching Temporal's dayOfWeek (1=Mon … 7=Sun) minus one.
const WEEKDAY_ABBR = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const WEEKDAY_FULL = [
   "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday",
];

/** Always render 6 weeks so the grid never changes height between months. */
const GRID_CELLS = 42;

const pickerSheet = new CSSStyleSheet();
pickerSheet.replaceSync(`
  :host {
    display: inline-block;
    font-family: var(--input-font-family);
    font-variant-numeric: tabular-nums slashed-zero;
    color: var(--input-text-color);
  }

  :host([disabled]) {
    opacity: 0.5;
    pointer-events: none;
  }

  .header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding-block-end: 0.5rem;
  }

  .month-label {
    font-weight: 600;
  }

  .nav-prev,
  .nav-next {
    font: inherit;
    color: inherit;
    background: none;
    border: 1px solid var(--input-border-color, currentColor);
    border-radius: 0.25rem;
    cursor: pointer;
    padding-inline: 0.5rem;
  }

  [role="grid"] {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    gap: 2px;
  }

  /* Rows exist for ARIA correctness (grid > row > gridcell) but must not
     create a layout box, or they'd break the 7-column grid above. */
  [role="row"] {
    display: contents;
  }

  [role="columnheader"] {
    text-align: center;
    font-size: 0.75em;
    opacity: 0.7;
    padding-block: 0.25rem;
  }

  [role="gridcell"] {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-inline-size: 2.25rem;
    min-block-size: 2.25rem;
    border-radius: 0.25rem;
    cursor: pointer;
    user-select: none;
  }

  [role="gridcell"]:focus-visible {
    outline: 2px solid var(--input-focus-color, currentColor);
    outline-offset: -2px;
  }

  .outside {
    opacity: 0.4;
  }

  .doy {
    font-size: 0.625em;
    opacity: 0.7;
    line-height: 1;
  }
`);

/**
 * Build the 42 dates shown for a month view.
 *
 * @param {Temporal.PlainYearMonth} yearMonth
 * @param {"monday"|"sunday"} weekStart
 * @returns {Temporal.PlainDate[]} exactly 42 consecutive dates
 */
export function buildMonthGrid(yearMonth, weekStart) {
   const first = yearMonth.toPlainDate({ day: 1 });
   // Temporal dayOfWeek: 1=Monday … 7=Sunday.
   const startDow = weekStart === "sunday" ? 7 : 1;
   let lead = first.dayOfWeek - startDow;
   if (lead < 0) lead += 7;
   const gridStart = first.subtract({ days: lead });
   const cells = [];
   for (let i = 0; i < GRID_CELLS; i++) {
      cells.push(gridStart.add({ days: i }));
   }
   return cells;
}

/**
 * Weekday header labels ordered for the given week start.
 *
 * @param {"monday"|"sunday"} weekStart
 * @returns {{abbr: string, full: string}[]}
 */
export function weekdayHeaders(weekStart) {
   const order = weekStart === "sunday" ? [6, 0, 1, 2, 3, 4, 5] : [0, 1, 2, 3, 4, 5, 6];
   return order.map((i) => ({ abbr: WEEKDAY_ABBR[i], full: WEEKDAY_FULL[i] }));
}

export class NovaDatePicker extends HTMLElement {
   static get observedAttributes() {
      return ["value", "week-start"];
   }

   /** @type {Temporal.PlainDate|null} */
   #value = null;
   /** @type {Temporal.PlainYearMonth} */
   #view;
   #grid;
   #monthLabel;

   constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this.shadowRoot.adoptedStyleSheets = createNovaStyleSheets(pickerSheet);

      const header = document.createElement("div");
      header.className = "header";

      const prev = document.createElement("button");
      prev.type = "button";
      prev.className = "nav-prev";
      prev.textContent = "‹";
      prev.setAttribute("aria-label", "Previous month");
      prev.addEventListener("click", () => this.#shiftView({ months: -1 }));

      this.#monthLabel = document.createElement("span");
      this.#monthLabel.className = "month-label";
      this.#monthLabel.setAttribute("aria-live", "polite");

      const next = document.createElement("button");
      next.type = "button";
      next.className = "nav-next";
      next.textContent = "›";
      next.setAttribute("aria-label", "Next month");
      next.addEventListener("click", () => this.#shiftView({ months: 1 }));

      header.append(prev, this.#monthLabel, next);

      this.#grid = document.createElement("div");
      this.#grid.setAttribute("role", "grid");

      this.shadowRoot.append(header, this.#grid);

      this.#view = Temporal.Now.plainDateISO("UTC").toPlainYearMonth();
   }

   connectedCallback() {
      this.#readValueAttribute();
      this.#render();
   }

   attributeChangedCallback(name, oldVal, newVal) {
      if (oldVal === newVal) return;
      if (name === "value") {
         this.#readValueAttribute();
         this.#render();
      } else if (name === "week-start") {
         this.#render();
      }
   }

   /** @returns {"monday"|"sunday"} */
   get weekStart() {
      return this.getAttribute("week-start") === "sunday" ? "sunday" : "monday";
   }

   /** @returns {string} "YYYY-MM-DD", or "" when nothing is selected */
   get value() {
      return this.#value ? this.#value.toString() : "";
   }

   /** @param {string} v */
   set value(v) {
      this.#setValue(v);
      this.#render();
   }

   /** @returns {Temporal.PlainDate|null} */
   get temporal() {
      return this.#value;
   }

   /** @param {Temporal.PlainDate|null} t */
   set temporal(t) {
      if (t == null) {
         this.#value = null;
         this.#render();
         return;
      }
      if (!(t instanceof Temporal.PlainDate)) {
         const got = t?.constructor?.name ?? typeof t;
         throw new TypeError(
            `nova-date-picker.temporal: expected Temporal.PlainDate or null, got ${got}`,
         );
      }
      this.#value = t;
      this.#view = t.toPlainYearMonth();
      this.#render();
   }

   /**
    * Parse and store a value string. Empty clears; unparseable reports and clears.
    * Does not render — callers render.
    *
    * @param {string} v
    */
   #setValue(v) {
      if (v === "" || v == null) {
         this.#value = null;
         return;
      }
      const pd = parseAnyDate(String(v).trim());
      if (!pd) {
         this.#value = null;
         reportNovaError(
            this,
            "invalid-value",
            `nova-date-picker: cannot parse "${v}" as a date`,
            { value: v },
         );
         return;
      }
      this.#value = pd;
      this.#view = pd.toPlainYearMonth();
   }

   #readValueAttribute() {
      this.#setValue(this.getAttribute("value") || "");
   }

   /** @param {{months?: number, years?: number}} delta */
   #shiftView(delta) {
      this.#view = this.#view.add(delta);
      this.#render();
   }

   #renderWeekdayHeader() {
      const row = document.createElement("div");
      row.setAttribute("role", "row");
      for (const { abbr, full } of weekdayHeaders(this.weekStart)) {
         const cell = document.createElement("span");
         cell.setAttribute("role", "columnheader");
         cell.setAttribute("aria-label", full);
         cell.textContent = abbr;
         row.appendChild(cell);
      }
      this.#grid.appendChild(row);
   }

   /**
    * Fill a day cell's contents. Overridden in behavior by the `format`
    * attribute in a later task; gregorian-only for now.
    *
    * @param {HTMLElement} cell
    * @param {Temporal.PlainDate} date
    */
   #fillCell(cell, date) {
      cell.textContent = String(date.day);
   }

   #render() {
      this.#grid.replaceChildren();
      this.#renderWeekdayHeader();

      this.#monthLabel.textContent =
         `${MONTH_NAMES[this.#view.month - 1]} ${this.#view.year}`;

      const selected = this.#value ? this.#value.toString() : null;
      const dates = buildMonthGrid(this.#view, this.weekStart);

      for (let week = 0; week < 6; week++) {
         const row = document.createElement("div");
         row.setAttribute("role", "row");
         for (let d = 0; d < 7; d++) {
            const date = dates[week * 7 + d];
            const iso = date.toString();
            const cell = document.createElement("div");
            cell.setAttribute("role", "gridcell");
            cell.dataset.date = iso;
            if (date.month !== this.#view.month) cell.classList.add("outside");
            if (selected === iso) cell.setAttribute("aria-selected", "true");
            this.#fillCell(cell, date);
            row.appendChild(cell);
         }
         this.#grid.appendChild(row);
      }
   }
}

customElements.define("nova-date-picker", NovaDatePicker);
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx playwright test tests/integration/nova-date-picker.spec.js --project=integration`
Expected: PASS — 15 tests.

- [ ] **Step 5: Commit**

```bash
git add js/nova-temporal/nova-date-picker.js tests/fixtures/nova-date-picker.html tests/integration/nova-date-picker.spec.js
git commit -m "feat(nova-temporal): add nova-date-picker calendar grid skeleton"
```

---

## Task 2: Mouse selection and the `change` event

**Files:**
- Modify: `js/nova-temporal/nova-date-picker.js`
- Modify: `tests/integration/nova-date-picker.spec.js`

**Interfaces:**
- Consumes: Task 1's `#value`, `#render()`, `[role="gridcell"][data-date]` DOM contract.
- Produces: a bubbling, composed `change` Event fired on user commit only. Private `#commit(date)` used by Task 3's keyboard handler.

- [ ] **Step 1: Write the failing test**

Append to `tests/integration/nova-date-picker.spec.js`:

```js
test('clicking a day selects it and fires change', async ({ page }) => {
  const r = await page.evaluate(async () => {
    const el = document.querySelector('#el');
    let fired = 0;
    el.addEventListener('change', () => fired++);
    el.shadowRoot.querySelector('[data-date="2026-02-17"]').click();
    return { value: el.value, fired };
  });
  expect(r.value).toBe('2026-02-17');
  expect(r.fired).toBe(1);
});

test('clicking an outside-month day selects it and moves the view', async ({ page }) => {
  const r = await page.evaluate(() => {
    const el = document.querySelector('#el');
    el.shadowRoot.querySelector('[data-date="2026-03-04"]').click();
    return { value: el.value, label: el.shadowRoot.querySelector('.month-label').textContent };
  });
  expect(r.value).toBe('2026-03-04');
  expect(r.label).toBe('March 2026');
});

test('clicking the already-selected day does not fire change again', async ({ page }) => {
  const fired = await page.evaluate(() => {
    const el = document.querySelector('#el');
    let n = 0;
    el.addEventListener('change', () => n++);
    el.shadowRoot.querySelector('[data-date="2026-02-09"]').click();
    return n;
  });
  expect(fired).toBe(0);
});

test('programmatic value assignment does NOT fire change', async ({ page }) => {
  const fired = await page.evaluate(() => {
    const el = document.querySelector('#el');
    let n = 0;
    el.addEventListener('change', () => n++);
    el.value = '2026-05-05';
    return n;
  });
  expect(fired).toBe(0);
});

test('change bubbles and is composed (escapes the shadow root)', async ({ page }) => {
  const seen = await page.evaluate(() => {
    let ok = false;
    document.addEventListener('change', (e) => { ok = e.composed === true; });
    document.querySelector('#el').shadowRoot
      .querySelector('[data-date="2026-02-20"]').click();
    return ok;
  });
  expect(seen).toBe(true);
});

test('aria-selected tracks the selected cell', async ({ page }) => {
  const r = await page.evaluate(() => {
    const el = document.querySelector('#el');
    el.shadowRoot.querySelector('[data-date="2026-02-17"]').click();
    const sel = el.shadowRoot.querySelectorAll('[aria-selected="true"]');
    return { count: sel.length, date: sel[0]?.dataset.date };
  });
  expect(r).toEqual({ count: 1, date: '2026-02-17' });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx playwright test tests/integration/nova-date-picker.spec.js --project=integration -g "click|change|aria-selected"`
Expected: FAIL — clicks do nothing; `value` stays `2026-02-09` and no `change` fires.

- [ ] **Step 3: Write the implementation**

In `js/nova-temporal/nova-date-picker.js`, add a click listener at the end of the `constructor`, immediately after `this.shadowRoot.append(header, this.#grid);`:

```js
      this.#grid.addEventListener("click", this.#onGridClick);
```

Add these methods to the class (place them after `#shiftView`):

```js
   #onGridClick = (e) => {
      const cell = e.target.closest?.('[role="gridcell"]');
      if (!cell) return;
      const pd = parseAnyDate(cell.dataset.date);
      if (pd) this.#commit(pd);
   };

   /**
    * Apply a user-initiated selection: update state, re-render, and notify.
    * No-op (and no event) when the date is already selected.
    *
    * @param {Temporal.PlainDate} date
    */
   #commit(date) {
      if (this.#value && Temporal.PlainDate.compare(this.#value, date) === 0) {
         return;
      }
      this.#value = date;
      this.#view = date.toPlainYearMonth();
      this.#render();
      this.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
   }
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx playwright test tests/integration/nova-date-picker.spec.js --project=integration`
Expected: PASS — 21 tests.

- [ ] **Step 5: Commit**

```bash
git add js/nova-temporal/nova-date-picker.js tests/integration/nova-date-picker.spec.js
git commit -m "feat(nova-temporal): nova-date-picker mouse selection and change event"
```

---

## Task 3: Keyboard navigation (ARIA APG grid pattern)

**Files:**
- Modify: `js/nova-temporal/nova-date-picker.js`
- Modify: `tests/fixtures/nova-date-picker.html`
- Modify: `tests/integration/nova-date-picker.spec.js`

**Interfaces:**
- Consumes: Task 2's `#commit(date)`; Task 1's `#render()` and `#view`.
- Produces: roving tabindex — exactly one `[role="gridcell"]` carries `tabindex="0"` at any time (the focus date), all others `tabindex="-1"`. New private field `#focusDate` (`Temporal.PlainDate`).

Navigation moves focus WITHOUT committing. Only `Enter` / `Space` commit. This is the APG grid-as-picker convention and prevents a `change` storm while browsing.

- [ ] **Step 1: Write the failing test**

Add a hotkeys-enabled instance to `tests/fixtures/nova-date-picker.html`, before `</body>`:

```html
  <nova-date-picker id="el-hotkeys" value="2026-02-09" hotkeys></nova-date-picker>
```

Append to `tests/integration/nova-date-picker.spec.js`:

```js
const focusedDate = (page, sel = '#el') =>
  page.evaluate((s) => document.querySelector(s).shadowRoot
    .querySelector('[role="gridcell"][tabindex="0"]')?.dataset.date, sel);

// Focus the grid's roving cell, then send a key to it.
const pressInGrid = async (page, key, sel = '#el') => {
  await page.evaluate((s) => {
    document.querySelector(s).shadowRoot
      .querySelector('[role="gridcell"][tabindex="0"]').focus();
  }, sel);
  await page.keyboard.press(key);
};

test('exactly one cell is in the tab order', async ({ page }) => {
  const n = await page.evaluate(() => document.querySelector('#el').shadowRoot
    .querySelectorAll('[role="gridcell"][tabindex="0"]').length);
  expect(n).toBe(1);
});

test('roving tabindex starts on the selected date', async ({ page }) => {
  expect(await focusedDate(page)).toBe('2026-02-09');
});

test('empty picker puts roving focus on today', async ({ page }) => {
  const r = await page.evaluate(() => ({
    focus: document.querySelector('#el-empty').shadowRoot
      .querySelector('[role="gridcell"][tabindex="0"]')?.dataset.date,
    today: Temporal.Now.plainDateISO('UTC').toString(),
  }));
  expect(r.focus).toBe(r.today);
});

test('ArrowRight moves focus one day forward', async ({ page }) => {
  await pressInGrid(page, 'ArrowRight');
  expect(await focusedDate(page)).toBe('2026-02-10');
});

test('ArrowLeft moves focus one day back', async ({ page }) => {
  await pressInGrid(page, 'ArrowLeft');
  expect(await focusedDate(page)).toBe('2026-02-08');
});

test('ArrowDown moves focus one week forward', async ({ page }) => {
  await pressInGrid(page, 'ArrowDown');
  expect(await focusedDate(page)).toBe('2026-02-16');
});

test('ArrowUp moves focus one week back', async ({ page }) => {
  await pressInGrid(page, 'ArrowUp');
  expect(await focusedDate(page)).toBe('2026-02-02');
});

test('Home moves focus to the start of the week (monday default)', async ({ page }) => {
  // 2026-02-09 is a Monday, so Home is a no-op; step to Wednesday first.
  await pressInGrid(page, 'ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Home');
  expect(await focusedDate(page)).toBe('2026-02-09');
});

test('End moves focus to the end of the week (monday default => Sunday)', async ({ page }) => {
  await pressInGrid(page, 'End');
  expect(await focusedDate(page)).toBe('2026-02-15');
});

test('PageDown moves focus one month forward', async ({ page }) => {
  await pressInGrid(page, 'PageDown');
  expect(await focusedDate(page)).toBe('2026-03-09');
});

test('PageUp moves focus one month back', async ({ page }) => {
  await pressInGrid(page, 'PageUp');
  expect(await focusedDate(page)).toBe('2026-01-09');
});

test('Shift+PageDown moves focus one year forward', async ({ page }) => {
  await pressInGrid(page, 'Shift+PageDown');
  expect(await focusedDate(page)).toBe('2027-02-09');
});

test('Shift+PageUp moves focus one year back', async ({ page }) => {
  await pressInGrid(page, 'Shift+PageUp');
  expect(await focusedDate(page)).toBe('2025-02-09');
});

test('navigation alone does not commit or fire change', async ({ page }) => {
  const r = await page.evaluate(() => {
    const el = document.querySelector('#el');
    window.__fired = 0;
    el.addEventListener('change', () => window.__fired++);
    return el.value;
  });
  await pressInGrid(page, 'ArrowRight');
  await page.keyboard.press('ArrowDown');
  const after = await page.evaluate(() => ({
    value: document.querySelector('#el').value, fired: window.__fired,
  }));
  expect(r).toBe('2026-02-09');
  expect(after.value).toBe('2026-02-09');
  expect(after.fired).toBe(0);
});

test('Enter commits the focused date', async ({ page }) => {
  await pressInGrid(page, 'ArrowRight');
  await page.keyboard.press('Enter');
  expect(await getVal(page)).toBe('2026-02-10');
});

test('Space commits the focused date', async ({ page }) => {
  await pressInGrid(page, 'ArrowDown');
  await page.keyboard.press(' ');
  expect(await getVal(page)).toBe('2026-02-16');
});

test('moving focus past the month edge pages the view', async ({ page }) => {
  await pressInGrid(page, 'Shift+PageDown');
  expect(await monthLabel(page)).toBe('February 2027');
});

test('hotkeys: n jumps focus to today without committing', async ({ page }) => {
  await pressInGrid(page, 'n', '#el-hotkeys');
  const r = await page.evaluate(() => ({
    focus: document.querySelector('#el-hotkeys').shadowRoot
      .querySelector('[role="gridcell"][tabindex="0"]').dataset.date,
    value: document.querySelector('#el-hotkeys').value,
    today: Temporal.Now.plainDateISO('UTC').toString(),
  }));
  expect(r.focus).toBe(r.today);
  expect(r.value).toBe('2026-02-09');
});

test('n does nothing without the hotkeys attribute', async ({ page }) => {
  await pressInGrid(page, 'n');
  expect(await focusedDate(page)).toBe('2026-02-09');
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx playwright test tests/integration/nova-date-picker.spec.js --project=integration -g "focus|Arrow|Home|End|Page|Enter|Space|hotkeys|tab order"`
Expected: FAIL — no cell has `tabindex="0"`, so `pressInGrid` throws on a null focus target.

- [ ] **Step 3: Write the implementation**

Add the field alongside the other private fields:

```js
   /** @type {Temporal.PlainDate|null} */
   #focusDate = null;
```

Register the keydown listener in the `constructor`, right after the click listener:

```js
      this.#grid.addEventListener("keydown", this.#onKeyDown);
```

Add these methods after `#onGridClick`:

```js
   /** The date the roving tabindex sits on: selection, else today. */
   #effectiveFocusDate() {
      return this.#focusDate ?? this.#value ?? Temporal.Now.plainDateISO("UTC");
   }

   /**
    * Move roving focus by a Temporal duration-like delta, re-render, and
    * place DOM focus on the newly focused cell. Does not commit.
    *
    * @param {object} delta e.g. { days: 1 }, { months: -1 }, { years: 1 }
    */
   #moveFocus(delta) {
      this.#focusDate = this.#effectiveFocusDate().add(delta);
      this.#view = this.#focusDate.toPlainYearMonth();
      this.#render();
      this.#focusCell();
   }

   /** @param {Temporal.PlainDate} date */
   #setFocus(date) {
      this.#focusDate = date;
      this.#view = date.toPlainYearMonth();
      this.#render();
      this.#focusCell();
   }

   #focusCell() {
      this.#grid
         .querySelector('[role="gridcell"][tabindex="0"]')
         ?.focus();
   }

   #onKeyDown = (e) => {
      if (e.target.getAttribute?.("role") !== "gridcell") return;
      const focus = this.#effectiveFocusDate();

      switch (e.key) {
         case "ArrowRight":
            e.preventDefault();
            this.#moveFocus({ days: 1 });
            break;
         case "ArrowLeft":
            e.preventDefault();
            this.#moveFocus({ days: -1 });
            break;
         case "ArrowDown":
            e.preventDefault();
            this.#moveFocus({ days: 7 });
            break;
         case "ArrowUp":
            e.preventDefault();
            this.#moveFocus({ days: -7 });
            break;
         case "Home": {
            e.preventDefault();
            const startDow = this.weekStart === "sunday" ? 7 : 1;
            let back = focus.dayOfWeek - startDow;
            if (back < 0) back += 7;
            this.#setFocus(focus.subtract({ days: back }));
            break;
         }
         case "End": {
            e.preventDefault();
            const startDow = this.weekStart === "sunday" ? 7 : 1;
            let back = focus.dayOfWeek - startDow;
            if (back < 0) back += 7;
            this.#setFocus(focus.add({ days: 6 - back }));
            break;
         }
         case "PageUp":
            e.preventDefault();
            this.#moveFocus(e.shiftKey ? { years: -1 } : { months: -1 });
            break;
         case "PageDown":
            e.preventDefault();
            this.#moveFocus(e.shiftKey ? { years: 1 } : { months: 1 });
            break;
         case "Enter":
         case " ":
            e.preventDefault();
            this.#commit(focus);
            this.#focusCell();
            break;
         case "n":
            if (this.hasAttribute("hotkeys")) {
               e.preventDefault();
               this.#setFocus(Temporal.Now.plainDateISO("UTC"));
            }
            break;
      }
   };
```

`#commit` must keep roving focus in step with the new selection. Update it — replace the body of `#commit` with:

```js
   #commit(date) {
      this.#focusDate = date;
      if (this.#value && Temporal.PlainDate.compare(this.#value, date) === 0) {
         this.#render();
         return;
      }
      this.#value = date;
      this.#view = date.toPlainYearMonth();
      this.#render();
      this.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
   }
```

Finally, in `#render()`, give each cell its roving tabindex. Add the `focusStr` line just after the existing `const dates = ...` line, and add the `cell.tabIndex` line inside the inner loop:

```js
      const selected = this.#value ? this.#value.toString() : null;
      const dates = buildMonthGrid(this.#view, this.weekStart);
      const focusStr = this.#effectiveFocusDate().toString();

      for (let week = 0; week < 6; week++) {
         const row = document.createElement("div");
         row.setAttribute("role", "row");
         for (let d = 0; d < 7; d++) {
            const date = dates[week * 7 + d];
            const iso = date.toString();
            const cell = document.createElement("div");
            cell.setAttribute("role", "gridcell");
            cell.dataset.date = iso;
            cell.tabIndex = iso === focusStr ? 0 : -1;
            if (date.month !== this.#view.month) cell.classList.add("outside");
            if (selected === iso) cell.setAttribute("aria-selected", "true");
            this.#fillCell(cell, date);
            row.appendChild(cell);
         }
         this.#grid.appendChild(row);
      }
```

Note: when the focus date falls outside the visible 42 cells (only possible transiently), no cell gets `tabindex="0"`. `#moveFocus` always re-points `#view` at the focus date first, so the focused date is always in view by construction.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx playwright test tests/integration/nova-date-picker.spec.js --project=integration`
Expected: PASS — 40 tests.

- [ ] **Step 5: Commit**

```bash
git add js/nova-temporal/nova-date-picker.js tests/fixtures/nova-date-picker.html tests/integration/nova-date-picker.spec.js
git commit -m "feat(nova-temporal): nova-date-picker APG keyboard navigation"
```

---

## Task 4: Display formats — gregorian, ordinal, both

**Files:**
- Modify: `js/nova-temporal/nova-date-picker.js`
- Modify: `tests/fixtures/nova-date-picker.html`
- Modify: `tests/integration/nova-date-picker.spec.js`

**Interfaces:**
- Consumes: Task 1's `#fillCell(cell, date)` seam and `observedAttributes`.
- Produces: `get format()` → `"gregorian"|"ordinal"|"both"`. In `both` mode each cell contains `.dom` (day-of-month) and `.doy` (zero-padded day-of-year) child spans. In `ordinal` mode the header carries a `.doy-badge` reading `DOY`.

The stored value is untouched by `format` — it is always `"YYYY-MM-DD"`. Switching `format` is a pure re-render.

- [ ] **Step 1: Write the failing test**

Add to `tests/fixtures/nova-date-picker.html` before `</body>`:

```html
  <nova-date-picker id="el-ordinal" value="2026-02-09" format="ordinal"></nova-date-picker>
  <nova-date-picker id="el-both" value="2026-02-09" format="both"></nova-date-picker>
```

Append to `tests/integration/nova-date-picker.spec.js`:

```js
const cellText = (page, sel, date) =>
  page.evaluate(({ s, d }) => document.querySelector(s).shadowRoot
    .querySelector(`[data-date="${d}"]`).textContent, { s: sel, d: date });

test('gregorian format shows day-of-month', async ({ page }) => {
  expect(await cellText(page, '#el', '2026-02-09')).toBe('9');
});

test('ordinal format shows zero-padded day-of-year', async ({ page }) => {
  // 2026-02-09 is day 40 of the year.
  expect(await cellText(page, '#el-ordinal', '2026-02-09')).toBe('040');
});

test('ordinal format keeps a gregorian month header for navigation', async ({ page }) => {
  expect(await monthLabel(page, '#el-ordinal')).toBe('February 2026');
});

test('ordinal format marks the grid with a DOY badge', async ({ page }) => {
  const badge = await page.evaluate(() => document.querySelector('#el-ordinal')
    .shadowRoot.querySelector('.doy-badge')?.textContent);
  expect(badge).toBe('DOY');
});

test('gregorian format has no DOY badge', async ({ page }) => {
  const badge = await page.evaluate(() => document.querySelector('#el')
    .shadowRoot.querySelector('.doy-badge'));
  expect(badge).toBe(null);
});

test('both format shows day-of-month primary and day-of-year secondary', async ({ page }) => {
  const r = await page.evaluate(() => {
    const cell = document.querySelector('#el-both').shadowRoot
      .querySelector('[data-date="2026-02-09"]');
    return {
      dom: cell.querySelector('.dom').textContent,
      doy: cell.querySelector('.doy').textContent,
    };
  });
  expect(r).toEqual({ dom: '9', doy: '040' });
});

test('changing format re-renders without changing the value', async ({ page }) => {
  const r = await page.evaluate(() => {
    const el = document.querySelector('#el');
    el.setAttribute('format', 'ordinal');
    return {
      value: el.value,
      text: el.shadowRoot.querySelector('[data-date="2026-02-09"]').textContent,
    };
  });
  expect(r.value).toBe('2026-02-09');
  expect(r.text).toBe('040');
});

test('value stays YYYY-MM-DD in ordinal format', async ({ page }) => {
  expect(await getVal(page, '#el-ordinal')).toBe('2026-02-09');
});

test('day-of-year is padded to three digits in early January', async ({ page }) => {
  const r = await page.evaluate(() => {
    const el = document.querySelector('#el-ordinal');
    el.value = '2026-01-01';
    return el.shadowRoot.querySelector('[data-date="2026-01-01"]').textContent;
  });
  expect(r).toBe('001');
});

test('invalid format value falls back to gregorian', async ({ page }) => {
  const r = await page.evaluate(() => {
    const el = document.querySelector('#el');
    el.setAttribute('format', 'nonsense');
    return el.shadowRoot.querySelector('[data-date="2026-02-09"]').textContent;
  });
  expect(r).toBe('9');
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx playwright test tests/integration/nova-date-picker.spec.js --project=integration -g "format|day-of-year|DOY"`
Expected: FAIL — every cell renders the day-of-month; `.doy` / `.doy-badge` are null.

- [ ] **Step 3: Write the implementation**

Extend `observedAttributes`:

```js
   static get observedAttributes() {
      return ["value", "week-start", "format"];
   }
```

Handle it in `attributeChangedCallback`, in the existing `else if` chain:

```js
      } else if (name === "week-start" || name === "format") {
         this.#render();
      }
```

Add the getter next to `weekStart`:

```js
   /** @returns {"gregorian"|"ordinal"|"both"} */
   get format() {
      const f = this.getAttribute("format");
      return f === "ordinal" || f === "both" ? f : "gregorian";
   }
```

Replace `#fillCell` with:

```js
   /**
    * @param {HTMLElement} cell
    * @param {Temporal.PlainDate} date
    */
   #fillCell(cell, date) {
      const format = this.format;
      const doy = String(date.dayOfYear).padStart(3, "0");

      if (format === "ordinal") {
         cell.textContent = doy;
         return;
      }
      if (format === "both") {
         const dom = document.createElement("span");
         dom.className = "dom";
         dom.textContent = String(date.day);
         const doyEl = document.createElement("span");
         doyEl.className = "doy";
         doyEl.textContent = doy;
         cell.append(dom, doyEl);
         return;
      }
      cell.textContent = String(date.day);
   }
```

In `#render()`, add the DOY badge right after the month label is set:

```js
      this.#monthLabel.textContent =
         `${MONTH_NAMES[this.#view.month - 1]} ${this.#view.year}`;

      this.#syncDoyBadge();
```

And add the badge helper plus a field. Add the field with the others:

```js
   /** @type {HTMLElement|null} */
   #doyBadge = null;
```

Add the method after `#fillCell`:

```js
   /**
    * Show a "DOY" marker beside the month label in ordinal mode, so the cell
    * numbers aren't misread as days-of-month.
    */
   #syncDoyBadge() {
      const wanted = this.format === "ordinal";
      if (wanted && !this.#doyBadge) {
         this.#doyBadge = document.createElement("span");
         this.#doyBadge.className = "doy-badge";
         this.#doyBadge.textContent = "DOY";
         this.#monthLabel.after(this.#doyBadge);
      } else if (!wanted && this.#doyBadge) {
         this.#doyBadge.remove();
         this.#doyBadge = null;
      }
   }
```

Add styling for the badge to `pickerSheet` (append inside the template literal):

```css
  .doy-badge {
    font-size: 0.625em;
    letter-spacing: 0.08em;
    opacity: 0.7;
    border: 1px solid currentColor;
    border-radius: 0.2rem;
    padding-inline: 0.25rem;
  }
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx playwright test tests/integration/nova-date-picker.spec.js --project=integration`
Expected: PASS — 50 tests.

- [ ] **Step 5: Commit**

```bash
git add js/nova-temporal/nova-date-picker.js tests/fixtures/nova-date-picker.html tests/integration/nova-date-picker.spec.js
git commit -m "feat(nova-temporal): nova-date-picker gregorian/ordinal/both display formats"
```

---

## Task 5: min/max bounds, disabled, readonly

**Files:**
- Modify: `js/nova-temporal/nova-date-picker.js`
- Modify: `tests/fixtures/nova-date-picker.html`
- Modify: `tests/integration/nova-date-picker.spec.js`

**Interfaces:**
- Consumes: Task 2's `#commit`, Task 3's `#onKeyDown`.
- Produces: out-of-range cells carry `aria-disabled="true"` and class `out-of-range`, remain visible, and refuse commit. Paging and focus movement stay unrestricted — only *selection* is bounded (per spec).

- [ ] **Step 1: Write the failing test**

Add to `tests/fixtures/nova-date-picker.html` before `</body>`:

```html
  <nova-date-picker id="el-bounds" value="2026-02-09" min="2026-02-05" max="2026-02-20"></nova-date-picker>
  <nova-date-picker id="el-disabled" value="2026-02-09" disabled></nova-date-picker>
  <nova-date-picker id="el-readonly" value="2026-02-09" readonly></nova-date-picker>
```

Append to `tests/integration/nova-date-picker.spec.js`:

```js
test('out-of-range days stay visible but are marked disabled', async ({ page }) => {
  const r = await page.evaluate(() => {
    const el = document.querySelector('#el-bounds');
    const before = el.shadowRoot.querySelector('[data-date="2026-02-03"]');
    const inside = el.shadowRoot.querySelector('[data-date="2026-02-10"]');
    return {
      beforeExists: before !== null,
      beforeText: before.textContent,
      beforeDisabled: before.getAttribute('aria-disabled'),
      insideDisabled: inside.getAttribute('aria-disabled'),
    };
  });
  expect(r.beforeExists).toBe(true);
  expect(r.beforeText).toBe('3');
  expect(r.beforeDisabled).toBe('true');
  expect(r.insideDisabled).toBe(null);
});

test('clicking a below-min day does not select it', async ({ page }) => {
  const r = await page.evaluate(() => {
    const el = document.querySelector('#el-bounds');
    let fired = 0;
    el.addEventListener('change', () => fired++);
    el.shadowRoot.querySelector('[data-date="2026-02-03"]').click();
    return { value: el.value, fired };
  });
  expect(r.value).toBe('2026-02-09');
  expect(r.fired).toBe(0);
});

test('clicking an above-max day does not select it', async ({ page }) => {
  const value = await page.evaluate(() => {
    const el = document.querySelector('#el-bounds');
    el.shadowRoot.querySelector('[data-date="2026-02-25"]').click();
    return el.value;
  });
  expect(value).toBe('2026-02-09');
});

test('clicking an in-range day still works with bounds set', async ({ page }) => {
  const value = await page.evaluate(() => {
    const el = document.querySelector('#el-bounds');
    el.shadowRoot.querySelector('[data-date="2026-02-12"]').click();
    return el.value;
  });
  expect(value).toBe('2026-02-12');
});

test('Enter on an out-of-range focused day does not commit', async ({ page }) => {
  await pressInGrid(page, 'ArrowLeft', '#el-bounds'); // 02-08
  await page.keyboard.press('ArrowLeft'); // 02-07
  await page.keyboard.press('ArrowLeft'); // 02-06
  await page.keyboard.press('ArrowLeft'); // 02-05 (== min, allowed)
  await page.keyboard.press('ArrowLeft'); // 02-04 (out of range)
  await page.keyboard.press('Enter');
  expect(await getVal(page, '#el-bounds')).toBe('2026-02-09');
});

test('min boundary itself is selectable (inclusive)', async ({ page }) => {
  const value = await page.evaluate(() => {
    const el = document.querySelector('#el-bounds');
    el.shadowRoot.querySelector('[data-date="2026-02-05"]').click();
    return el.value;
  });
  expect(value).toBe('2026-02-05');
});

test('max boundary itself is selectable (inclusive)', async ({ page }) => {
  const value = await page.evaluate(() => {
    const el = document.querySelector('#el-bounds');
    el.shadowRoot.querySelector('[data-date="2026-02-20"]').click();
    return el.value;
  });
  expect(value).toBe('2026-02-20');
});

test('paging past the bounds is still allowed (only selection is bounded)', async ({ page }) => {
  await page.evaluate(() => {
    document.querySelector('#el-bounds').shadowRoot.querySelector('.nav-next').click();
  });
  expect(await monthLabel(page, '#el-bounds')).toBe('March 2026');
});

test('disabled picker ignores clicks', async ({ page }) => {
  const value = await page.evaluate(() => {
    const el = document.querySelector('#el-disabled');
    el.shadowRoot.querySelector('[data-date="2026-02-17"]').click();
    return el.value;
  });
  expect(value).toBe('2026-02-09');
});

test('disabled picker takes no cell out of the tab order', async ({ page }) => {
  const n = await page.evaluate(() => document.querySelector('#el-disabled')
    .shadowRoot.querySelectorAll('[role="gridcell"][tabindex="0"]').length);
  expect(n).toBe(0);
});

test('readonly picker ignores clicks but stays focusable', async ({ page }) => {
  const r = await page.evaluate(() => {
    const el = document.querySelector('#el-readonly');
    el.shadowRoot.querySelector('[data-date="2026-02-17"]').click();
    return {
      value: el.value,
      focusable: el.shadowRoot.querySelectorAll('[role="gridcell"][tabindex="0"]').length,
    };
  });
  expect(r.value).toBe('2026-02-09');
  expect(r.focusable).toBe(1);
});

test('readonly picker allows focus movement but not commit', async ({ page }) => {
  await pressInGrid(page, 'ArrowRight', '#el-readonly');
  await page.keyboard.press('Enter');
  const r = await page.evaluate(() => ({
    value: document.querySelector('#el-readonly').value,
    focus: document.querySelector('#el-readonly').shadowRoot
      .querySelector('[role="gridcell"][tabindex="0"]').dataset.date,
  }));
  expect(r.focus).toBe('2026-02-10');
  expect(r.value).toBe('2026-02-09');
});

test('unparseable min reports nova-error and imposes no bound', async ({ page }) => {
  const r = await page.evaluate(async () => {
    const errors = [];
    document.addEventListener('nova-error', (e) => errors.push(e.detail.code));
    const el = document.createElement('nova-date-picker');
    el.setAttribute('value', '2026-02-09');
    el.setAttribute('min', 'garbage');
    document.body.append(el);
    await new Promise((r) => requestAnimationFrame(r));
    el.shadowRoot.querySelector('[data-date="2026-02-03"]').click();
    return { value: el.value, errors };
  });
  expect(r.errors).toContain('invalid-bound');
  expect(r.value).toBe('2026-02-03');
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx playwright test tests/integration/nova-date-picker.spec.js --project=integration -g "range|bound|disabled|readonly|inclusive|paging"`
Expected: FAIL — out-of-range cells are selectable; `disabled` / `readonly` are inert attributes with no behavior.

- [ ] **Step 3: Write the implementation**

Extend `observedAttributes`:

```js
   static get observedAttributes() {
      return ["value", "week-start", "format", "min", "max", "disabled", "readonly"];
   }
```

Extend the `attributeChangedCallback` chain to re-render for the new attributes:

```js
      } else if (
         name === "week-start" || name === "format" ||
         name === "min" || name === "max" ||
         name === "disabled" || name === "readonly"
      ) {
         this.#render();
      }
```

Add bound parsing and the range predicate after the `format` getter:

```js
   /** @returns {boolean} */
   get disabled() {
      return this.hasAttribute("disabled");
   }

   /** @returns {boolean} */
   get readonly() {
      return this.hasAttribute("readonly");
   }

   /**
    * Parse a bound attribute. Reports once per bad value and treats an
    * unparseable bound as absent rather than blocking all selection.
    *
    * @param {"min"|"max"} which
    * @returns {Temporal.PlainDate|null}
    */
   #bound(which) {
      const raw = this.getAttribute(which);
      if (!raw) return null;
      const pd = parseAnyDate(raw.trim());
      if (!pd) {
         if (this.#lastReportedBound[which] !== raw) {
            this.#lastReportedBound[which] = raw;
            reportNovaError(
               this,
               "invalid-bound",
               `nova-date-picker: cannot parse ${which}="${raw}" as a date`,
               { attr: which, value: raw },
            );
         }
         return null;
      }
      this.#lastReportedBound[which] = null;
      return pd;
   }

   /**
    * @param {Temporal.PlainDate} date
    * @returns {boolean} true when the date may be selected
    */
   #inRange(date) {
      const min = this.#bound("min");
      if (min && Temporal.PlainDate.compare(date, min) < 0) return false;
      const max = this.#bound("max");
      if (max && Temporal.PlainDate.compare(date, max) > 0) return false;
      return true;
   }
```

Add the dedupe field with the other private fields:

```js
   #lastReportedBound = { min: null, max: null };
```

Gate commits. Replace the guard at the top of `#commit`:

```js
   #commit(date) {
      if (this.disabled || this.readonly) return;
      if (!this.#inRange(date)) return;
      this.#focusDate = date;
      if (this.#value && Temporal.PlainDate.compare(this.#value, date) === 0) {
         this.#render();
         return;
      }
      this.#value = date;
      this.#view = date.toPlainYearMonth();
      this.#render();
      this.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
   }
```

Gate keyboard entry. Add to the top of `#onKeyDown`, right after the `role` check:

```js
      if (this.disabled) return;
```

Mark and de-tabindex cells in `#render()`. Replace the inner cell-building loop with:

```js
         for (let d = 0; d < 7; d++) {
            const date = dates[week * 7 + d];
            const iso = date.toString();
            const cell = document.createElement("div");
            cell.setAttribute("role", "gridcell");
            cell.dataset.date = iso;
            if (!this.#inRange(date)) {
               cell.setAttribute("aria-disabled", "true");
               cell.classList.add("out-of-range");
            }
            cell.tabIndex = !this.disabled && iso === focusStr ? 0 : -1;
            if (date.month !== this.#view.month) cell.classList.add("outside");
            if (selected === iso) cell.setAttribute("aria-selected", "true");
            this.#fillCell(cell, date);
            row.appendChild(cell);
         }
```

Add out-of-range styling to `pickerSheet`:

```css
  .out-of-range {
    opacity: 0.3;
    cursor: not-allowed;
  }
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx playwright test tests/integration/nova-date-picker.spec.js --project=integration`
Expected: PASS — 63 tests.

- [ ] **Step 5: Commit**

```bash
git add js/nova-temporal/nova-date-picker.js tests/fixtures/nova-date-picker.html tests/integration/nova-date-picker.spec.js
git commit -m "feat(nova-temporal): nova-date-picker min/max bounds, disabled, readonly"
```

---

## Task 6: `for` binding — bidirectional sync with nova-input-date

**Files:**
- Modify: `js/nova-temporal/nova-date-picker.js`
- Modify: `tests/fixtures/nova-date-picker.html`
- Modify: `tests/integration/nova-date-picker.spec.js`

**Interfaces:**
- Consumes: Task 2's `#commit`; `nova-input-date`'s `.value` getter/setter.
- Produces: `for` attribute support. Picker→input writes go through `input.value =`; input→picker updates are driven by listening to BOTH `input` and `change` on the target.

**Critical, verified behavior** (see Global Constraints): `nova-input-date` fires `input` on keyboard edits, `change` on paste, and NOTHING on programmatic `.value =`. So the listener must cover both events, and the write-back cannot loop. The `#syncing` guard is defense-in-depth.

- [ ] **Step 1: Write the failing test**

Add to `tests/fixtures/nova-date-picker.html` before `</body>`:

```html
  <nova-input-date id="paired-input" value="2026-02-09"></nova-input-date>
  <nova-date-picker id="el-paired" for="paired-input"></nova-date-picker>

  <nova-input-date id="paired-input-2" value="2026-06-15"></nova-input-date>
  <nova-date-picker id="el-paired-ordinal" for="paired-input-2" format="ordinal"></nova-date-picker>

  <nova-date-picker id="el-dangling" for="does-not-exist"></nova-date-picker>
```

Append to `tests/integration/nova-date-picker.spec.js`:

```js
test('picker adopts the paired input value on connect', async ({ page }) => {
  expect(await getVal(page, '#el-paired')).toBe('2026-02-09');
  expect(await monthLabel(page, '#el-paired')).toBe('February 2026');
});

test('picker selection writes through to the paired input', async ({ page }) => {
  const r = await page.evaluate(() => {
    const picker = document.querySelector('#el-paired');
    picker.shadowRoot.querySelector('[data-date="2026-02-18"]').click();
    return {
      picker: picker.value,
      input: document.querySelector('#paired-input').value,
    };
  });
  expect(r).toEqual({ picker: '2026-02-18', input: '2026-02-18' });
});

test('input keyboard edit (input event) updates the picker', async ({ page }) => {
  // Keyboard editing fires `input`, not `change` — the picker must catch it.
  const r = await page.evaluate(() => {
    const input = document.querySelector('#paired-input');
    input.setSegmentValueByName('day', 22);
    return {
      input: input.value,
      picker: document.querySelector('#el-paired').value,
    };
  });
  expect(r.input).toBe('2026-02-22');
  expect(r.picker).toBe('2026-02-22');
});

test('input paste (change event) updates the picker', async ({ page }) => {
  const r = await page.evaluate(() => {
    const input = document.querySelector('#paired-input');
    const dt = new DataTransfer();
    dt.setData('text/plain', '2026-09-30');
    input.shadowRoot.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: dt, bubbles: true }),
    );
    return {
      input: input.value,
      picker: document.querySelector('#el-paired').value,
      label: document.querySelector('#el-paired').shadowRoot
        .querySelector('.month-label').textContent,
    };
  });
  expect(r.input).toBe('2026-09-30');
  expect(r.picker).toBe('2026-09-30');
  expect(r.label).toBe('September 2026');
});

test('picker write-back does not echo into an infinite loop', async ({ page }) => {
  const r = await page.evaluate(() => {
    const picker = document.querySelector('#el-paired');
    const input = document.querySelector('#paired-input');
    let pickerChanges = 0;
    let inputEvents = 0;
    picker.addEventListener('change', () => pickerChanges++);
    input.addEventListener('input', () => inputEvents++);
    input.addEventListener('change', () => inputEvents++);
    picker.shadowRoot.querySelector('[data-date="2026-02-11"]').click();
    return { pickerChanges, inputEvents, value: input.value };
  });
  expect(r.pickerChanges).toBe(1);
  expect(r.inputEvents).toBe(0); // programmatic .value = is silent
  expect(r.value).toBe('2026-02-11');
});

test('grid format is independent of the paired input display', async ({ page }) => {
  const r = await page.evaluate(() => {
    const picker = document.querySelector('#el-paired-ordinal');
    return {
      pickerValue: picker.value,
      cellText: picker.shadowRoot
        .querySelector('[data-date="2026-06-15"]').textContent,
      inputValue: document.querySelector('#paired-input-2').value,
    };
  });
  // 2026-06-15 is day 166 of the year.
  expect(r.cellText).toBe('166');
  expect(r.pickerValue).toBe('2026-06-15');
  expect(r.inputValue).toBe('2026-06-15');
});

test('dangling for reference reports nova-error and still works standalone', async ({ page }) => {
  const r = await page.evaluate(async () => {
    const errors = [];
    document.addEventListener('nova-error', (e) => errors.push(e.detail.code));
    const el = document.createElement('nova-date-picker');
    el.setAttribute('for', 'nope-not-here');
    document.body.append(el);
    await new Promise((r) => requestAnimationFrame(r));
    const cell = el.shadowRoot.querySelector('[role="gridcell"]:not(.outside)');
    cell.click();
    return { errors, value: el.value, clicked: cell.dataset.date };
  });
  expect(r.errors).toContain('unresolved-for');
  expect(r.value).toBe(r.clicked);
});

test('changing the for attribute rebinds to the new input', async ({ page }) => {
  const r = await page.evaluate(() => {
    const picker = document.querySelector('#el-paired');
    picker.setAttribute('for', 'paired-input-2');
    return { picker: picker.value, target: document.querySelector('#paired-input-2').value };
  });
  expect(r.picker).toBe(r.target);
});

test('disconnecting the picker removes its listeners', async ({ page }) => {
  const r = await page.evaluate(() => {
    const picker = document.querySelector('#el-paired');
    const input = document.querySelector('#paired-input');
    const before = picker.value;
    picker.remove();
    input.setSegmentValueByName('day', 5);
    return { before, after: picker.value, input: input.value };
  });
  // Picker is detached: it must not track further input edits.
  expect(r.after).toBe(r.before);
  expect(r.input).not.toBe(r.before);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx playwright test tests/integration/nova-date-picker.spec.js --project=integration -g "paired|for |write-back|rebind|disconnect|dangling|independent"`
Expected: FAIL — `#el-paired` reports `""` because `for` is not implemented.

- [ ] **Step 3: Write the implementation**

Extend `observedAttributes`:

```js
   static get observedAttributes() {
      return ["value", "week-start", "format", "min", "max", "disabled", "readonly", "for"];
   }
```

Add the private fields:

```js
   /** @type {HTMLElement|null} */
   #target = null;
   #syncing = false;
```

Bind on connect. Replace `connectedCallback`:

```js
   connectedCallback() {
      this.#readValueAttribute();
      this.#bindTarget();
      this.#render();
   }

   disconnectedCallback() {
      this.#unbindTarget();
   }
```

Handle the `for` attribute in `attributeChangedCallback`. Place this branch immediately after the `if (oldVal === newVal) return;` guard and BEFORE the `if (name === "value")` chain — it must not be spliced into the middle of the existing `if / else if` chain, which would be a syntax error:

```js
   attributeChangedCallback(name, oldVal, newVal) {
      if (oldVal === newVal) return;

      if (name === "for") {
         if (this.isConnected) {
            this.#unbindTarget();
            this.#bindTarget();
            this.#render();
         }
         return;
      }

      if (name === "value") {
         // …existing chain, unchanged…
```

Add the binding methods after `#readValueAttribute`:

```js
   /**
    * Resolve and attach to the element named by `for`.
    *
    * Listens for BOTH `input` and `change`: nova-input-date fires `input` on
    * keyboard edits and `change` on paste, so either alone would miss half
    * the user's edits.
    */
   #bindTarget() {
      const id = this.getAttribute("for");
      if (!id) return;
      const root = this.getRootNode();
      const found =
         (root.getElementById && root.getElementById(id)) ||
         document.getElementById(id);
      if (!found) {
         reportNovaError(
            this,
            "unresolved-for",
            `nova-date-picker: no element found with id "${id}"`,
            { for: id },
         );
         return;
      }
      this.#target = found;
      found.addEventListener("input", this.#onTargetChanged);
      found.addEventListener("change", this.#onTargetChanged);
      this.#adoptFromTarget();
   }

   #unbindTarget() {
      if (!this.#target) return;
      this.#target.removeEventListener("input", this.#onTargetChanged);
      this.#target.removeEventListener("change", this.#onTargetChanged);
      this.#target = null;
   }

   /** Pull the target's current value into the grid. */
   #adoptFromTarget() {
      if (!this.#target) return;
      const raw = this.#target.value;
      if (!raw) return;
      const pd = parseAnyDate(String(raw).trim());
      if (!pd) return;
      this.#value = pd;
      this.#view = pd.toPlainYearMonth();
      this.#focusDate = pd;
   }

   #onTargetChanged = () => {
      if (this.#syncing) return;
      this.#adoptFromTarget();
      this.#render();
   };

   /** Push the current selection to the bound input, if any. */
   #writeToTarget() {
      if (!this.#target || !this.#value) return;
      this.#syncing = true;
      try {
         this.#target.value = this.#value.toString();
      } catch {
         // The input rejected it (e.g. its own min/max). It owns that verdict;
         // the grid keeps its selection and does not try to override.
      } finally {
         this.#syncing = false;
      }
   }
```

Push on commit. Add the write-back to `#commit`, just before the `dispatchEvent` line:

```js
      this.#writeToTarget();
      this.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx playwright test tests/integration/nova-date-picker.spec.js --project=integration`
Expected: PASS — 72 tests.

- [ ] **Step 5: Commit**

```bash
git add js/nova-temporal/nova-date-picker.js tests/fixtures/nova-date-picker.html tests/integration/nova-date-picker.spec.js
git commit -m "feat(nova-temporal): nova-date-picker for-attribute binding to nova-input-date"
```

---

## Task 7: Wire-up — index export, demo page, README

**Files:**
- Modify: `js/nova-temporal/index.js`
- Modify: `docs/temporal/dev.html`
- Modify: `js/nova-temporal/README.md`
- Modify: `tests/integration/nova-date-picker.spec.js`

**Interfaces:**
- Consumes: the finished component from Tasks 1-6.
- Produces: `NovaDatePicker` exported from the package index; a playground instance; published documentation.

- [ ] **Step 1: Write the failing test**

Append to `tests/integration/nova-date-picker.spec.js`:

```js
test('component is exported from the package index', async ({ page }) => {
  const ok = await page.evaluate(async () => {
    const mod = await import('/js/nova-temporal/index.js');
    return typeof mod.NovaDatePicker === 'function';
  });
  expect(ok).toBe(true);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx playwright test tests/integration/nova-date-picker.spec.js --project=integration -g "package index"`
Expected: FAIL — `mod.NovaDatePicker` is `undefined`.

- [ ] **Step 3: Write the implementation**

In `js/nova-temporal/index.js`, add to the components block (after the `NovaInputDate` line):

```js
export { NovaDatePicker } from "./nova-date-picker.js";
```

In `docs/temporal/dev.html`, add the script import after the `nova-input-date.js` line:

```html
    <script type="module" src="/js/nova-temporal/nova-date-picker.js"></script>
```

In the same file, add a playground field to the **dark** card, immediately after the existing "Calendar Date" field (the one with `id="date-1"`):

```html
        <div class="nova-field">
           <label class="nova-label" for="picker-1">Date Picker (paired with Calendar Date above)</label>
           <nova-date-picker
              id="picker-1"
              for="date-1"
              format="both"
              hotkeys></nova-date-picker>
        </div>
```

And to the **light** card, immediately after the `id="date-1-light"` field:

```html
        <div class="nova-field">
           <label class="nova-label" for="picker-1-light">Date Picker (paired with Calendar Date above)</label>
           <nova-date-picker
              id="picker-1-light"
              for="date-1-light"
              format="both"
              hotkeys></nova-date-picker>
        </div>
```

In `js/nova-temporal/README.md`, add a row to the components table, after the `nova-input-date` row:

```markdown
| [nova-date-picker](#nova-date-picker) | `<nova-date-picker>` | Calendar grid for picking a date |
```

Add a row to the files table, after the `nova-input-date.js` row:

```markdown
| `nova-date-picker.js` | `<nova-date-picker>` component |
```

Add a full section immediately before the `## nova-input-ordinal-date` heading:

```markdown
## nova-date-picker

Calendar grid for picking a single date. Backed by `Temporal.PlainDate`.

Unlike the `nova-input-*` components, this one is **not form-associated** — it
has no `name` and contributes nothing to `FormData`. Pair it with a
[nova-input-date](#nova-input-date) via `for` and that input remains the form
field; the picker is a view/controller on top of it. Used standalone (no
`for`), it is a self-contained date browser driven by its own `value`.

### Attributes

| Attribute | Values | Default | Description |
|-----------|--------|---------|-------------|
| `value` | calendar date string | — | Selected date, e.g. `"2026-02-09"`. Ordinal input (`"2026-040"`) is accepted and normalized |
| `for` | element id | — | Id of a `<nova-input-date>` to sync with, bidirectionally |
| `format` | `gregorian` `ordinal` `both` | `gregorian` | Day-cell display. Does not affect the stored value |
| `week-start` | `monday` `sunday` | `monday` | First column of the grid |
| `min` | calendar date string | — | Earliest selectable date (inclusive) |
| `max` | calendar date string | — | Latest selectable date (inclusive) |
| `hotkeys` | boolean | — | Enables `n` (move focus to today) |
| `disabled` | boolean | — | Grid is inert and removed from the tab order |
| `readonly` | boolean | — | Grid is navigable but the selection cannot change |

### Value Format

`"YYYY-MM-DD"` — always, regardless of `format`. Switching `format` only
changes what is drawn in the cells.

### Properties

| Property | Type | Description |
|----------|------|-------------|
| `value` | string | `"YYYY-MM-DD"`, or `""` when nothing is selected |
| `temporal` | `Temporal.PlainDate \| null` | Typed accessor. The setter throws `TypeError` on a non-`PlainDate` |

### Events

| Event | Detail | Description |
|-------|--------|-------------|
| `change` | — | Fires on user commit (click, or `Enter`/`Space`). Bubbles and composed. Programmatic `value` assignment does **not** fire it |

### Bounds

`min` / `max` bound *selection only*. Out-of-range days stay visible in the
grid, dimmed and marked `aria-disabled` — an operator paging through a month
should still see it's the 9th, just not a pickable one. Month and year paging
is never restricted.

### Keyboard

| Key | Action |
|-----|--------|
| `ArrowRight` / `ArrowLeft` | ±1 day |
| `ArrowDown` / `ArrowUp` | ±7 days |
| `Home` / `End` | First / last day of the focused week (respects `week-start`) |
| `PageDown` / `PageUp` | ±1 month |
| `Shift+PageDown` / `Shift+PageUp` | ±1 year |
| `Enter` / `Space` | Commit the focused date |
| `n` | Move focus to today (requires `hotkeys`) |

Moving focus never commits a selection or fires `change` — only `Enter`,
`Space`, or a click does. The grid uses a roving tabindex, so it occupies a
single tab stop.

### Pairing example

```html
<nova-input-date id="obs-date" name="observation_date" value="2026-02-09"></nova-input-date>
<nova-date-picker for="obs-date" format="both" hotkeys></nova-date-picker>
```

Edits flow both ways: typing in the input moves the grid, and picking in the
grid updates the input. The two are independent about display — the grid can
run `format="ordinal"` while the input shows calendar digits.

---
```

- [ ] **Step 4: Run the full suite to verify everything passes**

Run: `npx playwright test --project=unit --project=integration`
Expected: PASS — all unit tests plus all integration tests, including the 73 `nova-date-picker` tests.

Then confirm the demo page renders both pickers:

Run: `npx playwright test tests/integration/nova-date-picker.spec.js --project=integration -g "package index"`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add js/nova-temporal/index.js js/nova-temporal/README.md docs/temporal/dev.html tests/integration/nova-date-picker.spec.js
git commit -m "docs(nova-temporal): document and demo nova-date-picker; export from index"
```

---

## Out of scope / follow-ups (do NOT do in this plan)

- `scripts/build-pages.mjs` still lists pre-rename filenames (`nova-datetime.js`, `nova-duration.js`, `nova-temporal-group.js`) that no longer exist. Pre-existing breakage, unrelated to this feature. Fix separately.
- `docs/temporal/dev.html` still has no instance of `nova-input-ordinal-date`, `nova-clock`, or `nova-elapsed` despite importing two of them. Separate cleanup.
- `tests/visual/visual.spec.js` has a hardcoded element list in its `waitForFunction`; if a `nova-date-picker` edge-case fixture is ever added, that list needs `nova-date-picker` appended. Not needed now — this plan adds no edge-case fixture.
- The popover/anchor-positioning/trigger-button layer, `<dialog>` month-year jump, zone-aware "today", range selection, and `nova-input-temporal-group` pairing are all deferred by the spec.
