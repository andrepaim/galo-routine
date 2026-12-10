'use strict';

const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const { google } = require('googleapis');
const db = require('../db');
const { createToken, webUser, parentGrantExpiresAt, COOKIE, PARENT_COOKIE, MAX_AGE } = require('../middleware/auth');

const { verifyPin, lockParent } = require('../services/access');

const ALLOWED_EMAILS = (process.env.ALLOWED_EMAILS || '')
  .split(',').map(e => e.trim().toLowerCase()).filter(Boolean);

const PUBLIC_URL = process.env.PUBLIC_URL || 'https://rotinadoatleticano.duckdns.org';
const REDIRECT_URI = `${PUBLIC_URL}/api/auth/google/callback`;

function getOAuthClient() {
  return new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    REDIRECT_URI,
  );
}

// GET /api/auth/google — redirect to consent screen
router.get('/google', (req, res) => {
  const state = crypto.randomBytes(32).toString('hex');
  const oauth2Client = getOAuthClient();
  const url = oauth2Client.generateAuthUrl({
    access_type: 'online',
    scope: ['openid', 'email', 'profile'],
    state,
    prompt: 'select_account',
  });
  const isSecure = req.headers['x-forwarded-proto'] === 'https' || req.secure;
  res.cookie('oauth_state', state, { maxAge: 600_000, httpOnly: true, secure: isSecure, sameSite: 'lax' });
  const next = req.query.next === 'pair' ? 'pair' : '';
  res.cookie('oauth_next', next, { maxAge: 600_000, httpOnly: true, secure: isSecure, sameSite: 'lax' });
  res.redirect(url);
});

// GET /api/auth/google/callback
router.get('/google/callback', async (req, res) => {
  const { code, state } = req.query;
  const storedState = req.cookies?.oauth_state;

  if (!storedState || storedState !== state) {
    return res.status(400).send('Invalid OAuth state');
  }

  try {
    const oauth2Client = getOAuthClient();
    const { tokens } = await oauth2Client.getToken(code);
    oauth2Client.setCredentials(tokens);

    const oauth2 = google.oauth2({ version: 'v2', auth: oauth2Client });
    const { data: userinfo } = await oauth2.userinfo.get();

    const email = userinfo.email?.toLowerCase();
    if (!userinfo.verified_email || !ALLOWED_EMAILS.includes(email)) {
      return res.status(403).send('Access denied. This app is private.');
    }

    // Find or create user
    let user = db.prepare('SELECT * FROM users WHERE google_id = ?').get(userinfo.id);
    if (!user) {
      const { nanoid } = require('nanoid');
      const userId = nanoid();
      db.prepare(`
        INSERT INTO users (id, google_id, email, name, picture, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(userId, userinfo.id, email, userinfo.name, userinfo.picture, new Date().toISOString());
      user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    } else {
      // Update name/picture in case they changed
      db.prepare('UPDATE users SET name = ?, picture = ? WHERE id = ?')
        .run(userinfo.name, userinfo.picture, user.id);
    }

    // Auto-link pre-seeded families by email
    if (!user.family_id) {
      const PRESEEDED = {
        'saraplemos@gmail.com': '_ocxDr5OTFBonrJqXJfO4',
        'andrepaim@gmail.com': 'EXmCPl8hrnOYDzrPewHoXlGa5762',
      };
      const preseededFamilyId = PRESEEDED[email];
      if (preseededFamilyId) {
        const family = db.prepare('SELECT id FROM families WHERE id = ?').get(preseededFamilyId);
        if (family) {
          db.prepare('UPDATE users SET family_id = ? WHERE id = ?').run(preseededFamilyId, user.id);
          user = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
        }
      }
    }

    const token = createToken({
      userId: user.id,
      oauthAt: Date.now(),
      email: user.email,
      name: user.name,
      picture: user.picture,
      familyId: user.family_id || null,
    });

    const isSecure = req.headers['x-forwarded-proto'] === 'https' || req.secure;
    const family = db.prepare('SELECT parent_pin_hash FROM families WHERE id = ?').get(user.family_id);
    const pairing = req.cookies?.oauth_next === 'pair';
    const destination = pairing ? '/parent/pair' : family && !family.parent_pin_hash ? '/parent-pin' : '/';
    lockParent(webUser(req));
    res
      .clearCookie(PARENT_COOKIE, { path: '/' })
      .cookie(COOKIE, token, { maxAge: MAX_AGE * 1000, httpOnly: true, secure: isSecure, sameSite: 'lax', path: '/' })
      .clearCookie('oauth_state')
      .clearCookie('oauth_next')
      .send(`<!DOCTYPE html><html><head><meta charset="utf-8">
<script>window.location.replace(${JSON.stringify(destination)});</script>
</head><body><p>Redirecting...</p></body></html>`);
  } catch (err) {
    console.error('[auth] OAuth callback error:', err);
    res.status(500).send('Authentication failed');
  }
});

// GET /api/auth/me
router.get('/me', (req, res) => {
  const user = webUser(req);
  if (!user) return res.status(401).json({ error: 'Unauthorized', code: 'UNAUTHORIZED' });
  req.user = user;
  const family = db.prepare('SELECT parent_pin_hash FROM families WHERE id = ?').get(user.familyId);
  const parentExpiresAt = parentGrantExpiresAt(req);
  return res.json({
    userId: user.userId,
    email: user.email,
    name: user.name,
    picture: user.picture,
    familyId: user.familyId,
    parentPinConfigured: Boolean(family?.parent_pin_hash),
    parentUnlocked: Boolean(parentExpiresAt),
    parentExpiresAt,
    recentSignIn: Boolean(user.oauthAt && Date.now() - user.oauthAt < 5 * 60_000),
  });
});

router.post('/logout', (req, res) => {
  lockParent(webUser(req));
  res.clearCookie(COOKIE, { path: '/' }).clearCookie(PARENT_COOKIE, { path: '/' }).json({ ok: true });
});

router.post('/verify-pin', (req, res) => {
  const { pin } = req.body;
  const familyId = req.user.familyId;
  res.json({ valid: Boolean(pin && familyId && verifyPin(familyId, pin, 'child')) });
});

module.exports = router;
