# CSS Sync Linter/Updater Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Node.js script that reads `@native-equivalent` annotations in shadow DOM stylesheets, compares them to their counterparts in `nova-form-controls.css`, reports drift (lint mode), and optionally patches mismatched property values (update mode).

**Architecture:** Annotations in JS files encode a mapping from shadow DOM rules to their native CSS counterparts. The script parses both sides using PostCSS, diffs property values, and in update mode rewrites the JS file's CSS string in-place. The updater only syncs values that already exist in both rules — it never adds or removes properties, which requires human judgment.

**Tech Stack:** Node 22 (ESM, `node:test`, `node:util` parseArgs, `node:fs/promises` glob), PostCSS for CSS parsing and serialization.

---

## File Map

| File | Purpose |
|------|---------|
| `scripts/css-sync.js` | CLI entry point — parses flags, orchestrates pipeline, prints report |
| `scripts/css-sync/lib.js` | All logic: `flattenCSS`, `extractAnnotations`, `compareRules`, `patchJS` |
| `tests/scripts/css-sync.test.js` | Unit tests for all lib functions |

---

## Task 1: Normalize annotation format in `nova-stylesheets.js`

The two annotations in `novaInputStatesSheet` currently use nested CSS form (`.nova-input { &:disabled { ... } }`). The parser expects flat resolved selectors. Fix them before building the parser so tests reflect what the script will actually see.

**Files:**
- Modify: `js/nova-stylesheets.js`

- [ ] **Step 1: Update annotations to flat selector form**

In `js/nova-stylesheets.js`, find the two annotations inside `novaInputStatesSheet.replaceSync(...)` and replace:

```css
/* @native-equivalent: .nova-input { &:disabled { cursor: not-allowed } } — nova-form-controls.css */
```
with:
```css
/* @native-equivalent: .nova-input:disabled — nova-form-controls.css */
```

And:
```css
/* @native-equivalent: .nova-input { &:read-only { cursor: magnify-glass } } — nova-form-controls.css */
```
with:
```css
/* @native-equivalent: .nova-input:read-only — nova-form-controls.css */
```

- [ ] **Step 2: Verify the change looks right**

Run: `grep -n "@native-equivalent" js/nova-stylesheets.js js/nova-temporal/nova-segment-input-base.js js/nova-temporal/nova-temporal-group.js`

Expected: all annotations use flat selectors, no `{ & }` nesting syntax in any of them.

- [ ] **Step 3: Commit**

```bash
git add js/nova-stylesheets.js
git commit -m "fix: normalize @native-equivalent annotations to flat selector form"
```

---

## Task 2: Scaffold + install PostCSS

**Files:**
- Create: `scripts/css-sync.js`
- Create: `scripts/css-sync/lib.js`
- Create: `tests/scripts/css-sync.test.js`
- Modify: `package.json`

- [ ] **Step 1: Install PostCSS**

```bash
npm install postcss
```

Verify `postcss` appears in `package.json` dependencies.

- [ ] **Step 2: Create the lib module skeleton**

Create `scripts/css-sync/lib.js`:

