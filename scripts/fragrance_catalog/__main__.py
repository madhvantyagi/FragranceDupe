import argparse
import csv
import json
import re
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlsplit

from .extract import TIERS, catalog_target, classify, dossier_product, feed_product, product_rating
from .expanded import (
    DIRECT_CATALOGS, EXTRA_STORES, PAGE_METADATA, divain_rows, eden_rows, enhanced_feed_product, enrich_metadata,
    montagne_rows,
)
from .sources import FetchError, StoreClient, StorePaused, product_url, shopify_feed, sitemap_products


ROOT = Path(__file__).resolve().parents[2]
RETAILERS = ("dossier", "oakcha", "scentra", "alt", "alexandria", "oil-perfumery", "dua", *EXTRA_STORES)
FIELDS = [
    "brand_id", "company", "product_name", "format", "inspired_by", "compared_to", "mapping_type",
    "mapping_source_url", "inspiration_evidence", "original_id",
    "target_version", *TIERS, "image_url", "vendor_rating", "vendor_count", "rating_method", "rating_checked_at",
    "product_url", "size_variant_urls", "data_source_url", "notes_source_url", "image_source_url",
    "product_source_type", "checked_at", "seller_product_id", "metadata_gaps", "source_qualification", "review_reason",
]
COVERAGE_FIELDS = ["company", "brand_id", "coverage", "products", "brand_declared", "reported_comparisons",
                   "with_notes", "with_bottle_photo", "with_rating_and_count", "source", "coverage_limit"]
WATCHLIST = {
    "arabiyat-prestige": "Arabiyat Prestige",
    "copycat-fragrances": "Copycat Fragrances",
    "dumont": "Dumont Paris",
    "eclat": "ÉCLAT",
    "emper": "Emper / Le Chameau",
    "fragrances-oil": "Fragrances Oil",
    "generic-perfumes": "Generic Perfumes",
    "la-rive": "La Rive",
    "milton-lloyd": "Milton-Lloyd",
    "swiss-arabian": "Swiss Arabian",
    "twist": "Twist",
}


def repo_data(name):
    return json.loads((ROOT / "src/data" / f"{name}.json").read_text(encoding="utf-8"))


def group_oakcha_sizes(rows):
    base_rows = {(row["product_name"].casefold(), row["inspired_by"].casefold(), row["format"]): row
                 for row in rows if not row["review_reason"]}
    variants = set()
    for row in rows:
        match = re.fullmatch(r"(.+?)\s*[-–]\s*\d+\s*ml", row["product_name"], flags=re.I)
        if not match or row["review_reason"]:
            continue
        parent = base_rows.get((match[1].casefold(), row["inspired_by"].casefold(), row["format"]))
        if parent and all(row[tier] == parent[tier] for tier in TIERS):
            parent["size_variant_urls"] = " | ".join(filter(None, [parent.get("size_variant_urls"), row["product_url"]]))
            variants.add(row["product_url"])
    return [row for row in rows if row["product_url"] not in variants], len(variants)


