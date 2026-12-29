import { trpc } from "@/lib/trpc";
import { ArrowUpRight } from "lucide-react";
import { PublicFooter, PublicNav } from "@/components/PublicShell";

function PublishedReviews() {
  const { data } = trpc.reviews.published.useQuery();
  const quotes = data?.reviews.filter((review) => review.comment?.trim()).slice(0, 3);
  if (!quotes?.length) return null;
  return (
    <section className="yb-reviews" aria-label="Studio reviews">
      <h2 className="yb-kicker">From clients</h2>
      {quotes.map((review) => (
        <figure key={review.id}>
          <blockquote>“{review.comment}”</blockquote>
          <figcaption>{review.rating} / 5</figcaption>
        </figure>
      ))}
    </section>
  );
}

export default function MeetYessie() {
  return (
    <div className="yb-site">
      <PublicNav />
      <main>
        <section className="yb-profile">
          <div>
            <p className="yb-kicker">
              <i />
              Licensed massage therapist
            </p>
            <h1 className="yb-title">
              Hi, I’m
              <br />
              Yessie.
            </h1>
            <p>
              I work with runners, lifters, fighters and weekend athletes in Houston. I spend my own
              training time boxing and lifting heavy.
            </p>
            <p>
              When you tell me your neck is tight after bag work or your hips catch at the bottom of
              a squat, I know the movement you mean.
            </p>
            <a href="/book" className="yb-pill">
              Book a session <ArrowUpRight />
            </a>
          </div>
          <img
            src="/motion/touch.webp"
            alt="Hands-on pressure at the shoulder"
            width={1672}
            height={941}
          />
        </section>
        <section className="yb-approach">
          <h2 className="yb-title">
            On the
            <br />
            table
          </h2>
          <div>
            <h3>What’s changed?</h3>
            <p>
              We’ll start with how you feel today, what you’ve been training and what’s coming up
              next.
            </p>
            <h3>You set the pressure.</h3>
            <p>
              I combine sports massage, deep tissue work and assisted stretching. Tell me when you
              want me to ease up or spend more time in one spot.
            </p>
            <h3>Between sessions</h3>
            <p>I’ll show you stretches you can work into your routine before you leave.</p>
            <h3>The studio</h3>
            <p>
              One private room in Houston, by appointment. You’ll get the address with your booking
              confirmation.
            </p>
            <a href="/contact">
              Ask me a question <ArrowUpRight />
            </a>
          </div>
        </section>
        <PublishedReviews />
      </main>
      <PublicFooter />
    </div>
  );
}
