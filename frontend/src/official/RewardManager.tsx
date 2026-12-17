import { backEvent } from './edition';
import { Starters } from './ui/parent/Starters';
import { useLayoutEffect, useRef, useState } from 'react';
import type { ClubMatch, FamilyRewardRequest, ManagedReward, OfficialAction, RewardFields, RewardManagerState } from './contract';
import { MatchIdeas } from './ui/parent/MatchIdeas';
import { dayLabel, matchLabel } from './ui/matches';
import { Button } from './ui/Button';
import { StatusLine } from './ui/StatusLine';
import { ApprovalCard, ItemSummary } from './ui/parent/ApprovalCard';
import { ConfirmCard, Field, FormActions } from './ui/parent/Form';
import { ManagerRow } from './ui/parent/ManagerRow';
import { EmptyCard, ManagerTopBar, ParentClosing, ParentPage, SectionTitle } from './ui/parent/ParentPage';
import { inputField, togglePill } from './ui/parent/styles';
import { isTerminalRewardStatus, terminalRewardLabels } from './ui/rewardStatus';

type Command = Extract<OfficialAction, { type: 'saveReward' | 'archiveReward' | 'reviewReward' }>;
type Input<T> = T extends Command ? Omit<T, 'requestId'> : never;
type Draft = Omit<RewardFields, 'starCost'> & { id: string | null; revision: number; cost: string; stock: string };
type Feedback = { ok: boolean; text: string };
const orderDate = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' });

function catalogRow(item: ManagedReward) {
  return { emoji: item.emoji, fallback: 'gift' as const, tile: 52 as const, name: item.name,
    description: item.description, stars: item.starCost, archived: item.archived,
    meta: item.stock === undefined ? 'Estoque ilimitado' : `${item.stock} em estoque` };
}

