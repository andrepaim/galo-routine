import { afterEach, expect, it, vi } from 'vitest';
import { createFootball } from '../craque/football';
import { starterRoutine } from '../craque/routine';
import { pinAttempt, readFamily, saveFamily, storageKey, type Family } from '../craque/storage';

function profile(): Family {
  return {
    version: 1, name: 'Duda', football: createFootball('neutral'), routine: starterRoutine(),
    pin: { salt: 'salt', hash: 'test' }, failures: 0, retryAfter: 0,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

it('refuses stale changes or erasure and removes only this app’s data', () => {
  localStorage.setItem('another-app', 'other');
  const first = profile();
  const edited = { ...first, name: 'Luca' };
  saveFamily(null, first);
  saveFamily(first, edited);
  expect(() => saveFamily(first, first)).toThrow(/mudaram/);
  expect(() => saveFamily(first, null)).toThrow(/mudaram/);
  expect(readFamily()).toEqual(edited);
  saveFamily(edited, null);
  expect(readFamily()).toBeNull();
  expect(localStorage.getItem('another-app')).toBe('other');
});

it('keeps the last successful write on a full disk and rejects incompatible data', () => {
  const first = profile();
  saveFamily(null, first);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => { throw new Error('QuotaExceededError'); });
  expect(() => saveFamily(first, { ...first, name: 'Sol' })).toThrow(/espaço/);
  expect(readFamily()).toEqual(first);
  localStorage.setItem(storageKey, JSON.stringify({ ...first, version: 2 }));
  expect(readFamily).toThrow(/incompatíveis/);
  expect(() => saveFamily(null, first)).toThrow(/mudaram/);
});

it('persists cooldowns across reload, then clears the count on correct entry', () => {
  let data = profile();
  for (let i = 0; i < 4; i++) data = pinAttempt(data, false, i);
  expect(data.retryAfter).toBe(0);
  saveFamily(null, pinAttempt(data, false, 100));
  const stored = readFamily()!;
  expect(stored.retryAfter).toBe(30100);
  expect(pinAttempt(stored, true, 30200)).toMatchObject({ failures: 0, retryAfter: 0 });
});
