import type { BuildingSet } from './buildings';
import { GAME_CONFIG } from './gameConfig';
import type { RoadTheme } from './pixelArt';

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
  tutorial?: LevelTutorial; // подсказка перед первым стартом уровня
  theme: RoadTheme;
};

export type LevelTutorial = {
  title: string;
  text: string;
  icons: string[]; // ключи текстур, которые показываются в подсказке
};

export const LEVELS: LevelConfig[] = [
  {
    name: 'Уровень 1 — Загородное шоссе',
    length: 11000,
    maxSpeed: 350, // 140 км/ч (с нитро до 175 км/ч)
    accelerationFactor: 1,
    spawnGap: 240,
    coneChance: 0.45,
    trafficMinSpeed: 130,
    trafficMaxSpeed: 210,
    oncomingLanes: 0,
    oncomingSpeed: 0,
    roadworks: 0,
    phase2: false,
    buildings: 'village',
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
    length: 15500,
    maxSpeed: 375, // 150 км/ч (фаза 2: 165 км/ч, с нитро до 180 км/ч)
    accelerationFactor: 0.65, // разгон плавнее
    spawnGap: 240, // препятствия так же редко, как на 1-м уровне
    coneChance: 0.3,
    trafficMinSpeed: 150,
    trafficMaxSpeed: 240,
    oncomingLanes: 2, // обе полосы за двойной сплошной
    oncomingSpeed: 150,
    roadworks: 0,
    phase2: true, // вторая волна (вечер) с середины трассы — только на этом уровне
    buildings: 'desert',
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
    length: 15500,
    maxSpeed: 375, // 150 км/ч (с нитро до 180 км/ч)
    accelerationFactor: 1,
    spawnGap: 220,
    coneChance: 0.35,
    trafficMinSpeed: 140,
    trafficMaxSpeed: 230,
    oncomingLanes: 2, // обе полосы за двойной сплошной
    oncomingSpeed: 180,
    roadworks: 3,
    phase2: false,
    buildings: 'industrial',
    tutorial: {
      title: 'ДОРОЖНЫЕ РАБОТЫ',
      text:
        'На этой трассе три участка ремонта.\n' +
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
