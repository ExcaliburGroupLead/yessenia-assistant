// Suite 1 — Customer E2E. Emits JSON findings on stdout (FINDINGS_JSON line).
import { chromium } from "playwright-core";
import { execSync } from "child_process";
const BASE = "http://localhost:3211";
const sql = (q) =>
  execSync(`mysql -uroot --port=3307 -h127.0.0.1 live_sim -N -e ${JSON.stringify(q)}`)
    .toString()
    .trim();
const findings = [];
const F = (severity, title, expected, actual, repro) =>
  findings.push({ suite: "customer", severity, title, expected, actual, repro });

const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
const ctx = await browser.newContext({ viewport: { width: 1380, height: 900 } });
const page = await ctx.newPage();
const pageIssues = [];
page.on("console", (m) => {
  if (m.type() === "error") pageIssues.push(`console: ${m.text().slice(0, 160)}`);
});
page.on("response", (r) => {
  const u = r.url();
  if (
    r.status() >= 400 &&
    u.startsWith(BASE) &&
    !u.includes("favicon") &&
    !u.includes("@vite") &&
    !u.includes("nonexistent")
  )
    pageIssues.push(`${r.status()} ${u.slice(BASE.length).slice(0, 90)}`);
});

// ── 1. Public page sweep ───────────────────────────────────────────────
for (const path of ["/", "/services", "/shop", "/packages", "/meet", "/contact", "/privacy", "/terms", "/login", "/nonexistent-xyz"]) {
  pageIssues.length = 0;
  try {
    await page.goto(BASE + path, { waitUntil: "networkidle", timeout: 25000 });
    await page.waitForTimeout(500);
    const body = (await page.textContent("body")) ?? "";
    if (path === "/nonexistent-xyz" && !/page not found/i.test(body))
      F("minor", "unknown route lacks styled 404", "styled 404 page", body.slice(0, 80), "visit /nonexistent-xyz");
    if (body.trim().length < 40) F("major", `${path} renders (nearly) empty`, "page content", `${body.length} chars`, `visit ${path}`);
    for (const i of [...new Set(pageIssues)])
      F("minor", `${path} issue: ${i.slice(0, 70)}`, "no console errors / failed requests", i, `visit ${path} with devtools`);
  } catch (e) {
    F("major", `${path} failed to load`, "loads within 25s", String(e).slice(0, 120), `visit ${path}`);
  }
}

// ── 2. Contact form ────────────────────────────────────────────────────
try {
  await page.goto(BASE + "/contact", { waitUntil: "networkidle" });
  const before = Number(sql("SELECT COUNT(*) FROM messages"));
  const textInputs = page.locator("input:visible");
  const n = await textInputs.count();
  // fill visible inputs heuristically: name, phone/email order-agnostic
  for (let i = 0; i < n; i++) {
    const ph = ((await textInputs.nth(i).getAttribute("placeholder")) ?? "") + ((await textInputs.nth(i).getAttribute("id")) ?? "");
    if (/name/i.test(ph)) await textInputs.nth(i).fill("Suite One");
    else if (/mail/i.test(ph)) await textInputs.nth(i).fill("suite1@example.com");
    else if (/phone|\(713\)/i.test(ph)) await textInputs.nth(i).fill("2145558801");
  }
  await page.locator("textarea:visible").first().fill("Testing the contact form end to end");
  await page.getByRole("button", { name: /send/i }).first().click();
  await page.waitForTimeout(3000);
  const after = Number(sql("SELECT COUNT(*) FROM messages"));
  if (after <= before)
    F("major", "contact form creates no message row", "message stored + pipeline run", `count ${before} -> ${after}`, "submit /contact with valid data");
} catch (e) {
  F("major", "contact form flow errored", "submits cleanly", String(e).slice(0, 140), "/contact fill+send");
}

