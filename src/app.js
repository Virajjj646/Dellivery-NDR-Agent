import express from 'express';
import path from 'node:path';
import { config } from './config.js';
import { noteActivity, requestIngest } from './jobs.js';
import { TmsError } from './tms/client.js';
import { evalRoutes } from './routes/eval.js';
import { chatRoutes } from './routes/chat.js';
import { opsRoutes } from './routes/ops.js';

const publicFolder = path.join(import.meta.dirname, '../public');

export function createApp() {
  const app = express();
  app.use(express.json({ limit: '20kb' }));

  // The uptime ping calls this. It skips the database so that Neon can sleep.
  app.get('/healthz', (req, res) => res.json({ ok: true }));

  app.use('/api', (req, res, next) => {
    noteActivity();
    next();
  });
  if (config.evalHooksEnabled) app.use('/api/eval', evalRoutes);
  app.use('/api/chat', chatRoutes);
  app.use('/api/ops', opsRoutes);
  // Anyone can call a webhook, so we ignore its body and read the real NDRs from the TMS.
  app.post('/api/webhooks/tms', (req, res) => {
    requestIngest();
    res.status(202).json({ ok: true });
  });

  app.get('/', (req, res) => res.redirect('/ops'));
  app.get('/ops', (req, res) => res.sendFile(path.join(publicFolder, 'ops.html')));
  app.get('/chat/:token', (req, res) => res.sendFile(path.join(publicFolder, 'chat.html')));
  app.use(express.static(publicFolder));

  app.use((req, res) => res.status(404).json({ error: 'Not found.' }));
  app.use(sendError);
  return app;
}

// Express sends every thrown error here. The caller only sees messages written for them.
function sendError(error, req, res, next) {
  if (error instanceof TmsError) {
    const badKey = error.status === 401;
    return res.status(badKey ? 401 : 502)
      .json({ error: badKey ? 'The TMS rejected this API key.' : 'The TMS is not responding. Please try again.' });
  }
  if (error.status >= 400 && error.status < 500) return res.status(error.status).json({ error: error.message });
  console.error(`${req.method} ${req.route?.path ?? ''} failed:`, error.message);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
}
