// The glow around things brighter than white: flames, eyes, lava, spells. Only the light above a
// threshold is spread, so a lit wall or the parchment map never glows.
import { Vector2 } from 'three';
import { Pass } from './screen.js';

const DOWN = /* glsl */ `
  uniform sampler2D source; uniform vec2 texel; uniform bool first; uniform vec3 cut; // threshold, knee, exposure
  vec4 tap(vec2 o) {
    vec3 c = min(textureLod(source, uv0 + o * texel, 0.0).rgb, vec3(12.0));
    if (!first) return vec4(c, 1.0);
    // The strongest channel decides, or a deep red eye would never count as bright.
    float peak = max(c.r, max(c.g, c.b)) * cut.z;
    float soft = clamp(peak - cut.x + cut.y, 0.0, 2.0 * cut.y);
    c *= max(soft * soft / (4.0 * cut.y + 1e-4), peak - cut.x) / max(peak, 1e-4);
    // Averaged by weight, or one bright pixel would flicker as a large square.
    return vec4(c, 1.0) / (1.0 + max(c.r, max(c.g, c.b)));
  }
  void main() {
    vec4 s = (tap(vec2(-1.0, -1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, 1.0))) * 0.125;
    s += tap(vec2(0.0)) * 0.125;
    s += (tap(vec2(-2.0, 0.0)) + tap(vec2(2.0, 0.0)) + tap(vec2(0.0, -2.0)) + tap(vec2(0.0, 2.0))) * 0.0625;
    s += (tap(vec2(-2.0, -2.0)) + tap(vec2(2.0, -2.0)) + tap(vec2(-2.0, 2.0)) + tap(vec2(2.0, 2.0))) * 0.03125;
    gl_FragColor = vec4(s.rgb / s.a, 1.0);
  }`;

const UP = /* glsl */ `
  uniform sampler2D source; uniform sampler2D below; uniform vec2 texel; uniform float spread;
  void main() {
    vec3 s = textureLod(below, uv0, 0.0).rgb * 4.0;
    for (int i = 0; i < 4; i++) {
      vec2 o = vec2(i < 2 ? -1.0 : 1.0, (i & 1) == 0 ? -1.0 : 1.0);
      s += textureLod(below, uv0 + o * texel, 0.0).rgb;
      s += textureLod(below, uv0 + (i < 2 ? vec2(o.y, 0.0) : vec2(0.0, o.y)) * texel, 0.0).rgb * 2.0;
    }
    gl_FragColor = vec4(textureLod(source, uv0, 0.0).rgb + s / 16.0 * spread, 1.0);
  }`;

const tex = () => ({ value: null });

export class Bloom {
    constructor() {
        this.down = new Pass({ source: tex(), texel: { value: new Vector2() }, first: { value: false }, cut: { value: { x: 1, y: 0.4, z: 1 } } }, DOWN);
        this.up = new Pass({ source: tex(), below: tex(), texel: { value: new Vector2() }, spread: { value: 0.85 } }, UP);
    }

    /** Spreads the bright light of `picture` through the targets, each half the size of the one before. Returns the glow's texture. */
    run(renderer, picture, down, up, { threshold, knee }, exposure) {
        const { u } = this.down;
        Object.assign(u.cut.value, { x: threshold, y: knee, z: exposure });
        let from = picture;
        down.forEach((level, i) => {
            u.source.value = from.texture;
            u.texel.value.set(1 / from.width, 1 / from.height);
            u.first.value = i === 0;
            this.down.run(renderer, level);
            from = level;
        });
        for (let i = up.length - 1; i >= 0; i--) {
            this.up.u.source.value = down[i].texture;
            this.up.u.below.value = from.texture;
            this.up.u.texel.value.set(1 / from.width, 1 / from.height);
            this.up.run(renderer, up[i]);
            from = up[i];
        }
        return from.texture;
    }
}
