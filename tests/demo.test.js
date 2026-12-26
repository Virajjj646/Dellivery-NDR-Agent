import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../src/config.js';
import { query } from '../src/db.js';
import { getMetrics } from '../src/metrics.js';
import { DEMO_CASES } from '../src/demoCases.js';
import { addDemoCustomers, caseFor, sendNextLines } from '../src/demo.js';
import { startTestDatabase } from './test-database.js';
import { startFakeTms } from './fake-tms.js';

const EXPECTED = [
  'resolved reattempt', 'resolved reattempt', 'resolved reattempt', 'resolved reattempt',
  'resolved address_update', 'resolved prepaid', 'resolved rto', 'resolved reattempt',
  'opted_out null', 'closed null', 'needs_human null', 'active null',
];
const ndrs = [];
let tms, database;

before(async () => {
  database = await startTestDatabase();
  for (let i = 0; i < 120; i++) {
    ndrs.push({
      ndr_id: `D${i}`, awb: `D${i}`, brand: 'Plum', reason_code: DEMO_CASES[i % 12].reason, attempted_at: new Date().toISOString(),
      payment_mode: 'COD', cod_amount: 499, customer: { name: 'Asha Rao', phone: '9000000001' },
      address: { line1: '1, MG Road', city: 'Pune', pincode: '411001' },
    });
  }
  tms = await startFakeTms(ndrs);
  Object.assign(config, { tmsBaseUrl: tms.url, groqApiKey: '' });
});
after(() => { tms.stop(); return database.close(); });

for (const day of [28, 29, 30, 31, 32, 33, 34]) { // Monday 28 December to Sunday 3 January, 10 AM IST
  test(`all 12 demo customers end as planned, started on day ${day - 27} of the week`, async () => {
    mock.timers.enable({ apis: ['Date'], now: new Date(Date.UTC(2026, 11, day, 4, 30)) });
    config.tmsApiKey = `demo-key-${day}`; // a new key each day, so the rate limit starts fresh
    await query('delete from events'); await query('delete from tms_writes');
    await query('delete from messages'); await query('delete from conversations');
    await addDemoCustomers(0, 12);
    await query('update conversations set contacted_at = $1', [new Date()]);
    for (let turn = 0; turn < 4; turn++) await sendNextLines();
    mock.timers.reset();

    const { rows } = await query('select status, outcome, language from conversations order by demo_case');
    assert.deepEqual(rows.map((row) => `${row.status} ${row.outcome}`), EXPECTED);
    const metrics = await getMetrics();
    assert.equal(metrics.real.total, 0, 'demo chats are not counted as real');
    assert.equal(metrics.demo.total, 12);
  });
}

test('of the first 200 demo customers, only a few end up needing a person', () => {
  const cases = Array.from({ length: 200 }, (_, position) => caseFor(position));
  assert.equal(cases.filter((demoCase) => demoCase > 10).length, 12);
  assert.equal(new Set(cases).size, 12);
});

test('each demo customer gets a different NDR, even when the feed has several pages', async () => {
  const before = (await query('select count(*)::int as n from conversations')).rows[0].n;
  await addDemoCustomers(before, 40);
  const { rows } = await query('select count(*)::int as n, count(distinct ndr_id)::int as ndrs from conversations');
  assert.deepEqual(rows[0], { n: before + 40, ndrs: before + 40 });
});
