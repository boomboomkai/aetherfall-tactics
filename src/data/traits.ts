import { TraitDef, TraitId } from '../types';

/**
 * 12 種羈絆定義：6 大陣營 (Origins) + 6 大職業 (Classes)
 */
export const TRAITS: Record<TraitId, TraitDef> = {
  // ===== 6 大陣營 (Origins) =====
  solaris: {
    id: 'solaris',
    name: '曦光聖庭',
    enName: 'Solaris',
    category: 'origin',
    icon: '☀️',
    color: '#fbbf24',
    summary: '開戰獲得聖光護盾，每 4 秒降下晨曦微光治癒己方並灼燒敵軍。',
    lore: '盤踞於高天「日曜浮島」的神權教團，堅信唯有純粹星輝能重鑄崩裂的紀元。',
    tiers: [
      { count: 2, label: '2', description: '曦光單位開戰獲得 220 護盾；每 4 秒全隊回復 60 生命。' },
      { count: 4, label: '4', description: '曦光單位開戰獲得 450 護盾；每 4 秒全隊回復 130 生命並對隨機敵人造成 140 魔法傷害。' },
      { count: 6, label: '6', description: '全體友軍開戰獲得 750 護盾；每 4 秒回復 240 生命並降下聖光對所有敵人造成 220 魔法傷害。' },
    ],
  },
  abyssal: {
    id: 'abyssal',
    name: '幽冥深淵',
    enName: 'Abyssal',
    category: 'origin',
    icon: '🌑',
    color: '#a855f7',
    summary: '普攻附帶額外蝕魂真實傷害，參與擊殺時回復生命與魔力。',
    lore: '墜落星海最底層的永夜裂谷，被遺忘的冥魂在此締結以痛楚換取力量的契約。',
    tiers: [
      { count: 2, label: '2', description: '幽冥單位普攻附帶 25 真實傷害，擊殺回復 18% 最大生命。' },
      { count: 4, label: '4', description: '幽冥單位普攻附帶 65 真實傷害，擊殺回復 35% 最大生命、45 魔力並永久提升 15% 攻擊力。' },
    ],
  },
  chrono: {
    id: 'chrono',
    name: '星鑄機械',
    enName: 'Chrono',
    category: 'origin',
    icon: '⚙️',
    color: '#38bdf8',
    summary: '全體友軍獲得攻速加成，且戰鬥中每 3 秒觸發「齒輪超頻」再次加速。',
    lore: '由發條與星核驅動的精密城邦，工匠們企圖以齒輪鎖定流逝的時間。',
    tiers: [
      { count: 2, label: '2', description: '全隊每 3 秒獲得 +18% 攻速（可疊加）。' },
      { count: 4, label: '4', description: '全隊每 3 秒獲得 +40% 攻速，所有單位開戰立即回復 30 魔力。' },
    ],
  },
  sylvan: {
    id: 'sylvan',
    name: '翠影精靈',
    enName: 'Sylvan',
    category: 'origin',
    icon: '🌿',
    color: '#34d399',
    summary: '獲得閃避與持續生命再生，生命首次低於 40% 時觸發「古樹庇護」。',
    lore: '在世界樹殘枝上延續古老血脈的森林守望者，能聽見星塵與葉脈的低語。',
    tiers: [
      { count: 2, label: '2', description: '翠影單位 +18% 閃避、每秒回復 25 生命。' },
      { count: 4, label: '4', description: '全隊 +30% 閃避、每秒回復 60 生命，低血時獲得 480 護盾與 35% 攻速。' },
    ],
  },
  draconic: {
    id: 'draconic',
    name: '燼龍氏族',
    enName: 'Draconic',
    category: 'origin',
    icon: '🔥',
    color: '#f97316',
    summary: '技能可暴擊並附加灼燒；高階羈絆將在開戰時召喚「星焰幼龍」助戰！',
    lore: '誕生於恆星餘燼中的古老龍裔，體內流淌著足以焚盡星盤的熾熱龍息。',
    tiers: [
      { count: 2, label: '2', description: '燼龍單位技能傷害 +25% 且附帶 3 秒灼燒（每秒 35 魔法傷害）。' },
      { count: 4, label: '4', description: '燼龍單位技能傷害 +55% 並召喚 1 隻強大的「星焰幼龍」一同作戰！' },
    ],
  },
  void: {
    id: 'void',
    name: '虛空行者',
    enName: 'Void',
    category: 'origin',
    icon: '🌌',
    color: '#c084fc',
    summary: '傷害穿透敵方雙抗，且每 5 秒在戰場中央撕開虛空裂隙造成範圍真實傷害。',
    lore: '從紀元縫隙滲入現實的異界觀測者，視萬物規則為可隨意重寫的棋局。',
    tiers: [
      { count: 2, label: '2', description: '虛空單位無視 40% 護甲與魔抗；每 5 秒對隨機敵人造成 140 真實傷害。' },
      { count: 3, label: '3', description: '虛空單位無視 75% 護甲與魔抗；每 5 秒對全場敵人造成 180 真實傷害並微幅暈眩。' },
    ],
  },

  // ===== 6 大職業 (Classes) =====
  vanguard: {
    id: 'vanguard',
    name: '聖盾衛士',
    enName: 'Vanguard',
    category: 'class',
    icon: '🛡️',
    color: '#94a3b8',
    summary: '大幅強化物理護甲、魔抗與傷害減免，牢牢守住前線。',
    lore: '身披星鐵重甲的盾牆騎士，立誓絕不讓敵刃越過陣線半步。',
    tiers: [
      { count: 2, label: '2', description: '聖盾衛士 +50 護甲、+30 魔抗。' },
      { count: 4, label: '4', description: '聖盾衛士 +120 護甲、+75 魔抗、22% 傷害減免，全隊額外 +30 護甲。' },
    ],
  },
  assassin: {
    id: 'assassin',
    name: '星刃刺客',
    enName: 'Assassin',
    category: 'class',
    icon: '🗡️',
    color: '#f43f5e',
    summary: '開戰瞬間躍遷至敵陣後排，獲得高額暴擊率與暴擊傷害。',
    lore: '穿梭於星影夾縫的無聲獵手，專精於瞬息之間瓦解敵方核心。',
    tiers: [
      { count: 2, label: '2', description: '星刃刺客 +25% 暴擊率、+35% 暴擊傷害。' },
      { count: 4, label: '4', description: '星刃刺客 +50% 暴擊率、+80% 暴擊傷害，首次攻擊必暴擊！' },
    ],
  },
  arcanist: {
    id: 'arcanist',
    name: '秘法導師',
    enName: 'Arcanist',
    category: 'class',
    icon: '✨',
    color: '#6366f1',
    summary: '大幅提升全隊法術強度，秘法導師獲得額外爆發力與施法回魔。',
    lore: '解讀星辰幾何的奧術學者，能將純粹星輝編織成毀滅性禁咒。',
    tiers: [
      { count: 2, label: '2', description: '全隊 +25% 法術強度，秘法導師額外 +25% 法強。' },
      { count: 4, label: '4', description: '全隊 +60% 法術強度，秘法導師額外 +70% 法強且施法後回復 25 魔力。' },
    ],
  },
  ranger: {
    id: 'ranger',
    name: '逐風遊俠',
    enName: 'Ranger',
    category: 'class',
    icon: '🏹',
    color: '#22c55e',
    summary: '提升攻擊速度，且普攻有機率追加額外連射箭矢。',
    lore: '以星風為弦的百步穿楊者，箭雨所至之處無物可存。',
    tiers: [
      { count: 2, label: '2', description: '逐風遊俠 +25% 攻速，25% 機率觸發額外一擊。' },
      { count: 4, label: '4', description: '逐風遊俠 +60% 攻速，55% 機率觸發額外一擊並 +1 射程。' },
    ],
  },
  brawler: {
    id: 'brawler',
    name: '狂戰鬥士',
    enName: 'Brawler',
    category: 'class',
    icon: '🪓',
    color: '#ef4444',
    summary: '獲得巨額最大生命值加成與物理吸血，越戰越勇。',
    lore: '崇尚極致肉體與戰意的鐵血勇士，以鮮血與咆哮主宰近身搏殺。',
    tiers: [
      { count: 2, label: '2', description: '狂戰鬥士 +350 最大生命值、+12% 吸血。' },
      { count: 4, label: '4', description: '狂戰鬥士 +800 最大生命值、+25% 吸血、+25 攻擊力。' },
    ],
  },
  mystic: {
    id: 'mystic',
    name: '靈諭祭司',
    enName: 'Mystic',
    category: 'class',
    icon: '🔮',
    color: '#2dd4bf',
    summary: '為全體友軍提供高額魔抗與持續魔力回復，增強續航力。',
    lore: '傾聽星靈神諭的祝禱者，能以柔和靈能撫平創傷並抵禦魔咒。',
    tiers: [
      { count: 2, label: '2', description: '全隊 +40 魔抗，每秒額外回復 4 魔力。' },
      { count: 4, label: '4', description: '全隊 +95 魔抗，每秒額外回復 9 魔力，治療與護盾效果 +30%。' },
    ],
  },
};

export const TRAIT_LIST: TraitDef[] = Object.values(TRAITS);
