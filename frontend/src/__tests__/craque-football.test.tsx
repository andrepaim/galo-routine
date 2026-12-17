import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Football, FootballEditor, TeamPicker } from '../craque/Football';
import { countdown, createFootball, fixtureError, kickoff, quiz, teams, upcoming } from '../craque/football';

const now = new Date('2026-12-18T02:59:35Z'); // Thursday, 23:59:35 in Brasília
const match = { date: '2026-12-18', time: '00:00', opponent: 'Visitante' };
const weekend = { date: '2026-12-20', time: '10:30', opponent: 'Amigos' };
const old = { date: '2026-12-17', time: '23:59', opponent: 'Ontem' };
const data = { team: 'atletico', matches: [weekend, old, match], bulletin: 'Vamos ver o jogo!' };

afterEach(() => { vi.useRealTimers(); });

describe('family match scheduling', () => {
  it('counts down in Brasília time across midnight and filters and sorts without mutating data', () => {
    expect(kickoff(match)).toBe(Date.parse('2026-12-18T03:00:00Z'));
    expect(countdown(match, now)).toBe('1min');
    expect(countdown(weekend, now)).toBe('2d 10h');
    expect(countdown(weekend, new Date('2026-12-20T11:00:00Z'))).toBe('2h 30min');
    expect(upcoming(data.matches, now)).toEqual([match, weekend]);
    expect(upcoming(data.matches, new Date(kickoff(match)))).toEqual([weekend]);
    expect(data.matches).toEqual([weekend, old, match]);
  });

  it('rejects invalid or duplicate kickoff times', () => {
    expect(fixtureError(old, [], now)).toMatch(/futuro/);
    expect(fixtureError(match, [match], now)).toMatch(/existe/);
    expect(fixtureError({ ...match, date: '2027-02-29' }, [], now)).toMatch(/Confira/);
    expect(fixtureError({ ...match, time: '24:00' }, [], now)).toMatch(/Confira/);
    expect(fixtureError({ ...match, opponent: '  ' }, [], now)).toMatch(/Preencha/);
    expect(fixtureError(match, [], now)).toBe('');
  });

  it('lists all teams and exposes the current selection', () => {
    const change = vi.fn();
    render(<TeamPicker value="neutral" onChange={change} />);
    const picker = within(screen.getByRole('group', { name: 'Time do coração' }));
    expect(picker.getAllByRole('button')).toHaveLength(teams.length);
    expect(picker.getByRole('button', { pressed: true })).toHaveTextContent('Sem time');
    fireEvent.click(picker.getByRole('button', { name: 'Atlético Mineiro' }));
    expect(change).toHaveBeenCalledWith('atletico');
  });

  it('adds multiple games, allows removal and saves a final completed row with the bulletin', () => {
    vi.useFakeTimers().setSystemTime(now);
    const save = vi.fn();
    render(<FootballEditor data={createFootball('atletico')} onSave={save} onCancel={vi.fn()} />);
    const fill = (game: typeof match) => {
      fireEvent.change(screen.getByLabelText('Adversário'), { target: { value: game.opponent } });
      fireEvent.change(screen.getByLabelText('Data do jogo'), { target: { value: game.date } });
      fireEvent.change(screen.getByLabelText('Hora do jogo'), { target: { value: game.time } });
    };
    const add = screen.getByRole('button', { name: 'Adicionar jogo' });
    fill(weekend);
    fireEvent.click(add);
    fill(weekend);
    fireEvent.click(add);
    expect(screen.getByRole('alert')).toHaveTextContent(/existe/);
    fill(match);
    fireEvent.click(add);
    expect(screen.getByText('Contra Visitante')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Remover jogo contra Visitante/ }));
    expect(screen.queryByText('Contra Visitante')).toBeNull();
    expect(save).not.toHaveBeenCalled();
    fill(match);
    fireEvent.change(screen.getByLabelText('Notícia da família'), { target: { value: ' Olá! ' } });
    fireEvent.click(screen.getByText('Salvar alterações'));
    expect(save).toHaveBeenCalledWith({ team: 'atletico', matches: [match, weekend], bulletin: 'Olá!' });
  });

  it('does not carry old fixtures, bulletin or partially edited data to a new team', () => {
    vi.useFakeTimers().setSystemTime(now);
    const save = vi.fn();
    render(<FootballEditor data={data} onSave={save} onCancel={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Adversário'), { target: { value: 'Teste' } });
    fireEvent.click(screen.getByText('Salvar alterações'));
    expect(save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Flamengo' }));
    expect(screen.getByLabelText('Adversário')).toHaveValue('');
    expect(screen.getByLabelText('Notícia da família')).toHaveValue('');
    fireEvent.click(screen.getByText('Salvar alterações'));
    expect(save).toHaveBeenCalledWith(createFootball('flamengo'));
    expect(data.bulletin).toBe('Vamos ver o jogo!');
  });
});

describe('Meu time', () => {
  it('renders family text without interpreting markup or linking out and updates the next fixture', () => {
    const message = '<strong>Olá</strong> https://example.org';
    const { rerender } = render(<Football data={{ ...data, bulletin: message }} now={now} />);
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByText('Contra Ontem')).toBeNull();
    expect(screen.getByText('1min')).toBeInTheDocument();
    rerender(<Football data={data} now={new Date(kickoff(match))} />);
    expect(screen.queryByText('Contra Visitante')).toBeNull();
    expect(screen.getByText('Contra Amigos')).toBeInTheDocument();
  });

  it('offers a quiz without a club or network and shows feedback on both right and wrong answers', () => {
    render(<Football data={createFootball('neutral')} now={now} />);
    expect(screen.getByText('Time da família')).toBeInTheDocument();
    const item = quiz[17 % quiz.length];
    const next = quiz[(17 + 1) % quiz.length];
    fireEvent.click(screen.getByText(item.options[item.correct]));
    expect(screen.getByRole('status')).toHaveTextContent('Golaço!');
    expect(screen.getByRole('status')).toHaveTextContent(item.explanation);
    fireEvent.click(screen.getByText('Próxima pergunta'));
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    fireEvent.click(screen.getByText(next.options[(next.correct + 1) % 3]));
    expect(screen.getByRole('status')).toHaveTextContent('Quase!');
    expect(screen.getByRole('status')).toHaveTextContent(next.options[next.correct]);
  });
});