```js
import postcss from 'postcss';

/**
 * Parse a CSS string (possibly with native nesting) and return a flat map
 * of resolved-selector → (property → value).
 *
 * @param {string} cssString
 * @returns {Map<string, Map<string, string>>}
 */
export function flattenCSS(cssString) {
  throw new Error('not implemented');
}

/**
 * Extract @native-equivalent annotations from a JS file's replaceSync() blocks.
 * Returns one Annotation per annotated shadow DOM rule.
 *
 * @param {string} jsContent  - full text of the JS file
 * @param {string} jsFilePath - used for error messages only
 * @returns {Annotation[]}
 *
 * @typedef {Object} Annotation
 * @property {string} nativeSelector   - e.g. ".nova-input:disabled"
 * @property {string} cssFile          - e.g. "nova-form-controls.css"
 * @property {string} shadowSelector   - e.g. ":host([disabled])"
 * @property {Map<string,string>} shadowDeclarations
 * @property {string} jsFilePath
 */
export function extractAnnotations(jsContent, jsFilePath) {
  throw new Error('not implemented');
}

/**
 * Compare two declaration maps. Returns:
 *  - mismatches: same property, different value (safe to auto-sync)
 *  - nativeOnly: property exists in native but not shadow (needs human review)
 * Properties only in shadow DOM are intentionally ignored (component-specific).
 *
 * @param {Map<string,string>} nativeDecls
 * @param {Map<string,string>} shadowDecls
 * @returns {{ mismatches: Change[], nativeOnly: {property:string, value:string}[] }}
 *
 * @typedef {Object} Change
 * @property {string} property
 * @property {string} nativeValue
 * @property {string} shadowValue
 */
export function compareRules(nativeDecls, shadowDecls) {
  throw new Error('not implemented');
}

/**
 * Patch property values in a JS file's replaceSync() CSS strings.
 * Only updates properties that already exist; never adds or removes.
 *
 * @param {string} jsContent
 * @param {PatchTarget[]} targets
 * @returns {{ content: string, applied: PatchTarget[] }}
 *
 * @typedef {Object} PatchTarget
 * @property {string} shadowSelector  - CSS selector of the rule to patch
 * @property {string} property        - CSS property name
 * @property {string} newValue        - value to write
 */
export function patchJS(jsContent, targets) {
  throw new Error('not implemented');
}
```

- [ ] **Step 3: Create the test file skeleton**

Create `tests/scripts/css-sync.test.js`:

```js
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { flattenCSS, extractAnnotations, compareRules, patchJS } from '../../scripts/css-sync/lib.js';

describe('flattenCSS', () => {
  it('placeholder', () => assert.ok(true));
});

describe('extractAnnotations', () => {
  it('placeholder', () => assert.ok(true));
});

describe('compareRules', () => {
  it('placeholder', () => assert.ok(true));
});

describe('patchJS', () => {
  it('placeholder', () => assert.ok(true));
});
```

- [ ] **Step 4: Run tests to verify setup**

```bash
node --test tests/scripts/css-sync.test.js
```

Expected: 4 passing (placeholders).

- [ ] **Step 5: Add npm scripts**

In `package.json`, add to `"scripts"`:

```json
"css-sync:lint": "node scripts/css-sync.js --lint",
"css-sync:update": "node scripts/css-sync.js --update"
```

- [ ] **Step 6: Commit**

```bash
git add scripts/ tests/scripts/ package.json package-lock.json
git commit -m "feat: scaffold css-sync script with PostCSS"
```

---

## Task 3: Implement `flattenCSS`

**Files:**
- Modify: `scripts/css-sync/lib.js`
- Modify: `tests/scripts/css-sync.test.js`

- [ ] **Step 1: Write failing tests**

Replace the `flattenCSS` describe block in `tests/scripts/css-sync.test.js`:

```js
describe('flattenCSS', () => {
  it('extracts a simple rule', () => {
    const css = `.nova-input { color: red; font-size: 14px; }`;
    const result = flattenCSS(css);
    assert.deepEqual(
      Object.fromEntries(result.get('.nova-input')),
      { color: 'red', 'font-size': '14px' }
    );
  });

  it('flattens & nesting', () => {
    const css = `.nova-input { color: red; &:disabled { cursor: not-allowed; } }`;
    const result = flattenCSS(css);
    assert.ok(result.has('.nova-input:disabled'));
    assert.equal(result.get('.nova-input:disabled').get('cursor'), 'not-allowed');
  });

  it('flattens double-nested & rules', () => {
    const css = `.nova-input { &:not(:disabled) { &:hover { border-color: blue; } } }`;
    const result = flattenCSS(css);
    assert.ok(result.has('.nova-input:not(:disabled):hover'));
    assert.equal(result.get('.nova-input:not(:disabled):hover').get('border-color'), 'blue');
  });

  it('returns empty map for empty input', () => {
    assert.equal(flattenCSS('').size, 0);
  });

  it('later declaration wins for duplicate properties', () => {
    const css = `.a { color: red; color: blue; }`;
    const result = flattenCSS(css);
    assert.equal(result.get('.a').get('color'), 'blue');
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
node --test tests/scripts/css-sync.test.js
```

Expected: `flattenCSS` tests fail with "not implemented".

