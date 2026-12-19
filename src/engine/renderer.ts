import { BattleUnit, HexCoord, UnitInstance } from '../types';
import { CHAMPIONS } from '../data/champions';
import { ITEMS } from '../data/items';
import { getChampionPixelSprite } from '../ui/pixelSprites';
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
    const w = Math.max(240, Math.floor(rect?.width ?? 360));
    const h = Math.max(180, Math.floor(rect?.height ?? 300));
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
        this.drawPixelCharacter(ctx, u.defId, u.star, 'player', u.items, this.dragPos.x, this.dragPos.y, 1, 1, 0, 0, false, false, false, 1.15, 1, 0, 0, false);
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
    ctx.globalAlpha = 0.80;
    for (const e of stage.enemies) {
      const p = hexToPixel(e.col, e.row, this.layout);
      this.drawPixelCharacter(ctx, e.defId, e.star, 'enemy', e.items ?? [], p.x, p.y, 1, 0.3, 0, 0, false, false, !!e.isBoss, 0.96, -1, 0, 0, false);
    }
    ctx.restore();

    // 2. 己方場上英雄
    for (const u of state.getBoardUnits()) {
      if (u.uid === this.draggingUnitUid) continue;
      const p = hexToPixel(u.col ?? 3, u.row ?? 4, this.layout);
      this.drawPixelCharacter(ctx, u.defId, u.star, 'player', u.items, p.x, p.y, 1, 0.3, 0, 0, false, false, false, 1.0, 1, 0, 0, false);
    }

    // 備戰期中央半透明人口提示
    const count = state.getBoardUnits().length;
    const max = state.getMaxBoardSize();
    const { w } = this.getLogicalSize();
    ctx.save();
    const compact = w < 520;
    ctx.font = `bold ${compact ? 11 : 13}px "Noto Sans TC", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = count < max ? '#fbbf24' : '#38bdf8';
    ctx.fillText(
      compact
        ? `上場 ${count}/${max}（點備戰英雄再點空位可上場）`
        : `己方部署：${count} / ${max}（拖曳英雄換位，雙擊備戰席快速上場）`,
      w / 2,
      compact ? 15 : 22
    );
    ctx.restore();
  }

  private drawBattleScene(ctx: CanvasRenderingContext2D, state: GameState): void {
    const b = state.battle;

    // 依 y 排序確保遠近遮擋自然
    const sortedUnits = [...b.units].filter(u => u.alive).sort((a, b2) => a.y - b2.y);

    for (const u of sortedUnits) {
      const scale = u.castAnimTimer > 0 ? 1.15 : u.attackAnimTimer > 0 ? 1.07 : 1.0;
      const isMoving = Math.hypot(u.targetX - u.x, u.targetY - u.y) > 4;
      this.drawPixelCharacter(
        ctx,
        u.defId,
        u.star,
        u.team,
        u.items,
        u.x,
        u.y,
        Math.max(0, u.hp / u.maxHp),
        Math.max(0, u.mana / u.maxMana),
        u.shield / u.maxHp,
        u.hitFlashTimer,
        u.stunTimer > 0,
        u.burnTimer > 0,
        !!u.isBoss,
        scale,
        u.facing,
        u.attackAnimTimer,
        u.castAnimTimer,
        isMoving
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

  private drawPixelCharacter(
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
    scale: number,
    facing: number,
    attackAnim: number,
    castAnim: number,
    isMoving: boolean
  ): void {
    const def = CHAMPIONS[defId] ?? CHAMPIONS.sol_recruit;
    // 點陣角色尺寸依星級與 Boss 稍微放大，辨識度極高
    const starScale = star === 3 ? 1.20 : star === 2 ? 1.08 : 1.0;
    const spriteSize = Math.round(this.layout.hexRadius * (isBoss ? 1.95 : 1.48) * starScale * scale);
    const half = spriteSize / 2;

    // 獨立相位雙幀呼吸動畫
    const phaseOffset = (x * 0.03 + y * 0.02) % 2;
    const frame: 0 | 1 = Math.floor((this.animTime * 2.6 + phaseOffset)) % 2 === 0 ? 0 : 1;
    const sprite = getChampionPixelSprite(defId, frame);

    // 動作位移：移動彈跳、攻擊前衝、施法微浮
    const walkHop = isMoving ? -Math.abs(Math.sin(this.animTime * 14)) * 6 : 0;
    const attackLungeX = attackAnim > 0 ? facing * Math.sin((attackAnim / 0.22) * Math.PI) * 9 : 0;
    const castFloatY = castAnim > 0 ? -Math.sin((castAnim / 0.45) * Math.PI) * 7 : 0;

    ctx.save();
    ctx.translate(x, y);

    // 1. 地面柔光投影 + 細緻敵我陣營腳環（低調不搶戲，保留 RPG 戰場感）
    const footY = half * 0.42;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
    ctx.beginPath();
    ctx.ellipse(0, footY, half * 0.56, half * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle =
      team === 'enemy'
        ? isBoss
          ? 'rgba(244, 63, 94, 0.85)'
          : 'rgba(251, 113, 133, 0.58)'
        : star === 3
          ? 'rgba(253, 224, 71, 0.92)'
          : star === 2
            ? 'rgba(56, 189, 248, 0.72)'
            : 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = star === 3 || isBoss ? 2.4 : 1.5;
    ctx.beginPath();
    ctx.ellipse(0, footY, half * 0.62, half * 0.25, 0, 0, Math.PI * 2);
    ctx.stroke();

    // 3 星或 Boss 專屬腳底旋轉星陣
    if (star === 3 || isBoss) {
      ctx.save();
      ctx.translate(0, footY);
      ctx.scale(1, 0.42);
      ctx.rotate(this.animTime * 1.8);
      ctx.strokeStyle = isBoss ? '#c084fc' : '#fde047';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, half * 0.78, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 2. 施法能量光暈
    if (castAnim > 0) {
      ctx.save();
      const aura = ctx.createRadialGradient(0, -4, 4, 0, -4, half * 0.95);
      aura.addColorStop(0, `${def.visual.accentColor}99`);
      aura.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, -4, half * 0.95, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 3. 繪製銳利點陣角色本體（依面向自動翻轉）
    ctx.save();
    ctx.translate(attackLungeX, walkHop + castFloatY - half * 0.14);
    if (facing < 0) {
      ctx.scale(-1, 1);
    }
    ctx.imageSmoothingEnabled = false;
    if (hitFlash > 0) {
      ctx.filter = 'brightness(2.2)';
    }
    ctx.drawImage(sprite, -half, -half, spriteSize, spriteSize);
    ctx.filter = 'none';
    ctx.restore();

    // 4. 異常狀態圖標（灼燒 / 眩暈）
    if (isBurning) {
      ctx.font = '12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🔥', half * 0.55, -half * 0.35);
    }
    if (isStunned) {
      ctx.font = '13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('💫', 0, -half - 20);
    }

    // 5. 頭頂星級與血條 / 魔力條
    const compact = this.layout.hexRadius < 28;
    const barW = Math.max(26, this.layout.hexRadius * 1.15);
    const barH = compact ? 4.5 : 5.5;
    const barX = -barW / 2;
    const barY = -half - (compact ? 5 : 7);

    const starText = '★'.repeat(star);
    ctx.font = `bold ${compact ? 8 : 10}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = star === 3 ? '#fde047' : star === 2 ? '#38bdf8' : '#cbd5e1';
    ctx.strokeStyle = 'rgba(0,0,0,0.9)';
    ctx.lineWidth = 2.2;
    ctx.strokeText(starText, 0, barY - 3);
    ctx.fillText(starText, 0, barY - 3);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.82)';
    ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 4);

    ctx.fillStyle = team === 'player' ? '#22c55e' : '#ef4444';
    ctx.fillRect(barX, barY, barW * Math.min(1, hpRatio), barH);

    if (shieldRatio > 0.01) {
      ctx.fillStyle = '#f8fafc';
      const sw = barW * Math.min(1, shieldRatio);
      ctx.fillRect(barX + barW - sw, barY, sw, barH);
    }

    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(barX, barY + barH + 1, barW * Math.min(1, manaRatio), compact ? 1.8 : 2.2);

    // 6. 腳底英雄短名與裝備小圖示
    const shortName = def.name.split('·')[1] ?? def.name.slice(0, 3);
    ctx.font = `bold ${compact ? 8 : 10}px "Noto Sans TC", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = 'rgba(0,0,0,0.88)';
    ctx.lineWidth = 2.4;
    ctx.strokeText(shortName, 0, footY + (compact ? 8 : 11));
    ctx.fillStyle = team === 'player' ? '#f8fafc' : '#fecdd3';
    ctx.fillText(shortName, 0, footY + (compact ? 8 : 11));

    if (items.length > 0) {
      const gap = compact ? 9 : 12;
      const startX = -((items.length - 1) * gap) / 2;
      ctx.font = `${compact ? 8 : 10}px sans-serif`;
      items.forEach((id, idx) => {
        const it = ITEMS[id];
        if (!it) return;
        const ix = startX + idx * gap;
        const iy = footY + (compact ? 17 : 23);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
        ctx.beginPath();
        ctx.arc(ix, iy, compact ? 5 : 6.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = it.color;
        ctx.lineWidth = 1.1;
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
