# Core catalog source audit

Checked on **2026-11-17**. This is a manually bounded seed of **41 spray products**: 13 Dossier, 15 Oakcha and 13 Scentra. It covers all 15 requested original fragrance families. No account access, purchasing, periodic scraper, or background ingestion service was used.

## Identity and evidence

- Scentra means **Scentra Fragrances at myscentra.com**, the US store. Other stores using similar names were excluded.
- Every `mappingType: "brand"` is an explicit inspired-by declaration in the official product description, vendor field, or Product JSON-LD. This records the seller’s claim; it is not independent confirmation of similarity.
- `targetVersion` is `Unspecified` unless the mapping itself explicitly identifies the original’s concentration. Oakcha Verse 22 explicitly names **Dior Sauvage EDP**. The dupe’s own extrait/EDP/EDT concentration must not be used to infer the target original’s version.
- Excluded target flankers (including Absolu Aventus, Sauvage Elixir, Eros Energy, Bleu L’Exclusif and Libre Intense), hybrid inspirations, sample sets, wholesale oils and duplicate bottle-size listings. No unverified base-fragrance substitutions were made.
- All 41 selected official product pages returned HTTP 200 when checked. Product text and JSON-LD were read locally from these public responses. Oakcha and Scentra public Shopify product metadata (two bounded pages each) supplied variant-to-size/price/availability bindings, notes, and CDN image URLs.
- Product metadata discovery endpoints: [Oakcha page 1](https://www.oakcha.com/products.json?limit=250&page=1), [Oakcha page 2](https://www.oakcha.com/products.json?limit=250&page=2), [Scentra page 1](https://myscentra.com/products.json?limit=250&page=1), [Scentra page 2](https://myscentra.com/products.json?limit=250&page=2). Dossier’s public `.js` / `products.json` endpoints were unavailable; only its official product HTML and JSON-LD were used.
- Dossier prices use explicit USD **ListPrice / regular guest** prices for the page’s selected bottle size and selected SKU. Lower membership and multi-item promotional prices were excluded. Offer links below retain the selected variant/size binding. A few internal TTS/retail routes were ignored in favor of the public selected variant.
- Oakcha prices use the 50 ml variant’s public single-bottle price. Scentra prices use the 30 ml variant’s public single-bottle price, currently a sale price. Shipping, tax and cart promotions are excluded. Availability is a point-in-time vendor flag, not an inventory guarantee.
- All vendor means/counts come from the matching product’s `aggregateRating` JSON-LD, with a 1–5 scale. Scentra product means also appear in its matching Judge.me badge attributes. No global brand rating, calculated mean, similarity percentage or community score is stored.
- Reviews may be aggregated across bottle sizes on a product page; the imported count applies to the product listing rather than this particular size. Vendor moderation, verification, sampling and collection methods were not independently audited.
- `family` is one simplified label taken from the official family/profile wording (Dossier “flowery” normalized to “Floral”; multipart families shortened to their first family; Scentra’s description family shortened to a one-word term). Notes are the vendor’s stated top/heart/base notes, deduplicated and lightly capitalized. Descriptions are short factual paraphrases of those notes, without performance or quality claims.
- Images below are the exact official Shopify CDN URLs exposed by product metadata or JSON-LD. Their presence and source are documented; no rights or reuse-permission assertion is made. Images were not downloaded into the project.
- Prices, stock, images and review counts may change. These are date-stamped snapshots, not live feeds. Dossier HTML and search caches can differ; the fetched product-page metadata is the evidence for this file.

## Product-level sources and selected offers

Each item below lists its mapping/product evidence, selected size/price offer evidence, product-specific vendor review snapshot, and the exact image source.

### Musky Oakmoss — Dossier

- Catalog ID: `dossier-musky-oakmoss`; original family: `aventus`; target version: Unspecified.
- [Official product and mapping source](https://dossier.co/products/musky-oakmoss).
- [Selected offer](https://dossier.co/products/musky-oakmoss?Pack=Fragrance+50ml%2F1.7oz): 50 ml, USD $49.00; Eau de Parfum; vendor availability: true.
- Vendor reviews: 4.4/5 from 2,040 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0047/4067/7699/files/Musky_Oakmoss_0dd856a3-ac3c-4e87-877a-5299854ee5e1.jpg?v=1779275663

### Citrus Ginger — Dossier

- Catalog ID: `dossier-citrus-ginger`; original family: `bleu-de-chanel`; target version: Unspecified.
- [Official product and mapping source](https://dossier.co/products/citrus-ginger).
- [Selected offer](https://dossier.co/products/citrus-ginger?Pack=Fragrance+50ml%2F1.7oz): 50 ml, USD $29.00; Eau de Parfum; vendor availability: true.
- Vendor reviews: 4.4/5 from 1,664 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0047/4067/7699/files/Citrus_Ginger_44573734-8c66-4326-acec-ce773ba18593.jpg?v=1781022727

### Aromatic Star Anise — Dossier

- Catalog ID: `dossier-aromatic-star-anise`; original family: `sauvage`; target version: Unspecified.
- [Official product and mapping source](https://dossier.co/products/aromatic-star-anise).
- [Selected offer](https://dossier.co/products/aromatic-star-anise?Size=100ml): 100 ml, USD $49.00; Eau de Parfum; vendor availability: true.
- Vendor reviews: 4.5/5 from 2,424 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0047/4067/7699/files/Aromatic_Star_Anise_61213b49-7faa-4249-9aac-af3242a37d0c.jpg?v=1779189234

### Ambery Mint — Dossier

- Catalog ID: `dossier-ambery-mint`; original family: `eros`; target version: Unspecified.
- [Official product and mapping source](https://dossier.co/products/ambery-mint).
- [Selected offer](https://dossier.co/products/ambery-mint?Pack=Fragrance+50ml%2F1.7oz): 50 ml, USD $29.00; Eau de Toilette; vendor availability: true.
- Vendor reviews: 4.6/5 from 750 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0047/4067/7699/files/Ambery_Mint.jpg?v=1779186844

### Ambery Vanilla — Dossier

- Catalog ID: `dossier-ambery-vanilla`; original family: `black-opium`; target version: Unspecified.
- [Official product and mapping source](https://dossier.co/products/ambery-vanilla).
- [Selected offer](https://dossier.co/products/ambery-vanilla?Size=100ml): 100 ml, USD $49.00; Eau de Parfum; vendor availability: true.
- Vendor reviews: 4.6/5 from 8,610 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0047/4067/7699/files/Ambery-Vanilla-100ml-Warm-Warm-Ambery.png?v=1768408369

### Floral Lavender — Dossier

- Catalog ID: `dossier-floral-lavender`; original family: `libre`; target version: Unspecified.
- [Official product and mapping source](https://dossier.co/products/floral-lavender).
- [Selected offer](https://dossier.co/products/floral-lavender?Size=100ml): 100 ml, USD $49.00; Eau de Parfum; vendor availability: true.
- Vendor reviews: 4.6/5 from 3,278 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0047/4067/7699/files/Floral_Lavender.jpg?v=1779197207

### Woody Oakmoss — Dossier

- Catalog ID: `dossier-woody-oakmoss`; original family: `coco-mademoiselle`; target version: Unspecified.
- [Official product and mapping source](https://dossier.co/products/woody-oakmoss).
- [Selected offer](https://dossier.co/products/woody-oakmoss?Size=100ml): 100 ml, USD $49.00; Eau de Parfum; vendor availability: true.
- Vendor reviews: 4.5/5 from 2,002 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0047/4067/7699/files/Woody_Oakmoss_488986d7-b4f1-46ad-a761-f667ad7c7b51.jpg?v=1779275663

### Ambery Rose — Dossier

- Catalog ID: `dossier-ambery-rose`; original family: `delina`; target version: Unspecified.
- [Official product and mapping source](https://dossier.co/products/ambery-rose).
- [Selected offer](https://dossier.co/products/ambery-rose?size=50ml): 50 ml, USD $49.00; Eau de Parfum; vendor availability: true.
- Vendor reviews: 4.3/5 from 225 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0047/4067/7699/files/Ambery_Rose_e7625745-ef3c-4d44-9f59-5c5bf8c00471.jpg?v=1781021649

### Floral Marshmallow — Dossier

- Catalog ID: `dossier-floral-marshmallow`; original family: `love-dont-be-shy`; target version: Unspecified.
- [Official product and mapping source](https://dossier.co/products/floral-marshmallow).
- [Selected offer](https://dossier.co/products/floral-marshmallow?variant=40999511818307): 100 ml, USD $59.00; Eau de Parfum; vendor availability: true.
- Vendor reviews: 4.3/5 from 7,055 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0047/4067/7699/files/Floral_Marshmallow_e0017dfe-0c1a-44f4-b6df-915fb3cccc44.jpg?v=1793036922

### Ambery Saffron — Dossier

- Catalog ID: `dossier-ambery-saffron`; original family: `baccarat-rouge-540`; target version: Unspecified.
- [Official product and mapping source](https://dossier.co/products/ambery-saffron).
- [Selected offer](https://dossier.co/products/ambery-saffron?variant=40999535804483): 100 ml, USD $79.00; Eau de Parfum; vendor availability: true.
- Vendor reviews: 4.3/5 from 13,458 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0047/4067/7699/files/Ambery_Saffron_0d4c5e68-7a09-49d3-bb34-104db42142d6.jpg?v=1779795665

### Ambery Cherry — Dossier

- Catalog ID: `dossier-ambery-cherry`; original family: `lost-cherry`; target version: Unspecified.
- [Official product and mapping source](https://dossier.co/products/ambery-cherry).
- [Selected offer](https://dossier.co/products/ambery-cherry?Size=Fragrance+100ml%2F3.4oz): 100 ml, USD $79.00; Eau de Parfum; vendor availability: true.
- Vendor reviews: 4.4/5 from 3,076 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0047/4067/7699/files/Ambery_Cherry_7bdd9d0f-97e8-4eef-bbf3-313b8e28b816.jpg?v=1779186137

### Powdery Tobacco — Dossier

- Catalog ID: `dossier-powdery-tobacco`; original family: `tobacco-vanille`; target version: Unspecified.
- [Official product and mapping source](https://dossier.co/products/powdery-tobacco).
- [Selected offer](https://dossier.co/products/powdery-tobacco?Title=Default+Title): 50 ml, USD $39.00; Eau de Parfum; vendor availability: true.
- Vendor reviews: 4.3/5 from 1,823 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0047/4067/7699/files/Powdery_Tobacco_e484b567-9465-47cc-a5ed-00885a9e4bf3.jpg?v=1779275663

### Woody Sandalwood — Dossier

- Catalog ID: `dossier-woody-sandalwood`; original family: `santal-33`; target version: Unspecified.
- [Official product and mapping source](https://dossier.co/products/woody-sandalwood).
- [Selected offer](https://dossier.co/products/woody-sandalwood?variant=40999515717699): 100 ml, USD $79.00; Eau de Parfum; vendor availability: true.
- Vendor reviews: 4.3/5 from 4,921 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0047/4067/7699/files/Woody_Sandalwood_417747a2-2600-4f94-a2f5-d7e5b4ee7736.jpg?v=1779275664

### Ineffable — Oakcha

- Catalog ID: `oakcha-ineffable`; original family: `aventus`; target version: Unspecified.
- [Official product and mapping source](https://www.oakcha.com/products/ineffable).
- [Selected offer](https://www.oakcha.com/products/ineffable?variant=40091869052990): 50 ml, USD $45.00; Extrait de Parfum; vendor availability: true.
- Vendor reviews: 4.6/5 from 1,134 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0246/7666/3358/files/OAKCHA_INEFFABLE_PDP_MAIN_WHITE_1x1_v1.jpg?v=1793481649

### Dusk — Oakcha

- Catalog ID: `oakcha-dusk`; original family: `bleu-de-chanel`; target version: Unspecified.
- [Official product and mapping source](https://www.oakcha.com/products/dusk).
- [Selected offer](https://www.oakcha.com/products/dusk?variant=40091865645118): 50 ml, USD $31.95; Extrait de Parfum; vendor availability: true.
- Vendor reviews: 4.5/5 from 479 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0246/7666/3358/files/OAKCHA_DUSK_PDP_MAIN_WHITE_1x1_v1.jpg?v=1793481716

### Verse 22 — Oakcha

- Catalog ID: `oakcha-verse-22`; original family: `sauvage`; target version: Eau de Parfum.
- [Official product and mapping source](https://www.oakcha.com/products/verse-22).
- [Selected offer](https://www.oakcha.com/products/verse-22?variant=40091876261950): 50 ml, USD $35.95; Extrait de Parfum; vendor availability: true.
- Vendor reviews: 4.6/5 from 640 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0246/7666/3358/files/OAKCHA_VERSE-22_PDP_MAIN_WHITE_1x1_v1.jpg?v=1793481713

### Mind's Mirror — Oakcha

- Catalog ID: `oakcha-minds-mirror`; original family: `imagination`; target version: Unspecified.
- [Official product and mapping source](https://www.oakcha.com/products/minds-mirror).
- [Selected offer](https://www.oakcha.com/products/minds-mirror?variant=40233979314238): 50 ml, USD $45.00; Extrait de Parfum; vendor availability: true.
- Vendor reviews: 4.5/5 from 379 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0246/7666/3358/files/OAKCHA_MINDS-MIRROR_PDP_MAIN_WHITE_1x1_v1.jpg?v=1793481827

### Mint Squeeze — Oakcha

- Catalog ID: `oakcha-mint-squeeze`; original family: `eros`; target version: Unspecified.
- [Official product and mapping source](https://www.oakcha.com/products/mint-squeeze).
- [Selected offer](https://www.oakcha.com/products/mint-squeeze?variant=40129087864894): 50 ml, USD $39.95; Extrait de Parfum; vendor availability: true.
- Vendor reviews: 4.7/5 from 165 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0246/7666/3358/files/OAKCHA_MINT-SQUEEZE_PDP_MAIN_WHITE_1x1_v1.jpg?v=1793481772

### Midnight Nymph — Oakcha

- Catalog ID: `oakcha-midnight-nymph`; original family: `black-opium`; target version: Unspecified.
- [Official product and mapping source](https://www.oakcha.com/products/midnight-nymph).
- [Selected offer](https://www.oakcha.com/products/midnight-nymph?variant=40091871346750): 50 ml, USD $37.95; Extrait de Parfum; vendor availability: true.
- Vendor reviews: 4.7/5 from 1,132 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0246/7666/3358/files/OAKCHA_MIDNIGHT-NYMPH_PDP_MAIN_WHITE_1x1_v1.jpg?v=1793481714

### Desiree — Oakcha

- Catalog ID: `oakcha-desiree`; original family: `libre`; target version: Unspecified.
- [Official product and mapping source](https://www.oakcha.com/products/desiree).
- [Selected offer](https://www.oakcha.com/products/desiree?variant=40091865481278): 50 ml, USD $37.95; Extrait de Parfum; vendor availability: true.
- Vendor reviews: 4.7/5 from 663 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0246/7666/3358/files/OAKCHA_DESIREE_PDP_MAIN_WHITE_1x1_v1.jpg?v=1793481716

### Senora — Oakcha

- Catalog ID: `oakcha-senora`; original family: `coco-mademoiselle`; target version: Unspecified.
- [Official product and mapping source](https://www.oakcha.com/products/senora).
- [Selected offer](https://www.oakcha.com/products/senora?variant=40091873869886): 50 ml, USD $31.95; Extrait de Parfum; vendor availability: true.
- Vendor reviews: 4.6/5 from 949 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0246/7666/3358/files/OAKCHA_SENORA_PDP_MAIN_WHITE_1x1_v1.jpg?v=1793481714

### Madame Rose — Oakcha

- Catalog ID: `oakcha-madame-rose`; original family: `delina`; target version: Unspecified.
- [Official product and mapping source](https://www.oakcha.com/products/madame-rose).
- [Selected offer](https://www.oakcha.com/products/madame-rose?variant=40091871281214): 50 ml, USD $45.00; Extrait de Parfum; vendor availability: true.
- Vendor reviews: 4.7/5 from 1,970 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0246/7666/3358/files/OAKCHA_MADAME-ROSE_PDP_MAIN_WHITE_1x1_v1.jpg?v=1793481652

### Sweet Addict — Oakcha

- Catalog ID: `oakcha-sweet-addict`; original family: `love-dont-be-shy`; target version: Unspecified.
- [Official product and mapping source](https://www.oakcha.com/products/sweet-addict).
- [Selected offer](https://www.oakcha.com/products/sweet-addict?variant=40091875475518): 50 ml, USD $45.00; Extrait de Parfum; vendor availability: true.
- Vendor reviews: 4.5/5 from 6,510 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0246/7666/3358/files/OAKCHA_SWEET-ADDICT_PDP_MAIN_WHITE_1x1_v1.jpg?v=1793481651

### Sweven — Oakcha

- Catalog ID: `oakcha-sweven`; original family: `baccarat-rouge-540`; target version: Unspecified.
- [Official product and mapping source](https://www.oakcha.com/products/sweven).
- [Selected offer](https://www.oakcha.com/products/sweven?variant=40091875541054): 50 ml, USD $45.00; Extrait de Parfum; vendor availability: true.
- Vendor reviews: 4.5/5 from 10,738 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0246/7666/3358/files/OAKCHA_SWEVEN_PDP_MAIN_WHITE_1x1_v1.jpg?v=1793481650

### Sinful — Oakcha

- Catalog ID: `oakcha-sinful`; original family: `lost-cherry`; target version: Unspecified.
- [Official product and mapping source](https://www.oakcha.com/products/sinful).
- [Selected offer](https://www.oakcha.com/products/sinful?variant=40091874132030): 50 ml, USD $45.00; Extrait de Parfum; vendor availability: true.
- Vendor reviews: 4.7/5 from 3,586 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0246/7666/3358/files/OAKCHA_SINFUL_PDP_MAIN_WHITE_1x1_v1.jpg?v=1793481650

### Torrid Day — Oakcha

- Catalog ID: `oakcha-torrid-day`; original family: `tobacco-vanille`; target version: Unspecified.
- [Official product and mapping source](https://www.oakcha.com/products/torrid-day).
- [Selected offer](https://www.oakcha.com/products/torrid-day?variant=40091875639358): 50 ml, USD $39.95; Extrait de Parfum; vendor availability: true.
- Vendor reviews: 4.5/5 from 1,916 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0246/7666/3358/files/OAKCHA_TORRID-DAY_PDP_MAIN_WHITE_1x1_v1.jpg?v=1793481650

### Ruhe — Oakcha

- Catalog ID: `oakcha-ruhe`; original family: `santal-33`; target version: Unspecified.
- [Official product and mapping source](https://www.oakcha.com/products/ruhe).
- [Selected offer](https://www.oakcha.com/products/ruhe?variant=40091873345598): 50 ml, USD $45.00; Extrait de Parfum; vendor availability: true.
- Vendor reviews: 4.5/5 from 959 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0246/7666/3358/files/OAKCHA_RUHE_PDP_MAIN_WHITE_1x1_v1.jpg?v=1793481649

### Granite Sky — Oakcha

- Catalog ID: `oakcha-granite-sky`; original family: `naxos`; target version: Unspecified.
- [Official product and mapping source](https://www.oakcha.com/products/granite-sky).
- [Selected offer](https://www.oakcha.com/products/granite-sky?variant=41796017356862): 50 ml, USD $36.95; Extrait de Parfum; vendor availability: true.
- Vendor reviews: 4.7/5 from 24 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0246/7666/3358/files/OAKCHA_GRANITE-SKY_PDP_MAIN_WHITE_1x1_v1.jpg?v=1793481945

### No.5 — Scentra

- Catalog ID: `scentra-no-5-inspired-by-creed-aventus`; original family: `aventus`; target version: Unspecified.
- [Official product and mapping source](https://myscentra.com/products/no-5-inspired-by-creed-aventus).
- [Selected offer](https://myscentra.com/products/no-5-inspired-by-creed-aventus?variant=43625460990061): 30 ml, USD $26.99; Extrait de Parfum; vendor availability: true.
- Vendor reviews: 4.74/5 from 70 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0660/3564/6573/files/scentra-no-5-chypre-fruity-extrait-de-parfum-bottle_5a902ea7-dbc0-4193-b83d-196f9ee83c24.png?v=1792911745

### No.8 — Scentra

- Catalog ID: `scentra-no-8-inspired-by-chanel-bleu-de-chanel`; original family: `bleu-de-chanel`; target version: Unspecified.
- [Official product and mapping source](https://myscentra.com/products/no-8-inspired-by-chanel-bleu-de-chanel).
- [Selected offer](https://myscentra.com/products/no-8-inspired-by-chanel-bleu-de-chanel?variant=43625544417389): 30 ml, USD $26.99; Extrait de Parfum; vendor availability: true.
- Vendor reviews: 4.83/5 from 59 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0660/3564/6573/files/scentra-no-8-woody-aromatic-extrait-de-parfum-bottle_20fe072d-bf0d-46b3-8884-e58bc1cc88f1.png?v=1792912321

### No.17 — Scentra

- Catalog ID: `scentra-no-17-inspired-by-dior-sauvage`; original family: `sauvage`; target version: Unspecified.
- [Official product and mapping source](https://myscentra.com/products/no-17-inspired-by-dior-sauvage).
- [Selected offer](https://myscentra.com/products/no-17-inspired-by-dior-sauvage?variant=43625870917741): 30 ml, USD $26.99; Extrait de Parfum; vendor availability: true.
- Vendor reviews: 4.68/5 from 57 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0660/3564/6573/files/scentra-no-17-aromatic-fougere-extrait-de-parfum-bottle_af7eafc4-846b-4436-844e-2593d927e84b.png?v=1792918503

### No.28 — Scentra

- Catalog ID: `scentra-no-28-inspired-by-louis-vuitton-imagination`; original family: `imagination`; target version: Unspecified.
- [Official product and mapping source](https://myscentra.com/products/no-28-inspired-by-louis-vuitton-imagination).
- [Selected offer](https://myscentra.com/products/no-28-inspired-by-louis-vuitton-imagination?variant=43629426704493): 30 ml, USD $26.99; Extrait de Parfum; vendor availability: true.
- Vendor reviews: 4.77/5 from 78 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0660/3564/6573/files/scentra-no-28-citrus-aromatic-extrait-de-parfum-bottle_50a2aa31-2831-464f-b42e-92bed4f3b544.png?v=1792924815

### No.4 — Scentra

- Catalog ID: `scentra-no-4-inspired-by-versace-eros`; original family: `eros`; target version: Unspecified.
- [Official product and mapping source](https://myscentra.com/products/no-4-inspired-by-versace-eros).
- [Selected offer](https://myscentra.com/products/no-4-inspired-by-versace-eros?variant=43625421570157): 30 ml, USD $26.99; Extrait de Parfum; vendor availability: true.
- Vendor reviews: 4.88/5 from 26 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0660/3564/6573/files/scentra-no-4-aromatic-fougere-extrait-de-parfum-bottle_e8d30bf5-2862-4851-8732-d63431b09efc.png?v=1792911564

### No.i12 — Scentra

- Catalog ID: `scentra-no-i12-inspired-by-yves-saint-laurent-libre`; original family: `libre`; target version: Unspecified.
- [Official product and mapping source](https://myscentra.com/products/no-i12-inspired-by-yves-saint-laurent-libre).
- [Selected offer](https://myscentra.com/products/no-i12-inspired-by-yves-saint-laurent-libre?variant=43641230164077): 30 ml, USD $26.99; Extrait de Parfum; vendor availability: true.
- Vendor reviews: 4.72/5 from 32 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0660/3564/6573/files/scentra-no-i12-white-floral-citrus-extrait-de-parfum-bottle.png?v=1793588275

### No.i21 — Scentra

- Catalog ID: `scentra-no-i21-inspired-by-chanel-coco-mademoiselle`; original family: `coco-mademoiselle`; target version: Unspecified.
- [Official product and mapping source](https://myscentra.com/products/no-i21-inspired-by-chanel-coco-mademoiselle).
- [Selected offer](https://myscentra.com/products/no-i21-inspired-by-chanel-coco-mademoiselle?variant=43641370116205): 30 ml, USD $26.99; Extrait de Parfum; vendor availability: true.
- Vendor reviews: 4.87/5 from 30 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0660/3564/6573/files/scentra-no-i21-citrus-woody-extrait-de-parfum-bottle.png?v=1793633025

### No.i9 — Scentra

- Catalog ID: `scentra-no-i9-inspired-by-parfums-de-marly-delina`; original family: `delina`; target version: Unspecified.
- [Official product and mapping source](https://myscentra.com/products/no-i9-inspired-by-parfums-de-marly-delina).
- [Selected offer](https://myscentra.com/products/no-i9-inspired-by-parfums-de-marly-delina?variant=43641202344045): 30 ml, USD $26.99; Extrait de Parfum; vendor availability: true.
- Vendor reviews: 4.76/5 from 34 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0660/3564/6573/files/scentra-no-i9-rose-floral-extrait-de-parfum-bottle.png?v=1793572220

### No.i32 — Scentra

- Catalog ID: `scentra-no-i32-inspired-by-kilian-paris-love-don-t-be-shy`; original family: `love-dont-be-shy`; target version: Unspecified.
- [Official product and mapping source](https://myscentra.com/products/no-i32-inspired-by-kilian-paris-love-don-t-be-shy).
- [Selected offer](https://myscentra.com/products/no-i32-inspired-by-kilian-paris-love-don-t-be-shy?variant=43643039154285): 30 ml, USD $26.99; Extrait de Parfum; vendor availability: true.
- Vendor reviews: 4.82/5 from 22 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0660/3564/6573/files/scentra-no-i32-sweet-white-floral-extrait-de-parfum-bottle.png?v=1793672839

### No.7 — Scentra

- Catalog ID: `scentra-no-7-inspired-by-baccarat-rouge-540`; original family: `baccarat-rouge-540`; target version: Unspecified.
- [Official product and mapping source](https://myscentra.com/products/no-7-inspired-by-baccarat-rouge-540).
- [Selected offer](https://myscentra.com/products/no-7-inspired-by-baccarat-rouge-540?variant=43625541828717): 30 ml, USD $26.99; Extrait de Parfum; vendor availability: true.
- Vendor reviews: 4.67/5 from 73 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0660/3564/6573/files/scentra-no-7-amber-floral-extrait-de-parfum-bottle_006aa2e1-405a-4d61-a4a8-09d3f29e038c.png?v=1792912136

### No.58 — Scentra

- Catalog ID: `scentra-no-58-inspired-by-tom-ford-lost-cherry`; original family: `lost-cherry`; target version: Unspecified.
- [Official product and mapping source](https://myscentra.com/products/no-58-inspired-by-tom-ford-lost-cherry).
- [Selected offer](https://myscentra.com/products/no-58-inspired-by-tom-ford-lost-cherry?variant=43636781940845): 30 ml, USD $26.99; Extrait de Parfum; vendor availability: true.
- Vendor reviews: 4.75/5 from 32 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0660/3564/6573/files/scentra-no-58-cherry-sweet-extrait-de-parfum-bottle.png?v=1793018551

### No.82 — Scentra

- Catalog ID: `scentra-no-82-inspired-by-tom-ford-tobacco-vanille`; original family: `tobacco-vanille`; target version: Unspecified.
- [Official product and mapping source](https://myscentra.com/products/no-82-inspired-by-tom-ford-tobacco-vanille).
- [Selected offer](https://myscentra.com/products/no-82-inspired-by-tom-ford-tobacco-vanille?variant=45264912318573): 30 ml, USD $26.99; Extrait de Parfum; vendor availability: true.
- Vendor reviews: 4.75/5 from 12 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0660/3564/6573/files/scentra-no-82-vanilla-sweet-extrait-de-parfum-bottle.png?v=1793749127

### No.37 — Scentra

- Catalog ID: `scentra-no-37-inspired-by-le-labo-santal-33`; original family: `santal-33`; target version: Unspecified.
- [Official product and mapping source](https://myscentra.com/products/no-37-inspired-by-le-labo-santal-33).
- [Selected offer](https://myscentra.com/products/no-37-inspired-by-le-labo-santal-33?variant=43630642856045): 30 ml, USD $26.99; Extrait de Parfum; vendor availability: true.
- Vendor reviews: 4.84/5 from 32 reviews, as reported in matching product JSON-LD.
- Image source: https://cdn.shopify.com/s/files/1/0660/3564/6573/files/scentra-no-37-woody-aromatic-extrait-de-parfum-bottle_bf68ad54-4387-4b3b-9ab6-3c2cb5d89385.png?v=1792932782

