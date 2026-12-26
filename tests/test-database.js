import { PGlite } from '@electric-sql/pglite';
import { createTables, useDatabase } from '../src/db.js';

// A real Postgres that runs inside Node, so tests need nothing installed.
export async function startTestDatabase() {
  const database = new PGlite();
  useDatabase(database);
  await createTables();
  return database;
}
