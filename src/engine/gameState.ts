import {
  ActiveTraitInfo,
  AugmentDef,
  GamePhase,
  StageDef,
  UnitInstance,
} from '../types';
import { CHAMPIONS, POOL_CHAMPIONS, getChampionsByCost } from '../data/champions';
import { COMPLETED_ITEMS, COMPONENT_IDS, ITEMS, findRecipe } from '../data/items';
import { AUGMENTS } from '../data/augments';
import { getStageForRound } from '../data/stages';
import { BattleEngine, BattleResult, computeActiveTraits } from './battleEngine';
import { HexLayout } from './hexGrid';
import { soundEngine } from '../audio/soundEngine';

/** 各等級升級所需經驗值（Lv 3..9） */
export const XP_TABLE: Record<number, number> = {
  3: 4,
  4: 8,
  5: 16,
  6: 28,
  7: 44,
  8: 64,
  9: 999,
};

/** 各等級商店 1~5 費出現機率 (%) */
export const SHOP_ODDS: Record<number, [number, number, number, number, number]> = {
  3: [75, 25, 0, 0, 0],
  4: [55, 33, 12, 0, 0],
  5: [42, 34, 20, 4, 0],
  6: [28, 34, 28, 10, 0],
  7: [19, 28, 32, 17, 4],
  8: [14, 22, 30, 24, 10],
  9: [10, 16, 26, 26, 22],
};

export interface ToastMessage {
  text: string;
  color: string;
  time: number;
}

let unitUidCounter = 1;

export class GameState {
  public phase: GamePhase = 'title';
  public round = 1;
  public playerHp = 100;
  public maxPlayerHp = 100;
  public gold = 10;
  public level = 3;
  public xp = 0;
  public winStreak = 0;
  public loseStreak = 0;
  public freeRerolls = 0;
  public shopLocked = false;
  public battleSpeed: 1 | 2 | 3 = 1;
  public endlessMode = false;

  public shop: (string | null)[] = [null, null, null, null, null];
  public units: UnitInstance[] = [];
  public itemBench: string[] = [];
  public augments: AugmentDef[] = [];
  public pendingAugmentChoices: AugmentDef[] = [];

  public battle: BattleEngine;
  public lastResult: BattleResult | null = null;
  public lastRoundIncome = '';
  public activeStoryModal: { title: string; text: string } | null = null;
  public toasts: ToastMessage[] = [];

  // UI 回呼通知
  public onStateChange: () => void = () => {};

  constructor(layout: HexLayout) {
    this.battle = new BattleEngine(layout);
  }

  public getCurrentStage(): StageDef {
    return getStageForRound(this.round);
  }

  public getMaxBoardSize(): number {
    const bonus = this.augments.some(a => a.effectKey === 'max_team_plus_1') ? 1 : 0;
    return this.level + bonus;
  }

  public getBoardUnits(): UnitInstance[] {
    return this.units.filter(u => u.location === 'board');
  }

  public getBenchUnits(): UnitInstance[] {
    return this.units.filter(u => u.location === 'bench');
  }

  public getActiveTraits(): ActiveTraitInfo[] {
    return computeActiveTraits(this.getBoardUnits().map(u => u.defId));
  }

  public getMaxInterest(): number {
    return this.augments.some(a => a.effectKey === 'max_interest_8') ? 8 : 5;
  }

  public pushToast(text: string, color = '#fbbf24'): void {
    this.toasts.push({ text, color, time: performance.now() });
    if (this.toasts.length > 5) this.toasts.shift();
    this.onStateChange();
  }

