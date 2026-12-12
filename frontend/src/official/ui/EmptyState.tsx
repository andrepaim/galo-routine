import { Icon, type IconName } from './Icon';

/** Empty day or empty catalogue on the child's tabs: an icon tile, a title and one sentence on a `surface` card. */
export function EmptyState({ icon, title, children }: { icon: IconName; title: string; children: string }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-[20px] bg-surface px-6 py-8 text-center">
      <span aria-hidden="true" className="mb-1 flex h-16 w-16 items-center justify-center rounded-2xl bg-raised text-gold">
        <Icon name={icon} size={32} />
      </span>
      <h2 className="m-0 text-xl font-black leading-7 text-chalk">{title}</h2>
      <p className="m-0 text-[0.9375rem] font-semibold leading-[1.375rem] text-mist">{children}</p>
    </div>
  );
}
