import json
import re
import unicodedata
from functools import lru_cache
from pathlib import Path
from urllib.parse import urljoin, urlsplit

from bs4 import BeautifulSoup

from .sources import product_url


TIERS = ("top_notes", "heart_notes", "base_notes", "unranked_notes")
LABEL = re.compile(
    r"(?mi)(?:^|(?<=\n))[ \t]*(top|head|heart|middle|mid|base|dry.down|key|perfume|fragrance|scent|olfactory)?"
    r"[ \t]*(notes?|accords?)?[ \t]*:[ \t]*\n?[ \t]*"
)
STOP = re.compile(
    r"(?i)^(?:ingredients?|concentration|volume|gender|wearability|mood|(?:scent |fragrance )?(?:family|profile|journey)"
    r"|disclaimer|classification|recommended|best for|alcohol.free|cruelty.free|paraben.free)\b"
)
CLAIM = r"(?:inspired\s+by\b\s*:?\s*|(?:our\s+)?impression\s+of\s+|inspiration\s*:\s*)"
CLAIM_LINE = re.compile(rf"(?i)^\s*{CLAIM}(.+)")
PROSE_CLAIM = re.compile(
    rf"(?i)\b(?:{CLAIM}|our (?:interpretation|take) (?:on|of)\s+|(?:is|an?) interpretation of\s+)"
)
INLINE_TIER = re.compile(r"(?i)\s+(?=(?:top|heart|middle|base|dry.down)\s+notes?\s*:)")
DESCRIPTIVE_NOTE = re.compile(
    r"(?i)\b(?:awakens?|evokes?|creates?|wraps?|lingers?|adds?|gives?|delivers?|infuses?|offers?|"
    r"settles?|brings?|transports?|balances?|evolves?|harmoni[sz]es?|introduces?|perfect for|unfolds?)\b"
)
NOTE_SENTENCE = re.compile(
    r"(?i)(?:[.!?]\s+(?:This|It|The)\b|\s+(?:This (?:is|scent|fragrance)|while the (?:base|composition)|then followed by a base)\b)"
)
PROSE_NOTE_TIER = re.compile(
    r"(?i)^(?:begin|at (?:its|the)|embark|dive|anchoring|the fragrance|warm and grounding)\b"
    r"|\b(?:sets the stage|deeply sensual experience|a nod to|adding depth and complexity|fragrance settles)\b"
)
NON_PRODUCT = re.compile(
    r"(?i)\b(?:gift (?:cards?|sets?)|discovery (?:sets?|kits?|packs?|trios?)|(?:sample|travel) (?:sets?|kits?|packs?|atomizers?)"
    r"|bundles?|wholesale oils?|shipping protection|duos?|candles?|body (?:washes?|lotions?|oils?)"
    r"|reed diffusers?|solid (?:fragrances?|colognes?)|shaving soaps?)\b"
)
UNNAMED = re.compile(
    r"(?i)^(?:the (?:scent|smell|feeling|beauty|essence|idea|spirit|colors?|atmosphere|sweetness|elegance) (?:of|from)\b"
    r"|(?:our|your|my|this|a|an|designer|luxury|iconic|the iconic|one of)\s|original (?:creation|fragrance)\b)"
)
VERSION = re.compile(
    r"(?i)\b(?:eau de cologne|eau de toilette|eau de parfum|extrait de parfum|parfum|edc|edt|edp|extrait)(?=\s+by\s+|$)"
)
HOUSE_ALIASES = {
    "maison francis kurkdjian": ["mfk"], "yves saint laurent": ["ysl", "saint laurent"],
    "kilian": ["kilian paris", "by kilian"], "xerjoff": ["xerjoff xj 1861", "xerjoff 1861"],
    "dior": ["christian dior"],
}
NON_FRAGRANCE_ALT = {"almond-croissant", "lemon-tart", "pistachio-baklava", "coconut-macaroon",
                     "strawberry-shortcake", "vanilla-creme-brulee"}
REVIEWED_SOURCES = json.loads(Path(__file__).with_name("reviewed-sources.json").read_text(encoding="utf-8"))
DESC_SPLIT = r",\s+(?:this|a (?:fragrance|perfume|scent)|with|it|capturing|[A-Z][\w'’ -]{1,24} is)\b"
INSPIRATION_QUALIFIER = re.compile(
    r"""(?ix)^the\s+(?:
    (?:ever.popular|iconic|beloved|distinguished|legendary|luxurious|refined)\s+|
    [^.;]{2,70}?\b(?:charm|character|energy|spirit|allure|sophistication|profile|qualities)\s+(?:of|in)\s+
    )"""
)


