// Water: ripples on its surface, a true mirror image in it, and the net of light it throws on the
// bottom. A material becomes water with watery(); the pipeline does the rest.
//
//   ripples   waves worked out in the surface's own shader, in world space, so they run on from
//             one square of a pool to the next
//   rings     coloured circles spreading from the legs of a hero who wades (Rings, below); they
//             bend the mirror image as they pass
//   mirror    the scene drawn once more from under the water, for the level of water that fills
//             most of the view (there is one mirror; other water keeps the screen-space reflections)
//   caustics  a map from above of how high the water stands around the hero tells every surface
//             whether it is under water; if so, the hero's torch lights it in a moving net. It is part of
//             that light, so where the torch does not reach there is none
import { Color, DoubleSide, Frustum, HalfFloatType, LinearFilter, Matrix4, NearestFilter, OrthographicCamera, PerspectiveCamera, Plane, RedFormat, ShaderMaterial, Sphere, Vector3, Vector4, WebGLRenderTarget } from 'three';

/** Water is on this layer too, for the map from above. */
export const WATER = 2;
const REACH = 20; // metres from the hero, each way, that the map covers
const MAP_SIZE = 256;
const NO_WATER = -1000;
const SMALLEST_MIRROR = 1.5; // less water in view than about one square is not worth drawing the scene again for

const RINGS = 12; // rings on the water at once
const RING_SECONDS = 1.5;
const RING_FROM = 0.16; // metres: about the width of the legs
const RING_TO = 1.35;

const NONE = new WebGLRenderTarget(1, 1).texture;

/** What every surface is told about the water, each frame. */
export const waterFrame = {
    whTime: { value: 0 },
    whRipple: { value: 1 }, // 0: flat water
    whRings: { value: Array.from({ length: RINGS }, () => new Vector4()) }, // xy: the middle (world x and z), z: how far out, w: how strong
    whRingColor: { value: new Color(0x35b4ff) },
    whMirror: { value: NONE },
    whMirrorFrom: { value: new Matrix4() }, // the world to the mirror image
    whMirrorAt: { value: new Vector4(0, 0, 0, 0) }, // x: the height of the mirrored water, y: 1 when there is an image
    whMirrorShare: { value: 0.5 }, // how much of the light from water seen from above is the mirror image; seen along its surface it is all of it
    whWaterMap: { value: NONE },
    whWaterBox: { value: new Vector4(0, 0, REACH, 0) }, // xy: the middle of the map, z: its half width, w: strength of the caustics
};

/** The rings a wading hero leaves. They spread and fade; the oldest makes way for a new one. */
export class Rings {
    constructor(uniform = waterFrame.whRings.value) {
        this.shown = uniform;
        this.born = new Array(RINGS).fill(-Infinity);
        this.next = 0;
        this.update(0);
    }

    add(x, z, now) {
        this.shown[this.next].set(x, z, RING_FROM, 0);
        this.born[this.next] = now;
        this.next = (this.next + 1) % RINGS;
    }

    update(now) {
        this.shown.forEach((ring, k) => {
            const age = (now - this.born[k]) / RING_SECONDS;
            const spreading = age >= 0 && age < 1;
            ring.w = spreading ? (1 - age) ** 1.3 : 0;
            if (spreading) ring.z = RING_FROM + (RING_TO - RING_FROM) * (1 - (1 - age) ** 1.6); // quick at first
        });
    }
}

// How rough each water material's surface is just now, by material; the pipeline stills it when it freezes.
const waves = new WeakMap();
export function waveOf(material) {
    if (!waves.has(material)) waves.set(material, { value: material.userData.water ?? 0 });
    return waves.get(material);
}

/** Makes a material water. `waves`: how lively its surface is; a pool is 1, a puddle hardly moves. */
export function watery(material, liveliness = 1) {
    material.userData.water = liveliness;
    if (material.roughness !== undefined) material.roughness = 0.14;
    return material;
}

