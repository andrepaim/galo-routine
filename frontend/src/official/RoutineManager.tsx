import { backEvent, defaultTeam } from './edition';
import { Starters } from './ui/parent/Starters';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { DAY_NAMES } from '../constants';
import type { ClubMatch, OfficialAction, RoutineManagerState, RoutineTask, RoutineTaskFields } from './contract';
import { MatchIdeas } from './ui/parent/MatchIdeas';
import { dayLabel } from './ui/matches';
import { Button } from './ui/Button';
import { Icon } from './ui/Icon';
import { StatusLine } from './ui/StatusLine';
import { ConfirmCard, Field, FormActions, WeekdayPicker } from './ui/parent/Form';
import { ManagerRow } from './ui/parent/ManagerRow';
import { EmptyCard, ManagerTopBar, ParentClosing, ParentPage, SectionTitle } from './ui/parent/ParentPage';
import { inputField, labelText } from './ui/parent/styles';

type Draft = Omit<RoutineTaskFields, 'starValue'> & { taskId: string | null; revision: number; stars: string };
const allDays = [1, 2, 3, 4, 5, 6, 7];

function openDraft(task?: RoutineTask): Draft {
  return { matchDay: task?.matchDay, taskId: task?.id ?? null, revision: task?.revision ?? 0, name: task?.name ?? '',
    emoji: task?.emoji || '⭐', stars: String(task?.starValue ?? 1),
    weekdays: task?.weekdays ?? allDays, startTime: task?.startTime ?? '' };
}

function recurrence(task: RoutineTask) {
  if (task.matchDay) return 'Só em ' + dayLabel(task.matchDay);
  return task.weekdays.length === 7 ? 'Todo dia' : task.weekdays.map(day => DAY_NAMES[day % 7]).join(', ');
}

function row(task: RoutineTask) {
  return {
    emoji: task.emoji, fallback: 'today' as const, name: task.name, stars: task.starValue, archived: task.archived,
    meta: <>
      <span>{recurrence(task)}</span>
      {task.startTime && <span className="inline-flex items-center gap-1"><Icon name="clock" size={13} className="shrink-0" />{task.startTime}</span>}
    </>,
  };
}

