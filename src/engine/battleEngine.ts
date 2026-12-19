import {
  ActiveTraitInfo,
  AugmentDef,
  BattleUnit,
  EnemySpawn,
  FloatingText,
  Particle,
  Projectile,
  TraitId,
  UnitInstance,
  VisualEffect,
} from '../types';
import { CHAMPIONS } from '../data/champions';
import { ITEMS } from '../data/items';
import { TRAITS, TRAIT_LIST } from '../data/traits';
import {
  BOARD_COLS,
  BOARD_ROWS,
  HexLayout,
  findNextStep,
  getHexNeighbors,
  hexDistance,
  hexToPixel,
} from './hexGrid';
import { soundEngine } from '../audio/soundEngine';

let idCounter = 1;
const nextId = (prefix: string) => `${prefix}_${idCounter++}`;

/** 計算隊伍的羈絆啟動狀態 */
export function computeActiveTraits(defIds: string[]): ActiveTraitInfo[] {
  const uniqueDefs = Array.from(new Set(defIds));
  const counts: Partial<Record<TraitId, number>> = {};

  for (const id of uniqueDefs) {
    const def = CHAMPIONS[id];
    if (!def) continue;
    for (const t of def.traits) {
      counts[t] = (counts[t] || 0) + 1;
    }
  }

  const list: ActiveTraitInfo[] = [];
  for (const def of TRAIT_LIST) {
    const count = counts[def.id] || 0;
    if (count === 0) continue;
    let activeTierIndex = -1;
    for (let i = 0; i < def.tiers.length; i++) {
      if (count >= def.tiers[i].count) activeTierIndex = i;
    }
    list.push({ def, count, activeTierIndex });
  }

  list.sort((a, b) => {
    if ((b.activeTierIndex >= 0 ? 1 : 0) !== (a.activeTierIndex >= 0 ? 1 : 0)) {
      return (b.activeTierIndex >= 0 ? 1 : 0) - (a.activeTierIndex >= 0 ? 1 : 0);
    }
    if (b.activeTierIndex !== a.activeTierIndex) return b.activeTierIndex - a.activeTierIndex;
    return b.count - a.count;
  });

  return list;
}

export interface BattleResult {
  winner: 'player' | 'enemy';
  survivingEnemyCount: number;
  damageToPlayer: number;
  duration: number;
}

export class BattleEngine {
  public units: BattleUnit[] = [];
  public projectiles: Projectile[] = [];
  public effects: VisualEffect[] = [];
  public floatingTexts: FloatingText[] = [];
  public particles: Particle[] = [];

  public elapsed = 0;
  public finished = false;
  public result: BattleResult | null = null;
  public screenShake = 0;

  private playerTraits: Map<TraitId, number> = new Map();
  private enemyTraits: Map<TraitId, number> = new Map();
  private playerAugmentKeys: Set<string> = new Set();

  // 週期計時器
  private solarisTimer = 0;
  private chronoTimer = 0;
  private voidTimer = 0;
  private regenTimer = 0;
  private sunfireTimer = 0;
  private archangelTimer = 0;
  private redemptionTimer = 0;
  private ascensionTriggered = false;

  // 普攻計數（用於電刃）
  private attackCountMap: Map<string, number> = new Map();
  private layout: HexLayout;

  constructor(layout: HexLayout) {
    this.layout = layout;
  }

  public setLayout(layout: HexLayout): void {
    this.layout = layout;
    for (const u of this.units) {
      const p = hexToPixel(u.col, u.row, layout);
      u.targetX = p.x;
      u.targetY = p.y;
    }
  }

  /** 初始化一場新戰鬥 */
  public startBattle(
    playerUnits: UnitInstance[],
    enemySpawns: EnemySpawn[],
    playerAugments: AugmentDef[],
    round: number
  ): void {
    this.units = [];
    this.projectiles = [];
    this.effects = [];
    this.floatingTexts = [];
    this.particles = [];
    this.elapsed = 0;
    this.finished = false;
    this.result = null;
    this.screenShake = 0;
    this.solarisTimer = 0;
    this.chronoTimer = 0;
    this.voidTimer = 0;
    this.regenTimer = 0;
    this.sunfireTimer = 0;
    this.archangelTimer = 0;
    this.redemptionTimer = 0;
    this.ascensionTriggered = false;
    this.attackCountMap.clear();

    this.playerAugmentKeys = new Set(playerAugments.map(a => a.effectKey));

    // 計算雙方羈絆階級
    this.playerTraits = this.buildTraitTierMap(playerUnits.map(u => u.defId));
    this.enemyTraits = this.buildTraitTierMap(enemySpawns.map(e => e.defId));

    // 生成己方單位
    for (const inst of playerUnits) {
      const col = inst.col ?? 3;
      const row = inst.row ?? 4;
      const bu = this.createBattleUnit(
        inst.uid,
        inst.defId,
        'player',
        inst.star,
        col,
        row,
        inst.items,
        false
      );
      this.units.push(bu);
    }

    // 生成敵方單位
    enemySpawns.forEach((sp, idx) => {
      const bu = this.createBattleUnit(
        `enemy_${round}_${idx}_${sp.defId}`,
        sp.defId,
        'enemy',
        sp.star,
        sp.col,
        sp.row,
        sp.items ?? [],
        !!sp.isBoss
      );
      this.units.push(bu);
    });

    // 套用開戰羈絆、裝備與聖約效果
    this.applyStartOfBattleEffects('player', this.playerTraits);
    this.applyStartOfBattleEffects('enemy', this.enemyTraits);

    // 刺客開戰瞬移至敵方後排
    this.leapAssassins();
  }

  private buildTraitTierMap(defIds: string[]): Map<TraitId, number> {
    const map = new Map<TraitId, number>();
    const active = computeActiveTraits(defIds);
    for (const info of active) {
      if (info.activeTierIndex >= 0) {
        map.set(info.def.id, info.def.tiers[info.activeTierIndex].count);
      }
    }
    return map;
  }

