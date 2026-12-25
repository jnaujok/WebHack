// Physically based surfaces. Every lit thing in the game is a MeshStandardMaterial, and each one
// gets the same additions here: a generated normal, roughness and colour-variation map for what it
// is made of (stone, wood, metal, or something soft), light and reflections from the environment
// image in the floor's own colours, ambient occlusion and contact shadows from the screen, haze in
// the air, and on smooth things (water, glass, polished metal) reflections of what is on screen.
//
// The additions are patched into MeshStandardMaterial itself (installSurfaces), so models loaded
// from files, copies made with clone() and materials made by phong() and lambert() below all get
// them without registering anywhere. A material says what it is made of in userData.finish.
import {
    Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, Matrix4, MeshBasicMaterial, MeshStandardMaterial, PointsMaterial, RepeatWrapping, ShaderChunk, SpriteMaterial, Vector2, Vector4,
    WebGLRenderTarget,
} from 'three';
import { NOISE } from './glsl.js';
import { LIVING, livingFrame, livingKey, livingParts, THICKNESS } from './living.js';
import { Pass } from './screen.js';
import { shadowFrame, softShadowCode } from './shadows.js';
import { CAUSTICS, SURFACE as WATER_SURFACE, waterFrame, waveOf } from './water.js';

// --- Texture maps ----------------------------------------------------------

/**
 * Each finish is two tiling textures, drawn once by the graphics card at the start:
 *   relief: normal map in RG, roughness in B (0.5 leaves the material's own), cavity occlusion in A
 *   tint:   colour variation in RGB (0.5 is neutral), polished spots in A
 * size: metres that one repeat covers. bump: strength of the normal map.
 */
const FINISHES = {
    stone: { index: 0, size: 3, bump: 0.4, steep: 0.2 },
    wood: { index: 1, size: 1.6, bump: 0.4, steep: 0.12 },
    metal: { index: 2, size: 1.2, bump: 0.3, steep: 0.1 },
    soft: { index: 3, size: 0.9, bump: 0.3, steep: 0.1 },
};

