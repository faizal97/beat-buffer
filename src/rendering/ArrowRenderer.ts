import type { Direction } from '../types/beatmap';

const ARROW_SYMBOLS: Record<Direction, string> = {
  up: '\u2191',    // ↑
  down: '\u2193',  // ↓
  left: '\u2190',  // ←
  right: '\u2192', // →
};

const ARROW_COLORS = {
  pending: '#555',
  correct: '#0f0',
};

export class ArrowRenderer {
  draw(
    ctx: CanvasRenderingContext2D,
    arrows: { direction: Direction; state: 'pending' | 'correct' }[],
    x: number,
    y: number,
  ): void {
    const size = 48;
    const gap = 12;
    const totalWidth = arrows.length * (size + gap) - gap;
    let startX = x - totalWidth / 2;

    ctx.font = `bold ${size}px monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const arrow of arrows) {
      const color = ARROW_COLORS[arrow.state];

      // Arrow background box
      ctx.fillStyle = arrow.state === 'correct' ? '#0a2a0a' : '#1a1a1a';
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(startX, y - size / 2 - 4, size, size + 8, 8);
      ctx.fill();
      ctx.stroke();

      // Arrow symbol
      ctx.fillStyle = color;
      ctx.fillText(ARROW_SYMBOLS[arrow.direction], startX + size / 2, y);

      startX += size + gap;
    }
  }
}
