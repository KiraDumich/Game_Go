import type { BuildingSet } from './buildings';
import { GAME_CONFIG } from './gameConfig';
import type { RoadTheme } from './pixelArt';
import type { RoadDecalSet } from './roadDecals';
import type { MusicTrackId } from './soundEffects';

export type LevelConfig = {
  name: string;
  length: number; // сколько пикселей нужно проехать до финиша
  maxSpeed: number; // максимальная скорость игрока, px/с
  accelerationFactor: number; // множитель разгона (GAME_CONFIG.acceleration): 1 — обычный, меньше — плавнее
  spawnGap: number; // через сколько пикселей пути появляется новое препятствие
  coneChance: number; // доля конусов среди препятствий (остальное — машины)
  trafficMinSpeed: number; // скорость попутных машин, px/с
  trafficMaxSpeed: number;
  oncomingLanes: number; // сколько левых полос занято встречкой (0 — встречки нет)
  oncomingSpeed: number; // скорость встречных машин, px/с
  roadworks: number; // сколько участков дорожных работ на уровне (равномерно по трассе)
  phase2: boolean; // включается ли с середины трассы фаза 2 (вечер, больше препятствий)
  buildings?: BuildingSet; // какие домики стоят на обочине (нет — обочина пустая)
  roadDecals?: RoadDecalSet; // набор плоских деталей на асфальте (по умолчанию 'default')
  icePatches?: boolean; // появляются ли на дороге пятна льда и снега с лёгким заносом
  coneKeys?: string[]; // альтернативные текстуры конусов (например, новогодние полосатые)
  finishArchKey?: string; // праздничная арка над финишной чертой
  snowfall?: boolean; // лёгкий декоративный снегопад поверх экрана
  musicTrack?: MusicTrackId; // 8-битная фоновая мелодия трассы на Web Audio API
  alwaysUnlocked?: boolean; // бонусный уровень, который всегда открыт без прохождения предыдущих
  tutorial?: LevelTutorial; // подсказка перед первым стартом уровня
  theme: RoadTheme;
};

export type LevelTutorial = {
  title: string;
  text: string;
  icons: string[]; // ключи текстур, которые показываются в подсказке
  iconScale?: number; // масштаб иконок подсказки (если не задан — берётся roadworksSpriteScale)
};

