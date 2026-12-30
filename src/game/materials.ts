/**
 * 공용 머티리얼 세트 (PBR: MeshStandardMaterial 중심)
 */
import * as THREE from "three";
import {
  apronConcreteTexture,
  asphaltTexture,
  cardboardTexture,
  concreteFloorTexture,
  corrugatedWallTexture,
  grassTexture,
  hazardStripeTexture,
  hazardZoneTexture,
  metalPanelTexture,
  monitorTexture,
  productBoxTexture,
  shutterTexture,
  vendingTexture,
  walkwayTexture,
  whiteboardTexture,
} from "./textures";

export interface Mats {
  floor: THREE.MeshStandardMaterial;
  apron: THREE.MeshStandardMaterial;
  asphalt: THREE.MeshStandardMaterial;
  asphaltParking: THREE.MeshStandardMaterial;
  grass: THREE.MeshStandardMaterial;
  walkwayH: THREE.MeshStandardMaterial;
  walkwayV: THREE.MeshStandardMaterial;
  hazardZone: THREE.MeshStandardMaterial;
  hazardStripe: THREE.MeshStandardMaterial;
  wallInner: THREE.MeshStandardMaterial;
  wallOuter: THREE.MeshStandardMaterial;
  roof: THREE.MeshStandardMaterial;
  column: THREE.MeshStandardMaterial;
  truss: THREE.MeshStandardMaterial;
  darkMetal: THREE.MeshStandardMaterial;
  steel: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial;
  woodDark: THREE.MeshStandardMaterial;
  cardboard: THREE.MeshStandardMaterial;
  productBox: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  glassDark: THREE.MeshStandardMaterial;
  alu: THREE.MeshStandardMaterial;
  machineBlue: THREE.MeshStandardMaterial;
  machineWhite: THREE.MeshStandardMaterial;
  machineOrange: THREE.MeshStandardMaterial;
  machinePanel: THREE.MeshStandardMaterial;
  shutter: THREE.MeshStandardMaterial;
  yellowPaint: THREE.MeshStandardMaterial;
  whitePaint: THREE.MeshStandardMaterial;
  redPaint: THREE.MeshStandardMaterial;
  screen: THREE.MeshStandardMaterial;
  vending: THREE.MeshStandardMaterial;
  whiteboard: THREE.MeshStandardMaterial;
  concreteBlock: THREE.MeshStandardMaterial;
  skin: THREE.MeshStandardMaterial;
  workwear: THREE.MeshStandardMaterial;
  hiVis: THREE.MeshStandardMaterial;
  hardHat: THREE.MeshStandardMaterial;
  boot: THREE.MeshStandardMaterial;
}

