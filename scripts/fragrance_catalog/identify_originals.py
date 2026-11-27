"""Resolve seller-stated inspiration labels into a catalog of linkable originals."""
import argparse
import csv
import gzip
import hashlib
import json
import re
from collections import Counter
from pathlib import Path
from urllib.parse import urlsplit

from .extract import clean, normalized
from .prepare_supabase import ROOT, audited_rows, json_file, listing_payload, original_payload


ALIASES = {
    "Acqua di Parma": ["AdP"], "Armani": ["Giorgio Armani", "Emporio Armani"],
    "BDK Parfums": ["BDK"], "Bond No. 9": ["Bond No 9", "Bond 9"],
    "Bvlgari": ["Bulgari", "Blvgari"], "Carolina Herrera": ["CH"],
    "Clive Christian": ["Clive C"], "Creed": ["House of Creed"], "Dior": ["Christian Dior"],
    "Dolce & Gabbana": ["Dolce and Gabbana", "Dolce&Gabbana", "D&G"],
    "Editions de Parfums Frédéric Malle": ["Frederic Malle", "Frédéric Malle"],
    "Etat Libre d'Orange": ["ELDO"], "Guerlain": ["Maison Guerlain"], "Hermès": ["Hermes"],
    "Hugo Boss": ["Hugo Hugo Boss"], "Initio Parfums Privés": ["Initio"],
    "Jean Paul Gaultier": ["JPG", "Jean-Paul Gaultier"],
    "Jo Malone London": ["Jo Malone", "Joe Malone"],
    "Kilian": ["By Kilian", "Kilian Paris"], "Louis Vuitton": ["LV"],
    "Maison Francis Kurkdjian": ["MFK", "Maison Francis Kurkdijan", "Maison Francis Kurkdjian Paris"],
    "Maison Margiela": ["Maison Martin Margiela", "Margiela", "Replica"],
    "Memo Paris": ["Memo"], "Montblanc": ["Mont Blanc"],
    "Mugler": ["Thierry Mugler"], "Parfums de Marly": ["PDM", "Parfum de Marly"],
    "Rabanne": ["Paco Rabanne", "Paco Raban", "Paco Reban"], "Roja Parfums": ["Roja", "Roja Dove"],
    "Stéphane Humbert Lucas 777": ["Stéphane Humbert Lucas", "SHL 777"],
    "Viktor & Rolf": ["Viktor and Rolf", "Viktor&Rolf"],
    "Yves Saint Laurent": ["YSL", "Saint Laurent"], "Zadig & Voltaire": ["Zadig and Voltaire"],
}
KNOWN_HOUSES = (
    "Afnan", "Ajmal", "Arabian Oud", "Ariana Grande", "Balenciaga", "Britney Spears", "Burberry",
    "Chloé", "Clarins", "Clinique", "Commodity", "D.S. & Durga", "Diptyque", "Giardini di Toscana",
    "Gritti", "Issey Miyake", "Juliette Has a Gun", "Kayali", "Kylie Jenner", "Lacoste",
    "Lancôme", "Liquides Imaginaires", "Loumari", "Lush", "Maison Crivelli", "Marc Jacobs", "Merit",
    "Mind Games", "Montale", "Narcotica", "Penhaligon’s", "Phlur", "Sabrina Carpenter", "Sol de Janeiro",
    "Taylor Swift", "Valentino", "Victoria’s Secret", "Widian",
)
EDITIONS = {
    "eau de parfum": "Eau de Parfum", "edp": "Eau de Parfum",
    "eau de toilette": "Eau de Toilette", "edt": "Eau de Toilette",
    "eau de cologne": "Eau de Cologne", "edc": "Eau de Cologne",
    "extrait de parfum": "Extrait de Parfum", "extrait": "Extrait de Parfum",
    "parfum": "Parfum", "perfume oil": "Perfume Oil",
}
EDITION_AT_END = re.compile(r"\s+\(?(eau de (?:parfum|toilette|cologne)|extrait de parfum|perfume oil|edp|edt|edc|extrait|parfum)\)?$", re.I)
GENERIC = {"", "intense", "extreme", "elixir", "parfum", "perfume", "fragrance", "extrait", "spray",
           "black", "red", "blue", "pink", "white", "gold", "silver", "oud", "vanilla", "musk",
           "original", "originals", "for men", "for women", "men", "women", "unisex"}
