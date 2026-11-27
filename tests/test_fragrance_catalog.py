import unittest

from scripts.fragrance_catalog.extract import catalog_target, classify, feed_product, parse_notes, product_rating, trim_claim
from scripts.fragrance_catalog.expanded import divain_rows, enhanced_feed_product, formatted_notes
from scripts.fragrance_catalog.sources import product_url, sitemap_links


class FragranceCatalogTests(unittest.TestCase):
    def test_does_not_equate_flankers_with_the_base_scent(self):
        originals = [{"id": "sauvage", "house": "Dior", "name": "Sauvage"}]
        self.assertEqual(catalog_target("Dior Sauvage EDP", originals), ("sauvage", "Eau de Parfum"))
        self.assertEqual(catalog_target("Dior Sauvage Elixir", originals)[0], "")
        self.assertEqual(catalog_target("Dior Sauvage (Elixir)", originals)[0], "")

    def test_redundant_house_alias_is_safe_to_remove(self):
        originals = [{"id": "libre", "house": "Yves Saint Laurent", "name": "Libre"}]
        self.assertEqual(catalog_target("Yves Saint Laurent Libre (YSL Libre)", originals), ("libre", ""))

    def test_notes_stay_in_their_tiers(self):
        markup = """
        <p><strong>Top Notes:</strong><br>Bergamot, Apple</p>
        <p><strong>Middle Notes:</strong> Iris &amp; Jasmine</p>
        <p>Base: Leather, Musk<br>Ingredients: Alcohol, Aqua</p>
        """
        self.assertEqual(
            parse_notes(markup),
            {"top_notes": "Bergamot | Apple", "heart_notes": "Iris | Jasmine",
             "base_notes": "Leather | Musk", "unranked_notes": ""},
        )

    def test_inline_tiers_and_terminal_conjunctions(self):
        notes = parse_notes("<p>\ufeffTop Notes: Rose, &amp; Iris Heart Notes: Lemon Base Notes: Musk</p>")
        self.assertEqual(notes["top_notes"], "Rose | Iris")
        self.assertEqual(notes["heart_notes"], "Lemon")
        self.assertEqual(notes["base_notes"], "Musk")

    def test_expanded_feed_notes_split_before_dashed_and_are_labels(self):
        notes = formatted_notes(["Notes: Top Notes are Rum Middle Notes — Iris Base Notes - Cedar"])
        self.assertEqual((notes["top_notes"], notes["heart_notes"], notes["base_notes"]), ("Rum", "Iris", "Cedar"))

    def test_notes_split_inline_singular_tiers(self):
        notes = formatted_notes(["Tops notes are Apple, Smoke; middle note is Iris; base notes are Musk"])
        self.assertEqual((notes["top_notes"], notes["heart_notes"], notes["base_notes"]), ("Apple | Smoke", "Iris", "Musk"))

    def test_a_fragrance_claim_keeps_single_letter_abbreviation(self):
        product = {"title": "Iris perfume Inspired by 2025 D. Homme Parfum", "handle": "iris",
                   "vendor": "Scentual Obsessions", "product_type": "", "body_html": "<p>Top Notes: Iris</p>"}
        row = enhanced_feed_product(product, "scentual-obsessions", "https://example.com/products/iris")
        self.assertEqual(row["inspired_by"], "2025 D. Homme Parfum")
        self.assertEqual(trim_claim("AlUla by Penhaligon's. It is complex."), "AlUla by Penhaligon's")

    def test_perfume_parlour_recovers_corrobated_designer_name(self):
        product = {"title": "Silk - 2120", "handle": "silk", "vendor": "Inspired by Queen of Silk by ®",
                   "product_type": "Queen of Silk by Creed®", "body_html": "<p>Base Note: Amber This is a woody scent</p>"}
        data = enhanced_feed_product(product, "perfume-parlour", "https://example.com/products/silk")
        self.assertEqual(data["inspired_by"], "Queen of Silk by Creed")
        self.assertEqual(data["base_notes"], "Amber")

    def test_divain_index_preserves_leading_zero_and_ignores_audience_suffix(self):
        class Client:
            base = "https://divainparfums.co"

            def get(self, _url):
                return (b'<li><a href="/products/divain-027">Acqua di Gio by Armani &#8594; divain. 027</a> (men)</li>',
                        "2026-11-18")

        row, = divain_rows(Client())
        self.assertEqual(row["product_name"], "divain.027")
        self.assertEqual(row["inspired_by"], "Acqua di Gio by Armani")

    def test_scentual_title_identifies_the_fragrance_instead_of_just_the_house(self):
        product = {
            "title": "Aftermath Inspired by Side Effect", "handle": "aftermath",
            "vendor": "Scentual Obsessions", "product_type": "",
            "body_html": "<p>Inspired by Initio</p><p>Top Notes are Rum</p>",
        }
        row = enhanced_feed_product(product, "scentual-obsessions", "https://example.com/products/aftermath")
        self.assertEqual(row["inspired_by"], "Side Effect")

    def test_oakcha_hybrid_goes_to_review(self):
        product = {
            "title": "Miss Girl", "handle": "miss-girl",
            "body_html": "<p>Inspired by Maison Francis Kurkdjian Baccarat Rouge 540 and Tom Ford Lost Cherry</p>"
                         "<p>Top notes: Cherry</p>",
            "images": [{"src": "https://example.com/bottle.jpg"}],
        }
        originals = [
            {"id": "br540", "house": "Maison Francis Kurkdjian", "name": "Baccarat Rouge 540"},
            {"id": "lost-cherry", "house": "Tom Ford", "name": "Lost Cherry"},
        ]
        row = feed_product(product, "oakcha", "https://example.com/products/miss-girl")
        self.assertEqual(classify(row, originals), "hybrid_inspiration")

    def test_exact_house_name_is_not_generic_scent_prose(self):
        row = {"inspired_by": "The Spirit of Dubai Shumukh", "hybrid": False,
               "image_url": "https://example.com/bottle.jpg", "top_notes": "Amber"}
        self.assertEqual(classify(row, []), "")

    def test_review_widget_must_match_shopify_product_id(self):
        markup = """
        <div class="loox-rating" data-id="7" data-rating="5" data-raters="500"></div>
        <div class="loox-rating" data-id="19" data-rating="4.5" data-raters="42"></div>
        """
        url = "https://example.com/products/test"
        self.assertEqual(product_rating(markup, url, 19), (4.5, 42, "loox:rating_count"))
        self.assertEqual(product_rating(markup, url, 252), (None, None, ""))

    def test_product_urls_keep_one_row_for_bottle_size_variants(self):
        base = "https://example.com"
        self.assertEqual(product_url(base + "/products/one?variant=123", base), base + "/products/one")
        self.assertIsNone(product_url("https://other.example/products/one", base))
        self.assertEqual(sitemap_links(
            b'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
            b'<url><loc>https://example.com/products/one</loc></url></urlset>'
        ), ["https://example.com/products/one"])
