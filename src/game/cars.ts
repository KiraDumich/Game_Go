import Phaser from 'phaser';
import corollaSelectUrl from '../assets/cars/car_corolla_select.png';
import corollaTopUrl from '../assets/cars/car_corolla_top.png';
import honoSelectUrl from '../assets/cars/car_hono_select.png';
import honoTopUrl from '../assets/cars/car_hono_top.png';
import kazeSelectUrl from '../assets/cars/car_kaze_select.png';
import kazeTopUrl from '../assets/cars/car_kaze_top.png';
import ktmSelectUrl from '../assets/cars/car_ktm_select.png';
import ktmTopUrl from '../assets/cars/car_ktm_top.png';
import kuroSelectUrl from '../assets/cars/car_kuro_select.png';
import kuroTopUrl from '../assets/cars/car_kuro_top.png';
import nxSelectUrl from '../assets/cars/car_nx_select.png';
import nxTopUrl from '../assets/cars/car_nx_top.png';
import pinktankSelectUrl from '../assets/cars/car_pinktank_select.png';
import pinktankTopUrl from '../assets/cars/car_pinktank_top.png';
import raijinSelectUrl from '../assets/cars/car_raijin_select.png';
import raijinTopUrl from '../assets/cars/car_raijin_top.png';
import rxSelectUrl from '../assets/cars/car_rx_select.png';
import rxTopUrl from '../assets/cars/car_rx_top.png';
import silviaSelectUrl from '../assets/cars/car_silvia_select.png';
import silviaTopUrl from '../assets/cars/car_silvia_top.png';
import { carTextureKey } from './pixelArt';

export type CarInfo = {
  id: string;
  name: string;
  description: string;
  price: number; // пока все машины бесплатные
  topKey: string; // текстура вида сверху (для гонки)
  topUrl?: string; // если нет — текстура рисуется кодом в pixelArt.ts
  topScale: number; // во сколько раз увеличить спрайт в гонке
  selectKey?: string; // вид 3/4 для гаража
  selectUrl?: string;
  selectScale?: number; // множитель к базовому масштабу 3/4-превью (1 для 64px спрайтов)
};

