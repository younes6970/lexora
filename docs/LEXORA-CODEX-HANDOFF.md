# Lexora — Living Codex Development Handoff

Document revision: 1.0 | 2026-12-28
Repository: https://github.com/younes6970/lexora
Inspected remote baseline: `main` at `90ef5bc65391f3349c25cc901584652395afeb1d`.
Status: planning only; no implementation has been performed by this handoff.

## 0. How to use this document

You are a senior TypeScript/React engineer maintaining Lexora. Read this entire document, the current repository and existing repository instructions before changing anything. Treat this document as the living product and engineering handoff, not permission to implement all future features.

- If the owner has not explicitly requested a task ID, report the current baseline and recommend the next eligible ID. Do not edit application code.
- If the owner requests a task ID, implement **only that task**, after its dependencies are satisfied; do not jump ahead or mix unrelated features. For a requested group of tasks, work in dependency order and verify each stage.
- Inspect the actual branch, HEAD, worktree status and existing implementation. The inspected commit is evidence, not a requirement to reset or checkout an older version. Existing user changes must not be overwritten. If a task already exists, verify it and avoid duplicating it.
- Run the relevant tests before and after the task. Fix regressions caused by the task, preserve pre-existing behavior, and report unrelated blockers instead of silently widening scope.
- Update the task ledger and changelog in this same Markdown document after the requested work. Record exact changed paths, test results, open risks and new decisions. Never mark a task complete when a required check failed or was not executed. Keep stable task IDs; append new IDs for future features.
- Do not commit, push, publish, sign, migrate real user data, upgrade dependencies, or make unrelated infrastructure changes unless explicitly asked. No destructive git operations. Use a separate branch if the owner requests it.

Suggested repository location: `docs/LEXORA-CODEX-HANDOFF.md`. Keep any existing AGENTS.md as the repository instructions. This handoff is a separate, versioned feature plan.

## 1. Product and architecture decisions (approved)

Lexora is a mobile-first vocabulary companion for language learners, initially English/Persian. It is not a full language course. Users create personal word cards, practice active recall, and review when due. Keep the two-tab Today / Vocabulary experience, quick add/edit sheet, one focused review screen, Persian RTL, and minimal decisions.

**Goal of this release:** introduce selectable scheduling algorithms without resetting a learner's progress. The default and recommended method is the existing FSRS-7. Add SM-2 and Leitner as optional global learning methods in Settings. All three are local, deterministic schedulers using the same actual review history. A user must not need an account or internet access to study or switch methods.

**Do not implement Half-Life Regression (HLR) now.** Its research implementation is MIT licensed, but trained weights, representative learning data, and evaluation are separate work. Revisit only when the owner approves and there is sufficient appropriate, consented data. Do not add a placeholder HLR option, fake trained model, telemetry, data collection or backend for it.

**Preserve the current app:** React/TypeScript/Vite, local IndexedDB, pinned dependencies, PWA, Capacitor Android/iOS, word metadata, independent recognition/production/listening/context cards, local backups, resume/undo, local notifications, existing optional Web Push. Optional push already exists in the current repository; do not remove it or make it required for learning. Existing native DeviceSpeech integration must remain intact. No new backend, cloud synchronization, account, analytics, additional main tab, or redesign.

## 2. Observed repository baseline (recheck on entry)

The following were inspected at the remote commit above. No local build or runtime QA was executed during document preparation.

