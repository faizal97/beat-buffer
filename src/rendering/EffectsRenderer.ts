interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
  type: 'circle' | 'square' | 'spark';
}

export class EffectsRenderer {
  private particles: Particle[] = [];
  private screenFlashAlpha = 0;
  private screenFlashColor = '#fff';

  spawnGradeParticles(x: number, y: number, color: string, count: number = 18): void {
    const types: Array<'circle' | 'square' | 'spark'> = ['circle', 'square', 'spark'];

    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.3;
      const speed = 2 + Math.random() * 5;
      this.particles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1.5,
        life: 1.0,
        maxLife: 1.0,
        color,
        size: 2 + Math.random() * 4,
        type: types[i % 3],
      });
    }

    // White sparkle accents
    for (let i = 0; i < 6; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 3 + Math.random() * 4;
      this.particles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2,
        life: 0.8,
        maxLife: 0.8,
        color: '#ffffff',
        size: 1.5 + Math.random() * 2,
        type: 'spark',
      });
    }
  }

  triggerScreenFlash(color: string, intensity: number = 0.15): void {
    this.screenFlashAlpha = intensity;
    this.screenFlashColor = color;
  }

  update(dt: number): void {
    for (const p of this.particles) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.08;
      p.vx *= 0.99;
      p.life -= dt * 1.8;
    }
    this.particles = this.particles.filter(p => p.life > 0);

    if (this.screenFlashAlpha > 0) {
      this.screenFlashAlpha = Math.max(0, this.screenFlashAlpha - dt * 3);
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    // Screen flash overlay
    if (this.screenFlashAlpha > 0.001) {
      ctx.save();
      ctx.globalAlpha = this.screenFlashAlpha;
      ctx.fillStyle = this.screenFlashColor;
      ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.restore();
    }

    // Particles
    for (const p of this.particles) {
      const alpha = p.life / p.maxLife;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;

      switch (p.type) {
        case 'circle':
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
          break;
        case 'square':
          ctx.translate(p.x, p.y);
          ctx.rotate(p.life * 3);
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
          break;
        case 'spark':
          ctx.beginPath();
          ctx.moveTo(p.x, p.y - p.size);
          ctx.lineTo(p.x + p.size * 0.5, p.y);
          ctx.lineTo(p.x, p.y + p.size);
          ctx.lineTo(p.x - p.size * 0.5, p.y);
          ctx.closePath();
          ctx.fill();
          break;
      }

      ctx.restore();
    }
  }
}