const std = (p: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial(p);

export function createMats(): Mats {
  const floorMap = concreteFloorTexture([6, 4]);
  const apronMap = apronConcreteTexture([5, 2.3]);
  const asphaltMap = asphaltTexture([18, 2]);
  const asphaltParkMap = asphaltTexture([2, 2]);
  const grassMap = grassTexture([70, 70]);

  const hazardZoneMap = hazardZoneTexture();
  const hazardStripeMap = hazardStripeTexture([3, 1]);

  return {
    floor: std({ map: floorMap, roughness: 0.42, metalness: 0.08, color: 0xffffff }),
    apron: std({ map: apronMap, roughness: 0.82, metalness: 0.02 }),
    asphalt: std({ map: asphaltMap, roughness: 0.92, metalness: 0.0 }),
    asphaltParking: std({ map: asphaltParkMap, roughness: 0.92, metalness: 0.0 }),
    grass: std({ map: grassMap, roughness: 1.0, metalness: 0.0 }),
    walkwayH: std({ map: walkwayTexture([10.5, 1], false), roughness: 0.5, metalness: 0.05, transparent: true, depthWrite: false }),
    walkwayV: std({ map: walkwayTexture([1, 6], true), roughness: 0.5, metalness: 0.05, transparent: true, depthWrite: false }),
    hazardZone: std({
      map: hazardZoneMap,
      roughness: 0.6,
      metalness: 0.0,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    hazardStripe: std({ map: hazardStripeMap, roughness: 0.62, metalness: 0.12 }),
    wallInner: std({ map: corrugatedWallTexture([8, 2], "inner"), roughness: 0.55, metalness: 0.3 }),
    wallOuter: std({ map: corrugatedWallTexture([8, 2], "outer"), roughness: 0.5, metalness: 0.35 }),
    roof: std({ color: 0x4b5560, roughness: 0.6, metalness: 0.4 }),
    column: std({ color: 0x4f5f70, roughness: 0.5, metalness: 0.55 }),
    truss: std({ color: 0x47535f, roughness: 0.55, metalness: 0.55 }),
    darkMetal: std({ color: 0x262c33, roughness: 0.55, metalness: 0.6 }),
    steel: std({ color: 0x9aa5ae, roughness: 0.38, metalness: 0.75 }),
    rubber: std({ color: 0x15181c, roughness: 0.95, metalness: 0.0 }),
    wood: std({ color: 0xb3854f, roughness: 0.78, metalness: 0.0 }),
    woodDark: std({ color: 0x7a5a36, roughness: 0.8, metalness: 0.0 }),
    cardboard: std({ map: cardboardTexture([1, 1]), roughness: 0.88, metalness: 0.0 }),
    productBox: std({ map: productBoxTexture(), roughness: 0.7, metalness: 0.02 }),
    glass: std({ color: 0xaed6ea, roughness: 0.06, metalness: 0.15, transparent: true, opacity: 0.26, depthWrite: false, side: THREE.DoubleSide }),
    glassDark: std({ color: 0x16222e, roughness: 0.12, metalness: 0.65, transparent: true, opacity: 0.88 }),
    alu: std({ color: 0xc8cfd6, roughness: 0.35, metalness: 0.7 }),
    machineBlue: std({ color: 0x2e5b8c, roughness: 0.45, metalness: 0.35 }),
    machineWhite: std({ map: metalPanelTexture([2, 1], "#e3e8ec"), roughness: 0.42, metalness: 0.3 }),
    machineOrange: std({ color: 0xe07a1f, roughness: 0.5, metalness: 0.25 }),
    machinePanel: std({ map: metalPanelTexture([1, 1], "#2c5b8f"), roughness: 0.48, metalness: 0.35 }),
    shutter: std({ map: shutterTexture([1, 5]), roughness: 0.5, metalness: 0.45 }),
    yellowPaint: std({ color: 0xf2bf2c, roughness: 0.55, metalness: 0.15 }),
    whitePaint: std({ color: 0xe9edf0, roughness: 0.6, metalness: 0.1 }),
    redPaint: std({ color: 0xc8202a, roughness: 0.5, metalness: 0.2 }),
    screen: std({ map: monitorTexture(), emissive: 0xffffff, emissiveMap: monitorTexture(), emissiveIntensity: 0.85, roughness: 0.3, metalness: 0.1 }),
    vending: std({ map: vendingTexture(), emissive: 0xffffff, emissiveMap: vendingTexture(), emissiveIntensity: 0.45, roughness: 0.45, metalness: 0.2 }),
    whiteboard: std({ map: whiteboardTexture(), roughness: 0.5, metalness: 0.05 }),
    concreteBlock: std({ color: 0x8d9499, roughness: 0.9, metalness: 0.0 }),
    skin: std({ color: 0xe4b48c, roughness: 0.8, metalness: 0.0 }),
    workwear: std({ color: 0x1f3d63, roughness: 0.82, metalness: 0.0 }),
    hiVis: std({ color: 0xc9f03a, emissive: 0x9fc218, emissiveIntensity: 0.55, roughness: 0.6, metalness: 0.0 }),
    hardHat: std({ color: 0xf6c71c, roughness: 0.35, metalness: 0.1 }),
    boot: std({ color: 0x1c1f23, roughness: 0.85, metalness: 0.0 }),
  };
}