- [ ] **Step 3: Implement `flattenCSS`**

Replace the `flattenCSS` function body in `scripts/css-sync/lib.js`:

```js
export function flattenCSS(cssString) {
  const rules = new Map();
  if (!cssString.trim()) return rules;

  const root = postcss.parse(cssString);

  function resolveSelector(node) {
    if (!node.parent || node.parent.type === 'root') return node.selector;
    const parent = resolveSelector(node.parent);
    return node.selector.includes('&')
      ? node.selector.replace(/&/g, parent)
      : `${parent} ${node.selector}`;
  }

  root.walk(node => {
    if (node.type !== 'rule') return;
    const selector = resolveSelector(node);
    if (!rules.has(selector)) rules.set(selector, new Map());
    const decls = rules.get(selector);
    node.each(child => {
      if (child.type === 'decl') decls.set(child.prop, child.value);
    });
  });

  return rules;
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
node --test tests/scripts/css-sync.test.js
```

Expected: all `flattenCSS` tests pass.

- [ ] **Step 5: Commit**

```bash
git add scripts/css-sync/lib.js tests/scripts/css-sync.test.js
git commit -m "feat: implement flattenCSS with native nesting support"
```

---

## Task 4: Implement `extractAnnotations`

**Files:**
- Modify: `scripts/css-sync/lib.js`
- Modify: `tests/scripts/css-sync.test.js`

- [ ] **Step 1: Write failing tests**

Replace the `extractAnnotations` describe block:

