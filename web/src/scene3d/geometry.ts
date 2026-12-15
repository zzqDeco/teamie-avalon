import * as THREE from "three";
import {
  instantiateSculptedModel,
  type CamelotModelLibrary,
} from "./modelLibrary";
import {
  createAnimatedFireMaterial,
  createAstralSigilMaterial,
  createOrganicMistMaterial,
  createVolumetricBeamMaterial,
} from "./shaders";
import type { SanctumTexturePack } from "./textures";

export interface RoundTableRig {
  group: THREE.Group;
  outerRuneRing: THREE.Mesh;
  innerRuneRing: THREE.Mesh;
  runeRingMat: THREE.MeshStandardMaterial;
  tableTopMat: THREE.MeshPhysicalMaterial;
  goldMat: THREE.MeshPhysicalMaterial;
  excaliburGroup: THREE.Group;
  excaliburRuneMat: THREE.MeshStandardMaterial;
  assassinBladeGroup: THREE.Group;
  assassinBladeAuraMat: THREE.ShaderMaterial;
}

export interface QuestChaliceRig {
  questNumber: number;
  group: THREE.Group;
  chaliceModel: THREE.Group;
  chaliceMats: THREE.MeshPhysicalMaterial[];
  daggerModel: THREE.Group;
  daggerMistMat: THREE.ShaderMaterial;
  coreOrb: THREE.Mesh;
  coreMat: THREE.MeshPhysicalMaterial;
  activeRing: THREE.Mesh;
  activeRingMat: THREE.MeshStandardMaterial;
  aegisRing?: THREE.Mesh;
  baseY: number;
}

export interface RejectBrazierRig {
  index: number;
  group: THREE.Group;
  flameGroup: THREE.Group;
  flameMats: THREE.ShaderMaterial[];
  glowOrb: THREE.Mesh;
  isHammer: boolean;
}

export interface KnightPieceRig {
  seat: number;
  isEmpty: boolean;
  root: THREE.Group;
  pieceLiftGroup: THREE.Group;
  hitMesh: THREE.Mesh;
  anchorWorld: THREE.Vector3;
  baseAngle: number;
  enamelRingMat: THREE.MeshStandardMaterial;
  crownGroup: THREE.Group;
  shieldGroup: THREE.Group;
  speakerBeam: THREE.Mesh;
  speakerBeamMat: THREE.ShaderMaterial;
  speakerWave: THREE.Mesh;
  speakerWaveMat: THREE.MeshBasicMaterial;
  voteSeal: THREE.Group;
  voteSealMat: THREE.MeshPhysicalMaterial;
  visionEvilMesh: THREE.Mesh;
  visionEvilMat: THREE.ShaderMaterial;
  visionMysticMesh: THREE.Mesh;
  visionMysticMat: THREE.ShaderMaterial;
  assassinLockMesh: THREE.Mesh;
  assassinLockMat: THREE.ShaderMaterial;
  hoverAmount: number;
  targetLift: number;
}

export interface HallRig {
  group: THREE.Group;
  floorMat: THREE.MeshPhysicalMaterial;
  brazierLights: THREE.PointLight[];
  fireMaterials: THREE.ShaderMaterial[];
  godRays: THREE.Mesh[];
}

export const TABLE_RADIUS = 3.55;
export const TABLE_TOP_Y = 0.24;
export const SEAT_RING_RADIUS = 2.74;
export const QUEST_RING_RADIUS = 1.24;

function makeContactAOMesh(aoTexture: THREE.Texture, radius: number, opacity = 0.78): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 2, radius * 2),
    new THREE.MeshBasicMaterial({
      map: aoTexture,
      transparent: true,
      opacity,
      depthWrite: false,
    }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.004;
  return mesh;
}

/**
 * Builds two intersecting upright flame planes driven by our GLSL FBM fire shader
 * so the animated flame looks rich & volumetric from every camera orbit angle.
 */
function createFlameBillboards(
  width: number,
  height: number,
  isCrimson: boolean,
): { group: THREE.Group; mats: THREE.ShaderMaterial[] } {
  const group = new THREE.Group();
  const mat1 = createAnimatedFireMaterial(isCrimson);
  const mat2 = createAnimatedFireMaterial(isCrimson);
  mat2.uniforms.uSeed.value = mat1.uniforms.uSeed.value + 17.3;

  const geo = new THREE.PlaneGeometry(width, height, 4, 8);
  geo.translate(0, height * 0.45, 0);

  const p1 = new THREE.Mesh(geo, mat1);
  const p2 = new THREE.Mesh(geo, mat2);
  p2.rotation.y = Math.PI / 2;
  group.add(p1, p2);

  return { group, mats: [mat1, mat2] };
}

/**
 * Creates an organic wavy molten wax seal geometry with raised embossed stamp border.
 */
function createOrganicWaxSeal(mat: THREE.MeshPhysicalMaterial): THREE.Group {
  const g = new THREE.Group();

  const shape = new THREE.Shape();
  const lobes = 24;
  for (let i = 0; i <= lobes; i++) {
    const a = (i / lobes) * Math.PI * 2;
    const r = 0.135 + Math.sin(a * 5) * 0.014 + Math.cos(a * 3 + 0.7) * 0.01;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  const waxGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.009,
    bevelSize: 0.009,
    bevelSegments: 2,
  });
  waxGeo.rotateX(-Math.PI / 2);
  const base = new THREE.Mesh(waxGeo, mat);
  base.castShadow = true;
  base.receiveShadow = true;
  g.add(base);

  const stampRim = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.011, 10, 28), mat);
  stampRim.rotation.x = Math.PI / 2;
  stampRim.position.y = 0.028;
  g.add(stampRim);

  return g;
}

