import express from 'express';
import cors from 'cors';
import { requireAuth, seedAdminUser } from './auth.js';
import { config } from './config.js';
import { pool } from './db.js';
import { authRouter } from './routes/auth.js';
import { whatsappRouter } from './routes/whatsapp.js';
import { aiConfigRouter } from './routes/aiConfig.js';
import { statusesRouter } from './routes/statuses.js';
import { groupsRouter } from './routes/groups.js';
import { logsRouter } from './routes/logs.js';
import { chatsRouter } from './routes/chats.js';
import { backupsRouter, scheduleDailyBackups } from './routes/backups.js';
import {
  enquiriesRouter,
  internalEnquiryRouter,
  tidycalWebhookRouter,
} from './routes/enquiries.js';
import { ensureEnquirySchema } from './enquiry/schema.js';

const app = express();

app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '5mb' }));

app.get('/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true, service: 'wa-automation-api' });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Database check failed',
    });
  }
});

app.use('/api/internal/enquiry', internalEnquiryRouter);
app.use('/api/webhooks/tidycal', tidycalWebhookRouter);

app.use('/api', requireAuth);
app.use('/api/auth', authRouter);
app.use('/api/whatsapp', whatsappRouter);
app.use('/api/ai-config', aiConfigRouter);
app.use('/api/statuses', statusesRouter);
app.use('/api/groups', groupsRouter);
app.use('/api/logs', logsRouter);
app.use('/api/chats', chatsRouter);
app.use('/api/backups', backupsRouter);
app.use('/api/enquiries', enquiriesRouter);

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Unhandled API error:', err);
  res.status(500).json({
    error: err instanceof Error ? err.message : 'Internal server error',
  });
});

seedAdminUser()
  .then(() => ensureEnquirySchema())
  .then(() => {
    scheduleDailyBackups();
    app.listen(config.port, () => {
      console.log(`wa-automation-api listening on port ${config.port}`);
    });
  })
  .catch((err) => {
    console.error('Failed to seed admin user:', err);
    process.exit(1);
  });
