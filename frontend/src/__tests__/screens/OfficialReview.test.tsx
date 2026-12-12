import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { App } from '../../official/App';
import type { OfficialAction, OfficialReview, OfficialSnapshot } from '../../official/contract';

// The child's scroll container resets on navigation in a WebView.
Object.defineProperty(HTMLElement.prototype, 'scrollTo', { value: vi.fn(), configurable: true });

const item = { id: 'reading', submissionId: 'receipt', name: 'Leitura de ontem', starValue: 2 };
const snapshot: OfficialSnapshot = {
  state: 'today', scope: 'synthetic', today: { childName: 'Vitor', starBalance: 0, tasks: [] },
};
function host(review?: OfficialReview) {
  const dispatch = vi.fn<(action: OfficialAction) => void>();
  const renderSnapshot = (next?: OfficialReview) => <App snapshot={{ ...snapshot, review: next }} dispatch={dispatch} />;
  const { rerender } = render(renderSnapshot(review));
  return { dispatch, update: (next?: OfficialReview) => rerender(renderSnapshot(next)) };
}

it('requires an entitlement and a successful native unlock before showing review data', () => {
  const { dispatch, update } = host();
  expect(screen.queryByText('Área dos pais')).toBeNull();
  expect(screen.getAllByRole('link').map(link => link.textContent)).toEqual(['Hoje', 'Prêmios', 'Notícias']);
  update({ status: 'locked' });
  fireEvent.click(screen.getByRole('button', { name: 'Conta e opções' }));
  fireEvent.click(screen.getByText('Área dos pais'));
  expect(dispatch).toHaveBeenLastCalledWith({ type: 'openTaskReview' });
  update({ status: 'unlocking' });
  expect(screen.queryByText(/Painel dos Pais/)).toBeNull();
  update({ status: 'ready', day: '2025-01-02', items: [item] });
  expect(screen.getByText(item.name)).toBeVisible();
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^Painel dos Pais$/);
  update();
  expect(screen.queryByText(item.name)).toBeNull();
  expect(screen.queryByText('Área dos pais')).toBeNull();
});

it('hides the old queue while switching days and correlates decision feedback with the pending receipt', () => {
  const { dispatch, update } = host({ status: 'ready', day: '2025-01-02', items: [item] });
  fireEvent.change(screen.getByLabelText('Dia da revisão'), { target: { value: '2025-01-01' } });
  expect(dispatch).toHaveBeenLastCalledWith({ type: 'loadTaskReview', day: '2025-01-01' });
  expect(screen.queryByText(item.name)).toBeNull();

  const ready = { status: 'ready' as const, day: '2025-01-01', items: [item] };
  update(ready);
  const approve = screen.getByRole('button', { name: `Aprovar ${item.name}` });
  expect(approve).toHaveTextContent(/^Aprovar$/);
  expect(screen.getByRole('button', { name: `Recusar ${item.name}` })).toHaveTextContent(/^Recusar$/);
  fireEvent.click(approve);
  const command = dispatch.mock.lastCall?.[0];
  expect(command).toEqual({ type: 'reviewTask', day: ready.day, taskId: item.id,
    submissionId: item.submissionId, approve: true, requestId: expect.any(String) });
  if (command?.type !== 'reviewTask') throw new Error('Missing decision');

  update({ ...ready, result: { requestId: 'older', ok: true } });
  expect(approve).toBeDisabled();
  update({ ...ready, result: { requestId: command.requestId, ok: false } });
  expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível registrar a decisão');
  update(ready);
  expect(approve).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: `Recusar ${item.name}` }));
  expect(dispatch).toHaveBeenLastCalledWith(expect.objectContaining({ approve: false, submissionId: item.submissionId }));
});

it('sends a single decision for two taps before the next render and releases the day controls on acknowledgement', () => {
  const ready = { status: 'ready' as const, day: '2025-01-02', items: [item] };
  const { dispatch, update } = host(ready);
  const approve = screen.getByRole('button', { name: `Aprovar ${item.name}` });
  act(() => {
    approve.click();
    approve.click();
  });
  expect(dispatch).toHaveBeenCalledTimes(1);
  const command = dispatch.mock.calls[0][0];
  if (command.type !== 'reviewTask') throw new Error('Missing decision');
  update({ ...ready, items: [], result: { requestId: command.requestId, ok: true } });
  expect(screen.getByRole('button', { name: 'Ontem' })).toBeEnabled();
  expect(screen.getByRole('status')).toHaveTextContent('Tarefa aprovada.');
  expect(screen.getByText('Nenhuma tarefa aguardando aprovação neste dia.')).toBeVisible();
});

it('marks the selected day and offers both managers when the reviewer may edit', () => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const { dispatch } = host({ status: 'ready', day: today, items: [], canManageRoutine: true, canManageRewards: true });
  expect(screen.getByRole('button', { name: 'Hoje' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: 'Ontem' })).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(screen.getByRole('button', { name: 'Ontem' }));
  expect(dispatch).toHaveBeenLastCalledWith({ type: 'loadTaskReview', day: expect.any(String) });
  expect(screen.getByRole('button', { name: 'Ontem' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: 'Gerenciar tarefas' })).toHaveAttribute('id', 'manage-routine');
  expect(screen.getByRole('button', { name: 'Gerenciar prêmios' })).toHaveAttribute('id', 'manage-rewards');
});

