"""Prepare a private, reproducible staging import from the audited Dube snapshot."""
import argparse
import csv
import hashlib
import json
from collections import Counter
from datetime import date, datetime
from pathlib import Path
from urllib.parse import urlsplit


ROOT = Path(__file__).resolve().parents[2]
TIERS = ("top_notes", "heart_notes", "base_notes", "unranked_notes")
EVIDENCE = (
    "mapping_source_url", "inspiration_evidence", "data_source_url", "notes_source_url", "image_source_url",
    "product_source_type", "metadata_gaps", "source_qualification",
)


def json_file(path):
    return json.loads(path.read_text(encoding="utf-8"))


def csv_file(path):
    with path.open(encoding="utf-8-sig", newline="") as source:
        return list(csv.DictReader(source))


def date_fields(value):
    if len(value) == 10:
        return date.fromisoformat(value).isoformat(), None
    instant = datetime.fromisoformat(value)
    if instant.tzinfo is None:
        raise ValueError(f"Missing timezone in source timestamp {value}")
    return instant.date().isoformat(), instant.isoformat()


def parts(value):
    return [piece.strip() for piece in value.split(" | ") if piece.strip()]


def listing_payload(row):
    relationship = row["mapping_type"]
    target = {"brand": row["inspired_by"], "reported": row["compared_to"]}.get(relationship)
    if not target or row["review_reason"] or bool(row["inspired_by"]) == bool(row["compared_to"]):
        raise ValueError(f"Row is not an accepted listing: {row['product_url']}")
    seller_id = row["seller_product_id"] or None
    source_day, source_instant = date_fields(row["checked_at"])
    review_fields = [row[key] for key in ("vendor_rating", "vendor_count", "rating_method", "rating_checked_at")]
    if any(review_fields) and not all(review_fields):
        raise ValueError(f"Incomplete retailer rating: {row['product_url']}")
    if all(review_fields) and date_fields(row["rating_checked_at"])[1] is None:
        raise ValueError(f"Rating is missing a timestamp: {row['product_url']}")
    evidence = {key: row[key] for key in EVIDENCE if row[key]}
    evidence["size_variant_urls"] = parts(row["size_variant_urls"])
    return {
        "brand_id": row["brand_id"], "source_key": "seller:" + seller_id if seller_id else "url:" + row["product_url"],
        "seller_product_id": seller_id, "name": row["product_name"], "format": row["format"],
        "original_id": row["original_id"] or None, "target_label": target,
        "target_version": row["target_version"] or None, "mapping_kind": relationship,
        **{key: parts(row[key]) for key in TIERS},
        "product_url": row["product_url"], "image_url": row["image_url"] or None,
        "vendor_rating": row["vendor_rating"] or None,
        "vendor_count": int(row["vendor_count"]) if row["vendor_count"] else None,
        "rating_method": row["rating_method"] or None, "rating_checked_at": row["rating_checked_at"] or None,
        "source_checked_on": source_day, "source_checked_at": source_instant, "evidence": evidence,
    }


def original_payload(row):
    payload = row.copy()
    payload["product_url"] = payload.pop("sourceUrl")
    payload["image_url"] = payload.pop("image")
    return payload


def archive(kind, rows, title):
    for i, payload in enumerate(rows, 1):
        yield "archive", {"kind": kind, "record_key": str(i), "title": title(payload), "payload": payload}


def audited_rows(directory):
    rows = csv_file(directory / "fragrance-catalog.csv")
    summary = json_file(directory / "audit/summary.json")
    checks = csv_file(directory / "audit/row-source-checks.csv")
    row_keys = {(row["brand_id"], row["product_url"]) for row in rows}
    audit_keys = {(row["brand_id"], row["product_url"]) for row in checks
                  if row["live_inventory"] in {"confirmed", "direct_probe"}}
    if (not rows or len(rows) != summary["rows"] or len(row_keys) != len(rows) or row_keys != audit_keys
            or summary["row_violations"] or summary["snapshot_errors"] or summary["live_inventory_errors"]):
        raise ValueError("This catalog does not match its successful source audit")
    return rows


