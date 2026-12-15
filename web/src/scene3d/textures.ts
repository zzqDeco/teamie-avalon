import * as THREE from "three";

export interface TablePBRTextures {
  albedo: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  dispose: () => void;
}

export interface SanctumTexturePack {
  table: TablePBRTextures;
  floor: TablePBRTextures;
  glowSprite: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("2D canvas context unavailable for procedural textures");
  }
  return [canvas, ctx];
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Converts a grayscale height canvas into a crisp OpenGL tangent-space Normal Map
 * using a 3x3 Sobel kernel for realistic physical specular relief on engraved metal & stone.
 */
function heightCanvasToNormalCanvas(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  wrapEdges = false,
): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext("2d")!;
  const src = srcCtx.getImageData(0, 0, w, h).data;

  const [outCanvas, outCtx] = makeCanvas(w);
  outCanvas.height = h;
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;

  const sample = (x: number, y: number): number => {
    const sx = wrapEdges ? ((x % w) + w) % w : Math.max(0, Math.min(w - 1, x));
    const sy = wrapEdges ? ((y % h) + h) % h : Math.max(0, Math.min(h - 1, y));
    return src[(sy * w + sx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dX = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dY = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dZ = 1.0;
      const invLen = 1 / Math.sqrt(dX * dX + dY * dY + dZ * dZ);

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round(((-dX * invLen) * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round(((dY * invLen) * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round(((dZ * invLen) * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  outCtx.putImageData(outImg, 0, 0);
  return outCanvas;
}

/**
 * Generates paired 1024x1024 Albedo + Roughness + Bump textures for the
 * Arthurian Obsidian & Burnished Gold Round Table (with Light Alabaster variant).
 */
export function createRoundTableTextures(isLight: boolean): TablePBRTextures {
  const size = 1024;
  const cx = size / 2;
  const cy = size / 2;
  const rand = seededRand(isLight ? 4099 : 1337);

  const [albedoCanvas, aCtx] = makeCanvas(size);
  const [roughCanvas, rCtx] = makeCanvas(size);
  const [bumpCanvas, bCtx] = makeCanvas(size);

  // 1. Base Radial Stone / Obsidian Marble Fill
  const baseGrad = aCtx.createRadialGradient(cx, cy, 40, cx, cy, size * 0.5);
  if (isLight) {
    // Rich Sunlit Walnut & Honed Warm Limestone (strong readable contrast, zero white washout)
    baseGrad.addColorStop(0, "#d8cab0");
    baseGrad.addColorStop(0.36, "#c7b493");
    baseGrad.addColorStop(0.74, "#ad9570");
    baseGrad.addColorStop(0.9, "#7d5e3a");
    baseGrad.addColorStop(1, "#4f3820");
  } else {
    baseGrad.addColorStop(0, "#151d30");
    baseGrad.addColorStop(0.34, "#101726");
    baseGrad.addColorStop(0.72, "#0b101c");
    baseGrad.addColorStop(0.9, "#111723");
    baseGrad.addColorStop(1, "#070a12");
  }
  aCtx.fillStyle = baseGrad;
  aCtx.fillRect(0, 0, size, size);

  // Base roughness: velvety satin-honed obsidian (~0.66) or matte honed limestone (~0.74)
  // Eliminates harsh mirror-like glare blobs while engraved gold inlays stay gleaming (~0.24)
  rCtx.fillStyle = isLight ? "#c6c6c6" : "#ababab";
  rCtx.fillRect(0, 0, size, size);

  // Neutral mid-height bump base
  bCtx.fillStyle = "#888888";
  bCtx.fillRect(0, 0, size, size);

  // 2. Subtle Stone Mineral Veining & Micro-Speckle
  for (let i = 0; i < 65; i++) {
    const x0 = rand() * size;
    const y0 = rand() * size;
    const angle = rand() * Math.PI * 2;
    const len = 90 + rand() * 260;
    const x1 = x0 + Math.cos(angle) * len;
    const y1 = y0 + Math.sin(angle) * len;
    const mx = (x0 + x1) / 2 + (rand() - 0.5) * 90;
    const my = (y0 + y1) / 2 + (rand() - 0.5) * 90;

    aCtx.beginPath();
    aCtx.moveTo(x0, y0);
    aCtx.quadraticCurveTo(mx, my, x1, y1);
    aCtx.strokeStyle = isLight
      ? `rgba(145, 118, 76, ${0.04 + rand() * 0.06})`
      : `rgba(110, 150, 220, ${0.028 + rand() * 0.045})`;
    aCtx.lineWidth = 0.8 + rand() * 2.2;
    aCtx.stroke();

    // Fine mineral veins slightly alter roughness
    rCtx.beginPath();
    rCtx.moveTo(x0, y0);
    rCtx.quadraticCurveTo(mx, my, x1, y1);
    rCtx.strokeStyle = "rgba(180, 180, 180, 0.14)";
    rCtx.lineWidth = 1.4;
    rCtx.stroke();
  }

  // Fine mineral grain speckles
  for (let i = 0; i < 2400; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const rad = 0.6 + rand() * 1.4;
    aCtx.fillStyle = isLight
      ? `rgba(95, 76, 48, ${0.03 + rand() * 0.05})`
      : `rgba(218, 186, 120, ${0.015 + rand() * 0.035})`;
    aCtx.fillRect(px, py, rad, rad);
  }

  // 3. Recessed Deep Sapphire Enamel Ring (Arthurian Royal Inlay Band)
  const drawEnamelBand = (rInner: number, rOuter: number) => {
    aCtx.save();
    aCtx.beginPath();
    aCtx.arc(cx, cy, rOuter, 0, Math.PI * 2);
    aCtx.arc(cx, cy, rInner, 0, Math.PI * 2, true);
    aCtx.fillStyle = isLight ? "rgba(28, 58, 122, 0.42)" : "rgba(22, 48, 96, 0.52)";
    aCtx.fill();
    aCtx.restore();

    // Enamel is glossy (low roughness)
    rCtx.save();
    rCtx.beginPath();
    rCtx.arc(cx, cy, rOuter, 0, Math.PI * 2);
    rCtx.arc(cx, cy, rInner, 0, Math.PI * 2, true);
    rCtx.fillStyle = "#424242";
    rCtx.fill();
    rCtx.restore();

    // Enamel slightly recessed in bump map
    bCtx.save();
    bCtx.beginPath();
    bCtx.arc(cx, cy, rOuter, 0, Math.PI * 2);
    bCtx.arc(cx, cy, rInner, 0, Math.PI * 2, true);
    bCtx.fillStyle = "#5c5c5c";
    bCtx.fill();
    bCtx.restore();
  };

  drawEnamelBand(268, 326);
  drawEnamelBand(132, 166);

  // Helper to engrave burnished gold filigree on Albedo + low Roughness + raised/beveled Bump
  const goldStroke = isLight ? "#6e4b12" : "#d8b15e";
  const goldHighlight = isLight ? "#96681c" : "#f6dca0";

  const drawGoldCircle = (radius: number, width: number, bright = false) => {
    // Dark carved groove shadow in bump
    bCtx.beginPath();
    bCtx.arc(cx, cy, radius, 0, Math.PI * 2);
    bCtx.strokeStyle = "#323232";
    bCtx.lineWidth = width + 4;
    bCtx.stroke();

    // Raised gold ridge in bump
    bCtx.beginPath();
    bCtx.arc(cx, cy, radius, 0, Math.PI * 2);
    bCtx.strokeStyle = "#d4d4d4";
    bCtx.lineWidth = width;
    bCtx.stroke();

    // Smooth metallic roughness on gold inlay (~0.20)
    rCtx.beginPath();
    rCtx.arc(cx, cy, radius, 0, Math.PI * 2);
    rCtx.strokeStyle = "#303030";
    rCtx.lineWidth = width + 1;
    rCtx.stroke();

    // Burnished gold color
    aCtx.beginPath();
    aCtx.arc(cx, cy, radius, 0, Math.PI * 2);
    aCtx.strokeStyle = bright ? goldHighlight : goldStroke;
    aCtx.lineWidth = width;
    aCtx.stroke();
  };

  drawGoldCircle(488, 10, true);
  drawGoldCircle(468, 3.5);
  drawGoldCircle(392, 4);
  drawGoldCircle(328, 5.5, true);
  drawGoldCircle(266, 5.5, true);
  drawGoldCircle(168, 4.5, true);
  drawGoldCircle(130, 4);
  drawGoldCircle(82, 3);

  // 4. 24 Radial Astrolabe Compass Sectors & Gothic Arch Arcs
  for (let i = 0; i < 24; i++) {
    const ang = (i * Math.PI * 2) / 24;
    const isMajor = i % 2 === 0;
    const r0 = isMajor ? 168 : 266;
    const r1 = isMajor ? 468 : 392;

    const x0 = cx + Math.cos(ang) * r0;
    const y0 = cy + Math.sin(ang) * r0;
    const x1 = cx + Math.cos(ang) * r1;
    const y1 = cy + Math.sin(ang) * r1;

    aCtx.beginPath();
    aCtx.moveTo(x0, y0);
    aCtx.lineTo(x1, y1);
    aCtx.strokeStyle = isMajor
      ? isLight
        ? "rgba(158, 115, 37, 0.58)"
        : "rgba(216, 177, 94, 0.45)"
      : isLight
        ? "rgba(158, 115, 37, 0.28)"
        : "rgba(216, 177, 94, 0.22)";
    aCtx.lineWidth = isMajor ? 2.4 : 1.3;
    aCtx.stroke();

    bCtx.beginPath();
    bCtx.moveTo(x0, y0);
    bCtx.lineTo(x1, y1);
    bCtx.strokeStyle = isMajor ? "#404040" : "#626262";
    bCtx.lineWidth = isMajor ? 3 : 1.5;
    bCtx.stroke();

    rCtx.beginPath();
    rCtx.moveTo(x0, y0);
    rCtx.lineTo(x1, y1);
    rCtx.strokeStyle = "#3a3a3a";
    rCtx.lineWidth = isMajor ? 2.4 : 1.2;
    rCtx.stroke();

    // Diamond gilded rivets along outer border
    const rx = cx + Math.cos(ang) * 430;
    const ry = cy + Math.sin(ang) * 430;
    aCtx.save();
    aCtx.translate(rx, ry);
    aCtx.rotate(ang + Math.PI / 4);
    const dSize = isMajor ? 7 : 4.2;
    aCtx.fillStyle = isMajor ? goldHighlight : goldStroke;
    aCtx.fillRect(-dSize / 2, -dSize / 2, dSize, dSize);
    aCtx.restore();

    bCtx.save();
    bCtx.translate(rx, ry);
    bCtx.rotate(ang + Math.PI / 4);
    bCtx.fillStyle = "#e0e0e0";
    bCtx.fillRect(-dSize / 2, -dSize / 2, dSize, dSize);
    bCtx.restore();
  }

  // 5. Inscribed Celtic / Arthurian Runes around the Sapphire Band (r = 297)
  const runes = [
    "ᛟ", "ᚨ", "ᚹ", "ᚨ", "ᛚ", "ᛟ", "ᚾ", "✦",
    "ᛖ", "ᛉ", "ᚲ", "ᚨ", "ᛚ", "ᛁ", "ᛒ", "✦",
    "ᚲ", "ᚨ", "ᛗ", "ᛖ", "ᛚ", "ᛟ", "ᛏ", "✦",
    "ᚷ", "ᚱ", "ᚨ", "ᛁ", "ᛚ", "✦", "ᛊ", "✦",
  ];
  aCtx.font = "700 22px Georgia, serif";
  aCtx.textAlign = "center";
  aCtx.textBaseline = "middle";
  bCtx.font = "700 22px Georgia, serif";
  bCtx.textAlign = "center";
  bCtx.textBaseline = "middle";
  rCtx.font = "700 22px Georgia, serif";
  rCtx.textAlign = "center";
  rCtx.textBaseline = "middle";

  for (let i = 0; i < runes.length; i++) {
    const ang = (i * Math.PI * 2) / runes.length - Math.PI / 2;
    const x = cx + Math.cos(ang) * 297;
    const y = cy + Math.sin(ang) * 297;

    aCtx.save();
    aCtx.translate(x, y);
    aCtx.rotate(ang + Math.PI / 2);
    aCtx.fillStyle = goldHighlight;
    aCtx.fillText(runes[i], 0, 0);
    aCtx.restore();

    bCtx.save();
    bCtx.translate(x, y);
    bCtx.rotate(ang + Math.PI / 2);
    bCtx.fillStyle = "#dfdfdf";
    bCtx.fillText(runes[i], 0, 0);
    bCtx.restore();

    rCtx.save();
    rCtx.translate(x, y);
    rCtx.rotate(ang + Math.PI / 2);
    rCtx.fillStyle = "#282828";
    rCtx.fillText(runes[i], 0, 0);
    rCtx.restore();
  }

  // 6. Central 12-Point Arthurian Sunburst Compass Star
  aCtx.save();
  aCtx.translate(cx, cy);
  bCtx.save();
  bCtx.translate(cx, cy);
  rCtx.save();
  rCtx.translate(cx, cy);

  for (let i = 0; i < 12; i++) {
    const ang = (i * Math.PI * 2) / 12;
    const outer = i % 2 === 0 ? 124 : 96;
    const drawRay = (ctx: CanvasRenderingContext2D, fill: string) => {
      ctx.save();
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.moveTo(0, -18);
      ctx.lineTo(10, -48);
      ctx.lineTo(0, -outer);
      ctx.lineTo(-10, -48);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.restore();
    };
    drawRay(aCtx, i % 2 === 0 ? goldHighlight : goldStroke);
    drawRay(bCtx, "#d8d8d8");
    drawRay(rCtx, "#2e2e2e");
  }
  aCtx.restore();
  bCtx.restore();
  rCtx.restore();

  const albedo = new THREE.CanvasTexture(albedoCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.anisotropy = 8;

  const roughness = new THREE.CanvasTexture(roughCanvas);
  roughness.anisotropy = 8;

  const normalCanvas = heightCanvasToNormalCanvas(bumpCanvas, 2.2, false);
  const normal = new THREE.CanvasTexture(normalCanvas);
  normal.anisotropy = 8;

  return {
    albedo,
    roughness,
    normal,
    dispose: () => {
      albedo.dispose();
      roughness.dispose();
      normal.dispose();
    },
  };
}

/**
 * Generates seamless 512x512 Gothic Sanctum stone floor tiles (Albedo + Roughness + Bump).
 */
export function createSanctumFloorTextures(isLight: boolean): TablePBRTextures {
  const size = 512;
  const rand = seededRand(isLight ? 8821 : 9917);

  const [albedoCanvas, aCtx] = makeCanvas(size);
  const [roughCanvas, rCtx] = makeCanvas(size);
  const [bumpCanvas, bCtx] = makeCanvas(size);

  aCtx.fillStyle = isLight ? "#d8cebc" : "#0a0e18";
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = isLight ? "#9e9e9e" : "#707070";
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = "#909090";
  bCtx.fillRect(0, 0, size, size);

  const cells = 4;
  const step = size / cells;

  for (let gx = 0; gx < cells; gx++) {
    for (let gy = 0; gy < cells; gy++) {
      const x = gx * step;
      const y = gy * step;
      const shade = (rand() - 0.5) * 10;

      if (isLight) {
        const v = Math.round(218 + shade);
        aCtx.fillStyle = `rgb(${v}, ${v - 9}, ${v - 24})`;
      } else {
        const v = Math.round(16 + shade * 0.5);
        aCtx.fillStyle = `rgb(${v}, ${v + 4}, ${v + 13})`;
      }
      aCtx.fillRect(x + 3, y + 3, step - 6, step - 6);

      // Mortar grout lines
      aCtx.strokeStyle = isLight ? "rgba(115, 96, 68, 0.35)" : "rgba(3, 5, 10, 0.9)";
      aCtx.lineWidth = 4;
      aCtx.strokeRect(x + 1, y + 1, step - 2, step - 2);

      bCtx.strokeStyle = "#222222";
      bCtx.lineWidth = 5;
      bCtx.strokeRect(x + 1, y + 1, step - 2, step - 2);

      rCtx.strokeStyle = "#e0e0e0";
      rCtx.lineWidth = 5;
      rCtx.strokeRect(x + 1, y + 1, step - 2, step - 2);

      // Small gilded corner diamond inlay at intersections
      aCtx.save();
      aCtx.translate(x, y);
      aCtx.rotate(Math.PI / 4);
      aCtx.fillStyle = isLight ? "rgba(158, 113, 27, 0.42)" : "rgba(210, 170, 88, 0.25)";
      aCtx.fillRect(-5, -5, 10, 10);
      aCtx.restore();
    }
  }

  for (let i = 0; i < 1200; i++) {
    const px = rand() * size;
    const py = rand() * size;
    aCtx.fillStyle = isLight
      ? `rgba(110, 90, 62, ${0.03 + rand() * 0.04})`
      : `rgba(140, 170, 225, ${0.015 + rand() * 0.03})`;
    aCtx.fillRect(px, py, 2, 2);
  }

  const wrap = (tex: THREE.CanvasTexture, srgb = false) => {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(5, 5);
    tex.anisotropy = 8;
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  const albedo = wrap(new THREE.CanvasTexture(albedoCanvas), true);
  const roughness = wrap(new THREE.CanvasTexture(roughCanvas));
  const normalCanvas = heightCanvasToNormalCanvas(bumpCanvas, 2.4, true);
  const normal = wrap(new THREE.CanvasTexture(normalCanvas));

  return {
    albedo,
    roughness,
    normal,
    dispose: () => {
      albedo.dispose();
      roughness.dispose();
      normal.dispose();
    },
  };
}

/**
 * Generates a soft radial bokeh / fire-mote sprite texture for floating particles.
 */
export function createGlowSpriteTexture(): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size);
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 2, half, half, half);
  grad.addColorStop(0, "rgba(255, 255, 255, 1.0)");
  grad.addColorStop(0.24, "rgba(255, 244, 214, 0.85)");
  grad.addColorStop(0.55, "rgba(220, 185, 115, 0.28)");
  grad.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSanctumTexturePack(isLight: boolean): SanctumTexturePack {
  const table = createRoundTableTextures(isLight);
  const floor = createSanctumFloorTextures(isLight);
  const glowSprite = createGlowSpriteTexture();
  return {
    table,
    floor,
    glowSprite,
    dispose: () => {
      table.dispose();
      floor.dispose();
      glowSprite.dispose();
    },
  };
}

/**
 * Generates a bespoke procedural HDR Image-Based Lighting (IBL) environment map
 * simulating a Gothic cathedral with stained-glass lancets, warm brazier bounce,
 * and golden clerestory strips so metallic PBR gold/steel surfaces gleam naturally.
 */
export function createCamelotEnvironment(
  renderer: THREE.WebGLRenderer,
  isLight: boolean,
): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(isLight ? 0xd8cfc0 : 0x050812);

  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];

  const addPanel = (
    w: number,
    h: number,
    pos: [number, number, number],
    lookAt: [number, number, number],
    colorHex: number,
    intensity: number,
  ) => {
    const geo = new THREE.PlaneGeometry(w, h);
    const col = new THREE.Color(colorHex).multiplyScalar(intensity);
    const mat = new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.lookAt(lookAt[0], lookAt[1], lookAt[2]);
    envScene.add(mesh);
    disposableGeos.push(geo);
    disposableMats.push(mat);
  };

  if (isLight) {
    // Crisp Daylight Museum Softbox IBL (clean neutral highlights, zero whiteout)
    addPanel(14, 14, [0, 13, 0], [0, 0, 0], 0xfbf2e0, 1.05);
    addPanel(8, 5, [11, 8, 6], [0, 0, 0], 0xfff0d4, 1.2);
    addPanel(8, 5, [-11, 8, -5], [0, 0, 0], 0xd2e2fa, 0.95);
    addPanel(14, 14, [0, -9, 0], [0, 0, 0], 0x6f5b42, 0.35);
  } else {
    // Luxury Watch-Photography Dark Studio IBL:
    // Clean, controlled softboxes over deep pure obsidian -> crisp gold & bronze reflections, ZERO muddy color wash!
    addPanel(9, 2.4, [0, 13, -3], [0, 0, 0], 0xe8effc, 1.9);
    addPanel(3.2, 7.5, [-12, 7, -6], [0, 1, 0], 0x8bb4eb, 1.65);
    addPanel(3.2, 7.5, [12, 7, -6], [0, 1, 0], 0xebd09a, 1.55);
    addPanel(5.5, 3.2, [0, 7, -13], [0, 1, 0], 0xf5d9a0, 1.8);
    // Subtle deep slate floor fill so metallic undersides never crush to dead black
    addPanel(16, 16, [0, -9, 0], [0, 0, 0], 0x161f32, 0.38);
  }

  const rt = pmrem.fromScene(envScene, 0.04);
  for (const g of disposableGeos) g.dispose();
  for (const m of disposableMats) m.dispose();
  pmrem.dispose();

  return rt.texture;
}
