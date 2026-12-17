import { useTeamTheme } from './useTeamTheme';
import { useRef, useState, type FormEvent } from 'react';
import { familyDate } from '../lib/utils/time';
import { Icon } from '../official/ui/Icon';
import {
  countdown, createFootball, fixtureError, kickoff, quiz, teams, upcoming,
  type Fixture, type FootballData,
} from './football';
import { recentStories } from './news';
import type { ScheduleState, NewsState } from './useTeamFeed';
import './football.css';

const zone = 'America/Sao_Paulo';
const matchDate = new Intl.DateTimeFormat('pt-BR', { timeZone: zone, weekday: 'short', day: 'numeric', month: 'short' });
const blank: Fixture = { opponent: '', date: '', time: '' };

function Jersey({ team }: { team: typeof teams[number] }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 88 80" className="ft-jersey">
      <path fill={team.primary} stroke="#eee" strokeWidth="2" strokeLinejoin="round"
        d="M30 5 Q44 13 58 5L74 11 85 31 69 39 64 31V73Q44 79 24 73V31L19 39 3 31 14 11Z" />
      <path fill={team.secondary} d="M27 7Q44 14 61 7Q56 22 44 23Q32 22 27 7ZM6 26L21 34 19 38 4 30ZM82 26L67 34 69 38 84 30Z" />
      {team.id === 'atletico'
        ? <path fill={team.secondary} d="M31 12H38V74H31Z M50 12H57V74H50Z" />
        : <path fill={team.secondary} opacity=".9" d="M24 33L44 40 64 33V43L44 50 24 43Z" />}
      <path stroke="#000" strokeOpacity=".12" strokeWidth="2" fill="none" d="M24 31L27 19M64 31L61 19M25 68Q44 74 63 68" />
    </svg>
  );
}

export function TeamPicker({ value, onChange }: { value: string; onChange: (team: string) => void }) {
  useTeamTheme(value);
  return (
    <div role="group" aria-label="Time do coração" className="ft-picker">
      <p className="ft-kicker">Time do coração</p>
      {teams.map(team => (
        <button key={team.id} type="button" aria-pressed={team.id === value} onClick={() => onChange(team.id)}>
          <Jersey team={team} />
          {team.name}
          {team.id === value && <Icon name="check" size={16} />}
        </button>
      ))}
    </div>
  );
}

function Quiz({ now }: { now: Date }) {
  const [position, setPosition] = useState(() => Number(familyDate(now, zone).slice(-2)) % quiz.length);
  const [answer, setAnswer] = useState<number>();
  const item = quiz[position];
  const heading = useRef<HTMLHeadingElement>(null);
  const answered = answer !== undefined;
  return (
    <section className="ft-card ft-quiz">
      <h3 className="ft-kicker" tabIndex={-1} ref={heading}>
        <Icon name="star" size={18} /> Desafio de craque
      </h3>
      <p className="ft-question">{item.question}</p>
      {item.options.map((text, index) => (
        <button type="button" key={text} className="ft-option" disabled={answered}
          data-result={answered && index === item.correct ? 'right' : answer === index ? 'wrong' : undefined}
          onClick={() => setAnswer(index)}>
          <span aria-hidden="true">{'ABC'[index]}</span>{text}
          {answered && index === item.correct && <Icon name="check" size={20} />}
        </button>
      ))}
      <div role="status">
        {answered && <p className="ft-hint">
          <strong>{answer === item.correct ? 'Golaço! ' : `Quase! A resposta é “${item.options[item.correct]}”. `}</strong>
          {item.explanation}
        </p>}
      </div>
      {answered && <button type="button" className="ft-primary" onClick={() => {
        setPosition((position + 1) % quiz.length);
        setAnswer(undefined);
        heading.current?.focus();
      }}>Próxima pergunta <Icon name="chevron" size={18} /></button>}
    </section>
  );
}

