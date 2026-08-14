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