/**
 * Builds a finely sculpted Gothic Royal Fleur-de-lis Crown for the current Leader.
 */
function createGothicRoyalCrown(goldMat: THREE.Material): THREE.Group {
  const crown = new THREE.Group();

  const bandProfile = [
    new THREE.Vector2(0.145, 0),
    new THREE.Vector2(0.155, 0.025),
    new THREE.Vector2(0.148, 0.065),
    new THREE.Vector2(0.165, 0.092),
    new THREE.Vector2(0.152, 0.095),
    new THREE.Vector2(0.135, 0.02),
  ];
  const band = new THREE.Mesh(new THREE.LatheGeometry(bandProfile, 32), goldMat);
  crown.add(band);

  // Subtle crimson velvet inner cap
  const velvetMat = new THREE.MeshStandardMaterial({
    color: 0x5c1022,
    roughness: 0.92,
    metalness: 0.05,
  });
  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(0.134, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
    velvetMat,
  );
  cap.position.y = 0.035;
  crown.add(cap);

  // 8 Sculpted Gothic Trefoil Crown Arches + Faceted Jewels
  const jewelMat = new THREE.MeshPhysicalMaterial({
    color: 0xff3b5c,
    emissive: new THREE.Color(0xc8183c),
    emissiveIntensity: 0.9,
    roughness: 0.1,
    metalness: 0.1,
    clearcoat: 1.0,
  });
  const fleurShape = new THREE.Shape();
  fleurShape.moveTo(-0.024, 0);
  fleurShape.quadraticCurveTo(-0.036, 0.05, -0.018, 0.078);
  fleurShape.lineTo(0, 0.115);
  fleurShape.lineTo(0.018, 0.078);
  fleurShape.quadraticCurveTo(0.036, 0.05, 0.024, 0);
  fleurShape.closePath();

  const fleurGeo = new THREE.ExtrudeGeometry(fleurShape, {
    depth: 0.012,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
  });
  fleurGeo.center();

  const jewelGeo = new THREE.OctahedronGeometry(0.016, 0);

  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI * 2) / 8;
    const tip = new THREE.Mesh(fleurGeo, goldMat);
    tip.position.set(Math.cos(a) * 0.156, 0.13, Math.sin(a) * 0.156);
    tip.rotation.y = -a + Math.PI / 2;
    crown.add(tip);

    if (i % 2 === 0) {
      const gem = new THREE.Mesh(jewelGeo, jewelMat);
      gem.position.set(Math.cos(a) * 0.158, 0.046, Math.sin(a) * 0.158);
      crown.add(gem);
    }
  }

  return crown;
}

/**
 * Builds the multi-tier Obsidian & Burnished Gold Round Table + Real CC0 Sculpted
 * Excalibur driven into a photogrammetry Basalt Boulder + Real CC0 Shadow Assassin Blade.
 */