def rows_for_store(brand, args, originals, seeds, rejections):
    store = brand["id"]
    cache = args.cache / store
    cache.mkdir(parents=True, exist_ok=True)
    rows = []
    errors = []
    discovered = 0
    skipped = 0
    metadata_checked = 0
    try:
        client = StoreClient(brand["url"].rstrip("/"), cache, args.cache_hours, args.delay, args.offline)
    except FetchError as error:
        return rows, {"discovered": 0, "errors": [(brand["url"], str(error))]}

    if store == "dossier":
        for url in sitemap_products(client, errors):
            discovered += 1
            try:
                body, timestamp = client.get(url)
            except FetchError as error:
                errors.append((url, str(error)))
                if isinstance(error, StorePaused):
                    break
                continue
            row = dossier_product(body, url)
            if row:
                if row.get("rating_method"):
                    row["rating_checked_at"] = timestamp
                rows.append({**row, "product_url": url, "data_source_url": url, "checked_at": timestamp})
            else:
                skipped += 1
    elif store in DIRECT_CATALOGS:
        try:
            if store == "montagne":
                rows.extend(montagne_rows(client))
            elif store == "eden":
                rows.extend(eden_rows(client, args.max_pages))
            else:
                rows.extend(divain_rows(client))
        except (FetchError, TypeError, ValueError, KeyError) as error:
            errors.append((brand["url"], str(error)))
        discovered = len(rows)
    else:
        parse_product = enhanced_feed_product if store in EXTRA_STORES else feed_product
        for url, product, feed_url, timestamp in shopify_feed(client, args.max_pages, errors,
                                                             page_size=100 if store == "perfume-parlour" else 250):
            discovered += 1
            row = parse_product(product, store, url)
            if row:
                rows.append({**row, "product_url": url, "data_source_url": feed_url, "checked_at": timestamp})
            else:
                skipped += 1

    if store in PAGE_METADATA:
        metadata_checked = enrich_metadata(client, store, rows, args.metadata_per_store, errors)

    for row in rows:
        original_id, version = catalog_target(row["inspired_by"], originals)
        row.update(brand_id=store, company=brand["name"], original_id=original_id, target_version=version)
        if row["inspired_by"]:
            row["mapping_type"] = "brand"
            row.setdefault("mapping_source_url", row["data_source_url"])
        if any(row[tier] for tier in TIERS):
            row.setdefault("notes_source_url", row["data_source_url"])
        if row["image_url"]:
            row.setdefault("image_source_url", row["product_url"] if store == "divain-us" else row["data_source_url"])
        row["review_reason"] = classify(row, originals)
        decision = rejections.get(row["product_url"])
        if decision and decision["evidence"] == row["inspiration_evidence"]:
            row["review_reason"] = decision["reason"]

    variant_count = 0
    if store == "oakcha":
        rows, variant_count = group_oakcha_sizes(rows)

    if store not in {"dossier", "montagne", *PAGE_METADATA}:
        eligible = sorted((row for row in rows if not row["review_reason"]), key=lambda row: (
            row["product_url"] not in seeds, not row["original_id"], row["format"] == "oil",
        ))
        selected = eligible if args.all_ratings else eligible[:args.ratings_per_store]
        rating_misses = 0
        rating_checked = 0
        for row in selected:
            url = row["product_url"]
            try:
                body, timestamp = client.get(url)
            except FetchError as error:
                if not args.offline:
                    errors.append((url, str(error)))
                if isinstance(error, StorePaused):
                    break
                continue
            rating_checked += 1
            rating, count, method = product_rating(body, url, row["seller_product_id"], row["product_name"])
            if method:
                row.update(vendor_rating=rating, vendor_count=count, rating_method=method, rating_checked_at=timestamp)
            else:
                rating_misses += 1
    else:
        rating_checked = len(rows) if store in {"dossier", "eden"} else metadata_checked
        selected = rows if rating_checked else []
        rating_misses = rating_checked - sum(bool(row.get("rating_method")) for row in rows)

    reasons = Counter(row["review_reason"] for row in rows if row["review_reason"])
    accepted = [row for row in rows if not row["review_reason"]]
    summary = {
        "discovered": discovered, "excluded_non_products": skipped, "grouped_size_variants": variant_count,
        "catalog_rows": len(accepted),
        "catalog_with_rating": sum(bool(row.get("rating_method")) for row in accepted),
        "review_reasons": dict(reasons), "rating_pages_selected": len(selected),
        "rating_pages_checked": rating_checked,
        "rating_pages_without_verified_rating": rating_misses,
        "metadata_pages_checked": metadata_checked,
        "http_requests": client.requests, "cache_hits": client.cache_hits, "errors": errors,
    }
    print(f"{store}: {len(accepted)} catalog rows, {sum(reasons.values())} held, {summary['catalog_with_rating']} rated", flush=True)
    return rows, summary


def https_link(url):
    if not isinstance(url, str):
        return False
    parts = urlsplit(url)
    return parts.scheme == "https" and bool(parts.hostname) and not parts.username


