# Homepage photo delivery on draft #61

The original photos accounted for 5,888,682 of 7,237,092 first-party body
bytes (81.4%). Chromium reported the **Perform image** as Largest
Contentful Paint (LCP) on all 24 cold loads. The original .jpg paths have
PNG contents identical to the approved July commit `cf3c1c9`. Commit
`1721f38` adds two WebP sizes per photo. It keeps the original files,
framing, overlay, typography and destinations. All three panels stay eager.

## Local measurements

These results compare the built trial at `59255b5` and `1721f38` on loopback
HTTP in headless Chromium 154.0.8037.57. Each load used a fresh context,
cache disabled, no CPU throttling and a synthetic signed-out studio line.
The server used the trial static pages and public reads. External access,
including Google Fonts, was blocked. JS and CSS were served uncompressed.
The phone profile used 390×844 CSS pixels at DPR 2, 8 Mbps and 75 ms
emulated latency. Desktop used 1440×900 at DPR 1, 25 Mbps and 25 ms.
Real devices, fonts, hosted compression, caching and network conditions
can change the results. No production traffic was sampled.

| Profile | Source | Photo body bytes | Total first-party body bytes | LCP runs (ms) | Median (ms) |
| --- | --- | ---: | ---: | --- | ---: |
| Phone | Original | 5,888,682 | 7,237,092 | 7540, 7404, 7512, 7508, 7412, 7464 | 7486 |
| Phone | 900 px WebP | 182,830 | 1,531,678 | 2060, 1972, 2012, 2032, 2048, 1988 | 2022 |
| Desktop | Original | 5,888,682 | 7,237,092 | 2600, 2664, 2640, 2628, 2632, 2632 | 2632 |
| Desktop | Full-width WebP | 393,528 | 1,742,376 | 976, 916, 936, 984, 940, 940 | 940 |

Two batches of three loads per profile and build ran in opposite order.
LCP came from PerformanceObserver after decode and a 750 ms settling
period, without clicks. Photo bytes came from Resource Timing
`encodedBodySize`. Chromium's reported `transferSize` totals, including
header estimates, were 5,889,582 bytes before and 183,730 / 394,428
after. Each normal load requested exactly three photos.

### Photo waterfall

Each cell gives body bytes and median request start → response end in ms
from navigation, rounded to whole milliseconds. The downloads overlap.

| Profile | Source | Recover | Restore | Perform |
| --- | --- | --- | --- | --- |
| Phone | Original | 2,125,264 · 1704 → 7699 | 1,898,045 · 1705 → 7470 | 1,865,373 · 1705 → 7404 |
| Phone | WebP | 52,084 · 1732 → 1968 | 69,952 · 1732 → 2003 | 60,794 · 1733 → 1993 |
| Desktop | Original | 2,125,264 · 705 → 2640 | 1,898,045 · 705 → 2563 | 1,865,373 · 705 → 2541 |
| Desktop | WebP | 122,236 · 702 → 853 | 136,612 · 702 → 865 | 134,680 · 702 → 866 |

## Acceptance and reproduction

- Separate browser runs paused all three requests. Mobile Menu → Services
  and desktop Services opened `/services`. Book Session opened `/book`
  and showed **Request a session** on both. Each click or tap happened
  while all three photos were incomplete. No booking or message was sent.
- Forcing all WebP requests to fail loaded all three original paths on
  both profiles. Visual inspection of CSS-pixel screenshots preserved the
  crops, olive treatment, text and links. Full-page screenshot SSIM was
  0.9931 on phone and 0.9938 on desktop. WebP is lossy.
- With Node 22.24.0, pnpm 10.4.1, frozen dependencies and Chromium, run
  `pnpm build:trial` then `node --import tsx scripts/test-homepage.mjs`.
  Set `PLAYWRIGHT_CHROMIUM_PATH` for a system browser and optionally
  `HOME_QA_DIR` to an existing local directory for screenshots.
  For the baseline, build `59255b5` separately and append its absolute
  `dist/trial/public` path followed by `--original` to the script invocation.
  Run both commands again in reverse order to collect six samples each.
  See [photo regeneration](../client/public/landing/README.md).
