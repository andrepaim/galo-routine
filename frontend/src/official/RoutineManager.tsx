import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { DAY_NAMES } from '../constants';
import { TaskCardContent } from '../components/tasks/TaskCard';
import { WeekdayButtons } from '../components/tasks/WeekdayButtons';
import type { OfficialAction, RoutineManagerState, RoutineTask, RoutineTaskFields } from './contract';

type Draft = Omit<RoutineTaskFields, 'starValue'> & { taskId: string | null; revision: number; stars: string };
const allDays = [1, 2, 3, 4, 5, 6, 7];
const field = 'block w-full min-w-0 mt-1 rounded-xl border border-card-border bg-card-bg px-4 py-3 text-text-primary focus:border-star-gold [color-scheme:dark]';
const label = 'block text-sm text-text-secondary';
const primary = 'min-h-11 rounded-xl bg-star-gold px-4 py-2.5 font-bold text-galo-black disabled:opacity-60';
const secondary = 'min-h-11 rounded-xl border border-card-border px-4 py-2.5 font-semibold text-text-secondary disabled:opacity-60';
const archiveButton = 'min-h-11 rounded-xl border border-accent-red px-4 py-2.5 font-semibold text-accent-red disabled:opacity-60';

function openDraft(task?: RoutineTask): Draft {
  return { taskId: task?.id ?? null, revision: task?.revision ?? 0, name: task?.name ?? '',
    emoji: task?.emoji || '⭐', stars: String(task?.starValue ?? 1),
    weekdays: task?.weekdays ?? allDays, startTime: task?.startTime ?? '' };
}

function card(task: RoutineTask) {
  return <TaskCardContent name={task.name} icon={task.emoji} starValue={task.starValue} numericStars
    isActive={!task.archived} timeLabel={task.startTime}
    recurrenceLabel={task.weekdays.length === 7 ? 'Todo dia' : task.weekdays.map(day => DAY_NAMES[day % 7]).join(', ')} />;
}

