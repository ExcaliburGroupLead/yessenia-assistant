# Yessie in motion

![Brand, project and studio colors on the same three treatments](opening-study.jpg)

The left column shows the owner’s brand palette. The middle column uses the spruce and mint colors in [the existing project](../../../DESIGN.md). The right column shows the forest and sage proposal currently implemented on this branch. Each column keeps the same layout, photos and type. This comparison leaves the application unchanged.

### Brand color assignments

| Color | Hex | Use |
| --- | --- | --- |
| Matte black | #080808 | Primary background |
| Soft white | #F5F5F5 | Logo, headings and pricing |
| Dark olive green | #343D20 | Section headers and buttons |
| Deep olive green | #242B18 | Secondary backgrounds |
| Muted olive | #A3AA65 | Borders, dividers and accents |
| Charcoal gray | #292929 | Panels and backgrounds |

## The three treatments

- **Move freely** shows a therapist supporting the heel and steadying the leg in a high hamstring stretch. The marker opens assisted stretching. The main button goes to the full menu.
- **Deep release** keeps the original close-up and links to deep tissue massage.
- **More range** shows a therapist guiding an overhead side bend at the wrist and back. Both links open assisted stretching.

The Runner AI BAAN reference uses scroll to reveal components of a dish. Here a circular mask moves between three still photographs. The two assisted stretches start below the navigation so the contact at the heel or wrist stays in view. The campaign images were generated for this concept and do not depict the actual therapist or her clients. The in-studio section uses the project's existing treatment photo.

## Studio proposal and motion

The shared colors live in client/src/studio.css. Near-black forest (#101A14) and moss (#1C3023) carry the dark surfaces. Soft ivory (#F5F4E9) carries body copy. Sage (#B2D8A2) highlights the second word of each headline, the brand mark and booking actions. Anton is self-hosted with its OFL. Helvetica Neue or a system sans handles reading and controls.

The approach uses the design principles and motion guidance from ExcaliburGroupLead/Ui-upskills, including Charles’ Unreasonable Craft. Native scroll drives the photo mask, focus and progress line together. Previous and next controls take the visitor to scene positions and work with a keyboard. Reduced motion removes the long track and makes changes immediate. The palette switch is exclusive to the separate offline review file.

## Review and checks

This branch retains the application routes, auth checks, live catalog, scheduling, payment integrations and server configuration. The owner console adopts the shared masthead, type scale, colors and active navigation. Its workflows stay in place.

The isolated React preview passed simulated DOM checks for 11 routes, both assisted stretching links, the 90-minute deep tissue booking handoff and the palette switch with standard and reduced motion. The scroll check sampled 51 positions. The preview uses seed data and blocks submissions. Vite built the client with cached dependencies and the monitoring SDK external.

The comparison is a rendered design study. Browser rendering, physical phones, a full dependency install, real auth, the database and payment flows still need verification. The tests in e2e/07-motion.spec.ts cover viewport sizes, keyboard navigation, reduced motion and service selection. Run them against the project's seeded QA environment before merging.
