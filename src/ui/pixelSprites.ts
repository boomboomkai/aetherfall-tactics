import { CHAMPIONS } from '../data/champions';
import { ChampionDef } from '../types';

/**
 * 16x16 具象化奇幻點陣角色精靈生成與快取引擎
 * 支援 28 位英雄/魔物的獨特剪影、頭飾、披風/羽翼、手持武器與雙幀呼吸動畫！
 */

// 角色外型模板（16x16 字元網格）
// 字元色票代號：
// '.' = 透明
// 'O' = 深色外輪廓 (Outline)
// 'S' = 膚色 / 臉部主色 (Skin/Face)
// 'E' = 發光眼瞳 (Eye)
// 'P' = 主色裝甲 / 袍服 (Primary)
// 'D' = 主色暗部陰影 (Dark Primary)
// 'L' = 副色布料 / 內襯 / 羽翼 (Secondary/Light)
// 'A' = 點綴亮色 / 寶石 / 頭飾 / 武器刃 (Accent)
// 'W' = 武器金屬/木柄 (Weapon Handle/Steel)
// 'H' = 頭髮 / 頭盔頂飾 (Hair/Helm)
// 'B' = 靴子 / 褲子 (Boots)

const TEMPLATES: Record<ChampionDef['visual']['silhouette'], [string[], string[]]> = {
  // 重甲騎士（頭盔羽毛 + 盔甲 + 披風）
  knight: [
    [
      '.......AA.......',
      '......AAAA......',
      '.....OHHHHO.....',
      '....OHHHHHO.....',
      '....OPLLLPO.....',
      '....OPOEOPO.....',
      '.....OOOOO......',
      '...OOPPPPOO.....',
      '..OPPAPPPAPO....',
      '..OPPPPPPPPO....',
      '..ODOPPPPDDO....',
      '...OODPPDOO.....',
      '....OBO.OBO.....',
      '....OBO.OBO.....',
      '...OOBO.OBOO....',
      '................',
    ],
    [
      '................',
      '.......AA.......',
      '......AAAA......',
      '.....OHHHHO.....',
      '....OHHHHHO.....',
      '....OPLLLPO.....',
      '....OPOEOPO.....',
      '...OOPPPPOO.....',
      '..OPPAPPPAPO....',
      '..OPPPPPPPPO....',
      '..ODOPPPPDDO....',
      '...OODPPDOO.....',
      '....OBO.OBO.....',
      '...OOBO.OBOO....',
      '................',
      '................',
    ],
  ],

  // 秘法導師（尖頂法師帽 / 皇冠 + 飄逸法袍）
  mage: [
    [
      '.......AA.......',
      '......OPO.......',
      '.....OPPPO......',
      '....OPPPPPO.....',
      '...OAAAAAAAO....',
      '....OSSSSSO.....',
      '....OSEOESO.....',
      '.....OOOOO......',
      '...OOPAPPOO.....',
      '..OPPPAPPPPO....',
      '..OPPPAPPPPO....',
      '..ODPPAPPPDO....',
      '..ODPPPPPPDO....',
      '...OODPPDOO.....',
      '....OO..OO......',
      '................',
    ],
    [
      '................',
      '.......AA.......',
      '......OPO.......',
      '.....OPPPO......',
      '....OPPPPPO.....',
      '...OAAAAAAAO....',
      '....OSSSSSO.....',
      '....OSEOESO.....',
      '...OOPAPPOO.....',
      '..OPPPAPPPPO....',
      '..OPPPAPPPPO....',
      '..ODPPAPPPDO....',
      '..ODPPPPPPDO....',
      '...OODPPDOO.....',
      '....OO..OO......',
      '................',
    ],
  ],

  // 逐風遊俠（精靈兜帽 / 髮束 + 輕甲披風）
  archer: [
    [
      '......OOOO......',
      '.....OHHHHO.....',
      '....OHPPPPHO....',
      '....OHSSSHO.....',
      '....OSEOESO.....',
      '.....OSSSSO.....',
      '...OOPPPPOO.....',
      '..OLPPAPPPPO....',
      '..OLPPPPPPPO....',
      '..OLODPPDPOO....',
      '...OOBPPBOO.....',
      '....OBO.OBO.....',
      '....OBO.OBO.....',
      '...OOBO.OBOO....',
      '................',
      '................',
    ],
    [
      '................',
      '......OOOO......',
      '.....OHHHHO.....',
      '....OHPPPPHO....',
      '....OHSSSHO.....',
      '....OSEOESO.....',
      '...OOPPPPOO.....',
      '..OLPPAPPPPO....',
      '..OLPPPPPPPO....',
      '..OLODPPDPOO....',
      '...OOBPPBOO.....',
      '....OBO.OBO.....',
      '...OOBO.OBOO....',
      '................',
      '................',
      '................',
    ],
  ],

  // 星刃刺客（暗影兜帽 + 蒙面發光雙眼 + 圍巾）
  assassin: [
    [
      '.....OOOOOO.....',
      '....OPPPPPPO....',
      '...OPDDDDDPO....',
      '...OPDOEDOPO....',
      '...OPDDDDDPO....',
      '....OAAAAAO.....',
      '...OOPPPPOO.....',
      '..ODPPAPPPDO....',
      '..ODPPPPPPDO....',
      '...ODPPDPDO.....',
      '...OOBOOBOO.....',
      '...OBO..OBO.....',
      '..OOBO..OBOO....',
      '................',
      '................',
      '................',
    ],
    [
      '................',
      '.....OOOOOO.....',
      '....OPPPPPPO....',
      '...OPDDDDDPO....',
      '...OPDOEDOPO....',
      '...OPDDDDDPO....',
      '....OAAAAAO.....',
      '...OOPPPPOO.....',
      '..ODPPAPPPDO....',
      '..ODPPPPPPDO....',
      '...OOBOOBOO.....',
      '..OOBO..OBOO....',
      '................',
      '................',
      '................',
      '................',
    ],
  ],

  // 星鑄巨像（方正重型機甲 + 發光能量核心）
  golem: [
    [
      '....OOOOOOOO....',
      '...OPPPPPPPPO...',
      '...OPAAEEAA PO..'.replace(' ', ''),
      '...OPPPPPPPPO...',
      '..OOPDDDDDPOO...',
      '.OPPPPLLLLPPPPO.',
      '.OPPPPAEAAPPPPO.',
      '.OPPPPLLLLPPPPO.',
      '.ODPPDDDDDDPPDO.',
      '..OODPPPPPPDOO..',
      '...OPPP..PPPO...',
      '...ODPO..OPDO...',
      '...OBBO..OBBO...',
      '..OOBBO..OBBOO..',
      '................',
      '................',
    ],
    [
      '................',
      '....OOOOOOOO....',
      '...OPPPPPPPPO...',
      '...OPAAEEAAPO...',
      '...OPPPPPPPPO...',
      '..OOPDDDDDPOO...',
      '.OPPPPLLLLPPPPO.',
      '.OPPPPAEAAPPPPO.',
      '.OPPPPLLLLPPPPO.',
      '.ODPPDDDDDDPPDO.',
      '..OODPPPPPPDOO..',
      '...OPPP..PPPO...',
      '...OBBO..OBBO...',
      '..OOBBO..OBBOO..',
      '................',
      '................',
    ],
  ],

  // 燼龍 / 星龍（雙龍角 + 展開龍翼 + 龍尾）
  dragon: [
    [
      '...OA......AO...',
      '...OAO....OAO...',
      '....OPOOOOOPO...',
      '..O.OPPPPPPO.O..',
      '.OLOOPOEEOPOOLO.',
      'OLPPLOPPPPOLPPLO',
      'OLPPPOPAAPOPPPPO',
      '.OLPPOPPPPOPPLO.',
      '..OO.OPPPPO.OO..',
      '....OPPAAPPO....',
      '....ODPPPPDO....',
      '...OOBO..OBOO...',
      '...OBO....OBO...',
      '..OOBO....OBOO..',
      '................',
      '................',
    ],
    [
      '................',
      '...OA......AO...',
      '...OAO....OAO...',
      '.O..OPOOOOOPO..O',
      'OLO.OPPPPPPO.OLO',
      'OLPPLPOEEOPOLPPL',
      '.OLPPOPPPPOPPLO.',
      '..OLPOPAAPOPO...',
      '....OPPPPPPO....',
      '....OPPAAPPO....',
      '....ODPPPPDO....',
      '...OOBO..OBOO...',
      '..OOBO....OBOO..',
      '................',
      '................',
      '................',
    ],
  ],

  // 天使 / 太陽神（神聖光環 + 展開聖翼 + 華貴戰袍）
  angel: [
    [
      '.....AAAAAA.....',
      '....A......A....',
      '.....OHHHHO.....',
      '.OO..OSSSSO..OO.',
      'OLLO.OSEESO.OLLO',
      'OLLLOOOOOOOOLLLO',
      'OLLLLOPPPPOLLLL0'.replace('0', 'O'),
      '.OLLLOPAAPLLLLO.',
      '..OO.OPPPPO.OO..',
      '....OPPAAPPO....',
      '....OPPPPPPO....',
      '....ODPPPPDO....',
      '....OLPPPPPO....',
      '.....OO..OO.....',
      '................',
      '................',
    ],
    [
      '................',
      '.....AAAAAA.....',
      '....A......A....',
      '.OO..OHHHHO..OO.',
      'OLLO.OSSSSO.OLLO',
      'OLLLOOSEESOOLLLO',
      '.OLLLLOOOOLLLL0.'.replace('0', 'O'),
      '..OLLOPPPPOLLO..',
      '....OPPAAPPO....',
      '....OPPPPPPO....',
      '....ODPPPPDO....',
      '....OLPPPPPO....',
      '.....OO..OO.....',
      '................',
      '................',
      '................',
    ],
  ],

  // 精靈聖女 / 德魯伊 / 星塵靈體（葉冠 / 飄浮靈尾）
  spirit: [
    [
      '....A......A....',
      '....OAOOOOAO....',
      '....OHHHHHHO....',
      '...OHHSSSSHOO...',
      '...OHSEOE SHO...'.replace(' ', ''),
      '....OSSSSSO.....',
      '...OOPPLLPOO....',
      '..OPPPALLPPPO...',
      '..OPPPPPPPPPO...',
      '..ODPPPLLPPDO...',
      '...ODPPPPPDO....',
      '....ODPPPDO.....',
      '.....OODDO......',
      '......OOO.......',
      '................',
      '................',
    ],
    [
      '................',
      '....A......A....',
      '....OAOOOOAO....',
      '....OHHHHHHO....',
      '...OHHSSSSHOO...',
      '...OHSEOESHO....',
      '....OSSSSSO.....',
      '...OOPPLLPOO....',
      '..OPPPALLPPPO...',
      '..OPPPPPPPPPO...',
      '..ODPPPLLPPDO...',
      '...ODPPPPPDO....',
      '....ODPPPDO.....',
      '.....OODDO......',
      '......OOO.......',
      '................',
    ],
  ],
};

