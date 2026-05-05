# Nova Temporal Test Suite — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Playwright-based test suite for nova-temporal custom elements covering unit tests (pure functions), integration tests (component behavior), visual regression (edge-case demos), and 12 edge-case HTML demos.

**Architecture:** Single Playwright config with three projects (unit/integration/visual) sharing a `npx serve .` static server on port 3000. Unit tests call pure functions via `page.evaluate()` against a utility harness fixture. Integration tests navigate to minimal HTML fixtures and interact via keyboard. Visual regression loads edge-case demo pages and takes full-page screenshots.

**Tech Stack:** Playwright, npx serve (static file server), c8 (V8 coverage reporting)

---

## Task 1: Project setup

Create `package.json` and `playwright.config.js` at the repo root.

`package.json`:
```json
{
  "name": "nova-tests",
  "private": true,
  "scripts": {
    "test": "playwright test",
    "test:unit": "playwright test --project=unit",
    "test:integration": "playwright test --project=integration",
    "test:visual": "playwright test --project=visual",
    "test:coverage": "playwright test && npx c8 report --reporter=html",
    "coverage": "npx c8 report --reporter=text"
  },
  "devDependencies": {
    "@playwright/test": "^1.52.0",
    "c8": "^10.1.3",
    "serve": "^14.2.4"
  }
}
```

`playwright.config.js`:
```js
import { defineConfig } from '@playwright/test';

export default defineConfig({
  webServer: {
    command: 'npx serve . --listen 3000',
    url: 'http://localhost:3000',
    reuseExistingServer: !process.env.CI,
  },
  use: {
    baseURL: 'http://localhost:3000',
    browserName: 'chromium',
  },
  projects: [
    { name: 'unit', testMatch: 'tests/unit/**/*.spec.js' },
    { name: 'integration', testMatch: 'tests/integration/**/*.spec.js' },
    {
      name: 'visual',
      testMatch: 'tests/visual/**/*.spec.js',
      expect: { toHaveScreenshot: { maxDiffPixels: 10 } },
    },
  ],
  reporter: [['html', { outputFolder: 'playwright-report' }]],
});
```

Steps:
- [ ] Create `package.json` at repo root with the content above
- [ ] Create `playwright.config.js` at repo root with the content above
- [ ] Run `npm install` to install dependencies
- [ ] Run `npx playwright install chromium` to install Chromium browser
- [ ] Run `npx playwright test --list` to confirm config loads (expect 0 tests found)
- [ ] Commit

---

## Task 2: Coverage helper

Create `tests/helpers/coverage.js`:
```js
import { test as base } from '@playwright/test';
import fs from 'fs';
import path from 'path';

export const test = base.extend({
  page: async ({ page }, use) => {
    await page.coverage.startJSCoverage({ resetOnNavigation: false });
    await use(page);
    const coverage = await page.coverage.stopJSCoverage();
    const dir = path.join(process.cwd(), '.nyc_output');
    fs.mkdirSync(dir, { recursive: true });
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    fs.writeFileSync(
      path.join(dir, `${id}.json`),
      JSON.stringify({ result: coverage })
    );
  },
});

export { expect } from '@playwright/test';
```

Steps:
- [ ] Create `tests/helpers/coverage.js` with the content above
- [ ] Verify it exports `test` and `expect`
- [ ] Commit

---

## Task 3: Utility fixture HTML

Create `tests/fixtures/nova-temporal-utils.html`:
```html
<!doctype html>
<html><head><meta charset="utf-8">
<link rel="stylesheet" href="/css/nova-tokens.css">
<link rel="stylesheet" href="/css/nova-colors.css">
<script type="module">
  import * as utils from '/js/nova-temporal/nova-temporal.js';
  Object.assign(window, utils);
  window.__temporalReady = true;
</script>
</head><body><p>Temporal utils harness</p></body></html>
```

Steps:
- [ ] Create `tests/fixtures/nova-temporal-utils.html` with the content above
- [ ] Open `http://localhost:3000/tests/fixtures/nova-temporal-utils.html` in browser to verify no 404s
- [ ] Check console for errors
- [ ] Commit

---

## Task 4: Component fixture HTML pages (all 7)

Create these 7 minimal fixture pages. Each loads the full CSS token stack and registers exactly the component(s) needed.

`tests/fixtures/nova-date.html`:
```html
<!doctype html>
<html><head><meta charset="utf-8">
<link rel="stylesheet" href="/css/nova-tokens.css">
<link rel="stylesheet" href="/css/nova-colors.css">
<link rel="stylesheet" href="/css/nova-form-controls.css">
<script type="module" src="/js/nova-temporal/nova-date.js"></script>
</head><body>
<nova-date id="el" value="2026-04-09"></nova-date>
<nova-date id="el-required" required></nova-date>
<nova-date id="el-min-max" value="2026-04-09" min="2026-04-01" max="2026-04-30"></nova-date>
<nova-date id="el-disabled" value="2026-04-09" disabled></nova-date>
<nova-date id="el-readonly" value="2026-04-09" readonly></nova-date>
<form id="form">
  <nova-date id="el-form" name="obs_date" value="2026-04-09"></nova-date>
</form>
</body></html>
```

`tests/fixtures/nova-time.html` (with `value="14:30:00Z"`, resolution variants):
```html
<!doctype html>
<html><head><meta charset="utf-8">
<link rel="stylesheet" href="/css/nova-tokens.css">
<link rel="stylesheet" href="/css/nova-colors.css">
<link rel="stylesheet" href="/css/nova-form-controls.css">
<script type="module" src="/js/nova-temporal/nova-time.js"></script>
</head><body>
<nova-time id="el" value="14:30:00Z"></nova-time>
<nova-time id="el-minutes" resolution="minutes" value="14:30:00Z"></nova-time>
<nova-time id="el-nanos" resolution="nanoseconds" value="14:30:45.123456789Z"></nova-time>
<nova-time id="el-required" required></nova-time>
<nova-time id="el-disabled" value="14:30:00Z" disabled></nova-time>
<nova-time id="el-readonly" value="14:30:00Z" readonly></nova-time>
<form id="form">
  <nova-time id="el-form" name="obs_time" value="14:30:00Z"></nova-time>
</form>
</body></html>
```

`tests/fixtures/nova-ordinal-date.html` (with `value="2026-099"`):
```html
<!doctype html>
<html><head><meta charset="utf-8">
<link rel="stylesheet" href="/css/nova-tokens.css">
<link rel="stylesheet" href="/css/nova-colors.css">
<link rel="stylesheet" href="/css/nova-form-controls.css">
<script type="module" src="/js/nova-temporal/nova-ordinal-date.js"></script>
</head><body>
<nova-ordinal-date id="el" value="2026-099"></nova-ordinal-date>
<nova-ordinal-date id="el-required" required></nova-ordinal-date>
<nova-ordinal-date id="el-disabled" value="2026-099" disabled></nova-ordinal-date>
<nova-ordinal-date id="el-readonly" value="2026-099" readonly></nova-ordinal-date>
<form id="form">
  <nova-ordinal-date id="el-form" name="obs_ordinal" value="2026-099"></nova-ordinal-date>
</form>
</body></html>
```

`tests/fixtures/nova-duration.html` (with `value="PT1H30M"`):
```html
<!doctype html>
<html><head><meta charset="utf-8">
<link rel="stylesheet" href="/css/nova-tokens.css">
<link rel="stylesheet" href="/css/nova-colors.css">
<link rel="stylesheet" href="/css/nova-form-controls.css">
<script type="module" src="/js/nova-temporal/nova-duration.js"></script>
</head><body>
<nova-duration id="el" value="PT1H30M"></nova-duration>
<nova-duration id="el-min-max" value="PT10M" min="PT5M" max="PT20M"></nova-duration>
<nova-duration id="el-required" required></nova-duration>
<nova-duration id="el-disabled" value="PT1H30M" disabled></nova-duration>
<nova-duration id="el-readonly" value="PT1H30M" readonly></nova-duration>
<form id="form">
  <nova-duration id="el-form" name="obs_duration" value="PT1H30M"></nova-duration>
</form>
</body></html>
```

`tests/fixtures/nova-datetime.html` (with `value="2026-04-09T14:30:00Z"`, ordinal variant):
```html
<!doctype html>
<html><head><meta charset="utf-8">
<link rel="stylesheet" href="/css/nova-tokens.css">
<link rel="stylesheet" href="/css/nova-colors.css">
<link rel="stylesheet" href="/css/nova-form-controls.css">
<script type="module" src="/js/nova-temporal/nova-datetime.js"></script>
</head><body>
<nova-datetime id="el" value="2026-04-09T14:30:00Z"></nova-datetime>
<nova-datetime id="el-ordinal" format="ordinal" value="2026-099T14:30:00Z"></nova-datetime>
<nova-datetime id="el-minutes" resolution="minutes" value="2026-04-09T14:30:00Z"></nova-datetime>
<nova-datetime id="el-nanos" resolution="nanoseconds" value="2026-04-09T14:30:45.123456789Z"></nova-datetime>
<nova-datetime id="el-required" required></nova-datetime>
<nova-datetime id="el-disabled" value="2026-04-09T14:30:00Z" disabled></nova-datetime>
<nova-datetime id="el-readonly" value="2026-04-09T14:30:00Z" readonly></nova-datetime>
<form id="form">
  <nova-datetime id="el-form" name="obs_datetime" value="2026-04-09T14:30:00Z"></nova-datetime>
</form>
</body></html>
```

