import fs from 'node:fs/promises';
import pg from 'pg';

let database; // { query, transaction, exec }

// Connect to Postgres. Tests call useDatabase() with an in-memory Postgres instead.
export function connectDatabase(connectionString) {
  const pool = new pg.Pool({ connectionString, max: 5 });
  // Neon closes idle connections. Without this handler that would crash the server.
  pool.on('error', (error) => console.error('Idle database connection closed:', error.message));

  useDatabase({
    query: (sql, params) => pool.query(sql, params),
    exec: (sql) => pool.query(sql),
    transaction: async (work) => {
      const connection = await pool.connect();
      try {
        await connection.query('begin');
        const result = await work(connection);
        await connection.query('commit');
        return result;
      } catch (error) {
        await connection.query('rollback');
        throw error;
      } finally {
        connection.release();
      }
    },
  });
}

export function useDatabase(newDatabase) {
  database = newDatabase;
}

export async function createTables() {
  const schema = await fs.readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');
  await database.exec(schema);
}

export function query(sql, params) {
  return database.query(sql, params);
}

// Everything done through the given query function is saved together, or not at all.
export function transaction(work) {
  return database.transaction((connection) => work((sql, params) => connection.query(sql, params)));
}

// Add one line to a shipment's timeline. Pass a transaction's query function to join it.
export function addEvent(conversationId, type, detail = '', run = query) {
  return run('insert into events (conversation_id, type, detail) values ($1, $2, $3)', [conversationId, type, detail]);
}
