import type { Grade } from '../types/beatmap';
import { GRADE_COLORS, FONTS, COLORS } from './theme';

export class ScoreRenderer {
  drawScore(ctx: CanvasRenderingContext2D, score: number, x: number, y: number): void {
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';

    // Label
    ctx.font = `500 14px ${FONTS.ui}`;
    ctx.fillStyle = COLORS.textSecondary;
    ctx.fillText('SCORE', x, y);

    // Value
    ctx.font = `700 28px ${FONTS.ui}`;
    ctx.fillStyle = COLORS.textPrimary;
    ctx.fillText(score.toLocaleString(), x, y + 18);
  }

  drawCombo(ctx: CanvasRenderingContext2D, combo: number, x: number, y: number): void {
    if (combo < 2) return;

    const scale = Math.min(1.3, 1.0 + (combo - 1) * 0.01);

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    // Combo number
    ctx.font = `36px ${FONTS.display}`;
    ctx.fillStyle = COLORS.gold;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = COLORS.gold;
    ctx.shadowBlur = 12;
    ctx.fillText(String(combo), 0, -4);
    ctx.shadowBlur = 0;

    // COMBO label
    ctx.font = `600 13px ${FONTS.ui}`;
    ctx.fillStyle = 'rgba(255, 200, 87, 0.7)';
    ctx.fillText('COMBO', 0, 18);

    ctx.restore();
  }

  drawLevel(ctx: CanvasRenderingContext2D, level: number, x: number, y: number): void {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    // Label
    ctx.font = `500 14px ${FONTS.ui}`;
    ctx.fillStyle = COLORS.textSecondary;
    ctx.fillText('LEVEL', x, y);

    // Number
    ctx.font = `28px ${FONTS.display}`;
    ctx.fillStyle = COLORS.cyan;
    ctx.fillText(String(level), x, y + 18);
  }

  drawGrade(ctx: CanvasRenderingContext2D, grade: Grade, x: number, y: number): void {
    const color = GRADE_COLORS[grade];

    ctx.save();
    ctx.font = `56px ${FONTS.display}`;
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = color;
    ctx.shadowBlur = 30;
    ctx.fillText(grade.toUpperCase(), x, y);
    // Double draw for stronger glow
    ctx.shadowBlur = 60;
    ctx.globalAlpha = 0.3;
    ctx.fillText(grade.toUpperCase(), x, y);
    ctx.restore();
  }

  drawCountdown(ctx: CanvasRenderingContext2D, value: number, x: number, y: number): void {
    const text = value > 0 ? String(value) : 'GO!';
    const isGo = value <= 0;

    ctx.save();
    ctx.font = `${isGo ? 80 : 120}px ${FONTS.display}`;
    ctx.fillStyle = isGo ? COLORS.cyan : COLORS.textPrimary;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = isGo ? COLORS.cyan : 'rgba(100, 140, 255, 0.5)';
    ctx.shadowBlur = 40;
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  drawMarker(ctx: CanvasRenderingContext2D, label: string, x: number, y: number, maxWidth: number = 900): void {
    const raw = label.toUpperCase();
    let text = raw;
    let fontSize = 18;

    ctx.font = `600 ${fontSize}px ${FONTS.ui}`;
    while (fontSize > 12 && ctx.measureText(text).width > maxWidth) {
      fontSize -= 1;
      ctx.font = `600 ${fontSize}px ${FONTS.ui}`;
    }

    if (ctx.measureText(text).width > maxWidth) {
      while (text.length > 3 && ctx.measureText(`${text}\u2026`).width > maxWidth) {
        text = text.slice(0, -1);
      }
      text = `${text}\u2026`;
    }

    ctx.font = `600 ${fontSize}px ${FONTS.ui}`;
    ctx.fillStyle = COLORS.gold;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y);
  }

  drawGameOver(
    ctx: CanvasRenderingContext2D, score: number, maxCombo: number,
    x: number, y: number,
  ): void {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Title
    ctx.save();
    ctx.font = `64px ${FONTS.display}`;
    ctx.fillStyle = COLORS.magenta;
    ctx.shadowColor = COLORS.magenta;
    ctx.shadowBlur = 30;
    ctx.fillText('GAME OVER', x, y - 70);
    ctx.restore();

    // Decorative line
    ctx.strokeStyle = 'rgba(255, 0, 102, 0.3)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x - 180, y - 30);
    ctx.lineTo(x + 180, y - 30);
    ctx.stroke();

    // Final score
    ctx.font = `500 16px ${FONTS.ui}`;
    ctx.fillStyle = COLORS.textSecondary;
    ctx.fillText('FINAL SCORE', x, y);

    ctx.font = `42px ${FONTS.display}`;
    ctx.fillStyle = COLORS.textPrimary;
    ctx.fillText(score.toLocaleString(), x, y + 42);

    // Max combo
    ctx.font = `500 16px ${FONTS.ui}`;
    ctx.fillStyle = COLORS.textSecondary;
    ctx.fillText('MAX COMBO', x, y + 80);

    ctx.font = `700 28px ${FONTS.ui}`;
    ctx.fillStyle = COLORS.gold;
    ctx.fillText(String(maxCombo), x, y + 108);

    // Restart prompt
    ctx.font = `400 16px ${FONTS.ui}`;
    ctx.fillStyle = COLORS.textDim;
    ctx.fillText('PRESS SPACE TO RESTART', x, y + 160);
  }
}
