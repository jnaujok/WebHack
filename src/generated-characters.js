// Characters made by blender-harness, Jeffrey's text-to-3D generator (requests and notes in
// docs/character-requests/). Each one is a single GLB with one skinned mesh, 22 Mixamo-named bones
// in an A-pose, and three in-place clips: Idle, Walk and Run. It is in metres at its true height,
// with its feet on y = 0, facing +z, so it is used at scale 1 like the Quaternius kits.
//
// A generated model goes in public/assets/models/generated/ (heroes/<class>.glb or
// monsters/<monster key>.glb). The game preloads whichever of those files exist (the server's
// /model-downloads.json lists them) and uses one wherever it is there and has the right shape; a
// missing or malformed file falls back to the current kit or primitive model.
//
// The harness makes only Idle, Walk and Run, so swings, flinches and the torch arm are added here by
// turning bones after the mixer has run. Its riggers give the bones different axes ("rolls"), so
// bones are turned about the character's own axes (turnBone), never about a bone's local ones.
import * as THREE from 'three';
import { getModel, getAnimations, isLoaded } from './models.js';

export const GENERATED_FOLDER = 'generated/';
export const generatedHeroPath = (calling) => `${GENERATED_FOLDER}heroes/${calling}.glb`;
export const generatedMonsterPath = (key) => `${GENERATED_FOLDER}monsters/${key}.glb`;
/**
 * The file names a monster's model may have: its MONSTER_TYPES key (hillOrc.glb) or that key in
 * kebab case (hill-orc.glb), as the harness names its output files from the cast id.
 */
export function generatedMonsterPaths(key) {
    const kebab = key.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
    return [...new Set([key, kebab])].map(generatedMonsterPath);
}

/** The bones every generated character has (the harness guide, section 4.4). */
export const GENERATED_BONES = [
    'Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head',
    'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand',
    'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand',
    'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase',
    'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase',
];
const NEEDED_CLIPS = ['Idle', 'Walk']; // Run is used when present

/**
 * The generated model files present, from the server's /model-downloads.json
 * ({ models: { 'generated/monsters/goblin.glb': [...] } }), for preloading.
 */
export function generatedModelPaths(downloads = {}) {
    return Object.keys(downloads.models ?? {}).filter((path) => /^generated\/(heroes|monsters)\/[^/]+\.glb$/i.test(path)).sort();
}

/** What is wrong with a loaded generated model ({ scene, animations }), as a list of problems (empty if usable). */
export function checkGeneratedModel(scene, animations = []) {
    const problems = [];
    let skinned = 0;
    const names = new Set();
    scene.traverse((o) => {
        if (o.isSkinnedMesh) skinned++;
        if (o.isBone) names.add(o.name);
    });
    if (!skinned) problems.push('no skinned mesh');
    const missing = GENERATED_BONES.filter((b) => !names.has(b));
    if (missing.length) problems.push(`missing bones: ${missing.join(', ')}`);
    for (const clip of NEEDED_CLIPS) {
        if (!THREE.AnimationClip.findByName(animations, clip)) problems.push(`no ${clip} clip`);
    }
    return problems;
}

// Each file is checked once; a bad one is reported once and then left alone.
const usable = new Map();
/** Whether a generated model has been preloaded and has the shape the game relies on. */
export function hasGeneratedModel(path) {
    if (!isLoaded(path)) return false;
    if (!usable.has(path)) {
        const problems = checkGeneratedModel(getModel(path), getAnimations(path));
        if (problems.length) console.warn(`Not using ${path} (${problems.join('; ')}); using the built-in model instead.`);
        usable.set(path, problems.length === 0);
    }
    return usable.get(path);
}

const _parent = new THREE.Quaternion();
const _root = new THREE.Quaternion();
const _turn = new THREE.Quaternion();
const _inverse = new THREE.Quaternion();
/**
 * Turns `bone` by `angle` (radians) about `axis` given in the character's own space (+x its left,
 * +y up, +z forward), whatever the bone's own axes are. Children follow. Call it after the
 * mixer has posed the frame; the next mixer update (or resetPose) puts the bone back.
 */
export function turnBone(character, bone, axis, angle) {
    if (!bone || !angle) return;
    character.getWorldQuaternion(_root).invert();
    bone.parent.getWorldQuaternion(_parent).premultiply(_root); // the parent's turn relative to the character
    _turn.setFromAxisAngle(axis, angle).premultiply(_inverse.copy(_parent).invert()).multiply(_parent);
    bone.quaternion.premultiply(_turn);
}

export const AXIS_X = new THREE.Vector3(1, 0, 0); // pitch: + leans forward / swings a hanging arm back, - swings it forward and up
export const AXIS_Y = new THREE.Vector3(0, 1, 0);
export const AXIS_Z = new THREE.Vector3(0, 0, 1);