def curated_rows(path, originals):
    if not path.is_file():
        return []
    rows = []
    for entry in json.loads(path.read_text(encoding="utf-8")):
        required = ("brand_id", "company", "product_name", "inspired_by", "inspiration_evidence")
        if not all(isinstance(entry.get(key), str) and entry[key].strip() for key in required):
            raise ValueError("incomplete curated catalog entry")
        mapping = entry["mapping_type"]
        if mapping not in {"brand", "reported"} or not all(https_link(entry.get(key)) for key in ("product_url", "mapping_source_url")):
            raise ValueError(f"invalid curated evidence for {entry['product_name']}")
        target = entry["inspired_by"]
        original_id, version = catalog_target(target, originals)
        notes = entry.get("fragrance_notes", {})
        photo = entry.get("image_url", "")
        if photo and not https_link(photo):
            raise ValueError(f"invalid curated image for {entry['product_name']}")
        row = {key: value for key, value in entry.items() if key in FIELDS}
        row.update(
            inspired_by=target if mapping == "brand" else "", compared_to=target if mapping == "reported" else "",
            original_id=original_id, target_version=version, format=entry.get("format", "spray"),
            data_source_url=entry["product_url"], image_source_url=entry.get("image_source_url", entry["product_url"]) if photo else "",
            product_source_type=entry.get("product_source_type", "brand_store"),
            **{"top_notes": " | ".join(notes.get("top", [])), "heart_notes": " | ".join(notes.get("heart", [])),
               "base_notes": " | ".join(notes.get("base", [])), "unranked_notes": " | ".join(notes.get("unranked", []))},
        )
        missing = []
        if not photo:
            missing.append("photo")
        if not any(row[tier] for tier in TIERS):
            missing.append("notes")
        row.update(metadata_gaps=" | ".join(missing), source_qualification=entry.get("notes", ""), review_reason="")
        rows.append(row)
    return rows


def safe_cell(value):
    # Keep seller-controlled text inert when opening the CSV in a spreadsheet.
    if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")):
        return "'" + value
    return value


def write_csv(path, rows, fields=FIELDS):
    temp = path.with_suffix(".tmp")
    with temp.open("w", encoding="utf-8-sig", newline="") as output:
        writer = csv.DictWriter(output, fieldnames=fields)
        writer.writeheader()
        for row in rows:
            writer.writerow({key: safe_cell(row.get(key)) for key in fields})
    temp.replace(path)


def coverage_rows(accepted, summary, brands, full_run):
    rows_by_brand = {key: [] for key in summary}
    for row in accepted:
        rows_by_brand.setdefault(row["brand_id"], []).append(row)
    limits = {
        "divain-us": "Published US index only. Other markets and unlisted numbers are outside this snapshot.",
        "eden": "Numbered inspired perfumes with extractable notes. Product-page lookup budget limits depth.",
        "essence-vault": "Numbered Eau de Parfum listings with extractable note tiers. Product-page lookup budget limits depth.",
        "perfume-parlour": "Own numbered fragrances only. Express duplicates and other houses stocked by the retailer are omitted.",
    }
    for brand_id, rows in rows_by_brand.items():
        report = summary[brand_id]
        brand = brands.get(brand_id, {})
        curated = report.get("source") == "curated"
        coverage = "selected_products" if curated else "storefront_snapshot"
        if not rows:
            coverage = "no_publishable_rows"
        limit = ("Individually sourced examples. Remaining products need product-level comparison evidence." if curated
                 else limits.get(brand_id, "Public source snapshot of listings with extractable photos, notes and named targets."))
        if report.get("errors"):
            limit += " The latest run logged a crawl error. See run-summary.json."
        yield {
            "brand_id": brand_id, "company": brand.get("name") or (rows[0]["company"] if rows else brand_id),
            "coverage": coverage, "products": len(rows),
            "brand_declared": sum(row["mapping_type"] == "brand" for row in rows),
            "reported_comparisons": sum(row["mapping_type"] == "reported" for row in rows),
            "with_notes": sum(any(row.get(tier) for tier in TIERS) for row in rows),
            "with_bottle_photo": sum(bool(row.get("image_url")) for row in rows),
            "with_rating_and_count": sum(bool(row.get("rating_method")) for row in rows),
            "source": brand.get("url") or (rows[0]["product_url"] if rows else ""), "coverage_limit": limit,
        }
    if full_run:
        for key, company in WATCHLIST.items():
            if key not in rows_by_brand:
                yield {
                    "company": company, "brand_id": key, "coverage": "needs_verified_product_pair",
                    "products": 0, "coverage_limit": "Coverage candidate. Exact product and named comparison are pending verification.",
                }


