# Newest Claude handover, 2026-11-10

Owner of M14–M20 and M28–M40. This records what was done, what is open, and what is blocked. Nothing here is merged by me, and every acceptance requirement I touched stays `unverified`.

## Open PRs, all against main, not merged

| PR | Module | What it fixes | CI |
|---|---|---|---|
| #455 | M34 audit | Sign-in link pointed to `/api/operations/auth/login`, which doesn't exist (404). Now `/api/operations/auth/start`, localized. | required checks green |
| #456 | M32 privacy | Same broken sign-in link, in two places. | required checks green |
| #457 | M31 forms | Back link showed both languages at once. Now localized. | required checks green |
| #458 | M29 facility config | Same doubled back link. | required checks green |
| #459 | M16 referrals | "Loading / Chargement" and "All / Tous" in both languages. Now localized. | required checks green |
| #460 | M35 integrations | "Loading / Chargement" in both languages. | required checks green |
| #461 | M37 notifications | Same; an old test required the doubled text and was updated. | required checks green |
| #462 | M15 blood bank | French written without accents (43 strings), plus "Francais" in the picker. | last seen running |
| #463 | M14 surgery | French written without accents (193 accents restored). | required checks green |
| #465 | M31 document print | French without accents (15 strings). | last seen running |
| #466 | M18 portal documents | French without accents (5 strings). | last seen running |
| #467 | M19 billing | French without accents (158 accents restored). | last seen running |

- **The red check is main's, not these PRs':** `unwired static and contract tests` fails on main, because `tests/demo_login.test.mjs` and `tests/demo_login_browser.cjs` (from #426) are run by no workflow. It shows red on most of these PRs.
- **Every PR follows the same pattern:**
  - It has a test that fails without the fix and passes with it.
  - Strict TypeScript has 0 errors.
  - The acceptance verifiers pass, and an `implementationProgress` note was appended.
- **Accent fixes:** each was checked during the edit to change accents only. None was reviewed by a native French speaker.
- **Not browser-tested:** none of these PRs was run in a browser.

## Closed by me, at the owner's decision (branches kept)
- **#428:** token exchange. Superseded by #418 on main.
- **#440:** M19 tab URL state. Superseded by #430.

## Review posted
- **#430 (P03, draft):** review of its M18 and M19 changes is in [this comment](https://github.com/exerateanalytical/synqoria/pull/430#issuecomment-6763345868). No blocking defect found. Small points:
  - Re-clicking the current tab adds a duplicate history entry.
  - The M18 screen list is defined in two files.

## Browser runner: unfinished
- **Branch:** `work/claude3-nav-browser-runner-2026-11-10` (head `2197e7eb`). It adds `tests/e2e/navigation_newest_claude.cjs`, with no PR yet.
- **What it tests:** for M32, M34, M38 and M40 (non-gated, with a synthetic persona), in EN and FR, it checks the sidebar, that a real screen renders, the active menu link, deep link plus reload, Back/Forward and locale. Other owned modules are reported BLOCKED.
- **How it was run:** helper branch `work/claude3-nav-browser-run-2026-11-10` (head `f02333a5`, **not for merge**) adds one workflow step, and was run through `workflow_dispatch`.
- **Run 1 ([42798916985](https://github.com/exerateanalytical/synqoria/actions/runs/42798916985)):** all 42 cases failed. The cause was my test: the browser was launched without the synthetic host-name mapping. Fixed in `2197e7eb`.
- **Run 2 ([42809526189](https://github.com/exerateanalytical/synqoria/actions/runs/42809526189)):** the stack and the existing flows passed, and my step failed again. **The reason is unread.** The job log needs GitHub sign-in, which was stuck. Read the step "Run newest-Claude navigation flows" in the job log before changing anything.
- **Not yet done:** wiring the runner into the real workflow on main. That's a workflow-only PR, to be made after the runner works.

## Found, not fixed (outside my lane)
- **M01 and M04 (original Claude):** these screens also show "Loading / Chargement", and `tests/m01_m04_web.test.mjs` requires it.
- **Missing synthetic personas:** no synthetic persona exists for M16, M28, M30, M33, M35, M37 or M39, so those modules can't be browser-tested. Personas live in the shared `deploy/synthetic/init/secrets.sh`.
- **Gated modules in the e2e stack:** M14, M15, M17, M18, M19, M20 and M36 are switched off there, so their screens answer `module_not_authorized`.

## What blocked this work
- **No Docker or browser runner on this machine,** and nothing was to be installed. Every screen's browser status is still `NOT_VERIFIED`.
- **GitHub sign-in (Git Credential Manager) stalls repeatedly** and blocks pushes and API calls. The auto-push hook (`.git/hooks/post-commit`, which logs to `.git/auto-push.log`) works when sign-in works. An SSH key would remove the prompts.
- **The connection to GitHub keeps resetting.**

## My own mistakes, so nobody repeats them
- **I opened #428 without re-fetching main first,** so it duplicated #418.
- **My first accent tests had a regex escaping bug,** a single backslash before `p{L}`. It's fixed in all five, and each was re-proved against main's text.
- **I wrote the browser runner without being able to run it,** so the first CI run only found my own launch mistake.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