- `package.json`: Node >=24, React 19.3.1, TypeScript 7.1.2, Vite 8.4.6, `ts-fsrs@6.0.1`, Capacitor 9.2.1, Playwright, fake-indexeddb. Keep the lockfile unless a justified change is requested.
- `src/lexora-learning-engine.ts`: FSRS-7 via DefaultScheduler, immutable seed/review/undo journal, queue, preview, append, recall estimate, stable IDs, UTC timestamps, four card kinds. Current algorithm-specific state is exposed as `card.fsrs`; queue and domain depend on it. Current policy: 90% target retention, 1m/10m learning, 10m relearning, no fuzz, no model override, 10 new cards/day, Asia/Tehran, sibling gap 20 minutes, secondary unlock 60 minutes, maximum interval 36500 days.
- `src/domain.ts`: schemaVersion 1, engine/scheduler version, policy, seeds, events, settings, session, word editing, grade/undo, snapshot/queue and validated restore. Historic review events preserve actual rating and assessment.
- `src/storage.ts`: `lexora.local.v1` IndexedDB, revision checks, active and previous-backup records. No reset or database replacement.
- `src/backup-format.ts` / `src/backup.ts`: portable JSON version 1 wrapper, existing validation, export/import/previous local backup. Import preserves destination-device reminder/alert settings.
- `src/App.tsx`: SettingsSheet, current queue, UI grades/time previews, synchronous persistence lock, engine recreation currently compares only policy. The chosen algorithm must become part of the engine identity/cache key. The active engine and record must switch atomically.
- `src/alerts.ts`, `src/reminders.ts`, `scripts/alerts-sw.js`, `scripts/build-sw.mjs`, `scripts/push.mjs`, `compose.push.yaml`: existing native/web reminder paths, optional Web Push. The queue's `reviewTimes` (up to 48) is used for scheduled alerts. Review times must be produced from the selected scheduler; never transmit words, answers or full review history.
- Tests: `src/*.test.ts` and `tests/browser-smoke.mjs`; scripts `npm run typecheck`, `npm test`, `npm run build`, `npm run test:browser`. README documents native QA limits; verify actual current results.

## 3. Scheduling design contract (all tasks)

### One journal, multiple scheduler adapters

Create a typed, explicit scheduler boundary, not three separate learning applications. Put pure logic in a small feature/module seam consistent with current structure. The shared engine remains responsible for seeds, event validation, chronological order, idempotency, undo, prompts, replay, due/new queue, daily card budget, sibling gates, session and date rules. Each scheduler owns its algorithm-specific state and computes due dates and grade previews. Use a discriminated union for scheduler state and stable IDs (e.g. `fsrs:7`, `sm2:1`, `leitner:1`); expose normalized dueAt, lastReviewAt, isNew and queue phase through typed APIs. Never create fake FSRS memory fields for alternative schedulers.

Use the same unaltered review/undo event log as the source of truth. The active scheduler is a persisted, validated, versioned global preference, separate from the learner's historical facts. Deterministically replay active reviews at their original timestamps whenever the method changes. Old reviews may not have been due under the newly selected algorithm: replay them as historical observations, while retaining eligibility checks for new live submissions. For FSRS, retain the pinned real library and current settings/behavior exactly; do not reimplement its equations.

Switching is recalculation from actual history, not transferring EF into FSRS stability, duplicating logs, starting from scratch, or pretending inter-algorithm model fields are comparable. If a learner switches back without additional reviews, their prior schedule must be identical under the same policy and version. If they reviewed under another method, switching back incorporates those facts. Dates and counts may legitimately change on switching, which the UI must explain.

Retain stable card IDs, independent scheduling per card kind, chronological events, exact review times, UTC timestamps, explicit local day policy, undo and daily quota. A preview must be side-effect free, and its result must match the committed due date at the same timestamp. Use injected clocks in tests. Do not use global mutable scheduler state, random interval fuzzing in alternatives, invented recall probabilities, or hard-coded UI-only times. Bound all intervals, validate inputs and guard overflow. Keep new, due and overdue ordering, including recognition unlock and sibling behavior. Only FSRS exposes an estimated recall probability; return null/not applicable for SM-2 and Leitner, do not claim mastery from algorithm-specific states.

### Method behavior

| Option | Intended behavior | Rating semantics |
| --- | --- | --- |
| FSRS-7 (recommended; default) | Preserve current ts-fsrs 6.0.1 behavior and 90% target; no change to default intervals. | Again = failed, Hard = correct with effort, Good = correct, Easy = effortless. |
| SM-2 (classic) | Four-grade adaptation of classic SM-2 with ease factor; explicit documented grading and lapse rule below. | Again maps to q=2; Hard=3; Good=4; Easy=5. |
| Leitner (box system) | Five virtual boxes with fixed intervals and binary pass/fail; all processing on-device. | Again = fail; Hard/Good/Easy count as pass in historical replay. Show only Again/Good for live Leitner review. |

