// Standalone synthetic lifecycle. No web route, worker, DB or credential fallback.
// The adapter must pin the designated test calendar and event.
export async function exercisePilot(
  api,
  testId,
  approvedId,
  eventId,
  now,
  verifyWindows
) {
  if (
    !testId ||
    testId !== approvedId ||
    !testId.endsWith("@group.calendar.google.com") ||
    !/^[0-9a-v]{32}$/.test(eventId)
  )
    throw Error("Dedicated test calendar and unique test event required");
  const ref = { calendarId: testId, eventId };
  const span = days => ({
    start: {
      dateTime: new Date(now.getTime() + days * 86400000).toISOString(),
    },
    end: {
      dateTime: new Date(
        now.getTime() + days * 86400000 + 1800000
      ).toISOString(),
    },
  });
  const first = span(2),
    moved = span(3);
  const options = { timeout: 10000, retry: false };
  async function read() {
    try {
      const { data } = await api.events.get(
        {
          ...ref,
          fields:
            "id,summary,start,end,status,etag,visibility,attendees,description,location,reminders,transparency",
        },
        options
      );
      if (data.status === "cancelled") return null;
      if (
        data.id !== eventId ||
        data.summary !== "Busy" ||
        data.visibility !== "private" ||
        !data.etag ||
        data.reminders?.useDefault !== false ||
        data.reminders.overrides?.length ||
        (data.transparency && data.transparency !== "opaque") ||
        data.attendees?.length ||
        data.description ||
        data.location
      )
        throw Error("Unexpected event");
      return data;
    } catch (e) {
      if ([404, 410].includes(e?.response?.status)) return null;
      throw e;
    }
  }
  const matches = (event, times) =>
    ["start", "end"].every(
      k => Date.parse(event?.[k]?.dateTime) === Date.parse(times[k].dateTime)
    );
  await verifyWindows(first, moved, "preflight");
  if (await read()) throw Error("Test identifier already occupied");
  for (let i = 0; i < 2; i++) {
    const current = await read();
    if (i === 0 && current) throw Error("Identifier changed before insert");
    if (i === 0)
      await api.events.insert(
        {
          calendarId: testId,
          sendUpdates: "none",
          requestBody: {
            id: eventId,
            summary: "Busy",
            visibility: "private",
            transparency: "opaque",
            reminders: { useDefault: false },
            ...first,
          },
        },
        options
      );
    if (!matches(await read(), first)) throw Error("Create unconfirmed");
  }
  await verifyWindows(first, moved, "create");
  for (let i = 0; i < 2; i++) {
    const current = await read();
    if (!matches(current, i === 0 ? first : moved))
      throw Error("Unexpected pre-move state");
    if (i === 0)
      await api.events.patch(
        { ...ref, sendUpdates: "none", requestBody: moved },
        { ...options, headers: { "If-Match": current.etag } }
      );
    if (!matches(await read(), moved)) throw Error("Move unconfirmed");
  }
  await verifyWindows(first, moved, "move");
  for (let i = 0; i < 2; i++) {
    const current = await read();
    if (i === 1 && current) throw Error("Removed event reappeared");
    if (i === 0) {
      if (!matches(current, moved)) throw Error("Test slot changed");
      await api.events.delete(
        { ...ref, sendUpdates: "none" },
        { ...options, headers: { "If-Match": current.etag } }
      );
    }
    if (await read()) throw Error("Removal unconfirmed");
  }
  await verifyWindows(first, moved, "cancel");
}
