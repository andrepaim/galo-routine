import { useTeamTheme } from './useTeamTheme';
import { backEvent } from '../official/edition';
import { useEffect, useState } from 'react';
import type { ClubMatch, OfficialAction, RoutineManagerState } from '../official/contract';
import { familyDate } from '../lib/utils/time';
import { RoutineManager } from '../official/RoutineManager';
import { RewardManager } from '../official/RewardManager';
import { ApprovalCard } from '../official/ui/parent/ApprovalCard';
import { NavTile } from '../official/ui/parent/ManagerRow';
import { StatusLine } from '../official/ui/StatusLine';
import { Button } from '../official/ui/Button';
import { dayLabel } from '../official/ui/matches';
import { Welcome, Setup, Unlock } from './Access';
import { Child } from './Child';
import { FootballEditor } from './Football';
import { teams } from './football';
import { mergedMatches, scheduleKey } from './schedule';
import { newsKey } from './news';
import { useNews, useSchedule } from './useTeamFeed';
import { applyAction, routineView } from './routine';
import { readFamily, saveFamily, storageKey, type Family } from './storage';

type Screen = 'home' | 'setup' | 'unlock' | 'parent' | 'tasks' | 'rewards' | 'team' | 'profile';

function load() {
  try { return readFamily(); } catch { return undefined; }
}

