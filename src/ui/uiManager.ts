import { CHAMPIONS, POOL_CHAMPIONS } from '../data/champions';
import { COMPLETED_ITEMS, ITEMS, findRecipe } from '../data/items';
import { TRAITS, TRAIT_LIST } from '../data/traits';
import { soundEngine } from '../audio/soundEngine';
import { GameState, SHOP_ODDS, XP_TABLE } from '../engine/gameState';
import { pixelToHex } from '../engine/hexGrid';
import { BoardRenderer } from '../engine/renderer';
import { TraitId, UnitInstance } from '../types';
import { buildChampionPixelImg } from './pixelSprites';

type CodexTab = 'champions' | 'traits' | 'items' | 'lore';

export class UIManager {
  private root: HTMLElement;
  private state: GameState;
  private renderer!: BoardRenderer;
  private canvas!: HTMLCanvasElement;

  private selectedItemIndex: number | null = null;
  private selectedBenchUid: string | null = null;
  private mobileDrawer: 'none' | 'left' | 'right' = 'none';
  private inspectedUnitUid: string | null = null;
  private inspectedTraitId: TraitId | null = null;
  private showCodex = false;
  private codexTab: CodexTab = 'champions';

  // 拖曳互動狀態
  private pointerDownPos: { x: number; y: number } | null = null;
  private dragMoved = false;

  // DOM 節點快取
  private titleEl!: HTMLElement;
  private topHudEl!: HTMLElement;
  private leftPanelEl!: HTMLElement;
  private rightPanelEl!: HTMLElement;
  private mobileBarEl!: HTMLElement;
  private drawerBackdropEl!: HTMLElement;
  private benchRowEl!: HTMLElement;
  private shopRowEl!: HTMLElement;
  private overlayEl!: HTMLElement;
  private toastStackEl!: HTMLElement;
  private roundBannerEl!: HTMLElement;

  constructor(root: HTMLElement, state: GameState) {
    this.root = root;
    this.state = state;
    this.mountSkeleton();
    this.bindCanvasEvents();
    this.bindKeyboardShortcuts();

    this.state.onStateChange = () => this.renderUI();
    this.renderUI();
  }

  public getRenderer(): BoardRenderer {
    return this.renderer;
  }

  private mountSkeleton(): void {
    this.root.innerHTML = `
      <div id="title-screen" class="title-screen"></div>
      <div class="game-layout">
        <header id="top-hud" class="top-hud"></header>
        <div id="mobile-bar" class="mobile-bar"></div>
        <main class="center-area">
          <div id="drawer-backdrop" class="drawer-backdrop"></div>
          <aside id="left-panel" class="side-panel left"></aside>
          <section class="board-wrap">
            <canvas id="board-canvas"></canvas>
            <div id="toast-stack" class="toast-stack"></div>
            <div id="round-banner" class="round-banner" style="display:none"></div>
          </section>
          <aside id="right-panel" class="side-panel right"></aside>
        </main>
        <footer class="bottom-dock">
          <div id="bench-row" class="bench-row"></div>
          <div id="shop-row" class="shop-row"></div>
        </footer>
      </div>
      <div id="modal-overlay"></div>
    `;

    this.titleEl = this.root.querySelector('#title-screen')!;
    this.topHudEl = this.root.querySelector('#top-hud')!;
    this.mobileBarEl = this.root.querySelector('#mobile-bar')!;
    this.drawerBackdropEl = this.root.querySelector('#drawer-backdrop')!;
    this.leftPanelEl = this.root.querySelector('#left-panel')!;
    this.rightPanelEl = this.root.querySelector('#right-panel')!;
    this.benchRowEl = this.root.querySelector('#bench-row')!;
    this.shopRowEl = this.root.querySelector('#shop-row')!;
    this.overlayEl = this.root.querySelector('#modal-overlay')!;
    this.toastStackEl = this.root.querySelector('#toast-stack')!;
    this.roundBannerEl = this.root.querySelector('#round-banner')!;
    this.canvas = this.root.querySelector('#board-canvas') as HTMLCanvasElement;

    this.drawerBackdropEl.addEventListener('click', () => {
      this.mobileDrawer = 'none';
      this.syncMobileDrawers();
    });

    this.renderer = new BoardRenderer(this.canvas);
    const handleResize = () => {
      const l = this.renderer.resize();
      this.state.battle.setLayout(l);
    };
    handleResize();

    window.addEventListener('resize', handleResize);
    if (typeof ResizeObserver !== 'undefined' && this.canvas.parentElement) {
      const ro = new ResizeObserver(() => handleResize());
      ro.observe(this.canvas.parentElement);
    }
  }

