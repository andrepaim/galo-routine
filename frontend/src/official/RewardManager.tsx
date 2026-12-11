import { useLayoutEffect, useRef, useState } from 'react';
import { ApprovalCard } from '../components/parent/PendingApprovals';
import { RewardCard } from '../components/rewards/RewardCard';
import type { FamilyRewardRequest, ManagedReward, OfficialAction, RewardFields, RewardManagerState } from './contract';

type Command = Extract<OfficialAction, { type: 'saveReward' | 'archiveReward' | 'reviewReward' }>;
type Input<T> = T extends Command ? Omit<T, 'requestId'> : never;
type Draft = Omit<RewardFields, 'starCost'> & { id: string | null; revision: number; cost: string };
type Feedback = { ok: boolean; text: string };

const primary = 'min-h-11 rounded-xl bg-star-gold px-4 py-2 font-bold text-galo-black disabled:opacity-50';
const secondary = 'min-h-11 rounded-xl border border-card-border px-4 py-2 font-semibold text-text-secondary disabled:opacity-50';
const danger = 'min-h-11 rounded-xl border border-accent-red px-4 py-2 font-semibold text-accent-red disabled:opacity-50';
const field = 'mt-1 block w-full min-w-0 rounded-xl border border-card-border bg-card-bg px-4 py-3 text-text-primary focus:border-star-gold';
const card = 'rounded-xl border border-card-border bg-card-bg p-4';
const heading = 'mb-3 text-lg font-bold text-text-primary';

function catalogCard(item: ManagedReward) {
  return <RewardCard reward={{ ...item, icon: item.emoji, isActive: !item.archived, availability: 'unlimited',
    requiresApproval: true }} starBalance={0} />;
}

