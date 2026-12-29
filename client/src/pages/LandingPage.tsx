import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, Plus } from "lucide-react";
import { PublicFooter, PublicNav, TextBooking } from "@/components/PublicShell";
import { ServiceMenu } from "./Services";
import "./movement.css";

const chapters = [
  {
    art: "assist",
    description:
      "A therapist supports a client’s raised leg at the heel and knee for a hamstring stretch.",
    lines: ["Move", "freely."],
    focus: "Hamstring stretch",
    body: "Sports massage and assisted stretching for the way you train.",
    point: [63, 56],
    crop: 96,
  },
  {
    art: "touch",
    description: "Hands applying focused pressure during a massage.",
    lines: ["Deep", "release."],
    focus: "Deep tissue massage",
    body: "Show Yessie where you feel the tension. You set the pace and pressure.",
    point: [61, 64],
    crop: 63,
  },
  {
    art: "reach",
    description:
      "A therapist guides an overhead side stretch with one hand at the wrist and one on the back.",
    lines: ["More", "range."],
    focus: "Assisted stretching",
    body: "Work through a stretch with Yessie before an event or after a hard session.",
    point: [59, 54],
    crop: 89,
  },
];

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const ramp = (v: number) => v * v * (3 - 2 * v);

function MovementStory() {
  const track = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);
  const [reduced, setReduced] = useState(false);
  const [intro, setIntro] = useState(true);
  const last = chapters.length - 1;

  useEffect(() => {
    const rail = track.current!;
    const frame = stage.current!;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const scenes = Array.from(frame.querySelectorAll<HTMLElement>(".mv-scene"));
    let pending = 0;
    function draw() {
      pending = 0;
      if (media.matches) return;
      const travel = rail.offsetHeight - frame.offsetHeight;
      if (!travel) return;
      const position = clamp(-rail.getBoundingClientRect().top / travel) * last;
      if (position > 0.15) setIntro(false);
      setCurrent(Math.round(position));
      // One continuous scroll value drives the focus iris, the optical push
      // and the type. The plate below stays opaque while the next opens.
      scenes.forEach((scene, i) => {
        const phase = position - i;
        const reveal = ramp(clamp((phase + 0.81) / 0.62));
        const fade = ramp(clamp((0.49 - Math.abs(phase)) / 0.23));
        const zoom = 1 + 0.14 * ramp(clamp(Math.abs(phase) / 0.78));
        scene.style.setProperty("--iris", reveal * 128 + "vmax");
        scene.style.setProperty("--zoom", String(zoom));
        scene.style.setProperty("--fade", String(fade));
        scene.style.setProperty("--rise", -phase * 5 + "svh");
        scene.style.visibility = Math.abs(phase) < 0.85 ? "visible" : "hidden";
      });
      frame.style.setProperty("--played", String((position + 1) / chapters.length));
    }
    const schedule = () => {
      if (!pending) pending = requestAnimationFrame(draw);
    };
    const sync = () => {
      setReduced(media.matches);
      if (media.matches) {
        scenes.forEach((el) => el.style.removeProperty("visibility"));
        frame.style.removeProperty("--played");
      } else schedule();
    };
    sync();
    media.addEventListener("change", sync);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      media.removeEventListener("change", sync);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(pending);
    };
  }, [last]);

  function show(index: number) {
    const rail = track.current!;
    const frame = stage.current!;
    const target = (index + chapters.length) % chapters.length;
    if (reduced) {
      setIntro(false);
      setCurrent(target);
      return;
    }
    const start = rail.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({
      top: start + ((rail.offsetHeight - frame.offsetHeight) * target) / last,
      behavior: "smooth",
    });
  }

  return (
    <section
      className="mv-track"
      ref={track}
      aria-label="Bodywork in motion"
      aria-roledescription="carousel"
    >
      <div className="mv-frame" ref={stage} data-intro={intro ? "" : undefined}>
        {chapters.map((item, i) => {
          const Title = i === 0 ? "h1" : "h2";
          const serviceUrl = "/services?focus=" + (item.art === "assist" ? "reach" : item.art);
          return (
            <div
              key={item.art}
              aria-hidden={current !== i}
              inert={current !== i}
              className={`mv-scene mv-${item.art}`}
              style={
                {
                  "--fx": item.point[0] + "%",
                  "--fy": item.point[1] + "%",
                  "--crop": item.crop + "%",
                } as CSSProperties
              }
            >
              <div className="mv-plate">
                <div className="mv-image">
                  <img
                    src={`/motion/${item.art}.webp`}
                    alt={item.description}
                    width={1672}
                    height={941}
                    fetchPriority={i === 0 ? "high" : "auto"}
                  />
                  <a href={serviceUrl} className="mv-point" aria-label={`Explore ${item.focus}`}>
                    <span>
                      <Plus size={18} />
                    </span>
                    <svg aria-hidden="true" width="98" height="42" viewBox="0 0 98 42">
                      <path d="M0 0 41 41H98" fill="none" stroke="currentColor" />
                    </svg>
                    <b>{item.focus}</b>
                  </a>
                </div>
              </div>
              <div className="mv-copy">
                <p className="yb-kicker">
                  <i />
                  Houston, TX
                </p>
                <Title>
                  {item.lines.map((line) => (
                    <span key={line}>
                      <span>{line}</span>{" "}
                    </span>
                  ))}
                </Title>
                <p className="mv-description">{item.body}</p>
                <div className="mv-cta">
                  <a className="yb-pill" href={i === 0 ? "#sessions" : serviceUrl}>
                    {i === 0 ? "Explore services" : item.focus}
                    {i === 0 ? <ArrowDown /> : <ArrowUpRight />}
                  </a>
                  {i === 0 && <TextBooking compact />}
                </div>
              </div>
            </div>
          );
        })}
        <div className="mv-baseline">
          <div className="mv-control">
            <button type="button" aria-label="Previous treatment" onClick={() => show(current - 1)}>
              <ArrowLeft />
            </button>
            <button type="button" aria-label="Next treatment" onClick={() => show(current + 1)}>
              <ArrowRight />
            </button>
            <span aria-live="polite" aria-atomic="true" className="mv-index">
              0{current + 1}
              <span className="sr-only"> {chapters[current].focus} of </span>
              <span className="mv-meter" aria-hidden="true">
                <span style={{ "--step": (current + 1) / chapters.length } as CSSProperties} />
              </span>
              03
            </span>
          </div>
          <a href="#sessions" className="mv-scroll">
            Scroll to explore <ArrowDown size={17} />
          </a>
        </div>
      </div>
    </section>
  );
}

export default function LandingPage() {
  return (
    <div className="yb-site">
      <PublicNav overlay />
      <main>
        <MovementStory />
        <ServiceMenu />
        <section className="mv-yessie">
          <img
            loading="lazy"
            width={1448}
            height={1086}
            src="/landing/perform.jpg"
            alt="A hands-on session at the massage table"
          />
          <div>
            <p className="yb-kicker">Meet your therapist</p>
            <h2 className="yb-title">Hi, I’m Yessie.</h2>
            <p>
              I box and lift, too. Tell me what changed in your training and where you feel it.
              That’s where we’ll start.
            </p>
            <a href="/meet" className="yb-pill">
              Meet Yessie <ArrowUpRight />
            </a>
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
