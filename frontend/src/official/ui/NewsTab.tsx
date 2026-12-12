import { useEffect, useRef } from 'react';
import type { GaloNewsItem } from '../../lib/types';
import type { ClubMatch } from '../contract';
import { MatchBoard } from './MatchBoard';
import { Icon } from './Icon';
import { NewsBody, StripeTrim } from './NewsCard';
import { newsDate } from './news';
import { StatusLine } from './StatusLine';
import { capsLabel } from './styles';

interface NewsTabProps {
  items: GaloNewsItem[];
  games?: ClubMatch[];
  onNext?: () => void;
  /** The story shown as the card; falls back to the first item. */
  featuredId?: string;
  alreadyRead?: boolean;
  /** Shown when there is nothing to feature. */
  statusMessage: string;
  /** The news failed to load: the status line is an alert in `danger`. */
  error?: boolean;
  /** A "Mais notícias" row was tapped. */
  onFeature: (id: string) => void;
  onOpenArticle?: (item: GaloNewsItem) => void;
}

/** Content of the Notícias tab: the featured story, then the other stories. */
export function NewsTab({ games, onNext, items, featuredId, alreadyRead, statusMessage, error = false, onFeature, onOpenArticle }: NewsTabProps) {
  const featured = items.find(item => item.id === featuredId) ?? items[0];
  const heading = useRef<HTMLHeadingElement>(null);
  const picked = useRef(false);

  // After a row is tapped, take the reader (and focus) up to the story it opened.
  useEffect(() => {
    if (!picked.current) return;
    picked.current = false;
    heading.current?.focus();
    heading.current?.scrollIntoView?.({ block: 'center' });
  }, [featured?.id]);

  if (!featured) {
    return <><StatusLine tone={error ? 'error' : 'info'}>{statusMessage}</StatusLine>
      {games && <MatchBoard games={games} />}</>;
  }

  const others = items.filter(item => item.id !== featured.id);
  return (
    <div className="flex flex-col gap-5">
      <article className="flex flex-col overflow-hidden rounded-3xl bg-surface">
        <StripeTrim />
        <div className="flex flex-col gap-3 p-[18px]">
          <NewsBody news={featured} alreadyRead={alreadyRead} onOpenArticle={onOpenArticle} headingRef={heading} />
          {others.length > 0 && onNext && <button type="button"
            onClick={() => { picked.current = true; onNext(); }}
            className="flex min-h-11 items-center justify-center gap-2 font-extrabold text-mist">
            Próxima manchete <Icon name="chevron" size={16} />
          </button>}
        </div>
      </article>
      {games && <MatchBoard games={games} />}
      {others.length > 0 && (
        <section aria-labelledby="more-news" className="flex flex-col gap-2.5">
          <h2 id="more-news" className={`m-0 ${capsLabel}`}>
            Mais notícias
          </h2>
          <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
            {others.map(item => (
              <li key={item.id}>
                <button type="button" data-news-id={item.id}
                  onClick={() => { picked.current = true; onFeature(item.id); }}
                  className="flex min-h-11 w-full items-center gap-3 rounded-[20px] bg-surface p-3.5 text-left">
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="line-clamp-3 text-[0.9375rem] font-extrabold leading-5 [overflow-wrap:anywhere] [text-wrap:pretty]">
                      {item.title}
                    </span>
                    <span className="text-[0.8125rem] leading-4 text-ash [overflow-wrap:anywhere]">
                      {item.source} · <time dateTime={item.publishedAt}>{newsDate(item.publishedAt)}</time>
                    </span>
                  </span>
                  <Icon name="chevron" size={20} className="shrink-0 text-ash" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
