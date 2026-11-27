import { catalogPool } from './catalog.mjs';

let pool;
try {
  pool = catalogPool();
  if (!pool) throw new Error('Catalog database is not configured');
  const { rows } = await pool.query(`
    select (select count(*)::integer from dube_site.originals) as originals,
      (select count(*)::integer from dube_site.dupes) as dupes,
      (select count(*)::integer from dube_site.list_dupes('aventus')) as aventus
  `);
  const { originals, dupes, aventus } = rows[0];
  if (!originals || !dupes) throw new Error('Published catalog is empty');
  console.log(`Connected with the website role. ${originals} originals, ${dupes} dupes, ${aventus} Aventus results.`);
} catch {
  console.error('Catalog connection check failed. Check the host, Supabase CA file, and restricted database login.');
  process.exitCode = 1;
} finally {
  await pool?.end();
}
