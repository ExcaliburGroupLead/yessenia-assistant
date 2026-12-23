# Security policy

Report concerns privately to the repository maintainer through the existing
private project channel. A visitor without repository access can use the
practice's Contact page to ask for a private security contact. The practice
inbox may use automated processing. Send only a request to connect there.
Never include account details, booking links, secrets, health information,
security findings or attachments in the contact form or a public issue.

After establishing a verified private channel, describe the affected feature,
version, impact and a minimal example using synthetic data. Stop immediately
if you encounter other people's records. Do not test hosted systems, send
messages, move money or obtain additional data.

Maintainers should acknowledge privately, triage the affected release and
isolate any sensitive material. Coordinate remediation, exposure review and
any required notifications with the owner. Verify fixes with disposable data
and regressions before an authorized release. Only the current release and
active release candidate receive fixes. There is no automatic disclosure or
guaranteed response deadline.

## Operational checks

- Inspect the dependency audit and CI results on the exact deployment revision.
  Review update PRs before merging. Do not auto-apply migrations or provider changes.
- Verify the proxy replaces untrusted forwarding headers and reaches Express
  through exactly one trusted hop. Check the limit using separate synthetic users
  behind distinct networks. The in-memory budgets reset on restart and are
  per instance. Reassess a shared store before running replicas.
- The HTTP event stream excludes raw paths, query strings, IPs, payloads and
  credentials. Treat other application and provider logs as private. Review
  retention, access and redaction independently before using real records.
- Confirm a monitored contact with the owner before publishing security.txt.
  Verify sender authentication with the actual sending domain separately.

See [Express proxy guidance](https://expressjs.com/en/guide/behind-proxies.html),
[OWASP logging guidance](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html)
and the [browser CSP guide](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP).
