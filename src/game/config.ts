import Phaser from 'phaser';
import { GameScene } from './GameScene';
import { MenuScene } from './MenuScene';
import { ShopScene } from './ShopScene';
import { computeViewportProfile } from './mobileControls';

export function createGame(parent: string): Phaser.Game {
  const initial = computeViewportProfile();

  const config: Phaser.Types.Core.GameConfig = {
    type: Phaser.AUTO,
    parent,
    width: initial.width,
    height: initial.height,
    backgroundColor: '#1a1c2c',
    pixelArt: true, // без сглаживания — чёткие пиксели
    roundPixels: true, // рисовать по целым пикселям: края не дрожат при движении
    scene: [MenuScene, ShopScene, GameScene], // первой запускается главное меню
    input: {
      activePointers: 4, // мультитач: левая рука (газ/тормоз/нитро) + правая рука (джойстик)
    },
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
  };

  const game = new Phaser.Game(config);

  // Адаптация при переключении между вертикальным (телефон) и горизонтальным (ноутбук) экраном
  let currentWidth = initial.width;
  let currentHeight = initial.height;
  let currentMobile = initial.isMobileUi;
  let lastWindowWidth = window.innerWidth;
  let resizeTimer: number | undefined;

  const handleResize = (): void => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      const vw = window.innerWidth;
      // Экранная клавиатура на телефоне меняет только высоту, не ширину — не сбрасываем ввод ника
      if (document.querySelector('.nick-overlay') && Math.abs(vw - lastWindowWidth) < 40) return;
      lastWindowWidth = vw;

      const next = computeViewportProfile();
      const sizeChanged =
        Math.abs(next.width - currentWidth) >= 24 || Math.abs(next.height - currentHeight) >= 24;
      if (!sizeChanged && next.isMobileUi === currentMobile) return;
      currentWidth = next.width;
      currentHeight = next.height;
      currentMobile = next.isMobileUi;
      game.scale.resize(next.width, next.height);

      // Пересобираем активную сцену под новый экран (ноутбук ↔ телефон)
      const active = game.scene.getScenes(true);
      for (const scene of active) {
        scene.scene.restart();
      }
    }, 150);
  };

  window.addEventListener('resize', handleResize);
  window.addEventListener('orientationchange', handleResize);

  return game;
}
