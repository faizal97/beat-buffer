import { PERFECT_ZONE_POSITION } from '../game/TimingBar';

export class TimingBarRenderer {
  private readonly barWidth = 600;
  private readonly barHeight = 20;

  draw(
    ctx: CanvasRenderingContext2D,
    progress: number,
    x: number,
    y: number,
    isActive: boolean,
  ): void {
    const barX = x - this.barWidth / 2;

    // Bar background
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath();
    ctx.roundRect(barX, y, this.barWidth, this.barHeight, 10);
    ctx.fill();

    // Perfect zone glow (at 85% — right side)
    const perfectCenter = barX + this.barWidth * PERFECT_ZONE_POSITION;
    const perfectWidth = 60;
    const gradient = ctx.createRadialGradient(
      perfectCenter, y + this.barHeight / 2, 0,
      perfectCenter, y + this.barHeight / 2, perfectWidth,
    );
    gradient.addColorStop(0, 'rgba(255, 255, 255, 0.3)');
    gradient.addColorStop(0.5, 'rgba(100, 200, 255, 0.15)');
    gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(perfectCenter - perfectWidth, y - 5, perfectWidth * 2, this.barHeight + 10);

    // Zone marker line
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(perfectCenter, y);
    ctx.lineTo(perfectCenter, y + this.barHeight);
    ctx.stroke();

    // Ball
    if (isActive) {
      const ballX = barX + progress * this.barWidth;
      const ballY = y + this.barHeight / 2;
      const ballRadius = 10;

      ctx.save();
      ctx.shadowColor = '#4af';
      ctx.shadowBlur = 15;
      ctx.beginPath();
      ctx.arc(ballX, ballY, ballRadius, 0, Math.PI * 2);
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.restore();
    }

    // Bar border
    ctx.strokeStyle = isActive ? '#4af' : '#333';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(barX, y, this.barWidth, this.barHeight, 10);
    ctx.stroke();
  }
}
