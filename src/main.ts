import { GameEngine } from './game/GameEngine';
import { Renderer } from './rendering/Renderer';
import { AudioManager } from './audio/AudioManager';
import { InputManager } from './game/InputManager';
import { TEST_BEATMAP } from './data/testBeatmap';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
canvas.width = 1280;
canvas.height = 720;

const audio = new AudioManager();
const renderer = new Renderer();
let engine = new GameEngine(TEST_BEATMAP);
let started = false;
let lastTimestamp = 0;

// Start on first user interaction (required for AudioContext)
async function startGame(): Promise<void> {
  await audio.resume();
  engine = new GameEngine(TEST_BEATMAP);
  engine.start(audio.currentTimeMs);
  started = true;
}

// Input handling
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

  // Arrow input
  const dir = InputManager.keyToDirection(e.code);
  if (dir) {
    e.preventDefault();
    if (snap.phase === 'awaiting_input') {
      const prevIndex = snap.arrowStates.filter(a => a.state === 'correct').length;
      engine.onKeyDown(dir, timeMs);
      const postSnap = engine.getSnapshot(timeMs);
      const newIndex = postSnap.arrowStates.filter(a => a.state === 'correct').length;
      if (newIndex > prevIndex) {
        audio.playArrowBlip();
      }
    }
    return;
  }

  // Spacebar
  if (InputManager.isSpacebar(e.key)) {
    e.preventDefault();
    engine.onSpacebar(timeMs);
    // Play grade sound
    const postSnap = engine.getSnapshot(timeMs);
    if (postSnap.judgment) {
      audio.playGradeSound(postSnap.judgment.grade);
    }
  }
});

// Game loop
function gameLoop(timestamp: number): void {
  const dt = lastTimestamp ? (timestamp - lastTimestamp) / 1000 : 0;
  lastTimestamp = timestamp;

  if (!started) {
    // Draw "press any key to start" screen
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
    renderer.draw(ctx, snap, dt);
  }

  requestAnimationFrame(gameLoop);
}

requestAnimationFrame(gameLoop);
