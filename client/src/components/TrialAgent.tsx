import TrialModelDraft from "./TrialModelDraft";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

type TrialMode = "handoff_all" | "paused";

export default function TrialAgent({
  saved,
  saving,
  save,
}: {
  saved: "auto" | TrialMode | undefined;
  saving: boolean;
  save: (mode: TrialMode) => void;
}) {
  const [choice, setChoice] = useState<TrialMode>(
    saved === "handoff_all" ? saved : "paused"
  );
  const [draft, setDraft] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const changed = saved !== choice;
  const review = !changed && saved === "handoff_all";
  async function preview() {
    if (!review || loading || saving) return;
    setLoading(true);
    setError("");
    try {
      const result = await fetch("/api/studio/trial/draft", { method: "POST" });
      if (!result.ok) throw Error();
      const body = await result.json();
      if (!body.draft || typeof body.draft !== "string") throw Error();
      setDraft(body.draft);
    } catch {
      setError(
        "Couldn’t load the example. Reload Settings to check the saved mode."
      );
    } finally {
      setLoading(false);
    }
  }
  const panel = "rounded-2xl border border-border bg-card p-5 sm:p-6";
  return (
    <>
      <section className={panel}>
        <fieldset disabled={saving || loading}>
          <legend className="text-lg font-medium text-white">
            AI Agent · Studio testing
          </legend>
          <p className="mt-2 text-sm text-white/75">
            Review a sample with OpenAI or use the built-in template. Neither
            option reads the inbox, sends replies or forwards messages.
          </p>
          <div className="my-5 grid gap-3 sm:grid-cols-2">
            {(
              [
                [
                  "handoff_all",
                  "Draft for review",
                  "Prepare an example you can edit here.",
                ],
                ["paused", "Paused", "Stop new drafts and model calls."],
              ] as const
            ).map(([value, label, help]) => (
              <label
                key={value}
                className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-4 has-checked:border-muted-olive has-checked:bg-deep-olive"
              >
                <input
                  type="radio"
                  className="mt-1 accent-muted-olive"
                  name="trial-mode"
                  checked={choice === value}
                  onChange={() => {
                    setDraft(undefined);
                    setError("");
                    setChoice(value);
                  }}
                />
                <span>
                  <span className="block font-medium text-white">{label}</span>
                  <span className="mt-1 block text-sm text-white/75">
                    {help}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            disabled={!changed || saving || loading}
            onClick={() => save(choice)}
          >
            {saving ? "Saving…" : "Save test mode"}
          </Button>
          <p className="text-sm text-white/80" role="status">
            {changed
              ? "Save to apply your selection."
              : review
                ? "Saved mode · Draft for review"
                : "Saved mode · Paused"}
          </p>
        </div>
        <p className="mt-4 text-sm text-white/70">
          Automatic replies and confidence controls require a separate messaging
          setup. They are unavailable during this test.
        </p>
      </section>
      {review && <TrialModelDraft />}
      {review && (
        <section className={panel}>
          <h2 className="microlabel">Built-in template</h2>
          <p className="mt-2 text-sm text-white/75">
            This preview uses saved studio details without calling an AI
            provider.
          </p>
          <p className="my-4 text-white">
            “What services do you offer and how much do they cost?”
          </p>
          {draft === undefined ? (
            <Button
              variant="outline"
              onClick={preview}
              disabled={loading || saving}
            >
              {loading ? "Preparing…" : "Preview draft"}
            </Button>
          ) : (
            <>
              <label
                className="block text-sm font-medium text-white"
                htmlFor="sample-reply"
              >
                Draft for review
              </label>
              <Textarea
                id="sample-reply"
                className="mt-2 min-h-36"
                value={draft}
                onChange={e => setDraft(e.target.value)}
                aria-describedby="draft-help"
              />
              <p id="draft-help" className="mt-2 text-sm text-white/70">
                Edits stay in this tab and disappear when you leave it. Use
                sample details only.
              </p>
              <Button
                className="mt-3"
                variant="outline"
                onClick={() => setDraft(undefined)}
              >
                Discard draft
              </Button>
            </>
          )}
          {error && (
            <p role="alert" className="mt-3 text-sm text-white">
              {error}
            </p>
          )}
        </section>
      )}
    </>
  );
}