// 武器疊加層（繪製在角色右側手部，讓每種職業/英雄極具辨識度）
function drawWeaponPixels(
  ctx: CanvasRenderingContext2D,
  weapon: ChampionDef['visual']['weapon'],
  accent: string,
  light: string,
  frame: number
): void {
  const dy = frame === 1 ? 1 : 0;
  const px = (x: number, y: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y + dy, 1, 1);
  };

  switch (weapon) {
    case 'sword':
      for (let y = 3; y <= 9; y++) px(13, y, accent);
      for (let y = 3; y <= 8; y++) px(14, y, light);
      px(12, 10, '#f8fafc');
      px(13, 10, '#f8fafc');
      px(14, 10, '#f8fafc');
      px(13, 11, '#78350f');
      px(13, 12, '#78350f');
      break;
    case 'halberd':
      for (let y = 2; y <= 13; y++) px(13, y, '#94a3b8');
      px(14, 2, accent);
      px(14, 3, accent);
      px(15, 3, light);
      px(14, 4, accent);
      px(15, 4, accent);
      px(14, 5, accent);
      break;
    case 'staff':
      for (let y = 4; y <= 13; y++) px(13, y, '#92400e');
      px(13, 2, accent);
      px(12, 3, accent);
      px(13, 3, light);
      px(14, 3, accent);
      px(13, 4, accent);
      break;
    case 'orb':
      px(13, 5, accent);
      px(14, 5, accent);
      px(12, 6, accent);
      px(13, 6, '#ffffff');
      px(14, 6, light);
      px(15, 6, accent);
      px(13, 7, accent);
      px(14, 7, accent);
      break;
    case 'bow':
      px(12, 4, '#a16207');
      px(13, 5, accent);
      px(14, 6, accent);
      px(14, 7, accent);
      px(14, 8, accent);
      px(13, 9, accent);
      px(12, 10, '#a16207');
      for (let y = 5; y <= 9; y++) px(12, y, '#e2e8f0');
      break;
    case 'shield':
      for (let y = 7; y <= 11; y++) {
        px(1, y, '#0f172a');
        px(2, y, accent);
        px(3, y, light);
        px(4, y, accent);
      }
      px(2, 12, accent);
      px(3, 12, accent);
      break;
    case 'dagger':
      px(13, 8, light);
      px(14, 7, accent);
      px(15, 6, '#ffffff');
      px(2, 8, light);
      px(1, 7, accent);
      px(0, 6, '#ffffff');
      break;
    case 'scythe':
      for (let y = 2; y <= 13; y++) px(13, y, '#334155');
      px(12, 2, accent);
      px(11, 2, accent);
      px(10, 3, light);
      px(9, 4, accent);
      px(14, 2, accent);
      break;
    case 'cannon':
      for (let x = 11; x <= 15; x++) {
        px(x, 8, '#334155');
        px(x, 9, '#64748b');
        px(x, 10, '#1e293b');
      }
      px(15, 9, accent);
      break;
    case 'claws':
      px(13, 8, accent);
      px(14, 7, light);
      px(14, 9, accent);
      px(15, 8, '#ffffff');
      px(2, 8, accent);
      px(1, 7, light);
      break;
  }
}