def clean(value):
    return " ".join(str(value or "").translate(dict.fromkeys(map(ord, "\ufeff\u200b\u200c\u200d"))).split())


@lru_cache(maxsize=16384)
def normalized(value):
    value = unicodedata.normalize("NFKD", clean(value).casefold())
    value = re.sub(r"['’]s\b", "", value)
    value = "".join(c for c in value if not unicodedata.combining(c))
    return " ".join(re.findall(r"[a-z0-9]+", value))


def catalog_target(claim, originals):
    alias = re.fullmatch(r"(.+?)\s+\(([^()]+)\)", claim)
    if alias:
        first_id, first_version = match_catalog_target(alias[1], originals)
        alias_id, alias_version = match_catalog_target(alias[2], originals)
        if first_id and first_id == alias_id and (not first_version or not alias_version or first_version == alias_version):
            return first_id, first_version or alias_version
        return "", ""
    return match_catalog_target(claim, originals)


def match_catalog_target(claim, originals):
    target = normalized(claim)
    version_match = VERSION.search(target)
    version = ""
    if version_match:
        token = version_match[0].lower()
        version = {
            "edp": "Eau de Parfum", "edt": "Eau de Toilette", "edc": "Eau de Cologne",
            "eau de parfum": "Eau de Parfum", "eau de toilette": "Eau de Toilette",
            "eau de cologne": "Eau de Cologne", "extrait de parfum": "Extrait de Parfum",
            "extrait": "Extrait", "parfum": "Parfum",
        }[token]
        target = clean(target[:version_match.start()] + target[version_match.end():])
    matches = []
    for item in originals:
        house = normalized(item["house"])
        name = normalized(item["name"])
        aliases = {house, *HOUSE_ALIASES.get(house, [])}
        if target == name or any(target in {f"{alias} {name}", f"{name} by {alias}", f"{name} {alias}"}
                                 for alias in aliases):
            matches.append(item["id"])
    return (matches[0] if len(matches) == 1 else "", version)


def note_list(value):
    notes = []
    for raw in re.split(r"\s*(?:(?:,\s*(?:and|&)\s+|[,;•|])|\s+&\s+|\s+and\s+)\s*", value, flags=re.I):
        note = clean(raw).strip(" .:•–-")
        if note and len(note.split()) <= 8 and len(note) <= 65 and not STOP.match(note) and not DESCRIPTIVE_NOTE.search(note) and note.casefold() not in {n.casefold() for n in notes}:
            notes.append(note)
    return " | ".join(notes)


def description_lines(markup):
    soup = BeautifulSoup(markup or "", "html.parser")
    for node in soup(["script", "style", "template"]):
        node.decompose()
    for node in soup(["p", "div", "li", "br", "hr", "h1", "h2", "h3", "h4", "ul", "tr", "dl", "dt", "dd"]):
        node.insert_before("\n")
        node.append("\n")
    return [clean(line) for line in soup.get_text().splitlines() if clean(line)]


def parse_note_lines(lines):
    output = dict.fromkeys(TIERS, "")
    lines = [piece for line in lines for piece in INLINE_TIER.split(line)]
    for index, line in enumerate(lines):
        match = LABEL.match(line)
        if not match or not any(match.groups()):
            continue
        tier = match.group(1) or "notes"
        key = {
            "top": "top_notes", "head": "top_notes", "heart": "heart_notes", "middle": "heart_notes",
            "mid": "heart_notes", "base": "base_notes", "dry down": "base_notes", "dry-down": "base_notes",
        }.get(tier.lower(), "unranked_notes")
        value = line[match.end():].strip()
        if not value and index + 1 < len(lines):
            value = lines[index + 1]
            if LABEL.match(value):
                continue
            # Some sellers use one "Note name: description" row per ingredient.
            if key != "unranked_notes" and re.match(r"^[^:]{1,45}:\s+[A-Z]", value):
                values = []
                for entry in lines[index + 1:]:
                    if LABEL.match(entry) or STOP.match(entry) or not re.match(r"^[^:]{1,45}:\s+[A-Z]", entry):
                        break
                    values.append(entry.split(":", 1)[0])
                value = ", ".join(values)
        value = NOTE_SENTENCE.split(value, maxsplit=1)[0]
        value = re.split(r"(?i),?\s+(?:which|giving|adding|creating|providing|offering)\s+", value, maxsplit=1)[0]
        if value and not STOP.match(value) and len(value) < 420:
            output[key] = output[key] or note_list(value)
    return output


def parse_notes(markup):
    return parse_note_lines(description_lines(markup))


