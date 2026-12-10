'use strict';

const { createHash, randomBytes } = require('crypto');
const jwt = require('jsonwebtoken');
const db = require('../db');
const { ApiError, fail } = require('../services/errors');

const SECRET = process.env.SESSION_SECRET;
if (!SECRET && process.env.NODE_ENV !== 'test') {
  throw new Error('Configure SESSION_SECRET before starting Galo Routine.');
}
const COOKIE = 'galo_session';
const PARENT_COOKIE = 'galo_parent';
const MAX_AGE = 30 * 24 * 3600;
const PUBLIC_READS = new Set(['/api/auth/google', '/api/auth/google/callback', '/api/auth/me', '/api/health']);
const PUBLIC_POSTS = new Set(['/api/auth/logout', '/api/v1/devices/pair']);

function createToken(payload) {
  return jwt.sign({ ...payload, sessionId: randomBytes(16).toString('hex') }, SECRET || 'jest-only', {
    expiresIn: MAX_AGE,
  });
}

function verifyToken(token) {
  try {
    return jwt.verify(token, SECRET || 'jest-only', { algorithms: ['HS256'] });
  } catch {
    return null;
  }
}

function digest(token) {
  return createHash('sha256').update(token).digest('hex');
}

function webUser(req) {
  const token = req.cookies?.[COOKIE];
  const claims = token ? verifyToken(token) : null;
  if (!claims?.userId) return null;

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(claims.userId);
  if (!user) return null;
  return {
    userId: user.id, email: user.email, name: user.name, picture: user.picture, familyId: user.family_id,
    sessionHash: digest(token), role: 'web', oauthAt: claims.oauthAt,
  };
}

function authMiddleware(req, res, next) {
  const path = req.path.replace(/\/$/, '');
  if ((req.method === 'GET' || req.method === 'HEAD') && PUBLIC_READS.has(path)) return next();
  if (req.method === 'POST' && PUBLIC_POSTS.has(path)) return next();

  const authorization = req.get('authorization');
  if (req.path.startsWith('/api/v1/') && authorization) {
    const bearer = authorization.match(/^Bearer ([A-Za-z0-9_-]+)$/i)?.[1];
    if (bearer) {
      const sessionHash = digest(bearer);
      const device = db.prepare('SELECT * FROM device_sessions WHERE token_hash = ? AND expires_at > ?')
        .get(sessionHash, Date.now());
      if (device) {
        req.user = { familyId: device.family_id, role: device.role, sessionHash };
        return next();
      }
    }
  } else if (!authorization) {
    req.user = webUser(req);
    if (req.user) return next();
  }

  return res.status(401).json({ error: 'Unauthorized', code: 'UNAUTHORIZED' });
}

function requireFamily(req, res, next) {
  if (!req.user) return next(new ApiError(401, 'UNAUTHORIZED', 'Unauthorized'));
  if (!req.user.familyId || !db.prepare('SELECT 1 FROM families WHERE id = ?').get(req.user.familyId)) {
    return next(new ApiError(403, 'NO_FAMILY', 'Configure a household first.'));
  }
  next();
}

function parentGrantExpiresAt(req) {
  if (!req.user?.familyId || req.user.role === 'child') return null;
  const token = req.user.role === 'web' ? req.cookies?.[PARENT_COOKIE] : req.get('X-Parent-Token');
  if (!token || token.length > 128) return null;
  const grant = db.prepare(`
    SELECT expires_at FROM parent_grants
    WHERE token_hash = ? AND family_id = ? AND session_hash = ? AND expires_at > ?
  `).get(digest(token), req.user.familyId, req.user.sessionHash, Date.now());
  return grant ? new Date(grant.expires_at).toISOString() : null;
}

function requireParent(req, res, next) {
  if (!parentGrantExpiresAt(req)) return res.status(403).json({
    error: 'Parent PIN required.', code: req.user.role === 'child' ? 'PARENT_ONLY' : 'PARENT_LOCKED',
  });
  next();
}

function requireParentForWrites(req, res, next) {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  return requireParent(req, res, next);
}

function requireWeb(req) {
  if (req.user.role !== 'web') fail(403, 'WEB_ONLY', 'Use the authenticated web setup.');
}

function cookieOptions(req) {
  return { httpOnly: true, secure: req.secure, sameSite: 'strict', path: '/' };
}

module.exports = {
  authMiddleware, createToken, verifyToken, COOKIE, PARENT_COOKIE, MAX_AGE, digest, webUser,
  parentGrantExpiresAt, requireParent, requireParentForWrites, requireFamily, requireWeb, cookieOptions,
};
