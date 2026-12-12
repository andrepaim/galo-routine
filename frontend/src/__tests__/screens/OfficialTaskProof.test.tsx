import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { App } from '../../official/App';
import type { OfficialAction, OfficialReview, OfficialSnapshot, TaskProofAttachment } from '../../official/contract';

Object.defineProperty(HTMLElement.prototype, 'scrollTo', { value: vi.fn(), configurable: true });

const day = '2026-12-12';
const task = { id: 'book', name: 'Fazer uma leitura', emoji: '📚', starValue: 3, day };
const base: OfficialSnapshot = { state: 'today', scope: 'family-a', proofEnabled: true,
  today: { childName: 'Vitor', starBalance: 7, tasks: [task] } };
const item = { id: task.id, name: task.name, starValue: task.starValue, submissionId: 'receipt-id', hasProof: true };
const review: OfficialReview = { status: 'ready', day, items: [item] };
const note = 'Li os dois primeiros capítulos.';
const photoId = 'attached-photo-id';
const jpeg = 'data:image/jpeg;base64,/9j/2Q==';

function host(initial: OfficialSnapshot = base) {
  const dispatch = vi.fn<(action: OfficialAction) => void>();
  const { rerender } = render(<App snapshot={initial} dispatch={dispatch} />);
  const last = () => dispatch.mock.lastCall?.[0];
  return { dispatch, last, update: (snapshot: OfficialSnapshot) => rerender(<App snapshot={snapshot} dispatch={dispatch} />) };
}

const confirmTask = () => fireEvent.click(screen.getByRole('button', { name: /Fazer uma leitura/ }));
const confirmDialog = () => within(screen.getByRole('dialog', { name: 'Completar tarefa?' }));
const expandProof = () => fireEvent.click(confirmDialog().getByRole('button', { name: 'Adicionar comprovante' }));
const choosePhoto = () => fireEvent.click(confirmDialog().getByRole('button', { name: 'Escolher foto' }));
const completeTask = () => fireEvent.click(confirmDialog().getByRole('button', { name: 'Fiz sim!' }));
const openProof = () => fireEvent.click(screen.getByRole('button', { name: /Ver comprovante de Fazer uma leitura/ }));
const proofDialog = () => within(screen.getByRole('dialog', { name: 'Comprovante da tarefa' }));

it('keeps the browser completion flow and payload free of proof controls and fields', () => {
  const { last } = host({ ...base, proofEnabled: undefined });
  confirmTask();
  expect(confirmDialog().queryByRole('button', { name: /Adicionar comprovante/ })).toBeNull();
  completeTask();
  expect(last()).toEqual({ type: 'completeTask', taskId: task.id, day, requestId: expect.any(String),
    expectedName: task.name, expectedStars: task.starValue });
});

