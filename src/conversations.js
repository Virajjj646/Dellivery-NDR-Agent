import { query, transaction, addEvent } from './db.js';
import { config } from './config.js';
import { HttpError } from './errors.js';
import { createTmsClient } from './tms/client.js';
import { enqueueWrite, processWrite } from './tms/writeback.js';
import * as agent from './agent/agent.js';

// ---------- One at a time per conversation ----------

const lastJob = new Map(); // conversation id -> promise of the newest job in its queue

// Run jobs for one conversation in order, so two quick messages cannot both book a slot.
export async function withLock(conversationId, work) {
  const previous = lastJob.get(conversationId) ?? Promise.resolve();
  const current = previous.then(work);
  const finished = current.catch(() => {}); // a failed job must not block the next one
  lastJob.set(conversationId, finished);
  try {
    return await current;
  } finally {
    if (lastJob.get(conversationId) === finished) lastJob.delete(conversationId);
  }
}

// ---------- Reading ----------

export async function getConversation(id) {
  const { rows } = await query('select * from conversations where id = $1', [id]);
  if (!rows[0]) throw new HttpError(404, 'Conversation not found.');
  return rows[0];
}

export async function getMessages(id) {
  const { rows } = await query(
    'select id, sender, text, created_at from messages where conversation_id = $1 order by id', [id]);
  return rows;
}

// The agent never needs the phone number, so it never receives it.
function withoutPhone(conversation) {
  const { customer_phone, ...rest } = conversation;
  return rest;
}

async function tmsClientFor(conversation) {
  const { rows } = await query('select api_key from tms_accounts where id = $1', [conversation.tms_account_id]);
  return createTmsClient(rows[0].api_key);
}

// ---------- Saving ----------

export async function getAccountId(apiKey) {
  await query('insert into tms_accounts (api_key) values ($1) on conflict do nothing', [apiKey]);
  const { rows } = await query('select id from tms_accounts where api_key = $1', [apiKey]);
  return rows[0].id;
}

async function saveMessage(run, conversationId, sender, text) {
  const { rows } = await run(
    `insert into messages (conversation_id, sender, text) values ($1, $2, $3)
     returning id, sender, text, created_at`, [conversationId, sender, text]);
  return rows[0];
}

async function saveReplies(run, conversationId, replies) {
  const saved = [];
  for (const text of replies) saved.push(await saveMessage(run, conversationId, 'agent', text));
  if (saved.length) await addEvent(conversationId, 'agent_replied', '', run);
  return saved;
}

async function saveLlmCalls(run, conversationId, calls = []) {
  for (const call of calls) {
    await run(
      `insert into llm_calls (conversation_id, provider, model, input_tokens, output_tokens, cost_inr)
       values ($1, $2, $3, $4, $5, $6)`,
      [conversationId, call.provider, call.model, call.input_tokens, call.output_tokens, call.cost_inr]);
  }
}

// ---------- Starting ----------

// Store an NDR from the TMS. Seeing the same NDR again changes nothing. Returns the conversation id.
// demoCase is set only for a simulated customer.
export async function saveNdr(accountId, ndr, demoCase = null) {
  const inserted = await query(
    `insert into conversations (tms_account_id, ndr_id, awb, brand, reason_code, courier_remark, attempt_no,
       attempted_at, payment_mode, cod_amount, customer_name, customer_phone, address, language, demo_case)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
     on conflict (tms_account_id, ndr_id) do nothing
     returning id`,
    [accountId, ndr.ndr_id, ndr.awb, ndr.brand, ndr.reason_code, ndr.courier_remark, ndr.attempt_no,
      ndr.attempted_at, ndr.payment_mode, ndr.cod_amount, ndr.customer?.name, ndr.customer?.phone,
      JSON.stringify(ndr.address ?? {}), ndr.customer?.preferred_language ?? 'en', demoCase]);
  if (inserted.rows[0]) {
    await addEvent(inserted.rows[0].id, 'ndr_received', `Delivery failed: ${ndr.reason_code}`);
    return inserted.rows[0].id;
  }
  const existing = await query(
    'select id from conversations where tms_account_id = $1 and ndr_id = $2', [accountId, ndr.ndr_id]);
  return existing.rows[0].id;
}

