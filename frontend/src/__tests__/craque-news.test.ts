import { afterEach, describe, expect, it } from 'vitest';
import { cachedNews, newsKey, parseNews, recentStories } from '../craque/news';
import { teams } from '../craque/football';

const now = Date.parse('2026-12-17T14:00:00Z');
const item = (title: string, age = 1, subtitle = 'Resumo do jogo') =>
  '<item><title>' + title + '</title><pubDate>' + new Date(now - age * 60000).toUTCString() + '</pubDate>' +
  '<atom:subtitle>' + subtitle + '</atom:subtitle><description><![CDATA[<img src="https://example.org/">]]></description></item>';
const feed = (items: string, slug = 'atletico-mg') =>
  '<rss xmlns:atom="http://www.w3.org/2005/Atom"><channel><link>https://ge.globo.com/futebol/times/' + slug + '/</link>' + items + '</channel></rss>';
afterEach(() => localStorage.clear());

describe('team news', () => {
  it('reads each club feed and stores only the plain headline, summary and time', () => {
    for (const { id } of teams.slice(1)) {
      const rss = feed(item('Camisa &amp; bola'), id === 'atletico' ? 'atletico-mg' : id);
      expect(parseNews(id, rss, now)).toEqual([{ title: 'Camisa & bola', summary: 'Resumo do jogo', published: now - 60000 }]);
    }
  });

  it('rejects the wrong channel, document types, invalid dates and broken markup', () => {
    const xml = feed(item('Partida de hoje'));
    for (const data of [xml.replace('atletico-mg', 'flamengo'), '<!DOCTYPE rss>' + xml, xml.slice(0, -10),
      xml.replace(/<pubDate>.*?<\/pubDate>/, ''), null, {}]) {
      expect(() => parseNews('atletico', data, now)).toThrow();
    }
    expect(() => parseNews('neutral', xml, now)).toThrow();
  });

  it('orders and deduplicates recent stories while screening sensitive terms, links and markup', () => {
    const xml = feed(item('Primeira', 2) + item('Primeira', 1) + item('Outras', 5) + item('Futura', -10) +
      item('Antiga', 5000) + item('Dicas de apostas') + item('Treino', 2, 'Agressão no estádio') +
      item('Visite https://example.org') + item('&lt;iframe&gt;'));
    expect(parseNews('atletico', xml, now).map(i => i.title)).toEqual(['Primeira', 'Outras']);
    expect(recentStories(parseNews('atletico', xml, now), now + 3 * 86400000)).toEqual([]);
    expect(parseNews('atletico', feed(Array.from({ length: 20 }, (_, i) => item('Jogo ' + i, i)).join('')), now)).toHaveLength(8);
  });

  it('isolates cached headlines and ignores malformed data', () => {
    localStorage.setItem(newsKey, JSON.stringify({ team: 'cruzeiro', updated: Date.now(), stories: [
      { title: 'Treino', summary: '', published: Date.now() }, { title: '<script>', summary: '', published: Date.now() },
    ] }));
    expect(cachedNews('cruzeiro').stories).toHaveLength(1);
    expect(cachedNews('atletico').stories).toEqual([]);
    localStorage.setItem(newsKey, '{');
    expect(cachedNews('cruzeiro').stories).toEqual([]);
  });
});