  /** 開始全新一局遊戲 */
  public startNewGame(): void {
    soundEngine.unlock();
    this.round = 1;
    this.playerHp = 100;
    this.maxPlayerHp = 100;
    this.gold = 10;
    this.level = 3;
    this.xp = 0;
    this.winStreak = 0;
    this.loseStreak = 0;
    this.freeRerolls = 0;
    this.shopLocked = false;
    this.endlessMode = false;
    this.units = [];
    this.itemBench = [];
    this.augments = [];
    this.pendingAugmentChoices = [];
    this.lastResult = null;

    // 贈送初始 1 位 1 費英雄在場上 + 1 件裝備散件，開局即刻上手！
    const starter: UnitInstance = {
      uid: `u_${unitUidCounter++}`,
      defId: 'sol_recruit',
      star: 1,
      items: [],
      location: 'board',
      col: 3,
      row: 3,
    };
    this.units.push(starter);
    this.itemBench.push(this.randomComponent());

    this.phase = 'prep';
    this.rollShop(true);
    soundEngine.setBgmMode('prep');

    const st = this.getCurrentStage();
    if (st.storyTitle && st.storyText) {
      this.activeStoryModal = { title: st.storyTitle, text: st.storyText };
    }
    this.onStateChange();
  }

  public randomComponent(): string {
    return COMPONENT_IDS[Math.floor(Math.random() * COMPONENT_IDS.length)];
  }

  public randomCompletedItem(): string {
    return COMPLETED_ITEMS[Math.floor(Math.random() * COMPLETED_ITEMS.length)].id;
  }

  /** 刷新商店 */
  public rollShop(isFree = false): boolean {
    if (this.phase !== 'prep' && this.phase !== 'battle') return false;
    if (!isFree) {
      if (this.freeRerolls > 0) {
        this.freeRerolls -= 1;
      } else {
        if (this.gold < 2) {
          this.pushToast('金幣不足（刷新需要 2 金幣）', '#f87171');
          return false;
        }
        this.gold -= 2;
      }
      soundEngine.playSfx('reroll');
    }

    const odds = SHOP_ODDS[this.level] || SHOP_ODDS[9];
    this.shop = [];
    for (let i = 0; i < 5; i++) {
      const r = Math.random() * 100;
      let acc = 0;
      let cost: 1 | 2 | 3 | 4 | 5 = 1;
      for (let c = 0; c < 5; c++) {
        acc += odds[c];
        if (r < acc) {
          cost = (c + 1) as 1 | 2 | 3 | 4 | 5;
          break;
        }
      }
      const list = getChampionsByCost(cost);
      const picked = list[Math.floor(Math.random() * list.length)];
      this.shop.push(picked ? picked.id : POOL_CHAMPIONS[0].id);
    }

    this.onStateChange();
    return true;
  }

  /** 購買商店指定槽位的英雄 */
  public buyFromShop(slotIndex: number): boolean {
    const defId = this.shop[slotIndex];
    if (!defId) return false;
    const def = CHAMPIONS[defId];
    if (!def) return false;

    if (this.gold < def.cost) {
      this.pushToast(`金幣不足（需要 ${def.cost} 金幣）`, '#f87171');
      return false;
    }

    // 檢查是否能直接觸發 3 合 1（即使備戰席滿了也能買！）
    const sameOneStar = this.units.filter(u => u.defId === defId && u.star === 1);
    const freeBenchIdx = this.findFreeBenchSlot();

    if (freeBenchIdx === -1 && sameOneStar.length < 2) {
      this.pushToast('備戰席已滿！請先上場或出售英雄。', '#f87171');
      return false;
    }

    this.gold -= def.cost;
    this.shop[slotIndex] = null;
    soundEngine.playSfx('buy');

    const newUnit: UnitInstance = {
      uid: `u_${unitUidCounter++}`,
      defId,
      star: 1,
      items: [],
      location: 'bench',
      benchIndex: freeBenchIdx === -1 ? 8 : freeBenchIdx,
    };
    this.units.push(newUnit);

    // 嘗試自動升星
    this.checkAndMergeStars(defId);
    this.onStateChange();
    return true;
  }

  private findFreeBenchSlot(): number {
    const used = new Set(this.getBenchUnits().map(u => u.benchIndex));
    for (let i = 0; i < 9; i++) {
      if (!used.has(i)) return i;
    }
    return -1;
  }

