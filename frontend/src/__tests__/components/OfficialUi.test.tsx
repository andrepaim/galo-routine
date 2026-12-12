import { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Button } from '../../official/ui/Button';
import { Crest } from '../../official/ui/Crest';
import { EmojiTile } from '../../official/ui/EmojiTile';
import { Icon, type IconName } from '../../official/ui/Icon';
import { Sheet } from '../../official/ui/Sheet';
import { StarAmount } from '../../official/ui/StarAmount';
import { StatusLine } from '../../official/ui/StatusLine';

const iconNames: Record<IconName, true> = {
  today: true, trophy: true, news: true, star: true, check: true, clock: true, refresh: true, lock: true,
  external: true, chevron: true, logout: true, gift: true, plus: true, close: true, back: true, calendar: true,
};

describe('Icon', () => {
  it('renders every icon as a decorative 24-unit outline', () => {
    for (const name of Object.keys(iconNames) as IconName[]) {
      const { container, unmount } = render(<Icon name={name} />);
      const svg = container.querySelector('svg')!;
      expect(svg.getAttribute('viewBox')).toBe('0 0 24 24');
      expect(svg.getAttribute('aria-hidden')).toBe('true');
      expect(svg.getAttribute('stroke-width')).toBe('2.2');
      expect(svg.querySelector('path, circle, rect')).not.toBeNull();
      unmount();
    }
  });

  it('fills only the star', () => {
    const { container } = render(<><Icon name="star" /><Icon name="check" /></>);
    const [star, check] = container.querySelectorAll('svg');
    expect(star.querySelector('path')!.getAttribute('fill')).toBe('currentColor');
    expect(check.getAttribute('fill')).toBe('none');
    expect(check.querySelector('path')!.getAttribute('fill')).toBeNull();
  });

  it('is announced when it has a title', () => {
    render(<Icon name="lock" title="Bloqueado" size={18} />);
    const icon = screen.getByRole('img', { name: 'Bloqueado' });
    expect(icon.getAttribute('aria-hidden')).toBeNull();
    expect(icon.getAttribute('width')).toBe('18');
  });
});

