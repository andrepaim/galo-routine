import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock SSE to prevent real EventSource connections
vi.mock('../../lib/api/sse', () => ({
  getSSE: vi.fn(() => ({
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })),
}));

// Stub global fetch before importing the module under test
const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

import {
  createTask,
  updateTask,
  deleteTask,
  closePeriod,
  completeTask,
  reviewTask,
  createReward,
  updateReward,
  deleteReward,
  redeemReward,
  reviewRedemption,
  updateFamily,
  stripUndefined,
} from '../../lib/api/db';

const FAMILY_ID = 'test-family';

/** Build a minimal successful fetch response */
function jsonResponse(data: unknown, ok = true): Promise<Response> {
  return Promise.resolve({
    ok,
    status: ok ? 200 : 500,
    json: () => Promise.resolve(data),
  } as Response);
}

beforeEach(() => {
  vi.clearAllMocks();
});

// ── stripUndefined ────────────────────────────────────────────────────────────

describe('stripUndefined', () => {
  it('removes undefined values', () => {
    const result = stripUndefined({ a: 1, b: undefined, c: 'hello' });
    expect(result).toEqual({ a: 1, c: 'hello' });
    expect(result).not.toHaveProperty('b');
  });

  it('keeps null values', () => {
    const result = stripUndefined({ a: null, b: 'value' });
    expect(result).toEqual({ a: null, b: 'value' });
  });

  it('keeps falsy values (0, empty string, false)', () => {
    const result = stripUndefined({ a: 0, b: '', c: false });
    expect(result).toEqual({ a: 0, b: '', c: false });
  });

  it('returns empty object if all undefined', () => {
    const result = stripUndefined({ a: undefined, b: undefined });
    expect(result).toEqual({});
  });

  it('returns same shape if no undefined', () => {
    const original = { a: 1, b: 'two' };
    const result = stripUndefined(original);
    expect(result).toEqual(original);
  });
});

// ── Task CRUD ─────────────────────────────────────────────────────────────────

describe('Task CRUD', () => {
  it('createTask POSTs to /api/tasks and returns id', async () => {
    mockFetch.mockReturnValue(
      jsonResponse({ id: 'new-id', name: 'Test', starValue: 2, isActive: true, recurrence: { type: 'daily' }, description: '' }),
    );
    const id = await createTask(FAMILY_ID, {
      name: 'Test',
      description: '',
      starValue: 2,
      isActive: true,
      recurrence: { type: 'daily' },
    });
    expect(id).toBe('new-id');
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/tasks'),
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('updateTask PUTs to /api/tasks/:id', async () => {
    mockFetch.mockReturnValue(jsonResponse({}));
    await updateTask(FAMILY_ID, 'task-1', { name: 'Updated' });
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/tasks/task-1'),
      expect.objectContaining({ method: 'PUT' }),
    );
  });

  it('deleteTask DELETEs /api/tasks/:id', async () => {
    mockFetch.mockReturnValue(jsonResponse({}));
    await deleteTask(FAMILY_ID, 'task-1');
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/tasks/task-1'),
      expect.objectContaining({ method: 'DELETE' }),
    );
  });
});

// ── Period CRUD ───────────────────────────────────────────────────────────────

