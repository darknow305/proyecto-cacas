import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { query, closeDatabase } from './index.js';

const schemaPath = new URL('./schema.sql', import.meta.url);

try {
  const schema = await readFile(fileURLToPath(schemaPath), 'utf8');
  await query(schema);
  console.info('Esquema PostgreSQL aplicado correctamente.');
} catch (error) {
  console.error('No se pudo aplicar el esquema PostgreSQL:', error);
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
