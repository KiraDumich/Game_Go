import Phaser from 'phaser';

// Размер одного «пикселя» крупных текстур (разметка, финиш, обочина)
export const PIXEL_SIZE = 4;
// Более мелкий пиксель для детализированных спрайтов машин и конусов (в 4 раза больше деталей при том же размере)
const DETAIL_PIXEL_SIZE = 2;

type Palette = Record<string, number>;

/**
 * Рисует текстуру по текстовой карте: каждый символ — один пиксель,
 * цвет берётся из палитры, '.' (или символ без цвета) — прозрачный.
 */
export function makePixelTexture(
  scene: Phaser.Scene,
  key: string,
  rows: string[],
  palette: Palette,
  pixelSize: number = PIXEL_SIZE,
): void {
  if (scene.textures.exists(key)) return;

  const g = scene.make.graphics({}, false);
  rows.forEach((row, y) => {
    [...row].forEach((char, x) => {
      const color = palette[char];
      if (color === undefined) return;
      g.fillStyle(color);
      g.fillRect(x * pixelSize, y * pixelSize, pixelSize, pixelSize);
    });
  });

  const width = Math.max(...rows.map((row) => row.length)) * pixelSize;
  g.generateTexture(key, width, rows.length * pixelSize);
  g.destroy();
}

// --- Детализированные карты спрайтов (pixelSize = 2) ---

// Машина, вид сверху, капот смотрит вверх (20×32 × 2px = 40×64 px).
// k — контур, B — кузов, D — тень кузова, H — блик кузова, r — шины,
// w — стекло, g — блик стекла, y — оптика фар, L — яркий центр фары, t — стоп-сигналы, m — салон/решётка
const CAR_ROWS = [
  '.....kkkkkkkkkk.....',
  '...kkBBBBBBBBBBkk...',
  '..kBHHBBBBBBBBBBBk..',
  '.kkLyBBBBBBBBBBByLk.',
  '.kkyyBHHBBBBBBByyyk.',
  '.kkBBBHHBBBBBBBBBBk.',
  'rkkBBBHHBBBBBBBBBBkr',
  'rkkBBBBBBBBBBBBBBBkr',
  'rkkBBBBBBBBBBBBBBBkr',
  '.kkBBkkkkkkkkkkBBBkk',
  '.kkBkwwgwwwwwwwkBBk.',
  'kkkBkwggwwwwwwwkBBkk',
  'kDBBkwwwwwwgwwwkBBDk',
  '.kkBkkwwwwwwwwkkBBk.',
  '.kkBBkHHHHHHHHkBBBkk',
  '.kkBBkHBBBBBBBkBBBk.',
  '.kkBBkHBBBBBBBkBBBk.',
  '.kkBBkHBBBBBBBkBBBk.',
  '.kkBBkHBBBBBBDkBBBk.',
  '.kkBBkHBBBBBBDkBBBk.',
  '.kkBBkBBBBBBBDkBBBk.',
  '.kkBBkmmmmmmmmkBBBk.',
  'rkkBkkwwwwwwwwkkBBkr',
  'rkkBkwggwwwwwwwkBBkr',
  'rkkBBkkkkkkkkkkBBBkr',
  '.kkBBBBBBBBBBBBDBBk.',
  '.kkBBBBBBBBBBBDDDBk.',
  '.kkDDDDDDDDDDDDDDDk.',
  '.kktttDDDDDDDDtttkk.',
  '.kktttDDDDDDDDtttkk.',
  '..kkDDDDDDDDDDDDkk..',
  '....kkkkkkkkkkkk....',
];

// Конус (16×16 × 2px = 32×32 px): объёмный оранжевый с белой полосой и тенью у основания
const CONE_ROWS = [
  '......kkkk......',
  '.....koHdok.....',
  '.....koHdok.....',
  '....koHHddok....',
  '....kwwsswwk....',
  '...kwwwsswwwk...',
  '...koHHddddok...',
  '..kooHHddddook..',
  '..kwwwsssswwwk..',
  '.kwwwwsssswwwwk.',
  '.koooHHddddoook.',
  '.kooooHddddoook.',
  'kddddddddddddddk',
  'kddoooodddddoodk',
  'kkkkkkkkkkkkkkkk',
  '.ssssssssssssss.',
];