export function RoutineManager({ games, manager, dispatch }: {
  games?: ClubMatch[];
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
    // A local save can settle in one render, with no intermediate pending state.
    if (!pending) inFlight.current = false;
  }, [pending, result]);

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
    window.addEventListener(backEvent, back);
    window.addEventListener('keydown', back);
    return () => {
      window.removeEventListener(backEvent, back);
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
        starValue, weekdays, startTime, ...(draft.matchDay ? {matchDay: draft.matchDay} : {}) };
    const payload = JSON.stringify(action);
    const id = retry.current?.payload === payload ? retry.current.id : crypto.randomUUID();
    retry.current = { payload, id };
    inFlight.current = true;
    setFeedback(undefined);
    setPending({ id, previousResult: manager.result });
    dispatch({ ...action, requestId: id });
  }

  if (closing) return <ParentClosing>Voltando…</ParentClosing>;

  const active = manager.items.filter(task => !task.archived);
  const archived = manager.items.filter(task => task.archived);
  return <ParentPage>
    <ManagerTopBar backId="routine-back" lockId="routine-lock" backDisabled={busy} onBack={back} onLock={lock}
      title={title} headingRef={heading} />
    {feedback && <StatusLine tone={feedback.ok ? 'success' : 'error'} className="gs-rise">{feedback.text}</StatusLine>}
    {manager.state === 'loading' ? <StatusLine>Carregando tarefas…</StatusLine>
      : manager.state === 'error' ? <>
        <StatusLine tone="error">{manager.message || 'Não foi possível carregar as tarefas.'}</StatusLine>
        <Button variant="secondary" icon="refresh" className="self-start" onClick={() => dispatch({ type: 'loadRoutineManager' })}>Tentar novamente</Button>
      </> : !draft ? <>
        <Button id="routine-create" icon="plus" className="w-full" disabled={busy} onClick={() => edit()}>Nova tarefa</Button>
        <MatchIdeas games={games} busy={busy} onDraft={(game, snack) => {
          setFeedback(undefined);
          retry.current = undefined;
          const weekday = new Date(game.date + 'T12:00:00Z').getUTCDay() || 7;
          const hour = Math.max(0, Number(game.time.slice(0, 2)) - 1);
          setDraft({ ...openDraft(), matchDay: game.date, weekdays: [weekday],
            name: snack ? 'Preparar o lanche da torcida' : `Separar a camisa do ${defaultTeam}`,
            emoji: snack ? '🍿' : '👕', stars: '3', startTime: String(hour).padStart(2, '0') + game.time.slice(2) });
        }} />
        <Starters kind="task" busy={busy} names={manager.items.map(item => item.name)}
          choose={fields => {
            retry.current = undefined;
            setFeedback(undefined);
            setDraft({ ...openDraft(), ...fields, stars: String(fields.starValue) });
          }} />
        <section className="flex flex-col gap-3">
          <SectionTitle>Tarefas ativas ({active.length})</SectionTitle>
          {active.length === 0 && <EmptyCard>Nenhuma tarefa ativa.</EmptyCard>}
          <ul className="grid grid-cols-1 gap-3">{active.map(task =>
            <li key={task.id}><ManagerRow {...row(task)} data-task-id={task.id} disabled={busy} onClick={() => edit(task)} /></li>)}</ul>
        </section>
        {archived.length > 0 && <section className="flex flex-col gap-3">
          <SectionTitle>Tarefas arquivadas ({archived.length})</SectionTitle>
          <ul className="grid grid-cols-1 gap-3">{archived.map(task => <li key={task.id}><ManagerRow {...row(task)} /></li>)}</ul>
        </section>}
      </> : <>
        {stale && !busy && <StatusLine tone="error">A tarefa mudou. Volte à lista para abrir a versão atual.</StatusLine>}
        {confirmArchive ? <ConfirmCard question={<>Arquivar “{current?.name || draft.name}” e retirar a tarefa da rotina?</>}>
          <Button variant="secondary" onClick={back} disabled={busy}>Cancelar</Button>
          <Button variant="danger" id="routine-confirm-archive" onClick={submit} disabled={busy || Boolean(stale)}>Confirmar arquivamento</Button>
        </ConfirmCard> : <form noValidate className="flex flex-col gap-6" onSubmit={event => { event.preventDefault(); submit(); }}>
          <fieldset className="grid min-w-0 gap-5" disabled={busy || Boolean(stale)}>
            <Field id="routine-name" label="Nome da tarefa">
              <input id="routine-name" required className={inputField} placeholder="Ex: Escovar os dentes"
                value={draft.name} onChange={event => change('name', event.target.value)} />
            </Field>
            <div className="flex flex-wrap items-start gap-3">
              <Field id="routine-emoji" label="Emoji / Ícone" className="shrink-0">
                <input id="routine-emoji" required className={`${inputField} !w-[72px] !px-1 text-center !text-2xl`}
                  value={draft.emoji} onChange={event => change('emoji', event.target.value)} />
              </Field>
              <Field id="routine-stars" label="Valor em estrelas" className="grow basis-32">
                <input id="routine-stars" type="number" inputMode="numeric" min="0" max="1000" step="1" required className={inputField}
                  value={draft.stars} onChange={event => change('stars', event.target.value)} />
              </Field>
            </div>
            {draft.matchDay ? <p className="text-sm font-extrabold text-gold">
              ⚽ Só no dia {dayLabel(draft.matchDay)} · Não se repete
            </p> : <fieldset className="min-w-0"><legend className={`${labelText} mb-2 p-0`}>Dias da semana</legend>
              <WeekdayPicker days={draft.weekdays.map(day => day % 7)} buttonId={day => `routine-day-${day || 7}`} onToggle={day => {
                const iso = day || 7;
                change('weekdays', allDays.filter(d => d === iso ? !draft.weekdays.includes(d) : draft.weekdays.includes(d)));
              }} />
            </fieldset>}
            <Field id="routine-time" label="Horário (opcional)">
              <input id="routine-time" type="time" className={inputField}
                value={draft.startTime} onChange={event => change('startTime', event.target.value)} />
            </Field>
          </fieldset>
          <div className="flex flex-col gap-4">
            <FormActions onCancel={back} cancelDisabled={busy}>
              <Button id="routine-save" type="submit" disabled={busy || Boolean(stale)}>{draft.taskId ? 'Salvar' : 'Criar tarefa'}</Button>
            </FormActions>
            {draft.taskId && <Button variant="danger" id="routine-archive" className="w-full"
              disabled={busy || Boolean(stale)} onClick={() => { setFeedback(undefined); setConfirmArchive(true); }}>Arquivar tarefa</Button>}
          </div>
        </form>}
        {busy && <StatusLine>Salvando…</StatusLine>}
      </>}
  </ParentPage>;
}
