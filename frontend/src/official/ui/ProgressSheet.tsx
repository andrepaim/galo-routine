import { useState } from 'react';
import type { OfficialTask } from '../contract';
import { Button } from './Button';
import { Icon } from './Icon';
import { progressWeek, shortDate, weeklyTarget, type ProgressEntry, type ProgressResult } from './progress';
import { Sheet } from './Sheet';
import { StarAmount } from './StarAmount';
import { capsLabel } from './styles';

interface Props {
  page: number;
  result?: ProgressResult;
  tasks: OfficialTask[];
  balance: number;
  load: (page: number) => void;
  onClose: () => void;
}

const nav = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-raised text-chalk disabled:opacity-30';
const stamp = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit',
});

function Overview({ result, tasks }: { result: Extract<ProgressResult, { today: string }>; tasks: OfficialTask[] }) {
  const [weeksAgo, setWeeksAgo] = useState(0);
  const { today, days, truncatedThrough } = result;
  const week = progressWeek(today, days, weeksAgo, truncatedThrough);
  const { calendar, streak, active, earned, total, partial } = week;
  const approved = tasks.filter(task => task.status === 'done').length;
  const pending = tasks.filter(task => task.status === 'submitted').length;
  const badges = [
    { symbol: '⚽', title: 'Golaço', detail: '1 aprovação', won: total > 0 },
    { symbol: '🔥', title: 'Hat-trick', detail: '3 no mesmo dia', won: calendar.some(item => item.count >= 3) },
    { symbol: '🏆', title: 'Craque', detail: '5 dias ativos', won: active >= weeklyTarget },
  ];
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <section className="rounded-2xl bg-chalk p-3 text-pitch">
          <h3 className="font-extrabold">Meta de hoje</h3>
          <p className="font-score text-3xl font-bold">{tasks.length ? approved + '/' + tasks.length : 'Dia livre'}</p>
          <p className="text-sm font-bold text-chalk-ink">
            {pending ? pending + ' esperando o OK' : !tasks.length ? 'Hora de descansar' : approved === tasks.length ? 'Tudo aprovado!' : 'Tarefas aprovadas'}
          </p>
        </section>
        <section className="rounded-2xl bg-gold p-3 text-gold-ink">
          <h3 className="font-extrabold">Sequência</h3>
          <p className="font-score text-3xl font-bold">{streak}{week.streakLowerBound && '+'} {streak === 1 ? 'dia' : 'dias'}</p>
          <p className="text-sm font-bold">Com aprovação</p>
        </section>
      </div>
      <section className="flex flex-col gap-3 rounded-2xl bg-raised p-3">
        <div className="flex items-center justify-between gap-2">
          <button className={nav} aria-label="Semana anterior" disabled={!week.hasOlder} onClick={() => setWeeksAgo(weeksAgo + 1)}>
            <Icon name="back" />
          </button>
          <h3 className="text-center font-extrabold">
            {weeksAgo === 0 ? 'Esta semana' : 'Semana de ' + shortDate(calendar[0].day)}
            <span className="block text-sm text-mist">{shortDate(calendar[0].day)} a {shortDate(calendar[6].day)}</span>
          </h3>
          <button className={nav} aria-label="Próxima semana" disabled={!weeksAgo} onClick={() => setWeeksAgo(weeksAgo - 1)}>
            <Icon name="chevron" />
          </button>
        </div>
        <ol aria-label="Calendário de aprovações" className="grid grid-cols-7 gap-1 text-center">
          {calendar.map(item => (
            <li key={item.day} aria-current={item.day === today ? 'date' : undefined}>
              <span className="text-xs font-extrabold text-mist">{item.label}</span>
              <span aria-hidden="true" className={'mx-auto mt-1 flex aspect-square max-w-11 items-center justify-center rounded-full font-score text-lg font-bold ' +
                (item.count ? 'bg-gold text-gold-ink' : item.day === today ? 'border-2 border-gold text-gold' : 'bg-surface text-mist')}>
                {item.incomplete ? '?' : item.day > today ? '·' : item.count || '–'}
              </span>
              <span className="sr-only">{shortDate(item.day)} · {item.incomplete ? 'sem dados completos' :
                item.day > today ? 'ainda não chegou' : item.count + ' tarefas aprovadas'}</span>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap justify-between gap-2 font-extrabold">
          <span>{active >= weeklyTarget ? 'Meta batida · ' + active + ' dias' :
            active + (partial ? '+' : '') + ' de ' + weeklyTarget + ' dias ativos'}</span>
          <StarAmount value={earned} signed />
        </div>
        <p className="text-sm font-bold text-mist">Vale o dia da tarefa. Uma aprovação já marca um dia ativo.</p>
        {partial && <p className="text-sm font-bold text-gold">Semana parcial. O resumo mostra até 128 aprovações recentes.</p>}
      </section>
      <section>
        <h3 className={capsLabel}>Conquistas da semana</h3>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {badges.map(({ symbol, title, detail, won }) => (
            <div key={title} className={'flex min-w-0 flex-col items-center rounded-2xl border p-2 text-center [overflow-wrap:anywhere] ' +
              (won ? 'border-gold bg-gold/10' : 'border-transparent bg-raised')}>
              <span aria-hidden="true" className="flex h-9 items-center text-2xl">{won ? symbol : <Icon name="lock" size={20} className="text-ash" />}</span>
              <span className="sr-only">{won ? 'Conquistado' : partial ? 'Sem confirmação' : 'Bloqueado'}</span>
              <strong className="text-sm">{title}</strong>
              <span className="text-xs font-bold text-mist">{detail}</span>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

function History({ entries }: { entries: ProgressEntry[] }) {
  if (!entries.length) return <p role="status" className="rounded-2xl bg-raised p-4 font-bold">Ainda sem lançamentos. A primeira tarefa aprovada vai aparecer aqui.</p>;
  return (
    <ul aria-label="Movimentações" className="flex flex-col gap-2">
      {entries.map(({ type, stars, name, createdAt, day }, index) => {
        const kind = type === 'task' ? 'Tarefa aprovada' : type === 'reward' ? 'Prêmio aprovado' : 'Estorno';
        return (
          <li key={index} className="flex flex-wrap items-center gap-2 rounded-2xl bg-raised p-3">
            <div className="min-w-0 flex-1 basis-32 [overflow-wrap:anywhere]">
              <p className="font-extrabold">{name || kind}</p>
              <p className="text-sm font-bold text-mist">
                {name && kind}{day && (name ? ' · ' : '') + shortDate(day)}
                <time className="block" dateTime={new Date(createdAt).toISOString()}>{stamp.format(createdAt)}</time>
              </p>
            </div>
            <StarAmount signed value={type === 'reward' ? -stars : stars} size={22} />
          </li>
        );
      })}
    </ul>
  );
}

export function ProgressSheet({ result, page, tasks, balance, load, onClose }: Props) {
  return (
    <Sheet label="Meu progresso" onClose={onClose} className="flex flex-col gap-4 px-4">
      <header className="flex flex-wrap items-center gap-2">
        <h2 className="flex-1 font-display text-2xl font-black">Meu progresso</h2>
        <StarAmount value={balance} size={22} />
        <button className={nav} aria-label="Fechar" onClick={onClose}><Icon name="close" /></button>
      </header>
      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-pitch p-1">
        {['Metas', 'Extrato'].map((label, index) => (
          <button key={label} type="button" aria-pressed={index === Math.min(page, 1)} onClick={() => load(index)}
            className="min-h-11 rounded-xl font-extrabold text-mist aria-pressed:bg-chalk aria-pressed:text-pitch">{label}</button>
        ))}
      </div>
      {!result ? <p role="status" className="py-6 text-center font-bold text-mist">Carregando…</p>
        : result.status === 'error' ? (
          <>
            <p role="alert">Não foi possível carregar seu progresso.</p>
            <Button onClick={() => load(page)}>Tentar novamente</Button>
          </>
        ) : 'days' in result ? <Overview result={result} tasks={tasks} /> : (
          <>
            <History entries={result.entries} />
            {(page > 1 || result.more) && (
              <div className="flex items-center justify-between gap-2">
                <Button size="sm" variant="secondary" icon="back" disabled={page === 1} onClick={() => load(page - 1)}>Novos</Button>
                <span className={capsLabel}>Pág. {page}</span>
                <Button size="sm" variant="secondary" disabled={!result.more} onClick={() => load(page + 1)}>Antigos</Button>
              </div>
            )}
          </>
        )}
    </Sheet>
  );
}
