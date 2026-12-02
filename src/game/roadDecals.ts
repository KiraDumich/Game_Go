import Phaser from 'phaser';
import crackUrl from '../assets/road/road_crack.png';
import crackLongUrl from '../assets/road/road_crack_long.png';
import cracksWebUrl from '../assets/road/road_cracks_web.png';
import drainUrl from '../assets/road/road_drain.png';
import gravelUrl from '../assets/road/road_gravel.png';
import manholeUrl from '../assets/road/road_manhole.png';
import oilUrl from '../assets/road/road_oil.png';
import patchUrl from '../assets/road/road_patch.png';
import potholeUrl from '../assets/road/road_pothole.png';
import puddleUrl from '../assets/road/road_puddle.png';
import puddleBigUrl from '../assets/road/road_puddle_big.png';
import skidUrl from '../assets/road/road_skid.png';
import winterIce1Url from '../assets/road/winter_ice_1.png';
import winterIce2Url from '../assets/road/winter_ice_2.png';
import winterIce3Url from '../assets/road/winter_ice_3.png';
import winterIce4Url from '../assets/road/winter_ice_4.png';
import winterSnow1Url from '../assets/road/winter_snow_1.png';
import winterSnow2Url from '../assets/road/winter_snow_2.png';
import winterSnow3Url from '../assets/road/winter_snow_3.png';
import winterSnow4Url from '../assets/road/winter_snow_4.png';
import winterPothole1Url from '../assets/road/winter_pothole_1.png';
import winterPothole2Url from '../assets/road/winter_pothole_2.png';
import hnyConfetti1Url from '../assets/road/hny_confetti_1.png';
import hnyConfetti2Url from '../assets/road/hny_confetti_2.png';
import hnyConfetti3Url from '../assets/road/hny_confetti_3.png';
import hnyCone1Url from '../assets/road/hny_cone_1.png';
import hnyCone2Url from '../assets/road/hny_cone_2.png';
import hnyFinishArchUrl from '../assets/road/hny_finish_arch.png';

// Все текстуры дорожного полотна (обычные декали, зимние лёд/снег и новогодние украшения).
const ALL_ROAD_SPRITES: Record<string, string> = {
  road_puddle: puddleUrl,
  road_puddle_big: puddleBigUrl,
  road_crack: crackUrl,
  road_crack_long: crackLongUrl,
  road_cracks_web: cracksWebUrl,
  road_pothole: potholeUrl,
  road_oil: oilUrl,
  road_manhole: manholeUrl,
  road_drain: drainUrl,
  road_patch: patchUrl,
  road_skid: skidUrl,
  road_gravel: gravelUrl,
  winter_ice_1: winterIce1Url,
  winter_ice_2: winterIce2Url,
  winter_ice_3: winterIce3Url,
  winter_ice_4: winterIce4Url,
  winter_snow_1: winterSnow1Url,
  winter_snow_2: winterSnow2Url,
  winter_snow_3: winterSnow3Url,
  winter_snow_4: winterSnow4Url,
  winter_pothole_1: winterPothole1Url,
  winter_pothole_2: winterPothole2Url,
  hny_confetti_1: hnyConfetti1Url,
  hny_confetti_2: hnyConfetti2Url,
  hny_confetti_3: hnyConfetti3Url,
  hny_cone_1: hnyCone1Url,
  hny_cone_2: hnyCone2Url,
  hny_finish_arch: hnyFinishArchUrl,
};

// Декоративные детали на асфальте (не сталкиваются и не вызывают занос)
const DECAL_SETS = {
  default: [
    'road_puddle',
    'road_puddle_big',
    'road_crack',
    'road_crack_long',
    'road_cracks_web',
    'road_pothole',
    'road_oil',
    'road_manhole',
    'road_drain',
    'road_patch',
    'road_skid',
    'road_gravel',
  ],
  winter: ['winter_pothole_1', 'winter_pothole_2', 'road_crack', 'road_crack_long'],
  newyear: ['hny_confetti_1', 'hny_confetti_2', 'hny_confetti_3'],
} as const;

export type RoadDecalSet = keyof typeof DECAL_SETS;

// Скользкие участки льда и снега на дороге для Уровня 4 (вызывают лёгкий занос)
export const WINTER_SLIP_KEYS = [
  'winter_ice_1',
  'winter_ice_2',
  'winter_ice_3',
  'winter_ice_4',
  'winter_snow_1',
  'winter_snow_2',
  'winter_snow_3',
  'winter_snow_4',
] as const;

export function loadRoadDecalAssets(scene: Phaser.Scene): void {
  for (const [key, url] of Object.entries(ALL_ROAD_SPRITES)) {
    if (!scene.textures.exists(key)) scene.load.image(key, url);
  }
}

/** Случайная декоративная деталь асфальта для выбранной темы, но не такая же, как предыдущая. */
export function pickRoadDecalKey(previous?: string, set: RoadDecalSet = 'default'): string {
  const pool = DECAL_SETS[set];
  const choices = pool.filter((key) => key !== previous);
  return Phaser.Utils.Array.GetRandom(choices.length > 0 ? choices : [...pool]);
}

/** Случайное пятно льда или снежного наноса на дороге для зимнего уровня. */
export function pickWinterSlipKey(previous?: string): string {
  const choices = WINTER_SLIP_KEYS.filter((key) => key !== previous);
  return Phaser.Utils.Array.GetRandom(choices.length > 0 ? choices : [...WINTER_SLIP_KEYS]);
}
