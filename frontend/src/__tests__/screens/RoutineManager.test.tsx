import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { App } from '../../official/App';
import type { OfficialAction, OfficialReview, RoutineManagerState, RoutineTask } from '../../official/contract';

Object.defineProperty(HTMLElement.prototype, 'scrollTo', { value: vi.fn(), configurable: true });
const task: RoutineTask = {
  id: 'mochila', name: 'Preparar a mochila', emoji: '🎒', starValue: 3, weekdays: [1, 5], startTime: '07:15', revision: 4, archived: false,
};
const catalog: RoutineManagerState = { state: 'ready', items: [task] };
const enabled = { status: 'ready' as const, canManageRoutine: true, day: '2026-01-01' };
const withCatalog = (manager: RoutineManagerState = catalog) => ({ ...enabled, manager });

function setup(review: OfficialReview = withCatalog()) {
  const dispatch = vi.fn<(action: OfficialAction) => void>();
  const host = (next?: OfficialReview) => <App dispatch={dispatch} snapshot={{ state: 'today', scope: 'family1',
    today: { childName: 'Vitor', tasks: [], starBalance: 0 }, review: next }} />;
  const { rerender } = render(host(review));
  return { dispatch, update: (next?: OfficialReview) => rerender(host(next)) };
}

function click(name: string | RegExp) {
  fireEvent.click(screen.getByRole('button', { name }));
}
function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

it('requires an unlocked editing capability and clears the editor immediately when it is lost', () => {
  const { dispatch, update } = setup({ ...enabled, canManageRoutine: false, manager: catalog });
  expect(screen.queryByText('Gerenciar tarefas')).toBeNull();
  expect(screen.queryByText(task.name)).toBeNull();
  update(enabled);
  click('Gerenciar tarefas');
  expect(dispatch).toHaveBeenLastCalledWith({ type: 'openRoutineManager' });
  update(withCatalog());
  click(/Preparar a mochila/);
  fill('Nome da tarefa', 'Rascunho de casa');
  update({ status: 'locked', canManageRoutine: true, manager: catalog });
  expect(screen.queryByDisplayValue('Rascunho de casa')).toBeNull();
  expect(screen.getByRole('navigation').querySelectorAll('a')).toHaveLength(3);
  update(withCatalog());
  expect(screen.queryByLabelText('Nome da tarefa')).toBeNull();
  click(/Preparar a mochila/);
  expect(screen.getByLabelText('Nome da tarefa')).toHaveValue(task.name);
  update();
  expect(screen.queryByText('Área dos pais')).toBeNull();
});

