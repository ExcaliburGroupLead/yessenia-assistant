import express, { type Express } from "express";
import fs from "node:fs";
import path from "node:path";
import { pages } from "../../shared/pages";

function socialImage(base?: string) {
  // Never construct public metadata from a request's Host or a token-bearing URL.
  if (base) {
    try {
      const url = new URL(base);
      if (url.protocol === "https:" && !url.username && !url.password) {
        return url.origin + "/social-card.png";
      }
    } catch {
      // No canonical origin supplied. Keep the relative asset for local review.
    }
  }
  return "/social-card.png";
}

export function servePages(app: Express, dir: string, base?: string) {
  const html = fs
    .readFileSync(path.join(dir, "index.html"), "utf8")
    .replaceAll(
      'content="/social-card.png"',
      () => `content="${socialImage(base)}"`
    );
  app.get("/index.html", (_req, res) => res.redirect(302, "/"));
  app.get("/404.html", (_req, res) =>
    res.status(404).sendFile(path.join(dir, "404.html"))
  );
  app.use(express.static(dir, { index: false }));
  app.get(Object.values(pages), (_req, res) => res.type("html").send(html));
  app.use((_req, res) => res.status(404).sendFile(path.join(dir, "404.html")));
}
