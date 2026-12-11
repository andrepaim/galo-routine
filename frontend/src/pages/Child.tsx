import React, { useState, useRef, useCallback, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useAuthStore, useCompletionStore, useRewardStore } from '../lib/stores';
import { useTodayTasks } from '../lib/hooks/useTodayTasks';
import { useCurrentPeriod } from '../lib/hooks/useCurrentPeriod';
import { useGaloSchedule, pickNextNews } from '../lib/hooks/useGaloSchedule';
import { getGaloNewsState, addShownNewsId } from '../lib/api/db';
import { GaloCelebration } from '../components/galo/GaloCelebration';
import { GaloNewsCard } from '../components/galo/GaloNewsCard';
import { CanguruBonusModal } from '../components/canguru/CanguruBonusModal';
import type { CompletionProof, TodayTask, GaloNewsItem } from '../lib/types';
import type { Reward } from '../lib/types';
import { familyDate } from '../lib/utils/time';
import { makePhotoProof, MAX_PROOF_NOTE_LENGTH } from '../lib/utils/completionProof';
import { ApiError } from '../lib/api/client';
import { ChildHeader, ChildTasks } from '../components/child/ChildRoutine';
import { ChildRewards } from '../components/child/ChildRewards';
import { TaskConfirmation } from '../components/child/TaskConfirmation';

const originalPreview = import.meta.env.MODE === 'original';

interface ChildProps {
  rewardsOnly?: boolean;
  onOverlayChange?: (open: boolean) => void;
}