export function createRoundTableRig(
  models: CamelotModelLibrary,
  textures: SanctumTexturePack,
  aoTexture: THREE.Texture,
  isLight: boolean,
): RoundTableRig {
  const group = new THREE.Group();

  const goldMat = new THREE.MeshPhysicalMaterial({
    color: isLight ? 0xb88934 : 0xcfa854,
    metalness: 0.88,
    roughness: 0.3,
    clearcoat: 0.14,
    clearcoatRoughness: 0.28,
    envMapIntensity: 1.05,
  });

  const darkBronzeMat = new THREE.MeshPhysicalMaterial({
    color: isLight ? 0x6f5838 : 0x252019,
    metalness: 0.72,
    roughness: 0.46,
    envMapIntensity: 0.85,
  });

  const stoneBaseMat = new THREE.MeshStandardMaterial({
    color: isLight ? 0xd4c8b4 : 0x0e1422,
    metalness: 0.12,
    roughness: 0.74,
    envMapIntensity: 0.65,
  });

  // Velvety Satin-Honed Obsidian / Honed Marble Tabletop (crisp Sobel normals, zero white glare blobs)
  const tableTopMat = new THREE.MeshPhysicalMaterial({
    map: textures.table.albedo,
    roughnessMap: textures.table.roughness,
    normalMap: textures.table.normal,
    normalScale: new THREE.Vector2(1.05, 1.05),
    metalness: isLight ? 0.12 : 0.22,
    roughness: 0.92,
    clearcoat: isLight ? 0.06 : 0.1,
    clearcoatRoughness: 0.38,
    envMapIntensity: isLight ? 0.7 : 0.85,
  });

  // 1. Sculpted Architectural Pedestal Under-Column
  const pedestalPoints = [
    new THREE.Vector2(0.01, -1.6),
    new THREE.Vector2(2.38, -1.6),
    new THREE.Vector2(2.26, -1.38),
    new THREE.Vector2(1.52, -1.22),
    new THREE.Vector2(1.36, -0.52),
    new THREE.Vector2(1.94, -0.24),
    new THREE.Vector2(3.18, -0.05),
    new THREE.Vector2(0.01, -0.05),
  ];
  const pedestal = new THREE.Mesh(new THREE.LatheGeometry(pedestalPoints, 56), stoneBaseMat);
  pedestal.receiveShadow = true;
  pedestal.castShadow = true;
  group.add(pedestal);

  // 2. Main Round Table Slab & Double-Bevel Gold Molding
  const slabOuter = new THREE.Mesh(
    new THREE.CylinderGeometry(TABLE_RADIUS + 0.08, TABLE_RADIUS + 0.18, 0.3, 80),
    darkBronzeMat,
  );
  slabOuter.position.y = TABLE_TOP_Y - 0.16;
  slabOuter.receiveShadow = true;
  slabOuter.castShadow = true;
  group.add(slabOuter);

  const topDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(TABLE_RADIUS, TABLE_RADIUS, 0.04, 80),
    [darkBronzeMat, tableTopMat, darkBronzeMat],
  );
  topDisc.position.y = TABLE_TOP_Y - 0.01;
  topDisc.receiveShadow = true;
  group.add(topDisc);

  const outerRim = new THREE.Mesh(
    new THREE.TorusGeometry(TABLE_RADIUS + 0.055, 0.054, 18, 96),
    goldMat,
  );
  outerRim.rotation.x = Math.PI / 2;
  outerRim.position.y = TABLE_TOP_Y + 0.006;
  outerRim.castShadow = true;
  outerRim.receiveShadow = true;
  group.add(outerRim);

  const midRim = new THREE.Mesh(new THREE.TorusGeometry(1.74, 0.02, 14, 72), goldMat);
  midRim.rotation.x = Math.PI / 2;
  midRim.position.y = TABLE_TOP_Y + 0.014;
  group.add(midRim);

  // 24 Sculpted Burnished Gold Studs
  const studGeo = new THREE.OctahedronGeometry(0.042, 0);
  for (let i = 0; i < 24; i++) {
    const ang = (i * Math.PI * 2) / 24;
    const stud = new THREE.Mesh(studGeo, goldMat);
    stud.position.set(
      Math.cos(ang) * (TABLE_RADIUS + 0.06),
      TABLE_TOP_Y + 0.036,
      Math.sin(ang) * (TABLE_RADIUS + 0.06),
    );
    stud.scale.set(1, 0.52, 1);
    stud.rotation.y = -ang;
    group.add(stud);
  }

  // 3. Twin Counter-Rotating Astrolabe Rune Rings (refined jewelry glow, never blinding)
  const runeRingMat = new THREE.MeshStandardMaterial({
    color: 0xd9b15b,
    emissive: new THREE.Color(0x4a8be0),
    emissiveIntensity: 0.48,
    metalness: 0.85,
    roughness: 0.26,
    transparent: true,
    opacity: 0.72,
  });

  const outerRuneRing = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.012, 12, 72), runeRingMat);
  outerRuneRing.rotation.x = Math.PI / 2;
  outerRuneRing.position.y = TABLE_TOP_Y + 0.06;
  group.add(outerRuneRing);

  const innerRuneRing = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.009, 10, 56), runeRingMat);
  innerRuneRing.rotation.x = Math.PI / 2;
  innerRuneRing.position.y = TABLE_TOP_Y + 0.12;
  group.add(innerRuneRing);

  // 4. REAL CC0 SCULPTED HERO CENTERPIECE: Excalibur plunged into Natural Photogrammetry Boulder
  const excaliburGroup = new THREE.Group();
  excaliburGroup.position.y = TABLE_TOP_Y;

  // Grounded Contact AO shadow under the boulder
  excaliburGroup.add(makeContactAOMesh(aoTexture, 0.72, 0.85));

  // Real photogrammetry stone_01 harmonized into dark veined volcanic obsidian boulder
  const rockMesh = instantiateSculptedModel(
    models.anvilRock,
    { targetMaxDim: 1.18, rotY: 0.4, pivotMode: "bottom", castShadow: true, receiveShadow: true },
    {
      tintHex: isLight ? 0x766c60 : 0x1c2538,
      tintBlend: 0.78,
      metalness: 0.2,
      roughness: 0.72,
      envMapIntensity: 0.9,
    },
  );
  excaliburGroup.add(rockMesh);

  // Glowing arcane rune collar where steel meets stone (refined gemstone shimmer)
  const excaliburRuneMat = new THREE.MeshStandardMaterial({
    color: 0x7cb8f0,
    emissive: new THREE.Color(0x3f84db),
    emissiveIntensity: 0.78,
    roughness: 0.22,
    metalness: 0.55,
  });
  const collarRing = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.01, 10, 32), excaliburRuneMat);
  collarRing.rotation.x = Math.PI / 2;
  collarRing.position.y = 0.54;
  excaliburGroup.add(collarRing);

  // Real museum-sculpted antique_estoc sword plunged vertically blade-down into the boulder!
  const swordMesh = instantiateSculptedModel(
    models.excalibur,
    {
      targetHeight: 2.25,
      rotX: Math.PI,
      rotY: 0.35,
      pivotMode: "bottom",
      castShadow: true,
      receiveShadow: true,
    },
    {
      tintHex: 0xe6dfd0,
      tintBlend: 0.22,
      metalness: 0.88,
      roughness: 0.28,
      clearcoat: 0.18,
      clearcoatRoughness: 0.26,
      envMapIntensity: 1.1,
    },
  );
  // Plunge lower steel blade deep into the natural basalt boulder so crossguard & hilt soar overhead
  swordMesh.position.y = -0.15;
  excaliburGroup.add(swordMesh);

  group.add(excaliburGroup);

  // 5. REAL CC0 SCULPTED FLOATING ASSASSIN'S BLADE (materializes in ASSASSINATION phase)
  const assassinBladeGroup = new THREE.Group();
  assassinBladeGroup.position.set(0, TABLE_TOP_Y + 1.18, 0);
  assassinBladeGroup.visible = false;

  const floatingDagger = instantiateSculptedModel(
    models.dagger,
    {
      targetMaxDim: 1.22,
      rotX: Math.PI / 2,
      pivotMode: "center",
      castShadow: true,
      receiveShadow: false,
    },
    {
      tintHex: 0x3b1824,
      tintBlend: 0.55,
      metalness: 0.92,
      roughness: 0.2,
      emissiveHex: 0xd9183c,
      emissiveIntensity: 0.55,
      clearcoat: 0.5,
      envMapIntensity: 1.5,
    },
  );
  assassinBladeGroup.add(floatingDagger);

  const assassinBladeAuraMat = createOrganicMistMaterial(0xff294c);
  const bladeAuraPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), assassinBladeAuraMat);
  bladeAuraPlane.rotation.x = -Math.PI / 2;
  bladeAuraPlane.position.y = -0.35;
  assassinBladeGroup.add(bladeAuraPlane);

  group.add(assassinBladeGroup);

  return {
    group,
    outerRuneRing,
    innerRuneRing,
    runeRingMat,
    tableTopMat,
    goldMat,
    excaliburGroup,
    excaliburRuneMat,
    assassinBladeGroup,
    assassinBladeAuraMat,
  };
}

