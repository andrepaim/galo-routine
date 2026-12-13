import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { App } from '../../official/App';
import type { OfficialAction, OfficialReview, OfficialSnapshot, OfficialTask } from '../../official/contract';

const scrollTo = vi.fn();
Object.defineProperty(HTMLElement.prototype, 'scrollTo', { value: scrollTo, configurable: true });

const day = '2026-12-11';
const tasks: OfficialTask[] = [
  { id: 'cafe', name: 'Tomar café', starValue: 1, status: 'done', day, emoji: '☕' },
  { id: 'cachorro', name: 'Andar com o cachorro', starValue: 2, status: 'submitted', day, emoji: '🐕' },
  { id: 'brincar', name: 'Hora de brincar', starValue: 4, status: 'pending', day, emoji: '🏃', startTime: '10:00' },
  { id: 'banho', name: 'Hora do banho', starValue: 1, day, emoji: '🚿' },
];
const base: OfficialSnapshot = {
  state: 'today', scope: 'family', today: { childName: 'Vitor', starBalance: 20, tasks },
  rewards: { status: 'ready', items: [{ id: 'filme', name: 'Filme', starCost: 5 }] },
};

function host(snapshot: OfficialSnapshot = base) {
  const dispatch = vi.fn<(action: OfficialAction) => void>();
  const { rerender } = render(<App snapshot={snapshot} dispatch={dispatch} />);
  return { dispatch, update: (next: OfficialSnapshot) => rerender(<App snapshot={next} dispatch={dispatch} />) };
}
const back = () => {
  const event = new Event('galo-official-back', { cancelable: true });
  fireEvent(window, event);
  return event.defaultPrevented;
};
const withReview = (review: OfficialReview) => ({ ...base, review });
const submissionId = '3d4cd468-0794-4d76-ad03-98f45b47dfc3';
const withOwnSubmission: OfficialSnapshot = { ...base, today: { ...base.today!, tasks: tasks.map(task =>
  task.id === 'cachorro' ? { ...task, withdrawal: { day, submissionId } } : task) } };

it('shows the header, the day hero and every task without rewards or footer links on Hoje', () => {
  host();
  expect(screen.getByRole('heading', { level: 1, name: 'Oi, Vitor!' })).toBeVisible();
  expect(screen.getByLabelText('Saldo de estrelas: 20')).toBeVisible();
  expect(screen.getByText('Faltam 2')).toBeVisible();
  expect(screen.getByRole('button', { name: /Hora de brincar.*Próxima/ })).toBeEnabled();
  expect(screen.getByRole('button', { name: /Hora do banho/ })).not.toHaveAccessibleName(/Próxima/);
  expect(screen.getByRole('button', { name: /Andar com o cachorro.*Aguardando aprovação/ })).toBeDisabled();
  expect(screen.getByRole('button', { name: /Tomar café.*Concluída/ })).toBeDisabled();
  expect(screen.queryByText(/Meus Prêmios/)).toBeNull();
  expect(screen.queryByText('Filme')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Sair' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Atualizar' })).toBeNull();
  expect(screen.queryByRole('button', { name: /Tarefas de hoje/i })).toBeNull();
});

it('uses the family labels for the headline, the hero and the Hoje link', () => {
  host({ ...base, labels: { todayHeadline: 'Bom dia!', todayTasks: 'Missões', todayTitle: 'Rotina', todayBalance: 'Estrelas' } });
  expect(screen.getByRole('heading', { level: 1, name: 'Bom dia!' })).toBeVisible();
  expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(/^Missões/);
  expect(screen.getByRole('link', { name: 'Rotina' })).toHaveAttribute('aria-current', 'page');
  expect(screen.getByLabelText('Estrelas: 20')).toBeVisible();
});

it('keeps Dia Livre on an empty day and Dia completo when everything is sent', () => {
  const { update } = host({ ...base, today: { ...base.today!, tasks: [] } });
  expect(screen.getByRole('heading', { name: 'Dia Livre!' })).toBeVisible();
  expect(screen.getByText('Nenhuma tarefa para hoje. Aproveite!')).toBeVisible();
  expect(screen.queryByText(/Faltam/)).toBeNull();
  update({ ...base, today: { ...base.today!, tasks: tasks.slice(0, 2) } });
  expect(screen.getByText('Dia completo!')).toBeVisible();
  expect(screen.getByText('Golaço, Vitor!')).toBeVisible();
});

