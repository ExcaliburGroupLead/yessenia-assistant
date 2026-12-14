import { NavLink, PublicFooter, PublicNav } from "@/components/PublicShell";

/** Interest only: course delivery, enrollment and CE recognition are not offered. */
export default function EducationPage() {
  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <PublicNav right={<><NavLink href="/blog">Journal</NavLink><NavLink href="/contact">Contact</NavLink></>} />
      <main className="flex-1 max-w-4xl mx-auto w-full px-5 sm:px-8 py-14 sm:py-20">
        <p className="eyebrow mb-4">Education · In development</p>
        <h1 className="text-4xl sm:text-5xl font-medium text-white leading-tight">Learn with Yessie.</h1>
        <p className="mt-5 max-w-2xl text-base text-white/70 leading-relaxed">
          We're exploring workshops for massage therapists interested in stretching,
          mobility, and bodywork. Tell us what you'd like to learn as we shape the program.
        </p>
        <section aria-labelledby="education-status" className="mt-10 rounded-2xl border border-white/12 bg-white/[0.04] p-6 sm:p-8">
          <h2 id="education-status" className="text-xl font-medium text-white">What to expect for now</h2>
          <p className="mt-3 text-white/70 leading-relaxed">
            Courses are not open for enrollment. Dates, format, pricing, and any
            continuing education credit eligibility have not been announced.
            No CE credit or certificate is offered through this page.
          </p>
          <a href="/contact" className="rounded-full bg-white text-black hover:bg-white/90 inline-flex items-center justify-center min-h-11 px-6 py-3 mt-6 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4">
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
          <a href="/blog" className="inline-flex items-center min-h-11 mt-3 text-white underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4">Read the Journal</a>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
