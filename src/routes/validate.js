import { HttpError } from '../errors.js';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const MAX_LENGTH = 1000;

// Postgres throws on a badly formed uuid, so answer 404 before asking it.
export function requireUuid(value) {
  if (!UUID.test(value)) throw new HttpError(404, 'Conversation not found.');
}

export function readText(req) {
  const text = req.body?.text;
  if (typeof text !== 'string' || !text.trim()) throw new HttpError(400, 'Send a non-empty text.');
  if (text.length > MAX_LENGTH) throw new HttpError(400, `Keep the message under ${MAX_LENGTH} characters.`);
  return text.trim();
}
