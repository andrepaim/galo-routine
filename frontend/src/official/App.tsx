import { Button } from './ui/Button';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { GaloNewsItem } from '../lib/types';
import { RewardManager } from './RewardManager';
import { RoutineManager } from './RoutineManager';
import { TaskReview } from './TaskReview';
import { AuthScreen } from './AuthScreen';
import type { OfficialAction, OfficialSnapshot, OfficialTask, TaskProofAttachment, TaskProofFields } from './contract';
import { AccessScreen } from './ui/AccessScreen';
import { AccountSheet } from './ui/AccountSheet';
import { AppHeader } from './ui/AppHeader';
import { BottomNav } from './ui/BottomNav';
import { Celebration } from './ui/Celebration';
import { childTabs, taskRowState, type ChildTab } from './ui/childModel';
import { FirstRoutine } from './ui/parent/Starters';
import { EmptyState } from './ui/EmptyState';
import { pickHeadline, recentlyShownArticles } from './ui/news';
import { NewsSheet } from './ui/NewsSheet';
import { NewsTab } from './ui/NewsTab';
import { ProgressSheet } from './ui/ProgressSheet';
import { RewardsTab } from './ui/RewardsTab';
import { StatusLine } from './ui/StatusLine';
import { TaskConfirmSheet, TaskWithdrawSheet } from './ui/TaskConfirmSheet';
import { TaskRow } from './ui/TaskRow';
import { TodayHero } from './ui/TodayHero';

type Dispatch = (action: OfficialAction) => void;
type Tab = ChildTab;
type ReadySnapshot = OfficialSnapshot & { today: NonNullable<OfficialSnapshot['today']>; scope: string };
type NewsPresentation = { id: string; alreadyRead: boolean };
type TaskRequest = {
  task: OfficialTask;
  requestId: string;
  waiting: boolean;
  proof?: TaskProofFields;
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
  return task.status === 'done' || task.status === 'submitted' || task.status === 'queued';
}

/** Word, burst and status line of the celebration: the celebrated task counts as finished even before the snapshot catches up. */
function celebrationProgress(tasks: OfficialTask[], celebrated: OfficialTask) {
  // A sent task loses its `day` in the next snapshot (it can no longer be submitted), so a missing day still matches.
  const same = (task: OfficialTask) => task.id === celebrated.id && (!task.day || task.day === celebrated.day);
  const done = (task: OfficialTask) => finished(task) || same(task);
  return {
    finishedCount: tasks.filter(done).length + (tasks.some(same) ? 0 : 1),
    dayComplete: tasks.every(done),
    approved: tasks.some(task => same(task) && task.status === 'done'),
    queued: tasks.some(task => same(task) && task.status === 'queued'),
  };
}