def image_url(image, base):
    if isinstance(image, list):
        image = image[0] if image else ""
    if isinstance(image, dict):
        image = image.get("src") or image.get("url") or image.get("contentUrl") or ""
    if not isinstance(image, str) or not image:
        return ""
    url = urljoin(base, image)
    parts = urlsplit(url)
    return url if parts.scheme == "https" and parts.hostname and not parts.username else ""


def objects(node):
    if isinstance(node, list):
        for item in node:
            yield from objects(item)
    if isinstance(node, dict):
        yield node
        yield from objects(node.get("@graph"))


def page_product(soup, url):
    base_parts = urlsplit(url)
    base = f"{base_parts.scheme}://{base_parts.netloc}"
    same = []
    unnamed = []
    for script in soup.select('script[type="application/ld+json"]'):
        try:
            schema = json.loads(script.string or script.get_text())
        except (ValueError, TypeError):
            continue
        for item in objects(schema):
            kind = item.get("@type", [])
            if not {"Product", "ProductGroup"}.intersection([kind] if isinstance(kind, str) else kind or []):
                continue
            declared = item.get("url") or item.get("@id")
            if isinstance(declared, str) and product_url(declared, base) == url:
                same.append(item)
            elif not declared:
                unnamed.append(item)
    canonical = soup.select_one('link[rel="canonical"][href]')
    if same:
        return next((item for item in same if item.get("aggregateRating")), same[0])
    if canonical and len(unnamed) == 1 and product_url(canonical["href"], base) == url:
        return unnamed[0]
    return {}


def rating_pair(rating, count, source, kind, scale=5):
    try:
        score = float(rating)
        total = int(str(count).replace(",", ""))
        if float(scale) == 5 and 0 < score <= 5 and total > 0:
            return score, total, f"{source}:{kind}"
    except (TypeError, ValueError, OverflowError):
        pass
    return (None, None, "")


def page_rating(soup, product, product_id, name):
    aggregate = product.get("aggregateRating")
    if isinstance(aggregate, dict):
        kind = "review_count" if aggregate.get("reviewCount") is not None else "rating_count"
        score = rating_pair(aggregate.get("ratingValue"),
                            aggregate.get("reviewCount" if kind == "review_count" else "ratingCount"),
                            "json_ld", kind, aggregate.get("bestRating", 5))
        if score[2]:
            return score
    if product_id and str(product_id).isdigit():
        for widget in soup.select(f'.jdgm-widget[data-id="{product_id}"]'):
            element = widget.select_one("[data-average-rating][data-number-of-reviews]")
            if element:
                result = rating_pair(element["data-average-rating"], element["data-number-of-reviews"],
                                     "judge_me", "review_count")
                if result[2]:
                    return result
        for element in soup.select(f'.loox-rating[data-id="{product_id}"][data-raters]'):
            result = rating_pair(element.get("data-rating"), element["data-raters"], "loox", "rating_count")
            if result[2]:
                return result
    if name:
        for element in soup.select('[itemprop="aggregateRating"]'):
            reviewed = element.select_one('[itemprop="itemReviewed"]')
            rating = element.select_one('[itemprop="ratingValue"]')
            count = element.select_one('[itemprop="reviewCount"], [itemprop="ratingCount"]')
            if reviewed and rating and count and clean(reviewed.get("content")).casefold() == name.casefold():
                score = rating_pair(rating.get("content"), count.get("content"), "microdata",
                                    "review_count" if count["itemprop"] == "reviewCount" else "rating_count")
                if score[2]:
                    return score
    return None, None, ""


def product_rating(markup, url, product_id, name=""):
    soup = BeautifulSoup(markup, "html.parser")
    return page_rating(soup, page_product(soup, url), product_id, name)


def trim_claim(value):
    value = re.split(r"(?i)\s*(?:\|(?!\s*\d)|\bunisex fragrance\b|[✔❤️⭐])", value, maxsplit=1)[0]
    value = re.split(r'''(?<!\bNo)(?<!\bSt)(?<!\bDr)(?<![ \t][A-Z])\.["”]?\s+(?=[A-Z])|\s+[–—]\s+''',
                     value, maxsplit=1, flags=re.I)[0]
    value = re.split(DESC_SPLIT + r"|;\s+(?:it|this|the fragrance)\b", value, maxsplit=1)[0]
    value = re.sub(r"(?i)\s*[-–—]?\s*\b(?:sold out|back in stock)\b[!.]*$", "", value)
    return clean(value).strip(" :;,.–—-\"“”")