  private bindCanvasEvents(): void {
    const getPos = (e: MouseEvent) => {
      const rect = this.canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };

    this.canvas.addEventListener('mousemove', e => {
      const pos = getPos(e);
      this.renderer.hoveredHex = pixelToHex(pos.x, pos.y, this.renderer.layout);
      if (this.renderer.draggingUnitUid) {
        this.renderer.dragPos = pos;
        if (this.pointerDownPos && Math.hypot(pos.x - this.pointerDownPos.x, pos.y - this.pointerDownPos.y) > 8) {
          this.dragMoved = true;
        }
      }
    });

    this.canvas.addEventListener('mouseleave', () => {
      this.renderer.hoveredHex = null;
    });

    this.canvas.addEventListener('mousedown', e => {
      soundEngine.unlock();
      if (e.button !== 0) return;
      const pos = getPos(e);
      const hex = pixelToHex(pos.x, pos.y, this.renderer.layout);
      if (!hex) return;

      const boardUnit = this.state
        .getBoardUnits()
        .find(u => u.col === hex.col && u.row === hex.row);

      // 若已點選備戰席英雄，點己方棋盤格可直接放上去！
      if (this.selectedBenchUid && this.state.phase === 'prep' && hex.row >= 3) {
        const uid = this.selectedBenchUid;
        this.selectedBenchUid = null;
        this.state.moveUnitToBoard(uid, hex.col, hex.row);
        return;
      }

      if (boardUnit) {
        // 如果正拿著裝備 -> 直接幫這名英雄穿戴！
        if (this.selectedItemIndex !== null) {
          this.state.equipItem(this.selectedItemIndex, boardUnit.uid);
          this.selectedItemIndex = null;
          this.renderUI();
          return;
        }

        if (this.state.phase === 'prep') {
          this.renderer.draggingUnitUid = boardUnit.uid;
          this.renderer.dragPos = pos;
          this.pointerDownPos = pos;
          this.dragMoved = false;
        } else {
          this.inspectedUnitUid = boardUnit.uid;
          this.renderOverlay();
        }
      }
    });

    window.addEventListener('mouseup', e => {
      if (!this.renderer.draggingUnitUid) return;
      const uid = this.renderer.draggingUnitUid;
      this.renderer.draggingUnitUid = null;
      this.renderer.dragPos = null;

      if (!this.dragMoved) {
        // 視為單擊：開啟英雄詳情
        this.inspectedUnitUid = uid;
        this.renderOverlay();
        return;
      }

      const rect = this.canvas.getBoundingClientRect();
      const pos = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      const hex = pixelToHex(pos.x, pos.y, this.renderer.layout);
      if (hex && hex.row >= 3) {
        this.state.moveUnitToBoard(uid, hex.col, hex.row);
      } else if (pos.y > rect.height - 20) {
        // 往下拖出棋盤 -> 移回備戰席
        this.state.moveUnitToBench(uid);
      }
    });

    // 右鍵點擊棋盤上的己方英雄 -> 快速移回備戰席
    this.canvas.addEventListener('contextmenu', e => {
      e.preventDefault();
      if (this.state.phase !== 'prep') return;
      const pos = getPos(e);
      const hex = pixelToHex(pos.x, pos.y, this.renderer.layout);
      if (!hex) return;
      const unit = this.state.getBoardUnits().find(u => u.col === hex.col && u.row === hex.row);
      if (unit) {
        this.state.moveUnitToBench(unit.uid);
      }
    });

    // iPhone / 行動裝置觸控拖曳與點擊支援
    const getTouchPos = (t: Touch) => {
      const rect = this.canvas.getBoundingClientRect();
      return { x: t.clientX - rect.left, y: t.clientY - rect.top };
    };

    this.canvas.addEventListener(
      'touchstart',
      e => {
        soundEngine.unlock();
        if (e.touches.length !== 1) return;
        const pos = getTouchPos(e.touches[0]);
        const hex = pixelToHex(pos.x, pos.y, this.renderer.layout);
        if (!hex) return;

        const boardUnit = this.state
          .getBoardUnits()
          .find(u => u.col === hex.col && u.row === hex.row);

        // 手機一指點選備戰席英雄後，再點己方棋盤格直接放棋！
        if (this.selectedBenchUid && this.state.phase === 'prep' && hex.row >= 3) {
          e.preventDefault();
          const uid = this.selectedBenchUid;
          this.selectedBenchUid = null;
          this.state.moveUnitToBoard(uid, hex.col, hex.row);
          return;
        }

        if (boardUnit) {
          e.preventDefault();
          if (this.selectedItemIndex !== null) {
            this.state.equipItem(this.selectedItemIndex, boardUnit.uid);
            this.selectedItemIndex = null;
            this.renderUI();
            return;
          }
          if (this.state.phase === 'prep') {
            this.renderer.draggingUnitUid = boardUnit.uid;
            this.renderer.dragPos = pos;
            this.pointerDownPos = pos;
            this.dragMoved = false;
          } else {
            this.inspectedUnitUid = boardUnit.uid;
            this.renderOverlay();
          }
        }
      },
      { passive: false }
    );

    this.canvas.addEventListener(
      'touchmove',
      e => {
        if (!this.renderer.draggingUnitUid || e.touches.length !== 1) return;
        e.preventDefault();
        const pos = getTouchPos(e.touches[0]);
        this.renderer.hoveredHex = pixelToHex(pos.x, pos.y, this.renderer.layout);
        this.renderer.dragPos = pos;
        if (this.pointerDownPos && Math.hypot(pos.x - this.pointerDownPos.x, pos.y - this.pointerDownPos.y) > 8) {
          this.dragMoved = true;
        }
      },
      { passive: false }
    );

    this.canvas.addEventListener('touchend', e => {
      if (!this.renderer.draggingUnitUid) return;
      const uid = this.renderer.draggingUnitUid;
      this.renderer.draggingUnitUid = null;
      this.renderer.dragPos = null;
      this.renderer.hoveredHex = null;

      if (!this.dragMoved) {
        this.inspectedUnitUid = uid;
        this.renderOverlay();
        return;
      }

      const touch = e.changedTouches[0];
      if (!touch) return;
      const rect = this.canvas.getBoundingClientRect();
      const pos = { x: touch.clientX - rect.left, y: touch.clientY - rect.top };
      const hex = pixelToHex(pos.x, pos.y, this.renderer.layout);
      if (hex && hex.row >= 3) {
        this.state.moveUnitToBoard(uid, hex.col, hex.row);
      } else if (pos.y > rect.height - 20) {
        this.state.moveUnitToBench(uid);
      }
    });
  }

  private bindKeyboardShortcuts(): void {
    window.addEventListener('keydown', e => {
      if (this.state.phase === 'title') return;
      if (e.key === 'Escape') {
        this.selectedItemIndex = null;
        this.inspectedUnitUid = null;
        this.inspectedTraitId = null;
        this.showCodex = false;
        this.state.activeStoryModal = null;
        this.renderUI();
        return;
      }
      if (this.showCodex || this.state.activeStoryModal || this.state.phase === 'augment_pick') return;

      const k = e.key.toLowerCase();
      if (k === 'd') {
        this.state.rollShop(false);
      } else if (k === 'f') {
        this.state.buyXp();
      } else if (e.code === 'Space' && this.state.phase === 'prep') {
        e.preventDefault();
        this.state.startCombat();
      } else if (k === '1' || k === '2' || k === '3') {
        this.state.battleSpeed = Number(k) as 1 | 2 | 3;
        this.renderTopHud();
      }
    });
  }

  /** 每幀呼叫以更新戰鬥中的即時 DPS 統計 */
  public tickBattleHud(): void {
    if (this.state.phase === 'battle') {
      this.renderRightPanel();
    }
  }

  public renderUI(): void {
    this.renderTitleScreen();
    this.renderTopHud();
    this.renderMobileBar();
    this.renderLeftPanel();
    this.renderRightPanel();
    this.renderBench();
    this.renderShop();
    this.renderToasts();
    this.renderRoundBanner();
    this.renderOverlay();
    this.syncMobileDrawers();
  }

  private syncMobileDrawers(): void {
    this.leftPanelEl.classList.toggle('drawer-open', this.mobileDrawer === 'left');
    this.rightPanelEl.classList.toggle('drawer-open', this.mobileDrawer === 'right');
    this.drawerBackdropEl.classList.toggle('show', this.mobileDrawer !== 'none');
  }