  /** 自動檢查 3 合 1 升星（支援連環升 2 星 -> 3 星） */
  public checkAndMergeStars(defId: string): void {
    for (const star of [1, 2] as const) {
      // 戰鬥中僅合併備戰席，避免破壞場上單位
      const candidates = this.units.filter(
        u => u.defId === defId && u.star === star && (this.phase === 'prep' || u.location === 'bench')
      );
      if (candidates.length >= 3) {
        // 優先保留在場上且裝備較多的單位
        candidates.sort((a, b) => {
          if (a.location !== b.location) return a.location === 'board' ? -1 : 1;
          return b.items.length - a.items.length;
        });

        const keeper = candidates[0];
        const consumed = candidates.slice(1, 3);

        // 合併裝備（最多 3 件，多的退回裝備庫）
        const combinedItems = [...keeper.items];
        for (const c of consumed) {
          for (const it of c.items) {
            if (combinedItems.length < 3) combinedItems.push(it);
            else this.itemBench.push(it);
          }
        }
        keeper.items = combinedItems;
        keeper.star = (star + 1) as 2 | 3;

        const consumedIds = new Set(consumed.map(c => c.uid));
        this.units = this.units.filter(u => !consumedIds.has(u.uid));

        soundEngine.playSfx('starUp');
        const name = CHAMPIONS[defId]?.name ?? defId;
        this.pushToast(
          keeper.star === 3 ? `🌟🌟🌟 ${name} 進階為傳說三星！` : `⭐⭐ ${name} 升階為二星！`,
          keeper.star === 3 ? '#fde047' : '#38bdf8'
        );
      }
    }
  }

  /** 購買經驗值 */
  public buyXp(): boolean {
    if (this.level >= 9) {
      this.pushToast('已達到最高等級 Lv.9！', '#94a3b8');
      return false;
    }
    if (this.gold < 4) {
      this.pushToast('金幣不足（購買經驗需要 4 金幣）', '#f87171');
      return false;
    }
    this.gold -= 4;
    this.addXp(4);
    soundEngine.playSfx('uiClick');
    this.onStateChange();
    return true;
  }

  public addXp(amount: number): void {
    if (this.level >= 9) return;
    this.xp += amount;
    while (this.level < 9 && this.xp >= XP_TABLE[this.level]) {
      this.xp -= XP_TABLE[this.level];
      this.level += 1;
      soundEngine.playSfx('levelUp');
      this.pushToast(`🎉 弈士升級至 Lv.${this.level}！可上場人口 +1`, '#38bdf8');
    }
  }

  /** 出售英雄 */
  public sellUnit(uid: string): boolean {
    const idx = this.units.findIndex(u => u.uid === uid);
    if (idx === -1) return false;
    const u = this.units[idx];
    if (this.phase === 'battle' && u.location === 'board') {
      this.pushToast('戰鬥中無法出售場上的英雄', '#f87171');
      return false;
    }
    const def = CHAMPIONS[u.defId];
    const baseCost = def ? def.cost : 1;
    const refund = u.star === 1 ? baseCost : u.star === 2 ? baseCost * 3 - 1 : baseCost * 9 - 2;

    // 退回裝備到裝備庫
    for (const it of u.items) {
      this.itemBench.push(it);
    }

    this.units.splice(idx, 1);
    this.gold += Math.max(1, refund);
    soundEngine.playSfx('sell');
    this.onStateChange();
    return true;
  }

  /** 移動英雄到棋盤指定六角格（僅限備戰期，row 3..5） */
  public moveUnitToBoard(uid: string, col: number, row: number): boolean {
    if (this.phase !== 'prep') return false;
    if (row < 3 || row > 5 || col < 0 || col > 6) return false;

    const unit = this.units.find(u => u.uid === uid);
    if (!unit) return false;

    const occupant = this.units.find(
      u => u.location === 'board' && u.col === col && u.row === row && u.uid !== uid
    );

    if (occupant) {
      // 互換位置
      if (unit.location === 'board') {
        const oldCol = unit.col;
        const oldRow = unit.row;
        unit.col = col;
        unit.row = row;
        occupant.col = oldCol;
        occupant.row = oldRow;
      } else {
        const oldBench = unit.benchIndex;
        unit.location = 'board';
        unit.col = col;
        unit.row = row;
        unit.benchIndex = undefined;

        occupant.location = 'bench';
        occupant.benchIndex = oldBench;
        occupant.col = undefined;
        occupant.row = undefined;
      }
      soundEngine.playSfx('place');
      this.onStateChange();
      return true;
    }

    // 目標格為空
    if (unit.location === 'bench') {
      if (this.getBoardUnits().length >= this.getMaxBoardSize()) {
        this.pushToast(`已達上場人口上限 (${this.getMaxBoardSize()})，請先升級或替換！`, '#f87171');
        return false;
      }
    }

    unit.location = 'board';
    unit.col = col;
    unit.row = row;
    unit.benchIndex = undefined;
    soundEngine.playSfx('place');
    this.onStateChange();
    return true;
  }

