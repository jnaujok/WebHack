// Draws a frame in high dynamic range: depth, normals and velocity first; ambient occlusion and
// contact shadows from those; the lit scene; then temporal anti-aliasing, motion blur, bloom, and
// a film-like tone curve on the way to the screen. What each graphics level leaves out is in
// quality.js; what every surface does with the pictures made here is in surfaces.js.
import {
    Color, DepthTexture, DoubleSide, FloatType, HalfFloatType, LinearFilter, Matrix4, NearestFilter, NoToneMapping, NormalBlending, RGFormat,
    ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderTarget,
} from 'three';
import { Bloom } from './bloom.js';
import { DebugView, SURFACE_VIEWS } from './debug.js';
import { Environment, ENVIRONMENT_MEAN } from './environment.js';
import { CURVES, Features, viewFromSearch } from './features.js';
import { Governor, LEVEL_NAMES, CHOICES, choiceFromSearch, guessLevel, savedChoice } from './quality.js';
import { livingFrame } from './living.js';
import { Pass } from './screen.js';
import { shadowFrame } from './shadows.js';
import { Shafts } from './shafts.js';
import { Water, waterFrame } from './water.js';
import { bakeSurfaces, frame, installSurfaces, WHITE_PIXEL } from './surfaces.js';

/** Objects on this layer are solid: they are in the depth and velocity pass. */
export const SOLID = 1;

const LUMA = 'float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }';

const POSITIONS = /* glsl */ `
  uniform sampler2D depth; uniform mat4 unproject;
  vec3 positionAt(vec2 uv) {
    vec4 p = unproject * vec4(uv * 2.0 - 1.0, textureLod(depth, uv, 0.0).r * 2.0 - 1.0, 1.0);
    return p.xyz / p.w;
  }`;

/** Ground truth ambient occlusion in R, and screen space shadows of the hero's torch, for fine contact, in G. */
const OCCLUSION = /* glsl */ `
  ${POSITIONS}
  uniform sampler2D motion; uniform mat4 project; uniform vec4 torchView; uniform vec2 parts; uniform vec2 texel; uniform float tick;

  float noise(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

  vec3 normalAt(vec2 uv) {
    vec2 e = textureLod(motion, uv, 0.0).xy;
    vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y));
    float t = max(-n.z, 0.0);
    n.x += n.x >= 0.0 ? -t : t;
    n.y += n.y >= 0.0 ? -t : t;
    return normalize(n);
  }

  float ambient(vec3 at, vec3 n, float turn, float jitter) {
    const float RADIUS = 1.1; // metres
    vec3 eye = normalize(-at);
    float reach = min(RADIUS * project[1][1] * 0.5 / -at.z, 0.12); // in screen heights
    float aspect = texel.y / texel.x;
    float open = 0.0;
    for (int s = 0; s < AO_SLICES; s++) {
      float phi = (float(s) + turn) * 3.14159265 / float(AO_SLICES);
      vec2 dir = vec2(cos(phi), sin(phi));
      vec3 flat3 = vec3(dir, 0.0);
      vec3 axis = normalize(cross(flat3, eye));
      vec3 across = flat3 - dot(flat3, eye) * eye;
      vec3 inSlice = n - axis * dot(n, axis);
      float size = max(length(inSlice), 1e-4);
      float cosN = clamp(dot(inSlice, eye) / size, 0.0, 1.0);
      float tiltN = sign(dot(across, inSlice)) * acos(cosN);
      float arc = 0.0;
      for (int side = 0; side < 2; side++) {
        float sgn = side == 0 ? -1.0 : 1.0;
        float horizon = cos(tiltN + sgn * 1.5707963);
        float low = horizon;
        for (int k = 0; k < AO_STEPS; k++) {
          float r = (float(k) + jitter) / float(AO_STEPS);
          vec2 uv = uv0 + sgn * dir * vec2(1.0 / aspect, 1.0) * (r * r * reach + 1.5 * texel.y);
          vec3 d = positionAt(uv) - at;
          float far = length(d);
          horizon = max(horizon, mix(dot(d, eye) / max(far, 1e-4), low, smoothstep(RADIUS * 0.4, RADIUS, far)));
        }
        float h = sgn * acos(clamp(horizon, -1.0, 1.0));
        arc += 0.25 * (cosN + 2.0 * h * sin(tiltN) - cos(2.0 * h - tiltN));
      }
      open += size * arc;
    }
    return clamp(open / float(AO_SLICES), 0.0, 1.0);
  }

  float contact(vec3 at, vec3 n, float jitter) {
    if (torchView.w < 0.5) return 1.0;
    vec3 to = torchView.xyz - at;
    float away = length(to);
    vec3 dir = to / max(away, 1e-4);
    if (dot(n, dir) <= 0.0) return 1.0;
    float reach = min(1.2, away * 0.9);
    vec3 from = at + n * 0.02;
    float shade = 0.0;
    for (int i = 0; i < CONTACT_STEPS; i++) {
      float t = (float(i) + jitter) / float(CONTACT_STEPS);
      vec3 p = from + dir * reach * t * t;
      vec4 c = project * vec4(p, 1.0);
      float over = positionAt(c.xy / c.w * 0.5 + 0.5).z - p.z;
      if (over > 0.012 && over < 0.35) shade = max(shade, 1.0 - t * t);
    }
    return 1.0 - shade;
  }

  void main() {
    if (textureLod(depth, uv0, 0.0).r >= 1.0) { gl_FragColor = vec4(1.0); return; }
    vec3 at = positionAt(uv0), n = normalAt(uv0);
    float a = noise(gl_FragCoord.xy + tick * 5.588238), b = fract(a * 7.0 + noise(gl_FragCoord.yx + 17.0));
    gl_FragColor = vec4(parts.x > 0.5 ? ambient(at, n, a, b) : 1.0, parts.y > 0.5 ? contact(at, n, a) : 1.0, 0.0, 1.0);
  }`;