const CAR_BASE_PALETTE: Palette = {
  k: 0x141726,
  r: 0x202433,
  w: 0x6ec5eb,
  g: 0xd8f5ff,
  m: 0x2c354d,
  y: 0xffe680,
  L: 0xffffff,
  t: 0xff3b47,
};

// Цвета кузова: [основной, тень, блик]
export const CAR_COLORS = {
  player: [0xe43b44, 0x9e2835, 0xff7a7a],
  yellow: [0xfeae34, 0xc06a1f, 0xffe27a],
  green: [0x58c447, 0x337a3b, 0x98eb7c],
  purple: [0xb55088, 0x6c2f5b, 0xe388bb],
  white: [0xdce3ee, 0x8b9bb4, 0xffffff],
  blue: [0x3b82f6, 0x1e40af, 0x93c5fd],
  orange: [0xf97316, 0xb4430c, 0xfdba74],
} as const;

export type CarColor = keyof typeof CAR_COLORS;
export const TRAFFIC_COLORS: CarColor[] = ['yellow', 'green', 'purple', 'white', 'blue', 'orange'];

export function carTextureKey(color: CarColor): string {
  return `car-${color}`;
}

/** Создаёт все текстуры машин, конуса и лёгких визуальных эффектов (один раз за запуск игры). */
export function makeSpriteTextures(scene: Phaser.Scene): void {
  for (const color of Object.keys(CAR_COLORS) as CarColor[]) {
    const [body, dark, highlight] = CAR_COLORS[color];
    makePixelTexture(
      scene,
      carTextureKey(color),
      CAR_ROWS,
      { ...CAR_BASE_PALETTE, B: body, D: dark, H: highlight },
      DETAIL_PIXEL_SIZE,
    );
  }

  makePixelTexture(
    scene,
    'cone',
    CONE_ROWS,
    {
      o: 0xf77622,
      H: 0xffb35c,
      d: 0xb84614,
      w: 0xffffff,
      s: 0xc0cbdc,
      k: 0x1a1c2c,
    },
    DETAIL_PIXEL_SIZE,
  );

  makeEffectTextures(scene);
}

/** Рисует плавно затухающий световой конус из непрерывных трапеций (от фары y=height вверх). */
function drawSmoothBeamLayer(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  height: number,
  nearW: number,
  farW: number,
  color: number,
  maxAlpha: number,
  lengthRatio: number,
  steps: number,
): void {
  const beamH = height * lengthRatio;
  for (let i = 0; i < steps; i++) {
    const t0 = i / steps;
    const t1 = (i + 1) / steps;
    const y0 = height - t0 * beamH;
    const y1 = height - t1 * beamH;
    const w0 = nearW + (farW - nearW) * Math.pow(t0, 0.9);
    const w1 = nearW + (farW - nearW) * Math.pow(t1, 0.9);
    const tMid = (t0 + t1) * 0.5;
    const alpha = maxAlpha * Math.pow(1 - tMid, 1.85);
    if (alpha < 0.004) continue;

    g.fillStyle(color, alpha);
    g.beginPath();
    g.moveTo(cx - w0 / 2, y0);
    g.lineTo(cx + w0 / 2, y0);
    g.lineTo(cx + w1 / 2, y1);
    g.lineTo(cx - w1 / 2, y1);
    g.closePath();
    g.fillPath();
  }
}