describe('Button', () => {
  it('renders each variant as a type="button" control with at least 44px', () => {
    const variants = { primary: 'bg-gold', secondary: 'bg-secondary', tertiary: 'text-mist', danger: 'border-danger' } as const;
    for (const [variant, colour] of Object.entries(variants)) {
      const { unmount } = render(<Button variant={variant as keyof typeof variants} size="sm">{variant}</Button>);
      const button = screen.getByRole('button', { name: variant });
      expect(button.getAttribute('type')).toBe('button');
      expect(button.className).toContain(colour);
      expect(button.className).toContain('min-h-11');
      unmount();
    }
  });

  it('forwards clicks, ids, aria attributes and refs, with a decorative icon', () => {
    const onClick = vi.fn();
    let node: HTMLButtonElement | null = null;
    render(
      <Button id="logout" aria-label="Aprovar Escovar os dentes" icon="check" onClick={onClick} ref={element => { node = element; }}>
        Aprovar
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Aprovar Escovar os dentes' });
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
    expect(button.id).toBe('logout');
    expect(node).toBe(button);
    expect(button.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('does not fire when disabled', () => {
    const onClick = vi.fn();
    render(<Button disabled onClick={onClick}>Fiz sim!</Button>);
    const button = screen.getByRole('button', { name: 'Fiz sim!' });
    fireEvent.click(button);
    expect(button).toBeDisabled();
    expect(onClick).not.toHaveBeenCalled();
  });
});

function Harness({ onClose }: { onClose: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Abrir</button>
      <button type="button" onClick={() => setOpen(false)}>Fora</button>
      {open && (
        <Sheet labelledBy="sheet-title" onClose={onClose}>
          <h3 id="sheet-title">Completar tarefa?</h3>
          <button type="button" onClick={() => setOpen(false)}>Não</button>
        </Sheet>
      )}
    </>
  );
}

describe('Sheet', () => {
  it('is a labelled modal dialog that takes focus and gives it back', () => {
    render(<Harness onClose={vi.fn()} />);
    const opener = screen.getByRole('button', { name: 'Abrir' });
    opener.focus();
    fireEvent.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Completar tarefa?' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(document.activeElement).toBe(dialog);
    fireEvent.click(screen.getByRole('button', { name: 'Não' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('leaves focus on an autoFocus child and still restores the opener', () => {
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();
    const { unmount } = render(
      <Sheet label="Conta e opções" onClose={vi.fn()}>
        <button type="button" autoFocus>Sair</button>
      </Sheet>,
    );
    expect(screen.getByRole('dialog', { name: 'Conta e opções' })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Sair' }));
    unmount();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it('closes on a scrim tap but not on a tap inside', () => {
    const onClose = vi.fn();
    render(
      <Sheet label="Notícias do Galo" handle={false} onClose={onClose}>
        <p>Manchete</p>
      </Sheet>,
    );
    fireEvent.click(screen.getByText('Manchete'));
    fireEvent.click(screen.getByRole('dialog'));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('dialog').previousElementSibling!);
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe('StarAmount', () => {
  it('uses the singular for one star and the plural otherwise', () => {
    const { container, rerender } = render(<StarAmount value={1} suffix />);
    expect(container.textContent).toBe('1 estrela');
    rerender(<StarAmount value={0} suffix />);
    expect(container.textContent).toBe('0 estrelas');
    rerender(<StarAmount value={4} suffix signed />);
    expect(container.textContent).toBe('+4 estrelas');
    rerender(<StarAmount value={1250} suffix />);
    expect(container.textContent).toBe('1.250 estrelas');
  });

  it('keeps the unit for screen readers when it is not shown', () => {
    const { container } = render(<StarAmount value={1} signed />);
    expect(container.querySelector('.sr-only')!.textContent).toBe(' estrela');
    expect(container.textContent).toBe('+1 estrela');
  });
});

describe('EmojiTile', () => {
  it('shows the family emoji', () => {
    const { container } = render(<EmojiTile emoji="🐕" size={52} />);
    const tile = container.firstElementChild as HTMLElement;
    expect(tile.textContent).toBe('🐕');
    expect(tile.getAttribute('aria-hidden')).toBe('true');
    expect(tile.style.width).toBe('52px');
    expect(tile.querySelector('svg')).toBeNull();
  });

  it('falls back to an icon when the emoji is empty', () => {
    const { container } = render(<EmojiTile emoji="  " fallback="gift" dimmed />);
    const tile = container.firstElementChild as HTMLElement;
    expect(tile.textContent).toBe('');
    expect(tile.className).toContain('opacity-[.55]');
    expect(tile.querySelector('svg path')!.getAttribute('d')).toContain('M4 11h16v9H4z');
  });
});

describe('Crest', () => {
  it('is decorative unless given alt text', () => {
    const { container, rerender } = render(<Crest />);
    expect(container.querySelector('img')!.getAttribute('alt')).toBe('');
    rerender(<Crest size={132} ring alt="Atlético Mineiro" />);
    expect(screen.getByRole('img', { name: 'Atlético Mineiro' })).toBeTruthy();
    expect((container.firstElementChild as HTMLElement).className).toContain('border-gold');
  });
});

describe('StatusLine', () => {
  it('maps tones to live-region roles', () => {
    const { rerender } = render(<StatusLine tone="success">Tarefa aprovada.</StatusLine>);
    const status = screen.getByRole('status');
    expect(status.textContent).toBe('Tarefa aprovada.');
    expect(status.querySelector('svg')).not.toBeNull();
    rerender(<StatusLine tone="error">Não foi possível registrar.</StatusLine>);
    expect(screen.getByRole('alert').className).toContain('text-danger');
    rerender(<StatusLine>Registrando decisão…</StatusLine>);
    expect(screen.getByRole('status').className).toContain('text-mist');
  });
});