/** Smooths the noise out of the pass above without bleeding over edges. */
const OCCLUSION_BLUR = /* glsl */ `
  ${POSITIONS}
  uniform sampler2D source; uniform vec2 texel;
  void main() {
    float here = positionAt(uv0).z;
    vec2 sum = vec2(0.0); float weight = 0.0;
    for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) {
      vec2 uv = uv0 + (vec2(x, y) + 0.5) * texel;
      float w = max(1e-3, 1.0 - abs(positionAt(uv).z - here) * 4.0);
      sum += textureLod(source, uv, 0.0).rg * w; weight += w;
    }
    gl_FragColor = vec4(sum / weight, 0.0, 1.0);
  }`;

/** Temporal anti-aliasing: blends each frame into where the same surface was in the last one. */
const TEMPORAL = /* glsl */ `
  uniform sampler2D source; uniform sampler2D history; uniform sampler2D motion; uniform sampler2D depth;
  uniform vec2 texel; uniform float keep;
  ${LUMA}
  // Work on compressed colour, or a single bright pixel would outweigh all its neighbours.
  vec3 squash(vec3 c) { return c / (1.0 + luma(c)); }
  vec3 expand(vec3 c) { return c / max(1e-4, 1.0 - luma(c)); }
  vec3 toYcc(vec3 c) { return vec3(dot(c, vec3(0.25, 0.5, 0.25)), dot(c, vec3(0.5, 0.0, -0.5)), dot(c, vec3(-0.25, 0.5, -0.25))); }
  vec3 toRgb(vec3 c) { float t = c.x - c.z; return vec3(t + c.y, c.x + c.z, t - c.y); }

  vec3 sharpHistory(vec2 uv) {
    vec2 p = uv / texel, c = floor(p - 0.5) + 0.5, f = p - c;
    vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
    vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
    vec2 w12 = w1 + w2;
    vec2 t0 = (c - 1.0) * texel, t3 = (c + 2.0) * texel, t12 = (c + w2 / w12) * texel;
    vec4 s = vec4(0.0);
    s += vec4(textureLod(history, vec2(t12.x, t0.y), 0.0).rgb, 1.0) * w12.x * w0.y;
    s += vec4(textureLod(history, vec2(t0.x, t12.y), 0.0).rgb, 1.0) * w0.x * w12.y;
    s += vec4(textureLod(history, t12, 0.0).rgb, 1.0) * w12.x * w12.y;
    s += vec4(textureLod(history, vec2(t3.x, t12.y), 0.0).rgb, 1.0) * w3.x * w12.y;
    s += vec4(textureLod(history, vec2(t12.x, t3.y), 0.0).rgb, 1.0) * w12.x * w3.y;
    return max(vec3(0.0), s.rgb / s.a);
  }

  void main() {
    ivec2 at = ivec2(gl_FragCoord.xy), last = textureSize(source, 0) - 1;
    vec3 now = vec3(0.0), mean = vec3(0.0), square = vec3(0.0);
    float nearest = 2.0; ivec2 front = at;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      ivec2 q = clamp(at + ivec2(x, y), ivec2(0), last);
      vec3 c = toYcc(squash(max(vec3(0.0), texelFetch(source, q, 0).rgb)));
      if (x == 0 && y == 0) now = c;
      mean += c; square += c * c;
      float d = texelFetch(depth, q, 0).r;
      if (d < nearest) { nearest = d; front = q; }
    }
    mean /= 9.0;
    vec3 spread = sqrt(max(vec3(0.0), square / 9.0 - mean * mean));
    vec2 v = texelFetch(motion, front, 0).zw;
    vec2 before = uv0 - v;
    float k = keep;
    if (any(lessThan(before, vec2(0.0))) || any(greaterThan(before, vec2(1.0)))) k = 0.0;
    vec3 old = toYcc(squash(sharpHistory(before)));
    // Pull the old colour to the range seen here now, so nothing leaves a ghost behind.
    vec3 away = old - mean;
    vec3 units = abs(away) / max(spread * 1.15, vec3(1e-4));
    float most = max(units.x, max(units.y, units.z));
    if (most > 1.0) old = mean + away / most;
    k *= mix(1.0, 0.92, clamp(length(v / texel) * 0.1, 0.0, 1.0));
    vec3 c = expand(toRgb(mix(now, old, k)));
    gl_FragColor = vec4(all(lessThan(abs(c), vec3(6e4))) ? max(c, vec3(0.0)) : vec3(0.0), 1.0);
  }`;

