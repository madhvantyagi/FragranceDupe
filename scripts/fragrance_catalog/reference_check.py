"""Match exact perfume identities against a third-party reference snapshot."""
import argparse
import csv
import gzip
import io
import json
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import unquote, urlsplit
from zipfile import ZipFile

from .identify_originals import ALIASES, EDITIONS, split_edition
from .prepare_supabase import ROOT, csv_file


SOURCES = {
    "parfumo": "https://github.com/JennyIseev/fragrance-analysis/tree/main/data",
    "fragrantica": "https://www.kaggle.com/datasets/olgagmiufana1/fragrantica-com-fragrance-dataset",
    "scento": "https://github.com/Scento-com/perfume-dataset",
}


def key(text):
    value = unicodedata.normalize("NFKD", (text or "").casefold())
    value = "".join(char for char in value if not unicodedata.combining(char))
    return " ".join(re.findall(r"[^\W_]+", value))


def house_aliases():
    houses = {
        key(alias): key(house)
        for house, aliases in ALIASES.items()
        for alias in (house, *aliases)
    }
    houses.update({
        "victoria s secret": "victorias secret",
        "penhaligon s": "penhaligons",
        "victoria secret": "victorias secret",
        "xerjoff casamorati": "xerjoff",
    })
    return houses


def parfumo_entry(row):
    raw_title = row["Name"].strip()
    url = row["URL"]
    path = urlsplit(url)
    if (path.scheme, path.hostname) != ("https", "www.parfumo.com") or not path.path.startswith("/Perfumes/"):
        return None
    raw_concentration = row["Concentration"].strip()
    concentration = EDITIONS.get(key(raw_concentration))
    # The source sometimes renders a card title as “Sauvage Dior 2018 Eau de Parfum”.
    # Only strip the redundant house/year from titles with a matching explicit concentration.
    title = raw_title
    if raw_concentration:
        tail = rf"\s+{re.escape(row['Brand'])}\s+(?:\d{{4}}\s+)?{re.escape(raw_concentration)}$"
        title = re.sub(tail, "", raw_title, flags=re.I)
        if not concentration:
            return None
    return row["Brand"], title, concentration, url


def index_entry(brand, title, concentration, url, aliases):
    name, concentration = split_edition(title, concentration)
    house = key(brand)
    if not house or not key(name):
        return None
    return {
        "house": brand, "house_key": aliases.get(house, house), "name": name, "title_key": key(name),
        "concentration": concentration, "reference_url": url,
    }


def fragrantica_entry(row):
    path = urlsplit(row["url"])
    if (path.scheme, path.hostname) != ("https", "www.fragrantica.com"):
        return None
    match = re.fullmatch(r"/perfume/([^/]+)/([^/]+)-\d+\.html", path.path, re.I)
    if not match:
        return None
    house, title = (unquote(part).replace("-", " ") for part in match.groups())
    return house, title, None, row["url"]


def reference_rows(path, source_name):
    if source_name == "parfumo":
        with gzip.open(path, "rt", encoding="utf-8-sig", newline="") as source:
            yield from (entry for row in csv.DictReader(source) if (entry := parfumo_entry(row)))
    elif source_name == "fragrantica":
        with ZipFile(path) as source, source.open("fra_perfumes.csv") as rows:
            source_text = io.TextIOWrapper(rows, encoding="utf-8-sig", errors="replace", newline="")
            yield from (entry for row in csv.DictReader(source_text) if (entry := fragrantica_entry(row)))
    else:
        for row in csv_file(path):
            url = urlsplit(row["url"])
            if (url.scheme, url.hostname) == ("https", "www.scento.com"):
                yield row["house"], row["name"], EDITIONS.get(key(row["concentration"])), row["url"]


def load_index(path, aliases, source):
    by_url = {}
    conflicts = set()
    for row in reference_rows(path, source):
        if not (entry := index_entry(*row, aliases)):
            continue
        url = entry["reference_url"]
        if url in by_url and by_url[url] != entry:
            conflicts.add(url)
        by_url[url] = entry
    by_title = defaultdict(dict)
    for url, entry in by_url.items():
        if url not in conflicts:
            by_title[entry["title_key"]][url] = entry
    return by_title


def match(row, index, aliases, source):
    name, concentration = split_edition(row["name"], row["concentration"])
    candidates = list(index.get(key(name), {}).values())
    house = key(row["house"])
    canonical_house = aliases.get(house, house)
    if canonical_house:
        candidates = [entry for entry in candidates if entry["house_key"] == canonical_house]
    compatible = [entry for entry in candidates if not concentration or entry["concentration"] == concentration]
    if not canonical_house:
        verdict = "reference_candidate_only" if compatible else "no_exact_reference"
    elif len(compatible) == 1:
        verdict = "reference_exact_edition" if concentration else "reference_exact_house_and_name"
    elif len(compatible) > 1:
        verdict = "reference_multiple_editions"
    elif candidates:
        verdict = "reference_edition_unconfirmed"
    else:
        verdict = "no_exact_reference"
    return {
        "original_id": row["id"],
        "verdict": verdict,
        "evidence_url": compatible[0]["reference_url"] if len(compatible) == 1 else "",
        "reference_candidates": sorted(entry["reference_url"] for entry in compatible or candidates)[:8],
        "reference_candidate_count": len(compatible or candidates),
        "reference_title": compatible[0]["name"] if len(compatible) == 1 else "",
        "reference_house": compatible[0]["house"] if len(compatible) == 1 else "",
        "reference_concentration": (compatible[0]["concentration"] or "") if len(compatible) == 1 else "",
        "reference_source": source,
        "reference_snapshot": SOURCES[source],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("reference", type=Path)
    parser.add_argument("--source", choices=SOURCES, default="parfumo")
    parser.add_argument("--originals", type=Path, default=ROOT / "artifacts/supabase/originals/originals.csv")
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()
    aliases = house_aliases()
    index = load_index(args.reference, aliases, args.source)
    rows = csv_file(args.originals)
    output_path = args.out or ROOT / "artifacts/supabase/verification" / f"reference-{args.source}.jsonl"
    output_path.parent.mkdir(parents=True, exist_ok=True)
    counts = Counter()
    with output_path.open("w", encoding="utf-8") as output:
        for row in rows:
            result = match(row, index, aliases, args.source)
            output.write(json.dumps(result, ensure_ascii=False) + "\n")
            counts[(row["identity_status"], result["verdict"])] += 1
    for (status, verdict), count in sorted(counts.items()):
        print(f"{status:<25} {verdict:<38} {count:4}")


if __name__ == "__main__":
    main()
