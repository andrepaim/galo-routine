'use strict';

const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const { ApiError } = require('./services/errors');
const { authMiddleware, requireFamily } = require('./middleware/auth');

const app = express();

// Trust Apache reverse proxy (needed for req.secure and X-Forwarded-Proto)
app.set('trust proxy', 1);

// ── Middleware ────────────────────────────────────────────────────
app.use(cors({
  origin: process.env.PUBLIC_URL || 'https://rotinadoatleticano.duckdns.org',
  credentials: true,
}));
app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());
app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
app.use(authMiddleware);

// ── Routes ────────────────────────────────────────────────────────
const { sseHandler } = require('./sse');

// Auth (public routes inside handle their own auth check)
app.use('/api/auth', require('./routes/auth'));

app.get('/api/health', (req, res) => res.json({ ok: true, ts: new Date().toISOString() }));
app.use('/api/v1', require('./routes/v1'));

// SSE event stream
app.get('/api/events', requireFamily, sseHandler);

// Family
app.use('/api/family', require('./routes/family'));
app.use('/api', requireFamily);

// Tasks
app.use('/api/tasks', require('./routes/tasks'));

// Periods
app.use('/api/periods', require('./routes/periods'));

// Completions (nested under period)
const completionsRouter = require('./routes/completions');
app.use('/api/completions/:periodId', completionsRouter);

// Rewards
app.use('/api/rewards', require('./routes/rewards'));

// Redemptions
app.use('/api/redemptions', require('./routes/redemptions'));

// Galo
app.use('/api/galo', require('./routes/galo'));

// Canguru
app.use('/api/canguru', require('./routes/canguru'));

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof ApiError) {
    return res.status(err.status).json({ error: err.message, code: err.code });
  }
  if (err.code === 'SQLITE_CONSTRAINT_PRIMARYKEY') {
    return res.status(409).json({ error: 'This ID is already in use.', code: 'ID_CONFLICT' });
  }
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON.', code: 'INVALID_JSON' });
  console.error('[api]', err);
  res.status(500).json({ error: 'Internal server error.', code: 'INTERNAL_ERROR' });
});

module.exports = app;
