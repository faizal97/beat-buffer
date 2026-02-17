import type { Direction } from '../types/beatmap';
import { DIRECTION_COLORS, ARROW } from './theme';

const ROTATIONS: Record<Direction, number> = {
  up: 0,
  right: Math.PI / 2,
  down: Math.PI,
  left: -Math.PI / 2,
};

export class ArrowRenderer {
  draw(
    ctx: CanvasRenderingContext2D,
    arrows: { direction: Direction; state: 'pending' | 'correct' }[],
    x: number,
    y: number,
  ): void {
    const { slotSize, gap } = ARROW;
    const totalWidth = arrows.length * (slotSize + gap) - gap;
    let startX = x - totalWidth / 2;

    for (const arrow of arrows) {
      const cx = startX + slotSize / 2;
      const color = DIRECTION_COLORS[arrow.direction];
      const isCorrect = arrow.state === 'correct';

      this.drawSlot(ctx, startX, y - slotSize / 2, slotSize, slotSize, color, isCorrect);
      this.drawArrowShape(ctx, cx, y, slotSize * 0.7, arrow.direction, color, isCorrect);

      startX += slotSize + gap;
    }
  }

  private drawSlot(
    ctx: CanvasRenderingContext2D,
    x: number, y: number, w: number, h: number,
    color: string, active: boolean,
  ): void {
    const r = ARROW.borderRadius;

    ctx.save();

    if (active) {
      ctx.shadowColor = color;
      ctx.shadowBlur = 20;
    }

    // Background
    ctx.fillStyle = active ? `${color}18` : '#0e0e22';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();

    // Border
    ctx.strokeStyle = active ? color : '#1e1e3e';
    ctx.lineWidth = active ? 2 : 1;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.stroke();

    ctx.restore();
  }

  private drawArrowShape(
    ctx: CanvasRenderingContext2D,
    cx: number, cy: number, size: number,
    direction: Direction, color: string, active: boolean,
  ): void {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ROTATIONS[direction]);

    const s = size * 0.38;

    // Arrow shape (pointing up at rotation 0)
    ctx.beginPath();
    ctx.moveTo(0, -s * 1.05);           // tip
    ctx.lineTo(s * 0.95, s * 0.15);     // right wing
    ctx.lineTo(s * 0.35, s * 0.15);     // right inner
    ctx.lineTo(s * 0.35, s * 0.85);     // right tail
    ctx.lineTo(-s * 0.35, s * 0.85);    // left tail
    ctx.lineTo(-s * 0.35, s * 0.15);    // left inner
    ctx.lineTo(-s * 0.95, s * 0.15);    // left wing
    ctx.closePath();

    if (active) {
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 16;
      ctx.fill();
    } else {
      ctx.fillStyle = '#2a2a4a';
      ctx.fill();
      ctx.strokeStyle = '#3a3a5a';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    ctx.restore();
  }
}
