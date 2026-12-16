# Elementary & SBAR Roadmap (Future / Summer Refactors)

## Current Status: Production-Ready
The app is **functional and safe to ship** for both Secondary and Elementary teachers:
- All UI, layout, date-display, and Elementary-label fixes from Dec 2026 are non-destructive and backward-compatible with existing user files.
- Assigning expectations to Traditional assessments works as intended as long as a class/subject stays in one grading framework (which reflects normal teacher usage).

---

## Deeper Fixes to Consider Next Summer

### 1. Explicit Assessment Ownership (SBAR vs. Traditional)
- **Current state:** Assessment eligibility is inferred via a duplicated heuristic (`isSBARTask` / `isSBAREligible` across `Grades.vue`, `GradesGrid.vue`, `GradesGridSBAR.vue`, `StudentGradeTrend.vue`, `StudentAcademicsTab.vue`, `GradesAnalyticsPanel.vue`, `PrintGradesGridModal.vue`, and `dossierActivityFeed.js`). If a class is toggled from Traditional to SBAR, Traditional assessments that had `expectationIds` attached get pulled into SBAR and can be scored as `0–100` percentages instead of `score / totalPoints`.
- **Target fix:**
  - Stamp `gradingFramework: 'sbar' | 'traditional'` explicitly on every newly created assessment.
  - Centralize filtering into one shared helper (`isAssessmentInFramework`) with backward-compatible fallback rules for legacy saved backups (e.g., `categoryId === 'sbar_general' || isSbar`).
  - Back with unit tests covering legacy JSON imports and framework switching.

### 2. Elementary vs. Secondary Mode & Schedule Adapter (`useModeConfig`)
- **Current state:** Secondary assumes Semesters (`Sem 1` / `Sem 2`), Periods (`P1`), `Midterm / Final`, and `1,875 min` prep-period duty targets (`Duties.vue`, `DutyAnalytics.vue`, `DutySettings.vue`, `CalendarSettings.vue`). Elementary uses a full school year, homeroom + subjects, and `Progress Report / Term 1 / Term 2`.
- **Target fix:** Create a single mode-configuration helper that provides `{ reportingTerms, periodLabel, yearScopeLabel, dutyTargetDefaults }` based on `classType === 'elementary'` so components don't hardcode Secondary terminology.

### 3. Normalized Curriculum Units Helper (`getNormalizedUnits`)
- **Current state:** Secondary classes store expectations inside `gradebookUnits`, while Elementary subjects can have empty `gradebookUnits` alongside a flat `expectations` array.
- **Target fix:** Route all grids, reports, and print modals through one shared `getNormalizedUnits(effectiveClass)` helper.

### 4. Elementary SBAR Feature Enhancements
- **Real Overall Expectation Descriptions:** Add actual Ontario Overall Expectation text to curriculum presets so `Overall Expectations / Success Criteria` print scope displays full descriptions instead of `Overall Expectation B1 (B1.1, B1.2...)`.
- **Multi-Subject Elementary Progress Report:** Allow homeroom teachers to print/export a combined SBAR progress summary across all subjects (rather than one active subject at a time), optionally paired with a teacher comment block.
- **Lower-Friction Triangulation & Learning Skills Entry:** Streamline quick logging for Observations, Conversations, and Learning Skills (`E/G/S/N`) directly from the daily seating chart.

### 5. Curriculum Library UX ("Browse & Assign" vs. "Master Editor")
- **Current state:** `Setup → Curriculum` (`CurriculumLibraryManager.vue`) opens straight into a master editor with weights, `Customized Master` badges, and bidirectional sync (`CurriculumSyncModal.vue`), while actually assigning a preset to a class/subject happens separately in `Active Class` (`ElementarySubjectManager.vue` / `AssessmentFrameworkSettings.vue`). This makes the built-in curriculum feel fragile even though `syncPresetToClass` is non-destructive.
- **Target fix:**
  - Make `Setup → Curriculum` **read-only by default** for built-in Ontario Ministry presets (clearly marked as official/unbreakable blueprints).
  - Add a direct **"Assign to Class / Subject"** action on each blueprint card.
  - Gate weight editing and custom modifications behind an explicit **"Customize Copy"** button.