NON_TARGET = re.compile(r"(?i)\b(?:our (?:own|original)|chez pierre originals?|perfume parlour creations?|original blends?|signature collection)\b")
TARGET_PROSE = re.compile(r"(?i)\b(?:captures?|takes you|enhance[s]? the|timeless (?:allure|experience)|a fragrance that|"
                          r"opens with|a fragrance oasis|embodies the|for a timeless|smells like the|with a twist|"
                          r"\bbifusion\b|we bring you|inspired expression of)\b")


def label_text(value):
    return clean(re.sub(r"[®™¨]", "", value)).strip(" ,;:–—-\"“”")


def target_label(row):
    return label_text(row["inspired_by"] or row["compared_to"])


def candidate_title(value):
    key = normalized(value)
    return bool(key and key not in GENERIC and any(c.isalpha() for c in key) and not TARGET_PROSE.search(value))


def known_houses(rows, originals):
    houses = {normalized(house): house for house in KNOWN_HOUSES}
    houses.update({normalized(o["house"]): o["house"] for o in originals})
    for row in rows:
        label, brand = target_label(row), row["brand_id"]
        if brand == "oil-perfumery" and " - " in label:
            house = label.split(" - ", 1)[0]
        elif brand == "chez-pierre" and ", " in label:
            house = label.rsplit(", ", 1)[1]
        elif brand == "divain-us" and re.search(r"(?i) by ", label):
            house = re.split(r"(?i) by ", label)[-1]
        elif brand == "dossier" and re.search(r"(?i)[’']s ", label):
            house = re.split(r"(?i)[’']s ", label, maxsplit=1)[0]
        else:
            continue
        if 2 <= len(house) <= 55 and 1 <= len(house.split()) <= 8 and candidate_title(house):
            houses.setdefault(normalized(house), house)
    for house, aliases in ALIASES.items():
        canonical = houses.get(normalized(house), house)
        for alias in (house, *aliases):
            houses[normalized(alias)] = canonical
    # Preserve existing identities when a newer listing uses a house's older spelling.
    houses.update({normalized(o["house"]): o["house"] for o in originals})
    return houses


def split_identity(label, houses):
    """Find a known house on an explicit label boundary, without fuzzy matching names."""
    for delimiter in (r" by ", r" de ", r",\s+", r"\s+-\s+", r"\s*:\s+", r"\s*\|\s*"):
        matches = list(re.finditer(delimiter, label, flags=re.I))
        if not matches:
            continue
        if house := houses.get(normalized(label[matches[-1].end():])):
            if name := label_text(label[:matches[-1].start()]):
                return house, name
        if delimiter not in {r" by ", r" de ", r",\s+"}:
            if house := houses.get(normalized(label[:matches[0].start()])):
                return house, label_text(label[matches[0].end():])
    # Whitespace splits handle both "Louis Vuitton Imagination" and possessive house labels.
    boundaries = [m.start() for m in re.finditer(r"\s+", label)]
    for index in reversed(boundaries):
        prefix = re.sub(r"[’']s$", "", label[:index], flags=re.I)
        if prefix.casefold().startswith("the ") and normalized(prefix) not in houses:
            prefix = prefix[4:]
        house = houses.get(normalized(prefix))
        if house:
            return house, label_text(label[index:])
    return None, label


def split_edition(name, version):
    match = EDITION_AT_END.search(name)
    if match and candidate_title(name[:match.start()]):
        return label_text(name[:match.start()]), EDITIONS[match[1].casefold()]
    return name, EDITIONS.get(normalized(version), version) or None


class ShopifyEvidence:
    def __init__(self, folder):
        self.folder = folder
        self.feeds = {}

    def product(self, row):
        url = row["data_source_url"]
        if url not in self.feeds:
            key = hashlib.sha256(url.encode()).hexdigest()
            try:
                with gzip.open(self.folder / row["brand_id"] / (key + ".gz"), "rt", encoding="utf-8") as source:
                    self.feeds[url] = {str(p["id"]): p for p in json.load(source)["products"]}
            except FileNotFoundError:
                self.feeds[url] = {}
        product = self.feeds[url].get(row["seller_product_id"])
        if not product or urlsplit(row["product_url"]).path.rstrip("/") != "/products/" + product["handle"]:
            return {}
        return product


