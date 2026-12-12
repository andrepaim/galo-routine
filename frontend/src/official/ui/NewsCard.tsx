import type { CSSProperties, ReactNode, Ref } from 'react';
import type { GaloNewsItem } from '../../lib/types';
import { Button } from './Button';
import { newsDate, newsSummary } from './news';

/** 10 px jersey-stripe trim at the top of a news card or sheet. */
export function StripeTrim() {
  return <div aria-hidden="true" className="gs-stripes h-2.5 shrink-0" style={{ '--gs-stripe': '14px' } as CSSProperties} />;
}

interface NewsBodyProps {
  news?: GaloNewsItem;
  alreadyRead?: boolean;
  /** Shown in the headline slot when there is no story. */
  statusMessage?: string;
  onOpenArticle?: (item: GaloNewsItem) => void;
  /** With no story: the primary becomes "Tentar novamente". */
  onRetry?: () => void;
  /** 56 in a sheet, 52 on a card. */
  actionSize?: 'lg' | 'md';
  headingRef?: Ref<HTMLHeadingElement>;
  children?: ReactNode;
}

/** Source pill and date, headline, summary and the primary action. */
export function NewsBody({ news, alreadyRead, statusMessage, onOpenArticle, onRetry, actionSize = 'md', headingRef, children }: NewsBodyProps) {
  const summary = news && newsSummary(news);
  return (
    <>
      {news && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="rounded-[10px] bg-gold/[.14] px-[9px] py-[3px] font-score text-[0.8125rem] font-bold uppercase leading-4 tracking-[0.08em] text-gold [overflow-wrap:anywhere]">
            {news.source}
          </span>
          <time dateTime={news.publishedAt} className="text-[0.75rem] leading-4 text-mist">{newsDate(news.publishedAt)}</time>
          {!onOpenArticle && <span className="text-[0.75rem] leading-4 text-mist">Salva no aparelho</span>}
          {alreadyRead && <span className="text-[0.75rem] font-bold leading-4 text-mist">Já lida</span>}
        </div>
      )}
      {news ? (
        <h2 ref={headingRef} tabIndex={-1} data-news-headline
          className="m-0 line-clamp-4 text-[1.375rem] font-black leading-[1.75rem] tracking-[-0.2px] outline-none [overflow-wrap:anywhere] [text-wrap:pretty]">
          {news.title}
        </h2>
      ) : (
        <p role="status" data-news-headline className="m-0 text-[1.375rem] font-black leading-[1.75rem] tracking-[-0.2px]">
          {statusMessage}
        </p>
      )}
      {summary && (
        <p className="m-0 line-clamp-3 text-[0.9375rem] font-semibold leading-[1.375rem] text-mist [overflow-wrap:anywhere] [text-wrap:pretty]">
          {summary}
        </p>
      )}
      {news ? onOpenArticle && (
        <Button size={actionSize} className="mt-1 w-full font-black" onClick={() => onOpenArticle(news)}>
          Ler artigo completo
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6}
            strokeLinecap="round" strokeLinejoin="round" className="shrink-0" focusable="false"><path d="M8 16L17 7M9 7h8v8" /></svg>
        </Button>
      ) : onRetry && (
        <Button size={actionSize} icon="refresh" className="mt-1 w-full font-black" onClick={onRetry}>Tentar novamente</Button>
      )}
      {children}
    </>
  );
}
