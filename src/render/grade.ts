import {
  BufferGeometry, Data3DTexture, DataUtils, Float32BufferAttribute, HalfFloatType, LinearFilter, Mesh, OrthographicCamera, RGBAFormat, ShaderChunk, ShaderMaterial, Vector3,
  Color, Vector2, Vector4,
  type Fog, type FogExp2, type Material, type Object3D, type Texture,
  type WebGLRenderTarget, type WebGLRenderer,
} from 'three';
import { AIR_LAYERS, createAirLayers } from './sunbreaks';
import { reliefMap } from './relief';
import { DOF_DEEP, DOF_SIZE } from './depth-blur';

/**
 * A place's colour grade (plan §5.4). The numbers act on linear light, before tone mapping.
 * They are baked into a small linear-light 3D LUT at chapter creation, so review can tune each place.
 */
export interface Grade {
  /** Multiplies red, green and blue: above 1 in red and below 1 in blue warms the picture. */
  tint: readonly [number, number, number];
  exposure: number;
  /** 1 leaves the contrast alone. It pivots on middle grey. */
  contrast: number;
  /** 1 leaves the colours alone; 0 is grey. */
  saturation: number;
  /** How much darker the corners are, 0 to 1. */
  vignette: number;
  /** Film grain, as a fraction of the brightness. */
  grain: number;
}

/** Gården at ten in the morning: low warm sun, bright greens, a soft vignette. */
export const GARDEN_MORNING: Grade = {
  tint: [1.03, 1.0, 0.96],
  exposure: 1.04,
  contrast: 1.06,
  saturation: 1.04,
  vignette: 0.3,
  grain: 0.025,
};

/** A half-float 32³ lookup: 256 KiB, generated locally and never downloaded. */
export const LUT_SIZE = 32;
export const LUT_RANGE = 16;

/** Unclipped linear result: preserving negative corners makes interpolation exact for this affine grade. */
export function gradeColour(rgb: readonly number[], grade: Grade): [number, number, number] {
  const colour = rgb.map((v, i) => v * grade.exposure * grade.tint[i]!);
  const light = colour[0]! * 0.2126 + colour[1]! * 0.7152 + colour[2]! * 0.0722;
  return colour.map((v) => ((light + (v - light) * grade.saturation) - 0.18) * grade.contrast + 0.18) as [number, number, number];
}