const BAKE = /* glsl */ `
  ${NOISE}
  uniform int finish; uniform bool relief; uniform float texel; uniform float steep;

  struct Skin { float height; float rough; float cavity; vec3 tint; float bare; };

  Skin stone(vec2 uv) {
    Skin s;
    float broad = tileFbm(uv, vec2(3.0), 4, 1.0);
    vec2 bent = uv + vec2(tileFbm(uv, vec2(4.0), 3, 21.0), tileFbm(uv, vec2(4.0), 3, 31.0)) * 0.05;
    float crack = smoothstep(0.82, 0.98, 1.0 - abs(tileFbm(bent, vec2(5.0), 5, 7.0)) * 4.0);
    float grain = tileFbm(uv, vec2(40.0), 3, 11.0);
    float pits = 0.0;
    for (int k = 0; k < 2; k++) {
      vec3 c = tileCells(bent, 9.0 * exp2(float(k)), 40.0 + float(k));
      float r = 0.10 + 0.14 * c.z;
      pits += (1.0 - smoothstep(0.0, 1.0, c.x / r)) * exp2(-float(k)) * step(0.5, c.z);
    }
    s.height = broad * 0.35 + grain * 0.12 - pits * 0.14 - crack * 0.12;
    s.cavity = clamp(1.0 - pits * 0.5 - crack * 0.55, 0.3, 1.0);
    s.rough = clamp(0.5 + grain * 0.2 + pits * 0.1 - broad * 0.14, 0.25, 0.75);
    float patches = tileFbm(uv, vec2(2.0), 5, 61.0);
    s.tint = vec3(0.5) * (1.0 + patches * 0.34 + grain * 0.2) * mix(0.8, 1.0, s.cavity);
    s.tint *= mix(vec3(1.05, 1.0, 0.93), vec3(0.94, 0.99, 1.06), smoothstep(-0.2, 0.2, patches));
    s.bare = 0.0;
    return s;
  }

  Skin wood(vec2 uv) {
    Skin s;
    float wave = tileFbm(uv, vec2(2.0, 3.0), 3, 5.0);
    float rings = tileNoise(vec2(uv.x * 2.0, (uv.y + wave * 0.08) * 28.0), vec2(2.0, 28.0), 9.0);
    float fibre = tileNoise(vec2(uv.x * 6.0, uv.y * 160.0), vec2(6.0, 160.0), 13.0);
    float worn = tileFbm(uv, vec2(3.0), 4, 17.0);
    s.height = rings * 0.10 + fibre * 0.05;
    s.cavity = clamp(1.0 + min(0.0, rings) * 0.5, 0.6, 1.0);
    s.rough = clamp(0.5 + fibre * 0.12 - rings * 0.1 - worn * 0.15, 0.3, 0.7);
    s.tint = vec3(0.5) * (1.0 + rings * 0.4 + fibre * 0.18 + worn * 0.3);
    s.bare = 0.0;
    return s;
  }

  float scratches(vec2 uv, vec2 along, float seed) {
    return pow(max(0.0, 1.0 - abs(tileNoise(uv * along, along, seed)) * 9.0), 6.0);
  }

  Skin metal(vec2 uv) {
    Skin s;
    float grime = tileFbm(uv, vec2(4.0), 5, 71.0);
    float fine = tileFbm(uv, vec2(32.0), 4, 81.0);
    float scratch = clamp(scratches(uv, vec2(6.0, 96.0), 91.0) + scratches(uv.yx, vec2(5.0, 80.0), 95.0), 0.0, 1.0) * smoothstep(-0.1, 0.25, grime);
    float dents = tileFbm(uv, vec2(7.0), 3, 99.0); // beaten on an anvil, not rolled in a mill
    s.height = dents * 0.10 + fine * 0.012 - scratch * 0.02;
    s.cavity = 1.0;
    s.rough = clamp(0.5 + grime * 0.32 + fine * 0.08, 0.2, 0.85);
    s.tint = vec3(0.5) * (0.92 + grime * 0.35 + dents * 0.2);
    s.bare = scratch * 0.7;
    return s;
  }

  // Cloth, hide, skin, slime: nothing with a pattern, only an uneven surface.
  Skin soft(vec2 uv) {
    Skin s;
    float mottle = tileFbm(uv, vec2(5.0), 4, 121.0);
    float fine = tileFbm(uv, vec2(44.0), 3, 131.0);
    s.height = fine * 0.07 + mottle * 0.08;
    s.cavity = clamp(1.0 + min(0.0, fine) * 0.5, 0.7, 1.0);
    s.rough = clamp(0.5 + fine * 0.1 + mottle * 0.08, 0.35, 0.65);
    s.tint = vec3(0.5) * (1.0 + mottle * 0.3 + fine * 0.14);
    s.bare = 0.0;
    return s;
  }

  Skin skin(vec2 uv) { if (finish == 0) return stone(uv); if (finish == 1) return wood(uv); if (finish == 2) return metal(uv); return soft(uv); }

  void main() {
    Skin s = skin(uv0);
    if (!relief) { gl_FragColor = vec4(s.tint, s.bare); return; }
    float dx = skin(uv0 + vec2(texel, 0.0)).height - skin(uv0 - vec2(texel, 0.0)).height;
    float dy = skin(uv0 + vec2(0.0, texel)).height - skin(uv0 - vec2(0.0, texel)).height;
    vec3 n = normalize(vec3(-vec2(dx, dy) / (2.0 * texel) * steep, 1.0));
    gl_FragColor = vec4(n.xy * 0.5 + 0.5, s.rough, s.cavity);
  }`;

function pixel(r, g, b, a) {
    const t = new DataTexture(new Uint8Array([r, g, b, a]), 1, 1);
    t.needsUpdate = true;
    return t;
}
// What a surface reads before the maps are drawn, on the lowest graphics level, and for 'smooth'.
const FLAT_RELIEF = pixel(128, 128, 128, 255);
const FLAT_TINT = pixel(128, 128, 128, 0);
const WHITE = pixel(255, 255, 255, 255);

