import { defaultTeam } from '../../edition';
import { useState } from 'react';
import type { ClubMatch } from '../../contract';
import { Button } from '../Button';
import { Icon } from '../Icon';
import { dayLabel, matchLabel, useMatchClock } from '../matches';
import { Field } from './Form';
import { inputField } from './styles';

export function MatchIdeas({ games, reward, busy, onDraft }: {
  games?: ClubMatch[]; reward?: boolean; busy: boolean; onDraft: (game: ClubMatch, alternate: boolean) => void;
}) {
  const { upcoming } = useMatchClock(games);
  const [selection, setSelection] = useState('');
  const selected = upcoming.find(game => game.date + game.time === selection) ?? upcoming[0];
  if (!selected) return null;
  return (
    <details className="group rounded-[20px] bg-surface px-4 py-1">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 font-extrabold">
        <span aria-hidden="true">⚽</span>
        {reward ? 'Prêmios do dia de jogo' : 'Desafio do dia de jogo'}
        <Icon name="chevron" size={18} className="ml-auto shrink-0 text-gold group-open:rotate-90" />
      </summary>
      <div className="flex flex-col gap-3 pb-4 pt-1">
        <Field id="match-choice" label="Escolha a partida">
          <select id="match-choice" className={inputField} disabled={busy} value={selected.date + selected.time}
            onChange={event => setSelection(event.target.value)}>
            {upcoming.map(game => <option key={game.date + game.time} value={game.date + game.time}>
              {dayLabel(game.date).slice(0, 5)} · {matchLabel(game)}
            </option>)}
          </select>
        </Field>
        <p className="text-sm font-bold text-mist">{selected.competition} · {selected.time} (Brasília)
          {selected.venue && ` · ${selected.venue}`}</p>
        <Button variant="secondary" disabled={busy} onClick={() => onDraft(selected, false)}>
          {reward ? '📺 Assistir em família' : `👕 Preparar a camisa do ${defaultTeam}`}
        </Button>
        {!reward && <Button variant="secondary" disabled={busy} onClick={() => onDraft(selected, true)}>
          🍿 Preparar o lanche da torcida
        </Button>}
        {reward && selected.side === 'home' && <Button variant="secondary" disabled={busy} onClick={() => onDraft(selected, true)}>
          🏟️ Ir ao estádio
        </Button>}
        <p className="text-sm font-semibold text-mist">Você pode mudar o nome e as estrelas antes de salvar.</p>
      </div>
    </details>
  );
}
