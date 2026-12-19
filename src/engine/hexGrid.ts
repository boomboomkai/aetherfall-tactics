import { HexCoord } from '../types';

export const BOARD_COLS = 7;
export const BOARD_ROWS = 6; // 0..2 敵方半場, 3..5 己方半場

export interface HexLayout {
  hexRadius: number;
  originX: number;
  originY: number;
}

/** 依據畫布尺寸計算六角棋盤最佳置中佈局（完整支援手機直向/橫向與桌面解析度） */
export function computeHexLayout(canvasWidth: number, canvasHeight: number): HexLayout {
  const isCompact = canvasWidth < 520 || canvasHeight < 360;
  const padW = isCompact ? 0.94 : 0.88;
  const padH = isCompact ? 0.86 : 0.82;
  const maxRByW = (canvasWidth * padW) / ((BOARD_COLS + 0.5) * Math.sqrt(3));
  const maxRByH = (canvasHeight * padH) / (BOARD_ROWS * 1.5 + 0.5);
  const hexRadius = Math.max(15, Math.min(56, Math.floor(Math.min(maxRByW, maxRByH))));

  const totalW = (BOARD_COLS + 0.5) * Math.sqrt(3) * hexRadius;
  const totalH = (BOARD_ROWS * 1.5 + 0.5) * hexRadius;

  const originX = (canvasWidth - totalW) / 2 + (Math.sqrt(3) * hexRadius) / 2;
  const originY = (canvasHeight - totalH) / 2 + hexRadius + (isCompact ? 4 : 0);

  return { hexRadius, originX, originY };
}

/** 六角格座標 (odd-r pointy-top) 轉中心像素座標 */
export function hexToPixel(col: number, row: number, layout: HexLayout): { x: number; y: number } {
  const w = Math.sqrt(3) * layout.hexRadius;
  const h = 1.5 * layout.hexRadius;
  const x = layout.originX + col * w + (row % 2 === 1 ? w / 2 : 0);
  const y = layout.originY + row * h;
  return { x, y };
}

/** 像素座標轉最近的合法六角格座標（超出範圍回傳 null） */
export function pixelToHex(px: number, py: number, layout: HexLayout): HexCoord | null {
  let best: HexCoord | null = null;
  let bestDist = layout.hexRadius * 1.05;

  for (let row = 0; row < BOARD_ROWS; row++) {
    for (let col = 0; col < BOARD_COLS; col++) {
      const c = hexToPixel(col, row, layout);
      const d = Math.hypot(px - c.x, py - c.y);
      if (d < bestDist) {
        bestDist = d;
        best = { col, row };
      }
    }
  }
  return best;
}

/** odd-r 座標轉立方座標以計算精確六角距離 */
function offsetToCube(col: number, row: number): { q: number; r: number; s: number } {
  const q = col - ((row - (row & 1)) >> 1);
  const r = row;
  const s = -q - r;
  return { q, r, s };
}

/** 兩格之間的精確六角步數距離 */
export function hexDistance(a: HexCoord, b: HexCoord): number {
  const ca = offsetToCube(a.col, a.row);
  const cb = offsetToCube(b.col, b.row);
  return Math.max(Math.abs(ca.q - cb.q), Math.abs(ca.r - cb.r), Math.abs(ca.s - cb.s));
}

/** 取得相鄰的合法六角格 */
export function getHexNeighbors(col: number, row: number): HexCoord[] {
  const isOdd = row % 2 === 1;
  const dirs = isOdd
    ? [
        [+1, 0], [-1, 0],
        [0, -1], [+1, -1],
        [0, +1], [+1, +1],
      ]
    : [
        [+1, 0], [-1, 0],
        [-1, -1], [0, -1],
        [-1, +1], [0, +1],
      ];

  const out: HexCoord[] = [];
  for (const [dc, dr] of dirs) {
    const nc = col + dc;
    const nr = row + dr;
    if (nc >= 0 && nc < BOARD_COLS && nr >= 0 && nr < BOARD_ROWS) {
      out.push({ col: nc, row: nr });
    }
  }
  return out;
}

/** BFS 尋找從 start 走向目標附近空位的下一步 */
export function findNextStep(
  start: HexCoord,
  goal: HexCoord,
  occupied: Set<string>
): HexCoord | null {
  const key = (c: number, r: number) => `${c},${r}`;
  const queue: { pos: HexCoord; firstStep: HexCoord | null }[] = [{ pos: start, firstStep: null }];
  const visited = new Set<string>([key(start.col, start.row)]);

  let bestFallback: HexCoord | null = null;
  let bestFallbackDist = hexDistance(start, goal);

  while (queue.length > 0) {
    const curr = queue.shift()!;
    const neighbors = getHexNeighbors(curr.pos.col, curr.pos.row);
    // 優先探索離目標更近的格位
    neighbors.sort((a, b) => hexDistance(a, goal) - hexDistance(b, goal));

    for (const n of neighbors) {
      const k = key(n.col, n.row);
      if (n.col === goal.col && n.row === goal.row) {
        return curr.firstStep;
      }
      if (visited.has(k) || occupied.has(k)) continue;
      visited.add(k);

      const first = curr.firstStep ?? n;
      const d = hexDistance(n, goal);
      if (d < bestFallbackDist) {
        bestFallbackDist = d;
        bestFallback = first;
      }
      queue.push({ pos: n, firstStep: first });
    }
  }

  return bestFallback;
}
