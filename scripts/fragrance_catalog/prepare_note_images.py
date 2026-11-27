"""Build a source-attributed note photo library from the Dube catalog and Commons."""

import argparse
import csv
import hashlib
import io
import json
import re
import threading
import time
import unicodedata
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from PIL import Image, ImageOps


ROOT = Path(__file__).resolve().parents[2]
CONFIG = Path(__file__).with_name("note-image-topics.json")
INPUT = ROOT / "artifacts/fragrance-catalog/fragrance-catalog.csv"
VERIFIED = ROOT / "artifacts/supabase/verification/dupe-verification.csv"
ARTIFACTS = ROOT / "artifacts/note-images"
WORK = ROOT / ".local-data/note-images"
ASSETS = ROOT / "public/images/notes"
THUMBNAILS = ROOT / "public/images/note-thumbnails"
MANIFEST = ROOT / "src/data/note-image-catalog.json"
SITE_MANIFEST = ROOT / "src/data/note-search.json"
IMAGE_LIMIT = 15 * 1024 * 1024
USER_AGENT = "DupeFragranceNotes/1.0 (local asset catalog; Wikimedia Commons sources and authors credited)"
ACCEPTED = {"seller_claim_with_original_evidence", "reported_comparison_with_original_evidence"}
FIELDS = ("top_notes", "heart_notes", "base_notes", "unranked_notes")
IMAGE_MIMES = {"image/jpeg", "image/png", "image/webp", "image/tiff", "image/gif"}
IMAGE_HOSTS = {"upload.wikimedia.org", "thumb.wikimedia.org"}
Image.MAX_IMAGE_PIXELS = 25_000_000


class WikimediaRedirect(HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, message, headers, new_url):
        host = urlsplit(request.full_url).hostname
        target = urlsplit(new_url)
        allowed = IMAGE_HOSTS if host in IMAGE_HOSTS else {host}
        if target.scheme != "https" or target.hostname not in allowed or target.port or target.username:
            return None
        return super().redirect_request(request, fp, code, message, headers, new_url)


OPENER = build_opener(WikimediaRedirect())


