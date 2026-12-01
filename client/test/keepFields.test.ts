import { beforeEach, describe, expect, it, vi } from 'vitest';

const join = vi.fn();
vi.mock('../src/api', () => ({
  api: { join: (...a: unknown[]) => join(...a), create: vi.fn(), start: vi.fn() },
  ApiError: class extends Error {},
  isLocal: () => false,
  saveSeat: () => undefined,
  savedSeat: () => null,
}));
Element.prototype.scrollIntoView = () => undefined;
const { LobbyScreen } = await import('../src/ui/LobbyScreen');
const { homeScreen } = await import('../src/ui/HomeScreen');
const { setLang } = await import('../src/i18n');

const lobby = (players: string[]) => ({
  code: '123456', status: 'LOBBY', settings: {},
  seats: ['fox', 'owl', 'bear', 'wolf', 'stag', 'boar', 'eagle'].map((k, i) => ({
    seat: i, kingdom: k, name: k, color: '#888888', controller: i < 3 ? 'HUMAN' : 'AI_BEGINNER', player: players[i],
  })),
}) as never;
const submit = (root: HTMLElement) => root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
const nameInput = (root: HTMLElement) => root.querySelector<HTMLInputElement>('input[autocomplete="nickname"]')!;
const realmInput = (root: HTMLElement) => root.querySelectorAll<HTMLInputElement>('form input')[1];

describe('a missing answer keeps what the child already typed', () => {
  beforeEach(() => {
    setLang('pl');
    join.mockReset();
    history.replaceState(null, '', '/');
  });

  it('in the lobby, "Też gram" without boy or girl keeps the name and the kingdom, and marks the missing choice', () => {
    const screen = new LobbyScreen({ code: '123456', hostToken: 'h' }, () => undefined, () => undefined);
    screen.update(lobby([]), true);
    nameInput(screen.root).value = 'Tomek';
    realmInput(screen.root).value = 'Grodzisko';
    submit(screen.root);
    expect(join).not.toHaveBeenCalled();
    expect(screen.root.textContent).toContain('Wybierz, kim jesteś');
    expect(nameInput(screen.root).value).toBe('Tomek');
    expect(realmInput(screen.root).value).toBe('Grodzisko');
    expect(screen.root.querySelector('.who-row')!.classList.contains('missing')).toBe(true);
  });

  it('in the lobby, a child joining from another screen does not wipe the host\'s half-typed form', () => {
    const screen = new LobbyScreen({ code: '123456', hostToken: 'h' }, () => undefined, () => undefined);
    screen.update(lobby([]), true);
    nameInput(screen.root).value = 'Tomek';
    screen.root.querySelector<HTMLButtonElement>('.who-pick')!.click();
    screen.update(lobby(['Ania']), true);
    expect(screen.root.textContent).toContain('Ania');
    expect(nameInput(screen.root).value).toBe('Tomek');
    expect(screen.root.querySelector('.who-pick.chosen')).toBeTruthy();
  });

  it('on "Dołącz do gry" a missing name or choice is marked and the code stays', () => {
    const root = homeScreen(null, () => undefined, () => undefined);
    [...root.querySelectorAll('button')].find((b) => b.textContent?.includes('Dołącz do gry'))!.click();
    root.querySelector<HTMLInputElement>('input.code')!.value = '654321';
    nameInput(root).value = 'Ania';
    submit(root);
    expect(join).not.toHaveBeenCalled();
    expect(root.querySelector<HTMLInputElement>('input.code')!.value).toBe('654321');
    expect(nameInput(root).value).toBe('Ania');
    expect(root.querySelector('.who-row')!.classList.contains('missing')).toBe(true);
    // picking a choice takes the mark away
    root.querySelector<HTMLButtonElement>('.who-pick')!.click();
    expect(root.querySelector('.who-row')!.classList.contains('missing')).toBe(false);
  });
});
