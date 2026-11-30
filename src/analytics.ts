// --- Единая отправка аналитики (Яндекс Метрика) ---

const YANDEX_METRIKA_TAG_URL = 'https://mc.yandex.ru/metrika/tag.js';
const DEFAULT_COUNTER_ID = 114791823;
const RAW_COUNTER_ID = (import.meta.env.VITE_YANDEX_METRIKA_ID as string | undefined)?.trim() ?? '';
const COUNTER_ID = /^\d+$/.test(RAW_COUNTER_ID) ? Number(RAW_COUNTER_ID) : DEFAULT_COUNTER_ID;
const GAME_VERSION = '1.0.0';

export type AnalyticsEvent =
  | 'nickname_saved'
  | 'race_start'
  | 'car_selected'
  | 'nitro_used'
  | 'phase_2_reached'
  | 'level_finish'
  | 'game_over'
  | 'restart';

export type DeviceType = 'mobile' | 'desktop';
export type ObstacleAnalyticsKind = 'cone' | 'car' | 'roadworks';
export type Params = Record<string, string | number | boolean>;

type YandexMetrikaInitOptions = {
  clickmap: boolean;
  trackLinks: boolean;
  accurateTrackBounce: boolean;
  webvisor: boolean;
};

type Metrika = {
  (id: number, method: 'init', options: YandexMetrikaInitOptions): void;
  (id: number, method: 'reachGoal', goal: string, params: Params): void;
  a?: unknown[][];
  l?: number;
};

let initialized = false;

/** Определяет формат экрана (совпадает с переключением портрет/альбом в игре). */
export function getDeviceType(): DeviceType {
  try {
    return window.innerHeight > window.innerWidth ? 'mobile' : 'desktop';
  } catch {
    return 'desktop';
  }
}

/**
 * Безопасная инициализация счётчика Яндекс Метрики.
 * Основной счётчик (114791823) подключается из index.html; при любой ошибке игра продолжает работать.
 */
export function initYandexMetrika(): void {
  if (initialized) return;
  initialized = true;

  try {
    const win = window as Window & { ym?: Metrika };
    if (COUNTER_ID === DEFAULT_COUNTER_ID && typeof win.ym === 'function') {
      return;
    }

    if (typeof win.ym !== 'function') {
      const queueFn = ((...args: unknown[]) => {
        queueFn.a = queueFn.a ?? [];
        queueFn.a.push(args);
      }) as Metrika;
      queueFn.l = Date.now();
      win.ym = queueFn;
    }

    const existing = document.querySelector<HTMLScriptElement>(`script[src="${YANDEX_METRIKA_TAG_URL}"]`);
    if (!existing) {
      const script = document.createElement('script');
      script.async = true;
      script.src = YANDEX_METRIKA_TAG_URL;
      document.head.appendChild(script);
    }

    win.ym(COUNTER_ID, 'init', {
      clickmap: true,
      trackLinks: true,
      accurateTrackBounce: true,
      webvisor: true,
    });
  } catch (error) {
    console.warn('Analytics init error', error);
  }
}

/**
 * Единая функция отправки событий в Яндекс Метрику.
 * Добавляет game_version, выводит локальный журнал в DEV-режиме
 * и перехватывает ошибки, чтобы игра продолжала работать при недоступности аналитики.
 */
export function track(event: AnalyticsEvent, params: Params = {}): void {
  const data: Params = { ...params, game_version: GAME_VERSION };

  if (import.meta.env.DEV) {
    console.log('[analytics]', event, data);
  }

  try {
    const ym = (window as Window & { ym?: Metrika }).ym;
    if (typeof ym === 'function') {
      ym(COUNTER_ID, 'reachGoal', event, data);
    }
  } catch (error) {
    console.warn('Analytics error', error);
  }
}
