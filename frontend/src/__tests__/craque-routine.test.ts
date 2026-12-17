import { describe, expect, it } from 'vitest';
import { applyAction, routineView, starterRoutine, type Routine } from '../craque/routine';
import type { OfficialAction } from '../official/contract';

// Sunday in São Paulo, Monday in UTC.
const now = new Date('2026-12-21T02:59:59.000Z');
const midnight = new Date('2026-12-21T03:00:00.000Z');
const day = '2026-12-20';
const tomorrow = '2026-12-21';
const submit = { type: 'completeTask', requestId: 's1', taskId: 'teeth', day } as const;
const approve = { type: 'reviewTask', requestId: 'a1', taskId: 'teeth', day, submissionId: 's1', approve: true } as const;
const withdraw = { type: 'withdrawTask', requestId: 'w1', taskId: 'teeth', day, submissionId: 's1' } as const;
const request = { type: 'requestReward', requestId: 'r1', rewardId: 'play' } as const;
const buy = { type: 'reviewReward', requestId: 'b1', rewardId: 'play', rewardRequestId: 'r1', decision: 'approve' } as const;
const refund = { ...buy, requestId: 'refund', decision: 'refund' } as const;
const deliver = { ...buy, requestId: 'delivery', decision: 'deliver' } as const;
const editTask = {
  type: 'saveRoutineTask', requestId: 'edit', taskId: 'teeth', revision: 1, name: '  Jogar bola  ',
  emoji: '⚽', weekdays: [7], startTime: '08:00', starValue: 5,
} satisfies OfficialAction;
const archiveTask = { type: 'archiveRoutineTask', requestId: 'archive', taskId: 'teeth', revision: 1 } as const;
const editPrize = {
  type: 'saveReward', requestId: 'edit-prize', rewardId: 'play', revision: 1, name: 'Passeio',
  emoji: '🏞️', description: '', starCost: 2, stock: 1,
} satisfies OfficialAction;
const archivePrize = { type: 'archiveReward', requestId: 'archive-prize', rewardId: 'play', revision: 1 } as const;

function child(action: OfficialAction, r = starterRoutine(), date = now) {
  return applyAction(r, action, false, date);
}

function parent(action: OfficialAction, r = starterRoutine(), date = now) {
  return applyAction(r, action, true, date);
}

function earned() {
  return parent(approve, child(submit));
}

function view(r: Routine, date = day) {
  return routineView(r, date);
}

describe('Rotina de Craque task approval', () => {
  it('starts each family with its own editable daily routine and no credit', () => {
    const r = starterRoutine();
    expect(view(r).tasks.map(item => item.name)).toEqual(['Escovar os dentes', 'Arrumar a cama', 'Organizar a mochila']);
    expect(view(r, tomorrow).tasks).toHaveLength(3);
    expect(view(r).balance).toBe(0);
    expect(view(r).rewards).toHaveLength(2);
    const original = JSON.stringify(r);
    const sent = child(submit, r);
    expect(JSON.stringify(r)).toBe(original);
    expect(view(sent).tasks[0]).toMatchObject({ status: 'submitted', withdrawal: { day, submissionId: 's1' } });
    expect(view(sent)).toMatchObject({ balance: 0, pending: [{ day, id: 'teeth', submissionId: 's1' }], entries: [], days: [] });
    const saved = parent(approve, JSON.parse(JSON.stringify(sent)));
    expect(view(sent).balance).toBe(0);
    expect(view(saved).balance).toBe(view(saved).rewards[0].starCost);
    expect(view(saved).tasks[0].status).toBe('done');
    expect(view(saved).pending).toHaveLength(0);
    expect(view(saved).days).toEqual([{ day, count: 1, stars: 2 }]);
  });

  it.each([approve, editTask, archiveTask, editPrize, archivePrize, buy, refund, deliver])(
    'requires a parent for $type', action => {
      expect(() => child(action)).toThrow('área dos pais');
    },
  );

  it('prevents stale or duplicate approvals, including a replay after withdrawal or rejection', () => {
    const sent = child(submit);
    expect(() => child({ ...submit, requestId: 'other' }, sent)).toThrow();
    expect(() => parent({ ...approve, day: tomorrow }, sent)).toThrow();
    expect(() => parent({ ...approve, taskId: 'bag' }, sent)).toThrow();
    expect(() => child({ ...withdraw, submissionId: 'older' }, sent)).toThrow();
    const withdrawn = child(withdraw, sent);
    expect(view(withdrawn).tasks[0].status).toBe('pending');
    expect(() => child(submit, withdrawn)).toThrow();
    const again = child({ ...submit, requestId: 's2' }, withdrawn);
    expect(() => parent(approve, again)).toThrow();
    const rejected = parent({ ...approve, submissionId: 's2', approve: false }, again);
    expect(view(rejected).tasks[0].status).toBe('rejected');
    expect(view(rejected).balance).toBe(0);
    const revised = child({ ...submit, requestId: 's3' }, rejected);
    const done = parent({ ...approve, requestId: 'a3', submissionId: 's3' }, revised);
    expect(() => parent({ ...approve, requestId: 'a4', submissionId: 's3' }, done)).toThrow();
    expect(() => child({ ...submit, requestId: 's4' }, done)).toThrow();
    expect(view(done).balance).toBe(2);
  });

  it('rolls over in São Paulo but accepts late parent approval for the original task day', () => {
    const sent = child(submit);
    expect(() => child(withdraw, sent, midnight)).toThrow();
    expect(() => child({ ...submit, requestId: 'late' }, sent, midnight)).toThrow();
    expect(() => child({ ...submit, day: tomorrow })).toThrow();
    const next = child({ ...submit, requestId: 'next', day: tomorrow }, sent, midnight);
    expect(view(next, tomorrow).pending.map(item => item.day)).toEqual([tomorrow, day]);
    const first = parent({ ...approve, day: tomorrow, submissionId: 'next', requestId: 'new' }, next, midnight);
    const both = parent(approve, first, midnight);
    const third = child({ ...submit, day: tomorrow, requestId: 'bed1', taskId: 'bed' }, both, midnight);
    const done = parent({ ...approve, taskId: 'bed', day: tomorrow, submissionId: 'bed1', requestId: 'bed2' }, third, midnight);
    expect(view(done, tomorrow)).toMatchObject({
      balance: 6, pending: [], days: [{ day: tomorrow, count: 2, stars: 4 }, { day, count: 1, stars: 2 }],
    });
    expect(view(done).entries.map(e => e.day)).toEqual([tomorrow, day, tomorrow]);
    expect(view(done).entries[1].createdAt).toBe(midnight.getTime());
  });
});

