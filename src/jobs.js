import { config } from './config.js';
import { query } from './db.js';
import { createTmsClient } from './tms/client.js';
import { listPendingWrites } from './tms/writeback.js';
import { runDemo } from './demo.js';
import { getAccountId, saveNdr, contactCustomer, retryWrite, sendReminder, handToOps } from './conversations.js';

const MINUTE = 60_000;
const BUSY_FOR = 15 * MINUTE;      // after a request, run the jobs every minute for this long
const IDLE_EVERY = 25 * MINUTE;    // otherwise run rarely, so the free database can sleep
const INGEST_EVERY = 10 * MINUTE;
const CONTACTS_PER_RUN = 100;

let lastActivity = 0;
let lastRun = 0;
let lastIngest = 0;
let running = false;

export function noteActivity() {
  lastActivity = Date.now();
}

export function requestIngest() { // called by the webhook
  noteActivity();
  lastIngest = 0;
}

export function startJobs() {
  setInterval(tick, MINUTE);
  tick();
}

async function tick() {
  const now = Date.now();
  const busy = now - lastActivity < BUSY_FOR;
  if (running || (!busy && now - lastRun < IDLE_EVERY)) return;
  running = true;
  lastRun = now;
  await runSafely('retry writes', retryPendingWrites);
  if (config.demoMode) await runSafely('demo customers', () => runDemo(busy));
  await runSafely('follow up silence', followUpSilence);
  if (!config.demoMode && config.tmsApiKey && now - lastIngest >= INGEST_EVERY) {
    lastIngest = now;
    await runSafely('ingest', ingestNdrs);
  }
  await runSafely('contact customers', contactNewCustomers);
  running = false;
}

// One failing job must not stop the others.
async function runSafely(name, job) {
  try {
    await job();
  } catch (error) {
    console.error(`Job "${name}" failed:`, error.message);
  }
}

export async function retryPendingWrites() {
  for (const write of await listPendingWrites()) await retryWrite(write);
}

// The webhook sometimes drops events, so we always read every page of open NDRs.
export async function ingestNdrs() {
  const accountId = await getAccountId(config.tmsApiKey);
  const client = createTmsClient(config.tmsApiKey, { background: true });
  let page = 1;
  while (page && page <= config.ingestMaxPages) {
    const { items, next_page } = await client.listNdrs({ status: 'open', page, perPage: 50 });
    for (const ndr of items) await saveNdr(accountId, ndr);
    page = next_page;
  }
}

export async function contactNewCustomers() {
  const { rows } = await query(
    `select id from conversations where contacted_at is null and status = 'active'
     order by attempted_at limit $1`, [CONTACTS_PER_RUN]);
  for (const { id } of rows) await contactCustomer(id);
}

// One reminder after a quiet period, then the ops desk after a second quiet period.
export async function followUpSilence() {
  const { rows } = await query(
    `select c.id, c.reminded_at from conversations c
     where c.status = 'active'
       and greatest(c.contacted_at, c.last_customer_at, c.reminded_at) < now() - make_interval(mins => $1)
       and not exists (select 1 from tms_writes w where w.conversation_id = c.id and w.status = 'pending')`,
    [config.reminderAfterMinutes]);
  for (const { id, reminded_at } of rows) {
    if (reminded_at) await handToOps(id, 'No reply after one reminder');
    else await sendReminder(id);
  }
}
