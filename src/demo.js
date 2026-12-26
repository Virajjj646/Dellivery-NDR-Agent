import { config } from './config.js';
import { query, addEvent } from './db.js';
import { createTmsClient } from './tms/client.js';
import { getAccountId, startConversation, receiveCustomerMessage } from './conversations.js';
import { DEMO_CASES, linesFor } from './demoCases.js';

// Sandbox customers never reply, so in demo mode we play them. Everything else is real:
// the NDR, the agent and the TMS write. Demo chats are labelled and left out of the metrics.
const CHANCE_WHEN_BUSY = 0.1;  // checked every minute, so about one arrival in 10 minutes
const CHANCE_WHEN_IDLE = 0.2;  // checked every 25 minutes, so about one arrival in 2 hours

export async function runDemo(busy) {
  await sendNextLines();
  const { rows } = await query('select count(*)::int as total from conversations where demo_case is not null');
  const { total } = rows[0];
  const chance = busy ? CHANCE_WHEN_BUSY : CHANCE_WHEN_IDLE;
  // Bring in the first round quickly, then at random. The cases take turns.
  if (total < DEMO_CASES.length || Math.random() < chance) await addDemoCustomer((total % DEMO_CASES.length) + 1);
}

// Every waiting demo customer sends one line per run, through the same function as a real customer.
export async function sendNextLines() {
  const { rows } = await query(
    `select c.id, c.demo_case, c.contacted_at,
            (select count(*)::int from messages m where m.conversation_id = c.id and m.sender = 'customer') as sent
     from conversations c where c.demo_case is not null and c.status = 'active'`);
  for (const { id, demo_case, contacted_at, sent } of rows) {
    const line = linesFor(demo_case, contacted_at)[sent];
    if (line) await receiveCustomerMessage(id, line);
  }
}

// Take the next unused NDR with the right failure reason from the TMS feed, page by page.
export async function addDemoCustomer(demoCase) {
  const { reason, language } = DEMO_CASES[demoCase - 1];
  const accountId = await getAccountId(config.tmsApiKey);
  const { rows } = await query('select ndr_id from conversations where tms_account_id = $1', [accountId]);
  const used = new Set(rows.map((row) => row.ndr_id));
  const client = createTmsClient(config.tmsApiKey, { background: true });

  let page = 1;
  while (page) {
    const { items, next_page } = await client.listNdrs({ status: 'open', page, perPage: 50 });
    const ndr = items.find((item) => item.reason_code === reason && !used.has(item.ndr_id));
    if (ndr) {
      const customer = { ...ndr.customer, preferred_language: language };
      const { conversation } = await startConversation(accountId, { ...ndr, customer }, demoCase);
      return addEvent(conversation.id, 'demo_customer', `Simulated customer, case ${demoCase} of ${DEMO_CASES.length}`);
    }
    page = next_page;
  }
}
