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
  const services = (row?.services ?? []) as Array<Record<string, unknown>>;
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
    {
      name: "Medical History & Health Intake",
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

export async function seedDatabase() {
  const db = await getDb();
  if (!db) {
    console.warn("[Seed] DB unavailable");
    return;
  }

  // Real business data first (settings, forms, products, packages)
  await seedBusinessEssentials();

  // Check if demo data is already seeded
  const existing = await db.select().from(clients).limit(1);
  if (existing.length > 0) {
    console.log("[Seed] Already seeded, skipping.");
    return;
  }

  console.log("[Seed] Seeding database...");

  // ─── Clients ──────────────────────────────────────────────────────────────
  const now = new Date();

  const [c1] = await db.insert(clients).values({
    name: "Sofia Ramirez",
    phone: "+1 (555) 234-5678",
    email: "sofia.ramirez@email.com",
    channel: "sms",
    status: "vip",
    noShowCount: 0,
    rescheduleCount: 1,
    isFlagged: false,
    preferences: "Prefers deep tissue, always requests quiet room, allergic to lavender oil",
    summary: "VIP client Sofia has been coming for 18 months. She books monthly deep tissue sessions and occasionally adds hot stone. Very punctual, always tips generously. Prefers morning appointments on Tuesdays or Thursdays.",
    lastMessages: [
      "Hi! Can I book my usual deep tissue for next Tuesday?",
      "Hi Sofia! Of course — I have 10am or 11:30am available. Which works best?",
      "10am is perfect, thank you!",
      "Booked! See you Tuesday at 10am. 😊",
    ],
  });

  const [c2] = await db.insert(clients).values({
    name: "Marcus Johnson",
    phone: "+1 (555) 345-6789",
    email: "marcus.j@email.com",
    channel: "sms",
    status: "active",
    noShowCount: 2,
    rescheduleCount: 3,
    isFlagged: true,
    flagReason: "2 no-shows and 3 reschedules in the last 3 months",
    preferences: "Swedish massage, prefers afternoon slots",
    summary: "Marcus has been a client for 6 months but has had reliability issues with 2 no-shows and 3 reschedules. Yessenia has requested that all bookings require manual confirmation. Prefers Swedish massage, afternoon slots.",
    lastMessages: [
      "Hey can I reschedule my appointment again?",
      "Hi Marcus, I've moved you to Thursday at 3pm. Please note our 24-hour cancellation policy.",
      "Yeah yeah I know. I'll be there this time.",
    ],
  });

  const [c3] = await db.insert(clients).values({
    name: "Priya Patel",
    phone: "+1 (555) 456-7890",
    email: "priya.patel@email.com",
    channel: "email",
    status: "active",
    noShowCount: 0,
    rescheduleCount: 0,
    isFlagged: false,
    preferences: "Prenatal massage, needs extra bolster support, first trimester",
    summary: "New client Priya is 14 weeks pregnant and came in for her first prenatal massage last week. Very satisfied. Wants to book monthly sessions throughout her pregnancy. Needs extra bolster support.",
    lastMessages: [
      "Hello! I absolutely loved my first session. When can I book my next prenatal massage?",
      "So glad to hear that, Priya! I have openings next week on Monday at 11am or Wednesday at 2pm.",
    ],
  });

  const [c4] = await db.insert(clients).values({
    name: "Derek Chen",
    phone: "+1 (555) 567-8901",
    email: "derek.chen@email.com",
    channel: "sms",
    status: "active",
    noShowCount: 0,
    rescheduleCount: 0,
    isFlagged: false,
    preferences: "Sports massage, focuses on lower back and hamstrings, marathon runner",
    summary: "Derek is a marathon runner who books sports massage every 2-3 weeks for recovery. Very consistent client. Focuses on lower back and hamstrings. Has a race coming up in 6 weeks.",
    lastMessages: [
      "Hi Yessenia, training is going great! Need a sports massage this week if you have anything.",
      "Hi Derek! I have Thursday at 4pm or Friday at 2pm. Both are 75-minute slots.",
      "Thursday works! See you then.",
    ],
  });

  const [c5] = await db.insert(clients).values({
    name: "Amanda Torres",
    phone: "+1 (555) 678-9012",
    email: "amanda.t@email.com",
    channel: "both",
    status: "active",
    noShowCount: 0,
    rescheduleCount: 1,
    isFlagged: false,
    preferences: "Hot stone massage, aromatherapy with eucalyptus, evening appointments preferred",
    summary: "Amanda is a regular who loves hot stone and aromatherapy sessions. Works long hours and prefers evening appointments. Books every 3-4 weeks. Very appreciative and leaves detailed reviews.",
    lastMessages: [],
  });

  const clientIds = [c1.insertId, c2.insertId, c3.insertId, c4.insertId, c5.insertId];
  const [sofiaId, marcusId, priyaId, derekId, amandaId] = clientIds;

  // ─── Appointments ─────────────────────────────────────────────────────────
  const appt1Start = new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000);
  appt1Start.setHours(10, 0, 0, 0);
  const appt1End = new Date(appt1Start.getTime() + 60 * 60 * 1000);

  const appt2Start = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
  appt2Start.setHours(15, 0, 0, 0);
  const appt2End = new Date(appt2Start.getTime() + 60 * 60 * 1000);

  const appt3Start = new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000);
  appt3Start.setHours(11, 0, 0, 0);
  const appt3End = new Date(appt3Start.getTime() + 60 * 60 * 1000);

  const appt4Start = new Date(now.getTime() + 4 * 24 * 60 * 60 * 1000);
  appt4Start.setHours(16, 0, 0, 0);
  const appt4End = new Date(appt4Start.getTime() + 75 * 60 * 1000);

  const appt5Start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  appt5Start.setHours(14, 0, 0, 0);
  const appt5End = new Date(appt5Start.getTime() + 90 * 60 * 1000);

  const appt6Start = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);
  appt6Start.setHours(10, 0, 0, 0);
  const appt6End = new Date(appt6Start.getTime() + 60 * 60 * 1000);

  await db.insert(appointments).values([
    {
      clientId: sofiaId,
      serviceType: "Deep Tissue Massage — 60 Min",
      durationMinutes: 60,
      price: 115,
      startTime: appt1Start,
      endTime: appt1End,
      status: "confirmed",
      notes: "Focus on upper back and shoulders.",
    },
    {
      clientId: marcusId,
      serviceType: "Pre/Post Event Assisted Stretching — 60 Min",
      durationMinutes: 60,
      price: 95,
      startTime: appt2Start,
      endTime: appt2End,
      status: "scheduled",
      notes: "Flagged client — confirm day-of.",
    },
    {
      clientId: priyaId,
      serviceType: "Deep Tissue Massage — 90 Min",
      durationMinutes: 90,
      price: 170,
      startTime: appt3Start,
      endTime: appt3End,
      status: "scheduled",
      notes: "First-time client. Focus on lower back.",
    },
    {
      clientId: derekId,
      serviceType: "Sports Massage — 90 Min",
      durationMinutes: 90,
      price: 190,
      startTime: appt4Start,
      endTime: appt4End,
      status: "confirmed",
      notes: "Focus on lower back and hamstrings. Marathon training.",
    },
    {
      clientId: amandaId,
      serviceType: "Scraping/Cupping Therapy",
      durationMinutes: 60,
      price: 125,
      startTime: appt5Start,
      endTime: appt5End,
      status: "completed",
      notes: "Added Hot Stones & Aromatherapy.",
    },
    {
      clientId: sofiaId,
      serviceType: "Deep Tissue Massage — 60 Min",
      durationMinutes: 60,
      price: 115,
      startTime: appt6Start,
      endTime: appt6End,
      status: "completed",
    },
  ]);

  // ─── Messages ─────────────────────────────────────────────────────────────
  const d = (daysAgo: number, hours = 10) => {
    const d = new Date(now.getTime() - daysAgo * 24 * 60 * 60 * 1000);
    d.setHours(hours, 0, 0, 0);
    return d;
  };

  await db.insert(messages).values([
    // Sofia — booking (auto)
    {
      clientId: sofiaId,
      direction: "inbound",
      channel: "sms",
      body: "Hi! I'd like to book my usual deep tissue for next Tuesday at 10am if available.",
      senderType: "client",
      status: "ai_replied",
      intent: "booking",
      confidence: 0.94,
      action: "auto",
      draftReplyToClient: "Hi Sofia! Great news — Tuesday at 10am is available. I've gone ahead and booked your 60-minute Deep Tissue Massage. See you then! 💆‍♀️",
      draftReplyToYessenia: "Sofia booked Deep Tissue for Tuesday 10am. Auto-confirmed (confidence: 0.94).",
      reasoning: "Clear booking intent from known VIP client with specific time request.",
      calendarAction: "create",
      createdAt: d(2, 9),
    },
    {
      clientId: sofiaId,
      direction: "outbound",
      channel: "sms",
      body: "Hi Sofia! Great news — Tuesday at 10am is available. I've gone ahead and booked your 60-minute Deep Tissue Massage. See you then! 💆‍♀️",
      senderType: "ai",
      status: "sent",
      createdAt: d(2, 9),
    },
    // Marcus — reschedule (hand_off due to flags)
    {
      clientId: marcusId,
      direction: "inbound",
      channel: "sms",
      body: "Hey I need to reschedule my appointment again, something came up.",
      senderType: "client",
      status: "pending_review",
      intent: "reschedule",
      confidence: 0.78,
      action: "hand_off",
      draftReplyToClient: "Hi Marcus, I understand things come up. I can move you to Thursday at 3pm or Friday at 2pm. Please let me know which works, keeping in mind our 24-hour cancellation policy.",
      draftReplyToYessenia: "⚠️ Marcus is requesting another reschedule (3rd this month, 2 no-shows on record). Draft reply prepared. Please review before sending.",
      reasoning: "Flagged client with repeated reschedule history — requires manual review.",
      calendarAction: "update",
      createdAt: d(1, 14),
    },
    // Priya — inquiry (auto)
    {
      clientId: priyaId,
      direction: "inbound",
      channel: "email",
      body: "Hello! I absolutely loved my first prenatal massage session. I'd like to book monthly appointments throughout my pregnancy. What dates do you have available next week?",
      senderType: "client",
      status: "ai_replied",
      intent: "booking",
      confidence: 0.91,
      action: "auto",
      draftReplyToClient: "Hi Priya! I'm so happy you enjoyed your first session! I'd love to support you throughout your pregnancy. For next week, I have Monday at 11am or Wednesday at 2pm available for your 60-minute Prenatal Massage. Which works best for you?",
      draftReplyToYessenia: "Priya wants monthly prenatal bookings. Auto-replied with availability (confidence: 0.91).",
      reasoning: "Clear booking intent from new satisfied client, high confidence.",
      calendarAction: "none",
      createdAt: d(0, 8),
    },
    // New message — needs processing
    {
      clientId: amandaId,
      direction: "inbound",
      channel: "sms",
      body: "Hi Yessenia! I was hoping to book a hot stone massage with eucalyptus aromatherapy for sometime next week, preferably an evening slot if you have one. Also, do you have any new services?",
      senderType: "client",
      status: "new",
      intent: "inquiry",
      confidence: null,
      action: null,
      createdAt: d(0, 7),
    },
    // Derek — confirmation
    {
      clientId: derekId,
      direction: "inbound",
      channel: "sms",
      body: "Hi Yessenia, my legs are really sore from training. Can I get a sports massage this week? Thursday or Friday works for me.",
      senderType: "client",
      status: "ai_replied",
      intent: "booking",
      confidence: 0.92,
      action: "auto",
      draftReplyToClient: "Hi Derek! Absolutely — I have Thursday at 4pm or Friday at 2pm available for your 75-minute Sports Massage. Which works best?",
      draftReplyToYessenia: "Derek booked sports massage. Auto-replied with options (confidence: 0.92).",
      reasoning: "Clear booking intent from regular client with specific service and day preferences.",
      calendarAction: "none",
      createdAt: d(3, 11),
    },
    // Complaint — hand_off
    {
      clientId: marcusId,
      direction: "inbound",
      channel: "sms",
      body: "I'm really unhappy with my last session. The therapist was too rough and I've had back pain since. I want a refund.",
      senderType: "client",
      status: "pending_review",
      intent: "other",
      confidence: 0.45,
      action: "hand_off",
      draftReplyToClient: "Hi Marcus, I'm truly sorry to hear you're experiencing discomfort after your session. Your wellbeing is my top priority. I'd like to speak with you personally to understand what happened and make this right. Can we schedule a call?",
      draftReplyToYessenia: "🚨 URGENT: Marcus is reporting back pain and requesting a refund after his last session. This requires your immediate personal attention. Draft reply prepared.",
      reasoning: "Injury report and refund request — sensitive topic requiring immediate personal attention.",
      calendarAction: "none",
      createdAt: d(0, 6),
    },
  ]);

  // ─── Client Notes ─────────────────────────────────────────────────────────
  await db.insert(clientNotes).values([
    {
      clientId: sofiaId,
      note: "Sofia is one of our best clients. Always on time, tips 25%. She mentioned she's been stressed at work lately — extra attention to neck and shoulders.",
      createdBy: "yessenia",
    },
    {
      clientId: sofiaId,
      note: "Confirmed: allergic to lavender oil. Use eucalyptus or unscented only.",
      createdBy: "yessenia",
    },
    {
      clientId: marcusId,
      note: "Marcus has now had 2 no-shows and 3 reschedules. Policy: require 48-hour confirmation before his appointments going forward.",
      createdBy: "yessenia",
    },
    {
      clientId: priyaId,
      note: "First-time client, 14 weeks pregnant. Very nervous initially but relaxed well. Needs extra bolster under belly and ankles. Book her in the quieter afternoon slots.",
      createdBy: "yessenia",
    },
    {
      clientId: derekId,
      note: "Derek is training for the Boston Marathon in 6 weeks. Increase focus on IT band and hamstrings. He responds well to deep pressure.",
      createdBy: "yessenia",
    },
  ]);

  // ─── Notifications ────────────────────────────────────────────────────────
  await db.insert(notificationLog).values([
    {
      type: "hand_off_alert",
      recipient: "yessenia",
      clientId: marcusId,
      channel: "push",
      body: "⚠️ Marcus Johnson is requesting a reschedule. Review required.",
      status: "sent",
      sentAt: d(1, 14),
    },
    {
      type: "hand_off_alert",
      recipient: "yessenia",
      clientId: marcusId,
      channel: "push",
      body: "🚨 Marcus Johnson reported back pain and is requesting a refund. Immediate attention needed.",
      status: "sent",
      sentAt: d(0, 6),
    },
    {
      type: "confirmation",
      recipient: "client",
      clientId: sofiaId,
      channel: "sms",
      body: "Your Deep Tissue Massage is confirmed for Tuesday at 10am. See you then! — Yessenia",
      status: "sent",
      sentAt: d(2, 9),
    },
    {
      type: "booking_alert",
      recipient: "yessenia",
      clientId: priyaId,
      channel: "push",
      body: "New booking: Priya Patel — Prenatal Massage. Auto-confirmed.",
      status: "sent",
      sentAt: d(0, 8),
    },
  ]);

  console.log("[Seed] Database seeded successfully.");
}

/**
 * Nukes all data from every table and re-seeds from scratch.
 */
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


