import type { GameSnapshot } from '../game/GameState';
import { ArrowRenderer } from './ArrowRenderer';
import { TimingBarRenderer } from './TimingBarRenderer';
import { ScoreRenderer } from './ScoreRenderer';
import { EffectsRenderer } from './EffectsRenderer';
import { BackgroundRenderer } from './BackgroundRenderer';
import { TimingBar, PERFECT_ZONE_POSITION } from '../game/TimingBar';
import { GRADE_COLORS, COLORS, FONTS } from './theme';

/** How long the grade overlay displays during playing (ms). */
const JUDGMENT_OVERLAY_MS = 800;

export class Renderer {
  private arrows = new ArrowRenderer();
  private timingBar = new TimingBarRenderer();
  private scoreUI = new ScoreRenderer();
  private effects = new EffectsRenderer();
  private bg = new BackgroundRenderer();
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

    // Beat pulse for background (sharp on each beat)
    const beatFrac = ((snap.currentBeat % 1) + 1) % 1;
    const beatPulse = Math.max(0, 1 - beatFrac * 4);

    // Update animations
    this.bg.update(dt);
    this.effects.update(dt);

    // Background
    this.bg.draw(ctx, w, h, beatPulse);

    // Layout
    const arrowY = h / 2 - 50;
    const barY = h / 2 + 50;
    const hintY = h / 2 + 110;

    switch (snap.phase) {
      case 'countdown':
        this.scoreUI.drawCountdown(ctx, snap.countdownValue, w / 2, h / 2);
        break;

      case 'showing_pattern':
        this.drawHUD(ctx, snap, w);
        this.arrows.draw(ctx, snap.arrowStates, w / 2, arrowY);
        this.timingBar.draw(ctx, 0, w / 2, barY, false, perfectZonePosition);
        break;

      case 'playing':
        this.drawHUD(ctx, snap, w);
        this.arrows.draw(ctx, snap.arrowStates, w / 2, arrowY);
        this.timingBar.draw(ctx, snap.timingBarProgress, w / 2, barY, true, perfectZonePosition);
        // Hint
        ctx.font = `400 14px ${FONTS.ui}`;
        ctx.fillStyle = COLORS.textDim;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Enter arrows then press SPACE on the beat', w / 2, hintY);
        // Grade overlay
        if (snap.judgment && snap.judgmentAgeMs < JUDGMENT_OVERLAY_MS) {
          const alpha = 1 - snap.judgmentAgeMs / JUDGMENT_OVERLAY_MS;
          ctx.save();
          ctx.globalAlpha = alpha;
          this.scoreUI.drawGrade(ctx, snap.judgment.grade, w / 2, arrowY, snap.judgment.perfectCombo);
          if (snap.judgment.pointsEarned > 0) {
            ctx.font = `600 22px ${FONTS.ui}`;
            ctx.fillStyle = '#fff';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(`+${snap.judgment.pointsEarned}`, w / 2, barY - 4);
          }
          ctx.restore();
        }
        break;

      case 'judgment':
        this.drawHUD(ctx, snap, w);
        this.arrows.draw(ctx, snap.arrowStates, w / 2, arrowY);
        this.timingBar.draw(ctx, snap.timingBarProgress, w / 2, barY, true, perfectZonePosition);
        if (snap.judgment) {
          this.scoreUI.drawGrade(ctx, snap.judgment.grade, w / 2, arrowY, snap.judgment.perfectCombo);
          if (snap.judgment.pointsEarned > 0) {
            ctx.font = `600 22px ${FONTS.ui}`;
            ctx.fillStyle = '#fff';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(`+${snap.judgment.pointsEarned}`, w / 2, barY - 4);
          }
        }
        break;

      case 'transition':
        this.drawHUD(ctx, snap, w);
        this.timingBar.draw(ctx, snap.timingBarProgress, w / 2, barY, true, perfectZonePosition);
        if (snap.judgment && snap.judgmentAgeMs < JUDGMENT_OVERLAY_MS) {
          const alpha = 1 - snap.judgmentAgeMs / JUDGMENT_OVERLAY_MS;
          ctx.save();
          ctx.globalAlpha = alpha;
          this.scoreUI.drawGrade(ctx, snap.judgment.grade, w / 2, arrowY, snap.judgment.perfectCombo);
          ctx.restore();
        }
        break;

      case 'skipped':
        ctx.font = `600 24px ${FONTS.ui}`;
        ctx.fillStyle = COLORS.textDim;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('SKIPPED', w / 2, h / 2);
        break;

      case 'next_round':
        break;

      case 'game_over':
        // Dark overlay
        ctx.fillStyle = 'rgba(6, 6, 18, 0.85)';
        ctx.fillRect(0, 0, w, h);
        this.scoreUI.drawGameOver(ctx, snap.score, snap.maxCombo, w / 2, h / 2);
        break;
    }

    // Section marker
    if (snap.marker && snap.phase !== 'countdown' && snap.phase !== 'game_over') {
      this.scoreUI.drawMarker(ctx, snap.marker, w / 2, 120, w - 120);
    }

    // Spawn particles + screen flash on new judgment
    if (snap.judgment && snap.judgmentId !== this.lastJudgmentId) {
      const color = GRADE_COLORS[snap.judgment.grade];
      const streak = snap.judgment.perfectCombo;
      const particleCount = snap.judgment.grade === 'perfect'
        ? (streak >= 5 ? 64 : 22 + Math.max(0, Math.min(3, streak - 1)) * 4)
        : 18;
      this.effects.spawnGradeParticles(w / 2, arrowY, color, particleCount);
      if (snap.judgment.grade === 'perfect') {
        const flashColor = streak >= 5 ? '#ffffff' : color;
        const flashIntensity = streak >= 5
          ? Math.min(0.28 + (streak - 5) * 0.02, 0.4)
          : 0.1 + Math.max(0, Math.min(3, streak - 1)) * 0.02;
        this.effects.triggerScreenFlash(flashColor, flashIntensity);
      }
      this.lastJudgmentId = snap.judgmentId;
    }

    // Effects on top
    this.effects.draw(ctx);
  }

  private drawHUD(ctx: CanvasRenderingContext2D, snap: GameSnapshot, w: number): void {
    this.scoreUI.drawLevel(ctx, snap.level, 30, 24);
    this.scoreUI.drawScore(ctx, snap.score, w - 30, 24);
    this.scoreUI.drawCombo(ctx, snap.combo, w / 2, 72);
  }
}
