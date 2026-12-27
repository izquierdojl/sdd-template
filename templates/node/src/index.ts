import { loadDbConfig } from './config.ts';
import { createDbPool } from './db.ts';

const pool = createDbPool(loadDbConfig());
try {
  await pool.query('SELECT 1');
  console.log('Conexión con MariaDB correcta');
} finally {
  await pool.end();
}
