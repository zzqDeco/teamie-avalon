import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

export type CamelotModelKey =
  | "excalibur"
  | "dagger"
  | "chalice"
  | "shield"
  | "knight"
  | "candleSingle"
  | "candelabra"
  | "anvilRock"
  | "gothicStatue";

const MODEL_URLS: Record<CamelotModelKey, string> = {
  excalibur: "/models/excalibur.glb",
  dagger: "/models/dagger.glb",
  chalice: "/models/chalice.glb",
  shield: "/models/shield.glb",
  knight: "/models/knight.glb",
  candleSingle: "/models/candle_single.glb",
  candelabra: "/models/candelabra.glb",
  anvilRock: "/models/anvil_rock.glb",
  gothicStatue: "/models/gothic_statue.glb",
};

export type CamelotModelLibrary = Record<CamelotModelKey, THREE.Group>;

let cachedLibraryPromise: Promise<CamelotModelLibrary> | null = null;

/**
 * Loads and caches all 9 bundled CC0 Poly Haven sculpted .glb templates once per page session.
 */
export function loadCamelotModelLibrary(): Promise<CamelotModelLibrary> {
  if (!cachedLibraryPromise) {
    const loader = new GLTFLoader();
    const keys = Object.keys(MODEL_URLS) as CamelotModelKey[];
    cachedLibraryPromise = Promise.all(
      keys.map(
        (key) =>
          new Promise<[CamelotModelKey, THREE.Group]>((resolve, reject) => {
            loader.load(
              MODEL_URLS[key],
              (gltf) => resolve([key, gltf.scene]),
              undefined,
              (err) => reject(err instanceof Error ? err : new Error(`Failed loading ${key}`)),
            );
          }),
      ),
    )
      .then((entries) => {
        const lib = {} as CamelotModelLibrary;
        for (const [k, scene] of entries) {
          lib[k] = scene;
        }
        return lib;
      })
      .catch((err) => {
        cachedLibraryPromise = null;
        throw err;
      });
  }
  return cachedLibraryPromise;
}

export interface NormalizeCloneOptions {
  targetHeight?: number;
  targetMaxDim?: number;
  rotX?: number;
  rotY?: number;
  rotZ?: number;
  pivotMode?: "bottom" | "center";
  castShadow?: boolean;
  receiveShadow?: boolean;
}

export interface MaterialLookDevOptions {
  tintHex?: number;
  tintBlend?: number;
  metalness?: number;
  roughness?: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
  envMapIntensity?: number;
  emissiveHex?: number;
  emissiveIntensity?: number;
  stripAlbedoMap?: boolean;
  opacity?: number;
  transparent?: boolean;
}

/**
 * Deep-clones a cached GLB template, orients it, scales cleanly to exact world dimensions,
 * centers X/Z (and puts bottom on Y=0 or centers Y), and applies unified PBR look-dev
 * while preserving the sculpted model's authentic baked normal, roughness, metalness, and AO maps.
 */
export function instantiateSculptedModel(
  template: THREE.Group,
  norm: NormalizeCloneOptions,
  lookDev?: MaterialLookDevOptions,
): THREE.Group {
  const wrapper = new THREE.Group();
  const clone = template.clone(true);

  if (norm.rotX) clone.rotation.x = norm.rotX;
  if (norm.rotY) clone.rotation.y = norm.rotY;
  if (norm.rotZ) clone.rotation.z = norm.rotZ;

  // Clone & harmonize materials so each instance can animate tint/emissive independently
  // while sharing underlying GPU textures & geometries cleanly.
  const clonedMaterials: THREE.MeshPhysicalMaterial[] = [];

  clone.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    node.userData.sharedGeometry = true;
    node.castShadow = norm.castShadow ?? true;
    node.receiveShadow = norm.receiveShadow ?? true;

    const upgrade = (srcMat: THREE.Material): THREE.MeshPhysicalMaterial => {
      const std = srcMat as THREE.MeshStandardMaterial;
      const phys = new THREE.MeshPhysicalMaterial({
        map: lookDev?.stripAlbedoMap ? null : (std.map ?? null),
        normalMap: std.normalMap ?? null,
        normalScale: std.normalScale ? std.normalScale.clone() : new THREE.Vector2(1, 1),
        roughnessMap: std.roughnessMap ?? null,
        metalnessMap: std.metalnessMap ?? null,
        aoMap: std.aoMap ?? null,
        aoMapIntensity: std.aoMapIntensity ?? 1.0,
        color: std.color ? std.color.clone() : new THREE.Color(0xffffff),
        metalness: lookDev?.metalness ?? std.metalness ?? 0.5,
        roughness: lookDev?.roughness ?? std.roughness ?? 0.5,
        clearcoat: lookDev?.clearcoat ?? 0,
        clearcoatRoughness: lookDev?.clearcoatRoughness ?? 0.25,
        envMapIntensity: lookDev?.envMapIntensity ?? 1.25,
        emissive: new THREE.Color(lookDev?.emissiveHex ?? 0x000000),
        emissiveIntensity: lookDev?.emissiveIntensity ?? 0,
        transparent: lookDev?.transparent ?? std.transparent ?? false,
        opacity: lookDev?.opacity ?? std.opacity ?? 1.0,
      });

      if (lookDev?.tintHex !== undefined) {
        const target = new THREE.Color(lookDev.tintHex);
        if (lookDev.stripAlbedoMap || lookDev.tintBlend === 1) {
          phys.color.copy(target);
        } else {
          phys.color.lerp(target, lookDev.tintBlend ?? 0.72);
        }
      }

      clonedMaterials.push(phys);
      return phys;
    };

    if (Array.isArray(node.material)) {
      node.material = node.material.map(upgrade);
    } else if (node.material) {
      node.material = upgrade(node.material);
    }
  });

  wrapper.add(clone);
  wrapper.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(clone);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  let scale = 1;
  if (norm.targetHeight && size.y > 1e-5) {
    scale = norm.targetHeight / size.y;
  } else if (norm.targetMaxDim) {
    const maxDim = Math.max(size.x, size.y, size.z);
    if (maxDim > 1e-5) scale = norm.targetMaxDim / maxDim;
  }

  clone.scale.multiplyScalar(scale);
  clone.position.set(
    -center.x * scale,
    norm.pivotMode === "center" ? -center.y * scale : -box.min.y * scale,
    -center.z * scale,
  );

  wrapper.userData.harmonizedMaterials = clonedMaterials;
  return wrapper;
}
