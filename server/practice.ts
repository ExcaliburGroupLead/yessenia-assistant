import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import {
  appointments,
  clientNotes,
  clientPackages,
  clients,
  invoices,
  packages,
  users,
} from "../drizzle/schema";
import { businessWallInput } from "../shared/businessTime";
import { getDb, insertIdOf } from "./db";
import { adminProcedure } from "./_core/trpc";

const id = z.number().int().positive();
const client = z.object({ clientId: id });
async function database() {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  return db;
}

export const invoiceLinks = adminProcedure
  .input(client)
  .query(async ({ input }) => {
    const db = await database();
    const visits = await db
      .select({
        id: appointments.id,
        service: appointments.serviceType,
        start: appointments.startTime,
        packageId: appointments.clientPackageId,
        status: appointments.status,
        payment: appointments.depositStatus,
      })
      .from(appointments)
      .where(eq(appointments.clientId, input.clientId))
      .orderBy(desc(appointments.startTime));
    const purchases = await db
      .select({
        id: clientPackages.id,
        name: clientPackages.name,
        purchasedAt: clientPackages.purchasedAt,
      })
      .from(clientPackages)
      .where(eq(clientPackages.clientId, input.clientId))
      .orderBy(desc(clientPackages.purchasedAt));
    return { visits, purchases };
  });

// Both links are optional. A purchased package is a client's individual credit
// balance, not a catalog offer. Links never consume sessions or move money.
export async function insertLinkedInvoice(input: typeof invoices.$inferInsert) {
  const db = await database();
  return db.transaction(async tx => {
    const [owner] = await tx
      .select({ id: clients.id })
      .from(clients)
      .where(eq(clients.id, input.clientId))
      .for("update");
    if (!owner) throw new Error("Choose an existing client.");
    if (input.appointmentId) {
      const [visit] = await tx
        .select({ packageId: appointments.clientPackageId })
        .from(appointments)
        .where(
          and(
            eq(appointments.id, input.appointmentId),
            eq(appointments.clientId, input.clientId)
          )
        )
        .for("update");
      if (!visit) throw new Error("Choose an appointment for this client.");
      if (
        input.clientPackageId &&
        visit.packageId &&
        visit.packageId !== input.clientPackageId
      )
        throw new Error("This visit used a different package.");
    }
    if (input.clientPackageId) {
      const [purchase] = await tx
        .select({ id: clientPackages.id })
        .from(clientPackages)
        .where(
          and(
            eq(clientPackages.id, input.clientPackageId),
            eq(clientPackages.clientId, input.clientId)
          )
        )
        .for("update");
      if (!purchase)
        throw new Error("Choose a purchased package for this client.");
    }
    await tx.insert(invoices).values(input);
  });
}

const offer = z.object({
  name: z.string().trim().min(1).max(255),
  category: z.string().trim().max(64).nullable(),
  tagline: z.string().trim().max(2000).nullable(),
  priceCents: id.max(2147483647),
  sessionsTotal: id.max(2147483647),
  savingsCents: z.number().int().min(0).max(2147483647),
  bullets: z
    .array(z.string().trim().max(500))
    .max(50)
    .transform(values => values.filter(Boolean)),
  kind: z.enum(["package", "membership"]),
  expiresMonths: id.refine(months => {
    const expiry = new Date();
    expiry.setMonth(expiry.getMonth() + months);
    return expiry.getTime() <= 2147483647000;
  }, "Choose an expiration within the supported date range."),
  isActive: z.boolean(),
  sortOrder: z.number().int().min(0).max(2147483647),
});
export const createOffer = adminProcedure
  .input(offer)
  .mutation(async ({ input }) => {
    const db = await database();
    return { id: insertIdOf(await db.insert(packages).values(input)) };
  });
export const editOffer = adminProcedure
  .input(offer.partial().extend({ id }))
  .mutation(async ({ input }) => {
    const db = await database();
    const { id, kind, ...changes } = input;
    return db.transaction(async tx => {
      const [existing] = await tx
        .select()
        .from(packages)
        .where(eq(packages.id, id))
        .for("update");
      if (!existing) throw new Error("Package no longer exists.");
      if (kind && kind !== existing.kind)
        throw new Error("Create a new offer to change the package type.");
      // Payment callbacks for existing direct and cart checkouts resolve by ID.
      // Keep that ID's terms intact, including while a checkout is in flight.
      const next = { ...existing, ...changes };
      if (
        next.name !== existing.name ||
        next.priceCents !== existing.priceCents ||
        next.sessionsTotal !== existing.sessionsTotal ||
        next.expiresMonths !== existing.expiresMonths
      ) {
        const values = offer.parse({ ...next, bullets: next.bullets ?? [] });
        await tx
          .update(packages)
          .set({ isActive: false })
          .where(eq(packages.id, id));
        return { id: insertIdOf(await tx.insert(packages).values(values)) };
      }
      if (Object.keys(changes).length)
        await tx.update(packages).set(changes).where(eq(packages.id, id));
      return { id };
    });
  });

