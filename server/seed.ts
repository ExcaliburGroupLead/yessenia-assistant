import { getDb } from "./db";
import { eq, sql } from "drizzle-orm";
import {
  auditLog,
  appointments,
  businessSettings,
  campaigns,
  clientNotes,
  clients,
  expenses,
  intakeFormTemplates,
  intakeSubmissions,
  intakeTokens,
  invoices,
  messages,
  notificationLog,
  referrals,
  reviews,
  packages,
  products,
} from "../drizzle/schema";

/**
 * Yessenia's real business data: settings, intake forms, shop products, and
 * packages. Safe to run on every boot — each block only inserts when its
 * table is empty, so a fresh production database self-configures without any
 * demo clients, and existing data is never touched.
 */
/**
 * One-time normalizations for the database the April 2026 site left behind.
 *
 * 1. Services: the live settings row stores the menu as nested groups
 *    ({ name, variants: [{durationMinutes, price}] }) plus a separate addOns
 *    JSON column. Current code (booking flow, admin editor, AI prompt) reads
 *    the flat one-entry-per-duration shape, so convert once: multi-variant
 *    groups become "Name — N Min" entries and add-ons fold in as short
 *    (≤15 min) entries. The legacy addOns column is left in place but unread.
 *
 * 2. Shop: only the Hemp Muscle Balm is for sale today. If the product
 *    catalog is exactly the untouched 6-item seed (balm has no image yet),
 *    deactivate everything else and attach the balm's photo. Runs once —
 *    after it, Yessenia's admin edits are never overridden.
 */
