"""Check the catalog against retailer inventories and probe a bounded set of direct links."""
import argparse
import csv
import gzip
import hashlib
import json
import re
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from html import unescape
from pathlib import Path
from urllib.parse import urldefrag, urlsplit

from bs4 import BeautifulSoup

from .__main__ import EXTRA_STORES, RETAILERS, ROOT, https_link, repo_data, write_csv
from .expanded import divain_rows, eden_rows, montagne_rows
from .extract import TIERS, image_url
from .sources import FetchError, StoreClient, shopify_feed, sitemap_products


AUDIT_FIELDS = ("brand_id", "product_name", "product_url", "snapshot_identity", "snapshot_photo", "live_inventory")
LINK_FIELDS = ("kind", "url", "requested_for", "outcome", "detail")


def read_csv(path):
    with path.open(encoding="utf-8-sig", newline="") as file:
        return list(csv.DictReader(file))


def retailer_urls():
    urls = {row["id"]: row["url"].rstrip("/") for row in repo_data("brands") if row["id"] in RETAILERS}
    urls.update({store: url for store, (_, url) in EXTRA_STORES.items()})
    return urls


def inventory(store, base, cache, *, offline, hours=0):
    errors = []
    items = {}
    folder = cache / store
    folder.mkdir(parents=True, exist_ok=True)
    try:
        client = StoreClient(base, folder, hours, 1, offline=offline)
        if store == "dossier":
            items = {url: ("", "", "") for url in sitemap_products(client, errors)}
        elif store in {"montagne", "eden", "divain-us"}:
            rows = {"montagne": montagne_rows, "eden": lambda client: eden_rows(client, 40), "divain-us": divain_rows}
            items = {row["product_url"]: (str(row["seller_product_id"]), row["image_url"], row["data_source_url"])
                     for row in rows[store](client)}
        else:
            page_size = 100 if store == "perfume-parlour" else 250
            items = {url: (str(product.get("id") or ""), image_url(product.get("images"), url), source)
                     for url, product, source, _ in shopify_feed(client, 40, errors, page_size=page_size)}
    except (FetchError, TypeError, ValueError, KeyError) as error:
        errors.append((base, str(error)))
    return items, errors


def snapshot_photo(row, item, cache):
    if not row["image_url"]:
        return "missing_photo"
    if not item:
        return "not_checked"
    if item[1]:
        return "matches_source" if row["image_url"] == item[1] else "different_from_source"
    folder = cache / row["brand_id"]
    try:
        file = folder / (hashlib.sha256(row["product_url"].encode()).hexdigest() + ".gz")
        with gzip.open(file, "rb") as raw:
            # URLs may occur in script values, attributes, or structured product data.
            body = raw.read().decode(errors="replace")
    except OSError:
        return "photo_source_unavailable"
    body = unescape(body).replace("\\/", "/").replace("\\u0026", "&")
    path = urlsplit(row["image_url"]).path
    return "matches_source" if path in body else "different_from_source"


def row_inventory_result(row, snapshots, current, cache):
    store = row["brand_id"]
    url = row["product_url"]
    if store not in snapshots:
        return {**row, "snapshot_identity": "curated_source", "snapshot_photo": snapshot_photo(row, None, cache),
                "live_inventory": "direct_probe"}
    old, old_errors = snapshots[store]
    item = old.get(url)
    if not item:
        identity = "snapshot_unavailable" if old_errors else "missing_from_snapshot"
    elif item[0] and item[0] != row["seller_product_id"]:
        identity = "different_seller_id"
    else:
        identity = "matches_source"
    if store not in current:
        live = "not_checked"
    else:
        fresh, errors = current[store]
        candidate = fresh.get(url)
        if candidate:
            live = "confirmed" if not candidate[0] or candidate[0] == row["seller_product_id"] else "different_seller_id"
        else:
            live = "inventory_incomplete" if errors else "missing_from_live_inventory"
    return {**row, "snapshot_identity": identity, "snapshot_photo": snapshot_photo(row, item, cache), "live_inventory": live}


def sample_requests(rows, store_ids, count):
    by_store = defaultdict(list)
    for row in rows:
        by_store[row["brand_id"]].append(row)
    selected = {}
    for brand, group in by_store.items():
        group.sort(key=lambda row: hashlib.sha256(row["product_url"].encode()).digest())
        selected[brand] = group if brand not in store_ids else group[:count]
        if len(group) > count and brand in store_ids:
            rated = next((row for row in group[count:] if row["rating_method"]), None)
            if rated:
                selected[brand].append(rated)

    links = defaultdict(set)
    for brand, group in selected.items():
        for row in group:
            for kind, field in (("product", "product_url"), ("image", "image_url"), ("mapping", "mapping_source_url"),
                                ("notes", "notes_source_url")):
                if brand in store_ids and kind in {"mapping", "notes"}:
                    continue
                url = row[field]
                if https_link(url):
                    links[kind, urldefrag(url)[0]].add(brand)
    return links


def link_outcome(body, kind):
    images = (b"\xff\xd8\xff", b"\x89PNG", b"GIF87a", b"GIF89a")
    if kind == "image":
        is_image = body.startswith(images) or body[4:12] in (b"ftypavif", b"ftypheic") or (
            body.startswith(b"RIFF") and body[8:12] == b"WEBP"
        )
        return ("reachable", "image header matched") if is_image else ("unexpected_response", "no supported image header")
    if kind in {"mapping", "notes"} and body.startswith(b"%PDF"):
        return "reachable", "PDF"
    soup = BeautifulSoup(body, "html.parser")
    title = " ".join(soup.title.get_text(strip=True).split()) if soup.title else ""
    if re.search(r"(?i)(?:\b404\b|page not found|access denied|just a moment|captcha)", title):
        return "unverified_page", title
    if not title:
        return "unverified_page", "response lacked a page title"
    return "reachable", title


