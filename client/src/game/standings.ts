/** One kingdom's place in the race for the crown (the most prestige at the final). */
export interface Standing {
  id: string;
  prestige: number;
  /** 1 = first; kingdoms with the same prestige share a place */
  rank: number;
  /** prestige won (+) or lost (−) since the turn before; undefined when there is nothing to compare with */
  gain?: number;
  /** places climbed (+) or dropped (−) since the turn before */
  moved?: number;
}

/** Places by prestige: the same prestige means the same place ("ex aequo"), the next place skips. */
export function placeOf(prestige: number, all: number[]): number {
  return 1 + all.filter((p) => p > prestige).length;
}

/** Every kingdom with its place, best first; `before` is each kingdom's prestige one turn earlier. */
export function standings(kingdoms: { id: string; prestige: number }[], before?: Record<string, number>): Standing[] {
  const now = kingdoms.map((k) => k.prestige);
  const was = before ? kingdoms.filter((k) => k.id in before).map((k) => before[k.id]) : [];
  return kingdoms.map((k) => {
    const rank = placeOf(k.prestige, now);
    if (!before || !(k.id in before)) return { id: k.id, prestige: k.prestige, rank };
    return { id: k.id, prestige: k.prestige, rank, gain: k.prestige - before[k.id], moved: placeOf(before[k.id], was) - rank };
  }).sort((a, b) => a.rank - b.rank || b.prestige - a.prestige);
}

/** What the new-turn card shows: the first places, plus the child's own row when it is further down. */
export interface Race {
  rows: Standing[];
  /** the child's row is below the shown first places (a "…" goes before it) */
  gap: boolean;
  me: Standing;
  /** prestige the child needs to draw level with the next place up; 0 when first */
  toNext: number;
  /** how far the child is ahead of the second place, when first; 0 on a tie */
  lead: number;
  /** someone else has the same prestige as the child */
  tie: boolean;
}

export function race(all: Standing[], me: string, top = 3): Race | undefined {
  const mine = all.find((s) => s.id === me);
  if (!mine) return undefined;
  const first = all.slice(0, top);
  const shown = first.some((s) => s.id === me) ? first : [...first, mine];
  const above = all.filter((s) => s.prestige > mine.prestige);
  const toNext = above.length ? Math.min(...above.map((s) => s.prestige)) - mine.prestige : 0;
  const others = all.filter((s) => s.id !== me);
  const tie = others.some((s) => s.prestige === mine.prestige);
  const lead = mine.rank === 1 && !tie && others.length ? mine.prestige - Math.max(...others.map((s) => s.prestige)) : 0;
  return { rows: shown, gap: shown.length > first.length, me: mine, toNext, lead, tie };
}