/** Лёгкие процедурные текстуры для теней, фар, пламени нитро и искр. */
function makeEffectTextures(scene: Phaser.Scene): void {
  if (!scene.textures.exists('car-shadow')) {
    const g = scene.make.graphics({}, false);
    g.fillStyle(0x090b14, 0.24);
    g.fillRoundedRect(0, 0, 56, 86, 14);
    g.fillStyle(0x090b14, 0.36);
    g.fillRoundedRect(4, 4, 48, 78, 12);
    g.generateTexture('car-shadow', 56, 86);
    g.destroy();
  }

  // Узкая тень мотоциклетного силуэта (корпус + руль) для питбайка
  if (!scene.textures.exists('bike-shadow')) {
    const g = scene.make.graphics({}, false);
    g.fillStyle(0x090b14, 0.24);
    g.fillRoundedRect(9, 1, 20, 80, 10);
    g.fillStyle(0x090b14, 0.2);
    g.fillRoundedRect(1, 18, 36, 9, 4);
    g.fillStyle(0x090b14, 0.38);
    g.fillRoundedRect(13, 5, 12, 72, 6);
    g.fillStyle(0x090b14, 0.26);
    g.fillRoundedRect(5, 20, 28, 5, 2);
    g.generateTexture('bike-shadow', 38, 82);
    g.destroy();
  }

  if (!scene.textures.exists('headlight-beam')) {
    const w = 108;
    const h = 220;
    const cx = w / 2;
    const g = scene.make.graphics({}, false);

    // Непрерывный объёмный конус из трёх вложенных слоёв (рассеянный ореол + основной пучок + горячее ядро)
    drawSmoothBeamLayer(g, cx, h, 12, 102, 0xffe89e, 0.085, 1.0, 26);
    drawSmoothBeamLayer(g, cx, h, 10, 62, 0xfff5cc, 0.16, 0.86, 22);
    drawSmoothBeamLayer(g, cx, h, 7, 26, 0xffffff, 0.24, 0.46, 14);

    // Мягкий световой блик непосредственно у стекла фары
    g.fillStyle(0xfff9db, 0.28);
    g.fillEllipse(cx, h - 4, 18, 10);
    g.fillStyle(0xffffff, 0.45);
    g.fillEllipse(cx, h - 3, 10, 6);

    g.generateTexture('headlight-beam', w, h);
    g.destroy();
  }

  if (!scene.textures.exists('headlight-flare')) {
    const size = 32;
    const c = size / 2;
    const g = scene.make.graphics({}, false);

    // Радиальный ореол линзы фары + лёгкий горизонтальный оптический блик
    g.fillStyle(0xffe484, 0.14);
    g.fillCircle(c, c, 15);
    g.fillStyle(0xfff3b8, 0.28);
    g.fillCircle(c, c, 10);
    g.fillStyle(0xfffbe6, 0.55);
    g.fillCircle(c, c, 6);
    g.fillStyle(0xffffff, 0.92);
    g.fillCircle(c, c, 3);
    g.fillStyle(0xfff8d6, 0.35);
    g.fillEllipse(c, c, 24, 3);

    g.generateTexture('headlight-flare', size, size);
    g.destroy();
  }

  if (!scene.textures.exists('nitro-flame')) {
    const g = scene.make.graphics({}, false);
    g.fillStyle(0x38bdf8, 0.45);
    g.fillTriangle(14, 42, 0, 0, 28, 0);
    g.fillStyle(0x7dd3fc, 0.85);
    g.fillTriangle(14, 34, 4, 0, 24, 0);
    g.fillStyle(0xfff7b2, 1);
    g.fillTriangle(14, 22, 8, 0, 20, 0);
    g.generateTexture('nitro-flame', 28, 44);
    g.destroy();
  }

  if (!scene.textures.exists('spark')) {
    const g = scene.make.graphics({}, false);
    g.fillStyle(0xffffff, 1);
    g.fillRect(0, 0, 4, 4);
    g.generateTexture('spark', 4, 4);
    g.destroy();
  }

  if (!scene.textures.exists('brake-glow')) {
    const g = scene.make.graphics({}, false);
    g.fillStyle(0xff2e44, 0.35);
    g.fillEllipse(18, 12, 36, 24);
    g.fillStyle(0xff5968, 0.65);
    g.fillEllipse(18, 12, 20, 12);
    g.generateTexture('brake-glow', 36, 24);
    g.destroy();
  }

  if (!scene.textures.exists('turn-signal')) {
    const size = 24;
    const c = size / 2;
    const g = scene.make.graphics({}, false);

    // Янтарный поворотник: мягкое свечение + контрастная окантовка + яркая лампа (видно на любой машине)
    g.fillStyle(0xff8800, 0.3);
    g.fillCircle(c, c, 11);
    g.fillStyle(0xb45309, 0.72);
    g.fillCircle(c, c, 6);
    g.fillStyle(0xffb703, 0.96);
    g.fillCircle(c, c, 4.5);
    g.fillStyle(0xfff7cc, 1);
    g.fillCircle(c, c, 2.2);

    g.generateTexture('turn-signal', size, size);
    g.destroy();
  }

  makeMobileControlTextures(scene);
}

