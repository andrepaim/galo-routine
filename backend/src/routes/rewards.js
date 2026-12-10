'use strict';

const express = require('express');
const router = express.Router();
const db = require('../db');
const { broadcast } = require('../sse');
const { nanoid } = require('nanoid');
const { requireParentForWrites } = require('../middleware/auth');
const { validateReward } = require('../services/admin');
const { fail } = require('../services/errors');
const { rowToReward } = require('../services/rows');

router.use(requireParentForWrites);

// GET /api/rewards
router.get('/', (req, res) => {
  const rows = db.prepare('SELECT * FROM rewards WHERE family_id = ?').all(req.user.familyId);
  res.json(rows.map(rowToReward));
});

const starterRewards = [
  ['30min de videogame', 5, '🎮', 0],
  ['Escolher o filme', 8, '🎬', 0],
  ['Sorvete', 10, '🍦', 0],
  ['Passeio especial', 20, '🚗', 1],
];

const seedEmptyCatalogue = db.transaction((familyId) => {
  const active = db.prepare('SELECT 1 FROM rewards WHERE family_id = ? AND is_active = 1 LIMIT 1').get(familyId);
  if (active) return 0;
  const add = db.prepare(`
    INSERT INTO rewards (id, family_id, name, star_cost, icon, is_active, availability, requires_approval)
    VALUES (?, ?, ?, ?, ?, 1, 'unlimited', ?)
  `);
  for (const [name, cost, icon, approval] of starterRewards) add.run(nanoid(), familyId, name, cost, icon, approval);
  return starterRewards.length;
});

router.post('/defaults', (req, res) => {
  const created = seedEmptyCatalogue.immediate(req.user.familyId);
  if (created) broadcast('rewards', req.user.familyId);
  res.json({ created });
});

// POST /api/rewards
router.post('/', (req, res) => {
  const r = req.body;
  validateReward(r, null, true);
  const id = r.id || nanoid();
  db.prepare(`
    INSERT INTO rewards (id, family_id, name, description, star_cost, icon, is_active, availability, quantity, requires_approval)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id, req.user.familyId,
    r.name || '',
    r.description || '',
    r.starCost ?? r.star_cost ?? 1,
    r.icon || '',
    (r.isActive ?? r.is_active ?? true) ? 1 : 0,
    r.availability || 'unlimited',
    r.quantity ?? null,
    (r.requiresApproval ?? r.requires_approval ?? true) ? 1 : 0,
  );
  broadcast('rewards', req.user.familyId);
  const row = db.prepare('SELECT * FROM rewards WHERE id = ? AND family_id = ?').get(id, req.user.familyId);
  res.status(201).json(rowToReward(row));
});

// PUT /api/rewards/:id
router.put('/:id', (req, res) => {
  const r = req.body;
  const existing = db.prepare('SELECT * FROM rewards WHERE id = ? AND family_id = ?').get(req.params.id, req.user.familyId);
  if (!existing) fail(404, 'NOT_FOUND', 'Reward not found.');
  validateReward(r, existing);
  const updates = [];
  const params = [];

  if (r.name !== undefined) { updates.push('name = ?'); params.push(r.name); }
  if (r.description !== undefined) { updates.push('description = ?'); params.push(r.description); }
  if (r.starCost !== undefined) { updates.push('star_cost = ?'); params.push(r.starCost); }
  if (r.star_cost !== undefined && r.starCost === undefined) { updates.push('star_cost = ?'); params.push(r.star_cost); }
  if (r.icon !== undefined) { updates.push('icon = ?'); params.push(r.icon); }
  if (r.isActive !== undefined) { updates.push('is_active = ?'); params.push(r.isActive ? 1 : 0); }
  if (r.availability !== undefined) { updates.push('availability = ?'); params.push(r.availability); }
  if ('quantity' in r) { updates.push('quantity = ?'); params.push(r.quantity ?? null); }
  if (r.requiresApproval !== undefined) { updates.push('requires_approval = ?'); params.push(r.requiresApproval ? 1 : 0); }

  if (updates.length > 0) {
    params.push(req.params.id, req.user.familyId);
    db.prepare(`UPDATE rewards SET ${updates.join(', ')} WHERE id = ? AND family_id = ?`).run(...params);
  }
  broadcast('rewards', req.user.familyId);
  const row = db.prepare('SELECT * FROM rewards WHERE id = ? AND family_id = ?').get(req.params.id, req.user.familyId);
  if (!row) return res.status(404).json({ error: 'Not found' });
  res.json(rowToReward(row));
});

// DELETE /api/rewards/:id
router.delete('/:id', (req, res) => {
  // Soft-delete to preserve orphaned redemption references (Bug 12)
  db.prepare('UPDATE rewards SET is_active = 0 WHERE id = ? AND family_id = ?').run(req.params.id, req.user.familyId);
  broadcast('rewards', req.user.familyId);
  res.json({ ok: true });
});

module.exports = router;
