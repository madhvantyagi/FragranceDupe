# DupeBench — independent Sol design review

Reviewed 2026-11-17. Evidence: README, implementation plan, source CSS/pages, and `docs/design-before.jpg`. That image shows the **benches** route, not the homepage; homepage observations below come from source. This is an independent art-direction recommendation, not a claim that a font or palette has already been user-tested. No application code changed.

## Decision

Build a fragrance publication with a clear comparison desk: **burgundy identity, mineral-lilac and warm paper sections, crisp white data surfaces, substantial Roman typography, real product photography.** The experience should feel knowledgeable and sensory before it feels like software. The comparison desk earns its precision through alignment and meaningful plots, not laboratory labels. Do not replace the black/copper template with a beige/serif template or an indigo analytics dashboard.

The strongest direction is **Scent Editions** below. It leaves enough character for an extraordinary homepage while giving price, evidence, and personal ratings readable working space. The named directions are internal design descriptions; they do not require changing DupeBench's public name.

## Why the current design fails

1. **It performs luxury rather than helping someone choose.** A 668px smoke hero, delicate 105px serif, italic fragments, tiny monospaced captions, hairline borders, numbered everything, and poetic preambles repeat familiar generated “premium” cues. None is specific to comparing alternatives. The synthetic bottles cannot help identify a fragrance and consume the most valuable space.
2. **Visual priority is backwards.** The current CSS repeatedly sets labels to 8–10px, navigation to 11px, explanatory text to 11–13px, while giving page titles 76–105px. In the bench screenshot the product name is legible; its original reference, bottle size, and units become optical texture. Decision data deserves more space than an introductory phrase.
3. **Darkness removes page hierarchy.** Nearly identical olive-black planes cover discovery, product detail, personal writing, and evaluation. Sources, controls, background, and empty regions blend together. Switching to white alone will not fix this; distinct section roles and bounded color areas will.
4. **Every route starts with the same performance.** Eyebrow, huge two-line serif, italic payoff, tiny explanatory paragraph. “What matters to your nose?” delays the actual choice of bench; “Good scents. Kept close.” does not identify saved fragrances as directly as “My Bench.” Repetition creates monotony even if individual headings look elegant.
5. **The shopping path asks for the wrong commitment.** On a product detail the filled primary action is “Rate this fragrance.” A visitor researching an unworn fragrance should first compare or visit the source. Make “Compare this alternative” the primary in-app action, “Visit [brand]” a clearly visible external action, and “I’ve worn this — add my review” a secondary personal action.
6. **Original detail delays its own purpose.** A 490px image block, large title, notes, stats, copy, source note, and 65px collection padding precede the alternatives. Compress the reference identity; show the first alternatives within the initial desktop viewport.
7. **The compare tray physically obscures choice.** The supplied screenshot shows a substantial floating tray over ranking rows. Reserve page space for it, or dock a compact tray to the viewport bottom with safe bottom padding. At three selections show “Compare 3” and clear removal actions, not a second miniature shelf that covers a fourth candidate.
8. **Evidence is honest but too diffuse.** Repeated disclaimers consume many small gray lines. Keep a short status beside the relevant value, a checked date once per data section, and an expandable/source-linked method note. Never erase caveats; move them where they answer the question.

Preserve the careful distinction between researched vendor facts and browser-local personal reviews. That is a better source of trust than any decorative “independent index” badge.

## Strongest system: Scent Editions

### Palette and image behavior

- Warm paper `#F3EEE7`: editorial background and open breathing room.
- Clean white `#FFFFFF`: search, tables, chart field, controls, source-photo frames.
- Ink `#252329`: default text and neutral axes.
- Burgundy `#58273F`: wordmark, primary button, occasional full section or masthead; never every plane.
- Mineral lilac `#DCD7EC`: large original-reference or discovery field.
- Pale citron `#E6E8BE`: a small note-family field or saved-state panel; avoid finance-style neon success badges.
- Muted text `#69626A`; secondary lines `#D1CBD0` are decorative separators, not the sole boundary of necessary controls.
- Three comparison identities: plum `#75344D`, teal `#26756D`, slate blue `#495E99`, always reinforced with product names/direct labels.