describe('Routine and catalog editing', () => {
  it('adds, edits, schedules and archives tasks with optimistic revisions', () => {
    const created = parent({ ...editTask, taskId: null, revision: 0, requestId: 'create' });
    const added = view(created).tasks[0];
    expect(added).toMatchObject({ name: 'Jogar bola', revision: 1, starValue: 5, startTime: '08:00' });
    expect(view(created, tomorrow).tasks).toHaveLength(3);
    const edited = parent({ ...editTask, taskId: added.id, starValue: 0 }, created);
    expect(() => parent({ ...archiveTask, taskId: added.id }, edited)).toThrow();
    const archived = parent({ ...archiveTask, taskId: added.id, revision: 2 }, edited);
    expect(view(archived).tasks).toHaveLength(3);
    expect(view(archived).manager.items.at(-1)).toMatchObject({ archived: true, revision: 3 });
    expect(() => child({ ...submit, taskId: added.id }, archived)).toThrow();
    expect(() => child({ ...submit, taskId: added.id, day: tomorrow }, created, midnight)).toThrow();
  });

  it('protects open submissions, confirmation terms and past earnings from edits', () => {
    const sent = child(submit);
    expect(() => parent(editTask, sent)).toThrow();
    expect(() => parent(archiveTask, sent)).toThrow();
    const edited = parent(editTask);
    expect(() => child({ ...submit, expectedRevision: 1 }, edited)).toThrow();
    expect(() => child({ ...submit, expectedName: 'Anterior' }, edited)).toThrow();
    expect(() => child({ ...submit, expectedStars: 1000 }, edited)).toThrow();
    const after = parent(editTask, earned());
    expect(view(after).tasks[0]).toMatchObject({ name: 'Escovar os dentes', starValue: 2, status: 'done' });
    expect(view(after).balance).toBe(2);
    expect(() => child({ ...submit, requestId: 'extra' }, after)).toThrow();
  });

  it('handles one-off match days, expiring prizes and a pending order after expiry', () => {
    const scheduled = parent({ ...editTask, matchDay: tomorrow });
    expect(view(scheduled).tasks).toHaveLength(2);
    expect(view(scheduled, tomorrow).tasks).toHaveLength(3);
    expect(view(scheduled, '2026-12-27').tasks).toHaveLength(2);
    expect(() => child(submit, scheduled)).toThrow();
    const r = parent({ ...editPrize, matchDay: day }, earned());
    expect(view(r, tomorrow).rewards).toHaveLength(1);
    expect(() => child(request, r, midnight)).toThrow();
    const ordered = child(request, r);
    expect(view(ordered, tomorrow).rewards[0].requestStatus).toBe('pending');
    const approved = parent(buy, ordered, midnight);
    expect(view(approved, tomorrow).rewards[0].requestStatus).toBe('approved');
    expect(view(parent(deliver, approved, midnight), tomorrow).rewards).toHaveLength(1);
  });

  it('validates names, schedule, points and inventory before writing', () => {
    for (const invalid of [{ name: ' ' }, { emoji: '' }, { name: 'a'.repeat(121) }, { starValue: -1 },
      { starValue: 1001 }, { starValue: 1.5 }, { startTime: '24:00' }, { weekdays: [] }, { weekdays: [0] },
      { weekdays: [3, 3] }, { matchDay: '2026-02-30' }]) {
      expect(() => parent({ ...editTask, ...invalid })).toThrow();
    }
    for (const invalid of [{ description: 'x'.repeat(281) }, { stock: 1.2 }, { stock: -1 },
      { starCost: 0 }, { starCost: NaN }, { starCost: 1000001 }, { stock: Infinity }]) {
      expect(() => parent({ ...editPrize, ...invalid })).toThrow();
    }
  });
});