const TILE = 20;
const TILE_MAX = /* glsl */ `
  uniform sampler2D motion; uniform vec2 pixels; uniform float shutter;
  void main() {
    ivec2 from = ivec2(gl_FragCoord.xy) * ${TILE}, last = textureSize(motion, 0) - 1;
    vec2 best = vec2(0.0); float most = 0.0;
    for (int y = 0; y < ${TILE}; y += 2) for (int x = 0; x < ${TILE}; x += 2) {
      vec2 v = texelFetch(motion, min(from + ivec2(x, y), last), 0).zw * pixels * shutter;
      float d = dot(v, v);
      if (d > most) { most = d; best = v; }
    }
    float size = sqrt(most);
    gl_FragColor = vec4(best * min(1.0, ${TILE}.0 / max(size, 1e-3)), 0.0, 1.0);
  }`;
const NEIGHBOUR_MAX = /* glsl */ `
  uniform sampler2D source;
  void main() {
    ivec2 at = ivec2(gl_FragCoord.xy), last = textureSize(source, 0) - 1;
    vec2 best = vec2(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 v = texelFetch(source, clamp(at + ivec2(x, y), ivec2(0), last), 0).xy;
      if (dot(v, v) > dot(best, best)) best = v;
    }
    gl_FragColor = vec4(best, 0.0, 1.0);
  }`;

/** Motion blur along each surface's own velocity, after McGuire's reconstruction filter. */
const MOTION_BLUR = /* glsl */ `
  uniform sampler2D source; uniform sampler2D motion; uniform sampler2D depth; uniform sampler2D tiles;
  uniform vec2 pixels; uniform float shutter; uniform float tick;
  void main() {
    vec3 here = textureLod(source, uv0, 0.0).rgb;
    vec2 v = texelFetch(tiles, ivec2(gl_FragCoord.xy) / ${TILE}, 0).xy;
    float reach = length(v);
    if (reach < 0.6) { gl_FragColor = vec4(here, 1.0); return; }
    float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy + tick * 5.588238, vec2(0.06711056, 0.00583715)))) - 0.5;
    float z = textureLod(depth, uv0, 0.0).r;
    float own = max(0.5, length(textureLod(motion, uv0, 0.0).zw * pixels * shutter));
    float weight = 1.0 / own;
    vec3 sum = here * weight;
    for (int i = 0; i < BLUR_SAMPLES; i++) {
      float t = ((float(i) + 0.5 + noise) / float(BLUR_SAMPLES) * 2.0 - 1.0) * 0.5;
      vec2 uv = uv0 + v * t / pixels;
      float far = abs(t) * reach;
      float zs = textureLod(depth, uv, 0.0).r;
      float speed = max(0.5, length(textureLod(motion, uv, 0.0).zw * pixels * shutter));
      // In front: it may smear over this pixel. Behind: this pixel may smear and show it.
      float front = clamp(0.5 + (z - zs) * 4000.0, 0.0, 1.0);
      float w = front * clamp(1.0 - far * 2.0 / speed, 0.0, 1.0) + (1.0 - front) * clamp(1.0 - far * 2.0 / own, 0.0, 1.0)
        + (1.0 - smoothstep(0.95 * speed, 1.05 * speed, far * 2.0)) * (1.0 - smoothstep(0.95 * own, 1.05 * own, far * 2.0)) * 2.0;
      sum += textureLod(source, uv, 0.0).rgb * w; weight += w;
    }
    gl_FragColor = vec4(sum / weight, 1.0);
  }`;