  private createBattleUnit(
    uid: string,
    defId: string,
    team: 'player' | 'enemy',
    star: 1 | 2 | 3,
    col: number,
    row: number,
    itemIds: string[],
    isBoss: boolean
  ): BattleUnit {
    const def = CHAMPIONS[defId] ?? CHAMPIONS.sol_recruit;
    const hpMult = star === 1 ? 1 : star === 2 ? 1.8 : 3.2;
    const adMult = star === 1 ? 1 : star === 2 ? 1.7 : 2.9;

    const pos = hexToPixel(col, row, this.layout);
    const bu: BattleUnit = {
      uid,
      defId,
      name: def.name,
      team,
      star,
      traits: [...def.traits],
      items: [...itemIds],
      isSummon: def.isSummon,
      isBoss,
      col,
      row,
      x: pos.x,
      y: pos.y,
      targetX: pos.x,
      targetY: pos.y,
      maxHp: Math.round(def.maxHp * hpMult),
      hp: Math.round(def.maxHp * hpMult),
      shield: 0,
      maxMana: def.maxMana,
      mana: def.startMana,
      attackDamage: Math.round(def.attackDamage * adMult),
      attackSpeed: def.attackSpeed,
      abilityPower: 100,
      armor: def.armor,
      magicResist: def.magicResist,
      range: def.range,
      critChance: def.critChance,
      critMultiplier: 1.5,
      dodgeChance: 0,
      lifesteal: 0,
      damageReduction: 0,
      alive: true,
      stunTimer: 0,
      burnTimer: 0,
      burnDps: 0,
      buffAsTimer: 0,
      buffAsAmount: 0,
      reviveAvailable: false,
      sylvanTriggered: false,
      attackCooldown: 0.25 + Math.random() * 0.2,
      moveCooldown: 0,
      castAnimTimer: 0,
      attackAnimTimer: 0,
      hitFlashTimer: 0,
      facing: team === 'player' ? 1 : -1,
      targetUid: null,
      damageDealt: 0,
      damageTaken: 0,
      healingDone: 0,
      kills: 0,
    };

    // 套用裝備基礎屬性
    for (const itemId of itemIds) {
      const item = ITEMS[itemId];
      if (!item) continue;
      if (item.stats.maxHp) {
        bu.maxHp += item.stats.maxHp;
        bu.hp += item.stats.maxHp;
      }
      if (item.stats.attackDamage) bu.attackDamage += item.stats.attackDamage;
      if (item.stats.attackSpeed) bu.attackSpeed += item.stats.attackSpeed;
      if (item.stats.abilityPower) bu.abilityPower += item.stats.abilityPower;
      if (item.stats.armor) bu.armor += item.stats.armor;
      if (item.stats.magicResist) bu.magicResist += item.stats.magicResist;
      if (item.stats.startMana) bu.mana = Math.min(bu.maxMana, bu.mana + item.stats.startMana);
      if (item.stats.critChance) bu.critChance += item.stats.critChance;
      if (item.stats.lifesteal) bu.lifesteal += item.stats.lifesteal;

      if (itemId === 'guardian_angel') bu.reviveAvailable = true;
      if (itemId === 'deathblade') bu.critMultiplier += 0.30;
      if (itemId === 'crownguard') bu.shield += 380;
    }

    return bu;
  }

  private applyStartOfBattleEffects(team: 'player' | 'enemy', traits: Map<TraitId, number>): void {
    const allies = this.units.filter(u => u.team === team && u.alive);

    const solarisTier = traits.get('solaris') || 0;
    const chronoTier = traits.get('chrono') || 0;
    const sylvanTier = traits.get('sylvan') || 0;
    const draconicTier = traits.get('draconic') || 0;
    const vanguardTier = traits.get('vanguard') || 0;
    const assassinTier = traits.get('assassin') || 0;
    const arcanistTier = traits.get('arcanist') || 0;
    const rangerTier = traits.get('ranger') || 0;
    const brawlerTier = traits.get('brawler') || 0;
    const mysticTier = traits.get('mystic') || 0;

    for (const u of allies) {
      // 曦光聖庭護盾
      if (solarisTier >= 6) u.shield += 750;
      else if (solarisTier >= 4 && u.traits.includes('solaris')) u.shield += 450;
      else if (solarisTier >= 2 && u.traits.includes('solaris')) u.shield += 220;

      // 星鑄機械 4 羈絆開戰回魔
      if (chronoTier >= 4) u.mana = Math.min(u.maxMana, u.mana + 30);

      // 翠影精靈閃避
      if (sylvanTier >= 4) u.dodgeChance += 0.30;
      else if (sylvanTier >= 2 && u.traits.includes('sylvan')) u.dodgeChance += 0.18;

      // 聖盾衛士
      if (vanguardTier >= 4) {
        if (u.traits.includes('vanguard')) {
          u.armor += 120;
          u.magicResist += 75;
          u.damageReduction += 0.22;
        } else {
          u.armor += 30;
        }
      } else if (vanguardTier >= 2 && u.traits.includes('vanguard')) {
        u.armor += 50;
        u.magicResist += 30;
      }

      // 星刃刺客
      if (u.traits.includes('assassin')) {
        if (assassinTier >= 4) {
          u.critChance += 0.50;
          u.critMultiplier += 0.80;
        } else if (assassinTier >= 2) {
          u.critChance += 0.25;
          u.critMultiplier += 0.35;
        }
      }

      // 秘法導師
      if (arcanistTier >= 4) {
        u.abilityPower += 60 + (u.traits.includes('arcanist') ? 70 : 0);
      } else if (arcanistTier >= 2) {
        u.abilityPower += 25 + (u.traits.includes('arcanist') ? 25 : 0);
      }

      // 逐風遊俠
      if (u.traits.includes('ranger')) {
        if (rangerTier >= 4) {
          u.attackSpeed *= 1.60;
          u.range += 1;
        } else if (rangerTier >= 2) {
          u.attackSpeed *= 1.25;
        }
      }

      // 狂戰鬥士
      if (u.traits.includes('brawler')) {
        if (brawlerTier >= 4) {
          u.maxHp += 800;
          u.hp += 800;
          u.lifesteal += 0.25;
          u.attackDamage += 25;
        } else if (brawlerTier >= 2) {
          u.maxHp += 350;
          u.hp += 350;
          u.lifesteal += 0.12;
        }
      }

      // 靈諭祭司
      if (mysticTier >= 4) u.magicResist += 95;
      else if (mysticTier >= 2) u.magicResist += 40;

      // 玩家聖約加成
      if (team === 'player') {
        if (this.playerAugmentKeys.has('equipped_stats') && u.items.length > 0) {
          u.maxHp += 240;
          u.hp += 240;
          u.attackDamage += 18;
        }
        if (this.playerAugmentKeys.has('team_lifesteal_15')) u.lifesteal += 0.15;
        if (this.playerAugmentKeys.has('team_resists_35')) {
          u.armor += 35;
          u.magicResist += 35;
        }
        if (this.playerAugmentKeys.has('spell_crit_25')) u.critChance += 0.25;
        if (this.playerAugmentKeys.has('team_mana_ap')) {
          u.mana = Math.min(u.maxMana, u.mana + 30);
          u.abilityPower += 25;
        }
        if (this.playerAugmentKeys.has('team_as_30')) {
          u.attackSpeed *= 1.30;
          u.attackDamage += 15;
        }
        if (this.playerAugmentKeys.has('team_mega_stats')) {
          u.maxHp += 450;
          u.hp += 450;
          u.attackDamage += 30;
          u.abilityPower += 35;
        }
        if (this.playerAugmentKeys.has('heal_player_and_shield')) {
          u.shield += 300;
        }
        if (this.playerAugmentKeys.has('star_resonance') && u.star === 3) {
          u.maxHp += 400;
          u.hp += 400;
        }
      }
    }

    // 燼龍氏族 4 羈絆：召喚星焰幼龍！
    if (draconicTier >= 4) {
      const spawnRow = team === 'player' ? 4 : 1;
      const occupied = this.getOccupiedSet();
      let spawnCol = 3;
      for (let c = 0; c < BOARD_COLS; c++) {
        if (!occupied.has(`${c},${spawnRow}`)) {
          spawnCol = c;
          break;
        }
      }
      const drake = this.createBattleUnit(
        nextId('drake'),
        'summon_drake',
        team,
        2,
        spawnCol,
        spawnRow,
        [],
        false
      );
      this.units.push(drake);
      this.addEffect({
        type: 'star_burst',
        x: drake.x,
        y: drake.y,
        radius: 55,
        color: '#f97316',
        life: 0.65,
        maxLife: 0.65,
      });
      this.addFloatingText(drake.x, drake.y - 30, '🐉 星焰幼龍降臨!', '#fb923c', 15);
    }
  }

