"""Join the Dube evidence audit onto every original and every listing."""
import argparse
import csv
import json
from collections import Counter
from pathlib import Path

from .prepare_supabase import ROOT, csv_file
from .reference_check import SOURCES


AUDIT = ROOT / "artifacts/supabase/verification"
CATALOG = ROOT / "artifacts/supabase/originals"
EXACT_REFERENCE = {"reference_exact_edition", "reference_exact_house_and_name"}
FAMILY_REFERENCE = {"reference_multiple_editions", "reference_edition_unconfirmed"}
SUPPORTED_ORIGINAL = {
    "manufacturer_confirmed", "existing_manufacturer_source", "existing_curated_profile",
    "reference_corroborated", "independently_corroborated",
}
CHECKED_CLAIM_SOURCE = {
    "cached_seller_explicit_claim", "live_seller_page_excerpt", "live_comparison_excerpt",
}


def read_json_lines(path):
    with path.open(encoding="utf-8") as source:
        return [json.loads(line) for line in source if line.strip()]


def by_key(rows, field, description):
    result = {}
    for row in rows:
        value = field(row)
        if value in result:
            raise ValueError(f"Duplicate key for {description}: {value}")
        result[value] = row
    return result


def listing_key(row):
    return row["brand_id"], row["source_key"]


def by_original_id(row):
    return row["original_id"]


def csv_value(value):
    if isinstance(value, list):
        value = " | ".join(value)
    if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")):
        return "'" + value
    return value


def write_csv(path, rows):
    fields = list(dict.fromkeys(key for row in rows for key in row))
    temp = path.with_suffix(".tmp")
    with temp.open("w", encoding="utf-8-sig", newline="") as output:
        writer = csv.DictWriter(output, fields)
        writer.writeheader()
        for row in rows:
            writer.writerow({key: csv_value(value) for key, value in row.items()})
    temp.replace(path)


def original_outcome(row, review, references):
    reviewed = review.get("verdict", "")
    exact = [record for record in references if record["verdict"] in EXACT_REFERENCE]
    family = [record for record in references if record["verdict"] in FAMILY_REFERENCE]
    if reviewed in {"manufacturer_confirmed", "manufacturer_family_only", "conflicting_evidence"}:
        return reviewed
    if row["identity_status"] == "curated":
        return "existing_curated_profile"
    if row["identity_status"] == "manufacturer_verified":
        return "existing_manufacturer_source"
    if reviewed == "independently_corroborated":
        return reviewed
    if reviewed in {"candidate", "candidate_only"}:
        return "candidate_only"
    if exact:
        return "reference_corroborated"
    if family:
        return "reference_family_only"
    if any(record["verdict"] == "reference_candidate_only" for record in references):
        return "candidate_only"
    return "unresolved"


def original_export(original, review, references, listing_count):
    verdict = original_outcome(original, review, references)
    result = {
        "original_id": original["id"],
        "catalog_house": original["house"],
        "catalog_original": original["name"],
        "catalog_concentration": original["concentration"],
        "linked_listings": listing_count,
        "catalog_identity_status": original["identity_status"],
        "original_audit_verdict": verdict,
        "reviewed_house": review.get("canonical_house", ""),
        "reviewed_original": review.get("canonical_name", ""),
        "reviewed_concentration": review.get("canonical_concentration", ""),
        "review_evidence_url": review.get("evidence_url", ""),
        "review_basis": review.get("basis", ""),
        "review_triage_reason": review.get("triage_reason", ""),
        "review_candidate_urls": [entry["evidence_url"] for entry in review.get("candidate_matches", [])
                                  if entry.get("evidence_url")],
        "catalog_source_url": original["identity_source_url"],
    }
    for record in references:
        source = record["reference_source"]
        result[f"{source}_result"] = record["verdict"]
        result[f"{source}_url"] = record["evidence_url"]
        result[f"{source}_candidate_count"] = record["reference_candidate_count"]
        result[f"{source}_candidate_urls"] = record["reference_candidates"]
    return result


