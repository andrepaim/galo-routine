'use strict';

process.env.DB_PATH = ':memory:';
jest.resetModules();

const request = require('supertest');
const sharp = require('sharp');
const app = require('../src/app');
const db = require('../src/db');
const { hashPin } = require('../src/services/access');
const { authCookie } = require('./helpers');

function setupFamily(id, requiresProof = true) {
  db.prepare('INSERT INTO families (id, parent_pin_hash) VALUES (?, ?)').run(id, hashPin('2468'));
  db.prepare(`
    INSERT INTO tasks (id, family_id, name, recurrence, requires_proof)
    VALUES (?, ?, 'Arrumar a mochila', '{"type":"daily"}', ?)
  `).run(id + '-task', id, Number(requiresProof));
  return authCookie({ familyId: id, userId: id + '-parent' });
}

function complete(cookie, familyId, commandId, proof, dedicated = true) {
  const task = `${familyId}-task`;
  const path = dedicated ? `/completion-proof/tasks/${task}` : `/tasks/${task}/complete`;
  return request(app).post('/api/v1' + path).set('Cookie', cookie).send({ commandId, proof });
}

async function pair(parentCookie, role) {
  const invitation = await request(app).post('/api/v1/devices/pairing')
    .set('Cookie', parentCookie).send({ role }).expect(201);
  const paired = await request(app).post('/api/v1/devices/pair')
    .send({ code: invitation.body.code }).expect(200);
  return paired.body.token;
}

test('requires a note or photo, including on the old web POST, and keeps the note with the review', async () => {
  const familyId = 'proof-note';
  const parent = setupFamily(familyId);
  const childView = authCookie({ familyId, userId: 'note-child-view', unlocked: false });
  const today = await request(app).get('/api/v1/today').set('Cookie', childView).expect(200);
  expect(today.body.capabilities).toMatchObject({ completionProof: true });
  expect(today.body.tasks[0]).toMatchObject({ requiresProof: true, status: 'available' });
  const missing = await complete(childView, familyId, 'missing', undefined, false).expect(400);
  expect(missing.body.code).toBe('PROOF_REQUIRED');
  const missingLegacy = await request(app).post(`/api/completions/${today.body.period.id}`)
    .set('Cookie', childView).send({ taskId: familyId + '-task' }).expect(400);
  expect(missingLegacy.body.code).toBe('PROOF_REQUIRED');
  for (const note of ['', '  ', 'a'.repeat(501)]) {
    const invalid = await complete(childView, familyId, 'invalid', { kind: 'note', note }).expect(400);
    expect(invalid.body.code).toBe('INVALID_PROOF_NOTE');
  }
  expect(db.prepare('SELECT COUNT(*) AS count FROM completions WHERE family_id = ?').get(familyId).count).toBe(0);

  const proof = { kind: 'note', note: '  Separei os livros para amanhã.  ' };
  const created = await complete(childView, familyId, 'note-1', proof).expect(200);
  const duplicate = await complete(childView, familyId, 'note-1', proof).expect(200);
  expect(duplicate.body).toEqual(created.body);
  expect(created.body.completion).not.toHaveProperty('proofNote');
  const conflict = await complete(childView, familyId, 'note-1', { kind: 'note', note: 'Par de livros' }).expect(409);
  expect(conflict.body.code).toBe('COMMAND_ID_CONFLICT');

  const queue = await request(app).get('/api/v1/parent/queue').set('Cookie', parent).expect(200);
  expect(queue.body.completions).toHaveLength(1);
  expect(queue.body.completions[0].proofNote).toBe('Separei os livros para amanhã.');
  const childToday = await request(app).get('/api/v1/today').set('Cookie', childView).expect(200);
  expect(childToday.body.tasks[0].completion).not.toHaveProperty('proofNote');
  const audit = db.prepare('SELECT operation, response FROM family_commands WHERE family_id = ? AND command_id = ?')
    .get(familyId, 'note-1');
  expect(JSON.stringify(audit)).not.toContain('Separei');

  const undo = await request(app).post(`/api/v1/tasks/${familyId}-task/undo`).set('Cookie', childView)
    .send({ commandId: 'undo-note', date: today.body.date, completionId: created.body.completion.id }).expect(200);
  expect(undo.body.completion).toBeNull();
  expect(db.prepare('SELECT 1 FROM completion_proofs WHERE completion_id = ?').get(created.body.completion.id)).toBeUndefined();
});

test('validates pixels and keeps the JPEG private to a PIN-unlocked parent in the same family', async () => {
  const familyId = 'proof-photo';
  const parent = setupFamily(familyId);
  const otherParent = setupFamily('proof-other');
  const child = await pair(parent, 'child');
  const parentDevice = await pair(parent, 'parent');
  const bearer = token => ({ Authorization: 'Bearer ' + token });
  const send = (id, jpeg) => request(app).post(`/api/v1/completion-proof/tasks/${familyId}-task`)
    .set(bearer(child)).send({ commandId: id, proof: { kind: 'photo', jpeg } });

  const invalid = await send('bad', Buffer.from([0xff, 0xd8, 0xff, 0xd9]).toString('base64')).expect(400);
  expect(invalid.body.code).toBe('INVALID_PROOF_PHOTO');
  const oversized = await send('big', 'a'.repeat(1024 * 1024 + 4)).expect(413);
  expect(oversized.body.code).toBe('PROOF_PHOTO_TOO_LARGE');
  const source = await sharp({ create: { width: 80, height: 40, channels: 3, background: '#e0a853' } })
    .withMetadata({ orientation: 6 }).jpeg().toBuffer();
  const saved = await send('photo', source.toString('base64')).expect(200);
  const id = saved.body.completion.id;
  const image = '/api/v1/completions/' + id + '/proof';
  await request(app).get(image).expect(401);
  await request(app).get(image).set(bearer(child)).expect(403);
  await request(app).get(image).set(bearer(parentDevice)).expect(403);
  await request(app).get(image).set('Cookie', otherParent).expect(404);
  const unlocked = await request(app).post('/api/v1/parent/unlock').set(bearer(parentDevice)).send({ pin: '2468' }).expect(200);
  const authorized = await request(app).get(image).set(bearer(parentDevice))
    .set('X-Parent-Token', unlocked.body.token).expect('Content-Type', /image\/jpeg/).expect('Cache-Control', 'no-store').expect(200);
  const metadata = await sharp(authorized.body).metadata();
  expect(metadata).toMatchObject({ format: 'jpeg', width: 40, height: 80 });
  expect(metadata.exif).toBeUndefined();
  await request(app).get(image).set('Cookie', parent).expect(200);
  const queue = await request(app).get('/api/v1/parent/queue').set('Cookie', parent).expect(200);
  expect(queue.body.completions[0]).toMatchObject({ id, hasProofPhoto: true });
  expect(queue.body.completions[0]).not.toHaveProperty('photo');
  const today = await request(app).get('/api/v1/today').set(bearer(child)).expect(200);
  expect(today.body.tasks[0].completion).not.toHaveProperty('hasProofPhoto');
});

test('preserves ordinary completion commands and refuses empty proof on the proof-specific route', async () => {
  const familyId = 'proof-optional';
  const childView = setupFamily(familyId, false);
  await complete(childView, familyId, 'empty', undefined).expect(400);
  const old = await complete(childView, familyId, 'old-ordinary', undefined, false).expect(200);
  expect(old.body.completion.status).toBe('pending');
  expect(db.prepare('SELECT 1 FROM completion_proofs WHERE completion_id = ?').get(old.body.completion.id)).toBeUndefined();
});
