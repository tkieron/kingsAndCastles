// The picture of each kind of army (spear and shield, bow, horse's head, ram, house), for the badges
// on the 3D map and the tokens on the flat one. Plain canvas drawing, so both maps can share it.
import type { UnitType } from '../types';

/** The unit's sign: drawn on its badge and on the card. */
export function drawUnitIcon(ctx: CanvasRenderingContext2D, t: UnitType, cx: number, cy: number, r: number, colour: string): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(r / 10, r / 10);
  ctx.strokeStyle = colour;
  ctx.fillStyle = colour;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  if (t === 'SPEARMAN') {
    ctx.lineWidth = 2.6; ctx.moveTo(-8, 8); ctx.lineTo(4, -4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(9, -9); ctx.lineTo(1.5, -5.5); ctx.lineTo(5.5, -1.5); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(-3.5, 4.5, 4.2, 0, 7); ctx.fill();
  } else if (t === 'ARCHER') {
    ctx.lineWidth = 2.8; ctx.arc(-3, 0, 8.5, -1.15, 1.15); ctx.stroke();
    ctx.beginPath(); ctx.lineWidth = 1.2; ctx.moveTo(0.5, -7.7); ctx.lineTo(0.5, 7.7); ctx.stroke();
    ctx.beginPath(); ctx.lineWidth = 2.2; ctx.moveTo(-8, 0); ctx.lineTo(6, 0); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(9.5, 0); ctx.lineTo(4.5, -3.5); ctx.lineTo(4.5, 3.5); ctx.closePath(); ctx.fill();
  } else if (t === 'KNIGHT') {
    ctx.moveTo(5, 9); ctx.lineTo(-3, 9); ctx.quadraticCurveTo(-2, 3, 0, 0); ctx.lineTo(-7, 2.5); ctx.quadraticCurveTo(-9.5, 1.5, -8.5, -1.5);
    ctx.lineTo(-2, -7); ctx.lineTo(-1, -10); ctx.lineTo(1.5, -7.5); ctx.quadraticCurveTo(8, -6, 8, 2); ctx.closePath(); ctx.fill();
  } else if (t === 'RAM') {
    ctx.fillRect(-9, -4, 15, 6);
    ctx.beginPath(); ctx.arc(-5, 5, 3.2, 0, 7); ctx.arc(3, 5, 3.2, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.moveTo(6, -6); ctx.lineTo(10, -1); ctx.lineTo(6, 4); ctx.closePath(); ctx.fill();
  } else {
    ctx.moveTo(-9, 0); ctx.lineTo(0, -8.5); ctx.lineTo(9, 0); ctx.closePath(); ctx.fill();
    ctx.fillRect(-6.5, 0, 13, 8.5);
  }
  ctx.restore();
}
