import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { AuthScreen } from '../../official/AuthScreen';

describe('AuthScreen', () => {
  it('signs in with Google from the wordmark screen', () => {
    const onPrimary = vi.fn();
    const { container } = render(<AuthScreen state="login" onPrimary={onPrimary} onSignOut={vi.fn()} />);

    expect(screen.getByRole('heading', { level: 1, name: 'Galo Stars' })).toBeTruthy();
    expect(container.textContent).not.toContain('⭐');
    expect(screen.getByText('Complete tarefas, ganhe estrelas, conquiste recompensas!')).toBeTruthy();
    expect(screen.getByText('Acesso restrito a membros da família')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Atlético' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Sair' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Entrar com Google' }));
    expect(onPrimary).toHaveBeenCalledTimes(1);
  });

  it('announces the message block', () => {
    render(<AuthScreen state="checking" />);
    const message = screen.getByRole('heading', { name: 'Verificando acesso…' }).parentElement!;
    expect(message.getAttribute('aria-live')).toBe('polite');
    expect(message.getAttribute('aria-atomic')).toBe('true');
  });

  it('offers another account, not sign-out, when access is denied', () => {
    const onSwitchAccount = vi.fn();
    const onSignOut = vi.fn();
    render(<AuthScreen state="denied" authenticated detail="vitor@example.com" onPrimary={vi.fn()}
      onSignOut={onSignOut} onSwitchAccount={onSwitchAccount} />);

    expect(screen.getByRole('heading', { name: 'Conta sem acesso' })).toBeTruthy();
    expect(screen.getByText('vitor@example.com')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Sair' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Entrar com Google' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Usar outra conta' }));
    expect(onSwitchAccount).toHaveBeenCalledTimes(1);
    expect(onSignOut).not.toHaveBeenCalled();
  });

  it('retries or signs out when an authenticated session is offline', () => {
    const onPrimary = vi.fn();
    const onSignOut = vi.fn();
    render(<AuthScreen state="offline" authenticated onPrimary={onPrimary} onSignOut={onSignOut} />);

    expect(screen.getByRole('heading', { name: 'Sem conexão' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(onPrimary).toHaveBeenCalledTimes(1);

    const signOut = screen.getByRole('button', { name: 'Sair' });
    expect(signOut.id).toBe('logout');
    fireEvent.click(signOut);
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });

  it('does not offer sign-out to a signed-out visitor', () => {
    render(<AuthScreen state="offline" onPrimary={vi.fn()} onSignOut={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Sair' })).toBeNull();
  });

  it('retries sign-in with Google after a login error and shows the detail', () => {
    const onPrimary = vi.fn();
    render(<AuthScreen state="loginError" detail="Código 12501" onPrimary={onPrimary} />);

    expect(screen.getByRole('heading', { name: 'Não foi possível entrar' })).toBeTruthy();
    expect(screen.getByText('Código 12501')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Entrar com Google' }));
    expect(onPrimary).toHaveBeenCalledTimes(1);
  });

  it('shows the setup detail in place of the description', () => {
    const onPrimary = vi.fn();
    render(<AuthScreen state="setupError" detail="Configuração do Firebase ausente." onPrimary={onPrimary} />);

    expect(screen.getByRole('heading', { name: 'Aplicativo indisponível' })).toBeTruthy();
    expect(screen.getByText('Configuração do Firebase ausente.')).toBeTruthy();
    expect(screen.queryByText('Tente abrir a rotina novamente em alguns instantes.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Recarregar' }));
    expect(onPrimary).toHaveBeenCalledTimes(1);
  });

  it('keeps the plain setup message without a detail or an action', () => {
    render(<AuthScreen state="setupError" />);
    expect(screen.getByText('Tente abrir a rotina novamente em alguns instantes.')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('offers only a retry of sign-out when signing out failed', () => {
    const onPrimary = vi.fn();
    render(<AuthScreen state="logoutError" authenticated onPrimary={onPrimary} onSignOut={vi.fn()} />);

    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(1);
    expect(buttons[0].textContent).toBe('Sair');
    expect(buttons[0].id).not.toBe('logout');
    fireEvent.click(buttons[0]);
    expect(onPrimary).toHaveBeenCalledTimes(1);
  });

  it('renders nothing for the routine', () => {
    const { container } = render(<AuthScreen state="today" />);
    expect(container.innerHTML).toBe('');
  });
});
