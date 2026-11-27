# Dube fragrance catalog scraper

The scraper collects public storefront listings and individually sourced comparisons. The supported storefronts include Dossier, Oakcha, Scentra, ALT. Fragrances, Alexandria Fragrances, Oil Perfumery, DUA Fragrances, Montagne Parfums, Perfume Parlour, The Essence Vault, Chez Pierre, Scentual Obsessions, Mod Fragrances, Eternal Perfume Oils, Eden Perfumes and DIVAIN's US site. Run from the repository root with Python 3.14 or later.

~~~sh
python3 -m venv .fragrance-venv
.fragrance-venv/bin/python -m pip install -r scripts/fragrance_catalog/requirements.txt
.fragrance-venv/bin/python -m scripts.fragrance_catalog
~~~

## Output

| File | Use |
| --- | --- |
| artifacts/fragrance-catalog/fragrance-catalog.csv | Accepted product listings with the named inspiration or reported comparison, evidence links, notes, bottle photo and available retailer review data. Opens in Excel. |
| artifacts/fragrance-catalog/brand-coverage.csv | Storefront snapshots, individually sourced examples, brands still needing evidence and per-brand field coverage. |
| artifacts/fragrance-catalog/review-queue.csv | Products held for missing or unclear inspiration, blends, missing image or notes that the parser could not extract. Includes the source for follow-up. |
| artifacts/fragrance-catalog/run-summary.json | Per-retailer counts, cache use and request failures. Inspect errors before treating any result as a complete refresh. |

`inspired_by` is reserved for brand-declared inspirations. `compared_to` contains reported comparisons from editorial, retailer or reviewer sources. `mapping_type` and `mapping_source_url` identify the relationship and where it was established. `original_id` links to an existing Dube original when the name matches. `target_version` records an explicit concentration from the target wording. Names of flankers stay in the target text.

Notes are separated by ` | `. `unranked_notes` holds the seller's notes when the source gives a single list. The photo column contains the retailer's URL. Oakcha listings with identical target and notes and a separately listed bottle size are grouped under the base listing, with alternate links in `size_variant_urls`. Spray and roll-on products have their own rows.

`vendor_rating` is out of five. `rating_method` identifies the source and whether `vendor_count` counts reviews or ratings. A blank rating pair means this crawl did not verify a product-level aggregate. `rating_checked_at` and `checked_at` identify when the corresponding data was checked. For individually sourced comparisons, `metadata_gaps` shows which notes or photos still need verification and `source_qualification` records any known ambiguity.

## Refresh and review

- The default run checks up to 35 product pages for ratings per eligible Shopify storefront and prioritizes existing Dube products and matches. Use `--ratings-per-store 0` to skip these extra ratings-only lookups, or `--all-ratings` to remove that limit. Storefronts that need product pages for notes or inspiration use the separate `--metadata-per-store` cap.
- `--stores oakcha scentra` limits the crawl to selected storefronts. A full-store run also reads the individually reviewed comparisons in `scripts/fragrance_catalog/curated-comparisons.json`. Use `--out /path/to/folder` to keep snapshots separate.
- HTTP responses are cached for 24 hours in `.local-data/fragrance-cache`. Use `--offline --all-ratings` to rebuild from cached responses and retain any ratings previously fetched. The script checks robots rules, spaces requests to each host, and stops live requests to a host on an access or rate-limit response.
- Use GPT-6.1 Terra with high reasoning for independent review. Give it the seller evidence with flagged rows and storefront samples. The scraper requires no model API calls.
- The first review's source-backed corrections are stored alongside the extractor in the reviewed-sources JSON. Each applies only while its supporting words are present in the vendor data.
- To carry a source-backed rejection into future runs, pass `--review-decisions path/to/decisions.json`. Each entry uses the exact product URL as the key and an object with `evidence` copied from `inspiration_evidence` and a brief `reason`. The decision applies only while that evidence still matches.

Run the parser regression tests with:

~~~sh
.fragrance-venv/bin/python -m unittest discover -s tests -p test_fragrance_catalog.py
~~~

## Audit a snapshot

~~~sh
.fragrance-venv/bin/python -m scripts.fragrance_catalog.audit --live --sample 4
~~~

The audit checks every published row's URL, evidence references and rating fields. It matches storefront rows to their cached seller IDs and photo URLs. The live pass verifies inventory membership, probes a product and photo sample from each storefront, and checks all individually curated links. It writes per-row and direct-link results into the catalog's audit folder. HTTP access restrictions are recorded separately from confirmed missing links. Use the sample size to control direct request volume.
