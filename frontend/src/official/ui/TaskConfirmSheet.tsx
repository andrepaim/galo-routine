import { useState } from 'react';
import type { OfficialTask, TaskProofAttachment, TaskProofFields } from '../contract';
import { Button } from './Button';
import { EmojiTile } from './EmojiTile';
import { Icon } from './Icon';
import { Sheet } from './Sheet';
import { StatusLine } from './StatusLine';
import { starUnit } from './stars';

const noteLimit = 500;

function proofNoteInput(value: string) {
  return Array.from(value).filter(character => !/\p{Cc}/u.test(character) || '\n\r\t'.includes(character))
    .slice(0, noteLimit).join('');
}

interface TaskConfirmSheetProps {
  task: Pick<OfficialTask, 'name' | 'starValue' | 'emoji'>;
  busy: boolean;
  /** "Não", scrim tap; Back and Escape are routed here by App.tsx. */
  onCancel: () => void;
  onConfirm: (fields?: TaskProofFields) => void;
  proof?: {
    enabled: boolean;
    attachment?: Pick<TaskProofAttachment, 'status' | 'photoId' | 'message'>;
    hasPhotoRequest: boolean;
    onPick: () => void;
    onClear: () => void;
  };
  error?: string;
}

export function TaskConfirmSheet({ task, busy, onCancel, onConfirm, proof, error }: TaskConfirmSheetProps) {
  const [expanded, setExpanded] = useState(false);
  const [note, setNote] = useState('');
  const { attachment } = proof ?? {};
  const picking = proof?.enabled && attachment?.status === 'picking';
  const photoId = attachment?.status === 'ready' ? attachment.photoId : undefined;
  const proofNote = note.trim();
  const hasDraft = Boolean(proofNote || photoId);
  const omitProof = !proof?.enabled && (hasDraft || proof?.hasPhotoRequest);
  const confirmLabel = omitProof ? 'Concluir sem comprovante' : attachment?.status === 'error' ? 'Concluir sem foto' : 'Fiz sim!';

  function confirm() {
    if (busy || picking) return;
    onConfirm(proof?.enabled && hasDraft ? {
      ...(proofNote ? { proofNote } : {}),
      ...(photoId ? { proofPhotoId: photoId } : {}),
    } : undefined);
  }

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
      {proof && (proof.enabled ? (
        <div className="w-full">
          <Button variant="tertiary" size="sm" icon="lock" disabled={busy}
            aria-expanded={expanded} aria-controls="completion-proof" onClick={() => setExpanded(value => !value)}
            className="w-full border border-white/10 bg-raised text-chalk">
            {expanded || hasDraft ? 'Comprovante opcional' : 'Adicionar comprovante'}
          </Button>
          {expanded && <section id="completion-proof" className="mt-2.5 flex flex-col gap-3 rounded-2xl bg-raised p-3.5 text-left">
            <p className="m-0 text-sm leading-5 text-mist">Visível apenas na revisão dos responsáveis.</p>
            <div className="flex min-w-0 flex-col gap-1.5">
              <div className="flex flex-wrap items-center justify-between gap-x-2">
                <label htmlFor="completion-note" className="text-sm font-extrabold text-chalk">Nota opcional</label>
                <span id="completion-note-limit" className="text-xs text-mist">{Array.from(note).length}/{noteLimit}</span>
              </div>
              <textarea id="completion-note" rows={3} value={note} disabled={busy} aria-describedby="completion-note-limit"
                autoComplete="off" spellCheck={false} placeholder="Escreva uma nota curta"
                onChange={event => setNote(proofNoteInput(event.target.value))}
                className="min-w-0 resize-y rounded-xl border border-white/15 bg-surface px-3 py-2 text-base leading-6 text-chalk outline-none placeholder:text-ash focus:border-gold disabled:opacity-60" />
            </div>
            {picking ? <>
              <StatusLine>Selecionando foto…</StatusLine>
              <Button variant="tertiary" size="sm" disabled={busy} onClick={proof.onClear}>Cancelar seleção</Button>
            </> : photoId ? <div className="flex flex-wrap items-center justify-between gap-x-3">
              <p role="status" className="m-0 inline-flex items-center gap-2 text-sm font-bold text-gold">
                <Icon name="check" size={18} /> Foto selecionada
              </p>
              <Button variant="tertiary" size="sm" disabled={busy} onClick={proof.onClear}>Remover foto</Button>
            </div> : <>
              {attachment?.status === 'error' && <StatusLine tone="error">{attachment.message || 'A foto não pôde ser anexada.'}</StatusLine>}
              <Button variant="secondary" size="sm" icon="photo" disabled={busy} onClick={proof.onPick}>Escolher foto</Button>
            </>}
          </section>}
        </div>
      ) : <StatusLine className="w-full text-left">Sem conexão para anexar comprovantes. Você pode concluir sem comprovante.</StatusLine>)}
      {busy && proof?.enabled && <StatusLine className="w-full text-left">Enviando tarefa…</StatusLine>}
      {error && <StatusLine tone="error" className="w-full text-left">{error}</StatusLine>}
      <div className="mt-2 flex w-full flex-wrap gap-3">
        <Button variant="secondary" size="lg" disabled={busy} onClick={onCancel} className="flex-[1_1_6rem]">Não</Button>
        <Button size="lg" icon="check" disabled={busy || picking} onClick={confirm}
          className="flex-[1.6_1_8rem] !text-[1.0625rem] !font-black [&>svg]:[stroke-width:3.2]">
          {confirmLabel}
        </Button>
      </div>
    </Sheet>
  );
}

export function TaskWithdrawSheet({ task, busy, onCancel, onConfirm }: Pick<TaskConfirmSheetProps, 'task' | 'busy' | 'onCancel'> & { onConfirm: () => void }) {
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