/** Lens and film: bloom, sharpening, vignette, filmic tone curve and a trace of grain. */
const FINISH = /* glsl */ `
  uniform sampler2D source; uniform sampler2D bloom; uniform vec2 texel;
  uniform float exposure; uniform float glare; uniform float sharpen; uniform float tick; uniform float aspect; uniform int curve; // 0: none, 1: the game's own, 2: ACES
  ${LUMA}
  // A dungeon lives in the dark, and the usual film curves crush the dark. This one leaves the
  // shadows and midtones where the game put them and rolls off only the highlights, letting them
  // lose their colour as they near white, as film does (the shoulder of the Khronos neutral tone mapper, without its toe).
  vec3 filmic(vec3 c) {
    const float START = 0.76, FADE = 0.08;
    float peak = max(c.r, max(c.g, c.b));
    if (peak < START) return c;
    float d = 1.0 - START;
    float rolled = 1.0 - d * d / (peak + d - START);
    c *= rolled / peak;
    return mix(c, vec3(rolled), 1.0 - 1.0 / (FADE * (peak - rolled) + 1.0));
  }
  // The Academy's film curve (ACES), as fitted by Stephen Hill: more contrast, and darker shadows.
  // Brightened to match the game's own curve in the middle, or the torch-lit rooms go black.
  vec3 aces(vec3 c) {
    c = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * (c / 0.39);
    c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
    return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * c, 0.0, 1.0);
  }
  // The grade: a little more contrast around the midtones, cool shadows against the warm torchlight.
  vec3 grade(vec3 c) {
    float y = luma(c);
    c = mix(vec3(y), c, 1.06);
    c *= mix(vec3(0.96, 1.0, 1.07), vec3(1.03, 1.0, 0.96), smoothstep(0.0, 0.45, y));
    return clamp(c, 0.0, 1.0);
  }
  vec3 squash(vec3 c) { return c / (1.0 + luma(c)); }
  void main() {
    vec3 c = textureLod(source, uv0, 0.0).rgb;
    if (sharpen > 0.0) {
      vec3 m = squash(c);
      vec3 n = squash(textureLod(source, uv0 + vec2(0.0, texel.y), 0.0).rgb), s = squash(textureLod(source, uv0 - vec2(0.0, texel.y), 0.0).rgb);
      vec3 e = squash(textureLod(source, uv0 + vec2(texel.x, 0.0), 0.0).rgb), w = squash(textureLod(source, uv0 - vec2(texel.x, 0.0), 0.0).rgb);
      vec3 lo = min(m, min(min(n, s), min(e, w))), hi = max(m, max(max(n, s), max(e, w)));
      m = clamp(m + (m - (n + s + e + w) * 0.25) * sharpen, lo, hi);
      c = m / max(1e-4, 1.0 - luma(m));
    }
    c += textureLod(bloom, uv0, 0.0).rgb * glare;
    vec2 q = (uv0 - 0.5) * vec2(min(aspect, 1.6), 1.0);
    c *= exposure * (1.0 - 0.26 * smoothstep(0.15, 0.95, dot(q, q) * 1.6));
    c = grade(curve == 2 ? aces(c) : curve == 1 ? filmic(c) : c);
    c = mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-6)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
    float grain = fract(sin(dot(gl_FragCoord.xy + fract(tick * 0.754877) * 311.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
    gl_FragColor = vec4(c + grain * (0.010 * (1.0 - luma(c)) + 0.003), 1.0);
  }`;

// Depth, the normal and the velocity of every solid thing, whatever it is made of: skinned
// characters, the level's instanced tiles and plain meshes all go through this one material.
const PREPASS_VERTEX = /* glsl */ `
  #include <common>
  #include <morphtarget_pars_vertex>
  #include <skinning_pars_vertex>
  uniform mat4 last; uniform mat4 steady; uniform mat4 before;
  varying vec3 n; varying vec4 a; varying vec4 b; varying vec2 cutUv;
  void main() {
    cutUv = uv;
    #include <morphinstance_vertex>
    #include <beginnormal_vertex>
    #include <morphnormal_vertex>
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    #include <defaultnormal_vertex>
    n = transformedNormal;
    #include <begin_vertex>
    #include <morphtarget_vertex>
    #include <skinning_vertex>
    vec4 p = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      p = instanceMatrix * p;
    #endif
    a = steady * (modelMatrix * p);
    b = before * (last * p);
    gl_Position = projectionMatrix * modelViewMatrix * p;
  }`;
const PREPASS_FRAGMENT = /* glsl */ `
  uniform sampler2D cut; uniform float cutoff;
  varying vec3 n; varying vec4 a; varying vec4 b; varying vec2 cutUv;
  void main() {
    if (cutoff > 0.0 && texture2D(cut, cutUv).a < cutoff) discard;
    vec3 m = normalize(gl_FrontFacing ? n : -n);
    m /= abs(m.x) + abs(m.y) + abs(m.z);
    vec2 e = m.z >= 0.0 ? m.xy : (1.0 - abs(m.yx)) * vec2(m.x >= 0.0 ? 1.0 : -1.0, m.y >= 0.0 ? 1.0 : -1.0);
    gl_FragColor = vec4(e, (a.xy / a.w - b.xy / b.w) * 0.5);
  }`;

const halton = (i, base) => {
    let f = 1;
    let r = 0;
    for (; i > 0; i = Math.floor(i / base)) r += (f /= base) * (i % base);
    return r;
};

const tex = () => ({ value: null });
// The hero's torch as the camera sees it (w: 1 when there is one).
const frameTorch = { value: new Vector4() };
// How much of the ambient light comes from the environment image; the rest stays with the hemisphere light.
const ENVIRONMENT_SHARE = 0.55;

const opaque = (m) => m && !m.transparent && m.depthWrite && m.depthTest && m.blending === NormalBlending && m.visible;

export class Pipeline {
    /**
     * `ambient`: the game's hemisphere light, whose colours and strength the environment image takes on.
     * `search`: the page's query string (?graphics=low picks a level for this visit).
     */
    constructor(renderer, scene, camera, { ambient = null, search = '' } = {}) {
        this.renderer = renderer;
        this.scene = scene;
        this.camera = camera;
        this.ambient = ambient;
        this.features = new Features(search);
        this.view = viewFromSearch(search); // what to show: the finished frame, or one of the VIEWS behind it
        if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) this.features.set('motionBlur', false);
        /** Called when the level changed, with its name ('Automatic (high)'). */
        this.onLevel = () => {};
        this.width = this.height = 1;

