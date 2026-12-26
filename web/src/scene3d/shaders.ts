import * as THREE from "three";

/**
 * Custom Fresnel + vertical-feather volumetric light shaft shader so spotlights
 * and cathedral god rays dissolve softly without hard geometric cylinder edges.
 */
export function createVolumetricBeamMaterial(
  colorHex: number,
  opacity: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vec3 viewDir = normalize(vViewPos);
        float fresnel = pow(abs(dot(normalize(vNormalView), viewDir)), 1.95);
        float vFade = smoothstep(0.0, 0.24, vUv.y) * smoothstep(1.0, 0.14, vUv.y);
        gl_FragColor = vec4(uColor, fresnel * vFade * uOpacity);
      }
    `,
  });
}

/**
 * Procedural GLSL FBM animated flame shader for antique candleholders & sanctum candelabra.
 * Renders organic billowing flame tongues with white-hot core -> amber -> deep ember tip.
 */
export function createAnimatedFireMaterial(isCrimson = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uSeed: { value: Math.random() * 100 },
      uCoreColor: { value: new THREE.Color(isCrimson ? 0xffd1db : 0xfff5d6) },
      uMidColor: { value: new THREE.Color(isCrimson ? 0xff2f55 : 0xff922b) },
      uTipColor: { value: new THREE.Color(isCrimson ? 0x8a0826 : 0xb82e08) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uSeed;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 pos = position;
        // Subtle organic flame sway increasing toward tip
        float sway = pow(uv.y, 1.4);
        pos.x += sin(uTime * 7.5 + uSeed + uv.y * 5.0) * 0.045 * sway;
        pos.z += cos(uTime * 6.2 + uSeed * 1.3 + uv.y * 4.2) * 0.04 * sway;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uSeed;
      uniform vec3 uCoreColor;
      uniform vec3 uMidColor;
      uniform vec3 uTipColor;
      varying vec2 vUv;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float amp = 0.52;
        for (int i = 0; i < 4; i++) {
          v += amp * noise(p);
          p *= 2.08;
          amp *= 0.48;
        }
        return v;
      }

      void main() {
        // Teardrop coordinate centered horizontally at 0.5
        float x = (vUv.x - 0.5) * 2.0;
        float y = vUv.y;
        float n = fbm(vec2(x * 2.4 + uSeed, y * 4.2 - uTime * 3.8));
        float n2 = fbm(vec2(x * 4.0 - uSeed * 0.7, y * 6.5 - uTime * 5.4));
        float width = mix(0.88, 0.06, pow(y, 0.85));
        float dist = abs(x + (n - 0.5) * 0.52 * y);
        float body = smoothstep(width, width * 0.12, dist);
        float vertical = smoothstep(0.0, 0.16, y) * smoothstep(1.0, 0.25, y + (n2 - 0.5) * 0.25);
        float intensity = clamp(body * vertical * (0.82 + n * 0.48), 0.0, 1.0);
        if (intensity < 0.02) discard;

        vec3 col = mix(uTipColor, uMidColor, smoothstep(0.08, 0.55, intensity));
        col = mix(col, uCoreColor, smoothstep(0.58, 0.96, intensity * (1.0 - y * 0.55)));
        gl_FragColor = vec4(col * 1.12, intensity * 0.9);
      }
    `,
  });
}

/**
 * Flowing arcane mana stream shader for Expedition Team & Assassin target arcs.
 * Replaces solid pipes with translucent energy filaments & traveling stardust pulses.
 */