  /** 移動英雄到備戰席 */
  public moveUnitToBench(uid: string, targetBenchIdx?: number): boolean {
    const unit = this.units.find(u => u.uid === uid);
    if (!unit) return false;
    if (this.phase === 'battle' && unit.location === 'board') return false;

    const idx = targetBenchIdx !== undefined ? targetBenchIdx : this.findFreeBenchSlot();
    if (idx === -1) {
      this.pushToast('備戰席已滿！', '#f87171');
      return false;
    }

    const occupant = this.units.find(u => u.location === 'bench' && u.benchIndex === idx && u.uid !== uid);
    if (occupant) {
      if (unit.location === 'bench') {
        occupant.benchIndex = unit.benchIndex;
        unit.benchIndex = idx;
      } else {
        // 場上與備戰席互換
        occupant.location = 'board';
        occupant.col = unit.col;
        occupant.row = unit.row;
        occupant.benchIndex = undefined;

        unit.location = 'bench';
        unit.benchIndex = idx;
        unit.col = undefined;
        unit.row = undefined;
      }
    } else {
      unit.location = 'bench';
      unit.benchIndex = idx;
      unit.col = undefined;
      unit.row = undefined;
    }

    soundEngine.playSfx('place');
    this.onStateChange();
    return true;
  }

  /** 快速雙擊/點選上場或下場 */
  public quickToggleDeploy(uid: string): boolean {
    if (this.phase !== 'prep') return false;
    const unit = this.units.find(u => u.uid === uid);
    if (!unit) return false;

    if (unit.location === 'board') {
      return this.moveUnitToBench(uid);
    } else {
      if (this.getBoardUnits().length >= this.getMaxBoardSize()) {
        this.pushToast(`已達人口上限 (${this.getMaxBoardSize()})！`, '#f87171');
        return false;
      }
      // 依射程自動選前排或後排空位
      const def = CHAMPIONS[unit.defId];
      const prefRows = def && def.range > 1 ? [5, 4, 3] : [3, 4, 5];
      const prefCols = [3, 2, 4, 1, 5, 0, 6];
      for (const r of prefRows) {
        for (const c of prefCols) {
          const taken = this.units.some(u => u.location === 'board' && u.col === c && u.row === r);
          if (!taken) {
            return this.moveUnitToBoard(uid, c, r);
          }
        }
      }
    }
    return false;
  }

  /** 幫英雄裝備道具（含自動合成成裝！） */
  public equipItem(itemBenchIdx: number, unitUid: string): boolean {
    const itemId = this.itemBench[itemBenchIdx];
    const unit = this.units.find(u => u.uid === unitUid);
    if (!itemId || !unit) return false;

    const newItem = ITEMS[itemId];
    if (!newItem) return false;

    // 若新道具是散件，且英雄身上已有散件 -> 自動合成成裝！
    if (newItem.isComponent) {
      const existingCompIdx = unit.items.findIndex(id => ITEMS[id]?.isComponent);
      if (existingCompIdx !== -1) {
        const compA = unit.items[existingCompIdx];
        const crafted = findRecipe(compA, itemId);
        if (crafted) {
          unit.items[existingCompIdx] = crafted.id;
          this.itemBench.splice(itemBenchIdx, 1);
          soundEngine.playSfx('itemForge');
          this.pushToast(`✨ 成功鍛造神裝【${crafted.name}】！`, crafted.color);
          this.onStateChange();
          return true;
        }
      }
    }

    if (unit.items.length >= 3) {
      this.pushToast('該英雄最多只能穿戴 3 件裝備！', '#f87171');
      return false;
    }

    unit.items.push(itemId);
    this.itemBench.splice(itemBenchIdx, 1);
    soundEngine.playSfx('place');
    this.onStateChange();
    return true;
  }

