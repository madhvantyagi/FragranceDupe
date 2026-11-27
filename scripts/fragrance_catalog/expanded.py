import json
import re
from html import unescape
from urllib.parse import urljoin, urlsplit

from bs4 import BeautifulSoup

from .extract import (
    CLAIM_LINE, TIERS, REVIEWED_SOURCES, clean, description_lines, feed_product, image_url, note_list,
    normalized, page_product, page_rating, parse_note_lines, rating_pair, trim_claim,
)
from .sources import FetchError, StorePaused, product_url


EXTRA_STORES = {
    "montagne": ("Montagne Parfums", "https://www.montagneparfums.com"),
    "perfume-parlour": ("Perfume Parlour", "https://perfume-parlour.co.uk"),
    "essence-vault": ("The Essence Vault", "https://www.theessencevault.co.uk"),
    "chez-pierre": ("Chez Pierre", "https://chez-pierre.com"),
    "scentual-obsessions": ("Scentual Obsessions", "https://www.scentualobsessionsperfume.com"),
    "mod-fragrances": ("Mod Fragrances", "https://modfragrances.com"),
    "eternal": ("Eternal Perfume Oils", "https://eternalperfumeoils.com"),
    "eden": ("Eden Perfumes", "https://edenperfumes.co.uk"),
    "divain-us": ("DIVAIN", "https://divainparfums.co"),
}
DIRECT_CATALOGS = {"montagne", "eden", "divain-us"}
PAGE_METADATA = {"chez-pierre", "essence-vault", "eden", "divain-us"}
TIER_LABEL = re.compile(r"(?i)^(?:•\s*)?(tops?|heart|middle|base|bottom)\s+notes?\s*[:–—-]?\s*(.*)$")
INLINE_MARKETERS = re.compile(
    r"(?i)(?:^notes\s*:\s*|[;\s]+\s*)(?=(?:tops?|heart|middle|base|bottom)\s+notes?\s*(?:are\b|is\b|[:–—-]))"
)
PROSE_NOTES = re.compile(r"(?i)(?:[.!?]\s+|^(?:an?|the|your|this)\s+|\b(?:mingles|undertones|intrigue|combining|which)\b)")
NOTE_COPY = re.compile(
    r"(?i)^(?:at the\b|a |an |the |this |your |warm$|grounding$|grounded\b|refreshing bursts?\b)"
    r"|\b(?:aromatic freshness|awaken|blends? warmth|captivating trail|creates?|energize|enhanced with|evokes?|fragrance is"
    r"|intertwined|leaving|provides?|rich notes of|sets? a|with the playful|encompass(?:es)?|cools with|features a trail"
    r"|rounds out|grounding the scent|inviting opening|softened by|the fluffy|sugary sweetness of)\b"
)


def build_row(name, claim, evidence, photo, product_id="", format_type="spray"):
    return {
        "product_name": name, "inspired_by": claim, "inspiration_evidence": evidence,
        "image_url": photo, "seller_product_id": product_id, "format": format_type,
        "hybrid": False, **dict.fromkeys(TIERS, ""),
    }


def explicit_claim_at_start(text):
    match = CLAIM_LINE.match(text)
    return trim_claim(match[1]) if match else ""


def formatted_notes(lines):
    structured = []
    for line in lines:
        for piece in filter(None, INLINE_MARKETERS.split(line)):
            match = TIER_LABEL.fullmatch(piece)
            if match:
                tier = {"bottom": "base", "tops": "top"}.get(match[1].casefold(), match[1])
                text = re.sub(r"(?i)^(?:are|is)\s+", "", match[2]).replace(" · ", ", ")
                structured.append(f"{tier} Notes: {text}")
            else:
                structured.append(piece)
    return parse_note_lines(structured)