Suggested initial viewport balance: paper/white approximately 60%, lilac 20%, burgundy 15%, small accent 5%. These are composition guides, not quotas. Page-specific fields vary. Avoid radiating gradients, smoke, glow, glass, floating ingredient debris, overexposed fake glass bottles, and repeated bento cards. Do not tint every bottle image via multiply: preserve recognizable source photography, especially labels and liquid color. Generated conceptual imagery may be an abstract or ingredient study only, identified as such, and must never represent a catalog perfume.

Calculated color contrast from these exact RGB values: ink on paper 13.47:1; muted on paper 5.12:1 and white 5.91:1; white on burgundy 11.82:1. Chart plum/teal/slate on white are 8.92/5.46/6.28:1. This establishes suitable base pairs, not a completed accessibility audit.

### Type: two families, four explicit roles

**Newsreader Roman** 450–550 for the homepage title and original/product names: 68–88px desktop, 42–54px phone, line-height 0.99–1.08. It has enough structure for product names without the weak hairline/italic perfume-ad cliché. Use optical sizing. Roman is the default; italic may appear once as a true editorial aside, never automatically on half of every heading.

**Public Sans** 400/500/650 for UI and prose. Body 16px/1.6; paragraphs up to 65 characters. Navigation and controls 14–15px; filter labels 13px/1.4. Small supporting metadata 12px/1.5 minimum in ordinary use. Do not turn all metadata into tracked uppercase.

**Public Sans tabular figures** for values: 28–36px for a primary price, 16–18px in comparisons, 13–14px for axis ticks; use `font-variant-numeric: tabular-nums lining-nums`. No third mono family is needed to prove that data exists.

**Newsreader text role** at 21–24px/1.35 only for a genuinely useful editorial lead or source-linked scent description, never filter names or column headings. Distinct roles come from type, size, weight, and function; more font families would weaken the system.

Production Type describes Newsreader as an open-source reading family with optical sizes and expressive display cuts. USWDS describes Public Sans's large x-height, interface suitability, and tabular numerals. Both are obtainable with open licenses; self-host appropriately subset webfonts from their official projects, retaining license files. [Production Type](https://productiontype.com/font/newsreader/newsreader-caption), [Newsreader source](https://github.com/productiontype/Newsreader), [USWDS typography](https://designsystem.digital.gov/components/typography/).

### Geometry and spacing

12-column desktop grid, maximum 1320px content, 48–64px desktop gutters, 24px tablet and 20px phone. Sections use 64–88px spacing; data-workspace sections use 32–48px. Base spacing steps: 4, 8, 12, 16, 24, 32, 48, 64, 88. Do not deploy a 96px gap between a filter and its result.

Buttons 44–48px high, moderately square with 4–6px corner radius; search 56px high; desktop table rows 88–104px when they include a photo. Heading-to-description 16px; description-to-action 24px. Container lines serve actual grouping. No ornamental crosshairs, arbitrary “NO. 01” on every product, large concentric circles, or random pills.

### Homepage: make discovery tangible

A 72px useful masthead: DupeBench, Find a scent, Compare, Brands, My Bench; clear active state. Home hero 480–540px, not an enormous cinematic landing screen. Start with a precise Roman heading such as **“Know the scent. Meet its alternatives.”**, one sentence, a generous original-name search, then three recognizable source-photo reference choices. Put 15 originals / 61 alternatives / 11 brands in a quiet but legible 13px line.

On the right, an editorial composition of **real** original thumbnails and their names in alternating lilac/white fields is more product-specific than another invented still life. Controlled overlap is acceptable for imagery, never controls or key values. Its job is to let someone recognize a starting point. At the fold, show the next section and first catalog choices, not a trust-slogan strip.

Follow with selected original cards (3 across on wide screens, 2 medium; image plus house/name/number of alternatives). Add one real mini price study for a named original with a route into that original's alternatives, not a generic chart of unrelated fragrances. A short method section and brand directory come later. Do not claim “trending,” “best,” or “closest” without evidence.

