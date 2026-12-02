import Phaser from 'phaser';
import { getDeviceType, track } from '../analytics';
import { DEFAULT_CAR, findCar, loadCarAssets, loadSelectedCarId, type CarInfo } from './cars';
import { DISPLAY_FONT, UI_FONT, UI_FONT_REGULAR } from './fonts';
import { isVerifiedSignedIn, signInWithGoogle, signOutGoogle, subscribeAuthState } from './firebase';
import { GAME_CONFIG } from './gameConfig';
import {
  DEFAULT_NICKNAME,
  formatTime,
  getLevelLeaderboard,
  loadNickname,
  saveNickname,
  subscribeLeaderboardUpdates,
  TOP_RECORDS_LIMIT,
} from './leaderboard';
import { LEVELS, MAX_NITRO_SPEED_PX, MAX_PLAYER_SPEED_PX } from './levels';
import { isMobileScene, isPortraitScene } from './mobileControls';
import { showGoogleAuthModal } from './authModal';
import { showNicknameModal } from './nicknameModal';
import { makeRoadTexture, makeSpriteTextures, PIXEL_SIZE, ROAD_TILE_HEIGHT } from './pixelArt';
import { loadRoadworksAssets } from './roadworks';
import { raceSfx } from './soundEffects';

// --- Параметры главного экрана ---
const BG_ROAD_WIDTH = 480;
const BG_LANE_COUNT = 4;
const BG_SCROLL_SPEED = 110; // px/с, спокойное фоновое движение дороги
const WIDE_CONTENT_WIDTH = 864;

const MARGIN_X = 48;
const LEVEL_CARD_GAP = 18;
const LEVEL_ROW_GAP = 14;
const LEVEL_CARD_WIDTH = 276;
const LEVEL_CARD_WIDE_WIDTH = 423;
const LEVEL_CARD_HEIGHT = 122;
const LEVEL_ROW1_Y = 207;
const LEVEL_ROW2_Y = LEVEL_ROW1_Y + LEVEL_CARD_HEIGHT + LEVEL_ROW_GAP;

const BOTTOM_STRIP_Y = 499;
const BOTTOM_PANEL_WIDTH = 423;
const BOTTOM_PANEL_HEIGHT = 158;

// --- Цвета интерфейса ---
const COLOR_BG_SHADE = 0x121524;
const COLOR_PANEL = 0x1e2438;
const COLOR_PANEL_HOVER = 0x28314c;
const COLOR_BORDER = 0x425075;
const COLOR_BORDER_ACTIVE = 0xfee761;
const COLOR_BTN_DARK = 0x2d3754;
const COLOR_BTN_DARK_HOVER = 0x3b486d;
const COLOR_ACCENT = 0xfee761;
const COLOR_ACCENT_HOVER = 0xfff08a;

const MEDAL_COLORS = ['#fee761', '#dce3ee', '#e4a672'] as const;

// --- Параметры мини-тренажёра в обучении ---
const SANDBOX_WIDTH = 340;
const SANDBOX_HEIGHT = 216;
const SANDBOX_CENTER_X = 688;
const SANDBOX_CENTER_Y = 306;
const SANDBOX_MAX_SPEED = 360; // 144 км/ч (с нитро до 209 км/ч)
const SANDBOX_STEER_SPEED = 240;
const SANDBOX_CAR_SCALE = 0.72;

type OverlayTab = 'leaderboard' | 'rules' | 'tutorial';

type MenuInitData = {
  openTab?: OverlayTab;
};

type LevelMenuMeta = {
  difficulty: string;
  accent: number;
  accentHex: string;
  shortTitle: string;
  summary: string;
};

const LEVEL_MENU_META: LevelMenuMeta[] = [
  {
    difficulty: 'ЛЁГКИЙ',
    accent: 0x63c74d,
    accentHex: '#63c74d',
    shortTitle: 'Загородное шоссе',
    summary: 'Конусы, попутный трафик, без встречки',
  },
  {
    difficulty: 'СРЕДНИЙ',
    accent: 0xe4a672,
    accentHex: '#e4a672',
    shortTitle: 'Пустынная трасса',
    summary: 'Встречка слева и вечерняя Фаза 2',
  },
  {
    difficulty: 'СЛОЖНЫЙ',
    accent: 0xfeae34,
    accentHex: '#feae34',
    shortTitle: 'Ремонт трассы',
    summary: '3 участка ремонта, знаки и тяжёлая техника',
  },
  {
    difficulty: 'ЗИМА',
    accent: 0x64d2ff,
    accentHex: '#64d2ff',
    shortTitle: 'Зимняя трасса',
    summary: 'Снежные декорации, встречка и лёгкий занос на льду и снегу',
  },
  {
    difficulty: 'ПРАЗДНИК',
    accent: 0xff5e6c,
    accentHex: '#ff5e6c',
    shortTitle: 'Новогодняя трасса',
    summary: 'Новогодние декорации, спокойная езда без льда и 8-битная музыка',
  },
];

type InteractiveButton = {
  bg: Phaser.GameObjects.Rectangle;
  label: Phaser.GameObjects.Text;
};

/**
 * Главный экран игры: ввод ника при входе (до 10 символов), выбор уровня (1, 2 или 3),
 * переход в гараж, таблица рекордов (топ-3), правила игры и интерактивное обучение.
 */
export class MenuScene extends Phaser.Scene {
  private bgRoad!: Phaser.GameObjects.TileSprite;
  private selectedCar: CarInfo = DEFAULT_CAR;
  private playerNickname = DEFAULT_NICKNAME;
  private playerNickText!: Phaser.GameObjects.Text;
  private authStatusText?: Phaser.GameObjects.Text;
  private authBtn?: InteractiveButton;
  private levelRecordTexts: Phaser.GameObjects.Text[] = [];
  private unsubLeaderboard?: () => void;
  private unsubAuth?: () => void;
  private closeNicknameModal?: () => void;
  private closeAuthModal?: () => void;
  private isNicknameOpen = false;
  private blockMenuInputUntil = 0;

  private overlay?: Phaser.GameObjects.Container;
  private leaderboardGroup?: Phaser.GameObjects.Container;
  private rulesGroup?: Phaser.GameObjects.Container;
  private tutorialGroup?: Phaser.GameObjects.Container;
  private leaderboardTabBtn?: InteractiveButton;
  private rulesTabBtn?: InteractiveButton;
  private tutorialTabBtn?: InteractiveButton;
  private activeTab: OverlayTab | null = null;

  private isPortrait = false;
  private isMobileUi = false;
  private wideLeft = MARGIN_X;
  private modalTop = 50;
  private modalHeight = 540;
  private modalWidth = 864;

  // Элементы и состояние мини-тренажёра во вкладке «Обучение»
  private sandboxCenterX = SANDBOX_CENTER_X;
  private sandboxWidth = SANDBOX_WIDTH;
  private sandboxRoad?: Phaser.GameObjects.TileSprite;
  private sandboxCar?: Phaser.GameObjects.Image;
  private sandboxShadow?: Phaser.GameObjects.Image;
  private sandboxLightLeft?: Phaser.GameObjects.Image;
  private sandboxLightRight?: Phaser.GameObjects.Image;
  private sandboxFlareLeft?: Phaser.GameObjects.Image;
  private sandboxFlareRight?: Phaser.GameObjects.Image;
  private sandboxFlame?: Phaser.GameObjects.Image;
  private sandboxSpeedText?: Phaser.GameObjects.Text;
  private sandboxNitroText?: Phaser.GameObjects.Text;
  private checkSteerText?: Phaser.GameObjects.Text;
  private checkGasText?: Phaser.GameObjects.Text;
  private checkNitroText?: Phaser.GameObjects.Text;

  // Мобильные элементы управления в мини-тренажёре (кнопка НИТРО слева + 2D-джойстик с плавающим центром справа)
  private sandboxJoyPointerId: number | null = null;
  private sandboxJoyRestX = 0;
  private sandboxJoyRestY = 0;
  private sandboxJoyMinX = 0;
  private sandboxJoyMaxX = 0;
  private sandboxJoyMinY = 0;
  private sandboxJoyMaxY = 0;
  private sandboxJoyOriginX = 0;
  private sandboxJoyOriginY = 0;
  private sandboxJoyCenterX = 0;
  private sandboxJoyCenterY = 0;
  private sandboxJoyRadius = 32;
  private sandboxJoyVisualRadius = 38;
  private sandboxJoyInputX = 0;
  private sandboxJoyInputY = 0;
  private sandboxJoyBase?: Phaser.GameObjects.Image;
  private sandboxJoyTitle?: Phaser.GameObjects.Text;
  private sandboxJoyArrows: Array<{ sprite: Phaser.GameObjects.Image; ox: number; oy: number }> = [];
  private sandboxJoyKnob?: Phaser.GameObjects.Image;
  private sandboxJoyShaftDots: Phaser.GameObjects.Rectangle[] = [];

  private sandboxSpeed = 120;
  private sandboxNitroUntil = 0;
  private sandboxNitroReadyAt = 0;
  private triedSteer = false;
  private triedGas = false;
  private triedNitro = false;

  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd!: Record<'up' | 'down' | 'left' | 'right', Phaser.Input.Keyboard.Key>;
  private spaceKey!: Phaser.Input.Keyboard.Key;

  constructor() {
    super('MenuScene');
  }

  preload(): void {
    loadCarAssets(this);
    loadRoadworksAssets(this);
  }

