import { dashboardOnly, setupOnly } from "@/dashboardMode";
import { useState } from "react";
import { NavLink, PublicFooter, PublicNav } from "@/components/PublicShell";

/** Free learning guides and workshop interest; no enrollment or CE recognition. */
export default function EducationPage() {
  const [answer, setAnswer] = useState("");
  const [checked, setChecked] = useState(false);
  const [response, setResponse] = useState<"ask" | "assume" | null>(null);
  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <PublicNav right={<><NavLink href={dashboardOnly ? "/services" : "/blog"}>{dashboardOnly ? "Services" : "Journal"}</NavLink><NavLink href="/contact">Contact</NavLink></>} />
      <main className="flex-1 max-w-4xl mx-auto w-full px-5 sm:px-8 py-14 sm:py-20">
        <p className="eyebrow mb-4">{setupOnly ? "Journal" : "Education"} · Free learning resources</p>
        <h1 className="text-4xl sm:text-5xl font-medium text-white leading-tight">Learn with Yessie.</h1>
        <p className="mt-5 max-w-2xl text-base text-white/70 leading-relaxed">
          We're exploring workshops for massage therapists interested in stretching,
          mobility, and bodywork. Tell us what you'd like to learn as we shape the program.
        </p>
        <section aria-labelledby="free-learning" className="mt-10">
          <h2 id="free-learning" className="text-2xl font-medium text-white">Start learning today</h2>
          <p className="mt-3 text-white/70 leading-relaxed">Both mini-courses are free and self-paced. Use a notebook for the exercises. Your answers stay on this page.</p>
          <h3 className="text-xl font-medium text-white mt-8">Course 1 · Evaluating bodywork research</h3>
          <p className="mt-2 text-white/70">Use these three short guides to turn an interest into a focused question and evaluate a study.</p>
          <div className="mt-6 space-y-4">
            <details className="rounded-2xl border border-border bg-card p-5">
              <summary className="cursor-pointer min-h-11 text-lg font-medium text-white focus-visible:outline focus-visible:outline-2">1. Turn a topic into a research question</summary>
              <div className="mt-4 text-white/75 leading-relaxed space-y-3">
                <p><strong className="text-white">Goal:</strong> make a broad interest specific enough to investigate.</p>
                <p>Start with a topic such as stretching education. Write who the learning is for, what you want to understand, and how you would recognize a useful answer. Separate a question about teaching from a claim about a treatment result.</p>
                <p><strong className="text-white">Try it:</strong> rewrite “Does stretching work?” as a focused question. For example: “What does this study measure, and how closely do its participants and methods match the question I am asking?”</p>
                <p><strong className="text-white">Check your work:</strong> can someone else tell what evidence would answer your question? List one thing the question does not address.</p>
              </div>
            </details>
            <details className="rounded-2xl border border-border bg-card p-5">
              <summary className="cursor-pointer min-h-11 text-lg font-medium text-white focus-visible:outline focus-visible:outline-2">2. Read beyond the headline</summary>
              <div className="mt-4 text-white/75 leading-relaxed space-y-3">
                <p><strong className="text-white">Goal:</strong> distinguish a source's findings from the claims made about it.</p>
                <p>Choose a source from the reading list below. Note the author or organization, publication date, original references, and any commercial purpose. For a study, record who participated, what was compared, what was measured, and how long participants were followed.</p>
                <p><strong className="text-white">Try it:</strong> write two sentences: “The source reports…” and “It does not establish…”. Keep uncertainty and limitations in both your notes and any summary you share.</p>
                <p><strong className="text-white">Check your work:</strong> could a reader follow your link and distinguish your interpretation from the source itself?</p>
                <fieldset className="rounded-xl border border-primary p-4">
                  <legend className="px-2 font-medium text-white">Practice: interpret an abstract</legend>
                  <p className="text-sm">Fictional teaching study: Twenty volunteers attended a workshop. Their average score on a knowledge quiz was higher immediately afterward. There was no comparison group and no later assessment.</p>
                  <p className="mt-3 font-medium">Which summary stays within what was measured?</p>
                  {[
                    ["durable", "The workshop produced lasting practical skills."],
                    ["measured", "This group scored higher immediately afterward; lasting skills were not assessed."],
                    ["credit", "Participants earned recognized continuing education credit."],
                  ].map(([value, label]) => <label key={value} className="flex items-start gap-3 min-h-11 py-3 cursor-pointer">
                    <input type="radio" name="abstract-answer" value={value} checked={answer === value}
                      onChange={() => { setAnswer(value); setChecked(false); }} className="mt-1" />
                    <span>{label}</span>
                  </label>)}
                  <button type="button" disabled={!answer} onClick={() => setChecked(true)} className="btn-pill-light px-5 min-h-11 disabled:opacity-40">Check my answer</button>
                  {checked && <p role="status" className="mt-4 text-white">
                    {answer === "measured"
                      ? "Correct. The quiz measured immediate knowledge in this group. Without a comparison group or later assessment, it does not establish causation, lasting practical skill, or CE eligibility. Continue to guide 3 to turn these limits into questions for an instructor."
                      : "Try again. Look at what was measured and when. Practical skills, long-term retention, and CE recognition were not assessed in this example."}
                  </p>}
                </fieldset>
              </div>
            </details>
            <details className="rounded-2xl border border-border bg-card p-5">
              <summary className="cursor-pointer min-h-11 text-lg font-medium text-white focus-visible:outline focus-visible:outline-2">3. Plan a clear learning conversation</summary>
              <div className="mt-4 text-white/75 leading-relaxed space-y-3">
                <p><strong className="text-white">Goal:</strong> explain what you want to learn without promising an outcome.</p>
                <p>Prepare three questions for an instructor: Who is the material intended for? What prior training does it assume? How will learners practice and receive feedback? Ask which topics require supervised, hands-on instruction.</p>
                <p><strong className="text-white">Try it:</strong> draft a short workshop interest note using only a fictional example. Include your learning goal, preferred format, and one question you want answered. Do not include client names, records, or health details.</p>
                <p><strong className="text-white">Check your work:</strong> does the note describe a learning goal rather than imply a qualification, a treatment promise, or permission to perform a technique?</p>
              </div>
            </details>
          </div>
        </section>
        <section aria-labelledby="workshop-course" className="mt-10">
          <h3 id="workshop-course" className="text-xl font-medium text-white">Course 2 · Leading a stretching workshop introduction</h3>
          <p className="mt-2 text-white/70 leading-relaxed">
            Practice leading a two-minute, hands-off introduction for a group of massage therapists.
            Use a fictional workshop and practice the words with a colleague.
          </p>
          <ol className="list-decimal pl-6 space-y-3 mt-5 text-white/80 leading-relaxed">
            <li>Open with one observable goal. For example, “By the end, you’ll be able to describe the difference between watching a demonstration and volunteering for one.”</li>
            <li>Offer choices before inviting participation. “You can observe, ask questions or volunteer. You can change your mind at any time.” Leave time to answer.</li>
            <li>Ask your partner to explain the choices in their own words. Repeat the opening with a clearer invitation if they thought volunteering was required.</li>
          </ol>
          <div className="rounded-2xl border border-border bg-card p-5 mt-5">
            <p className="font-medium text-white">A participant says, “Maybe later.” What would you say next?</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <button type="button" className="rounded-xl border border-primary p-3 hover:bg-white/10" onClick={() => setResponse("assume")}>“I’ll put you down for the next round.”</button>
              <button type="button" className="rounded-xl border border-primary p-3 hover:bg-white/10" onClick={() => setResponse("ask")}>“You’re welcome to watch. Let me know if you want to volunteer.”</button>
            </div>
            {response && <p role="status" className="mt-4 text-white/85">
              {response === "ask" ? "That keeps the decision with the participant. Practice closing your introduction by inviting questions." :
                "Try again. The participant hasn’t agreed. Offer an option that lets them decide later."}
            </p>}
          </div>
        </section>
        <section aria-labelledby="research-library" className="mt-10">
          <h2 id="research-library" className="text-2xl font-medium text-white">Free research reading</h2>
          <p className="mt-3 text-white/70">Independent resources from the National Center for Complementary and Integrative Health (NCCIH), part of the NIH. These external readings are not Yessie's courses or an endorsement of this practice.</p>
          <ul className="mt-4 space-y-4 text-white/75">
            <li><a href="https://www.nccih.nih.gov/health/massage-therapy-what-you-need-to-know" className="inline-flex min-h-11 items-center text-white underline underline-offset-4">Massage Therapy: What You Need To Know — NCCIH</a><p className="text-sm">A starting point for reviewing the research, its limitations, and references. Read the full source rather than treating an individual finding as a personal recommendation.</p></li>
            <li><a href="https://www.nccih.nih.gov/health/know-science/finding-and-evaluating-online-resources" className="inline-flex min-h-11 items-center text-white underline underline-offset-4">Finding and Evaluating Online Resources — NCCIH</a><p className="text-sm">A guide to assessing online information, including the difference between information and advertising. Use it alongside the headline-reading exercise above.</p></li>
          </ul>
        </section>
        <section aria-labelledby="education-status" className="mt-10 rounded-2xl border border-border bg-card p-6 sm:p-8">
          <h2 id="education-status" className="text-xl font-medium text-white">What to expect for now</h2>
          <p className="mt-3 text-white/70 leading-relaxed">
            Instructor-led workshops are not open for enrollment. Dates, format, pricing, and any
            continuing education credit eligibility have not been announced.
            No CE credit or certificate is offered through this page.
          </p>
          <a href="/contact" className="btn-pill-light inline-flex items-center justify-center min-h-11 px-6 py-3 mt-6 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4">
            Share your education interests
          </a>
          <p className="mt-4 text-sm text-white/60 leading-relaxed">
            This opens our contact form. Use “Education interest” as the subject and
            share the topics and learning format you prefer. An inquiry does not
            reserve a place, enroll you in a course, or subscribe you to marketing.
            Please leave out private client or health information.
          </p>
        </section>
        <div className="mt-10">
          <h2 className="text-xl font-medium text-white">Explore the Journal</h2>
          <p className="mt-3 text-white/70">Read notes on recovery, mobility, and bodywork while the education program takes shape.</p>
          <a href={dashboardOnly ? "/services" : "/blog"} className="inline-flex items-center min-h-11 mt-3 text-white underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4">{dashboardOnly ? "Explore services" : "Read the Journal"}</a>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
