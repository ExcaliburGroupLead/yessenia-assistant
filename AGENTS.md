# Development continuity

This private practice-management application is an ongoing delivery goal.

- At session start, read README.md, TODO.md and RUNBOOK.md. Update the active
  session in TODO.md with the goal, branch/base revision, intended changes and
  blockers before implementation. Keep decisions, validation and restart steps
  current as work proceeds; distinguish code inspection from tested behavior.
- Continue the highest-priority safe, unblocked package in TODO.md. A checkpoint
  is not overall completion. At handoff state satisfied acceptance criteria,
  unresolved work and the next actionable package.
- Commit and push coherent development checkpoints with notes to a feature branch
  for continuation on other machines. Verify the remote SHA. Ordinary commits are
  sufficient; do not create signing credentials. Never force-push or commit secrets,
  customer data, private reference assets, generated browser traces or dependencies.
- Preserve Zelle-at-visit as the default; Stripe is optional. Do not treat missing
  Stripe credentials as a blocker for all booking/payment work.
- Use isolated local databases, synthetic fixtures and mocked messaging for tests.
  Do not run forced schema sync or legacy reconciliation against production.
- Merging, deployment, live payments, production data changes, public publication,
  visibility changes and real customer communications require explicit user
  authorization. Existing authorization in the conversation takes precedence.
- Use Node 22 and the package manager pinned in package.json. Run checks relevant
  to the change and record results, including skips and unverified integrations.
