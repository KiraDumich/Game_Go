import Phaser from 'phaser';
import bolidSelectUrl from '../assets/cars/car_bolid_select.png';
import bolidTopUrl from '../assets/cars/car_bolid_top.png';
import corollaSelectUrl from '../assets/cars/car_corolla_select.png';
import corollaTopUrl from '../assets/cars/car_corolla_top.png';
import foresterSelectUrl from '../assets/cars/car_forester_select.png';
import foresterTopUrl from '../assets/cars/car_forester_top.png';
import honoSelectUrl from '../assets/cars/car_hono_select.png';
import honoTopUrl from '../assets/cars/car_hono_top.png';
import kazeSelectUrl from '../assets/cars/car_kaze_select.png';
import kazeTopUrl from '../assets/cars/car_kaze_top.png';
import ktmSelectUrl from '../assets/cars/car_ktm_select.png';
import ktmTopUrl from '../assets/cars/car_ktm_top.png';
import kuroSelectUrl from '../assets/cars/car_kuro_select.png';
import kuroTopUrl from '../assets/cars/car_kuro_top.png';
import leogelikSelectUrl from '../assets/cars/car_leogelik_select.png';
import leogelikTopUrl from '../assets/cars/car_leogelik_top.png';
import markovnikSelectUrl from '../assets/cars/car_markovnik_select.png';
import markovnikTopUrl from '../assets/cars/car_markovnik_top.png';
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

export const BOLIDE_SPEED_BONUS_KMH = 30;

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
  shadowKey?: 'car-shadow' | 'bike-shadow'; // форма тени под машиной (по умолчанию прямоугольная car-shadow)
  speedBonusKmh?: number; // бонус к максимальной скорости на всех трассах, км/ч
};

export const CARS: CarInfo[] = [
  {
    id: 'classic',
    name: 'Жига-Пиксель',
    description: 'Старая добрая\nкрасная классика',
    price: 0,
    topKey: carTextureKey('player'),
    topScale: 1.25, // 40×64 → 50×80, как машины соперников
  },
  {
    id: 'kaze',
    name: 'Космолёт КР',
    description: 'Серебристый кроссовер\nпрямо из будущего',
    price: 0,
    topKey: 'car-kaze-top',
    topUrl: kazeTopUrl,
    topScale: 1, // 44×90 в 1:1 пиксельном масштабе
    selectKey: 'car-kaze-select',
    selectUrl: kazeSelectUrl,
    selectScale: 0.24,
  },
  {
    id: 'raijin',
    name: 'Супчик Турбо',
    description: 'Белое купе со скамейкой\nна багажнике',
    price: 0,
    topKey: 'car-raijin-top',
    topUrl: raijinTopUrl,
    topScale: 1, // 44×90
    selectKey: 'car-raijin-select',
    selectUrl: raijinSelectUrl,
    selectScale: 0.24,
  },
  {
    id: 'kuro',
    name: 'Бешеный Конь',
    description: 'Чёрный маслкар\nс пылесосом на капоте',
    price: 0,
    topKey: 'car-kuro-top',
    topUrl: kuroTopUrl,
    topScale: 1, // 41×90
    selectKey: 'car-kuro-select',
    selectUrl: kuroSelectUrl,
    selectScale: 0.23,
  },
  {
    id: 'hono',
    name: 'Феррашка 404',
    description: 'Красный суперкар\nс огромным антикрылом',
    price: 0,
    topKey: 'car-hono-top',
    topUrl: honoTopUrl,
    topScale: 1, // 44×90
    selectKey: 'car-hono-select',
    selectUrl: honoSelectUrl,
    selectScale: 0.24,
  },
  {
    id: 'lexus-nx',
    name: 'Лёхус Бизнес',
    description: 'Белый кроссовер\nс дерзкой решёткой',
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
    name: 'Королёва Дач',
    description: 'Неубиваемый седан\nна каждый день',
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
    name: 'Барби-Танк',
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
    name: 'Слива Боком',
    description: 'Синее дрифт-купе,\nедет только боком',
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
    name: 'Рыжий Тырчик',
    description: 'Дерзкий питбайк\nна зубастых шинах',
    price: 0,
    topKey: 'car-ktm-top',
    topUrl: ktmTopUrl,
    topScale: 1, // 40×84
    selectKey: 'car-ktm-select',
    selectUrl: ktmSelectUrl,
    selectScale: 0.24,
    shadowKey: 'bike-shadow',
  },
  {
    id: 'lexus-rx',
    name: 'Лёхус-Диван',
    description: 'Мягкий серебристый\nкроссовер на чилле',
    price: 0,
    topKey: 'car-rx-top',
    topUrl: rxTopUrl,
    topScale: 1, // 45×90
    selectKey: 'car-rx-select',
    selectUrl: rxSelectUrl,
    selectScale: 0.24,
  },
  {
    id: 'leo-gelik',
    name: 'Лео-Гелик',
    description: 'Леопардовый куб\nна стиле и пафосе',
    price: 0,
    topKey: 'car-leogelik-top',
    topUrl: leogelikTopUrl,
    topScale: 1, // 45×90
    selectKey: 'car-leogelik-select',
    selectUrl: leogelikSelectUrl,
    selectScale: 0.23,
  },
  {
    id: 'f1-bolid',
    name: 'Болид Ракета',
    description: 'Гоночный болид\n+30 км/ч на всех трассах',
    price: 0,
    topKey: 'car-bolid-top',
    topUrl: bolidTopUrl,
    topScale: 1, // 42×94
    selectKey: 'car-bolid-select',
    selectUrl: bolidSelectUrl,
    selectScale: 0.24,
    speedBonusKmh: BOLIDE_SPEED_BONUS_KMH,
  },
  {
    id: 'white-forester',
    name: 'Белый Лесник',
    description: 'Уютный универсал\nдля леса и трассы',
    price: 0,
    topKey: 'car-forester-top',
    topUrl: foresterTopUrl,
    topScale: 1, // 44×90
    selectKey: 'car-forester-select',
    selectUrl: foresterSelectUrl,
    selectScale: 0.24,
  },
  {
    id: 'markovnik',
    name: 'Марковник',
    description: 'Белый самурай,\nлюбит боком и столбы',
    price: 0,
    topKey: 'car-markovnik-top',
    topUrl: markovnikTopUrl,
    topScale: 1, // 42×90
    selectKey: 'car-markovnik-select',
    selectUrl: markovnikSelectUrl,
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
