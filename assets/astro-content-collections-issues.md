# Astro Content Collections: Bug & Feature Request Summary

## Critical Bugs (P4 - Important)

### 1. **Memory Leak in SSR** (#11951)
- **Issue:** Memory usage continuously increases when using `client:load` or `client:idle`
- **Impact:** SSR memory leak affecting production deployments
- **Labels:** P4: important, regression
- **Created:** 2024-09-09

### 2. **Race condition in `image()` utility** (#14452)
- **Issue:** Deleting images causes unrecoverable `ImageNotFound` error in dev server
- **Impact:** Dev server requires restart after deleting images
- **Labels:** P3: minor bug, feat: content collections, feat: dev
- **Created:** 2025-09-29

### 3. **Stale data in #writeFileAtomic** (#15672) - NEW (2026-02-26)
- **Issue:** Retry writes stale data from closure instead of current state
- **Impact:** Data corruption during rapid create-delete cycles
- **Labels:** needs triage
- **Created:** 2026-02-26

## Content Collections Issues

### 4. **Excessive warnings for empty collections** (#15329)
- **Issue:** `getCollection()` prints warnings for empty collections repeatedly
- **Impact:** Console noise for optional user-supplied data
- **Labels:** in review
- **Created:** 2026-01-28

### 5. **Custom loaders lack HMR when not in config file** (#13253)
- **Issue:** Collections in separate files don't support HMR in dev mode
- **Impact:** Page refreshes but changes don't propagate
- **Labels:** P3: minor bug, feat: content collections, requires refactor
- **Created:** 2025-02-14

### 6. **Build fails when data-store.json exceeds ~540KB** (#13360)
- **Issue:** Collection disappears when data file grows past threshold
- **Impact:** Large collections fail to build
- **Labels:** P3: minor bug, feat: content collections, requires refactor
- **Created:** 2025-03-04

### 7. **Indirect Zod import from `astro:content` causes hang** (#14230)
- **Issue:** `live.config.ts` importing Zod indirectly hangs production build
- **Workaround:** Use `import { z } from 'astro/zod'` instead
- **Labels:** P2: has workaround, feat: content collections
- **Created:** 2025-08-15

## Pagination & Sorting

### 8. **Pagination not using .html files** (#13604)
- **Issue:** `page.url.next` missing `.html` suffix with `format: 'file'`
- **Impact:** 404 errors when navigating paginated pages
- **Labels:** P4: important
- **Created:** 2025-04-11

## Image & Asset Issues

### 9. **ImageNotFound after updating image path** (#13586)
- **Issue:** Updating image paths in content collections breaks dev server
- **Root cause:** `content-assets.mjs` doesn't update
- **Labels:** P3: minor bug, feat: hmr
- **Created:** 2025-04-08

### 10. **Build error with image collections** (#14347)
- **Issue:** Using image collections with `<Image />` component fails build
- **Error:** `ENOENT: no such file or directory`
- **Labels:** P2: nice to have, feat: content collections, feat: assets
- **Created:** 2025-09-11

## Developer Experience

### 11. **"Property slug is not allowed" in VS Code** (#13107)
- **Issue:** VS Code validation error for `slug` frontmatter field
- **Workaround:** Field still works, just editor noise
- **Labels:** P2: has workaround, feat: typescript
- **Created:** 2025-01-31

### 12. **Content Collections Intellisense with UTF filenames** (#14655)
- **Issue:** Non-ASCII filenames break IntelliSense
- **Labels:** P3: minor bug, pkg: language-tools
- **Created:** 2025-02-11

## New/Recently Added Issues

### 13. **#writeFileAtomic deterministic temp filename causes ENOENT** (#15671)
- **Issue:** File watchers interfere with atomic writes
- **Fix:** Use random suffix for temp filenames
- **Labels:** needs triage
- **Created:** 2026-02-26

### 14. **Missing styles due to head propagation issue** (#13724)
- **Issue:** Multiple dynamic routes cause missing styles in Content Collections
- **Impact:** Starlight plugins with dynamic routes
- **Labels:** P4: important, pkg: astro, feat: rendering
- **Created:** 2025-04-29

## Related PRs

### Open PR: Dependency Dashboard (#10820)
- Renovate dependency updates awaiting schedule
- Multiple package updates pending

---

*Note: No specific "timeline component" issues found in the Astro repo. These are the most relevant Content Collections issues for timeline-like functionality.*