  /** 開始本回合戰鬥 */
  public startCombat(): void {
    if (this.phase !== 'prep') return;

    // 貼心自動補位：若場上未滿且備戰席有英雄，自動幫補上前線/後排
    while (this.getBoardUnits().length < this.getMaxBoardSize() && this.getBenchUnits().length > 0) {
      const nextBench = this.getBenchUnits()[0];
      if (!this.quickToggleDeploy(nextBench.uid)) break;
    }

    if (this.getBoardUnits().length === 0) {
      this.pushToast('請先購買並部署至少 1 位英雄再開始戰鬥！', '#f87171');
      return;
    }

    const stage = this.getCurrentStage();
    this.phase = 'battle';
    this.lastResult = null;
    this.battle.startBattle(this.getBoardUnits(), stage.enemies, this.augments, this.round);
    soundEngine.setBgmMode(stage.type === 'boss' ? 'boss' : 'battle');
    soundEngine.playSfx('uiClick');
    this.onStateChange();
  }

  /** 每幀更新（戰鬥推進與結算） */
  public update(dt: number): void {
    if (this.phase !== 'battle') return;

    const scaledDt = Math.min(0.05, dt) * this.battleSpeed;
    this.battle.update(scaledDt);

    if (this.battle.finished && this.battle.result) {
      this.handleCombatFinished(this.battle.result);
    }
  }

  private handleCombatFinished(res: BattleResult): void {
    this.lastResult = res;
    const stage = this.getCurrentStage();

    if (res.winner === 'player') {
      this.winStreak += 1;
      this.loseStreak = 0;
      soundEngine.playSfx('victory');

      // 掉落裝備
      if (stage.rewardItems > 0) {
        for (let i = 0; i < stage.rewardItems; i++) {
          this.itemBench.push(this.randomComponent());
        }
        this.pushToast(`🎁 戰利品獲得 ${stage.rewardItems} 件裝備散件！`, '#38bdf8');
      }

      // 第 20 回合擊敗終極 Boss -> 勝利！
      if (this.round === 20 && !this.endlessMode) {
        this.phase = 'victory';
        soundEngine.setBgmMode('prep');
        this.onStateChange();
        return;
      }
    } else {
      this.loseStreak += 1;
      this.winStreak = 0;
      this.playerHp = Math.max(0, this.playerHp - res.damageToPlayer);
      soundEngine.playSfx('defeat');

      if (this.playerHp <= 0) {
        this.phase = 'defeat';
        soundEngine.setBgmMode('prep');
        this.onStateChange();
        return;
      }
    }

    this.phase = 'round_end';
    soundEngine.setBgmMode('prep');
    this.onStateChange();

    // 1.8 秒後自動進入下一回合備戰
    setTimeout(() => {
      if (this.phase === 'round_end') {
        this.advanceToNextRound();
      }
    }, 1800);
  }

  public continueEndless(): void {
    this.endlessMode = true;
    this.advanceToNextRound();
  }