### Original detail: a compact reference above a selection desk

Use a 30/70 split with a 240–300px original image on mineral lilac, house/name/target concentration alongside, and available alternatives in the same first screen. Keep top notes as plain readable text, not a wall of pills. A small sentence explicitly distinguishes declared inspiration from reported similarity. Below, white selection rows offer bottle price, mL, price/mL, format, evidence, and a large labeled Compare checkbox. Default to informative list; retain grid as a secondary browse mode.

### Comparison: the white desk

Keep product headers sticky within the comparison region and row labels stable. Names, bottle photos, prices and clear remove controls stay visible; maximum three products is a strength. Group rows into **Cost**, **Product & evidence**, **Your experience**. Cost rows come first; personal rows collapse when all selected products are unrated with an inviting “Add impressions after wearing.” Avoid six identical empty meters that falsely suggest complete information.

A horizontal shared scale for price/mL may sit above the cost rows. Use thin rails, 6–8px dots, direct product labels and exact values. A compact table is still necessary; the plot adds fast visual comparison rather than replacing exact facts. NN/G's comparison research emphasizes consistency, scannability, and simple layout for a small set of options. [NN/G](https://www.nngroup.com/articles/comparison-tables/).

### Product: recognition, provenance, decision

White real-photo area; paper information area; burgundy comparison action. Name, inspiration reference, actual price and size are the first scan. Label source stars **“Retailer rating”**, with count and date; never make them appear to measure similarity. Put the checked source and price condition next to price. Below, give scent description/notes, evidence block, then personal writing in a lilac field. Source visit and comparison always available; reviewing feels like a later, personal step.

### Brands: an editorial directory

A compact directory may use large Public Sans names and a burgundy alphabet/anchor rail if it helps eleven entries. Each entry has two or three real bottle thumbnails, number of indexed products, and a one-line factual description. Brand detail is a calm catalogue with brand identity and an explicit linking policy. Use a small existing brand accent in the header only; do not theme the entire app differently per vendor. Avoid pretending to have independent ranking evidence or copying vendor marketing as editorial endorsement.

### My Bench: a personal notebook

Warm paper, readable title “My Bench,” visibly selected Saved / My reviews tabs, local-storage notice written once. A saved grid supports compare and source visit; a review list supports edit, date, score coverage, and wear note. Lavender fields can distinguish the writing space. Empty state contains a genuine useful route into the catalog; do not fabricate samples, chart histories, or a ghost “community.” No graphs until real ratings exist.

### Benches: the best place for thin charts

At the top show the actual metric label **“Price per mL”**, original filter, format/exclusion explanation, result count, and checked date. Replace the 85px poetic preamble with a 40–48px useful title. In a white field, render sorted rows: thumbnail/name at left, thin zero-based 3–4px price bars or lollipop marks in the center, exact dollar/mL at right, Compare/Save actions. A 1–2px rail is a scaffold; the data must remain visible and operable without precision hovering.

