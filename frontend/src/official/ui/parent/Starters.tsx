import type { RewardFields, RoutineTaskFields } from '../../contract';
import { Button } from '../Button';
import { Icon } from '../Icon';
import { capsText } from '../styles';
import { ManagerRow } from './ManagerRow';

const daily = [1, 2, 3, 4, 5, 6, 7];
const school = daily.slice(0, 5);
const tasks: (RoutineTaskFields & { period: string })[] = [
  { period: 'Manhã', emoji: '🛏️', name: 'Arrumar a cama', starValue: 1, weekdays: daily, startTime: '07:00' },
  { period: 'Escola', emoji: '🎒', name: 'Conferir a mochila', starValue: 2, weekdays: school, startTime: '07:30' },
  { period: 'Tarde', emoji: '✏️', name: 'Fazer a lição de casa', starValue: 3, weekdays: school, startTime: '16:00' },
  { period: 'Noite', emoji: '🪥', name: 'Escovar os dentes', starValue: 1, weekdays: daily, startTime: '20:00' },
];
const rewards: RewardFields[] = [
  { emoji: '⚽', name: 'Futebol em família', starCost: 10, description: 'Escolher o campo e montar os times.' },
  { emoji: '🍿', name: 'Sessão de cinema', starCost: 20, description: 'Escolher o filme para ver em família.' },
  { emoji: '🍕', name: 'Noite da pizza', starCost: 35, description: 'Escolher o sabor da pizza de sábado.' },
];

export function FirstRoutine({ open, waiting }: { open: () => void; waiting: boolean }) {
  return <section className="flex flex-col gap-4 rounded-3xl bg-surface p-5" aria-labelledby="first-title">
    <div className="flex items-center gap-2 text-gold"><Icon name="star" size={18} />
      <span className={capsText}>Início de temporada</span></div>
    <h2 id="first-title" className="text-2xl font-black leading-7">Vamos montar a rotina?</h2>
    <p className="font-semibold leading-snug text-mist">Escolham juntos uma tarefa e um prêmio. Cada tarefa aprovada rende estrelas.</p>
    <div className="flex items-center gap-3 rounded-2xl bg-raised p-3">
      <span className="text-3xl" aria-hidden="true">🎒</span>
      <div className="flex flex-col"><span className="font-extrabold">Conferir a mochila</span>
        <span className="text-sm font-bold text-mist">Exemplo · 2 estrelas</span></div>
    </div>
    <Button icon="lock" onClick={open} disabled={waiting}>Montar rotina</Button>
  </section>;
}

type Props = { names: string[]; busy: boolean } & (
  { kind: 'task'; choose: (fields: RoutineTaskFields) => void } |
  { kind: 'reward'; choose: (fields: RewardFields) => void }
);

export function Starters(props: Props) {
  const normalize = (name: string) => name.trim().toLocaleLowerCase('pt-BR');
  const used = new Set(props.names.map(normalize));
  const missing = ({ name }: { name: string }) => !used.has(normalize(name));
  const suggestions = props.kind === 'task'
    ? tasks.filter(missing).map(item => <ManagerRow key={item.name} name={item.name} emoji={item.emoji} fallback="today"
        meta={item.period + ' · ' + item.startTime + (item.weekdays === daily ? ' · Todo dia' : ' · Seg a sex')}
        stars={item.starValue} disabled={props.busy} onClick={() => props.choose(item)} />)
    : rewards.filter(missing).map(item => <ManagerRow key={item.name} name={item.name} emoji={item.emoji} fallback="gift"
        meta={item.description} stars={item.starCost} disabled={props.busy} onClick={() => props.choose(item)} />);
  if (!suggestions.length) return null;
  return <details className="group" open={!props.names.length}>
    <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 font-extrabold text-gold">
      <Icon name="star" size={18} />Sugestões para começar
      <Icon name="chevron" size={20} className="ml-auto group-open:rotate-90" />
    </summary>
    <p className="mb-3 text-sm font-semibold text-mist">Escolha uma ideia e ajuste os detalhes antes de salvar.</p>
    <div className="grid gap-2">{suggestions}</div>
  </details>;
}
