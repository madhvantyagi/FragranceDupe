# DupeBench design reset

## User feedback and binding constraints

The user likes the genuine dataset and rejects the first visual design: generic thin-italic serif luxury template, generated smoky background, monotonous dark canvas, weak identity. They explicitly request image-generation proposals first, independent GPT-6.1 Sol High and GPT-6.1 Terra High critiques, iteration on type/color/spacing/motion/page purpose/usability, another 2–3 image proposals, then a considered implementation. Latest steering: elegant thin bars/other suitable data graphics, and some white incorporated with the color system. Generated imagery must never substitute for actual catalog product photography.

## What the reset changes

- The source catalog and functioning storage/review flows survive. The rejected visual system is a baseline, not a reference to imitate.
- Discovery should expose a search/reference and actual products in the first viewport. Original pages should get shoppers to alternatives without a giant advertisement-like preamble.
- Key controls and data begin at 14–16px, metadata around 12px. Decorative tracked 6–9px labels are removed. Font roles matter more than adding unrelated typefaces.
- White provides a stable product-photo and data plane; deeper ink/plum, pale blush/mineral surfaces and a limited warm accent provide hierarchy and page identity. Color is structural, not invented scientific scent evidence.
- Thin direct-labeled marks explain actual quantities. Price bars start at zero, lower cost is explicitly better, and sprays/oils remain distinct. Personal 1–5 dot plots require real submitted scores. No fabricated timelines, rating distributions or performance scores.
- Compare selection is visible near products, its limit is explained before rejection, and the destination is a structured workbench. Product pages help inspect and compare before asking shoppers to rate an unworn fragrance.

## Reference principles, not copied visual identity

- [Perfumer H](https://www.perfumerh.com/): product-led collections, family/size access and editorial context. Do not reuse its assets, identity or composition.
- [Snif](https://snif.co/): memorable category voice and readily available product/size actions. Avoid its campaign clutter and reproduce none of its proprietary visual assets.
- [Baymard comparison research](https://baymard.com/ecommerce-design-examples/39-comparison-tool): comparison selection and aligned specifications deserve deliberate interaction design, not only a table at the end of a browsing flow.
- [Production Type Newsreader](https://productiontype.com/font/newsreader/newsreader-display): on-screen serif with optical sizes; a possible product-name/editorial role, not a requirement for every headline or italic decoration.
- [Schibsted Grotesk](https://github.com/schibsted/schibsted-grotesk): digital-first UI type with editorial roots, OFL. Candidate for stronger functional display hierarchy.
- [Hanken Grotesk](https://hanken.co/en-ch/products/hanken-grotesk): updated classic grotesque designed for interfaces and text; candidate for the warm studio direction.
- [IBM Plex](https://github.com/IBM/plex): robust open-source UI family, including Sans and Mono. Use at readable sizes; a technical family alone does not provide a fragrance identity.
- Additional primary data/type/accessibility references and rationale are in the two model review documents.

## First visual hypotheses

1. **Fragrance Register:** white/paper, botanical ink, wine, mist; readable functional typography and direct reference-to-alternative relationships.
2. **Scent Studio:** warm rust, bone white, aubergine; stronger expressive grotesk typography, curated real-photo shelf, white catalog and a fine-line data band.
3. **Comparison Instrument:** ink masthead, mineral lilac, white quantitative workspace; the products and measured data become the signature rather than a scenic hero.

Generated mockups are hypotheses only. Approximate bottle representations and UI text in them never become catalog assets or factual data. Final product photography and numerical values come from the researched catalog.

## Verification in progress

Baseline app: 15 originals, 61 alternatives, 11 brands. Eleven regression tests now pass, including stale-tab persistence and unknown-rating language. Restored comparisons sanitize to one original. Explore route-query remount fixed. Final browser review, chart implementation, responsive checks and private deployment follow the visual iteration.


## Implemented direction — November 17 refinement

Use the attached three-bottle homepage and refined workbench/bench layouts. The user-selected palette is smoky copper, forest green, warm charcoal and cream, with no plum or pink panels. Self-host Hanken Grotesk, Public Sans and Newsreader. Public Sans 400 makes the bench title sleeker than the strong wordmark. Keep genuine source photos; no generated backgrounds or fake product imagery in the running site. Selecting an alternative updates its detail panel without changing compare membership. Price data uses thin zero-baseline plots; personal ratings use 1–5 satisfaction scores. Stack working surfaces by 760px to preserve legible controls.

## Copy and navigation revision

The user approved the visual system and requested clearer navigation, plain copy, and easier reading. The masthead now uses capitalized DupeBench and Hanken Grotesk navigation with task labels. Replaced decorative slogans with descriptions of the available information. Removed the repeated footer sections and floating comparison bar; the selected-dupe count is now one header action. Every dupe card has an explicit Read details action that scrolls to and focuses the selected content; Choose another dupe returns to the choices. Previous/More dupes controls expose the horizontal list. Reduced motion keeps the same navigation with immediate scrolling and static emphasis. Primary reading controls use a restrained forest gradient and copper glow. Real product data is unchanged.
