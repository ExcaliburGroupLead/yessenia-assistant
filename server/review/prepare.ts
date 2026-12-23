import { eq } from "drizzle-orm";
import { clients, users, businessSettings } from "../../drizzle/schema";
import { getDb } from "../db";
import { seedBusinessEssentials } from "../seed";
import { reviewPeople } from "./gate";

export async function prepareReview() {
  await seedBusinessEssentials();
  const db = await getDb();
  if (!db) throw new Error("Review database unavailable");
  await db
    .update(businessSettings)
    .set({ agentMode: "paused", paymentMode: "zelle", requireDeposit: false });
  let [client] = await db
    .select()
    .from(clients)
    .where(eq(clients.email, reviewPeople.customer.email));
  if (!client) {
    await db.insert(clients).values({
      name: reviewPeople.customer.name,
      email: reviewPeople.customer.email,
      phone: "+17135550199",
      channel: "email",
      smsConsent: false,
    });
    [client] = await db
      .select()
      .from(clients)
      .where(eq(clients.email, reviewPeople.customer.email));
  }
  for (const [role, person] of Object.entries(reviewPeople)) {
    const [existing] = await db
      .select()
      .from(users)
      .where(eq(users.openId, person.openId));
    if (!existing)
      await db.insert(users).values({
        ...person,
        role: role === "owner" ? "admin" : "user",
        loginMethod: "synthetic-review",
        clientId: role === "customer" ? client.id : null,
      });
  }
}