// ── 3. Booking wizard e2e (Mon 2026-07-27) ─────────────────────────────
try {
  await page.goto(BASE + "/book", { waitUntil: "networkidle" });
  await page.getByText("Deep Tissue Massage", { exact: true }).first().click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.waitForTimeout(400);
  // calendar: click day 27 (current month July 2026)
  await page.getByRole("button", { name: /^27$/ }).first().click();
  await page.waitForTimeout(1500);
  const slot = page.getByRole("button", { name: /^10:00 AM$/ }).first();
  if (!(await slot.isVisible().catch(() => false))) {
    F("major", "no 10:00 AM slot on open Monday", "slots 8:00-16:00 visible", "slot button not found", "/book -> Deep Tissue -> Jul 27");
  } else {
    await slot.click();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.fill("#name", "E2E Buyer");
    await page.fill("#phone", "7135559901");
    await page.fill("#email", "e2e-buyer@example.com");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.waitForTimeout(400);
    // review step: consent checkbox then confirm
    const consent = page.locator('input[type="checkbox"], button[role="checkbox"]').first();
    await consent.click().catch(() => {});
    const confirm = page.getByRole("button", { name: /Confirm Booking|Continue to Payment/ }).first();
    const label = await confirm.textContent();
    await confirm.click();
    await page.waitForTimeout(4000);
    const bodyTxt = (await page.textContent("body")) ?? "";
    const booked = sql(
      "SELECT COUNT(*) FROM appointments a JOIN clients c ON c.id=a.clientId WHERE c.email='e2e-buyer@example.com'"
    );
    if (Number(booked) !== 1)
      F("critical", "web booking did not create appointment", "1 appointment row", `rows=${booked}; button was '${label}'; page: ${bodyTxt.slice(0, 120)}`, "full /book wizard for Jul 27 10:00 AM");
    else if (!/all set/i.test(bodyTxt))
      F("minor", "booking success screen copy missing", "'You're all set' + intake card", bodyTxt.slice(0, 140), "complete booking wizard");
    if (Number(booked) === 1) {
      const phone = sql("SELECT phone FROM clients WHERE email='e2e-buyer@example.com'");
      if (phone !== "+17135559901")
        F("major", "booking client phone not normalized", "+17135559901", phone, "book with phone 7135559901, check clients.phone");
      const intakeSeen = /intake|forms/i.test(bodyTxt);
      if (!intakeSeen) F("minor", "no intake prompt on first booking success", "intake card with link", "absent", "success screen after first booking");
    }
  }
} catch (e) {
  F("critical", "booking wizard errored", "completes", String(e).slice(0, 160), "/book wizard");
}

// ── 4. Auth boundaries + portal ────────────────────────────────────────
try {
  const anon = await ctx.newPage();
  await anon.goto(BASE + "/account", { waitUntil: "networkidle" });
  if (!/\/login/.test(anon.url())) F("major", "anonymous /account not redirected", "redirect to /login", anon.url(), "visit /account signed out");
  await anon.goto(BASE + "/overview", { waitUntil: "networkidle" });
  const anonBody = (await anon.textContent("body")) ?? "";
  if (/Today|revenue|schedule/i.test(anonBody) && !/\/login/.test(anon.url()))
    F("critical", "anonymous can see admin overview", "redirect or denial", anon.url(), "visit /overview signed out");
  await anon.close();

  // client login via fresh magic token
  sql("INSERT INTO magic_link_tokens (email, token, expiresAt) VALUES ('qa.client@example.com','suite1tok', DATE_ADD(NOW(), INTERVAL 10 MINUTE))");
  await page.goto(BASE + "/api/auth/magic/callback?token=suite1tok", { waitUntil: "networkidle" });
  if (!/\/account/.test(page.url())) F("critical", "client magic login failed", "redirect to /account", page.url(), "magic callback with fresh token");
  const acct = (await page.textContent("body")) ?? "";
  if (!/Deep Tissue/i.test(acct)) F("major", "client portal missing seeded appointment", "tomorrow's Deep Tissue visible", acct.slice(0, 150), "login as qa.client, view /account");
  // token reuse must fail
  const reuse = await page.request.get(BASE + "/api/auth/magic/callback?token=suite1tok", { maxRedirects: 0 }).catch(() => null);
  const loc = reuse?.headers()["location"] ?? "";
  if (!/link_expired/.test(loc)) F("major", "magic token reusable", "second use -> link_expired", `location=${loc}`, "hit callback twice with same token");
  // client visiting admin page
  await page.goto(BASE + "/overview", { waitUntil: "networkidle" });
  const clientAdmin = (await page.textContent("body")) ?? "";
  if (/revenue|Needs Attention|Today's Schedule/i.test(clientAdmin))
    F("critical", "customer role can view admin overview", "redirect/denied", "admin widgets visible to client", "login as client, visit /overview");
} catch (e) {
  F("major", "auth/portal checks errored", "run cleanly", String(e).slice(0, 140), "suite section 4");
}

await browser.close();
console.log("FINDINGS_JSON " + JSON.stringify(findings));
