import { useLayoutEffect } from 'react';

// A picker temporarily owns the theme. Leaving it restores the saved colors
// unless Craque applies a newly saved team in the same render.
export function useTeamTheme(team: string) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const previous = root.dataset.team;
    root.dataset.team = team;
    return () => {
      if (previous === undefined) delete root.dataset.team;
      else root.dataset.team = previous;
    };
  }, [team]);
}