/** 將 HEX 顏色變暗作為點陣陰影色 */
function darkenHex(hex: string, factor = 0.55): string {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  const r = Math.floor(((num >> 16) & 255) * factor);
  const g = Math.floor(((num >> 8) & 255) * factor);
  const b = Math.floor((num & 255) * factor);
  return `rgb(${r},${g},${b})`;
}

/** 依據英雄風格決定膚色/臉部色與眼瞳色 */
function getPaletteForChampion(def: ChampionDef): Record<string, string> {
  const { primaryColor, secondaryColor, accentColor, silhouette } = def.visual;

  let skin = '#fde6c4';
  if (silhouette === 'golem') skin = '#cbd5e1';
  else if (silhouette === 'dragon') skin = secondaryColor;
  else if (def.traits.includes('abyssal') || def.traits.includes('void')) skin = '#d8b4fe';
  else if (def.id === 'mob_slime') skin = '#94a3b8';

  const hair =
    def.traits.includes('solaris')
      ? '#fde047'
      : def.traits.includes('sylvan')
        ? '#6ee7b7'
        : def.traits.includes('draconic')
          ? '#fb923c'
          : def.traits.includes('abyssal')
            ? '#e879f9'
            : secondaryColor;

  return {
    O: '#0b0f1e',
    S: skin,
    E: def.id === 'boss_voidlord' ? '#f43f5e' : accentColor,
    P: primaryColor,
    D: darkenHex(primaryColor, 0.52),
    L: secondaryColor,
    A: accentColor,
    W: '#cbd5e1',
    H: hair,
    B: '#1e293b',
  };
}

