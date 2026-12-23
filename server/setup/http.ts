import { eq } from "drizzle-orm";
import { z } from "zod";
import { businessSettings as business, packages } from "../../drizzle/schema";
import { adminProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { createOffer, editOffer } from "../practice";
import { serveStudio, studioPublic } from "../dashboard/web";

// Only fields present in the pinned layout and edited by these four tabs.
// Keep tokens, provider settings, policy switches and CRM rows off the wire.
const fields = {
  businessName: business.businessName,
  ownerName: business.ownerName,
  phone: business.phone,
  email: business.email,
  cancellationPolicy: business.cancellationPolicy,
  businessHours: business.businessHours,
  services: business.services,
};
const changes = z
  .object({
    businessName: z.string().max(255),
    ownerName: z.string().max(255),
    phone: z.string().max(32),
    email: z.string().max(320),
    cancellationPolicy: z.string(),
    businessHours: z.record(
      z.string(),
      z
        .object({ open: z.string(), close: z.string(), enabled: z.boolean() })
        .strict()
    ),
    services: z.array(
      z
        .object({
          name: z.string(),
          durationMinutes: z.number(),
          price: z.number(),
          description: z.string(),
        })
        .strict()
    ),
  })
  .partial()
  .strict()
  .refine(input => Object.keys(input).length > 0);

async function database() {
  const db = await getDb();
  if (!db) throw Error("Studio settings unavailable");
  return db;
}
const settings = router({
  get: adminProcedure.query(async () => {
    const db = await database();
    const rows = await db.select(fields).from(business).limit(2);
    if (rows.length !== 1) throw Error("Check the studio settings record");
    return rows[0];
  }),
  update: adminProcedure.input(changes).mutation(async ({ input }) => {
    const db = await database();
    // There is no schedule_guard at 0017. This process cannot book visits.
    // Serialize explicit edits on the existing settings row. Never upsert.
    return db.transaction(async tx => {
      const rows = await tx
        .select({ id: business.id, ...fields })
        .from(business)
        .limit(2)
        .for("update");
      if (rows.length !== 1) throw Error("Check the studio settings record");
      const [current] = rows;
      const edited = Object.fromEntries(
        Object.entries(input).filter(([key, value]) => {
          const prior = current[key as keyof typeof fields];
          return (
            value !== undefined &&
            value !== prior &&
            !(value === "" && prior === null)
          );
        })
      );
      if (Object.keys(edited).length)
        await tx
          .update(business)
          .set(edited)
          .where(eq(business.id, current.id));
      return { success: true };
    });
  }),
});
export async function listen(
  port: number,
  bind: string,
  origin: string,
  line: string
) {
  const routes = router({
    ...studioPublic(line),
    settings,
    packages: router({
      adminList: adminProcedure.query(async () =>
        (await database())
          .select()
          .from(packages)
          .orderBy(packages.sortOrder, packages.id)
      ),
      create: createOffer,
      update: editOffer,
    }),
  });
  await serveStudio(port, bind, origin, routes, "setup");
}
