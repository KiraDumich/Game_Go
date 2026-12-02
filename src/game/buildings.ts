import Phaser from 'phaser';
import desertAdobeUrl from '../assets/buildings/desert_adobe.png';
import desertDinerUrl from '../assets/buildings/desert_diner.png';
import desertGasUrl from '../assets/buildings/desert_gas.png';
import desertMotelUrl from '../assets/buildings/desert_motel.png';
import desertRanchUrl from '../assets/buildings/desert_ranch.png';
import desertShackUrl from '../assets/buildings/desert_shack.png';
import desertTealUrl from '../assets/buildings/desert_teal.png';
import desertTowerUrl from '../assets/buildings/desert_tower.png';
import indCabinsUrl from '../assets/buildings/ind_cabins.png';
import indFactoryUrl from '../assets/buildings/ind_factory.png';
import indMaterialsUrl from '../assets/buildings/ind_materials.png';
import indSilosUrl from '../assets/buildings/ind_silos.png';
import indToiletsUrl from '../assets/buildings/ind_toilets.png';
import indTrailerUrl from '../assets/buildings/ind_trailer.png';
import indUnfinishedUrl from '../assets/buildings/ind_unfinished.png';
import indWarehouseUrl from '../assets/buildings/ind_warehouse.png';
import barnUrl from '../assets/buildings/house_barn.png';
import blueUrl from '../assets/buildings/house_blue.png';
import farmUrl from '../assets/buildings/house_farm.png';
import garageUrl from '../assets/buildings/house_garage.png';
import redUrl from '../assets/buildings/house_red.png';
import shedUrl from '../assets/buildings/house_shed.png';
import slateUrl from '../assets/buildings/house_slate.png';
import woodUrl from '../assets/buildings/house_wood.png';
import winterBusstop1Url from '../assets/buildings/winter_busstop_1.png';
import winterBusstop2Url from '../assets/buildings/winter_busstop_2.png';
import winterCabin1Url from '../assets/buildings/winter_cabin_1.png';
import winterCabin2Url from '../assets/buildings/winter_cabin_2.png';
import winterCabin3Url from '../assets/buildings/winter_cabin_3.png';
import winterCabin4Url from '../assets/buildings/winter_cabin_4.png';
import winterPine1Url from '../assets/buildings/winter_pine_1.png';
import winterPine2Url from '../assets/buildings/winter_pine_2.png';
import hnyCabin1Url from '../assets/buildings/hny_cabin_1.png';
import hnyCabin2Url from '../assets/buildings/hny_cabin_2.png';
import hnyCabin3Url from '../assets/buildings/hny_cabin_3.png';
import hnyCabin4Url from '../assets/buildings/hny_cabin_4.png';
import hnyGiftsUrl from '../assets/buildings/hny_gifts.png';
import hnyLampUrl from '../assets/buildings/hny_lamp.png';
import hnySnowmanUrl from '../assets/buildings/hny_snowman.png';
import hnyStallUrl from '../assets/buildings/hny_stall.png';
import hnyTree1Url from '../assets/buildings/hny_tree_1.png';
import hnyTree2Url from '../assets/buildings/hny_tree_2.png';

// Домики и декорации на обочине: пиксель-арт спрайты по темам трасс.
// Набор выбирается в levels.ts (поле buildings).
const SPRITES = {
  village: {
    house_red: redUrl,
    house_wood: woodUrl,
    house_slate: slateUrl,
    house_barn: barnUrl,
    house_shed: shedUrl,
    house_farm: farmUrl,
    house_garage: garageUrl,
    house_blue: blueUrl,
  },
  desert: {
    desert_adobe: desertAdobeUrl,
    desert_gas: desertGasUrl,
    desert_motel: desertMotelUrl,
    desert_diner: desertDinerUrl,
    desert_ranch: desertRanchUrl,
    desert_tower: desertTowerUrl,
    desert_shack: desertShackUrl,
    desert_teal: desertTealUrl,
  },
  industrial: {
    ind_cabins: indCabinsUrl,
    ind_unfinished: indUnfinishedUrl,
    ind_warehouse: indWarehouseUrl,
    ind_silos: indSilosUrl,
    ind_trailer: indTrailerUrl,
    ind_materials: indMaterialsUrl,
    ind_factory: indFactoryUrl,
    ind_toilets: indToiletsUrl,
  },
  winter: {
    winter_cabin_1: winterCabin1Url,
    winter_cabin_2: winterCabin2Url,
    winter_cabin_3: winterCabin3Url,
    winter_cabin_4: winterCabin4Url,
    winter_busstop_1: winterBusstop1Url,
    winter_busstop_2: winterBusstop2Url,
    winter_pine_1: winterPine1Url,
    winter_pine_2: winterPine2Url,
  },
  newyear: {
    hny_tree_1: hnyTree1Url,
    hny_tree_2: hnyTree2Url,
    hny_stall: hnyStallUrl,
    hny_cabin_1: hnyCabin1Url,
    hny_cabin_2: hnyCabin2Url,
    hny_cabin_3: hnyCabin3Url,
    hny_cabin_4: hnyCabin4Url,
    hny_snowman: hnySnowmanUrl,
    hny_lamp: hnyLampUrl,
    hny_gifts: hnyGiftsUrl,
  },
};

export type BuildingSet = keyof typeof SPRITES;

export function loadBuildingAssets(scene: Phaser.Scene): void {
  for (const set of Object.values(SPRITES)) {
    for (const [key, url] of Object.entries(set)) {
      if (!scene.textures.exists(key)) scene.load.image(key, url);
    }
  }
}

/** Случайный домик из набора, но не такой же, как предыдущий на этой стороне дороги. */
export function pickBuildingKey(set: BuildingSet, previous?: string): string {
  const choices = Object.keys(SPRITES[set]).filter((key) => key !== previous);
  return Phaser.Utils.Array.GetRandom(choices);
}
