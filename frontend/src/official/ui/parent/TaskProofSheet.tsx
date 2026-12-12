import { useState } from 'react';
import type { ReviewProof } from '../../contract';
import { Button } from '../Button';
import { Icon } from '../Icon';
import { Sheet } from '../Sheet';
import { StatusLine } from '../StatusLine';

const jpegPrefix = 'data:image/jpeg;base64,';
const photoLimit = 200 * 1024;

function privateJpeg(preview: string) {
  if (!preview.startsWith(jpegPrefix)) return undefined;
  const encoded = preview.slice(jpegPrefix.length);
  if (encoded.length > 4 * Math.ceil(photoLimit / 3) || encoded.length % 4 !== 0 ||
      !encoded.startsWith('/9j/') || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) return undefined;
  const padding = encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0;
  return encoded.length / 4 * 3 - padding <= photoLimit ? preview : undefined;
}

function ProofPhoto({ preview }: { preview: string }) {
  const [failed, setFailed] = useState(false);
  const source = privateJpeg(preview);
  if (failed || !source) return <StatusLine tone="error">Não foi possível exibir a foto.</StatusLine>;
  return (
    <img src={source} alt="Foto anexada à tarefa" draggable={false}
      onContextMenu={event => event.preventDefault()} onError={() => setFailed(true)}
      className="max-h-[48vh] w-full select-none rounded-2xl bg-pitch object-contain" />
  );
}

export function TaskProofSheet({ taskName, proof, onClose }: {
  taskName: string;
  proof?: ReviewProof;
  onClose: () => void;
}) {
  return (
    <Sheet labelledBy="task-proof-title" onClose={onClose} className="flex flex-col gap-4 px-5">
      <div className="flex flex-col gap-1">
        <h2 id="task-proof-title" className="m-0 flex items-center gap-2 text-[1.375rem] font-black leading-7 text-chalk">
          <Icon name="lock" size={21} className="shrink-0 text-gold" />
          <span className="min-w-0 [overflow-wrap:anywhere]">Comprovante da tarefa</span>
        </h2>
        <p className="m-0 text-base leading-6 text-mist [overflow-wrap:anywhere]">{taskName}</p>
      </div>
      {(!proof || proof.status === 'loading') && <StatusLine>Carregando comprovante…</StatusLine>}
      {proof?.status === 'error' && <StatusLine tone="error">{proof.message || 'Não foi possível carregar o comprovante.'}</StatusLine>}
      {proof?.status === 'empty' && <StatusLine>Esta tarefa foi enviada sem comprovante.</StatusLine>}
      {proof?.status === 'ready' && <>
        {proof.note && <div className="flex flex-col gap-1.5 rounded-2xl bg-raised p-3.5">
          <h3 className="m-0 text-sm font-extrabold text-mist">Nota</h3>
          <p className="m-0 whitespace-pre-wrap text-base leading-6 text-chalk [overflow-wrap:anywhere]">{proof.note}</p>
        </div>}
        {proof.preview && <ProofPhoto key={proof.requestId} preview={proof.preview} />}
        {!proof.note && !proof.preview && <StatusLine>Comprovante indisponível.</StatusLine>}
      </>}
      <Button variant="secondary" size="lg" onClick={onClose} className="w-full">Fechar</Button>
    </Sheet>
  );
}
