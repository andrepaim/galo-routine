import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { ApprovalCard, PendingApprovals } from '../components/parent/PendingApprovals';
import { familyDate } from '../lib/utils/time';
import type { OfficialAction, OfficialReview, ReviewItem } from './contract';

const zone = 'America/Sao_Paulo';
const timeFormat = new Intl.DateTimeFormat('pt-BR', { timeZone: zone, hour: '2-digit', minute: '2-digit' });

function submissionTime(submittedAt?: string) {
  const millis = Date.parse(submittedAt || '');
  return Number.isFinite(millis) ? timeFormat.format(millis) : undefined;
}

export function TaskReview({ review, childName, dispatch }: {
  review: OfficialReview;
  childName: string;
  dispatch: (action: OfficialAction) => void;
}) {
  const today = familyDate(new Date(), zone);
  const previousDate = new Date(`${today}T12:00:00Z`);
  previousDate.setUTCDate(previousDate.getUTCDate() - 1);
  const yesterday = previousDate.toISOString().slice(0, 10);
  const [selectedDay, setSelectedDay] = useState(review.day || today);
  const [refreshingSnapshot, setRefreshingSnapshot] = useState<OfficialReview>();
  const pendingRequestId = useRef<string>(undefined);
  const [request, setRequest] = useState<{ id: string; approve: boolean }>();
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string }>();
  const [closing, setClosing] = useState(false);
  if (refreshingSnapshot && review !== refreshingSnapshot && review.day === selectedDay) {
    setRefreshingSnapshot(undefined);
  }
  if (request && review.result?.requestId === request.id) {
    const { ok, message } = review.result;
    setFeedback({ ok, text: message || (ok
      ? (request.approve ? 'Tarefa aprovada.' : 'Tarefa recusada.')
      : 'Não foi possível registrar a decisão. Tente novamente.') });
    setRequest(undefined);
  }
  const busy = Boolean(review.busy || request);
  const loading = Boolean(refreshingSnapshot) || review.status === 'loading'
    || (review.day !== selectedDay && review.status !== 'error');
  const items = review.items ?? [];
  const lock = useCallback(() => {
    setClosing(true);
    dispatch({ type: 'closeTaskReview' });
  }, [dispatch]);

  useLayoutEffect(() => {
    if (review.result?.requestId === pendingRequestId.current) pendingRequestId.current = undefined;
  }, [review.result?.requestId]);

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

  function load(day: string) {
    if (!day || day > today || busy || pendingRequestId.current) return;
    setRefreshingSnapshot(review);
    setSelectedDay(day);
    setFeedback(undefined);
    dispatch({ type: 'loadTaskReview', day });
  }

  function decide(item: ReviewItem, approve: boolean) {
    if (pendingRequestId.current || busy || loading || review.status !== 'ready') return;
    const requestId = crypto.randomUUID();
    pendingRequestId.current = requestId;
    setFeedback(undefined);
    setRequest({ id: requestId, approve });
    dispatch({ type: 'reviewTask', day: selectedDay, taskId: item.id, submissionId: item.submissionId, approve, requestId });
  }

  if (closing) return <main className="p-4 text-text-secondary" role="status">Voltando para o modo filho…</main>;

  return (
    <main className="min-h-screen bg-galo-black safe-top safe-bottom">
      <div className="p-[min(1rem,4vw)]">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-3 animate-fade-in">
          <div>
            <h1 className="text-xl font-bold text-text-primary">Painel dos Pais <span aria-hidden="true">👨‍👩‍👦</span></h1>
            <p className="text-sm text-text-secondary">{childName}</p>
          </div>
          <button type="button" className="min-h-11 border border-star-gold text-star-gold px-3 py-1.5 rounded-lg text-sm font-semibold active:scale-95"
            onClick={lock}>Voltar para o filho</button>
        </header>

        {(review.canManageRoutine || review.canManageRewards) && <div className="mb-4 flex flex-wrap gap-2">
          {review.canManageRoutine && <button type="button" id="manage-routine"
            className="min-h-11 rounded-xl bg-star-gold px-4 py-2.5 text-sm font-bold text-galo-black disabled:opacity-60"
            disabled={busy} onClick={() => dispatch({ type: 'openRoutineManager' })}>Gerenciar tarefas</button>}
          {review.canManageRewards && <button type="button" id="manage-rewards"
            className="min-h-11 rounded-xl bg-star-gold px-4 py-2.5 text-sm font-bold text-galo-black disabled:opacity-60"
            disabled={busy} onClick={() => dispatch({ type: 'openRewardManager' })}>Gerenciar prêmios</button>}
        </div>}

        <div className="mb-6 bg-card-bg border border-card-border rounded-xl p-[min(1rem,4vw)]">
          <label className="block mb-2 font-semibold text-text-primary" htmlFor="review-day">Dia da revisão</label>
          <input id="review-day" type="date" max={today} value={selectedDay} disabled={busy || loading}
            className="min-h-11 w-full min-w-0 max-w-full rounded-lg border border-card-border bg-galo-black px-[min(.75rem,3vw)] text-text-primary [color-scheme:dark]"
            onChange={event => { if (event.target.validity.valid) load(event.target.value); }} />
          <div className="mt-2 flex flex-wrap items-center gap-x-3">
            {[['Hoje', today], ['Ontem', yesterday]].map(([label, day]) => (
              <button key={label} type="button" disabled={busy || loading} aria-pressed={selectedDay === day}
                className="min-h-11 px-2 text-sm font-semibold text-text-secondary aria-pressed:text-star-gold disabled:opacity-50"
                onClick={() => load(day)}>{label}</button>
            ))}
            <button type="button" disabled={busy || loading} onClick={() => load(selectedDay)}
              className="ml-auto min-h-11 text-sm text-text-secondary underline disabled:opacity-50">Atualizar</button>
          </div>
        </div>

        {busy && <p role="status" className="mb-4 text-text-secondary">Registrando decisão…</p>}
        {feedback && <p role={feedback.ok ? 'status' : 'alert'} className={`mb-4 ${feedback.ok ? 'text-accent-green' : 'text-accent-red'}`}>
          {feedback.text}
        </p>}
        {loading
          ? <p role="status" className="text-text-secondary">Carregando tarefas…</p>
          : review.status === 'error'
            ? <p role="alert" className="text-accent-red">{review.message || 'Não foi possível carregar as tarefas. Tente atualizar.'}</p>
            : <PendingApprovals count={items.length}>
                {items.length === 0 && <p className="rounded-xl border border-card-border bg-card-bg p-4 text-text-secondary">
                  Nenhuma tarefa aguardando aprovação neste dia.
                </p>}
                {items.map(item => <ApprovalCard key={item.id} name={item.name} stars={item.starValue}
                  icon={item.emoji}
                  time={submissionTime(item.submittedAt)} busy={busy}
                  onApprove={() => decide(item, true)} onReject={() => decide(item, false)} />)}
              </PendingApprovals>}
      </div>
    </main>
  );
}
