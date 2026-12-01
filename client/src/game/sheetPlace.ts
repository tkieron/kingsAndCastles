import type { Pos } from '../types';

/** Everything the card needs to know to stand beside the selected thing without covering it. */
export interface PlaceInput {
  /** The selected field. */
  at: Pos;
  /** Fields that must stay visible: for an army, every field it can walk to or attack (the selected field too). */
  keepClear: Pos[];
  /** Size of one field in pixels. */
  field: number;
  /** How far the map is scrolled. */
  scrollLeft: number;
  scrollTop: number;
  /** The map's frame around the fields. */
  border: number;
  /** The card's size. */
  width: number;
  height: number;
  /** The visible map area the card stands in. */
  roomWidth: number;
  roomHeight: number;
  /** Where a field is on screen, when the map is not a flat grid (the 3D map); field, scroll and border are then unused. */
  box?: (p: Pos) => { left: number; top: number; right: number; bottom: number };
}

const GAP = 14;
const EDGE = 8;

/**
 * Where the card stands, in pixels from the top left corner of the map area: to the right of the fields to
 * keep clear (the first choice), else to the left, else below or above them. When no side has room, it goes
 * to the side with the most room and is kept inside the map area (the child can still drag it away).
 */
export function placeCard(p: PlaceInput): { left: number; top: number } {
  const fields = p.keepClear.length ? p.keepClear : [p.at];
  const box = p.box ?? ((f: Pos) => {
    const left = f.x * p.field - p.scrollLeft + p.border;
    const top = f.y * p.field - p.scrollTop + p.border;
    return { left, top, right: left + p.field, bottom: top + p.field };
  });
  const boxes = fields.map(box);
  const at = box(p.at);
  const clearLeft = Math.min(...boxes.map((b) => b.left));
  const clearRight = Math.max(...boxes.map((b) => b.right));
  const clearTop = Math.min(...boxes.map((b) => b.top));
  const clearBottom = Math.max(...boxes.map((b) => b.bottom));
  const clampX = (x: number) => Math.max(EDGE, Math.min(p.roomWidth - p.width - EDGE, x));
  const clampY = (y: number) => Math.max(EDGE, Math.min(p.roomHeight - p.height - EDGE, y));
  const besideTop = clampY(at.top - 24);

  const right = clearRight + GAP;
  if (right + p.width <= p.roomWidth - EDGE) return { left: right, top: besideTop };
  const left = clearLeft - GAP - p.width;
  if (left >= EDGE) return { left, top: besideTop };
  const nearX = clampX(at.left - p.width / 2);
  const below = clearBottom + GAP;
  if (below + p.height <= p.roomHeight - EDGE) return { left: nearX, top: below };
  const above = clearTop - GAP - p.height;
  if (above >= EDGE) return { left: nearX, top: above };
  // no side is free: the side with more room, as far right as it goes when that is the right side
  const roomRight = p.roomWidth - clearRight;
  return roomRight >= clearLeft
    ? { left: clampX(p.roomWidth - p.width - EDGE), top: besideTop }
    : { left: clampX(EDGE), top: besideTop };
}

/** Keeps a card the child dragged inside the map area (the window or map may have shrunk since). */
export function keepInside(pos: { left: number; top: number }, width: number, height: number, roomWidth: number, roomHeight: number) {
  return {
    left: Math.max(EDGE, Math.min(roomWidth - width - EDGE, pos.left)),
    top: Math.max(EDGE, Math.min(roomHeight - height - EDGE, pos.top)),
  };
}