export function createGradeLut(grade: Grade): Data3DTexture {
  const data = new Uint16Array(LUT_SIZE ** 3 * 4);
  let i = 0;
  for (let b = 0; b < LUT_SIZE; b++) for (let g = 0; g < LUT_SIZE; g++) for (let r = 0; r < LUT_SIZE; r++) {
    const colour = gradeColour([r, g, b].map((v) => v * LUT_RANGE / (LUT_SIZE - 1)), grade);
    for (const value of colour) data[i++] = DataUtils.toHalfFloat(value);
    data[i++] = DataUtils.toHalfFloat(1);
  }
  const texture = new Data3DTexture(data, LUT_SIZE, LUT_SIZE, LUT_SIZE);
  texture.name = 'place-grade-lut';
  texture.format = RGBAFormat;
  texture.type = HalfFloatType;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Haze is linear light on every tier, before grading and Neutral/sRGB output. Low then grades in the
 * material; HDR grades the completed scene. Keep three's distance/density uniforms, but not fogColor:
 * three converts that colour to display space when drawing straight to the canvas.
 */
export function createMaterialGrade(grade: Grade, haze: Fog | FogExp2 | null = null) {
  const enabled = { value: 0 };
  const patched = new WeakSet<Material>();
  const uniforms = {
    placeGradeEnabled: enabled, placeTint: { value: new Vector3(...grade.tint) },
    placeExposure: { value: grade.exposure }, placeContrast: { value: grade.contrast },
    placeSaturation: { value: grade.saturation },
    // Keep the colour object itself: nightfall changes it without recompiling any material.
    ...(haze ? { placeHazeLinear: { value: haze.color } } : {}),
  };
  return {
    setEnabled(on: boolean) { enabled.value = on ? 1 : 0; },
    apply(root: Object3D) {
      root.traverse((object) => {
        const material = (object as Mesh).material;
        for (const one of material ? (Array.isArray(material) ? material : [material]) : []) {
          if (patched.has(one)) continue;
          patched.add(one);
          const before = one.onBeforeCompile;
          const key = one.customProgramCacheKey.bind(one);
          one.customProgramCacheKey = () => `${key()}:place-grade-v2:${haze ? 'haze' : 'clear'}`;
          one.onBeforeCompile = (shader, renderer) => {
            before.call(one, shader, renderer);
            Object.assign(shader.uniforms, uniforms);
            shader.fragmentShader = /* glsl */ `uniform float placeGradeEnabled;
              uniform vec3 placeTint;
              uniform float placeExposure, placeContrast, placeSaturation;
              ` + shader.fragmentShader;
            const point = shader.fragmentShader.includes('#include <tonemapping_fragment>')
              ? '#include <tonemapping_fragment>' : '#include <colorspace_fragment>';
            // Compose locally with water/caustics and other patches. Never rewrite ShaderChunk globally:
            // a separate view or an unpatched material still owns three's ordinary fog/output path.
            if (haze && shader.fragmentShader.includes('#include <fog_fragment>')) {
              shader.fragmentShader = 'uniform vec3 placeHazeLinear;\n' + shader.fragmentShader
                .replace('#include <fog_fragment>', '')
                .replace(point, ShaderChunk.fog_fragment.replace('fogColor', 'placeHazeLinear') + '\n' + point);
            }
            shader.fragmentShader = shader.fragmentShader.replace(point, /* glsl */ `
              if (placeGradeEnabled > 0.5) {
                vec3 graded = gl_FragColor.rgb * placeExposure * placeTint;
                float light = dot(graded, vec3(0.2126, 0.7152, 0.0722));
                graded = mix(vec3(light), graded, placeSaturation);
                gl_FragColor.rgb = max((graded - 0.18) * placeContrast + 0.18, 0.0);
              }
              ` + point);
          };
          one.needsUpdate = true;
        }
      });
    },
  };
}

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform vec3 tint;
  uniform float exposure;
  uniform sampler3D tLut;
  uniform float lutOffset;
  uniform sampler2D tBlur;
  uniform sampler2D tDepth;
  uniform float blurEnabled, dofDeep;
  uniform sampler2D tShade;
  uniform float shadeOn;
  uniform vec3 depthCamera;
  uniform float vignette;
  uniform float cinema;
  uniform float smoothEdges;
  uniform float foreShade;
  uniform vec2 sceneTexel;

  // The edges' smoothing (FXAA, after Timothy Lottes): where the light changes sharply from pixel to pixel, the
  // picture is read along the edge and blended, so his outline, the candy and the logs have no stair steps.
  float edgeLight(vec3 c) { return dot(c / (1.0 + c), vec3(0.299, 0.587, 0.114)); }
  vec3 smoothed(vec2 uv) {
    vec3 m = texture2D(tDiffuse, uv).rgb;
    vec3 nw = texture2D(tDiffuse, uv + vec2(-0.5, -0.5) * sceneTexel).rgb;
    vec3 ne = texture2D(tDiffuse, uv + vec2(0.5, -0.5) * sceneTexel).rgb;
    vec3 sw = texture2D(tDiffuse, uv + vec2(-0.5, 0.5) * sceneTexel).rgb;
    vec3 se = texture2D(tDiffuse, uv + vec2(0.5, 0.5) * sceneTexel).rgb;
    float lm = edgeLight(m), lnw = edgeLight(nw), lne = edgeLight(ne), lsw = edgeLight(sw), lse = edgeLight(se);
    float least = min(lm, min(min(lnw, lne), min(lsw, lse)));
    float most = max(lm, max(max(lnw, lne), max(lsw, lse)));
    if (most - least < max(0.04, most * 0.12)) return m;
    vec2 way = vec2(-((lnw + lne) - (lsw + lse)), (lnw + lsw) - (lne + lse));
    float reduce = max((lnw + lne + lsw + lse) * 0.03125, 1.0 / 128.0);
    way = clamp(way / (min(abs(way.x), abs(way.y)) + reduce), vec2(-8.0), vec2(8.0)) * sceneTexel;
    vec3 a = 0.5 * (texture2D(tDiffuse, uv + way * (1.0 / 3.0 - 0.5)).rgb + texture2D(tDiffuse, uv + way * (2.0 / 3.0 - 0.5)).rgb);
    vec3 b = a * 0.5 + 0.25 * (texture2D(tDiffuse, uv - way * 0.5).rgb + texture2D(tDiffuse, uv + way * 0.5).rgb);
    float lb = edgeLight(b);
    return (lb < least || lb > most) ? a : b;
  }
  uniform float grain;
  uniform float seed;
  uniform float glow;
  uniform sampler2D tBloom;
  uniform float airOn;
  uniform sampler2D tShafts;
  uniform vec3 airLight, airHaze;
  uniform vec4 airShape, airEye;
  varying vec2 vUv;

  ${DOF_SIZE}
  ${AIR_LAYERS}

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
  }

  void main() {
    vec3 scene = smoothEdges > 0.5 ? smoothed(vUv) : texture2D(tDiffuse, vUv).rgb;
    // The shade where things meet (./contact-shade.ts): darker where a point sees less of the sky.
    if (shadeOn > 0.0) scene *= 1.0 - shadeOn * (1.0 - texture2D(tShade, vUv).r);
    if (blurEnabled > 0.5) {
      // High's depth of field (./depth-blur.ts): where the picture is sharp is judged here, at full resolution,
      // so the play plane keeps every pixel; where a near blur spills over it, that is taken as it is.
      float d = texture2D(tDepth, vUv).r;
      float size = abs(dofSize(dofDistance(d, depthCamera), depthCamera.z, dofDeep)) * float(textureSize(tDepth, 0).y);
      vec4 soft = texture2D(tBlur, vUv);
      scene = mix(scene, soft.rgb, max(smoothstep(0.75, 2.5, size), smoothstep(0.0, 0.1, soft.a)));
      // What stands between him and the lens lies in its own shade, as Unravel's foreground does: darker and a
      // little cooler the nearer it is, so the picture is framed and the eye goes to the play.
      float nearer = (1.0 - smoothstep(0.62, 0.95, dofDistance(d, depthCamera) / depthCamera.z)) * foreShade;
      scene *= mix(vec3(1.0), vec3(0.48, 0.53, 0.6), nearer);
    }
    // Blend a tight halo with the light scattered over a wider area. The pyramid is generated
    // from thresholded HDR, so a dark silhouette cannot scatter into the sky.
    if (glow > 0.0) {
      float radius = clamp(log2(1.0 / (sceneTexel.y * 620.0)), -.3, 1.65);
      vec3 aura = .36 * textureLod(tBloom, vUv, .75 + radius).rgb;
      aura += .38 * textureLod(tBloom, vUv, 2.02 + radius).rgb;
      aura += .26 * textureLod(tBloom, vUv, 3.64 + radius).rgb;
      scene += aura * glow;
    }
    // The air (./light-shafts.ts): a haze that takes what is far, thicker low down, and the shafts of light.
    if (airOn > 0.5) {
      float d = texture2D(tDepth, vUv).r;
      float dist = depthCamera.x * depthCamera.y / (depthCamera.y - (depthCamera.y - depthCamera.x) * min(d, 0.99999));
      float up = vUv.y * 2.0 - 1.0;
      float low = exp(-max(airEye.x + up * airEye.y * dist - airEye.z, 0.0) / airEye.w);
      float open = step(0.99999, d);
      scene = mix(scene, airHaze, mix(smoothstep(airShape.x, airShape.y, dist) * airShape.z * (0.45 + 0.55 * low), airShape.w * (1.0 - smoothstep(-0.25, 0.5, up)), open));
      // Sky light has travelled through more air behind the actors than in
      // front. Keep the silhouettes clear even in a bright gap in the crowns.
      float backlit = smoothstep(-1.5, 6.5, dist - depthCamera.z);
      float shaft = texture2D(tShafts, vUv).r;
      scene += shaft * airLight * mix(.46, 1.14, backlit) * (1.0 - .83 * open);
      float mist = (1.0 - open) * low * backlit * min(.105, airShape.z * .37);
      scene = mix(scene, airHaze, mist);
      scene = suspendedLight(scene, vUv, dist, airEye.z, shaft, airHaze);
    }
    float light = dot(scene * exposure * tint, vec3(0.2126, 0.7152, 0.0722));
    // Scale exceptionally bright HDR values into the LUT, then extrapolate the affine grade about its
    // black offset. Highlights remain HDR until OutputPass applies Neutral and sRGB exactly once.
    float scale = max(1.0, max(scene.r, max(scene.g, scene.b)) / LUT_RANGE);
    vec3 uvw = vec3(0.5 / LUT_SIZE) + max(scene, 0.0) / (scale * LUT_RANGE) * (1.0 - 1.0 / LUT_SIZE);
    vec3 colour = (texture(tLut, uvw).rgb - lutOffset) * scale + lutOffset;
    // The film's look (setCinema): warm in the light, cool and a little teal in the shadows, as Unravel's
    // pictures are, and the corners a little darker still, as a lens's are.
    if (cinema > 0.0) {
      float lit = dot(colour, vec3(0.2126, 0.7152, 0.0722));
      float shadow = 1.0 - smoothstep(0.02, 0.22, lit);
      float high = smoothstep(0.25, 1.0, lit);
      colour *= mix(vec3(1.0), vec3(0.93, 0.99, 1.07), shadow * cinema) * mix(vec3(1.0), vec3(1.07, 1.01, 0.9), high * cinema);
      // A little more depth to the colours and the dark, as a film's: contrast about middle grey, and saturation.
      colour = 0.18 * pow(max(colour, 0.0) / 0.18, vec3(1.0 + 0.1 * cinema));
      float grey = dot(colour, vec3(0.2126, 0.7152, 0.0722));
      colour = max(mix(vec3(grey), colour, 1.0 + 0.045 * cinema), 0.0);
      // A cool toe keeps texture below middle grey, especially under the
      // canopy and beside the night water. Roll it away before skin tones.
      colour += cinema * vec3(.004, .009, .015) * shadow * (1.0 - smoothstep(.04, .23, grey));
    }
    colour *= 1.0 - (vignette + 0.12 * cinema) * smoothstep(0.3, 0.95, length(vUv - 0.5) * 1.35);
    colour += (hash(vUv * 937.0 + seed) - 0.5) * grain * (0.2 + light);
    gl_FragColor = vec4(max(colour, 0.0), 1.0);
  }
