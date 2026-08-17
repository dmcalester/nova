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

// `n` is a command key, not a navigation key: it means "set to now" here just
// as it does on every nova-input-* component, so it commits rather than only
// moving focus. Arrows/Home/End/PageUp are the navigation keys that must not
// commit.
test('hotkeys: n selects today and moves focus to it', async ({ page }) => {
  await pressInGrid(page, 'n', '#el-hotkeys');
  const r = await page.evaluate(() => ({
    focus: document.querySelector('#el-hotkeys').shadowRoot
      .querySelector('[role="gridcell"][tabindex="0"]').dataset.date,
    value: document.querySelector('#el-hotkeys').value,
    today: Temporal.Now.plainDateISO('UTC').toString(),
  }));
  expect(r.focus).toBe(r.today);
  expect(r.value).toBe(r.today);
});

test('hotkeys: n fires change', async ({ page }) => {
  const fired = await page.evaluate(() => {
    const el = document.querySelector('#el-hotkeys');
    let n = 0;
    el.addEventListener('change', () => n++);
    window.__count = () => n;
    return null;
  });
  await pressInGrid(page, 'n', '#el-hotkeys');
  expect(await page.evaluate(() => window.__count())).toBe(1);
});

test('hotkeys: n writes today through to the bound input', async ({ page }) => {
  await pressInGrid(page, 'n', '#el-paired-hotkeys');
  const r = await page.evaluate(() => ({
    picker: document.querySelector('#el-paired-hotkeys').value,
    input: document.querySelector('#paired-input-hk').value,
    today: Temporal.Now.plainDateISO('UTC').toString(),
  }));
  expect(r.picker).toBe(r.today);
  expect(r.input).toBe(r.today);
});

test('hotkeys: n on a readonly picker navigates but does not select', async ({ page }) => {
  await pressInGrid(page, 'n', '#el-readonly-hotkeys');
  const r = await page.evaluate(() => ({
    focus: document.querySelector('#el-readonly-hotkeys').shadowRoot
      .querySelector('[role="gridcell"][tabindex="0"]').dataset.date,
    value: document.querySelector('#el-readonly-hotkeys').value,
    today: Temporal.Now.plainDateISO('UTC').toString(),
  }));
  expect(r.focus).toBe(r.today);
  expect(r.value).toBe('2026-02-09');
});

test('hotkeys: n navigates to an out-of-range today without selecting it', async ({ page }) => {
  // Bounds are 2026-02-05..2026-02-20; today is outside that window.
  await pressInGrid(page, 'n', '#el-bounds-hotkeys');
  const r = await page.evaluate(() => ({
    focus: document.querySelector('#el-bounds-hotkeys').shadowRoot
      .querySelector('[role="gridcell"][tabindex="0"]').dataset.date,
    value: document.querySelector('#el-bounds-hotkeys').value,
    today: Temporal.Now.plainDateISO('UTC').toString(),
  }));
  expect(r.focus).toBe(r.today);
  expect(r.value).toBe('2026-02-09');
});

test('n does nothing without the hotkeys attribute', async ({ page }) => {
  await pressInGrid(page, 'n');
  expect(await focusedDate(page)).toBe('2026-02-09');
});

test('paging the view keeps exactly one cell in the tab order', async ({ page }) => {
  const n = await page.evaluate(() => {
    const el = document.querySelector('#el');
    el.shadowRoot.querySelector('.nav-next').click();
    return el.shadowRoot.querySelectorAll('[role="gridcell"][tabindex="0"]').length;
  });
  expect(n).toBe(1);
});

test('paging far from the selection still leaves the grid tabbable', async ({ page }) => {
  const n = await page.evaluate(() => {
    const el = document.querySelector('#el');
    for (let i = 0; i < 6; i++) el.shadowRoot.querySelector('.nav-next').click();
    return el.shadowRoot.querySelectorAll('[role="gridcell"][tabindex="0"]').length;
  });
  expect(n).toBe(1);
});

