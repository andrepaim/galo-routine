import type { OfficialTask } from '../contract';
import { taskRowState, type TaskRowState } from './childModel';
import { EmojiTile } from './EmojiTile';
import { Icon, type IconName } from './Icon';
import { starUnit } from './stars';
import './today.css';

const statusText: Record<Exclude<TaskRowState, 'pending'>, { icon?: IconName; text: string; className: string }> = {
  rejected: { icon: 'refresh', text: 'Pode enviar novamente', className: 'text-chalk' },
  submitted: { icon: 'clock', text: 'Aguardando aprovação', className: 'text-mist' },
  queued: { icon: 'clock', text: 'Aguardando sincronização', className: 'text-mist' },
  done: { icon: 'check', text: 'Concluída', className: 'text-ash' },
  unavailable: { text: 'Envio indisponível', className: 'text-ash' },
};

const rowClass: Record<TaskRowState, string> = {
  pending: 'bg-surface border-transparent',
  rejected: 'bg-surface border-transparent',
  submitted: 'bg-surface border-transparent',
  queued: 'bg-surface border-transparent',
  done: 'bg-transparent border-raised',
  unavailable: 'bg-surface border-transparent opacity-60',
};

const coinClass: Record<TaskRowState, string> = {
  pending: 'border-2 border-gold text-gold',
  rejected: 'border-2 border-gold text-gold',
  submitted: 'border-2 border-dashed border-gold-soft-border text-gold-soft',
  queued: 'border-2 border-dashed border-gold-soft-border text-gold-soft',
  done: 'bg-gold text-gold-ink',
  unavailable: 'border-2 border-ash text-ash',
};

interface TaskRowProps {
  task: OfficialTask;
  /** First task still to do: gold border and the "Próxima" tag. */
  next?: boolean;
  /** A submission is in flight: nothing else can be sent. */
  busy?: boolean;
  onPick: (task: OfficialTask) => void;
  onWithdraw?: (task: OfficialTask) => void;
}

/**
 * One task of Hoje. The whole row is a single button; rows that cannot be sent are disabled
 * buttons, so their state stays in the accessible name and the row keeps its role across updates.
 */
export function TaskRow({ task, next = false, busy = false, onPick, onWithdraw }: TaskRowProps) {
  const state = taskRowState(task);
  const withdraw = state === 'submitted' && task.withdrawal && onWithdraw;
  const actionable = state === 'pending' || state === 'rejected' || Boolean(withdraw);
  const highlighted = next && state === 'pending';
  const status = state === 'pending' ? undefined : statusText[state];

  return (
    <button type="button" data-state={state} disabled={!actionable || busy} onClick={() => (withdraw || onPick)(task)}
      className={`gs-task flex min-h-[68px] w-full items-center rounded-[20px] border-2 px-3 py-2.5 text-left ${actionable ? 'gs-press' : 'cursor-default'} ${rowClass[state]} ${highlighted ? '!border-gold' : ''}`}>
      <span className="gs-task-body">
        <EmojiTile emoji={task.emoji} size={44} dimmed={state === 'done'} className={`gs-task-tile ${state === 'done' ? '!bg-surface' : ''}`} />
        <span className="gs-task-text flex min-w-0 flex-1 flex-col gap-0.5">
          <span className={`text-base font-extrabold leading-5 [overflow-wrap:break-word] ${state === 'done' ? 'text-mist' : 'text-chalk'}`}>
            {task.name}
          </span>
          {' '}
          {status ? (
            <span className={`flex items-center gap-1.5 text-[0.8125rem] font-bold leading-4 ${status.className}`}>
              {status.icon && <Icon name={status.icon} size={14} className="shrink-0 [stroke-width:2.8]" />}
              {status.text}
            </span>
          ) : (task.startTime || highlighted) && (
            <span className="flex flex-wrap items-center gap-x-2 text-[0.8125rem] font-bold leading-4 text-ash">
              {task.startTime && <span>{task.startTime}</span>}
              {task.startTime && highlighted && ' '}
              {highlighted && (
                <span className="font-score text-[0.8125rem] font-bold uppercase tracking-[0.1em] text-gold">Próxima</span>
              )}
            </span>
          )}
          {withdraw && <span className="text-[0.8125rem] font-bold leading-4 text-gold">Retirar envio</span>}
        </span>
        {' '}
        <span className={`gs-task-coin flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full px-1.5 font-score text-xl font-bold leading-none ${coinClass[state]}`}>
          +{task.starValue}
          {' '}
          <span className="sr-only">{starUnit(task.starValue)}</span>
        </span>
      </span>
    </button>
  );
}
