import { BattleUnit, HexCoord, UnitInstance } from '../types';
import { CHAMPIONS } from '../data/champions';
import { ITEMS } from '../data/items';
import {
  BOARD_COLS,
  BOARD_ROWS,
  HexLayout,
  computeHexLayout,
  hexToPixel,
} from './hexGrid';
import { GameState } from './gameState';

interface StarBgDot {
  x: number;
  y: number;
  r: number;
  alpha: number;
  speed: number;
}

export class BoardRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  public layout: HexLayout;

  public hoveredHex: HexCoord | null = null;
  public draggingUnitUid: string | null = null;
  public dragPos: { x: number; y: number } | null = null;

  private stars: StarBgDot[] = [];
  private animTime = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('無法取得 Canvas 2D Context');
    this.ctx = ctx;
    this.layout = computeHexLayout(canvas.width || 900, canvas.height || 560);
    this.initStars();
  }

  private initStars(): void {
    this.stars = [];
    for (let i = 0; i < 65; i++) {
      this.stars.push({
        x: Math.random(),
        y: Math.random(),
        r: 0.8 + Math.random() * 1.8,
        alpha: 0.2 + Math.random() * 0.65,
        speed: 0.4 + Math.random() * 1.4,
      });
    }
  }

  public resize(): HexLayout {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    const w = Math.max(480, Math.floor(rect?.width ?? 900));
    const h = Math.max(360, Math.floor(rect?.height ?? 520));
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    this.canvas.width = w * dpr;
    this.canvas.height = h * dpr;
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    this.layout = computeHexLayout(w, h);
    return this.layout;
  }

  public getLogicalSize(): { w: number; h: number } {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    return { w: this.canvas.width / dpr, h: this.canvas.height / dpr };
  }

  public render(state: GameState, dt: number): void {
    this.animTime += dt;
    const { w, h } = this.getLogicalSize();
    const ctx = this.ctx;

    ctx.save();

    // 戰鬥震屏效果
    if (state.phase === 'battle' && state.battle.screenShake > 0.2) {
      const s = state.battle.screenShake;
      ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
    }

    this.drawBackground(ctx, w, h, state);
    this.drawHexBoard(ctx, state);

    if (state.phase === 'battle' || state.phase === 'round_end') {
      this.drawBattleScene(ctx, state);
    } else {
      this.drawPrepScene(ctx, state);
    }

    // 拖曳中的單位預覽
    if (this.draggingUnitUid && this.dragPos) {
      const u = state.units.find(x => x.uid === this.draggingUnitUid);
      if (u) {
        this.drawUnitToken(ctx, u.defId, u.star, 'player', u.items, this.dragPos.x, this.dragPos.y, 1, 1, 0, 0, false, false, false, 1.12);
      }
    }

    ctx.restore();
  }

  private drawBackground(ctx: CanvasRenderingContext2D, w: number, h: number, state: GameState): void {
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.45, 40, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    if (state.phase === 'battle') {
      grad.addColorStop(0, '#1c1836');
      grad.addColorStop(0.6, '#0f1224');
      grad.addColorStop(1, '#070914');
    } else {
      grad.addColorStop(0, '#16203c');
      grad.addColorStop(0.6, '#0d1326');
      grad.addColorStop(1, '#060913');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // 閃爍星塵
    for (const s of this.stars) {
      const tw = 0.45 + 0.55 * Math.sin(this.animTime * s.speed + s.x * 20);
      ctx.fillStyle = `rgba(186, 230, 253, ${(s.alpha * tw).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(s.x * w, s.y * h, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 棋盤底層星象大法陣
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(this.animTime * 0.04);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.08)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, Math.min(w, h) * 0.44, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, Math.min(w, h) * 0.38, 0, Math.PI * 2);
    ctx.setLineDash([8, 12]);
    ctx.stroke();
    ctx.restore();
  }

  private drawHexBoard(ctx: CanvasRenderingContext2D, state: GameState): void {
    const r = this.layout.hexRadius * 0.94;
    const isPrep = state.phase === 'prep';

    for (let row = 0; row < BOARD_ROWS; row++) {
      for (let col = 0; col < BOARD_COLS; col++) {
        const { x, y } = hexToPixel(col, row, this.layout);
        const isPlayerSide = row >= 3;
        const isHovered = this.hoveredHex?.col === col && this.hoveredHex?.row === row;

        this.traceHexPath(ctx, x, y, r);

        if (isHovered && isPrep && isPlayerSide) {
          ctx.fillStyle = this.draggingUnitUid ? 'rgba(56, 189, 248, 0.34)' : 'rgba(251, 191, 36, 0.22)';
        } else if (isPlayerSide) {
          ctx.fillStyle = isPrep ? 'rgba(30, 58, 138, 0.24)' : 'rgba(30, 41, 59, 0.24)';
        } else {
          ctx.fillStyle = 'rgba(88, 28, 135, 0.16)';
        }
        ctx.fill();

        ctx.lineWidth = isHovered && isPrep && isPlayerSide ? 2.2 : 1.15;
        ctx.strokeStyle =
          isHovered && isPrep && isPlayerSide
            ? '#fbbf24'
            : isPlayerSide
              ? 'rgba(125, 211, 252, 0.30)'
              : 'rgba(192, 132, 252, 0.22)';
        ctx.stroke();
      }
    }

    // 敵我分界星線
    const midY = (hexToPixel(0, 2, this.layout).y + hexToPixel(0, 3, this.layout).y) / 2;
    ctx.save();
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.24)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(this.layout.originX - this.layout.hexRadius, midY);
    ctx.lineTo(
      this.layout.originX + BOARD_COLS * Math.sqrt(3) * this.layout.hexRadius,
      midY
    );
    ctx.stroke();
    ctx.restore();
  }

  private drawPrepScene(ctx: CanvasRenderingContext2D, state: GameState): void {
    // 1. 預覽本關敵方陣容（半透明警示，讓玩家能針對刺客或主坦調整站位！）
    const stage = state.getCurrentStage();
    ctx.save();
    ctx.globalAlpha = 0.78;
    for (const e of stage.enemies) {
      const p = hexToPixel(e.col, e.row, this.layout);
      this.drawUnitToken(ctx, e.defId, e.star, 'enemy', e.items ?? [], p.x, p.y, 1, 0.3, 0, 0, false, false, !!e.isBoss, 0.96);
    }
    ctx.restore();

    // 2. 己方場上英雄
    for (const u of state.getBoardUnits()) {
      if (u.uid === this.draggingUnitUid) continue;
      const p = hexToPixel(u.col ?? 3, u.row ?? 4, this.layout);
      this.drawUnitToken(ctx, u.defId, u.star, 'player', u.items, p.x, p.y, 1, 0.3, 0, 0, false, false, false, 1.0);
    }

    // 備戰期中央半透明人口提示
    const count = state.getBoardUnits().length;
    const max = state.getMaxBoardSize();
    const { w } = this.getLogicalSize();
    ctx.save();
    ctx.font = 'bold 13px "Noto Sans TC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = count < max ? '#fbbf24' : '#38bdf8';
    ctx.fillText(`己方部署：${count} / ${max}（拖曳英雄換位，雙擊備戰席快速上場）`, w / 2, 22);
    ctx.restore();
  }

  private drawBattleScene(ctx: CanvasRenderingContext2D, state: GameState): void {
    const b = state.battle;

    // 依 y 排序確保遠近遮擋自然
    const sortedUnits = [...b.units].filter(u => u.alive).sort((a, b2) => a.y - b2.y);

    for (const u of sortedUnits) {
      const scale = u.castAnimTimer > 0 ? 1.14 : u.attackAnimTimer > 0 ? 1.08 : 1.0;
      const offsetY = u.attackAnimTimer > 0 ? -4 : 0;
      this.drawUnitToken(
        ctx,
        u.defId,
        u.star,
        u.team,
        u.items,
        u.x,
        u.y + offsetY,
        Math.max(0, u.hp / u.maxHp),
        Math.max(0, u.mana / u.maxMana),
        u.shield / u.maxHp,
        u.hitFlashTimer,
        u.stunTimer > 0,
        u.burnTimer > 0,
        !!u.isBoss,
        scale
      );
    }

    // 繪製投射物
    for (const p of b.projectiles) {
      ctx.save();
      ctx.strokeStyle = p.color;
      ctx.lineWidth = p.radius * 0.9;
      ctx.globalAlpha = 0.45;
      ctx.beginPath();
      ctx.moveTo(p.x - (p.targetX - p.fromX) * 0.06, p.y - (p.targetY - p.fromY) * 0.06);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();

      ctx.globalAlpha = 1;
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 繪製技能視覺特效
    for (const eff of b.effects) {
      const progress = 1 - eff.life / eff.maxLife;
      const alpha = Math.max(0, eff.life / eff.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;

      if (eff.type === 'ring' || eff.type === 'time_wave') {
        ctx.strokeStyle = eff.color;
        ctx.lineWidth = eff.type === 'time_wave' ? 6 : 3.5;
        ctx.beginPath();
        ctx.arc(eff.x, eff.y, eff.radius * (0.3 + 0.7 * progress), 0, Math.PI * 2);
        ctx.stroke();
      } else if (eff.type === 'beam' && eff.tx !== undefined && eff.ty !== undefined) {
        ctx.strokeStyle = eff.color;
        ctx.lineWidth = eff.radius * alpha;
        ctx.lineCap = 'round';
        ctx.shadowColor = eff.color;
        ctx.shadowBlur = 16;
        ctx.beginPath();
        ctx.moveTo(eff.x, eff.y);
        ctx.lineTo(eff.tx, eff.ty);
        ctx.stroke();
      } else if (eff.type === 'slash') {
        ctx.strokeStyle = eff.color;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(eff.x, eff.y, eff.radius, -0.8 + progress, 0.8 + progress);
        ctx.stroke();
      } else if (eff.type === 'meteor') {
        const fallY = eff.y - (1 - progress) * 180;
        ctx.fillStyle = eff.color;
        ctx.shadowColor = eff.color;
        ctx.shadowBlur = 22;
        ctx.beginPath();
        ctx.arc(eff.x, fallY, 14 + progress * 10, 0, Math.PI * 2);
        ctx.fill();
        if (progress > 0.65) {
          ctx.strokeStyle = '#fef08a';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(eff.x, eff.y, eff.radius * progress, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (eff.type === 'void_rift') {
        ctx.fillStyle = 'rgba(88, 28, 135, 0.55)';
        ctx.strokeStyle = eff.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(eff.x, eff.y, eff.radius * (0.4 + 0.6 * progress), eff.radius * 0.45, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        // heal / shield / star_burst
        ctx.strokeStyle = eff.color;
        ctx.fillStyle = eff.color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(eff.x, eff.y, eff.radius * (0.4 + 0.6 * progress), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 繪製粒子
    for (const pt of b.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 繪製飄浮傷害數字
    for (const ft of b.floatingTexts) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, (ft.life / ft.maxLife) * 1.4);
      ctx.font = `bold ${ft.size}px "Noto Sans TC", sans-serif`;
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
      ctx.lineWidth = 3;
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }

    // 加時狂暴提示
    if (b.elapsed > 30 && !b.finished) {
      const { w } = this.getLogicalSize();
      ctx.save();
      ctx.font = 'bold 14px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f43f5e';
      ctx.fillText('🔥 決戰加時狂暴：全體攻速大幅提升！', w / 2, 24);
      ctx.restore();
    }
  }

  private drawUnitToken(
    ctx: CanvasRenderingContext2D,
    defId: string,
    star: 1 | 2 | 3,
    team: 'player' | 'enemy',
    items: string[],
    x: number,
    y: number,
    hpRatio: number,
    manaRatio: number,
    shieldRatio: number,
    hitFlash: number,
    isStunned: boolean,
    isBurning: boolean,
    isBoss: boolean,
    scale: number
  ): void {
    const def = CHAMPIONS[defId] ?? CHAMPIONS.sol_recruit;
    const baseR = this.layout.hexRadius * (isBoss ? 0.82 : 0.64) * scale;

    ctx.save();
    ctx.translate(x, y);

    // 3 星璀璨旋轉星環光翼！
    if (star === 3 || isBoss) {
      ctx.save();
      ctx.rotate(this.animTime * 1.6);
      ctx.strokeStyle = isBoss ? '#f43f5e' : '#fde047';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, baseR + 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 陣營底座陰影與外環
    ctx.beginPath();
    ctx.arc(0, 0, baseR, 0, Math.PI * 2);
    const grad = ctx.createRadialGradient(-baseR * 0.25, -baseR * 0.25, 2, 0, 0, baseR);
    grad.addColorStop(0, hitFlash > 0 ? '#ffffff' : def.visual.accentColor);
    grad.addColorStop(0.55, def.visual.primaryColor);
    grad.addColorStop(1, '#0f172a');
    ctx.fillStyle = grad;
    ctx.fill();

    // 敵我區分邊框 + 星級光圈
    ctx.lineWidth = star === 3 ? 3.5 : star === 2 ? 2.6 : 2;
    ctx.strokeStyle =
      team === 'enemy'
        ? (isBoss ? '#f43f5e' : '#fb7185')
        : star === 3
          ? '#fde047'
          : star === 2
            ? '#38bdf8'
            : '#e2e8f0';
    ctx.stroke();

    // 中央陣營徽記與名稱簡寫
    ctx.font = `${Math.round(baseR * 0.92)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(def.visual.emblem, 0, -2);

    // 英雄名字短標
    const shortName = def.name.split('·')[1] ?? def.name.slice(0, 3);
    ctx.font = `bold ${Math.max(9, Math.round(baseR * 0.42))}px "Noto Sans TC", sans-serif`;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = 'rgba(0,0,0,0.85)';
    ctx.lineWidth = 2.5;
    ctx.strokeText(shortName, 0, baseR * 0.65);
    ctx.fillText(shortName, 0, baseR * 0.65);

    // 灼燒與眩暈視覺提示
    if (isBurning) {
      ctx.font = '12px sans-serif';
      ctx.fillText('🔥', baseR * 0.75, -baseR * 0.3);
    }
    if (isStunned) {
      ctx.font = '13px sans-serif';
      ctx.fillText('💫', 0, -baseR - 22);
    }

    // 星級徽章（血條上方）
    const starText = '★'.repeat(star);
    ctx.font = 'bold 11px sans-serif';
    ctx.fillStyle = star === 3 ? '#fde047' : star === 2 ? '#38bdf8' : '#cbd5e1';
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 2.5;
    ctx.strokeText(starText, 0, -baseR - 13);
    ctx.fillText(starText, 0, -baseR - 13);

    // 血條與魔力條
    const barW = Math.max(38, baseR * 2.1);
    const barH = 6;
    const barX = -barW / 2;
    const barY = -baseR - 8;

    ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
    ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 5);

    // HP 條
    ctx.fillStyle = team === 'player' ? '#22c55e' : '#ef4444';
    ctx.fillRect(barX, barY, barW * Math.min(1, hpRatio), barH);

    // 護盾條（疊加在血條右側白色）
    if (shieldRatio > 0.01) {
      ctx.fillStyle = '#f8fafc';
      const sw = barW * Math.min(1, shieldRatio);
      ctx.fillRect(barX + barW - sw, barY, sw, barH);
    }

    // 魔力條
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(barX, barY + barH + 1, barW * Math.min(1, manaRatio), 2.5);

    // 穿戴裝備小圖示（棋子底部）
    if (items.length > 0) {
      const startX = -((items.length - 1) * 12) / 2;
      ctx.font = '11px sans-serif';
      items.forEach((id, idx) => {
        const it = ITEMS[id];
        if (!it) return;
        const ix = startX + idx * 12;
        const iy = baseR + 9;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
        ctx.beginPath();
        ctx.arc(ix, iy, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = it.color;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillText(it.icon, ix, iy + 0.5);
      });
    }

    ctx.restore();
  }

  private traceHexPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const angle = (Math.PI / 180) * (60 * i - 30);
      const px = cx + r * Math.cos(angle);
      const py = cy + r * Math.sin(angle);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }
}
