import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import { formatNumber, starUnit } from './stars';

interface CelebrationProps {
  taskName: string;
  /** Shown as `+N` in the gold pill. */
  stars: number;
  /** Tasks finished today, this one included: picks the word. */
  finishedCount: number;
  /** Last task of the day: "Dia completo!" and the full burst. */
  dayComplete: boolean;
  /** The task is already `done`, so the balance below is final. */
  approved: boolean;
  queued?: boolean;
  /** Real balance from the snapshot, never optimistic. */
  starBalance: number;
  /** After the timeline, or straight away on a tap. Called once. */
  onDone: () => void;
}

type Throw = 'a' | 'b' | 'c';
type Shape = 'star' | 'strip' | 'dot';

/**
 * Burst table: degrees from straight up, throw length (a 130, b 200, c 285 px), shape, delay in s.
 * Ordered so every prefix of 8 or more is balanced; the first 12 are the mock-up's set.
 * The long throw (c) stays within ±35° of vertical and nothing points into 150°–210° (the text).
 */
const particles: ReadonlyArray<readonly [number, Throw, Shape, number]> = [
  [-30, 'c', 'star', 0.02], [8, 'c', 'strip', 0.05], [-80, 'a', 'star', 0], [80, 'a', 'star', 0.03],
  [-110, 'a', 'strip', 0.05], [110, 'a', 'dot', 0.1], [-55, 'b', 'strip', 0.04], [52, 'b', 'strip', 0.07],
  [-12, 'b', 'dot', 0.08], [28, 'b', 'star', 0], [-138, 'b', 'star', 0.09], [138, 'b', 'star', 0.06],
  [-42, 'a', 'dot', 0.06], [40, 'a', 'strip', 0.02], [-68, 'b', 'dot', 0.1], [66, 'b', 'dot', 0.04],
];

const reach: Record<Throw, number> = { a: 130, b: 200, c: 285 };
const halfSize: Record<Shape, number> = { star: 12, strip: 10, dot: 5 };
const cheers = ['Arrasou!', 'Golaço!', 'Que jogada!', 'É Galo!'];

const maxParticles = particles.length;
const fadeOutAt = 2100;
const doneAt = 2400;
const disc = 112;
const edgeMargin = 8;

function particleCount(stars: number, dayComplete: boolean) {
  if (dayComplete) return maxParticles;
  return Math.min(maxParticles, 8 + 2 * Math.max(0, Math.floor(stars)));
}

function cheerFor(finishedCount: number, dayComplete: boolean) {
  if (dayComplete) return 'Dia completo!';
  const index = Math.max(0, Math.floor(finishedCount) - 1) % cheers.length;
  return cheers[index];
}

/** Scale that keeps every landing point inside the viewport, measured from the disc centre. */
function burstScale(centreX: number, centreY: number, width: number, count: number) {
  let side = 0;
  let up = 0;
  for (const [deg, kind, shape] of particles.slice(0, count)) {
    const rad = (deg * Math.PI) / 180;
    side = Math.max(side, Math.abs(Math.sin(rad)) * reach[kind] + halfSize[shape]);
    up = Math.max(up, Math.cos(rad) * reach[kind] + halfSize[shape]);
  }
  const room = Math.min(centreX, width - centreX) - edgeMargin;
  return Math.max(0.3, Math.min(1, room / side, (centreY - edgeMargin) / up));
}