export function RoutineManager({ manager, dispatch }: {
  manager: RoutineManagerState;
  dispatch: (action: OfficialAction) => void;
}) {
  const [draft, setDraft] = useState<Draft>();
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [closing, setClosing] = useState(false);
  const [pending, setPending] = useState<{ id: string; previousResult?: RoutineManagerState['result'] }>();
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string }>();
  const inFlight = useRef(false);
  const retry = useRef<{ payload: string; id: string }>(undefined);
  const heading = useRef<HTMLHeadingElement>(null);
  const busy = Boolean(manager.busy || pending);
  const current = draft?.taskId ? manager.items.find(item => item.id === draft.taskId) : undefined;
  const stale = draft?.taskId && (!current || current.archived || current.revision !== draft.revision);
  const title = confirmArchive ? 'Arquivar tarefa' : draft ? (draft.taskId ? 'Editar tarefa' : 'Nova tarefa') : 'Gerenciar tarefas';

  useLayoutEffect(() => {
    heading.current?.focus();
  }, [title]);

  const result = manager.result;
  if (pending && result?.requestId === pending.id && result !== pending.previousResult && !manager.busy) {
    setPending(undefined);
    setFeedback({ ok: result.ok, text: result.message || (result.ok
      ? (confirmArchive ? 'Tarefa arquivada.' : 'Tarefa salva.') : 'Não foi possível salvar. Tente novamente.') });
    if (result.ok) {
      setDraft(undefined);
      setConfirmArchive(false);
    }
  }

  useLayoutEffect(() => {
    if (!pending) inFlight.current = false;
  }, [pending]);

  const lock = useCallback(() => {
    setClosing(true);
    dispatch({ type: 'closeTaskReview' });
  }, [dispatch]);
  useLayoutEffect(() => {
    const back = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return;
      event.preventDefault();
      lock();
    };
    window.addEventListener('galo-official-back', back);
    window.addEventListener('keydown', back);
    return () => {
      window.removeEventListener('galo-official-back', back);
      window.removeEventListener('keydown', back);
    };
  }, [lock]);

  function back() {
    if (busy) return;
    setFeedback(undefined);
    if (confirmArchive) setConfirmArchive(false);
    else if (draft) setDraft(undefined);
    else {
      setClosing(true);
      dispatch({ type: 'closeRoutineManager' });
    }
  }

  function edit(task?: RoutineTask) {
    retry.current = undefined;
    setFeedback(undefined);
    setDraft(openDraft(task));
  }

  function change<K extends keyof Draft>(key: K, value: Draft[K]) {
    if (!draft) return;
    setFeedback(undefined);
    setDraft({ ...draft, [key]: value });
  }

  function submit() {
    if (!draft || inFlight.current || busy || stale || manager.state !== 'ready') return;
    const { name, emoji, stars, weekdays, startTime, taskId, revision } = draft;
    const starValue = Number(stars);
    if (!confirmArchive) {
      let invalid: [string, string] | undefined;
      if (!name.trim() || [...name.trim()].length > 120) invalid = ['routine-name', 'Informe um nome de até 120 caracteres.'];
      else if (!emoji.trim() || [...emoji.trim()].length > 16) invalid = ['routine-emoji', 'Informe um ícone de até 16 caracteres.'];
      else if (!stars.trim() || !Number.isInteger(starValue) || starValue < 0 || starValue > 1000)
        invalid = ['routine-stars', 'Escolha um número inteiro de 0 a 1000 estrelas.'];
      else if (!weekdays.length) invalid = ['routine-day-1', 'Selecione pelo menos um dia da semana.'];
      else if (startTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime)) invalid = ['routine-time', 'Informe um horário válido.'];
      if (invalid) {
        setFeedback({ ok: false, text: invalid[1] });
        document.getElementById(invalid[0])?.focus();
        return;
      }
    }

    const action = confirmArchive && taskId
      ? { type: 'archiveRoutineTask' as const, taskId, revision }
      : { type: 'saveRoutineTask' as const, taskId, revision, name: name.trim(), emoji: emoji.trim(),
        starValue, weekdays, startTime };
    const payload = JSON.stringify(action);
    const id = retry.current?.payload === payload ? retry.current.id : crypto.randomUUID();
    retry.current = { payload, id };
    inFlight.current = true;
    setFeedback(undefined);
    setPending({ id, previousResult: manager.result });
    dispatch({ ...action, requestId: id });
  }

  if (closing) return <main className="p-4 text-text-secondary" role="status">Voltando…</main>;

  const active = manager.items.filter(task => !task.archived);
  const archived = manager.items.filter(task => task.archived);
  return <main className="min-h-screen bg-galo-black safe-top safe-bottom">
    <header className="flex flex-wrap items-center gap-x-3 border-b border-card-border px-4 py-2">
      <button type="button" id="routine-back" className="min-h-11 text-text-secondary" disabled={busy} onClick={back}>← Voltar</button>
      <h1 className="text-lg font-bold text-text-primary focus:outline-none" tabIndex={-1} ref={heading}>{title}</h1>
      <button type="button" id="routine-lock" onClick={lock}
        className="ml-auto min-h-11 text-sm font-semibold text-star-gold">Voltar para o filho</button>
    </header>
    <div className="p-4">
      {feedback && <p className={`mb-4 ${feedback.ok ? 'text-accent-green' : 'text-accent-red'}`}
        role={feedback.ok ? 'status' : 'alert'}>{feedback.text}</p>}
      {manager.state === 'loading' ? <p role="status">Carregando tarefas…</p>
        : manager.state === 'error' ? <>
          <p role="alert" className="mb-3 text-accent-red">{manager.message || 'Não foi possível carregar as tarefas.'}</p>
          <button type="button" className={secondary} onClick={() => dispatch({ type: 'loadRoutineManager' })}>Tentar novamente</button>
        </> : !draft ? <>
          <button type="button" id="routine-create" className={`${primary} mb-4 w-full`} disabled={busy}
            onClick={() => edit()}>+ Nova tarefa</button>
          <h2 className="mb-3 text-lg font-bold text-text-primary">Tarefas ativas ({active.length})</h2>
          {active.length === 0 && <p className="rounded-xl border border-card-border bg-card-bg p-4 text-text-secondary">Nenhuma tarefa ativa.</p>}
          <ul className="grid gap-3">{active.map(task =>
            <li key={task.id}><button type="button" data-task-id={task.id}
              className="w-full rounded-xl text-left active:scale-[0.99]" disabled={busy}
              onClick={() => edit(task)}>{card(task)}</button></li>)}</ul>
          {archived.length > 0 && <>
            <h2 className="mb-3 mt-6 text-lg font-bold">Tarefas arquivadas ({archived.length})</h2>
            <ul className="grid gap-3">{archived.map(task => <li key={task.id}>{card(task)}</li>)}</ul>
          </>}
        </> : <>
          {stale && !busy && <p role="alert" className="mb-4 text-accent-red">A tarefa mudou. Volte à lista para abrir a versão atual.</p>}
          {confirmArchive ? <div className="rounded-xl border border-card-border bg-card-bg p-4">
            <p className="mb-4 break-words">Arquivar “{current?.name || draft.name}” e retirar a tarefa da rotina?</p>
            <div className="flex flex-wrap gap-3">
              <button type="button" className={secondary} onClick={back} disabled={busy}>Cancelar</button>
              <button type="button" id="routine-confirm-archive" className={archiveButton}
                onClick={submit} disabled={busy || Boolean(stale)}>Confirmar arquivamento</button>
            </div>
          </div> : <form noValidate onSubmit={event => { event.preventDefault(); submit(); }}>
            <fieldset className="grid min-w-0 gap-4" disabled={busy || Boolean(stale)}>
              <label className={label} htmlFor="routine-name">Nome da tarefa
                <input id="routine-name" required className={field} placeholder="Ex: Escovar os dentes"
                  value={draft.name} onChange={event => change('name', event.target.value)} />
              </label>
              <label className={label} htmlFor="routine-emoji">Emoji / Ícone
                <input id="routine-emoji" required className={field}
                  value={draft.emoji} onChange={event => change('emoji', event.target.value)} />
              </label>
              <label className={label} htmlFor="routine-stars">Valor em estrelas
                <input id="routine-stars" type="number" inputMode="numeric" min="0" max="1000" step="1" required className={field}
                  value={draft.stars} onChange={event => change('stars', event.target.value)} />
              </label>
              <fieldset><legend className={label}>Dias da semana</legend>
                <WeekdayButtons days={draft.weekdays.map(day => day % 7)} buttonId={day => `routine-day-${day || 7}`} compact onToggle={day => {
                  const iso = day || 7;
                  change('weekdays', allDays.filter(d => d === iso ? !draft.weekdays.includes(d) : draft.weekdays.includes(d)));
                }} />
              </fieldset>
              <label className={label} htmlFor="routine-time">Horário (opcional)
                <input id="routine-time" type="time" className={field}
                  value={draft.startTime} onChange={event => change('startTime', event.target.value)} />
              </label>
            </fieldset>
            <div className="flex flex-wrap gap-3 mt-6">
              <button type="button" className={`${secondary} flex-1`} onClick={back} disabled={busy}>Cancelar</button>
              <button id="routine-save" type="submit" className={`${primary} flex-1`}
                disabled={busy || Boolean(stale)}>{draft.taskId ? 'Salvar' : 'Criar tarefa'}</button>
            </div>
            {draft.taskId && <button type="button" id="routine-archive" className={`${archiveButton} mt-4 w-full`}
              disabled={busy || Boolean(stale)} onClick={() => { setFeedback(undefined); setConfirmArchive(true); }}>Arquivar tarefa</button>}
          </form>}
          {busy && <p role="status" className="mt-3 text-text-secondary">Salvando…</p>}
        </>}
    </div>
  </main>;
}