function FamilyRoutine({ snapshot, dispatch }: { snapshot: ReadySnapshot; dispatch: Dispatch }) {
  const { today, rewards, news, newsHistory, completion, withdrawal, redemption, labels, scope, offline, taskSyncNotice,
    proofEnabled, proofAttachment } = snapshot;
  const [tab, setTab] = useState<Tab>(todayTab);
  const [confirm, setConfirm] = useState<OfficialTask>();
  const [photoRequest, setPhotoRequest] = useState<{ requestId: string; phase: 'awaiting' | 'picking' | 'settled' }>();
  const [withdrawConfirm, setWithdrawConfirm] = useState<OfficialTask>();
  const [account, setAccount] = useState(false);
  const [progress, setProgress] = useState<{ requestId: string; page: number }>();
  const canReadProgress = snapshot.progressEnabled && !offline;
  if (!canReadProgress && progress) setProgress(undefined);
  const [taskRequest, setTaskRequest] = useState<TaskRequest>();
  const [withdrawRequest, setWithdrawRequest] = useState<{ taskId: string; requestId: string }>();
  const [rewardRequest, setRewardRequest] = useState<RewardRequest>();
  const [celebration, setCelebration] = useState<OfficialTask>();
  const [headlineAfterCompletion, setHeadlineAfterCompletion] = useState(false);
  const [embeddedArticle, setEmbeddedArticle] = useState<NewsPresentation>();
  const [overlayArticle, setOverlayArticle] = useState<NewsPresentation>();
  const [error, setError] = useState('');
  const [withdrawn, setWithdrawn] = useState(false);
  const content = useRef<HTMLElement>(null);
  const pendingViews = useRef(new Map<string, string | undefined>());
  const offlineViews = useRef<string[]>([]);
  const recorded = useRef(new WeakSet<NewsPresentation>());
  const stories = useMemo(() => news?.status === 'ready'
    ? [...news.items].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)) : [], [news]);
  const article = stories.find(item => item.id === embeddedArticle?.id);
  const headline = stories.find(item => item.id === overlayArticle?.id);
  const hasOverlay = Boolean(confirm || withdrawConfirm || account || progress || celebration || headlineAfterCompletion);
  const visibleArticle = headlineAfterCompletion && headline ? overlayArticle
    : tab === newsTab && !hasOverlay && article ? embeddedArticle : undefined;
  const taskBusy = Boolean(taskRequest?.waiting || withdrawRequest);
  const canAttachProof = proofEnabled === true && !offline;
  const attachment = proofAttachment && photoRequest && confirm && proofAttachment.requestId === photoRequest.requestId &&
    proofAttachment.taskId === confirm.id && proofAttachment.day === confirm.day ? proofAttachment : undefined;
  if (photoRequest && attachment) {
    const phase = attachment.status === 'picking' ? 'picking' : 'settled';
    if (photoRequest.phase !== phase) setPhotoRequest({ ...photoRequest, phase });
  } else if (photoRequest?.phase === 'picking') {
    setPhotoRequest(undefined);
  }
  const photoStatus = attachment ?? (photoRequest ? {
    status: photoRequest.phase === 'settled' ? 'error' : 'picking',
    message: photoRequest.phase === 'settled' ? 'Escolha a foto novamente para anexá-la.' : undefined,
  } satisfies Pick<TaskProofAttachment, 'status' | 'message'> : undefined);
  const proofFailure = confirm && taskRequest?.proof && !taskBusy ? error : undefined;
  const openArticle = offline ? undefined : (item: GaloNewsItem) => dispatch({ type: 'openArticle', articleId: item.id });

  useLayoutEffect(() => {
    content.current?.scrollTo(0, 0);
  }, [tab]);

  if (taskRequest?.waiting && completion?.requestId === taskRequest.requestId && completion !== taskRequest.priorResult) {
    if (!completion.ok) {
      setError(completion.message || 'Não foi possível enviar a tarefa. Tente novamente.');
      setTaskRequest({ ...taskRequest, waiting: false });
    } else {
      setTaskRequest(undefined);
      setConfirm(undefined);
      setPhotoRequest(undefined);
      if (completion.celebrate !== false) setCelebration(taskRequest.task);
    }
  }

  if (offline && (withdrawConfirm || withdrawRequest)) {
    setWithdrawConfirm(undefined);
    setWithdrawRequest(undefined);
    setError('Conecte-se à internet para retirar o envio.');
  } else if (withdrawRequest && withdrawal?.requestId === withdrawRequest.requestId) {
    setWithdrawRequest(undefined);
    if (withdrawal.ok) {
      if (taskRequest?.task.id === withdrawRequest.taskId) setTaskRequest(undefined);
      setWithdrawn(true);
    } else setError(withdrawal.message || 'Não foi possível retirar o envio. Tente novamente.');
  }

  if (offline && rewardRequest?.waiting) {
    setRewardRequest({ ...rewardRequest, waiting: false });
  } else if (rewardRequest?.waiting && redemption?.requestId === rewardRequest.requestId && redemption !== rewardRequest.priorResult) {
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
    setOverlayArticle(undefined);
    setHeadlineAfterCompletion(true);
  }, []);

  useEffect(() => {
    if (stories.length === 0 || newsHistory?.status === 'loading') return;
    const selectOverlay = headlineAfterCompletion && !headline;
    const selectEmbedded = tab === newsTab && !hasOverlay && !article;
    if (!selectOverlay && !selectEmbedded) return;
    const frame = requestAnimationFrame(() => {
      const recentlyShown = recentlyShownArticles(pendingViews.current, newsHistory);
      const next = pickHeadline(stories, offline ? [...new Set([...offlineViews.current, ...recentlyShown])] : recentlyShown);
      if (selectOverlay) setOverlayArticle(next);
      else setEmbeddedArticle(next);
    });
    return () => cancelAnimationFrame(frame);
  }, [article, hasOverlay, headline, headlineAfterCompletion, newsHistory, offline, stories, tab]);

  useEffect(() => {
    if (!visibleArticle || recorded.current.has(visibleArticle)) return;
    const record = () => {
      if (document.visibilityState === 'hidden' || recorded.current.has(visibleArticle)) return;
      recorded.current.add(visibleArticle);
      const { id } = visibleArticle;
      if (offline) {
        offlineViews.current = [id, ...offlineViews.current.filter(item => item !== id)];
        return;
      }
      pendingViews.current.delete(id);
      pendingViews.current.set(id, newsHistory?.seenAt?.[id]);
      dispatch({ type: 'markArticleSeen', articleId: id, scope });
    };
    if (document.visibilityState !== 'hidden') return record();
    document.addEventListener('visibilitychange', record);
    return () => document.removeEventListener('visibilitychange', record);
  }, [dispatch, newsHistory, offline, scope, visibleArticle]);

  function featureArticle(id: string) {
    const alreadyRead = (offline && offlineViews.current.includes(id)) ||
      recentlyShownArticles(pendingViews.current, newsHistory).includes(id);
    setEmbeddedArticle({ id, alreadyRead });
  }

  function nextStory(overlay: boolean) {
    const current = overlay ? headline : article;
    const shown = recentlyShownArticles(pendingViews.current, newsHistory);
    const next = pickHeadline(stories.filter(item => item.id !== current?.id),
      offline ? [...new Set([...offlineViews.current, ...shown])] : shown);
    if (next) (overlay ? setOverlayArticle : setEmbeddedArticle)(next);
  }

  function navigate(next: Tab) {
    if (next === tab) return;
    setTab(next);
    setError('');
    setWithdrawn(false);
    setHeadlineAfterCompletion(false);
    setEmbeddedArticle(undefined);
  }

  function pickPhoto() {
    if (!canAttachProof || !confirm?.day || taskBusy) return;
    const requestId = crypto.randomUUID();
    setPhotoRequest({ requestId, phase: 'awaiting' });
    dispatch({ type: 'pickTaskProof', taskId: confirm.id, day: confirm.day, scope, requestId });
  }

  const clearPhoto = useCallback(() => {
    if (!photoRequest || !confirm?.day) return;
    setPhotoRequest(undefined);
    dispatch({ type: 'clearTaskProof', taskId: confirm.id, day: confirm.day, scope, requestId: photoRequest.requestId });
  }, [confirm, dispatch, photoRequest, scope]);

  const cancelConfirm = useCallback(() => {
    if (taskBusy) return;
    clearPhoto();
    setConfirm(undefined);
    setTaskRequest(previous => previous?.proof ? undefined : previous);
  }, [clearPhoto, taskBusy]);

  useLayoutEffect(() => {
    const dismiss = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return;
      if (!hasOverlay && tab === todayTab) return;
      event.preventDefault();
      if (celebration) return;
      if (confirm) cancelConfirm();
      else if (withdrawConfirm) setWithdrawConfirm(undefined);
      else if (account) setAccount(false);
      else if (progress) setProgress(undefined);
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
  }, [account, cancelConfirm, celebration, confirm, hasOverlay, headlineAfterCompletion, progress, tab, withdrawConfirm]);

  function submitTask(proof?: TaskProofFields) {
    if (!confirm || taskBusy) return;
    if (proof && (!canAttachProof || (proof.proofPhotoId && proof.proofPhotoId !== attachment?.photoId))) return;
    const task = today.tasks.find(item => item.id === confirm.id && item.day === confirm.day);
    if (!task?.day || finished(task)) {
      cancelConfirm();
      setError('Esta tarefa não está mais disponível para envio.');
      return;
    }
    if (task.name !== confirm.name || task.starValue !== confirm.starValue || task.revision !== confirm.revision) {
      cancelConfirm();
      setError('Esta tarefa mudou. Confira os dados e tente novamente.');
      return;
    }
    if (!proof) {
      clearPhoto();
      setConfirm(undefined);
    }
    setError('');
    setWithdrawn(false);
    const requestId = taskRequest?.task.id === task.id && taskRequest.task.day === task.day
      && taskRequest.task.name === confirm.name && taskRequest.task.starValue === confirm.starValue
      && taskRequest.task.revision === confirm.revision
      && taskRequest.proof?.proofNote === proof?.proofNote && taskRequest.proof?.proofPhotoId === proof?.proofPhotoId
      ? taskRequest.requestId : crypto.randomUUID();
    setTaskRequest({ task, requestId, waiting: true, priorResult: completion, proof });
    dispatch({ type: 'completeTask', taskId: task.id, day: task.day, requestId,
      expectedName: confirm.name, expectedStars: confirm.starValue,
      ...(confirm.revision === undefined ? {} : { expectedRevision: confirm.revision }),
      ...(proof ? { ...proof, scope } : {}) });
  }

  function withdrawTask() {
    const target = withdrawConfirm?.withdrawal;
    if (!withdrawConfirm || !target || taskBusy || offline) return;
    const task = today.tasks.find(item => item.id === withdrawConfirm.id && item.status === 'submitted'
      && item.withdrawal?.submissionId === target.submissionId && item.withdrawal.day === target.day);
    setWithdrawConfirm(undefined);
    setWithdrawn(false);
    if (!task) {
      setError('Este envio mudou ou já foi revisado.');
      return;
    }
    setError('');
    const requestId = crypto.randomUUID();
    setWithdrawRequest({ taskId: task.id, requestId });
    dispatch({ type: 'withdrawTask', taskId: task.id, ...target, requestId });
  }

  function loadProgress(page: number) {
    if (!canReadProgress) return;
    const requestId = crypto.randomUUID();
    setAccount(false);
    setProgress({ requestId, page });
    dispatch({ type: 'loadProgress', scope, requestId, page });
  }
  const openProgress = canReadProgress ? () => loadProgress(0) : undefined;

  function requestReward(rewardId: string) {
    if (rewardRequest?.waiting) return;
    setError('');
    const requestId = rewardRequest?.rewardId === rewardId ? rewardRequest.requestId : crypto.randomUUID();
    setRewardRequest({ rewardId, requestId, waiting: true, priorResult: redemption });
    dispatch({ type: 'requestReward', rewardId, requestId });
  }

  const newsStatus = offline && !news?.items.length
    ? 'Nenhuma notícia salva neste aparelho.'
    : news?.status === 'error'
    ? 'Não foi possível carregar as notícias.'
    : news?.status === 'ready' && news.items.length === 0 ? 'Nenhuma notícia disponível.' : 'Carregando notícias…';

  const [title, subtitle] = tab === todayTab
    ? [labels?.todayHeadline || `Oi, ${today.avatar ? today.childName : today.childName.split(' ')[0]}!`, dayFormat.format(new Date())]
    : tabHeadings[tab];
  const review = offline ? undefined : snapshot.review;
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
          <AppHeader title={title} avatar={tab === todayTab ? today.avatar : undefined} subtitle={subtitle} starBalance={today.starBalance}
            balanceLabel={labels?.todayBalance} onAccount={() => setAccount(true)} onProgress={openProgress} />
          {offline && <StatusLine>Sem conexão · mostrando o que está salvo</StatusLine>}
          {error && !proofFailure && <StatusLine tone="error">{error}</StatusLine>}
          {withdrawn && <StatusLine tone="success">Envio retirado.</StatusLine>}
          {taskSyncNotice && taskSyncNotice !== error && <StatusLine tone="error">{taskSyncNotice}</StatusLine>}
          {/* An unlock that fails after the sheet closed is reported here; inside the sheet when it is open. */}
          {lockMessage && !account && <StatusLine tone="error">{lockMessage}</StatusLine>}
          {taskBusy && <p role="status" className="sr-only">{withdrawRequest ? 'Retirando envio…' : 'Enviando tarefa…'}</p>}
          <div key={tab} className="flex flex-col gap-4">
            {tab === todayTab && (today.tasks.length === 0 ? (
              snapshot.needsRoutine && review
                ? <FirstRoutine waiting={review.status === 'unlocking'} open={() => dispatch({ type: 'openTaskReview' })} />
                : <EmptyState icon="star" title="Dia Livre!">Nenhuma tarefa para hoje. Aproveite!</EmptyState>
            ) : (
              <>
                <TodayHero finished={finishedCount} total={today.tasks.length}
                  childName={today.childName} heading={labels?.todayTasks} />
                <ul className="flex flex-col gap-2.5">
                  {today.tasks.map(task => (
                    <li key={`${task.id}:${task.day ?? ''}`}>
                      <TaskRow task={task} next={task === nextTask} busy={taskBusy} onPick={setConfirm}
                        onWithdraw={offline ? undefined : setWithdrawConfirm} />
                    </li>
                  ))}
                </ul>
              </>
            ))}
            {tab === rewardsTab && (offline ? <StatusLine>Conecte-se à internet para ver os prêmios.</StatusLine> : (
              <RewardsTab rewards={rewards?.items ?? []} status={rewards?.status ?? 'loading'}
                starBalance={today.starBalance} redeeming={rewardRequest?.waiting ?? false}
                onRedeem={reward => requestReward(reward.id)} />
            ))}
            {tab === newsTab && (
              <NewsTab games={snapshot.matches} onNext={() => nextStory(false)} items={article ? stories : []} featuredId={article?.id} alreadyRead={embeddedArticle?.alreadyRead}
                statusMessage={newsStatus} error={news?.status === 'error'} onFeature={featureArticle} onOpenArticle={openArticle} />
            )}
          </div>
        </div>
      </main>
      <BottomNav current={tab} todayLabel={labels?.todayTitle} inert={hasOverlay} onNavigate={navigate} />
      {confirm && <TaskConfirmSheet task={confirm} busy={taskBusy} error={proofFailure}
        onCancel={cancelConfirm} onConfirm={submitTask} proof={canAttachProof || (offline && proofEnabled !== undefined) ? {
          enabled: canAttachProof, attachment: photoStatus, hasPhotoRequest: Boolean(photoRequest), onPick: pickPhoto, onClear: clearPhoto,
        } : undefined} />}
      {withdrawConfirm && <TaskWithdrawSheet task={withdrawConfirm} busy={taskBusy}
        onCancel={() => setWithdrawConfirm(undefined)} onConfirm={withdrawTask} />}
      {progress && canReadProgress && (
        <ProgressSheet key={progress.requestId} page={progress.page} tasks={today.tasks} balance={today.starBalance}
          result={snapshot.progress?.requestId === progress.requestId ? snapshot.progress : undefined}
          load={loadProgress} onClose={() => setProgress(undefined)} />
      )}
      {account && <AccountSheet review={review} onProgress={openProgress} onClose={() => setAccount(false)}
        onOpenReview={() => fromAccount({ type: 'openTaskReview' })}
        onRefresh={() => fromAccount({ type: 'retry' })}
        onSignOut={() => fromAccount({ type: 'signOut' })} />}
      {celebration && (
        <Celebration taskName={celebration.name} stars={celebration.starValue}
          {...celebrationProgress(today.tasks, celebration)} starBalance={today.starBalance} onDone={finishCelebration} />
      )}
      {headlineAfterCompletion && (
        <NewsSheet onNext={headline && stories.length > 1 ? () => nextStory(true) : undefined}
          news={headline} alreadyRead={overlayArticle?.alreadyRead} statusMessage={newsStatus}
          onRetry={news?.status === 'error' ? () => dispatch({ type: 'retry' }) : undefined}
          onOpenArticle={openArticle} onClose={() => setHeadlineAfterCompletion(false)} />
      )}
    </div>
  );
}