class PlainText(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts = []

    def handle_data(self, data):
        self.parts.append(data)


def strip_markup(value):
    parser = PlainText()
    parser.feed(value)
    return " ".join(" ".join(parser.parts).split())


def normalize(value):
    text = unicodedata.normalize("NFKC", value).casefold().replace("’", "'")
    return " ".join(re.sub(r"[‐‑‒–—−]", "-", text).strip(" ,;.").split())


def rows(path):
    with path.open(encoding="utf-8-sig", newline="") as source:
        yield from csv.DictReader(source)


def dump(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    staged = path.with_suffix(path.suffix + ".tmp")
    staged.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    staged.replace(path)


def write_picker_thumbnails(paths):
    """Create 2x-sized picker photos from the same credited source assets."""
    THUMBNAILS.mkdir(parents=True, exist_ok=True)
    for path in paths:
        name = Path(path).name
        with Image.open(ASSETS / name) as source:
            image = source.convert("RGB")
            image.thumbnail((72, 72), Image.Resampling.LANCZOS)
            image.save(THUMBNAILS / name, "WEBP", quality=75, method=4)


def inventory():
    verified = {row["dupe_url"] for row in rows(VERIFIED) if row["listing_audit_verdict"] in ACCEPTED}
    counts, published = Counter(), Counter()
    variants = defaultdict(Counter)
    for row in rows(INPUT):
        notes = {}
        for field in FIELDS:
            for note in row[field].split(" | "):
                if key := normalize(note):
                    notes.setdefault(key, note.strip())
        counts.update(notes.keys())
        if row["product_url"] in verified:
            published.update(notes.keys())
        for key, name in notes.items():
            variants[key][name] += 1
    originals = json.loads((ROOT / "src/data/originals.json").read_text())
    for row in originals:
        for note in row["notes"]:
            if key := normalize(note):
                variants[key][note] += 1
                counts.setdefault(key, 0)
    return counts, published, variants


def fetch(url, size_limit):
    request = Request(url, headers={"User-Agent": USER_AGENT})
    for attempt in range(2):
        try:
            with OPENER.open(request, timeout=10) as response:
                data = response.read(size_limit + 1)
                if len(data) > size_limit:
                    raise ValueError("Response exceeded size limit")
                return data
        except HTTPError as error:
            if error.code not in {429, 503} or attempt:
                raise
            wait = error.headers.get("Retry-After")
            time.sleep(min(8, int(wait)) if wait and wait.isdigit() else 2)


def api(host, params):
    params = {"action": "query", "format": "json", "formatversion": "2", **params}
    query = urlencode(params)
    key = hashlib.sha256((host + "?" + query).encode()).hexdigest()[:24]
    cache = WORK / "api" / (key + ".json")
    if cache.is_file():
        return json.loads(cache.read_text())
    data = json.loads(fetch(f"https://{host}/w/api.php?{query}", 4 * 1024 * 1024))
    if "error" in data:
        raise ValueError(str(data["error"]))
    dump(cache, data)
    return data


def batches(values, size=24):
    values = sorted(set(values))
    for offset in range(0, len(values), size):
        yield values[offset:offset + size]


def resolve_titles(host, batch, **params):
    query = api(host, {"titles": "|".join(batch), "redirects": "1", **params})["query"]
    rewrites = {item["from"]: item["to"] for item in query.get("normalized", []) + query.get("redirects", [])}
    pages = {page["title"]: page for page in query["pages"]}
    for title in batch:
        key = title
        for _ in range(6):
            if key not in rewrites:
                break
            key = rewrites[key]
        yield title, pages.get(key, {})


def collect_candidates(config, overrides):
    topics = config["topics"]
    leads = {}
    for batch in batches(topics.values(), 36):
        for title, page in resolve_titles("en.wikipedia.org", batch, prop="pageimages|pageprops", piprop="name"):
            if page.get("pageimage") and "disambiguation" not in page.get("pageprops", {}):
                leads[title] = "File:" + page["pageimage"].replace("_", " ")
    return {
        note: list(dict.fromkeys(filter(None, [overrides.get(note), leads.get(topics.get(note))])))
        for note in topics.keys() | overrides.keys()
    }


def commons_records(titles):
    records = {}
    for batch in batches(titles):
        for requested, page in resolve_titles(
            "commons.wikimedia.org", batch, prop="imageinfo",
            iiprop="url|size|mime|extmetadata", iilimit="1", iiurlwidth="500",
            iiextmetadatafilter="LicenseShortName|LicenseUrl|Artist|Attribution|Restrictions|ObjectName|ImageDescription",
        ):
            if not page.get("imageinfo"):
                continue
            info = page["imageinfo"][0]
            if info.get("mime") not in IMAGE_MIMES or min(info.get("width", 0), info.get("height", 0)) < 240:
                continue
            meta = {key: strip_markup(value["value"]) for key, value in info.get("extmetadata", {}).items()}
            license_name = meta.get("LicenseShortName", "")
            license_url = meta.get("LicenseUrl", "")
            artist = meta.get("Attribution") or meta.get("Artist")
            if meta.get("Restrictions") not in (None, "", "none"):
                continue
            # Use standard reuse licenses and retain the original licensing terms for the derivative.
            if re.fullmatch(r"CC BY(?:-SA)? [1-4]\.0", license_name):
                if not artist or not re.fullmatch(r"https?://creativecommons\.org/licenses/by(?:-sa)?/[1-4]\.0(?:/.*)?", license_url):
                    continue
            elif license_name == "CC0":
                license_url = "https://creativecommons.org/publicdomain/zero/1.0/"
            elif license_name == "Public domain":
                license_url = "https://creativecommons.org/publicdomain/mark/1.0/"
            else:
                continue
            if urlsplit(info["descriptionurl"]).hostname != "commons.wikimedia.org":
                continue
            records[requested] = {
                "title": page["title"].removeprefix("File:"), "artist": artist or "See source",
                "source": info["descriptionurl"], "license": license_name, "licenseUrl": license_url,
                "download": info.get("thumburl") or info["url"], "original": info["url"],
                "description": meta.get("ImageDescription", "")[:260],
            }
    return records


download_lock = threading.Lock()
next_download = 0.0


def materialize(record):
    global next_download
    if not record:
        return None
    key = hashlib.sha256(record["original"].encode()).hexdigest()[:24]
    temp = WORK / "converted" / (key + ".webp")
    if not temp.is_file():
        for url in dict.fromkeys([record["download"], record["original"]]):
            try:
                target = urlsplit(url)
                if target.scheme != "https" or target.hostname not in IMAGE_HOSTS or target.port or target.username:
                    continue
                with download_lock:
                    start = max(time.monotonic(), next_download)
                    next_download = start + 0.19
                time.sleep(max(0, start - time.monotonic()))
                body = fetch(url, IMAGE_LIMIT)
                with Image.open(io.BytesIO(body), formats=["JPEG", "PNG", "WEBP", "TIFF", "GIF"]) as original:
                    image = ImageOps.exif_transpose(original).convert("RGB")
                    if min(image.size) < 160:
                        continue
                    image.thumbnail((720, 720), Image.Resampling.LANCZOS)
                    image.save(temp, "WEBP", quality=83, method=4)
                break
            except (OSError, ValueError, Image.DecompressionBombError):
                pass
    if not temp.is_file():
        return None
    content = temp.read_bytes()
    filename = hashlib.sha256(content).hexdigest()[:20] + ".webp"
    with Image.open(io.BytesIO(content)) as image:
        width, height = image.size
    ready = WORK / "ready" / filename
    if not ready.is_file():
        ready.write_bytes(content)
    return {**{k: record[k] for k in ("title", "artist", "source", "license", "licenseUrl")},
            "path": "/images/notes/" + filename, "width": width, "height": height}


def pick_images(candidates, records):
    selected = {}
    unique = {record["original"]: record for record in records.values()}
    print(f"Checking {len(unique)} licensed image candidates", flush=True)
    with ThreadPoolExecutor(max_workers=5) as workers:
        images = dict(zip(unique, workers.map(materialize, unique.values())))
    for note, titles in candidates.items():
        for title in titles:
            if title in records and (image := images[records[title]["original"]]):
                selected[note] = image
                break
    return selected


def entries_for_notes(counts, published, variants, config, selected, representative_photos=()):
    aliases = config["aliases"]
    representative = config["representatives"]
    qualifiers = set("calabrian sicilian italian tunisian french haitian indonesian egyptian ceylon moroccan indian somalian chinese persian mexican turkish brazilian madagascan malagasy mexican bourbon".split())
    preparations = (" absolute", " essential oil", " oil", " extract", " essence")
    result = {}
    for key in sorted(counts, key=lambda n: (-published[n], -counts[n], n)):
        canonical = aliases.get(key, key)
        visual = representative.get(canonical, canonical)
        if canonical == visual and visual not in selected:
            prefix, _, rest = canonical.partition(" ")
            if prefix in qualifiers and rest:
                visual = aliases.get(rest, rest)
            for suffix in preparations:
                if visual.endswith(suffix):
                    material = visual.removesuffix(suffix)
                    visual = aliases.get(material, material)
                    break
        image = selected.get(visual)
        names = sorted(variants[key], key=lambda name: (-variants[key][name], name))
        result[key] = {
            "label": names[0], "variants": names[1:], "catalogListings": counts[key],
            "verifiedListings": published[key],
            "match": ("representative" if visual != canonical or visual in representative_photos else "direct") if image else "missing",
            **({"canonicalNote": canonical} if canonical != key else {}),
            **({"imageNote": visual, "image": image["path"]} if image else {}),
        }
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--publish", action="store_true", help="Write the approved manifest and gallery after review.")
    parser.add_argument("--supplement", action="store_true", help="Check only the supplied replacements and save them separately.")
    parser.add_argument("--review", type=Path, help="JSON review decisions with reject, representative, and replacements lists.")
    parser.add_argument("--offer", type=Path, action="append", default=[], help="Additional JSON object of Commons file title choices.")
    args = parser.parse_args()
    WORK.mkdir(parents=True, exist_ok=True)
    (WORK / "converted").mkdir(exist_ok=True)
    (WORK / "ready").mkdir(exist_ok=True)
    ASSETS.mkdir(parents=True, exist_ok=True)
    config = json.loads(CONFIG.read_text())
    counts, published, variants = inventory()
    overrides = {**config.get("files", {})}
    for path in args.offer:
        for key, value in json.loads(path.read_text()).items():
            overrides[normalize(key)] = value["title"] if isinstance(value, dict) else value
    overrides = {key: title if title.startswith("File:") else "File:" + title for key, title in overrides.items()}
    representative_photos = set()
    if args.publish:
        review = json.loads(args.review.read_text()) if args.review else parser.error("--publish requires --review")
        selected = json.loads((WORK / "selected.json").read_text())
        for key in review["reject"]:
            selected.pop(key, None)
        if review["replacements"]:
            replacements = json.loads((WORK / "replacements.json").read_text())
            selected.update({key: replacements[key] for key in review["replacements"]})
        representative_photos = set(review["representative"])
    else:
        candidates = {key: [title] for key, title in overrides.items()} if args.supplement else collect_candidates(config, overrides)
        records = commons_records([title for titles in candidates.values() for title in titles])
        selected = pick_images(candidates, records)
        dump(WORK / ("replacements.json" if args.supplement else "selected.json"), selected)
    entries = entries_for_notes(counts, published, variants, config, selected, representative_photos)
    counts_by_match = Counter(entry["match"] for entry in entries.values())
    print(f"{len(entries)} note labels; {dict(counts_by_match)}; {len(selected)} visual subjects", flush=True)
    if args.publish:
        from .render_note_catalog import write_gallery
        used = {entry.get("imageNote") for entry in entries.values()}
        photos = {image["path"]: {key: value for key, value in image.items() if key != "path"}
                  for note, image in selected.items() if note in used}
        for path in photos:
            filename = Path(path).name
            (ASSETS / filename).write_bytes((WORK / "ready" / filename).read_bytes())
        manifest = {"version": 1, "notes": entries, "photos": photos}
        dump(MANIFEST, manifest)
        notes_in_search = {}
        for key, entry in entries.items():
            canonical = entry.get("canonicalNote", key)
            occurrences = entry["verifiedListings"]
            # Keep isolated retailer copy fragments out of the public picker.
            if not occurrences or (occurrences == 1 and entry["match"] != "direct") or len(canonical) > 100:
                continue
            note = entries.get(canonical, entry)
            frequency = max(occurrences, notes_in_search.get(canonical, {}).get("frequency", 0))
            notes_in_search[canonical] = {"label": note["label"], "image": note.get("image"), "frequency": frequency}
        used_photos = {note["image"] for note in notes_in_search.values() if note["image"]}
        write_picker_thumbnails(used_photos)
        dump(SITE_MANIFEST, {
            "notes": notes_in_search,
            "photos": {path: photo for path, photo in photos.items() if path in used_photos},
            "aliases": {alias: key for alias, key in config["aliases"].items() if key in notes_in_search},
        })
        write_gallery(ARTIFACTS, manifest)


if __name__ == "__main__":
    main()
