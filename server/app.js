import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { chat } from './chat.js';
import { tool, voiceToken } from './voice.js';
import { fileStudy } from './study.js';
import { generate } from './generate.js';
import { major } from './major.js';
import { shortcut } from './shortcut.js';
import { missionRun } from './mission.js';
import { alertSend, alertTest, vapid } from './push.js';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use('/api', rateLimit({ windowMs: 60_000, limit: 60, skip: (req) => ['/alert-send', '/mission-run'].includes(req.path) && Boolean(process.env.ALERT_SECRET) && req.headers['x-alert-secret'] === process.env.ALERT_SECRET.trim() }));

// Reports only whether keys exist, never their values.
app.get('/api/health', (_req, res) => {
  res.json({ server: true, aiKey: Boolean(process.env.GEMINI_API_KEY), searchKey: Boolean(process.env.TAVILY_API_KEY), pushKey: vapid()?.publicKey ?? null });
});
app.post('/api/chat', express.json({ limit: '20kb' }), chat);
app.post('/api/voice-token', rateLimit({ windowMs: 60_000, limit: 6 }), express.json({ limit: '20kb' }), voiceToken);
app.post('/api/tool', express.json({ limit: '100kb' }), tool);
app.post('/api/file-study', rateLimit({ windowMs: 60_000, limit: 10 }), express.json({ limit: '8kb' }), fileStudy);
app.post('/api/generate', rateLimit({ windowMs: 60_000, limit: 10 }), express.json({ limit: '4mb' }), generate);
app.post('/api/major', rateLimit({ windowMs: 60_000, limit: 40 }), express.json({ limit: '4mb' }), major);
app.post('/api/mission-run', express.json({ limit: '300kb' }), missionRun);
app.post('/api/shortcut', rateLimit({ windowMs: 60_000, limit: 10 }), express.json({ limit: '4kb' }), shortcut);
app.post('/api/alert-send', express.json({ limit: '4kb' }), alertSend);
app.post('/api/alert-test', rateLimit({ windowMs: 60_000, limit: 5 }), alertTest);
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

export default app;
