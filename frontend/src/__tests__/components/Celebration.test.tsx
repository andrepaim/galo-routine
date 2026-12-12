import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Celebration } from '../../official/ui/Celebration';

const base = { taskName: 'Hora de brincar', stars: 4, finishedCount: 1, dayComplete: false, approved: false, starBalance: 20 };

function show(props: Partial<typeof base> = {}) {
  const onDone = vi.fn();
  const view = render(<Celebration {...base} {...props} onDone={onDone} />);
  return { onDone, ...view };
}

const particles = (container: HTMLElement) => container.querySelectorAll('[data-particle]').length;

describe('Celebration', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('rotates the word by the number of tasks finished today, starting with "Arrasou!"', () => {
    const words = ['Arrasou!', 'Golaço!', 'Que jogada!', 'É Galo!', 'Arrasou!'];
    words.forEach((word, index) => {
      const { unmount } = show({ finishedCount: index + 1 });
      expect(screen.getByRole('status')).toHaveTextContent(word);
      unmount();
    });
  });

  it('says "Dia completo!" with the full burst when the day is done', () => {
    const { container } = show({ finishedCount: 2, stars: 1, dayComplete: true });
    expect(screen.getByRole('status')).toHaveTextContent('Dia completo!');
    expect(screen.getByRole('status')).toHaveTextContent('2 de 2 · Missão cumprida');
    expect(screen.queryByText('Golaço!')).toBeNull();
    expect(particles(container)).toBe(16);
  });

  it('shows the task, the stars and the waiting line until a parent approves', () => {
    show({ approved: false });
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Hora de brincar');
    expect(status).toHaveTextContent('+4');
    expect(status).toHaveTextContent('Esperando o OK de um responsável');
    expect(status).not.toHaveTextContent('Agora você tem');
  });

  it('shows the real balance when the task is already approved', () => {
    show({ approved: true, starBalance: 24 });
    expect(screen.getByRole('status')).toHaveTextContent('Agora você tem 24 estrelas');
    expect(screen.queryByText('Esperando o OK de um responsável')).toBeNull();
  });

  it('bursts min(16, 8 + 2 × stars) particles', () => {
    for (const [stars, count] of [[0, 8], [1, 10], [2, 12], [3, 14], [4, 16], [10, 16]]) {
      const { container, unmount } = show({ stars });
      expect(particles(container)).toBe(count);
      unmount();
    }
  });

  it('finishes once after the timeline', () => {
    const { onDone } = show();
    act(() => { vi.advanceTimersByTime(2399); });
    expect(onDone).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(1); });
    expect(onDone).toHaveBeenCalledTimes(1);
    act(() => { vi.advanceTimersByTime(5000); });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('skips on a tap and does not finish again when the timer runs out', () => {
    const { onDone } = show();
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(onDone).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    act(() => { vi.advanceTimersByTime(5000); });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('clears its timers on unmount', () => {
    const { onDone, unmount } = show();
    unmount();
    act(() => { vi.advanceTimersByTime(5000); });
    expect(onDone).not.toHaveBeenCalled();
  });

  it('uses no emoji as interface', () => {
    const { container } = show();
    expect(container.textContent).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});