async function normalizeLegacyLiveData() {
  const db = await getDb();
  if (!db) return;

  const [row] = await db.select().from(businessSettings).limit(1);
  // Raw row read: MariaDB returns JSON columns as strings (JSON is a LONGTEXT
  // alias there), so normalize like db.ts does before treating it as an array.
  const rawServices = row?.services ?? [];
  const services = (
    typeof rawServices === "string" ? JSON.parse(rawServices || "[]") : rawServices
  ) as Array<Record<string, unknown>>;
  if (row && services.some((s) => Array.isArray((s as { variants?: unknown }).variants))) {
    const flat: Array<{ name: string; durationMinutes: number; price: number; description: string }> = [];
    for (const svc of services) {
      const name = String(svc.name ?? "");
      const description = String(svc.description ?? "");
      const variants = (svc.variants ?? []) as Array<{ durationMinutes?: number; price?: number }>;
      if (!name || variants.length === 0) continue;
      for (const v of variants) {
        const minutes = Number(v.durationMinutes ?? 60);
        flat.push({
          name: variants.length > 1 ? `${name} — ${minutes} Min` : name,
          durationMinutes: minutes,
          price: Number(v.price ?? 0),
          description,
        });
      }
    }
    const addOns = ((row as unknown as { addOns?: unknown }).addOns ?? []) as Array<
      Record<string, unknown>
    >;
    for (const a of addOns) {
      if (!a?.name) continue;
      flat.push({
        name: String(a.name),
        durationMinutes: Math.min(15, Number(a.durationMinutes ?? 10)),
        price: Number(a.price ?? 0),
        description: String(a.description ?? ""),
      });
    }
    await db.update(businessSettings).set({ services: flat }).where(eq(businessSettings.id, row.id));
    console.log(`[Bootstrap] Normalized legacy nested services → ${flat.length} flat entries.`);
  }

  // Normalize stored client phone numbers to +1 E.164 so inbound texts
  // (+18327552661) match clients saved as 8327552661 / (832) 755-2661.
  // Idempotent: only touches rows not already canonical; skips a row when the
  // canonical value is taken by another client (left for manual merge).
  {
    const { normalizePhone } = await import("./phone");
    const allClients = await db.select().from(clients);
    const byPhone = new Map(allClients.filter((c) => c.phone).map((c) => [c.phone, c.id]));
    let fixed = 0;
    for (const c of allClients) {
      if (!c.phone) continue;
      const canonical = normalizePhone(c.phone);
      if (!canonical || canonical === c.phone) continue;
      const holder = byPhone.get(canonical);
      if (holder !== undefined && holder !== c.id) {
        // If the canonical number is held by a bare stub the SMS webhook
        // auto-created (its name is just the phone number), merge the stub
        // into this real client: move its messages over, free the number,
        // and delete the stub. Anything richer stays for manual review.
        const stub = allClients.find((x) => x.id === holder);
        const stubIsBare = stub && stub.name === stub.phone && !stub.email;
        if (stub && stubIsBare) {
          await db.update(messages).set({ clientId: c.id }).where(eq(messages.clientId, stub.id));
          await db.update(notificationLog).set({ clientId: c.id }).where(eq(notificationLog.clientId, stub.id));
          await db.delete(clients).where(eq(clients.id, stub.id));
          await db.update(clients).set({ phone: canonical }).where(eq(clients.id, c.id));
          byPhone.set(canonical, c.id);
          fixed++;
          console.log(
            `[Bootstrap] Merged SMS stub client ${stub.id} into client ${c.id} (${canonical}).`
          );
          continue;
        }
        console.warn(
          `[Bootstrap] Phone normalize skipped for client ${c.id}: ${canonical} already belongs to client ${holder}`
        );
        continue;
      }
      await db.update(clients).set({ phone: canonical }).where(eq(clients.id, c.id));
      byPhone.set(canonical, c.id);
      fixed++;
    }
    if (fixed > 0) console.log(`[Bootstrap] Normalized ${fixed} client phone number(s).`);
  }

  // One-time: move the AI from launch-safe review-everything to confidence-
  // gated auto-replies (owner request). Guarded by an audit_log marker so a
  // deliberate later switch back to handoff_all is never overridden.
  {
    const MARKER = "agent_mode_auto_migration";
    const [settingsRow] = await db.select().from(businessSettings).limit(1);
    if (settingsRow?.agentMode === "handoff_all") {
      const marked = await db
        .select()
        .from(auditLog)
        .where(eq(auditLog.intent, MARKER))
        .limit(1);
      if (marked.length === 0) {
        await db
          .update(businessSettings)
          .set({ agentMode: "auto" })
          .where(eq(businessSettings.id, settingsRow.id));
        await db.insert(auditLog).values({
          agentMode: "auto",
          input: "boot migration",
          intent: MARKER,
          reasoning: "One-time default change: handoff_all → auto (confidence-gated).",
        } as any);
        console.log("[Bootstrap] Agent mode switched to auto (confidence-gated replies).");
      }
    }
  }

  const catalog = await db.select().from(products);
  const balm = catalog.find((pr) => pr.name === "Hemp Muscle Balm");
  const seededNames = new Set([
    "Hemp Muscle Balm", "Hemp Body Butter", "Magnesium Recovery Scrub",
    "Cupping Set — 4 Cups", "Gua Sha Scraping Tool", "The Recovery Kit",
  ]);
  const isUntouchedSeed =
    catalog.length === 6 && balm && !balm.imageUrl && catalog.every((pr) => seededNames.has(pr.name));
  if (isUntouchedSeed) {
    for (const pr of catalog) {
      await db
        .update(products)
        .set(pr.id === balm.id ? { imageUrl: "/landing/restore.jpg" } : { isActive: false })
        .where(eq(products.id, pr.id));
    }
    console.log("[Bootstrap] Shop trimmed to Hemp Muscle Balm (others deactivated, photo attached).");
  }
}

