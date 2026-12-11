import { useState } from 'react';

interface HeaderProps {
  childName: string;
  date: string;
  starBalance: number;
  heading?: string;
  balanceLabel?: string;
  onMascotTap?: () => void;
}

function formatStars(amount: number) {
  if (amount >= 10000) return `${Math.floor(amount / 1000)}k`;
  if (amount >= 1000) return `${(amount / 1000).toFixed(1).replace('.0', '')}k`;
  return String(amount);
}

export function ChildHeader({ childName, date, starBalance, onMascotTap, heading, balanceLabel }: HeaderProps) {
  return (
    <div className="mb-6 animate-fade-in">
      <div className="flex items-center justify-between mb-1">
        <h1 className="text-2xl font-extrabold text-text-primary">{heading || `Oi, ${childName.split(' ')[0]}!`}</h1>
        <span onClick={onMascotTap} className="cursor-default select-none text-4xl leading-none" aria-hidden="true">🐔</span>
      </div>
      <p className="text-sm text-text-secondary capitalize mb-3">{date}</p>
      <div
        aria-label={`${balanceLabel || 'Saldo de estrelas'}: ${starBalance}`}
        className="inline-flex items-center gap-1.5 bg-card-bg border border-star-gold px-3 py-2 rounded-2xl"
      >
        <span className="text-xl" aria-hidden="true">⭐</span>
        <span className="text-xl font-extrabold text-star-gold">{formatStars(starBalance)}</span>
      </div>
    </div>
  );
}

interface TaskRow {
  id?: string;
  name: string;
  starValue: number;
  icon?: string;
  startTime?: string;
}

export function ChildTasks<T extends TaskRow>({
  tasks, isCompleted, isAvailable, onComplete, statusLabel, completionStars, heading = 'Tarefas de Hoje',
}: {
  tasks: T[];
  isCompleted: (task: T) => boolean;
  isAvailable?: (task: T) => boolean;
  onComplete: (task: T) => void;
  statusLabel?: (task: T) => string | undefined;
  completionStars: (task: T) => number;
  heading?: string;
}) {
  const [open, setOpen] = useState(true);
  const completedCount = tasks.filter(isCompleted).length;
  const totalTasks = tasks.length;

  return (
    <div className="mb-6 animate-fade-in-down">
      <button
        className="w-full flex justify-between items-center px-4 pt-4 pb-3 bg-card-bg border border-card-border rounded-xl mb-3 active:scale-[0.99] transition-transform overflow-hidden"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <div className="flex flex-col w-full gap-2">
          <div className="flex justify-between items-center">
            <div className="flex items-center gap-3">
              <span className="text-star-gold text-xl">✅</span>
              <span className="text-lg font-bold text-text-primary">{heading} ({completedCount}/{totalTasks})</span>
            </div>
            <span className="text-text-secondary text-xl">{open ? '▲' : '▼'}</span>
          </div>
          {totalTasks > 0 && (
            <div className="h-1.5 bg-card-border rounded-full overflow-hidden w-full">
              <div className="h-full bg-star-gold rounded-full transition-all duration-500"
                style={{ width: `${(completedCount / totalTasks) * 100}%` }} />
            </div>
          )}
        </div>
      </button>
      {open && (
        <div className="flex flex-col gap-3 animate-fade-in-down">
          {tasks.length === 0 ? (
            <div className="bg-card-bg rounded-xl border border-card-border p-8 flex flex-col items-center">
              <span className="text-5xl mb-3">🎉</span>
              <h3 className="text-lg font-bold text-text-primary mb-2">Dia Livre!</h3>
              <p className="text-sm text-text-secondary text-center">Nenhuma tarefa para hoje. Aproveite!</p>
            </div>
          ) : tasks.map((task) => {
            const completed = isCompleted(task);
            return <div key={task.id}>
              <div className={`rounded-xl border p-4 transition-colors ${completed
                ? 'bg-green-900/20 border-green-500' : 'bg-card-bg border-card-border'}`}>
                <button
                  className="w-full flex items-center gap-3 disabled:cursor-not-allowed active:scale-[0.98] transition-transform"
                  onClick={() => onComplete(task)}
                  disabled={completed || (isAvailable !== undefined && !isAvailable(task))}
                >
                  <div className="w-9 h-9 flex items-center justify-center shrink-0">
                    <span className="text-2xl">{completed ? '✅' : task.icon || '📝'}</span>
                  </div>
                  <div className="flex-1 text-left min-w-0">
                    <p className={`text-base font-semibold ${completed ? 'text-text-secondary' : 'text-text-primary'}`}>
                      {task.name}
                    </p>
                    {task.startTime && <p className="text-xs text-text-muted mt-0.5">{task.startTime}</p>}
                    {statusLabel && <span className="sr-only">{statusLabel(task)}</span>}
                  </div>
                  <div className="bg-galo-black border border-star-gold px-2 py-1 rounded-lg shrink-0">
                    <span className="text-sm font-bold text-star-gold">★ {completionStars(task)}</span>
                  </div>
                </button>
              </div>
            </div>;
          })}
        </div>
      )}
    </div>
  );
}