const maps = { smooth: { whReliefMap: { value: FLAT_RELIEF }, whTintMap: { value: FLAT_TINT }, whTile: { value: new Vector2(1, 0) } } };
for (const [name, { size, bump }] of Object.entries(FINISHES)) {
    maps[name] = { whReliefMap: { value: FLAT_RELIEF }, whTintMap: { value: FLAT_TINT }, whTile: { value: new Vector2(1 / size, bump) } };
}
let baked = [];

/** Draws every finish's maps at size x size pixels. Call again after a lost graphics context. */
export function bakeSurfaces(renderer, size) {
    for (const target of baked) target.dispose();
    baked = [];
    const pass = new Pass({ finish: { value: 0 }, relief: { value: true }, texel: { value: 1 / size }, steep: { value: 0.1 } }, BAKE);
    for (const [name, { index, steep }] of Object.entries(FINISHES)) {
        for (const kind of ['whReliefMap', 'whTintMap']) {
            const target = new WebGLRenderTarget(size, size, {
                depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter,
                wrapS: RepeatWrapping, wrapT: RepeatWrapping, anisotropy: 4,
            });
            pass.u.finish.value = index;
            pass.u.steep.value = steep;
            pass.u.relief.value = kind === 'whReliefMap';
            pass.run(renderer, target);
            maps[name][kind].value = target.texture;
            baked.push(target);
        }
    }
    renderer.setRenderTarget(null);
    pass.material.dispose();
}

// --- What the pipeline tells every surface, each frame -----------------------

export const frame = {
    whDetail: { value: 0 }, // 1: use the generated maps
    whScreen: { value: 0 }, // 1: the occlusion picture below is there
    whOcclusion: { value: WHITE }, // R: ambient occlusion, G: contact shadow of the hero's torch
    whTexel: { value: new Vector2(1, 1) },
    whEnvSky: { value: new Color(1, 1, 1) }, // the environment image is multiplied by these, by direction
    whEnvGround: { value: new Color(1, 1, 1) },
    whHaze: { value: new Vector4(0, 0, 0, 0) }, // rgb: the colour of the air, a: how thick, per metre
    whTorch: { value: new Vector4(0, 0, 0, 1e6) }, // xyz: the hero's torch, w: the height the air reaches
    whTorchGlow: { value: new Color(0, 0, 0) },
    whDepth: { value: null },
    whMotion: { value: null },
    whHistory: { value: null },
    whProject: { value: new Matrix4() },
    whUnproject: { value: new Matrix4() },
    whTick: { value: 0 },
    whSteps: { value: 0 }, // screen space reflection steps; 0 turns them off
    whParts: { value: new Vector4(0.6, 1, 1, 1) }, // how strong each part is: colour variation, normal maps, roughness maps, occlusion
    whGlow: { value: 1 }, // how much brighter than white the glowing things are; 0 leaves them as painted
    whView: { value: 0 }, // debug.js: 1 shows normals, 2 roughness, instead of light
};
export const WHITE_PIXEL = WHITE;

// --- The shader -------------------------------------------------------------

const VERTEX_HEAD = /* glsl */ `
  varying vec3 vTexAt; varying vec3 vTexN; varying mat3 vToView;`;

const VERTEX_BODY = /* glsl */ `
  #include <defaultnormal_vertex>
  {
    mat3 whWorld = mat3(modelMatrix);
    #ifdef USE_INSTANCING
      // The level's tiles: mapped in the world, so the stone runs on from one tile to the next.
      whWorld = whWorld * mat3(instanceMatrix);
      vTexAt = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
      vTexN = whWorld * normal;
      vToView = mat3(viewMatrix);
    #else
      // Everything else: mapped on the thing itself, in metres, in the pose it was made in, so the
      // surface stays put while it walks about.
      vec3 whSize = vec3(length(whWorld[0]), length(whWorld[1]), length(whWorld[2]));
      vTexAt = position * whSize;
      vTexN = normal / whSize;
      mat3 whPose = mat3(1.0);
      #ifdef USE_SKINNING
        whPose = mat3(skinMatrix);
      #endif
      vToView = mat3(modelViewMatrix) * whPose / max(whSize.x, 1e-6);
    #endif
  }`;