        installSurfaces();
        renderer.toneMapping = NoToneMapping; // done by our own last pass, on the finished picture
        renderer.autoClear = false;
        // Without float render targets there is nothing to draw the light into: the frame goes straight to the screen.
        this.capable = renderer.capabilities.isWebGL2 !== false && (renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'));
        const fromAddress = choiceFromSearch(search);
        this.governor = new Governor({
            canTemporal: this.capable && renderer.extensions.has('EXT_color_buffer_float'),
            choice: fromAddress ?? savedChoice(),
            remember: !fromAddress,
            guess: guessLevel({ coarse: globalThis.matchMedia?.('(pointer: coarse)').matches ?? false, userAgent: globalThis.navigator?.userAgent ?? '' }),
        });
        this.governor.onChange = () => this.rebuild();

        this.environment = new Environment();

        this.occlusion = new Pass({ depth: tex(), motion: tex(), project: { value: new Matrix4() }, unproject: { value: new Matrix4() }, torchView: frameTorch, parts: { value: new Vector2(1, 1) }, texel: { value: new Vector2() }, tick: frame.whTick }, OCCLUSION, { AO_SLICES: 1, AO_STEPS: 1, CONTACT_STEPS: 1 });
        this.occlusionBlur = new Pass({ depth: this.occlusion.u.depth, unproject: this.occlusion.u.unproject, source: tex(), texel: { value: new Vector2() } }, OCCLUSION_BLUR);
        this.temporal = new Pass({ source: tex(), history: tex(), motion: this.occlusion.u.motion, depth: this.occlusion.u.depth, texel: { value: new Vector2() }, keep: { value: 0 } }, TEMPORAL);
        this.tileMax = new Pass({ motion: this.occlusion.u.motion, pixels: { value: new Vector2() }, shutter: { value: 0 } }, TILE_MAX);
        this.neighbourMax = new Pass({ source: tex() }, NEIGHBOUR_MAX);
        this.blur = new Pass({ source: tex(), motion: this.occlusion.u.motion, depth: this.occlusion.u.depth, tiles: tex(), pixels: this.tileMax.u.pixels, shutter: this.tileMax.u.shutter, tick: frame.whTick }, MOTION_BLUR, { BLUR_SAMPLES: 1 });
        this.bloom = new Bloom();
        this.debug = new DebugView();
        this.water = new Water();
        this.shafts = new Shafts(frame.whTick);
        this.finish = new Pass({ source: tex(), bloom: tex(), texel: this.temporal.u.texel, exposure: { value: 1 }, glare: { value: 0 }, curve: { value: 1 }, sharpen: { value: 0 }, tick: frame.whTick, aspect: { value: 1 } }, FINISH);

        this.t = null;
        this.moved = new WeakMap(); // object -> where it was last frame
        this.still = new Matrix4();
        this.steady = new Matrix4();
        this.before = new Matrix4();
        this.clear = new Color(0, 0, 0);
        this.was = new Vector3(); // where the camera was
        this.torch = null;
        this.count = 0;
        this.fresh = true;

        this.prepass = new ShaderMaterial({
            uniforms: { last: { value: new Matrix4() }, steady: { value: this.steady }, before: { value: this.before }, cut: { value: WHITE_PIXEL }, cutoff: { value: 0 } },
            vertexShader: PREPASS_VERTEX, fragmentShader: PREPASS_FRAGMENT, side: DoubleSide,
        });
        this.prepass.onBeforeRender = (_r, _s, _c, _g, object) => {
            let was = this.moved.get(object);
            if (!was) this.moved.set(object, (was = { matrix: new Matrix4(), frame: -9 }));
            const u = this.prepass.uniforms;
            u.last.value.copy(was.frame === this.count - 1 ? was.matrix : object.matrixWorld);
            // Cut-out textures (and the parchment map's unexplored squares) leave holes.
            const material = Array.isArray(object.material) ? object.material[0] : object.material;
            const cut = material?.map && (material.alphaTest > 0 || material.transparent);
            u.cut.value = cut ? material.map : WHITE_PIXEL;
            u.cutoff.value = cut ? material.alphaTest || 0.5 : 0;
            this.prepass.uniformsNeedUpdate = true;
            was.matrix.copy(object.matrixWorld);
            was.frame = this.count;
        };

        if (this.capable) this.bake();
        // A lost context takes the drawn textures with it; everything else three.js restores by itself.
        renderer.domElement.addEventListener('webglcontextrestored', () => {
            if (this.capable) this.bake();
            this.fresh = true;
            this.governor.settle();
        });
    }

    /** The current level as the player reads it: 'High', or 'Automatic (high)'. */
    get levelName() {
        const { choice, level } = this.governor;
        return choice === 'auto' ? `${LEVEL_NAMES.auto} (${LEVEL_NAMES[level].toLowerCase()})` : LEVEL_NAMES[level];
    }