describe('Prizes, inventory and ledger', () => {
  it('requires the balance at order time and again at approval', () => {
    expect(() => child(request)).toThrow();
    const r = parent({ ...editPrize, revision: 0, rewardId: null }, earned());
    const id = view(r).rewards[2].id;
    const ordered = child({ ...request, requestId: 'r2', rewardId: id }, child(request, r));
    expect(view(ordered).balance).toBe(2);
    const paid = parent(buy, ordered);
    expect(() => parent({ ...buy, rewardId: id, rewardRequestId: 'r2', requestId: 'b2' }, paid)).toThrow('estrelas');
    const declined = parent({ ...buy, rewardId: id, rewardRequestId: 'r2', requestId: 'no', decision: 'decline' }, paid);
    expect(view(declined).rewards[2].requestStatus).toBe('declined');
    expect(view(declined).balance).toBe(0);
    expect(view(declined).entries).toHaveLength(2);
  });

  it('reserves one active order per prize, debits and refunds stock and stars exactly once', () => {
    const stocked = parent(editPrize, earned());
    const ordered = child(request, stocked);
    expect(() => child({ ...request, requestId: 'r2' }, ordered)).toThrow();
    expect(() => parent({ ...archivePrize, revision: 2 }, ordered)).toThrow();
    expect(() => parent({ ...editPrize, revision: 2, requestId: 'reprice' }, ordered)).toThrow();
    expect(() => parent(deliver, ordered)).toThrow();
    const approved = parent(buy, ordered);
    expect(view(approved).rewards[0]).toMatchObject({ requestStatus: 'approved', stock: 0 });
    expect(view(approved).balance).toBe(0);
    expect(() => parent({ ...buy, requestId: 'dup' }, approved)).toThrow();
    const returned = parent(refund, approved);
    expect(view(returned).balance).toBe(2);
    expect(view(returned).entries.map(e => e.type)).toEqual(['refund', 'reward', 'task']);
    expect(view(returned).rewards[0]).toMatchObject({ requestStatus: 'refunded', stock: 1 });
    expect(() => parent({ ...refund, requestId: 'dup' }, returned)).toThrow();
    expect(() => parent(deliver, returned)).toThrow();
    expect(() => child(request, returned)).toThrow();
    const reordered = child({ ...request, requestId: 'r2' }, returned);
    expect(view(reordered).rewardManager.requests.map(order => order.status)).toEqual(['pending', 'refunded']);
    expect(view(reordered).rewards[0].requestStatus).toBe('pending');
    expect(() => parent({ ...buy, requestId: 'b2' }, reordered)).toThrow();
  });

  it('delivers without another debit and blocks refunds after delivery', () => {
    const done = parent(deliver, parent(buy, child(request, earned())));
    expect(view(done).rewards[0]).toMatchObject({ requestStatus: 'delivered', requested: false });
    expect(view(done).rewards[0].stock).toBeUndefined();
    expect(view(done).balance).toBe(0);
    expect(view(done).entries).toHaveLength(2);
    expect(() => parent(refund, done)).toThrow();
  });

  it('rejects sold out, archived and stale catalog actions', () => {
    const sold = parent({ ...editPrize, stock: 0 }, earned());
    expect(() => child(request, sold)).toThrow('esgotado');
    expect(() => parent(archivePrize, sold)).toThrow();
    const unlimited = parent({ ...editPrize, requestId: 'restock', revision: 2, stock: null }, sold);
    expect(view(unlimited).rewards[0].stock).toBeUndefined();
    const archived = parent({ ...archivePrize, revision: 3 }, unlimited);
    expect(view(archived).rewards).toHaveLength(1);
    expect(view(archived).rewardManager.items[0].archived).toBe(true);
    expect(() => child(request, archived)).toThrow();
  });
});