const updatedDate = new Intl.DateTimeFormat('pt-BR', { timeZone: zone, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

function SyncStatus({ schedule }: { schedule: ScheduleState }) {
  const { status, updated, refresh } = schedule;
  return <div className="ft-sync">
    <div className="ft-hint" aria-live="polite">
      <p>Agenda do ge · Brasília</p>
      {status === 'loading' && <p>Atualizando jogos…</p>}
      {status === 'error' && <p>Não foi possível atualizar.</p>}
      {updated > 0 && <p>Última atualização em {updatedDate.format(updated)}</p>}
    </div>
    <button type="button" disabled={status === 'loading'} onClick={refresh} aria-label="Atualizar jogos">
      <Icon name="refresh" size={20} />
    </button>
  </div>;
}

function TeamHeadlines({ news, now }: { news: NewsState; now: Date }) {
  const [selected, select] = useState('');
  const stories = recentStories(news.stories, now.getTime());
  const index = Math.max(0, stories.findIndex(item => item.title === selected));
  const story = stories[index];
  return <section aria-label="Notícias do time" className="ft-card ft-news">
    <div className="rc-row">
      <h3 className="ft-kicker"><Icon name="news" size={18} /> Notícias do time</h3>
      <button type="button" aria-label="Atualizar notícias" disabled={news.status === 'loading'} onClick={news.refresh}>
        <Icon name="refresh" size={19} />
      </button>
    </div>
    {story && <article aria-live="polite">
      <p className="ft-hint">ge · <time dateTime={new Date(story.published).toISOString()}>{updatedDate.format(story.published)}</time></p>
      <h4>{story.title}</h4>
      {story.summary && <p className="rc-copy">{story.summary}</p>}
    </article>}
    {stories.length > 1 && <div className="rc-row ft-more">
      <span className="ft-hint">{index + 1} de {stories.length}</span>
      <button type="button" onClick={() => select(stories[(index + 1) % stories.length].title)}>
        Próxima manchete <Icon name="chevron" size={16} />
      </button>
    </div>}
    {news.status === 'loading' && !story && <p className="ft-hint">Buscando notícias…</p>}
    {news.status === 'ready' && !story && <p className="ft-hint">Nenhuma notícia recente.</p>}
    {news.status === 'error' && <p className="ft-hint">Notícias indisponíveis agora.
      {story && ' Mostrando a edição salva em ' + updatedDate.format(news.updated) + '.'}</p>}
  </section>;
}

function Match({ game }: { game: Fixture }) {
  const when = game.time ? new Date(kickoff(game)) : new Date(game.date + 'T12:00:00-03:00');
  return (
    <div className="ft-match">
      <strong>Contra {game.opponent}</strong>
      <time dateTime={game.time ? when.toISOString() : game.date}>
        {matchDate.format(when)} · {game.time || 'Horário a definir'}
      </time>
      <p className="ft-hint">{game.listing
        ? [game.listing.competition, game.listing.side === 'home' ? 'Em casa' : 'Fora', game.listing.venue].filter(Boolean).join(' · ')
        : 'Agenda da família · Horário de Brasília'}</p>
    </div>
  );
}

function moreGames(games: Fixture[]) {
  return games.map(game => <Match key={[game.date, game.time, game.opponent].join(':')} game={game} />);
}

export function Football({ data, now, schedule, news }: { data: FootballData; now: Date; schedule?: ScheduleState; news?: NewsState }) {
  const club = teams.find(team => team.id === data.team) ?? teams[0];
  const [next, ...rest] = upcoming(data.matches, now);
  return (
    <>
      <section className="ft-card ft-team">
        <div className="ft-identity">
          <div>
            <p className="ft-kicker">{club.id === 'neutral' ? 'Minha torcida' : 'Time do coração'}</p>
            <h2>{club.id === 'neutral' ? 'Time da família' : club.name}</h2>
          </div>
          <Jersey team={club} />
        </div>
        {next ? <>
          <h3 className="ft-kicker">
            <Icon name="calendar" size={18} /> Próximo jogo
            {next.time && <span className="ft-timer"><Icon name="clock" size={16} /> {countdown(next, now)}</span>}
          </h3>
          <Match game={next} />
          {rest.length > 0 && <details>
            <summary>Mais jogos ({rest.length})</summary>
            {moreGames(rest)}
          </details>}
        </> : schedule ? (schedule.status === 'ready' && <p className="ft-hint">Nenhum próximo jogo publicado.</p>)
          : <p className="ft-hint">Peça a um responsável para marcar o próximo jogo e acompanhar a contagem regressiva.</p>}
        {schedule && <SyncStatus schedule={schedule} />}
      </section>
      {data.bulletin && <section className="ft-card">
        <h3 className="ft-kicker"><Icon name="news" size={18} /> Notícia da família</h3>
        <p className="ft-bulletin">{data.bulletin}</p>
      </section>}
      {news && <TeamHeadlines news={news} key={news.team} now={now} />}
      <Quiz now={now} />
    </>
  );
}

export function FootballEditor({ data, onSave, onCancel, schedule }: {
  schedule?: ScheduleState;
  data: FootballData;
  onSave: (data: FootballData) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(() => ({ ...data, matches: upcoming(data.matches, new Date()) }));
  const [newsEnabled, setNewsEnabled] = useState(data.newsEnabled !== false);
  const [game, setGame] = useState(blank);
  const [error, setError] = useState('');
  const errorRef = useRef<HTMLParagraphElement>(null);
  const [today] = useState(() => familyDate(new Date(), zone));
  function resetGame() {
    setGame(blank);
    setError('');
  }

  function save(addOnly: boolean) {
    const now = new Date();
    const matches = upcoming(draft.matches, now);
    if (addOnly || game.date || game.time || game.opponent.trim()) {
      const problem = fixtureError(game, matches, now);
      if (problem) {
        setError(problem);
        errorRef.current?.focus();
        return;
      }
      matches.push({ ...game, opponent: game.opponent.trim() });
    }
    const result = { ...draft, matches: upcoming(matches, now), bulletin: draft.bulletin.trim() };
    if (addOnly) {
      setDraft(result);
      resetGame();
    } else onSave(!newsEnabled || data.newsEnabled !== undefined ? { ...result, newsEnabled } : result);
  }

  return (
    <form className="ft-editor" aria-label="Time e agenda" onSubmit={(event: FormEvent) => {
      event.preventDefault();
      save(false);
    }}>
      <TeamPicker value={draft.team} onChange={team => {
        if (team === draft.team) return;
        resetGame();
        setDraft(team === data.team ? { ...data, matches: upcoming(data.matches, new Date()) } : createFootball(team));
      }} />
      {(data.matches.length > 0 || data.bulletin || draft.bulletin || draft.matches.length > 0) && <p className="ft-hint">
        Salvar outro time apaga a agenda e a notícia do time anterior.
      </p>}
      {draft.team !== 'neutral' && <section className="ft-card">
        <label className="ft-news-toggle">
          <input type="checkbox" checked={newsEnabled} onChange={e => setNewsEnabled(e.target.checked)} />
          Notícias automáticas do time
        </label>
        <p className="ft-hint">Manchetes e resumos do ge, sem links externos. O conteúdo vem da imprensa e pode incluir assuntos sensíveis. Desligar mantém a agenda e os recados da família.</p>
      </section>}
      {draft.team !== 'neutral' && <section className="ft-card ft-team">
        <h2 className="ft-kicker"><Icon name="calendar" size={18} /> Agenda automática</h2>
        {schedule && schedule.team === draft.team ? <>
          <SyncStatus schedule={schedule} />
          <details><summary>Ver jogos do time</summary>{moreGames(upcoming(schedule.matches, new Date()))}</details>
        </> : <p className="ft-hint">Salve o time para buscar os próximos jogos no ge.</p>}
      </section>}
      <section className="ft-card">
        <h2 className="ft-kicker"><Icon name="calendar" size={18} /> Agenda da família</h2>
        <p className="ft-hint">Opcional. Adicione jogos no horário de Brasília. Sua escolha tem prioridade se o jogo também estiver na agenda automática.</p>
        {draft.matches.map(match => (
          <div className="ft-row" key={kickoff(match)}>
            <Match game={match} />
            <button type="button" aria-label={`Remover jogo contra ${match.opponent} em ${match.date}`}
              onClick={() => {
                setDraft({ ...draft, matches: draft.matches.filter(item => item !== match) });
                setError('');
              }}><Icon name="close" size={20} /></button>
          </div>
        ))}
        <label>Adversário
          <input value={game.opponent} maxLength={48} placeholder="Nome do outro time"
            onChange={e => setGame({ ...game, opponent: e.target.value })} />
        </label>
        <div className="ft-fields">
          <label>Data do jogo
            <input type="date" value={game.date} min={today} max="9999-12-31"
              onChange={e => setGame({ ...game, date: e.target.value })} />
          </label>
          <label>Hora do jogo
            <input type="time" value={game.time} onChange={e => setGame({ ...game, time: e.target.value })} />
          </label>
        </div>
        <p role="alert" tabIndex={-1} ref={errorRef}>{error}</p>
        <button type="button" className="ft-outline" onClick={() => save(true)}>
          <Icon name="plus" size={18} /> Adicionar jogo
        </button>
      </section>
      <section className="ft-card">
        <label>Notícia da família
          <textarea maxLength={240} rows={3} value={draft.bulletin} placeholder="Ex. Vamos assistir ao jogo no sábado!"
            onChange={e => setDraft({ ...draft, bulletin: e.target.value })} />
        </label>
        <p className="ft-hint">A mensagem aparece em Meu time. Deixe em branco para apagar.</p>
      </section>
      <button type="submit" className="ft-primary">Salvar alterações</button>
      <button type="button" className="ft-outline" onClick={onCancel}>Cancelar</button>
    </form>
  );
}
