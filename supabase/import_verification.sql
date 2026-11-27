-- Run using the database administrator connection, from the repository root.
\set ON_ERROR_STOP on
begin;
create temporary table verification_batch (like dube_catalog.verification_stage including constraints) on commit drop;
\copy verification_batch (batch_id, ordinal, kind, payload) from '.local-data/dube-verified-upload/verification-stage.csv' with (format csv)
insert into dube_catalog.verification_stage (batch_id, ordinal, kind, payload)
select batch_id, ordinal, kind, payload from verification_batch
on conflict (batch_id, ordinal) do nothing;
select dube_catalog.apply_verification(batch_id)
from verification_batch where ordinal = 0 and kind = 'manifest';
select dube_site.publish_verified_catalog();
commit;