def enhanced_feed_product(product, store, url):
    row = feed_product(product, store, url)
    if row is None:
        return None
    title = row["product_name"]
    kind = clean(product.get("product_type")).casefold()
    vendor = clean(product.get("vendor"))
    lines = description_lines(product.get("body_html"))
    formatted = formatted_notes(lines)
    for tier in TIERS:
        row[tier] = formatted[tier]
    if store == "perfume-parlour":
        # The shop also resells other houses and lists separate Express products.
        if kind == "arabian perfumes" or not re.search(r"(?:-\s*|\s)\d{4}$", title):
            return None
        row["format"] = "multiple"
        row["hybrid"] = row["hybrid"] or "bifusion" in " ".join([vendor, *lines[:3]]).casefold()
        for tier in TIERS:
            row[tier] = " | ".join(piece for piece in row[tier].split(" | ") if not NOTE_COPY.search(piece))
        if claim := explicit_claim_at_start(vendor):
            claim = re.sub(r"(?i)\s*by\s+[®™]\s*$", "", claim)
            evidence = vendor
            if re.search(r"(?i)^\s*by\b", claim) or normalized(claim) == "perfume parlour creation":
                claim = ""
            elif normalized(claim) and normalized(kind).startswith(normalized(claim) + " by "):
                claim = clean(product["product_type"]).rstrip("®™")
                evidence = f"{vendor} | {product['product_type']}"
            row.update(inspired_by=claim, inspiration_evidence=evidence)
        else:
            for line in lines[:8]:
                match = re.match(r"(?i)(?:belong[s]? to the olfactory notes family similar to|similar to|our version of)\s+(.+)", line)
                if match:
                    row.update(inspired_by=trim_claim(match[1]), inspiration_evidence=line[:240])
                    break
    elif store == "essence-vault":
        match = re.fullmatch(r"(?i)inspired by\s+(.+?)\s+-\s+(\d+)", title)
        if not match or kind != "eau de parfum":
            return None
        target = match[1]
        for line in lines[:5]:
            prose = re.match(rf"(?i)no\.\s*{match[2]}\s+is inspired by\s+(.+?)(?=,|\.\s|\s+and opens|\s+opens|$)", line)
            if prose and len(prose[1]) < 100:
                target = prose[1]
                break
        row.update(inspired_by=target, inspiration_evidence=title if target == match[1] else prose[0])
    elif store == "chez-pierre":
        # Brand and target labels live on the product page, outside the feed description.
        if len(product.get("tags") or []) <= 2 or not kind:
            return None
    elif store == "scentual-obsessions":
        match = re.search(r"(?i)\s+(?:-\s*)?inspired by\s+(.+)", title)
        if match:
            row.update(inspired_by=trim_claim(match[1]), inspiration_evidence=title)
        row["hybrid"] = row["hybrid"] or bool(re.search(r"(?i)\bhybrid|blend of our versions\b", " ".join(lines[:3])))
    elif store == "eternal":
        if kind != "perfume oil":
            return None
        target = explicit_claim_at_start(re.sub(r"\s*-\s*\$[\d,.]+$", "", vendor))
        row.update(inspired_by=target, inspiration_evidence=vendor if target else "", format="oil")
        # The store states note groups in phrases such as "a floral heart of ...".
        for line in lines[:28]:
            match = re.match(r"(?i)(?:an?|the)\s+(?:[\w-]+\s+){0,4}(opening|top|heart|base)\s+(?:of|with)\s+(.+)", line)
            if not match:
                continue
            tier = "top" if match[1].casefold() == "opening" else match[1].casefold()
            value = re.split(r"(?i)\s+that\b|,\s+(?:creating|bringing|delivering|adding|combining)\b|[.]", match[2], maxsplit=1)[0]
            row[f"{tier}_notes"] = row[f"{tier}_notes"] or note_list(value)
    elif store == "mod-fragrances":
        if kind != "perfume":
            return None
        for line in lines:
            match = TIER_LABEL.fullmatch(line)
            if match and PROSE_NOTES.search(match[2]):
                tier = {"middle": "heart", "bottom": "base"}.get(match[1].casefold(), match[1].casefold())
                row[f"{tier}_notes"] = ""
        for tier in TIERS:
            if any(NOTE_COPY.search(piece) or PROSE_NOTES.search(piece) for piece in row[tier].split(" | ")):
                row[tier] = ""
        row["hybrid"] = row["hybrid"] or "the mashup series" in " ".join(lines[:5]).casefold()
        if not row["inspired_by"]:
            for line in lines[:5]:
                match = re.search(r"(?i)\binspired by\s+(.+?)(?=,\s|\.\s|$)", line)
                if match and len(match[1]) <= 90:
                    row.update(inspired_by=trim_claim(match[1]), inspiration_evidence=match[0])
                    break
        if ":" in row["inspired_by"]:
            row["inspired_by"] = row["inspired_by"].split(":", 1)[0].strip()
        if row["inspired_by"].endswith(")") and "(" not in row["inspired_by"]:
            row["inspired_by"] = row["inspired_by"].rstrip(")").strip()
    correction = REVIEWED_SOURCES.get(f"{store}/{product['handle']}")
    if correction:
        joined = " ".join([title, vendor, kind, *lines]).casefold()
        if all(anchor.casefold() in joined for anchor in correction["requires"]):
            row.update(inspired_by=correction["inspired_by"], inspiration_evidence=" | ".join(correction["requires"]))
    return row


