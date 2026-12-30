import { config } from './config.js';
import { query, addEvent } from './db.js';
import { runSafely } from './errors.js';
import { createTmsClient } from './tms/client.js';
import { getAccountId, startConversation, receiveCustomerMessage } from './conversations.js';
import { DEMO_CASES, linesFor } from './demoCases.js';

// Sandbox customers never reply, so in demo mode we play them. Everything else is real:
// the NDR, the agent and the TMS write. Demo chats are labelled and counted separately.
const FILL_TO = 200;           // the console starts with this many
const FILL_PER_RUN = 10;       // a few at a time, to stay under the TMS rate limit
const CHANCE_WHEN_BUSY = 0.1;  // then: checked every minute, so about one arrival in 10 minutes
const CHANCE_WHEN_IDLE = 0.2;  // or checked every 25 minutes, so about one arrival in 2 hours

export async function runDemo(busy) {
  await sendNextLines();
  const { rows } = await query('select count(*)::int as total from conversations where demo_case is not null');
  const { total } = rows[0];
  const chance = busy ? CHANCE_WHEN_BUSY : CHANCE_WHEN_IDLE;
  if (total < FILL_TO) await addDemoCustomers(total, Math.min(FILL_PER_RUN, FILL_TO - total));
  else if (Math.random() < chance) await addDemoCustomers(total, 1);
}

// Every waiting demo customer sends one line per run, through the same function as a real customer.
export async function sendNextLines() {
  const { rows } = await query(
    `select c.id, c.demo_case, c.contacted_at,
            (select count(*)::int from messages m where m.conversation_id = c.id and m.sender = 'customer') as sent
     from conversations c where c.demo_case is not null and c.status = 'active'`);
  for (const { id, demo_case, contacted_at, sent } of rows) {
    const line = linesFor(demo_case, contacted_at)[sent];
    if (line) await runSafely(`demo line ${id}`, () => receiveCustomerMessage(id, line));
  }
}

// The cases take turns: all 12, then cases 1 to 10 twice. So 2 in every 32 end up needing a person.
export function caseFor(position) {
  const turn = position % 32;
  return turn < 12 ? turn + 1 : ((turn - 12) % 10) + 1;
}

// Read the TMS feed page by page and give each new customer an unused NDR with the right failure reason.
export async function addDemoCustomers(alreadyThere, howMany) {
  const accountId = await getAccountId(config.tmsApiKey);
  const { rows } = await query('select ndr_id from conversations where tms_account_id = $1', [accountId]);
  const used = new Set(rows.map((row) => row.ndr_id));
  const client = createTmsClient(config.tmsApiKey, { background: true });

  let waiting = Array.from({ length: howMany }, (_, i) => caseFor(alreadyThere + i));
  let page = 1;
  while (page && waiting.length) {
    const { items, next_page } = await client.listNdrs({ status: 'open', page, perPage: 50 });
    const stillWaiting = [];
    for (const demoCase of waiting) {
      const ndr = items.find((item) => item.reason_code === DEMO_CASES[demoCase - 1].reason && !used.has(item.ndr_id));
      if (ndr) {
        used.add(ndr.ndr_id);
        await startDemoChat(accountId, ndr, demoCase);
      } else {
        stillWaiting.push(demoCase); // try the next page
      }
    }
    waiting = stillWaiting;
    page = next_page;
  }
}

async function startDemoChat(accountId, ndr, demoCase) {
  const customer = { ...ndr.customer, preferred_language: DEMO_CASES[demoCase - 1].language };
  const { conversation } = await startConversation(accountId, { ...ndr, customer }, demoCase);
  await addEvent(conversation.id, 'demo_customer', `Simulated customer, case ${demoCase} of ${DEMO_CASES.length}`);
}
