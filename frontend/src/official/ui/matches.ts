import { defaultTeam } from '../edition';
import { useEffect, useState } from 'react';
import type { ClubMatch } from '../contract';

export function kickOff(game: ClubMatch) {
  return Date.parse(`${game.date}T${game.time}:00-03:00`);
}

export function matchLabel(game: ClubMatch) {
  const team = game.teamName || defaultTeam;
  return game.side === 'home' ? `${team} × ${game.opponent}` : `${game.opponent} × ${team}`;
}

export function dayLabel(iso: string) {
  return iso.split('-').reverse().join('/');
}

export function countdown(game: ClubMatch, now: number) {
  const minutes = Math.ceil((kickOff(game) - now) / 60_000);
  const days = Math.floor(minutes / 1440);
  if (days > 0) return days === 1 ? 'Falta 1 dia' : `Faltam ${days} dias`;
  const hours = Math.floor(minutes / 60);
  return `Em ${hours ? hours + 'h ' : ''}${minutes % 60} min`;
}

export function useMatchClock(games?: ClubMatch[]) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!games?.length) return;
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, 30_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [games?.length]);
  return { now, upcoming: games?.filter(game => kickOff(game) > now).sort((a, b) => kickOff(a) - kickOff(b)) ?? [] };
}