// A manual sale records money received separately. No card or messaging API.
// Lock the client before checking a repeat receipt and create both records together.
export const recordPackageSale = adminProcedure
  .input(
    client.extend({
      packageId: id,
      saleId: z.string().uuid(),
      paid: z.literal(true),
      priceCents: id,
      sessionsTotal: id,
      expiresMonths: id,
      name: z.string().min(1),
    })
  )
  .mutation(async ({ input }) => {
    const db = await database();
    return db.transaction(async tx => {
      const [owner] = await tx
        .select({ id: clients.id })
        .from(clients)
        .where(eq(clients.id, input.clientId))
        .for("update");
      if (!owner) throw new Error("Client not found.");
      const [prior] = await tx
        .select()
        .from(clientPackages)
        .where(eq(clientPackages.manualSaleId, input.saleId))
        .for("update");
      if (prior) {
        if (
          prior.clientId !== owner.id ||
          prior.packageId !== input.packageId ||
          prior.sessionsTotal !== input.sessionsTotal ||
          prior.amountCents !== input.priceCents ||
          prior.name !== input.name
        )
          throw new Error(
            "Sale reference already used. Check the purchase history."
          );
        return { id: prior.id };
      }
      const [pkg] = await tx
        .select()
        .from(packages)
        .where(eq(packages.id, input.packageId))
        .for("update");
      if (
        !pkg?.isActive ||
        pkg.name !== input.name ||
        pkg.priceCents !== input.priceCents ||
        pkg.sessionsTotal !== input.sessionsTotal ||
        pkg.expiresMonths !== input.expiresMonths
      )
        throw new Error(
          "The offer changed. Refresh and confirm the sale details."
        );
      const now = new Date(),
        expiry = new Date(now);
      expiry.setMonth(expiry.getMonth() + pkg.expiresMonths);
      const purchaseId = insertIdOf(
        await tx.insert(clientPackages).values({
          manualSaleId: input.saleId,
          clientId: owner.id,
          name: pkg.name,
          packageId: pkg.id,
          amountCents: pkg.priceCents,
          sessionsTotal: pkg.sessionsTotal,
          purchasedAt: now,
          expiresAt: expiry,
        })
      );
      const amount = pkg.priceCents / 100;
      await tx.insert(invoices).values({
        clientId: owner.id,
        clientPackageId: purchaseId,
        invoiceNumber: "PKG-" + purchaseId,
        invoiceDate: businessWallInput(now).date,
        paidAt: now,
        status: "paid",
        subtotal: amount,
        total: amount,
        lineItems: [
          {
            description: pkg.name,
            quantity: 1,
            unitPrice: amount,
            total: amount,
          },
        ],
      });
      return { id: purchaseId };
    });
  });

export async function linkedAccounts(clientId: number) {
  const db = await database();
  return db
    .select({ email: users.email, loginMethod: users.loginMethod })
    .from(users)
    .where(eq(users.clientId, clientId));
}
export async function sharedNotes(clientId: number) {
  const db = await database();
  return db
    .select({
      id: clientNotes.id,
      note: clientNotes.note,
      createdAt: clientNotes.createdAt,
    })
    .from(clientNotes)
    .where(
      and(
        eq(clientNotes.clientId, clientId),
        eq(clientNotes.sharedWithClient, true),
        isNull(clientNotes.deletedAt)
      )
    )
    .orderBy(desc(clientNotes.createdAt), desc(clientNotes.id));
}
const noteRef = client.extend({ id });
export const noteFields = client.extend({
  note: z.string().trim().min(1).max(12000),
  sharedWithClient: z.boolean().default(false),
});
async function changeNote(
  ref: z.infer<typeof noteRef>,
  change: Partial<typeof clientNotes.$inferInsert>
) {
  const db = await database();
  const [result] = await db
    .update(clientNotes)
    .set(change)
    .where(
      and(
        eq(clientNotes.id, ref.id),
        eq(clientNotes.clientId, ref.clientId),
        isNull(clientNotes.deletedAt)
      )
    );
  if (!result.affectedRows)
    throw new Error("Note unavailable. Refresh this profile.");
  return { success: true };
}
export const editNote = adminProcedure
  .input(noteFields.extend({ id }))
  .mutation(({ input }) =>
    changeNote(input, {
      note: input.note,
      sharedWithClient: input.sharedWithClient,
      createdBy: "yessenia",
    })
  );
export const deleteNote = adminProcedure
  .input(noteRef)
  .mutation(({ input }) =>
    changeNote(input, { deletedAt: new Date(), sharedWithClient: false })
  );
