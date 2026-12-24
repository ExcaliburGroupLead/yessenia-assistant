// pnpm build:trial && node --import tsx scripts/test-homepage.mjs
// Append /path/to/previous/trial/public --original for the pre-WebP build.
// Serve the compiled trial on loopback with only its signed-out public reads.
// Each measurement gets a fresh context, no disk cache and no remote fonts.
import assert from "node:assert/strict";
import { once } from "node:events";
import { resolve } from "node:path";
import { chromium, expect } from "@playwright/test";
import express from "express";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { servePages } from "../server/_core/pages.ts";
import { router } from "../server/_core/trpc.ts";
import { studioPublic } from "../server/dashboard/web.ts";

const profiles = [
  { width: 390, height: 844, dpr: 2, mbps: 8, latency: 75 },
  { width: 1440, height: 900, dpr: 1, mbps: 25, latency: 25 },
];
const names = ["recover", "restore", "perform"];
const original = process.argv.includes("--original");
const dir =
  process.argv.slice(2).find(arg => !arg.startsWith("--")) ??
  "dist/trial/public";
const app = express();
app.use(
  "/api/trpc",
  createExpressMiddleware({
    router: router(studioPublic("+12025550100")),
    createContext: ({ req, res }) => ({ req, res, user: null }),
  })
);
servePages(app, resolve(dir));
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
let browser;
async function open(profile) {
  const { width, height, dpr } = profile;
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: dpr,
    isMobile: width < 768,
    hasTouch: width < 768,
    serviceWorkers: "block",
  });
  await context.route("**/*", route =>
    new URL(route.request().url()).origin === origin &&
    route.request().method() === "GET"
      ? route.continue()
      : route.abort()
  );
  const page = await context.newPage();
  const network = await context.newCDPSession(page);
  await network.send("Network.enable");
  await network.send("Network.setCacheDisabled", { cacheDisabled: true });
  return { context, page, network };
}

async function measure(profile, run) {
  const { context, page, network } = await open(profile);
  try {
    const speed = (profile.mbps * 1_000_000) / 8;
    await network.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: profile.latency,
      downloadThroughput: speed,
      uploadThroughput: speed,
    });
    await page.addInitScript(() => {
      new PerformanceObserver(list => {
        const e = list.getEntries().at(-1);
        window.lastPaint = {
          ms: Math.round(e.startTime),
          element: e.element?.tagName,
          path: e.url
            ? new URL(e.url).pathname
            : e.element?.textContent?.slice(0, 35),
        };
      }).observe({ type: "largest-contentful-paint", buffered: true });
    });
    await page.goto(origin, { waitUntil: "domcontentloaded" });
    await expect(
      page.getByRole("link", { name: /Text to book/ }).first()
    ).toBeVisible();
    const photos = page.locator("main img");
    await expect(photos).toHaveCount(3);
    await photos.evaluateAll(images =>
      Promise.all(images.map(image => image.decode()))
    );
    // LCP is delivered asynchronously, after decoding and a compositor frame.
    await page.waitForTimeout(750);
    const result = await page.evaluate(() => {
      const resources = [
        ...performance.getEntriesByType("navigation"),
        ...performance.getEntriesByType("resource"),
      ].filter(e => new URL(e.name).origin === location.origin);
      const images = resources.filter(e => e.name.includes("/landing/"));
      const bytes = entries =>
        entries.reduce((sum, e) => sum + e.encodedBodySize, 0);
      return {
        lcp: window.lastPaint,
        bodyBytes: bytes(resources),
        imageBytes: bytes(images),
        images: images.map(e => ({
          path: new URL(e.name).pathname,
          bytes: e.encodedBodySize,
          transfer: e.transferSize,
          start: Math.round(e.startTime),
          end: Math.round(e.responseEnd),
        })),
        links: [...document.querySelectorAll("main a")].map(a => a.pathname),
      };
    });
    assert.deepEqual(result.links, ["/book", "/services", "/meet"]);
    const suffix = original
      ? ".jpg"
      : profile.width === 390
        ? "-900.webp"
        : ".webp";
    assert.deepEqual(
      result.images.map(i => i.path).sort(),
      names.map(name => "/landing/" + name + suffix).sort()
    );
    assert(result.images.every(i => i.bytes > 0 && i.transfer > 0));
    assert(result.lcp?.ms > 0);
    console.log(JSON.stringify({ run, ...profile, ...result }));
    if (run === 1 && process.env.HOME_QA_DIR)
      await page.screenshot({
        path: resolve(process.env.HOME_QA_DIR, profile.width + ".png"),
        scale: "css",
      });
  } finally {
    await context.close();
  }
}

// WebP support does not guarantee a successful download. Simulate failures
// outside timed runs and verify the browser decodes all three originals.
async function checkFallback(profile) {
  const { context, page } = await open(profile);
  const failed = [];
  try {
    await page.route("**/landing/*.webp", route => {
      failed.push(route.request().url());
      return route.abort();
    });
    await page.goto(origin, { waitUntil: "domcontentloaded" });
    const photos = page.locator("main img");
    await expect
      .poll(() =>
        photos.evaluateAll(images =>
          images.map(
            img => img.naturalWidth > 0 && new URL(img.currentSrc).pathname
          )
        )
      )
      .toEqual(names.map(name => "/landing/" + name + ".jpg"));
    assert.equal(failed.length, 3);
    for (const photo of await photos.all()) await expect(photo).toBeVisible();
    console.log(
      "PASS",
      profile.width,
      "all three original photos after WebP failures"
    );
  } finally {
    await context.close();
  }
}

// Keep this separate from LCP sampling. User input ends LCP observation.
async function clickWhilePending(profile, link, path, heading) {
  const { context, page } = await open(profile);
  let release;
  const blocked = new Promise(done => {
    release = done;
  });
  const pending = new Set();
  try {
    await page.route("**/landing/*", async route => {
      pending.add(route.request().url());
      await blocked;
      await route.abort().catch(() => {});
    });
    await page.goto(origin, { waitUntil: "domcontentloaded" });
    await expect.poll(() => pending.size).toBe(3);
    await expect(
      page.getByRole("link", { name: /Text to book/ }).first()
    ).toBeVisible();
    if (profile.width < 768 && link === "Services")
      await page.locator("header summary").tap();
    const trigger = page.getByRole("link", { name: link, exact: true });
    await expect(trigger).toHaveAttribute("href", path);
    assert.equal(
      await page
        .locator("main img")
        .evaluateAll(photos => photos.filter(p => !p.complete).length),
      3
    );
    if (profile.width < 768) await trigger.tap();
    else await trigger.click();
    await expect(page).toHaveURL(origin + path);
    await expect(
      page.getByRole("heading", { name: heading, exact: true })
    ).toBeVisible();
    console.log(
      "PASS",
      profile.width,
      link,
      path,
      "with all three images pending"
    );
  } finally {
    release();
    await context.close();
  }
}

try {
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH,
  });
  console.log("Chromium", browser.version());
  for (const profile of profiles) {
    for (let run = 1; run <= 3; run++) await measure(profile, run);
    if (!original) await checkFallback(profile);
    await clickWhilePending(
      profile,
      "Services",
      "/services",
      "Release. Recover. Perform."
    );
    await clickWhilePending(
      profile,
      "Book Session",
      "/book",
      "Request a session"
    );
  }
} finally {
  await browser?.close();
  server.close();
}