def main():
    parser = argparse.ArgumentParser(description="Build Dube’s local fragrance catalog from public retailer listings.")
    parser.add_argument("--stores", nargs="+", choices=RETAILERS, default=RETAILERS)
    parser.add_argument("--out", type=Path, default=ROOT / "artifacts/fragrance-catalog")
    parser.add_argument("--cache", type=Path, default=ROOT / ".local-data/fragrance-cache")
    parser.add_argument("--cache-hours", type=float, default=24.0, help="Maximum age for cached retailer responses.")
    parser.add_argument("--delay", type=float, default=1.0, help="Seconds between requests to the same retailer (minimum 1).")
    parser.add_argument("--max-pages", type=int, default=40, help="Maximum public feed pages per retailer.")
    parser.add_argument("--ratings-per-store", type=int, default=35, help="Product page lookups per feed-based shop.")
    parser.add_argument("--metadata-per-store", type=int, default=175, help="Product page lookups for brands with details outside the feed.")
    parser.add_argument("--all-ratings", action="store_true", help="Look up ratings for every accepted product.")
    parser.add_argument("--offline", action="store_true", help="Rebuild exclusively from cached retailer responses.")
    parser.add_argument("--curated", type=Path, default=Path(__file__).with_name("curated-comparisons.json"),
                        help="Exact product comparisons separately reviewed against named sources.")
    parser.add_argument("--review-decisions", type=Path, help="JSON mapping product URLs to evidence and rejection reasons.")
    args = parser.parse_args()
    if args.cache_hours < 0 or args.delay < 1 or args.max_pages < 1 or min(args.ratings_per_store, args.metadata_per_store) < 0:
        parser.error("cache age and page budgets must be nonnegative, and delay and max-pages must be at least 1")

    originals = repo_data("originals")
    brands = {brand["id"]: brand for brand in repo_data("brands")}
    brands.update({key: {"id": key, "name": name, "url": url} for key, (name, url) in EXTRA_STORES.items()})
    seeds = {store: set() for store in RETAILERS}
    for item in repo_data("products-core") + repo_data("products-extra"):
        store = item["brandId"]
        if store in seeds:
            url = product_url(item["sourceUrl"], brands[store]["url"].rstrip("/"))
            if url:
                seeds[store].add(url)
    decisions = {}
    if args.review_decisions:
        decisions = json.loads(args.review_decisions.read_text(encoding="utf-8"))
        if not isinstance(decisions, dict) or any(
            not isinstance(value, dict) or not isinstance(value.get("evidence"), str)
            or not isinstance(value.get("reason"), str) or not value["reason"].strip()
            for value in decisions.values()
        ):
            parser.error("each review decision needs a string evidence and a non-empty string reason")
    stores = list(dict.fromkeys(args.stores))
    full_run = set(stores) == set(RETAILERS)
    with ThreadPoolExecutor(max_workers=min(len(stores), 8)) as pool:
        jobs = {store: pool.submit(rows_for_store, brands[store], args, originals, seeds[store], decisions)
                for store in stores}
        batches = {store: job.result() for store, job in jobs.items()}
    rows = [row for batch, _ in batches.values() for row in batch]
    summary = {store: report for store, (_, report) in batches.items()}
    if full_run:
        seen = {row["product_url"] for row in rows}
        for row in curated_rows(args.curated, originals):
            if row["product_url"] in seen:
                continue
            rows.append(row)
            seen.add(row["product_url"])
            counters = summary.setdefault(row["brand_id"], {"source": "curated", "catalog_rows": 0, "catalog_with_rating": 0,
                                                            "missing_metadata_rows": 0, "errors": []})
            counters["catalog_rows"] += 1
            counters["missing_metadata_rows"] += bool(row["metadata_gaps"])
    rows.sort(key=lambda row: (row["company"].casefold(), row["product_name"].casefold(), row["product_url"]))
    accepted = [row for row in rows if not row["review_reason"]]
    args.out.mkdir(parents=True, exist_ok=True)
    write_csv(args.out / "fragrance-catalog.csv", accepted)
    write_csv(args.out / "review-queue.csv", (row for row in rows if row["review_reason"]))
    coverage = coverage_rows(accepted, summary, brands, full_run)
    write_csv(args.out / "brand-coverage.csv", sorted(coverage, key=lambda row: row["company"].casefold()), COVERAGE_FIELDS)
    temp = args.out / "run-summary.tmp"
    temp.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    temp.replace(args.out / "run-summary.json")
    print(f"{len(accepted)} catalog rows written to {args.out.resolve()}", flush=True)
    return 0 if accepted else 1


if __name__ == "__main__":
    raise SystemExit(main())