def subject_claim(lines, store, vendor, tags):
    vendor_match = CLAIM_LINE.match(vendor)
    if store == "scentra":
        declared = [tag for tag in tags if CLAIM_LINE.match(tag)]
        if len(declared) == 1:
            return clean(CLAIM_LINE.match(declared[0])[1]), declared[0]
        if vendor_match:
            return clean(vendor_match[1]), vendor
    labeled = [(trim_claim(match[1]), line) for line in lines[:18] if (match := CLAIM_LINE.match(line))]
    if store == "alt" and vendor_match:
        target = clean(vendor_match[1])
        # Prefer a full seller label containing the store's shorter structured target.
        for candidate, evidence in reversed(labeled):
            if candidate and normalized(target) in normalized(candidate) and re.search(r"(?i)\bby\b", candidate):
                return candidate, evidence[:240]
        return target, vendor
    if store == "alexandria" and vendor_match:
        return clean(vendor_match[1]), vendor
    if labeled:
        claim, evidence = labeled[0]
        if not UNNAMED.match(claim) or store != "dua":
            return polish_claim(claim, tags), evidence[:240]
    if store in {"dua", "alexandria"}:
        for line in lines[:12]:
            for match in PROSE_CLAIM.finditer(line):
                claim = polish_claim(trim_claim(line[match.end():]), tags)
                named_house = bool(re.search(r"\sby\s+\S|[’']s\s+[A-Z]", claim))
                tagged_house = any(
                    len(tag) > 3 and not tag.startswith("All ") and normalized(claim).startswith(normalized(tag) + " ")
                    for tag in tags
                )
                if (named_house or tagged_house) and not UNNAMED.match(claim) and 2 < len(claim) <= 115:
                    return claim, clean(line[max(0, match.start() - 10):match.end() + len(claim) + 110])[:240]
    if store == "dua" and "Inspired Expression" in tags:
        for line in lines[:5]:
            match = re.search(r"(?i)\b(?:brings|interpretation of) the (?:radiant )?(?:allure|character) of (.+?\sby\s.+?)(?:\sinto\s|\.\s|$)", line)
            if match:
                return polish_claim(trim_claim(match[1]), tags), line[:240]
    return "", ""


def polish_claim(claim, tags):
    claim = re.sub(r"(?i)^is\s+", "", claim)
    claim = INSPIRATION_QUALIFIER.sub("", claim)
    if " by " in claim:
        for tag in sorted(tags, key=len, reverse=True):
            # A seller's explicit house tag can identify where a prose attribution ends.
            match = re.search(
                rf"(?i)\bby\s+{re.escape(tag)}(?=,|\s+(?:is|was|into|which|thoughtfully|and brings|captures?"
                r"|doesn[’']t|for a|timeless|brings?|creates?|adds?)\b)", claim
            )
            if match:
                return claim[:match.end()].strip()
        claim = re.split(r"(?i)(?<=\w),\s+", claim, maxsplit=1)[0]
    return claim


def alt_notes(lines, name):
    # Use an explicitly labeled note pyramid first. Older product copy has a
    # single product-named paragraph that lists each tier in prose.
    notes = parse_note_lines([
        line for line in lines if not ((label := LABEL.match(line)) and PROSE_NOTE_TIER.search(line[label.end():]))
    ])
    if any(notes.values()):
        return notes
    for line in lines[:12]:
        if name.casefold() not in line.casefold() or not re.search(r"(?i)\bfeatures top notes of\b", line):
            continue
        phrases = (
            ("top_notes", r"top notes of (.*?)(?:, giving|, which|[.!])"),
            ("heart_notes", r"a heart of (.*?)(?:, adding|, which|[.!])"),
            ("base_notes", r"base notes of (.*?)(?:, giving|, which| offer |[.!])"),
        )
        for tier, pattern in phrases:
            if match := re.search(pattern, line, flags=re.I):
                notes[tier] = note_list(match[1])
        break
    return notes


def excluded_product(title, kind, handle, tags):
    return (bool(NON_PRODUCT.search(f"{title} {kind} {handle.replace('-', ' ')}"))
            or bool(re.search(r"(?i)\b(?:set|collection pack|shampoo bar|eyebrow serum|room spray)$", title))
            or handle.startswith(("wholesale-", "pr-package-", "not-for-sale"))
            or any(tag.casefold() in {"bundle", "sample set", "gift card"} for tag in tags))