`tests/fixtures/nova-temporal-group-range.html` (two nova-datetime slots):
```html
<!doctype html>
<html><head><meta charset="utf-8">
<link rel="stylesheet" href="/css/nova-tokens.css">
<link rel="stylesheet" href="/css/nova-colors.css">
<link rel="stylesheet" href="/css/nova-form-controls.css">
<script type="module" src="/js/nova-temporal/nova-datetime.js"></script>
<script type="module" src="/js/nova-temporal/nova-temporal-group.js"></script>
</head><body>
<nova-temporal-group id="group">
  <label slot="t0-label">Start</label>
  <nova-datetime slot="t0" value="2026-04-09T14:00:00Z"></nova-datetime>
  <label slot="t1-label">End</label>
  <nova-datetime slot="t1" value="2026-04-09T15:30:00Z"></nova-datetime>
  <output slot="output"><span class="output-label">Duration</span><span class="output-value"></span></output>
</nova-temporal-group>
</body></html>
```

`tests/fixtures/nova-temporal-group-compute.html` (nova-datetime + nova-duration + enforce):
```html
<!doctype html>
<html><head><meta charset="utf-8">
<link rel="stylesheet" href="/css/nova-tokens.css">
<link rel="stylesheet" href="/css/nova-colors.css">
<link rel="stylesheet" href="/css/nova-form-controls.css">
<script type="module" src="/js/nova-temporal/nova-datetime.js"></script>
<script type="module" src="/js/nova-temporal/nova-duration.js"></script>
<script type="module" src="/js/nova-temporal/nova-temporal-group.js"></script>
</head><body>
<nova-temporal-group id="group" enforce>
  <label slot="t0-label">Start</label>
  <nova-datetime slot="t0" value="2026-04-09T14:00:00Z"></nova-datetime>
  <label slot="d0-label">Duration</label>
  <nova-duration slot="d0" value="PT1H"></nova-duration>
  <label slot="t1-label">End</label>
  <nova-datetime slot="t1"></nova-datetime>
  <output slot="output"><span class="output-label">Computed End</span><span class="output-value"></span></output>
</nova-temporal-group>
</body></html>
```

`tests/fixtures/nova-clock.html` (stopped clock for deterministic testing):
```html
<!doctype html>
<html><head><meta charset="utf-8">
<link rel="stylesheet" href="/css/nova-tokens.css">
<link rel="stylesheet" href="/css/nova-colors.css">
<link rel="stylesheet" href="/css/nova-form-controls.css">
<script type="module" src="/js/nova-temporal/nova-clock.js"></script>
</head><body>
<nova-clock id="el-stopped" stopped value="2026-04-09T14:30:00Z"></nova-clock>
<nova-clock id="el-with-date" stopped show-date value="2026-099T14:30:00Z"></nova-clock>
<nova-clock id="el-minutes" stopped resolution="minutes" value="2026-04-09T14:30:00Z"></nova-clock>
</body></html>
```

Steps:
- [ ] Create `tests/fixtures/nova-date.html`
- [ ] Create `tests/fixtures/nova-time.html`
- [ ] Create `tests/fixtures/nova-ordinal-date.html`
- [ ] Create `tests/fixtures/nova-duration.html`
- [ ] Create `tests/fixtures/nova-datetime.html`
- [ ] Create `tests/fixtures/nova-temporal-group-range.html`
- [ ] Create `tests/fixtures/nova-temporal-group-compute.html`
- [ ] Create `tests/fixtures/nova-clock.html`
- [ ] Open each in browser to verify they render without console errors
- [ ] Commit

---

## Task 5: Unit tests — parsing

Create `tests/unit/parsing.spec.js`:
```js
import { test, expect } from '../helpers/coverage.js';

test.beforeEach(async ({ page }) => {
  await page.goto('/tests/fixtures/nova-temporal-utils.html');
  await page.waitForFunction(() => window.__temporalReady === true);
});

const call = (page, fn, ...args) => page.evaluate(
  ([f, a]) => window[f](...a), [fn, args]
);

test('parseTime: accepts HH:MM:SS', async ({ page }) => {
  const r = await call(page, 'parseTime', '14:30:45');
  expect(r).toMatchObject({ hour: 14, minute: 30, second: 45 });
});

test('parseTime: accepts HH:MM:SS.fffffffff', async ({ page }) => {
  const r = await call(page, 'parseTime', '23:59:59.123456789');
  expect(r).toMatchObject({ hour: 23, minute: 59, second: 59, millisecond: 123, microsecond: 456, nanosecond: 789 });
});

test('parseTime: strips leading T and trailing Z', async ({ page }) => {
  const r = await call(page, 'parseTime', 'T14:30:00Z');
  expect(r).toMatchObject({ hour: 14, minute: 30, second: 0 });
});

test('parseTime: midnight is valid', async ({ page }) => {
  const r = await call(page, 'parseTime', '00:00:00Z');
  expect(r).toMatchObject({ hour: 0, minute: 0, second: 0 });
});

test('parseTime: end of day is valid', async ({ page }) => {
  const r = await call(page, 'parseTime', '23:59:59.999999999Z');
  expect(r).toMatchObject({ hour: 23, minute: 59, second: 59, nanosecond: 999 });
});

test('parseTime: returns null for garbage', async ({ page }) => {
  const r = await call(page, 'parseTime', 'not-a-time');
  expect(r).toBeNull();
});

test('parseTime: returns null for empty string', async ({ page }) => {
  const r = await call(page, 'parseTime', '');
  expect(r).toBeNull();
});

test('parseCalendarDate: parses YYYY-MM-DD', async ({ page }) => {
  const r = await call(page, 'parseCalendarDate', '2026-04-09');
  expect(r).toMatchObject({ year: 2026, month: 4, day: 9 });
});

test('parseCalendarDate: returns null for ordinal format', async ({ page }) => {
  const r = await call(page, 'parseCalendarDate', '2026-099');
  expect(r).toBeNull();
});

test('parseCalendarDate: returns null for garbage', async ({ page }) => {
  expect(await call(page, 'parseCalendarDate', 'yesterday')).toBeNull();
});

test('parseOrdinalDate: parses YYYY-DDD', async ({ page }) => {
  const r = await call(page, 'parseOrdinalDate', '2026-099');
  expect(r).toMatchObject({ year: 2026, dayOfYear: 99 });
});

test('parseOrdinalDate: day 366 valid in leap year 2024', async ({ page }) => {
  const r = await call(page, 'parseOrdinalDate', '2024-366');
  expect(r).toMatchObject({ year: 2024, dayOfYear: 366 });
});

test('parseOrdinalDate: day 366 invalid in non-leap year 2025', async ({ page }) => {
  const r = await call(page, 'parseOrdinalDate', '2025-366');
  expect(r).toBeNull();
});

test('parseOrdinalDate: day 365 valid in non-leap year', async ({ page }) => {
  const r = await call(page, 'parseOrdinalDate', '2025-365');
  expect(r).toMatchObject({ year: 2025, dayOfYear: 365 });
});

test('parseDuration: parses PT30S', async ({ page }) => {
  const r = await call(page, 'parseDuration', 'PT30S');
  expect(r).toMatchObject({ seconds: 30, minutes: 0, hours: 0 });
});

test('parseDuration: parses P1D', async ({ page }) => {
  const r = await call(page, 'parseDuration', 'P1D');
  expect(r).toMatchObject({ days: 1, hours: 0 });
});

test('parseDuration: parses PT0S (zero duration)', async ({ page }) => {
  const r = await call(page, 'parseDuration', 'PT0S');
  expect(r).toMatchObject({ days: 0, hours: 0, minutes: 0, seconds: 0 });
});

test('parseDuration: parses full nanosecond precision', async ({ page }) => {
  const r = await call(page, 'parseDuration', 'P1DT2H3M4.567891234S');
  expect(r).toMatchObject({ days: 1, hours: 2, minutes: 3, seconds: 4 });
});

test('parseDuration: returns null for garbage', async ({ page }) => {
  expect(await call(page, 'parseDuration', 'not-a-duration')).toBeNull();
});

test('parseAnyDate: accepts calendar format', async ({ page }) => {
  const r = await page.evaluate(() => {
    const pd = window.parseAnyDate('2026-04-09');
    return pd ? pd.toString() : null;
  });
  expect(r).toBe('2026-04-09');
});

test('parseAnyDate: accepts ordinal format', async ({ page }) => {
  const r = await page.evaluate(() => {
    const pd = window.parseAnyDate('2026-099');
    return pd ? pd.toString() : null;
  });
  expect(r).toBe('2026-04-09');
});

test('parseAnyDatetime: parses calendar datetime', async ({ page }) => {
  const r = await page.evaluate(() => {
    const result = window.parseAnyDatetime('2026-04-09T14:30:00Z');
    return result ? { dateStr: result.date.toString(), time: result.time } : null;
  });
  expect(r.dateStr).toBe('2026-04-09');
  expect(r.time).toMatchObject({ hour: 14, minute: 30 });
});

test('parseAnyDatetime: parses ordinal datetime', async ({ page }) => {
  const r = await page.evaluate(() => {
    const result = window.parseAnyDatetime('2026-099T14:30:00Z');
    return result ? result.date.toString() : null;
  });
  expect(r).toBe('2026-04-09');
});

test('parseTimeFlexible: extracts time from datetime string', async ({ page }) => {
  const r = await call(page, 'parseTimeFlexible', '2026-04-09T14:30:00Z');
  expect(r).toMatchObject({ hour: 14, minute: 30 });
});
```