For personal scores use aligned dots on a labeled 1–5 scale rather than bars beginning at 1. Missing is “Not rated,” never a zero mark. Keep longevity satisfaction distinct from worn-hours text; the six criteria are not physical sensor readings. Prefer aligned small multiples over radar charts: common baselines make differences readable and avoid implying an area has meaning. No area/sparkline chart without real ordered data; no invented history/distribution. Price bars begin at zero because length encodes magnitude. [Datawrapper](https://www.datawrapper.de/docs/why-our-column-and-bar-charts-start-at-zero).

## Meaningful motion and usable interaction

- Native scrolling; the index does not benefit from inertial scroll interception. Reveal text immediately, no stagger that hides the shopping path.
- 120–180ms hover/focus/background response; 160–220ms saved check feedback; compare tray may move in 8px once after explicit selection.
- On sorting, preserve context with a short 180–240ms row reposition, never count prices upward from zero. Dot updates should not manufacture data history. Screen-reader result count announces the completed result.
- No looping drift, parallax bottle stage, horizontal scroll trap, cursor effects or border beams. One brief photo crop reveal on a hero can be enough if its removal changes nothing essential.
- Respect `prefers-reduced-motion`, retain keyboard focus, and avoid moving focused controls. W3C's interaction-animation criterion is AAA; respecting user motion preference is our product requirement, not a false claim that every animation violates AA. [W3C motion guidance](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html).
- Target 44px controls for convenience; WCAG 2.2 AA's 24px minimum includes exceptions and is not a design aspiration. Normal text requires 4.5:1 contrast. Essential UI/chart marks require suitable non-text contrast. Test zoom and a 390px viewport. [WCAG 2.2](https://www.w3.org/TR/WCAG22/).
- Mobile comparison should retain a real side-by-side relationship: sticky row label plus horizontally scrollable named columns, with clear scroll affordance, or a two-product default and third via explicit action. Do not silently convert it into three disconnected product cards. The rest of the page should not horizontally overflow.

## Two distinct alternatives to test visually

### 2. Citrus Shelf — bolder, social, tactile

Dominant muted persimmon `#CF603F`, off-white `#FFFDF8`, warm peach `#F1C9AC`, deep aubergine `#342035`, small acid yellow `#ECEB8D`. White remains the working table. **Epilogue** 600–700 headlines/wordmark and 400–500 UI; **Newsreader Roman** short editorial text only. Large direct lettering and differently sized real-photo tiles create a magazine-store shelf. Pricing stays precise, not coupon-red. This is more memorable than an instrumental dashboard but has the greatest risk of looking like a cosmetics DTC checkout; include an actual comparison row at the fold and no decorative product pedestal. Epilogue is an open-license variable grotesque supplied by its foundry. [ETC Epilogue](https://etceteratype.co/pages/epilogue).

### 3. Mineral Index — cooler, structured, quietly experimental

Limestone `#E9E9E2`, white `#FFFFFF`, graphite `#272E31`, mineral blue `#486782`, pale blue `#D5E3E8`, small wine `#743850`. **Schibsted Grotesk** 450–650 for display/UI/data, **Newsreader** for original names and explanatory leads. Broad asymmetrical columns, inset white chart desk, real photographs with generous negative space. Never make blue a giant gradient. Sensory identity must come from well-cropped source-photo arrangements and original-specific note typography; otherwise it collapses into a corporate research tool. Schibsted's own source describes it as a digital-first UI family informed by printed media. [Schibsted source](https://github.com/schibsted/schibsted-grotesk).

## Mockup acceptance gate

Do not choose a proposal because its screenshot is polished. Require: legible 14–16px actual UI; exact source-photo placement; one original-to-alternatives route visible; obvious comparison affordance; believable white chart/table surface; no giant empty hero; no fake numeric ratings; no automatic italic catchphrase; variation between home and a dense bench view. A successful design must survive the dense bench page, not just the cover.

Recommendation remains **Scent Editions**: compose a distinctive burgundy/lilac/paper discovery front, then give the user's valued data the rigor and daylight it deserves. Use Citrus Shelf's confidence if the preferred proposal needs more personality; do not import its entire palette or a third font family.

## Follow-up: actual A/B/C image review and latest user steering

Viewed `docs/design/proposals/a-register.png`, `b-studio.png`, `c-instrument.png`. The user prefers B and C, rejects the staged homepage photo, wants premium heritage colors with only a little white, and wants alternative selection to update details in place. This steering supersedes the initial recommendation's 60% paper/white balance. Do not preserve an earlier ratio just because it was written down.

### What the images prove

**A:** the most conventional and the least interesting. The arrangement is a familiar split hero with diagrammed products, decorative botanical drawing, and a mini chart. Too many explanatory devices compete in one screen. Its multiple stars, prices and counts turn the index into an untrustworthy marketplace if copied literally. The white-first composition also conflicts with the latest direction. Keep none of its overall composition by default.

**B:** best visual confidence. Strong dark grotesk, tobacco/oxide field, plum data band, clear page-wide divisions, and very simple browse rows make it feel purposeful. It has a sensory mood without hairline serif fragility. **Retain the strong type, warm color architecture, plum plot band, and readable rows.** Remove the staged stone tabletop photograph, its simulated catalog bottles, dramatic shadows, and the oversized campaign hero footprint. A very wide overlapping search is visually strong but must sit fully inside a stable layout and keep its hit area unobstructed at every width. This image is still an advertisement above a directory; the refined version must become a tool sooner.

**C:** best information architecture. The original is immediately legible, alternatives are visible beside it, prices are explicit, and the thin plot explains differences. It gives DupeBench a real purpose. **Retain the compact path from reference to alternatives to decision data.** Remove the enormous wordmark, five competing typography treatments, italic scent paragraphs, long monospaced prices, overly dense rows, and excessive pure white. The apparent scientific neatness should not imply independent testing. The original/alternative block needs sufficient separation so the original is never mistaken for one of the selectable dupes.

**Data warning for all three:** these are visual proposals, not source records. B shows 42/36/28 alternatives that do not match the existing catalog; A implies personal/community scores; C includes retailer numbers and criteria not established by these images. Never transcribe them as facts. Use the real catalog, actual criteria, and local reviews only. A's “Dupebench community” legend must not appear in this browser-local app.

### Refined shared system: heritage color, contemporary scale

Use racing green `#203B33`, oxblood `#4B2534`, tobacco `#B96A43`, parchment `#EDE6D9`, and chalk white in small purposeful places. Green/oxblood are large anchors; parchment is the reading field; tobacco is the main action/accent; white gives occasional search/photo/value areas clarity. Do not put a white card around every item. Do not make both green and oxblood equally dominant inside one dense workspace: select one structural dark, use the other for one bounded section or active detail. The heritage feeling comes from measured color, material warmth and typography, not gold foil borders, crests, monograms, tartan, marble or velvet decoration.

Use bold Hanken/Schibsted-style grotesk for headings, Public Sans 14–16px for utility text, Newsreader Roman sparingly for product names and a very short descriptive line. The heavy heading should own the page, not compete with a decorative logo. Standard wordmark around 28–34px in a 72–80px masthead. Hero headline 64–76px desktop and 42–48px mobile. Prices and product names must remain legible at the actual target viewport; imagegen's apparent pixels do not establish that.

### Exact refinements for the three coordinated mockups

**Home:** one strong tobacco or parchment typographic field, tightly edited original-search prompt, and a genuinely usable index beginning at the fold. Remove campaign imagery, do not merely substitute another artificial photograph. A composition of real product photos can be confined to browse rows or restrained reference tiles. Distinction can come from scale, unusual but disciplined column widths, large original names, green navigation and oxblood chart band. Three labeled original choices are more useful than a decorative ingredient tableau. Show a preview of an actual named original's price study only if its context is clear. Keep the shared palette across routes without reusing the home headline structure everywhere.

**Active-alternative page:** show a compact original-reference header, then 3–5 alternative choices or an appropriate scrolling row. Below sits a clear **active alternative detail** area. The selected card should have a strong oxblood/green edge, visible “Viewing” state, and a title echoed in the detail header. Selecting Ineffable while Musky Oakmoss is active changes the bottle/name/brand, exact price/size/mL, source, evidence, description and personal review below. It does not navigate away. Keep the rail and active selection visible; use stable panel dimensions to avoid the whole page jumping. At the same time offer a separate “Add to compare” checkbox/button per alternative. Active viewing and compare membership are different states; one filled color cannot represent both. Do not nest the compare action inside a card button. The mockup should explicitly draw **Ineffable selected**, a different alternative unchecked, and show the matching Ineffable data below so the behavior is unmistakable. A small shared price plot can remain present across the selection changes, highlighting the active name directly.

Selection behavior should preserve keyboard focus on the choice and announce “Viewing Ineffable details” politely. Use buttons or correctly implemented tabs, not links that visually promise navigation. A 120–160ms detail fade is enough; no carousel sweep or bottle flight. Selection by keyboard must work without precise hovering. Existing filters should not be lost.

**Benches:** small useful title, metric selector with visible active state, original filter, then tall generous rows. In the refined art direction a parchment plotting field inside a green/oxblood frame may replace an all-white chart. Use thin high-contrast light or dark marks according to field; quiet grid lines, 13–14px axis/unit text, 14–16px row labels, exact values 18–22px. Show a checked date and actual result scope. White can be reserved for a price column, tiny source-photo fields, or selected row. The user requested elegant thin graphs, not faint inaccessible ones. Keep data marks at least 2–3px and dots approximately 6px where appropriate, with 44px interactive row targets. A minimum of two real rows and a visible unit/scale must survive on phone. Similarity/longevity/overall use the actual available local scores, otherwise a useful empty state; no beautiful invented rows.

### Final selection rule

The strongest refined proposal will combine **B's assertive type and color mass with C's immediately usable comparison sequence**. Avoid literal collage: choose one grid, one consistent masthead, two main type families plus the restrained product-name role, and explicit state design. The next review must examine a dense bench and selected-alternative view, not just the home cover. Homepage novelty cannot excuse tiny product facts, fake scores, or ambiguous selection controls.

## Final implementation critique: refined home, selection, benches

Viewed the actual `refined-home.png`, `refined-comparison.png`, and `refined-benches.png`. **Proceed with this direction.** The racing-green masthead, tobacco home, oxblood active detail and parchment body now work as one distinctive system. Keep Hanken Grotesk display, Public Sans utility, and occasional Newsreader Roman original names. These are compositional references; actual photos, catalog records, prices, dates and criteria remain authoritative.

### Shared corrections before implementation

1. **One masthead.** The home/benches navigation differs from comparison. Use the same labels, order, 72–80px height and 28–34px wordmark on every route. Proposed order: Find a fragrance / Compare / Benches / Brands / My Bench. Hide the counts below 1280px instead of compressing links. A prominent site search belongs in the page or an accessible search dialog; do not squeeze an extra wide input into this already crowded header.
2. **Retain color planes; simplify imagegen styling.** Flat fills, clean source photos on small white plates, 1px rules. Remove the pervasive soft lighting/grain/gradient haze implicit in these images. Parchment need not simulate textured paper. The strong layout carries the character.
3. **Tobacco contrast needs a functional variant.** White on `#B96A43` calculates to only 4.03:1; parchment on tobacco is 3.25:1. Fine for suitably large headline text but insufficient for ordinary button labels. Use darker action-fill `#A4502D` with white (5.58:1), retaining the agreed tobacco for large home color and accents. Green/white is 12.11:1; parchment/oxblood 10.49:1. Check actual states, not just token pairs.
4. **Catalog facts only.** Remove Byredo/Diptyque from home unless actually in the catalog. Replace “vetted” with “researched” or “indexed.” Do not copy March 2024, rounded imagegen prices, invented review counts, unsupported note claims, or alternate criterion names. Render dates from the existing checked-date field. Name similarity claims according to their evidence, not a generic “Inspired by” for all.
5. **No inexplicable active styling.** A colored left edge or tan row cannot be a decorative highlight: it must represent focus, hover, active viewing, or comparison membership, with a corresponding textual/icon state. Bench third-row orange highlight currently has no stated meaning.

### Home composition

Keep the split search/reference layout. Target a 430–500px hero on wide desktop; do not reproduce an oversized minimum height. The three source-photo rows on the right are functional original shortcuts: entire row clickable, name + house + arrow, visible focus. Give them 110–125px rows, 70–95px photos; avoid making these photos another campaign tableau. Roman names, not italic names. A 60/40 split works only if the left headline wraps into three purposeful lines without orphaned “alternatives.” A 54/46 split is safer at medium desktop.

Keep the narrow oxblood price study. Title and plot context must explicitly identify the original; direct-label all products and exact values. Axis ticks can be reduced to 0 / 0.5 / 1.0 or appropriate real maxima rather than a crowded hundredth grid. Do not crop the unit. Keep a route into that named original. The original index follows immediately; use actual alternative counts alongside each name and 3 columns desktop, 2 tablet, 1 phone. No repeated 85px section headline.

### Active alternative composition and behavior

The refined state correctly depicts Ineffable active with its details below. Keep that clarity. Reduce the original-reference card by roughly one quarter: this is a reference, not a fourth competing option. Avoid four equal poster blocks with huge bottles. Make three alternatives 220–260px high on wide screens, with a distinct smaller original summary above/left. Show selected “Viewing” state and independent “Add to compare” checkbox; at least one mock state should demonstrate that these can differ.

Keep the oxblood detail panel 35–40% of lower width and the chart/personal area 60–65%. Detail panel gets name, brand/reference claim, price/size, explicitly labeled retailer rating, source link and “Add to compare.” A generic button labeled “Compare” is ambiguous: does it add one or navigate? Use “Add to compare” until selected; provide a separate “Open comparison (2)” action for the actual destination.

**Restore the thin chart:** the refined image's “Price per mL” panel became three table rows. Replace its central empty stretch with shared-scale 3px rails, 6px dots and direct prices; retain product labels. Highlight the viewing product using weight + an active marker, not color alone. The title should say “Listed alternatives” if these are not all in the compare selection. Personal criteria should be the actual six criteria, 3 columns × 2 rows rather than six cramped columns. If none rated, one honest “No personal review yet” sentence + “Add my review” is cleaner than six italic “Not rated” cells. Once real scores exist, use the aligned labeled 1–5 marks.

### Benches composition

This is the strongest finished composition. Keep the colored heading strip, grouped market/personal lenses and long aligned price marks. Reduce the title slightly to fit comfortably with a short subtitle; row names, exact price/mL and chart spacing take precedence. Use a text label **“Checked Nov 17, 2026”**, not the calendar-shaped control shown; no date filtering exists. “Sprays only” can be static information on the price bench if oil filtering is not actually supported there.

White photo/action plates should remain small zones around the parchment plotting field. Chart domain/ticks are derived from the actual visible results; prices share the same scale. Use a stable tie order for equal price/mL; do not imply 0.90 is cheaper than another 0.90. Empty personal metrics show a useful route to rating, not the price rows with fabricated scores. The footer CTA “Your experience bench starts…” is effective only for a truly unrated browser; hide/adapt it after reviews exist.

### Concrete responsive rules

- **1280px and wider:** full five-link navigation; optional count line; home 54–58% search / remainder shortcuts; 3-column index; selection reference + 3 alternatives; lower detail/chart 38/62; full bench table with chart and action columns.
- **960–1279px:** remove header counts; reduce content gutters to 32px; home 55/45 and headline 56–64px; original-reference becomes compact full-width summary above a 3-card row. Bench chart retains at least 250px; shrink photo column, not text. If table needs more width, switch layout at its actual content minimum rather than letting names become 10px.
- **640–959px:** 24px gutters; compact navigation; home stacks search field then a row of reference shortcuts; index 2 columns. Alternatives are readable 2-column cards or an explicitly scrollable rail with partly visible next card. Detail/chart stacks, active details first. Bench rows become a consistent two-row layout: identity/price/actions above, full-width common-scale plot below; labels and axes remain available.
- **Below 640px:** 20px gutters, 42–48px home headline, 36–40px page titles, 16px inputs; collapsed navigation with keyboard-accessible menu; original shortcuts become 3 stacked slim rows. Alternative choices display compact photo/name/price in a horizontal rail only if the next item is visibly discoverable and arrow/keyboard controls exist; otherwise vertical list. Selecting updates the panel in place without resetting the rail or focus. Bench chart width spans content; value is direct-labeled, Save/Compare have 44px targets. Keep plot zero/max labels plus appropriate middle tick. No whole-page horizontal overflow.
- **Actual three-product comparison on phone:** one independently scrollable table region, persistent row labels and named columns; never shrink all three columns to illegibility. The ordinary original/selection page remains a separate, comfortable mobile layout.

Implementation acceptance: verify 390px, 768px, 1024px and 1440px; check original search → active alternative switch → add two comparisons → compare → bench filter → save/review/edit. Confirm prices/photos/evidence match the selected item after every switch. This is a focused visual/interaction check, not a request to reopen direction.
