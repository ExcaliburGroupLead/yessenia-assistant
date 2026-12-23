import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

const issues = {
  setup: "The studio needs an OpenAI connection to generate a sample.",
  catalog:
    "Check Services for one 30-minute Assisted Stretching price and Hours for saved Monday opening and closing times. The sample needs both.",
  mode: "Drafts are paused. Reload Settings to see the saved mode.",
  limit:
    "The studio has used all three AI test attempts. The built-in template still works.",
  provider:
    "No verified draft came back. This attempt counted toward the test limit. Nothing was sent to a customer.",
  unavailable:
    "Couldn’t confirm the AI test status. Reload Settings to check the remaining attempts.",
};
type Sample = { inquiry: string; remaining: number };

export default function TrialModelDraft() {
  const [sample, setSample] = useState<Sample>();
  const [issue, setIssue] = useState("");
  const [draft, setDraft] = useState<string>();
  const [pending, setPending] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    // Read prerequisites only. Mounting, reloading and changing modes must
    // never start a paid generation.
    fetch("/api/studio/trial/model-status", {
      method: "POST",
      signal: controller.signal,
    })
      .then(async response => {
        const data = await response.json();
        if (controller.signal.aborted) return;
        if (response.ok && data.inquiry && data.remaining > 0) setSample(data);
        else
          setIssue(
            issues[data.problem as keyof typeof issues] ?? issues.unavailable
          );
      })
      .catch(() => {
        if (!controller.signal.aborted) setIssue(issues.unavailable);
      });
    return () => controller.abort();
  }, []);

  async function generate() {
    if (pending || !sample?.remaining || draft !== undefined) return;
    setPending(true);
    setIssue("");
    try {
      const response = await fetch("/api/studio/trial/model", {
        method: "POST",
      });
      const data = await response.json();
      if (!response.ok || !data.draft) {
        setIssue(
          issues[data.problem as keyof typeof issues] ?? issues.unavailable
        );
        setSample(undefined);
        return;
      }
      setSample({ ...sample, remaining: data.remaining });
      setDraft(data.draft);
    } catch {
      setSample(undefined);
      setIssue(issues.unavailable);
    } finally {
      setPending(false);
    }
  }

  return (
    <section
      className="rounded-2xl border border-border bg-card p-5 sm:p-6"
      aria-labelledby="ai-example"
    >
      <h2 id="ai-example" className="microlabel">
        AI reply test
      </h2>
      {sample && (
        <>
          <p className="my-4 text-white">“{sample.inquiry}”</p>
          <p className="text-sm text-white/75">
            OpenAI receives this sample question, the saved session price and
            Monday hours. This uses the studio’s API account. Each request
            counts, even if it fails.
          </p>
          <p className="my-3 text-sm text-white/80" role="status">
            Studio test attempts remaining: {sample.remaining} of 3
          </p>
          {draft !== undefined ? (
            <>
              <label
                htmlFor="model-reply"
                className="mb-2 block text-sm font-medium text-white"
              >
                AI draft for review
              </label>
              <Textarea
                id="model-reply"
                className="min-h-36"
                value={draft}
                onChange={e => setDraft(e.target.value)}
                aria-describedby="model-help"
              />
              <p id="model-help" className="mt-2 text-sm text-white/75">
                Check the price and hours before using this example. Edits stay
                in this tab. Nothing is sent to customers.
              </p>
              <Button
                variant="outline"
                className="mt-3"
                onClick={() => setDraft(undefined)}
              >
                Discard AI draft
              </Button>
            </>
          ) : sample.remaining > 0 ? (
            <Button disabled={pending} onClick={generate}>
              {pending ? "Generating…" : "Generate AI draft"}
            </Button>
          ) : (
            <p>{issues.limit}</p>
          )}
        </>
      )}
      {issue ? (
        <p role="status" className="mt-3 text-sm text-white/75">
          {issue}
        </p>
      ) : (
        !sample && <p role="status">Checking saved settings…</p>
      )}
    </section>
  );
}