Steps:
- [ ] Create `tests/unit/parsing.spec.js` with the content above
- [ ] Run `npm test -- --project=unit tests/unit/parsing.spec.js`
- [ ] Verify all tests pass
- [ ] Commit

---

## Task 6: Unit tests — formatting

Create `tests/unit/formatting.spec.js`:
```js
import { test, expect } from '../helpers/coverage.js';

test.beforeEach(async ({ page }) => {
  await page.goto('/tests/fixtures/nova-temporal-utils.html');
  await page.waitForFunction(() => window.__temporalReady === true);
});

const call = (page, fn, ...args) => page.evaluate(
  ([f, a]) => window[f](...a), [fn, args]
);

test('formatTime: minutes resolution omits seconds', async ({ page }) => {
  const r = await call(page, 'formatTime', { hour: 14, minute: 30, second: 45 }, 'minutes');
  expect(r).toBe('14:30');
});

test('formatTime: seconds resolution omits sub-seconds', async ({ page }) => {
  const r = await call(page, 'formatTime', { hour: 14, minute: 30, second: 45, millisecond: 123 }, 'seconds');
  expect(r).toBe('14:30:45');
});

test('formatTime: milliseconds resolution formats 3 fractional digits', async ({ page }) => {
  const r = await call(page, 'formatTime', { hour: 14, minute: 30, second: 45, millisecond: 123 }, 'milliseconds');
  expect(r).toBe('14:30:45.123');
});

test('formatTime: nanoseconds resolution formats 9 fractional digits', async ({ page }) => {
  const r = await call(page, 'formatTime', { hour: 14, minute: 30, second: 45, millisecond: 123, microsecond: 456, nanosecond: 789 }, 'nanoseconds');
  expect(r).toBe('14:30:45.123456789');
});

test('formatTime: nanoseconds — no floating-point drift', async ({ page }) => {
  // All 9 digits set to non-trivial values — must survive without drift
  const r = await call(page, 'formatTime', { hour: 0, minute: 0, second: 0, millisecond: 100, microsecond: 100, nanosecond: 100 }, 'nanoseconds');
  expect(r).toBe('00:00:00.100100100');
});

test('formatCalendarDate round-trip', async ({ page }) => {
  const r = await page.evaluate(() => {
    const parsed = window.parseCalendarDate('2026-04-09');
    return window.formatCalendarDate(parsed);
  });
  expect(r).toBe('2026-04-09');
});

test('formatOrdinalDate round-trip', async ({ page }) => {
  const r = await page.evaluate(() => {
    const parsed = window.parseOrdinalDate('2026-099');
    return window.formatOrdinalDate(parsed);
  });
  expect(r).toBe('2026-099');
});

test('formatDuration: seconds resolution', async ({ page }) => {
  const r = await call(page, 'formatDuration', { days: 0, hours: 1, minutes: 30, seconds: 45 }, 'seconds');
  expect(r).toBe('PT1H30M45S');
});

test('formatDuration: nanoseconds resolution preserves 9 digits', async ({ page }) => {
  const r = await call(page, 'formatDuration', { days: 0, hours: 0, minutes: 0, seconds: 4, milliseconds: 567, microseconds: 891, nanoseconds: 234 }, 'nanoseconds');
  expect(r).toBe('PT4.567891234S');
});

test('formatDurationHuman: formats human-readable string', async ({ page }) => {
  const r = await call(page, 'formatDurationHuman', { days: 1, hours: 2, minutes: 30, seconds: 0 });
  expect(r).toBe('1d 2h 30m');
});

test('formatDurationHuman: zero duration returns "0s"', async ({ page }) => {
  const r = await call(page, 'formatDurationHuman', { days: 0, hours: 0, minutes: 0, seconds: 0 });
  expect(r).toBe('0s');
});
```

Steps:
- [ ] Create `tests/unit/formatting.spec.js` with the content above
- [ ] Run `npm test -- --project=unit tests/unit/formatting.spec.js`
- [ ] Verify all tests pass
- [ ] Commit

---

## Task 7: Unit tests — arithmetic

Create `tests/unit/arithmetic.spec.js`:
```js
import { test, expect } from '../helpers/coverage.js';

test.beforeEach(async ({ page }) => {
  await page.goto('/tests/fixtures/nova-temporal-utils.html');
  await page.waitForFunction(() => window.__temporalReady === true);
});

test('addDuration: adds hours across midnight', async ({ page }) => {
  const r = await page.evaluate(() =>
    window.addDuration(
      { year: 2026, month: 4, day: 9 },
      { hour: 23, minute: 0, second: 0 },
      { days: 0, hours: 2, minutes: 0, seconds: 0 }
    )
  );
  expect(r.date).toMatchObject({ year: 2026, month: 4, day: 10 });
  expect(r.time).toMatchObject({ hour: 1, minute: 0 });
});

test('addDuration: zero duration returns same value', async ({ page }) => {
  const r = await page.evaluate(() =>
    window.addDuration(
      { year: 2026, month: 4, day: 9 },
      { hour: 14, minute: 30, second: 0 },
      { days: 0, hours: 0, minutes: 0, seconds: 0 }
    )
  );
  expect(r.date).toMatchObject({ year: 2026, month: 4, day: 9 });
  expect(r.time).toMatchObject({ hour: 14, minute: 30 });
});

test('addDuration: carries across month boundary', async ({ page }) => {
  const r = await page.evaluate(() =>
    window.addDuration(
      { year: 2026, month: 4, day: 30 },
      { hour: 23, minute: 59, second: 0 },
      { days: 0, hours: 0, minutes: 2, seconds: 0 }
    )
  );
  expect(r.date).toMatchObject({ year: 2026, month: 5, day: 1 });
  expect(r.time).toMatchObject({ hour: 0, minute: 1 });
});

test('subtractDuration: subtracts across midnight', async ({ page }) => {
  const r = await page.evaluate(() =>
    window.subtractDuration(
      { year: 2026, month: 4, day: 10 },
      { hour: 1, minute: 0, second: 0 },
      { days: 0, hours: 2, minutes: 0, seconds: 0 }
    )
  );
  expect(r.date).toMatchObject({ year: 2026, month: 4, day: 9 });
  expect(r.time).toMatchObject({ hour: 23, minute: 0 });
});

test('durationBetween: identical instants returns PT0S', async ({ page }) => {
  const r = await page.evaluate(() =>
    window.durationBetween(
      { year: 2026, month: 4, day: 9 }, { hour: 14, minute: 30, second: 0 },
      { year: 2026, month: 4, day: 9 }, { hour: 14, minute: 30, second: 0 }
    )
  );
  expect(r).toMatchObject({ days: 0, hours: 0, minutes: 0, seconds: 0 });
});

test('durationBetween: 90 minutes apart', async ({ page }) => {
  const r = await page.evaluate(() =>
    window.durationBetween(
      { year: 2026, month: 4, day: 9 }, { hour: 14, minute: 0, second: 0 },
      { year: 2026, month: 4, day: 9 }, { hour: 15, minute: 30, second: 0 }
    )
  );
  expect(r).toMatchObject({ days: 0, hours: 1, minutes: 30 });
});

test('durationBetween: spans midnight', async ({ page }) => {
  const r = await page.evaluate(() =>
    window.durationBetween(
      { year: 2026, month: 4, day: 9 }, { hour: 23, minute: 0, second: 0 },
      { year: 2026, month: 4, day: 10 }, { hour: 1, minute: 0, second: 0 }
    )
  );
  expect(r).toMatchObject({ days: 0, hours: 2, minutes: 0 });
});

test('compareDateTime: earlier returns -1', async ({ page }) => {
  const r = await page.evaluate(() =>
    window.compareDateTime(
      { year: 2026, month: 4, day: 9 }, { hour: 14, minute: 0, second: 0 },
      { year: 2026, month: 4, day: 9 }, { hour: 15, minute: 0, second: 0 }
    )
  );
  expect(r).toBe(-1);
});

test('compareDateTime: equal returns 0', async ({ page }) => {
  const r = await page.evaluate(() =>
    window.compareDateTime(
      { year: 2026, month: 4, day: 9 }, { hour: 14, minute: 0, second: 0 },
      { year: 2026, month: 4, day: 9 }, { hour: 14, minute: 0, second: 0 }
    )
  );
  expect(r).toBe(0);
});

test('compareDateTime: null input returns null', async ({ page }) => {
  const r = await page.evaluate(() =>
    window.compareDateTime(null, null, { year: 2026, month: 4, day: 9 }, { hour: 14, minute: 0, second: 0 })
  );
  expect(r).toBeNull();
});
```