```js
describe('extractAnnotations', () => {
  it('extracts a single annotation with its rule', () => {
    const js = `
      sheet.replaceSync(\`
        /* @native-equivalent: .nova-input:disabled — nova-form-controls.css */
        :host([disabled]) {
          cursor: not-allowed;
          pointer-events: none;
        }
      \`);
    `;
    const result = extractAnnotations(js, 'test.js');
    assert.equal(result.length, 1);
    assert.equal(result[0].nativeSelector, '.nova-input:disabled');
    assert.equal(result[0].cssFile, 'nova-form-controls.css');
    assert.equal(result[0].shadowSelector, ':host([disabled])');
    assert.deepEqual(
      Object.fromEntries(result[0].shadowDeclarations),
      { cursor: 'not-allowed', 'pointer-events': 'none' }
    );
  });

  it('extracts multiple annotations from one block', () => {
    const js = `
      sheet.replaceSync(\`
        /* @native-equivalent: .nova-input:disabled — form.css */
        :host([disabled]) { cursor: not-allowed; }

        /* @native-equivalent: .nova-input:read-only — form.css */
        :host([readonly]) { cursor: magnify-glass; }
      \`);
    `;
    const result = extractAnnotations(js, 'test.js');
    assert.equal(result.length, 2);
    assert.equal(result[1].nativeSelector, '.nova-input:read-only');
    assert.equal(result[1].shadowSelector, ':host([readonly])');
  });

  it('extracts annotations from multiple replaceSync blocks', () => {
    const js = `
      sheetA.replaceSync(\`
        /* @native-equivalent: .nova-input:disabled — form.css */
        :host([disabled]) { cursor: not-allowed; }
      \`);
      sheetB.replaceSync(\`
        /* @native-equivalent: .nova-input:hover — form.css */
        :host(:hover) { border-color: blue; }
      \`);
    `;
    const result = extractAnnotations(js, 'test.js');
    assert.equal(result.length, 2);
  });

  it('ignores comments without @native-equivalent', () => {
    const js = `
      sheet.replaceSync(\`
        /* just a regular comment */
        :host { display: block; }
      \`);
    `;
    assert.equal(extractAnnotations(js, 'test.js').length, 0);
  });

  it('includes jsFilePath on each annotation', () => {
    const js = `
      sheet.replaceSync(\`
        /* @native-equivalent: .nova-input:disabled — form.css */
        :host([disabled]) { cursor: not-allowed; }
      \`);
    `;
    const result = extractAnnotations(js, 'my-file.js');
    assert.equal(result[0].jsFilePath, 'my-file.js');
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
node --test tests/scripts/css-sync.test.js
```

Expected: `extractAnnotations` tests fail with "not implemented".

- [ ] **Step 3: Implement `extractAnnotations`**

Replace the `extractAnnotations` function body in `scripts/css-sync/lib.js`:

```js
export function extractAnnotations(jsContent, jsFilePath) {
  const annotations = [];
  const ANNOTATION_RE = /@native-equivalent:\s*(.+?)\s*—\s*(\S+\.css)/;

  for (const [, cssString] of jsContent.matchAll(/replaceSync\(`([\s\S]*?)`\)/g)) {
    const root = postcss.parse(cssString);

    root.walk(node => {
      if (node.type !== 'comment') return;
      const match = node.text.match(ANNOTATION_RE);
      if (!match) return;

      const [, nativeSelector, cssFile] = match;

      // Find the next rule sibling after this comment
      let next = node.next();
      while (next && next.type === 'comment') next = next.next();
      if (!next || next.type !== 'rule') return;

      const shadowDeclarations = new Map();
      next.each(child => {
        if (child.type === 'decl') shadowDeclarations.set(child.prop, child.value);
      });

      annotations.push({
        nativeSelector: nativeSelector.trim(),
        cssFile,
        shadowSelector: next.selector,
        shadowDeclarations,
        jsFilePath,
      });
    });
  }

  return annotations;
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
node --test tests/scripts/css-sync.test.js
```

Expected: all `extractAnnotations` tests pass.

- [ ] **Step 5: Commit**

```bash
git add scripts/css-sync/lib.js tests/scripts/css-sync.test.js
git commit -m "feat: implement extractAnnotations from replaceSync CSS blocks"
```

---

## Task 5: Implement `compareRules`

**Files:**
- Modify: `scripts/css-sync/lib.js`
- Modify: `tests/scripts/css-sync.test.js`

- [ ] **Step 1: Write failing tests**

Replace the `compareRules` describe block:

```js
describe('compareRules', () => {
  it('reports no mismatches when values are identical', () => {
    const native = new Map([['cursor', 'not-allowed'], ['color', 'red']]);
    const shadow = new Map([['cursor', 'not-allowed'], ['color', 'red']]);
    const result = compareRules(native, shadow);
    assert.equal(result.mismatches.length, 0);
    assert.equal(result.nativeOnly.length, 0);
  });

  it('reports a mismatch when a shared property has different values', () => {
    const native = new Map([['cursor', 'not-allowed']]);
    const shadow = new Map([['cursor', 'wait']]);
    const result = compareRules(native, shadow);
    assert.equal(result.mismatches.length, 1);
    assert.deepEqual(result.mismatches[0], {
      property: 'cursor',
      nativeValue: 'not-allowed',
      shadowValue: 'wait',
    });
  });

  it('reports nativeOnly when a property exists in native but not shadow', () => {
    const native = new Map([['cursor', 'not-allowed'], ['user-select', 'none']]);
    const shadow = new Map([['cursor', 'not-allowed']]);
    const result = compareRules(native, shadow);
    assert.equal(result.nativeOnly.length, 1);
    assert.equal(result.nativeOnly[0].property, 'user-select');
  });

  it('ignores properties only in shadow (component-specific)', () => {
    const native = new Map([['cursor', 'not-allowed']]);
    const shadow = new Map([['cursor', 'not-allowed'], ['pointer-events', 'none']]);
    const result = compareRules(native, shadow);
    assert.equal(result.mismatches.length, 0);
    assert.equal(result.nativeOnly.length, 0);
  });

  it('handles empty maps', () => {
    const result = compareRules(new Map(), new Map());
    assert.equal(result.mismatches.length, 0);
    assert.equal(result.nativeOnly.length, 0);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
node --test tests/scripts/css-sync.test.js
```

Expected: `compareRules` tests fail with "not implemented".

- [ ] **Step 3: Implement `compareRules`**

Replace the `compareRules` function body in `scripts/css-sync/lib.js`:

```js
export function compareRules(nativeDecls, shadowDecls) {
  const mismatches = [];
  const nativeOnly = [];

  for (const [property, nativeValue] of nativeDecls) {
    if (shadowDecls.has(property)) {
      const shadowValue = shadowDecls.get(property);
      if (nativeValue !== shadowValue) {
        mismatches.push({ property, nativeValue, shadowValue });
      }
    } else {
      nativeOnly.push({ property, value: nativeValue });
    }
  }

  return { mismatches, nativeOnly };
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
node --test tests/scripts/css-sync.test.js
```

Expected: all `compareRules` tests pass.

- [ ] **Step 5: Commit**

```bash
git add scripts/css-sync/lib.js tests/scripts/css-sync.test.js
git commit -m "feat: implement compareRules — mismatches and native-only reporting"
```

---

## Task 6: Implement `patchJS`

**Files:**
- Modify: `scripts/css-sync/lib.js`
- Modify: `tests/scripts/css-sync.test.js`

- [ ] **Step 1: Write failing tests**

Replace the `patchJS` describe block:

```js
describe('patchJS', () => {
  it('updates a matching property value', () => {
    const js = `sheet.replaceSync(\`
      :host([disabled]) {
        cursor: not-allowed;
        pointer-events: none;
      }
    \`);`;
    const { content, applied } = patchJS(js, [
      { shadowSelector: ':host([disabled])', property: 'cursor', newValue: 'wait' }
    ]);
    assert.ok(content.includes('cursor: wait'));
    assert.ok(!content.includes('cursor: not-allowed'));
    assert.equal(applied.length, 1);
  });

  it('does not modify properties not in the patch list', () => {
    const js = `sheet.replaceSync(\`
      :host([disabled]) {
        cursor: not-allowed;
        pointer-events: none;
      }
    \`);`;
    const { content } = patchJS(js, [
      { shadowSelector: ':host([disabled])', property: 'cursor', newValue: 'wait' }
    ]);
    assert.ok(content.includes('pointer-events: none'));
  });

  it('returns empty applied when no rule matches the selector', () => {
    const js = `sheet.replaceSync(\`
      :host([readonly]) { cursor: magnify-glass; }
    \`);`;
    const { applied } = patchJS(js, [
      { shadowSelector: ':host([disabled])', property: 'cursor', newValue: 'wait' }
    ]);
    assert.equal(applied.length, 0);
  });

  it('returns empty applied when property does not exist in matched rule', () => {
    const js = `sheet.replaceSync(\`
      :host([disabled]) { cursor: not-allowed; }
    \`);`;
    const { applied } = patchJS(js, [
      { shadowSelector: ':host([disabled])', property: 'color', newValue: 'red' }
    ]);
    assert.equal(applied.length, 0);
  });

  it('patches multiple targets across multiple replaceSync blocks', () => {
    const js = `
      sheetA.replaceSync(\`
        :host([disabled]) { cursor: not-allowed; }
      \`);
      sheetB.replaceSync(\`
        :host([readonly]) { cursor: magnify-glass; }
      \`);
    `;
    const { content, applied } = patchJS(js, [
      { shadowSelector: ':host([disabled])', property: 'cursor', newValue: 'wait' },
      { shadowSelector: ':host([readonly])', property: 'cursor', newValue: 'zoom-in' },
    ]);
    assert.ok(content.includes('cursor: wait'));
    assert.ok(content.includes('cursor: zoom-in'));
    assert.equal(applied.length, 2);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
node --test tests/scripts/css-sync.test.js
```

Expected: `patchJS` tests fail with "not implemented".

- [ ] **Step 3: Implement `patchJS`**

Replace the `patchJS` function body in `scripts/css-sync/lib.js`:

```js
export function patchJS(jsContent, targets) {
  const applied = [];
  let content = jsContent;

  content = content.replace(/replaceSync\(`([\s\S]*?)`\)/g, (match, cssString) => {
    const root = postcss.parse(cssString);
    let blockChanged = false;

    for (const target of targets) {
      root.walk(node => {
        if (node.type !== 'rule' || node.selector !== target.shadowSelector) return;
        node.each(child => {
          if (child.type === 'decl' && child.prop === target.property) {
            child.value = target.newValue;
            applied.push(target);
            blockChanged = true;
          }
        });
      });
    }

    if (!blockChanged) return match;
    return match.replace(cssString, root.toString());
  });

  return { content, applied };
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
node --test tests/scripts/css-sync.test.js
```

Expected: all tests pass.

- [ ] **Step 5: Commit**

```bash
git add scripts/css-sync/lib.js tests/scripts/css-sync.test.js
git commit -m "feat: implement patchJS — targeted property value replacement"
```

---

## Task 7: CLI — Lint mode

Wires the pipeline end-to-end. Finds annotated JS files, resolves their CSS counterparts, runs the comparison, and prints a structured report.

**Files:**
- Create: `scripts/css-sync.js`

- [ ] **Step 1: Create the CLI entry point**

Create `scripts/css-sync.js`:

```js
#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { glob } from 'node:fs/promises';
import { resolve, dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { flattenCSS, extractAnnotations, compareRules, patchJS } from './css-sync/lib.js';

const { values: flags } = parseArgs({
  options: {
    lint:   { type: 'boolean', default: false },
    update: { type: 'boolean', default: false },
  },
  strict: false,
});

// Default to lint if neither flag is provided
if (!flags.lint && !flags.update) flags.lint = true;

const PROJECT_ROOT = resolve(import.meta.dirname, '..');

async function findJSFiles() {
  const files = [];
  for await (const f of glob('js/**/*.js', { cwd: PROJECT_ROOT })) {
    const content = readFileSync(join(PROJECT_ROOT, f), 'utf8');
    if (content.includes('@native-equivalent')) files.push({ path: f, content });
  }
  return files;
}

function resolveCSSFile(cssFileName) {
  // Search common locations relative to project root
  const candidates = [
    join(PROJECT_ROOT, 'css', cssFileName),
    join(PROJECT_ROOT, cssFileName),
  ];
  for (const c of candidates) {
    try { readFileSync(c); return c; } catch {}
  }
  return null;
}

async function run() {
  const jsFiles = await findJSFiles();
  if (jsFiles.length === 0) {
    console.log('No files with @native-equivalent annotations found.');
    return;
  }

  // Cache parsed CSS files — one parse per file
  const cssCache = new Map();
  function getNativeRules(cssFileName) {
    if (cssCache.has(cssFileName)) return cssCache.get(cssFileName);
    const path = resolveCSSFile(cssFileName);
    if (!path) { cssCache.set(cssFileName, null); return null; }
    const rules = flattenCSS(readFileSync(path, 'utf8'));
    cssCache.set(cssFileName, rules);
    return rules;
  }

  let totalMismatches = 0;
  let totalReviewNeeded = 0;
  const updates = []; // collected for update mode

  for (const { path: jsPath, content: jsContent } of jsFiles) {
    const annotations = extractAnnotations(jsContent, jsPath);
    const fileIssues = [];

    for (const annotation of annotations) {
      const nativeRules = getNativeRules(annotation.cssFile);
      if (!nativeRules) {
        console.warn(`  ⚠ Could not resolve CSS file: ${annotation.cssFile}`);
        continue;
      }

      const nativeDecls = nativeRules.get(annotation.nativeSelector);
      if (!nativeDecls) {
        console.warn(`  ⚠ Selector not found in ${annotation.cssFile}: ${annotation.nativeSelector}`);
        continue;
      }

      const { mismatches, nativeOnly } = compareRules(nativeDecls, annotation.shadowDeclarations);

      for (const m of mismatches) {
        fileIssues.push({
          type: 'mismatch',
          shadowSelector: annotation.shadowSelector,
          ...m,
        });
        updates.push({
          jsPath,
          jsContent,
          shadowSelector: annotation.shadowSelector,
          property: m.property,
          newValue: m.nativeValue,
        });
        totalMismatches++;
      }

      for (const n of nativeOnly) {
        fileIssues.push({
          type: 'review',
          shadowSelector: annotation.shadowSelector,
          property: n.property,
          nativeValue: n.value,
        });
        totalReviewNeeded++;
      }
    }

    if (fileIssues.length > 0) {
      console.log(`\n${jsPath}`);
      for (const issue of fileIssues) {
        if (issue.type === 'mismatch') {
          console.log(`  ✗ ${issue.shadowSelector} { ${issue.property} }`);
          console.log(`      native:  ${issue.nativeValue}`);
          console.log(`      shadow:  ${issue.shadowValue}`);
        } else {
          console.log(`  ? ${issue.shadowSelector} missing: ${issue.property}: ${issue.nativeValue}`);
          console.log(`      → In native CSS but not in shadow DOM. Add manually if applicable.`);
        }
      }
    }
  }

  if (totalMismatches === 0 && totalReviewNeeded === 0) {
    console.log('✓ All annotated shadow DOM rules are in sync with native CSS.');
    return;
  }

  console.log(`\n${totalMismatches} mismatch(es), ${totalReviewNeeded} review-needed.`);

  if (flags.update) {
    await applyUpdates(updates);
  } else if (totalMismatches > 0) {
    console.log(`Run with --update to auto-fix mismatches.`);
    process.exit(1);
  }
}

async function applyUpdates(updates) {
  // Group patch targets by file
  const byFile = new Map();
  for (const u of updates) {
    if (!byFile.has(u.jsPath)) byFile.set(u.jsPath, { content: u.jsContent, targets: [] });
    byFile.get(u.jsPath).targets.push({
      shadowSelector: u.shadowSelector,
      property: u.property,
      newValue: u.newValue,
    });
  }

  for (const [jsPath, { content, targets }] of byFile) {
    const { content: patched, applied } = patchJS(content, targets);
    if (applied.length === 0) continue;
    writeFileSync(join(PROJECT_ROOT, jsPath), patched, 'utf8');
    console.log(`  ✓ Updated ${jsPath} (${applied.length} value(s))`);
  }
}

run().catch(err => { console.error(err); process.exit(1); });
```

- [ ] **Step 2: Run lint mode against the actual project files**

```bash
node scripts/css-sync.js --lint
```

Expected: either "All annotated shadow DOM rules are in sync" or a list of mismatches showing exactly which property values differ between native CSS and shadow DOM. If there are mismatches from the `--input-border-color--disabled` values recently updated in `nova-form-controls.css`, they will appear here.

- [ ] **Step 3: Commit**

```bash
git add scripts/css-sync.js
git commit -m "feat: css-sync lint mode — reports drift between native CSS and shadow DOM"
```

---

## Task 8: CLI — Update mode + final wiring

The update path is already implemented in `applyUpdates` above. This task exercises it and verifies the round-trip is clean.

**Files:**
- Modify: `package.json` (verify scripts)

- [ ] **Step 1: Run lint to see current state**

```bash
node scripts/css-sync.js --lint
```

Note any mismatches. If there are none, skip Step 2.

- [ ] **Step 2: Run update mode and verify output**

```bash
node scripts/css-sync.js --update
```

Expected output: `✓ Updated <file> (N value(s))` for any patched files, or the "in sync" message if nothing needed changing.

- [ ] **Step 3: Verify the updated files are correct**

```bash
git diff
```

Review the diff. Each change should be a property value update (e.g., a color token) matching what changed in `nova-form-controls.css`. No selectors, no property names, no structural changes.

- [ ] **Step 4: Run lint again to confirm clean state**

```bash
node scripts/css-sync.js --lint
```

Expected: "All annotated shadow DOM rules are in sync with native CSS."

- [ ] **Step 5: Commit**

```bash
git add -p   # stage only the intended changes
git commit -m "chore: sync shadow DOM property values via css-sync --update"
```

---

## Self-Review Notes

**Spec coverage:** All discussed capabilities are covered — annotation parsing, CSS flattening (handles native nesting), value comparison (mismatch vs. nativeOnly vs. shadowOnly), lint reporting with exit code 1, update mode that patches values without touching structure.

**Constraint enforced:** `patchJS` only updates properties that already exist in both rules. The `nativeOnly` path in `compareRules` produces a review warning, never an auto-update.

**Known limitation documented:** The `resolveCSSFile` function searches `css/` and project root. If CSS files are in other locations, the candidates array needs expanding.

**`:focus-visible` / `:focus-within` note:** The linter does not need to understand this semantic difference. The `@native-equivalent` annotation on the shadow DOM rule explicitly names `.nova-input:focus-visible` as the counterpart. The linter finds that selector in the flattened CSS and compares property values. The selector difference is irrelevant to value comparison.
