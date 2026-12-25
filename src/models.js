// Loads the Quaternius 3D models in public/assets/models (see the README there).
//
// Scale: the game works in metres (a grid square is 2 m) and so are the characters and the Fantasy
// Props kit, so models are always used at their authored size (scale 1) and never fitted to a box.
// (The 2019 RPG Items pack is not to scale, so it is not used.)
//
// The game preloads the files it needs (preloadModels) and then builds copies synchronously
// (getModel). Geometry and materials are shared between copies and flagged `userData.shared`, so
// level teardown can skip them; clone a material before changing it on one copy.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { cappedTexturesPlugin } from './textures.js';
import { registerGltfTints } from './tint.js';
import { finishFor, fromKit, surfacesInstalled } from './render/surfaces.js';

export const MODEL_ROOT = '/assets/models/';
export const ANIMATION_LIBRARY = 'animations/UAL1_Standard.glb';

const gltfLoader = new GLTFLoader().register(cappedTexturesPlugin);
const pending = new Map(); // path -> Promise<{ scene, animations }>
const loaded = new Map(); // path -> { scene, animations } once ready
const retargeted = new Map(); // model path -> { clipName: AnimationClip }

async function loadGltf(url, onProgress) {
    const gltf = await gltfLoader.loadAsync(url, onProgress);
    await registerGltfTints(gltf); // generated characters' tint masks (tint.js)
    return { scene: gltf.scene, animations: gltf.animations };
}

async function loadObj(url, onProgress) {
    const base = url.slice(0, url.lastIndexOf('/') + 1);
    const name = url.slice(base.length, -'.obj'.length);
    const materials = await new MTLLoader().setPath(base).loadAsync(`${name}.mtl`);
    materials.preload();
    const scene = await new OBJLoader().setMaterials(materials).setPath(base).loadAsync(`${name}.obj`, onProgress);
    // Blender writes linear colours into .mtl files, but MTLLoader reads them as sRGB, which makes
    // every surface darker than the artist set it. Undo that conversion.
    // The .mtl files hold only a colour per material (Ks 0.5 is just Blender's default export, not a
    // real shine), so each becomes a physically based material by its name: Wood, Metal, Gold, Wall...
    const converted = new Map();
    const convert = (m) => {
        if (!converted.has(m)) {
            for (const key of ['color', 'emissive']) m[key]?.convertLinearToSRGB();
            converted.set(m, fromKit(m));
        }
        return converted.get(m);
    };
    scene.traverse((o) => {
        if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(convert) : convert(o.material);
    });
    return { scene, animations: [] };
}

// Fully metallic surfaces show nothing but reflections. The game lights them with an environment
// image (render/environment.js), which is dim, as a dungeon is, so metalness is held a little short
// of full to keep the kits' metal and gold readable under torchlight. Pages without that image (the
// Rogues' Gallery, the icon studio) have nothing to reflect at all and tone it down much further.
const maxMetalness = () => (surfacesInstalled() ? 0.9 : 0.35);

// Textures built from the same decoded image share one Source, so the GPU holds that image once.
const sourceByImage = new WeakMap();
function shareSource(texture) {
    const image = texture.source?.data;
    if (!image || typeof image !== 'object') return;
    const source = sourceByImage.get(image);
    if (!source) sourceByImage.set(image, texture.source);
    else if (source !== texture.source) texture.source = source;
}

// What a model's materials are made of, for their generated surface maps: by the material's name,
// and failing that by its kit (characters are cloth and skin, the dungeon's own pieces are stone).
function fallbackFinish(path) {
    if (path.startsWith('modular-dungeon/')) return 'stone';
    if (path.startsWith('fantasy-props/') || path.startsWith('rpg-items/')) return 'wood';
    return 'soft';
}

const LAVA_GAIN = 2.5;

function markShared(scene, path = '') {
    const limit = maxMetalness();
    scene.traverse((object) => {
        if (!object.isMesh) return;
        for (const m of [object.material].flat()) {
            for (const value of Object.values(m)) if (value?.isTexture) shareSource(value);
        }
        object.geometry.userData.shared = true;
        for (const m of [object.material].flat()) {
            m.userData.shared = true;
            if (m.metalness === undefined) continue;
            m.metalness = Math.min(m.metalness, limit);
            // Lava seams and eyes painted into a model's glow map: brighter than white, so they bloom.
            if (m.emissiveMap && m.emissiveIntensity === 1 && surfacesInstalled()) m.emissiveIntensity = LAVA_GAIN;
            // A material that brings its own normal map keeps it; the rest get a generated one.
            m.userData.finish ??= m.normalMap ? 'smooth' : finishFor(m.name, { metalness: m.metalness, transparent: m.transparent, fallback: fallbackFinish(path) });
        }
    });
}

function loadShared(path, onProgress) {
    if (!pending.has(path)) {
        const url = MODEL_ROOT + path;
        const promise = (path.endsWith('.obj') ? loadObj(url, onProgress) : loadGltf(url, onProgress)).then((model) => {
            markShared(model.scene, path);
            loaded.set(path, model);
            return model;
        });
        promise.catch(() => pending.delete(path)); // a later call can retry
        pending.set(path, promise);
    }
    return pending.get(path);
}