  /** 結算經濟並推進至下一回合 */
  public advanceToNextRound(): void {
    const prevStage = this.getCurrentStage();

    // 計算經濟收入
    const interest = Math.min(this.getMaxInterest(), Math.floor(this.gold / 10));
    const streak = Math.max(this.winStreak, this.loseStreak);
    const streakGold = streak >= 6 ? 3 : streak >= 4 ? 2 : streak >= 2 ? 1 : 0;
    const winBonus = this.lastResult?.winner === 'player' ? 1 : 0;
    const totalIncome = prevStage.rewardGold + interest + streakGold + winBonus;

    this.gold += totalIncome;
    this.lastRoundIncome = `基礎 +${prevStage.rewardGold} ｜ 利息 +${interest} ｜ 連勝/敗 +${streakGold}${winBonus ? ' ｜ 勝場 +1' : ''}`;

    // 每回合自然獲得經驗
    const bonusXp = this.augments.some(a => a.effectKey === 'bonus_xp') ? 2 : 0;
    this.addXp(2 + bonusXp);

    // 免費刷新聖約
    if (this.augments.some(a => a.effectKey === 'free_reroll_2')) {
      this.freeRerolls = 2;
    }

    this.round += 1;
    this.phase = 'prep';

    // 若未鎖定商店則自動免費刷牌
    if (!this.shopLocked) {
      this.rollShop(true);
    } else {
      this.shopLocked = false;
    }

    // 合併之前在戰鬥中買到的備戰席棋子
    const uniqueDefs = Array.from(new Set(this.units.map(u => u.defId)));
    for (const d of uniqueDefs) this.checkAndMergeStars(d);

    // 檢查章節劇情過場
    const nextStage = this.getCurrentStage();
    if (nextStage.storyTitle && nextStage.storyText) {
      this.activeStoryModal = { title: nextStage.storyTitle, text: nextStage.storyText };
    }

    // 第 3、8、13 回合觸發「星辰聖約三選一」
    if (this.round === 3 || this.round === 8 || this.round === 13) {
      this.triggerAugmentSelection();
    }

    this.onStateChange();
  }

  private triggerAugmentSelection(): void {
    const tier = this.round === 3 ? 'silver' : this.round === 8 ? 'gold' : 'prismatic';
    const ownedIds = new Set(this.augments.map(a => a.id));
    const pool = AUGMENTS.filter(a => a.tier === tier && !ownedIds.has(a.id));
    const shuffled = [...pool].sort(() => Math.random() - 0.5);
    this.pendingAugmentChoices = shuffled.slice(0, 3);
    if (this.pendingAugmentChoices.length > 0) {
      this.phase = 'augment_pick';
      soundEngine.playSfx('augment');
    }
  }

  public selectAugment(augmentId: string): void {
    const chosen = this.pendingAugmentChoices.find(a => a.id === augmentId);
    if (!chosen) return;

    this.augments.push(chosen);
    this.pendingAugmentChoices = [];
    this.phase = 'prep';
    soundEngine.playSfx('starUp');

    // 立即生效型聖約處理
    switch (chosen.effectKey) {
      case 'instant_gold_12_item':
        this.gold += 12;
        this.itemBench.push(this.randomComponent());
        break;
      case 'free_reroll_2':
        this.freeRerolls += 2;
        break;
      case 'bonus_xp':
        this.addXp(12);
        break;
      case 'max_interest_8':
        this.gold += 16;
        break;
      case 'instant_completed_and_comp':
        this.itemBench.push(this.randomCompletedItem(), this.randomComponent());
        break;
      case 'max_team_plus_1':
        this.gold += 10;
        break;
      case 'instant_5cost_and_item': {
        const legs = getChampionsByCost(5);
        const leg = legs[Math.floor(Math.random() * legs.length)];
        const freeIdx = this.findFreeBenchSlot();
        if (leg && freeIdx !== -1) {
          this.units.push({
            uid: `u_${unitUidCounter++}`,
            defId: leg.id,
            star: 1,
            items: [],
            location: 'bench',
            benchIndex: freeIdx,
          });
          this.checkAndMergeStars(leg.id);
        }
        this.itemBench.push(this.randomCompletedItem());
        break;
      }
      case 'heal_player_and_shield':
        this.playerHp = Math.min(this.maxPlayerHp, this.playerHp + 25);
        break;
      case 'two_completed_items':
        this.itemBench.push(this.randomCompletedItem(), this.randomCompletedItem());
        this.gold += 8;
        break;
    }

    this.pushToast(`✨ 已締結星辰聖約【${chosen.name}】！`, '#fde047');
    this.onStateChange();
  }
}