**SM-2 v1 product contract:** initialize EF=2.5 and consecutive successes=0. Successful grades q>=3 update EF using EF' = max(1.3, EF + 0.1 - (5-q)*(0.08+(5-q)*0.02)); first successful interval 1 day, second 6 days, later ceil(previous interval * updated EF), clamped to maximumIntervalDays. Failed grade resets success streak to zero, retains EF in this chosen variant, schedules 1 day. First success after lapse restarts at 1 day. Each day is a 24h elapsed interval for these alternatives, not local-midnight rounding; retain local calendar logic for new-card quota. If a future product decision adds same-day drilling or different rounding, give it a version and tests; do not call it unchanged classical behavior. This is a deliberately specified practical four-grade adaptation, not every rule in the original six-grade paper. Source: https://supermemo.guru/wiki/SuperMemo_2 and https://supermemo.guru/wiki/History_of_spaced_repetition_%28print%29.

**Leitner v1 product contract:** unreviewed card begins in box 1 and is immediately eligible. Fixed intervals by box: [1, 3, 7, 14, 30] days. A success moves it up one box (max 5) and schedules that destination box's interval; a failure returns it to box 1 and is due in 1 day. No instant requeue or fictitious FSRS stability. Cap interval by maximumIntervalDays; count as introduced on first actual review regardless of result. Box 5 is not permanent mastery. These intervals are product choices, not a unique scientific definition of Leitner.

## 4. Dependency-ordered implementation tasks

### LEX-SCH-00 — Baseline and safety fixtures (no feature code)
Dependencies: none. Status: TODO.
- Inspect current branch/HEAD, all existing tests, README, repository instructions and relevant files identified above. Run npm ci if needed, typecheck, unit tests, production build and browser smoke test where available. Record exact outcomes and pre-existing failures.
- Create synthetic regression fixtures, not a user's personal deck: pre-upgrade v1 local record and backup with words, card kinds, multiple grades, undo, non-empty pending session, policy, due dates, reviewTimes and reminder settings. Pin timestamps and FSRS outputs from the existing real engine for use by all later tasks. Preserve source fixture in tests.
Acceptance: documented baseline and reproductions; no app behavior changed; exact FSRS grade-preview, replay, session and queue expectations present. Unsupported native tooling is reported explicitly.

### LEX-SCH-01 — Extract interchangeable scheduler contract
Dependencies: SCH-00. Status: TODO.
- Refactor existing FSRS engine behind a pure scheduler adapter and normalized schedule view. Preserve existing public/domain contracts where sensible; replace hardwired FSRS field accesses in shared logic with normalized values. Keep journal, queue/prompt rules and policies in shared engine; no new visible option.
- Registry/factory resolves explicit scheduler identity/version; unknown IDs must fail clearly, never silently change algorithms. Preserve pinned FSRS policy and deterministic results.
Acceptance: old FSRS fixtures match exactly for all grades, new/due ordering, reviewTimes, undo, sibling unlock, date and quota; existing tests/build/browser behavior unchanged; no duplicated journal or UI scheduling rules.

### LEX-SCH-02 — Add SM-2 adapter
Dependencies: SCH-01. Status: TODO.
- Implement the SM-2 v1 contract above as standalone pure TypeScript with no external dependency, future hook optional, not selectable in UI yet.
- Test fixed clock vectors: fresh, first correct 1d, second correct 6d, third Good at EF 2.5 = 15d; grade-specific EF changes, minimum 1.3; Again resets streak without dropping history, next success 1d; bounds; preview/commit equivalence; exact deterministic replay and undo.
Acceptance: all vectors pass including q mapping, high/low EF, lapse, repeated IDs and card-level isolation. Existing FSRS fixture unchanged; no network or data rewrite.

