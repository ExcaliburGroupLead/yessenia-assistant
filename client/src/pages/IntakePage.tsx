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
  FileText,
  Heart,
  Leaf,
  Shield,
  Sparkles,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useParams } from "wouter";
import { AnimatePresence, motion } from "framer-motion";

const serif = { fontFamily: "'Cormorant Garamond', Georgia, serif" } as const;

const CONDITIONS = [
  "High blood pressure / Hypertension",
  "Heart disease / Pacemaker / Recent heart attack",
  "Blood clots / Thrombosis / Phlebitis",
  "Recent surgery (within 6 months)",
  "Cancer / Currently in treatment",
  "Diabetes",
  "Osteoporosis / Bone fractures",
  "Arthritis / Joint replacement",
  "Neuropathy / Nerve damage",
  "Skin conditions / Open wounds / Contagious rashes",
  "Pregnancy (current or suspected)",
  "Varicose veins",
  "Seizures / Epilepsy",
  "Chronic pain / Fibromyalgia",
] as const;

type IntakeForm = {
  dateOfBirth: string;
  fullLegalName: string;
  address: string;
  phone: string;
  email: string;
  occupation: string;
  allergies: string;
  conditions: string[];
  conditionOther: string;
  previousBodywork: string;
  chronicPain: string;
  medications: string;
  pastInjuries: string;
  currentDiscomfort: string;
  targetAreas: string;
  // Waiver consents
  consentServices: boolean;
  consentLiability: boolean;
  consentPayment: boolean;
  signatureName: string;
};

const blankForm: IntakeForm = {
  dateOfBirth: "",
  fullLegalName: "",
  address: "",
  phone: "",
  email: "",
  occupation: "",
  allergies: "",
  conditions: [],
  conditionOther: "",
  previousBodywork: "",
  chronicPain: "",
  medications: "",
  pastInjuries: "",
  currentDiscomfort: "",
  targetAreas: "",
  consentServices: false,
  consentLiability: false,
  consentPayment: false,
  signatureName: "",
};