  create(data?: MenuInitData): void {
    makeSpriteTextures(this);

    this.isPortrait = isPortraitScene(this);
    this.isMobileUi = isMobileScene(this);
    this.wideLeft = Math.max(16, Math.round((this.scale.width - WIDE_CONTENT_WIDTH) / 2));
    this.modalWidth = this.isPortrait ? this.scale.width - 24 : WIDE_CONTENT_WIDTH;
    this.modalHeight = this.isPortrait ? Math.min(this.scale.height - 32, 780) : 540;
    this.modalTop = Math.round((this.scale.height - this.modalHeight) / 2);

    const savedId = (this.registry.get('carId') as string | undefined) ?? loadSelectedCarId();
    this.selectedCar = findCar(savedId);
    this.registry.set('carId', this.selectedCar.id);

    const savedNick = (this.registry.get('nickname') as string | undefined) ?? loadNickname();
    this.playerNickname = savedNick ?? DEFAULT_NICKNAME;
    this.registry.set('nickname', this.playerNickname);

    this.activeTab = null;
    this.overlay = undefined;
    this.levelRecordTexts = [];
    this.isNicknameOpen = false;
    this.blockMenuInputUntil = 0;
    this.sandboxSpeed = 120;
    this.sandboxNitroUntil = 0;
    this.sandboxNitroReadyAt = 0;
    this.sandboxJoyPointerId = null;
    this.sandboxJoyInputX = 0;
    this.sandboxJoyInputY = 0;
    this.sandboxJoyBase = undefined;
    this.sandboxJoyTitle = undefined;
    this.sandboxJoyArrows = [];
    this.sandboxJoyKnob = undefined;
    this.sandboxJoyShaftDots = [];
    this.triedSteer = false;
    this.triedGas = false;
    this.triedNitro = false;

    this.createBackground();
    if (this.isPortrait) {
      this.createPortraitMainLayout();
    } else {
      this.createHeader();
      this.createLevelCards();
      this.createBottomPanels();
      this.createFooterHint();
    }
    this.createOverlay();
    this.createKeyboard();
    this.createSandboxPointerListeners();
    this.input.on('pointerdown', () => raceSfx.unlock());
    this.input.keyboard?.on('keydown', () => raceSfx.unlock());

    this.unsubLeaderboard = subscribeLeaderboardUpdates(() => {
      this.refreshLeaderboardUI();
    });
    this.unsubAuth = subscribeAuthState(() => {
      this.refreshAuthUI();
      this.refreshLeaderboardUI();
    });

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.unsubLeaderboard?.();
      this.unsubLeaderboard = undefined;
      this.unsubAuth?.();
      this.unsubAuth = undefined;
      this.closeNicknameModal?.();
      this.closeNicknameModal = undefined;
      this.closeAuthModal?.();
      this.closeAuthModal = undefined;
      this.isNicknameOpen = false;
      this.input.enabled = true;
      if (this.input.keyboard) {
        this.input.keyboard.enabled = true;
        this.input.keyboard.enableGlobalCapture();
      }
    });

    if (data?.openTab) {
      this.openOverlay(data.openTab);
    }

    // При первом входе в игру за сессию просим ввести ник (до 10 символов)
    if (!this.registry.get('nicknameEntered')) {
      this.openNicknamePrompt(false);
    }
  }

  update(time: number, delta: number): void {
    const seconds = delta / 1000;
    this.bgRoad.tilePositionY -= BG_SCROLL_SPEED * seconds;

    if (this.activeTab === 'tutorial' && !this.isNicknameOpen) {
      this.updateSandbox(time, seconds);
    }
  }

  // --- Ввод / смена ника ---

  private openNicknamePrompt(allowCancel: boolean): void {
    if (this.isNicknameOpen) return;
    this.isNicknameOpen = true;
    this.input.enabled = false;
    if (this.input.keyboard) {
      this.input.keyboard.enabled = false;
      this.input.keyboard.disableGlobalCapture();
    }

    const initialValue = loadNickname() ?? (this.registry.get('nicknameEntered') ? this.playerNickname : '');
    this.closeNicknameModal = showNicknameModal({
      initialValue,
      allowCancel,
      onSubmit: (nickname) => {
        raceSfx.unlock();
        raceSfx.playUiConfirm();
        this.playerNickname = saveNickname(nickname);
        this.registry.set('nickname', this.playerNickname);
        this.registry.set('nicknameEntered', true);
        this.playerNickText.setText(`ИГРОК: ${this.playerNickname}`);
        track('nickname_saved', {
          device: getDeviceType(),
          is_rename: allowCancel,
        });
        this.finishNicknamePrompt();
      },
      onCancel: () => {
        raceSfx.playUiBack();
        this.finishNicknamePrompt();
      },
    });
  }

  private finishNicknamePrompt(): void {
    this.isNicknameOpen = false;
    this.closeNicknameModal = undefined;
    // Короткий защитный интервал после закрытия HTML-модалки, чтобы клик/тап по «ВОЙТИ В ИГРУ»
    // никогда не пробивался на карточку 2-го уровня под кнопкой
    this.blockMenuInputUntil = this.time.now + 280;
    this.time.delayedCall(220, () => {
      if (!this.scene.isActive() || this.isNicknameOpen) return;
      this.input.enabled = true;
      if (this.input.keyboard) {
        this.input.keyboard.enabled = true;
        this.input.keyboard.enableGlobalCapture();
      }
    });
  }

  private isMenuInputBlocked(): boolean {
    return this.isNicknameOpen || this.time.now < this.blockMenuInputUntil;
  }

  // --- Фон и заголовок ---

  private createBackground(): void {
    const { width, height } = this.scale;
    const roadLeft = (width - BG_ROAD_WIDTH) / 2;
    const bgKey = `menu-road-${width}`;
    makeRoadTexture(this, bgKey, LEVELS[0]!.theme, width, roadLeft, BG_ROAD_WIDTH, BG_LANE_COUNT, false);

    this.bgRoad = this.add.tileSprite(0, 0, width, height, bgKey).setOrigin(0, 0);
    this.add.rectangle(0, 0, width, height, COLOR_BG_SHADE, 0.82).setOrigin(0, 0);
  }

  /** Вертикальный полноэкранный главный экран для телефона (портретный режим). */
  private createPortraitMainLayout(): void {
    const { width, height } = this.scale;
    const padX = 18;
    const contentW = width - padX * 2;
    const cx = width / 2;

    // 1. Верхняя панель: Google онлайн слева + Игрок / Сменить ник справа
    this.authStatusText = this.add
      .text(padX, 16, '', {
        ...UI_FONT,
        fontSize: '12px',
        color: '#feae34',
      })
      .setOrigin(0, 0);

    const authBg = this.add
      .rectangle(padX + 86, 52, 172, 32, COLOR_ACCENT)
      .setStrokeStyle(1, COLOR_ACCENT)
      .setInteractive({ useHandCursor: true });
    const authLabel = this.add
      .text(padX + 86, 52, 'ВОЙТИ (GOOGLE)', {
        ...DISPLAY_FONT,
        fontSize: '10px',
        color: '#121524',
      })
      .setOrigin(0.5);
    authBg.on('pointerover', () => raceSfx.playUiHover());
    authBg.on('pointerup', () => {
      raceSfx.playUiClick();
      this.handleAuthToggle();
    });
    this.authBtn = { bg: authBg, label: authLabel };
    this.refreshAuthUI();

    this.playerNickText = this.add
      .text(width - padX, 16, `ИГРОК: ${this.playerNickname}`, {
        ...UI_FONT,
        fontSize: '12px',
        color: '#94e2ff',
      })
      .setOrigin(1, 0);
    this.makeButton(width - padX - 70, 52, 140, 32, 'СМЕНИТЬ НИК', false, () => this.openNicknamePrompt(true), '10px');

    // 2. Заголовок
    this.add
      .text(cx, 88, 'ПИКСЕЛЬНЫЕ ГОНКИ', {
        ...DISPLAY_FONT,
        fontSize: '27px',
        color: '#fee761',
        stroke: '#121524',
        strokeThickness: 6,
        padding: { y: 4 },
      })
      .setOrigin(0.5, 0);
    this.add
      .text(cx, 132, 'Выбери трассу или настрой машину в гараже', {
        ...UI_FONT_REGULAR,
        fontSize: '14px',
        color: '#c0cbdc',
      })
      .setOrigin(0.5, 0);

    // 3. Все 5 карточек уровней вертикально на всю ширину
    const bottomNavH = 50;
    const bottomNavY = height - 16 - bottomNavH / 2;
    const garageH = 92;
    const garageY = bottomNavY - bottomNavH / 2 - 10 - garageH / 2;

    const levelsTop = 158;
    const levelsBottom = garageY - garageH / 2 - 10;
    const availH = Math.max(360, levelsBottom - levelsTop);
    const levelCount = LEVELS.length;
    const cardGap = 8;
    const cardH = Math.min(96, Math.floor((availH - cardGap * (levelCount - 1)) / levelCount));
    const totalLevelsH = cardH * levelCount + cardGap * (levelCount - 1);
    const firstCardY = levelsTop + Math.round((availH - totalLevelsH) / 2) + cardH / 2;

    LEVELS.forEach((_, index) => {
      const meta = LEVEL_MENU_META[index] ?? LEVEL_MENU_META[0]!;
      const cardY = firstCardY + index * (cardH + cardGap);
      this.createPortraitLevelCard(cx, cardY, contentW, cardH, index, meta);
    });

    // 4. Полоса гаража с выбранной машиной
    this.createPortraitGarageBar(cx, garageY, contentW, garageH);

    // 5. Нижняя тройка кнопок: Рекорды / Правила / Help
    const btnGap = 10;
    const btnW = Math.floor((contentW - btnGap * 2) / 3);
    const firstBtnX = padX + btnW / 2;
    this.makeButton(firstBtnX, bottomNavY, btnW, bottomNavH, 'РЕКОРДЫ', false, () => this.openOverlay('leaderboard'), '12px');
    this.makeButton(
      firstBtnX + btnW + btnGap,
      bottomNavY,
      btnW,
      bottomNavH,
      'ПРАВИЛА',
      false,
      () => this.openOverlay('rules'),
      '12px',
    );
    this.makeButton(
      firstBtnX + (btnW + btnGap) * 2,
      bottomNavY,
      btnW,
      bottomNavH,
      'HELP',
      false,
      () => this.openOverlay('tutorial'),
      '12px',
    );
  }

  private createPortraitLevelCard(
    x: number,
    y: number,
    w: number,
    h: number,
    levelIndex: number,
    meta: LevelMenuMeta,
  ): void {
    const halfW = w / 2;
    const halfH = h / 2;
    const leader = getLevelLeaderboard(levelIndex)[0];
    const compact = h < 96;

    const frame = this.add
      .rectangle(0, 0, w, h, COLOR_PANEL)
      .setStrokeStyle(2, COLOR_BORDER)
      .setInteractive({ useHandCursor: true });
    const leftAccent = this.add.rectangle(-halfW + 3, 0, 6, h - 4, meta.accent);

    const textLeft = -halfW + 16;
    const kicker = this.add
      .text(textLeft, -halfH + 8, `УРОВЕНЬ ${levelIndex + 1} · ${meta.difficulty}`, {
        ...UI_FONT,
        fontSize: '11px',
        color: meta.accentHex,
      })
      .setOrigin(0, 0);

    const title = this.add
      .text(textLeft, -halfH + 24, meta.shortTitle, {
        ...DISPLAY_FONT,
        fontSize: compact ? '14px' : '15px',
        color: '#ffffff',
      })
      .setOrigin(0, 0);

    const items: Phaser.GameObjects.GameObject[] = [frame, leftAccent, kicker, title];

    if (!compact) {
      const summary = this.add
        .text(textLeft, -halfH + 46, meta.summary, {
          ...UI_FONT_REGULAR,
          fontSize: '11px',
          color: '#c0cbdc',
          wordWrap: { width: w - 156 },
        })
        .setOrigin(0, 0);
      items.push(summary);
    }

    const recordLine = this.add
      .text(
        textLeft,
        halfH - (compact ? 16 : 18),
        leader ? `1 место: ${leader.nickname} · ${formatTime(leader.timeMs)}` : 'Топ-3: рекордов пока нет',
        {
          ...UI_FONT,
          fontSize: '11px',
          color: leader ? '#fee761' : '#8b9bb4',
        },
      )
      .setOrigin(0, 0.5);
    this.levelRecordTexts[levelIndex] = recordLine;

    const playW = 114;
    const playH = Math.min(44, h - 18);
    const playX = halfW - 12 - playW / 2;
    const btnBg = this.add.rectangle(playX, 0, playW, playH, COLOR_ACCENT).setStrokeStyle(1, COLOR_ACCENT);
    const btnLabel = this.add
      .text(playX, 0, 'ИГРАТЬ ▶', {
        ...DISPLAY_FONT,
        fontSize: '11px',
        color: '#121524',
      })
      .setOrigin(0.5);

    frame.on('pointerover', () => raceSfx.playUiHover());
    frame.on('pointerdown', () => this.startLevel(levelIndex));

    items.push(recordLine, btnBg, btnLabel);
    this.add.container(x, y, items);
  }

  private createPortraitGarageBar(x: number, y: number, w: number, h: number): void {
    const halfW = w / 2;
    const frame = this.add
      .rectangle(0, 0, w, h, COLOR_PANEL)
      .setStrokeStyle(2, COLOR_BORDER)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.openGarage());

    const previewBox = this.add.rectangle(-halfW + 56, 0, 86, 86, 0x151a2b).setStrokeStyle(1, 0x333f5e);
    const previewHalo = this.add.ellipse(-halfW + 56, 4, 68, 48, 0xfee761, 0.1);
    const preview = this.selectedCar.selectKey
      ? this.add.image(-halfW + 56, 2, this.selectedCar.selectKey).setScale(1.75)
      : this.add.image(-halfW + 56, 0, this.selectedCar.topKey).setScale(1.1);

    const textX = -halfW + 112;
    const kicker = this.add
      .text(textX, -34, 'ТЕКУЩАЯ МАШИНА', {
        ...UI_FONT,
        fontSize: '11px',
        color: '#8b9bb4',
      })
      .setOrigin(0, 0);
    const carName = this.add
      .text(textX, -15, this.selectedCar.name, {
        ...DISPLAY_FONT,
        fontSize: '16px',
        color: '#ffffff',
      })
      .setOrigin(0, 0);
    const carDesc = this.add
      .text(textX, 12, this.selectedCar.description.replace('\n', ' '), {
        ...UI_FONT_REGULAR,
        fontSize: '12px',
        color: '#c0cbdc',
        wordWrap: { width: w - 252 },
      })
      .setOrigin(0, 0);

    const btn = this.makeButton(halfW - 72, 0, 118, 46, 'ГАРАЖ', true, () => this.openGarage(), '13px', false, 'none');

    this.add.container(x, y, [frame, previewBox, previewHalo, preview, kicker, carName, carDesc, btn.bg, btn.label]);
  }

  private createHeader(): void {
    const centerX = this.scale.width / 2;
    const leftEdge = this.wideLeft;
    const rightEdge = leftEdge + WIDE_CONTENT_WIDTH;

    this.add
      .text(centerX, 26, 'ПИКСЕЛЬНЫЕ ГОНКИ', {
        ...DISPLAY_FONT,
        fontSize: '34px',
        color: '#fee761',
        stroke: '#121524',
        strokeThickness: 6,
        padding: { y: 4 },
      })
      .setOrigin(0.5, 0);

    this.add
      .text(centerX, 82, 'Выбери уровень для заезда, настрой машину в гараже или открой рекорды', {
        ...UI_FONT_REGULAR,
        fontSize: '15px',
        color: '#c0cbdc',
      })
      .setOrigin(0.5, 0);

    // Статус онлайн-рекордов и вход через Google слева сверху
    this.authStatusText = this.add
      .text(leftEdge, 22, '', {
        ...UI_FONT,
        fontSize: '13px',
        color: '#feae34',
      })
      .setOrigin(0, 0);

    const authBg = this.add
      .rectangle(leftEdge + 82, 56, 164, 28, COLOR_ACCENT)
      .setStrokeStyle(1, COLOR_ACCENT)
      .setInteractive({ useHandCursor: true });
    const authLabel = this.add
      .text(leftEdge + 82, 56, 'ВОЙТИ (GOOGLE)', {
        ...DISPLAY_FONT,
        fontSize: '11px',
        color: '#121524',
      })
      .setOrigin(0.5);
    authBg.on('pointerover', () => {
      authBg.setFillStyle(isVerifiedSignedIn() ? COLOR_BTN_DARK_HOVER : COLOR_ACCENT_HOVER);
      raceSfx.playUiHover();
    });
    authBg.on('pointerout', () => {
      authBg.setFillStyle(isVerifiedSignedIn() ? COLOR_BTN_DARK : COLOR_ACCENT);
    });
    authBg.on('pointerup', () => {
      raceSfx.playUiClick();
      this.handleAuthToggle();
    });
    this.authBtn = { bg: authBg, label: authLabel };
    this.refreshAuthUI();

    // Текущий игрок и кнопка смены ника справа сверху
    this.playerNickText = this.add
      .text(rightEdge, 22, `ИГРОК: ${this.playerNickname}`, {
        ...UI_FONT,
        fontSize: '13px',
        color: '#94e2ff',
      })
      .setOrigin(1, 0);

    this.makeButton(rightEdge - 64, 56, 128, 28, 'СМЕНИТЬ НИК', false, () => this.openNicknamePrompt(true), '11px');

    this.add
      .text(leftEdge, 130, 'ВЫБОР УРОВНЯ', {
        ...DISPLAY_FONT,
        fontSize: '13px',
        color: '#8b9bb4',
      })
      .setOrigin(0, 0.5);
  }

  private handleAuthToggle(): void {
    if (this.isMenuInputBlocked()) return;
    if (isVerifiedSignedIn()) {
      void signOutGoogle().then(() => {
        if (!this.scene.isActive()) return;
        this.refreshAuthUI();
        this.refreshLeaderboardUI();
      });
      return;
    }
    this.startGoogleSignIn();
  }

  private startGoogleSignIn(): void {
    if (this.isMenuInputBlocked()) return;
    // Запускаем signInWithPopup синхронно внутри обработчика pointerup (жест пользователя)
    const signInPromise = signInWithGoogle();
    if (this.authBtn && !isVerifiedSignedIn()) {
      this.authBtn.label.setText('ОТКРЫТИЕ...');
    }
    void signInPromise.then((result) => {
      if (!this.scene.isActive()) return;
      if (result.user) {
        raceSfx.playUiConfirm();
        this.refreshAuthUI();
        this.refreshLeaderboardUI();
        return;
      }
      this.refreshAuthUI();
      if (!result.cancelled) {
        this.openGoogleAuthModal(result.errorMessage);
      }
    });
  }

  private openGoogleAuthModal(initialError?: string): void {
    this.closeAuthModal?.();
    this.isNicknameOpen = true;
    this.input.enabled = false;
    if (this.input.keyboard) {
      this.input.keyboard.enabled = false;
      this.input.keyboard.disableGlobalCapture();
    }
    this.closeAuthModal = showGoogleAuthModal({
      initialError,
      onSuccess: () => {
        this.closeAuthModal = undefined;
        this.finishNicknamePrompt();
        if (!this.scene.isActive()) return;
        this.refreshAuthUI();
        this.refreshLeaderboardUI();
      },
      onClose: () => {
        this.closeAuthModal = undefined;
        this.finishNicknamePrompt();
      },
    });
  }

  private refreshAuthUI(): void {
    if (!this.authStatusText || !this.authBtn) return;
    if (isVerifiedSignedIn()) {
      this.authStatusText.setText('● ОНЛАЙН (GOOGLE)').setColor('#63c74d');
      this.authBtn.label.setText('ВЫЙТИ').setColor('#ffffff');
      this.authBtn.bg.setFillStyle(COLOR_BTN_DARK).setStrokeStyle(1, COLOR_BORDER);
    } else {
      this.authStatusText.setText('ОНЛАЙН: ТОЛЬКО ПРОСМОТР').setColor('#feae34');
      this.authBtn.label.setText('ВОЙТИ (GOOGLE)').setColor('#121524');
      this.authBtn.bg.setFillStyle(COLOR_ACCENT).setStrokeStyle(1, COLOR_ACCENT);
    }
  }

  private refreshLeaderboardUI(): void {
    if (!this.scene.isActive()) return;

    LEVELS.forEach((_, levelIndex) => {
      const text = this.levelRecordTexts[levelIndex];
      if (!text) return;
      const leader = getLevelLeaderboard(levelIndex)[0];
      text
        .setText(leader ? `1 место: ${leader.nickname} · ${formatTime(leader.timeMs)}` : 'Топ-3: рекордов пока нет')
        .setColor(leader ? '#fee761' : '#8b9bb4');
    });

    if (this.overlay) {
      this.leaderboardGroup?.destroy();
      this.leaderboardGroup = this.createLeaderboardContent();
      this.leaderboardGroup.setVisible(this.activeTab === 'leaderboard');
      this.overlay.add(this.leaderboardGroup);
    }
  }

  // --- Карточки уровней 1–5 (верхний ряд: 1–3; нижний ряд: 4–5) ---

  private createLevelCards(): void {
    const firstRow1X = this.wideLeft + LEVEL_CARD_WIDTH / 2;
    const firstRow2X = this.wideLeft + LEVEL_CARD_WIDE_WIDTH / 2;

    LEVELS.forEach((_, index) => {
      const meta = LEVEL_MENU_META[index] ?? LEVEL_MENU_META[0]!;
      if (index < 3) {
        const cardX = firstRow1X + index * (LEVEL_CARD_WIDTH + LEVEL_CARD_GAP);
        this.createLevelCard(cardX, LEVEL_ROW1_Y, LEVEL_CARD_WIDTH, LEVEL_CARD_HEIGHT, index, meta);
      } else {
        const col = index - 3;
        const cardX = firstRow2X + col * (LEVEL_CARD_WIDE_WIDTH + LEVEL_CARD_GAP);
        this.createLevelCard(cardX, LEVEL_ROW2_Y, LEVEL_CARD_WIDE_WIDTH, LEVEL_CARD_HEIGHT, index, meta);
      }
    });
  }

  private createLevelCard(
    x: number,
    y: number,
    cardW: number,
    cardH: number,
    levelIndex: number,
    meta: LevelMenuMeta,
  ): void {
    const halfW = cardW / 2;
    const halfH = cardH / 2;
    const leader = getLevelLeaderboard(levelIndex)[0];

    const frame = this.add
      .rectangle(0, 0, cardW, cardH, COLOR_PANEL)
      .setStrokeStyle(2, COLOR_BORDER)
      .setInteractive({ useHandCursor: true });

    const topAccent = this.add.rectangle(0, -halfH + 3, cardW - 4, 5, meta.accent);

    const kicker = this.add
      .text(-halfW + 14, -halfH + 13, `УРОВЕНЬ ${levelIndex + 1} · ${meta.difficulty}`, {
        ...UI_FONT,
        fontSize: '11px',
        color: meta.accentHex,
      })
      .setOrigin(0, 0);

    const title = this.add
      .text(-halfW + 14, -halfH + 30, meta.shortTitle, {
        ...DISPLAY_FONT,
        fontSize: '14px',
        color: '#ffffff',
        wordWrap: { width: cardW - 28 },
      })
      .setOrigin(0, 0);

    const summary = this.add
      .text(-halfW + 14, -halfH + 54, meta.summary, {
        ...UI_FONT_REGULAR,
        fontSize: '12px',
        color: '#c0cbdc',
        lineSpacing: 3,
        wordWrap: { width: cardW - 28 },
      })
      .setOrigin(0, 0);

    const btnW = cardW > 320 ? 116 : 94;
    const btnH = 28;
    const btnX = halfW - 14 - btnW / 2;
    const bottomY = halfH - 21;

    const recordLine = this.add
      .text(
        -halfW + 14,
        bottomY,
        leader ? `1 место: ${leader.nickname} · ${formatTime(leader.timeMs)}` : 'Топ-3: рекордов нет',
        {
          ...UI_FONT,
          fontSize: '11px',
          color: leader ? '#fee761' : '#8b9bb4',
          wordWrap: { width: cardW - btnW - 34 },
        },
      )
      .setOrigin(0, 0.5);
    this.levelRecordTexts[levelIndex] = recordLine;

    const btnBg = this.add.rectangle(btnX, bottomY, btnW, btnH, COLOR_BTN_DARK).setStrokeStyle(1, COLOR_BORDER);
    const btnLabel = this.add
      .text(btnX, bottomY, `СТАРТ [${levelIndex + 1}]`, {
        ...DISPLAY_FONT,
        fontSize: '10px',
        color: '#ffffff',
      })
      .setOrigin(0.5);

    const setHovered = (hovered: boolean) => {
      frame.setFillStyle(hovered ? COLOR_PANEL_HOVER : COLOR_PANEL);
      frame.setStrokeStyle(2, hovered ? COLOR_BORDER_ACTIVE : COLOR_BORDER);
      btnBg.setFillStyle(hovered ? COLOR_ACCENT : COLOR_BTN_DARK);
      btnBg.setStrokeStyle(1, hovered ? COLOR_ACCENT : COLOR_BORDER);
      btnLabel.setColor(hovered ? '#121524' : '#ffffff');
    };

    frame.on('pointerover', () => {
      setHovered(true);
      raceSfx.playUiHover();
    });
    frame.on('pointerout', () => setHovered(false));
    frame.on('pointerdown', () => this.startLevel(levelIndex));

    this.add.container(x, y, [frame, topAccent, kicker, title, summary, recordLine, btnBg, btnLabel]);
  }

  // --- Нижние панели: Гараж и Рекорды / Правила / Обучение ---

  private createBottomPanels(): void {
    const leftX = this.wideLeft + BOTTOM_PANEL_WIDTH / 2;
    const rightX = this.wideLeft + WIDE_CONTENT_WIDTH - BOTTOM_PANEL_WIDTH / 2;

    this.createGaragePanel(leftX, BOTTOM_STRIP_Y);
    this.createInfoPanel(rightX, BOTTOM_STRIP_Y);
  }

  private createGaragePanel(x: number, y: number): void {
    const halfW = BOTTOM_PANEL_WIDTH / 2;
    const frame = this.add
      .rectangle(0, 0, BOTTOM_PANEL_WIDTH, BOTTOM_PANEL_HEIGHT, COLOR_PANEL)
      .setStrokeStyle(2, COLOR_BORDER);

    const previewBox = this.add.rectangle(-halfW + 78, 0, 118, 118, 0x151a2b).setStrokeStyle(1, 0x333f5e);
    const previewHalo = this.add.ellipse(-halfW + 78, 6, 92, 62, 0xfee761, 0.1);
    const previewShadow = this.add.ellipse(-halfW + 78, 28, 72, 20, 0x070911, 0.55);
    const preview = this.selectedCar.selectKey
      ? this.add.image(-halfW + 78, 2, this.selectedCar.selectKey).setScale(2.3)
      : this.add.image(-halfW + 78, 0, this.selectedCar.topKey).setScale(1.35);

    const textX = -halfW + 154;
    const kicker = this.add
      .text(textX, -58, 'ТЕКУЩАЯ МАШИНА', {
        ...UI_FONT,
        fontSize: '12px',
        color: '#8b9bb4',
      })
      .setOrigin(0, 0);

    const carName = this.add
      .text(textX, -38, this.selectedCar.name, {
        ...DISPLAY_FONT,
        fontSize: '17px',
        color: '#ffffff',
      })
      .setOrigin(0, 0);

    const carDesc = this.add
      .text(textX, -10, this.selectedCar.description.replace('\n', ' '), {
        ...UI_FONT_REGULAR,
        fontSize: '13px',
        color: '#c0cbdc',
        wordWrap: { width: 248 },
      })
      .setOrigin(0, 0);

    const btn = this.makeButton(textX + 122, 44, 244, 38, 'ГАРАЖ  [G]', true, () => this.openGarage(), '13px', false, 'none');

    this.add.container(x, y, [
      frame,
      previewBox,
      previewHalo,
      previewShadow,
      preview,
      kicker,
      carName,
      carDesc,
      btn.bg,
      btn.label,
    ]);
  }

  private createInfoPanel(x: number, y: number): void {
    const halfW = BOTTOM_PANEL_WIDTH / 2;
    const leftPad = -halfW + 18;

    const frame = this.add
      .rectangle(0, 0, BOTTOM_PANEL_WIDTH, BOTTOM_PANEL_HEIGHT, COLOR_PANEL)
      .setStrokeStyle(2, COLOR_BORDER);

    const kicker = this.add
      .text(leftPad, -58, 'РЕКОРДЫ И ПОДГОТОВКА', {
        ...UI_FONT,
        fontSize: '12px',
        color: '#8b9bb4',
      })
      .setOrigin(0, 0);

    const title = this.add
      .text(leftPad, -38, 'Топ-3, правила и обучение', {
        ...DISPLAY_FONT,
        fontSize: '15px',
        color: '#ffffff',
      })
      .setOrigin(0, 0);

    const desc = this.add
      .text(leftPad, -10, 'Смотри лучшие 3 результата на каждой трассе или потренируй управление', {
        ...UI_FONT_REGULAR,
        fontSize: '13px',
        color: '#c0cbdc',
        wordWrap: { width: BOTTOM_PANEL_WIDTH - 36 },
      })
      .setOrigin(0, 0);

    const btnW = 122;
    const gap = 10;
    const firstBtnX = leftPad + btnW / 2;

    const recordsBtn = this.makeButton(
      firstBtnX,
      44,
      btnW,
      38,
      'РЕКОРДЫ [L]',
      false,
      () => this.openOverlay('leaderboard'),
      '12px',
      true,
    );
    const rulesBtn = this.makeButton(
      firstBtnX + btnW + gap,
      44,
      btnW,
      38,
      'ПРАВИЛА [P]',
      false,
      () => this.openOverlay('rules'),
      '12px',
      true,
    );
    const tutorialBtn = this.makeButton(
      firstBtnX + (btnW + gap) * 2,
      44,
      btnW,
      38,
      'HELP [H]',
      false,
      () => this.openOverlay('tutorial'),
      '12px',
      true,
    );

    this.add.container(x, y, [
      frame,
      kicker,
      title,
      desc,
      recordsBtn.bg,
      recordsBtn.label,
      rulesBtn.bg,
      rulesBtn.label,
      tutorialBtn.bg,
      tutorialBtn.label,
    ]);
  }

  private createFooterHint(): void {
    const text = this.isMobileUi
      ? 'Нажми на уровень для старта · В гонке: слева ⚡ НИТРО, справа 2D-джойстик управления'
      : '1–5 — старт   ·   G — гараж   ·   L — рекорды   ·   P — правила   ·   H — Help';
    this.add
      .text(this.scale.width / 2, this.scale.height - 22, text, {
        ...UI_FONT,
        fontSize: '13px',
        color: '#8b9bb4',
      })
      .setOrigin(0.5);
  }

  // --- Модальное окно: Рекорды (Топ-3), Правила и Help (обучение) ---

  private createOverlay(): void {
    const { width, height } = this.scale;
    const modalW = this.modalWidth;
    const modalH = this.modalHeight;
    const modalLeft = Math.round((width - modalW) / 2);
    const topY = this.modalTop + 36;

    // Затемнение поглощает клики, чтобы карточки под окном не срабатывали
    const shade = this.add.rectangle(0, 0, width, height, 0x0c0f1a, 0.88).setOrigin(0, 0).setInteractive();
    const panel = this.add
      .rectangle(width / 2, height / 2, modalW, modalH, COLOR_PANEL)
      .setStrokeStyle(2, COLOR_BORDER);

    let leaderboardTab: InteractiveButton;
    let rulesTab: InteractiveButton;
    let tutorialTab: InteractiveButton;
    let closeBtn: InteractiveButton;

    if (this.isPortrait) {
      const pad = 16;
      const gap = 8;
      const closeW = 46;
      const tabW = Math.floor((modalW - pad * 2 - closeW - gap * 3) / 3);
      const firstX = modalLeft + pad + tabW / 2;
      leaderboardTab = this.makeButton(firstX, topY, tabW, 40, 'РЕКОРДЫ', false, () => this.openOverlay('leaderboard'), '11px');
      rulesTab = this.makeButton(
        firstX + tabW + gap,
        topY,
        tabW,
        40,
        'ПРАВИЛА',
        false,
        () => this.openOverlay('rules'),
        '11px',
      );
      tutorialTab = this.makeButton(
        firstX + (tabW + gap) * 2,
        topY,
        tabW,
        40,
        'HELP',
        false,
        () => this.openOverlay('tutorial'),
        '11px',
      );
      closeBtn = this.makeButton(
        modalLeft + modalW - pad - closeW / 2,
        topY,
        closeW,
        40,
        '✕',
        false,
        () => this.closeOverlay(),
        '15px',
        false,
        'none',
      );
    } else {
      leaderboardTab = this.makeButton(modalLeft + 112, topY, 176, 38, 'РЕКОРДЫ', false, () =>
        this.openOverlay('leaderboard'),
      );
      rulesTab = this.makeButton(modalLeft + 308, topY, 196, 38, 'ПРАВИЛА ИГРЫ', false, () => this.openOverlay('rules'));
      tutorialTab = this.makeButton(modalLeft + 508, topY, 184, 38, 'HELP · ОБУЧЕНИЕ', false, () =>
        this.openOverlay('tutorial'),
      );
      closeBtn = this.makeButton(
        modalLeft + 760,
        topY,
        160,
        38,
        'ЗАКРЫТЬ [Esc]',
        false,
        () => this.closeOverlay(),
        '13px',
        false,
        'none',
      );
    }

    this.leaderboardTabBtn = leaderboardTab;
    this.rulesTabBtn = rulesTab;
    this.tutorialTabBtn = tutorialTab;

    const divider = this.add.rectangle(width / 2, this.modalTop + 66, modalW - 32, 2, 0x333f5e);

    this.leaderboardGroup = this.createLeaderboardContent();
    this.rulesGroup = this.createRulesContent();
    this.tutorialGroup = this.createTutorialContent();

    this.overlay = this.add
      .container(0, 0, [
        shade,
        panel,
        leaderboardTab.bg,
        leaderboardTab.label,
        rulesTab.bg,
        rulesTab.label,
        tutorialTab.bg,
        tutorialTab.label,
        closeBtn.bg,
        closeBtn.label,
        divider,
        this.leaderboardGroup,
        this.rulesGroup,
        this.tutorialGroup,
      ])
      .setDepth(50)
      .setVisible(false);
  }

  private createLeaderboardContent(): Phaser.GameObjects.Container {
    if (this.isPortrait) return this.createPortraitLeaderboardContent();

    const items: Phaser.GameObjects.GameObject[] = [];
    const baseLeft = this.wideLeft + 24;
    const totalW = WIDE_CONTENT_WIDTH - 48; // 816 px
    const colGap = 15;
    const row1ColW = Math.floor((totalW - colGap * 2) / 3); // 262 px
    const row2ColW = Math.floor((totalW - colGap) / 2); // 400 px
    const rowH = 162;
    const rowGap = 14;
    const row1Top = this.modalTop + 114;
    const row2Top = row1Top + rowH + rowGap;

    items.push(
      this.add.text(baseLeft, this.modalTop + 82, 'ОБЩАЯ ОНЛАЙН-ТАБЛИЦА · ТОП-3 ПО КАЖДОМУ УРОВНЮ', {
        ...DISPLAY_FONT,
        fontSize: '14px',
        color: '#fee761',
      }),
    );

    LEVELS.forEach((_, levelIndex) => {
      const meta = LEVEL_MENU_META[levelIndex] ?? LEVEL_MENU_META[0]!;
      const isRow1 = levelIndex < 3;
      const colW = isRow1 ? row1ColW : row2ColW;
      const colIdx = isRow1 ? levelIndex : levelIndex - 3;
      const colX = baseLeft + colW / 2 + colIdx * (colW + colGap);
      const colTop = isRow1 ? row1Top : row2Top;
      const entries = getLevelLeaderboard(levelIndex);

      const colBg = this.add
        .rectangle(colX, colTop + rowH / 2, colW, rowH, 0x151a2b)
        .setStrokeStyle(1, 0x333f5e);
      const colAccent = this.add.rectangle(colX, colTop + 2, colW - 2, 4, meta.accent);
      const levelHeader = this.add
        .text(colX - colW / 2 + 12, colTop + 12, `УР.${levelIndex + 1} · ${meta.shortTitle}`, {
          ...DISPLAY_FONT,
          fontSize: '11px',
          color: meta.accentHex,
        })
        .setOrigin(0, 0);

      items.push(colBg, colAccent, levelHeader);

      // Строго 3 места на каждый уровень
      for (let place = 0; place < TOP_RECORDS_LIMIT; place++) {
        const entry = entries[place];
        const rowY = colTop + 44 + place * 38;
        const medalColor = MEDAL_COLORS[place] ?? '#c0cbdc';

        if (place > 0) {
          items.push(this.add.rectangle(colX, rowY - 8, colW - 24, 1, 0x26304b));
        }

        const placeLabel = this.add
          .text(colX - colW / 2 + 12, rowY, `${place + 1}.`, {
            ...DISPLAY_FONT,
            fontSize: '12px',
            color: medalColor,
          })
          .setOrigin(0, 0);

        if (entry) {
          const nick = this.add
            .text(colX - colW / 2 + 38, rowY, entry.nickname, {
              ...DISPLAY_FONT,
              fontSize: '12px',
              color: '#ffffff',
            })
            .setOrigin(0, 0);

          const time = this.add
            .text(colX + colW / 2 - 12, rowY, formatTime(entry.timeMs), {
              ...UI_FONT,
              fontSize: '14px',
              color: medalColor,
            })
            .setOrigin(1, 0);

          const car = this.add
            .text(colX - colW / 2 + 38, rowY + 17, entry.carName || 'Машина', {
              ...UI_FONT_REGULAR,
              fontSize: '11px',
              color: '#8b9bb4',
            })
            .setOrigin(0, 0);

          items.push(placeLabel, nick, time, car);
        } else {
          const empty = this.add
            .text(colX - colW / 2 + 38, rowY + 1, '— свободно —', {
              ...UI_FONT_REGULAR,
              fontSize: '12px',
              color: '#5a6988',
            })
            .setOrigin(0, 0);
          items.push(placeLabel, empty);
        }
      }
    });

    const footerY = this.modalTop + this.modalHeight - 44;
    if (isVerifiedSignedIn()) {
      items.push(
        this.add
          .text(
            this.scale.width / 2,
            footerY,
            '● Онлайн (Google) · Общие рекорды сохраняются навсегда для всех игроков (топ-3, без сброса).',
            {
              ...UI_FONT_REGULAR,
              fontSize: '13px',
              color: '#9be58b',
            },
          )
          .setOrigin(0.5, 0.5),
      );
    } else {
      items.push(
        this.add
          .text(baseLeft, footerY, 'Онлайн-таблица видна всем. Войди через Google, чтобы записывать свои рекорды.', {
            ...UI_FONT_REGULAR,
            fontSize: '13px',
            color: '#c0cbdc',
          })
          .setOrigin(0, 0.5),
      );
      const loginBtn = this.makeButton(
        this.wideLeft + WIDE_CONTENT_WIDTH - 128,
        footerY,
        208,
        36,
        'ВОЙТИ (GOOGLE)',
        true,
        () => this.startGoogleSignIn(),
        '12px',
        true,
        'click',
        'pointerup',
      );
      items.push(loginBtn.bg, loginBtn.label);
    }

    return this.add.container(0, 0, items);
  }

  /** Портретная версия таблицы рекордов: все 5 уровней компактно друг под другом. */
  private createPortraitLeaderboardContent(): Phaser.GameObjects.Container {
    const items: Phaser.GameObjects.GameObject[] = [];
    const cx = this.scale.width / 2;
    const cardW = this.modalWidth - 32;
    const cardLeft = cx - cardW / 2;
    const cardRight = cx + cardW / 2;

    items.push(
      this.add
        .text(cx, this.modalTop + 78, 'ОНЛАЙН ТОП-3 ПО УРОВНЯМ', {
          ...DISPLAY_FONT,
          fontSize: '13px',
          color: '#fee761',
        })
        .setOrigin(0.5, 0),
    );

    const startY = this.modalTop + 104;
    const availH = Math.max(420, this.modalHeight - 190);
    const count = LEVELS.length;
    const cardGap = 8;
    const cardH = Math.min(110, Math.floor((availH - cardGap * (count - 1)) / count));
    const rowStep = Math.max(22, Math.floor((cardH - 34) / TOP_RECORDS_LIMIT));

    LEVELS.forEach((_, levelIndex) => {
      const meta = LEVEL_MENU_META[levelIndex] ?? LEVEL_MENU_META[0]!;
      const top = startY + levelIndex * (cardH + cardGap);
      const entries = getLevelLeaderboard(levelIndex);

      items.push(
        this.add.rectangle(cx, top + cardH / 2, cardW, cardH, 0x151a2b).setStrokeStyle(1, 0x333f5e),
        this.add.rectangle(cx, top + 2, cardW - 2, 3, meta.accent),
        this.add
          .text(cardLeft + 12, top + 8, `УРОВЕНЬ ${levelIndex + 1} · ${meta.shortTitle}`, {
            ...DISPLAY_FONT,
            fontSize: '11px',
            color: meta.accentHex,
          })
          .setOrigin(0, 0),
      );

      for (let place = 0; place < TOP_RECORDS_LIMIT; place++) {
        const entry = entries[place];
        const rowY = top + 30 + place * rowStep;
        const medalColor = MEDAL_COLORS[place] ?? '#c0cbdc';

        if (place > 0) {
          items.push(this.add.rectangle(cx, rowY - 4, cardW - 24, 1, 0x26304b));
        }

        items.push(
          this.add
            .text(cardLeft + 12, rowY, `${place + 1}.`, {
              ...DISPLAY_FONT,
              fontSize: '11px',
              color: medalColor,
            })
            .setOrigin(0, 0),
        );

        if (entry) {
          items.push(
            this.add
              .text(cardLeft + 38, rowY, entry.nickname, {
                ...DISPLAY_FONT,
                fontSize: '11px',
                color: '#ffffff',
              })
              .setOrigin(0, 0),
            this.add
              .text(cardLeft + 174, rowY + 1, entry.carName || 'Машина', {
                ...UI_FONT_REGULAR,
                fontSize: '11px',
                color: '#8b9bb4',
              })
              .setOrigin(0, 0),
            this.add
              .text(cardRight - 12, rowY, formatTime(entry.timeMs), {
                ...UI_FONT,
                fontSize: '13px',
                color: medalColor,
              })
              .setOrigin(1, 0),
          );
        } else {
          items.push(
            this.add
              .text(cardLeft + 38, rowY, '— свободно —', {
                ...UI_FONT_REGULAR,
                fontSize: '12px',
                color: '#5a6988',
              })
              .setOrigin(0, 0),
          );
        }
      }
    });

    const footerY = this.modalTop + this.modalHeight - 54;
    if (isVerifiedSignedIn()) {
      items.push(
        this.add
          .text(cx, footerY, '● Онлайн (Google) · Рекорды сохраняются навсегда', {
            ...UI_FONT_REGULAR,
            fontSize: '13px',
            color: '#9be58b',
            align: 'center',
            wordWrap: { width: cardW },
          })
          .setOrigin(0.5),
      );
    } else {
      const loginBtn = this.makeButton(
        cx,
        footerY,
        cardW - 40,
        44,
        'ВОЙТИ (GOOGLE) ДЛЯ ЗАПИСИ РЕКОРДА',
        true,
        () => this.startGoogleSignIn(),
        '11px',
        false,
        'click',
        'pointerup',
      );
      items.push(loginBtn.bg, loginBtn.label);
    }

    return this.add.container(0, 0, items);
  }

  private createRulesContent(): Phaser.GameObjects.Container {
    const items: Phaser.GameObjects.GameObject[] = [];
    const cx = this.scale.width / 2;

    const rulesData = [
      {
        title: '01. Цель и онлайн-рекорды',
        accent: '#fee761',
        body:
          'Доедь до финишной черты как можно быстрее. Полоса прогресса показывает путь до финиша, ' +
          'а лучшие 3 результата на каждом уровне сохраняются в общей онлайн-таблице (без сброса).',
      },
      {
        title: '02. Жизни и аварии',
        accent: '#ff6b6b',
        body:
          'На каждый уровень даётся 3 жизни (♥♥♥). Удар отнимает 1 жизнь, сбрасывает скорость ' +
          'до 30% и даёт 1.5 сек неуязвимости. Потеря всех жизней заканчивает заезд.',
      },
      {
        title: '03. Управление (телефон и ПК) и Нитро',
        accent: '#94e2ff',
        body:
          `Телефон: левая рука — ⚡ НИТРО; правая рука — 2D-джойстик управления с плавающим центром. ` +
          `ПК: стрелки/WASD, Space — нитро до ${GAME_CONFIG.nitroMaxSpeedKmh} км/ч, Esc — пауза.`,
      },
      {
        title: '04. Пять трасс',
        accent: '#feae34',
        body:
          'Ур. 1–3 — шоссе, пустыня (вечер) и ремонт.\n' +
          'Ур. 4 — зимняя трасса: на льду и снегу машину слегка заносит на 1 с.\n' +
          'Ур. 5 — новогодняя: праздник, спокойный трафик и 8-битная музыка.',
      },
    ];

    if (this.isPortrait) {
      const cardW = this.modalWidth - 32;
      const cardH = 140;
      const gap = 10;
      const startY = this.modalTop + 82;

      rulesData.forEach((block, i) => {
        const top = startY + i * (cardH + gap);
        items.push(
          this.add.rectangle(cx, top + cardH / 2, cardW, cardH, 0x151a2b).setStrokeStyle(1, 0x333f5e),
          this.add.text(cx - cardW / 2 + 16, top + 12, block.title, {
            ...DISPLAY_FONT,
            fontSize: '13px',
            color: block.accent,
          }),
          this.add.text(cx - cardW / 2 + 16, top + 38, block.body, {
            ...UI_FONT_REGULAR,
            fontSize: '14px',
            color: '#e2e8f0',
            lineSpacing: 4,
            wordWrap: { width: cardW - 32 },
          }),
        );
      });

      const toTutorial = this.makeButton(
        cx,
        this.modalTop + this.modalHeight - 50,
        cardW - 40,
        46,
        'ПЕРЕЙТИ К ОБУЧЕНИЮ →',
        true,
        () => this.openOverlay('tutorial'),
        '13px',
      );
      items.push(toTutorial.bg, toTutorial.label);
      return this.add.container(0, 0, items);
    }

    const col1X = this.wideLeft + 30;
    const col2X = this.wideLeft + 450;
    const row1Y = this.modalTop + 92;
    const row2Y = this.modalTop + 282;
    const positions = [
      { x: col1X, y: row1Y },
      { x: col2X, y: row1Y },
      { x: col1X, y: row2Y },
      { x: col2X, y: row2Y },
    ];

    rulesData.forEach((block, i) => {
      const pos = positions[i]!;
      items.push(
        this.add.text(pos.x, pos.y, block.title, {
          ...DISPLAY_FONT,
          fontSize: '16px',
          color: block.accent,
        }),
        this.add.text(pos.x, pos.y + 32, block.body, {
          ...UI_FONT_REGULAR,
          fontSize: '15px',
          color: '#e2e8f0',
          lineSpacing: 6,
          wordWrap: { width: 382 },
        }),
      );
    });

    items.push(this.add.rectangle(cx, this.modalTop + 262, 816, 1, 0x333f5e));

    const toTutorial = this.makeButton(cx, this.modalTop + 488, 290, 40, 'ПЕРЕЙТИ К ОБУЧЕНИЮ →', true, () =>
      this.openOverlay('tutorial'),
    );
    items.push(toTutorial.bg, toTutorial.label);

    return this.add.container(0, 0, items);
  }

  private createTutorialContent(): Phaser.GameObjects.Container {
    if (this.isPortrait) return this.createPortraitTutorialContent();

    const items: Phaser.GameObjects.GameObject[] = [];
    const leftX = this.wideLeft + 30;
    this.sandboxCenterX = this.wideLeft + 640;
    this.sandboxWidth = SANDBOX_WIDTH;
    const sandboxY = this.modalTop + 256;

    items.push(
      this.add.text(leftX, this.modalTop + 88, 'Управление', {
        ...DISPLAY_FONT,
        fontSize: '16px',
        color: '#fee761',
      }),
    );

    const bindings: Array<[string, string]> = [
      ['Левая рука', 'Телефон: кнопка ⚡ НИТРО (быстрый рывок)'],
      ['Правая рука', 'Телефон: 2D-джойстик (газ, траектория, тормоз)'],
      ['↑ / W', 'Газ — разгон машины (до 180 км/ч)'],
      ['↓ / S', 'Тормоз — снижение скорости'],
      ['← → / A D', 'Руль — перестроение по полосам'],
      ['Space / ⚡', `Нитро (рывок до ${GAME_CONFIG.nitroMaxSpeedKmh} км/ч)`],
    ];

    bindings.forEach(([keyLabel, action], index) => {
      const rowY = this.modalTop + 132 + index * 38;
      const isMobileRow = index < 2;
      const cap = this.add
        .rectangle(leftX + 58, rowY, 116, 28, isMobileRow ? 0x13283d : 0x151a2a)
        .setStrokeStyle(1, isMobileRow ? 0x38bdf8 : 0x52638a);
      const capText = this.add
        .text(leftX + 58, rowY, keyLabel, {
          ...UI_FONT,
          fontSize: '12px',
          color: isMobileRow ? '#7dd3fc' : '#fee761',
        })
        .setOrigin(0.5);
      const desc = this.add
        .text(leftX + 128, rowY, action, {
          ...UI_FONT_REGULAR,
          fontSize: '13px',
          color: '#e2e8f0',
        })
        .setOrigin(0, 0.5);
      items.push(cap, capText, desc);
    });

    items.push(
      this.add.rectangle(leftX + 186, this.modalTop + 362, 372, 1, 0x333f5e),
      this.add.text(leftX, this.modalTop + 374, 'На что обращать внимание', {
        ...DISPLAY_FONT,
        fontSize: '13px',
        color: '#c0cbdc',
      }),
    );

    const legendItems: Array<{ key: string; scale: number; label: string }> = [
      { key: 'cone', scale: 1.25, label: 'Конус\nобъезжай' },
      { key: 'rw_sign_works', scale: 2.3, label: 'Знак ремонта\nвпереди полоса' },
      { key: 'rw_sign_arrow', scale: 2.3, label: 'Стрелка\nкуда уйти' },
    ];
    legendItems.forEach((entry, i) => {
      const itemX = leftX + 56 + i * 126;
      const sprite = this.add.image(itemX, this.modalTop + 430, entry.key).setScale(entry.scale);
      const caption = this.add
        .text(itemX, this.modalTop + 474, entry.label, {
          ...UI_FONT_REGULAR,
          fontSize: '12px',
          color: '#c0cbdc',
          align: 'center',
          lineSpacing: 2,
        })
        .setOrigin(0.5, 0);
      items.push(sprite, caption);
    });

    // Правая колонка: интерактивный мини-тренажёр
    items.push(
      this.add
        .text(this.sandboxCenterX, this.modalTop + 88, 'Тренажёр управления', {
          ...DISPLAY_FONT,
          fontSize: '16px',
          color: '#94e2ff',
        })
        .setOrigin(0.5, 0),
      this.add
        .text(this.sandboxCenterX, this.modalTop + 116, 'Нажимай стрелки / WASD и Space прямо сейчас', {
          ...UI_FONT_REGULAR,
          fontSize: '13px',
          color: '#c0cbdc',
        })
        .setOrigin(0.5, 0),
    );

    items.push(...this.buildSandboxRoadAndCar(this.sandboxCenterX, sandboxY, SANDBOX_WIDTH, SANDBOX_HEIGHT));

    const checkY = this.modalTop + 392;
    this.checkSteerText = this.add
      .text(this.sandboxCenterX - 118, checkY, '○ Руль (← →)', { ...UI_FONT, fontSize: '14px', color: '#8b9bb4' })
      .setOrigin(0.5);
    this.checkGasText = this.add
      .text(this.sandboxCenterX + 6, checkY, '○ Газ (↑)', { ...UI_FONT, fontSize: '14px', color: '#8b9bb4' })
      .setOrigin(0.5);
    this.checkNitroText = this.add
      .text(this.sandboxCenterX + 116, checkY, '○ Нитро (Space)', { ...UI_FONT, fontSize: '14px', color: '#8b9bb4' })
      .setOrigin(0.5);

    const playLevel1 = this.makeButton(
      this.sandboxCenterX,
      this.modalTop + 464,
      290,
      44,
      'НАЧАТЬ УРОВЕНЬ 1',
      true,
      () => this.startLevel(0),
      '13px',
      false,
      'none',
    );

    items.push(this.checkSteerText, this.checkGasText, this.checkNitroText, playLevel1.bg, playLevel1.label);

    return this.add.container(0, 0, items);
  }

  /** Портретная вкладка обучения с мини-трассой и реальным двуручным мини-кокпитом (педали + джойстик). */
  private createPortraitTutorialContent(): Phaser.GameObjects.Container {
    const items: Phaser.GameObjects.GameObject[] = [];
    const cx = this.scale.width / 2;
    const innerW = this.modalWidth - 32;
    const leftEdge = cx - innerW / 2;

    this.sandboxCenterX = cx;
    this.sandboxWidth = innerW;
    const sandboxH = 198;
    const sandboxY = this.modalTop + 264;

    // 1. Две строки подсказки про две руки
    const rows: Array<[string, string]> = [
      ['ЛЕВАЯ РУКА', 'Кнопка ⚡ НИТРО — рывок скорости'],
      ['ПРАВАЯ РУКА', '2D-джойстик — вперёд, вбок, вниз тормоз'],
    ];
    rows.forEach(([badge, desc], i) => {
      const y = this.modalTop + 90 + i * 34;
      items.push(
        this.add.rectangle(leftEdge + 62, y, 124, 26, 0x13283d).setStrokeStyle(1, 0x38bdf8),
        this.add
          .text(leftEdge + 62, y, badge, {
            ...DISPLAY_FONT,
            fontSize: '9px',
            color: '#7dd3fc',
          })
          .setOrigin(0.5),
        this.add
          .text(leftEdge + 136, y, desc, {
            ...UI_FONT_REGULAR,
            fontSize: '13px',
            color: '#e2e8f0',
          })
          .setOrigin(0, 0.5),
      );
    });

    // 2. Мини-трасса с машиной
    items.push(...this.buildSandboxRoadAndCar(cx, sandboxY, innerW, sandboxH));

    // 3. Чек-лист
    const checkY = sandboxY + sandboxH / 2 + 22;
    this.checkSteerText = this.add
      .text(cx - 148, checkY, '○ Руль', { ...UI_FONT, fontSize: '14px', color: '#8b9bb4' })
      .setOrigin(0.5);
    this.checkGasText = this.add
      .text(cx, checkY, '○ Газ', { ...UI_FONT, fontSize: '14px', color: '#8b9bb4' })
      .setOrigin(0.5);
    this.checkNitroText = this.add
      .text(cx + 148, checkY, '○ Нитро', { ...UI_FONT, fontSize: '14px', color: '#8b9bb4' })
      .setOrigin(0.5);
    items.push(this.checkSteerText, this.checkGasText, this.checkNitroText);

    // 4. Интерактивный пиксельный мини-кокпит: слева кнопка ⚡ НИТРО, справа 2D-джойстик
    const cockpitCenterY = checkY + 110;
    const nitroW = 140;
    const nitroH = 122;
    const nitroCx = leftEdge + nitroW / 2 + 8;

    const nitroOuter = this.add.rectangle(nitroCx, cockpitCenterY, nitroW + 8, nitroH + 8, 0x090d18, 0.96);
    const nitroBg = this.add
      .rectangle(nitroCx, cockpitCenterY, nitroW, nitroH, 0x0f1424, 0.94)
      .setStrokeStyle(3, 0x38bdf8)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.triggerSandboxNitro());
    const nitroAccent = this.add.rectangle(nitroCx, cockpitCenterY - nitroH / 2 + 4, nitroW - 4, 6, 0x38bdf8);
    const nitroBolt = this.add.image(nitroCx, cockpitCenterY - 20, 'nitro-bolt').setScale(1.05);
    const nitroLabel = this.add
      .text(nitroCx, cockpitCenterY + 18, 'НИТРО', {
        ...DISPLAY_FONT,
        fontSize: '13px',
        color: '#ffffff',
      })
      .setOrigin(0.5);
    const nitroSub = this.add
      .text(nitroCx, cockpitCenterY + 39, 'ЖМИ!', {
        ...DISPLAY_FONT,
        fontSize: '10px',
        color: '#7dd3fc',
      })
      .setOrigin(0.5);

    // Правый 2D пиксельный мини-джойстик с плавающим центром (масштаб 0.85 под компактную модалку)
    const joyScale = 0.85;
    this.sandboxJoyRestX = leftEdge + innerW - 86;
    this.sandboxJoyRestY = cockpitCenterY;
    this.sandboxJoyCenterX = this.sandboxJoyRestX;
    this.sandboxJoyCenterY = this.sandboxJoyRestY;
    this.sandboxJoyOriginX = this.sandboxJoyRestX;
    this.sandboxJoyOriginY = this.sandboxJoyRestY;
    this.sandboxJoyMinX = leftEdge + nitroW + 84;
    this.sandboxJoyMaxX = leftEdge + innerW - 76;
    this.sandboxJoyMinY = cockpitCenterY - 26;
    this.sandboxJoyMaxY = cockpitCenterY + 26;
    this.sandboxJoyRadius = 32;
    this.sandboxJoyVisualRadius = 38;
    const jx = this.sandboxJoyCenterX;
    const jy = this.sandboxJoyCenterY;

    this.sandboxJoyBase = this.add.image(jx, jy, 'joy-base').setScale(joyScale);
    this.sandboxJoyTitle = this.add
      .text(jx, jy - 82, 'ДЖОЙСТИК', {
        ...DISPLAY_FONT,
        fontSize: '9px',
        color: '#94a3b8',
      })
      .setOrigin(0.5);

    const arrowOffset = 50;
    const arrowUp = this.add.image(jx, jy - arrowOffset, 'joy-chevron').setScale(0.85).setTint(0x63c74d);
    const arrowDown = this.add
      .image(jx, jy + arrowOffset, 'joy-chevron')
      .setScale(0.85)
      .setAngle(180)
      .setTint(0xff4d5a);
    const arrowLeft = this.add
      .image(jx - arrowOffset, jy, 'joy-chevron')
      .setScale(0.85)
      .setAngle(-90)
      .setTint(0x64748b);
    const arrowRight = this.add
      .image(jx + arrowOffset, jy, 'joy-chevron')
      .setScale(0.85)
      .setAngle(90)
      .setTint(0x64748b);
    this.sandboxJoyArrows = [
      { sprite: arrowUp, ox: 0, oy: -arrowOffset },
      { sprite: arrowDown, ox: 0, oy: arrowOffset },
      { sprite: arrowLeft, ox: -arrowOffset, oy: 0 },
      { sprite: arrowRight, ox: arrowOffset, oy: 0 },
    ];

    this.sandboxJoyShaftDots = [];
    for (let i = 0; i < 3; i++) {
      const dot = this.add
        .rectangle(jx, jy, 7, 7, 0x63c74d)
        .setStrokeStyle(1.5, 0x0b0e19)
        .setVisible(false);
      this.sandboxJoyShaftDots.push(dot);
    }

    this.sandboxJoyKnob = this.add.image(jx, jy, 'joy-knob-idle').setScale(joyScale);

    const hitLeft = leftEdge + nitroW + 18;
    const hitW = leftEdge + innerW - hitLeft;
    const joyHitZone = this.add
      .rectangle(hitLeft + hitW / 2, cockpitCenterY, hitW, 184, 0x000000, 0.001)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        if (this.sandboxJoyPointerId !== null) return;
        this.sandboxJoyPointerId = pointer.id;
        this.sandboxJoyOriginX = pointer.x;
        this.sandboxJoyOriginY = pointer.y;
        this.setSandboxJoystickAnchor(
          Phaser.Math.Clamp(pointer.x, this.sandboxJoyMinX, this.sandboxJoyMaxX),
          Phaser.Math.Clamp(pointer.y, this.sandboxJoyMinY, this.sandboxJoyMaxY),
        );
        this.sandboxJoyInputX = 0;
        this.sandboxJoyInputY = 0;
        this.sandboxJoyKnob
          ?.setTexture('joy-knob-active')
          .setPosition(this.sandboxJoyCenterX, this.sandboxJoyCenterY);
      });

    const playLevel1 = this.makeButton(
      cx,
      this.modalTop + this.modalHeight - 48,
      innerW - 40,
      46,
      'НАЧАТЬ УРОВЕНЬ 1',
      true,
      () => this.startLevel(0),
      '14px',
      false,
      'none',
    );

    items.push(
      nitroOuter,
      nitroBg,
      nitroAccent,
      nitroBolt,
      nitroLabel,
      nitroSub,
      this.sandboxJoyBase,
      this.sandboxJoyTitle,
      arrowUp,
      arrowDown,
      arrowLeft,
      arrowRight,
      ...this.sandboxJoyShaftDots,
      this.sandboxJoyKnob,
      joyHitZone,
      playLevel1.bg,
      playLevel1.label,
    );

    return this.add.container(0, 0, items);
  }

  /** Общий построитель мини-трассы и машинки внутри тренажёра (и для ПК, и для портретного телефона). */
  private buildSandboxRoadAndCar(
    cx: number,
    cy: number,
    w: number,
    h: number,
  ): Phaser.GameObjects.GameObject[] {
    const texKey = this.makeSandboxRoadTexture(w);
    const roadFrame = this.add.rectangle(cx, cy, w + 4, h + 4, 0x121524).setStrokeStyle(2, 0x52638a);
    this.sandboxRoad = this.add.tileSprite(cx, cy, w, h, texKey);

    this.sandboxShadow = this.add.image(cx + 4, cy + 51, 'car-shadow').setScale(SANDBOX_CAR_SCALE);
    this.sandboxLightLeft = this.add
      .image(cx - 9, cy + 22, 'headlight-beam')
      .setOrigin(0.5, 1)
      .setScale(0.52, 0.48)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.36);
    this.sandboxLightRight = this.add
      .image(cx + 9, cy + 22, 'headlight-beam')
      .setOrigin(0.5, 1)
      .setScale(0.52, 0.48)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.36);

    this.sandboxFlame = this.add
      .image(cx, cy + 74, 'nitro-flame')
      .setOrigin(0.5, 0)
      .setScale(0.75)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setVisible(false);

    this.sandboxCar = this.add
      .image(cx, cy + 46, this.selectedCar.topKey)
      .setScale(this.selectedCar.topScale * SANDBOX_CAR_SCALE);

    this.sandboxFlareLeft = this.add
      .image(cx - 9, cy + 22, 'headlight-flare')
      .setScale(0.65)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.75);
    this.sandboxFlareRight = this.add
      .image(cx + 9, cy + 22, 'headlight-flare')
      .setScale(0.65)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.75);

    const hudLeft = cx - w / 2 + 12;
    const hudRight = cx + w / 2 - 12;
    const hudTop = cy - h / 2 + 10;

    this.sandboxSpeedText = this.add
      .text(hudLeft, hudTop, '48 км/ч', {
        ...UI_FONT,
        fontSize: '15px',
        color: '#ffffff',
        stroke: '#121524',
        strokeThickness: 4,
      })
      .setOrigin(0, 0);

    this.sandboxNitroText = this.add
      .text(hudRight, hudTop, '⚡ Нитро готово', {
        ...UI_FONT,
        fontSize: '13px',
        color: '#94e2ff',
        backgroundColor: '#0f1424cc',
        padding: { x: 8, y: 4 },
      })
      .setOrigin(1, 0)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.triggerSandboxNitro());

    return [
      roadFrame,
      this.sandboxRoad,
      this.sandboxShadow,
      this.sandboxLightLeft,
      this.sandboxLightRight,
      this.sandboxFlame,
      this.sandboxCar,
      this.sandboxFlareLeft,
      this.sandboxFlareRight,
      this.sandboxSpeedText,
      this.sandboxNitroText,
    ];
  }

  private triggerSandboxNitro(): void {
    const now = this.time.now;
    if (now < this.sandboxNitroReadyAt) return;
    this.sandboxNitroUntil = now + GAME_CONFIG.nitroDurationMs;
    this.sandboxNitroReadyAt = now + GAME_CONFIG.nitroCooldownMs;
    this.triedNitro = true;
  }

  private createSandboxPointerListeners(): void {
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (this.activeTab !== 'tutorial' || pointer.id !== this.sandboxJoyPointerId || !pointer.isDown) return;
      this.updateSandboxJoystick(pointer.x, pointer.y);
    });
    const endPointer = (pointer: Phaser.Input.Pointer) => {
      if (pointer.id === this.sandboxJoyPointerId) this.releaseSandboxJoystick();
    };
    this.input.on('pointerup', endPointer);
    this.input.on('pointerupoutside', endPointer);
  }

  private setSandboxJoystickAnchor(cx: number, cy: number): void {
    this.sandboxJoyCenterX = cx;
    this.sandboxJoyCenterY = cy;
    this.sandboxJoyBase?.setPosition(cx, cy);
    this.sandboxJoyTitle?.setPosition(cx, cy - 82);
    for (const arrow of this.sandboxJoyArrows) {
      arrow.sprite.setPosition(cx + arrow.ox, cy + arrow.oy);
    }
  }

  private releaseSandboxJoystick(): void {
    this.sandboxJoyPointerId = null;
    this.sandboxJoyInputX = 0;
    this.sandboxJoyInputY = 0;
    this.setSandboxJoystickAnchor(this.sandboxJoyRestX, this.sandboxJoyRestY);
    this.sandboxJoyKnob?.setTexture('joy-knob-idle').setPosition(this.sandboxJoyCenterX, this.sandboxJoyCenterY);
    for (const dot of this.sandboxJoyShaftDots) dot.setVisible(false);
  }

  private updateSandboxJoystick(pointerX: number, pointerY: number): void {
    let dx = pointerX - this.sandboxJoyOriginX;
    let dy = pointerY - this.sandboxJoyOriginY;
    const dist = Math.hypot(dx, dy);
    if (dist > this.sandboxJoyRadius) {
      const scale = this.sandboxJoyRadius / dist;
      dx *= scale;
      dy *= scale;
    }

    this.sandboxJoyInputX = dx / this.sandboxJoyRadius;
    this.sandboxJoyInputY = -dy / this.sandboxJoyRadius;

    if (Math.abs(this.sandboxJoyInputX) > 0.08) this.triedSteer = true;
    if (this.sandboxJoyInputY > 0.12) this.triedGas = true;

    const visX = this.sandboxJoyInputX * this.sandboxJoyVisualRadius;
    const visY = -this.sandboxJoyInputY * this.sandboxJoyVisualRadius;

    this.sandboxJoyKnob
      ?.setTexture('joy-knob-active')
      .setPosition(this.sandboxJoyCenterX + visX, this.sandboxJoyCenterY + visY);

    const shaftColor =
      this.sandboxJoyInputY < -0.08 ? 0xff4d5a : this.sandboxJoyInputY > 0.08 ? 0x63c74d : 0xfee761;
    const visible = dist > 4;
    for (let i = 0; i < this.sandboxJoyShaftDots.length; i++) {
      const dot = this.sandboxJoyShaftDots[i]!;
      dot.setVisible(visible);
      if (visible) {
        const t = (i + 1) / (this.sandboxJoyShaftDots.length + 1);
        dot.setPosition(this.sandboxJoyCenterX + visX * t, this.sandboxJoyCenterY + visY * t).setFillStyle(shaftColor);
      }
    }
  }

  private makeSandboxRoadTexture(w: number): string {
    const key = `tutorial-road-${w}`;
    if (this.textures.exists(key)) return key;
    const h = ROAD_TILE_HEIGHT;
    const p = PIXEL_SIZE;
    const curbW = p * 2;
    const g = this.make.graphics({}, false);

    g.fillStyle(0x3a4466);
    g.fillRect(0, 0, w, h);

    g.fillStyle(0x9aa6b8);
    g.fillRect(0, 0, curbW, h);
    g.fillRect(w - curbW, 0, curbW, h);

    g.fillStyle(0xffffff);
    const laneW = (w - curbW * 2) / 3;
    for (let lane = 1; lane < 3; lane++) {
      const lx = curbW + lane * laneW;
      g.fillRect(lx - 2, 0, 4, h / 2);
    }

    g.generateTexture(key, w, h);
    g.destroy();
    return key;
  }

  private updateSandbox(time: number, seconds: number): void {
    if (!this.sandboxRoad || !this.sandboxCar || !this.sandboxSpeedText || !this.sandboxNitroText) return;

    const up = this.cursors.up.isDown || this.wasd.up.isDown || this.sandboxJoyInputY > 0.08;
    const down = this.cursors.down.isDown || this.wasd.down.isDown || this.sandboxJoyInputY < -0.08;
    const left = this.cursors.left.isDown || this.wasd.left.isDown;
    const right = this.cursors.right.isDown || this.wasd.right.isDown;

    if (Phaser.Input.Keyboard.JustDown(this.spaceKey)) {
      this.triggerSandboxNitro();
    }

    const hasNitro = time < this.sandboxNitroUntil;
    const maxSpeed = hasNitro
      ? Math.min(SANDBOX_MAX_SPEED * GAME_CONFIG.nitroSpeedBonus, MAX_NITRO_SPEED_PX)
      : Math.min(SANDBOX_MAX_SPEED, MAX_PLAYER_SPEED_PX);

    if (hasNitro) {
      this.sandboxSpeed += GAME_CONFIG.nitroAcceleration * seconds;
    } else if (down) {
      this.sandboxSpeed -= GAME_CONFIG.brake * seconds;
    } else if (up) {
      this.sandboxSpeed += GAME_CONFIG.acceleration * seconds;
      this.triedGas = true;
    } else {
      this.sandboxSpeed -= GAME_CONFIG.coastSlowdown * seconds;
    }

    if (this.sandboxSpeed > maxSpeed) {
      this.sandboxSpeed = Math.max(maxSpeed, this.sandboxSpeed - GAME_CONFIG.brake * seconds);
    }
    this.sandboxSpeed = Phaser.Math.Clamp(this.sandboxSpeed, 0, MAX_NITRO_SPEED_PX);
    this.sandboxRoad.tilePositionY -= this.sandboxSpeed * seconds;

    let dx = 0;
    if (left) dx -= 1;
    if (right) dx += 1;
    if (dx !== 0) this.triedSteer = true;

    const halfCar = this.sandboxCar.displayWidth / 2 + 12;
    const minX = this.sandboxCenterX - this.sandboxWidth / 2 + halfCar;
    const maxX = this.sandboxCenterX + this.sandboxWidth / 2 - halfCar;
    if (dx !== 0) {
      this.sandboxCar.x = Phaser.Math.Clamp(this.sandboxCar.x + dx * SANDBOX_STEER_SPEED * seconds, minX, maxX);
      this.sandboxCar.angle = dx * 10;
    } else if (Math.abs(this.sandboxJoyInputX) > 0.03) {
      const normalized = (Math.abs(this.sandboxJoyInputX) - 0.03) / (1 - 0.03);
      const steerAxis = Math.sign(this.sandboxJoyInputX) * Math.pow(normalized, 0.72);
      this.sandboxCar.x = Phaser.Math.Clamp(
        this.sandboxCar.x + steerAxis * SANDBOX_STEER_SPEED * 1.55 * seconds,
        minX,
        maxX,
      );
      this.sandboxCar.angle = Phaser.Math.Linear(this.sandboxCar.angle, steerAxis * 10, Math.min(1, seconds * 24));
    } else {
      this.sandboxCar.angle = Phaser.Math.Linear(this.sandboxCar.angle, 0, Math.min(1, seconds * 16));
    }
    this.sandboxShadow?.setPosition(this.sandboxCar.x + 4, this.sandboxCar.y + 5).setAngle(this.sandboxCar.angle);

    const rad = Phaser.Math.DegToRad(this.sandboxCar.angle);
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const nose = this.sandboxCar.displayHeight * 0.43;
    const spread = this.sandboxCar.displayWidth * 0.29;
    const lx = this.sandboxCar.x + sin * nose - cos * spread;
    const ly = this.sandboxCar.y - cos * nose - sin * spread;
    const rx = this.sandboxCar.x + sin * nose + cos * spread;
    const ry = this.sandboxCar.y - cos * nose + sin * spread;
    this.sandboxLightLeft?.setPosition(lx, ly).setAngle(this.sandboxCar.angle - 2.5);
    this.sandboxLightRight?.setPosition(rx, ry).setAngle(this.sandboxCar.angle + 2.5);
    this.sandboxFlareLeft?.setPosition(lx, ly).setAngle(this.sandboxCar.angle);
    this.sandboxFlareRight?.setPosition(rx, ry).setAngle(this.sandboxCar.angle);

    if (this.sandboxFlame) {
      this.sandboxFlame
        .setVisible(hasNitro)
        .setPosition(this.sandboxCar.x, this.sandboxCar.y + 28)
        .setAngle(this.sandboxCar.angle)
        .setScale(0.75, 0.7 + Math.sin(time * 0.05) * 0.2);
    }

    const speedKmh = Math.min(GAME_CONFIG.nitroMaxSpeedKmh, Math.round(this.sandboxSpeed * GAME_CONFIG.speedToKmh));
    this.sandboxSpeedText.setText(`${speedKmh} км/ч`);

    const cooldownLeft = Math.max(0, this.sandboxNitroReadyAt - time);
    if (hasNitro) {
      this.sandboxNitroText.setText('⚡ НИТРО!').setColor('#fee761');
    } else if (cooldownLeft > 0) {
      this.sandboxNitroText.setText(`Нитро ${(cooldownLeft / 1000).toFixed(1)}с`).setColor('#8b9bb4');
    } else {
      this.sandboxNitroText.setText('⚡ Нитро готово').setColor('#94e2ff');
    }

    this.refreshSandboxChecklist();
  }

  private refreshSandboxChecklist(): void {
    const steerLabel = this.isPortrait ? '✓ Руль' : '✓ Руль (← →)';
    const gasLabel = this.isPortrait ? '✓ Газ' : '✓ Газ (↑)';
    const nitroLabel = this.isPortrait ? '✓ Нитро' : '✓ Нитро (Space)';
    if (this.triedSteer && this.checkSteerText) {
      this.checkSteerText.setText(steerLabel).setColor('#63c74d');
    }
    if (this.triedGas && this.checkGasText) {
      this.checkGasText.setText(gasLabel).setColor('#63c74d');
    }
    if (this.triedNitro && this.checkNitroText) {
      this.checkNitroText.setText(nitroLabel).setColor('#63c74d');
    }
  }

  private openOverlay(tab: OverlayTab): void {
    if (this.isMenuInputBlocked()) return;
    this.activeTab = tab;
    this.overlay?.setVisible(true);
    this.leaderboardGroup?.setVisible(tab === 'leaderboard');
    this.rulesGroup?.setVisible(tab === 'rules');
    this.tutorialGroup?.setVisible(tab === 'tutorial');
    this.updateTabStyles(tab);
    Phaser.Input.Keyboard.JustDown(this.spaceKey);
  }

  private closeOverlay(): void {
    raceSfx.playUiBack();
    this.activeTab = null;
    this.releaseSandboxJoystick();
    this.overlay?.setVisible(false);
  }

  private updateTabStyles(tab: OverlayTab): void {
    const apply = (btn: InteractiveButton | undefined, active: boolean) => {
      if (!btn) return;
      btn.bg.setFillStyle(active ? COLOR_ACCENT : COLOR_BTN_DARK);
      btn.bg.setStrokeStyle(1, active ? COLOR_ACCENT : COLOR_BORDER);
      btn.label.setColor(active ? '#121524' : '#ffffff');
    };
    apply(this.leaderboardTabBtn, tab === 'leaderboard');
    apply(this.rulesTabBtn, tab === 'rules');
    apply(this.tutorialTabBtn, tab === 'tutorial');
  }

  // --- Кнопки и переходы ---

  private makeButton(
    x: number,
    y: number,
    width: number,
    height: number,
    text: string,
    primary: boolean,
    onClick: () => void,
    fontSize = '13px',
    useUiFont = false,
    clickSound: 'click' | 'none' = 'click',
    triggerEvent: 'pointerdown' | 'pointerup' = 'pointerdown',
  ): InteractiveButton {
    const fill = primary ? COLOR_ACCENT : COLOR_BTN_DARK;
    const hoverFill = primary ? COLOR_ACCENT_HOVER : COLOR_BTN_DARK_HOVER;
    const border = primary ? COLOR_ACCENT : COLOR_BORDER;

    const bg = this.add
      .rectangle(x, y, width, height, fill)
      .setStrokeStyle(1, border)
      .setInteractive({ useHandCursor: true });

    const label = this.add
      .text(x, y, text, {
        ...(useUiFont ? UI_FONT : DISPLAY_FONT),
        fontSize,
        color: primary ? '#121524' : '#ffffff',
      })
      .setOrigin(0.5);

    bg.on('pointerover', () => {
      if (this.isActiveTabButton(bg)) return;
      bg.setFillStyle(hoverFill);
      raceSfx.playUiHover();
    });
    bg.on('pointerout', () => {
      if (this.isActiveTabButton(bg)) return;
      bg.setFillStyle(fill);
    });
    bg.on(triggerEvent, () => {
      if (clickSound === 'click') raceSfx.playUiClick();
      onClick();
    });

    return { bg, label };
  }

  private isActiveTabButton(bg: Phaser.GameObjects.Rectangle): boolean {
    return (
      (this.activeTab === 'leaderboard' && bg === this.leaderboardTabBtn?.bg) ||
      (this.activeTab === 'rules' && bg === this.rulesTabBtn?.bg) ||
      (this.activeTab === 'tutorial' && bg === this.tutorialTabBtn?.bg)
    );
  }

  private createKeyboard(): void {
    const keyboard = this.input.keyboard;
    if (!keyboard) throw new Error('Keyboard input is unavailable.');

    this.cursors = keyboard.createCursorKeys();
    this.wasd = keyboard.addKeys({
      up: Phaser.Input.Keyboard.KeyCodes.W,
      down: Phaser.Input.Keyboard.KeyCodes.S,
      left: Phaser.Input.Keyboard.KeyCodes.A,
      right: Phaser.Input.Keyboard.KeyCodes.D,
    }) as Record<'up' | 'down' | 'left' | 'right', Phaser.Input.Keyboard.Key>;
    this.spaceKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);

    keyboard.on('keydown-ONE', () => {
      if (!this.activeTab && !this.isNicknameOpen) this.startLevel(0);
    });
    keyboard.on('keydown-TWO', () => {
      if (!this.activeTab && !this.isNicknameOpen) this.startLevel(1);
    });
    keyboard.on('keydown-THREE', () => {
      if (!this.activeTab && !this.isNicknameOpen) this.startLevel(2);
    });
    keyboard.on('keydown-FOUR', () => {
      if (!this.activeTab && !this.isNicknameOpen) this.startLevel(3);
    });
    keyboard.on('keydown-FIVE', () => {
      if (!this.activeTab && !this.isNicknameOpen) this.startLevel(4);
    });
    keyboard.on('keydown-G', () => {
      if (!this.activeTab && !this.isNicknameOpen) this.openGarage();
    });
    keyboard.on('keydown-L', () => {
      if (!this.isNicknameOpen) {
        raceSfx.playUiClick();
        this.openOverlay('leaderboard');
      }
    });
    keyboard.on('keydown-P', () => {
      if (!this.isNicknameOpen) {
        raceSfx.playUiClick();
        this.openOverlay('rules');
      }
    });
    keyboard.on('keydown-H', () => {
      if (!this.isNicknameOpen) {
        raceSfx.playUiClick();
        this.openOverlay('tutorial');
      }
    });
    keyboard.on('keydown-ESC', () => {
      if (this.activeTab && !this.isNicknameOpen) this.closeOverlay();
    });
  }

  private startLevel(levelIndex: number): void {
    if (this.isMenuInputBlocked()) return;
    raceSfx.playUiConfirm();
    this.registry.set('carId', this.selectedCar.id);
    this.registry.set('nickname', this.playerNickname);
    this.scene.start('GameScene', { levelIndex, totalTime: 0 });
  }

  private openGarage(): void {
    if (this.isMenuInputBlocked()) return;
    raceSfx.playUiClick();
    this.scene.start('ShopScene');
  }
}