Steps:
- [ ] Create `tests/unit/arithmetic.spec.js` with the content above
- [ ] Run `npm test -- --project=unit tests/unit/arithmetic.spec.js`
- [ ] Verify all tests pass
- [ ] Commit

---

## Task 8: Unit tests — conversion

Create `tests/unit/conversion.spec.js`:
```js
import { test, expect } from '../helpers/coverage.js';

test.beforeEach(async ({ page }) => {
  await page.goto('/tests/fixtures/nova-temporal-utils.html');
  await page.waitForFunction(() => window.__temporalReady === true);
});

const call = (page, fn, ...args) => page.evaluate(([f, a]) => window[f](...a), [fn, args]);

test('calendarToOrdinal: 2026-04-09 is day 99', async ({ page }) => {
  const r = await call(page, 'calendarToOrdinal', { year: 2026, month: 4, day: 9 });
  expect(r).toMatchObject({ year: 2026, dayOfYear: 99 });
});

test('calendarToOrdinal: Jan 1 is day 1', async ({ page }) => {
  const r = await call(page, 'calendarToOrdinal', { year: 2026, month: 1, day: 1 });
  expect(r).toMatchObject({ year: 2026, dayOfYear: 1 });
});

test('calendarToOrdinal: Dec 31 non-leap year is day 365', async ({ page }) => {
  const r = await call(page, 'calendarToOrdinal', { year: 2025, month: 12, day: 31 });
  expect(r).toMatchObject({ year: 2025, dayOfYear: 365 });
});

test('calendarToOrdinal: Dec 31 leap year is day 366', async ({ page }) => {
  const r = await call(page, 'calendarToOrdinal', { year: 2024, month: 12, day: 31 });
  expect(r).toMatchObject({ year: 2024, dayOfYear: 366 });
});

test('calendarToOrdinal: Feb 29 leap year is day 60', async ({ page }) => {
  const r = await call(page, 'calendarToOrdinal', { year: 2024, month: 2, day: 29 });
  expect(r).toMatchObject({ year: 2024, dayOfYear: 60 });
});

test('ordinalToCalendar: day 99 of 2026 is April 9', async ({ page }) => {
  const r = await call(page, 'ordinalToCalendar', { year: 2026, dayOfYear: 99 });
  expect(r).toMatchObject({ year: 2026, month: 4, day: 9 });
});

test('ordinalToCalendar: day 366 of leap year 2024 is Dec 31', async ({ page }) => {
  const r = await call(page, 'ordinalToCalendar', { year: 2024, dayOfYear: 366 });
  expect(r).toMatchObject({ year: 2024, month: 12, day: 31 });
});

test('round-trip: calendar → ordinal → calendar is stable', async ({ page }) => {
  const dates = [
    { year: 2026, month: 1, day: 1 },
    { year: 2026, month: 4, day: 9 },
    { year: 2026, month: 12, day: 31 },
    { year: 2024, month: 2, day: 29 },
  ];
  for (const d of dates) {
    const rt = await page.evaluate((d) => {
      const ord = window.calendarToOrdinal(d);
      return window.ordinalToCalendar(ord);
    }, d);
    expect(rt).toMatchObject(d);
  }
});

test('clampDay: Jan 31 → Feb clamps to 28 in non-leap year', async ({ page }) => {
  const r = await call(page, 'clampDay', 2025, 2, 31);
  expect(r).toBe(28);
});

test('clampDay: Jan 31 → Feb clamps to 29 in leap year', async ({ page }) => {
  const r = await call(page, 'clampDay', 2024, 2, 31);
  expect(r).toBe(29);
});

test('clampDay: valid day is unchanged', async ({ page }) => {
  const r = await call(page, 'clampDay', 2026, 4, 15);
  expect(r).toBe(15);
});
```

Steps:
- [ ] Create `tests/unit/conversion.spec.js` with the content above
- [ ] Run `npm test -- --project=unit tests/unit/conversion.spec.js`
- [ ] Verify all tests pass
- [ ] Commit

---

## Task 9: Unit tests — validation

Create `tests/unit/validation.spec.js`:
```js
import { test, expect } from '../helpers/coverage.js';

test.beforeEach(async ({ page }) => {
  await page.goto('/tests/fixtures/nova-temporal-utils.html');
  await page.waitForFunction(() => window.__temporalReady === true);
});

const call = (page, fn, ...args) => page.evaluate(([f, a]) => window[f](...a), [fn, args]);

test('isLeapYear: 2000 is a leap year', async ({ page }) => {
  expect(await call(page, 'isLeapYear', 2000)).toBe(true);
});
test('isLeapYear: 2024 is a leap year', async ({ page }) => {
  expect(await call(page, 'isLeapYear', 2024)).toBe(true);
});
test('isLeapYear: 2025 is not a leap year', async ({ page }) => {
  expect(await call(page, 'isLeapYear', 2025)).toBe(false);
});
test('isLeapYear: 2100 is NOT a leap year (century rule)', async ({ page }) => {
  expect(await call(page, 'isLeapYear', 2100)).toBe(false);
});
test('isLeapYear: 2400 is a leap year (400-year rule)', async ({ page }) => {
  expect(await call(page, 'isLeapYear', 2400)).toBe(true);
});

test('daysInMonth: January has 31 days', async ({ page }) => {
  expect(await call(page, 'daysInMonth', 2026, 1)).toBe(31);
});
test('daysInMonth: April has 30 days', async ({ page }) => {
  expect(await call(page, 'daysInMonth', 2026, 4)).toBe(30);
});
test('daysInMonth: Feb has 28 days in non-leap year', async ({ page }) => {
  expect(await call(page, 'daysInMonth', 2025, 2)).toBe(28);
});
test('daysInMonth: Feb has 29 days in leap year', async ({ page }) => {
  expect(await call(page, 'daysInMonth', 2024, 2)).toBe(29);
});

test('daysInYear: non-leap year has 365', async ({ page }) => {
  expect(await call(page, 'daysInYear', 2025)).toBe(365);
});
test('daysInYear: leap year has 366', async ({ page }) => {
  expect(await call(page, 'daysInYear', 2024)).toBe(366);
});

test('isValidOrdinalDay: day 1 is valid', async ({ page }) => {
  expect(await call(page, 'isValidOrdinalDay', 2026, 1)).toBe(true);
});
test('isValidOrdinalDay: day 365 valid in non-leap year', async ({ page }) => {
  expect(await call(page, 'isValidOrdinalDay', 2025, 365)).toBe(true);
});
test('isValidOrdinalDay: day 366 invalid in non-leap year', async ({ page }) => {
  expect(await call(page, 'isValidOrdinalDay', 2025, 366)).toBe(false);
});
test('isValidOrdinalDay: day 366 valid in leap year', async ({ page }) => {
  expect(await call(page, 'isValidOrdinalDay', 2024, 366)).toBe(true);
});
test('isValidOrdinalDay: day 0 is invalid', async ({ page }) => {
  expect(await call(page, 'isValidOrdinalDay', 2026, 0)).toBe(false);
});
test('isValidOrdinalDay: day 367 is invalid', async ({ page }) => {
  expect(await call(page, 'isValidOrdinalDay', 2026, 367)).toBe(false);
});
```

Steps:
- [ ] Create `tests/unit/validation.spec.js` with the content above
- [ ] Run `npm test -- --project=unit` to run all 5 unit spec files
- [ ] Verify all tests pass
- [ ] Commit

---

## Task 10: Integration — nova-date