### LEX-SCH-03 — Add Leitner adapter
Dependencies: SCH-01. Status: TODO.
- Implement the five-box v1 contract, deterministic promotion/cap/reset, binary live grade policy, historical grade mapping. No UI yet.
- Test new card eligible, success from box 1 schedules 3d, then 7d/14d/30d, cap box 5 at 30d; Again from every box -> box 1/1d; hard and easy historical successes; max interval, replay, undo, idempotency and preview/commit agreement.
Acceptance: tests reflect actual behavior; no FSRS/SM-2 regression; no network or fake memory estimates.

### LEX-SCH-04 — Persistence, migration, selection and mobile UX
Dependencies: SCH-01, SCH-02, SCH-03. Status: TODO.
- Keep the existing IndexedDB name/store/revision protection. Introduce explicit supported versioned scheduler preference and a backward-compatible migration. Choose documented versioned local/backup schema (if schema changes, add v1 reader and v2 writer), preserving seeds, full event history, word metadata, policy, session references and prior backup. Validate enums, scheduler versions and journal on load/import; default genuine legacy records without a selection to FSRS. Reject corrupt or unknown future formats without overwriting local state. Do not reuse the existing schedulerVersion literal to identify incompatible formats.
- Implement Settings > «روش مرور» with accessible radio cards or native-like select: «هوشمند (FSRS-7) — پیشنهادی», «کلاسیک (SM-2)», «جعبه لایتنر (Leitner)». One short plain-language explanation for each; FSRS selected by default. Keep the two tabs and review screen; no new onboarding or algorithm choice per review, per card or per word. Keep two buttons by default and the existing advanced grades setting for FSRS/SM-2; Leitner always shows two buttons without destroying the stored advanced-grade preference.
- Before a method change show a clear confirmation that upcoming review times will be recalculated but words/history are preserved. If a pending session exists, explain and end only the session on confirmed switch; keep all completed reviews. Cancel leaves algorithm, session, queue and settings untouched. Recompute new snapshot/queue from the same journal before committing; use the transaction/revision lock and roll back all changes on failure. Engine instance, settings, queue and UI update together; reuse condition must include method/version and policy. Do not let an old preview or opened session submit to the wrong engine.
- Export/import the chosen algorithm/version and full history; preserve destination device alert permissions/times. Old v1 backups import as FSRS. Reject unknown versions, previous snapshot remains restorable. Existing confirmed word-reset/deletion semantics remain; no silent history deletion on switching.
Acceptance: new and existing learners default FSRS, v1 fixture resumes with exact prior due dates and session, changing method updates actual answer previews/next-due/queue; reload retains selection; cancel and conflict leave previous data intact; switch back with no additional reviews reproduces FSRS exactly; with new reviews incorporates actual events; v1/v2 backup import/export, corrupt and unsupported format rejection, previous-state restore and pending-session confirmation pass. Settings touch targets, focus, RTL and no clipped content at 320/390/430px.

### LEX-SCH-05 — Reminder integration and holistic QA
Dependencies: SCH-04. Status: TODO.
- Refresh the queue's reviewTimes on successful method switch, grade, undo, relevant edits/import and restore; keep existing optional opt-in local/native or web push mechanisms. Clear/replace stale scheduled review alerts safely so notifications do not use old dates after switching. Keep daily reminder separate. Do not change permissions, push payload contract, encryption/credentials, app ID, signing, or deploy push service unless separately requested. If already offline or notification service is unavailable, the confirmed local method change and study must remain functional; avoid false delivery claims.
- Add/extend automated browser smoke: each method selected through actual Settings, real grading, preview equals due date, persistence after reload, undo, pause/resume, cancel switch, confirm switch, correct independent card due dates, backup round-trip to clean context with history and selection, reject invalid/unknown version without data loss, offline app reopen and study. Test mocked notification adapters on selected queue times; use real native devices only when available/authorized.
- Verify old fixtures and all prior tests, no network needed for study, no regressions with existing opt-in alert paths. Test multi-tab write conflict and backup integrity. Record actual performance for synthetic representative decks; address material regressions, do not invent timings.
Acceptance: all required tests pass or explicit blocker recorded (no false completion); build works; no unsolicited network, existing PWA and Capacitor behavior preserved. Native compilation, signing, phone speech/alerts and closed-PWA delivery cannot be marked verified without actual evidence. No APK/AAB/IPA or deployment requested.

