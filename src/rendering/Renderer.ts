import type { GameSnapshot } from '../game/GameState';
import { ArrowRenderer } from './ArrowRenderer';
import { TimingBarRenderer } from './TimingBarRenderer';
import { ScoreRenderer } from './ScoreRenderer';
import { EffectsRenderer } from './EffectsRenderer';
import type { Grade } from '../types/beatmap';
import { TimingBar, PERFECT_ZONE_POSITION } from '../game/TimingBar';

const GRADE_PARTICLE_COLORS: Record<Grade, string> = {
  perfect: '#00ffff',
  great: '#00ff00',
  cool: '#ffff00',
  bad: '#ff6600',
  miss: '#ff0000',
};

/** How long the grade overlay displays during playing (ms). */
const JUDGMENT_OVERLAY_MS = 800;

export class Renderer {
  private arrows = new ArrowRenderer();
  private timingBar = new TimingBarRenderer();
  private scoreUI = new ScoreRenderer();
  private effects = new EffectsRenderer();
  private lastJudgmentId: number = 0;

  private _getPerfectZonePosition(snap: GameSnapshot): number {
    const round = snap.activeRound;
    if (!round) return PERFECT_ZONE_POSITION;
    const beatsToInput = round.config.beatsToInput ?? 4;
    const beatDurationMs = 60000 / round.config.bpm;
    const rawZonePosition = round.config.perfectZonePosition ?? PERFECT_ZONE_POSITION;
    const perfectZonePosition = Math.max(0.01, Math.min(1, rawZonePosition));
    const offsetMs = round.config.perfectCenterOffsetMs ?? 0;
    const barDurationMs = beatsToInput * beatDurationMs;
    return TimingBar.getPerfectPosition(barDurationMs, offsetMs, perfectZonePosition);
  }

  draw(ctx: CanvasRenderingContext2D, snap: GameSnapshot, dt: number): void {
    const w = ctx.canvas.width;
    const h = ctx.canvas.height;
    const perfectZonePosition = this._getPerfectZonePosition(snap);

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
        this.scoreUI.drawLevel(ctx, snap.level, 20, 20);
        this.scoreUI.drawScore(ctx, snap.score, w - 20, 20);
        this.scoreUI.drawCombo(ctx, snap.combo, w / 2, 80);
        if (snap.marker) this.scoreUI.drawMarker(ctx, snap.marker, w / 2, 120);
        this.arrows.draw(ctx, snap.arrowStates, w / 2, h / 2 - 60);
        this.timingBar.draw(ctx, 0, w / 2, h / 2 + 40, false, perfectZonePosition);
        break;

      case 'playing':
        this.scoreUI.drawLevel(ctx, snap.level, 20, 20);
        this.scoreUI.drawScore(ctx, snap.score, w - 20, 20);
        this.scoreUI.drawCombo(ctx, snap.combo, w / 2, 80);
        if (snap.marker) this.scoreUI.drawMarker(ctx, snap.marker, w / 2, 120);
        this.arrows.draw(ctx, snap.arrowStates, w / 2, h / 2 - 60);
        this.timingBar.draw(ctx, snap.timingBarProgress, w / 2, h / 2 + 40, true, perfectZonePosition);
        // Hint text
        ctx.font = '16px monospace';
        ctx.fillStyle = '#666';
        ctx.textAlign = 'center';
        ctx.fillText('Enter arrows + press SPACE on the beat!', w / 2, h / 2 + 100);
        // Grade overlay (fades out over JUDGMENT_OVERLAY_MS)
        if (snap.judgment && snap.judgmentAgeMs < JUDGMENT_OVERLAY_MS) {
          const alpha = 1 - snap.judgmentAgeMs / JUDGMENT_OVERLAY_MS;
          ctx.save();
          ctx.globalAlpha = alpha;
          this.scoreUI.drawGrade(ctx, snap.judgment.grade, w / 2, h / 2 - 20);
          if (snap.judgment.pointsEarned > 0) {
            ctx.font = '20px monospace';
            ctx.fillStyle = '#fff';
            ctx.textAlign = 'center';
            ctx.fillText(`+${snap.judgment.pointsEarned}`, w / 2, h / 2 + 40);
          }
          ctx.restore();
        }
        break;

      case 'judgment':
        this.scoreUI.drawLevel(ctx, snap.level, 20, 20);
        this.scoreUI.drawScore(ctx, snap.score, w - 20, 20);
        this.scoreUI.drawCombo(ctx, snap.combo, w / 2, 80);
        // Show arrows (frozen) and timing bar with ball overshooting past the end
        this.arrows.draw(ctx, snap.arrowStates, w / 2, h / 2 - 60);
        this.timingBar.draw(ctx, snap.timingBarProgress, w / 2, h / 2 + 40, true, perfectZonePosition);
        if (snap.judgment) {
          this.scoreUI.drawGrade(ctx, snap.judgment.grade, w / 2, h / 2 - 20);
          if (snap.judgment.pointsEarned > 0) {
            ctx.font = '20px monospace';
            ctx.fillStyle = '#fff';
            ctx.textAlign = 'center';
            ctx.fillText(`+${snap.judgment.pointsEarned}`, w / 2, h / 2 + 40);
          }
        }
        break;

      case 'transition':
        // Empty bar sweep between rounds — ball moves, no arrows
        this.scoreUI.drawLevel(ctx, snap.level, 20, 20);
        this.scoreUI.drawScore(ctx, snap.score, w - 20, 20);
        this.scoreUI.drawCombo(ctx, snap.combo, w / 2, 80);
        this.timingBar.draw(ctx, snap.timingBarProgress, w / 2, h / 2 + 40, true, perfectZonePosition);
        // Fading grade overlay during transition
        if (snap.judgment && snap.judgmentAgeMs < JUDGMENT_OVERLAY_MS) {
          const alpha = 1 - snap.judgmentAgeMs / JUDGMENT_OVERLAY_MS;
          ctx.save();
          ctx.globalAlpha = alpha;
          this.scoreUI.drawGrade(ctx, snap.judgment.grade, w / 2, h / 2 - 20);
          ctx.restore();
        }
        break;

      case 'skipped':
        ctx.font = '24px monospace';
        ctx.fillStyle = '#666';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Skipped...', w / 2, h / 2);
        break;

      case 'next_round':
        break;

      case 'game_over':
        this.scoreUI.drawGameOver(ctx, snap.score, snap.maxCombo, w / 2, h / 2);
        break;
    }

    // Spawn particles on new judgment
    if (snap.judgment && snap.judgmentId !== this.lastJudgmentId) {
      this.effects.spawnGradeParticles(
        w / 2, h / 2,
        GRADE_PARTICLE_COLORS[snap.judgment.grade],
      );
      this.lastJudgmentId = snap.judgmentId;
    }

    // Draw particles on top
    this.effects.draw(ctx);
  }
}
