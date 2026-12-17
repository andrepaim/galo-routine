import { backEvent } from '../official/edition';
import { useEffect, useState } from 'react';
import type { OfficialAction, OfficialTask } from '../official/contract';
import { Icon } from '../official/ui/Icon';
import { Button } from '../official/ui/Button';
import { TaskRow } from '../official/ui/TaskRow';
import { TaskConfirmSheet, TaskWithdrawSheet } from '../official/ui/TaskConfirmSheet';
import { ProgressSheet } from '../official/ui/ProgressSheet';
import { RewardsTab } from '../official/ui/RewardsTab';
import { Sheet } from '../official/ui/Sheet';
import { StarAmount } from '../official/ui/StarAmount';
import { StatusLine } from '../official/ui/StatusLine';
import { Ball, Brand } from './Brand';
import { Football } from './Football';
import type { ScheduleState, NewsState } from './useTeamFeed';
import { teams, upcoming, countdown, type Fixture } from './football';
import type { Family } from './storage';
import type { RoutineView } from './routine';

const tabs = [
  { title: 'Hoje', icon: 'today' },
  { title: 'Prêmios', icon: 'gift' },
  { title: 'Meu time', icon: 'trophy' },
] as const;
const date = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'long', day: 'numeric', month: 'long' });
const ranks = ['Base', 'Promessa', 'Titular', 'Capitão', 'Craque', 'Lenda'];

function Score({ view, family, show }: { view: RoutineView; family: Family; show: () => void }) {
  const finished = view.tasks.filter(t => t.status === 'done' || t.status === 'submitted').length;
  const total = view.tasks.length;
  const approved = view.days.reduce((sum, day) => sum + day.count, 0);
  const rank = Math.min(ranks.length - 1, Math.floor(approved / 10));
  const team = teams.find(t => t.id === family.football.team) ?? teams[0];
  return <button className="rc-score" onClick={show}>
    <span className="rc-sash" style={{ background: 'linear-gradient(90deg,' + team.primary + ' 50%,' + team.secondary + ' 50%)' }} />
    <span className="rc-kicker">Placar de hoje</span>
    <span className="rc-points">{total ? finished + ' / ' + total : 'Folga'} <small>{total > 0 && (finished === 1 ? 'missão feita' : 'missões feitas')}</small></span>
    <span className="rc-track"><span style={{ width: (total ? finished / total * 100 : 0) + '%' }} /></span>
    <span className="rc-rank"><Icon name="trophy" size={18} />{ranks[rank]} · {rank === ranks.length - 1
      ? 'Nível máximo' : (10 - approved % 10) + (approved % 10 === 9 ? ' aprovação' : ' aprovações') + ' para subir'}<Icon className="ml-auto" name="chevron" size={16} /></span>
  </button>;
}

interface Props {
  matches: Fixture[]; schedule?: ScheduleState; news?: NewsState;
  family: Family; view: RoutineView; day: string; now: Date;
  openParents: () => void;
  act: (action: OfficialAction) => void;
}