def probe_links(requests, cache, hours=0):
    by_origin = defaultdict(list)
    for (kind, url), brands in requests.items():
        parts = urlsplit(url)
        by_origin[f"{parts.scheme}://{parts.netloc}"].append((kind, url, brands))

    def probe_origin(origin, batch):
        folder = cache / "direct" / hashlib.sha256(origin.encode()).hexdigest()
        folder.mkdir(parents=True, exist_ok=True)
        client = None
        client_error = ""
        try:
            client = StoreClient(origin, folder, hours, 1)
        except FetchError as error:
            client_error = str(error)
        saved = {}
        findings = []
        for kind, url, brands in batch:
            try:
                if not client:
                    raise FetchError(client_error)
                if url not in saved:
                    body, _ = client.get(url)
                    saved[url] = body
                outcome, detail = link_outcome(saved[url], kind)
            except FetchError as error:
                detail = str(error)
                outcome = "missing_http" if detail in {"HTTP 404", "HTTP 410"} else "unverified_request"
            findings.append(dict(kind=kind, url=url, requested_for=" | ".join(sorted(brands)), outcome=outcome, detail=detail))
        return findings

    with ThreadPoolExecutor(max_workers=16) as pool:
        jobs = [pool.submit(probe_origin, origin, batch) for origin, batch in sorted(by_origin.items())]
        return [row for job in jobs for row in job.result()]


def audit_rows(rows):
    counts = Counter(row["product_url"] for row in rows)
    violations = []
    for row in rows:
        checks = [("duplicate_product_url", counts[row["product_url"]] > 1),
                  ("invalid_product_url", not https_link(row["product_url"])),
                  ("invalid_image_url", bool(row["image_url"]) and not https_link(row["image_url"])),
                  ("invalid_mapping_source", not https_link(row["mapping_source_url"])),
                  ("missing_rating_source_date", bool(row["rating_method"]) and not row["rating_checked_at"]),
                  ("incomplete_rating_pair", len({bool(row[key]) for key in ("vendor_rating", "vendor_count", "rating_method")}) > 1),
                  ("unknown_mapping_type", row["mapping_type"] not in {"brand", "reported"}),
                  ("inspiration_column_mismatch", bool(row["inspired_by"]) != (row["mapping_type"] == "brand") or
                   bool(row["compared_to"]) != (row["mapping_type"] == "reported")),
                  ("notes_without_source", any(row[key] for key in TIERS) and not https_link(row["notes_source_url"]))]
        if row["vendor_rating"] and row["vendor_count"]:
            try:
                valid = 0 < float(row["vendor_rating"]) <= 5 and int(row["vendor_count"]) > 0
            except ValueError:
                valid = False
            checks.append(("invalid_rating_value", not valid))
        violations.extend((row["product_url"], issue) for issue, failed in checks if failed)
    return violations


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--catalog", type=Path, default=ROOT / "artifacts/fragrance-catalog/fragrance-catalog.csv")
    parser.add_argument("--cache", type=Path, default=ROOT / ".local-data/fragrance-cache")
    parser.add_argument("--live-cache", type=Path, default=ROOT / ".local-data/fragrance-audit")
    parser.add_argument("--out", type=Path, default=ROOT / "artifacts/fragrance-catalog/audit")
    parser.add_argument("--live", action="store_true", help="Refresh public inventories and probe direct links.")
    parser.add_argument("--reuse-live-cache", action="store_true", help="Reuse successful live responses for 24 hours.")
    parser.add_argument("--sample", type=int, default=3, help="Direct product and photo sample per storefront, plus one rated row.")
    args = parser.parse_args()
    if args.sample < 0:
        parser.error("--sample must be non-negative")

    rows = read_csv(args.catalog)
    bases = retailer_urls()
    hours = 24 if args.reuse_live_cache else 0
    with ThreadPoolExecutor(max_workers=12) as pool:
        jobs = {store: pool.submit(inventory, store, base, args.live_cache, offline=False, hours=hours)
                for store, base in bases.items()} if args.live else {}
        snapshots = {store: inventory(store, base, args.cache, offline=True) for store, base in bases.items()}
        current = {store: job.result() for store, job in jobs.items()}
    assessed = [row_inventory_result(row, snapshots, current, args.cache) for row in rows]
    violations = audit_rows(rows)
    args.out.mkdir(parents=True, exist_ok=True)
    write_csv(args.out / "row-source-checks.csv", assessed, AUDIT_FIELDS)
    summary = {"rows": len(rows), "row_violations": violations,
               **{key: dict(Counter(row[key] for row in assessed)) for key in AUDIT_FIELDS[3:]},
               "snapshot_errors": {key: value[1] for key, value in snapshots.items() if value[1]},
               "live_inventory_errors": {key: value[1] for key, value in current.items() if value[1]}}
    print(json.dumps(summary, indent=2), flush=True)
    if args.live:
        print("Checking direct product, image and evidence links", flush=True)
        probes = probe_links(sample_requests(rows, bases, args.sample), args.live_cache, hours=hours)
        write_csv(args.out / "direct-link-checks.csv", probes, LINK_FIELDS)
        summary["link_outcomes"] = {
            kind: dict(Counter(row["outcome"] for row in probes if row["kind"] == kind))
            for kind in sorted({row["kind"] for row in probes})
        }
    (args.out / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {args.out}", flush=True)


if __name__ == "__main__":
    main()
