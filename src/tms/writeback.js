import { randomUUID } from 'node:crypto';
import { query, addEvent } from '../db.js';
import { createTmsClient, TmsError } from './client.js';

// Writes being sent right now, so the retry job cannot send the same one alongside the chat.
const inProgress = new Map();

// Saves the write before the TMS is called. Runs inside the caller's transaction.
export async function enqueueWrite(txQuery, conversationId, action, payload) {
  const inserted = await txQuery(
    `INSERT INTO tms_writes (conversation_id, action, payload, idempotency_key)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT DO NOTHING
     RETURNING *`,
    [conversationId, action, JSON.stringify(payload), randomUUID()],
  );
  if (inserted.rows[0]) return inserted.rows[0];

  // The unique index blocked a second live re-attempt, so return the first one.
  const existing = await txQuery(
    `SELECT * FROM tms_writes
     WHERE conversation_id = $1 AND action = 'reattempt' AND status IN ('pending', 'done')`,
    [conversationId],
  );
  return existing.rows[0];
}

// Sends one saved write. If it is already being sent, waits for that result instead.
export function processWrite(writeId) {
  if (!inProgress.has(writeId)) {
    inProgress.set(writeId, sendWrite(writeId).finally(() => inProgress.delete(writeId)));
  }
  return inProgress.get(writeId);
}

async function sendWrite(writeId) {
  const write = await loadWrite(writeId);
  if (write.status !== 'pending') return { status: write.status, error: write.last_error };

  await noteTry(write, write.attempts === 0 ? 'write_started' : 'write_retried');
  const client = createTmsClient(write.api_key, { onRetry: () => noteTry(write, 'write_retried') });

  try {
    await client.write(write.awb, write.action, write.payload, write.idempotency_key);
  } catch (error) {
    if (!(error instanceof TmsError)) throw error; // a bug in our code, not an answer from the TMS
    if (error.retryable) return keepPending(write, error);
    return finish(write, 'rejected', error.code);
  }
  return finish(write, 'done', null);
}

async function loadWrite(writeId) {
  const { rows } = await query(
    `SELECT w.*, c.awb, a.api_key
     FROM tms_writes w
     JOIN conversations c ON c.id = w.conversation_id
     JOIN tms_accounts a ON a.id = c.tms_account_id
     WHERE w.id = $1`,
    [writeId],
  );
  return rows[0];
}

async function noteTry(write, eventType) {
  await query('UPDATE tms_writes SET attempts = attempts + 1 WHERE id = $1', [write.id]);
  await addEvent(write.conversation_id, eventType, `Sending ${write.action} to the TMS`);
}

// We do not know if the TMS did it. Stay pending: the retry job sends the same key again.
async function keepPending(write, error) {
  await query('UPDATE tms_writes SET last_error = $2 WHERE id = $1', [write.id, error.code]);
  return { status: 'pending', error: error.code };
}

async function finish(write, status, errorCode) {
  await query('UPDATE tms_writes SET status = $2, last_error = $3, done_at = now() WHERE id = $1',
    [write.id, status, errorCode]);
  const detail = status === 'done'
    ? `TMS accepted ${write.action}`
    : `TMS refused ${write.action}: ${errorCode}`;
  await addEvent(write.conversation_id, `write_${status}`, detail);
  return { status, error: errorCode };
}

export async function listPendingWrites() {
  const { rows } = await query(`SELECT * FROM tms_writes WHERE status = 'pending' ORDER BY created_at`);
  return rows;
}