/**
 * Counts the bytes of every model-folder download the page makes while running fn, by passing each
 * fetch's body through a counter (the loaders, including GLTFLoader's textures, all use fetch).
 * onBytes(file, bytesSoFar) gets the path relative to MODEL_ROOT.
 */
async function countDownloads(onBytes, fn) {
    const realFetch = globalThis.fetch;
    if (typeof realFetch !== 'function' || typeof TransformStream !== 'function') return fn();
    globalThis.fetch = async (input, init) => {
        const response = await realFetch(input, init);
        const url = typeof input === 'string' ? input : input?.url ?? String(input);
        const at = url.indexOf(MODEL_ROOT);
        if (at < 0 || !response.ok || !response.body) return response;
        const file = decodeURIComponent(url.slice(at + MODEL_ROOT.length).split(/[?#]/)[0]);
        let bytes = 0;
        const counter = new TransformStream({
            transform(chunk, controller) {
                bytes += chunk.byteLength;
                onBytes(file, bytes);
                controller.enqueue(chunk);
            },
        });
        const counted = new Response(response.body.pipeThrough(counter), response);
        Object.defineProperty(counted, 'url', { value: response.url });
        return counted;
    };
    try {
        return await fn();
    } finally {
        globalThis.fetch = realFetch;
    }
}

/**
 * Loads files ahead of time so getModel() can build them synchronously. Never rejects; returns the paths that failed.
 *
 * onProgress(fraction), if given, is called with 0..1 as files arrive; the value never goes backwards. downloads is
 * the server's /model-downloads.json ({ models: { path: [files it fetches] }, sizes: { file: bytes } }); with it the
 * fraction is bytes received out of bytes needed, textures included. Without it every model counts the same.
 */
export async function preloadModels(paths, onProgress, downloads = {}) {
    const { models = {}, sizes = {} } = downloads;
    const filesOf = (path) => models[path] ?? [path];
    const needed = new Set(paths.flatMap(filesOf));
    const totalBytes = [...needed].reduce((sum, f) => sum + (sizes[f] ?? 0), 0);
    const byBytes = totalBytes > 0;

    const received = new Map(); // byBytes: file -> bytes; otherwise: path index -> 0..1
    let reported = -1;
    const report = () => {
        if (!onProgress) return;
        let sum = 0;
        for (const v of received.values()) sum += v;
        const fraction = Math.min(1, sum / (byBytes ? totalBytes : Math.max(1, paths.length)));
        if (fraction <= reported) return;
        reported = fraction;
        onProgress(fraction);
    };
    const add = (key, value) => {
        if (value > (received.get(key) ?? 0)) {
            received.set(key, value);
            report();
        }
    };
    const onBytes = (file, bytes) => {
        if (byBytes && needed.has(file)) add(file, Math.min(bytes, sizes[file] ?? 0));
    };

    const results = await countDownloads(onBytes, () => Promise.allSettled(paths.map((path, k) => {
        const fileProgress = (event) => {
            if (!byBytes && event.lengthComputable && event.total) add(k, Math.min(0.99, event.loaded / event.total));
        };
        return loadShared(path, fileProgress).finally(() => {
            // Done (or failed): everything it fetches counts, even what came from the cache or through an <img>.
            if (byBytes) for (const f of filesOf(path)) add(f, sizes[f] ?? 0);
            else add(k, 1);
        });
    })));
    if (onProgress && reported < 1) onProgress(1);
    const failed = paths.filter((_, k) => results[k].status === 'rejected');
    for (const path of failed) console.warn(`Could not load model ${path}`);
    return failed;
}

export const isLoaded = (path) => loaded.has(path);

/** A new copy of a preloaded model at its authored size (skinned meshes get their own skeleton). */
export function getModel(path) {
    const model = loaded.get(path);
    if (!model) throw new Error(`Model not preloaded: ${path}`);
    return cloneSkinned(model.scene);
}

/**
 * The meshes of a preloaded (static) model as [{ geometry, material }], with each mesh's own
 * transform baked into its geometry, for building InstancedMeshes. Shared: don't modify them.
 */
const partsCache = new Map();
export function getMeshParts(path) {
    if (partsCache.has(path)) return partsCache.get(path);
    const model = loaded.get(path);
    if (!model) throw new Error(`Model not preloaded: ${path}`);
    model.scene.updateMatrixWorld(true);
    const parts = [];
    model.scene.traverse((o) => {
        if (!o.isMesh) return;
        const geometry = o.geometry.clone().applyMatrix4(o.matrixWorld);
        geometry.userData.shared = true;
        parts.push({ geometry, material: o.material });
    });
    partsCache.set(path, parts);
    return parts;
}

/** The animation clips stored in a preloaded file itself (e.g. a chest's Chest_Open). */
export function getAnimations(path) {
    const model = loaded.get(path);
    if (!model) throw new Error(`Model not preloaded: ${path}`);
    return model.animations;
}

/**
 * Dresses a character: copies the skinned meshes of a preloaded part (an outfit, hair) onto
 * `character`, bound to the character's own bones by name, so they follow its animation. The
 * outfits and hairstyles are made for the Universal Base Characters and share their skeleton and size.
 */
export function attachSkinned(character, partPath) {
    const bones = new Map();
    character.traverse((o) => o.isBone && bones.set(o.name, o));
    const anchor = character.getObjectByProperty('isSkinnedMesh', true)?.parent ?? character;
    const part = getModel(partPath);
    const meshes = [];
    part.traverse((o) => o.isSkinnedMesh && meshes.push(o));
    for (const mesh of meshes) {
        const skeleton = new THREE.Skeleton(
            mesh.skeleton.bones.map((bone) => bones.get(bone.name) ?? bone),
            mesh.skeleton.boneInverses
        );
        anchor.add(mesh);
        mesh.bind(skeleton, mesh.bindMatrix);
    }
    return meshes;
}

/**
 * Keeps only the part of a skinned mesh that is driven by the given bones (by name), e.g. the head
 * of a base body whose outfit supplies everything else. The outfits are cut for a slimmer body
 * than the free kits include, so a whole body would show through them. Returns the triangle count.
 */
export function trimToBones(mesh, boneNames) {
    const wanted = new Set(boneNames.map((name) => mesh.skeleton.bones.findIndex((b) => b.name === name)));
    const { index, attributes } = mesh.geometry;
    const { skinIndex, skinWeight } = attributes;
    const strongest = (v) => {
        let bone = -1;
        let weight = -1;
        for (let k = 0; k < 4; k++) {
            if (skinWeight.getComponent(v, k) > weight) {
                weight = skinWeight.getComponent(v, k);
                bone = skinIndex.getComponent(v, k);
            }
        }
        return bone;
    };
    const source = index ? index.array : Array.from({ length: attributes.position.count }, (_, k) => k);
    const kept = [];
    for (let t = 0; t < source.length; t += 3) {
        const triangle = [source[t], source[t + 1], source[t + 2]];
        if (triangle.every((v) => wanted.has(strongest(v)))) kept.push(...triangle);
    }
    mesh.geometry = mesh.geometry.clone(); // the original is shared with other copies
    mesh.geometry.setIndex(kept);
    return kept.length / 3;
}

/**
 * Parents `object` to a bone of a character in its rest pose so that it ends up at the given place
 * relative to the character (character space: +z forward, +y up, metres), whatever the bone's axes.
 */
export function attachAtRest(character, boneName, object, position, rotation = new THREE.Euler()) {
    const bone = character.getObjectByName(boneName);
    character.updateMatrixWorld(true);
    const toCharacter = new THREE.Matrix4().copy(character.matrixWorld).invert().multiply(bone.matrixWorld);
    const wanted = new THREE.Matrix4().compose(position, new THREE.Quaternion().setFromEuler(rotation), new THREE.Vector3(1, 1, 1));
    toCharacter.invert().multiply(wanted).decompose(object.position, object.quaternion, object.scale);
    bone.add(object);
    return object;
}

/** Loads (if needed) and copies a model: { scene, animations }. */
export async function loadModel(path) {
    const { animations } = await loadShared(path);
    return { scene: getModel(path), animations };
}

/** Every model file, grouped by folder: { 'fantasy-props': ['Anvil.gltf', ...], ... }. */
export async function listModels() {
    const response = await fetch(MODEL_ROOT + 'manifest.json');
    return response.json();
}

/**
 * The Universal Animation Library clips, adapted to a preloaded character that shares its skeleton
 * (all the Quaternius characters do). The library's clips also move every bone to the mannequin's
 * proportions, which would stretch a small creature to human size, so only bone rotations are kept,
 * plus the hip height scaled to this character's own hip height. Returns { name: AnimationClip }.
 */
export function characterClips(path) {
    if (retargeted.has(path)) return retargeted.get(path);
    const library = loaded.get(ANIMATION_LIBRARY);
    const model = loaded.get(path);
    if (!library || !model) throw new Error(`Not preloaded: ${library ? path : ANIMATION_LIBRARY}`);

    const bones = new Set();
    model.scene.traverse((o) => o.isBone && bones.add(o.name));
    const hips = (scene) => scene.getObjectByName('pelvis').position.length();
    const hipScale = hips(model.scene) / hips(library.scene);

    const clips = {};
    for (const clip of library.animations) {
        const tracks = [];
        for (const track of clip.tracks) {
            const [bone, property] = track.name.split('.');
            if (!bones.has(bone)) continue;
            if (property === 'quaternion') tracks.push(track);
            else if (property === 'position' && bone === 'pelvis') {
                const scaled = track.clone();
                for (let k = 0; k < scaled.values.length; k++) scaled.values[k] *= hipScale;
                tracks.push(scaled);
            }
        }
        clips[clip.name] = new THREE.AnimationClip(clip.name, clip.duration, tracks);
    }
    retargeted.set(path, clips);
    return clips;
}
