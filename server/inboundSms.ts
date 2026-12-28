import { eq } from "drizzle-orm";
import { int, mysqlTable, varchar } from "drizzle-orm/mysql-core";
import { clients, messages } from "../drizzle/schema";
import { getDb, insertIdOf } from "./db";
import { lockSchedule } from "./scheduling";

// The trial has no inbound provider, so this receipt is full-app only.
const receipts = mysqlTable("inbound_sms_receipts", {
  sid: varchar("sid", { length: 34 }).primaryKey(),
  messageId: int("messageId"),
});

export async function saveInboundSms(input: {
  from: string;
  body: string;
  messageSid: string;
}) {
  const db = await getDb();
  if (!db) throw Error("Database unavailable");
  const sid = input.messageSid;
  if (
    !/^SM[a-f0-9]{32}$/i.test(sid) ||
    !/^\+[1-9]\d{7,14}$/.test(input.from) ||
    !input.body.trim() ||
    input.body.length > 4000
  )
    throw Error("Invalid SMS");
  return db.transaction(async tx => {
    await lockSchedule(tx);
    const [existing] = await tx
      .select()
      .from(receipts)
      .where(eq(receipts.sid, sid));
    if (existing) return null;
    const matches = await tx
      .select()
      .from(clients)
      .where(eq(clients.phone, input.from))
      .limit(2)
      .for("update");
    if (matches.length > 1) throw Error("Ambiguous client");
    const clientId =
      matches[0]?.id ??
      insertIdOf(
        await tx.insert(clients).values({
          name: input.from,
          phone: input.from,
          channel: "sms",
          status: "active",
        })
      );
    const word = input.body.trim().toLowerCase();
    const stop = [
      "stop",
      "stopall",
      "unsubscribe",
      "cancel",
      "end",
      "quit",
      "revoke",
      "optout",
      "opt out",
    ].includes(word);
    const start = ["start", "unstop"].includes(word);
    if (stop || start) {
      await tx
        .update(clients)
        .set(
          stop
            ? {
                status: "blocked",
                smsOptOutAt: new Date(),
                smsConsent: false,
                marketingSmsAt: null,
                marketingSmsPhone: null,
              }
            : {
                status: "active",
                smsOptOutAt: null,
                smsConsent: true,
                smsConsentAt: new Date(),
              }
        )
        .where(eq(clients.id, clientId));
      await tx.insert(receipts).values({ sid });
      return null;
    }
    const suppressed =
      matches[0]?.status === "blocked" || matches[0]?.smsOptOutAt != null;
    const messageId = insertIdOf(
      await tx.insert(messages).values({
        clientId,
        direction: "inbound",
        channel: "sms",
        body: input.body,
        senderType: "client",
        status: suppressed ? "pending_review" : "new",
        intent: "other",
      })
    );
    await tx.insert(receipts).values({ sid, messageId });
    return suppressed ? null : { clientId, messageId };
  });
}