const JOY_KNOB_ROWS = [
  '.....kkkkkk.....',
  '...kkHHHHHHkk...',
  '..kHHBBBBBBHHk..',
  '.kHHBBLLBBBBBBk.',
  '.kHBBLLLBBBBBBk.',
  'kHHBBLBBBBBBBDDk',
  'kHBBBBBBBBBBBDDk',
  'kHBBBBBkBBBBDDDk',
  'kHBBBBkHkBBBDDDk',
  'kHBBBBBkBBBBDDDk',
  'kBBBBBBBBBBBDDDk',
  '.kBBBBBBBBDDDDk.',
  '.kBBBBBBBDDDDDk.',
  '..kDDDDDDDDDDk..',
  '...kkDDDDDDkk...',
  '.....kkkkkk.....',
];

const JOY_CHEVRON_ROWS = [
  '...k...',
  '..kWk..',
  '.kWWWk.',
  'kWWkWWk',
  'kkk.kkk',
];

const NITRO_BOLT_ROWS = [
  '....kkk.',
  '...kLLk.',
  '..kLYLk.',
  '.kLYYk..',
  'kLYYYkkk',
  'kYYYYYYk',
  'kkkYYYk.',
  '..kYYk..',
  '.kYDk...',
  '.kDk....',
  '.kk.....',
];

/** Пиксельные текстуры мобильного кокпита: восьмиугольная база джойстика, стик, стрелки и молния нитро. */
function makeMobileControlTextures(scene: Phaser.Scene): void {
  makePixelTexture(
    scene,
    'joy-knob-idle',
    JOY_KNOB_ROWS,
    { k: 0x0b0e19, L: 0xffffff, H: 0xbae6fd, B: 0x38bdf8, D: 0x1d4f8f },
    PIXEL_SIZE,
  );
  makePixelTexture(
    scene,
    'joy-knob-active',
    JOY_KNOB_ROWS,
    { k: 0x0b0e19, L: 0xffffff, H: 0xfff9c4, B: 0xfee761, D: 0xc27814 },
    PIXEL_SIZE,
  );
  makePixelTexture(scene, 'joy-chevron', JOY_CHEVRON_ROWS, { k: 0x0b0e19, W: 0xffffff }, PIXEL_SIZE);
  makePixelTexture(
    scene,
    'nitro-bolt',
    NITRO_BOLT_ROWS,
    { k: 0x0b0e19, L: 0xffffff, Y: 0xfee761, D: 0xe59400 },
    PIXEL_SIZE,
  );

  if (!scene.textures.exists('joy-base')) {
    const p = PIXEL_SIZE;
    const grid = 44; // 44 × 4px = 176×176 px
    const half = grid / 2;
    const g = scene.make.graphics({}, false);

    // Восьмиугольная пиксельная база джойстика в палитре интерфейса игры
    for (let y = 0; y < grid; y++) {
      for (let x = 0; x < grid; x++) {
        const dx = Math.abs(x + 0.5 - half);
        const dy = Math.abs(y + 0.5 - half);
        const oct = Math.max(dx, dy, (dx + dy) * 0.72);
        if (oct > 21.6) continue;

        const dist = Math.hypot(dx, dy);
        let color: number;
        let alpha = 0.9;

        if (oct > 20.4) {
          color = 0x090d18; // внешний пиксельный контур
          alpha = 0.96;
        } else if (oct > 18.8) {
          // скошенная металлическая рамка (верх-лево светлее, низ-право темнее)
          color = x + y < grid ? 0x4b5c86 : 0x222c46;
          alpha = 0.94;
        } else if (oct > 17.6) {
          color = 0x182138;
          alpha = 0.92;
        } else if (dist > 14.4 && dist < 15.6) {
          color = 0x2f3e63; // внутреннее кольцо хода стика
          alpha = 0.9;
        } else if (dist > 8.2 && dist < 9.2) {
          color = 0x1b2642; // средняя окружность-ориентир
          alpha = 0.86;
        } else {
          color = 0x0f1424; // глубокая чаша джойстика
          alpha = 0.84;
        }

        g.fillStyle(color, alpha);
        g.fillRect(x * p, y * p, p, p);
      }
    }

    // Пунктирные пиксельные оси внутри чаши (ориентир прямой и диагоналей)
    g.fillStyle(0x283659, 0.85);
    for (let i = -12; i <= 12; i += 2) {
      if (Math.abs(i) < 3) continue;
      g.fillRect((half + i - 0.5) * p, (half - 0.5) * p, p, p);
      g.fillRect((half - 0.5) * p, (half + i - 0.5) * p, p, p);
    }
    // Пиксельный центр чаши
    g.fillStyle(0x3b4a6e, 0.9);
    g.fillRect((half - 1) * p, (half - 1) * p, p * 2, p * 2);

    // 4 пиксельных заклёпки по углам корпуса
    const rivets: Array<[number, number]> = [
      [7, 7],
      [grid - 9, 7],
      [7, grid - 9],
      [grid - 9, grid - 9],
    ];
    for (const [rx, ry] of rivets) {
      g.fillStyle(0x090d18, 0.95);
      g.fillRect(rx * p, ry * p, p * 2, p * 2);
      g.fillStyle(0x64748b, 0.95);
      g.fillRect(rx * p, ry * p, p, p);
    }

    g.generateTexture('joy-base', grid * p, grid * p);
    g.destroy();
  }
}