  /** 星刃刺客開戰瞬移到敵方後排 */
  private leapAssassins(): void {
    const occupied = this.getOccupiedSet();
    for (const u of this.units) {
      if (!u.alive || !u.traits.includes('assassin')) continue;
      const targetRow = u.team === 'player' ? 0 : BOARD_ROWS - 1;
      let bestCol = -1;
      let bestDist = 99;
      for (let c = 0; c < BOARD_COLS; c++) {
        if (!occupied.has(`${c},${targetRow}`)) {
          const d = Math.abs(c - u.col);
          if (d < bestDist) {
            bestDist = d;
            bestCol = c;
          }
        }
      }
      if (bestCol >= 0) {
        occupied.delete(`${u.col},${u.row}`);
        u.col = bestCol;
        u.row = targetRow;
        occupied.add(`${u.col},${u.row}`);
        const p = hexToPixel(u.col, u.row, this.layout);
        this.addEffect({
          type: 'ring',
          x: u.x,
          y: u.y,
          radius: 30,
          color: '#e879f9',
          life: 0.35,
          maxLife: 0.35,
        });
        u.targetX = p.x;
        u.targetY = p.y;
        u.x = p.x;
        u.y = p.y;
        this.addEffect({
          type: 'slash',
          x: u.x,
          y: u.y,
          radius: 34,
          color: '#f43f5e',
          life: 0.35,
          maxLife: 0.35,
        });
      }
    }
  }

  private getOccupiedSet(excludeUid?: string): Set<string> {
    const set = new Set<string>();
    for (const u of this.units) {
      if (u.alive && u.uid !== excludeUid) {
        set.add(`${u.col},${u.row}`);
      }
    }
    return set;
  }

  /** 每幀更新戰鬥模擬 */
  public update(dt: number): void {
    if (this.finished) {
      this.updateVisualsOnly(dt);
      return;
    }

    this.elapsed += dt;
    this.screenShake = Math.max(0, this.screenShake - dt * 28);

    // 10 秒星界飛昇聖約
    if (!this.ascensionTriggered && this.elapsed >= 10 && this.playerAugmentKeys.has('ascension_40')) {
      this.ascensionTriggered = true;
      soundEngine.playSfx('augment');
      for (const u of this.units.filter(x => x.team === 'player' && x.alive)) {
        this.addEffect({ type: 'star_burst', x: u.x, y: u.y, radius: 42, color: '#fde047', life: 0.6, maxLife: 0.6 });
        this.addFloatingText(u.x, u.y - 26, '⚡ 飛昇 +40%', '#fde047', 13);
      }
    }

    // 週期性羈絆與裝備觸發
    this.updatePeriodicEffects(dt);

    // 更新所有存活單位
    for (const u of this.units) {
      if (!u.alive) continue;

      // 平滑位移插值
      u.x += (u.targetX - u.x) * Math.min(1, dt * 11);
      u.y += (u.targetY - u.y) * Math.min(1, dt * 11);

      u.attackAnimTimer = Math.max(0, u.attackAnimTimer - dt);
      u.castAnimTimer = Math.max(0, u.castAnimTimer - dt);
      u.hitFlashTimer = Math.max(0, u.hitFlashTimer - dt);

      // 攻速 Buff 倒數
      if (u.buffAsTimer > 0) {
        u.buffAsTimer -= dt;
        if (u.buffAsTimer <= 0) u.buffAsAmount = 0;
      }

      // 灼燒傷害
      if (u.burnTimer > 0) {
        u.burnTimer -= dt;
        const burnDmg = u.burnDps * dt;
        u.hp -= burnDmg;
        if (u.hp <= 0) {
          this.handleUnitDeath(u, null);
          continue;
        }
      }

      // 眩暈無法行動
      if (u.stunTimer > 0) {
        u.stunTimer -= dt;
        continue;
      }

      // 尋找目標
      const target = this.findNearestEnemy(u);
      if (!target) continue;
      u.targetUid = target.uid;
      u.facing = target.x >= u.x ? 1 : -1;

      // 檢查是否滿魔力施放技能
      if (u.mana >= u.maxMana) {
        u.mana = 0;
        this.castSkill(u, target);
        continue;
      }

      const dist = hexDistance({ col: u.col, row: u.row }, { col: target.col, row: target.row });
      if (dist <= u.range) {
        // 在射程內，普攻
        u.attackCooldown -= dt;
        if (u.attackCooldown <= 0) {
          // 超過 30 秒進入加時狂暴（攻速 x1.8）
          const overtimeMult = this.elapsed > 30 ? 1.8 : 1;
          const effAs = Math.min(4.5, (u.attackSpeed + u.buffAsAmount) * overtimeMult);
          u.attackCooldown = 1 / Math.max(0.25, effAs);
          this.performBasicAttack(u, target);
        }
      } else {
        // 往敵人移動一步
        u.moveCooldown -= dt;
        if (u.moveCooldown <= 0) {
          const occupied = this.getOccupiedSet(u.uid);
          const step = findNextStep({ col: u.col, row: u.row }, { col: target.col, row: target.row }, occupied);
          if (step) {
            u.col = step.col;
            u.row = step.row;
            const p = hexToPixel(step.col, step.row, this.layout);
            u.targetX = p.x;
            u.targetY = p.y;
            u.moveCooldown = 0.42;
          } else {
            u.moveCooldown = 0.2;
          }
        }
      }
    }

    // 更新投射物
    this.updateProjectiles(dt);
    this.updateVisualsOnly(dt);

    // 勝負判定
    this.checkBattleEnd();
  }

