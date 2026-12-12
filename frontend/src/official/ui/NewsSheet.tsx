import type { GaloNewsItem } from '../../lib/types';
import { Crest } from './Crest';
import { NewsBody, StripeTrim } from './NewsCard';
import { Sheet } from './Sheet';

interface NewsSheetProps {
  /** Without a story the status message fills the headline slot. */
  news?: GaloNewsItem;
  alreadyRead?: boolean;
  statusMessage: string;
  /** Present on error: "Tentar novamente" becomes the primary. */
  onRetry?: () => void;
  onOpenArticle?: (item: GaloNewsItem) => void;
  /** "Fechar" and the scrim. */
  onNext?: () => void;
  onClose: () => void;
}

/** Club headline offered after a task. */
export function NewsSheet({ onNext, news, alreadyRead, statusMessage, onRetry, onOpenArticle, onClose }: NewsSheetProps) {
  return (
    <Sheet label="Notícias do Galo" onClose={onClose} handle={false} className="flex flex-col">
      <StripeTrim />
      <div className="flex flex-col gap-3 px-5 pt-5">
        <div className="flex items-center gap-2.5">
          <Crest size={32} />
          <span className="font-score text-base font-bold uppercase leading-5 tracking-[0.14em] text-gold">Notícias do Galo</span>
        </div>
        <NewsBody news={news} alreadyRead={alreadyRead} statusMessage={statusMessage}
          onRetry={onRetry} onOpenArticle={onOpenArticle} actionSize="lg">
          <div className="flex flex-wrap gap-2 text-center font-extrabold leading-5">
            {onNext && <button type="button" className="min-h-12 flex-1 basis-36 rounded-2xl text-mist" onClick={onNext}>
              Outra manchete
            </button>}
            <button type="button" onClick={onClose} className="min-h-12 flex-1 basis-24 rounded-2xl text-chalk">
              Fechar
            </button>
          </div>
        </NewsBody>
      </div>
    </Sheet>
  );
}
