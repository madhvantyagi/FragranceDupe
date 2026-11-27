-- Run with psql from the repository root, using the database administrator connection.
\set ON_ERROR_STOP on
begin;
\copy dube_catalog.import_staging (snapshot_hash, ordinal, kind, payload) from 'artifacts/supabase/dube-import.csv' with (format csv, header true)
select dube_catalog.apply_import(snapshot_hash) from dube_catalog.import_staging where kind = 'manifest' and ordinal = 0;
commit;
