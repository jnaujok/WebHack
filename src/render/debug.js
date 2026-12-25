// The pictures behind the picture, for finding out what is wrong with it (?view=depth and so on;
// the names are in features.js). Normals and roughness are drawn by the surfaces themselves,
// since they only exist there (whView in surfaces.js); this draws the rest over the screen.
import { Matrix4 } from 'three';
import { Pass } from './screen.js';

export const SURFACE_VIEWS = { normals: 1, roughness: 2 };
const SCREEN_VIEWS = { normals: 0, roughness: 0, occlusion: 1, contact: 2, depth: 3, motion: 4, hdr: 5, shadow: 6 };

const SHOW = /* glsl */ `
  #include <packing>
  uniform sampler2D picture; uniform sampler2D extra; uniform int show; uniform float exposure; uniform mat4 unproject;
  // One colour for each doubling of the light: blues and greens are darker than white, reds brighter.
  vec3 heat(float v) {
    if (v < 0.001) return vec3(0.0);
    float stop = clamp((log2(v) + 8.0) / 12.0, 0.0, 1.0); // 1/256 to 16
    vec3 c = clamp(vec3(stop * 3.0 - 1.4, 1.6 - abs(stop * 4.0 - 1.8), 1.5 - stop * 3.2), 0.0, 1.0);
    return v > 1.0 ? mix(vec3(1.0, 0.1, 0.0), vec3(1.0, 1.0, 0.8), clamp(log2(v) / 4.0, 0.0, 1.0)) : c;
  }
  void main() {
    vec3 c = textureLod(picture, uv0, 0.0).rgb;
    vec4 e = textureLod(extra, uv0, 0.0);
    if (show == 1) c = e.rrr;
    if (show == 2) c = e.ggg;
    if (show == 3) { vec4 p = unproject * vec4(uv0 * 2.0 - 1.0, e.r * 2.0 - 1.0, 1.0); c = vec3(e.r >= 1.0 ? 0.0 : exp(p.z / p.w * 0.08)); }
    if (show == 4) c = vec3(0.5 + e.zw * 20.0, 0.5);
    if (show == 5) { c *= exposure; c = heat(max(c.r, max(c.g, c.b))); }
    if (show == 6) c = vec3(1.0 - unpackRGBAToDepth(e));
    gl_FragColor = vec4(c, 1.0);
  }`;

export class DebugView {
    constructor() {
        this.pass = new Pass({ picture: { value: null }, extra: { value: null }, show: { value: 0 }, exposure: { value: 1 }, unproject: { value: new Matrix4() } }, SHOW);
    }

    /** Draws `view` on the screen. `sources`: { picture, solid, shade, torch, exposure, unproject }; a level that skips a pass shows black. */
    run(renderer, view, { picture, solid, shade, torch, exposure, unproject }) {
        const { u } = this.pass;
        u.picture.value = picture.texture;
        u.extra.value = { occlusion: shade?.texture, contact: shade?.texture, depth: solid?.depthTexture, motion: solid?.texture, shadow: torch?.shadow.map?.texture }[view] ?? null;
        u.show.value = SCREEN_VIEWS[view];
        u.exposure.value = exposure;
        u.unproject.value.copy(unproject);
        this.pass.run(renderer, null);
    }
}