export default function Child({ rewardsOnly = false, onOverlayChange }: ChildProps) {
  const navigate = useNavigate();
  const childName = useAuthStore((s) => s.childName);
  const familyId = useAuthStore((s) => s.familyId);
  const family = useAuthStore((s) => s.family);
  const { activePeriod } = useCurrentPeriod();
  const { todayTasks, isLoading } = useTodayTasks();
  const markTaskDone = useCompletionStore((s) => s.markTaskDone);
  const allRewards = useRewardStore((s) => s.rewards);
  const redemptions = useRewardStore((s) => s.redemptions);
  const redeemReward = useRewardStore((s) => s.redeemReward);
  const rewards = React.useMemo(() => allRewards.filter((r) => r.isActive), [allRewards]);

  const starBalance = family?.starBalance || 0;
  const [actionError, setActionError] = useState('');
  const [taskBusy, setTaskBusy] = useState(false);
  const [redeeming, setRedeeming] = useState(false);
  const [confirmTask, setConfirmTask] = useState<TodayTask | null>(null);
  const [proofKind, setProofKind] = useState<CompletionProof['kind']>('note');
  const [proofNote, setProofNote] = useState('');
  const [proofPhoto, setProofPhoto] = useState<File | null>(null);
  const [proofError, setProofError] = useState('');
  const [celebrationTask, setCelebrationTask] = useState<{ name: string; stars: number } | null>(null);
  const [canguruBonus, setCanguruBonus] = useState(false);
  const [newsItem, setNewsItem] = useState<GaloNewsItem | null>(null);
  const { schedule } = useGaloSchedule();
  const hasOverlay = Boolean(confirmTask || celebrationTask || newsItem);

  useEffect(() => {
    onOverlayChange?.(hasOverlay);
    return () => onOverlayChange?.(false);
  }, [hasOverlay, onOverlayChange]);

  const handleCompleteTask = (task: TodayTask) => {
    setProofKind('note');
    setProofNote('');
    setProofPhoto(null);
    setProofError('');
    setConfirmTask(task);
  };

  const confirmCompleteTask = async () => {
    if (!familyId || !activePeriod?.id || !confirmTask || taskBusy) return;
    setTaskBusy(true);
    setActionError('');
    setProofError('');
    const needsProof = confirmTask.requiresProof;
    let proof: CompletionProof | undefined;
    try {
      if (needsProof) {
        if (proofKind === 'photo') {
          if (!proofPhoto) throw new Error('Escolha uma foto para enviar.');
          proof = await makePhotoProof(proofPhoto);
        } else {
          const note = proofNote.trim();
          if (!note) throw new Error('Escreva uma nota para enviar.');
          proof = { kind: 'note', note };
        }
      }
    } catch (error) {
      setProofError(error instanceof Error ? error.message : 'Confira o comprovante.');
      setTaskBusy(false);
      return;
    }

    try {
      await markTaskDone(familyId, activePeriod.id, confirmTask, familyDate(new Date(), family?.timeZone), proof);
      navigator.vibrate?.(50);
      setCelebrationTask({ name: confirmTask.name, stars: confirmTask.starValue || 1 });
      setConfirmTask(null);
      setProofPhoto(null);
      setProofNote('');
    } catch (error) {
      if (error instanceof ApiError && error.code === 'PROOF_REQUIRED') {
        setConfirmTask({ ...confirmTask, requiresProof: true });
        setProofError('Esta tarefa precisa de um comprovante.');
      } else if (needsProof) {
        setProofError(error instanceof ApiError && error.status === 404 && !error.code
          ? 'Atualize o servidor da família para enviar comprovantes.'
          : 'Não foi possível enviar o comprovante. Confira e tente novamente.');
      } else {
        setConfirmTask(null);
        setActionError('Não foi possível enviar a tarefa. Tente novamente.');
      }
    } finally {
      setTaskBusy(false);
    }
  };

  const handleCelebrationDone = () => {
    setCelebrationTask(null);
    if (originalPreview) void showGaloNews();
    else setCanguruBonus(true);
  };

  const handleCanguruBonusDone = async () => {
    setCanguruBonus(false);
    await showGaloNews();
  };

  const showGaloNews = async () => {
    if (!familyId || !schedule?.news?.length) return;
    try {
      const shownIds = await getGaloNewsState(familyId);
      const next = pickNextNews(schedule.news, shownIds, originalPreview);
      if (next) setNewsItem(next);
    } catch (err) {
      console.error('[GaloNews] failed to fetch news state:', err);
    }
  };

  const handleCloseNews = useCallback(async () => {
    if (newsItem && familyId) {
      try {
        await addShownNewsId(familyId, newsItem.id);
      } catch (err) {
        console.error('[GaloNews] failed to save shownId:', err);
      }
    }
    setNewsItem(null);
  }, [familyId, newsItem]);

  const cancelCompleteTask = useCallback(() => {
    setConfirmTask(null);
    setProofPhoto(null);
    setProofNote('');
  }, []);

  useEffect(() => {
    if (!originalPreview || !hasOverlay) return;
    const dismissOverlay = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return;
      event.preventDefault();
      if (taskBusy || celebrationTask) return;
      if (confirmTask) cancelCompleteTask();
      else if (newsItem) void handleCloseNews();
    };
    window.addEventListener('galo-original-back', dismissOverlay);
    window.addEventListener('keydown', dismissOverlay);
    return () => {
      window.removeEventListener('galo-original-back', dismissOverlay);
      window.removeEventListener('keydown', dismissOverlay);
    };
  }, [cancelCompleteTask, celebrationTask, confirmTask, handleCloseNews, hasOverlay, newsItem, taskBusy]);

  const handleRedeemReward = async (reward: Reward) => {
    if (!familyId || starBalance < reward.starCost || redeeming) return;
    setRedeeming(true);
    setActionError('');
    navigator.vibrate?.(80);
    try {
      await redeemReward(familyId, reward);
    } catch {
      setActionError('Não foi possível resgatar o prêmio. Verifique seu saldo e a disponibilidade.');
    } finally {
      setRedeeming(false);
    }
  };

  const ballTapCount = useRef(0);
  const ballTapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleBallTap = useCallback(() => {
    navigator.vibrate?.(30);
    ballTapCount.current += 1;

    if (ballTapTimer.current) clearTimeout(ballTapTimer.current);

    if (ballTapCount.current >= 3) {
      ballTapCount.current = 0;
      navigator.vibrate?.([50, 30, 50]);
      navigate('/parent-pin');
      return;
    }

    ballTapTimer.current = setTimeout(() => {
      ballTapCount.current = 0;
    }, 1500);
  }, [navigate]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-galo-black flex items-center justify-center">
        <span className="text-5xl animate-pulse">⭐</span>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-galo-black safe-top">
      <div className="p-4 pb-12 overflow-y-auto" inert={originalPreview && hasOverlay}>
        <ChildHeader childName={childName || 'Vitor'} starBalance={starBalance} onMascotTap={handleBallTap}
          date={format(new Date(), "EEEE, d 'de' MMMM", { locale: ptBR })} />
        {actionError && <p role="alert" className="mb-4 text-accent-red">{actionError}</p>}
        {!rewardsOnly && (
          <ChildTasks tasks={todayTasks} completionStars={(task) => task.starValue || 1}
            isCompleted={(task) => task.completion?.status === 'approved' || task.completion?.status === 'pending'}
            onComplete={handleCompleteTask} />
        )}

        {/* Canguru Section */}
        {!originalPreview && (() => {
          const examDate = new Date('2026-03-19T12:00:00');
          const daysLeft = Math.ceil((examDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
          if (daysLeft <= 0 || daysLeft > 30) return null;
          return (
            <div className="mb-6 animate-fade-in-up">
              <div className="bg-card-bg border border-star-gold rounded-xl p-4">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="text-2xl">🦘</span>
                    <span className="text-lg font-bold text-text-primary">Treino Canguru</span>
                  </div>
                  <span className="text-xs font-bold text-star-gold bg-star-gold/10 px-2 py-1 rounded-full">
                    {daysLeft === 1 ? '1 dia!' : `${daysLeft} dias!`}
                  </span>
                </div>
                <p className="text-sm text-text-secondary mb-3">
                  Nível E (Ecolier). Bora treinar! 💪
                </p>
                <button
                  onClick={() => navigate('/child/canguru')}
                  className="w-full py-3 bg-star-gold text-galo-black font-bold rounded-xl active:scale-95 transition-all"
                >
                  Treinar agora →
                </button>
              </div>
            </div>
          );
        })()}

        <ChildRewards rewards={rewards} rewardsOnly={rewardsOnly} starBalance={starBalance} redeeming={redeeming}
          isPending={(reward) => redemptions.some((item) => item.rewardId === reward.id && item.status === 'pending')}
          onRedeem={handleRedeemReward} />
      </div>

      {confirmTask && (
        <TaskConfirmation name={confirmTask.name} stars={confirmTask.starValue || 0}
          wide={confirmTask.requiresProof} busy={taskBusy} onCancel={cancelCompleteTask} onConfirm={confirmCompleteTask}>
        {confirmTask.requiresProof && (
          <fieldset className="w-full mb-4 text-left" disabled={taskBusy}>
            <legend className="mb-2 text-sm font-semibold text-text-primary">Comprovante</legend>
            <div className="flex gap-4 mb-3 text-sm text-text-secondary">
              <label><input type="radio" name="proof-kind" checked={proofKind === 'note'} onChange={() => setProofKind('note')} /> Nota</label>
              <label><input type="radio" name="proof-kind" checked={proofKind === 'photo'} onChange={() => setProofKind('photo')} /> Foto</label>
            </div>
            {proofKind === 'note' ? (
              <label className="block text-sm text-text-secondary">
                Nota sobre a tarefa
                <textarea value={proofNote} onChange={(event) => setProofNote(event.target.value)}
                  className="block w-full mt-1 p-2 rounded border border-card-border bg-galo-black text-text-primary"
                  rows={3} maxLength={MAX_PROOF_NOTE_LENGTH} />
              </label>
            ) : (
              <label className="block text-sm text-text-secondary">
                Escolher foto
                <input type="file" accept="image/*" onChange={(event) => setProofPhoto(event.target.files?.[0] ?? null)}
                  className="block w-full mt-1 text-sm text-text-primary" />
                {proofPhoto && <span className="block mt-1 break-words">{proofPhoto.name}</span>}
              </label>
            )}
            {proofError && <p role="alert" className="mt-2 text-sm text-accent-red">{proofError}</p>}
          </fieldset>
        )}
        </TaskConfirmation>
      )}

      {/* Celebration overlay */}
      {celebrationTask && (
        <GaloCelebration
          taskName={celebrationTask.name}
          stars={celebrationTask.stars}
          onDone={handleCelebrationDone}
        />
      )}

      {/* Canguru bonus challenge */}
      {!originalPreview && canguruBonus && (
        <CanguruBonusModal onDone={handleCanguruBonusDone} />
      )}

      {/* Galo News card */}
      {newsItem && (
        <GaloNewsCard news={newsItem} onClose={handleCloseNews} />
      )}
    </div>
  );
}
