import Phaser from 'phaser';
import { getDeviceType, track, type ObstacleAnalyticsKind } from '../analytics';
import { loadBuildingAssets, pickBuildingKey, type BuildingSet } from './buildings';
import { findCar, loadCarAssets, loadSelectedCarId } from './cars';
import { DISPLAY_FONT, UI_FONT, UI_FONT_REGULAR } from './fonts';
import { showGoogleAuthModal } from './authModal';
import { signInWithGoogle } from './firebase';
import { loadRoadDecalAssets, pickRoadDecalKey, pickWinterSlipKey } from './roadDecals';
import { GAME_CONFIG } from './gameConfig';
import {
  DEFAULT_NICKNAME,
  formatTime,
  getLevelBestTime,
  getLevelLeaderboard,
  loadNickname,
  submitOnlineLevelResult,
  type RecordResult,
} from './leaderboard';
import { LEVELS, MAX_NITRO_SPEED_PX, MAX_PLAYER_SPEED_PX, PHASE_2_ROAD_TINT, withPhase2, type LevelConfig } from './levels';
import { isMobileScene, isPortraitScene } from './mobileControls';
import {
  TRAFFIC_COLORS,
  carTextureKey,
  makeFinishTexture,
  makeRoadTexture,
  makeSpriteTextures,
} from './pixelArt';
import { createRoadworksAnimations, loadRoadworksAssets, roadworksLayout } from './roadworks';
import { raceSfx, type CollisionSoundKind } from './soundEffects';

// --- Трасса ---
const ROAD_WIDTH = 480;
const LANE_COUNT = 4;

// Числа баланса (скорость, нитро, жизни, препятствия, фаза 2) — в gameConfig.ts.
// Здесь только раскладка экрана и технические значения.

// --- Игрок ---
const PLAYER_Y_FROM_BOTTOM = 110; // машина игрока стоит внизу экрана (ПК и альбомный режим)
const PLAYER_Y_PORTRAIT_RATIO = 0.33; // доля высоты от низа экрана на портретном телефоне (выше кокпита)
const PLAYER_Y_PORTRAIT_MIN = 296;
const PLAYER_Y_PORTRAIT_MAX = 390;
const STEER_TILT_DEG = 10; // наклон машины при повороте
const JOYSTICK_BASE_SIZE = 176; // размер пиксельной базы 2D-джойстика (44 × 4px)
const JOYSTICK_RADIUS = 34; // короткий рабочий радиус: 100% отклик уже при компактном сдвиге пальца, px
const JOYSTICK_VISUAL_RADIUS = 44; // визуальный ход ручки внутри пиксельной чаши, px
const JOYSTICK_ARROW_OFFSET = 60; // отступ пиксельных стрелок направлений от центра базы, px
const JOYSTICK_X_DEADZONE = 0.03; // минимальная мёртвая зона по X — почти мгновенная реакция на поворот
const JOYSTICK_Y_DEADZONE = 0.08; // мёртвая зона по Y между газом, накатом и тормозом
const JOYSTICK_FULL_THROTTLE_Y = 0.45; // полный газ уже на 45% хода вверх (включая диагонали вперёд-вбок)
const JOYSTICK_STEER_EXPONENT = 0.72; // ускоренная кривая руления: быстрый отклик при малом сдвиге пальца
const JOYSTICK_STEER_MULTIPLIER = 1.55; // высокая скорость перестроения по траектории джойстика
const JOYSTICK_SHAFT_DOTS = 4; // число пиксельных точек-индикаторов траектории от центра к ручке
const MOBILE_NITRO_BTN_WIDTH = 144;
const MOBILE_NITRO_BTN_HEIGHT = 136;

// --- Препятствия ---
const SPAWN_Y = -80;
const FREE_LANE_ZONE_Y = 120; // полоса считается занятой, если там есть препятствие выше этой линии
const DESPAWN_MARGIN = 200;
const DECAL_EDGE_MARGIN = 16; // детали асфальта не заходят на бордюр, px
const TRAFFIC_LOOKAHEAD_PX = 380; // на каком расстоянии машина трафика замечает препятствие (успевает помигать и уйти в движении)
const TRAFFIC_EMERGENCY_BRAKE_GAP_PX = 42; // притормаживаем только если не успеваем уйти и до препятствия осталось совсем мало
const TRAFFIC_MIN_GAP_PX = 16; // минимальный зазор до препятствия, ближе которого машина не едет
const TRAFFIC_SIDE_CLEARANCE_PX = 10; // боковой запас при проверке перекрытия по X
const TRAFFIC_SIGNAL_LEAD_SEC = 0.36; // сколько секунд мигает поворотник до начала перестроения в движении
const TRAFFIC_BLINK_INTERVAL_SEC = 0.14; // период мигания поворотника (вкл/выкл), с
const TRAFFIC_STEER_SPEED = 145; // плавная скорость перестроения в движении, px/с
const TRAFFIC_STEER_ACCEL = 420; // плавный набор и сброс боковой скорости при перестроении, px/с²
const TRAFFIC_SLOWDOWN_DIST_PX = 34; // расстояние до целевой полосы, на котором манёвр мягко замедляется, px
const TRAFFIC_MIN_LANE_CHANGE_PX = 10; // минимальное смещение, ради которого включается перестроение, px
const TRAFFIC_BRAKE_ACCEL = 520; // торможение трафика, если полоса объезда занята или впереди другая машина, px/с²
const TRAFFIC_RESUME_ACCEL = 220; // возврат трафика к обычной скорости, когда путь свободен, px/с²
const TRAFFIC_TILT_DEG = 5; // мягкий наклон кузова машины трафика при перестроении
const TRAFFIC_LANE_CHECK_Y = 170; // вертикальный запас безопасности при выборе полосы объезда, px

// --- Визуальные эффекты и фары ---
const SHADOW_OFFSET_X = 5;
const SHADOW_OFFSET_Y = 7;
const HEADLIGHT_DAY_ALPHA = 0.34;
const HEADLIGHT_PHASE2_ALPHA = 0.82;
const HEADLIGHT_FLARE_DAY_ALPHA = 0.65;
const HEADLIGHT_FLARE_PHASE2_ALPHA = 1;
const HEADLIGHT_TOE_OUT_DEG = 2.5; // лёгкое расхождение левого и правого луча фар
const ONCOMING_BEAM_DAY_ALPHA = 0.24;
const ONCOMING_BEAM_PHASE2_ALPHA = 0.65;
const TRAFFIC_BEAM_DAY_ALPHA = 0.14;
const TRAFFIC_BEAM_PHASE2_ALPHA = 0.45;
const TRAFFIC_FLARE_DAY_ALPHA = 0.65;
const TRAFFIC_FLARE_PHASE2_ALPHA = 1;
const TRAFFIC_TAIL_DAY_ALPHA = 0.28;
const TRAFFIC_TAIL_PHASE2_ALPHA = 0.62;
const SPEED_LINE_COUNT = 10;
const NITRO_BAR_WIDTH = 172;
const NITRO_BAR_HEIGHT = 18;
const SPEED_BAR_WIDTH = 172;
const BRAKE_SOUND_MIN_SPEED = 45; // минимальная скорость (px/с), с которой слышен визг тормозов

type ObstacleSprite = Phaser.GameObjects.Image | Phaser.GameObjects.Sprite;

type TrafficLight = {
  sprite: Phaser.GameObjects.Image;
  offsetX: number;
  offsetY: number;
  kind: 'oncomingBeam' | 'trafficBeam' | 'flare' | 'tail';
};

type Obstacle = {
  sprite: ObstacleSprite;
  shadow?: Phaser.GameObjects.Image; // мягкая тень под машинами соперников
  lights?: TrafficLight[]; // фары и габариты машин трафика
  speed: number; // своя скорость вперёд; 0 — конус, < 0 — встречная машина
  baseSpeed?: number; // крейсерская скорость машины трафика (чтобы снова разогнаться после торможения)
  isCar?: boolean; // машина трафика (может перестраиваться и тормозить перед помехами)
  isOncoming?: boolean; // встречная машина (едет по левым полосам)
  targetX?: number; // целевая координата X при перестроении/объезде препятствия
  lateralSpeed?: number; // текущая боковая скорость для плавного перестроения, px/с
  signalDir?: -1 | 1; // сторона мигающего поворотника (-1 влево, +1 вправо)
  signalDelayLeft?: number; // пауза мигания поворотником до начала манёвра, с
  signalBlinkElapsed?: number; // таймер мигания поворотника, с
  signalSprites?: Phaser.GameObjects.Image[]; // передний и задний янтарные поворотники на стороне манёвра
  fixed?: boolean; // тяжёлое (барьер, техника, рабочий): не отлетает от удара
  decor?: boolean; // только картинка (разрытый асфальт): не сталкивается
};

type RaceState = 'tutorial' | 'countdown' | 'racing' | 'paused' | 'help' | 'crashed' | 'finished';

const TUTORIAL_ICON_SPACING = 150; // расстояние между картинками в подсказке, px

/** Данные забега, которые переживают переход между уровнями и рестарт сцены. */
export type RunData = {
  levelIndex: number;
  totalTime: number; // время прошлых уровней, мс
};

/** Начало новой игры: первый уровень, время с нуля. Используют гараж и рестарт после победы. */
export const NEW_RUN: RunData = { levelIndex: 0, totalTime: 0 };

/**
 * «Пиксельные гонки»: вид сверху, едем по трассе и объезжаем конусы и машины.
 * ↑ — газ, ↓ — тормоз, ←/→ — руль, Space — нитро, Esc — пауза.
 * 3 уровня (на 3-м — дорожные работы), 3 жизни на уровень, R — заново, M — гараж, Q — главное меню.
 */
export class GameScene extends Phaser.Scene {
  private level!: LevelConfig;
  private rules!: LevelConfig; // действующие правила: уровень, а с фазы 2 — с её поправками
  private phase: 1 | 2 = 1;
  private levelIndex = 0;
  private totalTime = 0;
  private selectedCarId = '';
  private lastHitObstacle: ObstacleAnalyticsKind = 'cone';
  private levelBestTime?: number;
  private seenTutorials = new Set<number>(); // подсказка уровня показывается один раз за сессию

  private road!: Phaser.GameObjects.TileSprite;
  private player!: Phaser.GameObjects.Image;
  private playerShadow!: Phaser.GameObjects.Image;
  private playerLightLeft!: Phaser.GameObjects.Image;
  private playerLightRight!: Phaser.GameObjects.Image;
  private playerFlareLeft!: Phaser.GameObjects.Image;
  private playerFlareRight!: Phaser.GameObjects.Image;
  private playerBrakeGlow!: Phaser.GameObjects.Image;
  private nitroFlame!: Phaser.GameObjects.Image;
  private eveningOverlay!: Phaser.GameObjects.Rectangle;
  private speedLines: Phaser.GameObjects.Rectangle[] = [];
  private snowflakes: Array<{ sprite: Phaser.GameObjects.Rectangle; vy: number; driftAmp: number; phase: number }> = [];
  private finishLine?: Phaser.GameObjects.Image;
  private finishArch?: Phaser.GameObjects.Image;
  private obstacles: Obstacle[] = [];
  private scenery: Phaser.GameObjects.Image[] = []; // домики на обочине и детали асфальта: только картинка
  private icePatches: Phaser.GameObjects.Image[] = []; // скользкие пятна льда и снега на зимнем уровне
  private lastIcePatchKey?: string;
  private distanceSinceIce = 0;
  private icePatchGap = 0;
  private lastBuilding: (Phaser.GameObjects.Image | undefined)[] = []; // самый верхний домик слева / справа
  private buildingGap: number[] = []; // через сколько px над ним появится следующий
  private lastDecal?: Phaser.GameObjects.Image; // самая верхняя деталь на асфальте (лужа, трещина...)
  private decalGap = 0;
  private nitroSparkAt = 0;
  private slipSparkAt = 0;

  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd!: Record<'up' | 'down' | 'left' | 'right', Phaser.Input.Keyboard.Key>;
  private nitroKey!: Phaser.Input.Keyboard.Key;
  private restartKey!: Phaser.Input.Keyboard.Key;
  private nextKey!: Phaser.Input.Keyboard.Key;
  private garageKey!: Phaser.Input.Keyboard.Key;
  private pauseKey!: Phaser.Input.Keyboard.Key;
  private helpKey!: Phaser.Input.Keyboard.Key;
  private menuKey!: Phaser.Input.Keyboard.Key;

  private timeText!: Phaser.GameObjects.Text;
  private recordText!: Phaser.GameObjects.Text;
  private speedText!: Phaser.GameObjects.Text;
  private speedAccentBar!: Phaser.GameObjects.Rectangle;
  private speedBarFill!: Phaser.GameObjects.Rectangle;
  private livesText!: Phaser.GameObjects.Text;
  private nitroCard!: Phaser.GameObjects.Container;
  private nitroCardBg!: Phaser.GameObjects.Rectangle;
  private nitroAccentBar!: Phaser.GameObjects.Rectangle;
  private nitroSpaceBg!: Phaser.GameObjects.Rectangle;
  private nitroSpaceLabel!: Phaser.GameObjects.Text;
  private nitroText!: Phaser.GameObjects.Text;
  private nitroPctText!: Phaser.GameObjects.Text;
  private nitroBarFill!: Phaser.GameObjects.Rectangle;
  private speedBarWidth = SPEED_BAR_WIDTH;
  private nitroBarWidth = NITRO_BAR_WIDTH;
  private nitroBarHeight = NITRO_BAR_HEIGHT;
  private progressFill!: Phaser.GameObjects.Rectangle;
  private progressMarker!: Phaser.GameObjects.Rectangle;
  private centerText!: Phaser.GameObjects.Text;
  private finishActionBtn?: Phaser.GameObjects.Text;
  private closeAuthModal?: () => void;
  private resultButtons: Phaser.GameObjects.GameObject[] = [];
  private phaseBanner!: Phaser.GameObjects.Text;
  private pauseOverlay!: Phaser.GameObjects.Container;
  private helpOverlay!: Phaser.GameObjects.Container;
  private tutorialPanel?: Phaser.GameObjects.Container;

  // Мобильный режим и органы управления (левая рука: кнопка ⚡ НИТРО; правая рука: 2D пиксельный джойстик с плавающим центром)
  private isMobileUi = false;
  private isPortrait = false;
  private joystickPointerId: number | null = null;
  private joystickRestX = 0;
  private joystickRestY = 0;
  private joystickMinX = 0;
  private joystickMaxX = 0;
  private joystickMinY = 0;
  private joystickMaxY = 0;
  private joystickOriginX = 0; // фактическая точка касания пальца (центр отсчёта сдвига без скачка у края экрана)
  private joystickOriginY = 0;
  private joystickCenterX = 0; // визуальный центр базы джойстика (плавает под палец в пределах правой зоны)
  private joystickCenterY = 0;
  private joystickInputX = 0; // -1 (влево) .. +1 (вправо)
  private joystickInputY = 0; // +1 (вперёд/газ) .. -1 (назад/тормоз)
  private joystickBase?: Phaser.GameObjects.Image;
  private joystickLabel?: Phaser.GameObjects.Text;
  private joystickKnob?: Phaser.GameObjects.Image;
  private joystickShaftDots: Phaser.GameObjects.Rectangle[] = [];
  private joystickArrowUp?: Phaser.GameObjects.Image;
  private joystickArrowDown?: Phaser.GameObjects.Image;
  private joystickArrowLeft?: Phaser.GameObjects.Image;
  private joystickArrowRight?: Phaser.GameObjects.Image;

  private state: RaceState = 'countdown';
  private raceStartAt = 0;
  private raceTime = 0;
  private speed = 0;
  private distance = 0;
  private distanceSinceSpawn = 0;
  private lives = GAME_CONFIG.startLives;
  private invulnerableUntil = 0;
  private nitroUntil = 0;
  private nitroReadyAt = 0;
  private nitroWasReady = true;
  private pausedAt = 0; // момент, когда нажали паузу или помощь
  private stateBeforePause: RaceState = 'racing'; // куда вернуться после паузы/помощи
  private nextRoadworks = 0; // какой по счёту участок дорожных работ появится следующим
  private closedLane = -1; // полоса, перекрытая дорожными работами (-1 — нет)
  private closedLaneEnd?: ObstacleSprite; // последний барьер участка: пока он выше экрана, полоса закрыта
  private slipUntil = 0; // момент окончания лёгкого заноса на льду/снегу, мс
  private slipDriftVelocity = 0; // затухающий боковой увод при наезде на лёд/снег, px/с
  private lateralVelocity = 0; // текущая боковая скорость игрока (используется для мягкой инерции на льду)
  private lastSlipPatch?: Phaser.GameObjects.Image; // последнее задетое пятно льда/снега (чтобы не триггерить каждый кадр)

  constructor() {
    super('GameScene');
  }

  preload(): void {
    loadCarAssets(this);
    loadRoadworksAssets(this);
    loadBuildingAssets(this);
    loadRoadDecalAssets(this);
  }

  private get roadLeft(): number {
    return (this.scale.width - ROAD_WIDTH) / 2;
  }

  private get laneWidth(): number {
    return ROAD_WIDTH / LANE_COUNT;
  }