  private renderMobileBar(): void {
    const activeTraits = this.state.getActiveTraits().filter(t => t.activeTierIndex >= 0);
    const traitPills =
      activeTraits.length > 0
        ? activeTraits
            .slice(0, 4)
            .map(t => `<span class="m-trait-chip" style="border-color:${t.def.color}">${t.def.icon}${t.count}</span>`)
            .join('')
        : `<span class="m-trait-chip">✨ 羈絆</span>`;

    const selItem = this.selectedItemIndex !== null ? ITEMS[this.state.itemBench[this.selectedItemIndex]] : null;
    const selBench = this.selectedBenchUid ? this.state.units.find(u => u.uid === this.selectedBenchUid) : null;

    let actionHint = '';
    if (selItem) {
      actionHint = `<span class="m-action-pill" id="m-cancel-sel">拿著 ${selItem.icon}${selItem.name}（點英雄穿戴 / 點此取消）</span>`;
    } else if (selBench) {
      const def = CHAMPIONS[selBench.defId];
      actionHint = `<span class="m-action-pill" id="m-cancel-sel">已選 ${def.name.split('·')[1] ?? def.name}（點棋盤空位上場 / 點此取消）</span>`;
    }

    this.mobileBarEl.innerHTML = `
      <button id="m-btn-left" class="m-bar-btn ${this.mobileDrawer === 'left' ? 'active' : ''}">
        ${traitPills}
      </button>
      ${actionHint}
      <button id="m-btn-right" class="m-bar-btn ${this.mobileDrawer === 'right' ? 'active' : ''}">
        ${this.state.phase === 'battle' ? '📊 戰報' : `🔨 裝備 (${this.state.itemBench.length})`}
      </button>
    `;

    this.mobileBarEl.querySelector('#m-btn-left')?.addEventListener('click', () => {
      this.mobileDrawer = this.mobileDrawer === 'left' ? 'none' : 'left';
      soundEngine.playSfx('uiClick');
      this.syncMobileDrawers();
      this.renderMobileBar();
    });
    this.mobileBarEl.querySelector('#m-btn-right')?.addEventListener('click', () => {
      this.mobileDrawer = this.mobileDrawer === 'right' ? 'none' : 'right';
      soundEngine.playSfx('uiClick');
      this.syncMobileDrawers();
      this.renderMobileBar();
    });
    this.mobileBarEl.querySelector('#m-cancel-sel')?.addEventListener('click', () => {
      this.selectedItemIndex = null;
      this.selectedBenchUid = null;
      this.renderUI();
    });
  }

  private renderTitleScreen(): void {
    if (this.state.phase !== 'title') {
      this.titleEl.style.display = 'none';
      return;
    }
    this.titleEl.style.display = 'flex';
    this.titleEl.innerHTML = `
      <div class="title-badge">AETHERFALL : SHATTERED COVENANTS</div>
      <h1 class="title-main">星殞弈界：紀元聖約</h1>
      <p class="title-lore">
        遠古星穹崩解之後，七大浮空域的英雄投影降臨於「星盤聖殿」。<br/>
        運籌經濟與利息、湊齊 12 大陣營與職業羈絆、鍛造 21 種神話成裝、締結星辰聖約，<br/>
        在 20 回合史詩戰役中擊潰「紀元終焉·虛空星主」，重塑嶄新紀元！
      </p>
      <div class="title-features">
        <span class="feature-pill">⚔️ 24 位原創英雄與專屬技能</span>
        <span class="feature-pill">✨ 12 種陣營與職業羈絆</span>
        <span class="feature-pill">🔨 6 散件 / 21 神裝自動合成</span>
        <span class="feature-pill">🌟 18 種星辰聖約三選一</span>
        <span class="feature-pill">🎵 動態 Web Audio 史詩配樂與音效</span>
      </div>
      <div class="title-actions">
        <button id="btn-start-game" class="btn btn-primary btn-lg">⚔️ 開始新戰役</button>
        <button id="btn-open-codex-title" class="btn btn-lg">📖 星界圖鑑與世界觀</button>
      </div>
    `;

    this.titleEl.querySelector('#btn-start-game')?.addEventListener('click', () => {
      this.state.startNewGame();
    });
    this.titleEl.querySelector('#btn-open-codex-title')?.addEventListener('click', () => {
      soundEngine.unlock();
      this.showCodex = true;
      this.renderOverlay();
    });
  }

  private renderTopHud(): void {
    const stage = this.state.getCurrentStage();
    const interest = Math.min(this.state.getMaxInterest(), Math.floor(this.state.gold / 10));
    const streakHtml =
      this.state.winStreak >= 2
        ? `<span class="streak-pill" style="color:#fbbf24;border-color:#fbbf24">🔥 ${this.state.winStreak} 連勝</span>`
        : this.state.loseStreak >= 2
          ? `<span class="streak-pill" style="color:#38bdf8;border-color:#38bdf8">💧 ${this.state.loseStreak} 連敗</span>`
          : '';

    this.topHudEl.innerHTML = `
      <div class="hud-group">
        <div class="stage-pill">
          <span>${stage.stageCode}</span>
          <span>${stage.name}</span>
          <span style="color:#94a3b8;font-weight:500">(${stage.type === 'pve' ? '野怪打寶' : stage.type === 'boss' ? '終極BOSS' : '陣營對決'})</span>
        </div>
        ${streakHtml}
      </div>

      <div class="hud-group">
        <div class="hp-bar-wrap" title="弈士生命值">
          <span>❤️ ${this.state.playerHp}</span>
          <div class="hp-track"><div class="hp-fill" style="width:${(this.state.playerHp / this.state.maxPlayerHp) * 100}%"></div></div>
        </div>
        <div class="gold-pill" title="每擁有 10 金幣下回合額外獲得 +1 利息（上限 ${this.state.getMaxInterest()}）">
          💰 ${this.state.gold} <span style="font-size:11px;color:#cbd5e1;font-weight:500">(利息 +${interest})</span>
        </div>
      </div>

      <div class="hud-group">
        <button id="btn-speed" class="btn" title="切換戰鬥速度 (快捷鍵 1/2/3)">⏩ ${this.state.battleSpeed}x</button>
        <button id="btn-codex" class="btn">📖 圖鑑</button>
        <button id="btn-mute" class="btn">${soundEngine.muted ? '🔇 靜音' : '🔊 音效開'}</button>
      </div>
    `;

    this.topHudEl.querySelector('#btn-speed')?.addEventListener('click', () => {
      this.state.battleSpeed = this.state.battleSpeed === 1 ? 2 : this.state.battleSpeed === 2 ? 3 : 1;
      soundEngine.playSfx('uiClick');
      this.renderTopHud();
    });
    this.topHudEl.querySelector('#btn-codex')?.addEventListener('click', () => {
      soundEngine.playSfx('uiClick');
      this.showCodex = true;
      this.renderOverlay();
    });
    this.topHudEl.querySelector('#btn-mute')?.addEventListener('click', () => {
      soundEngine.unlock();
      soundEngine.setMuted(!soundEngine.muted);
      this.renderTopHud();
    });
  }

