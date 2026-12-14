import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import type { PlayerView } from "../types";
import {
  createGothicSanctumHall,
  createKnightPieceRig,
  createQuestChaliceRig,
  createRejectBrazierRig,
  createRoundTableRig,
  TABLE_TOP_Y,
  type HallRig,
  type KnightPieceRig,
  type QuestChaliceRig,
  type RejectBrazierRig,
  type RoundTableRig,
} from "./geometry";
import type { CamelotModelLibrary } from "./modelLibrary";
import { createContactAOTexture, createManaRibbonMaterial } from "./shaders";
import {
  createCamelotEnvironment,
  createSanctumTexturePack,
  type SanctumTexturePack,
} from "./textures";

export type CameraPreset = "standard" | "tactical" | "dramatic";

export interface SeatProjection {
  seat: number;
  xPx: number;
  yPx: number;
  visible: boolean;
  depthScale: number;
}

export interface SceneStateSnapshot {
  view: PlayerView;
  selectedTeam: number[];
  assassinTarget: number;
  hideIdentity: boolean;
  canPickTeam: boolean;
  canPickAssassin: boolean;
  isLight: boolean;
  seatColors: string[];
}

export interface CamelotEngineCallbacks {
  onSeatClick: (seat: number) => void;
  onSeatHoverChange?: (seat: number | null) => void;
  onProjectSeats?: (projections: SeatProjection[]) => void;
  onContextLost?: () => void;
}

const CAMERA_PRESETS: Record<CameraPreset, { pos: THREE.Vector3; target: THREE.Vector3 }> = {
  standard: {
    pos: new THREE.Vector3(0, 6.45, 8.15),
    target: new THREE.Vector3(0, 0.35, 0.08),
  },
  tactical: {
    pos: new THREE.Vector3(0, 10.25, 2.45),
    target: new THREE.Vector3(0, 0.2, 0.05),
  },
  dramatic: {
    pos: new THREE.Vector3(1.15, 3.45, 6.25),
    target: new THREE.Vector3(0, 0.85, -0.05),
  },
};

function disposeObject3D(obj: THREE.Object3D): void {
  obj.traverse((node) => {
    if (node instanceof THREE.Mesh || node instanceof THREE.Points || node instanceof THREE.Line) {
      if (!node.userData?.sharedGeometry) {
        node.geometry?.dispose();
      }
      const mat = node.material;
      if (Array.isArray(mat)) {
        for (const m of mat) m.dispose();
      } else if (mat) {
        mat.dispose();
      }
    }
  });
}

export class CamelotSceneEngine {
  private readonly container: HTMLElement;
  private readonly models: CamelotModelLibrary;
  private readonly callbacks: CamelotEngineCallbacks;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly composer: EffectComposer;
  private readonly composerTarget: THREE.WebGLRenderTarget;
  private readonly bloomPass: UnrealBloomPass;

  private textures: SanctumTexturePack;
  private readonly aoTexture: THREE.CanvasTexture;
  private envMap: THREE.Texture;
  private tableRig: RoundTableRig;
  private hallRig: HallRig;
  private questRigs: QuestChaliceRig[] = [];
  private brazierRigs: RejectBrazierRig[] = [];

  private readonly seatsGroup = new THREE.Group();
  private readonly arcsGroup = new THREE.Group();
  private knightRigs: KnightPieceRig[] = [];
  private seatTopologyKey = "";
  private arcSignature = "";
  private arcMaterials: THREE.ShaderMaterial[] = [];

  // Lighting rig
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly centerPointLight: THREE.PointLight;
  private readonly speakerSpotLight: THREE.SpotLight;

  // Floating atmospheric cathedral dust motes / embers (refined & sparse for crystal-clear air)
  private readonly particles: THREE.Points;
  private readonly particleMat: THREE.PointsMaterial;
  private readonly particleBasePositions: Float32Array;
  private readonly particleSpeeds: Float32Array;
  private readonly particleCount = 78;

  // Raycasting & interactive pointer state
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2(-99, -99);
  private hoveredSeat: number | null = null;
  private pointerDownPos = { x: 0, y: 0 };

  // Camera smooth transition state
  private targetCamPos: THREE.Vector3 | null = null;
  private targetLookAt: THREE.Vector3 | null = null;
  private userDragging = false;
  private lastPhase = "";

  // Lifecycle & state
  private snapshot: SceneStateSnapshot | null = null;
  private isLightTheme: boolean;
  private rafId = 0;
  private lastFrameMs = 0;
  private elapsedSec = 0;
  private disposed = false;
  private width = 1;
  private height = 1;

  private readonly resizeObserver: ResizeObserver;
  private readonly tempVec = new THREE.Vector3();
  private readonly tempTarget = new THREE.Vector3();

