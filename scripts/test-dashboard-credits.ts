// Called only after the public dashboard is stopped and its writes checked.
// Exercise separate, deliberately unmounted sale and booking procedures.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { appRouter } from "../server/routers";
import { getUserByOpenId, getClientPackageById } from "../server/db";
import type { TrpcContext } from "../server/_core/context";
import { readVisits } from "../server/dashboard/visits";

async function exercise() {
  assert.equal(process.env.RESTORED_FIXTURE, "local-only");
  assert.equal(process.env.AUTOMATED_MESSAGING_ENABLED, "false");
  assert.equal(
    process.env.DATABASE_URL,
    "mysql://root@127.0.0.1:" +
      Number(process.env.TEST_MYSQL_PORT) +
      "/practice_copy"
  );
  const caller = async (name: string, role: "admin" | "user") => {
    const fixture = await getUserByOpenId("google_" + name);
    assert(fixture);
    return appRouter.createCaller({
      user: { ...fixture, role },
    } as TrpcContext);
  };
  const owner = await caller("owner", "admin");
  const [offer] = await owner.packages.adminList();
  assert.equal(offer.name, "Fixture pair");
  const sale = {
    clientId: 1,
    packageId: offer.id,
    name: offer.name,
    priceCents: offer.priceCents,
    expiresMonths: offer.expiresMonths,
    sessionsTotal: 2,
    paid: true as const,
    saleId: randomUUID(),
  };
  const { id } = await owner.packages.recordSale(sale);
  assert.equal((await owner.packages.recordSale(sale)).id, id);
  const second = await caller("second", "user");
  await assert.rejects(second.packages.recordSale(sale));
  const remaining = async () => {
    const pkg = await getClientPackageById(id);
    assert(pkg);
    const n = pkg.sessionsTotal - pkg.sessionsUsed;
    const read = async (name: string) =>
      readVisits({
        openId: "google_" + name,
        name,
        email: name + "@example.test",
        googleVerified: true,
      });
    assert.equal((await read("second")).packages?.length, 0);
    const active = (await read("first")).packages;
    assert.equal(active?.length, n ? 1 : 0);
    if (n) assert.equal(active![0].sessionsTotal - active![0].sessionsUsed, n);
    return n;
  };
  const request = (days: number) => {
    const startTime = new Date(Date.now() + days * 86400000);
    startTime.setUTCHours(18, 0, 0, 0);
    return {
      clientId: 1,
      clientPackageId: id,
      bookingRequestId: randomUUID(),
      durationMinutes: 60,
      serviceType: "Fixture pair",
      startTime,
      endTime: new Date(+startTime + 3600000),
    };
  };
  const first = request(17);
  assert.equal(await remaining(), 2);
  await assert.rejects(owner.appointments.create({ ...first, clientId: 2 }));
  await assert.rejects(second.appointments.create(first));
  const visit = await owner.appointments.create(first);
  assert.equal(await remaining(), 1);
  assert.equal(
    (await owner.appointments.create(first)).insertId,
    visit.insertId
  );
  assert.equal(await remaining(), 1);
  await owner.appointments.create(request(19));
  assert.equal(await remaining(), 0);
  await assert.rejects(owner.appointments.create(request(21)));
}
exercise().then(
  () => process.exit(0),
  error => {
    console.error(error?.name, error?.message?.slice(0, 100));
    process.exit(1);
  }
);