  private renderLeftPanel(): void {
    const activeTraits = this.state.getActiveTraits();
    const traitsHtml =
      activeTraits.length === 0
        ? `<div style="font-size:12px;color:#64748b;padding:8px 2px">部署英雄上場以啟動陣營與職業羈絆！</div>`
        : activeTraits
            .map(info => {
              const tiersStr = info.def.tiers
                .map((t, idx) => `<span class="${idx === info.activeTierIndex ? 'lit' : ''}">${t.count}</span>`)
                .join(' / ');
              return `
                <div class="trait-item ${info.activeTierIndex >= 0 ? 'active' : ''}" data-trait="${info.def.id}">
                  <div class="trait-icon" style="border:1px solid ${info.def.color}">${info.def.icon}</div>
                  <div class="trait-meta">
                    <div class="trait-name">
                      <span style="color:${info.activeTierIndex >= 0 ? info.def.color : '#cbd5e1'}">${info.def.name}</span>
                      <span>${info.count}</span>
                    </div>
                    <div class="trait-tiers">${tiersStr}</div>
                  </div>
                </div>
              `;
            })
            .join('');

    const augmentsHtml =
      this.state.augments.length > 0
        ? `
          <div class="panel-title" style="margin-top:8px">星辰聖約 (${this.state.augments.length}/3)</div>
          ${this.state.augments
            .map(
              a => `
              <div class="augment-chip" title="${a.description}">
                <span style="font-size:16px">${a.icon}</span>
                <div>
                  <div style="font-weight:700;color:#fde68a">${a.name}</div>
                  <div style="font-size:10px;color:#cbd5e1">${a.description}</div>
                </div>
              </div>
            `
            )
            .join('')}
        `
        : '';

    this.leftPanelEl.innerHTML = `
      <div class="panel-title">
        <span>羈絆共鳴</span>
        <span style="font-size:10px;color:#94a3b8">點擊看詳情</span>
      </div>
      ${traitsHtml}
      ${augmentsHtml}
    `;

    this.leftPanelEl.querySelectorAll<HTMLElement>('.trait-item').forEach(el => {
      el.addEventListener('click', () => {
        this.inspectedTraitId = el.dataset.trait as TraitId;
        soundEngine.playSfx('uiClick');
        this.renderOverlay();
      });
    });
  }

  private renderRightPanel(): void {
    const stage = this.state.getCurrentStage();
    let topSection = '';

    if (this.state.phase === 'battle' || this.state.phase === 'round_end') {
      const playerBattleUnits = this.state.battle.units
        .filter(u => u.team === 'player')
        .sort((a, b) => b.damageDealt - a.damageDealt);
      const maxDmg = Math.max(1, ...playerBattleUnits.map(u => u.damageDealt));

      topSection = `
        <div class="panel-title"><span>⚔️ 即時傷害統計</span><span>${this.state.battle.elapsed.toFixed(1)}s</span></div>
        ${playerBattleUnits
          .map(u => {
            const pct = Math.round((u.damageDealt / maxDmg) * 100);
            const shortName = u.name.split('·')[1] ?? u.name;
            return `
              <div class="dps-row">
                <div style="display:flex;justify-content:space-between">
                  <span>${'★'.repeat(u.star)} ${shortName}</span>
                  <span style="color:#fbbf24;font-weight:700">${u.damageDealt}</span>
                </div>
                <div class="dps-bar-bg">
                  <div class="dps-bar-fill" style="width:${pct}%;background:${u.alive ? 'linear-gradient(90deg,#38bdf8,#fbbf24)' : '#64748b'}"></div>
                </div>
              </div>
            `;
          })
          .join('')}
      `;
    } else {
      topSection = `
        <div class="panel-title"><span>🎯 本關對手情報</span></div>
        <div style="background:rgba(15,23,42,0.75);border:1px solid rgba(244,63,94,0.3);border-radius:8px;padding:8px;font-size:12px;">
          <div style="font-weight:800;color:#fda4af;margin-bottom:3px">${stage.enemyName}</div>
          <div style="font-size:11px;color:#cbd5e1;font-style:italic;margin-bottom:6px">${stage.enemyQuote}</div>
          <div style="font-size:11px;color:#94a3b8">
            過關獎勵：💰 +${stage.rewardGold}${stage.rewardItems > 0 ? ` ｜ 🎁 裝備散件 x${stage.rewardItems}` : ''}
          </div>
        </div>
        ${
          this.state.lastRoundIncome
            ? `<div style="font-size:10px;color:#fde68a;background:rgba(251,191,36,0.1);padding:5px 7px;border-radius:6px">上回合收入：${this.state.lastRoundIncome}</div>`
            : ''
        }
      `;
    }

    // 裝備庫
    const selectedItem = this.selectedItemIndex !== null ? ITEMS[this.state.itemBench[this.selectedItemIndex]] : null;
    const itemGridHtml =
      this.state.itemBench.length === 0
        ? `<div style="font-size:11px;color:#64748b;grid-column:1/-1;padding:6px 0">目前無閒置裝備（擊敗野怪關卡掉落散件）</div>`
        : this.state.itemBench
            .map((id, idx) => {
              const it = ITEMS[id];
              if (!it) return '';
              const isSel = this.selectedItemIndex === idx;
              return `
                <div class="item-slot ${isSel ? 'selected' : ''}" data-item-idx="${idx}" title="${it.name}">
                  <span>${it.icon}</span>
                </div>
              `;
            })
            .join('');

    const selectedInfoHtml = selectedItem
      ? `
        <div class="item-hint" style="border:1px solid ${selectedItem.color}">
          <div style="font-weight:800;color:${selectedItem.color}">${selectedItem.icon} ${selectedItem.name} ${selectedItem.isComponent ? '(散件)' : '(神裝)'}</div>
          <div style="margin-top:2px">${this.formatItemStats(selectedItem.id)}</div>
          ${selectedItem.passiveDesc ? `<div style="color:#fde68a;margin-top:3px">${selectedItem.passiveName}：${selectedItem.passiveDesc}</div>` : ''}
          <div style="color:#38bdf8;margin-top:4px">👉 點擊場上或備戰席英雄即可穿戴（兩件散件自動合成！）</div>
        </div>
      `
      : `<div class="item-hint">💡 點選下方裝備再點英雄穿戴。英雄穿戴 2 件散件會自動鍛造為強力神裝！</div>`;

    this.rightPanelEl.innerHTML = `
      ${topSection}
      <div class="panel-title" style="margin-top:6px"><span>🔨 星鍛裝備庫 (${this.state.itemBench.length})</span></div>
      <div class="item-grid">${itemGridHtml}</div>
      ${selectedInfoHtml}
      <div style="margin-top:auto;font-size:10px;color:#64748b;border-top:1px solid rgba(148,163,184,0.15);padding-top:6px">
        快捷鍵：<b>D</b> 刷牌 ｜ <b>F</b> 買經驗 ｜ <b>Space</b> 開戰 ｜ <b>右鍵</b> 下場
      </div>
    `;

    this.rightPanelEl.querySelectorAll<HTMLElement>('.item-slot').forEach(el => {
      el.addEventListener('click', () => {
        const idx = Number(el.dataset.itemIdx);
        this.selectedItemIndex = this.selectedItemIndex === idx ? null : idx;
        // 手機抽屜中選取裝備後自動關閉抽屜，方便直接點擊棋盤英雄穿戴
        if (this.selectedItemIndex !== null && this.mobileDrawer === 'right') {
          this.mobileDrawer = 'none';
          this.syncMobileDrawers();
        }
        soundEngine.playSfx('uiClick');
        this.renderRightPanel();
        this.renderMobileBar();
      });
    });
  }

