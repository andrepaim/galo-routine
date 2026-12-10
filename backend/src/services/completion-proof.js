'use strict';

const { createHash } = require('crypto');
const sharp = require('sharp');
const { fail } = require('./errors');

const PHOTO_BYTES = 768 * 1024;
const PHOTO_EDGE = 1280;
const NOTE_LENGTH = 500;

function fingerprint(value) {
  return createHash('sha256').update(value).digest('hex');
}

async function completionProof(value) {
  if (value == null) return null;
  if (typeof value !== 'object' || Array.isArray(value)) {
    fail(400, 'INVALID_PROOF', 'Choose a photo or a note.');
  }

  if (value.kind === 'note' && value.jpeg == null) {
    if (typeof value.note !== 'string' || !value.note.trim() || value.note.length > NOTE_LENGTH) {
      fail(400, 'INVALID_PROOF_NOTE', 'Use a note from 1 to 500 characters.');
    }
    const note = value.note.trim();
    return { kind: 'note', note, hash: fingerprint(note) };
  }

  if (value.kind !== 'photo' || value.note != null || typeof value.jpeg !== 'string') {
    fail(400, 'INVALID_PROOF', 'Choose a photo or a note.');
  }

  if (value.jpeg.length > Math.ceil(PHOTO_BYTES / 3) * 4) {
    fail(413, 'PROOF_PHOTO_TOO_LARGE', 'Choose a smaller photo.');
  }
  const source = Buffer.from(value.jpeg, 'base64');
  if (source.length < 4 || source.toString('base64') !== value.jpeg ||
      source[0] !== 0xff || source[1] !== 0xd8 || source[2] !== 0xff) {
    fail(400, 'INVALID_PROOF_PHOTO', 'Choose a valid JPEG photo.');
  }
  if (source.length > PHOTO_BYTES) fail(413, 'PROOF_PHOTO_TOO_LARGE', 'Choose a smaller photo.');

  let photo;
  try {
    // Decode the actual JPEG and write pixels back without source metadata.
    photo = await sharp(source, { limitInputPixels: 2048 ** 2 })
      .autoOrient()
      .resize(PHOTO_EDGE, PHOTO_EDGE, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 79 })
      .toBuffer();
  } catch {
    fail(400, 'INVALID_PROOF_PHOTO', 'Choose a valid JPEG photo.');
  }
  if (photo.length > PHOTO_BYTES) fail(413, 'PROOF_PHOTO_TOO_LARGE', 'Choose a smaller photo.');
  return { kind: 'photo', photo, hash: fingerprint(source) };
}

module.exports = { completionProof };
