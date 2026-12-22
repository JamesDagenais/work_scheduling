# Dienstplaner – Plan v0

## Why
Letting a chatbot write a shift plan leads to silly mistakes. This tool builds the monthly schedule automatically, and an **independent rule checker** verifies every schedule, whether generated or edited by hand, and highlights each violation.

## Decisions
- **Platform:** a browser app (Edge/Chrome) opened by double-clicking an HTML file. No installation and no admin rights needed. UI in German.
- **Stack:** TypeScript + Vite (single-file build), Vitest (unit tests), Playwright (UI/drag and drop tests).
- **Wishes:** entered through a structured form (employee, date/range, type, hard/soft). Free-text input comes in v1 with the AI.
- **Architecture:** the rule checker is independent of the scheduler.

## Data storage
- All data lives in **one file on disk** (e.g. `Dienstplan.json`). The app opens it and saves automatically, like a Word document. If the file sits on OneDrive or a network drive, it is covered by IT backups.
- Browser storage only remembers *which* file was last used.
- **Monatsabschluss (month close):** freezes the month's actual hours, carries the balance into the next month, and writes a backup copy (`Dienstplan_2026-11.json`).
- Format: JSON with a schema version, so it can be migrated later.
- **Risk:** a browser policy might block direct file access. Sprint 0 checks this on the laptop in the shop (`spike/speichertest.html`).
  - Fallback A: download/upload (works everywhere, but clunkier).
  - Fallback B: portable .exe (no installation, but IT may block it).
- v1 AI: proposes changes as structured actions (e.g. "move shift X to Y") that pass through the rule checker, rather than raw SQL.

## Shop settings (all editable)
- Opening hours Mon–Sat 7–20, Sun 8–20; open on Sundays and public holidays.
- Public holidays: Berlin (incl. 8 March), with special opening hours per holiday.
- Opener starts 1 h before opening (prep); closer leaves 30 min after closing.
- Shift templates: Früh 6–15 (Sun 7–15), Mittel 10–18 / 10–16 / 7–13, Spät 12–20:30 / 14–20:30 / 15–20:30, short shifts for working students. Times can be adjusted per cell.
- Fewer than 10 employees. Types: regular (full-time/part-time/mini-job, differing only in hours), Azubi (trainee), Werkstudent (working student: < 30 h/month, usually ~2 h shifts).
- Per employee: **trained for opening / closing** (only trained people are auto-planned on early/late shifts; only trained regular staff count as opener/closer; a hand-placed untrained person shows a hint, e.g. for training shifts) and a **shift preference** (mainly early / mainly late / none) that the scheduler follows where it can.

## Rules
**Hard (must be red):**
- Opener and closer present every day; someone present at all times during opening hours.
- Opener and closer overlap by ≥ 1 h.
- Max 3 regular staff per day (Azubis and working students don't count).
- ArbZG (Working Hours Act): max 10 h/day, ≥ 11 h rest, max consecutive working days (default 6), breaks (30 min > 6 h, 45 min > 9 h).
- Hard wishes (vacation, day off, "no evening shift") are respected.
- Monthly hours within ±10 h of target.

**Soft (optimised, yellow):**
- Nobody alone for more than 6 h (configurable 6–7).
- Fri–Mon more staff (target per weekday, e.g. Fri–Mon 3, Tue–Thu 2).
- Soft wishes; fair distribution of early/late/weekend shifts.
- Balance steered towards 0 (target = contract hours − carry-over).

## Hours accounting
- Paid hours = shift length − unpaid break. Breaks: 30 min for shifts > 8 h, 45 min > 9 h (so 6–15 = 8,5 h). Editable.
- Vacation (U) and sick days are credited at monthly hours ÷ 26 (e.g. 174 h → 6,69 h/day), Mon–Sat only.
- Balance = actual − target + carry-over. "Monat abschließen" freezes it; until then the carry-over is provisional.
- The scheduler aims for contract hours − carry-over (within ±10 h), so balances drift back towards 0.

## Status v0 (2026-12-14)
- [x] Sprint 0: storage test page (`spike/speichertest.html`).
- [x] Sprint 1: data model + rule checker.
- [x] Sprint 2: scheduler; 0 errors / 0 warnings across 6 months × 3 seeds, ~2 s per month.
- [x] Sprint 3: German UI (plan, employees, wishes, settings incl. holidays, special days, templates, rules).
- [x] Sprint 4: drag & drop (move, swap, Ctrl = copy, bin), cell editor, lock, undo/redo, highlighting.
- [x] Sprint 5: file storage with autosave, backup, month close + carry-over, print view.
- [x] Sprint 6: training (opening/closing) and shift preference per employee; early·mid·late counts in the plan footer.
- Tests: unit tests (Vitest) and end-to-end tests on the built file via file:// (Playwright).

## Known limits / next
- Capacity: with max 3 regular staff per day, the contract hours can add up to more than a month offers. The tool shows it, but can't fix it.
- Shifts past midnight are not supported (not needed for current opening hours).
- No "capacity" warning before planning yet; no PDF export (use the browser's print → PDF).
- v1: AI assistant that proposes changes as structured actions, verified by the checker before applying.