  private renderBench(): void {
    const benchUnits = this.state.getBenchUnits();
    let html = '';
    for (let i = 0; i < 9; i++) {
      const unit = benchUnits.find(u => u.benchIndex === i);
      if (!unit) {
        html += `<div class="bench-slot" data-bench-idx="${i}"><span style="font-size:10px;color:#334155">備戰 ${i + 1}</span></div>`;
      } else {
        const def = CHAMPIONS[unit.defId];
        const shortName = def.name.split('·')[1] ?? def.name;
        const itemIcons = unit.items.map(id => ITEMS[id]?.icon ?? '').join('');
        const isSel = this.selectedBenchUid === unit.uid;
        html += `
          <div class="bench-slot filled cost-${def.cost} ${isSel ? 'selected' : ''}" data-unit-uid="${unit.uid}" title="單擊選取上場/檢視，雙擊快速上場，右鍵出售">
            <div class="bench-unit">
              <div class="bench-avatar">${buildChampionPixelImg(def, 38)}</div>
              <div class="bench-unit-info">
                <div class="bench-unit-name">${shortName}</div>
                <div class="bench-unit-sub">${'★'.repeat(unit.star)} ${itemIcons}</div>
              </div>
            </div>
          </div>
        `;
      }
    }
    this.benchRowEl.innerHTML = html;

    this.benchRowEl.querySelectorAll<HTMLElement>('.bench-slot[data-unit-uid]').forEach(el => {
      const uid = el.dataset.unitUid!;
      el.addEventListener('click', () => {
        soundEngine.unlock();
        if (this.selectedItemIndex !== null) {
          this.state.equipItem(this.selectedItemIndex, uid);
          this.selectedItemIndex = null;
          this.renderUI();
          return;
        }
        // 在行動裝置寬度下，第一次點備戰英雄先選取（方便點棋盤空位上場），再點一次打開詳情視窗
        if (window.innerWidth <= 900 && this.state.phase === 'prep') {
          if (this.selectedBenchUid === uid) {
            this.selectedBenchUid = null;
            this.inspectedUnitUid = uid;
            soundEngine.playSfx('uiClick');
            this.renderUI();
          } else {
            this.selectedBenchUid = uid;
            soundEngine.playSfx('uiClick');
            this.renderBench();
            this.renderMobileBar();
          }
          return;
        }
        this.inspectedUnitUid = uid;
        soundEngine.playSfx('uiClick');
        this.renderOverlay();
      });
      el.addEventListener('dblclick', () => {
        this.inspectedUnitUid = null;
        this.state.quickToggleDeploy(uid);
      });
      el.addEventListener('contextmenu', e => {
        e.preventDefault();
        this.state.sellUnit(uid);
      });
    });
  }

  private renderShop(): void {
    const lv = this.state.level;
    const needXp = XP_TABLE[lv] || 999;
    const xpPct = lv >= 9 ? 100 : Math.min(100, Math.round((this.state.xp / needXp) * 100));
    const odds = SHOP_ODDS[lv] || SHOP_ODDS[9];

    const shopCardsHtml = this.state.shop
      .map((defId, idx) => {
        if (!defId) {
          return `<div class="shop-card empty">已招募</div>`;
        }
        const def = CHAMPIONS[defId];
        const ownedCount = this.state.units.filter(u => u.defId === defId && u.star === 1).length;
        const canUpgrade = ownedCount >= 2;
        const traitTags = def.traits
          .map(t => `<span>${TRAITS[t].icon}${TRAITS[t].name.slice(0, 2)}</span>`)
          .join('');
        return `
          <div class="shop-card cost-${def.cost} ${canUpgrade ? 'can-upgrade' : ''}" data-shop-idx="${idx}">
            ${canUpgrade ? '<span class="upgrade-tag">可升星!</span>' : ownedCount === 1 ? '<span class="upgrade-tag" style="background:#38bdf8">已有 1</span>' : ''}
            <div style="width:54px;height:54px;flex-shrink:0">${buildChampionPixelImg(def, 54)}</div>
            <div class="shop-card-body">
              <div class="shop-card-name">${def.name.split('·')[1] ?? def.name}</div>
              <div class="shop-card-traits">${traitTags}</div>
              <div class="shop-card-cost">💰 ${def.cost}</div>
            </div>
          </div>
        `;
      })
      .join('');

    const isPrep = this.state.phase === 'prep';
    const rerollLabel = this.state.freeRerolls > 0 ? `刷新 (免費x${this.state.freeRerolls})` : '刷新 (2金)';

    this.shopRowEl.innerHTML = `
      <div class="econ-controls">
        <div class="level-head">
          <span>Lv.${lv} <span style="color:#38bdf8">(人口 ${this.state.getBoardUnits().length}/${this.state.getMaxBoardSize()})</span></span>
          <span style="color:#94a3b8">${lv >= 9 ? 'MAX' : `${this.state.xp}/${needXp}`}</span>
        </div>
        <div class="xp-bar"><div class="xp-fill" style="width:${xpPct}%"></div></div>
        <div class="odds-line">
          <span style="color:#94a3b8">1:${odds[0]}%</span>
          <span style="color:#4ade80">2:${odds[1]}%</span>
          <span style="color:#38bdf8">3:${odds[2]}%</span>
          <span style="color:#c084fc">4:${odds[3]}%</span>
          <span style="color:#fbbf24">5:${odds[4]}%</span>
        </div>
        <div class="econ-btns">
          <button id="btn-buy-xp" class="btn btn-cyan" ${lv >= 9 ? 'disabled' : ''}>升級 (4金)</button>
          <button id="btn-reroll" class="btn">${rerollLabel}</button>
          <button id="btn-lock" class="btn" title="鎖定商店下回合不自動刷新">${this.state.shopLocked ? '🔒' : '🔓'}</button>
        </div>
      </div>

      <div class="shop-cards">${shopCardsHtml}</div>

      <div class="battle-cta">
        <button id="btn-start-combat" class="btn btn-primary btn-fight" ${!isPrep ? 'disabled' : ''}>
          ${isPrep ? '⚔️ 開戰' : '⚡ 激戰中'}
        </button>
      </div>
    `;

    this.shopRowEl.querySelector('#btn-buy-xp')?.addEventListener('click', () => this.state.buyXp());
    this.shopRowEl.querySelector('#btn-reroll')?.addEventListener('click', () => this.state.rollShop(false));
    this.shopRowEl.querySelector('#btn-lock')?.addEventListener('click', () => {
      this.state.shopLocked = !this.state.shopLocked;
      soundEngine.playSfx('uiClick');
      this.renderShop();
    });
    this.shopRowEl.querySelector('#btn-start-combat')?.addEventListener('click', () => this.state.startCombat());

    this.shopRowEl.querySelectorAll<HTMLElement>('.shop-card[data-shop-idx]').forEach(el => {
      el.addEventListener('click', () => {
        soundEngine.unlock();
        this.state.buyFromShop(Number(el.dataset.shopIdx));
      });
    });
  }