def records(directory, source_data, cache=ROOT / ".local-data/fragrance-cache"):
    from .identify_originals import build, resolution_evidence

    rows = audited_rows(directory)
    brands = {}
    known_brands = {row["id"]: row for row in json_file(source_data / "brands.json")}
    originals, links = build(directory, cache, source_data=source_data, rows=rows)
    matches = {(row["brand_id"], row["source_key"]): row for row in links}
    for row in rows:
        brand_id = row["brand_id"]
        website = known_brands.get(brand_id, {}).get("url")
        if not website and row["product_source_type"] != "retailer":
            url = urlsplit(row["product_url"])
            website = f"{url.scheme}://{url.netloc}"
        if brand_id in brands:
            if row["company"] != brands[brand_id]["name"]:
                raise ValueError(f"Conflicting company label for {brand_id}")
            continue
        brands[brand_id] = {"id": brand_id, "name": row["company"], "website_url": website}
    listings = [listing_payload(row) for row in rows]
    if len({(row["brand_id"], row["source_key"]) for row in listings}) != len(listings):
        raise ValueError("Duplicate listing source identity")
    for listing in listings:
        match = matches[listing["brand_id"], listing["source_key"]]
        listing["original_id"] = match["original_id"]
        listing["target_version"] = match["target_version"]
        listing["evidence"]["original_resolution"] = resolution_evidence(match)
    yield from (("brand", brand) for _, brand in sorted(brands.items()))
    yield from (("original", original) for original in originals)
    yield from (("listing", row) for row in listings)
    yield from archive("source_listing", rows, lambda row: row["product_name"])
    yield from archive("review", csv_file(directory / "review-queue.csv"), lambda row: row["product_name"])
    yield from archive("brand_coverage", csv_file(directory / "brand-coverage.csv"), lambda row: row["company"])
    yield from archive("brand_profile", known_brands.values(), lambda row: row["name"])
    frontend = json_file(source_data / "products-core.json") + json_file(source_data / "products-extra.json")
    yield from archive("frontend_listing", frontend, lambda row: row["name"])
    offers = json_file(source_data / "bottle-offers.json")
    offer_rows = [{"listing_id": listing_id, **offer} for listing_id, values in offers.items() for offer in values]
    yield from archive("bottle_offer", offer_rows, lambda row: f"{row['listing_id']} {row['sizeMl']} ml")
    for filename, kind in (
        ("audit/row-source-checks.csv", "audit_row"), ("audit/direct-link-checks.csv", "audit_link"),
        ("audit/manual-link-checks.csv", "audit_link"), ("audit/changes.csv", "audit_change"),
    ):
        inputs = csv_file(directory / filename)
        if kind == "audit_link":
            for row in inputs:
                row["evidence_file"] = filename
            # Store both automated and manually checked links in one set with distinct keys.
            for item_kind, row in archive(kind, inputs, lambda row: row["url"]):
                row["record_key"] = f"{filename}:{row['record_key']}"
                yield item_kind, row
        else:
            yield from archive(kind, inputs, lambda row: row["product_name"])
    yield from archive("audit_summary", [json_file(directory / "audit/summary.json")], lambda _: "Catalog audit")
    yield from archive("scrape_summary", [json_file(directory / "run-summary.json")], lambda _: "Retailer scrape summary")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--catalog", type=Path, default=ROOT / "artifacts/fragrance-catalog")
    parser.add_argument("--cache", type=Path, default=ROOT / ".local-data/fragrance-cache")
    parser.add_argument("--output", type=Path, default=ROOT / "artifacts/supabase/dube-import.csv")
    args = parser.parse_args()
    contents = [(kind, json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":")))
                for kind, payload in records(args.catalog, ROOT / "src/data", args.cache)]
    counts = dict(Counter(kind for kind, _ in contents))
    digest = hashlib.sha256()
    for kind, payload in contents:
        digest.update(f"{kind}\t{payload}\n".encode("utf-8"))
    snapshot_hash = digest.hexdigest()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    temporary = args.output.with_suffix(".tmp")
    with temporary.open("w", encoding="utf-8", newline="") as destination:
        writer = csv.writer(destination)
        writer.writerow(("snapshot_hash", "ordinal", "kind", "payload"))
        writer.writerow((snapshot_hash, 0, "manifest", json.dumps({"counts": counts})))
        writer.writerows((snapshot_hash, ordinal, kind, payload) for ordinal, (kind, payload) in enumerate(contents, 1))
    temporary.replace(args.output)
    print(json.dumps({"snapshot_hash": snapshot_hash, "counts": counts, "staging_csv": str(args.output)}, indent=2))


if __name__ == "__main__":
    main()
