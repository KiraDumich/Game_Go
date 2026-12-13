import Phaser from 'phaser';
import { getDeviceType, track } from '../analytics';
import { CARS, findCar, loadCarAssets, loadSelectedCarId, saveSelectedCarId, type CarInfo } from './cars';
import { DISPLAY_FONT, UI_FONT, UI_FONT_REGULAR } from './fonts';
import { NEW_RUN } from './GameScene';
import { LEVELS } from './levels';
import { isMobileScene, isPortraitScene } from './mobileControls';
import { makeRoadTexture, makeSpriteTextures } from './pixelArt';
import { raceSfx } from './soundEffects';

// --- Раскладка гаража ---
const CARD_WIDTH = 280;
const CARD_HEIGHT = 380;
const PORTRAIT_CARD_WIDTH = 368;
const PORTRAIT_CARD_HEIGHT = 436;
const CARD_GAP = 20;
const CARD_CENTER_Y = 330;
const VISIBLE_CARDS = 3; // сколько карточек видно сразу на широком экране
const SELECT_VIEW_SCALE = 4; // вид 3/4: 64 px → 256 px
const CLASSIC_PREVIEW_SCALE = 2; // у классики нет вида 3/4, показываем вид сверху
const SHOP_BG_SCROLL_SPEED = 60;

const COLOR_CARD = 0x1e2438;
const COLOR_CARD_ACTIVE = 0x2c3654;
const COLOR_BORDER = 0x425075;
const COLOR_BORDER_ACTIVE = 0xfee761;

type Card = {
  car: CarInfo;
  container: Phaser.GameObjects.Container; // вся карточка целиком, двигается при листании
  frame: Phaser.GameObjects.Rectangle;
  spotlight: Phaser.GameObjects.Ellipse;
};

/** Мини-магазин (гараж): выбор машины перед гонкой. Пока все машины бесплатные. */
export class ShopScene extends Phaser.Scene {
  private bgRoad!: Phaser.GameObjects.TileSprite;
  private cards: Card[] = [];
  private selectedIndex = 0;
  private initialCarId = '';
  private isPortrait = false;
  private cardWidth = CARD_WIDTH;
  private cardHeight = CARD_HEIGHT;
  private cardCenterY = CARD_CENTER_Y;
  private visibleCards = VISIBLE_CARDS;
  private firstSlotX = 0;
  private arrowLeft!: Phaser.GameObjects.Text;
  private arrowRight!: Phaser.GameObjects.Text;
  private counterText?: Phaser.GameObjects.Text;

  constructor() {
    super('ShopScene');
  }

  preload(): void {
    // при возврате в гараж картинки уже загружены — повторно не грузим
    loadCarAssets(this);
  }

  create(): void {
    makeSpriteTextures(this);

    const { width, height } = this.scale;
    this.isPortrait = isPortraitScene(this);
    const isMobile = isMobileScene(this);
    this.cardWidth = this.isPortrait ? PORTRAIT_CARD_WIDTH : CARD_WIDTH;
    this.cardHeight = this.isPortrait ? Math.min(PORTRAIT_CARD_HEIGHT, height - 340) : CARD_HEIGHT;
    this.cardCenterY = this.isPortrait ? Math.round(height * 0.5) : CARD_CENTER_Y;
    this.visibleCards = this.isPortrait ? 1 : VISIBLE_CARDS;
    this.counterText = undefined;

    const roadLeft = (width - 480) / 2;
    const bgKey = `menu-road-${width}`;
    makeRoadTexture(this, bgKey, LEVELS[0]!.theme, width, roadLeft, 480, 4, false);
    this.bgRoad = this.add.tileSprite(0, 0, width, height, bgKey).setOrigin(0, 0);
    this.add.rectangle(0, 0, width, height, 0x121524, 0.86).setOrigin(0, 0);

    const savedCar = findCar((this.registry.get('carId') as string | undefined) ?? loadSelectedCarId());
    this.initialCarId = savedCar.id;
    this.selectedIndex = Math.max(0, CARS.indexOf(savedCar));

    this.createMenuButton(this.isPortrait ? 18 : 32, this.isPortrait ? 20 : 34);

    this.add
      .text(width / 2, this.isPortrait ? 78 : 30, 'ГАРАЖ', {
        ...DISPLAY_FONT,
        fontSize: this.isPortrait ? '32px' : '34px',
        color: '#fee761',
        stroke: '#121524',
        strokeThickness: 6,
        padding: { y: 4 },
      })
      .setOrigin(0.5, 0);
    this.add
      .text(width / 2, this.isPortrait ? 128 : 86, 'Выбери машину для заезда', {
        ...UI_FONT_REGULAR,
        fontSize: this.isPortrait ? '16px' : '17px',
        color: '#c0cbdc',
      })
      .setOrigin(0.5, 0);

    const slots = Math.min(this.visibleCards, CARS.length);
    const totalWidth = slots * this.cardWidth + (slots - 1) * CARD_GAP;
    this.firstSlotX = (width - totalWidth) / 2 + this.cardWidth / 2;
    this.cards = CARS.map((car, index) => this.createCard(car, index));
    this.createArrows();

    this.counterText = this.add
      .text(
        width / 2,
        this.isPortrait ? this.cardCenterY + this.cardHeight / 2 + 28 : this.cardCenterY + this.cardHeight / 2 + 22,
        '',
        {
          ...DISPLAY_FONT,
          fontSize: this.isPortrait ? '14px' : '12px',
          color: '#94e2ff',
        },
      )
      .setOrigin(0.5);

    this.createStartButton(width / 2, height - (this.isPortrait ? 82 : 60));
    const footerHint = isMobile
      ? 'Свайп влево/вправо или жми стрелки < >'
      : '←→ выбрать   ·   Enter — в гонку   ·   Esc — главное меню';
    this.add
      .text(width / 2, height - (this.isPortrait ? 28 : 20), footerHint, {
        ...UI_FONT,
        fontSize: '13px',
        color: '#8b9bb4',
      })
      .setOrigin(0.5);

    this.createInput();
    this.highlightSelected();
  }