/** Клетчатая полоса финиша с чёткой контрастной окантовкой. */
export function makeFinishTexture(scene: Phaser.Scene, width: number): void {
  if (scene.textures.exists('finish')) return;

  const cell = PIXEL_SIZE * 4;
  const trim = 4;
  const totalH = cell * 2 + trim * 2;
  const g = scene.make.graphics({}, false);

  g.fillStyle(0xe43b44);
  g.fillRect(0, 0, width, trim);
  g.fillRect(0, totalH - trim, width, trim);

  for (let row = 0; row < 2; row++) {
    for (let col = 0; col * cell < width; col++) {
      g.fillStyle((row + col) % 2 === 0 ? 0xf8fafc : 0x161928);
      g.fillRect(col * cell, trim + row * cell, cell, cell);
    }
  }
  g.generateTexture('finish', width, totalH);
  g.destroy();
}

export type RoadTheme = {
  side: number; // обочина (трава / песок)
  sideDark: number; // полосы на обочине, чтобы было видно скорость
  curb: number; // однотонный цвет бордюра
  asphalt: number;
  line: number; // разметка
};

export const ROAD_TILE_HEIGHT = 128;

/** Смешивает цвет с чёрным/белым на небольшую долю для мягкой фактуры без мерцания. */
function shadeColor(hex: number, factor: number): number {
  const r = Phaser.Math.Clamp(Math.round(((hex >> 16) & 0xff) * factor), 0, 255);
  const g = Phaser.Math.Clamp(Math.round(((hex >> 8) & 0xff) * factor), 0, 255);
  const b = Phaser.Math.Clamp(Math.round((hex & 0xff) * factor), 0, 255);
  return (r << 16) | (g << 8) | b;
}

/**
 * Один «кадр» дороги на всю ширину экрана. Он повторяется по вертикали
 * в TileSprite, а прокрутка tilePositionY создаёт ощущение движения.
 */