  private updatePeriodicEffects(dt: number): void {
    // 1. 每 1 秒：翠影精靈回血、靈諭祭司回魔、狂徒回血
    this.regenTimer += dt;
    if (this.regenTimer >= 1.0) {
      this.regenTimer -= 1.0;
      for (const u of this.units) {
        if (!u.alive) continue;
        const traits = u.team === 'player' ? this.playerTraits : this.enemyTraits;
        const sylvan = traits.get('sylvan') || 0;
        const mystic = traits.get('mystic') || 0;

        if (sylvan >= 4) this.healUnit(u, 60, u);
        else if (sylvan >= 2 && u.traits.includes('sylvan')) this.healUnit(u, 25, u);

        if (mystic >= 4) u.mana = Math.min(u.maxMana, u.mana + 9);
        else if (mystic >= 2) u.mana = Math.min(u.maxMana, u.mana + 4);

        if (u.items.includes('warmog')) {
          this.healUnit(u, u.maxHp * 0.025, u);
        }
      }
    }

    // 2. 每 3 秒：星鑄機械全隊超頻加速
    this.chronoTimer += dt;
    if (this.chronoTimer >= 3.0) {
      this.chronoTimer -= 3.0;
      for (const team of ['player', 'enemy'] as const) {
        const tier = (team === 'player' ? this.playerTraits : this.enemyTraits).get('chrono') || 0;
        if (tier >= 2) {
          const bonus = tier >= 4 ? 0.35 : 0.16;
          for (const u of this.units.filter(x => x.team === team && x.alive)) {
            u.attackSpeed += bonus;
            this.addEffect({ type: 'ring', x: u.x, y: u.y, radius: 26, color: '#38bdf8', life: 0.4, maxLife: 0.4 });
          }
        }
      }
    }

    // 3. 每 4 秒：曦光聖庭聖光治癒與審判 + 大天使疊法強
    this.solarisTimer += dt;
    if (this.solarisTimer >= 4.0) {
      this.solarisTimer -= 4.0;
      for (const team of ['player', 'enemy'] as const) {
        const tier = (team === 'player' ? this.playerTraits : this.enemyTraits).get('solaris') || 0;
        if (tier >= 2) {
          const healAmt = tier >= 6 ? 240 : tier >= 4 ? 130 : 60;
          const allies = this.units.filter(x => x.team === team && x.alive);
          const foes = this.units.filter(x => x.team !== team && x.alive);
          for (const a of allies) {
            this.healUnit(a, healAmt, a);
          }
          if (tier >= 4 && foes.length > 0) {
            const targets = tier >= 6 ? foes : [foes[Math.floor(Math.random() * foes.length)]];
            const dmg = tier >= 6 ? 220 : 140;
            for (const f of targets) {
              this.dealDamage(allies[0] || f, f, dmg, 'magic', false);
              this.addEffect({ type: 'beam', x: f.x, y: f.y - 120, tx: f.x, ty: f.y, radius: 18, color: '#fde047', life: 0.4, maxLife: 0.4 });
            }
          }
        }
      }
    }

    this.archangelTimer += dt;
    if (this.archangelTimer >= 4.0) {
      this.archangelTimer -= 4.0;
      for (const u of this.units) {
        if (u.alive && u.items.includes('archangel')) {
          u.abilityPower += 18;
          this.addFloatingText(u.x, u.y - 24, '+18 法強', '#38bdf8', 11);
        }
      }
    }

    // 4. 每 5 秒：虛空裂隙 + 星靈救贖
    this.voidTimer += dt;
    if (this.voidTimer >= 5.0) {
      this.voidTimer -= 5.0;
      for (const team of ['player', 'enemy'] as const) {
        const tier = (team === 'player' ? this.playerTraits : this.enemyTraits).get('void') || 0;
        if (tier >= 2) {
          const allies = this.units.filter(x => x.team === team && x.alive);
          const foes = this.units.filter(x => x.team !== team && x.alive);
          if (allies.length === 0 || foes.length === 0) continue;
          const targets = tier >= 3 ? foes : [foes[Math.floor(Math.random() * foes.length)]];
          const dmg = tier >= 3 ? 180 : 140;
          for (const f of targets) {
            this.dealDamage(allies[0], f, dmg, 'true', false);
            if (tier >= 3) f.stunTimer = Math.max(f.stunTimer, 0.7);
            this.addEffect({ type: 'void_rift', x: f.x, y: f.y, radius: 38, color: '#c084fc', life: 0.55, maxLife: 0.55 });
          }
        }
      }
    }

    this.redemptionTimer += dt;
    if (this.redemptionTimer >= 5.0) {
      this.redemptionTimer -= 5.0;
      for (const u of this.units) {
        if (!u.alive || !u.items.includes('redemption')) continue;
        const allies = this.units.filter(a => a.team === u.team && a.alive);
        for (const a of allies) {
          const d = hexDistance({ col: u.col, row: u.row }, { col: a.col, row: a.row });
          if (d <= 2) {
            const missing = Math.max(0, a.maxHp - a.hp);
            this.healUnit(a, missing * 0.18 + 60, u);
          }
        }
        this.addEffect({ type: 'heal', x: u.x, y: u.y, radius: 85, color: '#2dd4bf', life: 0.5, maxLife: 0.5 });
      }
    }

    // 5. 每 2 秒：日炎披風灼燒
    this.sunfireTimer += dt;
    if (this.sunfireTimer >= 2.0) {
      this.sunfireTimer -= 2.0;
      for (const u of this.units) {
        if (!u.alive || !u.items.includes('sunfire_cape')) continue;
        const foes = this.units.filter(
          f => f.team !== u.team && f.alive && hexDistance({ col: u.col, row: u.row }, { col: f.col, row: f.row }) <= 2
        );
        if (foes.length > 0) {
          const t = foes[Math.floor(Math.random() * foes.length)];
          t.burnTimer = Math.max(t.burnTimer, 3.0);
          t.burnDps = Math.max(t.burnDps, 42);
          this.addEffect({ type: 'ring', x: t.x, y: t.y, radius: 24, color: '#f97316', life: 0.3, maxLife: 0.3 });
        }
      }
    }
  }

