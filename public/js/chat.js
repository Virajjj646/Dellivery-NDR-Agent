// The customer's chat page. The link looks like /chat/<token>, and the token
// is a long random value, so nobody can guess another customer's chat.
import { api, el, formatTime, poll, drawMessages, showSkeleton, emptyState } from './shared.js';

const token = location.pathname.split('/').pop();
const url = `/api/chat/${encodeURIComponent(token)}`;
const box = document.getElementById('messages');
const notice = document.getElementById('notice');
const composer = document.getElementById('composer');

let messages = [];
let sending = false;
showSkeleton(box, 3, 'bubble');

async function load() {
  const chat = await api(url);
  messages = chat.messages;
  document.getElementById('brand').textContent = chat.brand;
  document.getElementById('avatar').textContent = chat.brand[0];
  document.getElementById('shipment').textContent = `Delivery help · ${chat.awb}`;
  const optedOut = chat.status === 'opted_out';
  allowTyping(!optedOut);
  notice.textContent = optedOut ? 'You have opted out. We will not message you again.' : '';
}

function allowTyping(allowed) {
  composer.text.disabled = composer.send.disabled = !allowed;
}

function show(list) {
  drawMessages(box, list, () => (list.length
    ? list.map(bubble)
    : [emptyState('No messages yet', 'Updates about your delivery will appear here.')]));
}

function bubble(message) {
  if (message.typing) return el('div', 'bubble theirs typing', 'typing…');
  const side = message.sender === 'customer' ? 'mine' : 'theirs';
  return el('div', `bubble ${side}`, el('p', '', message.text), el('small', '', formatTime(message.created_at)));
}

async function refresh() {
  if (sending) return; // the send below redraws when it finishes
  try {
    await load();
    if (!sending) show(messages);
  } catch (error) {
    if (error.status === 404) showBadLink();
    else notice.textContent = 'Connection lost. Trying again.';
  }
}

function showBadLink() {
  allowTyping(false);
  box.replaceChildren(emptyState('This chat link is not valid', 'Please open the full link from your message again.'));
}

composer.addEventListener('submit', async (event) => {
  event.preventDefault();
  const text = composer.text.value.trim();
  if (!text || sending) return;

  sending = true;
  notice.textContent = '';
  composer.reset();
  // Optimistic: show the message now, with a typing bubble while the agent works.
  show([...messages, { sender: 'customer', text, created_at: new Date() }, { typing: true }]);
  box.scrollTop = box.scrollHeight;
  try {
    await api(`${url}/messages`, { text });
    await load();
  } catch (error) {
    notice.textContent = error.message;
    composer.text.value ||= text; // give the words back so they can try again
  }
  sending = false;
  show(messages);
  composer.text.focus();
});

poll(refresh, 5);
