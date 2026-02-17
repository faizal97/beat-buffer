import type { Grade } from '../types/beatmap';

const GRADE_COLORS: Record<Grade, string> = {
  perfect: '#00ffff',
  great: '#00ff00',
  cool: '#ffff00',
  bad: '#ff6600',
  miss: '#ff0000',
};

export class ScoreRenderer {
  drawScore(ctx: CanvasRenderingContext2D, score: number, x: number, y: number): void {
    ctx.font = 'bold 24px monospace';
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillText(`Score: ${score.toLocaleString()}`, x, y);
  }

  drawCombo(ctx: CanvasRenderingContext2D, combo: number, x: number, y: number): void {
    if (combo < 2) return;
    ctx.font = 'bold 28px monospace';
    ctx.fillStyle = '#ffcc00';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${combo}x COMBO`, x, y);
  }

  drawLevel(ctx: CanvasRenderingContext2D, level: number, x: number, y: number): void {
    ctx.font = 'bold 20px monospace';
    ctx.fillStyle = '#aaa';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(`Level ${level}`, x, y);
  }

  drawGrade(ctx: CanvasRenderingContext2D, grade: Grade, x: number, y: number): void {
    ctx.font = 'bold 48px monospace';
    ctx.fillStyle = GRADE_COLORS[grade];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = GRADE_COLORS[grade];
    ctx.shadowBlur = 20;
    ctx.fillText(grade.toUpperCase(), x, y);
    ctx.shadowBlur = 0;
  }

  drawCountdown(ctx: CanvasRenderingContext2D, value: number, x: number, y: number): void {
    ctx.font = 'bold 96px monospace';
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = '#4af';
    ctx.shadowBlur = 30;
    ctx.fillText(value > 0 ? String(value) : 'GO!', x, y);
    ctx.shadowBlur = 0;
  }

  drawMarker(ctx: CanvasRenderingContext2D, label: string, x: number, y: number): void {
    ctx.font = 'bold 24px monospace';
    ctx.fillStyle = '#ff0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x, y);
  }

  drawGameOver(ctx: CanvasRenderingContext2D, score: number, maxCombo: number, x: number, y: number): void {
    ctx.font = 'bold 64px monospace';
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('GAME OVER', x, y - 60);

    ctx.font = 'bold 32px monospace';
    ctx.fillText(`Final Score: ${score.toLocaleString()}`, x, y + 10);
    ctx.font = '24px monospace';
    ctx.fillStyle = '#aaa';
    ctx.fillText(`Max Combo: ${maxCombo}`, x, y + 50);
    ctx.fillText('Press SPACE to restart', x, y + 100);
  }
}