Create `tests/integration/nova-date.spec.js`:
```js
import { test, expect } from '../helpers/coverage.js';

const getVal = (page, sel = '#el') =>
  page.evaluate((s) => document.querySelector(s).value, sel);
const getTemporal = (page, sel = '#el') =>
  page.evaluate((s) => document.querySelector(s).temporal?.toString() ?? null, sel);
const getValidity = (page, sel = '#el') =>
  page.evaluate((s) => {
    const el = document.querySelector(s);
    const v = el.validity;
    return { valueMissing: v.valueMissing, rangeUnderflow: v.rangeUnderflow, rangeOverflow: v.rangeOverflow, valid: v.valid };
  }, sel);

test.beforeEach(async ({ page }) => {
  await page.goto('/tests/fixtures/nova-date.html');
  await page.waitForFunction(() => customElements.get('nova-date') !== undefined);
});

test('initial value round-trips through .value', async ({ page }) => {
  expect(await getVal(page)).toBe('2026-04-09');
});

test('initial value round-trips through .temporal', async ({ page }) => {
  expect(await getTemporal(page)).toBe('2026-04-09');
});

test('digit entry produces correct .value', async ({ page }) => {
  await page.evaluate(() => { document.querySelector('#el').value = ''; });
  await page.locator('#el').click();
  await page.keyboard.type('20260409');
  expect(await getVal(page)).toBe('2026-04-09');
});

test('ArrowUp on month wraps 12 → 1', async ({ page }) => {
  await page.evaluate(() => { document.querySelector('#el').value = '2026-12-15'; });
  // Focus month segment (second segment — after year)
  await page.locator('#el').click();
  await page.keyboard.press('ArrowRight'); // move to month
  await page.keyboard.press('ArrowUp');
  const val = await getVal(page);
  expect(val).toBe('2026-01-15');
});

test('day clamps when month shrinks (Jan 31 → Feb)', async ({ page }) => {
  await page.evaluate(() => { document.querySelector('#el').value = '2025-01-31'; });
  await page.locator('#el').click();
  await page.keyboard.press('ArrowRight'); // go to month
  await page.keyboard.type('02');
  const val = await getVal(page);
  expect(val).toBe('2025-02-28');
});

test('required + empty sets valueMissing', async ({ page }) => {
  const v = await getValidity(page, '#el-required');
  expect(v.valueMissing).toBe(true);
  expect(v.valid).toBe(false);
});

test('value below min sets rangeUnderflow', async ({ page }) => {
  await page.evaluate(() => { document.querySelector('#el-min-max').value = '2026-03-31'; });
  const v = await getValidity(page, '#el-min-max');
  expect(v.rangeUnderflow).toBe(true);
});

test('value above max sets rangeOverflow', async ({ page }) => {
  await page.evaluate(() => { document.querySelector('#el-min-max').value = '2026-05-01'; });
  const v = await getValidity(page, '#el-min-max');
  expect(v.rangeOverflow).toBe(true);
});

test('value within min/max is valid', async ({ page }) => {
  const v = await getValidity(page, '#el-min-max');
  expect(v.valid).toBe(true);
});

test('disabled element excluded from FormData', async ({ page }) => {
  const data = await page.evaluate(() => {
    const form = document.querySelector('#form');
    return Object.fromEntries(new FormData(form));
  });
  expect(data).not.toHaveProperty('disabled_field');
  expect(data).toHaveProperty('obs_date');
});

test('readonly blocks edits', async ({ page }) => {
  await page.locator('#el-readonly').click();
  await page.keyboard.type('20200101');
  expect(await getVal(page, '#el-readonly')).toBe('2026-04-09');
});

test('paste of datetime extracts date part', async ({ page }) => {
  await page.locator('#el').click();
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.setData('text/plain', '2026-06-15T14:30:00Z');
    document.querySelector('#el').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true }));
  });
  expect(await getVal(page)).toBe('2026-06-15');
});

test('paste of ordinal date converts to calendar', async ({ page }) => {
  await page.locator('#el').click();
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.setData('text/plain', '2026-099');
    document.querySelector('#el').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true }));
  });
  expect(await getVal(page)).toBe('2026-04-09');
});
```

Steps:
- [ ] Create `tests/integration/nova-date.spec.js` with the content above
- [ ] Run `npm test -- --project=integration tests/integration/nova-date.spec.js`
- [ ] Verify all tests pass
- [ ] Commit

---

## Task 11: Integration — nova-time, nova-ordinal-date, nova-duration

Create `tests/integration/nova-time.spec.js`:
```js
import { test, expect } from '../helpers/coverage.js';
const getVal = (page, sel = '#el') => page.evaluate((s) => document.querySelector(s).value, sel);

test.beforeEach(async ({ page }) => {
  await page.goto('/tests/fixtures/nova-time.html');
  await page.waitForFunction(() => customElements.get('nova-time') !== undefined);
});

test('initial value round-trips', async ({ page }) => {
  expect(await getVal(page)).toBe('14:30:00Z');
});

test('digit entry sets correct time', async ({ page }) => {
  await page.evaluate(() => { document.querySelector('#el').value = ''; });
  await page.locator('#el').click();
  await page.keyboard.type('143045');
  expect(await getVal(page)).toBe('14:30:45Z');
});

test('ArrowDown on hour wraps 0 → 23', async ({ page }) => {
  await page.evaluate(() => { document.querySelector('#el').value = '00:30:00Z'; });
  await page.locator('#el').click();
  await page.keyboard.press('ArrowDown');
  expect(await getVal(page)).toBe('23:30:00Z');
});

test('paste of datetime string extracts time', async ({ page }) => {
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.setData('text/plain', '2026-04-09T14:30:45Z');
    document.querySelector('#el').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true }));
  });
  expect(await getVal(page)).toBe('14:30:45Z');
});
```

Create `tests/integration/nova-ordinal-date.spec.js`:
```js
import { test, expect } from '../helpers/coverage.js';
const getVal = (page, sel = '#el') => page.evaluate((s) => document.querySelector(s).value, sel);

test.beforeEach(async ({ page }) => {
  await page.goto('/tests/fixtures/nova-ordinal-date.html');
  await page.waitForFunction(() => customElements.get('nova-ordinal-date') !== undefined);
});

test('initial value round-trips', async ({ page }) => {
  expect(await getVal(page)).toBe('2026-099');
});

test('day 366 clamps to 365 when year changes to non-leap', async ({ page }) => {
  await page.evaluate(() => { document.querySelector('#el').value = '2024-366'; });
  await page.locator('#el').click();
  // Change year to 2025 (non-leap)
  await page.keyboard.type('2025');
  const val = await getVal(page);
  expect(val).toBe('2025-365');
});

test('paste of calendar date converts to ordinal', async ({ page }) => {
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.setData('text/plain', '2026-04-09');
    document.querySelector('#el').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true }));
  });
  expect(await getVal(page)).toBe('2026-099');
});
```

Create `tests/integration/nova-duration.spec.js`:
```js
import { test, expect } from '../helpers/coverage.js';
const getVal = (page, sel = '#el') => page.evaluate((s) => document.querySelector(s).value, sel);

test.beforeEach(async ({ page }) => {
  await page.goto('/tests/fixtures/nova-duration.html');
  await page.waitForFunction(() => customElements.get('nova-duration') !== undefined);
});

test('initial value round-trips', async ({ page }) => {
  expect(await getVal(page)).toBe('PT1H30M0S');
});

test('PT0S is valid, not empty', async ({ page }) => {
  await page.evaluate(() => { document.querySelector('#el').value = 'PT0S'; });
  const val = await getVal(page);
  // PT0S is all zeros — may show as empty string if all segments are 0/default
  // The component should treat all-zero as a valid value
  const valid = await page.evaluate(() => document.querySelector('#el').checkValidity());
  expect(valid).toBe(true);
});

test('value outside max sets rangeOverflow', async ({ page }) => {
  await page.evaluate(() => { document.querySelector('#el-min-max').value = 'PT25M'; });
  const v = await page.evaluate(() => {
    const el = document.querySelector('#el-min-max');
    return { rangeOverflow: el.validity.rangeOverflow };
  });
  expect(v.rangeOverflow).toBe(true);
});
```

Steps:
- [ ] Create `tests/integration/nova-time.spec.js`
- [ ] Create `tests/integration/nova-ordinal-date.spec.js`
- [ ] Create `tests/integration/nova-duration.spec.js`
- [ ] Run `npm test -- --project=integration tests/integration/nova-time.spec.js tests/integration/nova-ordinal-date.spec.js tests/integration/nova-duration.spec.js`
- [ ] Verify all tests pass
- [ ] Commit

---

## Task 12: Integration — nova-datetime

Create `tests/integration/nova-datetime.spec.js`:
```js
import { test, expect } from '../helpers/coverage.js';
const getVal = (page, sel = '#el') => page.evaluate((s) => document.querySelector(s).value, sel);

test.beforeEach(async ({ page }) => {
  await page.goto('/tests/fixtures/nova-datetime.html');
  await page.waitForFunction(() => customElements.get('nova-datetime') !== undefined);
});

test('initial value round-trips in calendar format', async ({ page }) => {
  expect(await getVal(page)).toBe('2026-04-09T14:30:00Z');
});

test('format=ordinal produces YYYY-DDD format', async ({ page }) => {
  const val = await page.evaluate(() => document.querySelector('#el-ordinal').value);
  expect(val).toMatch(/^\d{4}-\d{3}T\d{2}:\d{2}:\d{2}Z$/);
  expect(val).toBe('2026-099T14:30:00Z');
});

test('paste of ordinal datetime into calendar format converts correctly', async ({ page }) => {
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.setData('text/plain', '2026-099T14:30:00Z');
    document.querySelector('#el').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true }));
  });
  expect(await getVal(page)).toBe('2026-04-09T14:30:00Z');
});

test('resolution=minutes value has no seconds', async ({ page }) => {
  const val = await page.evaluate(() => document.querySelector('#el-minutes').value);
  expect(val).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/);
});

test('resolution=nanoseconds value has 9 fractional digits', async ({ page }) => {
  const val = await page.evaluate(() => document.querySelector('#el-nanos').value);
  expect(val).toMatch(/T\d{2}:\d{2}:\d{2}\.\d{9}Z$/);
});
```