def stable_key(*pieces):
    digest = hashlib.sha256("\x1f".join(pieces).encode("utf-8")).hexdigest()[:24]
    return f"ref-{digest}"


def source_priority(row):
    priorities = {"divain-us": 0, "dossier": 1, "chez-pierre": 2, "oil-perfumery": 3, "oakcha": 4, "scentra": 5}
    return (priorities.get(row["brand_id"], 6), row["brand_id"], row["product_url"])


def identity_seed(directory):
    file = directory / "original-reference-sources.json"
    return json_file(file) if file.is_file() else []


def resolution_evidence(link):
    return {key: link[key] for key in ("source_target_label", "resolution_source_url", "review_reason")}


def build(catalog, cache, source_data=ROOT / "src/data", rows=None):
    rows = audited_rows(catalog) if rows is None else rows
    originals = json_file(source_data / "originals.json")
    houses = known_houses(rows, originals)
    curated = {o["id"]: o for o in originals}
    profile_key = {(normalized(houses.get(normalized(o["house"]), o["house"])), normalized(o["name"])): o for o in originals}
    profiles = {}
    for o in originals:
        profiles[o["id"]] = {**original_payload(o), "identity_status": "curated", "identity_source_url": o["sourceUrl"]}
    confirmed_titles = {}
    by_house_exact = {}
    multi_edition = set()
    for o in identity_seed(Path(__file__).resolve().parent):
        key = (normalized(houses.get(normalized(o["house"]), o["house"])), normalized(o["name"]))
        record = {**o, "identity_status": "manufacturer_verified", "identity_source_url": o["product_url"], "notes": []}
        del record["aliases"]
        profiles[record["id"]] = record
        version_key = normalized(o.get("concentration"))
        by_house_exact[(*key, version_key)] = record
        if o.get("edition_required"):
            multi_edition.add(key)
        record.pop("edition_required", None)
        for name in o["aliases"]:
            alias_key = normalized(name)
            if alias_key in confirmed_titles:
                raise ValueError(f"Repeated original alias {name}")
            confirmed_titles[alias_key] = record
    evidence = ShopifyEvidence(cache)
    links = []
    for row in sorted(rows, key=source_priority):
        label = target_label(row)
        source_url = row["mapping_source_url"]
        house, name = split_identity(label, houses)
        label_key = normalized(label)
        if row["brand_id"] == "perfume-parlour":
            richer = label_text(evidence.product(row).get("product_type") or "")
            rich_house, rich_name = split_identity(richer, houses)
            rich_key = normalized(rich_name)
            if rich_house and (not house or rich_house == house) and candidate_title(rich_name) and (
                rich_key == normalized(name) or f" {label_key} " in f" {normalized(richer)} " and label_key
            ):
                house, name = rich_house, rich_name
                label = richer
                source_url = row["data_source_url"]
        if not house and row["brand_id"] == "essence-vault":
            tags = evidence.product(row).get("tags", [])
            if isinstance(tags, str):
                tags = tags.split(",")
            tagged_houses = {houses[key] for tag in tags if (key := normalized(tag)) in houses}
            if len(tagged_houses) == 1:
                house = tagged_houses.pop()
                source_url = row["data_source_url"]
        name, version = split_edition(name, row["target_version"])
        name_key = normalized(name)
        version_key = normalized(version)
        house_key = normalized(house)
        confirmed = confirmed_titles.get(normalized(label))
        if not confirmed and house:
            confirmed = by_house_exact.get((house_key, name_key, version_key))
        if confirmed and ((house and normalized(confirmed["house"]) != house_key)
                          or version and confirmed.get("concentration") not in {None, version}):
            confirmed = None
        existing = profile_key.get((house_key, name_key)) if house else None
        if not existing and row["original_id"] in curated and not house:
            o = curated[row["original_id"]]
            if name_key == normalized(o["name"]):
                existing = o

        if NON_TARGET.search(name):
            original_id, reason = None, "Seller's own scent or collection"
        elif confirmed:
            original_id, reason = confirmed["id"], None
        elif not candidate_title(name) or not house and name_key in houses:
            original_id, reason = None, "Seller label lacks a specific original perfume"
        elif existing and (version == existing["concentration"] or not version
                           and (normalized(existing["house"]), name_key) not in multi_edition):
            original_id, reason = existing["id"], None
        else:
            status = "seller_named" if house else "seller_reference"
            scope = house_key if house else row["brand_id"]
            original_id = stable_key(status, scope, name_key, version_key)
            reason = None
            profiles.setdefault(original_id, {
                "id": original_id, "house": house, "name": name, "concentration": version, "notes": [],
                "identity_status": status, "identity_source_url": source_url,
            })
        entry = listing_payload(row)
        links.append(dict(brand_id=entry["brand_id"], source_key=entry["source_key"], product_url=entry["product_url"],
                          original_id=original_id, target_version=version, source_target_label=label or entry["target_label"],
                          resolution_source_url=source_url, review_reason=reason))
    return list(profiles.values()), links