export const LEVELS: LevelConfig[] = [
  {
    name: 'Уровень 1 — Загородное шоссе',
    length: 36000, // ~1 мин 43 с на максималке (2 мин в спокойном темпе)
    maxSpeed: 350, // 140 км/ч (с нитро до 215 км/ч)
    accelerationFactor: 1,
    spawnGap: 260,
    coneChance: 0.45,
    trafficMinSpeed: 130,
    trafficMaxSpeed: 210,
    oncomingLanes: 0,
    oncomingSpeed: 0,
    roadworks: 0,
    phase2: false,
    buildings: 'village',
    musicTrack: 'arcade',
    theme: {
      side: 0x3e8948,
      sideDark: 0x265c42,
      curb: 0x9aa6b8,
      asphalt: 0x3a4466,
      line: 0xffffff,
    },
  },
  {
    name: 'Уровень 2 — Пустынная трасса',
    length: 42000, // ~1 мин 47 с на максималке; Фаза 2 с 50% (21 000 px ≈ 56 с)
    maxSpeed: 375, // 150 км/ч (фаза 2: 165 км/ч, с нитро до 215 км/ч)
    accelerationFactor: 0.9, // плавный, но отзывчивый разгон
    spawnGap: 320, // в Фазе 1 свободнее, чтобы стабильно доходить до 50%; в Фазе 2 сжимается на 40% до 192
    coneChance: 0.4,
    trafficMinSpeed: 145,
    trafficMaxSpeed: 230,
    oncomingLanes: 2, // обе полосы за двойной сплошной
    oncomingSpeed: 120, // в Фазе 2 встречка ускоряется до 190 (GAME_CONFIG.phase2MinOncomingSpeed)
    roadworks: 0,
    phase2: true, // вторая волна (вечер) с середины трассы — только на этом уровне
    buildings: 'desert',
    musicTrack: 'arcade',
    theme: {
      side: 0xe4a672,
      sideDark: 0xb86f50,
      curb: 0xc29b75,
      asphalt: 0x5a6988,
      line: 0xfee761,
    },
  },
  {
    name: 'Уровень 3 — Ремонт трассы',
    length: 48000, // ~2 мин 08 с на максималке
    maxSpeed: 375, // 150 км/ч (с нитро до 215 км/ч)
    accelerationFactor: 1,
    spawnGap: 255,
    coneChance: 0.35,
    trafficMinSpeed: 140,
    trafficMaxSpeed: 230,
    oncomingLanes: 2, // обе полосы за двойной сплошной
    oncomingSpeed: 175,
    roadworks: 5,
    phase2: false,
    buildings: 'industrial',
    musicTrack: 'arcade',
    tutorial: {
      title: 'ДОРОЖНЫЕ РАБОТЫ',
      text:
        'На этой трассе пять участков ремонта.\n' +
        'Знак и жёлтая стрелка заранее предупреждают:\n' +
        'впереди перекрыта полоса — перестройся туда,\n' +
        'куда показывает стрелка.\n\n' +
        'Барьеры, техника и рабочие не отлетают от удара,\n' +
        'в них врезаться больнее, чем в конус!',
      icons: ['rw_sign_works', 'rw_sign_arrow', 'rw_barrier_1', 'rw_worker_0'],
    },
    theme: {
      // бетон промзоны: приглушённый и с мягким переходом полос — яркие контрастные полосы
      // на скорости мерцают и утомляют глаза
      side: 0x6d7c98,
      sideDark: 0x627089,
      curb: 0x8f9bb0,
      asphalt: 0x3a4466,
      line: 0xfee761, // жёлтая временная разметка — как на ремонте
    },
  },
  {
    name: 'Уровень 4 — Зимняя трасса',
    length: 50000, // ~2 мин 15 с на максималке
    maxSpeed: 370, // 148 км/ч
    accelerationFactor: 0.9,
    spawnGap: 265,
    coneChance: 0.35,
    trafficMinSpeed: 140,
    trafficMaxSpeed: 225,
    oncomingLanes: 2, // встречный трафик в 2 левых полосах
    oncomingSpeed: 160,
    roadworks: 0,
    phase2: false,
    buildings: 'winter',
    roadDecals: 'winter',
    icePatches: true,
    snowfall: true,
    musicTrack: 'winter',
    tutorial: {
      title: 'ГОЛОЛЁД И СНЕГ',
      text:
        'На зимней дороге встречаются пятна льда и снежные наносы.\n' +
        'При наезде машину слегка поведёт в сторону на 1 секунду,\n' +
        'а руль станет чуть плавнее — жизнь при этом не теряется.\n\n' +
        'Объезжай лёд заранее или мягко выравнивай машину рулём!',
      icons: ['winter_ice_1', 'winter_snow_1', 'winter_ice_3'],
      iconScale: 1,
    },
    theme: {
      side: 0xd9e6f2,
      sideDark: 0xc2d5e8,
      curb: 0x95abc4,
      asphalt: 0x34425c,
      line: 0xffffff,
    },
  },
  {
    name: 'Уровень 5 — Новогодняя трасса',
    length: 44000, // ~2 мин 02 с на максималке
    maxSpeed: 360, // 144 км/ч — спокойный праздничный темп
    accelerationFactor: 1,
    spawnGap: 270,
    coneChance: 0.45,
    trafficMinSpeed: 135,
    trafficMaxSpeed: 215,
    oncomingLanes: 0, // спокойный праздничный заезд без встречки и без льда
    oncomingSpeed: 0,
    roadworks: 0,
    phase2: false,
    buildings: 'newyear',
    roadDecals: 'newyear',
    coneKeys: ['hny_cone_1', 'hny_cone_2'],
    finishArchKey: 'hny_finish_arch',
    snowfall: true,
    musicTrack: 'holiday',
    alwaysUnlocked: true, // бонусный новогодний уровень всегда открыт
    theme: {
      side: 0xd2e4f0,
      sideDark: 0xb8cfe3,
      curb: 0x9cb4cc,
      asphalt: 0x2d3854,
      line: 0xfee761, // золотистая праздничная разметка
    },
  },
];