export function Celebration({ taskName, stars, finishedCount, dayComplete, approved, queued, starBalance, onDone }: CelebrationProps) {
  const [leaving, setLeaving] = useState(false);
  const [burst, setBurst] = useState({ scale: 1, glowY: 300 });
  const centre = useRef<HTMLSpanElement>(null);
  const done = useRef(false);
  const latestDone = useRef(onDone);
  const count = particleCount(stars, dayComplete);

  useLayoutEffect(() => {
    latestDone.current = onDone;
  }, [onDone]);

  const finish = useCallback(() => {
    if (done.current) return;
    done.current = true;
    latestDone.current();
  }, []);

  useEffect(() => {
    const fade = setTimeout(() => setLeaving(true), fadeOutAt);
    const end = setTimeout(finish, doneAt);
    return () => {
      clearTimeout(fade);
      clearTimeout(end);
    };
  }, [finish]);

  useLayoutEffect(() => {
    const measure = () => {
      const box = centre.current?.getBoundingClientRect();
      if (!box || window.innerWidth === 0 || box.top === 0) return;
      setBurst({ scale: burstScale(box.left, box.top, window.innerWidth, count), glowY: Math.round(box.top) });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [count]);

  const balance = `${formatNumber(starBalance)} ${starUnit(starBalance)}`;

  return (
    <div
      className={`gs-fade fixed inset-0 z-50 overflow-hidden text-chalk transition-opacity duration-300 ${leaving ? 'opacity-0' : 'opacity-100'}`}
      style={{ animationDuration: '180ms' }}
    >
      {/* Tap anywhere skips; a real button so it is reachable without a pointer. */}
      <button
        type="button"
        aria-label="Continuar"
        onClick={finish}
        className="absolute inset-0 h-full w-full cursor-pointer outline-none"
        // The glow sits on a near-opaque pitch base, so the page behind barely shows through the word.
        style={{ background: `radial-gradient(circle at 50% ${burst.glowY}px, rgba(255,199,44,.22) 0, rgba(12,12,13,.96) 260px), rgba(12,12,13,.95)` }}
      />
      <div
        className="pointer-events-none relative flex h-full flex-col items-center justify-center overflow-y-auto px-6 pb-6"
      >
        <div className="relative flex shrink-0 items-center justify-center" style={{ width: disc, height: disc }}>
          <span ref={centre} aria-hidden="true" className="absolute left-1/2 top-1/2 h-0 w-0" style={{ transform: `scale(${burst.scale})` }}>
            {particles.slice(0, count).map(([deg, kind, shape, delay]) => (
              <span key={deg} data-particle={shape} className="absolute left-0 top-0 h-0 w-0" style={{ transform: `rotate(${deg}deg)` }}>
                <span
                  className={`gs-fly-${kind} absolute -left-3 -top-3 flex h-6 w-6 items-center justify-center`}
                  style={{ animationDelay: `${delay}s` }}
                >
                  {shape === 'star' && <Icon name="star" size={24} className="text-gold" />}
                  {shape === 'strip' && <span className="h-5 w-2 rounded-sm bg-chalk" />}
                  {shape === 'dot' && <span className="h-2.5 w-2.5 rounded-full bg-gold" />}
                </span>
              </span>
            ))}
          </span>
          <span aria-hidden="true" className="gs-ring absolute inset-0 rounded-full border-2 border-gold" />
          <span aria-hidden="true" className="gs-ring absolute inset-0 rounded-full border-2 border-gold" style={{ animationDelay: '.8s' }} />
          <span aria-hidden="true" className="gs-pop relative flex h-full w-full items-center justify-center rounded-full bg-gold">
            {dayComplete ? <Icon name="trophy" size={80} className="gs-pop text-gold-ink" /> : (
              <svg width="60" height="60" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3.2}
                strokeLinecap="round" strokeLinejoin="round" className="text-gold-ink" focusable="false">
                <path pathLength={1} d="M5 12.5l4.5 4.5L19 7.5" className="gs-draw" style={{ animationDelay: '.3s' }} />
              </svg>
            )}
          </span>
        </div>
        <div role="status" className="relative mt-8 flex w-full max-w-sm flex-col items-center gap-2 text-center">
          {dayComplete && (
            <p className="gs-rise rounded-full border border-gold/50 px-4 py-1 font-score text-base font-bold uppercase tracking-widest text-gold">
              🏆 {finishedCount} de {finishedCount} · Missão cumprida
            </p>
          )}
          <p className="gs-pop m-0 font-display text-[2.75rem] font-black leading-[3.125rem] tracking-[-0.5px] [overflow-wrap:anywhere]"
            style={{ animationDelay: '.15s' }}>
            {cheerFor(finishedCount, dayComplete)}
          </p>
          <p className="gs-rise m-0 text-base leading-[1.375rem] text-mist [overflow-wrap:anywhere]" style={{ animationDelay: '.3s' }}>
            {taskName}
          </p>
          <p className="gs-pop gs-edge-gold mt-2.5 flex min-h-14 items-center gap-2 rounded-full bg-gold py-1 pl-[18px] pr-6 font-score text-[2.25rem] font-bold leading-10 text-gold-ink shadow-[0_4px_0_var(--gs-edge)]"
            style={{ animationDelay: '.4s' }}>
            <Icon name="star" size={28} className="shrink-0" />
            <span>+{formatNumber(stars)}<span className="sr-only"> {starUnit(stars)}</span></span>
          </p>
          <p className="gs-rise m-0 mt-1.5 text-[0.9375rem] leading-5 text-mist" style={{ animationDelay: '.65s' }}>
            {approved ? `Agora você tem ${balance}` : queued ? 'Tarefa salva · aguardando sincronização' : 'Esperando o OK de um responsável'}
          </p>
        </div>
      </div>
    </div>
  );
}
