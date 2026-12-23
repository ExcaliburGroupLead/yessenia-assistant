import DashboardLayout from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { trpc } from "@/lib/trpc";
import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { toast } from "sonner";

/**
 * Forms & Waivers editor per the design brief: each template is a panel with a
 * Required (active) toggle, signature stats, an editable field grid with type
 * dropdowns, Add Field / Add Form, and an awaiting-signature footer.
 */

type Field = {
  id: string;
  type: "text" | "textarea" | "checkbox" | "select" | "radio" | "date" | "signature" | "heading" | "paragraph";
  label: string;
  required: boolean;
  options?: string[];
  placeholder?: string;
};

type EditableTemplate = {
  id: number | null; // null = new, unsaved
  name: string;
  description: string;
  category: "medical" | "waiver" | "preferences" | "emergency";
  isActive: boolean;
  recurrence: "once" | "per_appointment";
  role: "general" | "full_intake" | "visit_checkin";
  fields: Field[];
  dirty: boolean;
};

const FIELD_TYPES: Array<{ value: Field["type"]; label: string }> = [
  { value: "text", label: "Text" },
  { value: "textarea", label: "Long text" },
  { value: "checkbox", label: "Checkbox" },
  { value: "date", label: "Date" },
  { value: "signature", label: "Signature" },
  { value: "heading", label: "Heading" },
  { value: "paragraph", label: "Paragraph" },
];

let fieldCounter = 0;
const newFieldId = () => `field_${++fieldCounter}_${Math.random().toString(36).slice(2, 7)}`;

