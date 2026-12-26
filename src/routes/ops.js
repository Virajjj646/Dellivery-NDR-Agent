import { Router } from 'express';
import { config } from '../config.js';
import { query } from '../db.js';
import { getMetrics } from '../metrics.js';
import { getConversation, getMessages, takeOver, release, sendHumanMessage } from '../conversations.js';
import { login, logout, requireLogin } from './login.js';
import { readText, requireUuid } from './validate.js';

export const opsRoutes = Router();
const PER_PAGE = 50;

opsRoutes.post('/login', login);
opsRoutes.post('/logout', logout);
opsRoutes.use(requireLogin); // everything below needs a signed-in ops user

opsRoutes.get('/metrics', async (req, res) => {
  res.json(await getMetrics());
});

opsRoutes.get('/conversations', async (req, res) => {
  const { status, reason, language, q } = req.query;
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  // An empty filter becomes null, and "null or match" lets every row through.
  const filters = [status || null, reason || null, language || null, q ? `%${q}%` : null];
  const where = `
    where ($1::text is null or c.status = $1)
      and ($2::text is null or c.reason_code = $2)
      and ($3::text is null or c.language = $3)
      and ($4::text is null or c.awb ilike $4 or c.customer_name ilike $4 or c.brand ilike $4)`;

  const count = await query(`select count(*)::int as total from conversations c ${where}`, filters);
  const { rows } = await query(
    `select c.id, c.awb, c.brand, c.customer_name, c.reason_code, c.language, c.status, c.outcome, c.updated_at,
            c.demo_case is not null as is_demo,
            (select m.text from messages m where m.conversation_id = c.id order by m.id desc limit 1) as last_message
     from conversations c ${where}
     order by c.updated_at desc, c.id limit $5 offset $6`,
    [...filters, PER_PAGE, (page - 1) * PER_PAGE]);

  const { total } = count.rows[0];
  res.json({ items: rows, total, next_page: page * PER_PAGE < total ? page + 1 : null });
});

opsRoutes.param('id', (req, res, next, id) => {
  requireUuid(id);
  next();
});

opsRoutes.get('/conversations/:id', async (req, res) => {
  const row = await getConversation(req.params.id);
  const messages = await getMessages(row.id);
  const timeline = await query(
    'select id, type, detail, created_at from events where conversation_id = $1 order by id', [row.id]);
  res.json({
    conversation: {
      id: row.id, awb: row.awb, brand: row.brand, customer_name: row.customer_name,
      reason_code: row.reason_code, language: row.language, status: row.status, outcome: row.outcome,
      last_message: messages.at(-1)?.text ?? null, updated_at: row.updated_at,
      is_demo: row.demo_case !== null,
      city: row.address.city ?? null, cod_amount: row.cod_amount === null ? null : Number(row.cod_amount),
      payment_mode: row.payment_mode, attempt_no: row.attempt_no, courier_remark: row.courier_remark,
      chat_url: `${config.publicUrl}/chat/${row.chat_token}`,
    },
    messages,
    timeline: timeline.rows,
  });
});

opsRoutes.post('/conversations/:id/takeover', async (req, res) => {
  await takeOver(req.params.id);
  res.json({ ok: true });
});

opsRoutes.post('/conversations/:id/release', async (req, res) => {
  await release(req.params.id);
  res.json({ ok: true });
});

opsRoutes.post('/conversations/:id/messages', async (req, res) => {
  res.json({ message: await sendHumanMessage(req.params.id, readText(req)) });
});