test('external value assignment keeps exactly one cell in the tab order', async ({ page }) => {
  // Arrow first so #focusDate is genuinely set and diverged from the new value.
  await pressInGrid(page, 'Shift+PageDown');   // focus -> 2027-02-09
  const r = await page.evaluate(() => {
    const el = document.querySelector('#el');
    el.value = '2027-11-03';
    return {
      count: el.shadowRoot.querySelectorAll('[role="gridcell"][tabindex="0"]').length,
      focus: el.shadowRoot.querySelector('[role="gridcell"][tabindex="0"]').dataset.date,
    };
  });
  expect(r.count).toBe(1);
  expect(r.focus).toBe('2027-11-03');
});

test('keyboard focus still survives a subsequent page', async ({ page }) => {
  // After paging, the grid must still be drivable by keyboard.
  await page.evaluate(() => {
    const el = document.querySelector('#el');
    el.shadowRoot.querySelector('.nav-next').click();
    el.shadowRoot.querySelector('[role="gridcell"][tabindex="0"]').focus();
  });
  await page.keyboard.press('ArrowRight');
  const n = await page.evaluate(() => document.querySelector('#el')
    .shadowRoot.querySelectorAll('[role="gridcell"][tabindex="0"]').length);
  expect(n).toBe(1);
});

test('paging moves the roving focus into the new month', async ({ page }) => {
  const d = await page.evaluate(() => {
    const el = document.querySelector('#el');   // value 2026-02-09
    el.shadowRoot.querySelector('.nav-next').click();
    return el.shadowRoot.querySelector('[role="gridcell"][tabindex="0"]').dataset.date;
  });
  // Day-of-month carried forward from Feb 9 into March.
  expect(d).toBe('2026-03-09');
});

test('arrowing after a page continues from the new month, not the old one', async ({ page }) => {
  await page.evaluate(() => {
    const el = document.querySelector('#el');
    el.shadowRoot.querySelector('.nav-next').click();
    el.shadowRoot.querySelector('[role="gridcell"][tabindex="0"]').focus();
  });
  await page.keyboard.press('ArrowRight');
  const r = await page.evaluate(() => {
    const el = document.querySelector('#el');
    return {
      focus: el.shadowRoot.querySelector('[role="gridcell"][tabindex="0"]').dataset.date,
      label: el.shadowRoot.querySelector('.month-label').textContent,
    };
  });
  expect(r.focus).toBe('2026-03-10');
  expect(r.label).toBe('March 2026');
});

test('paging into a shorter month clamps the focused day', async ({ page }) => {
  const d = await page.evaluate(() => {
    const el = document.querySelector('#el');
    el.value = '2026-01-31';
    el.shadowRoot.querySelector('.nav-next').click();   // Jan -> Feb 2026 (28 days)
    return el.shadowRoot.querySelector('[role="gridcell"][tabindex="0"]').dataset.date;
  });
  expect(d).toBe('2026-02-28');
});

test('Home respects week-start="sunday"', async ({ page }) => {
  // 2026-02-09 is a Monday; with a Sunday week start the week began 02-08.
  await pressInGrid(page, 'Home', '#el-sunday');
  expect(await focusedDate(page, '#el-sunday')).toBe('2026-02-08');
});

test('End respects week-start="sunday"', async ({ page }) => {
  await pressInGrid(page, 'End', '#el-sunday');
  expect(await focusedDate(page, '#el-sunday')).toBe('2026-02-14');
});

// --- focus model must never diverge from the rendered tab stop ---------------
// Each of these clears the selection, which drops #focusDate back to today.
// Today is in a different month than the view, so the resolved focus has to be
// pulled into the visible grid — and the model has to agree with it, or the
// next arrow key navigates from an invisible date and jumps months.

const labelAndFocus = (page, sel = '#el') =>
  page.evaluate((s) => {
    const el = document.querySelector(s);
    return {
      label: el.shadowRoot.querySelector('.month-label').textContent,
      focus: el.shadowRoot.querySelector('[role="gridcell"][tabindex="0"]').dataset.date,
    };
  }, sel);

