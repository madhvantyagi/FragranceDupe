import gzip
import hashlib
import io
import json
import re
import time
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from urllib.error import HTTPError, URLError
from urllib.parse import urljoin, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from urllib.robotparser import RobotFileParser


USER_AGENT = "DubeCatalog/1.0"
BODY_LIMIT = 12 * 1024 * 1024


class FetchError(Exception):
    pass


class StorePaused(FetchError):
    pass


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def product_url(url, base):
    parts = urlsplit(urljoin(base, url))
    if f"{parts.scheme}://{parts.netloc}" != base:
        return None
    if not re.fullmatch(r"/products/[a-z0-9][a-z0-9-]*/?", parts.path):
        return None
    return base + parts.path.rstrip("/")


def sitemap_links(body):
    root = ET.fromstring(body)
    return [loc.text.strip() for entry in root for loc in entry
            if loc.tag.rsplit("}", 1)[-1] == "loc" and loc.text]


class StoreClient:
    def __init__(self, base, cache, hours, delay, offline=False):
        self.base = base
        self.cache = cache
        self.hours = hours
        self.delay = delay
        self.offline = offline
        self.last_request = 0.0
        self.paused = ""
        self.requests = 0
        self.cache_hits = 0
        self.opener = build_opener(NoRedirect)
        self.robots = RobotFileParser()
        try:
            body, _ = self.get(base + "/robots.txt", robots=True)
            self.robots.parse(body.decode("utf-8", errors="replace").splitlines())
        except FetchError as error:
            if str(error) != "HTTP 404":
                raise StorePaused(f"robots.txt unavailable: {error}") from error
            self.robots.parse([])
        self.delay = max(self.delay, self.robots.crawl_delay(USER_AGENT) or 0)
        request_rate = self.robots.request_rate(USER_AGENT)
        if request_rate and request_rate.requests:
            self.delay = max(self.delay, request_rate.seconds / request_rate.requests)

    def get(self, url, *, robots=False, redirects=0):
        parts = urlsplit(url)
        if f"{parts.scheme}://{parts.netloc}" != self.base:
            raise FetchError("URL outside configured retailer")
        if not robots and not self.robots.can_fetch(USER_AGENT, url):
            raise FetchError("disallowed by robots.txt")
        key = hashlib.sha256(url.encode()).hexdigest()
        file = self.cache / f"{key}.gz"
        if file.is_file() and (self.offline or time.time() - file.stat().st_mtime < self.hours * 3600):
            try:
                with gzip.open(file, "rb") as zipped:
                    body = zipped.read(BODY_LIMIT + 1)
                if len(body) <= BODY_LIMIT:
                    self.cache_hits += 1
                    return body, datetime.fromtimestamp(file.stat().st_mtime, timezone.utc).isoformat()
            except (OSError, EOFError):
                pass
        if self.paused:
            raise StorePaused(self.paused)
        if self.offline:
            raise FetchError("response unavailable in cache")
        if self.last_request:
            time.sleep(max(0, self.delay - (time.monotonic() - self.last_request)))
        req = Request(url, headers={"User-Agent": USER_AGENT, "Accept-Encoding": "gzip"})
        self.requests += 1
        self.last_request = time.monotonic()
        try:
            with self.opener.open(req, timeout=18) as res:
                payload = res.read(BODY_LIMIT + 1)
                if res.headers.get("Content-Encoding", "").lower() == "gzip":
                    with gzip.GzipFile(fileobj=io.BytesIO(payload)) as zipped:
                        payload = zipped.read(BODY_LIMIT + 1)
        except HTTPError as error:
            with error:
                status = error.code
                location = error.headers.get("Location")
            if status in (301, 302, 303, 307, 308) and location and redirects < 2:
                target = urljoin(url, location)
                if not robots and product_url(url, self.base) and product_url(target, self.base) != product_url(url, self.base):
                    raise FetchError("redirect to a different product")
                return self.get(target, robots=robots, redirects=redirects + 1)
            if status in (401, 403, 429, 503):
                self.paused = f"HTTP {status}; stopped retailer requests for this run"
                raise StorePaused(self.paused) from error
            raise FetchError(f"HTTP {status}") from error
        except (OSError, EOFError, URLError) as error:
            raise FetchError(str(error)) from error
        if len(payload) > BODY_LIMIT:
            raise FetchError("response exceeds 12 MiB")
        partial = file.with_suffix(".tmp")
        partial.write_bytes(gzip.compress(payload, compresslevel=3))
        partial.replace(file)
        return payload, datetime.fromtimestamp(file.stat().st_mtime, timezone.utc).isoformat()


def shopify_feed(client, max_pages, errors, page_size=250):
    seen = set()
    for page in range(1, max_pages + 1):
        url = f"{client.base}/products.json?limit={page_size}&page={page}"
        try:
            body, timestamp = client.get(url)
            products = json.loads(body)["products"]
            if not isinstance(products, list):
                raise ValueError("missing product list")
        except (FetchError, ValueError, TypeError, KeyError) as error:
            errors.append((url, str(error)))
            return
        fresh = 0
        for product in products:
            handle = product.get("handle", "")
            link = product_url(f"/products/{handle}", client.base)
            if link and link not in seen:
                seen.add(link)
                fresh += 1
                yield link, product, url, timestamp
        if len(products) < page_size or fresh == 0:
            return
    errors.append((url, f"feed pagination capped at {max_pages} pages"))


def sitemap_products(client, errors):
    urls = [client.base + "/sitemap.xml"]
    seen_maps = set()
    seen_products = set()
    while urls and len(seen_maps) < 30:
        url = urls.pop(0)
        if url in seen_maps:
            continue
        seen_maps.add(url)
        try:
            body, _ = client.get(url)
            links = sitemap_links(body)
        except (FetchError, ET.ParseError) as error:
            errors.append((url, str(error)))
            if isinstance(error, StorePaused):
                return
            continue
        for link in links:
            product = product_url(link, client.base)
            if product and product not in seen_products:
                seen_products.add(product)
                yield product
            elif urlsplit(link).path.endswith(".xml") and not re.search(r"sitemap_(?:blogs|pages|collections)", link):
                urls.append(link)
    if urls:
        errors.append((client.base, "sitemap traversal capped at 30 files"))