  private findNearestEnemy(unit: BattleUnit): BattleUnit | null {
    let best: BattleUnit | null = null;
    let bestDist = 999;
    for (const other of this.units) {
      if (!other.alive || other.team === unit.team) continue;
      const d = hexDistance({ col: unit.col, row: unit.row }, { col: other.col, row: other.row });
      if (d < bestDist) {
        bestDist = d;
        best = other;
      }
    }
    return best;
  }

  private performBasicAttack(attacker: BattleUnit, target: BattleUnit, isBonusShot = false): void {
    attacker.attackAnimTimer = 0.22;

    // 回魔
    let manaGain = 10;
    if (attacker.items.includes('spear_shojin')) manaGain += 8;
    attacker.mana = Math.min(attacker.maxMana, attacker.mana + manaGain);

    // 鬼索疊攻速
    if (attacker.items.includes('guinsoo')) {
      attacker.attackSpeed = Math.min(4.2, attacker.attackSpeed + 0.06);
    }

    // 暴擊判定
    const isCrit = Math.random() < attacker.critChance;
    let dmg = attacker.attackDamage;

    // 幽冥深淵附帶真實傷害
    const traits = attacker.team === 'player' ? this.playerTraits : this.enemyTraits;
    const abyssal = traits.get('abyssal') || 0;
    const bonusTrue = attacker.traits.includes('abyssal') && abyssal >= 2 ? (abyssal >= 4 ? 65 : 25) : 0;

    if (attacker.range <= 1) {
      soundEngine.playSfx(isCrit ? 'crit' : 'attackMelee');
      this.dealDamage(attacker, target, dmg, 'physical', isCrit);
      if (bonusTrue > 0 && target.alive) {
        this.dealDamage(attacker, target, bonusTrue, 'true', false);
      }
      this.addEffect({
        type: 'slash',
        x: target.x,
        y: target.y,
        radius: isCrit ? 30 : 20,
        color: isCrit ? '#fbbf24' : '#e2e8f0',
        life: 0.22,
        maxLife: 0.22,
      });
    } else {
      const def = CHAMPIONS[attacker.defId];
      const isMagicProj = def?.visual.weapon === 'staff' || def?.visual.weapon === 'orb';
      soundEngine.playSfx(isMagicProj ? 'attackMagic' : 'attackRanged');
      this.projectiles.push({
        id: nextId('proj'),
        fromX: attacker.x,
        fromY: attacker.y,
        x: attacker.x,
        y: attacker.y,
        targetUid: target.uid,
        targetX: target.x,
        targetY: target.y,
        speed: 520,
        color: def?.visual.accentColor ?? '#fde047',
        radius: isCrit ? 6 : 4.5,
        damage: dmg,
        damageType: 'physical',
        isCrit,
        sourceUid: attacker.uid,
      });
    }

    // 電刃每 3 次普攻觸發連鎖閃電
    if (!isBonusShot && attacker.items.includes('statikk_shiv')) {
      const count = (this.attackCountMap.get(attacker.uid) || 0) + 1;
      this.attackCountMap.set(attacker.uid, count);
      if (count % 3 === 0) {
        const foes = this.units.filter(f => f.team !== attacker.team && f.alive).slice(0, 3);
        for (const f of foes) {
          this.dealDamage(attacker, f, 85, 'magic', false);
          this.addEffect({ type: 'beam', x: attacker.x, y: attacker.y, tx: f.x, ty: f.y, radius: 6, color: '#60a5fa', life: 0.25, maxLife: 0.25 });
        }
      }
    }

    // 逐風遊俠機率連射
    if (!isBonusShot && attacker.traits.includes('ranger')) {
      const rangerTier = traits.get('ranger') || 0;
      const procChance = rangerTier >= 4 ? 0.55 : rangerTier >= 2 ? 0.25 : 0;
      if (Math.random() < procChance) {
        setTimeout(() => {
          if (attacker.alive && target.alive && !this.finished) {
            this.performBasicAttack(attacker, target, true);
          }
        }, 110);
      }
    }
  }

