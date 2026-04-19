import { ArrowLeft, Leaf } from "lucide-react";

const serif = { fontFamily: "'Cormorant Garamond', Georgia, serif" } as const;

export default function Terms() {
  const lastUpdated = "April 19, 2026";

  return (
    <div className="min-h-screen bg-background flex flex-col text-foreground">
      <div className="h-1 bg-gradient-to-r from-primary via-accent to-primary" />

      <header className="border-b bg-card/70 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
          <a href="/" className="flex items-center gap-2.5 group">
            <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-primary/15 to-accent/20 flex items-center justify-center ring-1 ring-primary/10">
              <Leaf className="h-4 w-4 text-primary" />
            </div>
            <span className="font-semibold text-sm" style={serif}>
              Yessenia's Bodywork
            </span>
          </a>
          <a
            href="/"
            className="text-xs text-muted-foreground hover:text-foreground transition-colors inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="h-3 w-3" />
            Back to site
          </a>
        </div>
      </header>

      <main className="flex-1 max-w-3xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
        <p className="text-xs uppercase tracking-[0.22em] text-primary font-medium mb-3">Legal</p>
        <h1 className="text-4xl sm:text-5xl font-medium tracking-tight mb-4" style={serif}>
          Terms of Service
        </h1>
        <p className="text-sm text-muted-foreground mb-10">Last updated: {lastUpdated}</p>

        <div className="prose prose-sm sm:prose-base max-w-none space-y-6 text-foreground/90 leading-relaxed">
          <section>
            <h2 className="text-xl font-medium mt-8 mb-3" style={serif}>1. Agreement</h2>
            <p>
              By booking an appointment, visiting our website, or communicating with
              Yessenia's Bodywork ("we," "us"), you agree to these Terms of Service.
              If you do not agree, please do not use our services.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-medium mt-8 mb-3" style={serif}>2. Services</h2>
            <p>
              We provide licensed massage therapy and recovery services in Houston,
              Texas. All treatments are performed by a licensed massage therapist
              (LMT) in accordance with Texas Department of Licensing and Regulation
              standards. Our services are for relaxation and therapeutic purposes
              only and are not a substitute for medical care.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-medium mt-8 mb-3" style={serif}>3. Booking & payment</h2>
            <p>
              Appointments may be booked online or by contacting us directly.
              Payment is due at the time of service unless otherwise arranged.
              We accept major credit cards; payment processing is handled by
              third-party providers governed by their own terms.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-medium mt-8 mb-3" style={serif}>4. Cancellation policy</h2>
            <p>
              We ask for at least <strong>24 hours' notice</strong> for
              cancellations or reschedules. Cancellations made less than 24 hours
              before the appointment, or no-shows, may be charged up to the full
              appointment fee at our discretion. We understand emergencies happen
              and will always work with you where possible.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-medium mt-8 mb-3" style={serif}>5. Intake & health information</h2>
            <p>
              Before your first session, we may ask you to complete a confidential
              intake form. Accurate health information helps us deliver safe,
              effective treatment. You are responsible for disclosing any medical
              conditions, medications, injuries, or allergies that could be
              affected by massage therapy.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-medium mt-8 mb-3" style={serif}>6. Communications & messaging</h2>
            <p>
              When you provide your phone number or email, you consent to receive
              appointment-related messages from us, including confirmations,
              reminders, rescheduling notices, and review requests. Full details
              about our SMS program — including how to opt out — are in our{" "}
              <a href="/privacy#sms" className="text-primary underline underline-offset-2">Privacy Policy</a>.
            </p>
            <p>
              Reply <code className="px-1.5 py-0.5 rounded bg-muted text-sm font-mono">STOP</code> to
              any text to unsubscribe. Reply{" "}
              <code className="px-1.5 py-0.5 rounded bg-muted text-sm font-mono">HELP</code> for help.
              Message and data rates may apply.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-medium mt-8 mb-3" style={serif}>7. Gift cards & promotions</h2>
            <p>
              Gift cards, where offered, are non-refundable and expire according
              to the terms printed on the card or in the purchase confirmation.
              Promotions cannot be combined unless explicitly stated.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-medium mt-8 mb-3" style={serif}>8. Conduct</h2>
            <p>
              We maintain a safe, respectful environment. Any inappropriate
              behavior — including requests for services outside the scope of
              licensed massage therapy, or any form of harassment — will result
              in immediate termination of the session, full payment being due,
              and permanent refusal of future service.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-medium mt-8 mb-3" style={serif}>9. Limitation of liability</h2>
            <p>
              To the fullest extent permitted by law, Yessenia's Bodywork is not
              liable for indirect, incidental, or consequential damages arising
              from your use of our services or website. Our total liability for
              any claim shall not exceed the amount paid for the service
              giving rise to the claim.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-medium mt-8 mb-3" style={serif}>10. Changes to these Terms</h2>
            <p>
              We may update these Terms from time to time. The "Last updated"
              date at the top reflects the most recent revision. Continued use
              of our services after changes take effect constitutes your
              acceptance of the revised Terms.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-medium mt-8 mb-3" style={serif}>11. Governing law</h2>
            <p>
              These Terms are governed by the laws of the State of Texas,
              without regard to conflict-of-laws principles. Any dispute will
              be resolved in the state or federal courts located in Harris
              County, Texas.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-medium mt-8 mb-3" style={serif}>12. Contact us</h2>
            <p>
              <strong>Yessenia's Bodywork</strong>
              <br />
              Phone / SMS: (832) 479-1171
              <br />
              Email: hello@yesseniasbodywork.com
              <br />
              Houston, Texas
            </p>
          </section>
        </div>
      </main>

      <footer className="border-t py-8 mt-12">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <Leaf className="h-3.5 w-3.5 text-primary" />
            <span>© {new Date().getFullYear()} Yessenia's Bodywork</span>
          </div>
          <div className="flex items-center gap-4">
            <a href="/" className="hover:text-foreground transition-colors">Home</a>
            <a href="/privacy" className="hover:text-foreground transition-colors">Privacy</a>
            <a href="/book" className="hover:text-foreground transition-colors">Book</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