export const CARS: CarInfo[] = [
  {
    id: 'classic',
    name: 'Aka Classic',
    description: 'Старая добрая\nкрасная машинка',
    price: 0,
    topKey: carTextureKey('player'),
    topScale: 1.25, // 40×64 → 50×80, как машины соперников
  },
  {
    id: 'kaze',
    name: 'Kaze CR',
    description: 'Городской кроссовер\nцвета мокрого асфальта',
    price: 0,
    topKey: 'car-kaze-top',
    topUrl: kazeTopUrl,
    topScale: 2.5, // ~18×36 → ~45×90, примерно как машины соперников (50×80)
    selectKey: 'car-kaze-select',
    selectUrl: kazeSelectUrl,
  },
  {
    id: 'raijin',
    name: 'Raijin MK4',
    description: 'Белое спорткупе\nс большим спойлером',
    price: 0,
    topKey: 'car-raijin-top',
    topUrl: raijinTopUrl,
    topScale: 2.5, // ~18×36 → ~45×90, примерно как машины соперников (50×80)
    selectKey: 'car-raijin-select',
    selectUrl: raijinSelectUrl,
  },
  {
    id: 'kuro',
    name: 'Kuro Boss',
    description: 'Чёрный маслкар\nс компрессором на капоте',
    price: 0,
    topKey: 'car-kuro-top',
    topUrl: kuroTopUrl,
    topScale: 2.5, // ~18×36 → ~45×90, примерно как машины соперников (50×80)
    selectKey: 'car-kuro-select',
    selectUrl: kuroSelectUrl,
  },
  {
    id: 'hono',
    name: 'Hono F4',
    description: 'Красный суперкар\nс огромным антикрылом',
    price: 0,
    topKey: 'car-hono-top',
    topUrl: honoTopUrl,
    topScale: 2.5, // ~18×36 → ~45×90, примерно как машины соперников (50×80)
    selectKey: 'car-hono-select',
    selectUrl: honoSelectUrl,
  },
  {
    id: 'lexus-nx',
    name: 'Lexus NX',
    description: 'Белый городской кроссовер\nс дерзкой решёткой',
    price: 0,
    topKey: 'car-nx-top',
    topUrl: nxTopUrl,
    topScale: 1, // 46×90 в 1:1 пиксельном масштабе
    selectKey: 'car-nx-select',
    selectUrl: nxSelectUrl,
    selectScale: 0.24,
  },
  {
    id: 'corolla',
    name: 'Toyota Corolla',
    description: 'Классический белый седан\nна каждый день',
    price: 0,
    topKey: 'car-corolla-top',
    topUrl: corollaTopUrl,
    topScale: 1, // 43×88
    selectKey: 'car-corolla-select',
    selectUrl: corollaSelectUrl,
    selectScale: 0.24,
  },
  {
    id: 'pink-tank',
    name: 'Pink Tank',
    description: 'Розовый боевой танк\nдля королевы трассы',
    price: 0,
    topKey: 'car-pinktank-top',
    topUrl: pinktankTopUrl,
    topScale: 1, // 48×102 (с пушкой)
    selectKey: 'car-pinktank-select',
    selectUrl: pinktankSelectUrl,
    selectScale: 0.23,
  },
  {
    id: 'silvia-s15',
    name: 'Silvia S15',
    description: 'Синее дрифт-купе\nс задним спойлером',
    price: 0,
    topKey: 'car-silvia-top',
    topUrl: silviaTopUrl,
    topScale: 1, // 45×90
    selectKey: 'car-silvia-select',
    selectUrl: silviaSelectUrl,
    selectScale: 0.24,
  },
  {
    id: 'ktm-cross',
    name: 'KTM Cross',
    description: 'Оранжевый кроссовый байк\nна зубастых шинах',
    price: 0,
    topKey: 'car-ktm-top',
    topUrl: ktmTopUrl,
    topScale: 1, // 40×84
    selectKey: 'car-ktm-select',
    selectUrl: ktmSelectUrl,
    selectScale: 0.24,
  },
  {
    id: 'lexus-rx',
    name: 'Lexus RX',
    description: 'Серебристый кроссовер\nс плавным ходом',
    price: 0,
    topKey: 'car-rx-top',
    topUrl: rxTopUrl,
    topScale: 1, // 45×90
    selectKey: 'car-rx-select',
    selectUrl: rxSelectUrl,
    selectScale: 0.24,
  },
];

const SELECTED_CAR_STORAGE_KEY = 'pixel-racing-car';
export const DEFAULT_CAR = CARS[0]!;

export function findCar(id: string | null | undefined): CarInfo {
  return CARS.find((car) => car.id === id) ?? DEFAULT_CAR;
}

/** Выбранная машина запоминается в браузере, чтобы не выбирать её каждый раз. */
export function loadSelectedCarId(): string | null {
  try {
    return localStorage.getItem(SELECTED_CAR_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function saveSelectedCarId(id: string): void {
  try {
    localStorage.setItem(SELECTED_CAR_STORAGE_KEY, id);
  } catch {
    // без localStorage выбор просто не сохранится между перезагрузками
  }
}

/** Загружает спрайты машин, если они ещё не загружены в кэш текстур Phaser. */
export function loadCarAssets(scene: Phaser.Scene): void {
  for (const car of CARS) {
    if (car.topUrl && !scene.textures.exists(car.topKey)) {
      scene.load.image(car.topKey, car.topUrl);
    }
    if (car.selectKey && car.selectUrl && !scene.textures.exists(car.selectKey)) {
      scene.load.image(car.selectKey, car.selectUrl);
    }
  }
}
