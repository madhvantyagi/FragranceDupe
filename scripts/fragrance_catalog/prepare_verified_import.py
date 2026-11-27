"""Prepare the evidence audit and verified original links for a Supabase transaction."""
import argparse
import csv
import hashlib
import json
import re
from collections import Counter
from pathlib import Path

from .extract import normalized
from .identify_originals import ALIASES, stable_key
from .prepare_supabase import ROOT, csv_file, json_file
from .verification_report import AUDIT, CATALOG, listing_key


PUBLIC = {"seller_claim_with_original_evidence", "reported_comparison_with_original_evidence"}
FAMILY_ONLY = "original_family_found_edition_unresolved"
SOURCE_GRADES = {
    "existing_curated_profile": "curated",
    "existing_manufacturer_source": "manufacturer",
    "manufacturer_confirmed": "manufacturer",
    "independently_corroborated": "independent_reference",
    "reference_corroborated": "independent_reference",
}
HOUSES = {normalized(alias): normalized(house)
          for house, aliases in ALIASES.items() for alias in (house, *aliases)}


def identity_key(house, name, concentration):
    house_key = normalized(house)
    return HOUSES.get(house_key, house_key), normalized(name), normalized(concentration)


def original_key(row):
    return identity_key(row["house"], row["name"], row.get("concentration"))


def verification_url(row, original):
    return (row["original_review_url"] or row["original_scento_url"]
            or row["original_parfumo_url"] or row["original_fragrantica_url"]
            or original.get("identity_source_url"))


def publishable_identity_url(row, original, grade):
    if grade in {"manufacturer", "curated"}:
        return row["original_review_url"] or original.get("identity_source_url")
    if row["original_audit_verdict"] == "reference_corroborated":
        return row["original_scento_url"] or row["original_parfumo_url"] or row["original_fragrantica_url"]
    return verification_url(row, original)


def published_identity(row, old, stored_link, catalog, profiles, grade, source):
    if old.get("house"):
        return catalog[original_key(old)]
    house, name = row["reviewed_house"], row["reviewed_original"]
    if not house or not name:
        raise ValueError(f"Supported match has no recoverable original: {row['dupe_url']}")
    # A source-scoped seller group can retain an explicitly stated edition. A recovered
    # previously unlinked listing uses the edition resolved in its individual review.
    concentration = stored_link["target_version"] if old else (row["reviewed_concentration"] or None)
    key = identity_key(house, name, concentration)
    if not all(key[:2]):
        raise ValueError(f"Cannot index the supported original at {row['dupe_url']}")
    if key in catalog:
        return catalog[key]
    original_id = stable_key("verified-audit", *key)
    profiles[original_id] = {
        "id": original_id, "house": house, "name": name, "concentration": concentration,
        "identity_status": "manufacturer_verified" if grade == "manufacturer" else "seller_named",
        "identity_source_url": source,
    }
    catalog[key] = original_id
    return original_id