  /** 施放英雄專屬主動技能 */
  private castSkill(caster: BattleUnit, primaryTarget: BattleUnit): void {
    const def = CHAMPIONS[caster.defId];
    if (!def) return;

    caster.castAnimTimer = 0.45;
    soundEngine.playSfx('skillCast');

    const basePower = def.skillPower[caster.star - 1];
    const apScale = caster.abilityPower / 100;
    const traits = caster.team === 'player' ? this.playerTraits : this.enemyTraits;
    const draconicTier = traits.get('draconic') || 0;
    const draconicBonus = caster.traits.includes('draconic')
      ? (draconicTier >= 4 ? 1.55 : draconicTier >= 2 ? 1.25 : 1)
      : 1;

    const power = Math.round(basePower * apScale * draconicBonus);
    const canSpellCrit =
      caster.traits.includes('draconic') ||
      (caster.team === 'player' && this.playerAugmentKeys.has('spell_crit_25'));
    const spellCrit = canSpellCrit && Math.random() < caster.critChance;

    const color = def.visual.accentColor;
    this.addFloatingText(caster.x, caster.y - 36, def.skillName, color, 12);

    const foes = this.units.filter(u => u.team !== caster.team && u.alive);
    const allies = this.units.filter(u => u.team === caster.team && u.alive);

    switch (def.skillType) {
      case 'single_nuke': {
        this.dealDamage(caster, primaryTarget, power, 'magic', spellCrit, true);
        this.healUnit(caster, caster.maxHp * 0.2, caster);
        this.addEffect({ type: 'star_burst', x: primaryTarget.x, y: primaryTarget.y, radius: 42, color, life: 0.45, maxLife: 0.45 });
        break;
      }

      case 'aoe_blast': {
        soundEngine.playSfx('explosion');
        this.screenShake = Math.max(this.screenShake, 5);
        this.addEffect({ type: 'ring', x: primaryTarget.x, y: primaryTarget.y, radius: 85, color, life: 0.45, maxLife: 0.45 });
        this.spawnBurstParticles(primaryTarget.x, primaryTarget.y, color, 16);
        for (const f of foes) {
          const d = hexDistance({ col: primaryTarget.col, row: primaryTarget.row }, { col: f.col, row: f.row });
          if (d <= 1) {
            this.dealDamage(caster, f, power, 'magic', spellCrit, true);
          }
        }
        if (caster.defId === 'dra_whelpguard') caster.shield += 160;
        if (caster.defId === 'aby_reaper') this.healUnit(caster, power * 0.4, caster);
        break;
      }

      case 'line_pierce': {
        soundEngine.playSfx('explosion');
        const farFoe = foes[foes.length - 1] || primaryTarget;
        this.addEffect({ type: 'beam', x: caster.x, y: caster.y, tx: farFoe.x, ty: farFoe.y, radius: 22, color, life: 0.45, maxLife: 0.45 });
        for (const f of foes.slice(0, 4)) {
          this.dealDamage(caster, f, power, 'magic', spellCrit, true);
        }
        break;
      }

      case 'shield_self': {
        soundEngine.playSfx('shield');
        const mysticMult = (traits.get('mystic') || 0) >= 4 ? 1.3 : 1;
        caster.shield += Math.round(power * mysticMult);
        this.addEffect({ type: 'shield', x: caster.x, y: caster.y, radius: 44, color, life: 0.55, maxLife: 0.55 });
        for (const f of foes) {
          if (hexDistance({ col: caster.col, row: caster.row }, { col: f.col, row: f.row }) <= 1) {
            this.dealDamage(caster, f, Math.round(power * 0.45), 'magic', spellCrit, true);
          }
        }
        break;
      }

      case 'team_heal': {
        soundEngine.playSfx('heal');
        const mysticMult = (traits.get('mystic') || 0) >= 4 ? 1.3 : 1;
        const sorted = [...allies].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
        const targets = caster.defId === 'sol_acolyte' ? sorted.slice(0, 2) : sorted;
        for (const a of targets) {
          this.healUnit(a, Math.round(power * mysticMult), caster);
          if (caster.defId === 'syl_oracle' || caster.defId === 'sol_acolyte') {
            a.shield += Math.round(power * 0.35);
          }
          this.addEffect({ type: 'heal', x: a.x, y: a.y, radius: 34, color: '#34d399', life: 0.5, maxLife: 0.5 });
        }
        break;
      }

      case 'team_shield': {
        soundEngine.playSfx('shield');
        const mysticMult = (traits.get('mystic') || 0) >= 4 ? 1.3 : 1;
        for (const a of allies) {
          a.shield += Math.round(power * mysticMult);
          a.buffAsTimer = Math.max(a.buffAsTimer, 3.5);
          a.buffAsAmount = Math.max(a.buffAsAmount, 0.35);
          this.addEffect({ type: 'shield', x: a.x, y: a.y, radius: 34, color, life: 0.5, maxLife: 0.5 });
        }
        break;
      }

      case 'assassin_strike': {
        const lowest = [...foes].sort((a, b) => a.hp - b.hp)[0] || primaryTarget;
        const dmgType = caster.defId === 'void_stalker' ? 'true' : 'physical';
        soundEngine.playSfx('crit');
        this.dealDamage(caster, lowest, power, dmgType, true, true);
        this.addEffect({ type: 'slash', x: lowest.x, y: lowest.y, radius: 44, color: '#f43f5e', life: 0.35, maxLife: 0.35 });
        this.spawnBurstParticles(lowest.x, lowest.y, '#f43f5e', 14);
        break;
      }

      case 'stun_slam': {
        soundEngine.playSfx('explosion');
        this.screenShake = Math.max(this.screenShake, 7);
        const dur = def.skillDuration ?? 1.5;
        this.addEffect({ type: 'ring', x: primaryTarget.x, y: primaryTarget.y, radius: 95, color, life: 0.5, maxLife: 0.5 });
        if (caster.defId === 'sol_judicator') caster.shield += Math.round(power * 0.7);
        for (const f of foes) {
          const d = hexDistance({ col: primaryTarget.col, row: primaryTarget.row }, { col: f.col, row: f.row });
          if (d <= 1) {
            this.dealDamage(caster, f, power, 'magic', spellCrit, true);
            f.stunTimer = Math.max(f.stunTimer, dur);
          }
        }
        break;
      }

      case 'rapid_barrage': {
        const shots = caster.defId === 'syl_marksman' ? 4 : 3;
        for (let i = 0; i < shots; i++) {
          const t = foes[i % foes.length] || primaryTarget;
          this.projectiles.push({
            id: nextId('skillproj'),
            fromX: caster.x,
            fromY: caster.y,
            x: caster.x,
            y: caster.y,
            targetUid: t.uid,
            targetX: t.x,
            targetY: t.y,
            speed: 640,
            color,
            radius: 6.5,
            damage: power,
            damageType: 'physical',
            isCrit: spellCrit,
            sourceUid: caster.uid,
            isSkill: true,
          });
        }
        break;
      }

      case 'buff_overclock': {
        caster.buffAsTimer = def.skillDuration ?? 4.0;
        caster.buffAsAmount = 0.85;
        this.dealDamage(caster, primaryTarget, power, 'physical', spellCrit, true);
        this.addEffect({ type: 'star_burst', x: caster.x, y: caster.y, radius: 48, color, life: 0.5, maxLife: 0.5 });
        break;
      }

      case 'solar_judgment': {
        // 5 費傳說：阿波羅尼亞全場聖光審判 + 全隊治療
        soundEngine.playSfx('explosion');
        soundEngine.playSfx('heal');
        this.screenShake = Math.max(this.screenShake, 12);
        for (const f of foes) {
          this.dealDamage(caster, f, power, 'magic', spellCrit, true);
          this.addEffect({ type: 'beam', x: f.x, y: f.y - 200, tx: f.x, ty: f.y, radius: 24, color: '#fde047', life: 0.65, maxLife: 0.65 });
        }
        for (const a of allies) {
          this.healUnit(a, Math.round(power * 0.55), caster);
          this.addEffect({ type: 'heal', x: a.x, y: a.y, radius: 38, color: '#fef08a', life: 0.6, maxLife: 0.6 });
        }
        break;
      }

      case 'time_freeze': {
        // 5 費傳說：克羅諾斯全場時間停滯 + 黑洞塌縮
        soundEngine.playSfx('explosion');
        this.screenShake = Math.max(this.screenShake, 12);
        const dur = def.skillDuration ?? 2.0;
        this.addEffect({ type: 'time_wave', x: caster.x, y: caster.y, radius: 360, color: '#38bdf8', life: 0.85, maxLife: 0.85 });
        for (const f of foes) {
          f.stunTimer = Math.max(f.stunTimer, dur);
          this.dealDamage(caster, f, Math.round(power * 0.5), 'magic', spellCrit, true);
          this.dealDamage(caster, f, Math.round(power * 0.5), 'true', false, true);
          this.addEffect({ type: 'void_rift', x: f.x, y: f.y, radius: 46, color: '#a855f7', life: 0.7, maxLife: 0.7 });
        }
        break;
      }

      case 'meteor_storm': {
        // 5 費傳說：奧瑞利安 / 虛空星主 召喚 6 顆流星轟炸！
        soundEngine.playSfx('explosion');
        this.screenShake = Math.max(this.screenShake, 14);
        const count = 6;
        for (let i = 0; i < count; i++) {
          const t = foes[i % foes.length];
          if (!t) break;
          this.addEffect({
            type: 'meteor',
            x: t.x + (Math.random() - 0.5) * 40,
            y: t.y + (Math.random() - 0.5) * 30,
            radius: 68,
            color: caster.isBoss ? '#c084fc' : '#f97316',
            life: 0.75,
            maxLife: 0.75,
          });
          this.spawnBurstParticles(t.x, t.y, caster.isBoss ? '#c084fc' : '#fb923c', 12);
          this.dealDamage(caster, t, power, 'magic', spellCrit, true);
          t.burnTimer = Math.max(t.burnTimer, 3.0);
          t.burnDps = Math.max(t.burnDps, 45);
        }
        break;
      }

      default:
        this.dealDamage(caster, primaryTarget, power, 'magic', spellCrit, true);
        break;
    }

    // 裝備與羈絆施法後回魔/增益
    if (caster.items.includes('blue_buff')) {
      caster.mana = Math.min(caster.maxMana, caster.mana + 25);
    }
    if (caster.items.includes('nashor_tooth')) {
      caster.buffAsTimer = Math.max(caster.buffAsTimer, 4.0);
      caster.buffAsAmount = Math.max(caster.buffAsAmount, 0.40);
    }
    if (caster.traits.includes('arcanist') && (traits.get('arcanist') || 0) >= 4) {
      caster.mana = Math.min(caster.maxMana, caster.mana + 25);
    }
  }