export function Craque() {
  const [family, setFamily] = useState(load);
  const team = family?.football.team ?? 'neutral';
  useTeamTheme(team);
  const schedule = useSchedule(team);
  const news = useNews(family?.football.newsEnabled === false ? 'neutral' : team);
  const [screen, setScreen] = useState<Screen>('home');
  const [now, tick] = useState(() => new Date());
  const [result, setResult] = useState<RoutineManagerState['result']>();
  const parent = screen !== 'home' && screen !== 'setup' && screen !== 'unlock';

  function go(target: Screen) {
    setScreen(target);
    setResult(undefined);
    window.scrollTo(0, 0);
  }

  useEffect(() => {
    const refresh = () => tick(new Date());
    const timer = window.setInterval(refresh, 15000);
    const lock = () => {
      if (parent || screen === 'unlock') go('home');
    };
    function visibility() {
      if (document.hidden) lock();
      else refresh();
    }
    const storage = (event: StorageEvent) => {
      if (event.key === storageKey || !event.key) window.location.reload();
    };
    // The child and both shared editors own Back when their sheets or forms are open.
    function back(event: Event) {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return;
      if (screen === 'home' || screen === 'tasks' || screen === 'rewards') return;
      event.preventDefault();
      go(screen === 'team' || screen === 'profile' ? 'parent' : 'home');
    }
    const timeout = parent ? window.setTimeout(lock, 10 * 60_000) : undefined;
    window.addEventListener('storage', storage);
    window.addEventListener('craque-lock', lock);
    window.addEventListener(backEvent, back);
    window.addEventListener('keydown', back);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(timeout);
      window.removeEventListener('storage', storage);
      window.removeEventListener('craque-lock', lock);
      window.removeEventListener(backEvent, back);
      window.removeEventListener('keydown', back);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [parent, screen]);

  if (family === undefined) return <main className="rc-wrap">
    <h1 className="rc-title">Não foi possível abrir o perfil</h1>
    <p>Os dados foram preservados. Confira o armazenamento do aparelho e tente novamente.</p>
    <Button onClick={() => location.reload()}>Tentar novamente</Button>
  </main>;

  function commit(next: Family | null) {
    saveFamily(family ?? null, next);
    if (next?.football.team !== family?.football.team) localStorage.removeItem(scheduleKey);
    if (next?.football.team !== family?.football.team || next?.football.newsEnabled === false) localStorage.removeItem(newsKey);
    setFamily(next);
  }
  const home = () => go('home');
  const dashboard = () => go('parent');

  if (!family) return screen === 'setup'
    ? <Setup family={null} onSave={next => { commit(next); home(); }} cancel={home} />
    : <Welcome start={() => go('setup')} />;

  if (screen === 'unlock') return <Unlock family={family} cancel={home}
    onAttempt={(next, ok) => { commit(next); if (ok) dashboard(); }} />;

  const day = familyDate(now, 'America/Sao_Paulo');
  const view = routineView(family.routine, day);

  function act(action: OfficialAction) {
    if (!family) return;
    commit({ ...family, routine: applyAction(family.routine, action, parent, new Date()) });
  }

  const matches = mergedMatches(family.football.matches, schedule?.matches ?? []);
  if (!parent) return <Child key={day} family={family} matches={matches} schedule={schedule} news={news} day={day} now={now} view={view} openParents={() => go('unlock')} act={act} />;

  function dispatch(action: OfficialAction) {
    if (action.type === 'closeTaskReview') return home();
    if (action.type === 'closeRoutineManager' || action.type === 'closeRewardManager') return dashboard();
    if (!('requestId' in action) || !action.requestId) return;
    try {
      act(action);
      setResult({ requestId: action.requestId, ok: true, message: action.type === 'reviewTask'
        ? action.approve ? 'Missão aprovada!' : 'Missão recusada.' : undefined });
    } catch (e) {
      setResult({ requestId: action.requestId, ok: false, message: (e as Error).message });
    }
  }

  const club = teams.find(t => t.id === family.football.team);
  // Match-day templates need a confirmed kickoff to calculate their suggested start time.
  const games: ClubMatch[] = matches.filter(game => game.time).map(game => ({
    ...game, source: game.listing ? 'ge' : 'Família', teamName: club && club.id !== 'neutral' ? club.name : 'Time da família',
    ...game.listing ?? { side: 'home', competition: 'Agenda da família', venue: '' },
  }));
  if (screen === 'tasks') return <RoutineManager games={games} manager={{ ...view.manager, result }} dispatch={dispatch} />;
  if (screen === 'rewards') return <RewardManager games={games} manager={{ ...view.rewardManager, result }} dispatch={dispatch} />;
  if (screen === 'profile') return <Setup family={family} onSave={next => { commit(next); go(next ? 'parent' : 'home'); }} cancel={dashboard} />;
  if (screen === 'team') return <main className="rc-wrap">
    <Button icon="back" variant="tertiary" className="self-start !px-0" onClick={dashboard}>Voltar</Button>
    <h1 className="rc-title">Time e agenda</h1>
    {result?.message && <StatusLine tone="error">{result.message}</StatusLine>}
    <FootballEditor data={family.football} schedule={schedule} onCancel={dashboard} onSave={football => {
      try { commit({ ...family, football }); dashboard(); }
      catch (e) { setResult({ requestId: 'team', ok: false, message: (e as Error).message }); window.scrollTo(0, 0); }
    }} />
  </main>;

  const orders = view.rewardManager.requests.filter(item => item.status === 'pending' || item.status === 'approved');
  return <main className="rc-wrap">
    <Button icon="back" variant="tertiary" className="self-start !px-0" onClick={home}>Voltar para o filho</Button>
    <div><p className="rc-kicker">Rotina de {family.name}</p><h1 className="rc-title">Área dos pais</h1></div>
    <div className="grid gap-2">
      <NavTile icon="today" onClick={() => go('tasks')}>Gerenciar tarefas</NavTile>
      <NavTile icon="gift" onClick={() => go('rewards')}>Gerenciar prêmios{orders.length ? ' (' + orders.length + ')' : ''}</NavTile>
      <NavTile icon="calendar" onClick={() => go('team')}>Time e agenda</NavTile>
      <NavTile icon="lock" onClick={() => go('profile')}>Perfil e privacidade</NavTile>
    </div>
    <h2 className="text-lg font-black">Missões para aprovar ({view.pending.length})</h2>
    {result?.message && <StatusLine tone={result.ok ? 'success' : 'error'}>{result.message}</StatusLine>}
    {!view.pending.length && <p className="rc-copy">Nenhuma missão aguardando aprovação.</p>}
    {view.pending.map(item => {
      const decide = (approve: boolean) => dispatch({
        type: 'reviewTask', taskId: item.id, submissionId: item.submissionId, day: item.day, approve, requestId: crypto.randomUUID(),
      });
      return <ApprovalCard key={item.submissionId} emoji={item.emoji} name={item.name} stars={item.starValue}
        time={item.day === day ? 'Hoje' : dayLabel(item.day)} onApprove={() => decide(true)} onReject={() => decide(false)} />;
    })}
  </main>;
}