export function App({ snapshot, dispatch }: { snapshot: OfficialSnapshot; dispatch: Dispatch }) {
  if (snapshot.state === 'today' && snapshot.today && snapshot.scope) {
    const review = snapshot.review;
    if (!snapshot.offline && review && (review.status === 'ready' || review.status === 'loading' || review.status === 'error')) {
      if (review.canManageRewards && review.rewardManager) {
        return <RewardManager key={snapshot.scope} manager={review.rewardManager} games={snapshot.matches} dispatch={dispatch} />;
      }
      if (review.canManageRoutine && review.manager) {
        return <RoutineManager key={snapshot.scope} manager={review.manager} games={snapshot.matches} dispatch={dispatch} />;
      }
      return <TaskReview key={snapshot.scope} review={review} childName={snapshot.today.childName} dispatch={dispatch} />;
    }
    return <FamilyRoutine key={snapshot.scope} snapshot={{ ...snapshot, today: snapshot.today, scope: snapshot.scope }} dispatch={dispatch} />;
  }
  const state = snapshot.state === 'today' ? 'error' : snapshot.state;
  if (state === 'denied' && snapshot.invitation) {
    const { id, inviter, parent } = snapshot.invitation;
    return <AccessScreen title="Convite para a família"
      description={`${inviter} convidou você para entrar como ${parent ? 'responsável' : 'filho'}. Só aceite se reconhecer essa pessoa.`}>
      <Button className="w-full" size="lg" onClick={() => dispatch({ type: 'answerInvite', id, accept: true })}>
        Aceitar convite
      </Button>
      <Button className="w-full" variant="secondary" onClick={() => dispatch({ type: 'answerInvite', id, accept: false })}>
        Recusar
      </Button>
      <Button className="w-full" variant="tertiary" onClick={() => dispatch({ type: 'switchAccount' })}>
        Usar outra conta
      </Button>
    </AccessScreen>;
  }
  const primary = snapshot.canRetry === false && primaryActions[state]?.type === 'retry'
    ? undefined : primaryActions[state];
  return <AuthScreen state={state} detail={snapshot.detail} authenticated={snapshot.authenticated}
    onCheckInvite={() => dispatch({ type: 'retry' })}
    onPrimary={primary ? () => dispatch(primary) : undefined}
    onSignOut={() => dispatch({ type: 'signOut' })}
    onSwitchAccount={() => dispatch({ type: 'switchAccount' })} />;
}
