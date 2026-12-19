import { ChampionDef } from '../types';

/**
 * 依據英雄視覺設定程序化生成高質感奇幻 SVG 立繪
 */
export function buildChampionPortraitSvg(def: ChampionDef, size = 72): string {
  const { primaryColor, secondaryColor, accentColor, silhouette, weapon } = def.visual;

  // 背景星辰法陣
  const bg = `
    <defs>
      <radialGradient id="g_${def.id}" cx="50%" cy="38%" r="65%">
        <stop offset="0%" stop-color="${accentColor}" stop-opacity="0.48"/>
        <stop offset="65%" stop-color="${primaryColor}" stop-opacity="0.22"/>
        <stop offset="100%" stop-color="#090d1a" stop-opacity="0.96"/>
      </radialGradient>
    </defs>
    <rect width="100" height="100" rx="12" fill="url(#g_${def.id})"/>
    <circle cx="50" cy="48" r="38" fill="none" stroke="${accentColor}" stroke-opacity="0.28" stroke-width="1.2" stroke-dasharray="4 3"/>
    <polygon points="50,12 82,68 18,68" fill="none" stroke="${primaryColor}" stroke-opacity="0.2" stroke-width="1"/>
  `;

  // 依據剪影繪製獨特角色輪廓
  let body = '';
  switch (silhouette) {
    case 'angel':
      body = `
        <path d="M16,44 Q28,22 44,44 Q28,54 16,44 Z" fill="${secondaryColor}" opacity="0.85"/>
        <path d="M84,44 Q72,22 56,44 Q72,54 84,44 Z" fill="${secondaryColor}" opacity="0.85"/>
        <ellipse cx="50" cy="21" rx="13" ry="3.5" fill="none" stroke="${accentColor}" stroke-width="2.2"/>
        <path d="M35,88 L41,54 L59,54 L65,88 Z" fill="${primaryColor}"/>
        <circle cx="50" cy="39" r="12" fill="${secondaryColor}"/>
        <path d="M44,38 L48,38 M52,38 L56,38" stroke="${primaryColor}" stroke-width="2.5" stroke-linecap="round"/>
      `;
      break;
    case 'dragon':
      body = `
        <path d="M12,35 Q30,18 46,45 L24,62 Z" fill="${primaryColor}" opacity="0.9"/>
        <path d="M88,35 Q70,18 54,45 L76,62 Z" fill="${primaryColor}" opacity="0.9"/>
        <path d="M34,88 L42,50 L58,50 L66,88 Z" fill="${primaryColor}"/>
        <polygon points="50,24 64,42 57,54 43,54 36,42" fill="${secondaryColor}"/>
        <polygon points="38,24 44,34 34,34" fill="${accentColor}"/>
        <polygon points="62,24 56,34 66,34" fill="${accentColor}"/>
        <circle cx="44" cy="41" r="2.6" fill="${accentColor}"/>
        <circle cx="56" cy="41" r="2.6" fill="${accentColor}"/>
      `;
      break;
    case 'golem':
      body = `
        <rect x="24" y="46" width="52" height="42" rx="8" fill="${primaryColor}"/>
        <rect x="34" y="25" width="32" height="24" rx="6" fill="${secondaryColor}"/>
        <rect x="39" y="34" width="22" height="5" rx="2" fill="${accentColor}"/>
        <circle cx="50" cy="64" r="9" fill="#0f172a" stroke="${accentColor}" stroke-width="2.5"/>
        <circle cx="50" cy="64" r="4" fill="${accentColor}"/>
      `;
      break;
    case 'assassin':
      body = `
        <path d="M28,88 L36,48 L64,48 L72,88 Z" fill="#111827"/>
        <path d="M34,42 Q50,16 66,42 L60,54 L40,54 Z" fill="${primaryColor}"/>
        <circle cx="50" cy="42" r="10" fill="#0f172a"/>
        <path d="M43,41 L48,42 M57,41 L52,42" stroke="${accentColor}" stroke-width="2.6" stroke-linecap="round"/>
      `;
      break;
    case 'mage':
      body = `
        <path d="M30,88 L38,52 L62,52 L70,88 Z" fill="${primaryColor}"/>
        <polygon points="50,12 68,36 32,36" fill="${primaryColor}" stroke="${accentColor}" stroke-width="1.5"/>
        <circle cx="50" cy="43" r="10.5" fill="${secondaryColor}"/>
        <circle cx="46" cy="42" r="2" fill="${accentColor}"/>
        <circle cx="54" cy="42" r="2" fill="${accentColor}"/>
      `;
      break;
    case 'archer':
      body = `
        <path d="M32,88 L38,52 L62,52 L68,88 Z" fill="${primaryColor}"/>
        <path d="M36,36 Q50,20 64,36 L58,40 L42,40 Z" fill="${accentColor}"/>
        <circle cx="50" cy="42" r="10.5" fill="${secondaryColor}"/>
        <circle cx="46" cy="42" r="2" fill="#0f172a"/>
        <circle cx="54" cy="42" r="2" fill="#0f172a"/>
      `;
      break;
    case 'spirit':
      body = `
        <path d="M32,88 Q50,55 68,88 Z" fill="${primaryColor}" opacity="0.9"/>
        <circle cx="50" cy="42" r="13" fill="${secondaryColor}"/>
        <path d="M34,30 Q50,14 66,30" fill="none" stroke="${accentColor}" stroke-width="3" stroke-linecap="round"/>
        <circle cx="45" cy="42" r="2.3" fill="${primaryColor}"/>
        <circle cx="55" cy="42" r="2.3" fill="${primaryColor}"/>
      `;
      break;
    default: // knight
      body = `
        <path d="M28,88 L34,50 L66,50 L72,88 Z" fill="${primaryColor}"/>
        <rect x="38" y="26" width="24" height="24" rx="8" fill="${secondaryColor}" stroke="${primaryColor}" stroke-width="2"/>
        <rect x="42" y="36" width="16" height="4" rx="2" fill="#0f172a"/>
        <polygon points="50,14 55,26 45,26" fill="${accentColor}"/>
      `;
      break;
  }

  // 武器裝飾
  let wep = '';
  if (weapon === 'sword' || weapon === 'halberd') {
    wep = `<line x1="76" y1="22" x2="76" y2="82" stroke="${accentColor}" stroke-width="4" stroke-linecap="round"/>
           <line x1="68" y1="64" x2="84" y2="64" stroke="${secondaryColor}" stroke-width="3"/>`;
  } else if (weapon === 'staff' || weapon === 'orb') {
    wep = `<line x1="78" y1="30" x2="78" y2="84" stroke="${secondaryColor}" stroke-width="3"/>
           <circle cx="78" cy="26" r="7" fill="${accentColor}" opacity="0.9"/>`;
  } else if (weapon === 'bow') {
    wep = `<path d="M74,22 Q90,52 74,82" fill="none" stroke="${accentColor}" stroke-width="3.2"/>
           <line x1="74" y1="22" x2="74" y2="82" stroke="${secondaryColor}" stroke-width="1.2"/>`;
  } else if (weapon === 'shield') {
    wep = `<path d="M16,50 L32,50 L32,68 Q24,80 16,68 Z" fill="${accentColor}" stroke="${secondaryColor}" stroke-width="2"/>`;
  } else if (weapon === 'dagger' || weapon === 'scythe' || weapon === 'claws') {
    wep = `<path d="M74,24 Q90,32 76,56" fill="none" stroke="${accentColor}" stroke-width="4" stroke-linecap="round"/>`;
  } else if (weapon === 'cannon') {
    wep = `<rect x="66" y="48" width="24" height="12" rx="4" fill="${accentColor}" stroke="${secondaryColor}" stroke-width="1.5"/>`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">${bg}${body}${wep}</svg>`;
}