  create(data: Partial<RunData>): void {
    // create() вызывается и при scene.restart(), поэтому сбрасываем состояние здесь
    this.levelIndex = data.levelIndex ?? 0;
    this.totalTime = data.totalTime ?? 0;
    this.level = LEVELS[this.levelIndex] ?? LEVELS[0]!;
    this.rules = this.level;
    this.levelBestTime = getLevelBestTime(this.levelIndex);
    this.phase = 1; // каждый уровень начинается с фазы 1, с середины трассы — фаза 2
    this.lastHitObstacle = 'cone';
    this.obstacles = [];
    this.scenery = [];
    this.icePatches = [];
    this.lastIcePatchKey = undefined;
    this.distanceSinceIce = 0;
    this.icePatchGap = this.randomIcePatchGap();
    this.speedLines = [];
    this.snowflakes = [];
    this.nitroSparkAt = 0;
    this.slipSparkAt = 0;
    this.lastDecal = undefined;
    this.decalGap = this.randomDecalGap();
    this.lastBuilding = [undefined, undefined];
    this.buildingGap = [this.randomBuildingGap(), this.randomBuildingGap()];
    this.finishLine = undefined;
    this.finishArch = undefined;
    this.state = 'countdown';
    this.raceStartAt = this.time.now + GAME_CONFIG.countdownMs;
    this.raceTime = 0;
    this.speed = 0;
    this.distance = 0;
    this.distanceSinceSpawn = 0;
    this.lives = GAME_CONFIG.startLives;
    this.invulnerableUntil = 0;
    this.nitroUntil = 0;
    this.nitroReadyAt = 0;
    this.nitroWasReady = true;
    this.nextRoadworks = 0;
    this.closedLane = -1;
    this.closedLaneEnd = undefined;
    this.slipUntil = 0;
    this.slipDriftVelocity = 0;
    this.lateralVelocity = 0;
    this.lastSlipPatch = undefined;
    this.tutorialPanel = undefined;
    this.finishActionBtn = undefined;
    this.closeAuthModal?.();
    this.closeAuthModal = undefined;
    this.resultButtons = [];
    this.isMobileUi = isMobileScene(this);
    this.isPortrait = isPortraitScene(this);
    this.joystickPointerId = null;
    this.joystickInputX = 0;
    this.joystickInputY = 0;
    this.joystickBase = undefined;
    this.joystickLabel = undefined;
    this.joystickKnob = undefined;
    this.joystickShaftDots = [];
    this.joystickArrowUp = undefined;
    this.joystickArrowDown = undefined;
    this.joystickArrowLeft = undefined;
    this.joystickArrowRight = undefined;

    raceSfx.stopAllLoops();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      raceSfx.stopAllLoops();
      this.closeAuthModal?.();
      this.closeAuthModal = undefined;
    });

    this.createTextures();
    createRoadworksAnimations(this);
    this.createWorld();
    this.spawnBuildings(); // сразу заполняем обочину и асфальт, чтобы на старте они не были пустыми
    this.spawnDecals();
    this.createHud();
    this.createInput();

    if (this.level.tutorial && !this.seenTutorials.has(this.levelIndex)) {
      this.showTutorial();
    }
  }

  update(time: number, delta: number): void {
    if (Phaser.Input.Keyboard.JustDown(this.pauseKey)) {
      if (this.state === 'help') this.resumeGame(time);
      else this.togglePause(time);
    }
    if (Phaser.Input.Keyboard.JustDown(this.helpKey)) {
      this.toggleHelp(time);
    }
    if (this.state === 'paused' || this.state === 'help') {
      if (Phaser.Input.Keyboard.JustDown(this.menuKey)) this.exitToMenu();
      return;
    }

    if (this.state === 'tutorial') {
      this.handleTutorialInput(time);
      return;
    }

    if (this.state === 'crashed') {
      if (Phaser.Input.Keyboard.JustDown(this.restartKey)) this.restartFromResult(this.levelIndex, 'crash');
      else if (Phaser.Input.Keyboard.JustDown(this.garageKey)) this.scene.start('ShopScene');
      else if (Phaser.Input.Keyboard.JustDown(this.menuKey)) this.exitToMenu();
      return;
    }

    if (this.state === 'finished') {
      this.handleFinishedInput();
      return;
    }

    if (this.state === 'countdown') {
      this.updateCountdown(time);
      return;
    }

    const seconds = delta / 1000;
    this.raceTime += delta;
    this.updateSpeed(time, seconds);
    this.steer(time, seconds);
    this.updateTrafficAvoidance(seconds);
    this.scrollWorld(seconds);
    this.spawnBuildings();
    this.spawnDecals();
    this.spawnIcePatches();
    this.spawnObstacles();
    this.spawnRoadworks();
    this.checkIceSlip(time);
    this.checkCollisions(time);
    this.checkPhase();
    this.checkFinish();
    this.updatePlayerLook(time, seconds);
    this.updateSpeedLines(time, seconds);
    this.updateSnowfall(time, seconds);
    this.updateHud(time);
  }

  // --- Создание сцены ---

  private createTextures(): void {
    makeSpriteTextures(this);
    makeFinishTexture(this, ROAD_WIDTH);
    makeRoadTexture(
      this,
      this.roadTextureKey(),
      this.level.theme,
      this.scale.width,
      this.roadLeft,
      ROAD_WIDTH,
      LANE_COUNT,
      this.level.oncomingLanes > 0,
    );
  }

  private roadTextureKey(): string {
    return `road-${this.levelIndex}-${this.scale.width}`;
  }

  private createWorld(): void {
    const { width, height } = this.scale;
    this.road = this.add.tileSprite(0, 0, width, height, this.roadTextureKey()).setOrigin(0, 0);

    // машина, выбранная в гараже (ShopScene) или сохранённая в браузере
    const car = findCar((this.registry.get('carId') as string | undefined) ?? loadSelectedCarId());
    this.selectedCarId = car.id;
    const startX = this.laneCenter(1);
    const portraitFromBottom = Phaser.Math.Clamp(
      Math.round(height * PLAYER_Y_PORTRAIT_RATIO),
      PLAYER_Y_PORTRAIT_MIN,
      PLAYER_Y_PORTRAIT_MAX,
    );
    const startY = this.isPortrait ? height - portraitFromBottom : height - PLAYER_Y_FROM_BOTTOM;

    this.playerShadow = this.add
      .image(startX + SHADOW_OFFSET_X, startY + SHADOW_OFFSET_Y, 'car-shadow')
      .setDepth(2.6);

    this.playerLightLeft = this.add
      .image(startX - 13, startY - 34, 'headlight-beam')
      .setOrigin(0.5, 1)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(HEADLIGHT_DAY_ALPHA)
      .setDepth(2.8);
    this.playerLightRight = this.add
      .image(startX + 13, startY - 34, 'headlight-beam')
      .setOrigin(0.5, 1)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(HEADLIGHT_DAY_ALPHA)
      .setDepth(2.8);

    this.playerBrakeGlow = this.add
      .image(startX, startY + 42, 'brake-glow')
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0)
      .setDepth(2.7);

    this.nitroFlame = this.add
      .image(startX, startY + 42, 'nitro-flame')
      .setOrigin(0.5, 0)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setVisible(false)
      .setDepth(2.9);

    this.player = this.add.image(startX, startY, car.topKey).setScale(car.topScale).setDepth(3);

    this.playerFlareLeft = this.add
      .image(startX - 13, startY - 34, 'headlight-flare')
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(HEADLIGHT_FLARE_DAY_ALPHA)
      .setScale(0.95)
      .setDepth(3.2);
    this.playerFlareRight = this.add
      .image(startX + 13, startY - 34, 'headlight-flare')
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(HEADLIGHT_FLARE_DAY_ALPHA)
      .setScale(0.95)
      .setDepth(3.2);

    this.positionPlayerHeadlights(0, 1);

    // Лёгкая вечерняя дымка — плавно проявляется в фазе 2
    this.eveningOverlay = this.add
      .rectangle(0, 0, width, height, 0x161c3d, 0)
      .setOrigin(0, 0)
      .setDepth(4.5);

    this.createSpeedLines();
    if (this.level.snowfall) this.createSnowfall();
  }

  private createSnowfall(): void {
    const { width, height } = this.scale;
    const count = this.isPortrait ? 22 : 28;
    for (let i = 0; i < count; i++) {
      const size = i % 3 === 0 ? 3 : 2;
      const color = i % 4 === 0 ? 0xcceeff : 0xffffff;
      const sprite = this.add
        .rectangle(Phaser.Math.Between(0, width), Phaser.Math.Between(0, height), size, size, color, 0.72)
        .setDepth(4.8);
      this.snowflakes.push({
        sprite,
        vy: Phaser.Math.FloatBetween(42, 95),
        driftAmp: Phaser.Math.FloatBetween(10, 26),
        phase: Phaser.Math.FloatBetween(0, Math.PI * 2),
      });
    }
  }

  private updateSnowfall(time: number, seconds: number): void {
    if (this.snowflakes.length === 0) return;
    const { width, height } = this.scale;
    const t = time * 0.0018;
    for (const flake of this.snowflakes) {
      flake.sprite.y += (flake.vy + this.speed * 0.25) * seconds;
      flake.sprite.x += Math.sin(t + flake.phase) * flake.driftAmp * seconds;
      if (flake.sprite.y > height + 6) {
        flake.sprite.y = -6;
        flake.sprite.x = Phaser.Math.Between(0, width);
      } else if (flake.sprite.x < -6) {
        flake.sprite.x = width + 4;
      } else if (flake.sprite.x > width + 6) {
        flake.sprite.x = -4;
      }
    }
  }

  private createSpeedLines(): void {
    const { width, height } = this.scale;
    const narrowSides = this.roadLeft < 52;
    for (let i = 0; i < SPEED_LINE_COUNT; i++) {
      const onLeft = i % 2 === 0;
      const x = narrowSides
        ? onLeft
          ? Phaser.Math.Between(6, Math.max(8, this.roadLeft - 6))
          : Phaser.Math.Between(Math.min(width - 8, this.roadLeft + ROAD_WIDTH + 6), width - 6)
        : onLeft
          ? Phaser.Math.Between(16, this.roadLeft - 24)
          : Phaser.Math.Between(this.roadLeft + ROAD_WIDTH + 24, width - 56);
      const y = Phaser.Math.Between(0, height);
      const len = Phaser.Math.Between(36, 76);
      const line = this.add.rectangle(x, y, 2, len, 0xe2f1ff, 0).setDepth(5);
      this.speedLines.push(line);
    }
  }

  private createHud(): void {
    const { width, height } = this.scale;

    if (this.isPortrait) {
      this.createPortraitHud();
    } else {
      this.createWideHud();
    }

    if (this.isMobileUi) {
      this.createMobileControls();
    }

    this.centerText = this.add
      .text(width / 2, height / 2 - 40, '', {
        ...UI_FONT,
        fontSize: this.isPortrait ? '19px' : '23px',
        color: '#ffffff',
        align: 'center',
        lineSpacing: 7,
        backgroundColor: '#0f1424eb',
        padding: { x: this.isPortrait ? 20 : 28, y: 18 },
        wordWrap: { width: width - 56 },
      })
      .setOrigin(0.5)
      .setDepth(20);

    this.phaseBanner = this.add
      .text(width / 2, height / 3, 'ФАЗА 2\nВечер: больше препятствий,\nвстречка и скорость выше!', {
        ...DISPLAY_FONT,
        fontSize: this.isPortrait ? '17px' : '20px',
        color: '#feae34',
        align: 'center',
        lineSpacing: 6,
        stroke: '#121524',
        strokeThickness: 6,
      })
      .setOrigin(0.5)
      .setDepth(25)
      .setVisible(false);

    this.createPauseOverlay();
    this.createHelpOverlay();
    this.updateHud(this.time.now);
  }

  /** Компактный верхний HUD для вертикального (портретного) телефона — дорога открыта на всю ширину. */
  private createPortraitHud(): void {
    const { width } = this.scale;
    const topY = 10;
    const cardH = 84;
    const leftW = 182;
    const midX = 198;
    const midW = 228;
    const rightX = 432;
    const rightW = width - rightX - 10;

    // 1. Уровень, время и рекорд (слева сверху)
    this.add.rectangle(10, topY, leftW, cardH, 0x0f1424, 0.88).setOrigin(0, 0).setStrokeStyle(1, 0x3b4a6e).setDepth(9);
    this.add.rectangle(10, topY, leftW, 3, 0xfee761).setOrigin(0, 0).setDepth(10);

    const [levelBadge] = this.level.name.split(' — ');
    this.add
      .text(20, topY + 10, (levelBadge ?? this.level.name).toUpperCase(), {
        ...DISPLAY_FONT,
        fontSize: '10px',
        color: '#fee761',
      })
      .setDepth(10);
    this.timeText = this.add
      .text(20, topY + 28, '0:00.0', {
        ...DISPLAY_FONT,
        fontSize: '21px',
        color: '#ffffff',
      })
      .setDepth(10);
    this.recordText = this.add
      .text(20, topY + 60, '', {
        ...UI_FONT,
        fontSize: '12px',
        color: '#94a3b8',
      })
      .setDepth(10);

    // 2. Спидометр, полоса скорости и жизни (в центре сверху)
    this.add.rectangle(midX, topY, midW, cardH, 0x0f1424, 0.88).setOrigin(0, 0).setStrokeStyle(1, 0x3b4a6e).setDepth(9);
    this.speedAccentBar = this.add.rectangle(midX, topY, midW, 3, 0x38bdf8).setOrigin(0, 0).setDepth(10);

    this.speedText = this.add
      .text(midX + 14, topY + 10, '0', {
        ...DISPLAY_FONT,
        fontSize: '28px',
        color: '#ffffff',
      })
      .setOrigin(0, 0)
      .setDepth(10);
    this.add
      .text(midX + 96, topY + 26, 'КМ/Ч', {
        ...DISPLAY_FONT,
        fontSize: '10px',
        color: '#94a3b8',
      })
      .setOrigin(0, 0)
      .setDepth(10);
    this.livesText = this.add
      .text(midX + midW - 12, topY + 24, '', {
        ...UI_FONT,
        fontSize: '22px',
        color: '#ff4d5a',
        stroke: '#121524',
        strokeThickness: 3,
      })
      .setOrigin(1, 0.5)
      .setDepth(10);

    this.speedBarWidth = midW - 24;
    this.add
      .rectangle(midX + 12, topY + 62, this.speedBarWidth, 6, 0x172036)
      .setOrigin(0, 0.5)
      .setStrokeStyle(1, 0x2f3d5e)
      .setDepth(10);
    this.speedBarFill = this.add
      .rectangle(midX + 12, topY + 62, 0, 4, 0x38bdf8)
      .setOrigin(0, 0.5)
      .setDepth(11);

    // 3. Крупные кнопки Пауза и Помощь (справа сверху)
    const makeTopBtn = (y: number, label: string, accent: number, textColor: string, onClick: () => void) => {
      const bg = this.add
        .rectangle(rightX, y, rightW, 39, 0x0f1424, 0.9)
        .setOrigin(0, 0)
        .setStrokeStyle(1.5, accent, 0.9)
        .setDepth(9)
        .setInteractive({ useHandCursor: true })
        .on('pointerdown', onClick);
      this.add
        .text(rightX + rightW / 2, y + 19.5, label, {
          ...DISPLAY_FONT,
          fontSize: '10px',
          color: textColor,
        })
        .setOrigin(0.5)
        .setDepth(10);
      return bg;
    };
    makeTopBtn(topY, '❚❚ ПАУЗА', 0x94a3b8, '#ffffff', () => this.togglePause(this.time.now));
    makeTopBtn(topY + 45, '? ПОМОЩЬ', 0xfee761, '#fee761', () => this.toggleHelp(this.time.now));

    // 4. Горизонтальная полоса прогресса до финиша под верхней панелью
    const barLeft = 14;
    const barRight = width - 14;
    const barWidth = barRight - barLeft;
    const barY = topY + cardH + 12;

    this.add.rectangle(width / 2, barY, barWidth + 8, 16, 0x0f1424, 0.82).setStrokeStyle(1, 0x3b4a6e).setDepth(9);
    this.add.rectangle(barLeft, barY, barWidth, 6, 0x1e2842).setOrigin(0, 0.5).setDepth(10);
    this.progressFill = this.add.rectangle(barLeft, barY, 0, 6, 0x63c74d).setOrigin(0, 0.5).setDepth(10.5);
    this.add.rectangle(barRight, barY, 5, 14, 0xffffff).setDepth(11);

    if (this.level.phase2) {
      const phase2X = barLeft + barWidth * GAME_CONFIG.phase2Progress;
      this.add.rectangle(phase2X, barY, barRight - phase2X, 6, 0x9e4a2a).setOrigin(0, 0.5).setDepth(10.2);
      this.add.rectangle(phase2X, barY, 4, 14, 0xfeae34).setDepth(11);
    }

    this.progressMarker = this.add
      .rectangle(barLeft, barY, 10, 14, 0xe43b44)
      .setStrokeStyle(2, 0xffffff)
      .setDepth(12);
    this.progressMarker.setData('left', barLeft).setData('right', barRight);
  }

  /** Классический HUD для ПК и альбомного экрана телефона. */
  private createWideHud(): void {
    const { width, height } = this.scale;
    this.speedBarWidth = SPEED_BAR_WIDTH;

    // 1. Левый верхний блок: уровень, название трассы, таймер и рекорд
    this.add
      .rectangle(12, 12, 200, 126, 0x0f1424, 0.86)
      .setOrigin(0, 0)
      .setStrokeStyle(1, 0x3b4a6e, 0.9)
      .setDepth(9);
    this.add.rectangle(12, 12, 200, 3, 0xfee761).setOrigin(0, 0).setDepth(10);

    const [levelBadge, trackTitle] = this.level.name.split(' — ');
    this.add
      .text(24, 22, (levelBadge ?? this.level.name).toUpperCase(), {
        ...DISPLAY_FONT,
        fontSize: '10px',
        color: '#fee761',
      })
      .setDepth(10);
    this.add
      .text(24, 38, trackTitle ?? '', {
        ...DISPLAY_FONT,
        fontSize: '12px',
        color: '#ffffff',
        wordWrap: { width: 176 },
      })
      .setDepth(10);
    this.add.rectangle(112, 66, 176, 1, 0x2a3654).setDepth(10);

    this.timeText = this.add
      .text(24, 74, '0:00.0', {
        ...DISPLAY_FONT,
        fontSize: '20px',
        color: '#ffffff',
      })
      .setDepth(10);
    this.recordText = this.add
      .text(24, 106, '', {
        ...UI_FONT,
        fontSize: '12px',
        color: '#94a3b8',
      })
      .setDepth(10);

    // 2. На ПК: блок НИТРО слева и кнопки H/ESC внизу; на мобильном альбомном — педали и нитро строит createMobileControls()
    if (!this.isMobileUi) {
      this.createNitroModule(112, height - 117, 200, 98);
      this.createQuickKeysBar(12, height - 56);
    } else {
      this.createQuickKeysBar(12, 148);
    }

    // 3. Правый верхний блок: крупный спидометр + шкала скорости + жизни
    const rightCardLeft = width - 212;
    this.add
      .rectangle(rightCardLeft, 12, 200, 118, 0x0f1424, 0.86)
      .setOrigin(0, 0)
      .setStrokeStyle(1, 0x3b4a6e, 0.9)
      .setDepth(9);
    this.speedAccentBar = this.add
      .rectangle(rightCardLeft, 12, 200, 3, 0x38bdf8)
      .setOrigin(0, 0)
      .setDepth(10);

    const rightInner = width - 24;
    this.speedText = this.add
      .text(rightInner - 46, 20, '0', {
        ...DISPLAY_FONT,
        fontSize: '32px',
        color: '#ffffff',
      })
      .setOrigin(1, 0)
      .setDepth(10);
    this.add
      .text(rightInner, 41, 'КМ/Ч', {
        ...DISPLAY_FONT,
        fontSize: '10px',
        color: '#94a3b8',
      })
      .setOrigin(1, 0)
      .setDepth(10);

    this.add
      .rectangle(rightCardLeft + 14, 68, this.speedBarWidth, 6, 0x172036)
      .setOrigin(0, 0.5)
      .setStrokeStyle(1, 0x2f3d5e)
      .setDepth(10);
    this.speedBarFill = this.add
      .rectangle(rightCardLeft + 14, 68, 0, 4, 0x38bdf8)
      .setOrigin(0, 0.5)
      .setDepth(11);

    this.add.rectangle(rightCardLeft + 100, 82, 176, 1, 0x2a3654).setDepth(10);

    this.add
      .text(rightCardLeft + 14, 102, 'ЖИЗНИ', {
        ...DISPLAY_FONT,
        fontSize: '10px',
        color: '#94a3b8',
      })
      .setOrigin(0, 0.5)
      .setDepth(10);
    this.livesText = this.add
      .text(rightInner, 101, '', {
        ...UI_FONT,
        fontSize: '23px',
        color: '#ff4d5a',
        stroke: '#121524',
        strokeThickness: 3,
      })
      .setOrigin(1, 0.5)
      .setDepth(10);

    // 4. Полоса прогресса до финиша справа (на мобильном альбомном укорочена сверху, чтобы не мешать приподнятому джойстику)
    const barX = width - 38;
    const barTop = 158;
    const barBottom = this.isMobileUi ? height - 268 : height - 28;
    const barHeight = Math.max(120, barBottom - barTop);

    this.add
      .rectangle(barX, barTop - 16, 36, barHeight + 28, 0x0f1424, 0.8)
      .setOrigin(0.5, 0)
      .setStrokeStyle(1, 0x3b4a6e, 0.85)
      .setDepth(9);
    this.add.rectangle(barX, barTop, 8, barHeight, 0x1e2842).setOrigin(0.5, 0).setDepth(10);
    this.progressFill = this.add.rectangle(barX, barBottom, 8, 0, 0x63c74d).setOrigin(0.5, 1).setDepth(10.5);
    this.add.rectangle(barX, barTop, 22, 6, 0xffffff).setDepth(11);

    if (this.level.phase2) {
      const phase2Y = barBottom - barHeight * GAME_CONFIG.phase2Progress;
      this.add.rectangle(barX, barTop, 8, phase2Y - barTop, 0x9e4a2a).setOrigin(0.5, 0).setDepth(10.2);
      this.add.rectangle(barX, phase2Y, 22, 5, 0xfeae34).setDepth(11);
      this.add
        .text(barX - 24, phase2Y, 'ФАЗА 2', {
          ...DISPLAY_FONT,
          fontSize: '10px',
          color: '#feae34',
          stroke: '#0f1424',
          strokeThickness: 4,
        })
        .setOrigin(1, 0.5)
        .setDepth(10);
    }
    this.progressMarker = this.add
      .rectangle(barX, barBottom, 20, 10, 0xe43b44)
      .setStrokeStyle(2, 0xffffff)
      .setDepth(12);
    this.progressMarker.setData('top', barTop).setData('bottom', barBottom);
  }

  /**
   * Мобильное управление в пиксельном стиле игры:
   * — левая рука: крупная пиксельная аркадная кнопка ⚡ НИТРО;
   * — правая рука: 2D пиксельный джойстик с плавающим центром под палец и быстрым откликом на короткий сдвиг.
   */
  private createMobileControls(): void {
    const { width, height } = this.scale;
    const sidePad = this.isPortrait ? 16 : 20;
    const bottomLift = this.isPortrait ? Phaser.Math.Clamp(Math.round(height * 0.085), 58, 98) : 34;

    const joySize = JOYSTICK_BASE_SIZE;
    const halfBase = joySize / 2;
    this.joystickRestX = width - sidePad - halfBase;
    this.joystickRestY = height - bottomLift - halfBase;
    this.joystickCenterX = this.joystickRestX;
    this.joystickCenterY = this.joystickRestY;
    this.joystickOriginX = this.joystickRestX;
    this.joystickOriginY = this.joystickRestY;

    // 1. Левая рука — крупная пиксельная кнопка ⚡ НИТРО на одной высоте с джойстиком
    const nitroW = MOBILE_NITRO_BTN_WIDTH;
    const nitroH = MOBILE_NITRO_BTN_HEIGHT;
    const nitroCx = sidePad + nitroW / 2;
    this.createMobileNitroButton(nitroCx, this.joystickRestY, nitroW, nitroH);

    // Безопасные границы плавающего центра (не перекрывает НИТРО и не обрезается краями экрана)
    const nitroRightEdge = sidePad + nitroW + 14;
    this.joystickMinX = Math.max(nitroRightEdge + halfBase, Math.round(width * 0.48));
    this.joystickMaxX = width - halfBase - 6;
    this.joystickMinY = Math.max(220, Math.round(height * 0.44));
    this.joystickMaxY = height - halfBase - 12;

    const jx = this.joystickCenterX;
    const jy = this.joystickCenterY;

    // 2. Правая рука — 2D пиксельный джойстик с плавающим центром
    this.joystickBase = this.add.image(jx, jy, 'joy-base').setDepth(14);
    this.joystickLabel = this.add
      .text(jx, jy - halfBase - 12, 'ДЖОЙСТИК', {
        ...DISPLAY_FONT,
        fontSize: '9px',
        color: '#cbd5e1',
        stroke: '#0b0e19',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(15);

    this.joystickArrowUp = this.add
      .image(jx, jy - JOYSTICK_ARROW_OFFSET, 'joy-chevron')
      .setDepth(14.8)
      .setTint(0x2e5e44);
    this.joystickArrowDown = this.add
      .image(jx, jy + JOYSTICK_ARROW_OFFSET, 'joy-chevron')
      .setAngle(180)
      .setDepth(14.8)
      .setTint(0x5e2b36);
    this.joystickArrowLeft = this.add
      .image(jx - JOYSTICK_ARROW_OFFSET, jy, 'joy-chevron')
      .setAngle(-90)
      .setDepth(14.8)
      .setTint(0x334766);
    this.joystickArrowRight = this.add
      .image(jx + JOYSTICK_ARROW_OFFSET, jy, 'joy-chevron')
      .setAngle(90)
      .setDepth(14.8)
      .setTint(0x334766);

    // Пиксельная линия траектории (4 квадрата от центра чаши к ручке джойстика)
    this.joystickShaftDots = [];
    for (let i = 0; i < JOYSTICK_SHAFT_DOTS; i++) {
      const size = i === JOYSTICK_SHAFT_DOTS - 1 ? 10 : 8;
      const dot = this.add
        .rectangle(jx, jy, size, size, 0x63c74d, 0.95)
        .setStrokeStyle(2, 0x0b0e19)
        .setDepth(15.2)
        .setVisible(false);
      this.joystickShaftDots.push(dot);
    }

    this.joystickKnob = this.add.image(jx, jy, 'joy-knob-idle').setDepth(16);

    // Большая правая сенсорная область: в какую точку палец лёг — туда сразу переносится центр джойстика
    const zoneTop = Math.round(height * 0.36);
    const zoneLeft = nitroRightEdge;
    const zoneW = width - zoneLeft;
    const zoneH = height - zoneTop;
    this.add
      .rectangle(zoneLeft + zoneW / 2, zoneTop + zoneH / 2, zoneW, zoneH, 0x000000, 0.001)
      .setDepth(13.8)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        if (this.state !== 'racing' && this.state !== 'countdown') return;
        if (this.joystickPointerId !== null) return;
        this.joystickPointerId = pointer.id;
        this.joystickOriginX = pointer.x;
        this.joystickOriginY = pointer.y;
        this.setJoystickAnchor(
          Phaser.Math.Clamp(pointer.x, this.joystickMinX, this.joystickMaxX),
          Phaser.Math.Clamp(pointer.y, this.joystickMinY, this.joystickMaxY),
        );
        this.joystickInputX = 0;
        this.joystickInputY = 0;
        this.refreshJoystickVisual();
      });
  }

  /** Пиксельная аркадная кнопка ⚡ НИТРО под левый большой палец (в одном стиле с джойстиком). */
  private createMobileNitroButton(centerX: number, centerY: number, w: number, h: number): void {
    const padX = 12;
    this.nitroBarWidth = w - padX * 2;
    this.nitroBarHeight = 14;

    const outerOutline = this.add.rectangle(0, 0, w + 8, h + 8, 0x090d18, 0.96);
    this.nitroCardBg = this.add
      .rectangle(0, 0, w, h, 0x0f1424, 0.92)
      .setStrokeStyle(3, 0x38bdf8, 0.95)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => {
        if (this.state === 'racing') this.tryActivateNitro(this.time.now);
      });
    this.nitroAccentBar = this.add.rectangle(0, -h / 2 + 4, w - 4, 6, 0x38bdf8);

    // 4 пиксельные заклёпки по углам (как у базы джойстика)
    const rivetOffsets: Array<[number, number]> = [
      [-w / 2 + 10, -h / 2 + 14],
      [w / 2 - 10, -h / 2 + 14],
      [-w / 2 + 10, h / 2 - 10],
      [w / 2 - 10, h / 2 - 10],
    ];
    const rivets = rivetOffsets.map(([rx, ry]) =>
      this.add.rectangle(rx, ry, 4, 4, 0x64748b, 0.9).setStrokeStyle(1, 0x090d18),
    );

    const bolt = this.add.image(0, -30, 'nitro-bolt').setScale(1.15);
    const title = this.add
      .text(0, 6, 'НИТРО', {
        ...DISPLAY_FONT,
        fontSize: '13px',
        color: '#ffffff',
        stroke: '#090d18',
        strokeThickness: 4,
      })
      .setOrigin(0.5);

    this.nitroText = this.add
      .text(0, 27, 'ЖМИ!', {
        ...DISPLAY_FONT,
        fontSize: '10px',
        color: '#7dd3fc',
      })
      .setOrigin(0.5);

    // Скрытые служебные элементы, чтобы updateHud() работал одинаково для ПК и телефона
    this.nitroSpaceBg = this.add.rectangle(0, 0, 1, 1, 0x38bdf8).setVisible(false);
    this.nitroSpaceLabel = this.add.text(0, 0, '', { ...DISPLAY_FONT, fontSize: '8px' }).setVisible(false);
    this.nitroPctText = this.add.text(0, 0, '100%', { ...UI_FONT, fontSize: '10px' }).setVisible(false);

    const barY = h / 2 - 20;
    const barTrack = this.add
      .rectangle(0, barY, this.nitroBarWidth, this.nitroBarHeight, 0x172036)
      .setStrokeStyle(2, 0x3b4a6e);

    this.nitroBarFill = this.add
      .rectangle(-this.nitroBarWidth / 2 + 1, barY, this.nitroBarWidth - 2, this.nitroBarHeight - 4, 0x38bdf8)
      .setOrigin(0, 0.5);

    const ticks = [0.25, 0.5, 0.75].map((ratio) =>
      this.add.rectangle(
        -this.nitroBarWidth / 2 + this.nitroBarWidth * ratio,
        barY,
        2,
        this.nitroBarHeight - 2,
        0x090d18,
        0.85,
      ),
    );

    this.nitroCard = this.add
      .container(centerX, centerY, [
        outerOutline,
        this.nitroCardBg,
        this.nitroAccentBar,
        ...rivets,
        bolt,
        title,
        this.nitroText,
        this.nitroSpaceBg,
        this.nitroSpaceLabel,
        this.nitroPctText,
        barTrack,
        this.nitroBarFill,
        ...ticks,
      ])
      .setDepth(15);
  }

  /** Переносит базу и стрелки плавающего джойстика в точку (cx, cy). */
  private setJoystickAnchor(cx: number, cy: number): void {
    this.joystickCenterX = cx;
    this.joystickCenterY = cy;
    this.joystickBase?.setPosition(cx, cy);
    this.joystickLabel?.setPosition(cx, cy - JOYSTICK_BASE_SIZE / 2 - 12);
    this.joystickArrowUp?.setPosition(cx, cy - JOYSTICK_ARROW_OFFSET);
    this.joystickArrowDown?.setPosition(cx, cy + JOYSTICK_ARROW_OFFSET);
    this.joystickArrowLeft?.setPosition(cx - JOYSTICK_ARROW_OFFSET, cy);
    this.joystickArrowRight?.setPosition(cx + JOYSTICK_ARROW_OFFSET, cy);
  }

  private releaseJoystick(): void {
    this.joystickPointerId = null;
    this.joystickInputX = 0;
    this.joystickInputY = 0;
    this.setJoystickAnchor(this.joystickRestX, this.joystickRestY);
    this.refreshJoystickVisual();
  }

  private resetMobileInputs(): void {
    this.releaseJoystick();
  }

  private updateJoystickFromPointer(pointerX: number, pointerY: number): void {
    let dx = pointerX - this.joystickOriginX;
    let dy = pointerY - this.joystickOriginY;
    const dist = Math.hypot(dx, dy);
    if (dist > JOYSTICK_RADIUS) {
      const scale = JOYSTICK_RADIUS / dist;
      dx *= scale;
      dy *= scale;
    }

    this.joystickInputX = dx / JOYSTICK_RADIUS;
    this.joystickInputY = -dy / JOYSTICK_RADIUS; // вверх = положительный газ, вниз = тормоз
    this.refreshJoystickVisual();
  }

  private refreshJoystickVisual(): void {
    if (!this.joystickKnob) return;
    const isActive = this.joystickPointerId !== null;
    const offsetX = this.joystickInputX * JOYSTICK_VISUAL_RADIUS;
    const offsetY = -this.joystickInputY * JOYSTICK_VISUAL_RADIUS;
    const knobX = this.joystickCenterX + offsetX;
    const knobY = this.joystickCenterY + offsetY;

    this.joystickKnob
      .setTexture(isActive ? 'joy-knob-active' : 'joy-knob-idle')
      .setPosition(knobX, knobY)
      .setScale(isActive ? 1.05 : 1);

    const magnitude = Math.hypot(this.joystickInputX, this.joystickInputY);
    const isForward = isActive && this.joystickInputY > JOYSTICK_Y_DEADZONE;
    const isBraking = isActive && this.joystickInputY < -JOYSTICK_Y_DEADZONE;
    const isLeft = isActive && this.joystickInputX < -JOYSTICK_X_DEADZONE;
    const isRight = isActive && this.joystickInputX > JOYSTICK_X_DEADZONE;

    const shaftColor = isBraking ? 0xff4d5a : isForward ? 0x63c74d : 0xfee761;
    for (let i = 0; i < this.joystickShaftDots.length; i++) {
      const dot = this.joystickShaftDots[i]!;
      const visible = isActive && magnitude > 0.08;
      dot.setVisible(visible);
      if (visible) {
        const t = (i + 1) / (this.joystickShaftDots.length + 1);
        dot.setPosition(this.joystickCenterX + offsetX * t, this.joystickCenterY + offsetY * t).setFillStyle(shaftColor);
      }
    }

    this.joystickArrowUp?.setTint(isForward ? 0x63c74d : 0x2e5e44);
    this.joystickArrowDown?.setTint(isBraking ? 0xff4d5a : 0x5e2b36);
    this.joystickArrowLeft?.setTint(isLeft ? 0xfee761 : 0x334766);
    this.joystickArrowRight?.setTint(isRight ? 0xfee761 : 0x334766);
  }

  /** Выделенный крупный индикатор НИТРО — сразу видно готовность, на мобильном это большая кнопка. */
  private createNitroModule(centerX: number, centerY: number, w: number, h: number): void {
    const compact = h < 80;
    const narrow = w < 180;
    const padX = narrow ? 10 : 12;
    const left = -w / 2 + padX;
    const right = w / 2 - padX;
    this.nitroBarWidth = w - padX * 2;
    this.nitroBarHeight = compact ? 14 : NITRO_BAR_HEIGHT;

    this.nitroCardBg = this.add
      .rectangle(0, 0, w, h, 0x0f1424, 0.9)
      .setStrokeStyle(2, 0x38bdf8, 0.95)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => {
        if (this.state === 'racing') this.tryActivateNitro(this.time.now);
      });
    this.nitroAccentBar = this.add.rectangle(0, -h / 2 + 2, w, 4, 0x38bdf8);

    const headerY = compact ? -14 : -34;
    const header = this.add
      .text(left, headerY, '⚡ НИТРО', {
        ...DISPLAY_FONT,
        fontSize: narrow ? '10px' : compact ? '11px' : '12px',
        color: '#7dd3fc',
      })
      .setOrigin(0, 0.5);

    this.nitroSpaceBg = this.add
      .rectangle(right - 27, headerY, 54, 18, 0x38bdf8)
      .setStrokeStyle(1, 0x7dd3fc)
      .setVisible(!narrow);
    this.nitroSpaceLabel = this.add
      .text(right - 27, headerY, this.isMobileUi ? 'ЖМИ!' : 'SPACE', {
        ...DISPLAY_FONT,
        fontSize: '9px',
        color: '#0f1424',
      })
      .setOrigin(0.5)
      .setVisible(!narrow);

    this.nitroText = this.add
      .text(narrow ? right : compact ? left + 84 : left, compact ? headerY : -4, 'ГОТОВО!', {
        ...DISPLAY_FONT,
        fontSize: narrow ? '9px' : compact ? '11px' : '15px',
        color: '#7dd3fc',
      })
      .setOrigin(narrow ? 1 : 0, 0.5);

    this.nitroPctText = this.add
      .text(right, compact ? 15 : -4, '100%', {
        ...UI_FONT,
        fontSize: compact ? '11px' : '13px',
        color: '#94e2ff',
      })
      .setOrigin(1, 0.5)
      .setVisible(!compact);

    const barY = compact ? 14 : 26;
    const barTrack = this.add
      .rectangle(0, barY, this.nitroBarWidth, this.nitroBarHeight, 0x172036)
      .setStrokeStyle(1, 0x3b4a6e);

    this.nitroBarFill = this.add
      .rectangle(-this.nitroBarWidth / 2 + 1, barY, this.nitroBarWidth - 2, this.nitroBarHeight - 4, 0x38bdf8)
      .setOrigin(0, 0.5);

    // 3 деления внутри шкалы, чтобы визуально лучше считывать прогресс перезарядки
    const ticks = [0.25, 0.5, 0.75].map((ratio) =>
      this.add.rectangle(
        -this.nitroBarWidth / 2 + this.nitroBarWidth * ratio,
        barY,
        2,
        this.nitroBarHeight - 2,
        0x0f1424,
        0.7,
      ),
    );

    this.nitroCard = this.add
      .container(centerX, centerY, [
        this.nitroCardBg,
        this.nitroAccentBar,
        header,
        this.nitroSpaceBg,
        this.nitroSpaceLabel,
        this.nitroText,
        this.nitroPctText,
        barTrack,
        this.nitroBarFill,
        ...ticks,
      ])
      .setDepth(15);
  }

  /** Компактные кнопки в левом нижнем углу: только H (Помощь) и ESC (Пауза). */
  private createQuickKeysBar(leftX: number, topY: number): void {
    const btnW = 96;
    const btnH = 46;
    const gap = 8;

    const makeKeyBtn = (
      x: number,
      keyLabel: string,
      keyW: number,
      keyColor: number,
      keyTextColor: string,
      caption: string,
      onClick: () => void,
    ) => {
      const bg = this.add
        .rectangle(x, topY, btnW, btnH, 0x0f1424, 0.86)
        .setOrigin(0, 0)
        .setStrokeStyle(1, 0x3b4a6e, 0.9)
        .setDepth(9)
        .setInteractive({ useHandCursor: true })
        .on('pointerover', () => {
          bg.setFillStyle(0x1b2440, 0.94).setStrokeStyle(1, keyColor, 1);
          raceSfx.playUiHover();
        })
        .on('pointerout', () => bg.setFillStyle(0x0f1424, 0.86).setStrokeStyle(1, 0x3b4a6e, 0.9))
        .on('pointerdown', () => {
          raceSfx.playUiClick();
          onClick();
        });

      const capCenterX = x + 10 + keyW / 2;
      const centerY = topY + btnH / 2;
      this.add
        .rectangle(capCenterX, centerY, keyW, 24, 0x1b2540)
        .setStrokeStyle(1, keyColor, 0.9)
        .setDepth(10);
      this.add
        .text(capCenterX, centerY, keyLabel, {
          ...DISPLAY_FONT,
          fontSize: keyLabel.length > 1 ? '9px' : '11px',
          color: keyTextColor,
        })
        .setOrigin(0.5)
        .setDepth(11);
      this.add
        .text(x + 16 + keyW, centerY, caption, {
          ...UI_FONT,
          fontSize: '12px',
          color: '#e2e8f0',
        })
        .setOrigin(0, 0.5)
        .setDepth(10);
    };

    makeKeyBtn(leftX, 'H', 22, 0xfee761, '#fee761', 'Помощь', () => this.toggleHelp(this.time.now));
    makeKeyBtn(leftX + btnW + gap, 'ESC', 32, 0x94a3b8, '#ffffff', 'Пауза', () => this.togglePause(this.time.now));
  }

  /** Затемнение экрана и надпись ПАУЗА — поверх всего, скрыто до нажатия Esc или кнопки ПАУЗА. */
  private createPauseOverlay(): void {
    const { width, height } = this.scale;
    const cardW = Math.min(460, width - 36);
    const cardH = 318;
    const shade = this.add.rectangle(0, 0, width, height, 0x0c0f1a, 0.78).setOrigin(0, 0).setInteractive();
    const card = this.add
      .rectangle(width / 2, height / 2, cardW, cardH, 0x151b2e, 0.96)
      .setStrokeStyle(2, 0x425075);
    const accent = this.add.rectangle(width / 2, height / 2 - cardH / 2 + 2, cardW, 4, 0xfee761);
    const title = this.add
      .text(width / 2, height / 2 - 96, 'ПАУЗА', {
        ...DISPLAY_FONT,
        fontSize: this.isPortrait ? '36px' : '44px',
        color: '#fee761',
      })
      .setOrigin(0.5);
    const hintText = this.isMobileUi
      ? 'Нажми «ПРОДОЛЖИТЬ», чтобы вернуться на трассу'
      : 'Esc — продолжить   ·   H — помощь   ·   Q — меню';
    const hint = this.add
      .text(width / 2, height / 2 - 34, hintText, {
        ...UI_FONT,
        fontSize: '14px',
        color: '#c0cbdc',
        align: 'center',
        wordWrap: { width: cardW - 36 },
      })
      .setOrigin(0.5);

    const resumeBtn = this.add
      .text(width / 2, height / 2 + 20, this.isMobileUi ? 'ПРОДОЛЖИТЬ' : 'ПРОДОЛЖИТЬ [Esc]', {
        ...DISPLAY_FONT,
        fontSize: '13px',
        color: '#121524',
        backgroundColor: '#fee761',
        padding: { x: 22, y: 11 },
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true })
      .on('pointerover', () => {
        resumeBtn.setBackgroundColor('#fff08a');
        raceSfx.playUiHover();
      })
      .on('pointerout', () => resumeBtn.setBackgroundColor('#fee761'))
      .on('pointerdown', () => {
        raceSfx.playUiClick();
        this.resumeGame(this.time.now);
      });

    const soundLabel = () => (raceSfx.isMuted() ? '🔇 ЗВУК: ВЫКЛ' : '🔊 ЗВУК: ВКЛ');
    const soundBtn = this.add
      .text(width / 2, height / 2 + 72, soundLabel(), {
        ...DISPLAY_FONT,
        fontSize: '12px',
        color: raceSfx.isMuted() ? '#94a3b8' : '#7dd3fc',
        backgroundColor: '#1d2742',
        padding: { x: 20, y: 10 },
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true })
      .on('pointerover', () => {
        soundBtn.setBackgroundColor('#2a385c');
        raceSfx.playUiHover();
      })
      .on('pointerout', () => soundBtn.setBackgroundColor('#1d2742'))
      .on('pointerdown', () => {
        const muted = raceSfx.toggleMuted();
        if (!muted) raceSfx.playUiClick();
        soundBtn.setText(soundLabel()).setColor(muted ? '#94a3b8' : '#7dd3fc');
      });

    const menuBtn = this.add
      .text(width / 2, height / 2 + 122, this.isMobileUi ? 'В ГЛАВНОЕ МЕНЮ' : 'В ГЛАВНОЕ МЕНЮ [Q]', {
        ...DISPLAY_FONT,
        fontSize: '12px',
        color: '#ffffff',
        backgroundColor: '#26314d',
        padding: { x: 20, y: 10 },
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true })
      .on('pointerover', () => {
        menuBtn.setBackgroundColor('#364468');
        raceSfx.playUiHover();
      })
      .on('pointerout', () => menuBtn.setBackgroundColor('#26314d'))
      .on('pointerdown', () => {
        raceSfx.playUiBack();
        this.exitToMenu();
      });

    this.pauseOverlay = this.add
      .container(0, 0, [shade, card, accent, title, hint, resumeBtn, soundBtn, menuBtn])
      .setDepth(30)
      .setVisible(false);
  }

  /** Внутриигровая карточка помощи по клавише H или кнопке ? ПОМОЩЬ. */
  private createHelpOverlay(): void {
    const { width, height } = this.scale;
    const modalW = Math.min(560, width - 24);
    const modalH = this.isPortrait ? 470 : 458;
    const cx = width / 2;
    const cy = height / 2;

    const shade = this.add.rectangle(0, 0, width, height, 0x0c0f1a, 0.82).setOrigin(0, 0).setInteractive();
    const card = this.add.rectangle(cx, cy, modalW, modalH, 0x151b2e, 0.97).setStrokeStyle(2, 0x425075);
    const accent = this.add.rectangle(cx, cy - modalH / 2 + 2, modalW, 4, 0x38bdf8);
    const title = this.add
      .text(cx, cy - modalH / 2 + 34, 'ПОМОЩЬ · УПРАВЛЕНИЕ', {
        ...DISPLAY_FONT,
        fontSize: this.isPortrait ? '17px' : '21px',
        color: '#fee761',
      })
      .setOrigin(0.5);

    const items: Phaser.GameObjects.GameObject[] = [shade, card, accent, title];

    const bindings: Array<[string, string, boolean]> = [
      ['ЛЕВАЯ РУКА', 'Кнопка ⚡ НИТРО — быстрый рывок', true],
      ['ПРАВАЯ РУКА', '2D-джойстик: вверх газ, вбок траектория, вниз тормоз', true],
      ['↑ / W', 'Газ — разгон машины (до 180 км/ч)', false],
      ['↓ / S', 'Тормоз — снижение скорости', false],
      ['← → / A D', 'Руль — перестроение по полосам', false],
      ['SPACE / ⚡', `Нитро — быстрый рывок до ${GAME_CONFIG.nitroMaxSpeedKmh} км/ч`, false],
      ['H / ESC', 'Помощь / Пауза в заезде', false],
      ['Q', 'Выйти в главное меню', false],
    ];

    const capW = this.isPortrait ? 112 : 122;
    const rowLeft = cx - modalW / 2 + (this.isPortrait ? 16 : 28);
    const descMaxW = modalW - capW - (this.isPortrait ? 44 : 74);
    const startY = cy - modalH / 2 + 78;
    const rowStep = this.isPortrait ? 38 : 36;

    bindings.forEach(([keyText, descText, isMobileRow], i) => {
      const rowY = startY + i * rowStep;
      const cap = this.add
        .rectangle(rowLeft + capW / 2, rowY, capW, 26, isMobileRow ? 0x13283d : 0x1d2640)
        .setStrokeStyle(1, isMobileRow ? 0x38bdf8 : 0x52638a);
      const capLabel = this.add
        .text(rowLeft + capW / 2, rowY, keyText, {
          ...DISPLAY_FONT,
          fontSize: this.isPortrait ? '8px' : '9px',
          color: isMobileRow ? '#7dd3fc' : '#fee761',
        })
        .setOrigin(0.5);
      const desc = this.add
        .text(rowLeft + capW + 12, rowY, descText, {
          ...UI_FONT_REGULAR,
          fontSize: this.isPortrait ? '13px' : '14px',
          color: '#e2e8f0',
          wordWrap: { width: descMaxW },
        })
        .setOrigin(0, 0.5);
      items.push(cap, capLabel, desc);
    });

    const btnY = cy + modalH / 2 - 42;
    const resumeBtn = this.add
      .text(cx - (this.isPortrait ? 78 : 88), btnY, this.isMobileUi ? 'ПРОДОЛЖИТЬ' : 'ПРОДОЛЖИТЬ [H]', {
        ...DISPLAY_FONT,
        fontSize: '12px',
        color: '#121524',
        backgroundColor: '#fee761',
        padding: { x: 16, y: 11 },
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true })
      .on('pointerover', () => {
        resumeBtn.setBackgroundColor('#fff08a');
        raceSfx.playUiHover();
      })
      .on('pointerout', () => resumeBtn.setBackgroundColor('#fee761'))
      .on('pointerdown', () => {
        raceSfx.playUiClick();
        this.resumeGame(this.time.now);
      });

    const menuBtn = this.add
      .text(cx + (this.isPortrait ? 96 : 114), btnY, this.isMobileUi ? 'В МЕНЮ' : 'В МЕНЮ [Q]', {
        ...DISPLAY_FONT,
        fontSize: '12px',
        color: '#ffffff',
        backgroundColor: '#26314d',
        padding: { x: 16, y: 11 },
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true })
      .on('pointerover', () => {
        menuBtn.setBackgroundColor('#364468');
        raceSfx.playUiHover();
      })
      .on('pointerout', () => menuBtn.setBackgroundColor('#26314d'))
      .on('pointerdown', () => {
        raceSfx.playUiBack();
        this.exitToMenu();
      });

    items.push(resumeBtn, menuBtn);
    this.helpOverlay = this.add.container(0, 0, items).setDepth(31).setVisible(false);
  }

  private createInput(): void {
    if (!this.input.keyboard) {
      throw new Error('Keyboard input is unavailable.');
    }

    this.cursors = this.input.keyboard.createCursorKeys();
    this.wasd = this.input.keyboard.addKeys({
      up: Phaser.Input.Keyboard.KeyCodes.W,
      down: Phaser.Input.Keyboard.KeyCodes.S,
      left: Phaser.Input.Keyboard.KeyCodes.A,
      right: Phaser.Input.Keyboard.KeyCodes.D,
    }) as Record<'up' | 'down' | 'left' | 'right', Phaser.Input.Keyboard.Key>;
    this.nitroKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
    this.restartKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.R);
    this.nextKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER);
    this.garageKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.M);
    this.pauseKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);
    this.helpKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.H);
    this.menuKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.Q);
    this.input.keyboard.on('keydown', () => raceSfx.unlock());
    this.input.on('pointerdown', () => raceSfx.unlock());

    this.createTouchInput();
  }

  /** Глобальное отслеживание мультитача: движение правого 2D-джойстика и отпускание пальца. */
  private createTouchInput(): void {
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (pointer.id !== this.joystickPointerId || !pointer.isDown) return;
      this.updateJoystickFromPointer(pointer.x, pointer.y);
    });

    const releasePointer = (pointer: Phaser.Input.Pointer) => {
      if (pointer.id === this.joystickPointerId) this.releaseJoystick();
    };
    this.input.on('pointerup', releasePointer);
    this.input.on('pointerupoutside', releasePointer);
    this.input.on('gameout', () => this.resetMobileInputs());
  }

  private clampCarX(x: number): number {
    const half = this.player.displayWidth / 2;
    return Phaser.Math.Clamp(x, this.roadLeft + half, this.roadLeft + ROAD_WIDTH - half);
  }

  /**
   * Phaser запоминает нажатие клавиши, пока его не прочитает JustDown.
   * Нажатия Space/R/M/Enter/Q/H, сделанные раньше (в гонке, на отсчёте, на паузе),
   * не должны срабатывать в новом состоянии — читаем их и выбрасываем.
   * key.reset() не подходит: он «отпускает» зажатую клавишу, и автоповтор нажмёт её снова.
   */
  private forgetKeyPresses(): void {
    for (const key of [this.nitroKey, this.restartKey, this.nextKey, this.garageKey, this.menuKey, this.helpKey]) {
      Phaser.Input.Keyboard.JustDown(key);
    }
  }

  // --- Пауза и помощь (Esc / H) ---

  private togglePause(time: number): void {
    if (this.state === 'paused') this.resumeGame(time);
    else if (this.state === 'racing' || this.state === 'countdown') this.pauseGame(time);
    // после аварии и финиша пауза не нужна — там игра и так стоит
  }

  private toggleHelp(time: number): void {
    if (this.state === 'help') {
      this.resumeGame(time);
    } else if (this.state === 'racing' || this.state === 'countdown') {
      this.openHelp(time);
    } else if (this.state === 'paused') {
      this.pauseOverlay.setVisible(false);
      this.helpOverlay.setVisible(true);
      this.state = 'help';
    }
  }

  private pauseGame(time: number): void {
    this.stateBeforePause = this.state;
    this.state = 'paused';
    this.pausedAt = time;
    this.resetMobileInputs();
    raceSfx.stopNitro();
    raceSfx.stopBraking();
    raceSfx.setMusicPaused(true);
    this.tweens.pauseAll(); // замирают всплывающие надписи и отлетающие препятствия
    this.anims.pauseAll(); // и мигалки с рабочими
    this.centerText.setVisible(false); // отсчёт 3-2-1 не должен наезжать на PAUSE; updateCountdown покажет его снова
    this.pauseOverlay.setVisible(true);
  }

  private openHelp(time: number): void {
    this.stateBeforePause = this.state;
    this.state = 'help';
    this.pausedAt = time;
    this.resetMobileInputs();
    raceSfx.stopNitro();
    raceSfx.stopBraking();
    raceSfx.setMusicPaused(true);
    this.tweens.pauseAll();
    this.anims.pauseAll();
    this.centerText.setVisible(false);
    this.helpOverlay.setVisible(true);
  }

  private resumeGame(time: number): void {
    // Таймеры хранят момент времени, а time шёл и во время паузы.
    // Сдвигаем их на длину паузы, иначе нитро, занос и неуязвимость «сгорят» на паузе.
    const pauseDuration = time - this.pausedAt;
    this.raceStartAt += pauseDuration;
    this.nitroUntil += pauseDuration;
    this.nitroReadyAt += pauseDuration;
    this.invulnerableUntil += pauseDuration;
    this.slipUntil += pauseDuration;

    this.forgetKeyPresses();
    this.tweens.resumeAll();
    this.anims.resumeAll();
    this.pauseOverlay.setVisible(false);
    this.helpOverlay.setVisible(false);
    this.state = this.stateBeforePause;

    const remainingNitroMs = this.nitroUntil - time;
    if (this.state === 'racing' && remainingNitroMs > 150) {
      raceSfx.playNitroBoost(remainingNitroMs);
    }
    if (this.state === 'racing') {
      raceSfx.setMusicPaused(false);
    }
  }

  // --- Подсказка перед уровнем ---

  /** Затемнение с заголовком, картинками и текстом из levels.ts; гонка ждёт Enter или тап. */
  private showTutorial(): void {
    const tutorial = this.level.tutorial;
    if (!tutorial) return;
    this.state = 'tutorial';

    const { width, height } = this.scale;
    const shade = this.add.rectangle(0, 0, width, height, 0x1a1c2c, 0.9).setOrigin(0, 0).setInteractive();
    const title = this.add
      .text(width / 2, this.isPortrait ? 92 : 76, tutorial.title, {
        ...DISPLAY_FONT,
        fontSize: this.isPortrait ? '24px' : '30px',
        color: '#feae34',
        stroke: '#1a1c2c',
        strokeThickness: 6,
        align: 'center',
        wordWrap: { width: width - 48 },
      })
      .setOrigin(0.5);
    const iconSpacing = this.isPortrait
      ? Math.min(115, (width - 88) / Math.max(1, tutorial.icons.length - 1))
      : TUTORIAL_ICON_SPACING;
    const baseIconScale = tutorial.iconScale ?? GAME_CONFIG.roadworksSpriteScale;
    const iconScale = this.isPortrait ? baseIconScale * 0.78 : baseIconScale;
    const firstIconX = width / 2 - ((tutorial.icons.length - 1) * iconSpacing) / 2;
    const iconsY = this.isPortrait ? 200 : 176;
    const icons = tutorial.icons.map((key, i) =>
      this.add.image(firstIconX + i * iconSpacing, iconsY, key).setScale(iconScale),
    );
    const text = this.add
      .text(width / 2, this.isPortrait ? 286 : 246, tutorial.text, {
        ...UI_FONT_REGULAR,
        fontSize: this.isPortrait ? '17px' : '19px',
        color: '#ffffff',
        align: 'center',
        lineSpacing: 7,
        wordWrap: { width: width - 48 },
      })
      .setOrigin(0.5, 0);
    const hint = this.add
      .text(width / 2, height - 86, this.isMobileUi ? 'ПОНЯТНО, ПОЕХАЛИ!' : 'Enter — понятно, поехали!', {
        ...DISPLAY_FONT,
        fontSize: this.isPortrait ? '15px' : '17px',
        color: '#1a1c2c',
        backgroundColor: '#fee761',
        padding: { x: 22, y: 12 },
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true })
      .on('pointerover', () => raceSfx.playUiHover())
      .on('pointerdown', () => {
        raceSfx.playUiConfirm();
        this.dismissTutorial(this.time.now);
      });

    this.tutorialPanel = this.add.container(0, 0, [shade, title, ...icons, text, hint]).setDepth(28);
  }

  private handleTutorialInput(time: number): void {
    if (Phaser.Input.Keyboard.JustDown(this.menuKey)) {
      this.exitToMenu();
      return;
    }
    if (!Phaser.Input.Keyboard.JustDown(this.nextKey)) return;
    this.dismissTutorial(time);
  }

  private dismissTutorial(time: number): void {
    this.seenTutorials.add(this.levelIndex);
    this.tutorialPanel?.destroy();
    this.tutorialPanel = undefined;
    this.forgetKeyPresses();
    this.state = 'countdown';
    this.raceStartAt = time + GAME_CONFIG.countdownMs; // отсчёт 3-2-1 начинается после подсказки
  }

  // --- Старт ---

  private updateCountdown(time: number): void {
    const left = this.raceStartAt - time;
    if (left > 0) {
      this.centerText
        .setY(this.scale.height / 2 - 40)
        .setText(`${this.level.name}\n\n${Math.ceil(left / 1000)}`)
        .setVisible(true);
      return;
    }

    this.state = 'racing';
    this.forgetKeyPresses(); // Space, нажатый на отсчёте, не включает нитро на старте
    this.centerText.setVisible(false);
    this.showPopup(this.scale.width / 2, this.scale.height / 2, 'GO!', '#63c74d');
    if (this.level.musicTrack) {
      raceSfx.startMusic(this.level.musicTrack);
    }
    track('race_start', {
      level: this.levelIndex + 1,
      car_id: this.selectedCarId,
      device: getDeviceType(),
    });
  }

  // --- Игрок ---

  private isDown(dir: 'up' | 'down' | 'left' | 'right'): boolean {
    return this.cursors[dir].isDown || this.wasd[dir].isDown;
  }

  private tryActivateNitro(time: number): void {
    if (time < this.nitroReadyAt) return;
    this.nitroUntil = time + GAME_CONFIG.nitroDurationMs;
    this.nitroReadyAt = time + GAME_CONFIG.nitroCooldownMs;
    this.nitroWasReady = false;
    raceSfx.playNitroBoost(GAME_CONFIG.nitroDurationMs);
    this.showPopup(this.player.x, this.player.y - 50, '⚡ НИТРО!', '#fee761');
    track('nitro_used', {
      level: this.levelIndex + 1,
      phase: this.phase,
      device: getDeviceType(),
    });
  }

  private updateSpeed(time: number, seconds: number): void {
    if (Phaser.Input.Keyboard.JustDown(this.nitroKey)) {
      this.tryActivateNitro(time);
    }

    const keyGas = this.isDown('up');
    const keyBrake = this.isDown('down');
    const joyThrottle =
      this.joystickInputY > JOYSTICK_Y_DEADZONE
        ? Phaser.Math.Clamp(
            (this.joystickInputY - JOYSTICK_Y_DEADZONE) / (JOYSTICK_FULL_THROTTLE_Y - JOYSTICK_Y_DEADZONE),
            0,
            1,
          )
        : 0;
    const joyBrake =
      this.joystickInputY < -JOYSTICK_Y_DEADZONE
        ? Phaser.Math.Clamp((-this.joystickInputY - JOYSTICK_Y_DEADZONE) / (1 - JOYSTICK_Y_DEADZONE), 0, 1)
        : 0;

    const isBrake = keyBrake || joyBrake > 0;
    const hasNitro = time < this.nitroUntil;
    const maxSpeed = hasNitro
      ? Math.min(this.rules.maxSpeed * GAME_CONFIG.nitroSpeedBonus, MAX_NITRO_SPEED_PX)
      : Math.min(this.rules.maxSpeed, MAX_PLAYER_SPEED_PX);

    if (hasNitro) {
      this.speed += GAME_CONFIG.nitroAcceleration * seconds;
    } else if (isBrake) {
      const brakeFactor = keyBrake ? 1 : joyBrake;
      this.speed -= GAME_CONFIG.brake * brakeFactor * seconds;
    } else if (keyGas || joyThrottle > 0) {
      const throttle = keyGas ? 1 : joyThrottle;
      const targetSpeed = maxSpeed * (0.65 + 0.35 * throttle);
      if (this.speed <= targetSpeed) {
        this.speed = Math.min(
          targetSpeed,
          this.speed + GAME_CONFIG.acceleration * this.rules.accelerationFactor * (0.75 + 0.25 * throttle) * seconds,
        );
      } else {
        this.speed = Math.max(targetSpeed, this.speed - GAME_CONFIG.coastSlowdown * seconds);
      }
    } else {
      this.speed -= GAME_CONFIG.coastSlowdown * seconds;
    }

    // после нитро скорость плавно возвращается к обычному пределу (до 180 км/ч)
    if (this.speed > maxSpeed) this.speed = Math.max(maxSpeed, this.speed - GAME_CONFIG.brake * seconds);
    this.speed = Phaser.Math.Clamp(this.speed, 0, MAX_NITRO_SPEED_PX);

    const isBrakingAudio = !hasNitro && isBrake && this.speed > BRAKE_SOUND_MIN_SPEED;
    const speedRatio = Phaser.Math.Clamp(this.speed / MAX_PLAYER_SPEED_PX, 0, 1);
    raceSfx.updateBraking(isBrakingAudio, speedRatio);
  }

  private steer(time: number, seconds: number): void {
    let keyDx = 0;
    if (this.isDown('left')) keyDx -= 1;
    if (this.isDown('right')) keyDx += 1;

    let desiredVx = 0;
    let steerAxis = 0;
    if (keyDx !== 0) {
      steerAxis = keyDx;
      desiredVx = keyDx * GAME_CONFIG.steerSpeed;
    } else {
      const absX = Math.abs(this.joystickInputX);
      if (absX > JOYSTICK_X_DEADZONE) {
        const normalized = (absX - JOYSTICK_X_DEADZONE) / (1 - JOYSTICK_X_DEADZONE);
        const curved = Math.pow(normalized, JOYSTICK_STEER_EXPONENT);
        steerAxis = Math.sign(this.joystickInputX) * curved;
        desiredVx = steerAxis * GAME_CONFIG.steerSpeed * JOYSTICK_STEER_MULTIPLIER;
      }
    }

    // Мягкий занос на льду и снегу (Уровень 4): лёгкая инерция руля и плавно затухающий увод в сторону на ~1 с
    if (time < this.slipUntil) {
      const remainRatio = Phaser.Math.Clamp((this.slipUntil - time) / GAME_CONFIG.iceSlipDurationMs, 0, 1);
      const driftVx = this.slipDriftVelocity * remainRatio;
      const targetVx = desiredVx + driftVx;
      this.lateralVelocity = Phaser.Math.Linear(
        this.lateralVelocity,
        targetVx,
        Math.min(1, seconds * GAME_CONFIG.iceSlipSteeringLerp),
      );
      this.player.x = this.clampCarX(this.player.x + this.lateralVelocity * seconds);
      const slideTilt = Phaser.Math.Clamp(
        (this.lateralVelocity / GAME_CONFIG.steerSpeed) * (STEER_TILT_DEG + GAME_CONFIG.iceSlipTiltExtraDeg),
        -(STEER_TILT_DEG + GAME_CONFIG.iceSlipTiltExtraDeg),
        STEER_TILT_DEG + GAME_CONFIG.iceSlipTiltExtraDeg,
      );
      this.player.angle = Phaser.Math.Linear(this.player.angle, slideTilt, Math.min(1, seconds * 12));

      if (time >= this.slipSparkAt && this.speed > 40) {
        this.slipSparkAt = time + 95;
        this.spawnIceSlipSpark();
      }
      return;
    }

    this.lateralVelocity = desiredVx;

    if (keyDx !== 0) {
      this.player.x = this.clampCarX(this.player.x + desiredVx * seconds);
      this.player.angle = keyDx * STEER_TILT_DEG;
      return;
    }

    if (steerAxis !== 0) {
      this.player.x = this.clampCarX(this.player.x + desiredVx * seconds);
      const targetAngle = steerAxis * STEER_TILT_DEG;
      this.player.angle = Phaser.Math.Linear(this.player.angle, targetAngle, Math.min(1, seconds * 24));
      return;
    }

    this.player.angle = Phaser.Math.Linear(this.player.angle, 0, Math.min(1, seconds * 16));
  }

  private spawnIceSlipSpark(): void {
    const x = this.player.x + Phaser.Math.Between(-14, 14);
    const y = this.player.y + this.player.displayHeight * 0.42;
    const color = Math.random() < 0.55 ? 0xd8f3ff : 0x7dd3fc;
    const spark = this.add.image(x, y, 'spark').setTint(color).setScale(1.15).setDepth(2.4);
    this.tweens.add({
      targets: spark,
      x: x - Math.sign(this.lateralVelocity || 1) * Phaser.Math.Between(12, 26),
      y: y + Phaser.Math.Between(24, 52),
      alpha: 0,
      scale: 0.25,
      duration: 240,
      onComplete: () => spark.destroy(),
    });
  }

  private updatePlayerLook(time: number, _seconds: number): void {
    const isInvulnerable = time < this.invulnerableUntil;
    // мигание после удара
    const visibleAlpha = isInvulnerable && Math.floor(time / 100) % 2 === 0 ? 0.3 : 1;
    this.player.setAlpha(visibleAlpha);

    // Синхронизируем тень, фары, стоп-сигнал и пламя нитро с машиной игрока
    this.playerShadow
      .setPosition(this.player.x + SHADOW_OFFSET_X, this.player.y + SHADOW_OFFSET_Y)
      .setAngle(this.player.angle)
      .setAlpha(visibleAlpha);

    const rad = Phaser.Math.DegToRad(this.player.angle);
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const hasNitro = time < this.nitroUntil;
    const speedRatio = Phaser.Math.Clamp(this.speed / MAX_PLAYER_SPEED_PX, 0, 1);
    const beamBaseScaleY = this.phase === 2 ? 1.18 : 1;
    const beamScaleY = beamBaseScaleY + speedRatio * 0.08 + (hasNitro ? 0.08 : 0);
    this.positionPlayerHeadlights(this.player.angle, beamScaleY);

    const rearOffset = this.player.displayHeight * 0.48;
    const isBraking = (this.isDown('down') || this.joystickInputY < -JOYSTICK_Y_DEADZONE) && this.speed > 40;
    this.playerBrakeGlow
      .setPosition(this.player.x - sin * rearOffset, this.player.y + cos * rearOffset)
      .setAngle(this.player.angle)
      .setAlpha(isBraking ? 0.85 : 0);

    this.nitroFlame.setVisible(hasNitro);
    if (hasNitro) {
      const flicker = 0.85 + Math.sin(time * 0.05) * 0.25;
      this.nitroFlame
        .setPosition(this.player.x - sin * (rearOffset + 2), this.player.y + cos * (rearOffset + 2))
        .setAngle(this.player.angle)
        .setScale(0.9 + Math.random() * 0.25, flicker);

      if (time >= this.nitroSparkAt) {
        this.nitroSparkAt = time + 45;
        this.spawnExhaustSpark();
      }
    }
  }

  /** Выравнивает конусы фар и блики линз точно по передним углам выбранной машины. */
  private positionPlayerHeadlights(angleDeg: number, beamScaleY: number): void {
    const rad = Phaser.Math.DegToRad(angleDeg);
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const noseOffset = this.player.displayHeight * 0.43;
    const lampSpread = this.player.displayWidth * 0.29;

    const leftX = this.player.x + sin * noseOffset - cos * lampSpread;
    const leftY = this.player.y - cos * noseOffset - sin * lampSpread;
    const rightX = this.player.x + sin * noseOffset + cos * lampSpread;
    const rightY = this.player.y - cos * noseOffset + sin * lampSpread;

    this.playerLightLeft
      .setPosition(leftX, leftY)
      .setAngle(angleDeg - HEADLIGHT_TOE_OUT_DEG)
      .setScale(1, beamScaleY);
    this.playerLightRight
      .setPosition(rightX, rightY)
      .setAngle(angleDeg + HEADLIGHT_TOE_OUT_DEG)
      .setScale(1, beamScaleY);
    this.playerFlareLeft.setPosition(leftX, leftY).setAngle(angleDeg);
    this.playerFlareRight.setPosition(rightX, rightY).setAngle(angleDeg);
  }

  private spawnExhaustSpark(): void {
    const x = this.player.x + Phaser.Math.Between(-8, 8);
    const y = this.player.y + 42;
    const color = Math.random() < 0.5 ? 0x94e2ff : 0xfee761;
    const spark = this.add.image(x, y, 'spark').setTint(color).setScale(1.4).setDepth(2.5);
    this.tweens.add({
      targets: spark,
      x: x + Phaser.Math.Between(-16, 16),
      y: y + Phaser.Math.Between(46, 90),
      alpha: 0,
      scale: 0.3,
      duration: 240,
      onComplete: () => spark.destroy(),
    });
  }

  private updateSpeedLines(time: number, seconds: number): void {
    const hasNitro = time < this.nitroUntil;
    const speedRatio = Phaser.Math.Clamp(this.speed / this.rules.maxSpeed, 0, 1.35);
    const targetAlpha = hasNitro ? 0.5 : speedRatio > 0.72 ? (speedRatio - 0.72) * 0.65 : 0;
    const fallSpeed = this.speed * (hasNitro ? 2.8 : 1.7);
    const { height } = this.scale;

    for (const line of this.speedLines) {
      line.setAlpha(targetAlpha);
      if (targetAlpha <= 0.01) continue;
      line.y += fallSpeed * seconds;
      if (line.y - line.height / 2 > height) {
        line.y = -line.height;
      }
    }
  }

  // --- Мир: прокрутка и препятствия ---

  private scrollWorld(seconds: number): void {
    const step = this.speed * seconds;
    this.distance += step;
    this.distanceSinceSpawn += step;
    this.distanceSinceIce += step;
    this.road.tilePositionY -= step;

    if (this.finishLine) this.finishLine.y += step;
    if (this.finishArch) this.finishArch.y += step;

    const { height } = this.scale;
    for (const item of this.scenery) item.y += step;
    this.scenery = this.scenery.filter((item) => {
      const isGone = item.getTopCenter().y > height;
      if (isGone) item.destroy();
      return !isGone;
    });

    for (const patch of this.icePatches) patch.y += step;
    this.icePatches = this.icePatches.filter((patch) => {
      const isGone = patch.getTopCenter().y > height;
      if (isGone) {
        if (this.lastSlipPatch === patch) this.lastSlipPatch = undefined;
        patch.destroy();
      }
      return !isGone;
    });

    for (const obstacle of this.obstacles) {
      obstacle.sprite.y += (this.speed - obstacle.speed) * seconds;
    }

    this.preventTrafficOverlap();

    for (const obstacle of this.obstacles) {
      if (obstacle.shadow) {
        obstacle.shadow
          .setPosition(obstacle.sprite.x + SHADOW_OFFSET_X, obstacle.sprite.y + SHADOW_OFFSET_Y)
          .setAngle(obstacle.sprite.angle);
      }
      if (obstacle.lights) {
        for (const light of obstacle.lights) {
          light.sprite.setPosition(obstacle.sprite.x + light.offsetX, obstacle.sprite.y + light.offsetY);
        }
      }
      if (obstacle.signalSprites) {
        this.syncTrafficSignals(obstacle);
      }
    }

    // убираем всё, что уехало за экран. Сверху уезжают только машины быстрее игрока:
    // дорожные работы появляются целиком далеко над экраном и сами едут вниз
    this.obstacles = this.obstacles.filter((obstacle) => {
      const y = obstacle.sprite.y;
      const isGone = y > height + DESPAWN_MARGIN || (obstacle.speed > 0 && y < SPAWN_Y - DESPAWN_MARGIN);
      if (isGone) {
        obstacle.sprite.destroy();
        obstacle.shadow?.destroy();
        if (obstacle.lights) {
          for (const light of obstacle.lights) light.sprite.destroy();
        }
        this.destroyTrafficSignals(obstacle);
      }
      return !isGone;
    });
  }

  // --- Домики на обочине ---

  /** Над верхним домиком каждой стороны освободилось место — ставим новый, случайный. */
  private spawnBuildings(): void {
    const set = this.level.buildings;
    // В узком портретном режиме обочина слишком узкая для домиков — не ставим их поверх трассы
    if (!set || this.roadLeft < 100) return;
    for (const side of [0, 1]) {
      // нижний край следующего домика: над предыдущим или, в самом начале, у низа экрана
      let bottom = (this.lastBuilding[side]?.getTopCenter().y ?? this.scale.height) - this.buildingGap[side]!;
      while (bottom > 0) {
        const building = this.addBuilding(set, side, bottom);
        this.buildingGap[side] = this.randomBuildingGap();
        bottom = building.getTopCenter().y - this.buildingGap[side]!;
      }
    }
  }

  private addBuilding(set: BuildingSet, side: number, bottom: number): Phaser.GameObjects.Image {
    const key = pickBuildingKey(set, this.lastBuilding[side]?.texture.key);
    const building = this.add.image(0, 0, key).setScale(GAME_CONFIG.buildingScale).setOrigin(0.5, 1).setDepth(0.5);

    // случайное место на полосе травы между краем экрана и бордюром
    const half = building.displayWidth / 2;
    const minX = GAME_CONFIG.buildingOuterMargin + half;
    const maxX = Math.max(minX, this.roadLeft - GAME_CONFIG.buildingCurbMargin - half);
    const x = Phaser.Math.Between(minX, maxX);
    building.setPosition(side === 0 ? x : this.scale.width - x, bottom);

    if (this.phase === 2) building.setTint(PHASE_2_ROAD_TINT);
    this.scenery.push(building);
    this.lastBuilding[side] = building;
    return building;
  }

  private randomBuildingGap(): number {
    return Phaser.Math.Between(GAME_CONFIG.buildingGapMin, GAME_CONFIG.buildingGapMax);
  }

  // --- Детали на асфальте: лужи, трещины, люки ---

  /** Как домики, только одна «колонка» на всю дорогу: деталь в случайном месте асфальта. */
  private spawnDecals(): void {
    let bottom = (this.lastDecal?.getTopCenter().y ?? this.scale.height) - this.decalGap;
    while (bottom > 0) {
      const decal = this.addDecal(bottom);
      this.decalGap = this.randomDecalGap();
      bottom = decal.getTopCenter().y - this.decalGap;
    }
  }

  private addDecal(bottom: number): Phaser.GameObjects.Image {
    const key = pickRoadDecalKey(this.lastDecal?.texture.key, this.level.roadDecals ?? 'default');
    const decal = this.add
      .image(0, bottom, key)
      .setScale(GAME_CONFIG.roadDecalScale)
      .setOrigin(0.5, 1)
      .setAlpha(GAME_CONFIG.roadDecalAlpha)
      .setDepth(0.3); // над асфальтом, под финишем, препятствиями и машинами

    const half = decal.displayWidth / 2 + DECAL_EDGE_MARGIN;
    decal.x = Phaser.Math.Between(this.roadLeft + half, this.roadLeft + ROAD_WIDTH - half);

    if (this.phase === 2) decal.setTint(PHASE_2_ROAD_TINT);
    this.scenery.push(decal);
    this.lastDecal = decal;
    return decal;
  }

  private randomDecalGap(): number {
    return Phaser.Math.Between(GAME_CONFIG.roadDecalGapMin, GAME_CONFIG.roadDecalGapMax);
  }

  // --- Пятна льда и снега на дороге (Уровень 4) ---

  private spawnIcePatches(): void {
    if (!this.level.icePatches || this.finishLine || this.distanceSinceIce < this.icePatchGap) return;
    this.distanceSinceIce = 0;
    this.icePatchGap = this.randomIcePatchGap();
    this.addIcePatch(-12);
  }

  private addIcePatch(bottom: number): Phaser.GameObjects.Image {
    const key = pickWinterSlipKey(this.lastIcePatchKey);
    const patch = this.add
      .image(0, bottom, key)
      .setOrigin(0.5, 1)
      .setAlpha(0.95)
      .setDepth(0.45); // чуть выше обычных деталей асфальта, под машинами и конусами

    const half = patch.displayWidth / 2 + DECAL_EDGE_MARGIN;
    patch.x = Phaser.Math.Between(this.roadLeft + half, this.roadLeft + ROAD_WIDTH - half);

    this.icePatches.push(patch);
    this.lastIcePatchKey = key;
    return patch;
  }

  private randomIcePatchGap(): number {
    return Phaser.Math.Between(GAME_CONFIG.icePatchGapMin, GAME_CONFIG.icePatchGapMax);
  }

  /** Проверяет наезд машины игрока на лёд/снег и запускает мягкий занос (~1 с) без потери жизни. */
  private checkIceSlip(time: number): void {
    if (!this.level.icePatches || this.speed < 45) return;

    const playerBox = this.hitbox(this.player);
    for (const patch of this.icePatches) {
      if (patch === this.lastSlipPatch) continue;
      const pw = patch.displayWidth * GAME_CONFIG.icePatchHitboxScale;
      const ph = patch.displayHeight * GAME_CONFIG.icePatchHitboxScale;
      const centerY = patch.y - patch.displayHeight / 2;
      const patchBox = new Phaser.Geom.Rectangle(patch.x - pw / 2, centerY - ph / 2, pw, ph);
      if (!Phaser.Geom.Intersects.RectangleToRectangle(playerBox, patchBox)) continue;

      const wasSlipping = time < this.slipUntil;
      this.lastSlipPatch = patch;
      this.slipUntil = time + GAME_CONFIG.iceSlipDurationMs;

      // Мягкий боковой увод: если игрок уже рулил — уводит чуть в сторону поворота, иначе в случайную сторону
      let dir = 0;
      if (this.isDown('left') || this.joystickInputX < -JOYSTICK_X_DEADZONE) dir = -1;
      else if (this.isDown('right') || this.joystickInputX > JOYSTICK_X_DEADZONE) dir = 1;
      else dir = Math.random() < 0.5 ? -1 : 1;

      this.slipDriftVelocity = dir * GAME_CONFIG.iceSlipDriftSpeed;
      raceSfx.playIceSkid();
      if (!wasSlipping) {
        this.showPopup(this.player.x, this.player.y - 46, '❄ ЗАНОС!', '#94e2ff');
      }
      break;
    }
  }

  private laneCenter(lane: number): number {
    return this.roadLeft + this.laneWidth * (lane + 0.5);
  }

  private isLaneFree(lane: number): boolean {
    if (this.isLaneClosed(lane)) return false;
    const x = this.laneCenter(lane);
    // <= : конус на разметке занимает обе соседние полосы, чтобы рядом не появилась «стена»
    return !this.obstacles.some(
      (obstacle) =>
        obstacle.sprite.y < FREE_LANE_ZONE_Y &&
        (Math.abs(obstacle.sprite.x - x) <= this.laneWidth / 2 ||
          (obstacle.targetX !== undefined && Math.abs(obstacle.targetX - x) <= this.laneWidth / 2)),
    );
  }

  /** Полоса закрыта дорожными работами, пока последний барьер участка не проехал верх экрана. */
  private isLaneClosed(lane: number): boolean {
    const end = this.closedLaneEnd;
    return lane === this.closedLane && end !== undefined && end.active && end.y < FREE_LANE_ZONE_Y;
  }

  private spawnObstacles(): void {
    if (this.finishLine || this.distanceSinceSpawn < this.rules.spawnGap) return;
    this.distanceSinceSpawn = 0;

    const lanes = Array.from({ length: LANE_COUNT }, (_, lane) => lane);
    const freeLanes = lanes.filter((lane) => this.isLaneFree(lane));
    if (freeLanes.length === 0) return;
    const lane = Phaser.Utils.Array.GetRandom(freeLanes);

    if (Math.random() < this.rules.coneChance) this.spawnCone(lane);
    else this.spawnCar(lane);
  }

  private spawnCone(lane: number): void {
    const coneKey = this.level.coneKeys ? Phaser.Utils.Array.GetRandom(this.level.coneKeys) : 'cone';
    // часть конусов стоит на разметке — иначе можно проехать весь уровень вдоль линии
    const lineX = Math.random() < GAME_CONFIG.lineConeChance ? this.freeLineX(lane) : undefined;
    const x = lineX ?? this.randomXInLane(lane, this.textures.getFrame(coneKey).width / 2);
    const sprite = this.add.image(x, SPAWN_Y, coneKey).setDepth(2);
    this.obstacles.push({ sprite, speed: 0 });
  }

  /** Случайное место в полосе от края до края (препятствие целиком в полосе) — перекрывает и обочину. */
  private randomXInLane(lane: number, halfWidth: number): number {
    const maxOffset = Math.max(0, this.laneWidth / 2 - halfWidth);
    return this.laneCenter(lane) + Phaser.Math.Between(-maxOffset, maxOffset);
  }

  /** Разметка слева или справа от полосы, если соседняя полоса свободна (и того же направления для машин). */
  private freeLineX(lane: number, sameDirectionOnly = false): number | undefined {
    const isOncoming = lane < this.rules.oncomingLanes;
    const sameSide = (neighbor: number) => !sameDirectionOnly || neighbor < this.rules.oncomingLanes === isOncoming;
    const lines: number[] = [];
    if (lane > 0 && sameSide(lane - 1) && this.isLaneFree(lane - 1)) lines.push(lane); // линия между lane-1 и lane
    if (lane < LANE_COUNT - 1 && sameSide(lane + 1) && this.isLaneFree(lane + 1)) lines.push(lane + 1); // между lane и lane+1
    if (lines.length === 0) return undefined;
    return this.roadLeft + Phaser.Utils.Array.GetRandom(lines) * this.laneWidth;
  }

  private spawnCar(lane: number): void {
    const isOncoming = lane < this.rules.oncomingLanes;
    const color = Phaser.Utils.Array.GetRandom(TRAFFIC_COLORS);
    const key = carTextureKey(color);

    // машина едет либо по разметке (внутри своей стороны дороги), либо со сдвигом внутри полосы
    const halfWidth = (this.textures.getFrame(key).width * GAME_CONFIG.trafficCarScale) / 2;
    const lineX = Math.random() < GAME_CONFIG.lineCarChance ? this.freeLineX(lane, true) : undefined;
    const x = lineX ?? this.randomXInLane(lane, halfWidth);

    const shadow = this.add.image(x + SHADOW_OFFSET_X, SPAWN_Y + SHADOW_OFFSET_Y, 'car-shadow').setDepth(1.8);
    const sprite = this.add
      .image(x, SPAWN_Y, key)
      .setScale(GAME_CONFIG.trafficCarScale)
      .setDepth(2)
      .setFlipY(isOncoming);
    const lights = this.createTrafficLights(x, SPAWN_Y, sprite.displayWidth, sprite.displayHeight, isOncoming);

    const speed = isOncoming
      ? -this.rules.oncomingSpeed
      : Phaser.Math.Between(this.rules.trafficMinSpeed, this.rules.trafficMaxSpeed);
    this.obstacles.push({ sprite, shadow, lights, speed, baseSpeed: speed, isCar: true, isOncoming });
  }

  /** Создаёт фары встречных машин и габариты/свет попутного трафика. */
  private createTrafficLights(
    x: number,
    y: number,
    carW: number,
    carH: number,
    isOncoming: boolean,
  ): TrafficLight[] {
    const isEvening = this.phase === 2;
    const lampSpread = carW * 0.29;
    const noseOffset = carH * 0.42;

    if (isOncoming) {
      const beamAlpha = isEvening ? ONCOMING_BEAM_PHASE2_ALPHA : ONCOMING_BEAM_DAY_ALPHA;
      const flareAlpha = isEvening ? TRAFFIC_FLARE_PHASE2_ALPHA : TRAFFIC_FLARE_DAY_ALPHA;
      const beamScaleY = isEvening ? 0.82 : 0.64;

      const leftBeam = this.add
        .image(x - lampSpread, y + noseOffset, 'headlight-beam')
        .setOrigin(0.5, 1)
        .setAngle(180 + HEADLIGHT_TOE_OUT_DEG)
        .setScale(0.72, beamScaleY)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(beamAlpha)
        .setDepth(2.2);
      const rightBeam = this.add
        .image(x + lampSpread, y + noseOffset, 'headlight-beam')
        .setOrigin(0.5, 1)
        .setAngle(180 - HEADLIGHT_TOE_OUT_DEG)
        .setScale(0.72, beamScaleY)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(beamAlpha)
        .setDepth(2.2);
      const leftFlare = this.add
        .image(x - lampSpread, y + noseOffset, 'headlight-flare')
        .setScale(0.78)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(flareAlpha)
        .setDepth(2.35);
      const rightFlare = this.add
        .image(x + lampSpread, y + noseOffset, 'headlight-flare')
        .setScale(0.78)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(flareAlpha)
        .setDepth(2.35);

      return [
        { sprite: leftBeam, offsetX: -lampSpread, offsetY: noseOffset, kind: 'oncomingBeam' },
        { sprite: rightBeam, offsetX: lampSpread, offsetY: noseOffset, kind: 'oncomingBeam' },
        { sprite: leftFlare, offsetX: -lampSpread, offsetY: noseOffset, kind: 'flare' },
        { sprite: rightFlare, offsetX: lampSpread, offsetY: noseOffset, kind: 'flare' },
      ];
    }

    const beamAlpha = isEvening ? TRAFFIC_BEAM_PHASE2_ALPHA : TRAFFIC_BEAM_DAY_ALPHA;
    const tailAlpha = isEvening ? TRAFFIC_TAIL_PHASE2_ALPHA : TRAFFIC_TAIL_DAY_ALPHA;

    const leftBeam = this.add
      .image(x - lampSpread, y - noseOffset, 'headlight-beam')
      .setOrigin(0.5, 1)
      .setAngle(-HEADLIGHT_TOE_OUT_DEG)
      .setScale(0.65, 0.56)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(beamAlpha)
      .setDepth(1.92);
    const rightBeam = this.add
      .image(x + lampSpread, y - noseOffset, 'headlight-beam')
      .setOrigin(0.5, 1)
      .setAngle(HEADLIGHT_TOE_OUT_DEG)
      .setScale(0.65, 0.56)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(beamAlpha)
      .setDepth(1.92);
    const tailGlow = this.add
      .image(x, y + carH * 0.46, 'brake-glow')
      .setScale(0.92, 0.72)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(tailAlpha)
      .setDepth(2.15);

    return [
      { sprite: leftBeam, offsetX: -lampSpread, offsetY: -noseOffset, kind: 'trafficBeam' },
      { sprite: rightBeam, offsetX: lampSpread, offsetY: -noseOffset, kind: 'trafficBeam' },
      { sprite: tailGlow, offsetX: 0, offsetY: carH * 0.46, kind: 'tail' },
    ];
  }

  // --- Дорожные работы ---

  /** Участки стоят равномерно по трассе: на 1/(n+1), 2/(n+1)… её длины. */
  private spawnRoadworks(): void {
    const count = this.level.roadworks;
    if (this.finishLine || this.nextRoadworks >= count) return;
    const startAt = (this.level.length * (this.nextRoadworks + 1)) / (count + 1);
    if (this.distance < startAt) return;
    this.nextRoadworks += 1;

    // перекрываем любую полосу, кроме встречных; объезд — в соседнюю попутную
    const firstLane = this.rules.oncomingLanes;
    const lanes = Array.from({ length: LANE_COUNT - firstLane }, (_, i) => firstLane + i);
    const lane = Phaser.Utils.Array.GetRandom(lanes);
    const canLeft = lane - 1 >= firstLane;
    const canRight = lane + 1 < LANE_COUNT;
    const detourRight = canRight && (!canLeft || Math.random() < 0.5);
    const openEdges: Array<'leftEdge' | 'rightEdge'> = [];
    if (lane > 0) openEdges.push('leftEdge');
    if (lane < LANE_COUNT - 1) openEdges.push('rightEdge');

    const coneHalf = this.textures.getFrame('cone').width / 2;
    const xOf = (place: 'center' | 'leftEdge' | 'rightEdge') => {
      if (place === 'leftEdge') return this.laneCenter(lane) - this.laneWidth / 2 + coneHalf;
      if (place === 'rightEdge') return this.laneCenter(lane) + this.laneWidth / 2 - coneHalf;
      return this.laneCenter(lane);
    };

    let farthestOffset = -1;
    for (const piece of roadworksLayout(this, openEdges, detourRight)) {
      const x = xOf(piece.place);
      const y = SPAWN_Y - piece.offset;
      const sprite: ObstacleSprite = piece.anim
        ? this.add.sprite(x, y, piece.key).play(piece.anim)
        : this.add.image(x, y, piece.key);
      if (!piece.cone) sprite.setScale(GAME_CONFIG.roadworksSpriteScale); // конус уже нужного размера
      sprite.setFlipX(piece.flipX ?? false).setDepth(piece.decor ? 1 : 2);
      this.obstacles.push({ sprite, speed: 0, fixed: !piece.cone, decor: piece.decor });

      if (piece.offset > farthestOffset) {
        farthestOffset = piece.offset;
        this.closedLaneEnd = sprite;
      }
    }

    this.closedLane = lane;
  }

  // --- Поведение трафика: плавный объезд препятствий с поворотником ---

  /** Истинно для дорожных препятствий (конусы, барьеры, техника), из-за которых машине действительно нужно перестроиться. */
  private isRoadObstacle(obstacle: Obstacle): boolean {
    return !obstacle.isCar && !obstacle.decor;
  }

  /**
   * Машины трафика перестраиваются ТОЛЬКО если впереди стоит препятствие (конус, ремонт/барьер).
   * Перед перестроением включают мигающий поворотник, а если впереди другая машина — просто держат дистанцию в своей полосе.
   */
  private updateTrafficAvoidance(seconds: number): void {
    for (const car of this.obstacles) {
      if (!car.isCar || car.fixed || car.decor) continue;

      const baseSpeed = car.baseSpeed ?? car.speed;
      const ahead = this.findObstacleAhead(car, car.sprite.x);

      if (ahead) {
        const isOncoming = Boolean(car.isOncoming);
        const isObstacleAhead = this.isRoadObstacle(ahead.obstacle);
        let isDodgingAroundObstacle =
          isObstacleAhead &&
          car.targetX !== undefined &&
          Math.abs(car.targetX - ahead.obstacle.sprite.x) >
            (car.sprite.displayWidth + ahead.obstacle.sprite.displayWidth) / 2 + TRAFFIC_SIDE_CLEARANCE_PX;

        // Перестраиваемся только из-за реального препятствия (конус, дорожные работы), а не ради обгона других машин
        if (isObstacleAhead && !isDodgingAroundObstacle) {
          const safeX = this.findSafeDetourX(car, ahead.obstacle);
          if (safeX !== undefined && Math.abs(safeX - car.sprite.x) >= TRAFFIC_MIN_LANE_CHANGE_PX) {
            this.startTrafficLaneChange(car, safeX);
            isDodgingAroundObstacle = true;
          }
        }

        // Если машина уже уходит в свободную полосу и впереди есть запас — едем без торможения (перестроение в движении).
        // Тормозим только за другой машиной, если соседние полосы заняты, или при опасном сближении с препятствием.
        const shouldBrake = !isDodgingAroundObstacle || ahead.gap < TRAFFIC_EMERGENCY_BRAKE_GAP_PX;
        if (shouldBrake) {
          const targetSpeed = isOncoming ? Math.min(0, ahead.obstacle.speed) : Math.max(0, ahead.obstacle.speed);
          const isClosing = isOncoming ? car.speed < targetSpeed : car.speed > targetSpeed;
          if (isClosing) {
            const brakeStep = TRAFFIC_BRAKE_ACCEL * seconds;
            car.speed = isOncoming
              ? Math.min(targetSpeed, car.speed + brakeStep)
              : Math.max(targetSpeed, car.speed - brakeStep);
          }
        } else {
          // Сохраняем крейсерскую скорость во время перестроения в движении
          const accelStep = TRAFFIC_RESUME_ACCEL * seconds;
          if (isOncoming) {
            car.speed = Math.max(baseSpeed, car.speed - accelStep);
          } else {
            car.speed = Math.min(baseSpeed, car.speed + accelStep);
          }
        }
      } else {
        // Если препятствие исчезло ещё до начала манёвра (например, игрок сбил конус) — отменяем перестроение
        if (car.targetX !== undefined && (car.signalDelayLeft ?? 0) > 0) {
          this.clearTrafficLaneChange(car);
        }

        // Путь свободен — плавно возвращаем машине её крейсерскую скорость
        const accelStep = TRAFFIC_RESUME_ACCEL * seconds;
        if (car.isOncoming) {
          car.speed = Math.max(baseSpeed, car.speed - accelStep);
        } else {
          car.speed = Math.min(baseSpeed, car.speed + accelStep);
        }
      }

      this.steerTrafficCar(car, seconds);
    }
  }

  /** Ищет ближайшее не-декор препятствие прямо перед машиной в направлении её движения. */
  private findObstacleAhead(car: Obstacle, checkX: number): { obstacle: Obstacle; gap: number } | undefined {
    const isOncoming = Boolean(car.isOncoming);
    const carHalfW = car.sprite.displayWidth / 2;
    const carHalfH = car.sprite.displayHeight / 2;
    let closest: { obstacle: Obstacle; gap: number } | undefined;

    for (const other of this.obstacles) {
      if (other === car || other.decor) continue;
      const otherHalfW = other.sprite.displayWidth / 2;
      if (Math.abs(other.sprite.x - checkX) >= carHalfW + otherHalfW + TRAFFIC_SIDE_CLEARANCE_PX) continue;

      const otherHalfH = other.sprite.displayHeight / 2;
      const rawDist = isOncoming ? other.sprite.y - car.sprite.y : car.sprite.y - other.sprite.y;
      const gap = rawDist - (carHalfH + otherHalfH);
      if (gap < -carHalfH * 0.5 || gap > TRAFFIC_LOOKAHEAD_PX) continue;

      if (!closest || gap < closest.gap) closest = { obstacle: other, gap };
    }

    return closest;
  }

  /** Подбирает свободную полосу (или безопасный боковой сдвиг) на своей стороне дороги для объезда помехи. */
  private findSafeDetourX(car: Obstacle, blocker: Obstacle): number | undefined {
    const isOncoming = Boolean(car.isOncoming);
    const minLane = isOncoming ? 0 : this.rules.oncomingLanes;
    const maxLane = isOncoming ? this.rules.oncomingLanes - 1 : LANE_COUNT - 1;
    if (minLane > maxLane) return undefined;

    const currentLane = Phaser.Math.Clamp(
      Math.floor((car.sprite.x - this.roadLeft) / this.laneWidth),
      minLane,
      maxLane,
    );

    // Сортируем полосы своей стороны дороги по близости к текущей полосе
    const candidates: number[] = [];
    for (let lane = minLane; lane <= maxLane; lane++) {
      if (lane === currentLane || this.isLaneClosed(lane)) continue;
      candidates.push(lane);
    }
    candidates.sort((a, b) => Math.abs(a - currentLane) - Math.abs(b - currentLane));

    const minY = Math.min(car.sprite.y, blocker.sprite.y) - TRAFFIC_LANE_CHECK_Y;
    const maxY = Math.max(car.sprite.y, blocker.sprite.y) + TRAFFIC_LANE_CHECK_Y;

    for (const lane of candidates) {
      const targetX = this.laneCenter(lane);
      if (this.isCorridorClear(car, targetX, minY, maxY)) return targetX;
    }

    // Если соседняя полоса занята, а помеха узкая (например, конус) — пробуем объехать со сдвигом в своей стороне дороги
    const carHalfW = car.sprite.displayWidth / 2;
    const blockerHalfW = blocker.sprite.displayWidth / 2;
    const sideMinX = this.roadLeft + minLane * this.laneWidth + carHalfW + 4;
    const sideMaxX = this.roadLeft + (maxLane + 1) * this.laneWidth - carHalfW - 4;
    const dodgeOffset = carHalfW + blockerHalfW + TRAFFIC_SIDE_CLEARANCE_PX + 6;
    const lateralOptions = [blocker.sprite.x - dodgeOffset, blocker.sprite.x + dodgeOffset].filter(
      (x) => x >= sideMinX && x <= sideMaxX,
    );
    lateralOptions.sort((a, b) => Math.abs(a - car.sprite.x) - Math.abs(b - car.sprite.x));

    for (const targetX of lateralOptions) {
      if (this.isCorridorClear(car, targetX, minY, maxY)) return targetX;
    }

    return undefined;
  }

  /** Проверяет, нет ли других препятствий (или едущих туда машин) в вертикальном коридоре вокруг targetX. */
  private isCorridorClear(car: Obstacle, targetX: number, minY: number, maxY: number): boolean {
    const carHalfW = car.sprite.displayWidth / 2;
    for (const other of this.obstacles) {
      if (other === car || other.decor) continue;
      if (other.sprite.y < minY || other.sprite.y > maxY) continue;
      const otherHalfW = other.sprite.displayWidth / 2;
      const minXGap = carHalfW + otherHalfW + TRAFFIC_SIDE_CLEARANCE_PX;
      if (Math.abs(other.sprite.x - targetX) < minXGap) return false;
      if (other.targetX !== undefined && Math.abs(other.targetX - targetX) < minXGap) return false;
    }
    return true;
  }

  /** Назначает перестроение: сначала включает мигающий поворотник, а сам манёвр начнётся после паузы. */
  private startTrafficLaneChange(car: Obstacle, targetX: number): void {
    const dir: -1 | 1 = targetX < car.sprite.x ? -1 : 1;
    const sameDirection = car.signalDir === dir && car.targetX !== undefined;

    car.targetX = targetX;
    car.signalDir = dir;
    if (!sameDirection) {
      car.signalDelayLeft = TRAFFIC_SIGNAL_LEAD_SEC;
      car.signalBlinkElapsed = 0;
    }

    if (!car.signalSprites) {
      car.signalSprites = [
        this.add.image(car.sprite.x, car.sprite.y, 'turn-signal').setDepth(2.45),
        this.add.image(car.sprite.x, car.sprite.y, 'turn-signal').setDepth(2.45),
      ];
    }
    this.syncTrafficSignals(car);
  }

  /** Завершает или отменяет перестроение и гасит поворотники машины. */
  private clearTrafficLaneChange(car: Obstacle): void {
    car.targetX = undefined;
    car.signalDir = undefined;
    car.signalDelayLeft = 0;
    car.signalBlinkElapsed = 0;
    this.destroyTrafficSignals(car);
  }

  private destroyTrafficSignals(car: Obstacle): void {
    if (!car.signalSprites) return;
    for (const sprite of car.signalSprites) sprite.destroy();
    car.signalSprites = undefined;
  }

  /** Синхронизирует позиции и мигание переднего и заднего поворотников на нужной стороне кузова. */
  private syncTrafficSignals(car: Obstacle): void {
    const sprites = car.signalSprites;
    const dir = car.signalDir;
    if (!sprites || !dir) return;

    const blinkOn = Math.floor((car.signalBlinkElapsed ?? 0) / TRAFFIC_BLINK_INTERVAL_SEC) % 2 === 0;
    const rad = Phaser.Math.DegToRad(car.sprite.angle);
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const sideX = dir * car.sprite.displayWidth * 0.45;
    const cornerY = car.sprite.displayHeight * 0.38;

    const offsets: Array<[number, number]> = [
      [sideX, -cornerY],
      [sideX, cornerY],
    ];
    for (let i = 0; i < sprites.length; i++) {
      const sprite = sprites[i]!;
      const [ox, oy] = offsets[i]!;
      sprite
        .setPosition(car.sprite.x + ox * cos - oy * sin, car.sprite.y + ox * sin + oy * cos)
        .setVisible(blinkOn);
    }
  }

  /**
   * Плавно перестраивает машину к targetX:
   * сначала держит полосу и мигает поворотником, затем мягко ускоряется и замедляется при входе в полосу.
   */
  private steerTrafficCar(car: Obstacle, seconds: number): void {
    if (car.targetX === undefined) {
      car.lateralSpeed = Phaser.Math.Linear(car.lateralSpeed ?? 0, 0, Math.min(1, seconds * 12));
      car.sprite.angle = Phaser.Math.Linear(car.sprite.angle, 0, Math.min(1, seconds * 10));
      return;
    }

    car.signalBlinkElapsed = (car.signalBlinkElapsed ?? 0) + seconds;

    // 1. Фаза предупреждения: поворотник уже мигает, но машина ещё не дёргается в сторону
    if ((car.signalDelayLeft ?? 0) > 0) {
      car.signalDelayLeft = Math.max(0, (car.signalDelayLeft ?? 0) - seconds);
      car.lateralSpeed = Phaser.Math.Linear(car.lateralSpeed ?? 0, 0, Math.min(1, seconds * 12));
      car.sprite.angle = Phaser.Math.Linear(car.sprite.angle, 0, Math.min(1, seconds * 10));
      return;
    }

    // 2. Плавный боковой манёвр с мягким разгоном и торможением у целевой полосы
    const diff = car.targetX - car.sprite.x;
    const absDiff = Math.abs(diff);
    if (absDiff <= 1) {
      car.sprite.x = car.targetX;
      car.lateralSpeed = 0;
      this.clearTrafficLaneChange(car);
      return;
    }

    const dir = Math.sign(diff);
    const speedFactor = Math.min(1, Math.max(0.28, absDiff / TRAFFIC_SLOWDOWN_DIST_PX));
    const desiredLateral = dir * TRAFFIC_STEER_SPEED * speedFactor;
    const currentLateral = car.lateralSpeed ?? 0;
    const maxDelta = TRAFFIC_STEER_ACCEL * seconds;
    const nextLateral =
      Math.abs(desiredLateral - currentLateral) <= maxDelta
        ? desiredLateral
        : currentLateral + Math.sign(desiredLateral - currentLateral) * maxDelta;

    const move = nextLateral * seconds;
    const reached = Math.abs(move) >= absDiff && Math.sign(move) === dir;
    const nextX = reached ? car.targetX : car.sprite.x + move;

    if (!this.isSideMoveClear(car, nextX)) {
      car.lateralSpeed = Phaser.Math.Linear(currentLateral, 0, Math.min(1, seconds * 14));
      car.sprite.angle = Phaser.Math.Linear(car.sprite.angle, 0, Math.min(1, seconds * 10));
      return;
    }

    car.lateralSpeed = nextLateral;
    car.sprite.x = nextX;

    if (reached) {
      car.lateralSpeed = 0;
      this.clearTrafficLaneChange(car);
    } else {
      const tiltRatio = Phaser.Math.Clamp(nextLateral / TRAFFIC_STEER_SPEED, -1, 1);
      const targetAngle = tiltRatio * (car.isOncoming ? -TRAFFIC_TILT_DEG : TRAFFIC_TILT_DEG);
      car.sprite.angle = Phaser.Math.Linear(car.sprite.angle, targetAngle, Math.min(1, seconds * 10));
    }
  }

  /** Проверяет, что боковой шаг в nextX не приведёт к наложению на соседнее препятствие. */
  private isSideMoveClear(car: Obstacle, nextX: number): boolean {
    const carHalfW = car.sprite.displayWidth / 2;
    const carHalfH = car.sprite.displayHeight / 2;
    for (const other of this.obstacles) {
      if (other === car || other.decor) continue;
      const otherHalfH = other.sprite.displayHeight / 2;
      if (Math.abs(other.sprite.y - car.sprite.y) >= carHalfH + otherHalfH + 4) continue;
      const otherHalfW = other.sprite.displayWidth / 2;
      const minX = carHalfW + otherHalfW + 4;
      const currentlyClear = Math.abs(other.sprite.x - car.sprite.x) >= minX;
      const nextBlocked = Math.abs(other.sprite.x - nextX) < minX;
      if (currentlyClear && nextBlocked) return false;
    }
    return true;
  }

  /** Жёсткая защита: не даёт машине трафика физически наехать сквозь препятствие прямо перед ней. */
  private preventTrafficOverlap(): void {
    for (const car of this.obstacles) {
      if (!car.isCar || car.fixed || car.decor) continue;

      const isOncoming = Boolean(car.isOncoming);
      const carHalfW = car.sprite.displayWidth / 2;
      const carHalfH = car.sprite.displayHeight / 2;

      for (const other of this.obstacles) {
        if (other === car || other.decor) continue;
        const otherHalfW = other.sprite.displayWidth / 2;
        if (Math.abs(other.sprite.x - car.sprite.x) >= (carHalfW + otherHalfW) * 0.92) continue;

        const otherHalfH = other.sprite.displayHeight / 2;
        const minDistY = carHalfH + otherHalfH + TRAFFIC_MIN_GAP_PX;

        if (!isOncoming) {
          const dist = car.sprite.y - other.sprite.y;
          if (dist >= (carHalfH + otherHalfH) * 0.35 && dist < minDistY) {
            car.sprite.y = other.sprite.y + minDistY;
            car.speed = Math.min(car.speed, Math.max(0, other.speed));
          }
        } else {
          const dist = other.sprite.y - car.sprite.y;
          if (dist >= (carHalfH + otherHalfH) * 0.35 && dist < minDistY) {
            car.sprite.y = other.sprite.y - minDistY;
            car.speed = Math.max(car.speed, Math.min(0, other.speed));
          }
        }
      }
    }
  }

  // --- Столкновения ---

  private hitbox(sprite: ObstacleSprite): Phaser.Geom.Rectangle {
    const w = sprite.displayWidth * GAME_CONFIG.hitboxScale;
    const h = sprite.displayHeight * GAME_CONFIG.hitboxScale;
    return new Phaser.Geom.Rectangle(sprite.x - w / 2, sprite.y - h / 2, w, h);
  }

  private checkCollisions(time: number): void {
    if (time < this.invulnerableUntil) return;

    const playerBox = this.hitbox(this.player);
    const hit = this.obstacles.find(
      (obstacle) =>
        !obstacle.decor && Phaser.Geom.Intersects.RectangleToRectangle(playerBox, this.hitbox(obstacle.sprite)),
    );
    if (!hit) return;

    this.lives -= 1;
    this.lastHitObstacle = this.obstacleAnalyticsKind(hit);
    this.speed *= GAME_CONFIG.crashSpeedFactor;
    this.nitroUntil = 0;
    this.invulnerableUntil = time + GAME_CONFIG.invulnerableMs;
    raceSfx.stopNitro();
    raceSfx.playCollision(this.collisionSoundKind(hit), this.lives <= 0);
    this.cameras.main.shake(200, 0.012);
    this.cameras.main.flash(150, 228, 59, 68);
    this.spawnImpactSparks((this.player.x + hit.sprite.x) / 2, (this.player.y + hit.sprite.y) / 2);
    this.showPopup(this.player.x, this.player.y - 50, 'БАМ! -1 ♥', '#ff4d4d');
    this.knockAway(hit);

    if (this.lives <= 0) this.crashOut();
  }

  private collisionSoundKind(obstacle: Obstacle): CollisionSoundKind {
    if (obstacle.fixed) return 'heavy';
    if (obstacle.isCar) return 'car';
    return 'cone';
  }

  private obstacleAnalyticsKind(obstacle: Obstacle): ObstacleAnalyticsKind {
    if (obstacle.fixed) return 'roadworks';
    if (obstacle.isCar) return 'car';
    return 'cone';
  }

  /** Веер ярких пиксельных искр при столкновении. */
  private spawnImpactSparks(x: number, y: number): void {
    const colors = [0xfee761, 0xf77622, 0xff4d4d, 0xffffff];
    for (let i = 0; i < 12; i++) {
      const angle = Phaser.Math.FloatBetween(0, Math.PI * 2);
      const dist = Phaser.Math.Between(30, 88);
      const spark = this.add
        .image(x, y, 'spark')
        .setTint(Phaser.Utils.Array.GetRandom(colors))
        .setScale(Phaser.Math.FloatBetween(1.1, 2.2))
        .setDepth(14);
      this.tweens.add({
        targets: spark,
        x: x + Math.cos(angle) * dist,
        y: y + Math.sin(angle) * dist,
        alpha: 0,
        scale: 0.2,
        duration: Phaser.Math.Between(240, 420),
        ease: 'Quad.Out',
        onComplete: () => spark.destroy(),
      });
    }
  }

  /** Сбитое препятствие отлетает в сторону и исчезает; тяжёлое (техника, барьер) только вздрагивает. */
  private knockAway(obstacle: Obstacle): void {
    if (obstacle.fixed) {
      this.tweens.add({ targets: obstacle.sprite, x: obstacle.sprite.x + 4, duration: 50, yoyo: true, repeat: 2 });
      return;
    }

    this.obstacles = this.obstacles.filter((other) => other !== obstacle);
    obstacle.shadow?.destroy();
    if (obstacle.lights) {
      for (const light of obstacle.lights) light.sprite.destroy();
    }
    this.destroyTrafficSignals(obstacle);
    const side = obstacle.sprite.x < this.player.x ? -1 : 1;
    this.tweens.add({
      targets: obstacle.sprite,
      x: obstacle.sprite.x + side * 80,
      y: obstacle.sprite.y - 60,
      angle: side * 180,
      alpha: 0,
      duration: 400,
      onComplete: () => obstacle.sprite.destroy(),
    });
  }

  // --- Фаза 2 ---

  /**
   * Фаза 2 есть только на уровнях с phase2: true (levels.ts) и начинается,
   * когда пройдена доля трассы GAME_CONFIG.phase2Progress (отметка на полосе прогресса).
   */
  private checkPhase(): void {
    if (!this.level.phase2) return;
    if (this.phase === 1 && this.progress() >= GAME_CONFIG.phase2Progress) this.enterPhase2();
  }

  private enterPhase2(): void {
    this.phase = 2;
    this.rules = withPhase2(this.level);
    track('phase_2_reached', {
      level: this.levelIndex + 1,
      lives_left: this.lives,
      device: getDeviceType(),
    });
    this.road.setTint(PHASE_2_ROAD_TINT);
    for (const item of this.scenery) item.setTint(PHASE_2_ROAD_TINT); // вечер и на обочине, и на асфальте
    this.cameras.main.flash(300, 254, 174, 52);

    // Плавное сгущение вечерних сумерек и усиление света фар игрока и трафика
    this.tweens.add({ targets: this.eveningOverlay, alpha: 0.24, duration: 900 });
    this.tweens.add({
      targets: [this.playerLightLeft, this.playerLightRight],
      alpha: HEADLIGHT_PHASE2_ALPHA,
      duration: 900,
    });
    this.tweens.add({
      targets: [this.playerFlareLeft, this.playerFlareRight],
      alpha: HEADLIGHT_FLARE_PHASE2_ALPHA,
      scale: 1.15,
      duration: 900,
    });
    for (const obstacle of this.obstacles) {
      if (!obstacle.lights) continue;
      for (const light of obstacle.lights) {
        const targetAlpha =
          light.kind === 'oncomingBeam'
            ? ONCOMING_BEAM_PHASE2_ALPHA
            : light.kind === 'trafficBeam'
              ? TRAFFIC_BEAM_PHASE2_ALPHA
              : light.kind === 'flare'
                ? TRAFFIC_FLARE_PHASE2_ALPHA
                : TRAFFIC_TAIL_PHASE2_ALPHA;
        this.tweens.add({ targets: light.sprite, alpha: targetAlpha, duration: 900 });
      }
    }

    // надпись «ФАЗА 2» выпрыгивает, держится и исчезает
    this.phaseBanner.setVisible(true).setAlpha(1).setScale(0.5);
    this.tweens.add({ targets: this.phaseBanner, scale: 1, duration: 300, ease: 'Back.Out' });
    this.tweens.add({
      targets: this.phaseBanner,
      alpha: 0,
      delay: 2500,
      duration: 500,
      onComplete: () => this.phaseBanner.setVisible(false),
    });
  }

  // --- Финиш и конец уровня ---

  private checkFinish(): void {
    if (!this.finishLine && this.distance >= this.level.length) {
      this.finishLine = this.add.image(this.scale.width / 2, SPAWN_Y, 'finish').setDepth(1);
      if (this.level.finishArchKey) {
        this.finishArch = this.add
          .image(this.scale.width / 2, SPAWN_Y + 6, this.level.finishArchKey)
          .setOrigin(0.5, 0.85)
          .setDepth(4.2); // машина проезжает прямо под праздничной хвойной аркой FINISH
      }
    }

    if (this.finishLine && this.finishLine.y >= this.player.y) this.finishLevel();
  }

  private finishLevel(): void {
    this.state = 'finished';
    this.resetMobileInputs();
    raceSfx.stopAllLoops();
    this.forgetKeyPresses();
    this.player.setAlpha(1).setAngle(0);
    this.resetPlayerEffects();

    const car = findCar((this.registry.get('carId') as string | undefined) ?? loadSelectedCarId());
    const nickname = (this.registry.get('nickname') as string | undefined) ?? loadNickname() ?? DEFAULT_NICKNAME;
    const runTime = this.raceTime;
    const levelIdx = this.levelIndex;
    this.totalTime += runTime;
    const isLastLevel = levelIdx >= LEVELS.length - 1;
    track('level_finish', {
      level: levelIdx + 1,
      time_sec: Number((runTime / 1000).toFixed(1)),
      lives_left: this.lives,
      car_id: car.id,
      device: getDeviceType(),
    });

    // Сразу показываем время и текущий онлайн топ-3, пока идёт сохранение в облако
    this.renderFinishCard(runTime, isLastLevel, 'Синхронизация с онлайн-таблицей...', getLevelLeaderboard(levelIdx));
    this.updateHud(this.time.now);

    void this.saveAndRenderOnlineFinish(levelIdx, nickname, runTime, car.name, isLastLevel);
  }

  private async saveAndRenderOnlineFinish(
    levelIdx: number,
    nickname: string,
    runTime: number,
    carName: string,
    isLastLevel: boolean,
  ): Promise<void> {
    const saved: RecordResult = await submitOnlineLevelResult(levelIdx, nickname, runTime, carName);
    if (!this.scene.isActive() || this.state !== 'finished') return;

    this.levelBestTime = saved.bestTimeMs;
    this.finishActionBtn?.destroy();
    this.finishActionBtn = undefined;

    let recordLine: string;
    if (saved.status === 'saved' && saved.rank === 1) {
      recordLine = `НОВЫЙ ОНЛАЙН-РЕКОРД! 1 место (${nickname})`;
    } else if (saved.status === 'saved' && saved.rank !== null) {
      recordLine = `ОНЛАЙН ТОП-3: ${saved.rank} место (${nickname})`;
    } else if (saved.status === 'auth-required' && saved.rank !== null) {
      recordLine = `Время на ${saved.rank} место онлайн Топ-3!\nВойди через Google, чтобы записать рекорд`;
    } else if (saved.status === 'auth-required') {
      recordLine = `Онлайн-рекорд: ${formatTime(saved.bestTimeMs)} (войди в Google для записи)`;
    } else if (saved.status === 'error') {
      recordLine = `Нет связи с онлайн-таблицей · Рекорд: ${formatTime(saved.bestTimeMs)}`;
    } else {
      recordLine = `Онлайн-рекорд уровня: ${formatTime(saved.bestTimeMs)}`;
    }

    this.renderFinishCard(runTime, isLastLevel, recordLine, saved.entries);

    if (saved.status === 'auth-required' && saved.rank !== null) {
      const btnY = Math.min(this.scale.height - 34, this.centerText.getBottomCenter().y + 84);
      const btn = this.add
        .text(this.scale.width / 2, btnY, 'ВОЙТИ (GOOGLE) И ЗАПИСАТЬ РЕКОРД', {
          ...DISPLAY_FONT,
          fontSize: '12px',
          color: '#121524',
          backgroundColor: '#fee761',
          padding: { x: 18, y: 11 },
        })
        .setOrigin(0.5)
        .setDepth(22)
        .setInteractive({ useHandCursor: true })
        .on('pointerover', () => {
          btn.setBackgroundColor('#fff08a');
          raceSfx.playUiHover();
        })
        .on('pointerout', () => btn.setBackgroundColor('#fee761'))
        .on('pointerup', () => {
          const signInPromise = signInWithGoogle();
          raceSfx.playUiClick();
          btn.setText('ОТКРЫТИЕ GOOGLE...');
          void signInPromise.then((result) => {
            if (!this.scene.isActive() || this.state !== 'finished') return;
            if (result.user) {
              raceSfx.playUiConfirm();
              void this.saveAndRenderOnlineFinish(levelIdx, nickname, runTime, carName, isLastLevel);
              return;
            }
            btn.setText('ВОЙТИ (GOOGLE) И ЗАПИСАТЬ РЕКОРД');
            if (!result.cancelled) {
              this.closeAuthModal?.();
              this.closeAuthModal = showGoogleAuthModal({
                initialError: result.errorMessage,
                onSuccess: () => {
                  this.closeAuthModal = undefined;
                  if (!this.scene.isActive() || this.state !== 'finished') return;
                  void this.saveAndRenderOnlineFinish(levelIdx, nickname, runTime, carName, isLastLevel);
                },
                onClose: () => {
                  this.closeAuthModal = undefined;
                },
              });
            }
          });
        });
      this.finishActionBtn = btn;
    }

    this.updateHud(this.time.now);
  }

  private clearResultButtons(): void {
    for (const btn of this.resultButtons) btn.destroy();
    this.resultButtons = [];
  }

  private renderResultButtons(
    y: number,
    actions: Array<{ label: string; primary?: boolean; onClick: () => void }>,
  ): void {
    this.clearResultButtons();
    const gap = this.isPortrait ? 10 : 12;
    const padX = this.isPortrait ? 14 : 18;
    const buttons = actions.map((action) => {
      const baseBg = action.primary ? '#fee761' : '#26314d';
      const hoverBg = action.primary ? '#fff08a' : '#364468';
      const btn = this.add
        .text(0, y, action.label, {
          ...DISPLAY_FONT,
          fontSize: this.isPortrait ? '11px' : '12px',
          color: action.primary ? '#121524' : '#ffffff',
          backgroundColor: baseBg,
          padding: { x: padX, y: 12 },
        })
        .setOrigin(0.5)
        .setDepth(22)
        .setInteractive({ useHandCursor: true })
        .on('pointerover', () => {
          btn.setBackgroundColor(hoverBg);
          raceSfx.playUiHover();
        })
        .on('pointerout', () => btn.setBackgroundColor(baseBg))
        .on('pointerdown', () => {
          if (action.primary) raceSfx.playUiConfirm();
          else raceSfx.playUiClick();
          action.onClick();
        });
      return btn;
    });

    const totalWidth = buttons.reduce((sum, btn) => sum + btn.width, 0) + gap * Math.max(0, buttons.length - 1);
    let cursorX = this.scale.width / 2 - totalWidth / 2;
    for (const btn of buttons) {
      btn.setX(cursorX + btn.width / 2);
      cursorX += btn.width + gap;
      this.resultButtons.push(btn);
    }
  }

  private renderFinishCard(
    runTime: number,
    isLastLevel: boolean,
    recordLine: string,
    entries: Array<{ nickname: string; timeMs: number }>,
  ): void {
    const top3Lines =
      entries.length > 0
        ? entries.map((entry, idx) => `${idx + 1}. ${entry.nickname} — ${formatTime(entry.timeMs)}`).join('\n')
        : 'Пока нет записей';

    this.centerText.setY(this.scale.height / 2 - (this.isPortrait ? 90 : 74));

    if (isLastLevel) {
      this.centerText.setText(
        `ПОБЕДА!\n\nВремя уровня: ${formatTime(runTime)}\n${recordLine}\n` +
          `Общее время: ${formatTime(this.totalTime)}\n\nОнлайн Топ-3 уровня:\n${top3Lines}`,
      );
    } else {
      this.centerText.setText(
        `ФИНИШ!\n\nВремя: ${formatTime(runTime)}\n${recordLine}\n\nОнлайн Топ-3 уровня:\n${top3Lines}`,
      );
    }
    this.centerText.setVisible(true);

    const rowY = Math.min(this.scale.height - 86, this.centerText.getBottomCenter().y + 32);
    if (isLastLevel) {
      this.renderResultButtons(rowY, [
        { label: this.isMobileUi ? 'СНОВА' : 'СНОВА [R]', primary: true, onClick: () => this.restartFromResult(0, 'finish') },
        { label: this.isMobileUi ? 'ГАРАЖ' : 'ГАРАЖ [M]', onClick: () => this.scene.start('ShopScene') },
        { label: this.isMobileUi ? 'МЕНЮ' : 'МЕНЮ [Q]', onClick: () => this.exitToMenu() },
      ]);
    } else {
      this.renderResultButtons(rowY, [
        {
          label: this.isMobileUi ? 'ДАЛЬШЕ →' : 'ДАЛЬШЕ [Enter]',
          primary: true,
          onClick: () => this.goToLevel(this.levelIndex + 1),
        },
        { label: this.isMobileUi ? 'МЕНЮ' : 'МЕНЮ [Q]', onClick: () => this.exitToMenu() },
      ]);
    }
  }

  private handleFinishedInput(): void {
    if (Phaser.Input.Keyboard.JustDown(this.menuKey)) {
      this.exitToMenu();
      return;
    }
    const isLastLevel = this.levelIndex >= LEVELS.length - 1;
    if (isLastLevel && Phaser.Input.Keyboard.JustDown(this.restartKey)) {
      this.restartFromResult(0, 'finish');
    } else if (isLastLevel && Phaser.Input.Keyboard.JustDown(this.garageKey)) {
      this.scene.start('ShopScene');
    } else if (!isLastLevel && Phaser.Input.Keyboard.JustDown(this.nextKey)) {
      this.goToLevel(this.levelIndex + 1);
    }
  }

  private crashOut(): void {
    this.state = 'crashed';
    this.resetMobileInputs();
    raceSfx.stopAllLoops();
    this.forgetKeyPresses();
    this.finishActionBtn?.destroy();
    this.finishActionBtn = undefined;
    this.player.setAlpha(1).setAngle(0).setTint(0x5d5d5d);
    this.resetPlayerEffects(true);
    this.updateHud(this.time.now);
    const progressPct = Math.floor(this.progress() * 100);
    track('game_over', {
      level: this.levelIndex + 1,
      phase: this.phase,
      progress_pct: progressPct,
      obstacle: this.lastHitObstacle,
      device: getDeviceType(),
    });
    this.centerText
      .setY(this.scale.height / 2 - (this.isPortrait ? 86 : 54))
      .setText(`АВАРИЯ!\n\nПроехано: ${progressPct}%`)
      .setVisible(true);

    const rowY = Math.min(this.scale.height - 64, this.centerText.getBottomCenter().y + 38);
    this.renderResultButtons(rowY, [
      {
        label: this.isMobileUi ? 'ЗАНОВО' : 'ЗАНОВО [R]',
        primary: true,
        onClick: () => this.restartFromResult(this.levelIndex, 'crash'),
      },
      { label: this.isMobileUi ? 'ГАРАЖ' : 'ГАРАЖ [M]', onClick: () => this.scene.start('ShopScene') },
      { label: this.isMobileUi ? 'МЕНЮ' : 'МЕНЮ [Q]', onClick: () => this.exitToMenu() },
    ]);
  }

  private restartFromResult(targetLevelIndex: number, from: 'crash' | 'finish'): void {
    track('restart', {
      from,
      level: this.levelIndex + 1,
      device: getDeviceType(),
    });
    this.goToLevel(targetLevelIndex);
  }

  private resetPlayerEffects(dimHeadlights = false): void {
    this.nitroFlame.setVisible(false);
    this.playerBrakeGlow.setAlpha(0);
    this.playerShadow
      .setPosition(this.player.x + SHADOW_OFFSET_X, this.player.y + SHADOW_OFFSET_Y)
      .setAngle(0)
      .setAlpha(1);
    this.positionPlayerHeadlights(0, this.phase === 2 ? 1.18 : 1);
    if (dimHeadlights) {
      this.playerLightLeft.setAlpha(0.1);
      this.playerLightRight.setAlpha(0.1);
      this.playerFlareLeft.setAlpha(0.18);
      this.playerFlareRight.setAlpha(0.18);
    }
  }

  private exitToMenu(): void {
    // Если выходим из паузы, возвращаем анимации и твины в активное состояние
    raceSfx.stopAllLoops();
    this.tweens.resumeAll();
    this.anims.resumeAll();
    this.scene.start('MenuScene');
  }

  /**
   * Единственное место, где сцена перезапускается с данными забега:
   * следующий уровень, повтор уровня после аварии и новая игра после победы.
   * Уровень 0 — новая игра (NEW_RUN); иначе время пройденных уровней сохраняется.
   */
  private goToLevel(levelIndex: number): void {
    const run: RunData = levelIndex === 0 ? NEW_RUN : { levelIndex, totalTime: this.totalTime };
    this.scene.restart(run);
  }

  // --- Интерфейс ---

  private progress(): number {
    return Phaser.Math.Clamp(this.distance / this.level.length, 0, 1);
  }

  private updateHud(time: number): void {
    const best = this.levelBestTime;
    this.timeText.setText(formatTime(this.raceTime));
    this.recordText.setText(best !== undefined ? `РЕКОРД  ${formatTime(best)}` : 'РЕКОРД  --');

    const speedKmh = Math.min(GAME_CONFIG.nitroMaxSpeedKmh, Math.round(this.speed * GAME_CONFIG.speedToKmh));
    const speedRatio = Phaser.Math.Clamp(speedKmh / GAME_CONFIG.nitroMaxSpeedKmh, 0, 1);
    const hasNitro = time < this.nitroUntil;
    const speedColor = hasNitro ? 0xfee761 : speedKmh >= 160 ? 0xfeae34 : 0x38bdf8;
    this.speedText.setText(`${speedKmh}`).setColor(hasNitro ? '#fee761' : '#ffffff');
    this.speedAccentBar.setFillStyle(speedColor);
    this.speedBarFill.setDisplaySize(this.speedBarWidth * speedRatio, 4).setFillStyle(speedColor);

    this.livesText.setText('♥ '.repeat(Math.max(this.lives, 0)).trim());

    const cooldownLeft = Math.max(0, this.nitroReadyAt - time);
    const rechargeMs = Math.max(1, GAME_CONFIG.nitroCooldownMs - GAME_CONFIG.nitroDurationMs);
    const innerBarW = this.nitroBarWidth - 2;
    const innerBarH = this.nitroBarHeight - 4;

    if (hasNitro) {
      const remainRatio = Phaser.Math.Clamp((this.nitroUntil - time) / GAME_CONFIG.nitroDurationMs, 0, 1);
      const pulse = 0.88 + Math.sin(time * 0.025) * 0.12;
      this.nitroText.setText(this.isMobileUi ? 'АКТИВ!' : 'АКТИВНО!').setColor('#fee761');
      this.nitroPctText.setText(`${Math.ceil(remainRatio * 100)}%`).setColor('#fee761');
      this.nitroBarFill.setDisplaySize(innerBarW * remainRatio, innerBarH).setFillStyle(0xfee761).setAlpha(pulse);
      this.nitroCardBg.setStrokeStyle(2, 0xfee761, 1);
      this.nitroAccentBar.setFillStyle(0xfee761);
      this.nitroSpaceBg.setFillStyle(0xfee761).setStrokeStyle(1, 0xfff3a1);
      this.nitroSpaceLabel.setColor('#0f1424');
    } else if (cooldownLeft > 0) {
      const chargeRatio = Phaser.Math.Clamp(1 - cooldownLeft / rechargeMs, 0, 1);
      const secText = `${(cooldownLeft / 1000).toFixed(1)}с`;
      this.nitroText.setText(this.isMobileUi ? secText : `ЗАРЯД ${secText}`).setColor('#cbd5e1');
      this.nitroPctText.setText(`${Math.floor(chargeRatio * 100)}%`).setColor('#94a3b8');
      this.nitroBarFill.setDisplaySize(innerBarW * chargeRatio, innerBarH).setFillStyle(0x60a5fa).setAlpha(0.85);
      this.nitroCardBg.setStrokeStyle(1.5, 0x475569, 0.9);
      this.nitroAccentBar.setFillStyle(0x475569);
      this.nitroSpaceBg.setFillStyle(0x1b2540).setStrokeStyle(1, 0x475569);
      this.nitroSpaceLabel.setColor('#64748b');
    } else {
      if (!this.nitroWasReady && this.state === 'racing') {
        this.nitroWasReady = true;
        this.showPopup(this.player.x, this.player.y - 54, '⚡ НИТРО ГОТОВО!', '#7dd3fc');
        this.tweens.add({
          targets: this.nitroCard,
          scale: 1.06,
          duration: 130,
          yoyo: true,
          ease: 'Quad.Out',
        });
      }
      const readyGlow = 0.84 + Math.sin(time * 0.009) * 0.16;
      this.nitroText.setText(this.isMobileUi ? 'ЖМИ!' : 'ГОТОВО!').setColor('#7dd3fc');
      this.nitroPctText.setText('100%').setColor('#7dd3fc');
      this.nitroBarFill.setDisplaySize(innerBarW, innerBarH).setFillStyle(0x38bdf8).setAlpha(readyGlow);
      this.nitroCardBg.setStrokeStyle(2, 0x38bdf8, readyGlow);
      this.nitroAccentBar.setFillStyle(0x38bdf8);
      this.nitroSpaceBg.setFillStyle(0x38bdf8).setStrokeStyle(1, 0xbae6fd);
      this.nitroSpaceLabel.setColor('#0f1424');
    }

    const progress = this.progress();
    if (this.isPortrait) {
      const left = this.progressMarker.getData('left') as number;
      const right = this.progressMarker.getData('right') as number;
      const filledW = (right - left) * progress;
      this.progressMarker.x = left + filledW;
      this.progressFill.setDisplaySize(filledW, 6).setFillStyle(this.phase === 2 ? 0xfeae34 : 0x63c74d);
    } else {
      const top = this.progressMarker.getData('top') as number;
      const bottom = this.progressMarker.getData('bottom') as number;
      const filledHeight = (bottom - top) * progress;
      this.progressMarker.y = bottom - filledHeight;
      this.progressFill.setDisplaySize(8, filledHeight).setFillStyle(this.phase === 2 ? 0xfeae34 : 0x63c74d);
    }
  }

  private showPopup(x: number, y: number, message: string, color: string): void {
    const text = this.add
      .text(x, y, message, { ...DISPLAY_FONT, fontSize: '20px', color, stroke: '#1a1c2c', strokeThickness: 4 })
      .setOrigin(0.5)
      .setDepth(15);

    this.tweens.add({
      targets: text,
      y: y - 40,
      alpha: 0,
      duration: 800,
      onComplete: () => text.destroy(),
    });
  }
}
