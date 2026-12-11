import { DAY_NAMES, DAY_NAMES_FULL } from '../../constants';

export function WeekdayButtons({ days, onToggle, buttonId, compact = false }: {
  days: number[]; // JavaScript weekday, Sunday = 0.
  onToggle: (day: number) => void;
  buttonId?: (day: number) => string;
  compact?: boolean;
}) {
  return <div className={`flex flex-wrap mt-2 ${compact ? 'gap-1.5' : 'gap-2'}`}>
    {DAY_NAMES.map((label, day) => <button key={day} id={buttonId?.(day)}
      type="button" aria-label={DAY_NAMES_FULL[day]} aria-pressed={days.includes(day)}
      onClick={() => onToggle(day)}
      className={`${compact ? 'min-w-11 min-h-11 px-1' : 'min-w-12 min-h-12 px-2'} rounded-full text-sm font-bold border transition-all active:scale-95
        bg-card-bg text-text-secondary border-card-border aria-pressed:bg-star-gold aria-pressed:text-galo-black aria-pressed:border-star-gold`}>
      {label}
    </button>)}
  </div>;
}
