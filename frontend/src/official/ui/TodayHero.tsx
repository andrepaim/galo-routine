interface TodayHeroProps {
  /** Done or waiting for approval. */
  finished: number;
  total: number;
  childName: string;
  /** `labels.todayTasks`; default "Tarefas de hoje". */
  heading?: string;
}

const radius = 30;
const circumference = 2 * Math.PI * radius;

export function TodayHero({ finished, total, childName, heading }: TodayHeroProps) {
  const left = Math.max(total - finished, 0);
  const progress = total > 0 ? Math.min(finished / total, 1) : 0;
  const big = left === 0 ? 'Dia completo!' : left === 1 ? 'Falta 1' : `Faltam ${left}`;
  const small = left === 0 ? `Golaço, ${childName.split(' ')[0]}!` : 'para fechar o dia';

  return (
    <section aria-labelledby="today-hero-title"
      className="flex min-h-[116px] items-stretch overflow-hidden rounded-3xl bg-chalk text-pitch">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3.5 gap-y-2 py-3 pl-4 pr-3">
        <div className="relative flex h-[4.5rem] w-[4.5rem] shrink-0 items-center justify-center">
          <svg aria-hidden="true" viewBox="0 0 72 72" className="absolute inset-0 h-full w-full -rotate-90">
            <circle cx="36" cy="36" r={radius} fill="none" strokeWidth="8" className="stroke-chalk-track" />
            {progress > 0 && (
              <circle data-testid="today-progress" cx="36" cy="36" r={radius} fill="none" strokeWidth="8" strokeLinecap="round"
                className="stroke-pitch" strokeDasharray={`${(circumference * progress).toFixed(1)} ${circumference.toFixed(1)}`} />
            )}
          </svg>
          <span aria-hidden="true" className="relative font-score text-2xl font-bold leading-none">{finished}/{total}</span>
        </div>
        <div className="flex min-w-[8.5rem] flex-1 flex-col">
          <h2 id="today-hero-title"
            className="font-score text-[0.875rem] font-bold uppercase leading-[1.125rem] tracking-[0.1em] text-chalk-ink">
            {heading || 'Tarefas de hoje'}
            <span className="sr-only">: {finished} de {total}</span>
          </h2>
          <p className="text-[1.625rem] font-black leading-[1.875rem] tracking-[-0.3px] [overflow-wrap:break-word]">{big}</p>
          <p className="text-[0.875rem] font-bold leading-[1.125rem] text-chalk-ink">{small}</p>
        </div>
      </div>
      <div aria-hidden="true"
        className="gs-stripes w-[70px] shrink-0 [--gs-stripe-a:theme(colors.pitch)] [--gs-stripe-b:transparent] max-[339px]:hidden" />
    </section>
  );
}
