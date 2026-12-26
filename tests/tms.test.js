import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../src/config.js';
import { createTmsClient } from '../src/tms/client.js';
import { Limiter } from '../src/tms/limiter.js';
import { startFakeTms } from './fake-tms.js';

const ndrs = Array.from({ length: 120 }, (_, i) => ({ ndr_id: `N${i}`, awb: `A${i}` }));
const slot = { date: '2026-12-28', slot: 'morning', note: '' };
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let tms, client, keyNo = 0;

before(async () => { tms = await startFakeTms(ndrs); config.tmsBaseUrl = tms.url; });
after(() => tms.stop());
beforeEach(() => {
  tms.faults = []; tms.requests = []; tms.bookings = [];
  client = createTmsClient(`test-key-${keyNo++}`);
});

test('reads every page until next_page is null', async () => {
  const seen = [];
  for (let page = 1; page; ) {
    const result = await client.listNdrs({ page });
    seen.push(...result.items);
    page = result.next_page;
  }
  assert.equal(new Set(seen.map((ndr) => ndr.awb)).size, 120);
});

test('finds one NDR by awb, or null', async () => {
  assert.equal((await client.getNdrByAwb('A7')).ndr_id, 'N7');
  assert.equal(await client.getNdrByAwb('missing'), null);
});

test('retries a 500 and then succeeds', async () => {
  tms.faults = [500, 500];
  await client.write('A1', 'reattempt', slot, 'key-500');
  assert.equal(tms.requests.length, 3);
});

test('a lost response books once, because every try has the same key', async () => {
  tms.faults = ['lose'];
  await client.write('A2', 'reattempt', slot, 'key-lost');
  assert.deepEqual(tms.requests.map((request) => request.key), ['key-lost', 'key-lost']);
  assert.equal(tms.bookings.length, 1);
});

test('does not retry a 4xx', async () => {
  tms.faults = [422];
  await assert.rejects(client.write('A3', 'rto', { reason: 'x' }, 'key-422'), { status: 422, retryable: false });
  assert.equal(tms.requests.length, 1);
});

test('waits for Retry-After on a 429', async () => {
  tms.faults = [429];
  await client.write('A4', 'prepaid', {}, 'key-429');
  assert.ok(tms.requests[1].at - tms.requests[0].at >= 950);
  assert.deepEqual(tms.bookings[0].body, { mode: 'prepaid' });
});

test('refuses to write without an idempotency key', async () => {
  await assert.rejects(client.write('A5', 'rto', { reason: 'x' }));
  assert.equal(tms.requests.length, 0);
});

test('an unexpected pincode reply is an error, not "not served"', async (t) => {
  t.after(() => { tms.pincodeReply = { serviceable: true, city: 'Bengaluru' }; });
  assert.deepEqual(await client.checkPincode('560038'), { serviceable: true, city: 'Bengaluru' });
  tms.pincodeReply = { something: 'else' };
  await assert.rejects(client.checkPincode('560038'), { code: 'BAD_RESPONSE' });
});

test('polling stops at 20 a window, and customers still get the other 10', async () => {
  const limiter = new Limiter(300);
  let background = 0, customers = 0;
  for (let i = 0; i < 40; i++) limiter.waitForTurn({ background: true, maxWaitMs: 5000 }).then(() => background++);
  for (let i = 0; i < 15; i++) limiter.waitForTurn({ maxWaitMs: 5000 }).then(() => customers++);
  await wait(50);
  assert.deepEqual([background, customers], [20, 10]);
  await wait(320);
  assert.equal(customers, 15); // the waiting customers went first in the next window
  assert.equal(background, 35); // and polling took the room that was left up to 20
  await wait(700);
  assert.equal(background, 40);
});

test('gives up when no turn comes in time', async () => {
  const limiter = new Limiter();
  limiter.pause(500);
  await assert.rejects(limiter.waitForTurn({ maxWaitMs: 50 }));
  assert.equal(limiter.customers.length, 0);
  clearTimeout(limiter.timer);
});