/** Where a bone is in the character's space in its current pose (+z forward, metres). */
export function restPosition(character, boneName) {
    character.updateMatrixWorld(true);
    const bone = character.getObjectByName(boneName);
    return character.worldToLocal(bone.getWorldPosition(new THREE.Vector3()));
}

/**
 * Where the middle of a fist is in the current pose (character space): a little past the wrist (the hand
 * bone's origin), along the forearm, and just inside the palm, so a held handle sits where curled
 * fingers would close round it rather than through the hand. The palm is found from the hand's own
 * mesh: the side of the hand nearest the body's centreline, where the palm faces when the arms hang.
 * `side` is 'Left' or 'Right'.
 */
export function fistPosition(rig, side) {
    const scale = rig.height / 1.8;
    const wrist = restPosition(rig.character, `${side}Hand`);
    const elbow = restPosition(rig.character, `${side}ForeArm`);
    const fist = wrist.clone().add(wrist.clone().sub(elbow).normalize().multiplyScalar(0.07 * scale));
    const inward = side === 'Right' ? 1 : -1; // toward the centreline (+x is the character's left)
    const palm = palmSurface(rig, side, fist);
    fist.x = palm === null ? fist.x + inward * PALM_INSET * scale : palm + inward * GRIP_RADIUS * scale;
    return fist;
}
const PALM_INSET = 0.03; // metres, for a character 1.8 m tall: used when the hand's mesh can't be measured
const GRIP_RADIUS = 0.015; // a handle's centre sits this far in from the palm (1.8 m tall)

const _vertex = new THREE.Vector3();
/**
 * The x (character space) of the palm side of a hand, at the height of `fist`: the hand's vertices
 * there that lie nearest the centreline. null if the mesh has no vertices skinned to that hand.
 */
function palmSurface(rig, side, fist) {
    const { character } = rig;
    const scale = rig.height / 1.8;
    const inward = side === 'Right' ? 1 : -1;
    let best = null;
    character.updateMatrixWorld(true);
    character.traverse((mesh) => {
        if (!mesh.isSkinnedMesh) return;
        const bone = mesh.skeleton.bones.findIndex((b) => b.name === `${side}Hand`);
        const { skinIndex, skinWeight } = mesh.geometry.attributes;
        if (bone < 0 || !skinIndex) return;
        for (let i = 0; i < skinIndex.count; i++) {
            let weight = 0;
            for (let k = 0; k < 4; k++) if (skinIndex.getComponent(i, k) === bone) weight += skinWeight.getComponent(i, k);
            if (weight < 0.5) continue;
            mesh.getVertexPosition(i, _vertex);
            character.worldToLocal(mesh.localToWorld(_vertex));
            if (Math.abs(_vertex.y - fist.y) > 0.02 * scale || _vertex.distanceTo(fist) > 0.09 * scale) continue;
            if (best === null || _vertex.x * inward > best * inward) best = _vertex.x;
        }
    });
    return best;
}

/**
 * Sets up a copy of a generated model: { character, mixer, idle, walk, run, bones, height, hipHeight,
 * resetPose() }. walk and run are the same action when the file has no Run clip. The loops all play;
 * the caller sets their weights. resetPose() puts the procedurally turned bones back to rest, for
 * bones that no clip drives (call it before mixer.update).
 */
export function createGeneratedRig(path) {
    const character = getModel(path);
    const animations = getAnimations(path);
    const clip = (name) => THREE.AnimationClip.findByName(animations, name);
    const bones = Object.fromEntries(GENERATED_BONES.map((name) => [name, character.getObjectByName(name)]));
    const rest = GENERATED_BONES.map((name) => [bones[name], bones[name].quaternion.clone()]);
    // A four-legged creature (the harness guide's M7 rig) has a tail; its front legs are the arm bones.
    const creature = !!character.getObjectByName('Tail');

    character.updateMatrixWorld(true);
    const height = new THREE.Box3().setFromObject(character).max.y;
    const hipHeight = restPosition(character, 'Hips').y;

    const mixer = new THREE.AnimationMixer(character);
    const idle = mixer.clipAction(clip('Idle'));
    const walk = mixer.clipAction(clip('Walk'));
    const run = clip('Run') ? mixer.clipAction(clip('Run')) : walk;
    idle.time = Math.random() * idle.getClip().duration;
    for (const loop of new Set([idle, walk, run])) {
        loop.play();
        if (loop !== idle) loop.setEffectiveWeight(0);
    }
    // Stand in the idle pose from the start, so gear placed now (attachAtRest, fistPosition) sits
    // where it should for the pose seen most: Idle lowers the arms from the rest A-pose, which would
    // otherwise tilt a held staff outwards.
    mixer.update(0);
    return {
        character,
        mixer,
        idle,
        walk,
        run,
        bones,
        height,
        hipHeight,
        creature,
        resetPose: () => {
            for (const [bone, q] of rest) bone.quaternion.copy(q);
        },
    };
}

