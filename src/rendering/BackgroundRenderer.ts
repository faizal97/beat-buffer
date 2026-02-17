/**
 * Animated background: dark gradient + static grid that pulses on beats
 * + slow horizontal scanline + radial vignette.
 */
export class BackgroundRenderer {
  private scanPhase = 0;

  update(dt: number): void {
    this.scanPhase += dt * 0.15;
  }

  draw(ctx: CanvasRenderingContext2D, w: number, h: number, beatPulse: number): void {
    // Base gradient
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#060612');
    grad.addColorStop(0.5, '#0a0818');
    grad.addColorStop(1, '#060612');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Static grid with beat-reactive opacity
    this.drawGrid(ctx, w, h, beatPulse);

    // Horizontal scan line sweep
    this.drawScanline(ctx, w, h);

    // Vignette
    this.drawVignette(ctx, w, h);
  }

  private drawGrid(ctx: CanvasRenderingContext2D, w: number, h: number, pulse: number): void {
    const spacing = 80;
    const alpha = 0.03 + pulse * 0.03;

    ctx.strokeStyle = `rgba(80, 120, 255, ${alpha})`;
    ctx.lineWidth = 0.5;

    for (let y = 0; y <= h; y += spacing) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    for (let x = 0; x <= w; x += spacing) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
  }

  private drawScanline(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const y = ((this.scanPhase * 60) % (h + 80)) - 40;
    const grad = ctx.createLinearGradient(0, y - 20, 0, y + 20);
    grad.addColorStop(0, 'rgba(0, 229, 255, 0)');
    grad.addColorStop(0.5, 'rgba(0, 229, 255, 0.03)');
    grad.addColorStop(1, 'rgba(0, 229, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, y - 20, w, 40);
  }

  private drawVignette(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const grad = ctx.createRadialGradient(w / 2, h / 2, w * 0.2, w / 2, h / 2, w * 0.65);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }
}