## 5. Engineering and release quality gate

- Strict TypeScript; no new any/casts to bypass validated unions; small modules and descriptive names; no duplicated schedule calculations in React; no unnecessary dependencies or framework rewrites; maintain existing naming/style where appropriate.
- UX: mobile-first Persian RTL, existing visuals, clear labels, accessible focus and touch targets, real times, useful error and confirmation states. Continue learning offline and without notification permission. No dashboard for algorithm selection.
- Privacy: no collection of learners' history or words, no external inference/training. Preserve existing optional alert privacy contract. Maintain license notices for any reused code.
- Test commands (recheck package.json): npm ci; npm run typecheck; npm test; npm run build. In one terminal run npm run preview -- --host 127.0.0.1 --port 4175; in another npm run test:browser. Use LEXORA_BROWSER_PATH or LEXORA_TEST_URL only when needed. If platform SDKs are available, build/sync both platform projects as a separate review step, no signing/release. Record test output and blockers accurately.
- Before shipping, review diff and migration safety, run the full suite, demonstrate old FSRS dates unchanged and alternative dates real, browser offline backup/import, remind the owner to export before moving between origins/devices. Never clear IndexedDB as a workaround. Keep original backup/previous user state intact.
- No speculative upgrade to latest package, no store publication, no HLR implementation, no unrelated work.

## 6. Living task ledger

| Task | Depends on | Status |
| --- | --- | --- |
| LEX-SCH-00 | — | TODO |
| LEX-SCH-01 | 00 | TODO |
| LEX-SCH-02 | 01 | TODO |
| LEX-SCH-03 | 01 | TODO |
| LEX-SCH-04 | 01, 02, 03 | TODO |
| LEX-SCH-05 | 04 | TODO |

Use TODO / IN PROGRESS / BLOCKED / VERIFIED. A test skipped due to missing native SDK/device is a clearly identified release limitation, not a passed native check. Update this ledger after each task with a concise verification record:

- Task ID and date:
- Starting branch/commit:
- Changed files and intentional decisions:
- Tests executed (command, pass/fail, evidence):
- Migration/compatibility impact:
- Remaining limitations, blockers and next eligible task:

## 7. Changelog and future topics

- 1.0 (2026-12-28): repository source reviewed; algorithm selection scoped to FSRS-7 (default), SM-2, Leitner. HLR postponed. No code implemented, no tests executed and no repository mutations.
- Future HLR: separately approve model-training/validation plan, permission and privacy requirements, dataset/weight license/provenance, cold-start and English/Persian calibration before adding a real scheduler. Research: https://aclanthology.org/P16-1174/ and https://github.com/duolingo/halflife-regression (MIT code). Never put an unvalidated placeholder into Settings.

When the owner introduces a new feature, add a new documented section, clear requirements, dependencies, stable task IDs, acceptance criteria and a changelog entry. Retain prior requirements and VERIFIED evidence; do not replace the entire handoff with a new unrelated prompt. If a new decision supersedes an old one, state what changed and why.

### Starter instruction for Codex

Read docs/LEXORA-CODEX-HANDOFF.md in full. Follow existing repository rules and the current task ledger. Execute only LEX-SCH-00, the baseline and safety-fixture task. Do not implement new scheduling methods, modify app behavior, commit, push, or proceed to subsequent tasks. Report the baseline, test evidence, blockers and whether LEX-SCH-01 is ready. Update the handoff's ledger and verification record.

For later work, the owner will explicitly replace LEX-SCH-00 with the next requested task ID.