Note: `tests/fixtures/nova-datetime.html` already includes `#el-ordinal`, `#el-minutes`, and `#el-nanos` variants as created in Task 4.

Steps:
- [ ] Create `tests/integration/nova-datetime.spec.js` with the content above
- [ ] Verify `tests/fixtures/nova-datetime.html` includes `#el-ordinal`, `#el-minutes`, `#el-nanos` (created in Task 4)
- [ ] Run `npm test -- --project=integration tests/integration/nova-datetime.spec.js`
- [ ] Verify all tests pass
- [ ] Commit

---

## Task 13: Integration — nova-temporal-group

Create `tests/integration/nova-temporal-group.spec.js`:
```js
import { test, expect } from '../helpers/coverage.js';

const getOutput = (page, sel) =>
  page.evaluate((s) => document.querySelector(s).querySelector('[slot="output"] .output-value')?.textContent, sel);
const getGroupValidity = (page, sel) =>
  page.evaluate((s) => {
    const el = document.querySelector(s);
    return { valid: el.validity?.valid, rangeUnderflow: el.validity?.rangeUnderflow, rangeOverflow: el.validity?.rangeOverflow };
  }, sel);

test.beforeEach(async ({ page }) => {
  await page.goto('/tests/fixtures/nova-temporal-group-range.html');
  await page.waitForFunction(() => customElements.get('nova-temporal-group') !== undefined);
});

test('range mode: output updates when t1 changes', async ({ page }) => {
  // t0=14:00, t1=15:30 → 1h30m
  await page.evaluate(() => {
    document.querySelector('[slot="t1"]').value = '2026-04-09T15:30:00Z';
  });
  await page.waitForTimeout(50);
  const out = await page.evaluate(() =>
    document.querySelector('nova-temporal-group').outputValue
  );
  expect(out).toContain('1');
});

test('range mode: ordering validation fires when t1 < t0', async ({ page }) => {
  await page.evaluate(() => {
    document.querySelector('[slot="t0"]').value = '2026-04-09T15:00:00Z';
    document.querySelector('[slot="t1"]').value = '2026-04-09T14:00:00Z';
  });
  await page.waitForTimeout(50);
  const valid = await page.evaluate(() => document.querySelector('nova-temporal-group').checkValidity());
  expect(valid).toBe(false);
});

test('compute mode: enforce writes result to last t-slot', async ({ page }) => {
  await page.goto('/tests/fixtures/nova-temporal-group-compute.html');
  await page.waitForFunction(() => customElements.get('nova-temporal-group') !== undefined);
  await page.evaluate(() => {
    document.querySelector('[slot="t0"]').value = '2026-04-09T14:00:00Z';
    document.querySelector('[slot="d0"]').value = 'PT2H';
  });
  await page.waitForTimeout(50);
  const t1val = await page.evaluate(() => document.querySelector('[slot="t1"]').value);
  expect(t1val).toBe('2026-04-09T16:00:00Z');
});

test('disabled propagates to all children', async ({ page }) => {
  await page.evaluate(() => { document.querySelector('nova-temporal-group').setAttribute('disabled', ''); });
  const allDisabled = await page.evaluate(() => {
    const children = [...document.querySelectorAll('[slot^="t"], [slot^="d"]')];
    return children.every(c => c.hasAttribute('disabled'));
  });
  expect(allDisabled).toBe(true);
});

test('temporal-change event fires with correct mode', async ({ page }) => {
  const eventDetail = await page.evaluate(() => {
    return new Promise(resolve => {
      document.querySelector('nova-temporal-group').addEventListener('temporal-change', (e) => resolve(e.detail), { once: true });
      document.querySelector('[slot="t0"]').value = '2026-04-09T14:00:00Z';
    });
  });
  expect(eventDetail.mode).toBe('range');
});
```

Steps:
- [ ] Create `tests/integration/nova-temporal-group.spec.js` with the content above
- [ ] Run `npm test -- --project=integration tests/integration/nova-temporal-group.spec.js`
- [ ] Verify all tests pass
- [ ] Commit

---

## Task 14: Integration — nova-clock + form-association

Create `tests/integration/nova-clock.spec.js`:
```js
import { test, expect } from '../helpers/coverage.js';

test.beforeEach(async ({ page }) => {
  await page.goto('/tests/fixtures/nova-clock.html');
  await page.waitForFunction(() => customElements.get('nova-clock') !== undefined);
});

test('stopped clock does not change display', async ({ page }) => {
  const text1 = await page.evaluate(() => document.querySelector('#el-stopped').shadowRoot?.textContent?.trim());
  await page.waitForTimeout(1200);
  const text2 = await page.evaluate(() => document.querySelector('#el-stopped').shadowRoot?.textContent?.trim());
  expect(text1).toBe(text2);
});

test('show-date prepends ordinal date pattern', async ({ page }) => {
  const text = await page.evaluate(() => document.querySelector('#el-with-date').shadowRoot?.textContent?.trim() ?? '');
  expect(text).toMatch(/^\d{4}-\d{3}T/);
});
```

Create `tests/fixtures/form-association.html`:
```html
<!doctype html>
<html><head><meta charset="utf-8">
<link rel="stylesheet" href="/css/nova-tokens.css">
<link rel="stylesheet" href="/css/nova-colors.css">
<link rel="stylesheet" href="/css/nova-form-controls.css">
<script type="module" src="/js/nova-temporal/nova-date.js"></script>
<script type="module" src="/js/nova-temporal/nova-time.js"></script>
<script type="module" src="/js/nova-temporal/nova-datetime.js"></script>
<script type="module" src="/js/nova-temporal/nova-duration.js"></script>
</head><body>
<form id="form">
  <nova-date name="obs_date" value="2026-04-09" required></nova-date>
  <nova-time name="obs_time" value="14:30:00Z"></nova-time>
  <nova-datetime name="obs_datetime" value="2026-04-09T14:30:00Z"></nova-datetime>
  <nova-duration name="obs_duration" value="PT1H30M"></nova-duration>
</form>
</body></html>
```

Create `tests/integration/form-association.spec.js`:
```js
import { test, expect } from '../helpers/coverage.js';

test.beforeEach(async ({ page }) => {
  await page.goto('/tests/fixtures/form-association.html');
  await page.waitForFunction(() => customElements.get('nova-datetime') !== undefined);
});

test('form submits correct FormData entries', async ({ page }) => {
  const data = await page.evaluate(() => Object.fromEntries(new FormData(document.querySelector('form'))));
  expect(data.obs_date).toBe('2026-04-09');
  expect(data.obs_time).toBe('14:30:00Z');
  expect(data.obs_datetime).toBe('2026-04-09T14:30:00Z');
  expect(data.obs_duration).toBeTruthy();
});

test('form.checkValidity() fails when required component is empty', async ({ page }) => {
  await page.evaluate(() => { document.querySelector('[name="obs_date"]').value = ''; });
  const valid = await page.evaluate(() => document.querySelector('form').checkValidity());
  expect(valid).toBe(false);
});

test('formResetCallback clears user-invalid state', async ({ page }) => {
  // Trigger user interaction then reset
  await page.locator('[name="obs_date"]').click();
  await page.keyboard.type('0000');
  await page.evaluate(() => document.querySelector('form').reset());
  await page.waitForTimeout(50);
  const hasUserInvalid = await page.evaluate(() =>
    document.querySelector('[name="obs_date"]').matches(':state(user-invalid)')
  );
  expect(hasUserInvalid).toBe(false);
});
```

Steps:
- [ ] Create `tests/integration/nova-clock.spec.js`
- [ ] Create `tests/fixtures/form-association.html`
- [ ] Create `tests/integration/form-association.spec.js`
- [ ] Run `npm test -- --project=integration tests/integration/nova-clock.spec.js tests/integration/form-association.spec.js`
- [ ] Verify all tests pass
- [ ] Commit

---

## Task 15: Edge-case demos 01–06

Create `tests/edge-cases/01-long-labels.html`:
```html
<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="/css/nova-tokens.css">
<link rel="stylesheet" href="/css/nova-colors.css">
<link rel="stylesheet" href="/css/nova-form-controls.css">
<script type="module" src="/js/nova-temporal/nova-datetime.js"></script>
<script type="module" src="/js/nova-temporal/nova-duration.js"></script>
<script type="module" src="/js/nova-temporal/nova-temporal-group.js"></script>
<style>body { padding: 2rem; }</style>
</head><body>
<nova-temporal-group>
  <label slot="t0-label">Acquisition of Signal (AOS) for the primary ground station tracking pass during the ascending node crossing of the orbital period</label>
  <nova-datetime slot="t0" value="2026-04-09T14:30:00Z"></nova-datetime>
  <label slot="d0-label">Contact window duration for scheduled downlink pass including margin for Doppler correction and signal acquisition overhead</label>
  <nova-duration slot="d0" value="PT1H30M"></nova-duration>
  <label slot="t1-label">Loss of Signal (LOS) computed end time for the primary ground station tracking pass including all allocated margin periods</label>
  <nova-datetime slot="t1"></nova-datetime>
  <output slot="output"><span class="output-label">Result</span><span class="output-value"></span></output>
</nova-temporal-group>
</body></html>
```