/**
 * Builds one of the 5 Holy Grail Quest Pedestals using the real CC0 Baroque Brass Goblet
 * (on Pending/Active/Succeeded) and real CC0 Ornate Medieval Dagger (on Failed).
 */
export function createQuestChaliceRig(
  models: CamelotModelLibrary,
  questNumber: number,
  twoFailsRequired: boolean,
  aoTexture: THREE.Texture,
  isLight: boolean,
): QuestChaliceRig {
  const group = new THREE.Group();
  const angle = -Math.PI * 0.78 + ((questNumber - 1) * (Math.PI * 1.56)) / 4;
  group.position.set(Math.cos(angle) * QUEST_RING_RADIUS, TABLE_TOP_Y, Math.sin(angle) * QUEST_RING_RADIUS);

  // Velvety Contact AO shadow grounding the quest pedestal
  group.add(makeContactAOMesh(aoTexture, 0.34, 0.75));

  const plinthMat = new THREE.MeshPhysicalMaterial({
    color: isLight ? 0xc2b49d : 0x161f33,
    metalness: 0.36,
    roughness: 0.46,
    clearcoat: 0.3,
  });
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.06, 32), plinthMat);
  plinth.position.y = 0.03;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  // Real CC0 Sculpted Engraved Brass Goblet (brass_goblet_02)
  const chaliceModel = instantiateSculptedModel(
    models.chalice,
    { targetHeight: 0.56, pivotMode: "bottom", castShadow: true, receiveShadow: true },
    {
      tintHex: 0xd9b159,
      tintBlend: 0.42,
      metalness: 0.88,
      roughness: 0.3,
      clearcoat: 0.14,
      envMapIntensity: 1.08,
    },
  );
  chaliceModel.position.y = 0.06;
  group.add(chaliceModel);
  const chaliceMats = (chaliceModel.userData.harmonizedMaterials ?? []) as THREE.MeshPhysicalMaterial[];

  // Translucent Sapphire/Gold Grail Light Core hovering inside the chalice bowl
  const coreMat = new THREE.MeshPhysicalMaterial({
    color: 0x8ccaff,
    emissive: new THREE.Color(0x4b9eff),
    emissiveIntensity: 0,
    roughness: 0.08,
    metalness: 0.1,
    transmission: 0.55,
    ior: 1.65,
    transparent: true,
    opacity: 0,
  });
  const coreOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.072, 1), coreMat);
  coreOrb.position.y = 0.55;
  group.add(coreOrb);

  // Real CC0 Sculpted Ornate Medieval Dagger plunged vertically into failed quest plinth!
  const daggerGroup = new THREE.Group();
  const daggerMesh = instantiateSculptedModel(
    models.dagger,
    { targetHeight: 0.72, rotX: Math.PI, pivotMode: "bottom", castShadow: true, receiveShadow: true },
    {
      tintHex: 0x451a24,
      tintBlend: 0.52,
      metalness: 0.9,
      roughness: 0.22,
      emissiveHex: 0xe61c42,
      emissiveIntensity: 0.48,
      envMapIntensity: 1.4,
    },
  );
  daggerMesh.position.y = -0.06;
  daggerGroup.add(daggerMesh);

  const daggerMistMat = createOrganicMistMaterial(0xff294c);
  const daggerMist = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), daggerMistMat);
  daggerMist.rotation.x = -Math.PI / 2;
  daggerMist.position.y = 0.068;
  daggerGroup.add(daggerMist);
  daggerGroup.visible = false;
  group.add(daggerGroup);

  // Active Quest Orbit Ring
  const activeRingMat = new THREE.MeshStandardMaterial({
    color: 0x7cb8ff,
    emissive: new THREE.Color(0x458ce0),
    emissiveIntensity: 0.78,
    roughness: 0.25,
    metalness: 0.6,
    transparent: true,
    opacity: 0,
  });
  const activeRing = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.011, 12, 40), activeRingMat);
  activeRing.rotation.x = Math.PI / 2;
  activeRing.position.y = 0.09;
  group.add(activeRing);

  // Quest 4 Double-Fail Protection Aegis Ring
  let aegisRing: THREE.Mesh | undefined;
  if (twoFailsRequired) {
    const aegisMat = new THREE.MeshStandardMaterial({
      color: 0xf0be5c,
      emissive: new THREE.Color(0xd9922c),
      emissiveIntensity: 0.85,
      metalness: 0.9,
      roughness: 0.2,
    });
    aegisRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.011, 10, 36), aegisMat);
    aegisRing.rotation.x = Math.PI / 2;
    aegisRing.position.y = 0.045;
    group.add(aegisRing);
  }

  return {
    questNumber,
    group,
    chaliceModel,
    chaliceMats,
    daggerModel: daggerGroup,
    daggerMistMat,
    coreOrb,
    coreMat,
    activeRing,
    activeRingMat,
    aegisRing,
    baseY: 0.06,
  };
}

