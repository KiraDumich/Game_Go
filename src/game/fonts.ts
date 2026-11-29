/**
 * Единые настройки шрифтов игры:
 * - Unbounded — современный геометрический шрифт для заголовков, кнопок и акцентов;
 * - Exo 2 — чёткий спортивный шрифт с ровными цифрами для HUD, описаний и правил.
 */
export const DISPLAY_FONT_FAMILY = '"Unbounded", "Exo 2", sans-serif';
export const UI_FONT_FAMILY = '"Exo 2", system-ui, sans-serif';

export const DISPLAY_FONT = {
  fontFamily: DISPLAY_FONT_FAMILY,
  fontStyle: 'bold',
};

export const UI_FONT = {
  fontFamily: UI_FONT_FAMILY,
  fontStyle: 'bold',
};

export const UI_FONT_REGULAR = {
  fontFamily: UI_FONT_FAMILY,
  fontStyle: 'normal',
};

/** Какие начертания дожидаемся перед первым рендером canvas. */
export const FONT_PRELOAD_SPEC = [
  '700 32px "Unbounded"',
  '600 18px "Unbounded"',
  '500 16px "Exo 2"',
  '700 20px "Exo 2"',
];

export const FONT_PRELOAD_TIMEOUT_MS = 1500;