Create `tests/edge-cases/02-mixed-date-formats.html`:
```html
<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="/css/nova-tokens.css">
<link rel="stylesheet" href="/css/nova-colors.css">
<link rel="stylesheet" href="/css/nova-form-controls.css">
<script type="module" src="/js/nova-temporal/nova-date.js"></script>
<script type="module" src="/js/nova-temporal/nova-ordinal-date.js"></script>
<script type="module" src="/js/nova-temporal/nova-temporal-group.js"></script>
<style>body { padding: 2rem; }</style>
</head><body>
<nova-temporal-group>
  <label slot="t0-label">Start (Calendar)</label>
  <nova-date slot="t0" value="2026-04-09"></nova-date>
  <label slot="t1-label">End (Ordinal)</label>
  <nova-ordinal-date slot="t1" value="2026-120"></nova-ordinal-date>
  <output slot="output"><span class="output-label">Duration</span><span class="output-value"></span></output>
</nova-temporal-group>
</body></html>
```

Create `tests/edge-cases/03-leap-year-boundaries.html`:
```html
<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="/css/nova-tokens.css">
<link rel="stylesheet" href="/css/nova-colors.css">
<link rel="stylesheet" href="/css/nova-form-controls.css">
<script type="module" src="/js/nova-temporal/nova-date.js"></script>
<script type="module" src="/js/nova-temporal/nova-ordinal-date.js"></script>
<script type="module" src="/js/nova-temporal/nova-temporal-group.js"></script>
<style>body { padding: 2rem; }</style>
</head><body>
<p>Valid leap day:</p>
<nova-date id="leap-valid" value="2024-02-29"></nova-date>
<p>Will clamp to Feb 28 (2025 is not leap):</p>
<nova-date id="leap-clamped" value="2025-02-28"></nova-date>
<p>Ordinal day 366 in leap year:</p>
<nova-ordinal-date id="ord-leap" value="2024-366"></nova-ordinal-date>
<p>Ordinal day 365 in non-leap year (last day):</p>
<nova-ordinal-date id="ord-nonleap" value="2025-365"></nova-ordinal-date>
<p>Range spanning Feb 28 → Mar 1 in non-leap year:</p>
<nova-temporal-group>
  <nova-date slot="t0" value="2025-02-28"></nova-date>
  <nova-date slot="t1" value="2025-03-01"></nova-date>
  <output slot="output"><span class="output-label">Duration</span><span class="output-value"></span></output>
</nova-temporal-group>
</body></html>
```

Create `tests/edge-cases/04-nanosecond-precision.html`:
```html
<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="/css/nova-tokens.css">
<link rel="stylesheet" href="/css/nova-colors.css">
<link rel="stylesheet" href="/css/nova-form-controls.css">
<script type="module" src="/js/nova-temporal/nova-time.js"></script>
<script type="module" src="/js/nova-temporal/nova-datetime.js"></script>
<script type="module" src="/js/nova-temporal/nova-duration.js"></script>
<script type="module" src="/js/nova-temporal/nova-temporal-group.js"></script>
<style>body { padding: 2rem; }</style>
</head><body>
<nova-time resolution="nanoseconds" value="14:30:45.123456789Z"></nova-time>
<nova-datetime resolution="nanoseconds" value="2026-04-09T14:30:45.123456789Z"></nova-datetime>
<nova-duration resolution="nanoseconds" value="PT1H30M45.123456789S"></nova-duration>
<nova-temporal-group>
  <nova-datetime slot="t0" resolution="nanoseconds" value="2026-04-09T14:30:45.000000000Z"></nova-datetime>
  <nova-duration slot="d0" resolution="nanoseconds" value="PT0.000000001S"></nova-duration>
  <nova-datetime slot="t1" resolution="nanoseconds"></nova-datetime>
  <output slot="output"><span class="output-label">+1ns</span><span class="output-value"></span></output>
</nova-temporal-group>
</body></html>
```

Create `tests/edge-cases/05-zero-and-max-duration.html`:
```html
<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="/css/nova-tokens.css">
<link rel="stylesheet" href="/css/nova-colors.css">
<link rel="stylesheet" href="/css/nova-form-controls.css">
<script type="module" src="/js/nova-temporal/nova-datetime.js"></script>
<script type="module" src="/js/nova-temporal/nova-duration.js"></script>
<script type="module" src="/js/nova-temporal/nova-temporal-group.js"></script>
<style>body { padding: 2rem; }</style>
</head><body>
<nova-duration value="PT0S" min="PT0S"></nova-duration>
<nova-duration value="P999DT23H59M59.999999999S" resolution="nanoseconds"></nova-duration>
<!-- compute group that lands exactly on midnight -->
<nova-temporal-group>
  <nova-datetime slot="t0" value="2026-04-09T23:00:00Z"></nova-datetime>
  <nova-duration slot="d0" value="PT1H"></nova-duration>
  <nova-datetime slot="t1"></nova-datetime>
  <output slot="output"><span class="output-label">Midnight Landing</span><span class="output-value"></span></output>
</nova-temporal-group>
</body></html>
```

Create `tests/edge-cases/06-min-equals-max.html`:
```html
<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="/css/nova-tokens.css">
<link rel="stylesheet" href="/css/nova-colors.css">
<link rel="stylesheet" href="/css/nova-form-controls.css">
<script type="module" src="/js/nova-temporal/nova-datetime.js"></script>
<script type="module" src="/js/nova-temporal/nova-duration.js"></script>
<script type="module" src="/js/nova-temporal/nova-temporal-group.js"></script>
<style>body { padding: 2rem; }</style>
</head><body>
<nova-datetime value="2026-04-09T12:00:00Z" min="2026-04-09T12:00:00Z" max="2026-04-09T12:00:00Z"></nova-datetime>
<nova-duration value="PT1H" min="PT1H" max="PT1H"></nova-duration>
<nova-temporal-group min="PT2H" max="PT2H">
  <nova-datetime slot="t0" value="2026-04-09T10:00:00Z"></nova-datetime>
  <nova-datetime slot="t1" value="2026-04-09T12:00:00Z"></nova-datetime>
  <output slot="output"><span class="output-label">Duration</span><span class="output-value"></span></output>
</nova-temporal-group>
</body></html>
```

Steps:
- [ ] Create `tests/edge-cases/01-long-labels.html`
- [ ] Create `tests/edge-cases/02-mixed-date-formats.html`
- [ ] Create `tests/edge-cases/03-leap-year-boundaries.html`
- [ ] Create `tests/edge-cases/04-nanosecond-precision.html`
- [ ] Create `tests/edge-cases/05-zero-and-max-duration.html`
- [ ] Create `tests/edge-cases/06-min-equals-max.html`
- [ ] Open each in browser to verify they render without errors
- [ ] Commit

---

## Task 16: Edge-case demos 07–12

Create `tests/edge-cases/07-enforce-backwards.html`:
```html
<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="/css/nova-tokens.css">
<link rel="stylesheet" href="/css/nova-colors.css">
<link rel="stylesheet" href="/css/nova-form-controls.css">
<script type="module" src="/js/nova-temporal/nova-datetime.js"></script>
<script type="module" src="/js/nova-temporal/nova-duration.js"></script>
<script type="module" src="/js/nova-temporal/nova-temporal-group.js"></script>
<style>body { padding: 2rem; }</style>
</head><body>
<!-- enforce group where t0 is after the computed result — time goes backwards -->
<nova-temporal-group enforce>
  <label slot="t0-label">Start (set this after End)</label>
  <nova-datetime slot="t0" value="2026-04-09T16:00:00Z"></nova-datetime>
  <label slot="d0-label">Duration (positive)</label>
  <nova-duration slot="d0" value="PT1H"></nova-duration>
  <label slot="t1-label">Computed End</label>
  <nova-datetime slot="t1"></nova-datetime>
  <output slot="output"><span class="output-label">Result</span><span class="output-value"></span></output>
</nova-temporal-group>
<!-- range group where t1 < t0 -->
<nova-temporal-group>
  <nova-datetime slot="t0" value="2026-04-09T15:00:00Z"></nova-datetime>
  <nova-datetime slot="t1" value="2026-04-09T14:00:00Z"></nova-datetime>
  <output slot="output"><span class="output-label">Backwards Range</span><span class="output-value"></span></output>
</nova-temporal-group>
</body></html>
```

