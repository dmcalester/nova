# Astro UXDS Timeline Component — Comprehensive Bug & Feature Report

**Repository:** RocketCommunicationsInc/astro  
**Generated:** February 26, 2026  
**Scope:** Timeline component (rux-timeline, rux-track, rux-time-region, rux-ruler)

---

## Executive Summary

The Astro UXDS Timeline component has **1 critical open bug** (#1351 - z-index hierarchy), **1 recently closed high-priority bug** (#1413 - playhead UTC alignment), and **1 major feature request** (#1265 - minute/second precision) that blocks users requiring sub-hour granularity.

---

## 🐛 OPEN BUGS

### #1351 — Default z-index alignment needed with design system
**Status:** OPEN  
**Priority:** CRITICAL  
**Created:** October 8, 2024  
**Labels:** (none)

**Problem:**  
Component z-index hierarchy is incorrect. Classification markings appear below dialog modal backgrounds.

**Current (Broken) Hierarchy:**
```
RuxDialog
RuxTooltip
RuxToast
RuxPopUp
RuxClassificationMarking
RuxNotificationBanner/RuxGlobalStatusBar
```

**Expected (Correct) Hierarchy:**
```
RuxTooltip
RuxClassificationMarking
RuxDialog
RuxPopUp
RuxToast
RuxGlobalStatusBar/RuxNotificationBanner
```

**Impact:** Components meant to overlap don't display correctly, violating design system standards.

**Demo:** https://codesandbox.io/p/sandbox/astro-z-index-issue-nn4dw3

---

### #1413 — Rux-Timeline Playhead not aligned with correct time
**Status:** CLOSED (July 21, 2025) - Watch for regression  
**Priority:** HIGH  
**Created:** July 21, 2025  
**Fixed in:** 7.25.2

**Problem:**  
Playhead displays at wrong position when using UTC timezone. UTC playhead time appears ~1 hour ahead of actual position.

**Reproduction:**
1. Create rux-timeline with UTC timezone
2. Add rux-track/rux-time-region with future items
3. Set playhead to current UTC time (`new Date().toISOString()`)
4. Pass `UTC` as timezone attribute

**Result:** Playhead positioned incorrectly relative to timeline events.

---

## ✅ CLOSED BUGS (Recent Fixes)

### #1367 — Wrong color on rux-ruler in light theme
**Status:** CLOSED (March 3, 2025)  
**Introduced:** 7.25.0 via #1363  
**Labels:** bug, design, figma

**Problem:** Dark color (#2c3d4d) displays in both light and dark themes.

**Fix:** Applied `var(--color-background-base-header)` for proper theming.

---

### #1284 — Rux-Timeline creates error when playhead is "out of range"
**Status:** CLOSED (January 31, 2024)  
**Version:** 7.19.0+

**Problem:**  
Setting playhead to undefined (when out of range) threw errors due to `syncPlayhead` being called twice in `handleChange`.

**Fix:** Changed from error to warning, matching time region behavior.

---

### #1238 — Timeline playhead doesn't update on interval change
**Status:** CLOSED (October 16, 2023)

**Problem:** Changing interval (e.g., to "day") didn't move playhead relative to new ruler.

**Fix:** Added watch handler for interval changes.

---

### #1258 — rux-track and rux-time-region appear off the end of the track
**Status:** CLOSED (November 2, 2023)  
**Labels:** bug, ticket created

**Problem:** Time regions extending past timeline end when ending near last day.

**Fix:** Proper clipping at timeline boundaries.

---

### #1130 — RuxTimeRegion not rendering in RuxTrack (React)
**Status:** CLOSED (May 5, 2023)  
**Version:** 7.9.3

**Problem:** Time regions defaulted to `display: none` in React.

---

### #1101 — Timeline Component Doesn't Handle DST Correctly
**Status:** CLOSED (March 21, 2023)  
**Labels:** ticket created

**Problem:** Duplicate March 12th (DST switch) in ruler due to date-fns `differenceInHours` usage.

**Fix:** Corrected DST handling in date calculations.

---

## 🎯 FEATURE REQUESTS (GitHub Discussions)

### #1265 — [Timeline] Enhancement for Improved Precision ⭐ HIGHEST PRIORITY
**Status:** OPEN  
**Created:** November 14, 2023  
**Author:** Swymnn

**Request:**  
Support zoom to minute and second-level precision. Currently limited to hour-level granularity.

**User Quote:**
> "The primary issue I'm encountering is the lack of precision in displaying temporal data... when you have a timeline containing several days, it's difficult to differentiate between them all (when timeline decoupling is done by the hour)."

**Proposed Features:**
- Zoom to minute/second intervals
- Better day differentiation markers
- More granular time tracking

**Priority:** HIGH — This is the most requested timeline feature.

---

### #868 — [Timeline] Interval should automatically be set based off zoom level
**Status:** OPEN (Discussion)  
**Created:** May 11, 2022  
**Labels:** enhancement

**Request:** Auto-adjust interval based on zoom to prevent empty timeline containers.

**Example:** 2-day range at zoom=1 with day interval shows mostly empty space — should auto-switch to hours.

---

### #869 — [Timeline] Support collapsible tracks
**Status:** OPEN (Discussion)  
**Created:** May 11, 2022  
**Labels:** enhancement  
**Reference:** https://grm-schedule.astrouxds.com/

**Request:** Ability to collapse/expand tracks like GRM Schedule mockup.

---

### #871 — [Timeline] Investigate ability to show entire timeline range in a single view
**Status:** OPEN (Discussion)  
**Created:** June 8, 2022  
**Labels:** enhancement

**Request:** Show full range when zoom=0 instead of requiring scroll.

---

### #872 — Timeline Ruler Needs To Be At Top Of Timeline component
**Status:** OPEN (Discussion)  
**Created:** October 18, 2022  
**Labels:** enhancement

**Request:** Configurable ruler position (top vs bottom) + year in date format.

---

### #873 — Timeline Ruler Needs to be "sticky" when many regions in the Timeline
**Status:** OPEN (Discussion)  
**Created:** October 18, 2022  
**Labels:** enhancement

**Request:** Sticky ruler for 50+ tracks so ruler remains visible while scrolling.

---

## 🔧 ARCHITECTURAL NOTES

### Known Implementation Issues

1. **Playhead Sync Race Condition (#1284 area)**
   - `syncPlayhead` called twice in `handleChange`
   - Can use stale closure data in retry scenarios

2. **Zoom/Interval Coupling**
   - Manual tracking required to keep interval appropriate for zoom level
   - No automatic adjustment (see #868)

3. **No Sub-Hour Precision**
   - Hard limitation: cannot display minute/second granularity
   - Blocks time-sensitive applications (see #1265)

### Component Hierarchy (z-index)

Current bug (#1351) has wrong stacking order. Correct order should be:

```
1. RuxTooltip (highest)
2. RuxClassificationMarking
3. RuxDialog
4. RuxPopUp
5. RuxToast
6. RuxGlobalStatusBar/RuxNotificationBanner (lowest)
```

---

## 📋 RECOMMENDATIONS

### Immediate (Critical)
1. **Fix #1351** — z-index hierarchy is design system compliance issue

### Short-term (High Impact)
2. **Implement #1265** — Minute/second precision is highest user demand
3. **Add test for #1413** — Ensure UTC playhead alignment doesn't regress

### Medium-term (Quality of Life)
4. **Auto interval (#868)** — Reduce developer friction
5. **Collapsible tracks (#869)** — Match GRM Schedule design pattern
6. **Sticky ruler (#873)** — Support large track counts

### Low Priority
7. **Top ruler option (#872)** — Nice-to-have layout flexibility
8. **Full range view (#871)** — Alternative zoom behavior

---

## 📚 REFERENCES

**Timeline Working Group Discussion:** #184  
- Alpha releases tracked
- Roadmap includes second/week intervals, auto-scroll to playhead, UTC/timezone support

**Docs:** https://astro-components.netlify.app/?path=/docs/beta-timeline-beta--default-story

**Compliance:** Design Compliance Rules #395 — Multiple timeline-related rules under review

---

*Report compiled from GitHub issues, discussions, and documentation.*  
*Repository: https://github.com/RocketCommunicationsInc/astro*