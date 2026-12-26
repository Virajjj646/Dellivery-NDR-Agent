import { Router } from 'express';
import { query } from '../db.js';
import { HttpError } from '../errors.js';
import { getMessages, receiveCustomerMessage } from '../conversations.js';
import { readText, requireUuid } from './validate.js';

// The customer's side. The random token in the link is what proves who they are.
export const chatRoutes = Router();

async function findByToken(token) {
  requireUuid(token);
  const { rows } = await query('select id, brand, awb, status from conversations where chat_token = $1', [token]);
  if (!rows[0]) throw new HttpError(404, 'Conversation not found.');
  return rows[0];
}

chatRoutes.get('/:token', async (req, res) => {
  const { id, brand, awb, status } = await findByToken(req.params.token);
  res.json({ brand, awb, status, messages: await getMessages(id) });
});

chatRoutes.post('/:token/messages', async (req, res) => {
  const { id } = await findByToken(req.params.token);
  res.json({ messages: await receiveCustomerMessage(id, readText(req)) });
});
