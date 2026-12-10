import type { CompletionProof } from '../types';

export const MAX_PROOF_NOTE_LENGTH = 500;
const MAX_SOURCE_BYTES = 20 * 1024 * 1024;
const MAX_SOURCE_PIXELS = 60_000_000;
const MAX_ENCODED_LENGTH = 1024 * 1024;
const MAX_EDGE = 1280;

export async function makePhotoProof(file: File): Promise<CompletionProof> {
  if (!file.size || file.size > MAX_SOURCE_BYTES) throw new Error('Escolha uma foto de até 20 MB.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const pixels = image.naturalWidth * image.naturalHeight;
    if (!pixels || pixels > MAX_SOURCE_PIXELS) throw new Error('Dimensões da imagem inválidas.');

    const scale = Math.min(1, MAX_EDGE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Canvas indisponível.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const prefix = 'data:image/jpeg;base64,';
    for (const quality of [0.84, 0.67]) {
      const encoded = canvas.toDataURL('image/jpeg', quality);
      if (encoded.startsWith(prefix) && encoded.length - prefix.length <= MAX_ENCODED_LENGTH) {
        return { kind: 'photo', jpeg: encoded.slice(prefix.length) };
      }
    }
  } catch {
    throw new Error('Não foi possível abrir a foto. Escolha outra imagem.');
  } finally {
    URL.revokeObjectURL(url);
  }
  throw new Error('A foto ficou muito grande. Escolha outra imagem.');
}
