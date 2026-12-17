import { useEffect, useRef, useState } from 'react';
import { Button } from '../official/ui/Button';
import { Icon } from '../official/ui/Icon';
import { StatusLine } from '../official/ui/StatusLine';
import { TeamPicker } from './Football';
import { createFootball } from './football';
import { starterRoutine } from './routine';
import { pinAttempt, protectPin, type Family } from './storage';
import { Brand, Stadium } from './Brand';

export function Privacy() {
  return <details className="rc-info">
    <summary>Privacidade e dados</summary>
    <p>Um perfil por aparelho. Apelido, time, agenda, recados, rotina, prêmios, histórico e verificador do PIN ficam neste aparelho. Use um apelido e evite informações pessoais.</p>
    <p>A rotina funciona offline, sem conta nem anúncios. Ao escolher um time, o app consulta a agenda e as notícias do ge pela internet. O site recebe o endereço IP e a página do time solicitado. O perfil, o PIN e a rotina ficam no aparelho. Escolha Sem time para usar só a agenda da família. Não há sincronização do perfil nem cópia de segurança.</p>
    <p>Para apagar o perfil, abra Área dos pais → Perfil e privacidade. Sem o PIN, limpe os dados do app nos ajustes do Android. Isso apaga todo o progresso.</p>
    <p>Aplicativo independente, sem vínculo com os clubes citados. Os horários seguem Brasília.</p>
  </details>;
}

function Pin({ label, value, set, optional = false }: {
  label: string; value: string; set: (value: string) => void; optional?: boolean;
}) {
  return <label className="rc-field">{label}
    <input type="password" inputMode="numeric" pattern="[0-9]{6}" required={!optional} maxLength={6} value={value}
      placeholder="6 dígitos" autoComplete="off"
      onChange={e => set(e.target.value.replace(/\D/g, ''))} />
  </label>;
}

export function Setup({ family, onSave, cancel }: {
  family: Family | null; onSave: (value: Family | null) => void; cancel?: () => void;
}) {
  const [name, setName] = useState(family?.name || '');
  const [team, setTeam] = useState('neutral');
  const [pin, setPin] = useState('');
  const [repeat, setRepeat] = useState('');
  const [erase, setErase] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);

  async function submit() {
    if (!name.trim()) return setError('Escolha um apelido.');
    if (pin !== repeat) return setError('Os dois PINs precisam ser iguais.');
    setBusy(true);
    try {
      const credential = family && !pin ? family.pin : await protectPin(pin);
      if (active.current) onSave(family ? { ...family, name: name.trim(), pin: credential } : {
        version: 1, name: name.trim(), pin: credential, failures: 0, retryAfter: 0,
        football: createFootball(team), routine: starterRoutine(),
      });
    } catch {
      setError('Não foi possível salvar o perfil. Verifique o armazenamento e tente novamente.');
    } finally { setBusy(false); }
  }

  return <main className="rc-wrap">
    {family && cancel ? <Button variant="tertiary" icon="back" onClick={cancel} className="self-start !px-0">Voltar</Button> : <Brand />}
    <div>
      <p className="rc-kicker">Área dos pais</p>
      <h1 className="rc-title">{family ? 'Perfil e privacidade' : 'Quem vai jogar?'}</h1>
      {!family && <p className="rc-copy">Comecem com três tarefas e dois prêmios. Vocês podem mudar tudo depois.</p>}
    </div>
    <form className="rc-stack" onSubmit={e => { e.preventDefault(); void submit(); }}>
      <label className="rc-field">Apelido do craque
        <input value={name} required autoComplete="off" maxLength={24} placeholder="Ex. Duda" onChange={e => setName(e.target.value)} />
      </label>
      {!family && <>
        <TeamPicker value={team} onChange={setTeam} />
        <p className="rc-info">O app busca jogos e notícias do time no ge pela internet. Você pode desligar as notícias na área dos pais. Para usar só a agenda da família, escolha Sem time.</p>
      </>}
      <fieldset className="rc-stack rc-card">
        <legend className="sr-only">Proteção da área dos pais</legend>
        <div><h2 className="flex items-center gap-2 font-black"><Icon name="lock" size={20} /> PIN dos pais</h2>
          <p className="rc-copy">{family ? 'Deixe em branco para manter o PIN atual.' : 'Só os responsáveis devem saber o PIN. Guarde-o. Não há recuperação.'}</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Pin label={family ? 'Novo PIN' : 'Criar PIN'} value={pin} set={setPin} optional={!!family} />
          <Pin label="Repetir PIN" value={repeat} set={setRepeat} optional={!!family && !pin} />
        </div>
      </fieldset>
      {error && <StatusLine tone="error">{error}</StatusLine>}
      <Button type="submit" size="lg" disabled={busy}>{family ? 'Salvar perfil' : 'Criar rotina'}</Button>
    </form>
    {!family && <Button variant="tertiary" onClick={cancel}>Voltar</Button>}
    <Privacy />
    {family && (erase ? <section className="rc-stack rc-card">
      <h2>Apagar perfil, tarefas, prêmios e histórico?</h2>
      <p className="rc-copy">Não será possível desfazer.</p>
      <Button variant="secondary" onClick={() => setErase(false)}>Cancelar</Button>
      <Button variant="danger" onClick={() => {
        try { onSave(null); }
        catch { setError('Não foi possível apagar os dados. Abra o app novamente.'); setErase(false); }
      }}>Sim, apagar tudo</Button>
    </section> : <Button variant="danger" onClick={() => setErase(true)}>Apagar dados deste aparelho</Button>)}
  </main>;
}