export async function seedBusinessEssentials() {
  const db = await getDb();
  if (!db) {
    console.warn("[Bootstrap] DB unavailable");
    return;
  }

  const [settingsRow] = await db.select().from(businessSettings).limit(1);
  if (!settingsRow) {
    // ─── Business Settings ────────────────────────────────────────────────────
    await db.insert(businessSettings).values({
      businessName: "Yessie's Bodywork | Performance & Recovery",
    ownerName: "Yessenia Rosales",
    phone: null,
    email: null,
    autoReplyThreshold: 0.85,
    handOffThreshold: 0.65,
    businessHours: {
      monday: { open: "08:00", close: "17:00", enabled: true },
      tuesday: { open: "08:00", close: "17:00", enabled: true },
      wednesday: { open: "08:00", close: "17:00", enabled: true },
      thursday: { open: "08:00", close: "13:00", enabled: true },
      friday: { open: "16:30", close: "19:30", enabled: true },
      saturday: { open: "17:30", close: "19:00", enabled: true },
      sunday: { open: "14:30", close: "18:00", enabled: true },
    },
    services: [
      // ── Pre/Post Event Assisted Stretching (3 options) ──
      { name: "Pre/Post Event Assisted Stretching — 30 Min", durationMinutes: 30, price: 50, description: "Pre-event focuses on warming up the muscles, improving flexibility & by preparing the body for physical activity. Post-event aids in cooling down the body, reducing muscle tightness & promoting recovery." },
      { name: "Pre/Post Event Assisted Stretching — 60 Min", durationMinutes: 60, price: 95, description: "Pre-event focuses on warming up the muscles, improving flexibility & by preparing the body for physical activity. Post-event aids in cooling down the body, reducing muscle tightness & promoting recovery." },
      { name: "Pre/Post Event Assisted Stretching — 90 Min", durationMinutes: 90, price: 140, description: "Pre-event focuses on warming up the muscles, improving flexibility & by preparing the body for physical activity. Post-event aids in cooling down the body, reducing muscle tightness & promoting recovery." },
      // ── Deep Tissue Massage (3 options) ──
      { name: "Deep Tissue Massage — 60 Min", durationMinutes: 60, price: 115, description: "Intense massage technique targeting deep layers of muscles and connective tissue to relieve tension and chronic muscle pain for overall relaxation and improved mobility." },
      { name: "Deep Tissue Massage — 90 Min", durationMinutes: 90, price: 170, description: "Intense massage technique targeting deep layers of muscles and connective tissue to relieve tension and chronic muscle pain for overall relaxation and improved mobility." },
      { name: "Deep Tissue Massage — 120 Min", durationMinutes: 120, price: 230, description: "Intense massage technique targeting deep layers of muscles and connective tissue to relieve tension and chronic muscle pain for overall relaxation and improved mobility." },
      // ── Sports Massage (2 options) ──
      { name: "Sports Massage — 90 Min", durationMinutes: 90, price: 190, description: "Ideal for athletes & active individuals who are preparing or recovering from competitions. It utilizes techniques such as deep tissue work, stretching, joint mobilization, as well as cupping and scraping methods." },
      { name: "Sports Massage — 120 Min", durationMinutes: 120, price: 250, description: "Ideal for athletes & active individuals who are preparing or recovering from competitions. It utilizes techniques such as deep tissue work, stretching, joint mobilization, as well as cupping and scraping methods." },
      // ── Single-option services ──
      { name: "Scraping/Cupping Therapy", durationMinutes: 60, price: 125, description: "Cupping and scraping are manual therapies that reduce pain, inflammation, and muscle tension by improving circulation and breaking down scar tissue—cupping uses suction, while scraping mobilizes soft tissues." },
      // ── Add-ons ──
      { name: "Hemp Infusion", durationMinutes: 5, price: 25, description: "Hemp Oil & Butter — add to any service for enhanced muscle relief." },
      { name: "Hot Stones & Aromatherapy", durationMinutes: 10, price: 25, description: "Heated stones and essential oils added to your session for deeper relaxation." },
      { name: "Magnesium Infused Scrub", durationMinutes: 15, price: 35, description: "Exfoliates, hydrates & nourishes skin while providing deep muscle relaxation & stress relief through transdermal magnesium absorption." },
    ],
    cancellationPolicy: "Our cancellation policy requires at least 24 hours' notice. Cancellations made less than 24 hours before the scheduled appointment will result in the forfeiture of the deposit. Thank you for your understanding.",
    bookingBufferMinutes: 15,
  });

    console.log("[Bootstrap] Business settings created.");
  }

  const [templateRow] = await db.select().from(intakeFormTemplates).limit(1);
  if (!templateRow) {
  // ─── Intake Form Templates ────────────────────────────────────────────────
  await db.insert(intakeFormTemplates).values([
    { name: "Visit check-in", category: "medical", recurrence: "per_appointment", role: "visit_checkin", sortOrder: 0,
      fields: [{ id: "newIssues", type: "radio", label: "Do you have new health issues or changes since your last full intake?", required: true, options: ["yes", "no"] }] },
    {
      name: "Medical History & Health Intake",
      recurrence: "once",
      role: "full_intake",
      description: "Help us understand your health background so we can provide safe, effective treatment.",
      category: "medical",
      sortOrder: 1,
      fields: [
        { id: "m1", type: "heading" as const, label: "General Health", required: false },
        { id: "m2", type: "text" as const, label: "Date of birth", required: true, placeholder: "MM/DD/YYYY" },
        { id: "m3", type: "select" as const, label: "Are you currently pregnant?", required: true, options: ["No", "Yes — 1st trimester", "Yes — 2nd trimester", "Yes — 3rd trimester", "N/A"] },
        { id: "m4", type: "textarea" as const, label: "Do you have any current medical conditions? (diabetes, high blood pressure, heart conditions, etc.)", required: true, placeholder: "List any conditions, or write 'None'" },
        { id: "m5", type: "textarea" as const, label: "Are you currently taking any medications?", required: true, placeholder: "List medications, or write 'None'" },
        { id: "m6", type: "textarea" as const, label: "Do you have any allergies? (oils, lotions, latex, etc.)", required: true, placeholder: "List allergies, or write 'None'" },
        { id: "m7", type: "heading" as const, label: "Pain & Injuries", required: false },
        { id: "m8", type: "textarea" as const, label: "Do you have any current injuries or areas of pain?", required: false, placeholder: "Describe location and severity" },
        { id: "m9", type: "checkbox" as const, label: "I have had surgery in the last 12 months", required: false },
        { id: "m10", type: "textarea" as const, label: "If yes, please describe:", required: false, placeholder: "Type of surgery and date" },
        { id: "m11", type: "textarea" as const, label: "Is there anything else we should know about your health?", required: false, placeholder: "Any additional information" },
      ],
    },
    {
      name: "Liability Waiver & Consent",
      description: "Please read carefully and sign to acknowledge your understanding.",
      category: "waiver",
      sortOrder: 2,
      fields: [
        { id: "w1", type: "paragraph" as const, label: "I understand that massage therapy is provided for relaxation, stress reduction, and relief of muscular tension. I acknowledge that massage therapy is not a substitute for medical examination, diagnosis, or treatment.", required: false },
        { id: "w2", type: "paragraph" as const, label: "I have disclosed all known medical conditions and medications. I understand that it is my responsibility to inform my therapist of any changes to my health status. I understand that there may be additional risks depending on my specific health conditions.", required: false },
        { id: "w3", type: "paragraph" as const, label: "I understand that I may experience some soreness after treatment, which is a normal response. I agree to communicate any discomfort during the session so adjustments can be made immediately.", required: false },
        { id: "w4", type: "paragraph" as const, label: "I understand that a 24-hour cancellation notice is required, and late cancellations may be subject to a 50% service fee.", required: false },
        { id: "w5", type: "checkbox" as const, label: "I have read, understand, and agree to the above terms and conditions.", required: true },
        { id: "w6", type: "checkbox" as const, label: "I consent to receive massage therapy treatment.", required: true },
        { id: "w7", type: "signature" as const, label: "Signature", required: true },
        { id: "w8", type: "date" as const, label: "Date", required: true },
      ],
    },
    {
      name: "Pressure & Preference Questionnaire",
      description: "Help us tailor your massage experience to your preferences.",
      category: "preferences",
      sortOrder: 3,
      fields: [
        { id: "p1", type: "select" as const, label: "Preferred pressure level", required: true, options: ["Light — gentle, relaxing", "Medium — firm but comfortable", "Deep — strong, therapeutic", "Varies — depends on the area"] },
        { id: "p2", type: "select" as const, label: "Room temperature preference", required: false, options: ["Warm", "Cool", "No preference"] },
        { id: "p3", type: "select" as const, label: "Music preference", required: false, options: ["Soft ambient", "Nature sounds", "Silence", "No preference"] },
        { id: "p4", type: "textarea" as const, label: "Areas you'd like us to focus on", required: false, placeholder: "e.g., Neck, shoulders, lower back, feet..." },
        { id: "p5", type: "textarea" as const, label: "Areas you'd like us to avoid", required: false, placeholder: "e.g., Face, stomach, feet..." },
        { id: "p6", type: "select" as const, label: "Are you comfortable with aromatherapy oils?", required: true, options: ["Yes — I enjoy scented oils", "Unscented only please", "Ask me each visit"] },
        { id: "p7", type: "textarea" as const, label: "Anything else we should know about your preferences?", required: false, placeholder: "Any other preferences or requests" },
      ],
    },
    {
      name: "Emergency Contact Information",
      description: "In case of an emergency during your visit.",
      category: "emergency",
      sortOrder: 4,
      fields: [
        { id: "e1", type: "text" as const, label: "Emergency contact name", required: true, placeholder: "Full name" },
        { id: "e2", type: "text" as const, label: "Relationship", required: true, placeholder: "e.g., Spouse, Parent, Friend" },
        { id: "e3", type: "text" as const, label: "Phone number", required: true, placeholder: "(555) 123-4567" },
        { id: "e4", type: "text" as const, label: "Secondary contact (optional)", required: false, placeholder: "Full name" },
        { id: "e5", type: "text" as const, label: "Secondary phone (optional)", required: false, placeholder: "(555) 123-4567" },
      ],
    },
  ]);

    console.log("[Bootstrap] Intake templates created.");
  }

  const [packageRow] = await db.select().from(packages).limit(1);
  if (!packageRow) {
  // ─── Packages (multi-session blocks, from the design brief) ───────────────
  await db.insert(packages).values([
    {
      name: "Shoulder Rehab — 6 Sessions", category: "Rehab Protocol",
      tagline: "For cranky rotator cuffs, bench-press shoulders, and overhead athletes.",
      priceCents: 62000, sessionsTotal: 6, savingsCents: 7000, sortOrder: 1,
      bullets: ["6 × 60-min deep tissue, shoulder-focused protocol", "Cupping or scraping included where it helps", "Mobility homework after every session"],
    },
    {
      name: "Knee Rehabilitation — 6 Sessions", category: "Rehab Protocol",
      tagline: "Post-training knee pain support, once you're cleared to train.",
      priceCents: 58500, sessionsTotal: 6, savingsCents: 6500, sortOrder: 2,
      bullets: ["4 × deep tissue 60 + 2 × assisted stretching 60", "Quad, calf and hip chain focus", "Progress check-ins at sessions 3 and 6"],
    },
    {
      name: "Fight Camp Recovery — 8 Sessions", category: "Performance Block",
      tagline: "Eight weeks of structured recovery for a full camp.",
      priceCents: 99900, sessionsTotal: 8, savingsCents: 14100, sortOrder: 3,
      bullets: ["4 × sports massage 90 + 4 × assisted stretching 60", "Scheduled around your camp — weigh-in week included", "Neck, shoulders and hips kept loose as volume climbs"],
    },
    {
      name: "The Tune-Up — 4 Sessions", category: "Flexible",
      tagline: "No protocol — just regular maintenance on your terms.",
      priceCents: 42000, sessionsTotal: 4, savingsCents: 4000, sortOrder: 4,
      bullets: ["4 × any 60-minute service", "Mix deep tissue and stretching freely", "Perfect between training blocks"],
    },
  ]);

    console.log("[Bootstrap] Packages created.");
  }

  const [productRow] = await db.select().from(products).limit(1);
  if (!productRow) {
    // ─── Shop products (from the design brief) ────────────────────────────
    await db.insert(products).values([
      { name: "Hemp Muscle Balm", category: "Topicals", badge: "Studio favorite", priceCents: 3800, sortOrder: 1, description: "The same hemp-infused balm used in sessions — warming relief for overworked muscle." },
      { name: "Hemp Body Butter", category: "Topicals", priceCents: 2800, sortOrder: 2, description: "Rich hemp oil and butter blend for daily recovery and skin repair." },
      { name: "Magnesium Recovery Scrub", category: "Topicals", priceCents: 3200, sortOrder: 3, description: "Exfoliates and replenishes magnesium to ease deep muscle fatigue." },
      { name: "Cupping Set — 4 Cups", category: "Tools", badge: "Used in sessions", priceCents: 4500, sortOrder: 4, description: "Four silicone cups for at-home decompression between sessions." },
      { name: "Gua Sha Scraping Tool", category: "Tools", priceCents: 3500, sortOrder: 5, description: "Stainless scraping tool to release fascia and flush tension." },
      { name: "The Recovery Kit", category: "Bundles", badge: "Save $16", priceCents: 8900, sortOrder: 6, description: "Balm, scrub, and gua sha — the full between-session kit." },
    ]);
    console.log("[Bootstrap] Shop products created.");
  }

  await normalizeLegacyLiveData();
}

