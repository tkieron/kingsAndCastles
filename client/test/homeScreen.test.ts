import { beforeEach, describe, expect, it, vi } from 'vitest';

const create = vi.fn();
const join = vi.fn();
const start = vi.fn();
let local = false;
vi.mock('../src/api', () => ({
  api: { create: (...a: unknown[]) => create(...a), join: (...a: unknown[]) => join(...a), start: (...a: unknown[]) => start(...a) },
  ApiError: class extends Error {},
  isLocal: () => local,
  saveSeat: () => undefined,
  savedSeat: () => null,
}));

Element.prototype.scrollIntoView = () => undefined;
const { homeScreen } = await import('../src/ui/HomeScreen');
const { setLang } = await import('../src/i18n');

const rules = { kingdoms: ['fox', 'owl', 'bear', 'wolf', 'stag', 'boar', 'eagle'].map((id, i) => ({ id, color: `#${i}${i}${i}` })) } as never;
const buttons = (root: HTMLElement) => [...root.querySelectorAll('button')];
const button = (root: HTMLElement, text: string) => {
  const b = buttons(root).find((x) => x.textContent?.includes(text));
  if (!b) throw new Error(`no button "${text}" in: ${buttons(root).map((x) => x.textContent).join(' | ')}`);
  return b;
};

describe('the start screen', () => {
  beforeEach(() => {
    setLang('pl');
    local = false;
    create.mockReset().mockResolvedValue({ code: '123456', hostToken: 'h' });
    join.mockReset().mockResolvedValue({ token: 'p' });
    start.mockReset().mockResolvedValue({});
    history.replaceState(null, '', '/');
  });

  it('first asks what to do: a new game or joining one', () => {
    const root = homeScreen(rules, () => undefined, () => undefined);
    expect(root.textContent).toContain('Co chcesz zrobić?');
    expect(button(root, 'Nowa gra')).toBeTruthy();
    expect(button(root, 'Dołącz do gry')).toBeTruthy();
    expect(root.querySelector('form')).toBeNull();
  });

  it('joining shows the code and the child picks a picture; Back returns to the choice', () => {
    const root = homeScreen(rules, () => undefined, () => undefined);
    button(root, 'Dołącz do gry').click();
    expect(root.querySelector('input.code')).toBeTruthy();
    expect(root.querySelector('.who-pick')).toBeTruthy();
    button(root, 'Wstecz').click();
    expect(root.textContent).toContain('Co chcesz zrobić?');
  });

  it('a link with a room code opens "Join a game" with the code filled in', () => {
    history.replaceState(null, '', '/?room=654321');
    const root = homeScreen(rules, () => undefined, () => undefined);
    expect((root.querySelector('input.code') as HTMLInputElement).value).toBe('654321');
  });

  it('a new game: the host picks the number of players, the computers get one advanced, one pro, the rest beginners', async () => {
    const go = vi.fn();
    const root = homeScreen(rules, go, () => undefined);
    button(root, 'Nowa gra').click();
    const selects = () => [...root.querySelectorAll<HTMLSelectElement>('.seats select')];
    expect(selects()).toHaveLength(4);
    expect(selects().map((s) => s.value)).toEqual(['AI_ADVANCED', 'AI_PRO', 'AI_BEGINNER', 'AI_BEGINNER']);
    // the names match the levels the game already has
    expect([...selects()[0].options].map((o) => o.textContent)).toEqual(['💻 początkujący', '💻 średni', '💻 mistrz']);

    root.querySelector<HTMLButtonElement>('[aria-label="Graczy: 2"]')!.click();
    expect(selects()).toHaveLength(5);
    selects()[1].value = 'AI_BEGINNER';
    selects()[1].dispatchEvent(new Event('change'));
    // the turn clock and the length of the game stay on the new game screen
    expect(root.querySelector('[aria-label="Długość tury"]')).toBeTruthy();
    expect(root.querySelector('[aria-label="Liczba tur"]')).toBeTruthy();

    // "end the turn when most are done" stays on the new game screen, on by default
    expect(root.querySelector<HTMLInputElement>('.check-row input[type=checkbox]')!.checked).toBe(true);

    root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await vi.waitFor(() => expect(go).toHaveBeenCalledWith({ code: '123456', hostToken: 'h' }));
    expect(create.mock.calls[0][0].endWhenMostDone).toBe(true);
    expect(create.mock.calls[0][0].seats).toEqual(['HUMAN', 'HUMAN', 'AI_ADVANCED', 'AI_BEGINNER', 'AI_BEGINNER', 'AI_BEGINNER', 'AI_BEGINNER']);
    expect(create.mock.calls[0][0].turnSeconds).toBe(30);
    expect(create.mock.calls[0][0].maxTurns).toBe(60);
  });

  it('offline there is nobody to join: one child against the computer, each computer level can be changed', async () => {
    local = true;
    const go = vi.fn();
    const root = homeScreen(rules, go, () => undefined);
    expect(buttons(root).some((b) => b.textContent?.includes('Dołącz do gry'))).toBe(false);
    button(root, 'Nowa gra').click();
    expect(root.querySelector('.count-pick')).toBeNull();
    const selects = [...root.querySelectorAll<HTMLSelectElement>('.seats select')];
    expect(selects.map((s) => s.value)).toEqual(['AI_ADVANCED', 'AI_PRO', 'AI_BEGINNER', 'AI_BEGINNER', 'AI_BEGINNER', 'AI_BEGINNER']);

    // the child still has to say who they are
    root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(create).not.toHaveBeenCalled();
    (root.querySelector('input[autocomplete="nickname"]') as HTMLInputElement).value = 'Ania';
    root.querySelector<HTMLButtonElement>('.who-pick')!.click();
    root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await vi.waitFor(() => expect(go).toHaveBeenCalledWith({ code: '123456', hostToken: 'h', token: 'p' }));
    expect(create.mock.calls[0][0].seats).toEqual(['HUMAN', 'AI_ADVANCED', 'AI_PRO', 'AI_BEGINNER', 'AI_BEGINNER', 'AI_BEGINNER', 'AI_BEGINNER']);
    expect(start).toHaveBeenCalledWith('123456', 'h');
  });
});