def listing_outcome(original, claim):
    original_state = original["original_audit_verdict"]
    claim_state = claim["verdict"]
    if original_state == "conflicting_evidence" or claim_state in {"contradiction", "conflicting_evidence", "source_conflict"}:
        return "conflicting_evidence"
    if claim_state not in {"seller_direct_evidence", "seller_reference", "comparison_evidence"}:
        return "claim_needs_evidence"
    if claim.get("evidence_level") not in CHECKED_CLAIM_SOURCE:
        return "claim_source_needs_recheck"
    if original_state in {"manufacturer_family_only", "reference_family_only"}:
        return "original_family_found_edition_unresolved"
    if original_state not in SUPPORTED_ORIGINAL:
        return "original_needs_evidence"
    if claim_state == "comparison_evidence":
        return "reported_comparison_with_original_evidence"
    return "seller_claim_with_original_evidence"


def listing_export(listing, original, claim):
    return {
        "dupe_brand": listing["dupe_brand"],
        "dupe_name": listing["dupe_name"],
        "dupe_url": listing["product_url"],
        "seller_target": listing["seller_target"],
        "seller_observed_target": claim.get("observed_target", ""),
        "claim_type": listing["mapping_kind"],
        "claim_audit_verdict": claim["verdict"],
        "claim_evidence_level": claim.get("evidence_level", ""),
        "claim_source_check": claim.get("source_check_status", ""),
        "claim_evidence_url": claim.get("evidence_url", ""),
        "claim_basis": claim.get("basis", ""),
        "catalog_original_house": listing["original_house"],
        "catalog_original_name": listing["original_name"],
        "catalog_original_concentration": listing["original_concentration"],
        "original_audit_verdict": original["original_audit_verdict"],
        "reviewed_house": original.get("reviewed_house", ""),
        "reviewed_original": original.get("reviewed_original", ""),
        "reviewed_concentration": original.get("reviewed_concentration", ""),
        "original_review_url": original.get("review_evidence_url", ""),
        "original_review_basis": original.get("review_basis", ""),
        "original_review_triage_reason": original.get("review_triage_reason", ""),
        "original_review_edition": original.get("reviewed_edition", ""),
        "original_review_candidate_urls": original.get("review_candidate_urls", []),
        **{f"original_{source}_url": original.get(f"{source}_url", "") for source in SOURCES},
        "listing_audit_verdict": listing_outcome(original, claim),
        "product_identity_check": claim.get("inventory_identity_check", ""),
        "product_inventory_check": claim.get("inventory_check", ""),
        "original_id": listing["original_id"],
        "brand_id": listing["brand_id"],
        "source_key": listing["source_key"],
    }


