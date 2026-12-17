import type { FootballData } from './football';
import type { Routine } from './routine';

export interface Family {
  version: 1;
  name: string;
  football: FootballData;
  routine: Routine;
  pin: { salt: string; hash: string };
  failures: number;
  retryAfter: number;
}

export const storageKey = 'rotina-de-craque.family';
export function readFamily(): Family | null {
  const raw = localStorage.getItem(storageKey);
  if (raw === null) return null;
  const data: Family = JSON.parse(raw);
  if (data.version !== 1 || !data.pin?.hash || !data.name || !Array.isArray(data.football?.matches)
    || ![data.routine?.entries, data.routine?.submissions, data.routine?.tasks, data.routine?.rewards,
      data.routine?.requests, data.routine?.usedIds].every(Array.isArray)) throw Error('Dados incompatíveis.');
  return data;
}

// Store the ledger and the corresponding change in one write. Never replace unreadable data.
export function saveFamily(previous: Family | null, next: Family | null) {
  if (localStorage.getItem(storageKey) !== (previous ? JSON.stringify(previous) : null)) {
    throw Error('Os dados mudaram. Feche e abra o aplicativo novamente.');
  }
  try {
    if (next) localStorage.setItem(storageKey, JSON.stringify(next));
    else localStorage.removeItem(storageKey);
  } catch {
    throw Error('Não foi possível salvar. Confira o espaço livre no aparelho.');
  }
}

export async function protectPin(pin: string, salt: string = crypto.randomUUID()) {
  if (!/^\d{6}$/.test(pin)) throw Error('Escolha um PIN de 6 dígitos.');
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt: encoder.encode(salt),
  }, key, 256);
  return { salt, hash: btoa(String.fromCharCode(...new Uint8Array(bits))) };
}

export function pinAttempt(data: Family, success: boolean, now: number) {
  const failures = success ? 0 : data.failures + 1;
  return { ...data, failures, retryAfter: failures >= 5 ? now + 30000 : 0 };
}