`;

/** What WebGLRenderer.setEffects() takes in r186: it reads one buffer and draws into the other. */
export interface Effect {
  render(renderer: WebGLRenderer, writeBuffer: WebGLRenderTarget, readBuffer: WebGLRenderTarget): void;
  setSize(width: number, height: number): void;
}

/** The grading pass, which can also glow. */
export interface GradePass extends Effect {
  readonly layers: ReturnType<typeof createAirLayers>;
  /** How strongly light spills round what is brightest: 0 is off, as on Mid. */
  setGlow(strength: number): void;
  setBloom(texture: Texture | null): void;
  /** `deep`: how far behind the play plane is sharp, in EL (./depth-blur.ts). */
  setDepthBlur(texture: Texture | null, depth: Texture | null, near: number, far: number, cameraZ: number, deep?: number): void;
  /** How deep the shade on the foreground between him and the lens is: 0 is none, as in the colour tests. */
  setForeShade(strength: number): void;
  /** Whether the edges are smoothed (FXAA). Off in the colour tests and where the browser draws without a GPU. */
  setSmoothEdges(on: boolean): void;
  /** The shade where things meet (./contact-shade.ts) and how strong it is; null: none. */
  setShade(texture: Texture | null, strength: number): void;
  /** How much of the film's look: warm light, cool shadows, darker corners. 0 is none, as in the colour tests. */
  setCinema(strength: number): void;
  /** The air of ./light-shafts.ts, which reads the depth that setDepthBlur gives. Null: none. */
  setAir(air: GradeAir | null): void;
}

/**
 * The air: the shafts' picture and their light (linear, with its strength), the haze's colour, where it begins and
 * is full (EL from the camera) and how much on what stands and on the far layers, and the eye: the camera's height,
 * the tangent of half its view, the ground's height and how many EL the haze takes to thin upwards.
 */
export interface GradeAir { shafts: Texture | null; light: Color; haze: Color; shape: Vector4; eye: Vector4 }

/** In linear light, 1 is white. What glows is what is nearly that bright and brighter: the sun on something pale, a lit window, a glint. */
export const GLOW_FROM = 0.72;
/** High's glow. Gentle: it must never read as a haze over the picture. */
export const GLOW_ON_HIGH = 0.6;

/**
 * The one grading pass of Mid and High (plan §6.5): grade, vignette and grain in a single full-screen draw,
 * and on High a glow round what is brightest. Tone mapping and the sRGB conversion are applied by the
 * renderer after it. High reads a half-resolution HDR bloom texture; all switches in this pass are uniforms.
 */
export function createGradePass(grade: Grade): GradePass {
  const layers = createAirLayers();
  const material = new ShaderMaterial({
    defines: { LUT_SIZE: LUT_SIZE.toFixed(1), LUT_RANGE: LUT_RANGE.toFixed(1) },
    uniforms: {
      layerBasis: { value: layers.basis }, layerEye: { value: layers.eye },
      layerAmount: { value: layers.amount }, tAirNoise: { value: reliefMap() },
      glow: { value: 0 },
      tBloom: { value: null },
      airOn: { value: 0 }, tShafts: { value: null }, airLight: { value: new Color(0, 0, 0) }, airHaze: { value: new Color() },
      airShape: { value: new Vector4(1, 2, 0, 0) }, airEye: { value: new Vector4(0, 0.27, 0, 1) },
      tDiffuse: { value: null },
      tint: { value: new Vector3(...grade.tint) },
      exposure: { value: grade.exposure },
      tLut: { value: createGradeLut(grade) },
      lutOffset: { value: 0.18 * (1 - grade.contrast) },
      tBlur: { value: null }, tDepth: { value: null }, blurEnabled: { value: 0 }, dofDeep: { value: DOF_DEEP },
      tShade: { value: null }, shadeOn: { value: 0 },
      depthCamera: { value: new Vector3(0.1, 140, 10) },
      vignette: { value: grade.vignette },
      cinema: { value: 0 },
      smoothEdges: { value: 0 }, sceneTexel: { value: new Vector2(1, 1) }, foreShade: { value: 0 },
      grain: { value: grade.grain },
      seed: { value: 0 },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    depthTest: false,
    depthWrite: false,
  });
  // One triangle that covers the screen: cheaper than a quad, and it has no seam.
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  geometry.setAttribute('uv', new Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const triangle = new Mesh(geometry, material);
  triangle.frustumCulled = false;
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

  return {
    layers,
    render(renderer, writeBuffer, readBuffer) {
      material.uniforms.tDiffuse!.value = readBuffer.texture;
      (material.uniforms.sceneTexel!.value as Vector2).set(1 / Math.max(1, readBuffer.width), 1 / Math.max(1, readBuffer.height));
      // The grain moves a little each frame, like film. It is far too faint to flicker.
      material.uniforms.seed!.value = (material.uniforms.seed!.value + 0.371) % 97;
      renderer.setRenderTarget(writeBuffer);
      renderer.render(triangle, camera);
    },
    // Only the effect targets depend on size; LUT/vignette/grain use normalized coordinates.
    setSize() {},
    setBloom(texture) { material.uniforms.tBloom!.value = texture; },
    setDepthBlur(texture, depth, near, far, cameraZ, deep = DOF_DEEP) {
      material.uniforms.dofDeep!.value = deep;
      material.uniforms.tBlur!.value = texture;
      material.uniforms.tDepth!.value = depth;
      material.uniforms.blurEnabled!.value = texture ? 1 : 0;
      (material.uniforms.depthCamera!.value as Vector3).set(near, far, cameraZ);
    },
    setForeShade(strength) {
      material.uniforms.foreShade!.value = Math.max(0, Math.min(1, strength));
    },
    setSmoothEdges(on) {
      material.uniforms.smoothEdges!.value = on ? 1 : 0;
    },
    setShade(texture, strength) {
      material.uniforms.tShade!.value = texture;
      material.uniforms.shadeOn!.value = texture ? Math.max(0, Math.min(1, strength)) : 0;
    },
    setCinema(strength) {
      material.uniforms.cinema!.value = Math.max(0, Math.min(1, strength));
    },
    setGlow(strength) {
      material.uniforms.glow!.value = Math.max(0, strength);
    },
    setAir(air) {
      const u = material.uniforms;
      u.airOn!.value = air ? 1 : 0;
      if (!air) return;
      u.tShafts!.value = air.shafts;
      (u.airLight!.value as Color).copy(air.light);
      (u.airHaze!.value as Color).copy(air.haze);
      (u.airShape!.value as Vector4).copy(air.shape);
      (u.airEye!.value as Vector4).copy(air.eye);
    },
  };
}