def records(audit, catalog_folder):
    originals = {row["id"]: row for row in json_file(catalog_folder / "originals.json")}
    original_audits = csv_file(audit / "original-verification.csv")
    listing_audits = csv_file(audit / "dupe-verification.csv")
    stored_links = {listing_key(row): row for row in json_file(catalog_folder / "listing-originals.json")}
    if len(original_audits) != len(originals) or {r["original_id"] for r in original_audits} != originals.keys():
        raise ValueError("Original audit does not match the database snapshot")
    if len(listing_audits) != len(stored_links) or {listing_key(r) for r in listing_audits} != stored_links.keys():
        raise ValueError("Listing audit does not match the database snapshot")

    grade_order = {"curated": 0, "manufacturer_verified": 1, "seller_named": 2}
    audit_order = {"manufacturer_confirmed": 0, "reference_corroborated": 1, "independently_corroborated": 1}
    verdicts = {row["original_id"]: row["original_audit_verdict"] for row in original_audits}
    canonical = {}
    for row in sorted(originals.values(), key=lambda row: (
        grade_order.get(row["identity_status"], 3), audit_order.get(verdicts[row["id"]], 3), row["id"]
    )):
        if row["house"]:
            canonical.setdefault(original_key(row), row["id"])

    for row in original_audits:
        original_id = row["original_id"]
        yield "original_audit", {
            "original_id": original_id, "verdict": row["original_audit_verdict"],
            "evidence": {key: value for key, value in row.items() if key not in {"original_id", "original_audit_verdict"} and value},
        }

    profiles = {}
    for row in sorted(listing_audits, key=listing_key):
        stored = stored_links[listing_key(row)]
        old = originals.get(stored["original_id"], {})
        if row["dupe_url"] != stored["product_url"] or row["original_id"] != (stored["original_id"] or ""):
            raise ValueError(f"Audit row refers to a different product or source link: {row['dupe_url']}")
        verdict = row["listing_audit_verdict"]
        grade = SOURCE_GRADES.get(row["original_audit_verdict"])
        source = publishable_identity_url(row, old, grade)
        target = None
        if verdict in PUBLIC:
            if not grade or not source or not row["claim_evidence_url"]:
                raise ValueError(f"Supported link is missing a source: {row['dupe_url']}")
            target = published_identity(row, old, stored, canonical, profiles, grade, source)
        elif verdict == FAMILY_ONLY and not old and row["reviewed_house"] and row["reviewed_original"]:
            target = published_identity(row, old, stored, canonical, profiles, "manufacturer", source)
        yield "listing_audit", {
            "brand_id": stored["brand_id"], "source_key": stored["source_key"],
            "product_url": stored["product_url"], "prior_original_id": stored["original_id"],
            "resolved_original_id": target, "verdict": verdict, "identity_grade": grade,
            "claim_url": row["claim_evidence_url"] or None, "identity_url": source or None,
            "evidence": {key: row[key] for key in (
                "seller_observed_target", "claim_source_check", "claim_evidence_level", "claim_basis",
                "original_audit_verdict", "original_review_basis", "original_review_triage_reason",
                "reviewed_house", "reviewed_original", "reviewed_concentration", "original_review_edition",
            ) if row[key]},
        }
    yield from (("new_original", profile) for profile in profiles.values())


def stage(audit, catalog, snapshot, output):
    if not re.fullmatch(r"[a-f0-9]{64}", snapshot):
        raise ValueError("Specify the exact Supabase catalog snapshot hash")
    data = list(records(audit, catalog))
    counts = dict(Counter(kind for kind, _ in data))
    manifest = {"catalog_snapshot": snapshot, "counts": counts}
    rows = [(0, "manifest", manifest), *((index, kind, payload) for index, (kind, payload) in enumerate(data, 1))]
    encoded = [json.dumps(row, ensure_ascii=False, sort_keys=True, separators=(",", ":")) for row in rows]
    batch = hashlib.sha256("\n".join(encoded).encode()).hexdigest()
    output.mkdir(parents=True, exist_ok=True)
    with (output / "verification-stage.csv").open("w", encoding="utf-8", newline="") as dest:
        csv.writer(dest).writerows((batch, ordinal, kind, json.dumps(payload, ensure_ascii=False))
                                  for ordinal, kind, payload in rows)
    parts, chunk, length = 0, [], 0
    for item in encoded:
        width = len(item.encode()) + 1
        if chunk and length + width > 430_000:
            (output / f"part-{parts:02}.json").write_text("[" + ",".join(chunk) + "]", encoding="utf-8")
            parts, chunk, length = parts + 1, [], 0
        chunk.append(item)
        length += width
    (output / f"part-{parts:02}.json").write_text("[" + ",".join(chunk) + "]", encoding="utf-8")
    print(json.dumps({"batch": batch, "parts": parts + 1, **manifest}))


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("snapshot", help="Exact Supabase catalog snapshot hash")
    cli.add_argument("--audit", type=Path, default=AUDIT)
    cli.add_argument("--catalog", type=Path, default=CATALOG)
    cli.add_argument("--output", type=Path, default=ROOT / ".local-data/dube-verified-upload")
    args = cli.parse_args()
    stage(args.audit, args.catalog, args.snapshot, args.output)


if __name__ == "__main__":
    main()