def direct_link(base, path, pattern):
    url = urljoin(base, path)
    parts = urlsplit(url)
    if f"{parts.scheme}://{parts.netloc}" == base and re.fullmatch(pattern, parts.path):
        return base + parts.path
    return ""


def montagne_rows(client):
    source = client.base + "/fragrance?format=json"
    data, stamp = client.get(source)
    for item in json.loads(data)["items"]:
        title = clean(item.get("title"))
        url = direct_link(client.base, item.get("fullUrl", ""), r"/fragrance/[a-z0-9-]+/?")
        if not title or not url or re.search(r"(?i)\b(?:sample|discovery|gift card)\b", title):
            continue
        match = re.fullmatch(r"(?i)(.+?)\s+inspired by\s+(.+)", title)
        row = build_row(match[1] if match else title, match[2] if match else "", title,
                        image_url(item.get("assetUrl"), url), item.get("id", ""))
        claim = re.sub(r"(?i)\b(?:Dolce and Gabbana|Zadig and Voltaire|Bath and Body Works)\b", "", row["inspired_by"])
        row["hybrid"] = bool(re.search(r"(?i)\band\s+(?:aventus|imagination|br 540|creed|parfums de marly)\b", claim))
        # Collection excerpts contain a series of independent <pre> blocks.
        markup = (item.get("excerpt") or "").replace("</pre>", "</pre>\n")
        row.update(formatted_notes(description_lines(markup)))
        yield {**row, "product_url": url, "data_source_url": source, "checked_at": stamp}


def eden_rows(client, max_pages):
    for page in range(1, max_pages + 1):
        source = f"{client.base}/wp-json/wc/store/v1/products?per_page=100&page={page}"
        try:
            data, stamp = client.get(source)
        except FetchError as error:
            if str(error) == "HTTP 400" and page > 1:
                return
            raise
        products = json.loads(data)
        for item in products:
            title = clean(unescape(item["name"]))
            match = re.fullmatch(r"(?i)(.+?)\s*®?\s+inspired\s+[^–—]{1,32}?\bperfume\s*[-–—]\s*no\.?\s*(\d+)", title)
            url = direct_link(client.base, item["permalink"], r"/shop/[a-z0-9-]+/")
            if not match or not url:
                continue
            claim = match[1].strip().rstrip("®").strip()
            row = build_row(title, claim, title, image_url(item.get("images"), url), str(item["id"]))
            row.update(formatted_notes(description_lines(item.get("description"))))
            rating, count, method = rating_pair(item.get("average_rating"), item.get("review_count"),
                                                "woocommerce", "review_count")
            if method:
                row.update(vendor_rating=rating, vendor_count=count, rating_method=method, rating_checked_at=stamp)
            yield {**row, "product_url": url, "data_source_url": source, "checked_at": stamp}
        if len(products) < 100:
            return