/**
 * Builds one of the 5 Reject Antique Brass Candleholders along the front arc of the Round Table
 * with real GLSL animated flickering fire shaders at the wick!
 */
export function createRejectBrazierRig(
  models: CamelotModelLibrary,
  index: number,
  aoTexture: THREE.Texture,
  isLight: boolean,
): RejectBrazierRig {
  const isHammer = index === 5;
  const group = new THREE.Group();
  const angle = Math.PI * 0.34 + ((index - 1) * (Math.PI * 0.32)) / 4;
  const r = TABLE_RADIUS - 0.24;
  group.position.set(Math.cos(angle) * r, TABLE_TOP_Y, Math.sin(angle) * r);

  group.add(makeContactAOMesh(aoTexture, 0.2, 0.72));

  const candleHeight = isHammer ? 0.54 : 0.44;
  const candleHolder = instantiateSculptedModel(
    models.candleSingle,
    { targetHeight: candleHeight, pivotMode: "bottom", castShadow: true, receiveShadow: true },
    {
      tintHex: isHammer ? 0x8f333f : isLight ? 0xc29342 : 0xd4a957,
      tintBlend: isHammer ? 0.58 : 0.35,
      metalness: 0.85,
      roughness: 0.3,
      envMapIntensity: 1.35,
    },
  );
  group.add(candleHolder);

  // Real GLSL FBM Volumetric Flame positioned at the candle wick
  const flame = createFlameBillboards(isHammer ? 0.18 : 0.13, isHammer ? 0.3 : 0.22, isHammer);
  flame.group.position.y = candleHeight - 0.035;
  flame.group.visible = false;
  group.add(flame.group);

  // Tiny incandescent wick ember orb
  const glowOrb = new THREE.Mesh(
    new THREE.SphereGeometry(isHammer ? 0.028 : 0.02, 10, 10),
    new THREE.MeshBasicMaterial({
      color: isHammer ? 0xff4064 : 0xffcf70,
    }),
  );
  glowOrb.position.y = candleHeight - 0.015;
  glowOrb.visible = false;
  group.add(glowOrb);

  return {
    index,
    group,
    flameGroup: flame.group,
    flameMats: flame.mats,
    glowOrb,
    isHammer,
  };
}

/**
 * Builds a Museum-Sculpted Bronze/Alabaster Warhorse Knight Bust (horse_head.glb)
 * mounted on a beveled enamel medallion plinth + real CC0 Crusader Kite Shield (shield.glb)
 * + sculpted Gothic Royal Crown + GLSL Organic Shadow Mist & Astral Sigil.
 */
