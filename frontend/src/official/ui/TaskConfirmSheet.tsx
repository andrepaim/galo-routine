import type { OfficialTask } from '../contract';
import { Button } from './Button';
import { EmojiTile } from './EmojiTile';
import { Icon } from './Icon';
import { Sheet } from './Sheet';
import { starUnit } from './stars';

interface TaskConfirmSheetProps {
  task: Pick<OfficialTask, 'name' | 'starValue' | 'emoji'>;
  busy: boolean;
  /** "Não", scrim tap; Back and Escape are routed here by App.tsx. */
  onCancel: () => void;
  onConfirm: () => void;
}

export function TaskConfirmSheet({ task, busy, onCancel, onConfirm }: TaskConfirmSheetProps) {
  return (
    <Sheet labelledBy="completion-title" onClose={() => { if (!busy) onCancel(); }}
      className="flex flex-col items-center gap-3.5 px-5 pt-0 text-center">
      <EmojiTile emoji={task.emoji} size={72} className="mt-1.5" />
      <div className="flex flex-col items-center gap-1">
        <h3 id="completion-title" className="text-[1.375rem] font-black leading-7 text-chalk">Completar tarefa?</h3>
        <p className="text-[1.0625rem] font-extrabold leading-6 text-mist [overflow-wrap:anywhere]">{task.name}</p>
      </div>
      <p className="inline-flex min-h-9 items-center gap-1.5 rounded-[18px] bg-gold/[.14] pl-2.5 pr-3.5 font-score text-xl font-bold leading-6 text-gold">
        <Icon name="star" size={18} className="shrink-0" />
        +{task.starValue} {starUnit(task.starValue)}
      </p>
      <div className="mt-2 flex w-full flex-wrap gap-3">
        <Button variant="secondary" size="lg" disabled={busy} onClick={onCancel} className="flex-[1_1_6rem]">Não</Button>
        <Button size="lg" icon="check" disabled={busy} onClick={onConfirm}
          className="flex-[1.6_1_8rem] !text-[1.0625rem] !font-black [&>svg]:[stroke-width:3.2]">
          Fiz sim!
        </Button>
      </div>
    </Sheet>
  );
}

export function TaskWithdrawSheet({ task, busy, onCancel, onConfirm }: TaskConfirmSheetProps) {
  return (
    <Sheet labelledBy="withdrawal-title" onClose={onCancel}
      className="flex flex-col items-center gap-3.5 px-5 pt-0 text-center">
      <EmojiTile emoji={task.emoji} size={72} className="mt-1.5" />
      <h3 id="withdrawal-title" className="text-[1.375rem] font-black leading-7 text-chalk">Retirar envio?</h3>
      <p className="text-[1.0625rem] font-extrabold leading-6 text-mist [overflow-wrap:anywhere]">{task.name}</p>
      <p className="text-base text-mist">Você pode enviar a tarefa de novo enquanto ela estiver disponível.</p>
      <div className="mt-2 flex w-full flex-wrap gap-3">
        <Button variant="secondary" size="lg" onClick={onCancel} className="flex-[1_1_8rem]">Manter envio</Button>
        <Button size="lg" disabled={busy} onClick={onConfirm} className="flex-[1_1_8rem]">Retirar envio</Button>
      </div>
    </Sheet>
  );
}
