import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../src/config.js';
import { startTestDatabase } from './test-database.js';
import { startFakeTms } from './fake-tms.js';
import { createApp } from '../src/app.js';
import { query } from '../src/db.js';
import { contactNewCustomers, followUpSilence, ingestNdrs } from '../src/jobs.js';
import { handToOps, sendReminder } from '../src/conversations.js';
import { enqueueWrite } from '../src/tms/writeback.js';

const ndrs = []; // what the fake TMS serves
let tms, server, base, database;

function addNdr(changes = {}) {
  const number = ndrs.length + 1;
  const ndr = {
    ndr_id: `NDR${number}`, awb: `AWB${number}`, brand: 'boAt', reason_code: 'CUSTOMER_NOT_REACHABLE',
    courier_remark: 'No answer', attempt_no: 1, attempted_at: new Date().toISOString(), payment_mode: 'COD',
    cod_amount: 499, customer: { name: 'Asha Rao', phone: '9000000001', preferred_language: 'en' },
    address: { line1: '1, MG Road', city: 'Bengaluru', pincode: '560001' }, items: [], ...changes,
  };
  ndrs.push(ndr);
  return ndr;
}

before(async () => {
  database = await startTestDatabase();
  tms = await startFakeTms(ndrs);
  Object.assign(config, {
    tmsBaseUrl: tms.url, tmsApiKey: 'good-key', evalHooksEnabled: true, groqApiKey: '',
    opsUsername: 'ops', opsPassword: 'pass', sessionSecret: 'secret', publicUrl: 'http://localhost',
  });
  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server.closeAllConnections();
  server.close();
  tms.stop();
  await database.close();
});

async function call(method, path, body, cookie) {
  const response = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...(cookie && { cookie }) },
    body: body && JSON.stringify(body),
  });
  return { status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] };
}

const start = (awb, key = 'good-key') => call('POST', '/api/eval/conversations', { awb, tms_api_key: key });
const say = (id, text) => call('POST', `/api/eval/conversations/${id}/messages`, { text });
// What the TMS booked for one shipment, for example [{ action: 'rto', body }].
const writesFor = (awb) => tms.bookings
  .filter((booking) => booking.path.startsWith(`/v1/shipments/${awb}/`))
  .map((booking) => ({ action: booking.path.split('/').pop(), body: booking.body }));

test('test hook: starts a conversation with exactly the agreed shape', async () => {
  const { awb } = addNdr();
  const first = await start(awb);
  assert.equal(first.status, 200);
  assert.deepEqual(Object.keys(first.body).sort(), ['conversation_id', 'messages']);
  assert.equal(first.body.messages.length, 1);
  assert.deepEqual(Object.keys(first.body.messages[0]), ['text']);

  const second = await start(awb);
  assert.deepEqual(second.body, first.body, 'starting twice must not message the customer twice');
});

test('test hook: explains bad input, bad keys and unknown shipments', async () => {
  assert.equal((await call('POST', '/api/eval/conversations', {})).status, 400);
  tms.faults = [401];
  assert.equal((await start('AWB1', 'bad-key')).status, 401);
  assert.equal((await start('UNKNOWN')).status, 404);
  assert.equal((await say('not-a-uuid', 'hi')).status, 404);
});

test('a confirmed switch to prepaid is in the TMS before the reply returns', async () => {
  const { awb } = addNdr({ reason_code: 'COD_NOT_READY' });
  const { body } = await start(awb);
  await say(body.conversation_id, "I didn't have cash. Can I pay online?");
  assert.equal(writesFor(awb).length, 0, 'nothing is written before the customer confirms');
  const reply = await say(body.conversation_id, 'Yes, correct');
  assert.ok(reply.body.messages.length >= 1);
  assert.deepEqual(writesFor(awb).map((write) => write.action), ['payment-mode']);
});