  private updateProjectiles(dt: number): void {
    const remaining: Projectile[] = [];
    for (const p of this.projectiles) {
      const target = this.units.find(u => u.uid === p.targetUid && u.alive);
      if (target) {
        p.targetX = target.x;
        p.targetY = target.y;
      }
      const dx = p.targetX - p.x;
      const dy = p.targetY - p.y;
      const dist = Math.hypot(dx, dy);
      const step = p.speed * dt;

      if (dist <= step + 8) {
        if (target) {
          const src = this.units.find(u => u.uid === p.sourceUid);
          if (src) {
            this.dealDamage(src, target, p.damage, p.damageType, p.isCrit, p.isSkill);
          }
        }
        this.spawnBurstParticles(p.targetX, p.targetY, p.color, 5);
      } else {
        p.x += (dx / dist) * step;
        p.y += (dy / dist) * step;
        remaining.push(p);
      }
    }
    this.projectiles = remaining;
  }

  private dealDamage(
    attacker: BattleUnit,
    target: BattleUnit,
    rawAmount: number,
    type: 'physical' | 'magic' | 'true',
    isCrit: boolean,
    isSkill = false
  ): void {
    if (!target.alive) return;

    // 閃避判定（僅普攻物理且攻擊者未裝疾射星火砲）
    if (type === 'physical' && !isSkill && !attacker.items.includes('rapid_firecannon')) {
      if (Math.random() < target.dodgeChance) {
        this.addFloatingText(target.x, target.y - 20, '閃避', '#34d399', 12);
        return;
      }
    }

    let dmg = rawAmount;

    // 暴擊（棘刺反傷鎧免疫額外暴擊傷害）
    if (isCrit && !target.items.includes('bramble_vest')) {
      dmg *= attacker.critMultiplier;
    }

    // 弑神巨刃
    if (attacker.items.includes('giant_slayer') && target.maxHp >= 1500) {
      dmg *= 1.28;
    }

    // 聖約增傷：星界飛昇 / 星階共鳴
    if (attacker.team === 'player') {
      if (this.ascensionTriggered) dmg *= 1.40;
      if (this.playerAugmentKeys.has('star_resonance')) {
        if (attacker.star === 2) dmg *= 1.20;
        if (attacker.star === 3) dmg *= 1.50;
      }
    }

    // 虛空行者雙抗穿透
    const attackerTraits = attacker.team === 'player' ? this.playerTraits : this.enemyTraits;
    const voidTier = attackerTraits.get('void') || 0;
    const pen = attacker.traits.includes('void') ? (voidTier >= 3 ? 0.75 : voidTier >= 2 ? 0.40 : 0) : 0;

    if (type === 'physical') {
      const effArmor = target.armor * (1 - pen);
      dmg *= 100 / (100 + Math.max(0, effArmor));
    } else if (type === 'magic') {
      const effMr = target.magicResist * (1 - pen);
      dmg *= 100 / (100 + Math.max(0, effMr));
    }

    // 全傷害減免
    dmg *= 1 - Math.min(0.65, target.damageReduction);
    const finalDmg = Math.max(1, Math.round(dmg));

    // 先扣護盾再扣血量
    let remainingDmg = finalDmg;
    if (target.shield > 0) {
      const absorbed = Math.min(target.shield, remainingDmg);
      target.shield -= absorbed;
      remainingDmg -= absorbed;
    }
    target.hp -= remainingDmg;
    target.hitFlashTimer = 0.12;

    // 受擊回魔
    target.mana = Math.min(target.maxMana, target.mana + Math.min(12, 3 + finalDmg * 0.025));

    // 統計數據
    attacker.damageDealt += finalDmg;
    target.damageTaken += finalDmg;

    // 飄浮傷害字
    const txtColor =
      type === 'true' ? '#e2e8f0' : isCrit ? '#fbbf24' : type === 'magic' ? '#a78bfa' : '#f87171';
    this.addFloatingText(
      target.x + (Math.random() - 0.5) * 16,
      target.y - 18,
      isCrit ? `${finalDmg}!` : `${finalDmg}`,
      txtColor,
      isCrit ? 16 : 12
    );

    // 吸血與科技槍
    if (attacker.lifesteal > 0 && attacker.alive) {
      const vamp = Math.round(finalDmg * attacker.lifesteal);
      this.healUnit(attacker, vamp, attacker, false);
      if (attacker.items.includes('hextech_gunblade')) {
        const lowestAlly = this.units
          .filter(u => u.team === attacker.team && u.alive)
          .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
        if (lowestAlly && lowestAlly.uid !== attacker.uid) {
          this.healUnit(lowestAlly, Math.round(vamp * 0.7), attacker, false);
        }
      }
    }

    // 燼炎秘典 / 燼龍技能灼燒
    if (isSkill && (attacker.items.includes('morello') || (attacker.traits.includes('draconic') && (attackerTraits.get('draconic') || 0) >= 2))) {
      target.burnTimer = Math.max(target.burnTimer, 3.5);
      target.burnDps = Math.max(target.burnDps, attacker.items.includes('morello') ? 45 : 35);
    }

    // 棘刺反傷鎧
    if (target.items.includes('bramble_vest') && attacker.alive && attacker.uid !== target.uid && type === 'physical') {
      attacker.hp -= 28;
      target.damageDealt += 28;
      if (attacker.hp <= 0) this.handleUnitDeath(attacker, target);
    }

    // 低血量觸發：翠影精靈庇護 / 飲血劍護盾
    if (target.alive && target.hp > 0 && target.hp / target.maxHp <= 0.4) {
      if (!target.sylvanTriggered) {
        const tTraits = target.team === 'player' ? this.playerTraits : this.enemyTraits;
        const sylvan = tTraits.get('sylvan') || 0;
        if (sylvan >= 4) {
          target.sylvanTriggered = true;
          target.shield += 480;
          target.buffAsTimer = Math.max(target.buffAsTimer, 4);
          target.buffAsAmount = Math.max(target.buffAsAmount, 0.35);
          this.addEffect({ type: 'shield', x: target.x, y: target.y, radius: 36, color: '#34d399', life: 0.45, maxLife: 0.45 });
        } else if (target.items.includes('bloodthirster')) {
          target.sylvanTriggered = true;
          target.shield += Math.round(target.maxHp * 0.30);
          this.addEffect({ type: 'shield', x: target.x, y: target.y, radius: 36, color: '#f43f5e', life: 0.45, maxLife: 0.45 });
        }
      }
    }

    if (target.hp <= 0) {
      this.handleUnitDeath(target, attacker);
    }
  }

