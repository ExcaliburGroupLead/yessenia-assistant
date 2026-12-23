// Standalone private runner, never imported by the studio app. The PILOT_*
// fields belong to the one-off check, never to the web service's settings.
import { runPilot } from "./calendar-pilot-provider.mjs";

const result = await runPilot(process.env, {
  target: process.env.PILOT_CALENDAR_ID,
  approved: process.env.PILOT_APPROVED_ID,
  action: process.env.PILOT_ACTION ?? "check",
  eventId: process.env.PILOT_EVENT_ID,
});
console.log(result);
