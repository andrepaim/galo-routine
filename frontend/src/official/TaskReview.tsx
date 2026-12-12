import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { familyDate } from '../lib/utils/time';
import type { OfficialAction, OfficialReview, ReviewItem } from './contract';
import { Button } from './ui/Button';
import { StatusLine } from './ui/StatusLine';
import { FamilySettings } from './ui/parent/FamilySettings';
import { FamilyInvite } from './ui/parent/FamilyInvite';
import { ApprovalCard } from './ui/parent/ApprovalCard';
import { NavTile } from './ui/parent/ManagerRow';
import { EmptyCard, ParentClosing, ParentPage, ParentTitle, PillButton, SectionTitle } from './ui/parent/ParentPage';
import { TaskProofSheet } from './ui/parent/TaskProofSheet';
import { togglePill } from './ui/parent/styles';
import { capsLabel } from './ui/styles';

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
  const [proofRequest, setProofRequest] = useState<{ requestId: string; itemId: string; submissionId: string }>();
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
  const proofItem = proofRequest && !loading && review.status === 'ready' &&
    items.find(item => item.id === proofRequest.itemId && item.submissionId === proofRequest.submissionId && item.hasProof);
  if (proofRequest && !proofItem) setProofRequest(undefined);
  const proof = proofRequest && review.proof?.requestId === proofRequest.requestId ? review.proof : undefined;
  const closeProof = useCallback(() => {
    setProofRequest(undefined);
    dispatch({ type: 'clearReviewProof' });
  }, [dispatch]);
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
      if (proofItem) closeProof();
      else lock();
    };
    window.addEventListener('galo-official-back', back);
    window.addEventListener('keydown', back);
    return () => {
      window.removeEventListener('galo-official-back', back);
      window.removeEventListener('keydown', back);
    };
  }, [closeProof, lock, proofItem]);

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

  function openProof(item: ReviewItem) {
    if (!item.hasProof || pendingRequestId.current || busy || loading || review.status !== 'ready') return;
    const requestId = crypto.randomUUID();
    setProofRequest({ requestId, itemId: item.id, submissionId: item.submissionId });
    dispatch({ type: 'loadTaskProof', day: selectedDay, taskId: item.id, submissionId: item.submissionId, requestId });
  }

  if (closing) return <ParentClosing>Voltando para o modo filho…</ParentClosing>;

  return (<>
    <ParentPage inert={Boolean(proofItem)}>
      <PillButton icon="back" onClick={lock}>Voltar para o filho</PillButton>
      <ParentTitle title="Painel dos Pais" subtitle={childName} />

      {(review.canManageRoutine || review.canManageRewards) && (
        // Two columns from 340 px; one when the text is large.
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,10.5rem),1fr))] gap-3">
          {review.canManageRoutine && <NavTile id="manage-routine" icon="today" disabled={busy}
            onClick={() => dispatch({ type: 'openRoutineManager' })}>Gerenciar tarefas</NavTile>}
          {review.canManageRewards && <NavTile id="manage-rewards" icon="gift" disabled={busy}
            onClick={() => dispatch({ type: 'openRewardManager' })}>Gerenciar prêmios</NavTile>}
        </div>
      )}

      {review.canInvite && <FamilySettings review={review} childName={childName} dispatch={dispatch} />}
      {review.canInvite && <FamilyInvite review={review} dispatch={dispatch} />}

      {review.parentPin !== undefined && <NavTile icon="lock" disabled={busy || review.status !== 'ready'}
        onClick={() => dispatch({ type: 'configurePin' })}>
        {review.parentPin ? 'Alterar PIN dos pais' : 'Criar PIN dos pais'}
      </NavTile>}

      <section className="flex flex-col gap-1.5 rounded-[20px] bg-surface px-3.5 pb-3.5 pt-2.5">
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <label className={capsLabel} htmlFor="review-day">Dia da revisão</label>
          <Button variant="tertiary" size="sm" icon="refresh" disabled={busy || loading} onClick={() => load(selectedDay)}
            className="!px-1 !text-sm">Atualizar</Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {[['Hoje', today], ['Ontem', yesterday]].map(([label, day]) => (
            <button key={label} type="button" disabled={busy || loading} aria-pressed={selectedDay === day}
              className={`${togglePill} bg-raised text-chalk`} onClick={() => load(day)}>{label}</button>
          ))}
          <input id="review-day" type="date" max={today} value={selectedDay} disabled={busy || loading}
            className="min-h-11 min-w-0 flex-1 basis-36 rounded-[14px] border-0 bg-raised px-3 font-display text-[.9375rem] font-bold text-chalk [color-scheme:dark] focus:outline focus:outline-2 focus:outline-gold disabled:opacity-60"
            onChange={event => { if (event.target.validity.valid) load(event.target.value); }} />
        </div>
      </section>

      {busy && <StatusLine>Registrando decisão…</StatusLine>}
      {feedback && <StatusLine tone={feedback.ok ? 'success' : 'error'} className="gs-rise">{feedback.text}</StatusLine>}
      {loading
        ? <StatusLine>Carregando tarefas…</StatusLine>
        : review.status === 'error'
          ? <StatusLine tone="error">{review.message || 'Não foi possível carregar as tarefas. Tente atualizar.'}</StatusLine>
          : <section className="flex flex-col gap-3">
              <SectionTitle icon="clock">Aguardando Aprovação ({items.length})</SectionTitle>
              {items.length === 0 && <EmptyCard badge>Nenhuma tarefa aguardando aprovação neste dia.</EmptyCard>}
              {items.map(item => <ApprovalCard key={item.id} name={item.name} stars={item.starValue}
                emoji={item.emoji} fallback="today"
                time={submissionTime(item.submittedAt)} busy={busy}
                onApprove={() => decide(item, true)} onReject={() => decide(item, false)}>
                {item.hasProof && <Button variant="secondary" size="sm" icon="lock" disabled={busy}
                  aria-label={`Ver comprovante de ${item.name}`} onClick={() => openProof(item)}>
                  Ver comprovante
                </Button>}
              </ApprovalCard>)}
            </section>}
    </ParentPage>
    {proofItem && <TaskProofSheet taskName={proofItem.name} proof={proof} onClose={closeProof} />}
  </>);
}