// Send the opening message, once.
export function contactCustomer(conversationId) {
  return withLock(conversationId, async () => {
    const conversation = await getConversation(conversationId);
    if (conversation.contacted_at) return;
    const opening = agent.openingMessage(withoutPhone(conversation), new Date());
    await transaction(async (run) => {
      await saveMessage(run, conversationId, 'agent', opening.text);
      await run(
        `update conversations set language = $2, state = $3, contacted_at = now(), updated_at = now() where id = $1`,
        [conversationId, opening.language, JSON.stringify(opening.state)]);
      await addEvent(conversationId, 'contacted', 'First message sent', run);
    });
  });
}

export async function startConversation(accountId, ndr, demoCase = null) {
  const id = await saveNdr(accountId, ndr, demoCase);
  await contactCustomer(id);
  return { conversation: await getConversation(id), messages: await getMessages(id) };
}

// ---------- A customer message ----------

// The TMS accepts a re-attempt after a return, and a second re-attempt. So once either is done,
// only an opt-out may still be written. Anything else goes to the ops desk.
function blockContradiction(conversation, answer) {
  const isFinal = ['reattempt', 'rto'].includes(conversation.outcome);
  if (!isFinal || !answer.action || answer.action.type === 'opt_out') return answer;
  const event = { type: 'handed_to_ops', detail: `Blocked ${answer.action.type} after ${conversation.outcome}` };
  return { ...answer, action: null, status: 'needs_human', events: [...(answer.events ?? []), event] };
}

export function receiveCustomerMessage(conversationId, text) {
  return withLock(conversationId, async () => {
    const conversation = await getConversation(conversationId);
    const history = await getMessages(conversationId);

    await saveMessage(query, conversationId, 'customer', text);
    await query('update conversations set last_customer_at = now(), updated_at = now() where id = $1', [conversationId]);
    await addEvent(conversationId, 'customer_replied');

    if (conversation.status === 'opted_out') return [];
    // A person has taken over, so the agent stays quiet. STOP is a legal rule and still works.
    if (conversation.status === 'human' && !agent.isOptOut(text)) return [];

    const client = await tmsClientFor(conversation);
    const answer = await agent.handleMessage({
      conversation: withoutPhone(conversation),
      text,
      history: history.map((message) => ({ sender: message.sender, text: message.text })),
      now: new Date(),
      checkPincode: (pincode) => client.checkPincode(pincode),
    });

    const result = blockContradiction(conversation, answer);

    // Save the decision and the planned TMS write together, before calling the TMS.
    const { replies, write } = await transaction(async (run) => {
      const replies = await saveReplies(run, conversationId, result.replies);
      await run(
        'update conversations set language = $2, state = $3, status = $4, updated_at = now() where id = $1',
        [conversationId, result.language, JSON.stringify(result.state), result.status]);
      for (const event of result.events ?? []) await addEvent(conversationId, event.type, event.detail, run);
      await saveLlmCalls(run, conversationId, result.llm_calls);
      const write = result.action
        && await enqueueWrite(run, conversationId, result.action.type, result.action.payload);
      return { replies, write };
    });

    if (write) replies.push(...await finishWrite(write));
    return replies;
  });
}

// ---------- Writing to the TMS ----------

