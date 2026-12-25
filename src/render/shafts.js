// Light in the air: the hero's torch lights the haze it shines through, and where something blocks
// it the haze stays dark, so shafts of light and shadow stand in the air behind pillars and doors.
// For each pixel, at half size, a few steps from the eye to whatever is there ask the torch's own
// shadow map whether the light gets that far. The haze's own colour is the surfaces' affair (whAir).
import { AdditiveBlending, Matrix4, Vector2, Vector3, Vector4 } from 'three';
import { Pass } from './screen.js';

const tex = () => ({ value: null });

const MARCH = /* glsl */ `
  #include <packing>
  uniform sampler2D depth; uniform sampler2D shadow; uniform mat4 toWorld; uniform vec3 eye; uniform vec4 torch; uniform vec3 glow;
  uniform vec4 range; // x, y: the shadow camera's near and far; z: 1 when there are shadows; w: how high the air reaches
  uniform float texel; uniform float tick;

  vec2 cubeToUV(vec3 v, float texelSizeY) {
    vec3 absV = abs(v);
    float scaleToCube = 1.0 / max(absV.x, max(absV.y, absV.z));
    absV *= scaleToCube;
    v *= scaleToCube * (1.0 - 2.0 * texelSizeY);
    vec2 planar = v.xy;
    float almostOne = 1.0 - 1.5 * texelSizeY;
    if (absV.z >= almostOne) {
      if (v.z > 0.0) planar.x = 4.0 - v.x;
    } else if (absV.x >= almostOne) {
      float signX = sign(v.x);
      planar.x = v.z * signX + 2.0 * signX;
    } else if (absV.y >= almostOne) {
      float signY = sign(v.y);
      planar.x = v.x + 2.0 * signY + 2.0;
      planar.y = v.z * signY - 2.0;
    }
    return vec2(0.125, 0.25) * planar + vec2(0.375, 0.75);
  }

  void main() {
    float d = textureLod(depth, uv0, 0.0).r;
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
    if (d >= 1.0) return; // the unexplored dark stays dark
    vec4 p = toWorld * vec4(uv0 * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
    vec3 ray = p.xyz / p.w - eye;
    float span = length(ray);
    vec3 dir = ray / span;
    // Only the stretch of the ray inside the torch's reach, and under the ceiling, is lit.
    vec3 from = eye - torch.xyz;
    float b = dot(from, dir), c = dot(from, from) - torch.w * torch.w, h = b * b - c;
    if (h <= 0.0) return;
    h = sqrt(h);
    float start = max(0.0, -b - h), end = min(span, h - b);
    if (dir.y < -1e-3) start = max(start, (range.w - eye.y) / dir.y);
    if (end <= start) return;
    float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy + tick * 5.588238, vec2(0.06711056, 0.00583715))));
    float stride = (end - start) / float(STEPS), sum = 0.0;
    for (int k = 0; k < STEPS; k++) {
      vec3 to = from + dir * (start + (float(k) + noise) * stride);
      float far = length(to);
      float lit = 1.0;
      if (range.z > 0.5) {
        float there = unpackRGBAToDepth(textureLod(shadow, cubeToUV(to / far, texel), 0.0));
        lit = step((far - range.x) / (range.y - range.x), there + 0.004);
      }
      float fade = 1.0 - smoothstep(0.6, 1.0, far / torch.w);
      sum += lit * fade / (0.5 + far * far);
    }
    gl_FragColor.rgb = glow * sum * stride;
  }`;

/** Lays the half-size light over the picture, without letting it run over the edges of things. */
const LAY = /* glsl */ `
  uniform sampler2D source; uniform sampler2D depth; uniform vec2 pixel; uniform vec2 planes;
  float far(vec2 uv) { float z = textureLod(depth, uv, 0.0).r * 2.0 - 1.0; return 2.0 * planes.x * planes.y / (planes.y + planes.x - z * (planes.y - planes.x)); }
  void main() {
    float here = far(uv0), weight = 0.0;
    vec3 sum = vec3(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 uv = uv0 + vec2(x, y) * pixel;
      float w = max(1e-3, 1.0 - abs(far(uv) - here) * 2.0);
      sum += textureLod(source, uv, 0.0).rgb * w; weight += w;
    }
    gl_FragColor = vec4(textureLod(depth, uv0, 0.0).r >= 1.0 ? vec3(0.0) : sum / weight, 1.0);
  }`;

export class Shafts {
    constructor(tick) {
        this.march = new Pass({
            depth: tex(), shadow: tex(), toWorld: { value: new Matrix4() }, eye: { value: new Vector3() }, torch: { value: new Vector4() },
            glow: { value: new Vector3() }, range: { value: new Vector4() }, texel: { value: 1 }, tick,
        }, MARCH, { STEPS: 1 });
        this.lay = new Pass({ source: tex(), depth: this.march.u.depth, pixel: { value: new Vector2() }, planes: { value: new Vector2() } }, LAY);
        this.lay.material.blending = AdditiveBlending;
        this.steps = 0;
    }

    /**
     * Adds the lit air to `picture`. `torch`: the light with the shadow map; `density`: per metre;
     * `half`: a target half the size of the picture; `ceiling`: how high the air reaches.
     */
    run(renderer, { camera, torch, depth, half, picture, steps, density, ceiling }) {
        if (steps !== this.steps) this.march.define({ STEPS: (this.steps = steps) });
        const { u } = this.march;
        const map = torch.shadow.map?.texture ?? null;
        const { near, far } = torch.shadow.camera;
        u.depth.value = depth;
        u.shadow.value = map;
        u.toWorld.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
        u.eye.value.setFromMatrixPosition(camera.matrixWorld);
        at.setFromMatrixPosition(torch.matrixWorld);
        u.torch.value.set(at.x, at.y, at.z, torch.distance || far);
        u.glow.value.set(torch.color.r, torch.color.g, torch.color.b).multiplyScalar(torch.intensity * density);
        u.range.value.set(near, far, map && torch.shadow.intensity > 0 ? 1 : 0, ceiling);
        u.texel.value = 1 / (torch.shadow.mapSize.y * 2);
        this.march.run(renderer, half);
        this.lay.u.source.value = half.texture;
        this.lay.u.pixel.value.set(1 / half.width, 1 / half.height);
        this.lay.u.planes.value.set(camera.near, camera.far);
        this.lay.run(renderer, picture);
    }
}

const at = new Vector3();