const FRAGMENT_HEAD = /* glsl */ `
  uniform sampler2D whReliefMap; uniform sampler2D whTintMap; uniform vec2 whTile;
  uniform float whDetail; uniform float whScreen; uniform sampler2D whOcclusion; uniform vec2 whTexel;
  uniform vec3 whEnvSky; uniform vec3 whEnvGround; uniform vec4 whParts; uniform int whView;
  uniform float whTick;
  uniform vec4 whHaze; uniform vec4 whTorch; uniform vec3 whTorchGlow;
  varying vec3 vTexAt; varying vec3 vTexN; varying mat3 vToView;

  ${CAUSTICS}
  #ifdef WH_WATER
    ${WATER_SURFACE}
  #endif
  vec3 whWorldAt(vec3 viewAt) { return cameraPosition + (vec4(viewAt, 0.0) * viewMatrix).xyz; }

  ${LIVING}

  // The air of the dungeon: thicker the further the eye looks through it, lit by the hero's torch.
  vec3 whAir(vec3 color, vec3 viewAt) {
    vec3 ray = (vec4(viewAt, 0.0) * viewMatrix).xyz;
    vec3 world = cameraPosition + ray;
    float span = cameraPosition.y - world.y;
    float inside = span > 1e-3 ? clamp((whTorch.w - world.y) / span, 0.0, 1.0) : 1.0;
    float thick = 1.0 - exp(-length(ray) * inside * whHaze.a);
    vec3 from = world - whTorch.xyz;
    return mix(color, whHaze.rgb + whTorchGlow / (1.0 + dot(from, from) * 0.3), thick);
  }

  #ifdef WH_SHINY
    uniform sampler2D whDepth; uniform sampler2D whMotion; uniform sampler2D whHistory;
    uniform mat4 whProject; uniform mat4 whUnproject; uniform int whSteps;

    float whDepthAt(vec2 uv) {
      vec4 p = whUnproject * vec4(uv * 2.0 - 1.0, textureLod(whDepth, uv, 0.0).r * 2.0 - 1.0, 1.0);
      return p.z / p.w;
    }

    // Follow the mirrored ray through the depth buffer. Returns last frame's light where it lands, and how much to trust it.
    vec4 whReflect(vec3 at, vec3 n, vec3 toEye, float rough) {
      float fade = 1.0 - smoothstep(0.30, 0.62, rough);
      if (fade <= 0.0 || whSteps <= 0) return vec4(0.0);
      float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy + whTick * 5.588238, vec2(0.06711056, 0.00583715))));
      float turn = noise * 6.2831853;
      vec3 dir = reflect(-toEye, n);
      vec3 side = normalize(cross(dir, abs(dir.x) > 0.7 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
      dir = normalize(dir + (side * cos(turn) + cross(dir, side) * sin(turn)) * rough * rough * 0.6 * fract(noise * 7.13));
      if (dot(dir, n) <= 0.0) return vec4(0.0);
      // Rays coming back at the camera would need the far side of things, which is not on screen.
      fade *= 1.0 - smoothstep(0.35, 0.85, dot(dir, toEye));
      if (fade <= 0.0) return vec4(0.0);

      const float REACH = 9.0;
      vec3 from = at + n * 0.03;
      float last = 0.0;
      for (int i = 0; i < 32; i++) {
        if (i >= whSteps) break;
        float t = (float(i) + noise) / float(whSteps);
        t = REACH * t * t + 0.06;
        vec3 p = from + dir * t;
        vec4 c = whProject * vec4(p, 1.0);
        vec2 uv = c.xy / c.w * 0.5 + 0.5;
        if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) break;
        float gap = whDepthAt(uv) - p.z;
        if (gap > 0.01 && gap < 0.3 + (t - last) * 1.2) {
          float lo = last, hi = t;
          for (int k = 0; k < 5; k++) {
            float mid = (lo + hi) * 0.5;
            p = from + dir * mid;
            c = whProject * vec4(p, 1.0);
            uv = c.xy / c.w * 0.5 + 0.5;
            if (whDepthAt(uv) > p.z) hi = mid; else lo = mid;
          }
          vec2 before = uv - textureLod(whMotion, uv, 0.0).zw;
          vec2 edge = smoothstep(vec2(0.0), vec2(0.08), before) * (1.0 - smoothstep(vec2(0.92), vec2(1.0), before));
          return vec4(min(textureLod(whHistory, before, 0.0).rgb, vec3(12.0)), fade * edge.x * edge.y * (1.0 - t / (REACH * 1.05)));
        }
        last = t;
      }
      return vec4(0.0);
    }
  #endif`;

