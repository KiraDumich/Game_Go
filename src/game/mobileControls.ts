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

const MOBILE_UA_RE = /Android|iPhone|iPad|iPod|Mobile|IEMobile|Opera Mini/i;

/**
 * Определяет именно телефон или планшет, а не ноутбук/ПК
 * (даже если игра открыта на ноутбуке в узком окне превью или на ноутбуке с тачскрином).
 */
export function isTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isMobileUa = MOBILE_UA_RE.test(ua);
  // iPadOS в режиме «Настольный веб-сайт» маскируется под Mac, но имеет мультитач
  const isIpadDesktopMode = /Macintosh/i.test(ua) && navigator.maxTouchPoints > 1;
  const coarseOnly =
    window.matchMedia('(pointer: coarse)').matches &&
    window.matchMedia('(hover: none)').matches &&
    !window.matchMedia('(any-pointer: fine)').matches;

  return isMobileUa || isIpadDesktopMode || coarseOnly;
}

/** Вычисляет логический размер сцены: на ноутбуке/ПК всегда горизонтальный 960×640, на телефоне — на весь экран. */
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
  const mobile = isTouchDevice();
  const isPortrait = vh > vw;

  // Вертикальный телефон — полноэкранная портретная мобильная вёрстка
  if (mobile && isPortrait) {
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

  // Горизонтальный телефон — широкоформатный мобильный HUD с педалями и джойстиком
  if (mobile) {
    const rawWidth = Math.round(DESKTOP_HEIGHT * (vw / vh));
    const width = Math.max(DESKTOP_WIDTH, Math.min(1240, rawWidth));
    return {
      width,
      height: DESKTOP_HEIGHT,
      isTouch: true,
      isMobileUi: true,
      isPortrait: false,
    };
  }

  // Ноутбук / ПК: всегда классическое горизонтальное прямоугольное окно 960×640
  return {
    width: DESKTOP_WIDTH,
    height: DESKTOP_HEIGHT,
    isTouch: false,
    isMobileUi: false,
    isPortrait: false,
  };
}

/** Проверяет, работает ли текущая сцена в мобильном режиме (джойстик + педали + мобильная вёрстка). */
export function isMobileScene(scene: { scale: { width: number; height: number } }): boolean {
  if (scene.scale.width < 700) return true;
  return computeViewportProfile().isMobileUi;
}

export function isPortraitScene(scene: { scale: { width: number; height: number } }): boolean {
  return scene.scale.width < 700;
}