  private healUnit(target: BattleUnit, amount: number, source: BattleUnit, showText = true): void {
    if (!target.alive || amount <= 0) return;
    const actual = Math.min(target.maxHp - target.hp, Math.round(amount));
    if (actual <= 0) return;
    target.hp += actual;
    source.healingDone += actual;
    if (showText && actual >= 25) {
      this.addFloatingText(target.x, target.y - 24, `+${actual}`, '#4ade80', 11);
    }
  }

  private handleUnitDeath(victim: BattleUnit, killer: BattleUnit | null): void {
    if (!victim.alive) return;

    // 不滅星翼（守護天使）復活！
    if (victim.reviveAvailable) {
      victim.reviveAvailable = false;
      victim.hp = Math.round(victim.maxHp * 0.55);
      victim.stunTimer = 0;
      victim.burnTimer = 0;
      soundEngine.playSfx('starUp');
      this.addEffect({ type: 'star_burst', x: victim.x, y: victim.y, radius: 55, color: '#fde047', life: 0.65, maxLife: 0.65 });
      this.addFloatingText(victim.x, victim.y - 30, '🪽 星翼復甦!', '#fde047', 14);
      return;
    }

    victim.alive = false;
    victim.hp = 0;
    soundEngine.playSfx('death');
    this.spawnBurstParticles(victim.x, victim.y, victim.team === 'player' ? '#38bdf8' : '#f43f5e', 18);

    if (killer && killer.alive) {
      killer.kills += 1;
      if (killer.items.includes('deathblade')) killer.attackDamage += 10;

      // 幽冥深淵擊殺回復
      const kTraits = killer.team === 'player' ? this.playerTraits : this.enemyTraits;
      const abyssal = kTraits.get('abyssal') || 0;
      if (killer.traits.includes('abyssal') && abyssal >= 2) {
        this.healUnit(killer, killer.maxHp * (abyssal >= 4 ? 0.35 : 0.18), killer);
        if (abyssal >= 4) {
          killer.mana = Math.min(killer.maxMana, killer.mana + 45);
          killer.attackDamage = Math.round(killer.attackDamage * 1.15);
        }
      }
    }
  }

  private checkBattleEnd(): void {
    const alivePlayers = this.units.filter(u => u.team === 'player' && u.alive);
    const aliveEnemies = this.units.filter(u => u.team === 'enemy' && u.alive);

    if (alivePlayers.length === 0 || aliveEnemies.length === 0 || this.elapsed >= 55) {
      this.finished = true;
      const playerWon = aliveEnemies.length === 0 && alivePlayers.length > 0;
      const survivingEnemyCount = aliveEnemies.length;
      const damageToPlayer = playerWon ? 0 : Math.min(28, 4 + survivingEnemyCount * 3);

      this.result = {
        winner: playerWon ? 'player' : 'enemy',
        survivingEnemyCount,
        damageToPlayer,
        duration: this.elapsed,
      };
    }
  }

  private updateVisualsOnly(dt: number): void {
    this.effects = this.effects.filter(e => {
      e.life -= dt;
      return e.life > 0;
    });
    this.floatingTexts = this.floatingTexts.filter(t => {
      t.y += t.vy * dt;
      t.life -= dt;
      return t.life > 0;
    });
    this.particles = this.particles.filter(p => {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      p.life -= dt;
      return p.life > 0;
    });
  }

  public addEffect(eff: Omit<VisualEffect, 'id'>): void {
    this.effects.push({ ...eff, id: nextId('eff') });
  }

  public addFloatingText(x: number, y: number, text: string, color: string, size: number): void {
    this.floatingTexts.push({
      id: nextId('ft'),
      x,
      y,
      vy: -36,
      text,
      color,
      size,
      life: 0.9,
      maxLife: 0.9,
    });
  }

  public spawnBurstParticles(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 40 + Math.random() * 140;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 2 + Math.random() * 3.5,
        color,
        life: 0.35 + Math.random() * 0.35,
        maxLife: 0.7,
      });
    }
  }
}
