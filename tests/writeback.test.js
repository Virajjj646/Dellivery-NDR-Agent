import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../src/config.js';
import { query, transaction } from '../src/db.js';
import { enqueueWrite, processWrite, listPendingWrites } from '../src/tms/writeback.js';
import { startFakeTms } from './fake-tms.js';
import { startTestDatabase } from './test-database.js';

const slot = { date: '2026-12-28', slot: 'morning', note: '' };
let tms, conversationId, number = 0;

before(async () => { await startTestDatabase(); tms = await startFakeTms(); config.tmsBaseUrl = tms.url; });
after(() => tms.stop());
beforeEach(async () => {
  tms.faults = []; tms.requests = []; tms.bookings = [];
  number++;
  const account = await query('INSERT INTO tms_accounts (api_key) VALUES ($1) RETURNING id', [`wb-key-${number}`]);
  const conversation = await query(
    `INSERT INTO conversations (tms_account_id, ndr_id, awb, brand, reason_code)
     VALUES ($1, $2, $3, 'Plum', 'COD_NOT_READY') RETURNING id`,
    [account.rows[0].id, `N${number}`, `A${number}`]);
  conversationId = conversation.rows[0].id;
});

const enqueue = (action, payload) => transaction((q) => enqueueWrite(q, conversationId, action, payload));
const eventTypes = async () =>
  (await query('SELECT type FROM events WHERE conversation_id = $1 ORDER BY id', [conversationId])).rows.map((row) => row.type);

test('confirming twice gives one re-attempt', async () => {
  const first = await enqueue('reattempt', slot);
  const second = await enqueue('reattempt', { ...slot, slot: 'evening' });
  assert.equal(second.id, first.id);
  await Promise.all([processWrite(first.id), processWrite(second.id)]);
  assert.equal(tms.bookings.length, 1);
  assert.equal(tms.requests.length, 1);
});

test('a lost response still ends as done, booked once, with a full timeline', async () => {
  tms.faults = ['lose', 500];
  const write = await enqueue('reattempt', slot);
  assert.equal((await processWrite(write.id)).status, 'done');
  assert.equal(tms.bookings.length, 1);
  assert.deepEqual(await eventTypes(), ['write_started', 'write_retried', 'write_retried', 'write_done']);
});

test('after a 4xx the write is rejected and a corrected one gets a new key', async () => {
  tms.faults = [422];
  const wrong = await enqueue('reattempt', slot);
  assert.deepEqual(await processWrite(wrong.id), { status: 'rejected', error: 'FAKE_422' });
  const right = await enqueue('reattempt', { ...slot, slot: 'evening' });
  assert.notEqual(right.idempotency_key, wrong.idempotency_key);
  assert.equal((await processWrite(right.id)).status, 'done');
});

test('when the TMS stays down the write stays pending, and a later run finishes it', async () => {
  tms.faults = Array(50).fill(500);
  const write = await enqueue('rto', { reason: 'refused' });
  assert.equal((await processWrite(write.id)).status, 'pending');
  assert.ok((await listPendingWrites()).some((row) => row.id === write.id));
  tms.faults = [];
  assert.equal((await processWrite(write.id)).status, 'done');
  assert.equal(new Set(tms.requests.map((request) => request.key)).size, 1);
});