// Ground speed of the clips at timeScale 1, per metre of hip height (the harness guide, section 5.2:
// walk 2.0 and run 4.2 times the leg length).
export const WALK_SPEED_PER_LEG = 2.0;
export const RUN_SPEED_PER_LEG = 4.2;

/**
 * A procedural overhead swing of the right arm, as bone turns for `p` from 0 to 2: 0 to 1 is the
 * wind-up (arm raised up and back), 1 to 2 the blow (forward and down), after which it returns to 0.
 * Returns the turns to apply as [[boneName, axis, angle], ...].
 */
export function swingPose(p) {
    let arm;
    let lean;
    let wrist;
    if (p <= 0 || p >= 2) return [];
    if (p < 1) {
        const e = Math.sin((p * Math.PI) / 2); // ease out
        arm = -2.4 * e;
        lean = -0.12 * e;
        wrist = -0.3 * e;
    } else {
        const q = p - 1;
        const strike = Math.min(q / 0.35, 1); // the blow itself is quick...
        const back = Math.max(0, (q - 0.35) / 0.65); // ...then the arm comes back to rest
        arm = THREE.MathUtils.lerp(-2.4, -0.9, strike) * (1 - back);
        lean = THREE.MathUtils.lerp(-0.12, 0.22, strike) * (1 - back);
        wrist = THREE.MathUtils.lerp(-0.3, 0.9, strike) * (1 - back);
    }
    return [
        ['Spine1', AXIS_X, lean],
        ['RightArm', AXIS_X, arm],
        ['RightForeArm', AXIS_X, arm * 0.25],
        ['RightHand', AXIS_X, wrist],
    ];
}

/**
 * A staff thrust, for a staff held level at its middle: the arm draws back, then drives forward,
 * while the wrist keeps the staff level, so it jabs straight out at the foe. `p` runs as in swingPose.
 */
export function staffPose(p) {
    if (p <= 0 || p >= 2) return [];
    let arm;
    let lean;
    if (p < 1) {
        const e = Math.sin((p * Math.PI) / 2);
        arm = 0.35 * e; // drawn back
        lean = -0.05 * e;
    } else {
        const q = p - 1;
        const strike = Math.min(q / 0.35, 1);
        const back = Math.max(0, (q - 0.35) / 0.65);
        arm = THREE.MathUtils.lerp(0.35, -0.8, strike) * (1 - back);
        lean = THREE.MathUtils.lerp(-0.05, 0.2, strike) * (1 - back);
    }
    return [
        ['Spine1', AXIS_X, lean],
        ['RightArm', AXIS_X, arm],
        ['RightHand', AXIS_X, -arm - lean], // undo the arm's and body's tilt: the staff stays level
    ];
}

/**
 * A bite, for a four-legged creature: the head draws up and back, then snaps forward and down while
 * the body lunges. `p` runs as in swingPose. Returns { turns, lunge }, lunge being how far forward
 * the body is, per metre of hip height.
 */
export function bitePose(p) {
    if (p <= 0 || p >= 2) return { turns: [], lunge: 0 };
    let head;
    let lunge;
    if (p < 1) {
        const e = Math.sin((p * Math.PI) / 2);
        head = -e; // reared back
        lunge = -0.1 * e;
    } else {
        const q = p - 1;
        const strike = Math.min(q / 0.35, 1);
        const back = Math.max(0, (q - 0.35) / 0.65);
        head = THREE.MathUtils.lerp(-1, 1, strike) * (1 - back);
        lunge = THREE.MathUtils.lerp(-0.1, 0.45, strike) * (1 - back);
    }
    return {
        turns: [
            ['Spine2', AXIS_X, 0.15 * head],
            ['Neck', AXIS_X, 0.35 * head],
            ['Head', AXIS_X, 0.3 * head],
        ],
        lunge,
    };
}

/** A flinch, for `p` from 0 to 1: the upper body and head jerk back and recover. */
export function flinchPose(p) {
    if (p <= 0 || p >= 1) return [];
    const s = Math.sin(Math.PI * p) * (1 - p * 0.5);
    return [
        ['Spine', AXIS_X, -0.18 * s],
        ['Spine2', AXIS_X, -0.18 * s],
        ['Head', AXIS_X, -0.3 * s],
    ];
}

/** Lying dead: the weapon hand turns so the weapon lies along the body instead of standing up. */
export const FALLEN_TURNS = [['RightHand', AXIS_X, 2.0]];

/** Applies turns from swingPose/flinchPose (or any [[boneName, axis, angle]] list) to a rig, `weight` 0..1. */
export function applyTurns(rig, turns, weight = 1) {
    for (const [name, axis, angle] of turns) turnBone(rig.character, rig.bones[name], axis, angle * weight);
}