/** For every surface: the light of the hero's torch on something under water. */
export const CAUSTICS = /* glsl */ `
  uniform sampler2D whWaterMap; uniform vec4 whWaterBox; uniform float whTime;
  float whCaustic(vec3 world) {
    if (whWaterBox.w <= 0.0) return 1.0;
    vec2 at = (world.xz - whWaterBox.xy) / whWaterBox.z;
    if (max(abs(at.x), abs(at.y)) >= 1.0) return 1.0;
    float deep = textureLod(whWaterMap, vec2(at.x, -at.y) * 0.5 + 0.5, 0.0).r - world.y;
    if (deep < 0.02 || deep > 6.0) return 1.0;
    // Where waves bend the light together: thin bright lines around dim cells.
    float t = whTime * 0.7;
    vec2 cell = world.xz * 2.1;
    float a = sin(cell.x + 1.3 * sin(cell.y * 0.9 + t * 1.1) + t * 0.8), b = sin(cell.y * 1.1 + 1.4 * sin(cell.x * 1.2 - t * 0.9) - t * 0.7);
    float c = sin((cell.x + cell.y) * 0.8 + 1.2 * sin((cell.x - cell.y) * 0.9 + t) + t * 0.5);
    float lines = pow(1.0 - min(min(abs(a), abs(b)), abs(c)), 9.0);
    float strength = whWaterBox.w * smoothstep(0.02, 0.18, deep) * exp(-deep * 0.7);
    return mix(1.0, 0.7 + 1.9 * lines, strength);
  }`;

/** For water itself. */
export const SURFACE = /* glsl */ `
  uniform float whWave; uniform float whRipple; uniform sampler2D whMirror; uniform mat4 whMirrorFrom; uniform vec4 whMirrorAt; uniform float whMirrorShare;
  uniform vec4 whRings[${RINGS}]; uniform vec3 whRingColor;
  // The slope of the surface: small waves crossing in several directions, none of them in step.
  vec2 whSlope(vec2 p) {
    vec2 s = vec2(0.0);
    float angle = 0.4, k = 2.3, height = 0.034;
    vec2 bend = p + 0.25 * vec2(sin(p.y * 1.3 + whTime * 0.4), sin(p.x * 1.1 - whTime * 0.5));
    for (int n = 0; n < 6; n++) {
      vec2 d = vec2(cos(angle), sin(angle));
      s += d * cos(dot(d, bend) * k + whTime * sqrt(9.8 * k) * 0.32 + float(n) * 1.7) * height;
      angle += 2.1; k *= 1.52; height *= 0.82;
    }
    return s * whWave * whRipple;
  }
  // The rings around wading legs. xy: the slope they add, z: how much of their colour is here.
  vec3 whRing(vec2 p) {
    vec3 sum = vec3(0.0);
    if (whWave <= 0.0) return sum; // ice
    for (int n = 0; n < ${RINGS}; n++) {
      vec4 ring = whRings[n];
      if (ring.w <= 0.0) continue;
      vec2 from = p - ring.xy;
      float away = length(from), off = away - ring.z;
      if (off > 0.12 || off < -0.4) continue;
      // A bright crest with a fainter one following it.
      float crest = exp(-off * off * 900.0) + 0.45 * exp(-(off + 0.2) * (off + 0.2) * 1100.0) * step(0.22, ring.z);
      sum.xy += from / max(away, 1e-3) * off * crest * ring.w * 9.0;
      sum.z += crest * ring.w;
    }
    return vec3(sum.xy, min(sum.z, 1.0)) * min(whRipple, 1.0);
  }
  // The mirror image at this point, pushed about by the slope. a: how much of the reflection it is.
  vec4 whMirrored(vec3 world, vec2 slope) {
    if (whMirrorAt.y < 0.5 || abs(world.y - whMirrorAt.x) > 0.06) return vec4(0.0);
    vec4 p = whMirrorFrom * vec4(world, 1.0);
    vec2 uv = clamp(p.xy / p.w + slope * 0.22, vec2(0.002), vec2(0.998));
    return vec4(min(textureLod(whMirror, uv, 0.0).rgb, vec3(20.0)), 1.0);
  }
  // Lays the mirror image over the water. Real water seen from above hardly reflects; this does, or a
  // dark room would never be seen in it. The result is blended with the bottom of the pool after this.
  vec4 whReflected(vec4 water, vec4 image, float facing) {
    float share = image.a * (whMirrorShare + (1.0 - whMirrorShare) * pow(1.0 - facing, 5.0));
    float alpha = 1.0 - (1.0 - water.a) * (1.0 - share);
    return vec4((water.rgb * water.a * (1.0 - share) + image.rgb * share) / max(alpha, 1e-4), alpha);
  }`;