  private renderToasts(): void {
    const now = performance.now();
    this.state.toasts = this.state.toasts.filter(t => now - t.time < 3200);
    this.toastStackEl.innerHTML = this.state.toasts
      .map(t => `<div class="toast-msg" style="color:${t.color}">${t.text}</div>`)
      .join('');
  }

  private renderRoundBanner(): void {
    if (this.state.phase !== 'round_end' || !this.state.lastResult) {
      this.roundBannerEl.style.display = 'none';
      return;
    }
    const won = this.state.lastResult.winner === 'player';
    this.roundBannerEl.style.display = 'block';
    this.roundBannerEl.innerHTML = `
      <div style="font-size:26px;font-weight:900;color:${won ? '#fde047' : '#f43f5e'}">
        ${won ? '🏆 本回合大獲全勝！' : `💥 防線失守 (-${this.state.lastResult.damageToPlayer} HP)`}
      </div>
      <div style="font-size:13px;color:#cbd5e1;margin-top:6px">正在結算星幣與經驗，即將進入下一回合…</div>
    `;
  }

  private renderOverlay(): void {
    // 1. 勝利 / 失敗結算彈窗
    if (this.state.phase === 'victory' || this.state.phase === 'defeat') {
      const win = this.state.phase === 'victory';
      this.overlayEl.innerHTML = `
        <div class="modal-backdrop">
          <div class="modal-box" style="max-width:520px;text-align:center">
            <div class="modal-header">
              <h2>${win ? '👑 紀元重塑・星盤之主誕生！' : '🌑 星火暫熄・戰役落幕'}</h2>
            </div>
            <div class="modal-body">
              <p style="font-size:15px;color:#e2e8f0;margin-bottom:16px">
                ${
                  win
                    ? '你成功擊潰了「紀元終焉·虛空星主」，創世星核重新照亮七大浮空域！你的弈士之名將永載星穹編年史。'
                    : `你在第 ${this.state.round} 回合倒下了。重整旗鼓，嘗試不同的羈絆搭配與裝備合成吧！`
                }
              </p>
              <div style="display:flex;gap:12px;justify-content:center;margin-top:18px">
                ${win ? '<button id="btn-endless" class="btn btn-cyan btn-lg">🌌 進入無盡星域</button>' : ''}
                <button id="btn-restart" class="btn btn-primary btn-lg">🔄 重新開局</button>
              </div>
            </div>
          </div>
        </div>
      `;
      this.overlayEl.querySelector('#btn-endless')?.addEventListener('click', () => this.state.continueEndless());
      this.overlayEl.querySelector('#btn-restart')?.addEventListener('click', () => this.state.startNewGame());
      return;
    }

    // 2. 星辰聖約三選一
    if (this.state.phase === 'augment_pick' && this.state.pendingAugmentChoices.length > 0) {
      this.overlayEl.innerHTML = `
        <div class="modal-backdrop">
          <div class="modal-box">
            <div class="modal-header">
              <h2>🌟 星辰聖約降臨 — 請選擇一項永久強化</h2>
            </div>
            <div class="modal-body">
              <div class="augment-grid">
                ${this.state.pendingAugmentChoices
                  .map(
                    a => `
                    <div class="augment-card ${a.tier}" data-aug-id="${a.id}">
                      <div class="augment-icon">${a.icon}</div>
                      <div style="font-size:11px;text-transform:uppercase;color:#94a3b8">${
                        a.tier === 'prismatic' ? '星耀階聖約' : a.tier === 'gold' ? '黃金階聖約' : '白銀階聖約'
                      }</div>
                      <div style="font-size:16px;font-weight:900;color:#fde68a">${a.name}</div>
                      <div style="font-size:13px;color:#cbd5e1">${a.description}</div>
                    </div>
                  `
                  )
                  .join('')}
              </div>
            </div>
          </div>
        </div>
      `;
      this.overlayEl.querySelectorAll<HTMLElement>('.augment-card').forEach(el => {
        el.addEventListener('click', () => this.state.selectAugment(el.dataset.augId!));
      });
      return;
    }

    // 3. 章節劇情過場彈窗
    if (this.state.activeStoryModal) {
      const m = this.state.activeStoryModal;
      this.overlayEl.innerHTML = `
        <div class="modal-backdrop">
          <div class="modal-box" style="max-width:560px">
            <div class="modal-header">
              <h2>📜 ${m.title}</h2>
            </div>
            <div class="modal-body">
              <p style="font-size:15px;color:#e2e8f0;line-height:1.8;margin-bottom:18px">${m.text}</p>
              <div style="text-align:right">
                <button id="btn-close-story" class="btn btn-primary">踏上星盤 ➔</button>
              </div>
            </div>
          </div>
        </div>
      `;
      this.overlayEl.querySelector('#btn-close-story')?.addEventListener('click', () => {
        this.state.activeStoryModal = null;
        soundEngine.playSfx('uiClick');
        this.renderOverlay();
      });
      return;
    }

    // 4. 星界圖鑑彈窗
    if (this.showCodex) {
      this.renderCodexModal();
      return;
    }

    // 5. 英雄詳情彈窗
    if (this.inspectedUnitUid) {
      const u = this.state.units.find(x => x.uid === this.inspectedUnitUid);
      if (u) {
        this.renderUnitInspectModal(u);
        return;
      }
      this.inspectedUnitUid = null;
    }

    // 6. 羈絆詳情彈窗
    if (this.inspectedTraitId) {
      const tr = TRAITS[this.inspectedTraitId];
      const members = POOL_CHAMPIONS.filter(c => c.traits.includes(tr.id));
      this.overlayEl.innerHTML = `
        <div class="modal-backdrop" id="close-backdrop">
          <div class="modal-box" style="max-width:540px">
            <div class="modal-header">
              <h2 style="color:${tr.color}">${tr.icon} ${tr.name} (${tr.enName})</h2>
              <button class="btn" id="btn-x">✕</button>
            </div>
            <div class="modal-body">
              <p style="color:#cbd5e1;font-style:italic;margin-bottom:10px">${tr.lore}</p>
              <p style="margin-bottom:12px">${tr.summary}</p>
              ${tr.tiers
                .map(
                  t => `<div style="padding:6px 10px;margin-bottom:6px;background:rgba(15,23,42,0.8);border-left:3px solid ${tr.color};border-radius:4px">
                    <b style="color:${tr.color}">(${t.count})</b> ${t.description}
                  </div>`
                )
                .join('')}
              <div style="margin-top:14px;font-weight:700;color:#fde68a">所屬英雄：</div>
              <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px">
                ${members.map(m => `<span class="feature-pill">${m.name} (${m.cost}金)</span>`).join('')}
              </div>
            </div>
          </div>
        </div>
      `;
      this.bindSimpleModalClose(() => {
        this.inspectedTraitId = null;
      });
      return;
    }

    this.overlayEl.innerHTML = '';
  }

