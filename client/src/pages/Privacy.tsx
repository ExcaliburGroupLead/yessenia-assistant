import { dashboardOnly } from "@/dashboardMode";
import { useEffect } from "react";
import { PublicNav, NavLink, PublicFooter , AuthNavButton } from "@/components/PublicShell";

const serif = { fontFamily: "var(--font-display, Georgia), serif" } as const;

export default function Privacy() {
  useEffect(() => {
    if (window.location.hash === "#account-requests") {
      document.getElementById("account-requests")?.scrollIntoView();
    }
  }, []);
  const lastUpdated = "April 19, 2026";

  return (
    <div className="min-h-screen bg-background flex flex-col text-foreground">

      <PublicNav
        right={
          <>
            <NavLink href="/services">Services</NavLink>
            <NavLink href="/contact">Contact</NavLink>
            <AuthNavButton />
            <a href="/book" className="btn-pill-light text-[13px] px-5 py-2">Book now</a>
          </>
        }
      />

      <main className="flex-1 w-full max-w-[62ch] mx-auto px-4 sm:px-6 py-12 sm:py-16">
        <p className="text-xs uppercase tracking-[0.22em] text-primary font-medium mb-3">Legal</p>
        <h1 className="text-4xl sm:text-5xl font-medium tracking-tight mb-4" style={serif}>
          Privacy Policy
        </h1>
        <p className="text-sm text-muted-foreground mb-10">Last updated: {lastUpdated}</p>

        <div className="prose prose-sm sm:prose-base max-w-none space-y-6 text-foreground/90 leading-relaxed">
          <section>
            <h2 className="text-xl font-medium mt-8 mb-3" style={serif}>1. Who we are</h2>
            <p>
              Yessenia's Bodywork ("we," "us," "our") is a licensed massage therapy and
              recovery practice operating in Houston, Texas. This Privacy Policy explains
              how we collect, use, and protect your personal information when you use our
              services, book appointments online, or communicate with us by phone, SMS, or
              email. If you have any questions, contact us at the email and phone number
              listed at the bottom of this page.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-medium mt-8 mb-3" style={serif}>2. Information we collect</h2>
            <p>We collect the following categories of personal information:</p>
            <ul className="list-disc pl-6 space-y-1.5 mt-2">
              <li><strong>Contact information</strong> — name, phone number, email address.</li>
              <li><strong>Appointment information</strong> — services booked, appointment times, notes you provide during intake (including optional health history, allergies, and focus areas).</li>
              <li><strong>Communications</strong> — the content of SMS and email messages you send to us, and our replies.</li>
              <li><strong>Payment information</strong> — processed by our payment provider; we do not store full card numbers on our servers.</li>
              <li><strong>Technical information</strong> — basic device, browser, and usage data when you visit our website (for security and performance).</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-medium mt-8 mb-3" style={serif}>3. How we use your information</h2>
            <p>We use your information to:</p>
            <ul className="list-disc pl-6 space-y-1.5 mt-2">
              <li>Schedule, confirm, reschedule, and remind you of appointments.</li>
              <li>Respond to your questions by SMS or email. An AI tool helps write replies, and some replies are sent automatically. Messages that need a person, such as a complaint, an injury or a refund, are flagged to Yessenia, who follows up personally. You can ask for your messages to be handled only by Yessenia.</li>
              <li>Send post-appointment review requests and receipts.</li>
              <li>Maintain accurate client records as required for licensed massage therapy practice in the State of Texas.</li>
              <li>Improve our services and keep the website secure.</li>
            </ul>
          </section>

          <section id="sms">
            <h2 className="text-xl font-medium mt-8 mb-3" style={serif}>4. SMS & text messaging</h2>
            <p>
              <strong>Opt-in.</strong> By providing your phone number during online booking
              or by texting our business number directly, you consent to receive SMS text
              messages from Yessenia's Bodywork. These messages include appointment
              confirmations, reminders, reschedule and cancellation updates, replies to
              your questions, and post-appointment review requests.
            </p>
            <p>
              <strong>Message frequency.</strong> Message frequency varies based on your
              appointment activity and inquiries. Message and data rates may apply from
              your carrier.
            </p>
            <p>
              <strong>Opt-out.</strong> You may opt out at any time by replying{" "}
              <code className="px-1.5 py-0.5 rounded bg-muted text-sm font-mono">STOP</code>{" "}
              to any text message from us. You will receive one confirmation message and
              will not be texted again unless you reply{" "}
              <code className="px-1.5 py-0.5 rounded bg-muted text-sm font-mono">START</code>{" "}
              to resubscribe. For help, reply{" "}
              <code className="px-1.5 py-0.5 rounded bg-muted text-sm font-mono">HELP</code>{" "}
              or contact us directly using the information below.
            </p>
            <p>
              <strong>No sharing for marketing.</strong> We do not share your mobile
              opt-in, phone number, or SMS message content with any third party for
              marketing purposes. Phone numbers and SMS consent are not sold, rented, or
              shared with affiliates or external marketers under any circumstances.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-medium mt-8 mb-3" style={serif}>5. Email</h2>
            <p>
              {dashboardOnly ? "When enabled, we send" : "We send"} transactional emails (confirmations, reminders, receipts, review
              requests) to the email address you provide. You can unsubscribe from
              non-essential emails by replying with "unsubscribe" or contacting us
              directly. Appointment-related emails are operational and necessary to
              fulfill your booking.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-medium mt-8 mb-3" style={serif}>6. Service providers we use</h2>
            <p>
              We use the following trusted service providers to operate our business.
              They process your information only on our behalf and under strict
              confidentiality obligations:
            </p>
            <ul className="list-disc pl-6 space-y-1.5 mt-2">
              <li><strong>Twilio</strong> — SMS delivery and inbound message handling.</li>
              <li><strong>Google (Gmail, Calendar)</strong> — email delivery, calendar sync, and owner sign-in.</li>
              <li><strong>Railway & cloud hosting</strong> — application and database hosting.</li>
              <li><strong>Anthropic</strong> — AI assistance that helps write replies to your messages. It receives your message, recent conversation and the notes we keep about your appointments and health.</li>
              <li><strong>Stripe</strong> — payment processing.</li>
              <li><strong>Resend</strong> — email delivery.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-medium mt-8 mb-3" style={serif}>7. How we protect your information</h2>
            <p>
              We use HTTPS for every connection to our website, limit client records
              to the business owner's account, and rely on our hosting provider's
              security controls. No method of transmission over the internet is
              100% secure, but we take reasonable steps to safeguard your information.
            </p>
          </section>

          <section id="account-requests" className="scroll-mt-32">
            <h2 className="text-xl font-medium mt-8 mb-3" style={serif}>8. Your rights</h2>
            <p>
              You may request a copy of the personal information we have about you,
              request corrections, or request deletion (except where we are legally
              required to retain records, such as treatment notes required by state
              licensing). To make a request, email us using the address at the bottom
              of this page.
            </p>
            <a className="btn-pill-light mt-3 px-4 py-2" href="mailto:yessiesbodywork@gmail.com?subject=Account%20deletion%20request">
              Draft an account deletion request
            </a>
            <p className="mt-2 text-sm text-muted-foreground">
              This opens your email app. The practice reviews requests. Opening a draft
              does not delete records or cancel appointments. Please leave health and
              payment details out of your email.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-medium mt-8 mb-3" style={serif}>9. Children</h2>
            <p>
              Our services are not directed to children under 13. If you are a parent
              or guardian booking on behalf of a minor, please contact us directly so
              we can confirm consent and intake paperwork.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-medium mt-8 mb-3" style={serif}>10. Changes to this policy</h2>
            <p>
              We may update this Privacy Policy from time to time. The "Last updated"
              date at the top will change when we do. Material changes will be
              highlighted on our website or communicated by email where appropriate.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-medium mt-8 mb-3" style={serif}>11. Contact us</h2>
            <p>
              <strong>Yessenia's Bodywork</strong>
              <br />
              Phone / SMS: (832) 479-1171
              <br />
              Email: yessiesbodywork@gmail.com
              <br />
              Houston, Texas
            </p>
          </section>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