test('clearing the value leaves focus on an in-view date that arrows sanely', async ({ page }) => {
  await page.evaluate(() => { document.querySelector('#el').value = ''; });
  const before = await focusedDate(page);
  await pressInGrid(page, 'ArrowRight');
  const r = await labelAndFocus(page);
  expect(before.startsWith('2026-02')).toBe(true);
  expect(r.label).toBe('February 2026');
  expect(r.focus.startsWith('2026-02')).toBe(true);
});

test('setting .temporal to null leaves focus on an in-view date', async ({ page }) => {
  await page.evaluate(() => { document.querySelector('#el').temporal = null; });
  const before = await focusedDate(page);
  await pressInGrid(page, 'ArrowRight');
  const r = await labelAndFocus(page);
  expect(before.startsWith('2026-02')).toBe(true);
  expect(r.label).toBe('February 2026');
  expect(r.focus.startsWith('2026-02')).toBe(true);
});

test('an unparseable value leaves focus on an in-view date', async ({ page }) => {
  await page.evaluate(() => { document.querySelector('#el').value = 'not-a-date'; });
  const before = await focusedDate(page);
  await pressInGrid(page, 'ArrowRight');
  const r = await labelAndFocus(page);
  expect(await getVal(page)).toBe('');
  expect(before.startsWith('2026-02')).toBe(true);
  expect(r.label).toBe('February 2026');
  expect(r.focus.startsWith('2026-02')).toBe(true);
});

test('clearing the bound input leaves focus on an in-view date', async ({ page }) => {
  await page.evaluate(() => {
    const input = document.querySelector('#paired-input');
    input.value = '';   // programmatic writes are silent, so poke the picker
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  });
  const before = await focusedDate(page, '#el-paired');
  await pressInGrid(page, 'ArrowRight', '#el-paired');
  const r = await labelAndFocus(page, '#el-paired');
  expect(before.startsWith('2026-02')).toBe(true);
  expect(r.label).toBe('February 2026');
  expect(r.focus.startsWith('2026-02')).toBe(true);
});

test('clicking a cell keeps keyboard focus inside the grid', async ({ page }) => {
  const active = await page.evaluate(() => {
    const el = document.querySelector('#el');
    el.shadowRoot.querySelector('[data-date="2026-02-17"]').click();
    return el.shadowRoot.activeElement?.dataset.date ?? null;
  });
  await page.keyboard.press('ArrowRight');
  expect(active).toBe('2026-02-17');
  expect(await focusedDate(page)).toBe('2026-02-18');
});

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

test('both format shows no DOY badge (per-cell spans already disambiguate)', async ({ page }) => {
  const badge = await page.evaluate(() => document.querySelector('#el-both')
    .shadowRoot.querySelector('.doy-badge'));
  expect(badge).toBe(null);
});

test('DOY badge does not accumulate across re-renders or format switches', async ({ page }) => {
  const counts = await page.evaluate(() => {
    const el = document.querySelector('#el-ordinal');
    const n = () => el.shadowRoot.querySelectorAll('.doy-badge').length;
    el.shadowRoot.querySelector('.nav-next').click();
    el.shadowRoot.querySelector('.nav-next').click();
    const afterPaging = n();
    el.setAttribute('format', 'both');
    const afterBoth = n();
    el.setAttribute('format', 'ordinal');
    const backToOrdinal = n();
    el.setAttribute('format', 'gregorian');
    const afterGregorian = n();
    return { afterPaging, afterBoth, backToOrdinal, afterGregorian };
  });
  expect(counts).toEqual({
    afterPaging: 1, afterBoth: 0, backToOrdinal: 1, afterGregorian: 0,
  });
});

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