def build(catalog, audit):
    originals = by_key(csv_file(catalog / "originals.csv"), lambda row: row["id"], "catalog originals")
    listings = by_key(csv_file(catalog / "listing-originals.csv"), listing_key, "catalog listings")
    references = []
    for source in SOURCES:
        index = by_key(read_json_lines(audit / f"reference-{source}.jsonl"), by_original_id, source)
        if index.keys() != originals.keys():
            raise ValueError(f"{source} original IDs do not match the catalog snapshot")
        references.append(index)

    claims = by_key(read_json_lines(audit / "luna-dupe-claims.jsonl"), listing_key, "dupe claim audit")
    if claims.keys() != listings.keys():
        raise ValueError("Dupe claim audit does not cover the exact listing inventory")
    compared = set()
    for filename in ("luna-comparisons-a.jsonl", "luna-comparisons-b.jsonl"):
        path = audit / filename
        if not path.exists():
            continue
        for observation in read_json_lines(path):
            item_key = listing_key(observation)
            if (item_key in compared or item_key not in listings
                    or listings[item_key]["mapping_kind"] != "reported"
                    or observation["product_url"] != listings[item_key]["product_url"]):
                raise ValueError(f"Unexpected independent comparison in {filename}: {item_key}")
            compared.add(item_key)
            if (claims[item_key].get("evidence_level") != "live_comparison_excerpt"
                    or observation["verdict"] in {"contradiction", "source_conflict", "conflicting_evidence"}):
                claims[item_key].update(observation)
                claims[item_key]["source_check_status"] = "live_comparison_rechecked"
    counts = Counter(row["original_id"] for row in listings.values() if row["original_id"])
    if not counts.keys() <= originals.keys():
        raise ValueError("A listing points to an unknown original")

    reviews, listing_reviews = {}, {}
    for filename in ("luna-named.jsonl", "luna-unconfirmed.jsonl", "luna-unconfirmed-followup.jsonl"):
        path = audit / filename
        if not path.exists():
            continue
        for review in read_json_lines(path):
            if original_id := review.get("original_id"):
                if original_id not in originals:
                    raise ValueError(f"Unknown original in {filename}: {original_id}")
                reviews[original_id] = review
            elif review.get("brand_id") and review.get("source_key"):
                item_key = listing_key(review)
                if item_key not in listings or review.get("product_url") != listings[item_key]["product_url"]:
                    raise ValueError(f"Unknown listing in {filename}: {item_key}")
                listing_reviews[item_key] = review

    original_rows = {
        original_id: original_export(row, reviews.get(original_id, {}),
                                     [index[original_id] for index in references], counts[original_id])
        for original_id, row in originals.items()
    }
    for key, listing in listings.items():
        if listing["product_url"] != claims[key]["product_url"]:
            raise ValueError(f"Audit product URL changed for {key}")
    listing_rows = []
    for key, listing in listings.items():
        claim = claims[key]
        original = original_rows.get(listing["original_id"])
        if original is None:
            review = listing_reviews.get(key, {})
            original = {
                "original_audit_verdict": "candidate_only" if review.get("verdict") == "candidate"
                else review.get("verdict", "unresolved"),
                "reviewed_house": review.get("canonical_house", ""),
                "reviewed_original": review.get("canonical_name", ""),
                "reviewed_concentration": review.get("canonical_concentration", ""),
                "reviewed_edition": review.get("edition", ""),
                "review_evidence_url": review.get("evidence_url", ""),
                "review_basis": review.get("basis", listing["review_reason"]),
                "review_candidate_urls": [entry["evidence_url"] for entry in review.get("candidate_matches", [])
                                          if entry.get("evidence_url")],
            }
            corroborated = original["original_audit_verdict"] in SUPPORTED_ORIGINAL | {"manufacturer_family_only"}
            if corroborated and review.get("mapping_source_url") and review.get("seller_target"):
                claim = {
                    **claim,
                    "verdict": "seller_direct_evidence",
                    "evidence_level": "live_seller_page_excerpt",
                    "source_check_status": "live_seller_target_recovered",
                    "observed_target": review["seller_target"],
                    "evidence_url": review["mapping_source_url"],
                    "basis": review["basis"],
                }
        listing_rows.append(listing_export(listing, original, claim))
    return list(original_rows.values()), listing_rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--catalog", type=Path, default=CATALOG)
    parser.add_argument("--audit", type=Path, default=AUDIT)
    args = parser.parse_args()
    originals, listings = build(args.catalog, args.audit)
    write_csv(args.audit / "original-verification.csv", originals)
    write_csv(args.audit / "dupe-verification.csv", listings)
    summary = {
        "original_rows": len(originals),
        "listing_rows": len(listings),
        "original_audit_verdicts": Counter(row["original_audit_verdict"] for row in originals),
        "seller_named_original_verdicts": Counter(row["original_audit_verdict"] for row in originals
                                                 if row["catalog_identity_status"] == "seller_named"),
        "claim_audit_verdicts": Counter(row["claim_audit_verdict"] for row in listings),
        "claim_evidence_levels": Counter(row["claim_evidence_level"] for row in listings),
        "listing_audit_verdicts": Counter(row["listing_audit_verdict"] for row in listings),
    }
    (args.audit / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