it('opens and retries loading errors, goes back to review, and locks directly from a draft with hardware Back', () => {
  const { dispatch, update } = setup(withCatalog({ state: 'loading', items: [] }));
  expect(screen.getByRole('status')).toHaveTextContent('Carregando');
  update(withCatalog({ state: 'error', items: [], message: 'Confira sua conexão.' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Confira sua conexão.');
  click('Tentar novamente');
  expect(dispatch).toHaveBeenLastCalledWith({ type: 'loadRoutineManager' });
  update(withCatalog());
  expect(screen.getByRole('button', { name: 'Nova tarefa' })).toHaveTextContent(/^Nova tarefa$/);
  click(/Nova tarefa/);
  click('Voltar');
  expect(screen.getByRole('heading', { name: 'Gerenciar tarefas' })).toBeVisible();
  click('Voltar');
  expect(dispatch).toHaveBeenLastCalledWith({ type: 'closeRoutineManager' });
  update(enabled);
  update(withCatalog());
  click(/Preparar a mochila/);
  const event = new Event('galo-official-back', { cancelable: true });
  fireEvent(window, event);
  expect(event.defaultPrevented).toBe(true);
  expect(dispatch).toHaveBeenLastCalledWith({ type: 'closeTaskReview' });
  expect(screen.queryByLabelText('Nome da tarefa')).toBeNull();
});

it('validates text, stars and selected days, emits ISO weekdays, and reuses the receipt on a failed create retry', () => {
  const { dispatch, update } = setup();
  click(/Nova tarefa/);
  click('Criar tarefa');
  expect(screen.getByRole('alert')).toHaveTextContent('nome');
  fill('Nome da tarefa', '  Natação  ');
  fill('Emoji / Ícone', ' ');
  click('Criar tarefa');
  expect(screen.getByRole('alert')).toHaveTextContent('ícone');
  fill('Emoji / Ícone', '🏊');
  fill('Valor em estrelas', '1001');
  click('Criar tarefa');
  expect(screen.getByRole('alert')).toHaveTextContent('inteiro');
  fill('Valor em estrelas', '0');
  for (const name of ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo']) click(name);
  click('Criar tarefa');
  expect(screen.getByRole('alert')).toHaveTextContent('pelo menos um dia');
  expect(dispatch).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Domingo' })).toHaveAttribute('aria-pressed', 'false');
  click('Domingo');
  expect(screen.getByRole('button', { name: 'Domingo' })).toHaveAttribute('aria-pressed', 'true');
  const save = screen.getByRole('button', { name: 'Criar tarefa' });
  act(() => { save.click(); save.click(); });
  expect(dispatch).toHaveBeenCalledTimes(1);
  const command = dispatch.mock.calls[0][0];
  expect(command).toEqual({ type: 'saveRoutineTask', taskId: null, revision: 0,
    name: 'Natação', emoji: '🏊', starValue: 0, weekdays: [7], startTime: '', requestId: expect.any(String) });
  if (command.type !== 'saveRoutineTask') throw new Error('Missing command');
  update(withCatalog({ ...catalog, result: { requestId: 'old', ok: true } }));
  expect(save).toBeDisabled();
  update(withCatalog({ ...catalog, result: { requestId: command.requestId, ok: false, message: 'Falha ao salvar.' } }));
  expect(screen.getByRole('alert')).toHaveTextContent('Falha ao salvar.');
  expect(screen.getByLabelText('Nome da tarefa')).toHaveValue('  Natação  ');
  fireEvent.click(save);
  expect(save).toBeDisabled();
  expect(dispatch).toHaveBeenLastCalledWith(command);
  update(withCatalog({ ...catalog, result: { requestId: command.requestId, ok: true } }));
  expect(screen.getByRole('status')).toHaveTextContent('Tarefa salva.');
  expect(screen.getByRole('heading', { name: 'Gerenciar tarefas' })).toBeVisible();
});

it('edits the original revision, confirms archiving and leaves archived tasks read-only', () => {
  const { dispatch, update } = setup();
  click(/Preparar a mochila/);
  expect(screen.getByRole('button', { name: 'Sexta' })).toHaveAttribute('aria-pressed', 'true');
  fill('Horário (opcional)', '');
  click('Salvar');
  const edit = dispatch.mock.calls[0][0];
  expect(edit).toMatchObject({ type: 'saveRoutineTask', revision: 4, taskId: task.id, startTime: '' });
  if (edit.type !== 'saveRoutineTask') throw new Error('Missing edit');
  const edited = { ...task, revision: 5, startTime: '' };
  update(withCatalog({ ...catalog, items: [edited], result: { requestId: edit.requestId, ok: true } }));
  click(/Preparar a mochila/);
  click('Arquivar tarefa');
  expect(dispatch).toHaveBeenCalledTimes(1);
  click('Cancelar');
  expect(screen.getByLabelText('Nome da tarefa')).toHaveValue(task.name);
  click('Arquivar tarefa');
  const confirm = screen.getByRole('button', { name: 'Confirmar arquivamento' });
  act(() => { confirm.click(); confirm.click(); });
  expect(dispatch).toHaveBeenCalledTimes(2);
  const archive = dispatch.mock.calls[1][0];
  expect(archive).toEqual({ type: 'archiveRoutineTask', taskId: task.id, revision: 5, requestId: expect.any(String) });
  if (archive.type !== 'archiveRoutineTask') throw new Error('Missing archive');
  update(withCatalog({ ...catalog, items: [{ ...edited, archived: true, revision: 6 }],
    result: { requestId: archive.requestId, ok: true } }));
  expect(screen.getByRole('heading', { name: 'Tarefas arquivadas (1)' })).toBeVisible();
  expect(screen.queryByRole('button', { name: /Preparar a mochila/ })).toBeNull();
  expect(screen.getByText('Nenhuma tarefa ativa.')).toBeVisible();
});

it('protects another parent’s updated revision while a task form is open', () => {
  const { dispatch, update } = setup();
  click(/Preparar a mochila/);
  fill('Nome da tarefa', 'Meu rascunho');
  update(withCatalog({ ...catalog, items: [{ ...task, revision: 5, name: 'Nome atualizado' }] }));
  expect(screen.getByRole('alert')).toHaveTextContent('A tarefa mudou');
  expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
  click('Voltar');
  click(/Nome atualizado/);
  expect(screen.getByLabelText('Nome da tarefa')).toHaveValue('Nome atualizado');
  click('Voltar para o filho');
  expect(dispatch).toHaveBeenLastCalledWith({ type: 'closeTaskReview' });
  expect(screen.queryByText('Nome atualizado')).toBeNull();
});

it('asks for a fresh confirmation when the parent changes the task shown in the child prompt', () => {
  const dispatch = vi.fn<(action: OfficialAction) => void>();
  const host = (name: string, stars: number) => <App dispatch={dispatch} snapshot={{
    state: 'today', scope: 'family', today: { childName: 'Vitor', starBalance: 0, tasks: [{
      id: task.id, name, starValue: stars, day: '2026-01-01',
    }] },
  }} />;
  const { rerender } = render(host(task.name, 3));
  click(/Preparar a mochila/);
  rerender(host('Guardar os livros', 2));
  click(/Fiz sim!/);
  expect(dispatch).not.toHaveBeenCalled();
  expect(screen.getByRole('alert')).toHaveTextContent('Esta tarefa mudou');
  click(/Guardar os livros/);
  click(/Fiz sim!/);
  expect(dispatch).toHaveBeenLastCalledWith(expect.objectContaining({
    type: 'completeTask', taskId: task.id, expectedName: 'Guardar os livros', expectedStars: 2,
  }));
});