it('limits notes by code point and retries exactly the same proof with the same command ID', () => {
  const { last, update } = host();
  confirmTask();
  expandProof();
  const input = confirmDialog().getByLabelText('Nota opcional');
  const longNote = '⚽️📚'.repeat(200);
  const limitedNote = Array.from(longNote).slice(0, 500).join('');
  fireEvent.change(input, { target: { value: longNote } });
  expect(input).toHaveValue(limitedNote);
  expect(confirmDialog().getByText('500/500')).toBeVisible();
  choosePhoto();

  const pick = last();
  expect(pick).toEqual({ type: 'pickTaskProof', taskId: task.id, day, scope: base.scope, requestId: expect.any(String) });
  if (pick?.type !== 'pickTaskProof') throw new Error('Missing photo request');
  expect(confirmDialog().getByRole('button', { name: 'Fiz sim!' })).toBeDisabled();
  const proofAttachment: TaskProofAttachment = { requestId: pick.requestId, taskId: task.id, day, status: 'ready', photoId };
  update({ ...base, proofAttachment });
  expect(confirmDialog().getByText('Foto selecionada')).toBeVisible();
  expect(confirmDialog().queryByRole('button', { name: 'Escolher foto' })).toBeNull();
  completeTask();
  const first = last();
  expect(first).toEqual({ type: 'completeTask', taskId: task.id, day, requestId: expect.any(String),
    expectedName: task.name, expectedStars: task.starValue, scope: base.scope, proofNote: limitedNote, proofPhotoId: photoId });
  if (first?.type !== 'completeTask') throw new Error('Missing proof submission');

  const fail = (message: string) => update({ ...base, proofAttachment, completion: { requestId: first.requestId, ok: false, message } });
  fail('Não foi possível enviar o comprovante.');
  expect(confirmDialog().getByRole('alert')).toHaveTextContent('Não foi possível enviar o comprovante.');
  expect(input).toHaveValue(limitedNote);
  completeTask();
  expect(last()).toEqual(first);

  fail('Tente enviar novamente.');
  fireEvent.change(input, { target: { value: `  \u0000${note}  ` } });
  completeTask();
  const edited = last();
  if (edited?.type !== 'completeTask') throw new Error('Missing edited submission');
  expect(edited.proofNote).toBe(note);
  expect(edited.proofPhotoId).toBe(photoId);
  expect(edited.requestId).not.toBe(first.requestId);
  update({ ...base, completion: { requestId: edited.requestId, ok: true } });
  expect(screen.queryByRole('dialog', { name: 'Completar tarefa?' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Continuar' })).toBeVisible();
});

it('uses the current pick only and discards it on Android Back', () => {
  const { last, update } = host();
  confirmTask();
  expandProof();
  choosePhoto();
  const first = last();
  if (first?.type !== 'pickTaskProof') throw new Error('Missing photo request');
  update({ ...base, proofAttachment: { requestId: first.requestId, taskId: 'wrong-task', day, status: 'ready', photoId } });
  expect(confirmDialog().queryByText('Foto selecionada')).toBeNull();
  update({ ...base, proofAttachment: { requestId: first.requestId, taskId: task.id, day, status: 'picking' } });
  update(base);
  expect(confirmDialog().getByRole('button', { name: 'Fiz sim!' })).toBeEnabled();
  choosePhoto();
  const second = last();
  if (second?.type !== 'pickTaskProof') throw new Error('Missing second photo request');
  expect(second.requestId).not.toBe(first.requestId);

  fireEvent(window, new Event('galo-official-back', { cancelable: true }));
  expect(last()).toEqual({ ...second, type: 'clearTaskProof' });
  expect(screen.queryByRole('dialog', { name: 'Completar tarefa?' })).toBeNull();
});

it('requires an explicit choice to complete without a draft after going offline', () => {
  const { last, update } = host();
  confirmTask();
  expandProof();
  fireEvent.change(confirmDialog().getByLabelText('Nota opcional'), { target: { value: note } });
  update({ ...base, offline: true, proofEnabled: false });
  expect(confirmDialog().getByText('Sem conexão para anexar comprovantes. Você pode concluir sem comprovante.')).toBeVisible();
  expect(confirmDialog().queryByRole('button', { name: 'Escolher foto' })).toBeNull();
  expect(confirmDialog().queryByRole('button', { name: 'Fiz sim!' })).toBeNull();
  fireEvent.click(confirmDialog().getByRole('button', { name: 'Concluir sem comprovante' }));
  expect(last()).toEqual({ type: 'completeTask', taskId: task.id, day, requestId: expect.any(String),
    expectedName: task.name, expectedStars: task.starValue });
});

it('opens the requested private proof on demand and hides it on Back, lock, and connection loss', () => {
  const { last, update } = host({ ...base, review });
  expect(screen.queryByText(note)).toBeNull();
  openProof();
  const requested = last();
  expect(requested).toEqual({ type: 'loadTaskProof', taskId: item.id, submissionId: item.submissionId, day, requestId: expect.any(String) });
  if (requested?.type !== 'loadTaskProof') throw new Error('Missing proof request');
  const preview = { status: 'ready' as const, note, preview: jpeg };
  update({ ...base, review: { ...review, proof: { ...preview, requestId: 'unrelated' } } });
  expect(proofDialog().getByRole('status')).toHaveTextContent('Carregando comprovante');
  expect(screen.queryByText(note)).toBeNull();

  const opened = { ...base, review: { ...review, proof: { ...preview, requestId: requested.requestId } } };
  update(opened);
  expect(proofDialog().getByText(note)).toBeVisible();
  expect(proofDialog().getByRole('img', { name: 'Foto anexada à tarefa' })).toHaveAttribute('src', jpeg);
  expect(proofDialog().queryByRole('link')).toBeNull();
  expect(screen.getByRole('main', { hidden: true })).toHaveAttribute('inert');

  fireEvent(window, new Event('galo-official-back', { cancelable: true }));
  expect(last()).toEqual({ type: 'clearReviewProof' });
  update(opened);
  expect(screen.queryByText(note)).toBeNull();
  expect(screen.queryByRole('img', { name: 'Foto anexada à tarefa' })).toBeNull();

  openProof();
  const reOpened = last();
  if (reOpened?.type !== 'loadTaskProof') throw new Error('Missing proof request');
  const newReview = { ...review, proof: { ...preview, requestId: reOpened.requestId } };
  update({ ...base, review: newReview });
  expect(proofDialog().getByText(note)).toBeVisible();
  update({ ...base, offline: true, proofEnabled: false, review: newReview });
  expect(screen.queryByText(note)).toBeNull();
  update({ ...base, review: { ...newReview, status: 'locked' } });
  expect(screen.queryByRole('button', { name: /Ver comprovante/ })).toBeNull();
});

it.each([
  'https://example.invalid/proof.jpg', 'data:image/svg+xml;base64,PHN2Zz4=',
  `data:image/jpeg;base64,/9j/${'A'.repeat(4 * Math.ceil(200 * 1024 / 3))}`,
])('rejects an unsafe, external, or oversized preview', preview => {
  const { last, update } = host({ ...base, review });
  openProof();
  const request = last();
  if (request?.type !== 'loadTaskProof') throw new Error('Missing proof request');
  update({ ...base, review: { ...review, proof: { requestId: request.requestId, status: 'ready', preview } } });
  expect(proofDialog().getByRole('alert')).toHaveTextContent('Não foi possível exibir a foto.');
  expect(proofDialog().queryByRole('img')).toBeNull();
});