export function Welcome({ start }: { start: () => void }) {
  return <main className="rc-wrap rc-welcome">
    <Stadium />
    <div>
      <h1>Rotina de <b>Craque</b></h1>
      <p className="rc-subtitle">Pequenas tarefas. Grandes conquistas.</p>
    </div>
    <div className="rc-card text-left">
      <p><Icon name="today" /> Complete as missões do dia.</p>
      <p><Icon name="star" /> Ganhe estrelas com a aprovação dos pais.</p>
      <p><Icon name="gift" /> Troque por prêmios em família.</p>
    </div>
    <Button size="lg" onClick={start}>Começar com um responsável <Icon name="chevron" size={18} /></Button>
    <p className="rc-copy">Sem conta. A rotina fica neste aparelho.</p>
    <Privacy />
  </main>;
}

export function Unlock({ family, cancel, onAttempt }: {
  family: Family; cancel: () => void; onAttempt: (next: Family, ok: boolean) => void;
}) {
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);

  async function verify() {
    if (busy) return;
    if (family.retryAfter > Date.now()) return setError('Muitas tentativas. Aguarde 30 segundos.');
    setBusy(true);
    try {
      const result = await protectPin(pin, family.pin.salt);
      if (!active.current || document.hidden) return;
      const ok = result.hash === family.pin.hash;
      const next = pinAttempt(family, ok, Date.now());
      onAttempt(next, ok);
      if (!ok) {
        setPin('');
        setError(next.retryAfter ? 'Muitas tentativas. Aguarde 30 segundos.' : 'PIN incorreto. Tente de novo.');
      }
    } catch { setError('Não foi possível verificar o PIN. Tente novamente.'); }
    finally { setBusy(false); }
  }

  return <main className="rc-wrap">
    <Button variant="tertiary" icon="back" onClick={cancel} className="self-start !px-0">Voltar para o filho</Button>
    <div><p className="rc-kicker">Só para responsáveis</p><h1 className="rc-title">Área dos pais</h1></div>
    <form className="rc-card rc-stack" onSubmit={e => { e.preventDefault(); void verify(); }}>
      <Pin label="PIN dos pais" value={pin} set={setPin} />
      {error && <StatusLine tone="error">{error}</StatusLine>}
      <Button disabled={busy} icon="lock" type="submit">Entrar</Button>
    </form>
    <Privacy />
  </main>;
}