  private renderUnitInspectModal(u: UnitInstance): void {
    const def = CHAMPIONS[u.defId];
    const hpMult = u.star === 1 ? 1 : u.star === 2 ? 1.8 : 3.2;
    const adMult = u.star === 1 ? 1 : u.star === 2 ? 1.7 : 2.9;
    const sellVal = u.star === 1 ? def.cost : u.star === 2 ? def.cost * 3 - 1 : def.cost * 9 - 2;

    this.overlayEl.innerHTML = `
      <div class="modal-backdrop" id="close-backdrop">
        <div class="modal-box" style="max-width:560px">
          <div class="modal-header">
            <h2>${def.name} <span style="color:#fde047">${'★'.repeat(u.star)}</span></h2>
            <button class="btn" id="btn-x">✕</button>
          </div>
          <div class="modal-body">
            <div style="display:flex;gap:14px;align-items:center;margin-bottom:14px">
              <div style="width:82px;height:82px;flex-shrink:0">${buildChampionPixelImg(def, 82)}</div>
              <div>
                <div style="font-size:13px;color:#38bdf8;font-weight:700">${def.title} ｜ ${def.cost} 費英雄</div>
                <div style="margin:4px 0">${def.traits.map(t => `<span class="feature-pill" style="padding:2px 8px;font-size:11px">${TRAITS[t].icon} ${TRAITS[t].name}</span>`).join(' ')}</div>
                <div style="font-size:12px;color:#cbd5e1;font-style:italic">${def.quote}</div>
              </div>
            </div>

            <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;background:rgba(15,23,42,0.8);padding:10px;border-radius:10px;font-size:12px;margin-bottom:12px">
              <div>❤️ 生命：<b>${Math.round(def.maxHp * hpMult)}</b></div>
              <div>⚔️ 攻擊：<b>${Math.round(def.attackDamage * adMult)}</b></div>
              <div>⚡ 攻速：<b>${def.attackSpeed.toFixed(2)}</b></div>
              <div>🛡️ 護甲：<b>${def.armor}</b></div>
              <div>🔮 魔抗：<b>${def.magicResist}</b></div>
              <div>🎯 射程：<b>${def.range} 格</b></div>
            </div>

            <div style="background:rgba(30,27,75,0.65);border:1px solid rgba(192,132,252,0.4);border-radius:10px;padding:10px;margin-bottom:12px">
              <div style="font-weight:800;color:#e879f9;margin-bottom:3px">✨ 主動技能：${def.skillName} (魔力 ${def.startMana}/${def.maxMana})</div>
              <div style="font-size:13px">${def.skillDesc}</div>
              <div style="font-size:12px;color:#fde68a;margin-top:4px">技能數值：${def.skillPower.join(' / ')}</div>
            </div>

            <div style="font-size:12px;color:#94a3b8;margin-bottom:12px">${def.lore}</div>

            <div style="margin-bottom:14px">
              <b style="font-size:12px;color:#fde68a">已穿戴裝備 (${u.items.length}/3)：</b>
              ${
                u.items.length === 0
                  ? '<span style="font-size:12px;color:#64748b">無</span>'
                  : u.items.map(id => `<span class="feature-pill" style="padding:2px 8px;font-size:11px">${ITEMS[id]?.icon} ${ITEMS[id]?.name}</span>`).join(' ')
              }
            </div>

            <div style="display:flex;gap:10px;justify-content:flex-end">
              ${
                this.state.phase === 'prep'
                  ? `<button id="btn-toggle-deploy" class="btn btn-cyan">${u.location === 'board' ? '⬇ 移回備戰席' : '⬆ 快速上場'}</button>`
                  : ''
              }
              <button id="btn-sell-unit" class="btn btn-danger">💰 出售 (+${Math.max(1, sellVal)} 金幣)</button>
            </div>
          </div>
        </div>
      </div>
    `;

    this.overlayEl.querySelector('#btn-toggle-deploy')?.addEventListener('click', () => {
      this.state.quickToggleDeploy(u.uid);
      this.inspectedUnitUid = null;
      this.renderOverlay();
    });
    this.overlayEl.querySelector('#btn-sell-unit')?.addEventListener('click', () => {
      this.state.sellUnit(u.uid);
      this.inspectedUnitUid = null;
      this.renderOverlay();
    });
    this.bindSimpleModalClose(() => {
      this.inspectedUnitUid = null;
    });
  }