export default function Forms() {
  const [, setLocation] = useLocation();
  const utils = trpc.useUtils();
  const { data: templates, isLoading } = trpc.intake.templates.useQuery();
  const { data: stats } = trpc.intake.formStats.useQuery();

  const [drafts, setDrafts] = useState<EditableTemplate[]>([]);
  useEffect(() => {
    if (templates) {
      setDrafts(
        templates.map((t: any) => ({
          id: t.id,
          name: t.name,
          description: t.description ?? "",
          category: t.category,
          isActive: t.isActive,
          recurrence: t.recurrence ?? "once",
          role: t.role ?? "general",
          fields: Array.isArray(t.fields) ? t.fields : [],
          dirty: false,
        }))
      );
    }
  }, [templates]);

  const createMutation = trpc.intake.createTemplate.useMutation({
    onError: (e) => toast.error(e.message || "Couldn't create the form"),
  });
  const updateMutation = trpc.intake.updateTemplate.useMutation({
    onError: (e) => toast.error(e.message || "Couldn't save the form"),
  });
  const deleteMutation = trpc.intake.deleteTemplate.useMutation({
    onSuccess: () => {
      utils.intake.templates.invalidate();
      toast.success("Form removed");
    },
    onError: (e) => toast.error(e.message || "Couldn't remove the form"),
  });

  const patchDraft = (idx: number, patch: Partial<EditableTemplate>) =>
    setDrafts((prev) => prev.map((d, i) => (i === idx ? { ...d, ...patch, dirty: true } : d)));

  const patchField = (tIdx: number, fIdx: number, patch: Partial<Field>) =>
    setDrafts((prev) =>
      prev.map((d, i) =>
        i === tIdx
          ? { ...d, dirty: true, fields: d.fields.map((f, j) => (j === fIdx ? { ...f, ...patch } : f)) }
          : d
      )
    );

  const saveAll = async () => {
    const dirty = drafts.filter((d) => d.dirty);
    if (dirty.length === 0) {
      toast.info("Nothing to save");
      return;
    }
    try {
      for (const d of dirty) {
        if (!d.name.trim()) {
          toast.error("Every form needs a name");
          return;
        }
        if (d.id == null) {
          await createMutation.mutateAsync({
            name: d.name.trim(),
            description: d.description.trim() || undefined,
            category: d.category,
            recurrence: d.recurrence,
            role: d.role,
            fields: d.fields,
          });
        } else {
          await updateMutation.mutateAsync({
            id: d.id,
            name: d.name.trim(),
            description: d.description.trim() || undefined,
            fields: d.fields,
            isActive: d.isActive,
            recurrence: d.recurrence,
            role: d.role,
          } as any);
        }
      }
    } catch {
      // Mutation onError already shows the server explanation. Keep edits for correction.
      return;
    }
    await utils.intake.templates.invalidate();
    await utils.intake.formStats.invalidate();
    toast.success("Forms saved");
  };

  return (
    <DashboardLayout>
      <div className="px-5 sm:px-8 py-8 max-w-5xl">
        <p className="eyebrow mb-3">Forms &amp; Waivers</p>
        <h1 className="text-3xl sm:text-[36px] font-medium text-white">Intake forms &amp; waivers</h1>
        <p className="text-[15px] text-muted-foreground mt-3 max-w-2xl leading-relaxed">
          Choose what clients complete once and what they complete for every appointment.
          Check visit-specific completion in Calendar before treatment; confirmation and payment remain separate.
        </p>

        {isLoading ? (
          <Skeleton className="h-72 rounded-2xl bg-white/[0.06] mt-8" />
        ) : (
          <div className="space-y-6 mt-8">
            {drafts.map((tpl, tIdx) => {
              const stat = stats?.find((s: any) => s.templateId === tpl.id);
              return (
                <div
                  key={tpl.id ?? `new-${tIdx}`}
                  className="rounded-2xl border border-border bg-card backdrop-blur-xl p-6"
                >
                  {/* Header row */}
                  <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
                    <Input aria-label={"Form name " + (tIdx + 1)}
                      className="text-[17px] font-medium bg-transparent border-transparent hover:border-border focus-visible:border-primary px-2 -ml-2 max-w-sm"
                      value={tpl.name}
                      placeholder="Form name"
                      onChange={(e) => patchDraft(tIdx, { name: e.target.value })}
                    />
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="flex items-center gap-2">
                        <Switch aria-label={"Active form " + tpl.name}
                          checked={tpl.isActive}
                          onCheckedChange={(v) => patchDraft(tIdx, { isActive: v })}
                        />
                        <span className="text-[13px] text-white/60">Required</span>
                      </div>
                      <button
                        onClick={() => {
                          if (tpl.id == null) {
                            setDrafts((prev) => prev.filter((_, i) => i !== tIdx));
                          } else if (
                            confirm(`Remove "${tpl.name}"? Past submissions keep their records.`)
                          ) {
                            deleteMutation.mutate({ id: tpl.id });
                          }
                        }}
                        className="text-muted-foreground hover:text-white transition-colors"
                        aria-label="Remove form"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Stats row */}
                  <div className="flex flex-wrap items-center gap-4 mb-6">
                    <label className="text-sm text-white/70">
                      Completion frequency
                      <select aria-label={`Completion frequency for ${tpl.name}`}
                        className="block mt-2 rounded-lg bg-secondary border border-primary px-3 py-2 text-white"
                        value={tpl.recurrence}
                        onChange={e => patchDraft(tIdx, { recurrence: e.target.value as EditableTemplate["recurrence"] })}>
                        <option value="once">Once per client</option>
                        <option value="per_appointment">Every appointment</option>
                      </select>
                    </label>
                    <label className="text-sm text-white/70">Form purpose
                      <select aria-label={`Form purpose for ${tpl.name}`}
                        className="block mt-2 rounded-lg bg-secondary border border-primary px-3 py-2 text-white"
                        value={tpl.role}
                        onChange={e => {
                          const role = e.target.value as EditableTemplate["role"];
                          const fields = role === "visit_checkin" && !tpl.fields.some(f => f.id === "newIssues")
                            ? [...tpl.fields, { id: "newIssues", type: "radio" as const, label: "Are you having any new issues or changes since your last visit?", required: true, options: ["no", "yes"] }]
                            : tpl.fields;
                          patchDraft(tIdx, { role, fields, ...(role === "visit_checkin" ? { recurrence: "per_appointment" as const } : role === "full_intake" ? { recurrence: "once" as const } : {}) });
                        }}>
                        <option value="general">General / waiver</option>
                        <option value="full_intake">Full intake</option>
                        <option value="visit_checkin">Short visit check-in</option>
                      </select>
                    </label>
                    {stat && tpl.recurrence === "once" && tpl.role === "general" && (
                      <p className="text-[13px] text-muted-foreground">
                        {stat.signed === stat.totalClients
                          ? `All ${stat.totalClients} clients complete`
                          : `${stat.signed} of ${stat.totalClients} signed · ${stat.totalClients - stat.signed} pending`}
                      </p>
                    )}
                  </div>

                  {tpl.recurrence === "per_appointment" && (
                    <p className="text-sm text-white/60 mb-5">Each appointment needs its own submission. Earlier unassigned submissions stay in client history and do not satisfy a new visit. Check each visit in Calendar.</p>
                  )}
                  {tpl.role === "visit_checkin" && <p className="text-sm text-white/60 mb-5">The required new-issues question controls whether this visit also needs a full intake. Yes requires a full-intake submission for this appointment. No does not replace the initial full intake. After submissions are saved, retire this form instead of deleting or changing its purpose; saved visit requirements remain.</p>}
                  {tpl.role === "full_intake" && <p className="text-sm text-white/60 mb-5">Required initially, and again for a visit whose check-in reports new issues. Earlier answers remain in client history.</p>}
                  {/* Fields grid */}
                  <p className="microlabel mb-3">Fields</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {tpl.fields.map((field, fIdx) => (
                      <div
                        key={field.id}
                        className="flex items-center gap-2 rounded-xl border border-border bg-secondary pl-4 pr-2 py-2"
                      >
                        <Input aria-label={tpl.name + " field " + (fIdx + 1) + " label"}
                          className="flex-1 bg-transparent border-transparent hover:border-border focus-visible:border-primary h-8 px-1 text-[14px]"
                          value={field.label}
                          onChange={(e) => patchField(tIdx, fIdx, { label: e.target.value })}
                        />
                        <Select
                          value={field.type}
                          onValueChange={(v) => patchField(tIdx, fIdx, { type: v as Field["type"] })}
                        >
                          <SelectTrigger aria-label={tpl.name + " field " + (fIdx + 1) + " type"} className="h-8 w-28 rounded-lg text-[12.5px] shrink-0">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {FIELD_TYPES.map((ft) => (
                              <SelectItem key={ft.value} value={ft.value}>
                                {ft.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <button
                          onClick={() =>
                            patchDraft(tIdx, { fields: tpl.fields.filter((_, j) => j !== fIdx) })
                          }
                          className="text-muted-foreground hover:text-white p-1 shrink-0"
                          aria-label={`Remove ${field.label}`}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                    <button
                      onClick={() =>
                        patchDraft(tIdx, {
                          fields: [
                            ...tpl.fields,
                            { id: newFieldId(), type: "text", label: "New field", required: false },
                          ],
                        })
                      }
                      className="rounded-xl border border-dashed border-primary text-white/60 hover:text-white hover:border-primary px-4 py-2.5 text-sm text-left transition-colors"
                    >
                      + Add Field
                    </button>
                  </div>

                  {/* Awaiting signatures */}
                  {stat && tpl.recurrence === "once" && tpl.role === "general" && stat.awaiting.length > 0 && (
                    <div className="border-t border-border mt-6 pt-4 flex items-center gap-3 flex-wrap">
                      <p className="text-[13px] text-[#d9b98a]">
                        Awaiting signature:{" "}
                        {stat.awaiting.map((a: { clientId: number; name: string }) => a.name).join(", ")}
                      </p>
                      <button
                        onClick={() => setLocation(`/clients/${stat.awaiting[0].clientId}`)}
                        className="text-[13px] text-white underline underline-offset-4 hover:text-white/75"
                      >
                        Send Reminder
                      </button>
                    </div>
                  )}
                </div>
              );
            })}

            {/* Add form + save */}
            <button
              onClick={() =>
                setDrafts((prev) => [
                  ...prev,
                  {
                    id: null,
                    name: "New Form",
                    description: "",
                    category: "waiver",
                    recurrence: "once",
                    role: "general",
                    isActive: true,
                    fields: [
                      { id: newFieldId(), type: "text", label: "Full Name", required: true },
                      { id: newFieldId(), type: "signature", label: "Signature", required: true },
                    ],
                    dirty: true,
                  },
                ])
              }
              className="rounded-full border border-dashed border-primary text-white/70 hover:text-white hover:border-primary px-5 py-2 text-sm transition-colors"
            >
              + Add Form
            </button>

            <div>
              <Button
                onClick={saveAll}
                disabled={createMutation.isPending || updateMutation.isPending}
              >
                {createMutation.isPending || updateMutation.isPending ? "Saving…" : "Save Changes"}
              </Button>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