    /** Moves on to the next choice: automatic, low, medium, high, ultra. */
    cycle() {
        this.governor.choose(CHOICES[(CHOICES.indexOf(this.governor.choice) + 1) % CHOICES.length]);
        return this.levelName;
    }

    bake() {
        const { renderer } = this;
        bakeSurfaces(renderer, this.governor.quality.textureSize);
        this.baked = this.governor.quality.textureSize;
        this.scene.environment = this.environment.bake(renderer);
        renderer.setRenderTarget(null);
        renderer.setClearColor(this.clear, 1);
    }

    /** Match the canvas, and the current level. Call on resize; a change of level calls it by itself. */
    rebuild() {
        const q = this.governor.quality;
        const r = this.renderer;
        r.setPixelRatio(Math.min(window.devicePixelRatio, q.maxRatio));
        r.setSize(window.innerWidth, window.innerHeight);
        if (!this.capable) return;
        const el = r.domElement;
        const w = (this.width = Math.max(2, Math.round(el.width * this.governor.scale)));
        const h = (this.height = Math.max(2, Math.round(el.height * this.governor.scale)));
        if (this.t?.quality !== q) {
            this.occlusion.define({ AO_SLICES: Math.max(1, q.aoSlices), AO_STEPS: Math.max(1, q.aoSteps), CONTACT_STEPS: Math.max(1, q.contactSteps) });
            this.blur.define({ BLUR_SAMPLES: Math.max(1, q.blurSamples) });
            if (this.baked !== q.textureSize) this.bake();
            frame.whDetail.value = q.detail ? 1 : 0;
            this.onLevel(this.levelName);
        }
        this.t?.dispose();
        this.t = new Targets(w, h, q);
        this.fresh = true;
        this.temporal.u.texel.value.set(1 / w, 1 / h);
        frame.whTexel.value.set(1 / w, 1 / h);
    }

    /** The camera jumped: do not blend with, or blur from, the last frame. */
    cut() {
        this.fresh = true;
    }

    /**
     * Runs fn (a shader warm-up) while drawing goes where the lit scene goes. Shaders are compiled for
     * the place they draw to, so one warmed up on the screen would be compiled again on its first frame.
     */
    warm(fn) {
        if (!this.capable) return fn();
        if (!this.t) this.rebuild();
        const r = this.renderer;
        r.setRenderTarget(this.t.light);
        try {
            return fn();
        } finally {
            r.setRenderTarget(null);
        }
    }

    // Sorts the scene for this frame: what is solid goes in the depth and velocity pass; and finds the hero's torch.
    survey() {
        let torch = null;
        this.water.begin();
        this.scene.traverseVisible((o) => {
            if (o.isMesh) {
                const m = o.material;
                const solid = o.userData.solid === true || (Array.isArray(m) ? m.every(opaque) : opaque(m));
                if (solid !== o.layers.isEnabled(SOLID)) o.layers.toggle(SOLID);
                if (m.userData?.water) this.water.add(o);
            } else if (o.isPointLight && o.castShadow && o.intensity > 0) torch ??= o;
        });
        const size = this.governor.quality.shadowMap;
        if (torch && torch.shadow.mapSize.x !== size) {
            torch.shadow.mapSize.set(size, size);
            torch.shadow.map?.dispose();
            torch.shadow.map = null;
        }
        this.torch = torch;
        // Without its shadow the light itself stays: taking a shadow away for real recompiles every surface.
        if (torch) {
            const on = this.features.on.shadows;
            torch.shadow.intensity = on ? 1 : 0;
            torch.shadow.autoUpdate = on;
        }
    }

    /** Whether the torch's light in the air is worked out with its shadows, this frame. */
    get shaftsOn() {
        const { on } = this.features;
        return Boolean(this.torch && this.t.solid && this.t.quality.shaftSteps && on.shafts && on.haze);
    }

    // Passes the switches and their settings on to the surfaces.
    switches() {
        const { on, noise, normals, occlusion, glow } = this.features;
        const q = this.t.quality;
        frame.whParts.value.set(on.noise ? noise.strength : 0, on.normals ? normals.strength : 0, on.roughness ? 1 : 0, on.occlusion ? occlusion.strength : 0);
        frame.whSteps.value = on.reflections ? q.reflectionSteps : 0;
        frame.whGlow.value = on.glow ? glow.strength : 0;
        shadowFrame.whFlame.value = on.softShadows && q.temporal ? this.features.softShadows.flame : 0;
        livingFrame.whLiving.value.x = on.subsurface ? this.features.subsurface.strength : 0;
        livingFrame.whLiving.value.y = on.rim ? this.features.rim.strength : 0;
        waterFrame.whMirrorShare.value = this.features.mirror.strength;
        waterFrame.whRipple.value = on.ripples ? this.features.ripples.strength : 0;
        frame.whView.value = SURFACE_VIEWS[this.view] ?? 0;
    }