export default function IntakePage() {
  const params = useParams<{ token: string }>();
  const token = params.token ?? "";

  const { data, isLoading, error } = trpc.intakePublic.load.useQuery(
    { token },
    { enabled: !!token, retry: false },
  );

  const [form, setForm] = useState<IntakeForm>(blankForm);
  const [submitted, setSubmitted] = useState(false);
  const [showErrors, setShowErrors] = useState(false);

  const submitMutation = trpc.intakePublic.submitWaiverIntake.useMutation({
    onSuccess: () => setSubmitted(true),
  });

  const requiredFilled = useMemo(() => {
    const base = [
      form.dateOfBirth,
      form.fullLegalName,
      form.address,
      form.phone,
      form.email,
      form.occupation,
      form.allergies,
      form.previousBodywork,
      form.chronicPain,
      form.medications,
      form.pastInjuries,
      form.currentDiscomfort,
      form.targetAreas,
      form.signatureName,
    ];
    if (base.some((v) => !v || !v.trim())) return false;
    if (!form.consentServices || !form.consentLiability || !form.consentPayment) return false;
    // Email must contain "@"
    if (!form.email.includes("@")) return false;
    return true;
  }, [form]);

  function update<K extends keyof IntakeForm>(key: K, value: IntakeForm[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function toggleCondition(c: string) {
    setForm((prev) => ({
      ...prev,
      conditions: prev.conditions.includes(c)
        ? prev.conditions.filter((x) => x !== c)
        : [...prev.conditions, c],
    }));
  }

  function handleSubmit() {
    if (!requiredFilled) {
      setShowErrors(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    submitMutation.mutate({ token, form });
  }

  if (isLoading) {
    return (
      <IntakeShell>
        <div className="space-y-4">
          <Skeleton className="h-8 w-64 mx-auto" />
          <Skeleton className="h-4 w-80 mx-auto" />
          <div className="space-y-3 mt-8">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-14 rounded-xl" />
            ))}
          </div>
        </div>
      </IntakeShell>
    );
  }

  if (error) {
    return (
      <IntakeShell>
        <div className="max-w-md mx-auto text-center py-16">
          <div className="h-14 w-14 rounded-full bg-destructive/10 flex items-center justify-center mx-auto mb-5">
            <AlertCircle className="h-7 w-7 text-destructive" />
          </div>
          <h2 className="text-2xl font-medium mb-2" style={serif}>
            Link unavailable
          </h2>
          <p className="text-sm text-muted-foreground leading-relaxed">
            {error.message || "This intake link isn't valid or has expired. Please contact Yessenia for a new link."}
          </p>
        </div>
      </IntakeShell>
    );
  }

  if (submitted) {
    return (
      <IntakeShell>
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          className="max-w-md mx-auto text-center py-12"
        >
          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ delay: 0.15, type: "spring", stiffness: 180, damping: 14 }}
            className="h-20 w-20 rounded-full bg-gradient-to-br from-primary to-primary/80 flex items-center justify-center mx-auto mb-7 shadow-lg shadow-primary/30"
          >
            <Check className="h-10 w-10 text-primary-foreground" strokeWidth={3} />
          </motion.div>
          <p className="text-xs uppercase tracking-[0.22em] text-primary font-medium mb-3">
            Received
          </p>
          <h2 className="text-3xl font-medium mb-4" style={serif}>
            Thank you, {form.fullLegalName.split(" ")[0] || "friend"}.
          </h2>
          <p className="text-muted-foreground text-sm leading-relaxed">
            Your intake and waiver have been saved. Yessenia will review before your first session. See you soon.
          </p>
        </motion.div>
      </IntakeShell>
    );
  }

  return (
    <IntakeShell>
      <div className="max-w-2xl mx-auto">
        {/* Header */}
        <div className="text-center mb-10">
          <p className="text-[10px] uppercase tracking-[0.22em] text-primary font-medium mb-3">
            Appointment form
          </p>
          <h1 className="text-4xl sm:text-5xl font-medium tracking-tight" style={serif}>
            Welcome{data?.clientName ? `, ${data.clientName.split(" ")[0]}` : ""}.
          </h1>
          <p className="text-sm text-muted-foreground mt-4 leading-relaxed max-w-md mx-auto">
            A few things to help Yessenia tailor your session safely. All fields are required unless noted.
          </p>
        </div>

        {showErrors && !requiredFilled && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-6 p-4 rounded-lg border border-destructive/30 bg-destructive/5 text-destructive text-sm flex items-start gap-2"
          >
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>Please fill in all required fields and sign the waiver to continue.</span>
          </motion.div>
        )}

        <div className="space-y-8">
          {/* ── Personal Info ─────────────────────────────────────────── */}
          <Section icon={FileText} title="About you">
            <Field label="Date of Birth" required>
              <Input
                type="date"
                value={form.dateOfBirth}
                onChange={(e) => update("dateOfBirth", e.target.value)}
              />
            </Field>
            <Field label="Full Legal Name" required>
              <Input value={form.fullLegalName} onChange={(e) => update("fullLegalName", e.target.value)} />
            </Field>
            <Field label="Address" required>
              <Input
                value={form.address}
                onChange={(e) => update("address", e.target.value)}
                placeholder="Street, City, State, ZIP"
              />
            </Field>
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Phone" required>
                <Input type="tel" value={form.phone} onChange={(e) => update("phone", e.target.value)} />
              </Field>
              <Field label="Email" required>
                <Input type="email" value={form.email} onChange={(e) => update("email", e.target.value)} />
              </Field>
            </div>
            <Field label="Occupation" required>
              <Input value={form.occupation} onChange={(e) => update("occupation", e.target.value)} />
            </Field>
          </Section>

          {/* ── Health History ───────────────────────────────────────── */}
          <Section icon={Heart} title="Health history">
            <Field label="Please list any allergies" required>
              <Textarea
                value={form.allergies}
                onChange={(e) => update("allergies", e.target.value)}
                rows={2}
                placeholder="Latex, lotions, essential oils, etc."
              />
            </Field>

            <Field label="Do you have any of the following conditions? (Check all that apply)">
              <div className="space-y-2.5">
                {CONDITIONS.map((c) => (
                  <label key={c} className="flex items-start gap-3 cursor-pointer group">
                    <Checkbox
                      checked={form.conditions.includes(c)}
                      onCheckedChange={() => toggleCondition(c)}
                      className="mt-0.5"
                    />
                    <span className="text-sm leading-snug group-hover:text-primary transition-colors">
                      {c}
                    </span>
                  </label>
                ))}
                <div className="pt-2">
                  <Label className="text-sm font-medium mb-1.5 block">
                    Other (please list)
                  </Label>
                  <Input
                    value={form.conditionOther}
                    onChange={(e) => update("conditionOther", e.target.value)}
                    placeholder="Optional"
                  />
                </div>
              </div>
            </Field>

            <Field label="Have you received stretch therapy or bodywork before?" required>
              <Textarea
                value={form.previousBodywork}
                onChange={(e) => update("previousBodywork", e.target.value)}
                rows={2}
              />
            </Field>
            <Field label="Do you suffer from chronic pain?" required>
              <Textarea
                value={form.chronicPain}
                onChange={(e) => update("chronicPain", e.target.value)}
                rows={2}
              />
            </Field>
            <Field label="Are you currently taking any medications?" required>
              <Textarea
                value={form.medications}
                onChange={(e) => update("medications", e.target.value)}
                rows={2}
              />
            </Field>
            <Field label="Past or recent injuries / surgeries Yessenia should know about?" required>
              <Textarea
                value={form.pastInjuries}
                onChange={(e) => update("pastInjuries", e.target.value)}
                rows={2}
              />
            </Field>
            <Field label="Any pain or discomfort right now?" required>
              <Textarea
                value={form.currentDiscomfort}
                onChange={(e) => update("currentDiscomfort", e.target.value)}
                rows={2}
              />
            </Field>
            <Field label="Specific areas you'd like to target?" required>
              <Textarea
                value={form.targetAreas}
                onChange={(e) => update("targetAreas", e.target.value)}
                rows={2}
              />
            </Field>
          </Section>

          {/* ── Waiver ───────────────────────────────────────────────── */}
          <Section icon={Shield} title="Yessie's Bodywork Performance & Recovery — Liability Waiver">
            <div className="space-y-5 text-sm leading-relaxed text-foreground/90">
              <div>
                <h4 className="font-medium mb-2" style={serif}>Section 1: Consent for Services</h4>
                <p className="text-xs text-muted-foreground mb-3">I understand and agree to the following:</p>
                <ul className="list-disc pl-5 space-y-1.5 text-[13px]">
                  <li>The services provided (massage, stretching, myofascial release, cupping, instrument-assisted soft tissue mobilization, and other bodywork techniques) are for wellness, performance, and recovery only and are not a substitute for medical diagnosis, treatment, or care.</li>
                  <li>I will notify the therapist immediately of any discomfort or changes in my condition during the session.</li>
                  <li>I have been informed of possible contraindications and release the therapist from any responsibility if I fail to disclose relevant medical information.</li>
                  <li>I consent to the use of therapeutic oils, lotions, or tools as deemed appropriate.</li>
                </ul>
                <ConsentCheckbox
                  checked={form.consentServices}
                  onChange={(v) => update("consentServices", v)}
                  label="I have read and agree to Section 1 — Consent for Services."
                />
              </div>

              <div>
                <h4 className="font-medium mb-2" style={serif}>Section 2: Liability Waiver & Release</h4>
                <p className="text-[13px]">
                  In consideration of receiving services from Yessie's Bodywork Performance & Recovery, I hereby agree:
                  I voluntarily participate in massage, stretching, and bodywork sessions. I assume all risks, known and unknown,
                  and release Yessie's Bodywork Performance & Recovery, its owner(s), therapists, employees, and independent
                  contractors from any and all liability for injury, illness, loss, or damage of any kind (including but not
                  limited to muscle strains, joint injuries, nerve irritation, skin reactions, or exacerbation of pre-existing
                  conditions) that may result from the services provided.
                </p>
                <p className="text-[13px] mt-2">
                  This release applies to any claims, demands, or causes of action arising from negligence or otherwise, to the
                  fullest extent permitted by Texas law. I certify that all information provided above is true and complete.
                  I understand that false or incomplete information may increase my risk of injury.
                </p>
                <ConsentCheckbox
                  checked={form.consentLiability}
                  onChange={(v) => update("consentLiability", v)}
                  label="I have read and agree to Section 2 — Liability Waiver & Release."
                />
              </div>

              <div>
                <h4 className="font-medium mb-2" style={serif}>Section 3: Payment & Cancellation Policy</h4>
                <p className="text-[13px]">
                  I agree to pay in full at the time of service. I understand that 24-hour advance notice is required
                  for cancellations or I will be charged 50% of the session fee.
                </p>
                <ConsentCheckbox
                  checked={form.consentPayment}
                  onChange={(v) => update("consentPayment", v)}
                  label="I have read and agree to Section 3 — Payment & Cancellation Policy."
                />
              </div>
            </div>

            <div className="mt-6 pt-6 border-t">
              <Label className="text-sm font-medium mb-2 block">
                Client signature <span className="text-destructive">*</span>
              </Label>
              <p className="text-xs text-muted-foreground mb-3">
                Type your full legal name below. Your signature is timestamped and legally binding in the State of Texas.
              </p>
              <Input
                value={form.signatureName}
                onChange={(e) => update("signatureName", e.target.value)}
                placeholder="Type your full name"
                className="text-lg h-12"
                style={serif}
              />
              <p className="text-[11px] text-muted-foreground mt-2">
                By signing, I confirm that I am the person identified above and that I consent to all three sections.
              </p>
            </div>
          </Section>

          {/* Submit */}
          <div className="pt-4">
            <Button
              size="lg"
              onClick={handleSubmit}
              disabled={submitMutation.isPending}
              className="w-full h-12 gap-2 shadow-lg shadow-primary/20"
            >
              {submitMutation.isPending ? (
                <>
                  <span className="h-4 w-4 border-2 border-primary-foreground/40 border-t-primary-foreground rounded-full animate-spin" />
                  Submitting…
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  Submit intake & waiver
                </>
              )}
            </Button>
            {submitMutation.isError && (
              <p className="text-destructive text-sm text-center mt-3">
                Something went wrong. Please try again.
              </p>
            )}
          </div>
        </div>
      </div>
    </IntakeShell>
  );
}

