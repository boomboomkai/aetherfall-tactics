import './style.css';
import { computeHexLayout } from './engine/hexGrid';
import { GameState } from './engine/gameState';
import { UIManager } from './ui/uiManager';

const app = document.getElementById('app');
if (!app) throw new Error('找不到 #app 容器');

const initialLayout = computeHexLayout(900, 520);
const state = new GameState(initialLayout);
const ui = new UIManager(app, state);
const renderer = ui.getRenderer();

let lastTime = performance.now();
let hudTickAccum = 0;

function gameLoop(now: number): void {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  state.update(dt);
  renderer.render(state, dt);

  hudTickAccum += dt;
  if (hudTickAccum >= 0.15) {
    hudTickAccum = 0;
    ui.tickBattleHud();
  }

  requestAnimationFrame(gameLoop);
}

requestAnimationFrame(gameLoop);