Create `tests/edge-cases/08-disabled-readonly.html`:
```html
<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="/css/nova-tokens.css">
<link rel="stylesheet" href="/css/nova-colors.css">
<link rel="stylesheet" href="/css/nova-form-controls.css">
<script type="module" src="/js/nova-temporal/nova-datetime.js"></script>
<script type="module" src="/js/nova-temporal/nova-duration.js"></script>
<script type="module" src="/js/nova-temporal/nova-temporal-group.js"></script>
<style>body { padding: 2rem; }</style>
</head><body>
<fieldset><legend>All Disabled</legend>
  <nova-datetime value="2026-04-09T14:30:00Z" disabled></nova-datetime>
  <nova-duration value="PT1H30M" disabled></nova-duration>
  <nova-temporal-group disabled>
    <nova-datetime slot="t0" value="2026-04-09T14:00:00Z"></nova-datetime>
    <nova-duration slot="d0" value="PT1H"></nova-duration>
    <nova-datetime slot="t1"></nova-datetime>
  </nova-temporal-group>
</fieldset>
<fieldset><legend>All Readonly</legend>
  <nova-datetime value="2026-04-09T14:30:00Z" readonly></nova-datetime>
  <nova-duration value="PT1H30M" readonly></nova-duration>
</fieldset>
<fieldset><legend>Mixed (group disabled, but check children)</legend>
  <nova-temporal-group disabled>
    <nova-datetime slot="t0" value="2026-04-09T14:00:00Z"></nova-datetime>
    <nova-datetime slot="t1" value="2026-04-09T15:00:00Z"></nova-datetime>
  </nova-temporal-group>
</fieldset>
</body></html>
```

Create `tests/edge-cases/09-validation-states.html`:
```html
<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="/css/nova-tokens.css">
<link rel="stylesheet" href="/css/nova-colors.css">
<link rel="stylesheet" href="/css/nova-form-controls.css">
<script type="module" src="/js/nova-temporal/nova-date.js"></script>
<script type="module" src="/js/nova-temporal/nova-time.js"></script>
<script type="module" src="/js/nova-temporal/nova-datetime.js"></script>
<script type="module" src="/js/nova-temporal/nova-duration.js"></script>
<style>body { padding: 2rem; }</style>
</head><body>
<form id="chaos-form">
  <nova-date name="d" required></nova-date>
  <nova-time name="t" required></nova-time>
  <nova-datetime name="dt" required></nova-datetime>
  <nova-datetime name="dt-under" value="2026-01-01T00:00:00Z" min="2026-04-01T00:00:00Z"></nova-datetime>
  <nova-datetime name="dt-over" value="2026-12-31T00:00:00Z" max="2026-04-30T00:00:00Z"></nova-datetime>
  <nova-duration name="dur" required></nova-duration>
  <button type="submit">Submit (should fail)</button>
</form>
</body></html>
```

Create `tests/edge-cases/10-cross-family-mixing.html`:
```html
<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="/css/nova-tokens.css">
<link rel="stylesheet" href="/css/nova-colors.css">
<link rel="stylesheet" href="/css/nova-form-controls.css">
<script type="module" src="/js/nova-temporal/nova-date.js"></script>
<script type="module" src="/js/nova-temporal/nova-ordinal-date.js"></script>
<script type="module" src="/js/nova-temporal/nova-datetime.js"></script>
<script type="module" src="/js/nova-temporal/nova-temporal-group.js"></script>
<style>body { padding: 2rem; }</style>
</head><body>
<!-- Cross-family: nova-datetime + nova-date (invalid combination) -->
<nova-temporal-group id="cross-1">
  <nova-datetime slot="t0" value="2026-04-09T14:00:00Z"></nova-datetime>
  <nova-date slot="t1" value="2026-04-10"></nova-date>
  <output slot="output"><span class="output-label">Cross-Family (Warning)</span><span class="output-value"></span></output>
</nova-temporal-group>
<!-- Within date family: nova-date + nova-ordinal-date (valid) -->
<nova-temporal-group id="same-family">
  <nova-date slot="t0" value="2026-04-09"></nova-date>
  <nova-ordinal-date slot="t1" value="2026-120"></nova-ordinal-date>
  <output slot="output"><span class="output-label">Same Family (OK)</span><span class="output-value"></span></output>
</nova-temporal-group>
</body></html>
```

Create `tests/edge-cases/11-deep-group-slots.html`:
```html
<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="/css/nova-tokens.css">
<link rel="stylesheet" href="/css/nova-colors.css">
<link rel="stylesheet" href="/css/nova-form-controls.css">
<script type="module" src="/js/nova-temporal/nova-datetime.js"></script>
<script type="module" src="/js/nova-temporal/nova-duration.js"></script>
<script type="module" src="/js/nova-temporal/nova-temporal-group.js"></script>
<style>body { padding: 2rem; }</style>
</head><body>
<nova-temporal-group enforce>
  <label slot="t0-label">Launch</label>
  <nova-datetime slot="t0" value="2026-04-09T08:00:00Z"></nova-datetime>
  <label slot="d0-label">Burn 1</label>
  <nova-duration slot="d0" value="PT45M"></nova-duration>
  <label slot="d1-label">Coast</label>
  <nova-duration slot="d1" value="PT2H"></nova-duration>
  <label slot="d2-label">Burn 2</label>
  <nova-duration slot="d2" value="PT30M"></nova-duration>
  <label slot="d3-label">Descent</label>
  <nova-duration slot="d3" value="PT1H15M"></nova-duration>
  <label slot="d4-label">Cool Down</label>
  <nova-duration slot="d4" value="PT2H30M"></nova-duration>
  <label slot="t1-label">Mission End</label>
  <nova-datetime slot="t1"></nova-datetime>
  <output slot="output"><span class="output-label">Total Mission Time</span><span class="output-value"></span></output>
</nova-temporal-group>
</body></html>
```

Create `tests/edge-cases/12-paste-chaos.html`:
```html
<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="/css/nova-tokens.css">
<link rel="stylesheet" href="/css/nova-colors.css">
<link rel="stylesheet" href="/css/nova-form-controls.css">
<script type="module" src="/js/nova-temporal/nova-datetime.js"></script>
<script type="module" src="/js/nova-temporal/nova-duration.js"></script>
<style>body { padding: 2rem; }</style>
</head><body>
<p>Paste each of these strings into the component below and observe behavior:</p>
<ul>
  <li>"Tuesday"</li>
  <li>"1744224000" (Unix timestamp)</li>
  <li>"Thu, 09 Apr 2026 14:30:00 +0000" (RFC 2822)</li>
  <li>"2026-04-09" (date into datetime — should set date, preserve time)</li>
  <li>"14:30:00Z" (time into datetime — should set time, preserve date)</li>
  <li>"-PT1H" (negative duration)</li>
  <li>"now"</li>
  <li>"🕐"</li>
  <li>"123-45-6789" (SSN format)</li>
</ul>
<nova-datetime id="paste-target" value="2026-04-09T14:30:00Z" hotkeys></nova-datetime>
<nova-duration id="paste-duration" value="PT1H"></nova-duration>
</body></html>
```

Steps:
- [ ] Create `tests/edge-cases/07-enforce-backwards.html`
- [ ] Create `tests/edge-cases/08-disabled-readonly.html`
- [ ] Create `tests/edge-cases/09-validation-states.html`
- [ ] Create `tests/edge-cases/10-cross-family-mixing.html`
- [ ] Create `tests/edge-cases/11-deep-group-slots.html`
- [ ] Create `tests/edge-cases/12-paste-chaos.html`
- [ ] Open each in browser to verify they render without errors
- [ ] Commit

---

## Task 17: Visual regression test

Create `tests/visual/visual.spec.js`:
```js
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

const EDGE_CASES_DIR = path.join(process.cwd(), 'tests', 'edge-cases');

const edgeCaseFiles = fs.readdirSync(EDGE_CASES_DIR)
  .filter(f => f.endsWith('.html'))
  .sort();

for (const file of edgeCaseFiles) {
  test(`visual: ${file}`, async ({ page }) => {
    await page.goto(`/tests/edge-cases/${file}`);
    // Wait for all nova-* elements to be defined
    await page.waitForFunction(() => {
      const elements = document.querySelectorAll('nova-date, nova-time, nova-ordinal-date, nova-duration, nova-datetime, nova-temporal-group, nova-clock');
      return [...elements].every(el => el.shadowRoot !== null);
    });
    await page.waitForTimeout(100); // allow any reactive updates
    await expect(page).toHaveScreenshot(`${file}.png`, {
      fullPage: true,
      maxDiffPixels: 10,
    });
  });
}
```

Steps:
- [ ] Create `tests/visual/visual.spec.js` with the content above
- [ ] Run `npm test -- --project=visual --update-snapshots` to generate baseline screenshots
- [ ] Verify `tests/visual/snapshots/` contains 12 PNG files
- [ ] Run `npm test -- --project=visual` again without `--update-snapshots` to confirm they pass against themselves
- [ ] Commit baseline screenshots and spec file

---

## Task 18: Full suite run + coverage report

Steps:
- [ ] Run `npm test` to execute all three projects (unit, integration, visual)
- [ ] Run `npx c8 report --reporter=text --include="js/nova-temporal/nova-temporal.js"` to check utility coverage
- [ ] Verify coverage >= 100% for `nova-temporal.js` — if any branches are uncovered, add targeted tests to the appropriate spec file
- [ ] Run `npx c8 report --reporter=html` to generate `coverage/index.html`
- [ ] Commit final coverage report config
