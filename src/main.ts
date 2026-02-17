import { GameEngine } from './game/GameEngine';
import { Renderer } from './rendering/Renderer';
import { AudioManager } from './audio/AudioManager';
import { InputManager } from './game/InputManager';
import { TEST_BEATMAP } from './data/testBeatmap';
import type { GamePhase } from './game/GameState';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
canvas.width = 1280;
canvas.height = 720;

const audio = new AudioManager();
const renderer = new Renderer();
let engine = new GameEngine(TEST_BEATMAP);
let started = false;
let lastTimestamp = 0;
let prevCombo = 0;
let prevPhase: GamePhase = 'countdown';
let prevLevel = 0;

async function startGame(): Promise<void> {
  await audio.resume();
  if (!audio.hasSfx('arrow-blip')) {
    await audio.loadAllSfx();
  }

  // Load music if beatmap specifies an audio source
  const beatmap = TEST_BEATMAP;
  if (beatmap.audioSrc) {
    try {
      await audio.loadMusic(beatmap.audioSrc);
    } catch (err) {
      console.warn('Music load failed, continuing without music:', err);
    }
  }

  engine = new GameEngine(beatmap);
  engine.start(audio.currentTimeMs);

  // Start music playback synced to AudioContext.currentTime
  if (audio.isMusicLoaded) {
    audio.playMusic();
  }

  started = true;
  prevCombo = 0;
  prevPhase = 'countdown';
  prevLevel = 0;
}

document.addEventListener('keydown', (e) => {
  if (e.repeat) return;

  if (!started) {
    startGame();
    return;
  }

  const timeMs = audio.currentTimeMs;
  const snap = engine.getSnapshot(timeMs);

  // Restart on game over
  if (snap.isComplete && e.key === ' ') {
    startGame();
    return;
  }

  // Arrow input — accepted during playing phase
  const dir = InputManager.keyToDirection(e.code);
  if (dir) {
    e.preventDefault();
    if (snap.phase === 'playing') {
      const prevCorrect = snap.arrowStates.filter(a => a.state === 'correct').length;
      engine.onKeyDown(dir, timeMs);
      const postSnap = engine.getSnapshot(timeMs);
      const newCorrect = postSnap.arrowStates.filter(a => a.state === 'correct').length;
      if (newCorrect > prevCorrect) {
        audio.playArrowBlip();
      } else if (newCorrect === 0 && prevCorrect > 0) {
        audio.playArrowWrong();
      }
    }
    return;
  }

  // Spacebar — accepted during playing phase
  if (InputManager.isSpacebar(e.key)) {
    e.preventDefault();
    if (snap.phase === 'playing') {
      engine.onSpacebar(timeMs);
      const postSnap = engine.getSnapshot(timeMs);
      if (postSnap.judgment) {
        audio.playGradeSound(postSnap.judgment.grade);
      }
    }
  }
});

function gameLoop(timestamp: number): void {
  const dt = lastTimestamp ? (timestamp - lastTimestamp) / 1000 : 0;
  lastTimestamp = timestamp;

  if (!started) {
    ctx.fillStyle = '#0a0a0a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.font = 'bold 48px monospace';
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Beat Buffer', canvas.width / 2, canvas.height / 2 - 40);
    ctx.font = '20px monospace';
    ctx.fillStyle = '#666';
    ctx.fillText('Press any key to start', canvas.width / 2, canvas.height / 2 + 20);
  } else {
    const timeMs = audio.currentTimeMs;
    const snap = engine.getSnapshot(timeMs);

    // SFX triggers based on state changes
    if (snap.combo === 0 && prevCombo > 0 && snap.phase !== 'countdown') {
      audio.playComboBreak();
    }
    if (snap.phase === 'showing_pattern' && prevPhase !== 'showing_pattern') {
      audio.playRoundStart();
    }
    if (snap.phase === 'game_over' && prevPhase !== 'game_over') {
      audio.playGameOver();
      audio.stopMusic();
    }
    if (snap.level > prevLevel && prevLevel > 0) {
      audio.playLevelUp();
    }
    prevCombo = snap.combo;
    prevPhase = snap.phase;
    prevLevel = snap.level;

    renderer.draw(ctx, snap, dt);
  }

  requestAnimationFrame(gameLoop);
}

requestAnimationFrame(gameLoop);
