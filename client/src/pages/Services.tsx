import { useState } from "react";
import { ArrowUpRight, Plus } from "lucide-react";
import { PublicFooter, PublicNav } from "@/components/PublicShell";
import { trpc } from "@/lib/trpc";

type Group = {
  name: string;
  description: string;
  variants: Array<{ minutes: number; price: number }>;
};
type Enhancement = { name: string; description: string; price: number; minutes: number };

function artFor(name: string) {
  if (/stretch/i.test(name)) return "reach";
  if (/sport/i.test(name)) return "sport";
  if (/deep tissue/i.test(name)) return "touch";
  return "studio";
}

function photo(art: string) {
  if (art === "sport") return "/landing/perform.jpg";
  return art === "studio" ? "/landing/recover.jpg" : `/motion/${art}.webp`;
}

export function ServiceMenu({ full = false }: { full?: boolean }) {
  const { data, isLoading, isError, refetch } = trpc.booking.info.useQuery();
  const info = data as
    | { groups?: Group[]; enhancements?: Enhancement[]; cancellationPolicy?: string }
    | null
    | undefined;
  const groups = info?.groups ?? [];
  const focus = full ? new URLSearchParams(window.location.search).get("focus") : null;
  const featured = groups.find((g) => artFor(g.name) === focus) ?? groups[0];
  const [selected, select] = useState<string | null>(null);
  const [hovered, hover] = useState<string | null>(null);
  const open = selected ?? (full ? featured?.name : "");
  const art = artFor(hovered ?? (open || featured?.name || "Deep tissue"));
  const Title = full ? "h1" : "h2";
  return (
    <section id="sessions" className="yb-catalog">
      <header>
        <div>
          <p className="yb-kicker">
            <i />
            Yessie’s Bodywork
          </p>
          <Title className="yb-title">{full ? "Services" : "The sessions"}</Title>
        </div>
        <a href={full ? "/packages" : "/services"}>
          {full ? "Explore packages" : "Full service menu"} <ArrowUpRight />
        </a>
      </header>
      <div className="yb-menu-grid">
        <div className="yb-photo">
          <img key={art} src={photo(art)} loading={full ? "eager" : "lazy"} alt="" />
        </div>
        <div className="yb-rows">
          {isLoading ? (
            <div role="status">Loading sessions…</div>
          ) : isError ? (
            <p>
              We couldn’t load the menu. <button onClick={() => refetch()}>Try again</button>
            </p>
          ) : !groups.length ? (
            <p>
              Contact Yessie for current sessions. <a href="/contact">Get in touch</a>
            </p>
          ) : (
            groups.map((g, i) => {
              const expanded = open === g.name;
              const id = "service-" + i;
              return (
                <div
                  className="yb-row"
                  key={g.name}
                  onPointerEnter={(e) => {
                    if (e.pointerType === "mouse") hover(g.name);
                  }}
                  onPointerLeave={() => hover(null)}
                >
                  <h3>
                    <button
                      aria-controls={id}
                      aria-expanded={expanded}
                      onClick={() => select(expanded ? "" : g.name)}
                    >
                      <small>{String(i + 1).padStart(2, "0")}</small>
                      <span>
                        {g.name}
                        {!expanded && g.variants.length > 0 && (
                          <span className="yb-start">
                            {g.variants.length > 1 ? "From " : ""}$
                            {Math.min(...g.variants.map((v) => v.price))}
                          </span>
                        )}
                      </span>
                      <Plus aria-hidden="true" />
                    </button>
                  </h3>
                  <div id={id} hidden={!expanded} className="yb-treatment">
                    <p>{g.description}</p>
                    {g.variants.map((v) => (
                      <a
                        key={v.minutes}
                        href={`/book?service=${encodeURIComponent(g.name)}&minutes=${v.minutes}`}
                        aria-label={`Book ${g.name}, ${v.minutes} minutes for $${v.price}`}
                      >
                        {v.minutes} min <span>${v.price}</span>
                        <strong>Book</strong>
                        <ArrowUpRight />
                      </a>
                    ))}
                    {!g.variants.length && (
                      <a href="/contact">
                        Ask about availability <ArrowUpRight />
                      </a>
                    )}
                  </div>
                </div>
              );
            })
          )}
          {full && !!info?.enhancements?.length && (
            <div className="yb-extras">
              <h2>Session add-ons</h2>
              {info.enhancements.map((e) => (
                <div key={e.name}>
                  <h3>
                    {e.name} · {e.minutes} min · +${e.price}
                  </h3>
                  <p>{e.description}</p>
                </div>
              ))}
            </div>
          )}
          {full && info?.cancellationPolicy && (
            <div className="yb-extras">
              <h2>Cancellation policy</h2>
              <p>{info.cancellationPolicy}</p>
            </div>
          )}
          <a href="/book" className="yb-pill">
            Book a session <ArrowUpRight />
          </a>
        </div>
      </div>
    </section>
  );
}

export default function Services() {
  return (
    <div className="yb-site">
      <PublicNav />
      <main>
        <ServiceMenu full />
      </main>
      <PublicFooter />
    </div>
  );
}
