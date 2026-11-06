# Development continuity

This private practice-management application is an ongoing delivery goal.

- At session start, read README.md, TODO.md and RUNBOOK.md. Update the active
  session in TODO.md with the goal, branch/base revision, intended changes and
  blockers before implementation. Keep decisions, validation and restart steps
  current as work proceeds; distinguish code inspection from tested behavior.
- Continue the highest-priority safe, unblocked package in TODO.md. A checkpoint
  is not overall completion. At handoff state satisfied acceptance criteria,
  unresolved work and the next actionable package.
- Record, commit and push every project development update to the active feature
  branch for continuation on other machines: code, documentation, plans, decisions,
  status, validation results, blockers and next steps. Notes-only updates also need
  a commit and push; do not wait for a milestone, test completion or session end.
  Keep TODO.md current with each update, including truthful pending, failed and
  untested work. Verify the remote SHA after each push before reporting availability
  on another device, and keep the existing review PR current with status/next steps.
  This every-update requirement supersedes older periodic/coherent-checkpoint wording;
  it does not override security, privacy or confirmation requirements.
  Ordinary commits are sufficient; do not create signing credentials. Never
  force-push or commit secrets, customer data, private reference assets, generated
  browser traces or dependencies.
- Preserve Zelle-at-visit as the default; Stripe is optional. Do not treat missing
  Stripe credentials as a blocker for all booking/payment work.
- Use isolated local databases, synthetic fixtures and mocked messaging for tests.
  Do not run forced schema sync or legacy reconciliation against production.
- Merging, deployment, live payments, production data changes, public publication,
  visibility changes and real customer communications require explicit user
  authorization. Existing authorization in the conversation takes precedence.
- Use Node 22 and the package manager pinned in package.json. Run checks relevant
  to the change and record results, including skips and unverified integrations.

## Current delivery handoff (2026-11-06)

- Continue `codex/yessenia-delivery-foundations` in draft PR #52 against `main`.
  Read TODO.md and RELEASE.md for the current release candidate, exact acceptance
  gates and restart steps; earlier test counts are historical.
- Next: owner synthetic walkthrough and resolution of the 48-hour/24-hour
  cancellation-policy discrepancy, then separately authorized provider,
  historical-data, backup/restore and production-cutover verification.
- This handoff correction changes documentation only; runtime checks were not
  rerun. Keeping the branch/PR current does not authorize merge, deployment,
  provider activation or replay of held recovery intents.
