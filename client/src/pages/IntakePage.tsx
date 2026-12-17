import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  FileText,
  Heart,
  Phone,
  Shield,
} from "lucide-react";
import { useCallback, useState } from "react";
import { useParams } from "wouter";
import { AnimatePresence, motion } from "framer-motion";

// ─── Category Icons ─────────────────────────────────────────────────────────
const CATEGORY_ICON: Record<string, typeof Heart> = {
  medical: Heart,
  waiver: Shield,
  preferences: ClipboardCheck,
  emergency: Phone,
};

const CATEGORY_LABEL: Record<string, string> = {
  medical: "Medical History",
  waiver: "Liability Waiver",
  preferences: "Preferences",
  emergency: "Emergency Contact",
};

// ─── Main Component ─────────────────────────────────────────────────────────
export default function IntakePage() {
  const params = useParams<{ token: string }>();
  const token = params.token ?? "";

  const { data, isLoading, error } = trpc.intakePublic.load.useQuery(
    { token },
    { enabled: !!token, retry: false }
  );

  const [activeTemplate, setActiveTemplate] = useState<number | null>(null);
  const [responses, setResponses] = useState<Record<string, unknown>>({});
  const [completedIds, setCompletedIds] = useState<Set<number>>(new Set());

  const utils = trpc.useUtils();
  const submitMutation = trpc.intakePublic.submit.useMutation({
    onSuccess: async (result) => {
      if (!result.allCompleted) await utils.intakePublic.load.invalidate({ token });
      if (activeTemplate !== null) {
        setCompletedIds((prev) => new Set([...Array.from(prev), activeTemplate]));
      }
      setActiveTemplate(null);
      setResponses({});
    },
  });

  // Merge server-known completions with local
  const isCompleted = useCallback(
    (templateId: number) => {
      if (completedIds.has(templateId)) return true;
      return data?.completionStatus.find((c) => c.templateId === templateId)?.completed ?? false;
    },
    [data, completedIds]
  );

  const allDone =
    !data?.intakeReviewRequired && (data?.templates.every((t) => isCompleted(t.id)) ?? false);

  const currentTemplate = data?.templates.find((t) => t.id === activeTemplate);

  if (isLoading) {
    return (
      <IntakeShell>
        <div className="space-y-4">
          <Skeleton className="h-8 w-48 mx-auto" />
          <Skeleton className="h-4 w-64 mx-auto" />
          <div className="space-y-3 mt-8">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-16 rounded-xl" />
            ))}
          </div>
        </div>
      </IntakeShell>
    );
  }

  if (error || !data) {
    return (
      <IntakeShell>
        <div className="flex flex-col items-center justify-center py-16 text-center gap-4">
          <div className="h-14 w-14 rounded-full bg-destructive/10 flex items-center justify-center">
            <AlertCircle className="h-7 w-7 text-danger" />
          </div>
          <h2 className="text-xl font-medium text-white">Link unavailable</h2>
          <p className="text-sm text-muted-foreground max-w-sm">
            {error?.message || "This intake form link is invalid or has expired. Please contact us for a new link."}
          </p>
        </div>
      </IntakeShell>
    );
  }

  return (
    <IntakeShell>
      {data.intakeReviewRequired && <div role="alert" className="mb-6 rounded-xl border border-amber-400/40 p-4">Your saved check-in requires a full intake, but the form is unavailable. <a className="underline" href="/contact">Contact the practice before this visit.</a></div>}
      <AnimatePresence mode="wait">
        {/* ─── All Done ─────────────────────────────────────────────── */}
        {allDone && !activeTemplate && (
          <motion.div
            key="done"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="text-center py-12"
          >
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ delay: 0.2, type: "spring", stiffness: 200, damping: 15 }}
              className="mx-auto h-16 w-16 rounded-full bg-white/10 border border-border flex items-center justify-center mb-6"
            >
              <Check className="h-8 w-8 text-white" />
            </motion.div>
            <h2 className="text-2xl font-medium text-white mb-3">Forms for this link completed.</h2>
            <p className="text-muted-foreground text-sm max-w-sm mx-auto">
              Thank you, {data.clientName}. These forms are saved. Check your account for each visit’s forms, appointment status and any remaining payment steps.
            </p>
            <div className="mt-8 flex items-center justify-center gap-3">
              <a href="/account" className="btn-pill-light text-[13px] px-6 py-2.5">
                Go to my account
              </a>
              <a
                href="/"
                className="text-sm text-white/70 hover:text-white transition-colors px-4 py-2.5"
              >
                Back to home
              </a>
            </div>
          </motion.div>
        )}

        {/* ─── Template List ────────────────────────────────────────── */}
        {!activeTemplate && !allDone && (
          <motion.div
            key="list"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
          >
            <div className="text-center mb-8">
              <h2 className="text-2xl sm:text-3xl font-medium text-white mb-2">
                Welcome, {data.clientName}
              </h2>
              <p className="text-muted-foreground text-sm">
                Please complete the pending forms before your visit.
              </p>
            </div>

            <div className="space-y-3">
              {data.templates.map((template) => {
                const done = isCompleted(template.id);
                const Icon = CATEGORY_ICON[template.category] ?? FileText;

                return (
                  <button
                    key={template.id}
                    disabled={done}
                    onClick={() => {
                      setActiveTemplate(template.id);
                      setResponses({});
                    }}
                    className={cn(
                      "w-full text-left p-4 rounded-2xl border transition-all duration-200 backdrop-blur-xl",
                      "flex items-center gap-4",
                      done
                        ? "border-primary bg-white/5 cursor-default"
                        : "border-border bg-card hover:border-primary active:scale-[0.99]"
                    )}
                  >
                    <div
                      className={cn(
                        "h-10 w-10 rounded-lg flex items-center justify-center shrink-0",
                        done ? "bg-white/15" : "bg-white/[0.08]"
                      )}
                    >
                      {done ? (
                        <CheckCircle2 className="h-5 w-5 text-primary" />
                      ) : (
                        <Icon className="h-5 w-5 text-muted-foreground" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className={cn("font-medium text-sm", done && "text-primary")}>
                        {template.name}
                      </p>
                      {template.description && (
                        <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">
                          {template.description}
                        </p>
                      )}
                    </div>
                    {done ? (
                      <span className="text-xs text-primary font-medium">Completed</span>
                    ) : (
                      <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>

            <p className="text-xs text-muted-foreground text-center mt-6">
              {data.templates.filter((t) => isCompleted(t.id)).length} of{" "}
              {data.templates.length} forms completed
            </p>
          </motion.div>
        )}

        {/* ─── Active Form ──────────────────────────────────────────── */}
        {activeTemplate && currentTemplate && (
          <motion.div
            key={`form-${activeTemplate}`}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
          >
            <button
              onClick={() => setActiveTemplate(null)}
              className="text-sm text-muted-foreground hover:text-foreground transition-colors mb-4 flex items-center gap-1"
            >
              ← Back to forms
            </button>

            <div className="mb-6">
              <h2 className="text-xl sm:text-2xl font-medium text-white mb-1">
                {currentTemplate.name}
              </h2>
              {currentTemplate.description && (
                <p className="text-sm text-muted-foreground">{currentTemplate.description}</p>
              )}
            </div>

            <div className="space-y-5">
              {currentTemplate.fields.map((field) => {
                if (field.type === "heading") {
                  return (
                    <h3 key={field.id} className="text-sm font-medium text-white pt-3 border-t border-border mt-2">
                      {field.label}
                    </h3>
                  );
                }
                if (field.type === "paragraph") {
                  return (
                    <p key={field.id} className="text-sm text-muted-foreground leading-relaxed">
                      {field.label}
                    </p>
                  );
                }
                if (field.type === "checkbox") {
                  return (
                    <div key={field.id} className="flex items-start gap-3">
                      <Checkbox
                        id={field.id}
                        checked={!!responses[field.id]}
                        onCheckedChange={(checked) =>
                          setResponses({ ...responses, [field.id]: !!checked })
                        }
                        className="mt-0.5"
                      />
                      <Label htmlFor={field.id} className="text-sm leading-relaxed cursor-pointer">
                        {field.label}
                        {field.required && <span className="text-danger ml-0.5">*</span>}
                      </Label>
                    </div>
                  );
                }
                if (field.type === "select" || field.type === "radio") {
                  return (
                    <div key={field.id}>
                      <p id={field.id} className="text-sm font-medium mb-1.5 block">
                        {field.label}
                        {field.required && <span className="text-danger ml-0.5">*</span>}
                      </p>
                      <div role="group" aria-labelledby={field.id} className="flex flex-wrap gap-2">
                        {field.options?.map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            aria-pressed={responses[field.id] === opt}
                            onClick={() => setResponses({ ...responses, [field.id]: opt })}
                            className={cn(
                              "px-3.5 py-1.5 rounded-full text-sm border transition-all",
                              responses[field.id] === opt
                                ? "border-white bg-white text-black font-medium"
                                : "border-primary text-white/80 hover:border-primary hover:text-white"
                            )}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                }
                if (field.type === "textarea") {
                  return (
                    <div key={field.id}>
                      <Label htmlFor={field.id} className="text-sm font-medium mb-1.5 block">
                        {field.label}
                        {field.required && <span className="text-danger ml-0.5">*</span>}
                      </Label>
                      <Textarea
                        id={field.id}
                        placeholder={field.placeholder}
                        value={(responses[field.id] as string) ?? ""}
                        onChange={(e) => setResponses({ ...responses, [field.id]: e.target.value })}
                        rows={3}
                      />
                    </div>
                  );
                }
                if (field.type === "signature") {
                  return (
                    <div key={field.id} className="bg-white/[0.05] border border-border rounded-2xl p-4">
                      <Label htmlFor={field.id} className="text-sm font-medium mb-2 block">
                        {field.label}
                        {field.required && <span className="text-danger ml-0.5">*</span>}
                      </Label>
                      <Input
                        id={field.id}
                        placeholder="Type your full legal name as signature"
                        value={(responses[field.id] as string) ?? ""}
                        onChange={(e) => setResponses({ ...responses, [field.id]: e.target.value })}
                        className="h-11"
                      />
                      <p className="text-xs text-muted-foreground mt-2">
                        By typing your name above, you acknowledge this as your electronic signature.
                      </p>
                    </div>
                  );
                }
                // Default: text / date
                return (
                  <div key={field.id}>
                    <Label htmlFor={field.id} className="text-sm font-medium mb-1.5 block">
                      {field.label}
                      {field.required && <span className="text-danger ml-0.5">*</span>}
                    </Label>
                    <Input
                      id={field.id}
                      type={field.type === "date" ? "date" : "text"}
                      placeholder={field.placeholder}
                      value={(responses[field.id] as string) ?? ""}
                      onChange={(e) => setResponses({ ...responses, [field.id]: e.target.value })}
                      className="h-11"
                    />
                  </div>
                );
              })}
            </div>

            {/* Submit — fixed to the viewport bottom so it's on screen at
                every scroll position in a long medical form. The spacer
                keeps the last field clear of the bar. */}
            <div className="h-28" aria-hidden="true" />
            <div className="fixed inset-x-0 bottom-0 z-30 px-4 sm:px-6 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))] bg-secondary backdrop-blur-xl border-t border-border [&>*]:max-w-lg [&>*]:mx-auto">
              <Button
                onClick={() => {
                  submitMutation.mutate({
                    token,
                    templateId: activeTemplate,
                    responses,
                    isSigned: currentTemplate.category === "waiver",
                  });
                }}
                disabled={submitMutation.isPending}
                className="w-full h-11 gap-2"
              >
                {submitMutation.isPending ? (
                  <>
                    <span className="h-4 w-4 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" />
                    Submitting...
                  </>
                ) : (
                  <>
                    <Check className="h-4 w-4" />
                    Submit {currentTemplate.name}
                  </>
                )}
              </Button>
              {submitMutation.isError && (
                <p role="alert" className="text-danger text-sm text-center mt-3">
                  {submitMutation.error.message || "Something went wrong. Please try again."}
                </p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

    </IntakeShell>
  );
}

// ─── Shell ──────────────────────────────────────────────────────────────────
function IntakeShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col">
      <header className="frost border-b border-border sticky top-0 z-40">
        <div className="max-w-lg mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <a href="/" className="text-[17px] font-medium tracking-[0.01em] text-white">
            Yessie's Bodywork
          </a>
          <a
            href="/"
            className="text-sm text-white/70 hover:text-white transition-colors"
          >
            Save &amp; finish later
          </a>
        </div>
      </header>
      <div className="max-w-lg mx-auto w-full px-4 sm:px-6 py-8 sm:py-12 flex-1">{children}</div>
      <footer className="border-t border-border mt-auto">
        <div className="max-w-lg mx-auto px-4 sm:px-6 py-6 flex items-center justify-between text-xs text-muted-foreground">
          <p>© {new Date().getFullYear()} Yessie's Bodywork</p>
          <p>Private &amp; secure</p>
        </div>
      </footer>
    </div>
  );
}