// --- Фаза 2: числа баланса — в gameConfig.ts (phase2*) ---
export const PHASE_2_ROAD_TINT = 0x8a96d8; // трасса темнеет — наступает вечер

/** Абсолютный потолок обычной скорости в px/с, соответствующий GAME_CONFIG.maxSpeedKmh. */
export const MAX_PLAYER_SPEED_PX = GAME_CONFIG.maxSpeedKmh / GAME_CONFIG.speedToKmh;

/** Потолок скорости во время рывка нитро в px/с, соответствующий GAME_CONFIG.nitroMaxSpeedKmh. */
export const MAX_NITRO_SPEED_PX = GAME_CONFIG.nitroMaxSpeedKmh / GAME_CONFIG.speedToKmh;

/** Правила уровня с поправками второй фазы. Сам уровень не меняется. */
export function withPhase2(level: LevelConfig): LevelConfig {
  return {
    ...level,
    maxSpeed: Math.min(level.maxSpeed * GAME_CONFIG.phase2SpeedFactor, MAX_PLAYER_SPEED_PX),
    spawnGap: level.spawnGap * GAME_CONFIG.phase2SpawnGapFactor,
    oncomingLanes: level.oncomingLanes + GAME_CONFIG.phase2ExtraOncomingLanes,
    oncomingSpeed: Math.max(level.oncomingSpeed, GAME_CONFIG.phase2MinOncomingSpeed),
  };
}

// --- Прогресс открытия уровней (локально в браузере) ---
const LEVEL_PROGRESS_STORAGE_KEY = 'pixel-race-max-unlocked-level';
let memoryMaxUnlockedLevel = 0;

/** Наибольший индекс сюжетного уровня, открытого игроком (по умолчанию 0 — открыт Уровень 1). */
export function loadMaxUnlockedLevel(): number {
  let stored = 0;
  try {
    const raw = window.localStorage.getItem(LEVEL_PROGRESS_STORAGE_KEY);
    const parsed = raw !== null ? Number.parseInt(raw, 10) : 0;
    if (Number.isFinite(parsed) && parsed > 0) {
      stored = Math.min(parsed, LEVELS.length - 1);
    }
  } catch {
    // localStorage может быть недоступен в приватном режиме — используем прогресс сессии
  }
  memoryMaxUnlockedLevel = Math.max(memoryMaxUnlockedLevel, stored);
  return memoryMaxUnlockedLevel;
}

/** Открыт ли уровень: первый, бонусный (`alwaysUnlocked`) или уже пройден предыдущий. */
export function isLevelUnlocked(levelIndex: number): boolean {
  const level = LEVELS[levelIndex];
  if (!level) return false;
  if (levelIndex <= 0 || level.alwaysUnlocked) return true;
  return levelIndex <= loadMaxUnlockedLevel();
}

/**
 * Отмечает прохождение уровня и открывает следующий сюжетный уровень.
 * Бонусные уровни (`alwaysUnlocked`) не блокируются и не открывают сюжетные трассы.
 * Возвращает индекс впервые открытого уровня или `null`, если нового открытия не было.
 */
export function unlockNextLevel(completedLevelIndex: number): number | null {
  const completed = LEVELS[completedLevelIndex];
  if (!completed || completed.alwaysUnlocked) return null;

  const nextIndex = completedLevelIndex + 1;
  const nextLevel = LEVELS[nextIndex];
  if (!nextLevel || nextLevel.alwaysUnlocked) return null;

  const currentMax = loadMaxUnlockedLevel();
  if (nextIndex <= currentMax) return null;

  memoryMaxUnlockedLevel = nextIndex;
  try {
    window.localStorage.setItem(LEVEL_PROGRESS_STORAGE_KEY, String(nextIndex));
  } catch {
    // localStorage недоступен — прогресс сохранится в памяти до перезагрузки
  }
  return nextIndex;
}
