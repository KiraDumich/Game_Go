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

  // Адаптация при повороте телефона или изменении размера окна
  let currentWidth = initial.width;
  let currentHeight = initial.height;
  let resizeTimer: number | undefined;

  const handleResize = (): void => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      const next = computeViewportProfile();
      if (Math.abs(next.width - currentWidth) < 24 && Math.abs(next.height - currentHeight) < 24) return;
      currentWidth = next.width;
      currentHeight = next.height;
      game.scale.resize(next.width, next.height);

      // Пересобираем активную сцену под новую ориентацию (портрет ↔ альбом ↔ ПК)
      const active = game.scene.getScenes(true);
      for (const scene of active) {
        scene.scene.restart();
      }
    }, 180);
  };

  window.addEventListener('resize', handleResize);
  window.addEventListener('orientationchange', handleResize);

  return game;
}
