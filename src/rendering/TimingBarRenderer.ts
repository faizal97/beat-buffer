import { PERFECT_ZONE_POSITION } from '../game/TimingBar';
import { BAR, FONTS } from './theme';

export class TimingBarRenderer {
  draw(
    ctx: CanvasRenderingContext2D,
    progress: number,
    x: number,
    y: number,
    isActive: boolean,
    perfectZonePosition: number = PERFECT_ZONE_POSITION,
  ): void {
    const { width, height, borderRadius } = BAR;
    const barX = x - width / 2;
    const perfectCenter = barX + width * perfectZonePosition;

    // Proximity glow: 1.0 at perfect center, fading to 0 at ±20% distance
    const distance = Math.abs(progress - perfectZonePosition);
    const glowRange = 0.20;
    const glowIntensity = isActive ? Math.max(0, 1 - distance / glowRange) : 0;

    // Bar track background
    ctx.fillStyle = '#0e0e22';
    ctx.beginPath();
    ctx.roundRect(barX, y, width, height, borderRadius);
    ctx.fill();

    // Subtle progress fill
    if (isActive && progress > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(barX, y, width, height, borderRadius);
      ctx.clip();

      const fillWidth = progress * width;
      const fillGrad = ctx.createLinearGradient(barX, 0, barX + fillWidth, 0);
      fillGrad.addColorStop(0, 'rgba(0, 229, 255, 0.04)');
      fillGrad.addColorStop(0.8, 'rgba(0, 229, 255, 0.1)');
      fillGrad.addColorStop(1, 'rgba(0, 229, 255, 0.06)');
      ctx.fillStyle = fillGrad;
      ctx.fillRect(barX, y, fillWidth, height);
      ctx.restore();
    }

    // Perfect zone radial glow
    const baseAlpha = 0.12;
    const dynamicAlpha = baseAlpha + glowIntensity * 0.6;
    const glowSpread = 50 + glowIntensity * 35;

    const glow = ctx.createRadialGradient(
      perfectCenter, y + height / 2, 0,
      perfectCenter, y + height / 2, glowSpread,
    );
    glow.addColorStop(0, `rgba(0, 229, 255, ${dynamicAlpha})`);
    glow.addColorStop(0.4, `rgba(0, 229, 255, ${dynamicAlpha * 0.4})`);
    glow.addColorStop(1, 'rgba(0, 229, 255, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(
      perfectCenter - glowSpread, y - 12 - glowIntensity * 10,
      glowSpread * 2, height + 24 + glowIntensity * 20,
    );

    // Perfect zone marker line
    const lineAlpha = 0.15 + glowIntensity * 0.7;
    ctx.strokeStyle = `rgba(0, 229, 255, ${lineAlpha})`;
    ctx.lineWidth = 1 + glowIntensity * 1.5;
    ctx.beginPath();
    ctx.moveTo(perfectCenter, y + 2);
    ctx.lineTo(perfectCenter, y + height - 2);
    ctx.stroke();

    // "PERFECT" label (visible when bar is inactive or marker is far)
    if (!isActive || glowIntensity < 0.3) {
      ctx.font = `400 9px ${FONTS.ui}`;
      ctx.fillStyle = 'rgba(0, 229, 255, 0.3)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText('PERFECT', perfectCenter, y - 3);
    }

    // Bar border
    ctx.strokeStyle = isActive
      ? `rgba(0, 229, 255, ${0.2 + glowIntensity * 0.4})`
      : 'rgba(30, 30, 60, 0.6)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(barX, y, width, height, borderRadius);
    ctx.stroke();

    // Diamond marker
    if (isActive) {
      const markerX = barX + progress * width;
      const markerY = y + height / 2;
      const ms = BAR.markerSize;

      ctx.save();

      // Glow color shifts toward white near perfect zone
      const r = Math.round(60 + glowIntensity * 195);
      const g = Math.round(160 + glowIntensity * 95);
      const b = 255;
      ctx.shadowColor = `rgb(${r}, ${g}, ${b})`;
      ctx.shadowBlur = 12 + glowIntensity * 28;

      // Diamond shape
      ctx.beginPath();
      ctx.moveTo(markerX, markerY - ms);
      ctx.lineTo(markerX + ms * 0.7, markerY);
      ctx.lineTo(markerX, markerY + ms);
      ctx.lineTo(markerX - ms * 0.7, markerY);
      ctx.closePath();

      // Gradient fill
      const markerGrad = ctx.createLinearGradient(markerX, markerY - ms, markerX, markerY + ms);
      markerGrad.addColorStop(0, '#ffffff');
      markerGrad.addColorStop(0.5, `rgb(${r}, ${g}, ${b})`);
      markerGrad.addColorStop(1, '#ffffff');
      ctx.fillStyle = markerGrad;
      ctx.fill();

      // Extra bloom ring at high intensity
      if (glowIntensity > 0.5) {
        const ringAlpha = (glowIntensity - 0.5) * 2;
        ctx.beginPath();
        ctx.moveTo(markerX, markerY - ms * 1.4);
        ctx.lineTo(markerX + ms, markerY);
        ctx.lineTo(markerX, markerY + ms * 1.4);
        ctx.lineTo(markerX - ms, markerY);
        ctx.closePath();
        ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${ringAlpha * 0.5})`;
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      ctx.restore();
    }
  }
}
