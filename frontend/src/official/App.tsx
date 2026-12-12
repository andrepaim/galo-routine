import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
// Celebration, headline and the Prêmios / Notícias content: still the shared components until their redesign lands.
import { ChildRewards } from '../components/child/ChildRewards';
import { GaloCelebration } from '../components/galo/GaloCelebration';
import { GaloNewsCard } from '../components/galo/GaloNewsCard';
import type { GaloNewsItem } from '../lib/types';
import { pickNextNews } from '../lib/utils/news';
import { RewardManager } from './RewardManager';
import { RoutineManager } from './RoutineManager';
import { TaskReview } from './TaskReview';
import { AuthScreen } from './AuthScreen';
import type { OfficialAction, OfficialSnapshot, OfficialTask } from './contract';
import { AccountSheet } from './ui/AccountSheet';
import { AppHeader } from './ui/AppHeader';
import { BottomNav } from './ui/BottomNav';
import { childTabs, taskRowState, type ChildTab } from './ui/childModel';
import { Icon } from './ui/Icon';
import { TaskConfirmSheet } from './ui/TaskConfirmSheet';
import { TaskRow } from './ui/TaskRow';
import { TodayHero } from './ui/TodayHero';

type Dispatch = (action: OfficialAction) => void;
type Tab = ChildTab;
type ReadySnapshot = OfficialSnapshot & { today: NonNullable<OfficialSnapshot['today']> };
type TaskRequest = {
  task: OfficialTask;
  requestId: string;
  waiting: boolean;
  priorResult?: OfficialSnapshot['completion'];
};
type RewardRequest = {
  rewardId: string;
  requestId: string;
  waiting: boolean;
  priorResult?: OfficialSnapshot['redemption'];
};

const todayTab = childTabs[0].path;
const rewardsTab = childTabs[1].path;
const newsTab = childTabs[2].path;
const tabHeadings: Record<Exclude<Tab, typeof todayTab>, [string, string]> = {
  [rewardsTab]: ['Prêmios', 'Troque suas estrelas'],
  [newsTab]: ['Notícias', 'Direto do Galo'],
};
const dayFormat = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Sao_Paulo',
});

const rewardStatusLabels = {
  pending: '⏳ Pedido! Aguardando aprovação',
  approved: 'Aprovado · Aguardando entrega',
  declined: 'Pedido recusado',
  delivered: 'Prêmio entregue',
};

const primaryActions: Partial<Record<OfficialSnapshot['state'], OfficialAction>> = {
  login: { type: 'login' },
  loginError: { type: 'login' },
  popupBlocked: { type: 'login' },
  connecting: { type: 'retry' },
  offline: { type: 'retry' },
  unpublished: { type: 'retry' },
  error: { type: 'retry' },
  setupError: { type: 'retry' },
  denied: { type: 'switchAccount' },
  logoutError: { type: 'signOut' },
};

function finished(task: OfficialTask) {
  return task.status === 'done' || task.status === 'submitted';
}