def dupe_export(rows, originals, links):
    products = {(row["brand_id"], row["product_url"]): row for row in rows}
    originals_by_id = {row["id"]: row for row in originals}
    result = []
    for link in links:
        product = products[link["brand_id"], link["product_url"]]
        original = originals_by_id.get(link["original_id"], {})
        result.append({
            "original_house": original.get("house"),
            "original_name": original.get("name"),
            "original_concentration": original.get("concentration"),
            "identity_status": original.get("identity_status", "needs_review"),
            "dupe_brand": product["company"],
            "dupe_name": product["product_name"],
            "mapping_kind": product["mapping_type"],
            "seller_target": product["inspired_by"] or product["compared_to"],
            "image_url": product["image_url"],
            "top_notes": product["top_notes"],
            "heart_notes": product["heart_notes"],
            "base_notes": product["base_notes"],
            "unranked_notes": product["unranked_notes"],
            "vendor_rating": product["vendor_rating"],
            "vendor_count": product["vendor_count"],
            **link,
        })
    return sorted(result, key=lambda row: (
        not row["original_house"], normalized(row["original_house"]), normalized(row["original_name"]),
        normalized(row["original_concentration"]), normalized(row["dupe_brand"]), normalized(row["dupe_name"]),
    ))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--catalog", type=Path, default=ROOT / "artifacts/fragrance-catalog")
    parser.add_argument("--cache", type=Path, default=ROOT / ".local-data/fragrance-cache")
    parser.add_argument("--out", type=Path, default=ROOT / "artifacts/supabase/originals")
    args = parser.parse_args()
    rows = audited_rows(args.catalog)
    originals, links = build(args.catalog, args.cache, rows=rows)
    args.out.mkdir(parents=True, exist_ok=True)
    for kind, records in (("originals", originals), ("listing-originals", links)):
        with (args.out / f"{kind}.json").open("w", encoding="utf-8") as output:
            json.dump(records, output, ensure_ascii=False, separators=(",", ":"))
        if kind == "originals":
            csv_rows = sorted(records, key=lambda row: (
                not row["house"], normalized(row["house"]), normalized(row["name"]), normalized(row.get("concentration")),
            ))
        else:
            csv_rows = dupe_export(rows, originals, links)
        columns = list(dict.fromkeys(key for record in csv_rows for key in record))
        with (args.out / f"{kind}.csv").open("w", newline="", encoding="utf-8-sig") as output:
            writer = csv.DictWriter(output, fieldnames=columns, extrasaction="ignore")
            writer.writeheader()
            for record in csv_rows:
                cells = {key: " | ".join(value) if isinstance(value, list) else value for key, value in record.items()}
                writer.writerow({key: ("'" + value if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@"))
                                       else value) for key, value in cells.items()})
    by_status = {row["id"]: row["identity_status"] for row in originals}
    print(json.dumps({"originals": dict(Counter(by_status.values())),
                      "listings": dict(Counter(by_status.get(row["original_id"], "needs_review") for row in links))}, indent=2))


if __name__ == "__main__":
    main()
