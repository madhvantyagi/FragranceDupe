-- Evidence-backed identity corrections. Names and concentrations are exact
-- source-side matches. A true flag preserves an unconfirmed seller edition when
-- the listing is gathered under the shared fragrance page.
begin;
select pg_advisory_xact_lock(hashtext('dube_catalog.apply_import'));
do $aliases$
declare matched integer;
begin
  with reviewed(src_house, src_name, src_edition, dst_house, dst_name, dst_edition, edition_unspecified, proof) as (values
    ('Maison Francis Kurkdjian', 'Baccarat Rouge 540', null::text, 'Maison Francis Kurkdjian', 'Baccarat Rouge 540', 'Eau de Parfum', true, 'https://www.franciskurkdjian.com/us-en/p/baccarat-rouge-540-eau-de-parfum-RA12232.html'),
    ('Xerjoff', 'Erba Pura', null::text, 'Xerjoff', 'Erba Pura', 'Eau de Parfum', true, 'https://www.xerjoff.com/products/erba-pura-eau-de-parfum'),
    ('Marc-Antoine Barrois', 'Ganymede', null::text, 'Marc-Antoine Barrois', 'GANYMEDE', 'Eau de Parfum', true, 'https://www.fragrancelord.com/products/marc-antoine-barrois-ganymede-eau-de-parfum-spray'),
    ('Jo Malone London', 'Velvet Rose & Oudh', null::text, 'Jo Malone London', 'Velvet Rose & Oud', null::text, false, 'https://www.fragrancelord.com/products/jo-malone-london-velvet-rose-oud-cologne-intense-spray'),
    ('Byredo', 'Gypsy Water', null::text, 'Byredo', 'GYPSY WATER', 'Eau de Parfum', true, 'https://www.perfumania.com/products/gypsy-water-perfume'),
    ('Valentino', 'Valentino Uomo', null::text, 'Valentino', 'Uomo', null::text, false, 'https://brandswarehouse.com/products/valentino-uomo-edt-for-man'),
    ('Tom Ford', 'Rose D''Amalfi - TF', null::text, 'Tom Ford', 'Rose d''Amalfi', null::text, false, 'https://www.tomfordbeauty.com/products/rose-damalfi-eau-de-parfum'),
    ('Maison Margiela', 'Replica By the Fireplace', null::text, 'Maison Margiela', 'By The Fireplace', null::text, false, 'https://www.fragrancelord.com/products/maison-margiela-replica-by-the-fireplace-eau-de-toilette-spray'),
    ('Jo Malone London', 'Earl Grey Cucumber JM', null::text, 'Jo Malone London', 'Earl Grey & Cucumber', null::text, false, 'https://www.jomalone.com/product/25946/15968/colognes/earl-grey-cucumber-cologne'),
    ('Initio Parfums Privés', 'Side Effect', null::text, 'Initio Parfums Privés', 'Side Effect', 'Eau de Parfum', true, 'https://www.fragrancelord.com/products/initio-side-effect-eau-de-parfum'),
    ('Byredo', 'Mojave Ghost', null::text, 'Byredo', 'MOJAVE GHOST', 'Eau de Parfum', true, 'https://mysticperfume.com/products/byredo-mojave-ghost'),
    ('Jimmy Choo', 'Jimmy Choo', null::text, 'Jimmy Choo', 'Jimmy Choo', 'Eau de Parfum', true, 'https://us.jimmychoo.com/en/women/jimmy-choo-100ml-JCEDP100MLFPKC.html'),
    ('Maison Margiela Replica', 'Jazz Club', null::text, 'Maison Margiela', 'Jazz Club', null::text, false, 'https://perfumeonline.ca/products/maison-margiela-replica-jazz-club'),
    ('Maison Margiela', 'Replica Jazz Club', null::text, 'Maison Margiela', 'Jazz Club', null::text, false, 'https://www.fragrancelord.com/products/maison-margiela-replica-jazz-club-eau-de-toilette-spray'),
    ('Kilian', 'Angel''s Share', null::text, 'Kilian', 'Angels'' Share', null::text, false, 'https://www.bykilian.com/angels-share-iconic-fragrance'),
    ('Armani', 'Power of You', null::text, 'Armani', 'Power of You', 'Eau de Parfum', true, 'https://www.escentual.com/products/giorgio-armani-emporio-armani-power-of-you-eau-de-parfum'),
    ('Xerjoff', 'SYMPHONIUM', null::text, 'Xerjoff', 'Symphonium', 'Parfum', true, 'https://www.xerjoff.com/en-uk/products/symphonium-parfum'),
    ('Gucci', 'Gucci Bloom', null::text, 'Gucci', 'Bloom', null::text, false, 'https://www.fragrancelord.com/products/gucci-bloom-eau-de-parfum-spray')
  )
  insert into dube_catalog.original_aliases(alias_id, canonical_id, alias_identity,
    canonical_identity, edition_unspecified, evidence_url)
  select src.id, dst.id, jsonb_build_array(src.house, src.name, src.concentration),
    jsonb_build_array(dst.house, dst.name, dst.concentration), r.edition_unspecified, r.proof
  from reviewed r
  join dube_catalog.originals src on (src.house, src.name, src.concentration)
    is not distinct from (r.src_house, r.src_name, r.src_edition)
  join dube_catalog.originals dst on (dst.house, dst.name, dst.concentration)
    is not distinct from (r.dst_house, r.dst_name, r.dst_edition)
  on conflict (alias_id) do update set
    canonical_id = excluded.canonical_id,
    alias_identity = excluded.alias_identity,
    canonical_identity = excluded.canonical_identity,
    edition_unspecified = excluded.edition_unspecified,
    evidence_url = excluded.evidence_url;
  get diagnostics matched = row_count;
  if matched <> 18 then raise exception 'Reviewed alias identities did not match the catalog: %', matched; end if;
end;
$aliases$;
select dube_site.publish_verified_catalog();
commit;
