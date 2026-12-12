import type { ClubMatch } from '../contract';
import { Crest } from './Crest';
import { Icon } from './Icon';
import { countdown, dayLabel, matchLabel, useMatchClock } from './matches';
import { capsText } from './styles';

export function MatchBoard({ games }: { games: ClubMatch[] }) {
  const { now, upcoming: [next, ...later] } = useMatchClock(games);
  if (!next) return <p className="text-sm font-bold text-mist">Aguardando a confirmação do próximo jogo.</p>;
  return (
    <section aria-label="Agenda do Galo" className="flex flex-col gap-3 rounded-3xl bg-surface p-[18px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className={`m-0 ${capsText} text-mist`}>Próximo jogo</h2>
        <span className="flex items-center gap-1 rounded-[10px] bg-gold/[.14] px-2 py-1 text-sm font-black text-gold">
          <Icon name="clock" size={16} />{countdown(next, now)}
        </span>
      </div>
      <div className="flex items-center gap-3">
        <Crest />
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <p className="text-xl font-black leading-6">{matchLabel(next)}</p>
          <p className="mt-1 text-sm font-bold text-mist">{next.competition} · {next.side === 'home' ? 'Em casa' : 'Fora'}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-extrabold">
        <Icon name="calendar" size={17} className="text-gold" />
        <time dateTime={`${next.date}T${next.time}:00-03:00`}>{dayLabel(next.date)} às {next.time}</time>
        <span className="text-mist [overflow-wrap:anywhere]">{next.venue}</span>
      </div>
      {later.length > 0 && <details className="group border-t border-chalk/10 pt-1">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between text-sm font-black text-gold">
          Ver calendário ({later.length + 1})
          <Icon name="chevron" size={18} className="group-open:rotate-90" />
        </summary>
        <ul className="flex list-none flex-col gap-3">
          {later.map(game => <li key={game.date + game.time} className="flex items-baseline gap-3 text-sm [overflow-wrap:anywhere]">
            <span className="shrink-0 font-extrabold text-gold">{dayLabel(game.date).slice(0, 5)}</span>
            <div className="flex min-w-0 flex-col">
              <strong>{matchLabel(game)} · {game.time}</strong>
              <span className="text-[.8125rem] text-mist">{[game.competition, game.venue].filter(Boolean).join(' · ')}</span>
            </div>
          </li>)}
        </ul>
      </details>}
      <p className="text-xs font-bold text-ash">Fonte: {next.source} · Horário de Brasília</p>
    </section>
  );
}
