import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { GaloNewsItem } from '../../lib/types';
import { NewsSheet } from '../../official/ui/NewsSheet';
import { NewsTab } from '../../official/ui/NewsTab';

const items: GaloNewsItem[] = [
  { id: 'n1', title: 'Galo vence clássico no Mineirão', summary: 'Com dois gols no segundo tempo, o Atlético virou o jogo.',
    url: 'https://example.com/1', source: 'ge', publishedAt: '2026-12-11T15:00:00Z' },
  { id: 'n2', title: 'Hulk renova contrato até 2027', summary: 'Hulk renova contrato até 2027',
    url: 'https://example.com/2', source: 'Itatiaia', publishedAt: '2026-12-10T15:00:00Z' },
  { id: 'n3', title: 'Base conquista título sub-17', summary: 'Curto demais',
    url: 'https://example.com/3', source: 'O Tempo', publishedAt: '2026-12-09T15:00:00Z' },
];

describe('NewsSheet', () => {
  it('shows a story as a labelled dialog and opens the article', () => {
    const onOpenArticle = vi.fn();
    const onClose = vi.fn();
    render(<NewsSheet news={items[0]} statusMessage="Carregando notícias…" onOpenArticle={onOpenArticle} onClose={onClose} />);
    const dialog = screen.getByRole('dialog', { name: 'Notícias do Galo' });
    expect(within(dialog).getByRole('heading', { name: items[0].title })).toBeVisible();
    expect(within(dialog).getByText(items[0].summary)).toBeVisible();
    expect(within(dialog).getByText('ge')).toBeVisible();
    expect(within(dialog).getByText('11/12/2026')).toBeVisible();
    expect(screen.queryByText('Carregando notícias…')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ler artigo completo' }));
    expect(onOpenArticle).toHaveBeenCalledWith(items[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('hides a summary that repeats the title or is too short', () => {
    const { rerender } = render(<NewsSheet news={items[1]} statusMessage="" onOpenArticle={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getAllByText(items[1].title)).toHaveLength(1);
    rerender(<NewsSheet news={items[2]} statusMessage="" onOpenArticle={vi.fn()} onClose={vi.fn()} />);
    expect(screen.queryByText('Curto demais')).toBeNull();
  });

  it.each(['Carregando notícias…', 'Nenhuma notícia disponível.'])('shows "%s" without an action', message => {
    render(<NewsSheet statusMessage={message} onOpenArticle={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByRole('status')).toHaveTextContent(message);
    expect(screen.queryByRole('button', { name: /Ler artigo|Tentar novamente/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Fechar' })).toBeVisible();
  });

  it('offers a retry on error', () => {
    const onRetry = vi.fn();
    render(<NewsSheet statusMessage="Não foi possível carregar as notícias." onRetry={onRetry} onOpenArticle={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByRole('status')).toHaveTextContent('Não foi possível carregar as notícias.');
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('closes from the scrim', () => {
    const onClose = vi.fn();
    const { container } = render(<NewsSheet news={items[0]} statusMessage="" onOpenArticle={vi.fn()} onClose={onClose} />);
    fireEvent.click(container.querySelector('[aria-hidden="true"].absolute')!);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('NewsTab', () => {
  const tab = (props: Partial<Parameters<typeof NewsTab>[0]> = {}) => {
    const onFeature = vi.fn();
    const onOpenArticle = vi.fn();
    const view = render(<NewsTab items={items} statusMessage="Carregando notícias…" onFeature={onFeature} onOpenArticle={onOpenArticle} {...props} />);
    return { onFeature, onOpenArticle, ...view };
  };

  it('features the first story by default and lists the others', () => {
    tab();
    expect(screen.getByRole('article')).toHaveTextContent(items[0].title);
    const rows = within(screen.getByRole('list')).getAllByRole('button');
    expect(rows.map(row => row.textContent)).toEqual([
      expect.stringContaining(items[1].title), expect.stringContaining(items[2].title),
    ]);
    expect(rows[0]).toHaveTextContent('Itatiaia · 10/12/2026');
    expect(screen.getByRole('heading', { name: 'Mais notícias' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Fechar' })).toBeNull();
    expect(screen.queryByText('Próxima notícia')).toBeNull();
  });

  it('features the selected story and opens it', () => {
    const { onOpenArticle } = tab({ featuredId: 'n2' });
    expect(screen.getByRole('article')).toHaveTextContent(items[1].title);
    expect(within(screen.getByRole('list')).queryByText(items[1].title)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ler artigo completo' }));
    expect(onOpenArticle).toHaveBeenCalledWith(items[1]);
  });

  it('features a story from the list', () => {
    const { onFeature, rerender } = tab();
    fireEvent.click(screen.getByRole('button', { name: new RegExp(items[2].title) }));
    expect(onFeature).toHaveBeenCalledWith('n3');
    rerender(<NewsTab items={items} featuredId="n3" statusMessage="" onFeature={onFeature} onOpenArticle={vi.fn()} />);
    expect(screen.getByRole('heading', { name: items[2].title })).toHaveFocus();
  });

  it('shows no list for a single story', () => {
    tab({ items: [items[0]] });
    expect(screen.getByRole('article')).toBeVisible();
    expect(screen.queryByText('Mais notícias')).toBeNull();
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('shows the status when there is nothing to feature', () => {
    tab({ items: [], statusMessage: 'Nenhuma notícia disponível.' });
    expect(screen.getByRole('status')).toHaveTextContent('Nenhuma notícia disponível.');
    expect(screen.queryByRole('article')).toBeNull();
  });
});