// Send one saved write to the TMS, then tell the customer what really happened.
// The caller must hold the conversation's lock.
async function finishWrite(write) {
  const id = write.conversation_id;
  const result = await processWrite(write.id);
  const conversation = await getConversation(id);
  const action = { type: write.action, payload: write.payload };
  const after = agent.afterWrite({ conversation: withoutPhone(conversation), action, result, now: new Date() });

  // If a person took over or the customer opted out while we waited, record the outcome but stay quiet.
  const agentInControl = !['human', 'opted_out'].includes(conversation.status);
  const outcome = result.status === 'done' && write.action !== 'opt_out' ? write.action : null;

  return transaction(async (run) => {
    if (outcome) {
      await run('update conversations set outcome = $2, resolved_at = now(), updated_at = now() where id = $1', [id, outcome]);
    }
    if (!agentInControl) return [];
    await run('update conversations set state = $2, status = $3, updated_at = now() where id = $1',
      [id, JSON.stringify(after.state), after.status]);
    return saveReplies(run, id, after.replies);
  });
}

// Used by the retry job for writes the TMS did not accept in time.
export function retryWrite(write) {
  return withLock(write.conversation_id, async () => {
    const { rows } = await query('select * from tms_writes where id = $1', [write.id]);
    if (rows[0].status === 'pending') await finishWrite(rows[0]);
  });
}

// ---------- Silence ----------

// True when nothing has happened for the whole reminder period. The job makes its list first and works
// through it slowly, so we check again here, inside the lock: the customer may have replied since.
function isSilent(conversation) {
  const lastContact = Math.max(conversation.contacted_at, conversation.last_customer_at, conversation.reminded_at);
  return Date.now() - lastContact >= config.reminderAfterMinutes * 60_000;
}

export function sendReminder(conversationId) {
  return withLock(conversationId, async () => {
    const conversation = await getConversation(conversationId);
    if (conversation.status !== 'active' || conversation.reminded_at || !isSilent(conversation)) return;
    const reminder = agent.reminderMessage(withoutPhone(conversation), new Date());
    await transaction(async (run) => {
      await saveMessage(run, conversationId, 'agent', reminder.text);
      await run('update conversations set reminded_at = now(), updated_at = now() where id = $1', [conversationId]);
      await addEvent(conversationId, 'reminder_sent', 'The only reminder', run);
    });
  });
}

export function handToOps(conversationId, reason) {
  return withLock(conversationId, async () => {
    const conversation = await getConversation(conversationId);
    if (conversation.status !== 'active' || !isSilent(conversation)) return;
    await query(`update conversations set status = 'needs_human', updated_at = now() where id = $1`, [conversationId]);
    await addEvent(conversationId, 'handed_to_ops', reason);
  });
}

// ---------- Ops desk ----------

export function takeOver(conversationId) {
  return withLock(conversationId, async () => {
    const { status } = await getConversation(conversationId);
    if (status === 'opted_out') throw new HttpError(409, 'This customer opted out and cannot be messaged.');
    if (status === 'human') throw new HttpError(409, 'Someone has already taken over this conversation.');
    await query(`update conversations set status = 'human', updated_at = now() where id = $1`, [conversationId]);
    await addEvent(conversationId, 'human_took_over', 'The agent is paused');
  });
}

export function release(conversationId) {
  return withLock(conversationId, async () => {
    const { status, outcome } = await getConversation(conversationId);
    if (status !== 'human') throw new HttpError(409, 'Nobody has taken over this conversation.');
    const newStatus = outcome ? 'resolved' : 'active';
    await query('update conversations set status = $2, updated_at = now() where id = $1', [conversationId, newStatus]);
    await addEvent(conversationId, 'human_released', 'The agent is back in control');
  });
}

export function sendHumanMessage(conversationId, text) {
  return withLock(conversationId, async () => {
    const { status } = await getConversation(conversationId);
    if (status === 'opted_out') throw new HttpError(409, 'This customer opted out and cannot be messaged.');
    if (status !== 'human') throw new HttpError(409, 'Take over the conversation before sending a message.');
    const message = await saveMessage(query, conversationId, 'human', text);
    await query('update conversations set updated_at = now() where id = $1', [conversationId]);
    await addEvent(conversationId, 'human_replied');
    return message;
  });
}