export function Child({ family, matches, schedule, news, view, day, now, openParents, act }: Props) {
  const [tab, select] = useState(0);
  const [task, pick] = useState<OfficialTask>();
  const [cheer, celebrate] = useState(false);
  const [page, progress] = useState<number>();
  const [error, setError] = useState('');
  const [match] = upcoming(matches, now);
  const next = view.tasks.find(t => t.status === 'pending');
  const totalPending = view.pending.length + view.rewardManager.requests.filter(r => r.status === 'pending').length;

  function openTeamSection(selector: string) {
    celebrate(false);
    navigate(2);
    requestAnimationFrame(() => document.querySelector(selector)?.scrollIntoView({ block: 'start' }));
  }

  function navigate(index: number) {
    select(index);
    setError('');
    window.scrollTo(0, 0);
  }
  useEffect(() => {
    function back(event: Event) {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return;
      if (task) pick(undefined);
      else if (cheer) celebrate(false);
      else if (page !== undefined) progress(undefined);
      else if (tab) navigate(0);
      else return;
      event.preventDefault();
    }
    window.addEventListener(backEvent, back);
    window.addEventListener('keydown', back);
    return () => {
      window.removeEventListener(backEvent, back);
      window.removeEventListener('keydown', back);
    };
  }, [task, cheer, page, tab]);

  function submit(action: OfficialAction) {
    pick(undefined);
    try {
      act(action);
      setError('');
      if (action.type === 'completeTask') celebrate(true);
    } catch (e) { setError((e as Error).message); }
  }

  return <>
    <div inert={!!task || cheer || page !== undefined}>
      <main className="rc-wrap rc-child">
        <header className="rc-row">
          <Brand />
          <button onClick={openParents} className="rc-lock" aria-label="Área dos pais"><Icon name="lock" size={18} /> Pais
            {totalPending > 0 && <b>{totalPending}</b>}
          </button>
        </header>
        <div className="rc-row">
          <div className="min-w-0">
            {!tab && <p className="rc-kicker">{date.format(now)}</p>}
            <h1 className="rc-title">{tab ? tabs[tab].title : 'Oi, ' + family.name + '!'}</h1>
          </div>
          <button className="rc-balance" aria-label={'Meu progresso, saldo de ' + view.balance + (view.balance === 1 ? ' estrela' : ' estrelas')} onClick={() => progress(0)}>
            <StarAmount value={view.balance} size={23} /><Icon name="chevron" size={16} />
          </button>
        </div>
        {error && <StatusLine tone="error">{error}</StatusLine>}
        {tab === 0 && <>
          <Score family={family} view={view} show={() => progress(0)} />
          <div className="rc-row">
            <h2 className="text-lg font-black">Missões do dia</h2>
            <button className="rc-link" onClick={() => progress(0)}>Meu progresso</button>
          </div>
          {view.tasks.length ? <ul className="rc-tasks">
            {view.tasks.map(item => <li key={item.id}>
              <TaskRow task={item} busy={false} next={item === next} onPick={pick} onWithdraw={pick} />
            </li>)}
          </ul> : <p className="rc-copy">Dia livre! Um responsável pode criar missões na área dos pais.</p>}
          {match && <button className="rc-row rc-card text-left" onClick={() => navigate(2)}>
            <Icon name="calendar" className="text-gold shrink-0" />
            <span className="flex-1 break-words min-w-0">Jogo contra {match.opponent} {match.time ? 'em ' + countdown(match, now) : '· ' + match.date.slice(5).split('-').reverse().join('/') + ' · Horário a definir'}</span>
            <Icon name="chevron" className="shrink-0" />
          </button>}
        </>}
        {tab === 1 && <>
          <p className="rc-copy">Escolha um prêmio. As estrelas só saem do seu saldo quando um responsável aprovar o pedido.</p>
          <RewardsTab rewards={view.rewards} status="ready" starBalance={view.balance} redeeming={false}
            onRedeem={reward => submit({ type: 'requestReward', rewardId: reward.id, requestId: crypto.randomUUID() })} />
        </>}
        {tab === 2 && <Football data={{ ...family.football, matches }} now={now} schedule={schedule} news={news} />}
      </main>
      <nav className="rc-nav" aria-label="Menu principal">
        {tabs.map(({ title, icon }, index) => <button key={title} aria-current={tab === index ? 'page' : undefined}
          onClick={() => navigate(index)}><Icon name={icon} size={23} />{title}</button>)}
      </nav>
    </div>
    {task && (task.withdrawal ? <TaskWithdrawSheet task={task} busy={false} onCancel={() => pick(undefined)}
      onConfirm={() => task.withdrawal && submit({ type: 'withdrawTask', taskId: task.id, ...task.withdrawal, requestId: crypto.randomUUID() })} />
      : <TaskConfirmSheet task={task} busy={false} onCancel={() => pick(undefined)}
        onConfirm={() => submit({ type: 'completeTask', taskId: task.id, day, expectedName: task.name,
          expectedRevision: task.revision, expectedStars: task.starValue, requestId: crypto.randomUUID() })} />)}
    {cheer && <Sheet label="Golaço!" onClose={() => celebrate(false)} className="rc-cheer">
      <Ball size={110} />
      <h2 className="rc-title">Golaço!</h2>
      <p>{view.tasks.every(t => t.status === 'done' || t.status === 'submitted') ? 'Todas as missões enviadas!' : 'Missão enviada!'}</p>
      <p className="rc-copy">As estrelas chegam depois da aprovação dos pais.</p>
      <Button onClick={() => celebrate(false)}>Continuar</Button>
      {news && news.stories.length > 0 && <Button variant="secondary" icon="news" onClick={() => openTeamSection('.ft-news')}>Ver notícias do time</Button>}
      <Button variant="secondary" onClick={() => openTeamSection('.ft-quiz')}>Jogar o quiz</Button>
    </Sheet>}
    {page !== undefined && <ProgressSheet key={page} page={page} tasks={view.tasks} balance={view.balance}
      load={progress} onClose={() => progress(undefined)} result={page === 0
        ? { requestId: 'local', status: 'ready', today: day, days: view.days }
        : { requestId: 'local', status: 'ready', entries: view.entries.slice((page - 1) * 15, page * 15), more: view.entries.length > page * 15 }} />}
  </>;
}