test('disabled picker takes every cell out of the tab order', async ({ page }) => {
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

test('disabled picker removes its nav buttons from the tab order', async ({ page }) => {
  const r = await page.evaluate(() => {
    const sr = document.querySelector('#el-disabled').shadowRoot;
    return {
      prev: sr.querySelector('.nav-prev').disabled,
      next: sr.querySelector('.nav-next').disabled,
    };
  });
  expect(r).toEqual({ prev: true, next: true });
});

test('disabled picker cannot be paged via its nav buttons', async ({ page }) => {
  const label = await page.evaluate(() => {
    const el = document.querySelector('#el-disabled');
    el.shadowRoot.querySelector('.nav-next').click();
    return el.shadowRoot.querySelector('.month-label').textContent;
  });
  expect(label).toBe('February 2026');
});

test('enabled picker keeps its nav buttons operable', async ({ page }) => {
  const r = await page.evaluate(() => {
    const sr = document.querySelector('#el').shadowRoot;
    return { prev: sr.querySelector('.nav-prev').disabled, next: sr.querySelector('.nav-next').disabled };
  });
  expect(r).toEqual({ prev: false, next: false });
});

test('removing the disabled attribute restores nav buttons', async ({ page }) => {
  const r = await page.evaluate(async () => {
    const el = document.querySelector('#el-disabled');
    el.removeAttribute('disabled');
    await new Promise((r) => requestAnimationFrame(r));
    const sr = el.shadowRoot;
    return {
      prev: sr.querySelector('.nav-prev').disabled,
      tabbable: sr.querySelectorAll('[role="gridcell"][tabindex="0"]').length,
    };
  });
  // Re-enabling must also restore the grid's single tab stop.
  expect(r).toEqual({ prev: false, tabbable: 1 });
});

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

test('clearing the bound input clears the picker selection', async ({ page }) => {
  const r = await page.evaluate(() => {
    const input = document.querySelector('#paired-input');
    const picker = document.querySelector('#el-paired');
    input.value = '';                     // programmatic: silent, so poke the picker directly
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    return {
      input: input.value,
      picker: picker.value,
      selected: picker.shadowRoot.querySelectorAll('[aria-selected="true"]').length,
    };
  });
  expect(r.input).toBe('');
  expect(r.picker).toBe('');
  expect(r.selected).toBe(0);
});

test('clearing the bound input keeps exactly one cell in the tab order', async ({ page }) => {
  const n = await page.evaluate(() => {
    const input = document.querySelector('#paired-input');
    const picker = document.querySelector('#el-paired');
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    return picker.shadowRoot.querySelectorAll('[role="gridcell"][tabindex="0"]').length;
  });
  expect(n).toBe(1);
});

test('clearing then re-entering a date in the bound input re-syncs the picker', async ({ page }) => {
  const r = await page.evaluate(() => {
    const input = document.querySelector('#paired-input');
    const picker = document.querySelector('#el-paired');
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    const cleared = picker.value;
    input.value = '2026-08-20';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    return { cleared, restored: picker.value };
  });
  expect(r.cleared).toBe('');
  expect(r.restored).toBe('2026-08-20');
});

test('re-clicking the highlighted day repairs a silently cleared input', async ({ page }) => {
  const r = await page.evaluate(() => {
    const picker = document.querySelector('#el-paired');
    const input = document.querySelector('#paired-input');
    let fired = 0;
    picker.addEventListener('change', () => fired++);
    input.value = '';   // fully silent: the picker never hears about it
    picker.shadowRoot.querySelector('[data-date="2026-02-09"]').click();
    return { input: input.value, picker: picker.value, fired };
  });
  expect(r.input).toBe('2026-02-09');
  expect(r.picker).toBe('2026-02-09');
  expect(r.fired).toBe(0);   // the selection genuinely did not change
});

test('the aria-live month label is not touched while arrowing within a month', async ({ page }) => {
  await page.evaluate(() => {
    window.__mut = 0;
    const label = document.querySelector('#el').shadowRoot.querySelector('.month-label');
    new MutationObserver((recs) => { window.__mut += recs.length; })
      .observe(label, { childList: true });
  });
  await pressInGrid(page, 'ArrowRight');   // 02-10
  await page.keyboard.press('ArrowRight'); // 02-11
  await page.keyboard.press('ArrowRight'); // 02-12
  const sameMonth = await page.evaluate(async () => {
    await new Promise((r) => requestAnimationFrame(r));
    return window.__mut;
  });
  expect(sameMonth).toBe(0);

  await page.evaluate(() => {
    document.querySelector('#el').shadowRoot.querySelector('.nav-next').click();
  });
  const afterPaging = await page.evaluate(async () => {
    await new Promise((r) => requestAnimationFrame(r));
    return window.__mut;
  });
  expect(afterPaging).toBe(1);
});

test('the grid has an accessible name from the month label', async ({ page }) => {
  const r = await page.evaluate(() => {
    const sr = document.querySelector('#el').shadowRoot;
    const id = sr.querySelector('[role="grid"]').getAttribute('aria-labelledby');
    return { id, text: id ? sr.getElementById(id)?.textContent : null };
  });
  expect(r.id).toBeTruthy();
  expect(r.text).toBe('February 2026');
});

test('readonly is exposed to assistive tech as aria-readonly on the grid', async ({ page }) => {
  const r = await page.evaluate(() => ({
    readonly: document.querySelector('#el-readonly').shadowRoot
      .querySelector('[role="grid"]').getAttribute('aria-readonly'),
    normal: document.querySelector('#el').shadowRoot
      .querySelector('[role="grid"]').getAttribute('aria-readonly'),
  }));
  expect(r.readonly).toBe('true');
  expect(r.normal).toBe(null);   // absent, not "false"
});

test('disabled is exposed to assistive tech as aria-disabled on the host', async ({ page }) => {
  const r = await page.evaluate(() => ({
    disabled: document.querySelector('#el-disabled').getAttribute('aria-disabled'),
    normal: document.querySelector('#el').getAttribute('aria-disabled'),
  }));
  expect(r.disabled).toBe('true');
  expect(r.normal).toBe(null);
});

test('removing disabled also removes aria-disabled from the host', async ({ page }) => {
  const after = await page.evaluate(async () => {
    const el = document.querySelector('#el-disabled');
    el.removeAttribute('disabled');
    await new Promise((r) => requestAnimationFrame(r));
    return el.getAttribute('aria-disabled');
  });
  expect(after).toBe(null);
});

test('each day cell carries a full-date aria-label', async ({ page }) => {
  const label = await page.evaluate(() => document.querySelector('#el').shadowRoot
    .querySelector('[data-date="2026-02-09"]').getAttribute('aria-label'));
  expect(label).toBe('9 February 2026');
});

test('ordinal cells still announce the full date, not a bare day-of-year', async ({ page }) => {
  const r = await page.evaluate(() => {
    const cell = document.querySelector('#el-ordinal').shadowRoot
      .querySelector('[data-date="2026-02-09"]');
    return { text: cell.textContent, label: cell.getAttribute('aria-label') };
  });
  expect(r.text).toBe('040');
  expect(r.label).toBe('9 February 2026');
});

test('component is exported from the package index', async ({ page }) => {
  const ok = await page.evaluate(async () => {
    const mod = await import('/js/nova-temporal/index.js');
    return typeof mod.NovaDatePicker === 'function';
  });
  expect(ok).toBe(true);
});

// ── Visual states: hover, selected, today ───────────────────────────────────

test('the selected day gets the inverted fill', async ({ page }) => {
  const r = await page.evaluate(() => {
    const sr = document.querySelector('#el').shadowRoot;
    const sel = sr.querySelector('[aria-selected="true"]');
    const plain = sr.querySelector('[data-date="2026-02-17"]');
    const bg = (el) => getComputedStyle(el).backgroundColor;
    const fg = (el) => getComputedStyle(el).color;
    return { selDate: sel.dataset.date, selBg: bg(sel), selFg: fg(sel),
             plainBg: bg(plain), plainFg: fg(plain) };
  });
  expect(r.selDate).toBe('2026-02-09');
  // The selected cell must differ from an ordinary cell on BOTH axes.
  expect(r.selBg).not.toBe(r.plainBg);
  expect(r.selFg).not.toBe(r.plainFg);
  // And it must be a real painted fill, not transparent.
  expect(r.selBg).not.toBe('rgba(0, 0, 0, 0)');
});

test('hovering a day paints an inset ring without shifting layout', async ({ page }) => {
  const cell = page.locator('#el').locator('[data-date="2026-02-17"]');
  const before = await page.evaluate(() => {
    const c = document.querySelector('#el').shadowRoot
      .querySelector('[data-date="2026-02-17"]');
    const cs = getComputedStyle(c);
    return { shadow: cs.boxShadow, w: c.getBoundingClientRect().width };
  });
  await cell.hover();
  const after = await page.evaluate(() => {
    const c = document.querySelector('#el').shadowRoot
      .querySelector('[data-date="2026-02-17"]');
    const cs = getComputedStyle(c);
    return { shadow: cs.boxShadow, w: c.getBoundingClientRect().width };
  });
  expect(before.shadow).toBe('none');
  expect(after.shadow).toContain('inset');
  // Inset ring, so the cell must not change size.
  expect(after.w).toBe(before.w);
});

test('out-of-range days get no hover ring', async ({ page }) => {
  const cell = page.locator('#el-bounds').locator('[data-date="2026-02-03"]');
  await cell.hover();
  const shadow = await page.evaluate(() => getComputedStyle(
    document.querySelector('#el-bounds').shadowRoot
      .querySelector('[data-date="2026-02-03"]')).boxShadow);
  expect(shadow).toBe('none');
});

test('adjacent-month days still get a hover ring (they are selectable)', async ({ page }) => {
  const cell = page.locator('#el').locator('[data-date="2026-03-04"]');
  await cell.hover();
  const shadow = await page.evaluate(() => getComputedStyle(
    document.querySelector('#el').shadowRoot
      .querySelector('[data-date="2026-03-04"]')).boxShadow);
  expect(shadow).toContain('inset');
});

test('today is marked, and only today', async ({ page }) => {
  const r = await page.evaluate(() => {
    const el = document.querySelector('#el-empty');   // view starts on today's month
    const marked = [...el.shadowRoot.querySelectorAll('.today')];
    return { count: marked.length, date: marked[0]?.dataset.date,
             today: Temporal.Now.plainDateISO('UTC').toString() };
  });
  expect(r.count).toBe(1);
  expect(r.date).toBe(r.today);
});

test('the today dot is painted via ::after so it survives the selected fill', async ({ page }) => {
  const r = await page.evaluate(() => {
    const el = document.querySelector('#el-empty');
    const cell = el.shadowRoot.querySelector('.today');
    const dot = getComputedStyle(cell, '::after');
    return { content: dot.content, bg: dot.backgroundColor };
  });
  expect(r.content).not.toBe('none');
  expect(r.bg).not.toBe('rgba(0, 0, 0, 0)');
});

test('a month with no today has no marker', async ({ page }) => {
  // #el views February 2026, which is not the current month.
  const n = await page.evaluate(() => document.querySelector('#el')
    .shadowRoot.querySelectorAll('.today').length);
  expect(n).toBe(0);
});

test('focus ring uses the real focus token, not a currentColor fallback', async ({ page }) => {
  // The old rule referenced --input-focus-color, which does not exist anywhere
  // in the repo, so it silently resolved to currentColor. Pin the outline to
  // the token that does exist, and prove it differs from currentColor.
  const r = await page.evaluate(() => {
    const el = document.querySelector('#el');
    const cell = el.shadowRoot.querySelector('[role="gridcell"][tabindex="0"]');
    cell.focus();
    const cs = getComputedStyle(cell);
    // Resolve the token through a throwaway probe so we compare like with like.
    const probe = document.createElement('span');
    probe.style.color = 'var(--input-text-color--focus)';
    el.shadowRoot.appendChild(probe);
    const resolved = getComputedStyle(probe).color;
    probe.remove();
    return { outline: cs.outlineColor, text: cs.color, resolved };
  });
  expect(r.resolved).not.toBe('');
  expect(r.outline).toBe(r.resolved);
  expect(r.outline).not.toBe(r.text); // would be equal under currentColor
});
