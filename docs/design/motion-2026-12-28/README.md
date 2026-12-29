# Yessie in motion

![Desktop and mobile opening design studies](opening-study.jpg)

This draft explores a new identity for Yessie’s Bodywork on a separate branch. It keeps the application routes, session checks, live booking catalog, scheduling, payment integrations and server configuration. The owner console adopts the masthead, type scale, colors and active navigation. Its workflow and individual tools stay in place.

## Art direction

Three studies used the same business content. A warm, serif-led studio journal put the therapist’s hand first. A graphite and citron movement study put range of motion first. The vermilion sprint won because the shoulder is a visible starting point for both the story and the service selector. The other two images now carry the middle and final scenes.

The Runner AI BAAN reference uses scroll to reveal components of a dish. Here, the action goes from a sprint to applied pressure to an assisted stretch. The shot changes through a circular mask. This is an interactive sequence of three still photographs, without a video download. The assets are generated campaign illustrations and do not identify the therapist or clients. The in-studio section uses the project's existing treatment photo. The Meet page reads published comments instead of embedding sample testimonials.

## System

The new tokens live in client/src/studio.css. Ink (#161513) and warm bone (#faf6eb) carry text and surfaces. Signal red (#ff583f) points to interaction. The display type is Anton, self-hosted from google/fonts under the accompanying OFL. Helvetica Neue or a system sans handles reading and controls. The mark, 5vw gutters, rules and type styles are shared across the customer experience.

The approach uses the design principles and motion guidance from ExcaliburGroupLead/Ui-upskills, including Charles’ Unreasonable Craft. At rest, the primary action stays available without scrolling. Native scroll drives the photo mask, focus and progress line together. Previous and next controls take the visitor to scene positions and work with a keyboard. Reduced motion removes the long track, leaves direct controls in place and makes changes immediate. On narrow screens, the treatment name moves into the action itself.

## Review and checks

The independent design-plate and source review scored design 9, creativity 8.5, usability 7.5 and content 7.5 out of 10 before corrections. The review found that a partially open mask could obscure text, and that the phone lost service names. The mask now affects images alone. Service rows show a starting price and a booking action for each duration. The preselected name and duration are checked against the catalog. The URL never supplies a price.

The React preview passed simulated DOM navigation for eleven routes with standard and reduced motion, including the link from deep tissue work through a 90-minute selection to date choice. The motion check sampled 51 scroll positions. Separate mocked checks covered booking, cart quantities, the package-only drawer, contact and sign-in states. Vite built the client with cached dependencies and the monitoring SDK external. The combined CSS and the Playwright test file compiled. The offline preview uses seed data and blocks submissions. It is separate from the branch's real API wiring.

The review used rendered design studies and a simulated DOM. Browser rendering, physical phones, a full dependency install, real auth, the database and payment flows still need verification. The new browser tests in e2e/07-motion.spec.ts cover desktop, tablet and phone widths, keyboard navigation, reduced motion and the duration handoff. Run them against the project's seeded QA environment before merging.
