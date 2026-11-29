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

/**
 * Ровно два режима экрана по ориентации окна/устройства:
 * — вертикальный экран (vh > vw) → мобильная вертикальная версия (телефон);
 * — горизонтальный экран (vw >= vh) → горизонтальная десктопная версия 960×640 (ноутбук/ПК).
 */
export function isTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerHeight > window.innerWidth;
}

/** Вычисляет логический размер сцены: вертикальный экран — телефон, горизонтальный — ноутбук 960×640. */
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
  const isPortrait = vh > vw;

  // 1. Вертикальный экран → мобильная версия для телефона
  if (isPortrait) {
    const rawHeight = Math.round(MOBILE_PORTRAIT_WIDTH * (vh / vw));
    const height = Math.max(820, Math.min(1180, rawHeight));
    return {
      width: MOBILE_PORTRAIT_WIDTH,
      height,
      isTouch: true,
      isMobileUi: true,
      isPortrait: true,
    };
  }

  // 2. Горизонтальный экран → классическая прямоугольная версия для ноутбука/ПК (960×640)
  return {
    width: DESKTOP_WIDTH,
    height: DESKTOP_HEIGHT,
    isTouch: false,
    isMobileUi: false,
    isPortrait: false,
  };
}

/** Проверяет, работает ли текущая сцена в мобильном (вертикальном) режиме. */
export function isMobileScene(scene: { scale: { width: number; height: number } }): boolean {
  return isPortraitScene(scene);
}

export function isPortraitScene(scene: { scale: { width: number; height: number } }): boolean {
  return scene.scale.width < 700;
}