test('a lost TMS response does not double-book the re-attempt', async () => {
  const { awb } = addNdr();
  const { body } = await start(awb);
  // "Day after tomorrow" can be a Sunday, when the TMS books nothing. Then use tomorrow.
  const inTwoDays = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
  const sunday = inTwoDays.toLocaleDateString('en-US', { timeZone: 'Asia/Kolkata', weekday: 'long' }) === 'Sunday';
  await say(body.conversation_id, `Please deliver ${sunday ? 'tomorrow' : 'day after tomorrow'} in the evening`);
  tms.faults = ['lose'];
  await say(body.conversation_id, 'Yes, correct');
  assert.equal(writesFor(awb).length, 1);
  assert.equal(writesFor(awb)[0].body.slot, 'evening');
});

test('two confirmations at the same moment make one write', async () => {
  const { awb } = addNdr({ reason_code: 'CUSTOMER_REFUSED' });
  const { body } = await start(awb);
  await say(body.conversation_id, 'I never ordered this. Cancel it.');
  await Promise.all([say(body.conversation_id, 'Yes, correct'), say(body.conversation_id, 'Yes, correct')]);
  assert.deepEqual(writesFor(awb).map((write) => write.action), ['rto']);
});

test('the database refuses a second live re-attempt', async () => {
  const { awb } = addNdr();
  const { body } = await start(awb);
  const insert = (key) => query(
    `insert into tms_writes (conversation_id, action, idempotency_key) values ($1, 'reattempt', $2)`,
    [body.conversation_id, key]);
  await insert('key-one');
  await assert.rejects(insert('key-two'), /one_live_reattempt/);
  const existing = await enqueueWrite(query, body.conversation_id, 'reattempt', { date: '2030-01-01', slot: 'morning' });
  assert.equal(existing.idempotency_key, 'key-one');
});

test('after a return, a re-attempt goes to ops instead of the TMS', async () => {
  const { awb } = addNdr();
  const { body } = await start(awb);
  await say(body.conversation_id, 'Please deliver tomorrow in the evening');
  await query("update conversations set outcome = 'rto' where id = $1", [body.conversation_id]);
  await say(body.conversation_id, 'Yes, correct');
  assert.equal(writesFor(awb).length, 0);
  const { rows } = await query('select status from conversations where id = $1', [body.conversation_id]);
  assert.equal(rows[0].status, 'needs_human');
  await query('update conversations set outcome = null where id = $1', [body.conversation_id]);
});

test('STOP opts out once, and nothing is ever sent again', async () => {
  const { awb } = addNdr();
  const { body } = await start(awb);
  const goodbye = await say(body.conversation_id, 'STOP');
  assert.equal(goodbye.body.messages.length, 1);
  assert.deepEqual(writesFor(awb).map((write) => write.action), ['opt-out']);
  assert.deepEqual((await say(body.conversation_id, 'hello?')).body.messages, []);
});

test('ops routes need a login, and a forged cookie is refused', async () => {
  assert.equal((await call('GET', '/api/ops/metrics')).status, 401);
  assert.equal((await call('POST', '/api/ops/login', { username: 'ops', password: 'wrong' })).status, 401);
  assert.equal((await call('GET', '/api/ops/metrics', null, 'ops_session=9999999999999.abc')).status, 401);
});

test('ops can take over: the agent goes quiet, but STOP still works', async () => {
  const { cookie } = await call('POST', '/api/ops/login', { username: 'ops', password: 'pass' });
  const { awb } = addNdr();
  const { body } = await start(awb);
  const path = `/api/ops/conversations/${body.conversation_id}`;

  assert.equal((await call('POST', `${path}/messages`, { text: 'Hi' }, cookie)).status, 409, 'take over first');
  assert.equal((await call('POST', `${path}/takeover`, {}, cookie)).status, 200);
  assert.deepEqual((await say(body.conversation_id, 'Is anyone there?')).body.messages, []);
  assert.equal((await call('POST', `${path}/messages`, { text: 'Hi, this is the desk.' }, cookie)).status, 200);

  await say(body.conversation_id, 'STOP');
  const detail = (await call('GET', path, null, cookie)).body;
  assert.equal(detail.conversation.status, 'opted_out');
  assert.ok(!JSON.stringify(detail).includes('9000000001'), 'the phone number is never sent to the page');
  assert.deepEqual(detail.timeline.slice(0, 2).map((event) => event.type), ['ndr_received', 'contacted']);
  assert.equal((await call('POST', `${path}/messages`, { text: 'Wait' }, cookie)).status, 409);
});

