import type { GameState, TreatyType, TreatyView } from '../types';

/** What ties kingdom `other` to the child's kingdom `me` and to the rest of the world; treaties are public. */
export function relationsOf(s: Pick<GameState, 'kingdoms' | 'treaties'>, me: string, other: string): {
  withMe: TreatyType[];
  lord?: 'mine' | 'theirs';
  lordOther?: string;
  withOthers: { type: TreatyType; with: string[] }[];
} {
  const order: TreatyType[] = ['ALLIANCE', 'PACT', 'TRADE'];
  const k = s.kingdoms.find((x) => x.id === other);
  const mine = s.kingdoms.find((x) => x.id === me);
  const side = (tr: TreatyView) => (tr.a === other ? tr.b : tr.b === other ? tr.a : undefined);
  const withMe = order.filter((type) => s.treaties.some((tr) => tr.type === type && side(tr) === me));
  const withOthers = order
    .map((type) => ({ type, with: s.treaties.filter((tr) => tr.type === type).map(side).filter((x): x is string => !!x && x !== me) }))
    .filter((x) => x.with.length > 0);
  const lord = k?.overlord === me ? 'mine' as const : mine?.overlord === other ? 'theirs' as const : undefined;
  return { withMe, lord, lordOther: k?.overlord && k.overlord !== me ? k.overlord : undefined, withOthers };
}
