import { useState } from 'react';
import type { OfficialAction, OfficialReview } from '../../contract';
import { Icon } from '../Icon';
import { Button } from '../Button';
import { StatusLine } from '../StatusLine';
import { inputField, togglePill } from './styles';

export function FamilyInvite({ review, dispatch }: {
  review: OfficialReview;
  dispatch: (action: OfficialAction) => void;
}) {
  const [email, setEmail] = useState('');
  const [parent, setParent] = useState(false);
  const [sent, setSent] = useState<{ requestId: string; cancel: boolean }>();
  const result = sent && review.inviteResult?.requestId === sent.requestId ? review.inviteResult : undefined;
  const pending = Boolean(sent && !result);
  const busy = pending || review.busy || review.status !== 'ready';
  const address = email.trim().toLowerCase();
  const valid = /^[^@/\s]+@[^@/\s]+\.[^@/\s]+$/.test(address) && address.length <= 254;

  function submit(cancel: boolean) {
    if (!valid || busy) return;
    const requestId = crypto.randomUUID();
    setSent({ requestId, cancel });
    dispatch({ type: 'invite', email: address, parent: !cancel && parent, cancel, requestId });
  }

  return <details className="group rounded-2xl bg-surface px-4">
    <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 py-2 text-[.9375rem] font-extrabold leading-5 text-chalk">
      <Icon name="invite" size={22} className="shrink-0 text-gold" />
      <span className="min-w-0 flex-1">Convidar para a família</span>
      <Icon name="chevron" size={20} className="shrink-0 text-ash group-open:rotate-90" />
    </summary>
    <div className="flex flex-col gap-3 pb-3">
      <p className="text-sm text-mist">O convite aparece no Galo Stars por 24 horas. Avise a pessoa para entrar com a conta indicada.</p>
      <label className="flex flex-col gap-2 text-sm font-bold text-chalk">E-mail da Conta do Google
        <input className={inputField} type="email" autoCapitalize="none" autoComplete="off" spellCheck={false}
          maxLength={254} value={email} disabled={busy}
          onChange={event => { setEmail(event.target.value); setParent(false); setSent(undefined); }} />
      </label>
      <div className="flex flex-wrap gap-2">
        {['Filho', 'Responsável'].map((label, index) => (
          <button key={label} type="button" className={`${togglePill} bg-raised text-chalk`} disabled={busy}
            aria-pressed={parent === Boolean(index)}
            onClick={() => { setParent(Boolean(index)); setSent(undefined); }}>{label}</button>
        ))}
      </div>
      <p className="text-sm text-mist">{parent
        ? 'Poderá editar a rotina e os prêmios, aprovar tarefas e autorizar resgates.'
        : 'Poderá ver a rotina da família, concluir tarefas e pedir prêmios.'}</p>
      <Button disabled={!valid || busy} onClick={() => submit(false)}>Criar convite</Button>
      <Button variant="tertiary" disabled={!valid || busy} onClick={() => submit(true)}>Cancelar convite</Button>
      {pending && <StatusLine>Salvando…</StatusLine>}
      {result && <StatusLine tone={result.ok ? 'success' : 'error'}>
        {!result.ok ? 'Não foi possível atualizar o convite. Confira a conta e tente novamente.'
          : sent?.cancel ? 'Convite cancelado.' : 'Convite criado. A pessoa tem 24 horas para aceitar no aplicativo.'}
      </StatusLine>}
    </div>
  </details>;
}
