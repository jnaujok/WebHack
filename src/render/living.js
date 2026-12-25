// What makes living things look alive in torchlight: light that sinks into skin, slime and leaves
// and comes out again (subsurface scattering), and a faint edge of light around heroes and
// monsters that lifts them off the dark behind them (a rim light). Both are asked for by the
// material: fleshy() and rimmed(). Nothing else gets them.
//
// The edge is drawn on purpose. It is not the brightening of every surface seen at a slant, which
// the physically based materials already have.
import { Color, Vector4 } from 'three';

export const livingFrame = {
    whLiving: { value: { x: 1, y: 1 } }, // how strong: light through things, edge light
};

/**
 * Lets light through a material. `color`: what the light turns into on its way; `depth`: metres it
 * gets before most of it is gone. On a tintable character (tint.js) only the skin lets it through.
 */
export function fleshy(material, color, depth = 0.1) {
    material.userData.flesh = { color: new Color(color).getHex(), depth };
    return material;
}

/** Gives everything in a character's model an edge of light. Materials shared with other things are left alone. */
export function rimmed(root, strength = 1) {
    root.traverse((o) => {
        for (const m of [o.material ?? []].flat()) if (m.isMeshStandardMaterial && !m.userData.shared) m.userData.rim = strength;
    });
}

/** The uniforms and defines `material` needs, for surfaces.js. */
export function livingParts(material) {
    const { flesh, rim } = material.userData;
    const uniforms = {};
    let defines = '';
    if (flesh) {
        const color = new Color(flesh.color);
        uniforms.whFlesh = { value: new Vector4(color.r, color.g, color.b, flesh.depth) };
        defines += '#define WH_FLESH\n';
    }
    if (rim) {
        uniforms.whRim = { value: rim };
        defines += '#define WH_RIM\n';
    }
    return { uniforms, defines };
}
export const livingKey = ({ userData: { flesh, rim } }) => `${flesh ? '-flesh' : ''}${rim ? '-rim' : ''}`;

export const LIVING = /* glsl */ `
  uniform vec2 whLiving;
  #ifdef WH_FLESH
    uniform vec4 whFlesh;
    float whFleshShare = 1.0; // tint.js: how much of this pixel is skin
    // 'thick': metres of something between the lamp and here; under 0 when nobody knows.
    vec3 whThrough(vec3 light, vec3 toLight, vec3 n, vec3 toEye, float thick) {
      float facing = dot(n, toLight);
      // Light creeps round past the edge of the lit side...
      float creep = max(0.0, (facing + 0.45) / 1.45) - max(0.0, facing);
      // ...and comes out of the back where the thing is thin.
      float out_ = max(0.0, -facing) * 0.6 + pow(max(0.0, dot(toEye, -normalize(toLight + n * 0.35))), 4.0) * 0.8;
      float past = thick < 0.0 ? 0.25 : exp(-thick / whFlesh.w);
      return light * whFlesh.rgb * (creep * (thick < 0.0 ? 1.0 : exp(-thick / (whFlesh.w * 3.0))) + out_ * past) * whFleshShare * whLiving.x;
    }
  #endif
  #ifdef WH_RIM
    uniform float whRim;
    vec3 whEdge(vec3 n, vec3 toEye, vec3 around, vec3 torch, vec3 toTorch) {
      float edge = pow(1.0 - saturate(dot(n, toEye)), 3.5);
      // Most of it from the torch when that is behind or beside the thing, the rest from the room.
      return (around * 1.1 + torch * (0.15 + 0.85 * saturate(dot(n, toTorch))) * 0.5) * edge * whRim * whLiving.y;
    }
  #endif`;

/** How much of something lies between the hero's torch and here, in metres, from the torch's shadow map. */
export const THICKNESS = /* glsl */ `
  #if defined( WH_FLESH ) && defined( USE_SHADOWMAP ) && NUM_POINT_LIGHT_SHADOWS > 0
    float whThickness(sampler2D map, vec2 size, vec4 coord, float near, float far) {
      float away = length(coord.xyz);
      float d = unpackRGBAToDepth(texture2D(map, cubeToUV(coord.xyz / away, 1.0 / (size.y * 2.0))));
      return max(0.0, away - (near + d * (far - near)));
    }
  #endif`;
