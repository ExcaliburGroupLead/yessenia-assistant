import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

type Checks = {
  receipts?: { ready: boolean; count: number };
  google: string;
  card: string;
  sms: string;
  email: string;
};
const labels = [
  "Booking text",
  "Reminder text",
  "Booking email",
  "Reminder email",
];
async function run(action: string) {
  const res = await fetch("/api/studio/trial/" + action, { method: "POST" });
  if (!res.ok) throw Error();
  return res.json();
}

export default function TrialConnections() {
  const [checks, setChecks] = useState<Checks>();
  const [messages, setMessages] = useState<string[]>();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [previous, setPrevious] = useState(false);
  useEffect(() => {
    let active = true;
    run("messages")
      .then(data => {
        if (active) setMessages(data.messages);
      })
      .catch(() => {
        if (active) setFeedback("Could not load the message previews.");
      });
    setPrevious(window.location.hash === "#integrations");
    return () => {
      active = false;
    };
  }, []);
  const action = async (name: "check" | "checkout" | "verify") => {
    if (busy) return;
    setBusy(true);
    setFeedback("");
    if (name === "check") setChecks(undefined);
    try {
      const result = await run(name);
      if (name === "check") setChecks(result);
      if (name === "checkout") {
        if (new URL(result.url).origin !== "https://checkout.stripe.com")
          throw Error();
        window.location.assign(result.url);
      }
      if (name === "verify")
        setFeedback(
          result.paid
            ? "Stripe confirmed a test payment. No studio invoice was changed."
            : "Test checkout has not been paid."
        );
    } catch {
      setFeedback(
        "Could not verify this check. No payment has been confirmed here."
      );
    } finally {
      setBusy(false);
    }
  };
  const panel = "rounded-2xl border border-border bg-card p-5 sm:p-7 space-y-4";
  return (
    <>
      <section className={panel}>
        <h2 className="text-xl">Connection checks</h2>
        <p>
          Check the studio calendar’s availability, business text line and
          Stripe test access. This will not add events, send messages or charge
          a card.
        </p>
        <p className="text-sm text-white/75">
          Calendar changes need a separate test calendar. Delivery tests need a
          controlled recipient and a verified sender. You can preview the
          messages below without connecting either.
        </p>
        <Button disabled={busy} onClick={() => void action("check")}>
          Check connections
        </Button>
        {checks && (
          <dl className="space-y-4" role="status">
            {[
              [
                "Google Calendar",
                checks.google === "busy"
                  ? "Read access verified. Busy time found in the next seven days."
                  : checks.google === "clear"
                    ? "Read access verified. No busy time returned for the next seven days."
                    : checks.google === "missing-destination"
                      ? "Choose a specific studio calendar before testing."
                      : "Read access could not be verified.",
              ],
              [
                "Twilio",
                checks.sms === "sms-capable"
                  ? "The studio number supports SMS. Delivery has not been tested."
                  : "Studio SMS capability could not be verified.",
              ],
              [
                "Email",
                checks.email === "sender-required"
                  ? "Set a verified business sender before delivery testing."
                  : checks.email === "missing"
                    ? "Email credentials are missing."
                    : "Sender and delivery still need verification.",
              ],
              [
                "Stripe",
                checks.card === "test"
                  ? "Sandbox verified."
                  : checks.card === "test-key-required"
                    ? "A Stripe sandbox key is required. Live keys are excluded."
                    : "Sandbox access could not be verified.",
              ],
            ].map(([name, description]) => (
              <div key={name}>
                <dt className="font-semibold">{name}</dt>
                <dd className="text-sm text-white/80">{description}</dd>
              </div>
            ))}
          </dl>
        )}
        {checks?.receipts?.ready && (
          <p role="status">
            Verified $1 sandbox receipts: {checks.receipts.count}. Recheck after
            a test payment to refresh this count.
          </p>
        )}
        {checks?.card === "test" && (
          <>
            <p className="text-sm">
              Use Stripe test details only. This separate $1 sandbox checkout
              does not pay a studio invoice.
            </p>
            <Button disabled={busy} onClick={() => void action("checkout")}>
              Open Stripe test checkout
            </Button>
          </>
        )}
        {previous && (
          <Button disabled={busy} onClick={() => void action("verify")}>
            Verify test checkout
          </Button>
        )}
        {feedback && <p role="status">{feedback}</p>}
      </section>
      <section className={panel}>
        <h2 className="text-xl">Appointment message previews</h2>
        <p>
          Based on the next scheduled visit in this test calendar. These samples
          use a placeholder name. Nothing is queued or sent.
        </p>
        {messages?.length === 0 && (
          <p>
            Schedule a future appointment in Calendar, then reopen this tab.
          </p>
        )}
        {messages?.map((message, i) => (
          <details key={labels[i]} className="border-t pt-3">
            <summary className="cursor-pointer">{labels[i]}</summary>
            <p className="mt-3 whitespace-pre-wrap break-words text-sm text-white/80">
              {message}
            </p>
          </details>
        ))}
      </section>
    </>
  );
}
