// Recolouring generated characters (blender-harness tint masks, its guide section 5.8).
//
// A cast since 2026-12-21 carries a second texture on the same UVs whose four channels mark skin
// (R), hair (G), the main clothing colour (B) and the second clothing colour (A), named in the
// material's extras.bh_tint with each region's mean colour. Each region can take a new colour with
// the shading kept: new = colour * luminance(texel) / luminance(region mean).
//
// Adapted from the harness's viewer/static/tint.js (MIT). The masks are found when the GLB loads
// (models.js calls registerTintMask) and kept against the base-colour texture, which clones of a
// character share; tintCharacter patches a character's own (cloned) materials.
import * as THREE from 'three';
import { patchSurface, surfaceKey, surfacesInstalled } from './render/surfaces.js';

export const TINT_REGIONS = ['skin', 'hair', 'cloth', 'cloth2'];
const LUMA = new THREE.Vector3(0.2126, 0.7152, 0.0722);
const masks = new WeakMap(); // base-colour texture -> { mask, info }

/** Records a loaded GLB's tint mask against the texture its material draws with. */
export function registerTintMask(map, mask, info) {
    mask.colorSpace = THREE.NoColorSpace; // data, not colour
    mask.flipY = false;
    masks.set(map, { mask, info });
}

/** Whether a mesh material has a tint mask. */
export const hasTintMask = (material) => !!(material?.map && masks.has(material.map));

/** Reads every material's bh_tint mask from a GLTFLoader result and registers it. */
export async function registerGltfTints(gltf) {
    const { parser } = gltf;
    const defs = parser?.json?.materials ?? [];
    const used = new Set();
    gltf.scene.traverse((o) => {
        if (o.isMesh) for (const m of [o.material].flat()) used.add(m);
    });
    for (const material of used) {
        const index = parser.associations.get(material)?.materials;
        const info = index != null ? defs[index]?.extras?.bh_tint : null;
        if (!info || info.mask == null || !material.map) continue;
        registerTintMask(material.map, await parser.getDependency('texture', info.mask), info);
    }
}

function patch(material, { mask, info }) {
    const refs = TINT_REGIONS.map((c) => new THREE.Vector3(...(info.ref?.[c] ?? [0.5, 0.5, 0.5])));
    const uniforms = {
        bhTintMask: { value: mask },
        bhTintColor: { value: TINT_REGIONS.map(() => new THREE.Vector3(1, 1, 1)) },
        bhTintRefLum: { value: refs.map((r) => Math.max(r.dot(LUMA), 1e-3)) },
        bhTintAmount: { value: TINT_REGIONS.map(() => 0) },
    };
    material.onBeforeCompile = (shader) => {
        if (surfacesInstalled()) patchSurface(material, shader); // this replaces the material's own hook, so the surface code is added here
        Object.assign(shader.uniforms, uniforms);
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', `#include <common>
uniform sampler2D bhTintMask;
uniform vec3 bhTintColor[4];
uniform float bhTintRefLum[4];
uniform float bhTintAmount[4];`)
            .replace('#include <map_fragment>', `#include <map_fragment>
{
  vec4 bhM = texture2D(bhTintMask, vMapUv);
  vec3 bhC = diffuseColor.rgb;
  float bhL = dot(bhC, vec3(0.2126, 0.7152, 0.0722));
  for (int i = 0; i < 4; i++) {
    vec3 t = bhTintColor[i] * (bhL / bhTintRefLum[i]);
    bhC = mix(bhC, min(t, vec3(1.0)), bhM[i] * bhTintAmount[i]);
  }
  diffuseColor.rgb = bhC;
  #ifdef WH_FLESH
    whFleshShare = bhM.x; // only the skin, not the clothes
  #endif
}`);
    };
    material.customProgramCacheKey = () => `bh_tint_v1|${surfaceKey(material)}`; // every tinted character shares one program
    material.needsUpdate = true;
    return { material, info, uniforms };
}

/**
 * Makes a character's materials tintable. Call it after giving the character its own materials
 * (material.clone()), since the patch lives on the material. Returns the tints ([] if none).
 */
export function tintCharacter(root) {
    const tints = [];
    const done = new Set();
    root.traverse((o) => {
        if (!o.isMesh) return;
        for (const m of [o.material].flat()) {
            if (done.has(m) || !hasTintMask(m)) continue;
            done.add(m);
            tints.push(patch(m, masks.get(m.map)));
        }
    });
    return tints;
}

/** Sets region colours: { skin, hair, cloth, cloth2 } as '#rrggbb'; null or a missing key leaves the texture's own. */
export function setTint(tints, colours = {}) {
    for (const t of tints) {
        TINT_REGIONS.forEach((c, i) => {
            const v = colours?.[c];
            const valid = typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
            if (!valid || !t.info.ref?.[c]) {
                t.uniforms.bhTintAmount.value[i] = 0;
                return;
            }
            const col = new THREE.Color(v); // CSS colours are sRGB; Color holds linear
            t.uniforms.bhTintColor.value[i].set(col.r, col.g, col.b);
            t.uniforms.bhTintAmount.value[i] = 1;
        });
    }
}

/** The regions a character can recolour, each with its own colour as '#rrggbb' (for colour pickers). */
export function tintRegions(tints) {
    const out = {};
    for (const c of TINT_REGIONS) {
        const ref = tints.find((t) => t.info.ref?.[c])?.info.ref[c];
        if (ref) out[c] = `#${new THREE.Color(...ref).getHexString()}`;
    }
    return out;
}

/** A tint choice cleaned for saving or sending: only known regions with '#rrggbb' values. */
export function cleanColours(colours) {
    const out = {};
    for (const c of TINT_REGIONS) {
        const v = colours?.[c];
        if (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) out[c] = v.toLowerCase();
    }
    return out;
}