const MAP_VERTEX = /* glsl */ `
  varying float high;
  void main() {
    vec4 p = vec4(position, 1.0);
    #ifdef USE_INSTANCING
      p = instanceMatrix * p;
    #endif
    p = modelMatrix * p;
    high = p.y;
    gl_Position = projectionMatrix * viewMatrix * p;
  }`;

const middle = new Vector3();
const plane = new Plane();
const clip = new Vector4();
const q = new Vector4();
const eye = new Vector3();
const forward = new Vector3();
const above = new Vector3();
const toView = new Matrix4();
const ball = new Sphere();
const HALVES = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

export class Water {
    constructor() {
        this.meshes = [];
        this.camera = new PerspectiveCamera();
        this.frustum = new Frustum();
        this.image = null;
        this.overhead = new OrthographicCamera(-REACH, REACH, REACH, -REACH, 0.1, 400);
        this.overhead.up.set(0, 0, -1);
        this.overhead.layers.set(WATER);
        this.map = null;
        this.high = new ShaderMaterial({ side: DoubleSide, vertexShader: MAP_VERTEX, fragmentShader: 'varying float high; void main() { gl_FragColor = vec4(high, 0.0, 0.0, 1.0); }' });
        this.noWater = new Color(NO_WATER, 0, 0);
    }

    /** Called with every visible mesh made of water, after begin(). */
    add(mesh) {
        const { userData } = mesh.material;
        waveOf(mesh.material).value = userData.ice ? 0 : userData.water;
        const open = !userData.ice;
        if (mesh.layers.isEnabled(WATER) !== open) mesh.layers.toggle(WATER);
        this.meshes.push(mesh);
    }

    begin() {
        this.meshes.length = 0;
    }