// 離屏點陣畫布快取（[frame0, frame1]）
const spriteCache = new Map<string, [HTMLCanvasElement, HTMLCanvasElement]>();
const dataUrlCache = new Map<string, string>();

function bakeSpriteFrame(def: ChampionDef, frame: 0 | 1): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 16;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  // 特殊造型：星塵史萊姆（Q 彈點陣史萊姆）
  if (def.id === 'mob_slime') {
    const slimeGrid =
      frame === 0
        ? [
            '................',
            '................',
            '................',
            '................',
            '.....OOOOOO.....',
            '...OOPPPPPPOO...',
            '..OPPLLLLLPPPO..',
            '..OPPLPPPPPPPO..',
            '.OPPPOPPPPOPPPO.',
            '.OPPPOPPPPOPPPO.',
            '.OPPPPPPPPPPPPO.',
            '.ODPPPPPPPPPPDO.',
            '..OODDDDDDDDOO..',
            '....OOOOOOOO....',
            '................',
            '................',
          ]
        : [
            '................',
            '................',
            '................',
            '................',
            '................',
            '....OOOOOOOO....',
            '..OOPPPPPPPPOO..',
            '.OPPLLLLLPPPPPO.',
            '.OPPOPPPPPOPPPO.',
            '.OPPOPPPPPOPPPO.',
            '.OPPPPPPPPPPPPO.',
            '.ODPPPPPPPPPPDO.',
            '.OOODDDDDDDDOOO.',
            '...OOOOOOOOOO...',
            '................',
            '................',
          ];
    const pal = getPaletteForChampion(def);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const ch = slimeGrid[y][x];
        if (ch !== '.' && pal[ch]) {
          ctx.fillStyle = pal[ch];
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
    return canvas;
  }

  const grid = TEMPLATES[def.visual.silhouette][frame];
  const palette = getPaletteForChampion(def);

  for (let y = 0; y < 16; y++) {
    const row = grid[y];
    for (let x = 0; x < 16; x++) {
      const ch = row[x];
      if (ch && ch !== '.' && palette[ch]) {
        ctx.fillStyle = palette[ch];
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }

  // 疊加英雄專屬武器
  drawWeaponPixels(ctx, def.visual.weapon, def.visual.accentColor, def.visual.secondaryColor, frame);

  return canvas;
}

/** 取得英雄的雙幀點陣 Canvas（供戰場 60fps 高速渲染） */
export function getChampionPixelSprite(defId: string, frame: 0 | 1): HTMLCanvasElement {
  let pair = spriteCache.get(defId);
  if (!pair) {
    const def = CHAMPIONS[defId] ?? CHAMPIONS.sol_recruit;
    pair = [bakeSpriteFrame(def, 0), bakeSpriteFrame(def, 1)];
    spriteCache.set(defId, pair);
  }
  return pair[frame];
}

/** 取得英雄的高清點陣圖 Data URL（供商店卡片、備戰席、英雄詳情與圖鑑使用） */
export function getChampionPixelDataUrl(defId: string): string {
  let url = dataUrlCache.get(defId);
  if (!url) {
    const def = CHAMPIONS[defId] ?? CHAMPIONS.sol_recruit;
    const sprite = getChampionPixelSprite(defId, 0);

    // 繪製成 64x64 帶星辰奇幻微光底的點陣角色卡片圖
    const out = document.createElement('canvas');
    out.width = 64;
    out.height = 64;
    const ctx = out.getContext('2d')!;

    const grad = ctx.createRadialGradient(32, 28, 4, 32, 32, 36);
    grad.addColorStop(0, `${def.visual.accentColor}55`);
    grad.addColorStop(0.65, `${def.visual.primaryColor}33`);
    grad.addColorStop(1, '#090d1a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);

    // 底部柔和光暈
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.beginPath();
    ctx.ellipse(32, 54, 18, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // 以關閉平滑濾鏡（Nearest-Neighbor）放大點陣角色，保持極致銳利！
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(sprite, 6, 6, 52, 52);

    url = out.toDataURL('image/png');
    dataUrlCache.set(defId, url);
  }
  return url;
}

/** 回傳帶 pixelated 渲染屬性的 <img> HTML 字串 */
export function buildChampionPixelImg(def: ChampionDef, size = 56): string {
  const url = getChampionPixelDataUrl(def.id);
  return `<img src="${url}" alt="${def.name}" width="${size}" height="${size}" class="pixel-portrait" style="width:${size}px;height:${size}px;border-radius:8px;image-rendering:pixelated;display:block;" />`;
}