export function createManaRibbonMaterial(colorHex: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) },
      uCoreColor: { value: new THREE.Color(0xffffff) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform vec3 uCoreColor;
      varying vec2 vUv;
      void main() {
        // Soft taper at start & end of inlaid tabletop channel
        float endFade = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
        // Traveling dual harmonic pulses along the rune track
        float p1 = pow(0.5 + 0.5 * sin((vUv.x * 14.0 - uTime * 3.4)), 4.0);
        float p2 = pow(0.5 + 0.5 * sin((vUv.x * 24.0 - uTime * 5.6) + 1.4), 6.0);
        // Feathered stone-inlay channel with crisp molten center hairline
        float edge = max(0.0, sin(vUv.y * 3.14159265));
        float strand = pow(edge, 1.85);
        float coreLine = exp(-pow((vUv.y - 0.5) * 9.5, 2.0));
        float alpha = endFade * (strand * (0.20 + p1 * 0.28 + p2 * 0.18) + coreLine * (0.34 + p1 * 0.36));
        vec3 col = mix(uColor, uCoreColor, clamp(coreLine * 0.45 + p2 * 0.35, 0.0, 0.72));
        gl_FragColor = vec4(col * 0.96, clamp(alpha, 0.0, 0.88));
      }
    `,
  });
}

/**
 * Organic swirling crimson shadow mist shader for Evil Fog-of-War & Assassin target base auras.
 * Completely replaces flat solid pink rings with animated smoky tendrils.
 */
export function createOrganicMistMaterial(colorHex: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: 0.46 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }
      void main() {
        vec2 c = vUv * 2.0 - 1.0;
        float r = length(c);
        float ang = atan(c.y, c.x);

        // Ring envelope peaking around r = 0.68 with smooth feathered inner/outer edges
        float ring = smoothstep(0.32, 0.62, r) * smoothstep(1.0, 0.64, r);
        // Swirling angular wispy tendrils
        float w1 = noise(vec2(ang * 3.0 + uTime * 0.9, r * 5.0 - uTime * 0.7));
        float w2 = noise(vec2(ang * 6.0 - uTime * 1.4, r * 8.0 + uTime * 0.5));
        float wisps = smoothstep(0.28, 0.88, w1 * 0.62 + w2 * 0.48);

        // Subtle crisp etched inner sigil ring with strict circular outer fade (zero quad edge clipping)
        float innerEdge = exp(-pow((r - 0.64) * 26.0, 2.0)) * (0.45 + 0.55 * sin(ang * 8.0 + uTime * 2.0));
        float outerMask = smoothstep(0.94, 0.72, r);
        float alpha = (ring * wisps * 0.82 + innerEdge * 0.45) * uOpacity * outerMask;
        if (alpha < 0.01) discard;
        vec3 col = uColor * (1.0 + innerEdge * 0.65);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Delicate orbiting astral constellation ring shader for Percival's Merlin candidates
 * (strictly symmetric & unordered so真假梅林 remain indistinguishable).
 */
export function createAstralSigilMaterial(colorHex = 0xc29eff): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        vec2 c = vUv * 2.0 - 1.0;
        float r = length(c);
        float ang = atan(c.y, c.x);

        float ring1 = exp(-pow((r - 0.72) * 32.0, 2.0));
        float ring2 = exp(-pow((r - 0.56) * 36.0, 2.0)) * 0.55;
        float dashes = 0.5 + 0.5 * sin(ang * 12.0 - uTime * 1.8);
        float twinStars = pow(0.5 + 0.5 * cos(ang * 2.0 + uTime * 2.2), 16.0) * exp(-pow((r - 0.72) * 14.0, 2.0));
        float halo = smoothstep(0.45, 0.72, r) * smoothstep(0.95, 0.72, r) * 0.24;

        float outerMask = smoothstep(0.94, 0.74, r);
        float alpha = (ring1 * (0.45 + 0.55 * dashes) + ring2 + twinStars * 1.2 + halo) * outerMask;
        if (alpha < 0.01) discard;
        vec3 col = mix(uColor, vec3(1.0, 0.97, 1.0), clamp(twinStars, 0.0, 0.9));
        gl_FragColor = vec4(col * 1.2, clamp(alpha, 0.0, 0.92));
      }
    `,
  });
}

/**
 * Generates a soft radial velvety Contact Ambient Occlusion shadow texture so every
 * sculpted 3D model sits firmly grounded on the Obsidian Round Table.
 */
export function createContactAOTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 4, half, half, half);
  grad.addColorStop(0, "rgba(0, 0, 0, 0.88)");
  grad.addColorStop(0.45, "rgba(0, 0, 0, 0.56)");
  grad.addColorStop(0.76, "rgba(0, 0, 0, 0.16)");
  grad.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