    /** Where most of the water in view stands: its height, or null if there is hardly any. */
    level(camera) {
        this.frustum.setFromProjectionMatrix(toView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
        const area = new Map();
        for (const mesh of this.meshes) {
            if (mesh.isInstancedMesh) {
                if (!mesh.boundingSphere) mesh.computeBoundingSphere();
                ball.copy(mesh.boundingSphere);
            } else {
                if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
                ball.copy(mesh.geometry.boundingSphere);
            }
            ball.applyMatrix4(mesh.matrixWorld);
            if (ball.center.y > camera.position.y - 0.05 || !this.frustum.intersectsSphere(ball)) continue;
            const height = Math.round(ball.center.y * 50) / 50;
            const found = area.get(height) ?? { size: 0, y: ball.center.y };
            found.size += ball.radius ** 2;
            area.set(height, found);
        }
        let best = null;
        for (const found of area.values()) if (!best || found.size > best.size) best = found;
        return best && best.size >= SMALLEST_MIRROR ? best.y : null;
    }

    /** Draws the mirror image, `scale` times the size of the picture. `draw(camera)` draws the scene. */
    mirror(renderer, camera, width, height, scale, draw) {
        const at = waterFrame.whMirrorAt.value;
        at.y = 0;
        waterFrame.whMirror.value = NONE; // it cannot be read while it is being drawn
        const y = scale > 0 ? this.level(camera) : null;
        if (y === null) return;
        const w = Math.max(2, Math.round(width * scale));
        const h = Math.max(2, Math.round(height * scale));
        if (this.image?.width !== w || this.image?.height !== h) {
            this.image?.dispose();
            this.image = new WebGLRenderTarget(w, h, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter });
        }

        // The camera, turned upside down in the water.
        const under = this.camera;
        eye.setFromMatrixPosition(camera.matrixWorld);
        forward.set(0, 0, -1).transformDirection(camera.matrixWorld).add(eye);
        above.set(0, 1, 0).transformDirection(camera.matrixWorld);
        under.position.set(eye.x, 2 * y - eye.y, eye.z);
        under.up.set(above.x, -above.y, above.z).negate();
        under.lookAt(forward.x, 2 * y - forward.y, forward.z);
        under.near = camera.near;
        under.far = camera.far;
        under.layers.mask = camera.layers.mask;
        under.updateMatrixWorld();
        under.projectionMatrix.copy(camera.projectionMatrix);
        waterFrame.whMirrorFrom.value.multiplyMatrices(HALVES, under.projectionMatrix).multiply(under.matrixWorldInverse);

        // Its near plane is laid along the surface, so nothing under the water gets into the picture (Lengyel's oblique clipping).
        plane.setFromNormalAndCoplanarPoint(above.set(0, 1, 0), middle.set(0, y, 0)).applyMatrix4(under.matrixWorldInverse);
        clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
        const e = under.projectionMatrix.elements;
        q.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
        clip.multiplyScalar(2 / clip.dot(q));
        e[2] = clip.x;
        e[6] = clip.y;
        e[10] = clip.z + 1 - 0.003;
        e[14] = clip.w;
        under.projectionMatrixInverse.copy(under.projectionMatrix).invert();

        const shown = this.meshes.map((mesh) => mesh.visible);
        for (const mesh of this.meshes) mesh.visible = false;
        const shadows = renderer.shadowMap.autoUpdate;
        renderer.shadowMap.autoUpdate = false;
        renderer.setRenderTarget(this.image);
        renderer.clear();
        draw(under);
        renderer.shadowMap.autoUpdate = shadows;
        this.meshes.forEach((mesh, k) => (mesh.visible = shown[k]));
        waterFrame.whMirror.value = this.image.texture;
        at.set(y, 1, 0, 0);
    }

    /** Draws the map of the water around `around`, for the caustics. `strength` 0 leaves them out. */
    survey(renderer, scene, around, strength) {
        const box = waterFrame.whWaterBox.value;
        box.w = 0;
        if (!(strength > 0) || !around || !this.meshes.some((mesh) => mesh.layers.isEnabled(WATER))) return;
        this.map ??= new WebGLRenderTarget(MAP_SIZE, MAP_SIZE, { type: HalfFloatType, format: RedFormat, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: true });
        // In steps of a texel, so the edges of the water do not crawl as the hero walks.
        const texel = (2 * REACH) / MAP_SIZE;
        box.x = Math.round(around.x / texel) * texel;
        box.y = Math.round(around.z / texel) * texel;
        this.overhead.position.set(box.x, around.y + 200, box.y);
        this.overhead.lookAt(box.x, 0, box.y);
        this.overhead.updateMatrixWorld();
        const shadows = renderer.shadowMap.autoUpdate;
        renderer.shadowMap.autoUpdate = false;
        waterFrame.whWaterMap.value = NONE;
        scene.overrideMaterial = this.high;
        renderer.setRenderTarget(this.map);
        renderer.setClearColor(this.noWater, 1);
        renderer.clear();
        renderer.render(scene, this.overhead);
        scene.overrideMaterial = null;
        renderer.shadowMap.autoUpdate = shadows;
        waterFrame.whWaterMap.value = this.map.texture;
        box.w = strength;
    }
}