  update(_time: number, delta: number): void {
    this.bgRoad.tilePositionY -= SHOP_BG_SCROLL_SPEED * (delta / 1000);
  }

  private createCard(car: CarInfo, index: number): Card {
    // координаты внутри карточки отсчитываются от её центра
    const w = this.cardWidth;
    const h = this.cardHeight;
    const top = -h / 2;
    const showcaseH = this.isPortrait ? Math.min(220, h - 196) : 184;
    const showcaseCenterY = top + 16 + showcaseH / 2;
    const previewScale = this.isPortrait ? SELECT_VIEW_SCALE + 0.5 : SELECT_VIEW_SCALE;

    const frame = this.add
      .rectangle(0, 0, w, h, COLOR_CARD)
      .setStrokeStyle(3, COLOR_BORDER)
      .setInteractive({ useHandCursor: true })
      .on('pointerover', () => {
        if (index !== this.selectedIndex) raceSfx.playUiHover();
      })
      .on('pointerdown', () => this.select(index));

    const showcaseBg = this.add.rectangle(0, showcaseCenterY, w - 24, showcaseH, 0x151a2b).setStrokeStyle(1, 0x2f3a59);
    const spotlight = this.add.ellipse(0, showcaseCenterY + 10, w * 0.66, showcaseH * 0.65, 0xfee761, 0.08);
    const floorShadow = this.add.ellipse(0, showcaseCenterY + showcaseH * 0.22, w * 0.48, 34, 0x070911, 0.55);

    const preview = car.selectKey
      ? this.add.image(0, showcaseCenterY + 2, car.selectKey).setScale(previewScale * (car.selectScale ?? 1))
      : this.add.image(0, showcaseCenterY + 2, car.topKey).setScale(CLASSIC_PREVIEW_SCALE * (this.isPortrait ? 1.2 : 1));

    const textStartY = top + showcaseH + 34;
    const name = this.add
      .text(0, textStartY, car.name, {
        ...DISPLAY_FONT,
        fontSize: this.isPortrait ? '20px' : '18px',
        color: '#ffffff',
      })
      .setOrigin(0.5, 0);
    const description = this.add
      .text(0, textStartY + 34, car.description, {
        ...UI_FONT_REGULAR,
        fontSize: this.isPortrait ? '16px' : '15px',
        color: '#c0cbdc',
        align: 'center',
        lineSpacing: 4,
        wordWrap: { width: w - 36 },
      })
      .setOrigin(0.5, 0);
    const price = this.add
      .text(0, h / 2 - 42, car.price === 0 ? 'БЕСПЛАТНО' : `${car.price} ¥`, {
        ...DISPLAY_FONT,
        fontSize: '16px',
        color: '#63c74d',
      })
      .setOrigin(0.5, 0);

    const container = this.add.container(0, this.cardCenterY, [
      frame,
      showcaseBg,
      spotlight,
      floorShadow,
      preview,
      name,
      description,
      price,
    ]);
    return { car, container, frame, spotlight };
  }