const FRAGMENT_SURFACE = /* glsl */ `
  #include <color_fragment>
  float whLength = dot(vTexN, vTexN);
  vec3 whN = whLength > 1e-10 ? vTexN * inversesqrt(whLength) : vec3(0.0, 1.0, 0.0);
  vec4 whRelief = vec4(0.5, 0.5, 0.5, 1.0);
  vec4 whTint = vec4(0.5, 0.5, 0.5, 0.0);
  vec3 whBend = vec3(0.0);
  if (whDetail > 0.5) {
    // The maps are projected along the three axes and blended, which needs no unwrapping and shows no seams.
    vec3 whAxis = pow(abs(whN), vec3(5.0));
    whAxis /= whAxis.x + whAxis.y + whAxis.z;
    vec3 whAt = vTexAt * whTile.x;
    vec4 whX = texture2D(whReliefMap, whAt.yz), whY = texture2D(whReliefMap, whAt.zx), whZ = texture2D(whReliefMap, whAt.xy);
    whRelief = whX * whAxis.x + whY * whAxis.y + whZ * whAxis.z;
    whTint = texture2D(whTintMap, whAt.yz) * whAxis.x + texture2D(whTintMap, whAt.zx) * whAxis.y + texture2D(whTintMap, whAt.xy) * whAxis.z;
    whBend.yz += (whX.xy * 2.0 - 1.0) * whTile.y * whAxis.x;
    whBend.zx += (whY.xy * 2.0 - 1.0) * whTile.y * whAxis.y;
    whBend.xy += (whZ.xy * 2.0 - 1.0) * whTile.y * whAxis.z;
    // The models are flat-coloured on purpose: the maps add grain to that look and do not replace it.
    diffuseColor.rgb *= mix(vec3(1.0), whTint.rgb * 2.0, whParts.x);
    whTint.a *= whParts.z;
    whRelief.b = mix(0.5, whRelief.b, whParts.z);
    whBend *= whParts.y;
  }
  float whOcclude = mix(1.0, whRelief.a, 0.6 * whParts.w);
  float whContact = 1.0;
  #ifdef OPAQUE
    if (whScreen > 0.5) {
      vec2 whShade = textureLod(whOcclusion, gl_FragCoord.xy * whTexel, 0.0).rg;
      whOcclude *= mix(1.0, whShade.r, whParts.w);
      whContact = whShade.g;
    }
  #endif`;

const FRAGMENT_LIGHT = /* glsl */ `
  #include <lights_fragment_maps>
  {
    // The environment image is neutral: the floor's own light colours it, by direction.
    #if defined( USE_ENVMAP ) && defined( RE_IndirectDiffuse )
      iblIrradiance *= mix(whEnvGround, whEnvSky, 0.5 + 0.5 * inverseTransformDirection(geometryNormal, viewMatrix).y);
    #endif
    #if defined( RE_IndirectSpecular )
      #ifdef USE_ENVMAP
        radiance *= mix(whEnvGround, whEnvSky, 0.5 + 0.5 * inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix).y);
      #endif
      #ifdef WH_SHINY
        vec4 whSeen = whReflect(geometryPosition, geometryNormal, geometryViewDir, material.roughness);
        radiance = mix(radiance, whSeen.rgb, whSeen.a);
      #endif
      #ifdef WH_WATER
        whImage = whMirrored(whWorld, whWaves);
        radiance *= 1.0 - whImage.a; // laid over the water at the end instead
      #endif
    #endif
  }`;

