import { useState } from 'react';
import type { FamilyPanel, OfficialAction, OfficialReview, PlayerProfile } from '../../contract';
import { Button } from '../Button';
import { Icon } from '../Icon';
import { StatusLine } from '../StatusLine';
import { inputField, labelText } from './styles';

const avatars = [
  ['⚽', 'Bola'], ['🐓', 'Galo'], ['⭐', 'Estrela'], ['🏆', 'Taça'], ['🦅', 'Águia'], ['🥅', 'Gol'],
];
type Dispatch = (action: OfficialAction) => void;

function PlayerForm({ player, disabled, saved, dispatch }: {
  player: PlayerProfile; disabled: boolean; saved: boolean; dispatch: Dispatch;
}) {
  const [name, setName] = useState(player.name);
  const [nickname, setNickname] = useState(player.nickname);
  const [avatar, setAvatar] = useState(player.avatar);
  const changed = player.name !== name.trim() || player.nickname !== nickname.trim() || player.avatar !== avatar;
  const first = nickname.trim() || name.trim().split(' ')[0];
  return <form className="flex flex-col gap-3" onSubmit={event => {
    event.preventDefault();
    if (!disabled && name.trim()) dispatch({
      type: 'savePlayer', name: name.trim(), nickname: nickname.trim(), avatar, revision: player.revision,
    });
  }}>
    <div className="flex items-center gap-3 rounded-2xl bg-gold/10 p-3">
      <span className="text-3xl" aria-hidden="true">{avatar}</span>
      <div className="min-w-0">
        <p className={labelText}>Na tela Hoje</p>
        <p className="text-lg font-black text-chalk [overflow-wrap:anywhere]">Oi, {first || 'craque'}!</p>
      </div>
    </div>
    <label className={labelText}>Nome da criança
      <input className={inputField + ' mt-1.5'} autoComplete="off" maxLength={80} value={name}
        disabled={disabled} required onChange={event => setName(event.target.value)} />
    </label>
    <label className={labelText}>Apelido (opcional)
      <input className={inputField + ' mt-1.5'} autoComplete="off" maxLength={24} value={nickname}
        disabled={disabled} placeholder="Como gosta de ser chamado?" onChange={event => setNickname(event.target.value)} />
    </label>
    <fieldset disabled={disabled}>
      <legend className={labelText}>Avatar</legend>
      <div className="mt-1.5 grid grid-cols-[repeat(auto-fit,minmax(44px,1fr))] gap-1">
        {avatars.map(([emoji, label]) => <button key={emoji} type="button" aria-pressed={avatar === emoji}
          className="min-h-11 rounded-xl bg-raised text-2xl aria-pressed:bg-gold/20 aria-pressed:ring-2 aria-pressed:ring-inset aria-pressed:ring-gold"
          aria-label={label} onClick={() => setAvatar(emoji)}>{emoji}</button>)}
      </div>
    </fieldset>
    <Button disabled={disabled || !name.trim() || (!changed && player.revision > 0)} type="submit">Salvar perfil</Button>
    {saved && !changed && <StatusLine tone="success">Perfil salvo.</StatusLine>}
  </form>;
}

function Members({ panel, disabled, dispatch }: { panel: FamilyPanel; disabled: boolean; dispatch: Dispatch }) {
  const [removing, setRemoving] = useState<string>();
  return <section className="flex flex-col gap-2 border-t border-white/10 pt-3">
    <div className="flex flex-wrap items-center justify-between">
      <h3 className="font-display font-extrabold text-chalk">Quem tem acesso</h3>
      <Button className="!px-1 !text-sm" variant="tertiary" size="sm" icon="refresh" disabled={disabled}
        onClick={() => { setRemoving(undefined); dispatch({ type: 'loadFamily' }); }}>Atualizar lista</Button>
    </div>
    {panel.result === 'removed' && <StatusLine tone="success">Acesso removido.</StatusLine>}
    {panel.members?.map(({ uid, owner, parent, email }) => {
      const label = email || `Conta •••${uid.slice(-6)}`;
      return <div key={uid} className="rounded-2xl bg-raised p-3">
        <p className={labelText}>{owner ? 'Você · titular' : parent ? 'Responsável' : 'Filho'}</p>
        <p className="text-sm font-bold text-chalk [overflow-wrap:anywhere]">{label}</p>
        {!owner && (removing !== uid ?
          <Button variant="tertiary" size="sm" className="!px-0 !text-sm !text-danger" disabled={disabled}
            onClick={() => setRemoving(uid)}>Remover acesso</Button> :
          <div className="mt-3 flex flex-col gap-2">
            <p className="text-sm text-mist">Essa conta perderá o acesso à família ao se conectar. O histórico será mantido.</p>
            <Button size="sm" variant="danger" disabled={disabled} onClick={() => {
              setRemoving(undefined);
              dispatch({ type: 'removeMember', uid });
            }}>Confirmar remoção</Button>
            <Button size="sm" variant="secondary" disabled={disabled} onClick={() => setRemoving(undefined)}>Cancelar</Button>
          </div>)}
      </div>;
    })}
  </section>;
}

export function FamilySettings({ review, childName, dispatch }: {
  review: OfficialReview; childName: string; dispatch: Dispatch;
}) {
  const panel = review.family;
  const disabled = Boolean(review.busy || review.status !== 'ready' || panel?.state === 'loading');
  const profile = panel?.player ?? { name: childName, nickname: '', avatar: '⚽', revision: 0 };
  return <details className="group rounded-2xl bg-surface px-4"
    onToggle={event => {
      if (event.currentTarget.open && !panel && !disabled) dispatch({ type: 'loadFamily' });
    }}>
    <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 py-2 text-[.9375rem] font-extrabold leading-5 text-chalk">
      <Icon name="trophy" size={22} className="shrink-0 text-gold" />
      <span className="min-w-0 flex-1">Perfil e família</span>
      <Icon name="chevron" size={20} className="shrink-0 text-ash group-open:rotate-90" />
    </summary>
    <div className="flex flex-col gap-4 pb-4">
      {panel?.state === 'loading' && <StatusLine>Atualizando família…</StatusLine>}
      {(!panel || panel.state === 'error') && <>
        {panel && <StatusLine tone="error">Não foi possível confirmar os dados da família. Atualize antes de tentar novamente.</StatusLine>}
        <Button variant="secondary" disabled={disabled} onClick={() => dispatch({ type: 'loadFamily' })}>Carregar família</Button>
      </>}
      {panel?.members && <>
        <PlayerForm key={profile.revision} player={profile} disabled={disabled} saved={panel.result === 'saved'} dispatch={dispatch} />
        <Members panel={panel} disabled={disabled} dispatch={dispatch} />
      </>}
    </div>
  </details>;
}