  private createArrows(): void {
    const style = {
      ...DISPLAY_FONT,
      fontSize: this.isPortrait ? '38px' : '34px',
      color: '#fee761',
      padding: { x: 16, y: 24 },
    };
    const leftX = this.isPortrait ? 40 : this.firstSlotX - this.cardWidth / 2 - 28;
    const rightX = this.scale.width - leftX;
    this.arrowLeft = this.add
      .text(leftX, this.cardCenterY, '<', style)
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true })
      .on('pointerover', () => raceSfx.playUiHover())
      .on('pointerdown', () => this.select(this.selectedIndex - 1));
    this.arrowRight = this.add
      .text(rightX, this.cardCenterY, '>', style)
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true })
      .on('pointerover', () => raceSfx.playUiHover())
      .on('pointerdown', () => this.select(this.selectedIndex + 1));
  }

  /** Ставит видимые карточки по местам так, чтобы выбранная всегда была на экране. */
  private layoutCards(): void {
    if (this.visibleCards === 1) {
      this.cards.forEach((card, index) => {
        card.container.setVisible(index === this.selectedIndex);
        card.container.x = this.scale.width / 2;
      });
      this.arrowLeft.setVisible(true);
      this.arrowRight.setVisible(true);
      this.counterText?.setText(`${this.selectedIndex + 1} / ${CARS.length}`);
      return;
    }

    const maxOffset = Math.max(0, CARS.length - this.visibleCards);
    const offset = Phaser.Math.Clamp(this.selectedIndex - 1, 0, maxOffset);

    this.cards.forEach((card, index) => {
      const slot = index - offset;
      card.container.setVisible(slot >= 0 && slot < this.visibleCards);
      card.container.x = this.firstSlotX + slot * (this.cardWidth + CARD_GAP);
    });

    this.arrowLeft.setVisible(offset > 0);
    this.arrowRight.setVisible(offset < maxOffset);
    this.counterText?.setText(`${this.selectedIndex + 1} / ${CARS.length}`);
  }

  private createMenuButton(x: number, y: number): void {
    const btn = this.add
      .text(x, y, '← В МЕНЮ', {
        ...DISPLAY_FONT,
        fontSize: '13px',
        color: '#ffffff',
        backgroundColor: '#2d3754',
        padding: { x: 14, y: 11 },
      })
      .setOrigin(0, 0)
      .setInteractive({ useHandCursor: true })
      .on('pointerover', () => {
        btn.setBackgroundColor('#3b486d');
        raceSfx.playUiHover();
      })
      .on('pointerout', () => btn.setBackgroundColor('#2d3754'))
      .on('pointerdown', () => this.goToMenu());
  }

  private createStartButton(x: number, y: number): void {
    const btn = this.add
      .text(x, y, this.isPortrait ? '     В ГОНКУ     ' : '  В ГОНКУ  ', {
        ...DISPLAY_FONT,
        fontSize: this.isPortrait ? '22px' : '20px',
        color: '#1a1c2c',
        backgroundColor: '#fee761',
        padding: { x: 20, y: this.isPortrait ? 14 : 10 },
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true })
      .on('pointerover', () => {
        btn.setBackgroundColor('#fff08a');
        raceSfx.playUiHover();
      })
      .on('pointerout', () => btn.setBackgroundColor('#fee761'))
      .on('pointerdown', () => this.startRace());
  }

  private createInput(): void {
    const keyboard = this.input.keyboard;
    if (!keyboard) throw new Error('Keyboard input is unavailable.');
    keyboard.on('keydown', () => raceSfx.unlock());

    keyboard.on('keydown-LEFT', () => this.select(this.selectedIndex - 1));
    keyboard.on('keydown-A', () => this.select(this.selectedIndex - 1));
    keyboard.on('keydown-RIGHT', () => this.select(this.selectedIndex + 1));
    keyboard.on('keydown-D', () => this.select(this.selectedIndex + 1));
    keyboard.on('keydown-ENTER', () => this.startRace());
    keyboard.on('keydown-SPACE', () => this.startRace());
    keyboard.on('keydown-ESC', () => this.goToMenu());

    // Свайп влево/вправо на мобильном для листания машин в гараже
    let swipeStartX: number | null = null;
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      raceSfx.unlock();
      swipeStartX = pointer.x;
    });
    this.input.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      if (swipeStartX === null) return;
      const dx = pointer.x - swipeStartX;
      swipeStartX = null;
      if (Math.abs(dx) >= 48) {
        this.select(this.selectedIndex + (dx < 0 ? 1 : -1));
      }
    });
  }

  private select(index: number): void {
    raceSfx.playUiClick();
    this.selectedIndex = Phaser.Math.Wrap(index, 0, CARS.length);
    this.saveCurrentCar();
    this.highlightSelected();
  }

  private highlightSelected(): void {
    this.layoutCards();
    this.cards.forEach((card, index) => {
      const isActive = index === this.selectedIndex;
      card.frame.setFillStyle(isActive ? COLOR_CARD_ACTIVE : COLOR_CARD);
      card.frame.setStrokeStyle(3, isActive ? COLOR_BORDER_ACTIVE : COLOR_BORDER);
      card.spotlight.setAlpha(isActive ? 0.16 : 0.04);
    });
  }

  private saveCurrentCar(): CarInfo {
    const car = CARS[this.selectedIndex] ?? CARS[0]!;
    saveSelectedCarId(car.id);
    this.registry.set('carId', car.id);
    return car;
  }

  private trackCarSelection(car: CarInfo, action: 'start_race' | 'back_to_menu'): void {
    track('car_selected', {
      car_id: car.id,
      car_name: car.name,
      changed: car.id !== this.initialCarId,
      action,
      device: getDeviceType(),
    });
  }

  private goToMenu(): void {
    raceSfx.playUiBack();
    const car = this.saveCurrentCar();
    if (car.id !== this.initialCarId) {
      this.trackCarSelection(car, 'back_to_menu');
    }
    this.scene.start('MenuScene');
  }

  private startRace(): void {
    raceSfx.playUiConfirm();
    const car = this.saveCurrentCar();
    this.trackCarSelection(car, 'start_race');
    this.scene.start('GameScene', NEW_RUN);
  }
}