export function makeRoadTexture(
  scene: Phaser.Scene,
  key: string,
  theme: RoadTheme,
  screenWidth: number,
  roadLeft: number,
  roadWidth: number,
  laneCount: number,
  solidCenter: boolean, // двойная сплошная по центру — только там, где есть встречка
): void {
  if (scene.textures.exists(key)) return;

  const h = ROAD_TILE_HEIGHT;
  const p = PIXEL_SIZE;
  const curbWidth = p * 3;
  const shoulderWidth = p * 4;
  const roadRight = roadLeft + roadWidth;
  const g = scene.make.graphics({}, false);

  // 1. Обочина: мягкие широкие полосы + приглушённые детали рельефа
  const sideHighlight = shadeColor(theme.side, 1.07);
  const sideShadow = shadeColor(theme.sideDark, 0.88);
  g.fillStyle(theme.side);
  g.fillRect(0, 0, screenWidth, h);
  g.fillStyle(theme.sideDark);
  g.fillRect(0, 0, screenWidth, h / 2);

  // Кустики / камешки с объёмом (тень + свет)
  const tufts = [
    [36, 82],
    [118, 102],
    [176, 22],
    [68, 34],
    [148, 60],
    [roadRight + 48, 92],
    [roadRight + 136, 24],
    [roadRight + 196, 108],
    [roadRight + 88, 58],
    [roadRight + 168, 72],
  ];
  for (const [x, y] of tufts) {
    g.fillStyle(sideShadow);
    g.fillRect(x, y + p, p * 3, p);
    g.fillStyle(theme.sideDark);
    g.fillRect(x, y, p * 2, p);
    g.fillStyle(sideHighlight);
    g.fillRect(x + p / 2, y - p, p, p);
  }

  // 2. Мягкая обочинная кромка между травой/песком и бордюром
  const shoulderColor = shadeColor(theme.asphalt, 0.72);
  g.fillStyle(shoulderColor);
  g.fillRect(roadLeft - curbWidth - shoulderWidth, 0, shoulderWidth, h);
  g.fillRect(roadRight + curbWidth, 0, shoulderWidth, h);

  // Тонкий гравий на кромке (низкий контраст, без ряби)
  g.fillStyle(shadeColor(theme.asphalt, 0.85));
  for (let y = 8; y < h; y += 24) {
    g.fillRect(roadLeft - curbWidth - shoulderWidth + p, y, p, p);
    g.fillRect(roadRight + curbWidth + p * 2, (y + 12) % h, p, p);
  }

  // 3. Асфальт с лёгкой фактурой и накатанными колеями по полосам
  const asphaltDark = shadeColor(theme.asphalt, 0.91);
  const asphaltLight = shadeColor(theme.asphalt, 1.06);
  const asphaltEdge = shadeColor(theme.asphalt, 0.78);
  g.fillStyle(theme.asphalt);
  g.fillRect(roadLeft, 0, roadWidth, h);

  // Мягкая тень вдоль левого и правого бордюров
  g.fillStyle(asphaltEdge);
  g.fillRect(roadLeft, 0, p * 2, h);
  g.fillRect(roadRight - p * 2, 0, p * 2, h);

  // Едва заметные накатанные колеи в каждой полосе
  const laneWidth = roadWidth / laneCount;
  g.fillStyle(asphaltDark);
  for (let lane = 0; lane < laneCount; lane++) {
    const laneCenter = roadLeft + laneWidth * (lane + 0.5);
    g.fillRect(laneCenter - 26, 0, 14, h);
    g.fillRect(laneCenter + 12, 0, 14, h);
  }

  // Мелкая зернистость асфальта (очень мягкая, чтобы не мерцать на скорости)
  const grains: Array<[number, number, boolean]> = [
    [22, 14, false],
    [96, 46, true],
    [164, 92, false],
    [214, 28, true],
    [288, 72, false],
    [340, 110, true],
    [404, 34, false],
    [452, 84, true],
    [60, 108, true],
    [136, 18, false],
    [260, 116, true],
    [380, 62, false],
  ];
  for (const [gx, gy, isLight] of grains) {
    g.fillStyle(isLight ? asphaltLight : asphaltDark);
    g.fillRect(roadLeft + gx, gy, p, p);
  }

  // 4. Однотонные бордюры с лёгким объёмом (внешняя тень + внутренний блик)
  const curbShadow = shadeColor(theme.curb, 0.78);
  const curbHighlight = shadeColor(theme.curb, 1.12);

  g.fillStyle(theme.curb);
  g.fillRect(roadLeft - curbWidth, 0, curbWidth, h);
  g.fillRect(roadRight, 0, curbWidth, h);

  g.fillStyle(curbShadow);
  g.fillRect(roadLeft - curbWidth, 0, p / 2, h);
  g.fillRect(roadRight + curbWidth - p / 2, 0, p / 2, h);

  g.fillStyle(curbHighlight);
  g.fillRect(roadLeft - p / 2, 0, p / 2, h);
  g.fillRect(roadRight, 0, p / 2, h);

  // 5. Разметка с мягкой тенью под краской
  const lineShadow = shadeColor(theme.asphalt, 0.7);
  const centerLane = laneCount / 2;
  for (let lane = 1; lane < laneCount; lane++) {
    const x = roadLeft + lane * laneWidth;
    if (solidCenter && lane === centerLane) {
      g.fillStyle(lineShadow);
      g.fillRect(x - p * 2 - 2, 0, p * 4 + 4, h);
      g.fillStyle(theme.line);
      g.fillRect(x - p * 2, 0, p, h);
      g.fillRect(x + p, 0, p, h);
    } else {
      g.fillStyle(lineShadow);
      g.fillRect(x - p + 2, 2, p * 2, h / 2);
      g.fillStyle(theme.line);
      g.fillRect(x - p, 0, p * 2, h / 2);
    }
  }

  g.generateTexture(key, screenWidth, h);
  g.destroy();
}
