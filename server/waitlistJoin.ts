import { createHash } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import {
  clients,
  waitlistEntries,
  waitlistJoinRequests,
} from "../drizzle/schema";
import {
  findClientByEmailOrPhone,
  getBusinessSettings,
  getDb,
  insertIdOf,
} from "./db";
import { normalizePhone } from "./phone";
import { resolveSelection, type MenuService } from "./pricing";
import { waitlistSelectionKey } from "./waitlistSelection";

export const waitlistJoinInput = z.object({
  requestId: z.string().uuid().optional(), // older clients have no attempt identity
  name: z.string().min(1),
  phone: z.string().min(1),
  email: z.string().email(),
  serviceName: z.string().min(1),
  durationMinutes: z.number(),
  price: z.number().optional(),
  preferredDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  notes: z.string().optional(),
  smsConsent: z.boolean().default(false),
});

type Join = z.infer<typeof waitlistJoinInput>;

/** Return true only to the writer of a newly committed entry. */
export async function joinWaitlist(input: Join) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const requestId = input.requestId?.toLowerCase();
  const phone = normalizePhone(input.phone);

  return db.transaction(async tx => {
    if (requestId) {
      // Hash the entire validated form in schema order, not mutable menu or
      // client state. No raw contact details or notes in the receipt table.
      const requestHash = createHash("sha256")
        .update(JSON.stringify({ ...input, requestId }))
        .digest("hex");
      try {
        // Claim before any client lookup or consent write. The unique insert
        // waits for a racing writer to commit or roll back. No pending receipts
        // survive a later failure in this transaction.
        await tx
          .insert(waitlistJoinRequests)
          .values({ requestId, requestHash });
      } catch (error) {
        const err = error as { code?: string; cause?: { code?: string } };
        if ((err.cause?.code ?? err.code) !== "ER_DUP_ENTRY") throw error;
        const [previous] = await tx
          .select()
          .from(waitlistJoinRequests)
          .where(eq(waitlistJoinRequests.requestId, requestId));
        if (!previous) throw error;
        if (previous.requestHash !== requestHash) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "This waitlist attempt has different details.",
          });
        }
        return false;
      }
    }

    const client = await findClientByEmailOrPhone(input.email, input.phone, tx);
    let clientId: number;
    if (client) {
      clientId = client.id;
      if (input.smsConsent) {
        await tx
          .update(clients)
          .set({
            smsConsent: true,
            smsConsentAt: new Date(),
            smsOptOutAt: null,
          })
          .where(eq(clients.id, clientId));
      }
    } else {
      clientId = insertIdOf(
        await tx.insert(clients).values({
          name: input.name,
          phone,
          email: input.email,
          channel: "both",
          status: "active",
          summary: `Joined waitlist: ${input.serviceName}`,
          lastMessages: [],
          smsConsent: input.smsConsent,
          smsConsentAt: input.smsConsent ? new Date() : null,
        })
      );
    }
    // Unresolved or ambiguous selections still join without close-out metadata.
    const menu = ((await getBusinessSettings(tx))?.services ??
      []) as MenuService[];
    const requested = resolveSelection(menu, input.serviceName);
    const selectionKey =
      requested?.totalMinutes === input.durationMinutes
        ? waitlistSelectionKey(menu, requested, input.serviceName)
        : null;
    await tx.insert(waitlistEntries).values({
      clientId,
      name: input.name,
      phone,
      email: input.email,
      serviceName: input.serviceName,
      durationMinutes: input.durationMinutes,
      selectionKey,
      price: input.price ?? null,
      preferredDate: input.preferredDate ?? null,
      notes: input.notes ?? null,
      status: "waiting",
    });
    return true;
  });
}