  private renderCodexModal(): void {
    let content = '';
    if (this.codexTab === 'champions') {
      content = `<div class="codex-grid">${POOL_CHAMPIONS.map(
        c => `
        <div class="codex-card" style="border-color:${c.cost === 5 ? '#fbbf24' : c.cost === 4 ? '#c084fc' : 'rgba(148,163,184,0.25)'}">
          <div style="display:flex;gap:8px;align-items:center;margin-bottom:6px">
            <div style="width:44px;height:44px;flex-shrink:0">${buildChampionPixelImg(c, 44)}</div>
            <div>
              <div style="font-weight:800;color:#fde68a">${c.name}</div>
              <div style="font-size:11px;color:#94a3b8">${c.cost} 費 ｜ ${c.traits.map(t => TRAITS[t].icon + TRAITS[t].name).join(' ')}</div>
            </div>
          </div>
          <div style="color:#38bdf8;font-weight:700">技能：${c.skillName}</div>
          <div style="color:#cbd5e1;font-size:11px;margin-top:2px">${c.skillDesc}</div>
        </div>
      `
      ).join('')}</div>`;
    } else if (this.codexTab === 'traits') {
      content = `<div class="codex-grid">${TRAIT_LIST.map(
        t => `
        <div class="codex-card" style="border-left:3px solid ${t.color}">
          <div style="font-weight:800;color:${t.color};font-size:14px">${t.icon} ${t.name} (${t.category === 'origin' ? '陣營' : '職業'})</div>
          <div style="font-size:11px;color:#94a3b8;margin:4px 0">${t.lore}</div>
          ${t.tiers.map(tier => `<div style="font-size:11px;margin-top:3px"><b style="color:${t.color}">(${tier.count})</b> ${tier.description}</div>`).join('')}
        </div>
      `
      ).join('')}</div>`;
    } else if (this.codexTab === 'items') {
      content = `<div class="codex-grid">${COMPLETED_ITEMS.map(it => {
        const r = it.recipe ? `${ITEMS[it.recipe[0]].icon}${ITEMS[it.recipe[0]].name} + ${ITEMS[it.recipe[1]].icon}${ITEMS[it.recipe[1]].name}` : '';
        return `
          <div class="codex-card" style="border-left:3px solid ${it.color}">
            <div style="font-weight:800;color:${it.color}">${it.icon} ${it.name}</div>
            <div style="font-size:10px;color:#94a3b8;margin:2px 0">合成：${r}</div>
            <div style="font-size:11px;color:#e2e8f0">${this.formatItemStats(it.id)}</div>
            <div style="font-size:11px;color:#fde68a;margin-top:3px">${it.passiveName}：${it.passiveDesc}</div>
          </div>
        `;
      }).join('')}</div>`;
    } else {
      content = `
        <div style="line-height:1.9;color:#e2e8f0;font-size:14px">
          <h3 style="color:#fde047;margin-bottom:8px">《星穹編年史》</h3>
          <p style="margin-bottom:12px">三千年前，「太初星穹」維繫著萬界法則與時間秩序。然而來自維度裂縫的「虛空星主」吞噬了中央恆星，導致大陸碎裂為七大浮空域：高天的曦光聖庭、永夜的幽冥深淵、精密的星鑄機械、世界樹殘枝上的翠影精靈、熔岩燃燒的燼龍氏族，以及滲透於縫隙中的虛空行者。</p>
          <p style="margin-bottom:12px">每隔百年，古老的「星盤聖殿」會喚醒各域最傑出的戰術家——稱為「弈士」。弈士能以星幣召喚各域傳奇英雄的靈能投影，透過羈絆共鳴與星鍛神裝在六角星盤上展開對決。</p>
          <p>唯有歷經四章考驗、連克群雄並於第 20 回合擊潰虛空星主之人，方能執掌「創世星核」，為崩裂的世界書寫下一個紀元。</p>
        </div>
      `;
    }

    this.overlayEl.innerHTML = `
      <div class="modal-backdrop" id="close-backdrop">
        <div class="modal-box">
          <div class="modal-header">
            <h2>📖 星界圖鑑與法典</h2>
            <button class="btn" id="btn-x">✕ 關閉</button>
          </div>
          <div class="modal-body">
            <div class="codex-tabs">
              <button class="btn ${this.codexTab === 'champions' ? 'btn-primary' : ''}" data-tab="champions">英雄錄 (24)</button>
              <button class="btn ${this.codexTab === 'traits' ? 'btn-primary' : ''}" data-tab="traits">羈絆法典 (12)</button>
              <button class="btn ${this.codexTab === 'items' ? 'btn-primary' : ''}" data-tab="items">神裝合成表 (21)</button>
              <button class="btn ${this.codexTab === 'lore' ? 'btn-primary' : ''}" data-tab="lore">紀元編年史</button>
            </div>
            ${content}
          </div>
        </div>
      </div>
    `;

    this.overlayEl.querySelectorAll<HTMLElement>('[data-tab]').forEach(el => {
      el.addEventListener('click', () => {
        this.codexTab = el.dataset.tab as CodexTab;
        soundEngine.playSfx('uiClick');
        this.renderCodexModal();
      });
    });

    this.bindSimpleModalClose(() => {
      this.showCodex = false;
    });
  }

  private bindSimpleModalClose(onClose: () => void): void {
    const close = () => {
      onClose();
      soundEngine.playSfx('uiClick');
      this.renderOverlay();
    };
    this.overlayEl.querySelector('#btn-x')?.addEventListener('click', close);
    this.overlayEl.querySelector('#close-backdrop')?.addEventListener('click', e => {
      if ((e.target as HTMLElement).id === 'close-backdrop') close();
    });
  }

  private formatItemStats(itemId: string): string {
    const st = ITEMS[itemId]?.stats;
    if (!st) return '';
    const parts: string[] = [];
    if (st.attackDamage) parts.push(`+${st.attackDamage} 攻擊`);
    if (st.attackSpeed) parts.push(`+${Math.round(st.attackSpeed * 100)}% 攻速`);
    if (st.abilityPower) parts.push(`+${st.abilityPower} 法強`);
    if (st.armor) parts.push(`+${st.armor} 護甲`);
    if (st.magicResist) parts.push(`+${st.magicResist} 魔抗`);
    if (st.maxHp) parts.push(`+${st.maxHp} 生命`);
    if (st.startMana) parts.push(`+${st.startMana} 初始魔力`);
    if (st.critChance) parts.push(`+${Math.round(st.critChance * 100)}% 暴擊`);
    if (st.lifesteal) parts.push(`+${Math.round(st.lifesteal * 100)}% 吸血`);
    return parts.join(' ｜ ');
  }
}
