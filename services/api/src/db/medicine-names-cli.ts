import { readFileSync } from 'fs';
import { Logger } from '@nestjs/common';
import { Pool } from 'pg';
import { loadConfig } from '../config';
import { namesFromCsv } from './medicine-names-import';

/**
 * pnpm --filter @tasalli/api import:medicine-names <file.csv> [source]
 * Loads names into medicine_names (existing names are kept). Run after `migrate`. Names only (safety rule 2).
 */
const logger = new Logger('medicine-names');
const [file, source = 'github:junioralive/Indian-Medicine-Dataset'] = process.argv.slice(2);

async function main() {
  if (!file) throw new Error('Usage: import:medicine-names <file.csv> [source]');
  const names = namesFromCsv(readFileSync(file, 'utf8'));
  logger.log(`${names.length} names read`);
  const pool = new Pool({ connectionString: loadConfig().databaseUrl });
  try {
    let added = 0;
    for (let i = 0; i < names.length; i += 5000) {
      const batch = names.slice(i, i + 5000);
      const res = await pool.query(
        `insert into medicine_names (name, kind, source)
         select n, k::medicine_kind, $3 from unnest($1::text[], $2::text[]) as t(n, k)
         on conflict (name) do nothing`,
        [batch.map((n) => n.name), batch.map((n) => n.kind), source],
      );
      added += res.rowCount ?? 0;
    }
    logger.log(`${added} names added`);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  logger.error((err as Error).message);
  process.exit(1);
});