  constructor(
    container: HTMLElement,
    models: CamelotModelLibrary,
    initialLight: boolean,
    callbacks: CamelotEngineCallbacks,
  ) {
    this.container = container;
    this.models = models;
    this.isLightTheme = initialLight;
    this.callbacks = callbacks;

    const rect = container.getBoundingClientRect();
    this.width = Math.max(2, Math.floor(rect.width || 640));
    this.height = Math.max(2, Math.floor(rect.height || 480));

    // 1. High-End WebGL Renderer (ACES Filmic + sRGB + PCFSoft Shadows)
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
      alpha: false,
    });
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.width, this.height, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = initialLight ? 0.84 : 0.96;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = this.renderer.domElement;
    canvas.className = "av-stage3d-canvas";
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.display = "block";
    container.appendChild(canvas);

    // 2. Scene, Fog, Contact AO & Procedural HDR IBL Environment
    this.scene = new THREE.Scene();
    const bgHex = initialLight ? 0xd9cebc : 0x060912;
    this.scene.background = new THREE.Color(bgHex);
    this.scene.fog = new THREE.FogExp2(bgHex, initialLight ? 0.018 : 0.036);

    this.textures = createSanctumTexturePack(initialLight);
    this.aoTexture = createContactAOTexture();
    this.envMap = createCamelotEnvironment(this.renderer, initialLight);
    this.scene.environment = this.envMap;

    // 3. Camera & Damped Orbit Controls
    this.camera = new THREE.PerspectiveCamera(40, this.width / this.height, 0.2, 65);
    this.camera.position.copy(CAMERA_PRESETS.standard.pos);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.copy(CAMERA_PRESETS.standard.target);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.enablePan = false;
    this.controls.minPolarAngle = 0.3;
    this.controls.maxPolarAngle = 1.22;
    this.controls.minDistance = 5.2;
    this.controls.maxDistance = 14.8;
    this.controls.rotateSpeed = 0.65;
    this.controls.zoomSpeed = 0.8;
    this.controls.addEventListener("start", this.handleOrbitStart);
    this.controls.addEventListener("end", this.handleOrbitEnd);
    this.controls.update();

    // 4. Disciplined Studio Chiaroscuro Lighting Rig (crisp highlights, rich velvety shadows, zero muddy wash)
    this.hemiLight = new THREE.HemisphereLight(
      initialLight ? 0xfff5e4 : 0x89a8d8,
      initialLight ? 0x725b3d : 0x0c101b,
      initialLight ? 0.56 : 0.36,
    );
    this.scene.add(this.hemiLight);

    // Angled side-back key so specular reflections graze silhouettes instead of blasting glare onto the tabletop
    this.keyLight = new THREE.DirectionalLight(
      initialLight ? 0xfff2da : 0xe4ecfa,
      initialLight ? 1.32 : 1.18,
    );
    this.keyLight.position.set(7.2, 10.8, 2.2);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 28;
    this.keyLight.shadow.camera.left = -6.0;
    this.keyLight.shadow.camera.right = 6.0;
    this.keyLight.shadow.camera.top = 6.0;
    this.keyLight.shadow.camera.bottom = -6.0;
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);

    // Cool subtle moonlight rim carving rear statues & warhorse manes cleanly
    this.rimLight = new THREE.DirectionalLight(
      initialLight ? 0xb5cff2 : 0x8fb5eb,
      initialLight ? 0.45 : 0.62,
    );
    this.rimLight.position.set(-7.5, 5.8, -7.5);
    this.scene.add(this.rimLight);

    // Whisper-soft center accent right on Excalibur & basalt boulder (never bleaches the table)
    this.centerPointLight = new THREE.PointLight(0x63a6ff, initialLight ? 0.55 : 1.75, 4.8, 2.0);
    this.centerPointLight.position.set(0, TABLE_TOP_Y + 1.45, 0);
    this.scene.add(this.centerPointLight);

    // Tight refined Speaker Spotlight
    this.speakerSpotLight = new THREE.SpotLight(0xffe09c, 0, 9.5, Math.PI / 11, 0.92, 1.8);
    this.speakerSpotLight.position.set(0, 6.2, 0);
    this.scene.add(this.speakerSpotLight);
    this.scene.add(this.speakerSpotLight.target);

    // 5. Build Hero Architecture from Real CC0 Sculpted GLB Models
    this.hallRig = createGothicSanctumHall(this.models, this.textures, this.aoTexture, initialLight);
    this.scene.add(this.hallRig.group);

    this.tableRig = createRoundTableRig(this.models, this.textures, this.aoTexture, initialLight);
    this.scene.add(this.tableRig.group);

    for (let q = 1; q <= 5; q++) {
      const rig = createQuestChaliceRig(this.models, q, q === 4, this.aoTexture, initialLight);
      this.questRigs.push(rig);
      this.scene.add(rig.group);
    }

    for (let idx = 1; idx <= 5; idx++) {
      const bRig = createRejectBrazierRig(this.models, idx, this.aoTexture, initialLight);
      this.brazierRigs.push(bRig);
      this.scene.add(bRig.group);
    }

    this.scene.add(this.seatsGroup);
    this.scene.add(this.arcsGroup);

    // 6. Floating Cathedral Dust Motes / Embers
    const posArr = new Float32Array(this.particleCount * 3);
    this.particleBasePositions = new Float32Array(this.particleCount * 3);
    this.particleSpeeds = new Float32Array(this.particleCount);
    for (let i = 0; i < this.particleCount; i++) {
      const r = 0.8 + Math.random() * 6.4;
      const a = Math.random() * Math.PI * 2;
      const y = -0.6 + Math.random() * 5.8;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      posArr[i * 3] = x;
      posArr[i * 3 + 1] = y;
      posArr[i * 3 + 2] = z;
      this.particleBasePositions[i * 3] = x;
      this.particleBasePositions[i * 3 + 1] = y;
      this.particleBasePositions[i * 3 + 2] = z;
      this.particleSpeeds[i] = 0.25 + Math.random() * 0.62;
    }
    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute("position", new THREE.BufferAttribute(posArr, 3));
    this.particleMat = new THREE.PointsMaterial({
      size: 0.085,
      map: this.textures.glowSprite,
      color: new THREE.Color(initialLight ? 0x9b6e22 : 0xe5c47a),
      transparent: true,
      opacity: initialLight ? 0.25 : 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.particles = new THREE.Points(particleGeo, this.particleMat);
    this.scene.add(this.particles);

    // 7. 4x MSAA HalfFloat HDR Post-Processing Pipeline (surgical high-threshold micro-bloom, zero haze!)
    this.composerTarget = new THREE.WebGLRenderTarget(
      Math.max(2, Math.floor(this.width * dpr)),
      Math.max(2, Math.floor(this.height * dpr)),
      {
        type: THREE.HalfFloatType,
        samples: this.renderer.capabilities.isWebGL2 ? 4 : 0,
      },
    );
    this.composer = new EffectComposer(this.renderer, this.composerTarget);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(this.width, this.height);
    const renderPass = new RenderPass(this.scene, this.camera);
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(this.width, this.height),
      initialLight ? 0.06 : 0.16,
      0.34,
      initialLight ? 1.28 : 1.18,
    );
    const outputPass = new OutputPass();
    this.composer.addPass(renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(outputPass);

    // 8. Listeners & ResizeObserver
    canvas.addEventListener("pointermove", this.handlePointerMove);
    canvas.addEventListener("pointerdown", this.handlePointerDown);
    canvas.addEventListener("pointerup", this.handlePointerUp);
    canvas.addEventListener("pointerleave", this.handlePointerLeave);
    canvas.addEventListener("webglcontextlost", this.handleContextLost);
    document.addEventListener("visibilitychange", this.handleVisibilityChange);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.lastFrameMs = performance.now();
    this.startLoop();
  }

  public setCameraPreset(preset: CameraPreset): void {
    const cfg = CAMERA_PRESETS[preset];
    this.targetCamPos = cfg.pos.clone();
    this.targetLookAt = cfg.target.clone();
  }

  public updateState(next: SceneStateSnapshot): void {
    if (this.disposed) return;

    const themeChanged = next.isLight !== this.isLightTheme;
    this.snapshot = next;

    if (themeChanged) {
      this.applyTheme(next.isLight);
    }

    this.syncSeats(next);
    this.syncQuests(next);
    this.syncRejectBraziers(next);
    this.syncPhaseMood(next);
    this.syncEnergyArcs(next);
  }

  private applyTheme(isLight: boolean): void {
    this.isLightTheme = isLight;

    const oldTextures = this.textures;
    const oldEnv = this.envMap;

    this.textures = createSanctumTexturePack(isLight);
    this.envMap = createCamelotEnvironment(this.renderer, isLight);
    this.scene.environment = this.envMap;

    const bgColor = isLight ? 0xd9cebc : 0x060912;
    this.scene.background = new THREE.Color(bgColor);
    this.scene.fog = new THREE.FogExp2(bgColor, isLight ? 0.018 : 0.036);

    this.renderer.toneMappingExposure = isLight ? 0.84 : 0.96;
    this.bloomPass.strength = isLight ? 0.06 : 0.16;
    this.bloomPass.threshold = isLight ? 1.28 : 1.18;

    this.tableRig.tableTopMat.map = this.textures.table.albedo;
    this.tableRig.tableTopMat.roughnessMap = this.textures.table.roughness;
    this.tableRig.tableTopMat.normalMap = this.textures.table.normal;
    this.tableRig.tableTopMat.metalness = isLight ? 0.12 : 0.22;
    this.tableRig.tableTopMat.clearcoat = isLight ? 0.06 : 0.1;
    this.tableRig.tableTopMat.needsUpdate = true;

    this.hallRig.floorMat.map = this.textures.floor.albedo;
    this.hallRig.floorMat.roughnessMap = this.textures.floor.roughness;
    this.hallRig.floorMat.normalMap = this.textures.floor.normal;
    this.hallRig.floorMat.needsUpdate = true;

    this.hemiLight.color.setHex(isLight ? 0xfff5e4 : 0x89a8d8);
    this.hemiLight.groundColor.setHex(isLight ? 0x725b3d : 0x0c101b);
    this.hemiLight.intensity = isLight ? 0.56 : 0.36;

    this.keyLight.color.setHex(isLight ? 0xfff2da : 0xe4ecfa);
    this.keyLight.intensity = isLight ? 1.32 : 1.18;

    this.rimLight.color.setHex(isLight ? 0xb5cff2 : 0x8fb5eb);
    this.rimLight.intensity = isLight ? 0.45 : 0.62;

    for (const light of this.hallRig.brazierLights) {
      light.intensity = isLight ? 1.1 : 2.6;
    }

    for (const ray of this.hallRig.godRays) {
      const mat = ray.material as THREE.ShaderMaterial;
      if (mat.uniforms?.uOpacity) {
        mat.uniforms.uOpacity.value = isLight ? 0.025 : 0.036;
      }
      if (mat.uniforms?.uColor) {
        mat.uniforms.uColor.value.setHex(isLight ? 0xe5b864 : 0x6ea6f5);
      }
    }

    this.particleMat.map = this.textures.glowSprite;
    this.particleMat.opacity = isLight ? 0.25 : 0.36;
    this.particleMat.needsUpdate = true;

    // Force seat look-dev refresh (Obsidian-Bronze vs Alabaster-Ivory Warhorse Busts)
    this.seatTopologyKey = "";

    oldTextures.dispose();
    oldEnv.dispose();
  }

  private syncSeats(snap: SceneStateSnapshot): void {
    const { view, selectedTeam, assassinTarget, hideIdentity, canPickTeam, canPickAssassin } = snap;
    const totalSlots =
      view.phase === "LOBBY"
        ? Math.max(5, view.targetPlayerCount, view.seats.length)
        : Math.max(1, view.seats.length);

    const topoKey = `${totalSlots}|${view.seats.map((s) => s.seat).join(",")}|${snap.isLight ? "L" : "D"}`;

    if (topoKey !== this.seatTopologyKey) {
      this.seatTopologyKey = topoKey;
      for (const rig of this.knightRigs) {
        this.seatsGroup.remove(rig.root);
        disposeObject3D(rig.root);
      }
      this.knightRigs = [];

      view.seats.forEach((s, idx) => {
        const accent = snap.seatColors[(s.seat - 1) % snap.seatColors.length] || "#2f68c4";
        const rig = createKnightPieceRig(
          this.models,
          s.seat,
          idx,
          totalSlots,
          accent,
          false,
          this.aoTexture,
          snap.isLight,
        );
        this.knightRigs.push(rig);
        this.seatsGroup.add(rig.root);
      });

      const emptyCount = view.phase === "LOBBY" ? Math.max(0, totalSlots - view.seats.length) : 0;
      for (let i = 0; i < emptyCount; i++) {
        const ringIdx = view.seats.length + i;
        const rig = createKnightPieceRig(
          this.models,
          ringIdx + 1,
          ringIdx,
          totalSlots,
          "#887654",
          true,
          this.aoTexture,
          snap.isLight,
        );
        this.knightRigs.push(rig);
        this.seatsGroup.add(rig.root);
      }
    }

    const visibleEvil = snap.view.you.privateVision?.visibleEvilSeats ?? [];
    const merlinCandidates = snap.view.you.privateVision?.merlinCandidateSeats ?? [];
    const evilAllies = snap.view.you.privateVision?.evilTeammateSeats ?? [];
    const showVision = !hideIdentity && view.phase !== "GAME_OVER";

    let speakerWorldPos: THREE.Vector3 | null = null;

    for (const rig of this.knightRigs) {
      if (rig.isEmpty) continue;
      const seatData = view.seats.find((s) => s.seat === rig.seat);
      if (!seatData) continue;

      const isPickedTeam = canPickTeam && selectedTeam.includes(seatData.seat);
      const isOnTeam = seatData.onProposedTeam || isPickedTeam;
      const isPickedAssassin = canPickAssassin && assassinTarget === seatData.seat;

      rig.crownGroup.visible = seatData.isLeader;
      rig.shieldGroup.visible = isOnTeam;
      rig.speakerBeam.visible = seatData.isCurrentSpeaker;
      rig.speakerWave.visible = seatData.isCurrentSpeaker;
      rig.assassinLockMesh.visible = isPickedAssassin;

      if (seatData.isCurrentSpeaker) {
        speakerWorldPos = rig.root.position;
      }

      // Organic Molten Wax Vote Seal visualization
      if (view.phase === "TEAM_VOTE" && seatData.hasVotedTeam) {
        rig.voteSeal.visible = true;
        rig.voteSealMat.color.setHex(0xdcb460);
        rig.voteSealMat.emissive.setHex(0xb88628);
        rig.voteSealMat.emissiveIntensity = 0.4;
      } else if (
        seatData.lastPublicVote !== undefined &&
        view.phase !== "TEAM_VOTE" &&
        view.phase !== "LOBBY"
      ) {
        rig.voteSeal.visible = true;
        if (seatData.lastPublicVote) {
          rig.voteSealMat.color.setHex(0xe8f0ff);
          rig.voteSealMat.emissive.setHex(0x3a82f6);
          rig.voteSealMat.emissiveIntensity = 0.42;
        } else {
          rig.voteSealMat.color.setHex(0x32121b);
          rig.voteSealMat.emissive.setHex(0xd92648);
          rig.voteSealMat.emissiveIntensity = 0.55;
        }
      } else {
        rig.voteSeal.visible = false;
      }

      // Strict Fog-of-War GLSL swirling organic shadow mist & astral constellation
      const isSeenEvil = showVision && visibleEvil.includes(seatData.seat);
      const isEvilAlly =
        showVision && evilAllies.includes(seatData.seat) && seatData.seat !== view.you.seat;
      const isMerlinCand = showVision && merlinCandidates.includes(seatData.seat);

      if (view.phase === "GAME_OVER" && seatData.revealedAlignment) {
        rig.visionEvilMesh.visible = seatData.revealedAlignment === "EVIL";
        rig.visionMysticMesh.visible = seatData.revealedRole === "MERLIN";
      } else {
        rig.visionEvilMesh.visible = isSeenEvil || isEvilAlly;
        rig.visionMysticMesh.visible = isMerlinCand;
      }

      rig.targetLift = isPickedTeam || isPickedAssassin ? 0.14 : isOnTeam ? 0.05 : 0;
    }

    if (speakerWorldPos) {
      this.speakerSpotLight.intensity = snap.isLight ? 0.9 : 2.0;
      this.speakerSpotLight.target.position.copy(speakerWorldPos);
      this.speakerSpotLight.target.updateMatrixWorld();
    } else {
      this.speakerSpotLight.intensity = 0;
    }
  }

  private syncQuests(snap: SceneStateSnapshot): void {
    const slots = snap.view.questTrack;
    for (let i = 0; i < this.questRigs.length; i++) {
      const rig = this.questRigs[i];
      const slot = slots[i];
      if (!slot) continue;

      if (rig.aegisRing) {
        rig.aegisRing.visible = slot.twoFailsRequired;
      }

      if (slot.status === "SUCCEEDED") {
        rig.chaliceModel.visible = true;
        rig.daggerModel.visible = false;
        rig.coreOrb.visible = true;
        rig.coreMat.opacity = 0.92;
        rig.coreMat.color.setHex(0x8bcaff);
        rig.coreMat.emissive.setHex(0x4b9eff);
        rig.coreMat.emissiveIntensity = 1.85;
        for (const m of rig.chaliceMats) {
          m.color.setHex(0xf2cf7c);
          m.emissive.setHex(0x2862bd);
          m.emissiveIntensity = 0.36;
        }
        rig.activeRingMat.opacity = 0;
      } else if (slot.status === "FAILED") {
        rig.chaliceModel.visible = false;
        rig.daggerModel.visible = true;
        rig.coreOrb.visible = false;
        rig.activeRingMat.opacity = 0;
      } else if (slot.status === "ACTIVE") {
        rig.chaliceModel.visible = true;
        rig.daggerModel.visible = false;
        rig.coreOrb.visible = true;
        rig.coreMat.opacity = 0.65;
        rig.coreMat.color.setHex(0xffe19c);
        rig.coreMat.emissive.setHex(0xdcb460);
        rig.coreMat.emissiveIntensity = 1.2;
        for (const m of rig.chaliceMats) {
          m.color.setHex(0xebd089);
          m.emissive.setHex(0x9e7122);
          m.emissiveIntensity = 0.25;
        }
        rig.activeRingMat.opacity = 0.92;
      } else {
        rig.chaliceModel.visible = true;
        rig.daggerModel.visible = false;
        rig.coreOrb.visible = false;
        for (const m of rig.chaliceMats) {
          m.color.setHex(snap.isLight ? 0x9c8764 : 0x70624c);
          m.emissive.setHex(0x000000);
          m.emissiveIntensity = 0;
        }
        rig.activeRingMat.opacity = 0;
      }
    }
  }

  private syncRejectBraziers(snap: SceneStateSnapshot): void {
    const rejects = snap.view.rejectedCount;
    const isHammer = Boolean(snap.view.isHammerProposal);

    for (const rig of this.brazierRigs) {
      const lit = rig.index <= rejects || (rig.isHammer && isHammer);
      rig.flameGroup.visible = lit;
      rig.glowOrb.visible = lit;
    }
  }

  private syncPhaseMood(snap: SceneStateSnapshot): void {
    const { phase, winner, isHammerProposal } = snap.view;

    const isAssassination = phase === "ASSASSINATION";
    const isEvilWin = phase === "GAME_OVER" && winner === "EVIL";
    const isGoodWin = phase === "GAME_OVER" && winner === "GOOD";

    this.tableRig.excaliburGroup.visible = !isAssassination;
    this.tableRig.assassinBladeGroup.visible = isAssassination;

    if (isAssassination || isEvilWin || isHammerProposal) {
      this.tableRig.runeRingMat.emissive.setHex(0xe02848);
      this.tableRig.runeRingMat.emissiveIntensity = 0.82;
      this.tableRig.excaliburRuneMat.emissive.setHex(0xe02848);
      this.centerPointLight.color.setHex(0xe83250);
      this.centerPointLight.intensity = snap.isLight ? 0.9 : 2.8;
      this.particleMat.color.setHex(0xff526c);
    } else if (isGoodWin || phase === "QUEST_EXECUTION") {
      this.tableRig.runeRingMat.emissive.setHex(0x4592eb);
      this.tableRig.runeRingMat.emissiveIntensity = isGoodWin ? 0.95 : 0.65;
      this.tableRig.excaliburRuneMat.emissive.setHex(0x4a95ed);
      this.centerPointLight.color.setHex(isGoodWin ? 0xf2ce7a : 0x569cf0);
      this.centerPointLight.intensity = snap.isLight ? 0.8 : 2.4;
      this.particleMat.color.setHex(isGoodWin ? 0xf5d68a : 0x7ec0ff);
    } else {
      this.tableRig.runeRingMat.emissive.setHex(0xc9a350);
      this.tableRig.runeRingMat.emissiveIntensity = 0.45;
      this.tableRig.excaliburRuneMat.emissive.setHex(0x3f84db);
      this.centerPointLight.color.setHex(0x6da6eb);
      this.centerPointLight.intensity = snap.isLight ? 0.55 : 1.75;
      this.particleMat.color.setHex(snap.isLight ? 0x9b6e22 : 0xdcb96e);
    }

    if (this.lastPhase && this.lastPhase !== phase && !this.userDragging) {
      if (phase === "ASSASSINATION") {
        this.setCameraPreset("dramatic");
      } else if (phase === "TEAM_PROPOSAL" || phase === "LOBBY") {
        this.setCameraPreset("standard");
      }
    }
    this.lastPhase = phase;
  }

  private syncEnergyArcs(snap: SceneStateSnapshot): void {
    const { view, selectedTeam, assassinTarget, canPickTeam, canPickAssassin } = snap;
    const activeExp = canPickTeam ? selectedTeam : (view.proposedTeamSeats ?? []);
    const activeAim = canPickAssassin ? assassinTarget || this.hoveredSeat || 0 : 0;

    const sig = `${activeExp.join(",")}|${activeAim}|${view.phase}`;
    if (sig === this.arcSignature) return;
    this.arcSignature = sig;

    while (this.arcsGroup.children.length > 0) {
      const child = this.arcsGroup.children[0];
      this.arcsGroup.remove(child);
      disposeObject3D(child);
    }
    this.arcMaterials = [];

    const addManaArc = (seatNum: number, colorHex: number, radius: number, peakHeight: number) => {
      const rig = this.knightRigs.find((r) => !r.isEmpty && r.seat === seatNum);
      if (!rig) return;
      const start = new THREE.Vector3(0, TABLE_TOP_Y + 0.95, 0);
      const end = new THREE.Vector3(rig.root.position.x, TABLE_TOP_Y + 0.56, rig.root.position.z);
      const mid = start.clone().lerp(end, 0.5);
      mid.y += peakHeight;

      const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
      const tubeGeo = new THREE.TubeGeometry(curve, 36, radius, 8, false);
      const mat = createManaRibbonMaterial(colorHex);
      const mesh = new THREE.Mesh(tubeGeo, mat);
      this.arcsGroup.add(mesh);
      this.arcMaterials.push(mat);
    };

    if (view.phase !== "GAME_OVER" && view.phase !== "ASSASSINATION") {
      for (const seatNum of activeExp) {
        addManaArc(seatNum, 0x529ef0, 0.011, 0.65);
      }
    }
    if (activeAim > 0) {
      addManaArc(activeAim, 0xe82a4c, 0.014, 0.56);
    }
  }

  private isSeatInteractive(seatNum: number): boolean {
    if (!this.snapshot) return false;
    const { view, canPickTeam, canPickAssassin } = this.snapshot;
    if (canPickTeam) return true;
    if (canPickAssassin) {
      const evilTeammates = view.you.privateVision?.evilTeammateSeats ?? [];
      return seatNum !== view.you.seat && !evilTeammates.includes(seatNum);
    }
    return false;
  }

  private handleOrbitStart = (): void => {
    this.userDragging = true;
    this.targetCamPos = null;
    this.targetLookAt = null;
  };

  private handleOrbitEnd = (): void => {
    this.userDragging = false;
  };

  private handlePointerMove = (ev: PointerEvent): void => {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hitTargets = this.knightRigs.filter((r) => !r.isEmpty).map((r) => r.hitMesh);
    const hits = this.raycaster.intersectObjects(hitTargets, false);

    let nextHover: number | null = null;
    if (hits.length > 0) {
      const seat = Number(hits[0].object.userData?.seat ?? 0);
      if (seat > 0) nextHover = seat;
    }

    if (nextHover !== this.hoveredSeat) {
      this.hoveredSeat = nextHover;
      this.callbacks.onSeatHoverChange?.(nextHover);
      const interactive = nextHover !== null && this.isSeatInteractive(nextHover);
      this.renderer.domElement.style.cursor = interactive ? "pointer" : "grab";
      if (this.snapshot?.canPickAssassin) {
        this.syncEnergyArcs(this.snapshot);
      }
    }
  };

  private handlePointerDown = (ev: PointerEvent): void => {
    this.pointerDownPos = { x: ev.clientX, y: ev.clientY };
  };

  private handlePointerUp = (ev: PointerEvent): void => {
    const dx = ev.clientX - this.pointerDownPos.x;
    const dy = ev.clientY - this.pointerDownPos.y;
    if (dx * dx + dy * dy > 36) return;

    if (this.hoveredSeat !== null && this.isSeatInteractive(this.hoveredSeat)) {
      this.callbacks.onSeatClick(this.hoveredSeat);
    }
  };

  private handlePointerLeave = (): void => {
    if (this.hoveredSeat !== null) {
      this.hoveredSeat = null;
      this.callbacks.onSeatHoverChange?.(null);
      this.renderer.domElement.style.cursor = "grab";
    }
  };

  private handleContextLost = (ev: Event): void => {
    ev.preventDefault();
    this.stopLoop();
    this.callbacks.onContextLost?.();
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.stopLoop();
    } else if (!this.disposed) {
      this.lastFrameMs = performance.now();
      this.startLoop();
    }
  };

  private handleResize(): void {
    if (this.disposed) return;
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(2, Math.floor(rect.width));
    const h = Math.max(2, Math.floor(rect.height));
    if (w === this.width && h === this.height) return;

    this.width = w;
    this.height = h;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
    this.bloomPass.resolution.set(w, h);
  }

  private startLoop(): void {
    if (this.rafId || this.disposed) return;
    const tick = (nowMs: number) => {
      if (this.disposed) return;
      this.rafId = window.requestAnimationFrame(tick);

      const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
      this.lastFrameMs = nowMs;
      this.elapsedSec += dt;

      this.animate(dt, this.elapsedSec);
      this.composer.render();
      this.projectSeatsToScreen();
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  private stopLoop(): void {
    if (this.rafId) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  private animate(dt: number, t: number): void {
    // 1. Camera Preset Lerp
    if (this.targetCamPos && this.targetLookAt && !this.userDragging) {
      const k = 1 - Math.exp(-dt * 4.5);
      this.camera.position.lerp(this.targetCamPos, k);
      this.controls.target.lerp(this.targetLookAt, k);
      if (this.camera.position.distanceTo(this.targetCamPos) < 0.03) {
        this.targetCamPos = null;
        this.targetLookAt = null;
      }
    } else if (!this.userDragging && this.snapshot?.view.phase === "GAME_OVER") {
      this.controls.autoRotate = true;
      this.controls.autoRotateSpeed = 0.55;
    } else {
      this.controls.autoRotate = false;
    }
    this.controls.update();

    // 2. Astrolabe Rune Rings & Excalibur Arcane Collar Pulse
    this.tableRig.outerRuneRing.rotation.z = t * 0.14;
    this.tableRig.innerRuneRing.rotation.z = -t * 0.24;
    this.tableRig.excaliburRuneMat.emissiveIntensity = 0.72 + Math.sin(t * 2.4) * 0.16;

    // 3. Floating Shadow Assassin Blade Aiming + Aura Shader
    if (this.tableRig.assassinBladeGroup.visible) {
      this.tableRig.assassinBladeGroup.position.y = TABLE_TOP_Y + 1.18 + Math.sin(t * 2.8) * 0.08;
      this.tableRig.assassinBladeAuraMat.uniforms.uTime.value = t;

      const aimSeat = this.snapshot?.assassinTarget || this.hoveredSeat || 0;
      const aimRig = aimSeat > 0 ? this.knightRigs.find((r) => r.seat === aimSeat && !r.isEmpty) : null;
      if (aimRig) {
        this.tempTarget.set(aimRig.root.position.x, TABLE_TOP_Y + 0.65, aimRig.root.position.z);
        this.tableRig.assassinBladeGroup.lookAt(this.tempTarget);
      } else {
        this.tableRig.assassinBladeGroup.rotation.set(0.18, t * 0.65, 0);
      }
    }

    // 4. Five Holy Grail Chalices & Sabotage Daggers
    for (let i = 0; i < this.questRigs.length; i++) {
      const rig = this.questRigs[i];
      const status = this.snapshot?.view.questTrack[i]?.status;
      if (status === "ACTIVE") {
        rig.chaliceModel.position.y = rig.baseY + 0.07 + Math.sin(t * 2.6 + i) * 0.035;
        rig.chaliceModel.rotation.y = t * 0.45;
        rig.activeRing.rotation.z = t * 1.1;
        rig.coreOrb.position.y = 0.58 + Math.sin(t * 3.0 + i) * 0.035;
        rig.coreOrb.rotation.y = t * 1.4;
      } else if (status === "SUCCEEDED") {
        rig.chaliceModel.position.y = rig.baseY + 0.025 + Math.sin(t * 1.9 + i) * 0.02;
        rig.coreOrb.position.y = 0.56 + Math.sin(t * 2.4 + i) * 0.028;
        rig.coreOrb.rotation.y = t * 1.1;
      } else if (status === "FAILED") {
        rig.daggerMistMat.uniforms.uTime.value = t;
      } else {
        rig.chaliceModel.position.y = rig.baseY;
      }
    }

    // 5. Animated GLSL Fire Shaders (Table Reject Candles + 4 Three-Branch Candelabra)
    for (const bRig of this.brazierRigs) {
      if (bRig.flameGroup.visible) {
        for (const fm of bRig.flameMats) {
          fm.uniforms.uTime.value = t;
        }
      }
    }
    for (const fm of this.hallRig.fireMaterials) {
      fm.uniforms.uTime.value = t;
    }
    for (let i = 0; i < this.hallRig.brazierLights.length; i++) {
      const baseInt = this.isLightTheme ? 1.1 : 2.6;
      const flick = Math.sin(t * 6.5 + i * 1.9) * 0.08 + Math.sin(t * 12.1 + i) * 0.04;
      this.hallRig.brazierLights[i].intensity = baseInt * (1 + flick);
    }

    // 6. Sculpted Knight Warhorse Busts: Hover Lift, Crown, Speaker Wave, GLSL Mist & Sigil
    for (const rig of this.knightRigs) {
      if (rig.isEmpty) continue;
      const isHovered = this.hoveredSeat === rig.seat && this.isSeatInteractive(rig.seat);
      const wantHover = isHovered ? 0.12 : 0;
      rig.hoverAmount += (wantHover - rig.hoverAmount) * (1 - Math.exp(-dt * 12));
      rig.pieceLiftGroup.position.y +=
        (rig.targetLift + rig.hoverAmount - rig.pieceLiftGroup.position.y) * (1 - Math.exp(-dt * 10));

      if (rig.crownGroup.visible) {
        rig.crownGroup.rotation.y = t * 0.85;
        rig.crownGroup.position.y = 1.14 + Math.sin(t * 2.4) * 0.04;
      }

      if (rig.speakerWave.visible) {
        const waveCycle = (t * 0.95) % 1;
        const sc = 0.85 + waveCycle * 1.35;
        rig.speakerWave.scale.set(sc, sc, 1);
        rig.speakerWaveMat.opacity = (1 - waveCycle) * (this.isLightTheme ? 0.36 : 0.48);
        if (rig.speakerBeamMat.uniforms?.uOpacity) {
          rig.speakerBeamMat.uniforms.uOpacity.value =
            (this.isLightTheme ? 0.05 : 0.085) + Math.sin(t * 3.0) * 0.018;
        }
      }

      if (rig.visionEvilMesh.visible) {
        rig.visionEvilMat.uniforms.uTime.value = t + rig.seat * 1.3;
      }
      if (rig.visionMysticMesh.visible) {
        rig.visionMysticMat.uniforms.uTime.value = t + rig.seat * 0.7;
      }
      if (rig.assassinLockMesh.visible) {
        rig.assassinLockMat.uniforms.uTime.value = t * 1.6;
      }
    }

    // 7. Flowing GLSL Expedition Mana Ribbons
    for (let i = 0; i < this.arcMaterials.length; i++) {
      this.arcMaterials[i].uniforms.uTime.value = t + i * 0.6;
    }

    // 8. Floating Cathedral Dust Motes / Embers
    const posAttr = this.particles.geometry.getAttribute("position") as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    for (let i = 0; i < this.particleCount; i++) {
      const i3 = i * 3;
      const spd = this.particleSpeeds[i];
      const bx = this.particleBasePositions[i3];
      const by = this.particleBasePositions[i3 + 1];
      const bz = this.particleBasePositions[i3 + 2];

      const y = ((by + t * spd * 0.35 + 1.0) % 6.2) - 0.8;
      arr[i3] = bx + Math.sin(t * spd * 0.6 + i) * 0.18;
      arr[i3 + 1] = y;
      arr[i3 + 2] = bz + Math.cos(t * spd * 0.55 + i) * 0.18;
    }
    posAttr.needsUpdate = true;
  }

  private projectSeatsToScreen(): void {
    if (!this.callbacks.onProjectSeats || this.knightRigs.length === 0) return;

    const projections: SeatProjection[] = [];
    for (const rig of this.knightRigs) {
      this.tempVec.set(
        rig.root.position.x,
        TABLE_TOP_Y + (rig.isEmpty ? 0.34 : 1.04) + rig.pieceLiftGroup.position.y,
        rig.root.position.z,
      );
      this.tempVec.project(this.camera);

      const visible = this.tempVec.z >= -1 && this.tempVec.z <= 1;
      const xPx = (this.tempVec.x * 0.5 + 0.5) * this.width;
      const yPx = (-this.tempVec.y * 0.5 + 0.5) * this.height;
      const depthScale = Math.min(1.06, Math.max(0.84, 1.06 - (this.tempVec.z - 0.86) * 0.85));

      projections.push({
        seat: rig.seat,
        xPx,
        yPx,
        visible,
        depthScale,
      });
    }
    this.callbacks.onProjectSeats(projections);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopLoop();

    this.resizeObserver.disconnect();
    document.removeEventListener("visibilitychange", this.handleVisibilityChange);

    const canvas = this.renderer.domElement;
    canvas.removeEventListener("pointermove", this.handlePointerMove);
    canvas.removeEventListener("pointerdown", this.handlePointerDown);
    canvas.removeEventListener("pointerup", this.handlePointerUp);
    canvas.removeEventListener("pointerleave", this.handlePointerLeave);
    canvas.removeEventListener("webglcontextlost", this.handleContextLost);

    this.controls.removeEventListener("start", this.handleOrbitStart);
    this.controls.removeEventListener("end", this.handleOrbitEnd);
    this.controls.dispose();

    disposeObject3D(this.scene);
    this.textures.dispose();
    this.aoTexture.dispose();
    this.envMap.dispose();
    this.composer.dispose();
    this.composerTarget.dispose();
    this.renderer.dispose();

    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
