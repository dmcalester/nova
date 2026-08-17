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

  .out-of-range {
    opacity: 0.3;
    cursor: not-allowed;
  }

  .doy {
    font-size: 0.625em;
    opacity: 0.7;
    line-height: 1;
  }

  .doy-badge {
    font-size: 0.625em;
    letter-spacing: 0.08em;
    opacity: 0.7;
    border: 1px solid currentColor;
    border-radius: 0.2rem;
    padding-inline: 0.25rem;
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
      return ["value", "week-start", "format", "min", "max", "disabled", "readonly", "for"];
   }

   /** @type {Temporal.PlainDate|null} */
   #value = null;
   /** @type {Temporal.PlainYearMonth} */
   #view;
   #grid;
   #monthLabel;
   #navPrev;
   #navNext;
   /** @type {Temporal.PlainDate|null} */
   #focusDate = null;
   /** @type {HTMLElement|null} */
   #doyBadge = null;
   #lastReportedBound = { min: null, max: null };
   /** @type {HTMLElement|null} */
   #target = null;
   #syncing = false;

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
      this.#navPrev = prev;

      this.#monthLabel = document.createElement("span");
      this.#monthLabel.className = "month-label";
      this.#monthLabel.setAttribute("aria-live", "polite");

      const next = document.createElement("button");
      next.type = "button";
      next.className = "nav-next";
      next.textContent = "›";
      next.setAttribute("aria-label", "Next month");
      next.addEventListener("click", () => this.#shiftView({ months: 1 }));
      this.#navNext = next;

      header.append(prev, this.#monthLabel, next);

      this.#grid = document.createElement("div");
      this.#grid.setAttribute("role", "grid");

      this.shadowRoot.append(header, this.#grid);
      this.#grid.addEventListener("click", this.#onGridClick);
      this.#grid.addEventListener("keydown", this.#onKeyDown);

      this.#view = Temporal.Now.plainDateISO("UTC").toPlainYearMonth();
   }

   connectedCallback() {
      this.#readValueAttribute();
      // attributeChangedCallback runs before connectedCallback (both for
      // parsed HTML and imperative setAttribute-then-append), so any
      // invalid-bound error from the pre-connection render fired while
      // disconnected and couldn't bubble to document listeners. Reset the
      // dedupe here so the first post-connection render re-reports it.
      this.#lastReportedBound = { min: null, max: null };
      this.#bindTarget();
      this.#render();
   }

   disconnectedCallback() {
      this.#unbindTarget();
   }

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
         this.#readValueAttribute();
         this.#render();
      } else if (
         name === "week-start" || name === "format" ||
         name === "min" || name === "max" ||
         name === "disabled" || name === "readonly"
      ) {
         this.#render();
      }
   }

   /** @returns {"monday"|"sunday"} */
   get weekStart() {
      return this.getAttribute("week-start") === "sunday" ? "sunday" : "monday";
   }

   /** @returns {"gregorian"|"ordinal"|"both"} */
   get format() {
      const f = this.getAttribute("format");
      return f === "ordinal" || f === "both" ? f : "gregorian";
   }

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
         this.#focusDate = null;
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
      this.#focusDate = null;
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
         this.#focusDate = null;
         return;
      }
      const pd = parseAnyDate(String(v).trim());
      if (!pd) {
         this.#value = null;
         this.#focusDate = null;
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
      this.#focusDate = null;
   }

   #readValueAttribute() {
      this.#setValue(this.getAttribute("value") || "");
   }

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
      if (!raw) {
         // An empty bound input is a real state, not a no-op: mirror it so the
         // two can't silently disagree. #view is left alone so the operator
         // keeps their place in the calendar.
         this.#value = null;
         this.#focusDate = null;
         return;
      }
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

   /** @param {{months?: number, years?: number}} delta */
   #shiftView(delta) {
      this.#view = this.#view.add(delta);
      // Move the roving focus into the new month. Without this, a later arrow
      // key would read a focus date from the month we just paged away from and
      // snap the view back, silently discarding the page.
      const day = this.#effectiveFocusDate().day;
      this.#focusDate = this.#view.toPlainDate({
         day: Math.min(day, this.#view.daysInMonth),
      });
      this.#render();
   }

   #onGridClick = (e) => {
      const cell = e.target.closest?.('[role="gridcell"]');
      if (!cell) return;
      const pd = parseAnyDate(cell.dataset.date);
      if (pd) this.#commit(pd);
   };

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
      if (this.disabled) return;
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

   /**
    * Apply a user-initiated selection: update state, re-render, and notify.
    * No-op (and no event) when the date is already selected.
    *
    * @param {Temporal.PlainDate} date
    */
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
      this.#writeToTarget();
      this.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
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

   #render() {
      this.#navPrev.disabled = this.disabled;
      this.#navNext.disabled = this.disabled;

      this.#grid.replaceChildren();
      this.#renderWeekdayHeader();

      this.#monthLabel.textContent =
         `${MONTH_NAMES[this.#view.month - 1]} ${this.#view.year}`;

      this.#syncDoyBadge();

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
         this.#grid.appendChild(row);
      }

      if (!this.disabled && !this.#grid.querySelector('[role="gridcell"][tabindex="0"]')) {
         const first = this.#grid.querySelector(
            '[role="gridcell"]:not(.outside)',
         );
         if (first) first.tabIndex = 0;
      }
   }
}

customElements.define("nova-date-picker", NovaDatePicker);