export function RewardManager({ manager, dispatch }: {
  manager: RewardManagerState; dispatch: (action: OfficialAction) => void;
}) {
  const [section, setSection] = useState<'requests' | 'catalog'>('requests');
  const [draft, setDraft] = useState<Draft>();
  const [archiving, setArchiving] = useState(false);
  const [closing, setClosing] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>();
  const [pending, setPending] = useState<{ id: string; success: string; prior?: RewardManagerState['result'] }>();
  const retry = useRef<{ payload: string; id: string }>(undefined);
  const inFlight = useRef(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const busy = Boolean(manager.busy || pending);
  const title = archiving ? 'Arquivar prêmio' : draft ? (draft.id ? 'Editar prêmio' : 'Novo prêmio') : 'Gerenciar prêmios';
  const current = draft?.id ? manager.items.find(item => item.id === draft.id) : undefined;
  const stale = Boolean(draft?.id && (!current || current.archived || current.revision !== draft.revision));

  const result = manager.result;
  if (pending && result?.requestId === pending.id && !manager.busy && result !== pending.prior) {
    setPending(undefined);
    setFeedback({ ok: result.ok, text: result.message || (result.ok ? pending.success : 'Não foi possível concluir. Tente novamente.') });
    if (result.ok) {
      setDraft(undefined);
      setArchiving(false);
    }
  }

  useLayoutEffect(() => {
    if (!pending) inFlight.current = false;
  }, [pending]);
  useLayoutEffect(() => { titleRef.current?.focus(); }, [title]);
  useLayoutEffect(() => {
    function back(event: Event) {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return;
      event.preventDefault();
      setClosing(true);
      dispatch({ type: 'closeTaskReview' });
    }
    window.addEventListener('keydown', back);
    window.addEventListener('galo-official-back', back);
    return () => {
      window.removeEventListener('keydown', back);
      window.removeEventListener('galo-official-back', back);
    };
  }, [dispatch]);

  function navigateBack() {
    setFeedback(undefined);
    if (archiving) setArchiving(false);
    else if (draft) setDraft(undefined);
    else {
      setClosing(true);
      dispatch({ type: 'closeRewardManager' });
    }
  }

  function edit(item?: ManagedReward) {
    setFeedback(undefined);
    retry.current = undefined;
    setDraft({ id: item?.id ?? null, revision: item?.revision ?? 0, name: item?.name ?? '', emoji: item?.emoji ?? '🎁',
      description: item?.description ?? '', cost: String(item?.starCost ?? 10) });
  }

  function submit(action: Input<Command>, success: string) {
    if (inFlight.current || busy || manager.state !== 'ready' || stale) return;
    const payload = JSON.stringify(action);
    const id = retry.current?.payload === payload ? retry.current.id : crypto.randomUUID();
    retry.current = { payload, id };
    inFlight.current = true;
    setFeedback(undefined);
    setPending({ id, prior: result, success });
    dispatch({ ...action, requestId: id });
  }

  function decide(request: FamilyRewardRequest, decision: 'approve' | 'decline' | 'deliver') {
    const success = { approve: 'Pedido aprovado.', decline: 'Pedido recusado.', deliver: 'Entrega registrada.' };
    submit({ type: 'reviewReward', rewardId: request.id, rewardRequestId: request.requestId, decision }, success[decision]);
  }

  function save() {
    if (!draft) return;
    const { name, emoji, description, cost, id, revision } = draft;
    const starCost = Number(cost);
    let invalid: [string, string] | undefined;
    if (!name.trim() || [...name.trim()].length > 120) invalid = ['reward-name', 'Informe um nome de até 120 caracteres.'];
    else if (!Number.isSafeInteger(starCost) || starCost < 1 || starCost > 1000000)
      invalid = ['reward-cost', 'Escolha um custo inteiro de 1 a 1.000.000 de estrelas.'];
    else if (!emoji.trim() || [...emoji.trim()].length > 16) invalid = ['reward-emoji', 'Informe um ícone de até 16 caracteres.'];
    else if ([...description.trim()].length > 280) invalid = ['reward-description', 'Use até 280 caracteres na descrição.'];
    if (invalid) {
      setFeedback({ ok: false, text: invalid[1] });
      document.getElementById(invalid[0])?.focus();
      return;
    }
    submit({ type: 'saveReward', rewardId: id, revision, name: name.trim(), emoji: emoji.trim(),
      description: description.trim(), starCost }, 'Prêmio salvo.');
  }

  if (closing) return <main role="status" className="p-4 text-text-secondary">Voltando…</main>;
  const pendingRequests = manager.requests.filter(request => request.status === 'pending');
  const approvedRequests = manager.requests.filter(request => request.status === 'approved');
  const active = manager.items.filter(item => !item.archived);
  const archived = manager.items.filter(item => item.archived);
  return <main className="min-h-screen bg-galo-black safe-top safe-bottom">
    <header className="flex flex-wrap items-center gap-x-3 border-b border-card-border px-4 py-2">
      <button type="button" id="reward-back" className="min-h-11 text-text-secondary" disabled={busy} onClick={navigateBack}>← Voltar</button>
      <h1 className="text-lg font-bold focus:outline-none" ref={titleRef} tabIndex={-1}>{title}</h1>
      <button type="button" id="reward-lock" className="ml-auto min-h-11 text-sm font-semibold text-star-gold"
        onClick={() => { setClosing(true); dispatch({ type: 'closeTaskReview' }); }}>Voltar para o filho</button>
    </header>
    <div className="p-[min(1rem,4vw)]">
      {feedback && <p className={`mb-4 ${feedback.ok ? 'text-accent-green' : 'text-accent-red'}`}
        role={feedback.ok ? 'status' : 'alert'}>{feedback.text}</p>}
      {manager.state === 'loading' ? <p role="status">Carregando prêmios…</p>
        : manager.state === 'error' ? <>
          <p role="alert" className="mb-3 text-accent-red">{manager.message || 'Não foi possível carregar os prêmios.'}</p>
          <button type="button" className={secondary} onClick={() => dispatch({ type: 'loadRewardManager' })}>Tentar novamente</button>
        </> : draft ? <>
          {stale && <p role="alert" className="mb-4 text-accent-red">O prêmio mudou. Volte à lista para abrir a versão atual.</p>}
          {archiving ? <div className={card}>
            <p className="mb-4 break-words">Retirar “{draft.name}” do catálogo de prêmios?</p>
            <div className="flex flex-wrap gap-3">
              <button type="button" className={secondary} disabled={busy} onClick={navigateBack}>Cancelar</button>
              <button type="button" id="reward-confirm-archive" className={danger} disabled={busy || stale} onClick={() => {
                if (draft.id) submit({ type: 'archiveReward', rewardId: draft.id, revision: draft.revision }, 'Prêmio arquivado.');
              }}>Confirmar arquivamento</button>
            </div>
          </div> : <form noValidate onSubmit={event => { event.preventDefault(); save(); }}>
            <fieldset className="grid min-w-0 gap-4 text-sm text-text-secondary" disabled={busy || stale}>
              <label>Nome do prêmio
                <input id="reward-name" className={field} required value={draft.name} placeholder="Ex: Noite de cinema"
                  onChange={event => setDraft({ ...draft, name: event.target.value })} />
              </label>
              <label>Custo em estrelas
                <input id="reward-cost" className={field} type="number" inputMode="numeric" min="1" max="1000000" step="1"
                  required value={draft.cost} onChange={event => setDraft({ ...draft, cost: event.target.value })} />
              </label>
              <label>Emoji / Ícone
                <input id="reward-emoji" className={field} required value={draft.emoji}
                  onChange={event => setDraft({ ...draft, emoji: event.target.value })} />
              </label>
              <label>Descrição (opcional)
                <textarea id="reward-description" className={field} rows={2} value={draft.description}
                  onChange={event => setDraft({ ...draft, description: event.target.value })} />
              </label>
            </fieldset>
            <div className="mt-6 flex flex-wrap gap-3">
              <button type="button" className={`${secondary} flex-1`} disabled={busy} onClick={navigateBack}>Cancelar</button>
              <button type="submit" id="reward-save" className={`${primary} flex-1`} disabled={busy || stale}>{draft.id ? 'Salvar' : 'Criar prêmio'}</button>
            </div>
            {draft.id && <button type="button" id="reward-archive" className={`${danger} mt-4 w-full`}
              disabled={busy || stale} onClick={() => { setArchiving(true); setFeedback(undefined); }}>Arquivar prêmio</button>}
          </form>}
        </> : <>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <div role="group" aria-label="Gerenciar prêmios" className="flex max-w-full flex-wrap overflow-hidden rounded-xl border border-card-border bg-card-bg">
              {(['requests', 'catalog'] as const).map(key => <button key={key} type="button" id={`reward-${key}`} aria-pressed={section === key}
                className="min-h-11 px-4 py-2 text-sm font-semibold text-text-secondary aria-pressed:bg-star-gold aria-pressed:text-galo-black"
                disabled={busy} onClick={() => { setSection(key); setFeedback(undefined); }}>{key === 'requests' ? 'Pedidos' : 'Catálogo'}</button>)}
            </div>
            <button type="button" className="min-h-11 text-sm text-text-secondary underline" disabled={busy}
              onClick={() => { setFeedback(undefined); dispatch({ type: 'loadRewardManager' }); }}>Atualizar</button>
          </div>
          {section === 'catalog' ? <>
            <button type="button" id="reward-create" className={`${primary} mb-4 w-full`} disabled={busy} onClick={() => edit()}>+ Novo prêmio</button>
            <h2 className={heading}>Prêmios ativos ({active.length})</h2>
            {!active.length && <p className={`${card} text-text-secondary`}>Nenhum prêmio ativo.</p>}
            <ul className="grid grid-cols-1 gap-3">{active.map(item => <li key={item.id}>
              <button type="button" className="w-full rounded-xl text-left" data-reward-id={item.id} disabled={busy}
                aria-label={`Editar ${item.name}`} onClick={() => edit(item)}>{catalogCard(item)}</button>
            </li>)}</ul>
            {archived.length > 0 && <><h2 className={`${heading} mt-6`}>Prêmios arquivados ({archived.length})</h2>
              <ul className="grid grid-cols-1 gap-3">{archived.map(item => <li key={item.id}>{catalogCard(item)}</li>)}</ul></>}
          </> : <>
            <section className="mb-6">
              <h2 className={heading}>⏳ Aguardando aprovação ({pendingRequests.length})</h2>
              {!pendingRequests.length && <p className={`${card} text-text-secondary`}>Nenhum pedido para aprovar.</p>}
              <div className="grid gap-3">{pendingRequests.map(request => <ApprovalCard key={request.requestId} name={request.name}
                stars={request.starCost} icon={request.emoji || '🎁'} busy={busy} onApprove={() => decide(request, 'approve')}
                onReject={() => decide(request, 'decline')}>
                <p className="mt-3 border-t border-card-border pt-2 text-xs text-text-secondary">O custo sai do saldo ao aprovar.</p>
              </ApprovalCard>)}</div>
            </section>
            <section>
              <h2 className={heading}>🎁 Aguardando entrega ({approvedRequests.length})</h2>
              {!approvedRequests.length && <p className={`${card} text-text-secondary`}>Nenhum prêmio para entregar.</p>}
              <div className="grid gap-3">{approvedRequests.map(request => <article key={request.requestId} className={card}>
                <div className="flex flex-wrap items-center gap-3">
                  <span aria-hidden="true" className="text-2xl">{request.emoji || '🎁'}</span>
                  <div className="min-w-0 flex-1 basis-36">
                    <p className="break-words font-semibold">{request.name}</p>
                    <p className="text-sm text-star-gold">⭐ {request.starCost} {request.starCost === 1 ? 'estrela' : 'estrelas'}</p>
                  </div>
                  <button type="button" className={secondary} disabled={busy} aria-label={`Marcar ${request.name} como entregue`}
                    onClick={() => decide(request, 'deliver')}>Marcar como entregue</button>
                </div>
              </article>)}</div>
            </section>
          </>}
        </>}
      {busy && <p role="status" className="mt-3 text-text-secondary">Salvando…</p>}
    </div>
  </main>;
}