const FRAGMENT_OCCLUDE = /* glsl */ `
  #include <aomap_fragment>
  {
    // Only light from all around is lost in corners. A lamp's own light is a matter for its shadow.
    reflectedLight.indirectDiffuse *= whOcclude;
    float whFacing = saturate(dot(geometryNormal, geometryViewDir));
    reflectedLight.indirectSpecular *= computeSpecularOcclusion(whFacing, whOcclude, material.roughness);
  }`;

const swap = (source, find, put) => {
    if (!source.includes(find)) throw new Error(`three.js shader changed: ${find} is missing`);
    return source.replace(find, put);
};

const POINT_SHADOW = 'directLight.color *= ( directLight.visible && receiveShadow ) ? getPointShadow(';

/**
 * Adds the surface code to a physically based material's shader. Called for every
 * MeshStandardMaterial once installSurfaces() has run; a material with an onBeforeCompile of its
 * own (tint.js) calls it from there.
 */
export function patchSurface(material, shader) {
    const finish = maps[material.userData.finish] ?? maps.soft;
    Object.assign(shader.uniforms, frame, waterFrame, shadowFrame, livingFrame, finish);
    shader.vertexShader = swap(swap(shader.vertexShader, '#include <common>', `#include <common>\n${VERTEX_HEAD}`), '#include <defaultnormal_vertex>', VERTEX_BODY);
    let f = shader.fragmentShader;
    if (material.userData.shiny) f = `#define WH_SHINY\n${f}`;
    const living = livingParts(material);
    Object.assign(shader.uniforms, living.uniforms);
    f = living.defines + f;
    if (material.userData.water) {
        f = `#define WH_WATER\n${f}`;
        shader.uniforms.whWave = waveOf(material);
    }
    f = swap(f, '#include <common>', `#include <common>\n${FRAGMENT_HEAD}`);
    f = swap(f, '#include <shadowmap_pars_fragment>', `${softShadowCode(swap)}\n${THICKNESS}`);
    f = swap(f, '#include <color_fragment>', FRAGMENT_SURFACE);
    f = swap(f, '#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = clamp(roughnessFactor * whRelief.b * 2.0 * (1.0 - 0.45 * whTint.a), 0.045, 1.0);`);
    f = swap(f, '#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      normal = normalize(normal + vToView * whBend * faceDirection);
      vec3 whWorld = whWorldAt(-vViewPosition);
      #ifdef WH_WATER
        vec4 whImage = vec4(0.0);
        vec3 whWake = whRing(whWorld.xz);
        vec2 whWaves = whSlope(whWorld.xz) + whWake.xy;
        normal = normalize((viewMatrix * vec4(-whWaves.x, 1.0, -whWaves.y, 0.0)).xyz);
        // Seen along its surface, water is a mirror and hides what is in it.
        diffuseColor.a = mix(diffuseColor.a, 1.0, pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 4.0));
        diffuseColor = mix(diffuseColor, vec4(whRingColor, 0.95), whWake.z * 0.8);
      #endif`);
    // The hero's torch is the one light with a shadow map: its shadow also gets the fine contact shadow.
    let lamps = swap(ShaderChunk.lights_fragment_begin, POINT_SHADOW, `
        #ifdef WH_FLESH
          whThick = whThickness(pointShadowMap[ i ], pointLightShadow.shadowMapSize, vPointShadowCoord[ i ], pointLightShadow.shadowCameraNear, pointLightShadow.shadowCameraFar);
        #endif
        #ifdef WH_RIM
          whTorchLight = directLight.color; whTorchTo = directLight.direction;
        #endif
        directLight.color *= whContact * whCaustic(whWorld);\n\t\t${POINT_SHADOW}`);
    lamps = swap(lamps, 'getPointLightInfo( pointLight, geometryPosition, directLight );', `getPointLightInfo( pointLight, geometryPosition, directLight );
        whThick = -1.0; whLamp = directLight.color;`);
    // The first of the RE_Direct calls is the point lights'.
    lamps = swap(lamps, 'RE_Direct( directLight,', `#ifdef WH_FLESH
          reflectedLight.directDiffuse += whThrough(whLamp, directLight.direction, geometryNormal, geometryViewDir, whThick) * RECIPROCAL_PI * diffuseColor.rgb;
        #endif
        RE_Direct( directLight,`);
    f = swap(f, '#include <lights_fragment_begin>', `float whThick = -1.0; vec3 whLamp = vec3(0.0), whTorchLight = vec3(0.0), whTorchTo = vec3(0.0, 1.0, 0.0);\n${lamps}`);
    f = swap(f, '#include <lights_fragment_maps>', FRAGMENT_LIGHT);
    f = swap(f, '#include <aomap_fragment>', FRAGMENT_OCCLUDE);
    f = swap(f, '#include <opaque_fragment>', `#ifdef WH_RIM
        outgoingLight += whEdge(normal, normalize(vViewPosition), mix(whEnvGround, whEnvSky, 0.7) * RECIPROCAL_PI, whTorchLight * RECIPROCAL_PI, whTorchTo) * mix(vec3(0.35), diffuseColor.rgb, 0.6);
      #endif
      #ifdef WH_WATER
        vec4 whShown = whReflected(vec4(outgoingLight, diffuseColor.a), whImage, saturate(dot(normal, normalize(vViewPosition))));
        outgoingLight = whShown.rgb;
        diffuseColor.a = whShown.a;
      #endif
      outgoingLight = whAir(outgoingLight, -vViewPosition);
      if (whView == 1) outgoingLight = normal * 0.5 + 0.5;
      if (whView == 2) outgoingLight = vec3(roughnessFactor);
      #include <opaque_fragment>`);
    shader.fragmentShader = f;
}

/** Materials with the same key share one compiled shader. */
export const surfaceKey = (material) => `wh-surface:${material.userData.shiny ? 'shiny' : 'plain'}${material.userData.water ? '-water' : ''}${livingKey(material)}`;

let installed = false;
export const surfacesInstalled = () => installed;

/** From now on every MeshStandardMaterial is drawn as a surface. Call before the first frame. */
export function installSurfaces() {
    if (installed) return;
    installed = true;
    MeshStandardMaterial.prototype.onBeforeCompile = function onBeforeCompile(shader) {
        patchSurface(this, shader);
    };
    MeshStandardMaterial.prototype.customProgramCacheKey = function customProgramCacheKey() {
        return surfaceKey(this);
    };
    // Unlit things that shine (aglow) go brighter than white, whatever colour the game gives them from frame to frame.
    for (const { prototype } of [MeshBasicMaterial, SpriteMaterial, PointsMaterial]) {
        prototype.onBeforeCompile = function onBeforeCompile(shader) {
            const gain = this.userData.glow;
            if (!gain) return;
            shader.uniforms.whGlow = frame.whGlow;
            shader.uniforms.whGain = { value: gain };
            shader.fragmentShader = swap(swap(shader.fragmentShader, '#include <common>', '#include <common>\nuniform float whGlow; uniform float whGain;'),
                '#include <opaque_fragment>', 'outgoingLight *= 1.0 + (whGain - 1.0) * whGlow;\n#include <opaque_fragment>');
        };
        prototype.customProgramCacheKey = function customProgramCacheKey() {
            return this.userData.glow ? 'wh-glow' : '';
        };
    }
}

// --- Making materials ---------------------------------------------------------

/** What a material is made of, from its name in the model file. */
export function finishFor(name = '', { metalness = 0, transparent = false, fallback = 'soft' } = {}) {
    if (transparent) return 'smooth';
    if (/wood|plank|bark|barrel|crate|timber/i.test(name)) return 'wood';
    if (metalness >= 0.5 || /metal|steel|iron|gold|brass|bronze|silver|copper|chain/i.test(name)) return 'metal';
    if (/stone|rock|brick|wall|floor|marble|statue|gr[ae]y|cobble|tile|main/i.test(name)) return 'stone';
    if (/glass|ceramic|crystal|gem|ice|water|fire|flame/i.test(name)) return 'smooth';
    return fallback;
}

const strongest = (color) => Math.max(color.r, color.g, color.b);

/**
 * A physically based material from the settings of a MeshPhongMaterial: shininess and the specular
 * colour become roughness. Also takes `finish` (see FINISHES; 'smooth' for none) and `metalness`.
 */
export function phong({ shininess = 30, specular = 0x111111, combine, reflectivity, refractionRatio, finish, ...rest } = {}) {
    const shine = Math.sqrt(Math.sqrt(2 / (shininess + 2))); // the roughness with highlights of the same width
    const strength = Math.min(1, strongest(new Color(specular)) * 3);
    const material = new MeshStandardMaterial({ roughness: shine + (1 - shine) * 0.4 * (1 - strength), metalness: 0, ...rest });
    const glossy = shininess >= 100 && strength > 0.5;
    material.userData.finish = finish ?? (material.metalness >= 0.5 ? 'metal' : glossy || material.transparent ? 'smooth' : 'soft');
    // Water, glass, ice and polished metal mirror what is around them.
    if (glossy || (material.metalness >= 0.5 && material.roughness < 0.45)) material.userData.shiny = true;
    return material;
}

/** A physically based material from the settings of a MeshLambertMaterial: matte. */
export function lambert({ combine, reflectivity, refractionRatio, finish, ...rest } = {}) {
    const material = new MeshStandardMaterial({ roughness: 0.9, metalness: 0, ...rest });
    material.userData.finish = finish ?? (material.transparent ? 'smooth' : 'soft');
    return material;
}

// The Modular Dungeon kit's materials, by name (its .mtl files hold only a colour each).
const KIT_LOOKS = [
    [/gold/i, { metalness: 0.9, roughness: 0.32 }],
    [/steel|iron|metal/i, { metalness: 0.85, roughness: 0.5 }],
    [/marble|ceramic/i, { roughness: 0.35 }],
    [/wood/i, { roughness: 0.72 }],
    [/fire/i, { roughness: 1, glow: 2.5 }],
];

/** The physically based material for one loaded from an .mtl file (a MeshPhongMaterial). */
export function fromKit(source, fallback = 'stone') {
    const { glow, ...look } = KIT_LOOKS.find(([pattern]) => pattern.test(source.name))?.[1] ?? { roughness: 0.86 };
    const params = { name: source.name, color: source.color, side: source.side, transparent: source.transparent, opacity: source.opacity, alphaTest: source.alphaTest, vertexColors: source.vertexColors, flatShading: source.flatShading, ...look };
    for (const key of ['map', 'alphaMap', 'emissiveMap', 'normalMap', 'bumpMap']) if (source[key]) params[key] = source[key];
    const material = new MeshStandardMaterial(params);
    if (glow) {
        material.emissive.copy(source.color);
        material.emissiveIntensity = glow;
    } else if (source.emissive) material.emissive.copy(source.emissive);
    material.userData.finish = finishFor(source.name, { metalness: material.metalness, transparent: material.transparent, fallback });
    if (material.metalness >= 0.5 && material.roughness < 0.45) material.userData.shiny = true;
    return material;
}

/**
 * Makes something unlit (a flame, a glowing eye) `gain` times brighter than its colour, so it blooms.
 * Its colour can still be changed at any time. Pages that draw without the pipeline show the plain colour.
 */
export function aglow(material, gain = 2.5) {
    material.userData.glow = gain;
    return material;
}

let dot = null;
/** A soft round speck for point clouds (dust, embers), which three.js otherwise draws as hard squares. */
export function softDot() {
    if (dot) return dot;
    const size = 32;
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const d = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / (size / 2);
            const v = Math.round(255 * Math.max(0, 1 - d) ** 2);
            data.fill(v, (y * size + x) * 4, (y * size + x) * 4 + 4);
        }
    }
    dot = new DataTexture(data, size, size);
    dot.magFilter = dot.minFilter = LinearFilter;
    dot.needsUpdate = true;
    return dot;
}