it('clears actionable cards immediately during a refresh of the same day', () => {
  const ready = { status: 'ready' as const, day: '2025-01-02', items: [item] };
  const { dispatch, update } = host(ready);
  fireEvent.click(screen.getByRole('button', { name: 'Atualizar' }));
  expect(dispatch).toHaveBeenLastCalledWith({ type: 'loadTaskReview', day: ready.day });
  expect(screen.queryByText(item.name)).toBeNull();
  update({ status: 'loading', day: ready.day });
  expect(screen.getByRole('button', { name: 'Atualizar' })).toBeDisabled();
  update({ status: 'error', day: ready.day, message: 'Sem conexão' });
  expect(screen.getByRole('alert')).toHaveTextContent('Sem conexão');
  expect(screen.getByRole('button', { name: 'Atualizar' })).toBeEnabled();
});

it('hides the queue immediately when Android Back or the lock button is used', () => {
  const { dispatch, update } = host({ status: 'ready', day: '2025-01-02', items: [item] });
  fireEvent(window, new Event('galo-official-back', { cancelable: true }));
  expect(dispatch).toHaveBeenLastCalledWith({ type: 'closeTaskReview' });
  expect(screen.queryByText(item.name)).toBeNull();
  update({ status: 'locked' });
  update({ status: 'ready', day: '2025-01-02', items: [item] });
  fireEvent.click(screen.getByRole('button', { name: 'Voltar para o filho' }));
  expect(screen.queryByText(item.name)).toBeNull();
});

it('only offers invitations to an unlocked owner and resets the role for a new address', () => {
  const { dispatch, update } = host({ status: 'ready', canInvite: false });
  expect(screen.queryByText('Convidar para a família')).toBeNull();
  const ready = { status: 'ready' as const, canInvite: true };
  update(ready);
  fireEvent.click(screen.getByText('Convidar para a família'));
  const email = screen.getByLabelText('E-mail da Conta do Google');
  const create = screen.getByText('Criar convite');
  expect(create).toBeDisabled();
  fireEvent.change(email, { target: { value: 'Adult@example.org' } });
  fireEvent.click(screen.getByText('Responsável'));
  fireEvent.click(create);
  expect(create).toBeDisabled();
  const action = dispatch.mock.calls[0][0];
  if (action.type !== 'invite') throw Error('Expected invite');
  expect(action).toMatchObject({ email: 'adult@example.org', parent: true, cancel: false });
  update({ ...ready, inviteResult: { requestId: action.requestId, ok: true } });
  expect(screen.getByText(/Convite criado/)).toBeVisible();
  fireEvent.change(email, { target: { value: 'junior@example.org' } });
  expect(screen.getByText('Filho')).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByText('Cancelar convite'));
  expect(dispatch).toHaveBeenLastCalledWith(expect.objectContaining({
    type: 'invite', cancel: true, email: 'junior@example.org', parent: false,
  }));
  update({ status: 'locked' });
  expect(screen.queryByText('Convidar para a família')).toBeNull();
});

it('shows the inviter and the proposed role and requires an explicit decision', () => {
  const dispatch = vi.fn();
  render(<App dispatch={dispatch} snapshot={{ state: 'denied', authenticated: true,
    invitation: { id: 'offer', inviter: 'adult@example.org', parent: false } }} />);
  expect(screen.getByText(/adult@example.org.*filho/)).toBeVisible();
  expect(dispatch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Aceitar convite'));
  expect(dispatch).toHaveBeenCalledWith({ type: 'answerInvite', id: 'offer', accept: true });
});

it('lets only the unlocked owner save a profile and explicitly confirm removing a different member', () => {
  const ready: OfficialReview = { status: 'ready', day: '2026-12-12', items: [] };
  const { dispatch, update } = host(ready);
  expect(screen.queryByText('Perfil e família')).toBeNull();
  const owner: OfficialReview = { ...ready, canInvite: true, family: {
    state: 'ready', members: [
      { uid: 'owner', owner: true, parent: true, email: 'owner@example.org' },
      { uid: 'child', owner: false, parent: false, email: 'child@example.org' },
    ],
  } };
  update(owner);
  fireEvent.click(screen.getByText('Perfil e família'));
  fireEvent.change(screen.getByLabelText('Apelido (opcional)'), { target: { value: '  Vitinho  ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Galo' }));
  fireEvent.click(screen.getByRole('button', { name: 'Salvar perfil' }));
  expect(dispatch).toHaveBeenLastCalledWith({ type: 'savePlayer', name: 'Vitor', nickname: 'Vitinho', avatar: '🐓', revision: 0 });
  fireEvent.click(screen.getByRole('button', { name: 'Remover acesso' }));
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
  expect(dispatch).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Remover acesso' }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar remoção' }));
  expect(dispatch).toHaveBeenLastCalledWith({ type: 'removeMember', uid: 'child' });
  update({ status: 'locked' });
  expect(screen.queryByText('child@example.org')).toBeNull();
});