export function createKnightPieceRig(
  models: CamelotModelLibrary,
  seat: number,
  index: number,
  total: number,
  accentHex: string,
  isEmpty: boolean,
  aoTexture: THREE.Texture,
  isLight: boolean,
): KnightPieceRig {
  const root = new THREE.Group();
  const angle = -Math.PI / 2 + (2 * Math.PI * index) / Math.max(1, total);
  const x = Math.cos(angle) * SEAT_RING_RADIUS;
  const z = Math.sin(angle) * SEAT_RING_RADIUS;
  root.position.set(x, TABLE_TOP_Y, z);
  // Orient knight bust to look gracefully inward toward Excalibur at center
  root.rotation.y = Math.atan2(-x, -z);

  // Grounded Contact AO Shadow Decal
  root.add(makeContactAOMesh(aoTexture, 0.46, isEmpty ? 0.32 : 0.82));

  const pieceLiftGroup = new THREE.Group();
  root.add(pieceLiftGroup);

  const accentColor = new THREE.Color(accentHex);

  const medallionMat = new THREE.MeshPhysicalMaterial({
    color: isLight ? 0xe5dcc9 : 0x141d30,
    metalness: isLight ? 0.2 : 0.48,
    roughness: isLight ? 0.42 : 0.3,
    clearcoat: 0.48,
    clearcoatRoughness: 0.2,
    transparent: isEmpty,
    opacity: isEmpty ? 0.34 : 1.0,
  });

  const trimGoldMat = new THREE.MeshPhysicalMaterial({
    color: isLight ? 0xb58630 : 0xe0b965,
    metalness: 0.92,
    roughness: 0.2,
    clearcoat: 0.35,
    transparent: isEmpty,
    opacity: isEmpty ? 0.38 : 1.0,
  });

  // Low sculpted stepped coin plinth for the bust to rest on
  const coinBase = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.35, 0.075, 36), medallionMat);
  coinBase.position.y = 0.038;
  coinBase.castShadow = !isEmpty;
  coinBase.receiveShadow = true;
  pieceLiftGroup.add(coinBase);

  const goldBead = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.014, 10, 40), trimGoldMat);
  goldBead.rotation.x = Math.PI / 2;
  goldBead.position.y = 0.072;
  pieceLiftGroup.add(goldBead);

  // Seat-colored glowing enamel identification collar
  const enamelRingMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: isEmpty ? 0.14 : 0.52,
    metalness: 0.38,
    roughness: 0.22,
  });
  const enamelRing = new THREE.Mesh(new THREE.TorusGeometry(0.345, 0.018, 10, 40), enamelRingMat);
  enamelRing.rotation.x = Math.PI / 2;
  enamelRing.position.y = 0.032;
  pieceLiftGroup.add(enamelRing);

  // REAL MUSEUM-SCULPTED BRONZE/ALABASTER WARHORSE KNIGHT BUST (horse_head.glb)
  if (!isEmpty) {
    const horseBust = instantiateSculptedModel(
      models.knight,
      {
        targetHeight: 0.84,
        pivotMode: "bottom",
        castShadow: true,
        receiveShadow: true,
      },
      isLight
        ? {
            tintHex: 0xefe7d6,
            tintBlend: 0.88,
            stripAlbedoMap: true,
            metalness: 0.1,
            roughness: 0.42,
            clearcoat: 0.22,
            clearcoatRoughness: 0.28,
            envMapIntensity: 0.85,
          }
        : {
            tintHex: 0x8f7a58,
            tintBlend: 0.32,
            metalness: 0.78,
            roughness: 0.34,
            clearcoat: 0.14,
            clearcoatRoughness: 0.28,
            envMapIntensity: 1.15,
          },
    );
    horseBust.position.y = 0.072;
    pieceLiftGroup.add(horseBust);
  }

  // Generous invisible raycaster hit cylinder
  const hitMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.42, 1.15, 14),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  hitMesh.position.y = 0.56;
  hitMesh.userData = { seat, isEmpty };
  pieceLiftGroup.add(hitMesh);

  // Floating Sculpted Gothic Royal Crown (visible when isLeader)
  const crownGoldMat = trimGoldMat.clone();
  crownGoldMat.emissive = new THREE.Color(0xc99224);
  crownGoldMat.emissiveIntensity = 0.42;
  const crownGroup = createGothicRoyalCrown(crownGoldMat);
  crownGroup.position.y = 1.14;
  crownGroup.visible = false;
  pieceLiftGroup.add(crownGroup);

  // REAL CC0 SCULPTED CRUSADER KITE SHIELD (shield.glb) harmonized in Royal Sapphire & Gold!
  const shieldGroup = new THREE.Group();
  shieldGroup.position.set(0.32, 0.075, 0.26);
  shieldGroup.rotation.set(-0.14, 0.65, 0);
  shieldGroup.visible = false;

  const kiteShield = instantiateSculptedModel(
    models.shield,
    { targetHeight: 0.56, pivotMode: "bottom", castShadow: true, receiveShadow: true },
    {
      tintHex: 0x4b93ff,
      tintBlend: 0.64,
      metalness: 0.58,
      roughness: 0.28,
      emissiveHex: 0x2563eb,
      emissiveIntensity: 0.42,
      clearcoat: 0.48,
      envMapIntensity: 1.5,
    },
  );
  shieldGroup.add(kiteShield);
  pieceLiftGroup.add(shieldGroup);

  // Volumetric Fresnel-feathered Golden Speaker Spotlight Cone (whisper-subtle elegance) + Ripple Ring
  const speakerBeamMat = createVolumetricBeamMaterial(0xf5d68a, 0.085);
  const speakerBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.56, 3.4, 32, 1, true), speakerBeamMat);
  speakerBeam.position.y = 1.72;
  speakerBeam.visible = false;
  root.add(speakerBeam);

  const speakerWaveMat = new THREE.MeshBasicMaterial({
    color: 0xffd87a,
    transparent: true,
    opacity: 0.68,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const speakerWave = new THREE.Mesh(new THREE.RingGeometry(0.38, 0.44, 40), speakerWaveMat);
  speakerWave.rotation.x = -Math.PI / 2;
  speakerWave.position.y = 0.022;
  speakerWave.visible = false;
  root.add(speakerWave);

  // Sculpted Organic Molten Wax Vote Seal
  const voteSealMat = new THREE.MeshPhysicalMaterial({
    color: 0xdcb460,
    emissive: new THREE.Color(0x000000),
    emissiveIntensity: 0.35,
    metalness: 0.22,
    roughness: 0.32,
    clearcoat: 0.72,
    clearcoatRoughness: 0.18,
  });
  const voteSeal = createOrganicWaxSeal(voteSealMat);
  voteSeal.position.set(-0.26, 0.008, 0.34);
  voteSeal.visible = false;
  root.add(voteSeal);

  // GLSL Swirling Organic Crimson Shadow Mist (Evil Fog-of-War, strictly hidden on hideIdentity!)
  const visionEvilMat = createOrganicMistMaterial(0xff3058);
  const visionEvilMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.16, 1.16), visionEvilMat);
  visionEvilMesh.rotation.x = -Math.PI / 2;
  visionEvilMesh.position.y = 0.018;
  visionEvilMesh.visible = false;
  root.add(visionEvilMesh);

  // GLSL Orbiting Astral Twin-Star Constellation (Percival unordered Merlin candidates)
  const visionMysticMat = createAstralSigilMaterial(0xc4a1ff);
  const visionMysticMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.14, 1.14), visionMysticMat);
  visionMysticMesh.rotation.x = -Math.PI / 2;
  visionMysticMesh.position.y = 0.024;
  visionMysticMesh.visible = false;
  root.add(visionMysticMesh);

  // GLSL Assassin Crimson Lock-On Mist Ring
  const assassinLockMat = createOrganicMistMaterial(0xff1e44);
  assassinLockMat.uniforms.uOpacity.value = 0.95;
  const assassinLockMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), assassinLockMat);
  assassinLockMesh.rotation.x = -Math.PI / 2;
  assassinLockMesh.position.y = 0.028;
  assassinLockMesh.visible = false;
  root.add(assassinLockMesh);

  return {
    seat,
    isEmpty,
    root,
    pieceLiftGroup,
    hitMesh,
    anchorWorld: new THREE.Vector3(x, TABLE_TOP_Y + 0.96, z),
    baseAngle: angle,
    enamelRingMat,
    crownGroup,
    shieldGroup,
    speakerBeam,
    speakerBeamMat,
    speakerWave,
    speakerWaveMat,
    voteSeal,
    voteSealMat,
    visionEvilMesh,
    visionEvilMat,
    visionMysticMesh,
    visionMysticMat,
    assassinLockMesh,
    assassinLockMat,
    hoverAmount: 0,
    targetLift: 0,
  };
}

