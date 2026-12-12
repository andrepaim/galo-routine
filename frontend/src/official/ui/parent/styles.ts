// Shared class strings for the parents' area. Text sizes are in rem so they follow the system text scale.

/** Field label: 13/18 800 mist. */
export const labelText = 'text-[.8125rem] font-extrabold leading-[1.125rem] text-mist';

/** Input on `raised`: radius 14, min-height 52, chalk 16 px, gold outline on focus. */
export const inputField = 'block w-full min-w-0 min-h-[52px] rounded-[14px] border-0 bg-raised px-3.5 font-display text-base '
  + 'font-bold text-chalk [color-scheme:dark] placeholder:text-ash focus:outline focus:outline-2 focus:outline-offset-0 '
  + 'focus:outline-gold disabled:opacity-60';

/** Caps label: score 14/18, tracking .1em. */
export const capsLabel = 'font-score text-[.875rem] font-bold uppercase leading-[1.125rem] tracking-[.1em] text-mist';

/** Card on the pitch: `surface`, radius 20, no border. */
export const card = 'rounded-[20px] bg-surface';

/** 44 px pill toggle; `aria-pressed` selects gold fill and gold-ink text. */
export const togglePill = 'inline-flex min-h-11 shrink-0 items-center justify-center rounded-full px-4 py-1 text-[.9375rem] '
  + 'font-extrabold leading-5 disabled:cursor-not-allowed disabled:opacity-[.55] aria-pressed:bg-gold aria-pressed:text-gold-ink';
