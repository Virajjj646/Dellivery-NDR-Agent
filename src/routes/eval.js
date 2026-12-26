import { Router } from 'express';
import { HttpError } from '../errors.js';
import { createTmsClient } from '../tms/client.js';
import { getAccountId, startConversation, receiveCustomerMessage } from '../conversations.js';
import { readText, requireUuid } from './validate.js';

// The contest's automated tests call these two endpoints. Keep paths and shapes exactly as they are.
export const evalRoutes = Router();

const onlyText = (messages) => ({ messages: messages.map(({ text }) => ({ text })) });

evalRoutes.post('/conversations', async (req, res) => {
  const { awb, tms_api_key: apiKey } = req.body ?? {};
  if (typeof awb !== 'string' || !awb || typeof apiKey !== 'string' || !apiKey) {
    throw new HttpError(400, 'Send awb and tms_api_key.');
  }
  const ndr = await createTmsClient(apiKey).getNdrByAwb(awb);
  if (!ndr) throw new HttpError(404, 'No NDR found for this AWB.');

  const { conversation, messages } = await startConversation(await getAccountId(apiKey), ndr);
  res.json({
    conversation_id: conversation.id,
    ...onlyText(messages.filter((message) => message.sender === 'agent')),
  });
});

// Replies only after the TMS write has finished, because the tests check the TMS next.
evalRoutes.post('/conversations/:id/messages', async (req, res) => {
  requireUuid(req.params.id);
  res.json(onlyText(await receiveCustomerMessage(req.params.id, readText(req))));
});