function FamilyRoutine({ snapshot, dispatch }: { snapshot: ReadySnapshot; dispatch: Dispatch }) {
  const { today, rewards, news, completion, redemption, labels } = snapshot;
  const [tab, setTab] = useState<Tab>(todayTab);
  const [confirm, setConfirm] = useState<OfficialTask>();
  const [account, setAccount] = useState(false);
  const [taskRequest, setTaskRequest] = useState<TaskRequest>();
  const [rewardRequest, setRewardRequest] = useState<RewardRequest>();
  const [celebration, setCelebration] = useState<OfficialTask>();
  const [headlineAfterCompletion, setHeadlineAfterCompletion] = useState(false);
  const [embeddedArticleId, setEmbeddedArticleId] = useState<string>();
  const [overlayArticleId, setOverlayArticleId] = useState<string>();
  const [error, setError] = useState('');
  const content = useRef<HTMLElement>(null);
  const shownArticles = useRef<string[]>([]);
  const article = news?.status === 'ready' ? news.items.find(item => item.id === embeddedArticleId) : undefined;
  const headline = news?.status === 'ready' ? news.items.find(item => item.id === overlayArticleId) : undefined;
  const hasOverlay = Boolean(confirm || account || celebration || headlineAfterCompletion);
  const taskBusy = taskRequest?.waiting ?? false;
  const openArticle = (item: GaloNewsItem) => dispatch({ type: 'openArticle', articleId: item.id });

  useLayoutEffect(() => {
    content.current?.scrollTo(0, 0);
  }, [tab]);

  if (taskRequest?.waiting && completion?.requestId === taskRequest.requestId && completion !== taskRequest.priorResult) {
    if (!completion.ok) {
      setError(completion.message || 'Não foi possível enviar a tarefa. Tente novamente.');
      setTaskRequest({ ...taskRequest, waiting: false });
    } else {
      setTaskRequest(undefined);
      if (completion.celebrate !== false) setCelebration(taskRequest.task);
    }
  }

  if (rewardRequest?.waiting && redemption?.requestId === rewardRequest.requestId && redemption !== rewardRequest.priorResult) {
    if (redemption.ok) {
      setRewardRequest(undefined);
    } else {
      setError(redemption.message || 'Não foi possível pedir o prêmio. Tente novamente.');
      setRewardRequest({ ...rewardRequest, waiting: false });
    }
  }

  useEffect(() => {
    if (celebration && !window.SparkNative) navigator.vibrate?.(50);
  }, [celebration]);

  const finishCelebration = useCallback(() => {
    setCelebration(undefined);
    setOverlayArticleId(undefined);
    setHeadlineAfterCompletion(true);
  }, []);

  const selectArticle = useCallback((items: GaloNewsItem[], previous?: string) => {
    const options = previous && items.length > 1 ? items.filter(item => item.id !== previous) : items;
    const next = pickNextNews(options, shownArticles.current, true);
    if (!next) return;
    shownArticles.current = [...shownArticles.current.filter(id => id !== next.id), next.id];
    return next.id;
  }, []);

  useEffect(() => {
    if (news?.status !== 'ready' || news.items.length === 0) return;
    if (!(headlineAfterCompletion && !headline) && !(tab === newsTab && !article)) return;
    const frame = requestAnimationFrame(() => {
      if (headlineAfterCompletion) {
        if (!headline) setOverlayArticleId(selectArticle(news.items));
      } else if (tab === newsTab && !article) {
        setEmbeddedArticleId(selectArticle(news.items));
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [article, headline, headlineAfterCompletion, news, selectArticle, tab]);

  function navigate(next: Tab) {
    if (next === tab) return;
    setTab(next);
    setError('');
    setHeadlineAfterCompletion(false);
    setEmbeddedArticleId(undefined);
  }

  useLayoutEffect(() => {
    const dismiss = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return;
      if (!hasOverlay && tab === todayTab) return;
      event.preventDefault();
      if (celebration) return;
      if (confirm) setConfirm(undefined);
      else if (account) setAccount(false);
      else if (headlineAfterCompletion) setHeadlineAfterCompletion(false);
      else {
        setTab(todayTab);
        setError('');
      }
    };
    window.addEventListener('galo-official-back', dismiss);
    window.addEventListener('keydown', dismiss);
    return () => {
      window.removeEventListener('galo-official-back', dismiss);
      window.removeEventListener('keydown', dismiss);
    };
  }, [account, celebration, confirm, hasOverlay, headlineAfterCompletion, tab]);

  function submitTask() {
    if (!confirm || taskBusy) return;
    const task = today.tasks.find(item => item.id === confirm.id && item.day === confirm.day);
    setConfirm(undefined);
    if (!task?.day || finished(task)) {
      setError('Esta tarefa não está mais disponível para envio.');
      return;
    }
    if (task.name !== confirm.name || task.starValue !== confirm.starValue) {
      setError('Esta tarefa mudou. Confira os dados e tente novamente.');
      return;
    }
    setError('');
    const requestId = taskRequest?.task.id === task.id && taskRequest.task.day === task.day
      && taskRequest.task.name === confirm.name && taskRequest.task.starValue === confirm.starValue
      ? taskRequest.requestId : crypto.randomUUID();
    setTaskRequest({ task, requestId, waiting: true, priorResult: completion });
    dispatch({ type: 'completeTask', taskId: task.id, day: task.day, requestId,
      expectedName: confirm.name, expectedStars: confirm.starValue });
  }

  function requestReward(rewardId: string) {
    if (rewardRequest?.waiting) return;
    setError('');
    const requestId = rewardRequest?.rewardId === rewardId ? rewardRequest.requestId : crypto.randomUUID();
    setRewardRequest({ rewardId, requestId, waiting: true, priorResult: redemption });
    dispatch({ type: 'requestReward', rewardId, requestId });
  }

  const newsStatus = news?.status === 'error'
    ? 'Não foi possível carregar as notícias.'
    : news?.status === 'ready' && news.items.length === 0 ? 'Nenhuma notícia disponível.' : 'Carregando notícias…';

  const [title, subtitle] = tab === todayTab
    ? [labels?.todayHeadline || `Oi, ${today.childName.split(' ')[0]}!`, dayFormat.format(new Date())]
    : tabHeadings[tab];
  const review = snapshot.review;
  const lockMessage = review?.status === 'locked' ? review.message : undefined;
  const nextTask = today.tasks.find(task => taskRowState(task) === 'pending');
  const finishedCount = today.tasks.filter(finished).length;

  // Each row closes the sheet first; "Área dos pais" is then followed by the system credential prompt.
  function fromAccount(action: OfficialAction) {
    setAccount(false);
    dispatch(action);
  }

  return (
    <div className="gs-shell">
      <main ref={content} className="gs-shell-content" inert={hasOverlay}>
        <div className="flex flex-col gap-4">
          <AppHeader title={title} subtitle={subtitle} starBalance={today.starBalance}
            balanceLabel={labels?.todayBalance} onAccount={() => setAccount(true)} />
          {error && <p role="alert" className="text-[0.9375rem] font-extrabold leading-[1.375rem] text-danger">{error}</p>}
          {/* An unlock that fails after the sheet closed is reported here; inside the sheet when it is open. */}
          {lockMessage && !account &&
            <p role="alert" className="text-[0.9375rem] font-extrabold leading-[1.375rem] text-danger">{lockMessage}</p>}
          {taskBusy && <p role="status" className="sr-only">Enviando tarefa…</p>}
          <div key={tab} className="flex flex-col gap-4">
            {tab === todayTab && (today.tasks.length === 0 ? (
              <div className="flex flex-col items-center gap-2 rounded-[20px] bg-surface px-6 py-8 text-center">
                <Icon name="star" size={36} className="mb-1 text-gold" />
                <h2 className="text-xl font-black leading-7 text-chalk">Dia Livre!</h2>
                <p className="text-[0.9375rem] font-semibold leading-[1.375rem] text-mist">Nenhuma tarefa para hoje. Aproveite!</p>
              </div>
            ) : (
              <>
                <TodayHero finished={finishedCount} total={today.tasks.length}
                  childName={today.childName} heading={labels?.todayTasks} />
                <ul className="flex flex-col gap-2.5">
                  {today.tasks.map(task => (
                    <li key={`${task.id}:${task.day ?? ''}`}>
                      <TaskRow task={task} next={task === nextTask} busy={taskBusy} onPick={setConfirm} />
                    </li>
                  ))}
                </ul>
              </>
            ))}
            {/* Prêmios tab content: shared component until ui/RewardsTab.tsx lands. */}
            {tab === rewardsTab && (
              <ChildRewards rewards={rewards?.items ?? []} rewardsOnly
                status={rewards?.status ?? 'loading'} starBalance={today.starBalance}
                redeeming={rewardRequest?.waiting ?? false}
                isPending={reward => Boolean(reward.requestStatus || reward.requested)}
                requestLabel={reward => reward.requestStatus && rewardStatusLabels[reward.requestStatus]} description={reward => reward.description}
                onRedeem={reward => requestReward(reward.id)} />
            )}
            {/* Notícias tab content: shared component until ui/NewsTab.tsx lands. */}
            {tab === newsTab && (
              article
                ? <>
                    <GaloNewsCard news={article} embedded onOpenArticle={openArticle} onClose={() => navigate(todayTab)} />
                    {news && news.items.length > 1 && (
                      <div className="flex justify-center">
                        <button type="button" className="min-h-11 px-4 font-semibold text-star-gold underline"
                          onClick={() => setEmbeddedArticleId(selectArticle(news.items, article.id))}>
                          Próxima notícia
                        </button>
                      </div>
                    )}
                  </>
                : <p role="status" className="text-mist">{newsStatus}</p>
            )}
          </div>
        </div>
      </main>
      <BottomNav current={tab} todayLabel={labels?.todayTitle} inert={hasOverlay} onNavigate={navigate} />
      {confirm && <TaskConfirmSheet task={confirm} busy={taskBusy}
        onCancel={() => setConfirm(undefined)} onConfirm={submitTask} />}
      {account && <AccountSheet review={review} onClose={() => setAccount(false)}
        onOpenReview={() => fromAccount({ type: 'openTaskReview' })}
        onRefresh={() => fromAccount({ type: 'retry' })}
        onSignOut={() => fromAccount({ type: 'signOut' })} />}
      {/* Celebration: shared component until ui/Celebration.tsx lands. */}
      {celebration && <GaloCelebration taskName={celebration.name} stars={celebration.starValue} onDone={finishCelebration} />}
      {/* Headline after a task: shared component until ui/NewsSheet.tsx lands. */}
      {headlineAfterCompletion && (
        <GaloNewsCard news={headline} statusMessage={newsStatus}
          onRetry={news?.status === 'error' ? () => dispatch({ type: 'retry' }) : undefined}
          onOpenArticle={openArticle} onClose={() => setHeadlineAfterCompletion(false)} />
      )}
    </div>
  );
}

export function App({ snapshot, dispatch }: { snapshot: OfficialSnapshot; dispatch: Dispatch }) {
  if (snapshot.state === 'today' && snapshot.today && snapshot.scope) {
    const review = snapshot.review;
    if (review && (review.status === 'ready' || review.status === 'loading' || review.status === 'error')) {
      if (review.canManageRewards && review.rewardManager) {
        return <RewardManager key={snapshot.scope} manager={review.rewardManager} dispatch={dispatch} />;
      }
      if (review.canManageRoutine && review.manager) {
        return <RoutineManager key={snapshot.scope} manager={review.manager} dispatch={dispatch} />;
      }
      return <TaskReview key={snapshot.scope} review={review} childName={snapshot.today.childName} dispatch={dispatch} />;
    }
    return <FamilyRoutine key={snapshot.scope} snapshot={{ ...snapshot, today: snapshot.today }} dispatch={dispatch} />;
  }
  const state = snapshot.state === 'today' ? 'error' : snapshot.state;
  const primary = snapshot.canRetry === false && primaryActions[state]?.type === 'retry'
    ? undefined : primaryActions[state];
  return <AuthScreen state={state} detail={snapshot.detail} authenticated={snapshot.authenticated}
    onPrimary={primary ? () => dispatch(primary) : undefined}
    onSignOut={() => dispatch({ type: 'signOut' })}
    onSwitchAccount={() => dispatch({ type: 'switchAccount' })} />;
}