it('confirms a task in a sheet and dispatches the completion', () => {
  const { dispatch } = host();
  fireEvent.click(screen.getByRole('button', { name: /Hora de brincar/ }));
  const dialog = screen.getByRole('dialog', { name: 'Completar tarefa?' });
  expect(dialog).toHaveTextContent('+4 estrelas');
  expect(screen.getByRole('main')).toHaveAttribute('inert');
  expect(screen.getByRole('navigation', { hidden: true })).toHaveAttribute('inert');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Não' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(dispatch).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: /Hora de brincar/ }));
  expect(back()).toBe(true);
  expect(screen.queryByRole('dialog')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: /Hora de brincar/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Fiz sim!' }));
  expect(dispatch).toHaveBeenCalledWith({ type: 'completeTask', taskId: 'brincar', day, requestId: expect.any(String),
    expectedName: 'Hora de brincar', expectedStars: 4 });
  expect(screen.getByRole('button', { name: /Hora do banho/ })).toBeDisabled();
});

it('shows a failed completion under the header in the danger colour', () => {
  const { dispatch, update } = host();
  fireEvent.click(screen.getByRole('button', { name: /Hora de brincar/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Fiz sim!' }));
  const command = dispatch.mock.lastCall?.[0];
  if (command?.type !== 'completeTask') throw new Error('Missing completion');
  update({ ...base, completion: { requestId: command.requestId, ok: false, message: 'Sem conexão.' } });
  const alert = screen.getByRole('alert');
  expect(alert).toHaveTextContent('Sem conexão.');
  expect(alert).toHaveClass('text-danger');
  expect(screen.getByRole('button', { name: /Hora de brincar/ })).toBeEnabled();
});

it('confirms withdrawal of the exact submission, then lets the child send the task again', () => {
  const { dispatch, update } = host(withOwnSubmission);
  const row = () => screen.getByRole('button', { name: /Andar com o cachorro/ });
  fireEvent.click(row());
  const dialog = within(screen.getByRole('dialog', { name: 'Retirar envio?' }));
  fireEvent.click(dialog.getByRole('button', { name: 'Manter envio' }));
  expect(dispatch).not.toHaveBeenCalled();

  fireEvent.click(row());
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Retirar envio' }));
  const command = dispatch.mock.lastCall?.[0];
  expect(command).toEqual({ type: 'withdrawTask', taskId: 'cachorro', day, submissionId, requestId: expect.any(String) });
  expect(row()).toBeDisabled();
  if (command?.type !== 'withdrawTask') throw new Error('Missing withdrawal');
  update({ ...base, withdrawal: { requestId: command.requestId, ok: true }, today: { ...base.today!,
    tasks: tasks.map(task => task.id === 'cachorro' ? { ...task, status: 'pending' } : task) } });
  expect(screen.getByText('Envio retirado.')).toBeVisible();
  expect(screen.getByLabelText('Saldo de estrelas: 20')).toBeVisible();
  fireEvent.click(row());
  fireEvent.click(screen.getByRole('button', { name: 'Fiz sim!' }));
  expect(dispatch.mock.lastCall?.[0]).toMatchObject({ type: 'completeTask', taskId: 'cachorro', day });
  expect(dispatch.mock.lastCall?.[0]).not.toMatchObject({ requestId: submissionId });
});

it('keeps approval and cached states separate from withdrawal', () => {
  const { dispatch, update } = host(withOwnSubmission);
  const row = () => screen.getByRole('button', { name: /Andar com o cachorro/ });
  fireEvent.click(row());
  update({ ...base, today: { ...base.today!, tasks: tasks.map(task => task.id === 'cachorro' ? { ...task, status: 'done' } : task) } });
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Retirar envio' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Este envio mudou ou já foi revisado.');
  expect(dispatch).not.toHaveBeenCalled();
  expect(row()).toBeDisabled();

  update({ ...withOwnSubmission, offline: true });
  expect(row()).not.toHaveAccessibleName(/Retirar envio/);
  expect(row()).toBeDisabled();
  update({ ...withOwnSubmission, today: { ...withOwnSubmission.today!, tasks: withOwnSubmission.today!.tasks.map(task =>
    task.id === 'cachorro' ? { ...task, status: 'queued' } : task) } });
  expect(row()).toHaveAccessibleName(/Aguardando sincronização/);
  expect(row()).toBeDisabled();
});

it('opens the account sheet from the crest and closes it with Back, Escape or the scrim', () => {
  host(withReview({ status: 'locked' }));
  expect(back()).toBe(false);
  const crest = screen.getByRole('button', { name: 'Conta e opções' });
  fireEvent.click(crest);
  expect(screen.getByRole('dialog', { name: 'Conta e opções' })).toBeVisible();
  expect(screen.getByRole('main')).toHaveAttribute('inert');
  expect(back()).toBe(true);
  expect(screen.queryByRole('dialog')).toBeNull();

  fireEvent.click(crest);
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();

  fireEvent.click(crest);
  fireEvent.click(document.querySelector('.bg-black\\/\\[\\.66\\]')!);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('main')).not.toHaveAttribute('inert');
});

it('closes the account sheet before each of its actions', () => {
  const { dispatch } = host(withReview({ status: 'locked' }));
  const open = () => fireEvent.click(screen.getByRole('button', { name: 'Conta e opções' }));
  open();
  fireEvent.click(screen.getByRole('button', { name: 'Atualizar' }));
  expect(dispatch).toHaveBeenLastCalledWith({ type: 'retry' });
  expect(screen.queryByRole('dialog')).toBeNull();
  open();
  fireEvent.click(screen.getByRole('button', { name: 'Área dos pais' }));
  expect(dispatch).toHaveBeenLastCalledWith({ type: 'openTaskReview' });
  expect(screen.queryByRole('dialog')).toBeNull();
  open();
  const signOut = screen.getByRole('button', { name: 'Sair' });
  expect(signOut).toHaveAttribute('id', 'logout');
  fireEvent.click(signOut);
  expect(dispatch).toHaveBeenLastCalledWith({ type: 'signOut' });
});

it('reports a failed unlock on the page after the sheet closed and inside the sheet when it is open', () => {
  const { update } = host(withReview({ status: 'locked' }));
  fireEvent.click(screen.getByRole('button', { name: 'Conta e opções' }));
  fireEvent.click(screen.getByRole('button', { name: 'Área dos pais' }));
  update(withReview({ status: 'unlocking', message: 'Verificando acesso dos pais…' }));
  expect(screen.getByRole('status')).toHaveTextContent('Verificando acesso dos pais…');
  update(withReview({ status: 'locked', message: 'Credencial não confirmada.' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Credencial não confirmada.');
  fireEvent.click(screen.getByRole('button', { name: 'Conta e opções' }));
  const alerts = screen.getAllByRole('alert');
  expect(alerts).toHaveLength(1);
  expect(within(screen.getByRole('dialog')).getByRole('alert')).toHaveTextContent('Credencial não confirmada.');
  update(withReview({ status: 'unlocking', message: 'Aguardando confirmação do Google…' }));
  expect(within(screen.getByRole('dialog')).getByRole('status')).toHaveTextContent('Aguardando confirmação do Google…');
  expect(screen.getByRole('button', { name: 'Área dos pais' })).toBeDisabled();
});

it('switches tabs with their own header, resets the scroll and goes back to Hoje', () => {
  host();
  const nav = screen.getByRole('navigation', { name: 'Navegação principal' });
  expect(within(nav).getAllByRole('link').map(link => link.getAttribute('aria-label'))).toEqual(['Hoje', 'Meus prêmios', 'Notícias do Galo']);
  scrollTo.mockClear();
  fireEvent.click(within(nav).getByRole('link', { name: 'Meus prêmios' }));
  expect(scrollTo).toHaveBeenCalledWith(0, 0);
  expect(screen.getByRole('heading', { level: 1, name: 'Prêmios' })).toBeVisible();
  expect(screen.getByText('Troque suas estrelas')).toBeVisible();
  expect(screen.getByText('Filme')).toBeVisible();
  expect(screen.getByRole('link', { name: 'Meus prêmios' })).toHaveAttribute('aria-current', 'page');
  fireEvent.click(within(nav).getByRole('link', { name: 'Notícias do Galo' }));
  expect(screen.getByRole('heading', { level: 1, name: 'Notícias' })).toBeVisible();
  expect(screen.getByText('Direto do Galo')).toBeVisible();
  expect(back()).toBe(true);
  expect(screen.getByRole('heading', { level: 1, name: 'Oi, Vitor!' })).toBeVisible();
  expect(back()).toBe(false);
});