// ─── UI Atoms ──────────────────────────────────────────────────────────────
function Section({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof Heart;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border bg-card p-5 sm:p-7">
      <div className="flex items-center gap-2.5 mb-5 pb-4 border-b">
        <div className="h-9 w-9 rounded-lg bg-gradient-to-br from-primary/10 to-accent/15 flex items-center justify-center ring-1 ring-primary/10">
          <Icon className="h-4 w-4 text-primary" />
        </div>
        <h2 className="text-lg font-medium" style={serif}>
          {title}
        </h2>
      </div>
      <div className="space-y-5">{children}</div>
    </section>
  );
}

function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div>
      <Label className="text-sm font-medium mb-1.5 block">
        {label}
        {required && <span className="text-destructive ml-1">*</span>}
      </Label>
      {children}
    </div>
  );
}

function ConsentCheckbox({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <label className="mt-3 flex items-start gap-2.5 cursor-pointer group p-2.5 -mx-2.5 rounded-lg hover:bg-primary/5 transition-colors">
      <Checkbox checked={checked} onCheckedChange={(v) => onChange(!!v)} className="mt-0.5" />
      <span className="text-sm group-hover:text-primary transition-colors">{label}</span>
    </label>
  );
}

function IntakeShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      {/* Top accent bar */}
      <div className="h-1 bg-gradient-to-r from-primary via-accent to-primary" />

      <header className="border-b bg-card/60 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
          <a href="/" className="flex items-center gap-2.5 group">
            <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-primary/15 to-accent/20 ring-1 ring-primary/10 flex items-center justify-center">
              <Leaf className="h-4 w-4 text-primary" />
            </div>
            <span className="font-semibold text-sm" style={serif}>
              Yessenia's Bodywork
            </span>
          </a>
          <span className="text-xs text-muted-foreground flex items-center gap-1.5">
            <Shield className="h-3 w-3" />
            Confidential
          </span>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-14">{children}</main>

      <footer className="border-t py-6 mt-12">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 flex items-center justify-between text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <Sparkles className="h-3 w-3" />
            Your information is private & encrypted
          </span>
          <a href="/privacy" className="hover:text-foreground transition-colors">
            Privacy
          </a>
        </div>
      </footer>
    </div>
  );
}
