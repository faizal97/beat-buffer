import type { GameSnapshot } from '../game/GameState';
import { ArrowRenderer } from './ArrowRenderer';
import { TimingBarRenderer } from './TimingBarRenderer';
import { ScoreRenderer } from './ScoreRenderer';
import { EffectsRenderer } from './EffectsRenderer';
import type { Grade } from '../types/beatmap';

const GRADE_PARTICLE_COLORS: Record<Grade, string> = {
  perfect: '#00ffff',
  great: '#00ff00',
  cool: '#ffff00',
  bad: '#ff6600',
  miss: '#ff0000',
};

export class Renderer {
  private arrows = new ArrowRenderer();
  private timingBar = new TimingBarRenderer();
  private scoreUI = new ScoreRenderer();
  private effects = new EffectsRenderer();
  private lastPhase: string = '';

  draw(ctx: CanvasRenderingContext2D, snap: GameSnapshot, dt: number): void {
    const w = ctx.canvas.width;
    const h = ctx.canvas.height;

    // Clear
    ctx.fillStyle = '#0a0a0a';
    ctx.fillRect(0, 0, w, h);

    // Update effects
    this.effects.update(dt);

    switch (snap.phase) {
      case 'countdown':
        this.scoreUI.drawCountdown(ctx, snap.countdownValue, w / 2, h / 2);
        break;

      case 'showing_pattern':
      case 'awaiting_input':
        this.scoreUI.drawLevel(ctx, snap.level, 20, 20);
        this.scoreUI.drawScore(ctx, snap.score, w - 20, 20);
        this.scoreUI.drawCombo(ctx, snap.combo, w / 2, 80);
        if (snap.marker) this.scoreUI.drawMarker(ctx, snap.marker, w / 2, 120);
        this.arrows.draw(ctx, snap.arrowStates, w / 2, h / 2 - 60);
        this.timingBar.draw(ctx, 0, w / 2, h / 2 + 40, false);
        if (snap.phase === 'awaiting_input') {
          ctx.font = '16px monospace';
          ctx.fillStyle = '#666';
          ctx.textAlign = 'center';
          ctx.fillText('Enter the arrows, then press SPACE on the beat', w / 2, h / 2 + 100);
        }
        break;

      case 'timing_bar':
        this.scoreUI.drawLevel(ctx, snap.level, 20, 20);
        this.scoreUI.drawScore(ctx, snap.score, w - 20, 20);
        this.scoreUI.drawCombo(ctx, snap.combo, w / 2, 80);
        this.arrows.draw(ctx, snap.arrowStates, w / 2, h / 2 - 60);
        this.timingBar.draw(ctx, snap.timingBarProgress, w / 2, h / 2 + 40, true);
        ctx.font = '16px monospace';
        ctx.fillStyle = '#4af';
        ctx.textAlign = 'center';
        ctx.fillText('Press SPACE!', w / 2, h / 2 + 100);
        break;

      case 'judgment':
        this.scoreUI.drawLevel(ctx, snap.level, 20, 20);
        this.scoreUI.drawScore(ctx, snap.score, w - 20, 20);
        this.scoreUI.drawCombo(ctx, snap.combo, w / 2, 80);
        if (snap.judgment) {
          this.scoreUI.drawGrade(ctx, snap.judgment.grade, w / 2, h / 2 - 20);
          if (snap.judgment.pointsEarned > 0) {
            ctx.font = '20px monospace';
            ctx.fillStyle = '#fff';
            ctx.textAlign = 'center';
            ctx.fillText(`+${snap.judgment.pointsEarned}`, w / 2, h / 2 + 40);
          }
          // Spawn particles on phase enter
          if (this.lastPhase !== 'judgment') {
            this.effects.spawnGradeParticles(
              w / 2, h / 2,
              GRADE_PARTICLE_COLORS[snap.judgment.grade],
            );
          }
        }
        break;

      case 'skipped':
        ctx.font = '24px monospace';
        ctx.fillStyle = '#666';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Skipped...', w / 2, h / 2);
        break;

      case 'game_over':
        this.scoreUI.drawGameOver(ctx, snap.score, snap.maxCombo, w / 2, h / 2);
        break;
    }

    // Draw particles on top
    this.effects.draw(ctx);

    this.lastPhase = snap.phase;
  }
}
