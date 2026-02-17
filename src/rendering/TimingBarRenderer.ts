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
    perfectZonePosition: number = PERFECT_ZONE_POSITION,
  ): void {
    const barX = x - this.barWidth / 2;
    const perfectCenter = barX + this.barWidth * perfectZonePosition;

    // Proximity glow intensity: 1.0 at perfect center, fading to 0 at ±20% distance
    const distance = Math.abs(progress - perfectZonePosition);
    const glowRange = 0.20;
    const glowIntensity = isActive ? Math.max(0, 1 - distance / glowRange) : 0;

    // Bar background
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath();
    ctx.roundRect(barX, y, this.barWidth, this.barHeight, 10);
    ctx.fill();

    // Perfect zone glow — static base + dynamic proximity boost
    const perfectWidth = 60;
    const baseAlpha = 0.15;
    const dynamicAlpha = baseAlpha + glowIntensity * 0.5;
    const gradient = ctx.createRadialGradient(
      perfectCenter, y + this.barHeight / 2, 0,
      perfectCenter, y + this.barHeight / 2, perfectWidth + glowIntensity * 30,
    );
    gradient.addColorStop(0, `rgba(100, 220, 255, ${dynamicAlpha})`);
    gradient.addColorStop(0.5, `rgba(100, 200, 255, ${dynamicAlpha * 0.4})`);
    gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = gradient;
    const glowSpread = perfectWidth + glowIntensity * 30;
    ctx.fillRect(perfectCenter - glowSpread, y - 10 - glowIntensity * 8, glowSpread * 2, this.barHeight + 20 + glowIntensity * 16);

    // Zone marker line — brightens with proximity
    const lineAlpha = 0.2 + glowIntensity * 0.6;
    ctx.strokeStyle = `rgba(255, 255, 255, ${lineAlpha})`;
    ctx.lineWidth = 1 + glowIntensity * 2;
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
      // Ball glow scales with proximity to perfect center
      const ballGlow = 15 + glowIntensity * 25;
      const r = Math.round(70 + glowIntensity * 185);
      const g = Math.round(170 + glowIntensity * 85);
      const b2 = 255;
      ctx.shadowColor = `rgb(${r}, ${g}, ${b2})`;
      ctx.shadowBlur = ballGlow;
      ctx.beginPath();
      ctx.arc(ballX, ballY, ballRadius, 0, Math.PI * 2);
      ctx.fillStyle = '#fff';
      ctx.fill();

      // Extra bloom ring at high intensity
      if (glowIntensity > 0.5) {
        const ringAlpha = (glowIntensity - 0.5) * 2; // 0→1 as intensity goes 0.5→1.0
        ctx.beginPath();
        ctx.arc(ballX, ballY, ballRadius + 6, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${r}, ${g}, ${b2}, ${ringAlpha * 0.4})`;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.restore();
    }

    // Bar border — pulses with proximity
    const borderR = Math.round(70 + glowIntensity * 185);
    const borderG = Math.round(170 + glowIntensity * 85);
    ctx.strokeStyle = isActive ? `rgb(${borderR}, ${borderG}, 255)` : '#333';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(barX, y, this.barWidth, this.barHeight, 10);
    ctx.stroke();
  }
}
