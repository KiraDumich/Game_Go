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
import { showNicknameModal } from './nicknameModal';
import { makeRoadTexture, makeSpriteTextures, PIXEL_SIZE, ROAD_TILE_HEIGHT } from './pixelArt';
import { loadRoadworksAssets } from './roadworks';

// --- Параметры главного экрана ---
const BG_ROAD_WIDTH = 480;
const BG_LANE_COUNT = 4;
const BG_SCROLL_SPEED = 110; // px/с, спокойное фоновое движение дороги
const WIDE_CONTENT_WIDTH = 864;

const MARGIN_X = 48;
const LEVEL_CARD_GAP = 18;
const LEVEL_CARD_WIDTH = 276;
const LEVEL_CARD_HEIGHT = 232;
const LEVEL_CARDS_Y = 276;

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
    summary: '• Конусы и попутный трафик\n• Деревенские домики у дороги\n• Без встречной полосы',
  },
  {
    difficulty: 'СРЕДНИЙ',
    accent: 0xe4a672,
    accentHex: '#e4a672',
    shortTitle: 'Пустынная трасса',
    summary: '• Встречка в 2 левых полосах\n• Фаза 2 (вечер) с середины пути\n• Выше скорость, плавный разгон',
  },
  {
    difficulty: 'СЛОЖНЫЙ',
    accent: 0xfeae34,
    accentHex: '#feae34',
    shortTitle: 'Ремонт трассы',
    summary: '• 3 участка дорожных работ\n• Знаки и стрелки для объезда\n• Встречка и тяжёлая техника',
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

  // Мобильные элементы управления в мини-тренажёре (газ/тормоз слева + джойстик справа)
  private sandboxGasPointerId: number | null = null;
  private sandboxBrakePointerId: number | null = null;
  private sandboxJoyPointerId: number | null = null;
  private sandboxJoyCenterX = 0;
  private sandboxJoyCenterY = 0;
  private sandboxJoyRadius = 42;
  private sandboxJoyLastX = 0;
  private sandboxJoyPendingDeltaX = 0;
  private sandboxGasBg?: Phaser.GameObjects.Rectangle;
  private sandboxBrakeBg?: Phaser.GameObjects.Rectangle;
  private sandboxJoyKnob?: Phaser.GameObjects.Arc;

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
    this.sandboxGasPointerId = null;
    this.sandboxBrakePointerId = null;
    this.sandboxJoyPointerId = null;
    this.sandboxJoyLastX = 0;
    this.sandboxJoyPendingDeltaX = 0;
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
      onCancel: () => this.finishNicknamePrompt(),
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
    authBg.on('pointerdown', () => void this.handleAuthToggle());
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

    // 3. Три полноширинные карточки уровней вертикально
    const bottomNavH = 54;
    const bottomNavY = height - 20 - bottomNavH / 2;
    const garageH = 108;
    const garageY = bottomNavY - bottomNavH / 2 - 14 - garageH / 2;

    const levelsTop = 166;
    const levelsBottom = garageY - garageH / 2 - 14;
    const availH = Math.max(360, levelsBottom - levelsTop);
    const cardGap = 12;
    const cardH = Math.min(136, Math.floor((availH - cardGap * 2) / 3));
    const totalLevelsH = cardH * 3 + cardGap * 2;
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

    const frame = this.add
      .rectangle(0, 0, w, h, COLOR_PANEL)
      .setStrokeStyle(2, COLOR_BORDER)
      .setInteractive({ useHandCursor: true });
    const leftAccent = this.add.rectangle(-halfW + 3, 0, 6, h - 4, meta.accent);

    const textLeft = -halfW + 18;
    const kicker = this.add
      .text(textLeft, -halfH + 12, `УРОВЕНЬ ${levelIndex + 1} · ${meta.difficulty}`, {
        ...UI_FONT,
        fontSize: '12px',
        color: meta.accentHex,
      })
      .setOrigin(0, 0);

    const title = this.add
      .text(textLeft, -halfH + 32, meta.shortTitle, {
        ...DISPLAY_FONT,
        fontSize: '16px',
        color: '#ffffff',
      })
      .setOrigin(0, 0);

    const shortDesc = meta.summary.split('\n').slice(0, 2).join('  ');
    const summary = this.add
      .text(textLeft, -halfH + 58, shortDesc, {
        ...UI_FONT_REGULAR,
        fontSize: '12px',
        color: '#c0cbdc',
        wordWrap: { width: w - 166 },
      })
      .setOrigin(0, 0);

    const recordLine = this.add
      .text(
        textLeft,
        halfH - 24,
        leader ? `1 место: ${leader.nickname} · ${formatTime(leader.timeMs)}` : 'Топ-3: рекордов пока нет',
        {
          ...UI_FONT,
          fontSize: '12px',
          color: leader ? '#fee761' : '#8b9bb4',
        },
      )
      .setOrigin(0, 0.5);
    this.levelRecordTexts[levelIndex] = recordLine;

    const playW = 122;
    const playX = halfW - 14 - playW / 2;
    const btnBg = this.add.rectangle(playX, 0, playW, 48, COLOR_ACCENT).setStrokeStyle(1, COLOR_ACCENT);
    const btnLabel = this.add
      .text(playX, 0, 'ИГРАТЬ ▶', {
        ...DISPLAY_FONT,
        fontSize: '12px',
        color: '#121524',
      })
      .setOrigin(0.5);

    frame.on('pointerdown', () => this.startLevel(levelIndex));

    this.add.container(x, y, [frame, leftAccent, kicker, title, summary, recordLine, btnBg, btnLabel]);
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

    const btn = this.makeButton(halfW - 72, 0, 118, 46, 'ГАРАЖ', true, () => this.openGarage(), '13px');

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
    });
    authBg.on('pointerout', () => {
      authBg.setFillStyle(isVerifiedSignedIn() ? COLOR_BTN_DARK : COLOR_ACCENT);
    });
    authBg.on('pointerdown', () => void this.handleAuthToggle());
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

  private async handleAuthToggle(): Promise<void> {
    if (isVerifiedSignedIn()) {
      await signOutGoogle();
    } else {
      await signInWithGoogle();
    }
    this.refreshAuthUI();
    this.refreshLeaderboardUI();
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

  // --- Карточки уровней 1, 2, 3 ---

  private createLevelCards(): void {
    const firstCenterX = this.wideLeft + LEVEL_CARD_WIDTH / 2;

    LEVELS.forEach((_, index) => {
      const meta = LEVEL_MENU_META[index] ?? LEVEL_MENU_META[0]!;
      const cardX = firstCenterX + index * (LEVEL_CARD_WIDTH + LEVEL_CARD_GAP);
      this.createLevelCard(cardX, LEVEL_CARDS_Y, index, meta);
    });
  }

  private createLevelCard(x: number, y: number, levelIndex: number, meta: LevelMenuMeta): void {
    const halfW = LEVEL_CARD_WIDTH / 2;
    const halfH = LEVEL_CARD_HEIGHT / 2;
    const leader = getLevelLeaderboard(levelIndex)[0];

    const frame = this.add
      .rectangle(0, 0, LEVEL_CARD_WIDTH, LEVEL_CARD_HEIGHT, COLOR_PANEL)
      .setStrokeStyle(2, COLOR_BORDER)
      .setInteractive({ useHandCursor: true });

    const topAccent = this.add.rectangle(0, -halfH + 4, LEVEL_CARD_WIDTH - 4, 6, meta.accent);

    const kicker = this.add
      .text(-halfW + 18, -halfH + 18, `УРОВЕНЬ ${levelIndex + 1} · ${meta.difficulty}`, {
        ...UI_FONT,
        fontSize: '12px',
        color: meta.accentHex,
      })
      .setOrigin(0, 0);

    const title = this.add
      .text(-halfW + 18, -halfH + 40, meta.shortTitle, {
        ...DISPLAY_FONT,
        fontSize: '15px',
        color: '#ffffff',
        wordWrap: { width: LEVEL_CARD_WIDTH - 36 },
        lineSpacing: 3,
      })
      .setOrigin(0, 0);

    const summary = this.add
      .text(-halfW + 18, -halfH + 86, meta.summary, {
        ...UI_FONT_REGULAR,
        fontSize: '13px',
        color: '#c0cbdc',
        lineSpacing: 5,
        wordWrap: { width: LEVEL_CARD_WIDTH - 36 },
      })
      .setOrigin(0, 0);

    const recordLine = this.add
      .text(
        -halfW + 18,
        halfH - 68,
        leader ? `1 место: ${leader.nickname} · ${formatTime(leader.timeMs)}` : 'Топ-3: рекордов пока нет',
        {
          ...UI_FONT,
          fontSize: '12px',
          color: leader ? '#fee761' : '#8b9bb4',
        },
      )
      .setOrigin(0, 0);
    this.levelRecordTexts[levelIndex] = recordLine;

    const btnBg = this.add
      .rectangle(0, halfH - 30, LEVEL_CARD_WIDTH - 36, 36, COLOR_BTN_DARK)
      .setStrokeStyle(1, COLOR_BORDER);
    const btnLabel = this.add
      .text(0, halfH - 30, `СТАРТ  [${levelIndex + 1}]`, {
        ...DISPLAY_FONT,
        fontSize: '13px',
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

    frame.on('pointerover', () => setHovered(true));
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

    const btn = this.makeButton(textX + 122, 44, 244, 38, 'ГАРАЖ  [G]', true, () => this.openGarage());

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
      ? 'Нажми на уровень для старта · В гонке: слева ГАЗ/ТОРМОЗ/НИТРО, справа джойстик РУЛЬ'
      : '1 / 2 / 3 — старт   ·   G — гараж   ·   L — рекорды   ·   P — правила   ·   H — Help';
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
      );
    } else {
      leaderboardTab = this.makeButton(modalLeft + 112, topY, 176, 38, 'РЕКОРДЫ', false, () =>
        this.openOverlay('leaderboard'),
      );
      rulesTab = this.makeButton(modalLeft + 308, topY, 196, 38, 'ПРАВИЛА ИГРЫ', false, () => this.openOverlay('rules'));
      tutorialTab = this.makeButton(modalLeft + 508, topY, 184, 38, 'HELP · ОБУЧЕНИЕ', false, () =>
        this.openOverlay('tutorial'),
      );
      closeBtn = this.makeButton(modalLeft + 760, topY, 160, 38, 'ЗАКРЫТЬ [Esc]', false, () => this.closeOverlay());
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
    const colW = 262;
    const colGap = 15;
    const startX = baseLeft + colW / 2;

    items.push(
      this.add.text(baseLeft, this.modalTop + 84, 'ОБЩАЯ ОНЛАЙН-ТАБЛИЦА · ТОП-3 ПО КАЖДОМУ УРОВНЮ', {
        ...DISPLAY_FONT,
        fontSize: '14px',
        color: '#fee761',
      }),
    );

    LEVELS.forEach((_, levelIndex) => {
      const meta = LEVEL_MENU_META[levelIndex] ?? LEVEL_MENU_META[0]!;
      const colX = startX + levelIndex * (colW + colGap);
      const colTop = this.modalTop + 122;
      const colH = 326;
      const entries = getLevelLeaderboard(levelIndex);

      const colBg = this.add
        .rectangle(colX, colTop + colH / 2, colW, colH, 0x151a2b)
        .setStrokeStyle(1, 0x333f5e);
      const colAccent = this.add.rectangle(colX, colTop + 3, colW - 2, 5, meta.accent);
      const levelKicker = this.add
        .text(colX - colW / 2 + 14, colTop + 16, `УРОВЕНЬ ${levelIndex + 1}`, {
          ...UI_FONT,
          fontSize: '12px',
          color: meta.accentHex,
        })
        .setOrigin(0, 0);
      const levelTitle = this.add
        .text(colX - colW / 2 + 14, colTop + 34, meta.shortTitle, {
          ...DISPLAY_FONT,
          fontSize: '13px',
          color: '#ffffff',
          wordWrap: { width: colW - 28 },
        })
        .setOrigin(0, 0);

      items.push(colBg, colAccent, levelKicker, levelTitle);

      // Строго 3 места на каждый уровень
      for (let place = 0; place < TOP_RECORDS_LIMIT; place++) {
        const entry = entries[place];
        const rowY = colTop + 92 + place * 76;
        const medalColor = MEDAL_COLORS[place] ?? '#c0cbdc';

        if (place > 0) {
          items.push(this.add.rectangle(colX, rowY - 12, colW - 28, 1, 0x26304b));
        }

        const placeLabel = this.add
          .text(colX - colW / 2 + 14, rowY, `${place + 1} место`, {
            ...UI_FONT,
            fontSize: '12px',
            color: medalColor,
          })
          .setOrigin(0, 0);

        if (entry) {
          const nick = this.add
            .text(colX - colW / 2 + 14, rowY + 20, entry.nickname, {
              ...DISPLAY_FONT,
              fontSize: '14px',
              color: '#ffffff',
            })
            .setOrigin(0, 0);

          const time = this.add
            .text(colX + colW / 2 - 14, rowY + 20, formatTime(entry.timeMs), {
              ...UI_FONT,
              fontSize: '16px',
              color: medalColor,
            })
            .setOrigin(1, 0);

          const car = this.add
            .text(colX - colW / 2 + 14, rowY + 42, entry.carName || 'Машина', {
              ...UI_FONT_REGULAR,
              fontSize: '12px',
              color: '#8b9bb4',
            })
            .setOrigin(0, 0);

          items.push(placeLabel, nick, time, car);
        } else {
          const empty = this.add
            .text(colX - colW / 2 + 14, rowY + 22, '— свободно —', {
              ...UI_FONT_REGULAR,
              fontSize: '14px',
              color: '#5a6988',
            })
            .setOrigin(0, 0);
          items.push(placeLabel, empty);
        }
      }
    });

    const footerY = this.modalTop + this.modalHeight - 50;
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
        () => void signInWithGoogle(),
        '12px',
        true,
      );
      items.push(loginBtn.bg, loginBtn.label);
    }

    return this.add.container(0, 0, items);
  }

  /** Портретная версия таблицы рекордов: 3 уровня один под другим на всю ширину экрана. */
  private createPortraitLeaderboardContent(): Phaser.GameObjects.Container {
    const items: Phaser.GameObjects.GameObject[] = [];
    const cx = this.scale.width / 2;
    const cardW = this.modalWidth - 32;
    const cardLeft = cx - cardW / 2;
    const cardRight = cx + cardW / 2;

    items.push(
      this.add
        .text(cx, this.modalTop + 82, 'ОНЛАЙН ТОП-3 ПО УРОВНЯМ', {
          ...DISPLAY_FONT,
          fontSize: '14px',
          color: '#fee761',
        })
        .setOrigin(0.5, 0),
    );

    const cardH = 172;
    const cardGap = 12;
    const startY = this.modalTop + 110;

    LEVELS.forEach((_, levelIndex) => {
      const meta = LEVEL_MENU_META[levelIndex] ?? LEVEL_MENU_META[0]!;
      const top = startY + levelIndex * (cardH + cardGap);
      const entries = getLevelLeaderboard(levelIndex);

      items.push(
        this.add.rectangle(cx, top + cardH / 2, cardW, cardH, 0x151a2b).setStrokeStyle(1, 0x333f5e),
        this.add.rectangle(cx, top + 2, cardW - 2, 4, meta.accent),
        this.add
          .text(cardLeft + 14, top + 12, `УРОВЕНЬ ${levelIndex + 1} · ${meta.shortTitle}`, {
            ...DISPLAY_FONT,
            fontSize: '12px',
            color: meta.accentHex,
          })
          .setOrigin(0, 0),
      );

      for (let place = 0; place < TOP_RECORDS_LIMIT; place++) {
        const entry = entries[place];
        const rowY = top + 48 + place * 40;
        const medalColor = MEDAL_COLORS[place] ?? '#c0cbdc';

        if (place > 0) {
          items.push(this.add.rectangle(cx, rowY - 12, cardW - 28, 1, 0x26304b));
        }

        items.push(
          this.add
            .text(cardLeft + 14, rowY, `${place + 1}.`, {
              ...DISPLAY_FONT,
              fontSize: '13px',
              color: medalColor,
            })
            .setOrigin(0, 0),
        );

        if (entry) {
          items.push(
            this.add
              .text(cardLeft + 44, rowY, entry.nickname, {
                ...DISPLAY_FONT,
                fontSize: '13px',
                color: '#ffffff',
              })
              .setOrigin(0, 0),
            this.add
              .text(cardLeft + 186, rowY + 2, entry.carName || 'Машина', {
                ...UI_FONT_REGULAR,
                fontSize: '12px',
                color: '#8b9bb4',
              })
              .setOrigin(0, 0),
            this.add
              .text(cardRight - 14, rowY, formatTime(entry.timeMs), {
                ...UI_FONT,
                fontSize: '15px',
                color: medalColor,
              })
              .setOrigin(1, 0),
          );
        } else {
          items.push(
            this.add
              .text(cardLeft + 44, rowY, '— свободно —', {
                ...UI_FONT_REGULAR,
                fontSize: '14px',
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
        () => void signInWithGoogle(),
        '11px',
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
          `Телефон: левая рука — педали ГАЗ / ТОРМОЗ и ⚡ НИТРО; правая рука — джойстик ◄ РУЛЬ ►. ` +
          `ПК: стрелки/WASD, Space — нитро до ${GAME_CONFIG.nitroMaxSpeedKmh} км/ч, Esc — пауза.`,
      },
      {
        title: '04. Три трассы',
        accent: '#feae34',
        body:
          'Уровень 1 — попутный трафик и конусы.\n' +
          'Уровень 2 — встречка слева и Фаза 2 (вечер: выше скорость, +40% препятствий).\n' +
          'Уровень 3 — 3 участка ремонта: тяжёлая техника не отлетает от удара.',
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
      ['Левая рука', 'Телефон: педали ГАЗ / ТОРМОЗ / ⚡ НИТРО'],
      ['Правая рука', 'Телефон: джойстик ◄ РУЛЬ ►'],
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

    const playLevel1 = this.makeButton(this.sandboxCenterX, this.modalTop + 464, 290, 44, 'НАЧАТЬ УРОВЕНЬ 1', true, () =>
      this.startLevel(0),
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
      ['ЛЕВАЯ РУКА', 'Сверху ⚡ НИТРО, под ним ГАЗ и ТОРМОЗ'],
      ['ПРАВАЯ РУКА', 'Приподнятый джойстик ◄ РУЛЬ ►'],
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

    // 4. Интерактивный двуручный мини-кокпит: слева вертикальная колонка (НИТРО / ГАЗ / ТОРМОЗ), справа джойстик на уровне ГАЗ
    const cockpitTop = checkY + 22;
    const colW = 148;
    const colCx = leftEdge + colW / 2;
    const nitroY = cockpitTop + 22;
    const gasY = cockpitTop + 88;
    const brakeY = cockpitTop + 162;

    const nitroBg = this.add
      .rectangle(colCx, nitroY, colW, 40, 0x102840, 0.95)
      .setStrokeStyle(2, 0x38bdf8)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.triggerSandboxNitro());
    const nitroLabel = this.add
      .text(colCx, nitroY, '⚡ НИТРО', {
        ...DISPLAY_FONT,
        fontSize: '11px',
        color: '#7dd3fc',
      })
      .setOrigin(0.5);

    this.sandboxGasBg = this.add
      .rectangle(colCx, gasY, colW, 76, 0x112b22, 0.92)
      .setStrokeStyle(2, 0x4ade80)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        this.sandboxGasPointerId = pointer.id;
        this.triedGas = true;
        this.sandboxGasBg?.setFillStyle(0x15803d, 0.98);
      });
    const gasLabel = this.add
      .text(colCx, gasY, '▲\nГАЗ', {
        ...DISPLAY_FONT,
        fontSize: '13px',
        color: '#dcfce7',
        align: 'center',
        lineSpacing: 4,
      })
      .setOrigin(0.5);

    this.sandboxBrakeBg = this.add
      .rectangle(colCx, brakeY, colW, 56, 0x2b141c, 0.92)
      .setStrokeStyle(2, 0xf87171)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        this.sandboxBrakePointerId = pointer.id;
        this.sandboxBrakeBg?.setFillStyle(0x991b1b, 0.98);
      });
    const brakeLabel = this.add
      .text(colCx, brakeY, '▼ ТОРМОЗ', {
        ...DISPLAY_FONT,
        fontSize: '10px',
        color: '#fecaca',
      })
      .setOrigin(0.5);

    // Приподнятый мини-джойстик справа (на уровне ГАЗ, большой свободный зазор между пальцами)
    const joyW = 200;
    const joyH = 128;
    this.sandboxJoyCenterX = leftEdge + innerW - joyW / 2;
    this.sandboxJoyCenterY = gasY;
    this.sandboxJoyRadius = 44;
    const jx = this.sandboxJoyCenterX;
    const jy = this.sandboxJoyCenterY;

    const joyFrame = this.add
      .rectangle(jx, jy, joyW, joyH, 0x0f1424, 0.92)
      .setStrokeStyle(2, 0x3b4a6e)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        this.sandboxJoyPointerId = pointer.id;
        this.sandboxJoyLastX = pointer.x;
        this.sandboxJoyPendingDeltaX = 0;
        const knobOffset = Phaser.Math.Clamp(pointer.x - this.sandboxJoyCenterX, -this.sandboxJoyRadius, this.sandboxJoyRadius);
        this.sandboxJoyKnob?.setPosition(this.sandboxJoyCenterX + knobOffset, this.sandboxJoyCenterY + 8).setFillStyle(0xfee761, 0.95);
      });
    const joyTitle = this.add
      .text(jx, jy - 44, '◄ РУЛЬ (ДЖОЙСТИК) ►', {
        ...DISPLAY_FONT,
        fontSize: '9px',
        color: '#94a3b8',
      })
      .setOrigin(0.5);
    const joyTrack = this.add
      .rectangle(jx, jy + 8, this.sandboxJoyRadius * 2 + 24, 14, 0x172036)
      .setStrokeStyle(1, 0x33415f);
    this.sandboxJoyKnob = this.add.circle(jx, jy + 8, 22, 0x38bdf8, 0.95).setStrokeStyle(2, 0xe0f2fe);

    const playLevel1 = this.makeButton(
      cx,
      this.modalTop + this.modalHeight - 48,
      innerW - 40,
      46,
      'НАЧАТЬ УРОВЕНЬ 1',
      true,
      () => this.startLevel(0),
      '14px',
    );

    items.push(
      nitroBg,
      nitroLabel,
      this.sandboxBrakeBg,
      brakeLabel,
      this.sandboxGasBg,
      gasLabel,
      joyFrame,
      joyTitle,
      joyTrack,
      this.sandboxJoyKnob,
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
      this.updateSandboxJoystick(pointer.x);
    });
    const endPointer = (pointer: Phaser.Input.Pointer) => {
      if (pointer.id === this.sandboxGasPointerId) this.releaseSandboxGas();
      if (pointer.id === this.sandboxBrakePointerId) this.releaseSandboxBrake();
      if (pointer.id === this.sandboxJoyPointerId) this.releaseSandboxJoystick();
    };
    this.input.on('pointerup', endPointer);
    this.input.on('pointerupoutside', endPointer);
  }

  private releaseSandboxGas(): void {
    this.sandboxGasPointerId = null;
    this.sandboxGasBg?.setFillStyle(0x112b22, 0.92);
  }

  private releaseSandboxBrake(): void {
    this.sandboxBrakePointerId = null;
    this.sandboxBrakeBg?.setFillStyle(0x2b141c, 0.92);
  }

  private releaseSandboxJoystick(): void {
    this.sandboxJoyPointerId = null;
    this.sandboxJoyPendingDeltaX = 0;
    this.sandboxJoyKnob?.setPosition(this.sandboxJoyCenterX, this.sandboxJoyCenterY + 8).setFillStyle(0x38bdf8, 0.95);
  }

  private updateSandboxJoystick(pointerX: number): void {
    const dx = pointerX - this.sandboxJoyLastX;
    this.sandboxJoyLastX = pointerX;
    this.sandboxJoyPendingDeltaX += dx;
    if (Math.abs(dx) > 1.5) this.triedSteer = true;
    const knobOffset = Phaser.Math.Clamp(pointerX - this.sandboxJoyCenterX, -this.sandboxJoyRadius, this.sandboxJoyRadius);
    this.sandboxJoyKnob
      ?.setPosition(this.sandboxJoyCenterX + knobOffset, this.sandboxJoyCenterY + 8)
      .setFillStyle(0xfee761, 0.95);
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

    const up = this.cursors.up.isDown || this.wasd.up.isDown || this.sandboxGasPointerId !== null;
    const down = this.cursors.down.isDown || this.wasd.down.isDown || this.sandboxBrakePointerId !== null;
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
    } else if (this.sandboxJoyPendingDeltaX !== 0) {
      const moveX = this.sandboxJoyPendingDeltaX * 2.0;
      this.sandboxJoyPendingDeltaX = 0;
      const prevX = this.sandboxCar.x;
      this.sandboxCar.x = Phaser.Math.Clamp(prevX + moveX, minX, maxX);
      const velocity = (this.sandboxCar.x - prevX) / Math.max(0.008, seconds);
      const targetAngle = Phaser.Math.Clamp(velocity / 360, -1, 1) * 10;
      this.sandboxCar.angle = Phaser.Math.Linear(this.sandboxCar.angle, targetAngle, Math.min(1, seconds * 18));
    } else {
      this.sandboxCar.angle = Phaser.Math.Linear(this.sandboxCar.angle, 0, Math.min(1, seconds * 12));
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
    this.activeTab = null;
    this.releaseSandboxGas();
    this.releaseSandboxBrake();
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
    });
    bg.on('pointerout', () => {
      if (this.isActiveTabButton(bg)) return;
      bg.setFillStyle(fill);
    });
    bg.on('pointerdown', onClick);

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
    keyboard.on('keydown-G', () => {
      if (!this.activeTab && !this.isNicknameOpen) this.openGarage();
    });
    keyboard.on('keydown-L', () => {
      if (!this.isNicknameOpen) this.openOverlay('leaderboard');
    });
    keyboard.on('keydown-P', () => {
      if (!this.isNicknameOpen) this.openOverlay('rules');
    });
    keyboard.on('keydown-H', () => {
      if (!this.isNicknameOpen) this.openOverlay('tutorial');
    });
    keyboard.on('keydown-ESC', () => {
      if (this.activeTab && !this.isNicknameOpen) this.closeOverlay();
    });
  }

  private startLevel(levelIndex: number): void {
    if (this.isMenuInputBlocked()) return;
    this.registry.set('carId', this.selectedCar.id);
    this.registry.set('nickname', this.playerNickname);
    this.scene.start('GameScene', { levelIndex, totalTime: 0 });
  }

  private openGarage(): void {
    if (this.isMenuInputBlocked()) return;
    this.scene.start('ShopScene');
  }
}
