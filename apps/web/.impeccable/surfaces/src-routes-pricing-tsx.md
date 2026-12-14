---
version: 1
slug: "src-routes-pricing-tsx"
primary_target: "src/routes/pricing.tsx"
related_targets: ["src/components/account/plan-panel.tsx"]
---

# Pricing page (/pricing) and Plan & billing view

Scope: the public `/pricing` route (Persuade) and the account menu's Plan & billing view (Operate), which borrows the page's ledger vocabulary.

Audience and job: individuals and teams deciding whether Free is enough or which paid plan fits. They should leave knowing what each plan carries (file size, storage, time kept, people, domains) and what it costs, then start sharing or pick a plan. Content is the plan catalog in `Phemera.Plans`; no testimonials, adoption figures or "most popular" claims exist.

Constraints: stays in Phemera's world (paper, ink, brand blue, the filament backdrop, Inter). Prerendered for search, so prices are static data checked against the backend. No enterprise contact exists yet.

## Direction contract

THESIS: The comparison is the hero. One full-width ledger where the numbers are the display type; it refuses the row of three same-size pricing cards with a "popular" badge.

OWN-WORLD: White sheet on the blue filament field, hairline rules, oversized tabular numerals in ink, and one column lit as a solid brand-blue field that carries that plan's button.

STORY: Sharing is free; you pay for size, time and people. The visitor reads across a row, sees where their need lands, and acts from the lit column.

FIRST VIEWPORT: Wordmark and nav on top; a short headline left with the monthly/yearly switch right; directly beneath, the ledger: four plan columns, the price row set huge, limits as rows, the lit column following pointer and focus, buttons on the last row. On phones one column shows at a time behind a plan switch.

FORM: The Ledger, index 6 of 7, seed daad56d6. Signature interaction: the lit column glides between plans and the price digits roll when the cadence changes.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