test('ops list filters and metrics add up', async () => {
  const { cookie } = await call('POST', '/api/ops/login', { username: 'ops', password: 'pass' });
  const optedOut = (await call('GET', '/api/ops/conversations?status=opted_out', null, cookie)).body;
  assert.ok(optedOut.total >= 2);
  assert.ok(optedOut.items.every((item) => item.status === 'opted_out'));

  const metrics = (await call('GET', '/api/ops/metrics', null, cookie)).body;
  assert.equal(metrics.rescued, 2, 'one prepaid and one re-attempt; the RTO is resolved but not rescued');
  assert.equal(metrics.resolved, 3);
});

test('polling is repeatable, and silence gets one reminder and then the ops desk', async () => {
  const { awb } = addNdr();
  await ingestNdrs();
  await ingestNdrs();
  await contactNewCustomers();
  const find = async () => (await query('select * from conversations where awb = $1', [awb])).rows[0];
  const { id } = await find();
  const goBack = () => query(
    `update conversations set contacted_at = contacted_at - interval '2 hours', reminded_at = reminded_at - interval '2 hours'
     where id = $1`, [id]);

  await goBack();
  await followUpSilence();
  await followUpSilence();
  assert.equal((await query('select 1 from messages where conversation_id = $1', [id])).rows.length, 2);

  await goBack();
  await followUpSilence();
  assert.equal((await find()).status, 'needs_human');
  assert.equal((await query('select 1 from messages where conversation_id = $1', [id])).rows.length, 2);
});

test('no reminder and no hand-over if the customer replied after the job made its list', async () => {
  const { awb } = addNdr();
  const { body } = await start(awb);
  const id = body.conversation_id;
  await query(`update conversations set contacted_at = now() - interval '2 hours' where id = $1`, [id]);
  await say(id, 'Hello'); // the job has already picked this chat as silent
  const count = async () => (await query('select 1 from messages where conversation_id = $1', [id])).rows.length;
  const before = await count();
  await sendReminder(id);
  await handToOps(id, 'No reply after one reminder');
  assert.equal(await count(), before);
  assert.equal((await query('select status from conversations where id = $1', [id])).rows[0].status, 'active');
});

test('an unknown failure reason still starts a chat, and the customer can book a day', async () => {
  const { awb } = addNdr({ reason_code: 'CUSTOMER_UNAVAILABLE' });
  const { status, body } = await start(awb);
  assert.equal(status, 200);
  assert.match(body.messages[0].text, /Which day should we deliver/);
  const reply = await say(body.conversation_id, 'tomorrow evening');
  assert.equal(reply.status, 200);
  assert.match(reply.body.messages[0].text, /Delivery on|do not deliver on Sundays/);
});

test('one broken chat does not stop the reminders for the others', async () => {
  const broken = (await start(addNdr().awb)).body.conversation_id;
  const good = (await start(addNdr().awb)).body.conversation_id;
  const goSilent = `update conversations set contacted_at = now() - interval '2 hours', language = $2 where id = $1`;
  await query(goSilent, [broken, 'xx']); // a language we have no sentences for, so its reminder fails
  await query(goSilent, [good, 'en']);

  await followUpSilence();
  const { rows } = await query('select id from conversations where id in ($1, $2) and reminded_at is not null', [broken, good]);
  assert.deepEqual(rows, [{ id: good }]);
});