    // The floor's own light (the hemisphere light the game steers) colours the environment image and the air.
    light() {
        const { ambient, torch, camera } = this;
        if (ambient) {
            const share = this.scene.environment ? ENVIRONMENT_SHARE : 0;
            const gain = (ambient.intensity * share) / (Math.PI * ENVIRONMENT_MEAN);
            frame.whEnvSky.value.copy(ambient.color).multiplyScalar(gain);
            frame.whEnvGround.value.copy(ambient.groundColor).multiplyScalar(gain);
            airColor.copy(ambient.color).multiplyScalar((ambient.intensity / Math.PI) * 0.2);
            frame.whHaze.value.set(airColor.r, airColor.g, airColor.b, this.features.on.haze ? 0.007 * this.features.haze.density : 0);
            this.ambientWas = ambient.intensity;
            ambient.intensity *= 1 - share;
        }
        if (torch) {
            torch.getWorldPosition(at);
            frame.whTorch.value.set(at.x, at.y, at.z, at.y + 3.5);
            frame.whTorchGlow.value.copy(torch.color).multiplyScalar(this.shaftsOn ? 0 : torch.intensity * 0.05); // the shafts light the air instead
            at.applyMatrix4(camera.matrixWorldInverse);
            frameTorch.value.set(at.x, at.y, at.z, 1);
        } else {
            frame.whTorchGlow.value.setScalar(0);
            frameTorch.value.w = 0;
        }
    }

    // The pictures the water needs, drawn before anything else: its map from above and what it mirrors.
    pools(w, h) {
        const { renderer: r, scene, camera, features: { on, caustics } } = this;
        const q = this.t.quality;
        const torch = this.torch && frame.whTorch.value;
        this.water.survey(r, scene, torch, q.caustics && on.caustics ? caustics.strength : 0);
        r.setClearColor(this.clear, 1);
        // The screen-space helpers belong to the real camera, so the mirrored scene does without them.
        const steps = frame.whSteps.value;
        frame.whSteps.value = 0;
        frame.whScreen.value = 0;
        this.water.mirror(r, camera, w, h, on.mirror ? q.mirror : 0, (under) => r.render(scene, under));
        frame.whSteps.value = steps;
    }

    /** Call once per frame, before moving anything: this may change the level. */
    tick() {
        if (this.capable) this.governor.tick(performance.now() / 1000);
    }

    render(dt) {
        const { renderer: r, scene, camera } = this;
        if (!this.capable) {
            r.setRenderTarget(null);
            r.clear();
            r.render(scene, camera);
            return;
        }
        if (!this.t) this.rebuild();
        const t = this.t;
        const q = t.quality;
        const w = this.width;
        const h = this.height;
        this.count++;
        frame.whTick.value = this.count % 64;

        scene.updateMatrixWorld();
        camera.updateMatrixWorld();
        // A jump of the camera (a new floor, another hero to watch) is a cut, not a very fast pan.
        at.setFromMatrixPosition(camera.matrixWorld);
        if (at.distanceTo(this.was) > 8) this.fresh = true;
        this.was.copy(at);

        const { features } = this;
        const { on } = features;
        this.survey();
        this.switches();
        this.light();

        const project = camera.projectionMatrix;
        this.steady.multiplyMatrices(project, camera.matrixWorldInverse);
        if (this.fresh) this.before.copy(this.steady);
        this.still.copy(project);
        if (q.temporal) {
            // Shift the picture by a part of a pixel each frame; the temporal pass turns that into detail.
            const i = (this.count % 8) + 1;
            project.elements[8] += ((halton(i, 2) - 0.5) * 2) / w;
            project.elements[9] += ((halton(i, 3) - 0.5) * 2) / h;
            camera.projectionMatrixInverse.copy(project).invert();
        }
        waterFrame.whTime.value = (waterFrame.whTime.value + dt) % 1000;
        this.pools(w, h);

        frame.whProject.value.copy(project);
        frame.whUnproject.value.copy(camera.projectionMatrixInverse);
        this.occlusion.u.project.value.copy(project);
        this.occlusion.u.unproject.value.copy(camera.projectionMatrixInverse);

        if (t.solid) {
            const shadows = r.shadowMap.autoUpdate;
            r.shadowMap.autoUpdate = false; // nothing is lit in this pass
            scene.overrideMaterial = this.prepass;
            const layers = camera.layers.mask;
            camera.layers.set(SOLID);
            r.setRenderTarget(t.solid);
            r.setClearColor(this.clear, 0);
            r.clear();
            r.render(scene, camera);
            scene.overrideMaterial = null;
            camera.layers.mask = layers;
            r.shadowMap.autoUpdate = shadows;
            this.occlusion.u.depth.value = frame.whDepth.value = t.solid.depthTexture;
            this.occlusion.u.motion.value = frame.whMotion.value = t.solid.texture;

            const shade = on.occlusion || (on.contact && on.shadows);
            if (shade) {
                this.occlusion.u.parts.value.set(on.occlusion ? 1 : 0, on.contact && on.shadows ? 1 : 0);
                this.occlusion.u.texel.value.set(1 / t.shade[0].width, 1 / t.shade[0].height);
                this.occlusion.run(r, t.shade[0]);
                this.occlusionBlur.u.source.value = t.shade[0].texture;
                this.occlusionBlur.u.texel.value.copy(this.occlusion.u.texel.value);
                this.occlusionBlur.run(r, t.shade[1]);
            }
            frame.whOcclusion.value = shade ? t.shade[1].texture : WHITE_PIXEL;
            frame.whScreen.value = shade ? 1 : 0;
            frame.whHistory.value = t.history[0].texture;
        } else {
            frame.whScreen.value = 0;
            frame.whOcclusion.value = WHITE_PIXEL;
        }

        r.setRenderTarget(t.light);
        r.setClearColor(this.clear, 1);
        r.clear();
        r.render(scene, camera);
        if (this.ambient) this.ambient.intensity = this.ambientWas;
        let picture = t.light;
        if (this.shaftsOn) {
            this.shafts.run(r, {
                camera, torch: this.torch, depth: t.solid.depthTexture, half: t.air, picture, steps: q.shaftSteps,
                density: features.shafts.density * features.haze.density, ceiling: frame.whTorch.value.w,
            });
        }

        if (t.solid) {
            const [old, next] = t.history;
            this.temporal.u.source.value = picture.texture;
            this.temporal.u.history.value = old.texture;
            this.temporal.u.keep.value = this.fresh ? 0 : 0.9;
            this.temporal.run(r, next);
            t.history.reverse();
            picture = next;

            if (on.motionBlur && this.view === 'final' && !this.fresh && t.blurred) {
                this.tileMax.u.pixels.value.set(w, h);
                // The shutter is open for a share of a 60 Hz frame, whatever the real frame rate, so slow machines do not smear.
                this.tileMax.u.shutter.value = Math.min(1, features.motionBlur.shutter / 60 / Math.max(dt, 1 / 240));
                this.tileMax.run(r, t.tiles[0]);
                this.neighbourMax.u.source.value = t.tiles[0].texture;
                this.neighbourMax.run(r, t.tiles[1]);
                this.blur.u.source.value = picture.texture;
                this.blur.u.tiles.value = t.tiles[1].texture;
                this.blur.run(r, t.blurred);
                picture = t.blurred;
            }
        }

        const { exposure } = features.tone;
        if (this.view === 'final') {
            const u = this.finish.u;
            u.glare.value = on.bloom ? features.bloom.strength : 0;
            u.bloom.value = on.bloom ? this.bloom.run(r, picture, t.down, t.up, features.bloom, exposure) : null;
            u.source.value = picture.texture;
            u.exposure.value = exposure;
            u.curve.value = on.tone ? CURVES.indexOf(features.tone.curve) + 1 : 0;
            u.sharpen.value = q.temporal ? 0.5 : 0;
            u.aspect.value = w / h;
            this.finish.run(r, null);
        } else this.debug.run(r, this.view, { picture, solid: t.solid, shade: t.solid && t.shade[1], torch: this.torch, exposure, unproject: camera.projectionMatrixInverse });

        // Leave the camera as we found it: the game aims and picks with it.
        project.copy(this.still);
        camera.projectionMatrixInverse.copy(project).invert();
        this.before.copy(this.steady);
        this.fresh = false;
    }
}