/**
 * Seed = real business data only. Demo clients/messages/appointments are a
 * thing of the past — no code path fabricates fake people anymore.
 */
export async function seedDatabase() {
  await seedBusinessEssentials();
  console.log("[Seed] Business data ensured (no demo content).");
}


export async function resetAndReseed() {
  const db = await getDb();
  if (!db) {
    console.warn("[Seed] DB unavailable");
    return;
  }

  console.log("[Seed] Nuking all data...");

  // Delete in dependency order (children first)
  await db.delete(campaigns);
  await db.delete(invoices);
  await db.delete(expenses);
  await db.delete(referrals);
  await db.delete(reviews);
  await db.delete(intakeSubmissions);
  await db.delete(intakeTokens);
  await db.delete(intakeFormTemplates);
  await db.delete(notificationLog);
  await db.delete(clientNotes);
  await db.delete(messages);
  await db.delete(appointments);
  await db.delete(clients);
  await db.delete(businessSettings);

  // Reset auto-increment counters
  await db.execute(sql`ALTER TABLE clients AUTO_INCREMENT = 1`);
  await db.execute(sql`ALTER TABLE messages AUTO_INCREMENT = 1`);
  await db.execute(sql`ALTER TABLE appointments AUTO_INCREMENT = 1`);
  await db.execute(sql`ALTER TABLE client_notes AUTO_INCREMENT = 1`);
  await db.execute(sql`ALTER TABLE notification_log AUTO_INCREMENT = 1`);
  await db.execute(sql`ALTER TABLE business_settings AUTO_INCREMENT = 1`);
  await db.execute(sql`ALTER TABLE intake_form_templates AUTO_INCREMENT = 1`);
  await db.execute(sql`ALTER TABLE intake_submissions AUTO_INCREMENT = 1`);
  await db.execute(sql`ALTER TABLE intake_tokens AUTO_INCREMENT = 1`);
  await db.execute(sql`ALTER TABLE reviews AUTO_INCREMENT = 1`);
  await db.execute(sql`ALTER TABLE referrals AUTO_INCREMENT = 1`);
  await db.execute(sql`ALTER TABLE expenses AUTO_INCREMENT = 1`);
  await db.execute(sql`ALTER TABLE invoices AUTO_INCREMENT = 1`);
  await db.execute(sql`ALTER TABLE campaigns AUTO_INCREMENT = 1`);

  console.log("[Seed] All data deleted. Re-seeding...");
  await seedDatabase();
}