/**
 * Builds the Grand Gothic Cathedral Sanctum surrounding the Round Table:
 * Sobel Normal-Mapped Flagstone Floor, Clustered Gothic Columns, 4 Real CC0 3-Branch
 * Brass Candelabra with 12 GLSL Animated Flames, 2 Towering Veiled Gothic Statues,
 * and Fresnel-Feathered Cathedral God Rays.
 */
export function createGothicSanctumHall(
  models: CamelotModelLibrary,
  textures: SanctumTexturePack,
  aoTexture: THREE.Texture,
  isLight: boolean,
): HallRig {
  const group = new THREE.Group();

  const floorMat = new THREE.MeshPhysicalMaterial({
    map: textures.floor.albedo,
    roughnessMap: textures.floor.roughness,
    normalMap: textures.floor.normal,
    normalScale: new THREE.Vector2(1.0, 1.0),
    metalness: isLight ? 0.05 : 0.14,
    roughness: isLight ? 0.84 : 0.78,
    clearcoat: 0,
    envMapIntensity: isLight ? 0.55 : 0.6,
  });

  const floor = new THREE.Mesh(new THREE.CircleGeometry(24, 64), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.6;
  floor.receiveShadow = true;
  group.add(floor);

  // Stepped Stone Dais under the Round Table
  const daisMat = new THREE.MeshStandardMaterial({
    color: isLight ? 0xcfc4b0 : 0x0f1626,
    metalness: 0.22,
    roughness: 0.62,
  });
  const dais = new THREE.Mesh(new THREE.CylinderGeometry(4.48, 4.78, 0.26, 64), daisMat);
  dais.position.y = -1.47;
  dais.receiveShadow = true;
  group.add(dais);

  const daisRimMat = new THREE.MeshPhysicalMaterial({
    color: isLight ? 0xa97f32 : 0xcfa44e,
    metalness: 0.88,
    roughness: 0.26,
    clearcoat: 0.3,
  });
  const daisRim = new THREE.Mesh(new THREE.TorusGeometry(4.48, 0.032, 12, 72), daisRimMat);
  daisRim.rotation.x = Math.PI / 2;
  daisRim.position.y = -1.34;
  group.add(daisRim);

  // 6 Clustered Gothic Cathedral Columns (central core + 4 engaged colonnettes + carved base & capital)
  const pillarMat = new THREE.MeshStandardMaterial({
    color: isLight ? 0xd5cab8 : 0x111828,
    metalness: 0.14,
    roughness: 0.74,
  });

  for (let i = 0; i < 6; i++) {
    const ang = (i * Math.PI * 2) / 6 + Math.PI / 6;
    const dist = 8.8;
    const px = Math.cos(ang) * dist;
    const pz = Math.sin(ang) * dist;

    const colGroup = new THREE.Group();
    colGroup.position.set(px, -1.6, pz);

    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 11.5, 16), pillarMat);
    core.position.y = 5.75;
    colGroup.add(core);

    // 4 Engaged Gothic Colonnettes around the shaft
    for (let c = 0; c < 4; c++) {
      const ca = (c * Math.PI) / 2 + ang;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.15, 11.2, 12), pillarMat);
      shaft.position.set(Math.cos(ca) * 0.44, 5.6, Math.sin(ca) * 0.44);
      colGroup.add(shaft);
    }

    const basePlinth = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.88, 0.65, 8), pillarMat);
    basePlinth.position.y = 0.32;
    colGroup.add(basePlinth);

    const capitalBand = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.05, 10, 24), daisRimMat);
    capitalBand.rotation.x = Math.PI / 2;
    capitalBand.position.y = 3.8;
    colGroup.add(capitalBand);

    group.add(colGroup);
  }

  // 4 Real CC0 3-Branch Antique Brass Candelabra standing on stone pedestals around the dais
  const brazierLights: THREE.PointLight[] = [];
  const fireMaterials: THREE.ShaderMaterial[] = [];
  const candAngles = [-Math.PI * 0.76, -Math.PI * 0.24, Math.PI * 0.24, Math.PI * 0.76];

  for (const ang of candAngles) {
    const dist = 5.35;
    const cx = Math.cos(ang) * dist;
    const cz = Math.sin(ang) * dist;

    const standGroup = new THREE.Group();
    standGroup.position.set(cx, -1.6, cz);
    standGroup.rotation.y = Math.atan2(-cx, -cz);

    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 1.55, 12), pillarMat);
    ped.position.y = 0.775;
    ped.castShadow = true;
    ped.receiveShadow = true;
    standGroup.add(ped);

    const pedTop = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.32, 0.1, 12), daisRimMat);
    pedTop.position.y = 1.58;
    standGroup.add(pedTop);

    const candHeight = 1.42;
    const candModel = instantiateSculptedModel(
      models.candelabra,
      { targetHeight: candHeight, pivotMode: "bottom", castShadow: true, receiveShadow: true },
      {
        tintHex: isLight ? 0xb58939 : 0xdcb460,
        tintBlend: 0.4,
        metalness: 0.88,
        roughness: 0.28,
        envMapIntensity: 1.35,
      },
    );
    candModel.position.y = 1.63;
    standGroup.add(candModel);

    // 3 live GLSL animated flames perched dead-center on the 3 candle wicks!
    const flameOffsets: [number, number][] = [
      [-0.5, candHeight - 0.1],
      [0, candHeight + 0.01],
      [0.5, candHeight - 0.1],
    ];
    for (const [fx, fy] of flameOffsets) {
      const fl = createFlameBillboards(0.22, 0.36, false);
      fl.group.position.set(fx, 1.63 + fy, 0);
      standGroup.add(fl.group);
      fireMaterials.push(...fl.mats);
    }

    // Localized warm candlelight only around each corner candelabrum (zero muddy table spill!)
    const light = new THREE.PointLight(0xffb46b, isLight ? 1.1 : 2.6, 5.4, 2.2);
    light.position.set(0, 1.63 + candHeight + 0.3, 0);
    standGroup.add(light);
    brazierLights.push(light);

    group.add(standGroup);
  }

  // 2 Towering Veiled Gothic Stone Statues flanking the misty rear cathedral arch!
  for (const side of [-1, 1]) {
    const statueWrap = new THREE.Group();
    statueWrap.position.set(side * 4.5, -1.6, -6.5);
    statueWrap.rotation.y = side * -0.35;
    statueWrap.add(makeContactAOMesh(aoTexture, 1.4, 0.65));

    const statue = instantiateSculptedModel(
      models.gothicStatue,
      { targetHeight: 4.85, pivotMode: "bottom", castShadow: false, receiveShadow: true },
      {
        tintHex: isLight ? 0xcfc5b3 : 0x263147,
        tintBlend: 0.74,
        metalness: 0.18,
        roughness: 0.72,
        envMapIntensity: 0.9,
      },
    );
    statueWrap.add(statue);
    group.add(statueWrap);
  }

  // Subtle Atmospheric Cathedral God-Ray Light Shafts (whisper-clean depth)
  const godRays: THREE.Mesh[] = [];
  const rayConfigs: { pos: [number, number, number]; rot: [number, number, number]; color: number }[] = [
    { pos: [-2.8, 5.2, -3.5], rot: [0.28, 0.2, -0.32], color: isLight ? 0xe5b864 : 0x6ea6f5 },
    { pos: [2.6, 5.4, -3.9], rot: [0.25, -0.2, 0.3], color: isLight ? 0xf2ce88 : 0xdcb872 },
  ];
  for (const cfg of rayConfigs) {
    const rayMat = createVolumetricBeamMaterial(cfg.color, isLight ? 0.025 : 0.036);
    const ray = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 2.45, 11.5, 28, 1, true), rayMat);
    ray.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
    ray.rotation.set(cfg.rot[0], cfg.rot[1], cfg.rot[2]);
    group.add(ray);
    godRays.push(ray);
  }

  return {
    group,
    floorMat,
    brazierLights,
    fireMaterials,
    godRays,
  };
}