const at = new Vector3();
const airColor = new Color();

/** Every picture the pipeline draws into, for one size and level. */
class Targets {
    constructor(w, h, q) {
        this.quality = q;
        this.solid = null;
        this.shade = [];
        this.history = [];
        this.air = null;
        this.tiles = [];
        this.blurred = null;
        this.down = [];
        this.up = [];
        const hdr = { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter };
        this.light = new WebGLRenderTarget(w, h, { ...hdr, depthBuffer: true, samples: q.msaa });
        if (q.temporal) {
            this.solid = new WebGLRenderTarget(w, h, { type: HalfFloatType, minFilter: NearestFilter, magFilter: NearestFilter, depthTexture: new DepthTexture(w, h, FloatType) });
            const hw = Math.ceil(w / 2);
            const hh = Math.ceil(h / 2);
            this.shade = [0, 1].map(() => new WebGLRenderTarget(hw, hh, { format: RGFormat, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter }));
            this.air = new WebGLRenderTarget(hw, hh, hdr);
            this.history = [0, 1].map(() => new WebGLRenderTarget(w, h, hdr));
            if (q.blurSamples) {
                const small = { ...hdr, format: RGFormat, minFilter: NearestFilter, magFilter: NearestFilter };
                this.tiles = [0, 1].map(() => new WebGLRenderTarget(Math.ceil(w / TILE), Math.ceil(h / TILE), small));
                this.blurred = new WebGLRenderTarget(w, h, hdr);
            }
        }
        for (let i = 0; i < q.bloomLevels; i++) {
            w = Math.max(2, w >> 1);
            h = Math.max(2, h >> 1);
            this.down.push(new WebGLRenderTarget(w, h, hdr));
            if (i < q.bloomLevels - 1) this.up.push(new WebGLRenderTarget(w, h, hdr));
        }
    }

    dispose() {
        this.solid?.depthTexture?.dispose();
        for (const t of [this.light, this.solid, this.air, this.blurred, ...this.shade, ...this.history, ...this.tiles, ...this.down, ...this.up]) t?.dispose();
    }
}
