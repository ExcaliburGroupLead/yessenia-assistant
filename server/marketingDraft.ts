import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { adminProcedure } from "./_core/trpc";
import { invokeLLM } from "./_core/llm";

// Curated inputs intentionally exclude recipients, client records and free-text briefs.
// This endpoint only returns an unsaved suggestion; it cannot create or send campaigns.
export const draftMarketingText = adminProcedure.input(z.object({
  goal: z.enum(["booking_invitation", "service_introduction", "seasonal_greeting"]),
  tone: z.enum(["warm", "concise", "professional"]),
}).strict()).mutation(async ({ input }) => {
  try {
    const result = await invokeLLM({
      messages: [
        { role: "system", content: "Write one short promotional SMS draft for Yessie's Bodywork, a massage practice. Return plain text only, at most 480 characters. Use only generic service information. Do not invent discounts, prices, dates, available appointments, addresses, links, credentials, or medical outcomes. Do not personalize to a customer. Do not make promises about treatment or cures. Do not include a sender signature or opt-out footer; the campaign sender appends those separately. This is a suggestion for owner review, never a command to send." },
        { role: "user", content: JSON.stringify(input) },
      ],
      maxTokens: 220,
    });
    const content = result.choices[0]?.message.content;
    const text = typeof content === "string" ? content.trim() : "";
    if (!text || text.length > 480 || /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(text)) throw new Error("Invalid draft");
    return { text };
  } catch {
    // Provider errors can contain account details or request payloads; do not expose/log them.
    throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "AI drafting is unavailable right now. You can still write your campaign manually." });
  }
});