export function RewardManager({ games, manager, dispatch }: {
  games?: ClubMatch[];
  manager: RewardManagerState; dispatch: (action: OfficialAction) => void;
}) {
  const [section, setSection] = useState<'requests' | 'catalog'>('requests');
  const [draft, setDraft] = useState<Draft>();
  const [archiving, setArchiving] = useState(false);
  const [refunding, setRefunding] = useState<string>();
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
      setRefunding(undefined);
    }
  }

  useLayoutEffect(() => {
    // A local save can settle in one render, with no intermediate pending state.
    if (!pending) inFlight.current = false;
  }, [pending, result]);
  useLayoutEffect(() => { titleRef.current?.focus(); }, [title]);
  useLayoutEffect(() => {
    function back(event: Event) {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return;
      event.preventDefault();
      setClosing(true);
      dispatch({ type: 'closeTaskReview' });
    }
    window.addEventListener('keydown', back);
    window.addEventListener(backEvent, back);
    return () => {
      window.removeEventListener('keydown', back);
      window.removeEventListener(backEvent, back);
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
    setDraft({ matchDay: item?.matchDay, id: item?.id ?? null, revision: item?.revision ?? 0, name: item?.name ?? '', emoji: item?.emoji ?? '🎁',
      description: item?.description ?? '', cost: String(item?.starCost ?? 10), stock: item?.stock?.toString() ?? '' });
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

  function decide(request: FamilyRewardRequest, decision: Extract<Command, { type: 'reviewReward' }>['decision']) {
    const success = { approve: 'Pedido aprovado.', decline: 'Pedido recusado.', deliver: 'Entrega registrada.', refund: 'Estorno registrado.' };
    submit({ type: 'reviewReward', rewardId: request.id, rewardRequestId: request.requestId, decision }, success[decision]);
  }

  function save() {
    if (!draft) return;
    const { name, emoji, description, cost, id, revision } = draft;
    const starCost = Number(cost);
    const stock = draft.stock === '' ? null : Number(draft.stock);
    let invalid: [string, string] | undefined;
    if (!name.trim() || [...name.trim()].length > 120) invalid = ['reward-name', 'Informe um nome de até 120 caracteres.'];
    else if (!Number.isSafeInteger(starCost) || starCost < 1 || starCost > 1000000)
      invalid = ['reward-cost', 'Escolha um custo inteiro de 1 a 1.000.000 de estrelas.'];
    else if (stock !== null && (!Number.isSafeInteger(stock) || stock < 0 || stock > 1000000))
      invalid = ['reward-stock', 'Informe uma quantidade inteira de 0 a 1.000.000.'];
    else if (!emoji.trim() || [...emoji.trim()].length > 16) invalid = ['reward-emoji', 'Informe um ícone de até 16 caracteres.'];
    else if ([...description.trim()].length > 280) invalid = ['reward-description', 'Use até 280 caracteres na descrição.'];
    if (invalid) {
      setFeedback({ ok: false, text: invalid[1] });
      document.getElementById(invalid[0])?.focus();
      return;
    }
    submit({ type: 'saveReward', rewardId: id, revision, name: name.trim(), emoji: emoji.trim(),
      description: description.trim(), starCost, stock, ...(draft.matchDay ? {matchDay: draft.matchDay} : {}) }, 'Prêmio salvo.');
  }

  if (closing) return <ParentClosing>Voltando…</ParentClosing>;
  const pendingRequests = manager.requests.filter(request => request.status === 'pending');
  const approvedRequests = manager.requests.filter(request => request.status === 'approved');
  const terminalRequests = manager.requests.flatMap(request => isTerminalRewardStatus(request.status)
    ? [{ ...request, label: terminalRewardLabels[request.status] }] : []);
  const active = manager.items.filter(item => !item.archived);
  const archived = manager.items.filter(item => item.archived);
  return <ParentPage>
    <ManagerTopBar backId="reward-back" lockId="reward-lock" backDisabled={busy} onBack={navigateBack}
      onLock={() => { setClosing(true); dispatch({ type: 'closeTaskReview' }); }} title={title} headingRef={titleRef} />
    {feedback && <StatusLine tone={feedback.ok ? 'success' : 'error'} className="gs-rise">{feedback.text}</StatusLine>}
    {manager.state === 'loading' ? <StatusLine>Carregando prêmios…</StatusLine>
      : manager.state === 'error' ? <>
        <StatusLine tone="error">{manager.message || 'Não foi possível carregar os prêmios.'}</StatusLine>
        <Button variant="secondary" icon="refresh" className="self-start" onClick={() => dispatch({ type: 'loadRewardManager' })}>Tentar novamente</Button>
      </> : draft ? <>
        {stale && <StatusLine tone="error">O prêmio mudou. Volte à lista para abrir a versão atual.</StatusLine>}
        {archiving ? <ConfirmCard question={<>Retirar “{draft.name}” do catálogo de prêmios?</>}>
          <Button variant="secondary" disabled={busy} onClick={navigateBack}>Cancelar</Button>
          <Button variant="danger" id="reward-confirm-archive" disabled={busy || stale} onClick={() => {
            if (draft.id) submit({ type: 'archiveReward', rewardId: draft.id, revision: draft.revision }, 'Prêmio arquivado.');
          }}>Confirmar arquivamento</Button>
        </ConfirmCard> : <form noValidate className="flex flex-col gap-6" onSubmit={event => { event.preventDefault(); save(); }}>
          <fieldset className="grid min-w-0 gap-5" disabled={busy || stale}>
            {draft.matchDay && <p className="text-sm font-extrabold text-gold">
              ⚽ Aceita pedidos até {dayLabel(draft.matchDay)} (Brasília)
            </p>}
            <Field id="reward-name" label="Nome do prêmio">
              <input id="reward-name" className={inputField} required value={draft.name} placeholder="Ex: Noite de cinema"
                onChange={event => setDraft({ ...draft, name: event.target.value })} />
            </Field>
            <div className="flex flex-wrap items-start gap-3">
              <Field id="reward-emoji" label="Emoji / Ícone" className="shrink-0">
                <input id="reward-emoji" className={`${inputField} !w-[72px] !px-1 text-center !text-2xl`} required value={draft.emoji}
                  onChange={event => setDraft({ ...draft, emoji: event.target.value })} />
              </Field>
              <Field id="reward-cost" label="Custo em estrelas" className="grow basis-32">
                <input id="reward-cost" className={inputField} type="number" inputMode="numeric" min="1" max="1000000" step="1"
                  required value={draft.cost} onChange={event => setDraft({ ...draft, cost: event.target.value })} />
              </Field>
            </div>
            <Field id="reward-stock" label="Quantidade em estoque">
              <input id="reward-stock" className={inputField} type="number" inputMode="numeric" min="0" max="1000000" step="1"
                value={draft.stock} placeholder="Ilimitado" aria-describedby="reward-stock-help"
                onChange={event => setDraft({ ...draft, stock: event.target.value })} />
              <p id="reward-stock-help" className="m-0 text-[.8125rem] leading-[1.125rem] text-mist">
                Deixe em branco para estoque ilimitado.
              </p>
            </Field>
            <Field id="reward-description" label="Descrição (opcional)">
              <textarea id="reward-description" className={`${inputField} resize-y py-3`} rows={2} value={draft.description}
                onChange={event => setDraft({ ...draft, description: event.target.value })} />
            </Field>
          </fieldset>
          <div className="flex flex-col gap-4">
            <FormActions onCancel={navigateBack} cancelDisabled={busy}>
              <Button type="submit" id="reward-save" disabled={busy || stale}>{draft.id ? 'Salvar' : 'Criar prêmio'}</Button>
            </FormActions>
            {draft.id && <Button variant="danger" id="reward-archive" className="w-full"
              disabled={busy || stale} onClick={() => { setArchiving(true); setFeedback(undefined); }}>Arquivar prêmio</Button>}
          </div>
        </form>}
      </> : <>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div role="group" aria-label="Gerenciar prêmios" className="flex max-w-full flex-wrap gap-1 rounded-[26px] bg-surface p-1">
            {(['requests', 'catalog'] as const).map(key => <button key={key} type="button" id={`reward-${key}`} aria-pressed={section === key}
              className={`${togglePill} px-5 text-mist`}
              disabled={busy} onClick={() => { setSection(key); setFeedback(undefined); setRefunding(undefined); }}>{key === 'requests' ? 'Pedidos' : 'Catálogo'}</button>)}
          </div>
          <Button variant="tertiary" size="sm" icon="refresh" className="!px-1 !text-sm" disabled={busy}
            onClick={() => { setFeedback(undefined); dispatch({ type: 'loadRewardManager' }); }}>Atualizar</Button>
        </div>
        {section === 'catalog' ? <>
          <Button id="reward-create" icon="plus" className="w-full" disabled={busy} onClick={() => edit()}>Novo prêmio</Button>
          <MatchIdeas games={games} reward busy={busy} onDraft={(game, stadium) => {
            setFeedback(undefined);
            retry.current = undefined;
            setDraft({ id: null, revision: 0, matchDay: game.date, name: stadium ? 'Ir ao estádio' : 'Assistir ao jogo em família',
              emoji: stadium ? '🏟️' : '📺', cost: stadium ? '100' : '25', stock: '1',
              description: `${matchLabel(game)} · ${dayLabel(game.date)} às ${game.time} (Brasília)` });
          }} />
          <Starters kind="reward" busy={busy} names={manager.items.map(item => item.name)}
            choose={fields => {
              retry.current = undefined;
              setFeedback(undefined);
              setDraft({ ...fields, id: null, revision: 0, cost: String(fields.starCost), stock: '' });
          }} />
          <section className="flex flex-col gap-3">
            <SectionTitle>Prêmios ativos ({active.length})</SectionTitle>
            {!active.length && <EmptyCard>Nenhum prêmio ativo.</EmptyCard>}
            <ul className="grid grid-cols-1 gap-3">{active.map(item => <li key={item.id}>
              <ManagerRow {...catalogRow(item)} data-reward-id={item.id} disabled={busy}
                aria-label={`Editar ${item.name}`} onClick={() => edit(item)} />
            </li>)}</ul>
          </section>
          {archived.length > 0 && <section className="flex flex-col gap-3">
            <SectionTitle>Prêmios arquivados ({archived.length})</SectionTitle>
            <ul className="grid grid-cols-1 gap-3">{archived.map(item => <li key={item.id}><ManagerRow {...catalogRow(item)} /></li>)}</ul>
          </section>}
        </> : <>
          <section className="flex flex-col gap-3">
            <SectionTitle icon="clock">Aguardando aprovação ({pendingRequests.length})</SectionTitle>
            {!pendingRequests.length && <EmptyCard>Nenhum pedido para aprovar.</EmptyCard>}
            {pendingRequests.map(request => <ApprovalCard key={request.requestId} name={request.name}
              stars={request.starCost} emoji={request.emoji} fallback="gift" busy={busy} onApprove={() => decide(request, 'approve')}
              onReject={() => decide(request, 'decline')}>
              <p className="text-[.8125rem] leading-[1.125rem] text-ash">O custo sai do saldo ao aprovar.</p>
            </ApprovalCard>)}
          </section>
          <section className="flex flex-col gap-3">
            <SectionTitle icon="gift">Aguardando entrega ({approvedRequests.length})</SectionTitle>
            {!approvedRequests.length && <EmptyCard>Nenhum prêmio para entregar.</EmptyCard>}
            {approvedRequests.map(request => <article key={request.requestId} className="flex flex-col gap-3 rounded-[20px] bg-surface p-3.5">
              <ItemSummary emoji={request.emoji} fallback="gift" name={request.name} stars={request.starCost} />
              {refunding === request.requestId ? <ConfirmCard question={<>Estornar “{request.name}” e devolver as estrelas?</>}>
                <Button variant="secondary" disabled={busy} onClick={() => setRefunding(undefined)}>Cancelar</Button>
                <Button variant="danger" disabled={busy} onClick={() => decide(request, 'refund')}>Confirmar estorno</Button>
              </ConfirmCard> : <>
                <Button variant="secondary" size="sm" icon="check" className="w-full !min-h-12 !rounded-[14px]" disabled={busy}
                  aria-label={`Marcar ${request.name} como entregue`} onClick={() => decide(request, 'deliver')}>Marcar como entregue</Button>
                <Button variant="tertiary" size="sm" disabled={busy} aria-label={`Estornar ${request.name}`}
                  onClick={() => setRefunding(request.requestId)}>Estornar pedido</Button>
              </>}
            </article>)}
          </section>
          {terminalRequests.length > 0 && <section className="flex flex-col gap-3">
            <SectionTitle>Histórico de pedidos ({terminalRequests.length})</SectionTitle>
            {terminalRequests.map(request => <article key={request.requestId} className="flex flex-col gap-2 rounded-[20px] bg-surface p-3.5">
              <ItemSummary emoji={request.emoji} fallback="gift" name={request.name} stars={request.starCost} />
              <div className="flex flex-wrap gap-x-2 text-[.8125rem] leading-[1.125rem] text-mist">
                <span>{request.label}</span>
                {request.requestedAt && <time dateTime={request.requestedAt}>{orderDate.format(new Date(request.requestedAt))}</time>}
              </div>
            </article>)}
          </section>}
        </>}
      </>}
    {busy && <StatusLine>Salvando…</StatusLine>}
  </ParentPage>;
}
