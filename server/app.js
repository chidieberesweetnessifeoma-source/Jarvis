import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { chat } from './chat.js';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use('/api', rateLimit({ windowMs: 60_000, limit: 60 }));

// Reports only whether keys exist, never their values.
app.get('/api/health', (_req, res) => {
  res.json({ server: true, aiKey: Boolean(process.env.GEMINI_API_KEY) });
});
app.post('/api/chat', express.json({ limit: '20kb' }), chat);
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

export default app;
