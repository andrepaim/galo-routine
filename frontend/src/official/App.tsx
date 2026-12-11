import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChildHeader, ChildTasks } from '../components/child/ChildRoutine';
import { ChildRewards } from '../components/child/ChildRewards';
import { TaskConfirmation } from '../components/child/TaskConfirmation';
import { childDestinations } from '../components/child/navigation';
import { GaloCelebration } from '../components/galo/GaloCelebration';
import { GaloNewsCard } from '../components/galo/GaloNewsCard';
import type { GaloNewsItem } from '../lib/types';
import { pickNextNews } from '../lib/utils/news';
import { RewardManager } from './RewardManager';
import { RoutineManager } from './RoutineManager';
import { TaskReview } from './TaskReview';
import { AuthScreen } from './AuthScreen';
import type { OfficialAction, OfficialSnapshot, OfficialTask } from './contract';

type Dispatch = (action: OfficialAction) => void;
type Tab = typeof childDestinations[number]['path'];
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

const todayTab = childDestinations[0].path;
const rewardsTab = childDestinations[1].path;
const newsTab = childDestinations[2].path;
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

function taskLabel(task: OfficialTask) {
  if (task.status === 'done') return 'Concluída';
  if (task.status === 'submitted') return 'Aguardando aprovação';
  if (task.status === 'rejected' && task.day) return 'Pode enviar novamente';
  return task.day ? undefined : 'Envio indisponível';
}

function FamilyRoutine({ snapshot, dispatch }: { snapshot: ReadySnapshot; dispatch: Dispatch }) {
  const { today, rewards, news, completion, redemption, labels } = snapshot;
  const [tab, setTab] = useState<Tab>(todayTab);
  const [confirm, setConfirm] = useState<OfficialTask>();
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
  const hasOverlay = Boolean(confirm || celebration || headlineAfterCompletion);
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
  }, [celebration, confirm, hasOverlay, headlineAfterCompletion, tab]);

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

  return (
    <div className="original-child-layout">
      <main ref={content} className="original-child-content" inert={hasOverlay}>
        {tab === newsTab ? (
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
            : <p role="status" className="p-4 text-text-secondary">{newsStatus}</p>
        ) : (
          <div key={tab} className="bg-galo-black safe-top">
            <div className="p-4 pb-12 overflow-y-auto">
              <ChildHeader childName={today.childName} date={dayFormat.format(new Date())} starBalance={today.starBalance}
                heading={labels?.todayHeadline} balanceLabel={labels?.todayBalance} />
              {error && <p role="alert" className="mb-4 text-accent-red">{error}</p>}
              {taskBusy && <p role="status" className="sr-only">Enviando tarefa…</p>}
              {tab === todayTab && (
                <ChildTasks tasks={today.tasks.map(task => ({ ...task, icon: task.emoji }))}
                  isAvailable={task => Boolean(task.day) && !taskBusy}
                  isCompleted={finished} statusLabel={taskLabel}
                  completionStars={task => task.starValue} heading={labels?.todayTasks} onComplete={setConfirm} />
              )}
              <ChildRewards rewards={rewards?.items ?? []} rewardsOnly={tab === rewardsTab}
                status={rewards?.status ?? 'loading'} starBalance={today.starBalance}
                redeeming={rewardRequest?.waiting ?? false}
                isPending={reward => Boolean(reward.requestStatus || reward.requested)}
                requestLabel={reward => reward.requestStatus && rewardStatusLabels[reward.requestStatus]} description={reward => reward.description}
                onRedeem={reward => requestReward(reward.id)} />
            </div>
          </div>
        )}
        {snapshot.review?.status === 'locked' && snapshot.review.message &&
          <p role="alert" className="px-4 pb-2 text-accent-red">{snapshot.review.message}</p>}
        <footer className="flex flex-wrap gap-x-4 px-4 pb-3 text-sm text-text-secondary">
          {snapshot.review && <button type="button" className="min-h-11 font-semibold text-star-gold"
            disabled={snapshot.review.status === 'unlocking'}
            onClick={() => dispatch({ type: 'openTaskReview' })}>Área dos pais</button>}
          <button type="button" className="min-h-11 underline"
            onClick={() => dispatch({ type: 'retry' })}>Atualizar</button>
          <button id="logout" type="button" className="min-h-11 underline"
            onClick={() => dispatch({ type: 'signOut' })}>Sair</button>
        </footer>
      </main>
      <nav className="original-child-navigation" aria-label="Navegação principal" inert={hasOverlay}>
        {childDestinations.map(({ path, label, description, icon }) => (
          <a key={path} href={`#${path}`} aria-current={tab === path ? 'page' : undefined}
            aria-label={path === todayTab ? labels?.todayTitle || description : description}
            onClick={event => { event.preventDefault(); navigate(path); }}>
            <svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21" fill="currentColor">
              <path d={icon} />
            </svg>
            <span>{label}</span>
          </a>
        ))}
      </nav>
      {confirm && <TaskConfirmation name={confirm.name} stars={confirm.starValue} busy={taskBusy}
        onCancel={() => setConfirm(undefined)} onConfirm={submitTask} />}
      {celebration && <GaloCelebration taskName={celebration.name} stars={celebration.starValue} onDone={finishCelebration} />}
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
