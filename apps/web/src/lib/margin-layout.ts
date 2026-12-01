export interface MarginCard {
  id: string;
  desiredTop: number | null;
  height: number;
}

export interface MarginLayout {
  positions: Array<{ id: string; top: number }>;
  bottom: number;
}

export function layoutMarginCards(cards: MarginCard[], startTop: number, gap = 12): MarginLayout {
  const sorted = [...cards].sort((a, b) => {
    if (a.desiredTop !== b.desiredTop) {
      if (a.desiredTop === null) return -1;
      if (b.desiredTop === null) return 1;
      return a.desiredTop - b.desiredTop;
    }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  let nextTop = startTop;
  let bottom = startTop;
  const positions = sorted.map((card) => {
    const top = Math.max(card.desiredTop ?? nextTop, nextTop);
    bottom = top + card.height;
    nextTop = bottom + gap;
    return { id: card.id, top };
  });
  return { positions, bottom };
}

export function sameMarginLayout(a: MarginLayout | null, b: MarginLayout | null): boolean {
  if (a === b) return true;
  if (!a || !b || a.bottom !== b.bottom || a.positions.length !== b.positions.length) return false;
  return a.positions.every((position, index) => {
    const other = b.positions[index];
    return position.id === other?.id && position.top === other.top;
  });
}
