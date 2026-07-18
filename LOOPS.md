# Project loops

Reusable agent loops in scope for this repo. Reference data, not auto-run. Invoke by number: "run loop 4". Global numbers match the fleet master catalog (~/data/hermes-shared/LOOPS.md).

## 1. Cross-model review loop  [builder + swappable reviewer]

One model builds a change, a DIFFERENT model reviews it adversarially each repair round, until the PR clears the review bar or hits a named stop. The reviewer must not be the same model as the builder (same-model self-review is the blind-spot trap this exists to kill). Reviewer is your call per task: Codex/gpt-5.5 (default, logic+security), fable-5 (sharpest, Opus-tier), Sol, or Grok (cheap/shallow).

Prompt:
> For [task]: [builder model] plans and implements the change on a branch (never main), then GREEN-GATES it — tests, build, and lint must pass before any review round; a red gate is fixed by the builder first, not sent to review. Open the PR, then hand the reviewer the ACTUAL diff (not a summary) for [reviewer model, must differ from builder] to review adversarially. Fix every finding above medium severity, re-green-gate, re-request review, repeat. Stop when the reviewer approves, only findings the user explicitly accepted remain, progress stalls (a round with no net-new fix), or 5 iterations are hit. The builder may not self-accept its own findings to escape. Never report an errored, red-gated, or exhausted run as approved. Finish with the PR link, gate results, reviewer verdict, and any remaining findings.

Source: adapted from Loop Library #019 (Clodex) — generalized to any builder/reviewer model pair.
Saved: 2026-07-17

## 4. Accessibility repair loop  [this repo]

Fix the highest-harm accessibility blockers in the Battlestation PWA dashboard against a repeatable audit. Branch-only, edits nothing on main, respects the publish-hold (never ships). One verified fix per round.

Prompt:
> Check the Hermes Battlestation dashboard against WCAG 2.2 AA with automated scans plus available keyboard, screen-reader, and manual tests. Confirm each issue, rank it by harm, and fix the highest-impact blocker on a branch (never main — Battlestation is publish-held, do not deploy or open anything toward the publish gate). Rerun the same checks, the affected task, and regression tests. Keep only verified fixes. Stop when no blocker remains, progress stalls, verification is unavailable, or approval is required. Never silence a check or weaken the target. Return issues, fixes, evidence, exceptions, and untested needs.

Source: https://signals.forwardfuture.com/loop-library/loops/accessibility-repair-loop/ (Loop Library #040)
Saved: 2026-07-17

## 8. Cold-load trimmer loop  [this repo — PWA dashboard, heavy WebP Backdrop hero]

Shrink first-paint download weight WITHOUT altering a single rendered pixel. The dashboard mounts an "alive" Backdrop (filler-bg WebP + warm-glow vignette) that must survive untouched — same quality-preserving mandate as hlmedia. Uses SSIM >= 0.99, not naive pixel-exact (sub-pixel AA noise is expected). Branch-only; respects the publish-hold (never ships).

Prompt:
> Reduce the data the Battlestation dashboard downloads before its first screen appears. FIRST record a baseline under FIXED conditions (cold cache, same throttle, same viewport, named route set): passing tests (lint + typecheck + build), mobile + desktop screenshots, and compressed transferred bytes actually downloaded on cold load. Use the build report only to suggest candidates. Defer, compress, or remove ONE item, then rebuild and rerun every check under the SAME conditions. Keep it only if tests pass, the after-screenshot matches the baseline at SSIM >= 0.99, and transferred bytes decrease; otherwise revert. NEVER strip or opaque-cover the Backdrop hero/vignette (that regression hid it once). All work on a branch, never main — Battlestation is publish-held; do not deploy or open anything toward the publish gate. Return before/after measurements (bytes + SSIM per change), changes kept, and untested states.

Source: https://signals.forwardfuture.com/loop-library/loops/cold-load-trimmer-loop/ (Loop Library #037)
Saved: 2026-07-17

## 11. Fresh-clone loop  [this repo — has a documented packaging trap]

Clean-clone onboarding test. CLAUDE.md documents the dropped-standalone-runtime trap (Turbopack drops app-route runtime unless prepare-standalone.cjs runs). This loop clones into a disposable env, follows ONLY the README/build docs, and records every gap — catching exactly that packaging footgun.

Prompt:
> Clone this repo into a disposable environment and follow ONLY its README/build docs to the documented ready state (build succeeds, standalone server boots, API routes respond). When a step fails or assumes missing knowledge — especially the prepare-standalone packaging step — record the gap, fix the setup or documentation issue, discard the environment, and start again. Carry no dependencies, config, credentials, or repairs between attempts. Verify packaging against the BUNDLED .next/standalone server, not the source server (the only way to catch the dropped-runtime trap). Stop when one uninterrupted fresh clone reaches ready state, progress stalls, or budget ends. Return exact commands, gaps closed, and remaining blockers. Branch-only; publish-held — do not deploy.

Source: https://signals.forwardfuture.com/loop-library/loops/fresh-clone-loop/ (Loop Library #025)
Saved: 2026-07-17

## 12. Restartable handoff loop  [fleet-wide]

Session-end handoff artifact so the next agent or machine picks up clean without guessing. Writes state, does NOT act.

Prompt:
> Before ending this session or work period, create a restartable handoff. Record the current goal, changes made, verification evidence, untouched scope, uncertainties, open risks, off-limits areas, and the last decision or gate. Confirm a new human or agent (possibly on a different fleet box) could continue without guessing, then name EXACTLY ONE safe next action and what they must NOT assume. Stop after writing the handoff; do not begin that action.

Source: https://signals.forwardfuture.com/loop-library/loops/restartable-handoff-loop/ (Loop Library #066)
Saved: 2026-07-17