describe('Period and task commands', () => {
  it('closes a period using the server action', async () => {
    mockFetch.mockReturnValue(jsonResponse({ status: 'completed' }));
    await closePeriod(FAMILY_ID, 'p1');
    expect(mockFetch).toHaveBeenCalledWith('/api/periods/p1/complete', expect.objectContaining({ method: 'POST' }));
  });

  it('sends the selected task, family date, and stable command ID', async () => {
    mockFetch.mockReturnValue(jsonResponse({ completion: {} }));
    await completeTask('t1', '2026-01-06', 'comp-id');
    expect(mockFetch).toHaveBeenCalledWith('/api/v1/tasks/t1/complete', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ commandId: 'comp-id', date: '2026-01-06' }),
    }));
  });

  it('uses the proof-specific operation so an older server cannot drop the evidence', async () => {
    mockFetch.mockReturnValue(jsonResponse({ completion: {} }));
    const proof = { kind: 'note', note: 'Separei os livros.' } as const;
    await completeTask('t1', '2026-01-06', 'proof-id', proof);
    expect(mockFetch).toHaveBeenCalledWith('/api/v1/completion-proof/tasks/t1', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ commandId: 'proof-id', date: '2026-01-06', proof }),
    }));
  });

  it('sends review as a command with its reason', async () => {
    mockFetch.mockReturnValue(jsonResponse({ completion: {} }));
    await reviewTask('comp-1', 'reject', 'Tente novamente');
    expect(mockFetch).toHaveBeenCalledWith('/api/v1/completions/comp-1/reject', expect.objectContaining({ method: 'POST' }));
    expect(JSON.parse(mockFetch.mock.calls[0][1].body)).toEqual({ commandId: expect.any(String), reason: 'Tente novamente' });
  });
});

// ── Reward CRUD ───────────────────────────────────────────────────────────────

describe('Reward CRUD', () => {
  it('createReward POSTs to /api/rewards and returns id', async () => {
    mockFetch.mockReturnValue(
      jsonResponse({
        id: 'reward-id',
        name: 'Game Time',
        description: '',
        starCost: 10,
        icon: '🎮',
        isActive: true,
        availability: 'unlimited',
        requiresApproval: true,
      }),
    );
    const reward = {
      name: 'Game Time',
      description: '',
      starCost: 10,
      icon: '🎮',
      isActive: true,
      availability: 'unlimited' as const,
      requiresApproval: true,
    };
    const id = await createReward(FAMILY_ID, reward);
    expect(id).toBe('reward-id');
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/rewards'),
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('updateReward PUTs to /api/rewards/:id', async () => {
    mockFetch.mockReturnValue(jsonResponse({}));
    await updateReward(FAMILY_ID, 'r1', { name: 'Updated' });
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/rewards/r1'),
      expect.objectContaining({ method: 'PUT' }),
    );
  });

  it('deleteReward DELETEs /api/rewards/:id', async () => {
    mockFetch.mockReturnValue(jsonResponse({}));
    await deleteReward(FAMILY_ID, 'r1');
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/rewards/r1'),
      expect.objectContaining({ method: 'DELETE' }),
    );
  });
});

// ── Redemption CRUD ───────────────────────────────────────────────────────────

describe('Redemption commands', () => {
  it('requests a redemption with a server-priced reward ID and a command ID', async () => {
    mockFetch.mockReturnValue(jsonResponse({ redemption: { id: 'redemption-id', starCost: 10 } }));
    const { redemption } = await redeemReward('r1');
    expect(redemption.id).toBe('redemption-id');
    expect(mockFetch).toHaveBeenCalledWith('/api/v1/rewards/r1/redeem', expect.objectContaining({ method: 'POST' }));
    expect(JSON.parse(mockFetch.mock.calls[0][1].body)).toEqual({ commandId: expect.any(String) });
  });

  it('uses the fulfill action to review a redemption', async () => {
    mockFetch.mockReturnValue(jsonResponse({}));
    await reviewRedemption('red-1', 'fulfill');
    expect(mockFetch).toHaveBeenCalledWith('/api/v1/redemptions/red-1/fulfill', expect.objectContaining({ method: 'POST' }));
  });
});

// ── Family operations ─────────────────────────────────────────────────────────

describe('Family operations', () => {
  it('updateFamily PUTs to /api/family', async () => {
    mockFetch.mockReturnValue(jsonResponse({}));
    await updateFamily(FAMILY_ID, { childName: 'New Name' });
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/family'),
      expect.objectContaining({ method: 'PUT' }),
    );
  });

});