def feed_product(product, store, url):
    name = clean(product.get("title"))
    kind = clean(product.get("product_type"))
    tags = product.get("tags") or []
    if isinstance(tags, str):
        tags = tags.split(",")
    if not name or excluded_product(name, kind, product["handle"], tags):
        return None
    lines = description_lines(product.get("body_html"))
    brand_text = clean(product.get("vendor"))
    hints = " ".join([name, *tags, *lines[:3]]).casefold()
    hybrid = bool(re.search(r"\bhybrid(?:s| of| inspired| expression| creation)?\b|\btr(?:i|y)brid\b", hints))
    claim, evidence = subject_claim(lines, store, brand_text, tags)
    if store == "oil-perfumery":
        title_match = re.match(r"(?i)^oil perfumery impression of\s+(.+)", name)
        if title_match:
            claim, evidence = title_match[1].strip(), name
    original = (
        store == "alt" and (product["handle"] in NON_FRAGRANCE_ALT or any(
            re.match(r"(?i)^ALT\. Original (?:Fragrance|Creation)", line) or "dessert collection" in line.casefold()
            for line in lines[:4]
        ))
        or store == "alexandria" and re.search(r"(?i)\b(?:an |alexandria fragrances )original creation\b", hints)
        or store == "dua" and "original blend" in {tag.casefold() for tag in tags} and "Inspired Expression" not in tags
    )
    if original:
        claim, evidence = "", ""
    media = product.get("images") or []
    format_type = "oil" if store == "oil-perfumery" or re.search(r"(?i)roll[ -]?on|perfume oil", name) else "spray"
    notes = alt_notes(lines, name) if store == "alt" else parse_note_lines(lines)
    correction = REVIEWED_SOURCES.get(f"{store}/{product['handle']}")
    if correction and not original:
        source_text = " ".join([brand_text, *tags, *lines]).casefold()
        if all(anchor.casefold() in source_text for anchor in correction["requires"]):
            claim, evidence = correction["inspired_by"], " | ".join(correction["requires"])
            notes.update({tier: correction[tier] for tier in TIERS if tier in correction})
    return {
        "product_name": name, "seller_product_id": str(product.get("id") or ""), "format": format_type,
        "image_url": image_url(media, url), "inspired_by": claim, "inspiration_evidence": evidence,
        "hybrid": hybrid, **notes,
    }


def dossier_product(markup, url):
    soup = BeautifulSoup(markup, "html.parser")
    product = page_product(soup, url)
    brand = product.get("brand")
    brand_text = clean(brand.get("name") if isinstance(brand, dict) else brand)
    name = clean(product.get("name"))
    if not name or excluded_product(name, "", url.rsplit("/", 1)[-1], []):
        return None
    match = re.match(r"(?i)^dossier\s+inspired by\s+(.+)", brand_text)
    notes = dict.fromkeys(TIERS, "")
    for tier, label in [("top_notes", "top:"), ("heart_notes", "middle:"), ("base_notes", "base:")]:
        node = soup.find(string=lambda value: value.strip().casefold() == label)
        if node and node.parent and node.parent.parent:
            sibling = node.parent.parent.find_next_sibling("div")
            if sibling:
                notes[tier] = note_list(sibling.get_text(" ", strip=True))
    rating, count, rating_method = page_rating(soup, product, None, name)
    return {
        "product_name": name, "seller_product_id": "", "format": "spray",
        "image_url": image_url(product.get("image"), url),
        "inspired_by": trim_claim(match[1]) if match else "",
        "inspiration_evidence": brand_text if match else "", "hybrid": False,
        "vendor_rating": rating, "vendor_count": count, "rating_method": rating_method, **notes,
    }


def classify(row, originals):
    claim = row["inspired_by"]
    if not claim:
        return "no_explicit_inspiration"
    parts = re.split(r"\s+(?:and|&)\s+", claim, flags=re.I)
    known_targets = sum(bool(catalog_target(part, originals)[0]) for part in parts) if len(parts) > 1 else 0
    if (row["hybrid"] or known_targets > 1 or re.search(r"(?i)\b(?:our versions?|blend of|hybrid of)\b|\s\+\s", claim)
            or len(re.findall(r"(?i)\bby\b|[’']s\b", claim)) > 1 and len(parts) > 1):
        return "hybrid_inspiration"
    if (UNNAMED.match(claim) and not claim.casefold().startswith("the spirit of dubai")) or len(claim) > 115 or re.search(
        r"(?i)\b(?:notes? of|is a|its inspiration|drawn from|opens|has a(?! gun\b)|that feels|fragrance that|you can|same scent"
        r"|combined with|masterpiece by|vaulted gem|and (?:by|our version)|captures? (?:that|depth)|doesn[’']t just"
        r"|timeless allure of|but rewritten|we bring you|for a timeless experience|perfume parlour creation)\b", claim
    ):
        return "ambiguous_inspiration"
    if not row["image_url"]:
        return "missing_product_image"
    if not any(row[tier] for tier in TIERS):
        return "missing_extractable_notes"
    return ""
