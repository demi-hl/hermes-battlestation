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
