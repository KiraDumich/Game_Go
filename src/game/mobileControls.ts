/**
 * Определение мобильного/сенсорного режима и расчёт логического разрешения экрана.
 * На ПК игра остаётся 960×640, а на телефоне подстраивается под пропорции всего экрана
 * без «окна на треть экрана».
 */
export type ViewportProfile = {
  width: number;
  height: number;
  isTouch: boolean;
  isMobileUi: boolean;
  isPortrait: boolean;
};

export const DESKTOP_WIDTH = 960;
export const DESKTOP_HEIGHT = 640;
export const MOBILE_PORTRAIT_WIDTH = 540;

export function isTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    window.matchMedia('(pointer: coarse)').matches
  );
}

/** Вычисляет оптимальный логический размер сцены под текущее окно/телефон. */
export function computeViewportProfile(): ViewportProfile {
  if (typeof window === 'undefined') {
    return {
      width: DESKTOP_WIDTH,
      height: DESKTOP_HEIGHT,
      isTouch: false,
      isMobileUi: false,
      isPortrait: false,
    };
  }

  const vw = Math.max(320, window.innerWidth);
  const vh = Math.max(320, window.innerHeight);
  const touch = isTouchDevice();
  const isPortrait = vh > vw;

  // Портретный телефон или узкое окно (< 820px) — полноценный вертикальный мобильный интерфейс
  if (isPortrait && (vw < 860 || touch)) {
    const rawHeight = Math.round(MOBILE_PORTRAIT_WIDTH * (vh / vw));
    const height = Math.max(820, Math.min(1180, rawHeight));
    return {
      width: MOBILE_PORTRAIT_WIDTH,
      height,
      isTouch: touch,
      isMobileUi: true,
      isPortrait: true,
    };
  }

  // Альбомный телефон (сенсорный или низкий экран < 540px) — широкоформатный полноэкранный мобильный HUD
  if ((touch && vw < 1180) || vh < 540) {
    const rawWidth = Math.round(DESKTOP_HEIGHT * (vw / vh));
    const width = Math.max(960, Math.min(1240, rawWidth));
    return {
      width,
      height: DESKTOP_HEIGHT,
      isTouch: touch,
      isMobileUi: true,
      isPortrait: false,
    };
  }

  return {
    width: DESKTOP_WIDTH,
    height: DESKTOP_HEIGHT,
    isTouch: touch,
    isMobileUi: false,
    isPortrait: false,
  };
}

/** Проверяет, работает ли текущая сцена в мобильном режиме (джойстик + педали + мобильная вёрстка). */
export function isMobileScene(scene: { scale: { width: number; height: number } }): boolean {
  if (scene.scale.width < 700) return true;
  if (typeof window === 'undefined') return false;
  return isTouchDevice() || window.innerHeight < 540 || window.innerWidth < 860;
}

export function isPortraitScene(scene: { scale: { width: number; height: number } }): boolean {
  return scene.scale.width < 700;
}
