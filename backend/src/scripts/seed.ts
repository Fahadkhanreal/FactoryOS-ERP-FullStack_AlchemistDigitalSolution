import fs from 'fs';
import path from 'path';
import { pool } from '../config/db';

async function runSeed() {
  const seedPath = path.resolve(__dirname, '../../../supabase/seed.sql');
  const sql = fs.readFileSync(seedPath, 'utf8');
  console.log('[FactoryOS] Running seed.sql against PostgreSQL...');
  await pool.query(sql);
  console.log('[FactoryOS] Seed completed successfully.');
  await pool.end();
}

runSeed().catch((err) => {
  console.error('[FactoryOS] Seed failed:', err);
  process.exit(1);
});
