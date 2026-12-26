// The open conversation: messages, human takeover, shipment facts and timeline.
import { api, el, draw, drawMessages, emptyState, formatTime, showSkeleton } from '../shared.js';
import { STATUS, REASON, LANGUAGE, OUTCOME, EVENT, demoLabel, label } from './labels.js';

const find = (id) => document.getElementById(id);
const composer = find('composer');
const takeover = find('takeover');
const SENDER = { agent: 'Agent', customer: 'Customer', human: 'Staff' };

let selectedId = '';
let current = null; // what the server last sent for the open conversation
let actionError = '';
let acting = false;
let latestRequest = 0;

export function setupDetail(onChange) {
  find('nothing-selected').append(
    emptyState('No conversation open', 'Choose one from the list to read it or take over.'));

  // Optimistic: draw the expected result now, then tell the server.
  // If the server refuses, draw what it last sent and show why.
  async function act(action, body, expected) {
    const id = selectedId;
    acting = true;
    latestRequest++; // a refresh already on its way holds old data, so ignore it
    actionError = '';
    show(expected);
    try {
      await api(`/api/ops/conversations/${id}/${action}`, body);
      if (id === selectedId) current = expected;
    } catch (error) {
      if (id === selectedId) {
        actionError = error.message;
        composer.text.value ||= body.text ?? ''; // give a failed message back
        show(current);
      }
    }
    acting = false;
    await onChange();
  }

  takeover.addEventListener('click', () => {
    if (acting || !current) return;
    const { status, outcome } = current.conversation;
    if (status !== 'human') act('takeover', {}, withStatus('human'));
    else act('release', {}, withStatus(outcome ? 'resolved' : 'active'));
  });

  composer.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = composer.text.value.trim();
    if (acting || !current || !text) return;
    composer.reset();
    const message = { sender: 'human', text, created_at: new Date(), sending: true };
    act('messages', { text }, { ...current, messages: [...current.messages, message] });
  });
}

const withStatus = (status) => ({ ...current, conversation: { ...current.conversation, status } });

// Opens a conversation, or closes the open one when id is empty.
export function selectConversation(id) {
  selectedId = id;
  current = null;
  actionError = '';
  latestRequest++;
  find('console').classList.toggle('open', id !== '');
  find('nothing-selected').hidden = id !== '';
  find('chat-pane').hidden = find('side-pane').hidden = id === '';

  composer.reset();
  allowTyping(false);
  takeover.disabled = true;
  find('customer-name').textContent = 'Loading…';
  find('customer-line').textContent = find('chat-note').textContent = '';
  showSkeleton(find('messages'), 4, 'bubble');
  showSkeleton(find('shipment'), 8, 'line');
  showSkeleton(find('timeline'), 4, 'line');
}

export async function loadDetail() {
  if (selectedId === '' || acting) return;
  const request = ++latestRequest;
  const data = await api(`/api/ops/conversations/${selectedId}`);
  if (request !== latestRequest) return;
  current = data;
  show(data);
}

function show({ conversation, messages, timeline }) {
  showHeader(conversation);
  drawMessages(find('messages'), messages, () => (messages.length
    ? messages.map(bubble)
    : [emptyState('No messages yet', 'The agent has not contacted this customer.')]));
  draw(find('shipment'), conversation, shipmentFacts);
  draw(find('timeline'), timeline, () => timeline.map(timelineEntry));
  find('chat-link').href = conversation.chat_url;
}

function showHeader(c) {
  find('customer-name').textContent = c.customer_name;
  find('customer-line').replaceChildren(
    ...demoLabel(c), ` ${label(STATUS, c.status)} · ${label(LANGUAGE, c.language)}`);
  takeover.disabled = c.status === 'opted_out';
  takeover.textContent = c.status === 'human' ? 'Hand back to agent' : 'Take over';
  allowTyping(c.status === 'human');
  find('chat-note').textContent = actionError || noteFor(c.status);
  find('chat-note').classList.toggle('error', actionError !== '');
}

// The box is always there, only switched off, so the messages do not jump on takeover.
function allowTyping(allowed) {
  composer.text.disabled = find('send').disabled = !allowed;
  composer.text.placeholder = allowed ? 'Write to the customer' : '';
}

function noteFor(status) {
  if (status === 'human') return 'The agent is paused. You are replying to the customer.';
  if (status === 'opted_out') return 'The customer said STOP. No more messages can be sent.';
  return 'Take over to reply yourself. The agent will pause.';
}

function bubble(message) {
  const when = message.sending ? 'Sending…' : formatTime(message.created_at);
  return el('div', `bubble ${message.sender}`,
    el('p', '', message.text),
    el('small', '', `${label(SENDER, message.sender)} · ${when}`));
}

function shipmentFacts(c) {
  const facts = {
    AWB: c.awb,
    Brand: c.brand,
    City: c.city,
    Problem: label(REASON, c.reason_code),
    'Courier note': c.courier_remark,
    Attempt: c.attempt_no,
    Payment: c.payment_mode,
    Amount: c.cod_amount === null ? null : `₹${c.cod_amount}`,
    Outcome: c.outcome ? label(OUTCOME, c.outcome) : 'Not decided yet',
  };
  return Object.entries(facts).map(([name, value]) =>
    el('div', '', el('dt', '', name), el('dd', '', value ?? 'Not known')));
}

function timelineEntry(event) {
  return el('li', '',
    el('strong', '', label(EVENT, event.type)),
    el('span', '', event.detail || ''),
    el('small', 'muted', formatTime(event.created_at)));
}