def divain_rows(client):
    source = client.base + "/pages/perfume-dupe-list"
    body, stamp = client.get(source)
    soup = BeautifulSoup(body, "html.parser")
    entries = {}
    conflicts = set()
    for link in soup.select('li a[href*="/products/divain-"]'):
        match = re.fullmatch(r"(?i)(.+?)\s*[-–—→]\s*divain\.\s*(\d+)", clean(link.get_text(" ", strip=True)))
        if not match:
            continue
        number = match[2]
        url = product_url(link["href"], client.base)
        if url != f"{client.base}/products/divain-{number}":
            continue
        if number in entries and normalized(entries[number][0]) != normalized(match[1]):
            conflicts.add(number)
        entries[number] = (match[1], url)
    for number, (claim, url) in entries.items():
        if number in conflicts:
            continue
        row = build_row(f"divain.{number}", claim, f"{claim} → divain.{number}", "", number)
        yield {**row, "product_url": url, "data_source_url": source, "mapping_source_url": source, "checked_at": stamp}


def notes_from_sections(soup, selector):
    lines = [clean(x.get_text(" ", strip=True)) for x in soup.select(selector)]
    return formatted_notes(lines)


def page_metadata(store, page, row, stamp):
    soup = BeautifulSoup(page, "html.parser")
    page_url = row["product_url"]
    notes = {}
    main = soup.select_one("main") or soup
    if store == "chez-pierre":
        inspiration = main.select_one(".cp-insp__name")
        if inspiration:
            claim = clean(inspiration.get_text(" ", strip=True))
            row.update(inspired_by=claim, inspiration_evidence=f"Inspired by {claim}", mapping_source_url=page_url)
        for candidate in main.select(".metafield-multi_line_text_field"):
            parsed = formatted_notes(description_lines(str(candidate)))
            if any(parsed.values()):
                notes = parsed
                break
    elif store == "essence-vault":
        notes = notes_from_sections(main, "li")
    elif store == "eden":
        notes = notes_from_sections(main, ".product-ingredient-group h4, .product-ingredient-group p")
        notes = {key: val.replace(". ", " | ") for key, val in notes.items()}
    elif store == "divain-us":
        notes = notes_from_sections(main, ".p-tier b, .p-tier p, .product-notes h3, .product-notes p")
        if not any(notes.values()):
            for el in main.find_all(["h2", "h3", "h4", "b", "strong", "dt"]):
                if TIER_LABEL.fullmatch(clean(el.get_text(" ", strip=True))):
                    sibling = el.find_next_sibling("p")
                    if sibling:
                        notes.update({k: v for k, v in formatted_notes([
                            clean(el.get_text()), clean(sibling.get_text())
                        ]).items() if v})
    for tier in TIERS:
        if notes.get(tier):
            row[tier] = notes[tier]
            row["notes_source_url"] = page_url
    if store in {"chez-pierre", "essence-vault", "divain-us"}:
        product = page_product(soup, page_url)
        if store == "divain-us":
            image = next((el["src"] for el in main.select("img[src][alt]") if normalized(row["product_name"]) ==
                          normalized(el["alt"]) and "frasco" in el["src"]), "")
            if not image:
                image = next((el["src"] for el in main.select("img[src][alt]") if
                              normalized(el["alt"]).startswith(normalized(row["product_name"]) + " eau de parfum")), "")
            row["image_url"] = image_url(image, page_url)
        rating, count, method = page_rating(soup, product, row["seller_product_id"], row["product_name"])
        if method:
            row.update(vendor_rating=rating, vendor_count=count, rating_method=method, rating_checked_at=stamp)


def enrich_metadata(client, store, rows, limit, errors):
    checked = 0
    for row in rows:
        if checked >= limit and not client.offline:
            break
        url = row["product_url"]
        try:
            data, stamp = client.get(url)
        except FetchError as error:
            if not client.offline:
                errors.append((url, str(error)))
            if isinstance(error, StorePaused):
                break
            continue
        page_metadata(store, data, row, stamp)
        checked += 1
    return checked
