/**
 * 星殞弈界：紀元聖約 — 核心型別定義
 */

export type TraitId =
  // 6 大陣營 (Origins)
  | 'solaris'   // 曦光聖庭
  | 'abyssal'   // 幽冥深淵
  | 'chrono'    // 星鑄機械
  | 'sylvan'    // 翠影精靈
  | 'draconic'  // 燼龍氏族
  | 'void'      // 虛空行者
  // 6 大職業 (Classes)
  | 'vanguard'  // 聖盾衛士
  | 'assassin'  // 星刃刺客
  | 'arcanist'  // 秘法導師
  | 'ranger'    // 逐風遊俠
  | 'brawler'   // 狂戰鬥士
  | 'mystic';   // 靈諭祭司

export type TraitCategory = 'origin' | 'class';

export interface TraitTier {
  count: number;
  label: string;
  description: string;
}

export interface TraitDef {
  id: TraitId;
  name: string;
  enName: string;
  category: TraitCategory;
  icon: string;
  color: string;
  summary: string;
  lore: string;
  tiers: TraitTier[];
}

export type SkillType =
  | 'single_nuke'       // 單體爆發
  | 'aoe_blast'         // 目標周圍範圍轟炸
  | 'line_pierce'       // 直線貫穿衝擊
  | 'shield_self'       // 自我高額護盾 + 反傷/嘲諷
  | 'team_heal'         // 團隊治療與增益
  | 'team_shield'       // 全隊護盾
  | 'assassin_strike'   // 突襲最低血量敵人 + 暴擊
  | 'stun_slam'         // 範圍重擊 + 眩暈
  | 'rapid_barrage'     // 連續多重射擊
  | 'buff_overclock'    // 攻速/攻擊力狂暴強化
  | 'summon_minion'     // 召喚單位助戰
  | 'meteor_storm'      // 全場流星轟炸（傳說）
  | 'time_freeze'       // 時間停滯 + 黑洞引爆（傳說）
  | 'solar_judgment';   // 全場聖光審判 + 治療友軍（傳說）

export interface ChampionVisual {
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  weapon: 'sword' | 'staff' | 'bow' | 'dagger' | 'shield' | 'cannon' | 'scythe' | 'orb' | 'halberd' | 'claws';
  emblem: string;
  silhouette: 'knight' | 'mage' | 'archer' | 'assassin' | 'golem' | 'dragon' | 'angel' | 'spirit';
}

export interface ChampionDef {
  id: string;
  name: string;
  title: string;
  cost: 1 | 2 | 3 | 4 | 5;
  traits: TraitId[];
  maxHp: number;
  attackDamage: number;
  attackSpeed: number; // 次/秒
  armor: number;
  magicResist: number;
  range: number;       // 六角格距離 (1 = 近戰, 2-5 = 遠程)
  maxMana: number;
  startMana: number;
  critChance: number;
  skillName: string;
  skillType: SkillType;
  skillDesc: string;
  skillPower: [number, number, number]; // 1星, 2星, 3星數值
  skillDuration?: number;
  lore: string;
  quote: string;
  visual: ChampionVisual;
  isSummon?: boolean;
  isMonster?: boolean;
}

export type ItemStatKey =
  | 'attackDamage'
  | 'attackSpeed'
  | 'abilityPower'
  | 'armor'
  | 'magicResist'
  | 'maxHp'
  | 'startMana'
  | 'critChance'
  | 'lifesteal';

export interface ItemDef {
  id: string;
  name: string;
  icon: string;
  isComponent: boolean;
  recipe?: [string, string]; // 兩件散件的 id
  stats: Partial<Record<ItemStatKey, number>>;
  passiveName?: string;
  passiveDesc?: string;
  color: string;
}

export type AugmentTier = 'silver' | 'gold' | 'prismatic';

export interface AugmentDef {
  id: string;
  name: string;
  tier: AugmentTier;
  icon: string;
  description: string;
  effectKey: string;
}

export interface UnitInstance {
  uid: string;
  defId: string;
  star: 1 | 2 | 3;
  items: string[]; // ItemDef id 陣列，最多 3 件
  location: 'bench' | 'board';
  benchIndex?: number; // 0..8
  col?: number;        // 0..6
  row?: number;        // 3..5 (己方半場)
}

export interface HexCoord {
  col: number;
  row: number;
}

export interface BattleUnit {
  uid: string;
  defId: string;
  name: string;
  team: 'player' | 'enemy';
  star: 1 | 2 | 3;
  traits: TraitId[];
  items: string[];
  isSummon?: boolean;
  isBoss?: boolean;

  // 座標（六角格 + 平滑像素位置）
  col: number;
  row: number;
  x: number;
  y: number;
  targetX: number;
  targetY: number;

  // 戰鬥數值
  maxHp: number;
  hp: number;
  shield: number;
  maxMana: number;
  mana: number;
  attackDamage: number;
  attackSpeed: number;
  abilityPower: number;
  armor: number;
  magicResist: number;
  range: number;
  critChance: number;
  critMultiplier: number;
  dodgeChance: number;
  lifesteal: number;
  damageReduction: number;

  // 狀態控制
  alive: boolean;
  stunTimer: number;
  burnTimer: number;
  burnDps: number;
  buffAsTimer: number;
  buffAsAmount: number;
  reviveAvailable: boolean; // 守護天使
  sylvanTriggered: boolean; // 翠影低血庇護

  // 動作計時
  attackCooldown: number;
  moveCooldown: number;
  castAnimTimer: number;
  attackAnimTimer: number;
  hitFlashTimer: number;
  facing: number; // 1 右, -1 左
  targetUid: string | null;

  // 統計
  damageDealt: number;
  damageTaken: number;
  healingDone: number;
  kills: number;
}

export interface Projectile {
  id: string;
  fromX: number;
  fromY: number;
  x: number;
  y: number;
  targetUid: string;
  targetX: number;
  targetY: number;
  speed: number;
  color: string;
  radius: number;
  damage: number;
  damageType: 'physical' | 'magic' | 'true';
  isCrit: boolean;
  sourceUid: string;
  onHitSplash?: number;
  onHitStun?: number;
  isSkill?: boolean;
}

export interface VisualEffect {
  id: string;
  type: 'ring' | 'beam' | 'slash' | 'meteor' | 'heal' | 'shield' | 'star_burst' | 'void_rift' | 'time_wave';
  x: number;
  y: number;
  tx?: number;
  ty?: number;
  radius: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface FloatingText {
  id: string;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  size: number;
  life: number;
  maxLife: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface EnemySpawn {
  defId: string;
  star: 1 | 2 | 3;
  col: number;
  row: number; // 0..2 (敵方半場)
  items?: string[];
  isBoss?: boolean;
}

export interface StageDef {
  round: number;
  chapter: number;
  chapterTitle: string;
  stageCode: string; // e.g. "1-1"
  name: string;
  type: 'pve' | 'pvp' | 'boss';
  storyTitle?: string;
  storyText?: string;
  enemyName: string;
  enemyQuote: string;
  enemies: EnemySpawn[];
  rewardGold: number;
  rewardItems: number; // 掉落裝備散件數量
}

export type GamePhase = 'title' | 'prep' | 'battle' | 'round_end' | 'augment_pick' | 'victory' | 'defeat';

export interface ActiveTraitInfo {
  def: TraitDef;
  count: number;
  activeTierIndex: number; // -1 表示尚未啟動
}
