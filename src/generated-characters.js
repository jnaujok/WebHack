// Characters made by blender-harness, Jeffrey's text-to-3D generator (requests and notes in
// docs/character-requests/). Each one is a single GLB with one skinned mesh, 22 Mixamo-named bones
// in an A-pose, and three in-place clips: Idle, Walk and Run. It is in metres at its true height,
// with its feet on y = 0, facing +z, so it is used at scale 1 like the Quaternius kits.
//
// A generated model goes in public/assets/models/generated/ (heroes/<class>-<male|female>.glb, or
// monsters/<monster key>.glb, with -male or -female after the key for monsters made in both). The game preloads whichever of those files exist (the server's
// /model-downloads.json lists them) and uses one wherever it is there and has the right shape; a
// missing or malformed file falls back to the current kit or primitive model.
//
// The harness makes only Idle, Walk and Run, so swings, flinches and the torch arm are added here by
// turning bones after the mixer has run. Its riggers give the bones different axes ("rolls"), so
// bones are turned about the character's own axes (turnBone), never about a bone's local ones.
import * as THREE from 'three';
import { getModel, getAnimations, isLoaded, attachAtRest } from './models.js';

export const GENERATED_FOLDER = 'generated/';
export const generatedHeroPath = (calling) => `${GENERATED_FOLDER}heroes/${calling}.glb`;
export const generatedMonsterPath = (key) => `${GENERATED_FOLDER}monsters/${key}.glb`;
const OTHER_BODY = { male: 'female', female: 'male' };
/**
 * The files a hero's model may be in, best first: heroes/<class>-<body>.glb, then (for the body the
 * class had before heroes came in both, `usualBody`) the older heroes/<class>.glb.
 */
export function generatedHeroPaths(calling, body, usualBody = body) {
    const paths = [generatedHeroPath(`${calling}-${body}`)];
    if (body === usualBody) paths.push(generatedHeroPath(calling));
    return paths;
}
/**
 * The files a monster's model may be in, best first. Each name is its MONSTER_TYPES key (hillOrc)
 * or that key in kebab case (hill-orc), as the harness names its output files from the cast id.
 * Humanoids come in a male and a female version (hill-orc-female.glb): `body` picks one, and the
 * other one, then the plain file, stand in when it is missing.
 */
export function generatedMonsterPaths(key, body = 'male') {
    const kebab = key.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
    const names = [key, kebab];
    const bodies = OTHER_BODY[body] ? [body, OTHER_BODY[body]] : ['male', 'female'];
    const named = [...bodies.flatMap((b) => names.map((n) => `${n}-${b}`)), ...names];
    return [...new Set(named)].map(generatedMonsterPath);
}

/** The file of a monster's second look, for a boss that loses its armour mid-fight (brass-bertha-bare.glb). */
export const generatedBarePath = (key) => generatedMonsterPath(`${key.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase()}-bare`);

/** The bones every generated character has (the harness guide, section 4.4). */
export const GENERATED_BONES = [
    'Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head',
    'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand',
    'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand',
    'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase',
    'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase',
];
/** The bones of the harness's six-legged insect template (guide 4.4): no spine, arms or neck. */
export const INSECT_BONES = [
    'Hips', 'Head', 'Abdomen', 'Abdomen1', 'LeftJaw', 'RightJaw',
    ...['Left', 'Right'].flatMap((side) => [1, 2, 3].flatMap((n) => ['Upper', 'Lower', 'Foot'].map((part) => `${side}Leg${n}${part}`))),
];
const legs = (count) => ['Left', 'Right'].flatMap((side) => Array.from({ length: count }, (_, k) => k + 1).flatMap((n) => ['Upper', 'Lower', 'Foot'].map((part) => `${side}Leg${n}${part}`)));
/** A spider (guide 4.4): the insect's body with eight legs, palps and no antennae. */
export const SPIDER_BONES = ['Hips', 'Head', 'Abdomen', 'Abdomen1', 'LeftJaw', 'RightJaw', ...legs(4)];
/** A scorpion (guide 4.4): eight legs, two claws of four bones and a five-bone tail with the sting. */
export const SCORPION_BONES = [
    'Hips', 'Head', 'Abdomen', 'Abdomen1', 'Tail', 'Tail1', 'Tail2', 'Tail3', 'Tail4',
    ...['Left', 'Right'].flatMap((side) => ['', '1', '2', 'Finger'].map((part) => `${side}Claw${part}`)),
    ...legs(4),
];
/** A crab: the scorpion's eight legs and two claws, with no tail. */
export const CRAB_BONES = SCORPION_BONES.filter((name) => !name.startsWith('Tail'));
/** A winged insect (guide 4.4): the insect with two three-bone wings. */
export const WINGED_INSECT_BONES = [...INSECT_BONES, ...['Left', 'Right'].flatMap((side) => ['', '1', '2'].map((n) => `${side}Wing${n}`))];
/** A mimic (guide 4.4): the bottom's corners, belly and body, a two-piece lid and a six-bone tongue. */
export const MIMIC_BONES = [
    'Hips', 'Body', 'Belly', 'Lid', 'Lid1', 'Tongue', 'Tongue1', 'Tongue2', 'Tongue3', 'Tongue4', 'Tongue5',
    'LeftFrontCorner', 'RightFrontCorner', 'LeftBackCorner', 'RightBackCorner',
];
/** A worm's bones (guide 4.4): one chain along the middle, from the tail's tip to the head. */
export const WORM_BONES = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Head', 'Tail', 'Tail1', 'Tail2', 'Tail3'];
/** A floating body with tentacles (guide 4.4): body, head and eight tentacles of four bones. */
export const TENTACLED_BONES = ['Hips', 'Head', ...[1, 2, 3, 4, 5, 6, 7, 8].flatMap((t) => [1, 2, 3, 4].map((b) => `Tentacle${t}_${b}`))];
/** A body without limbs (guide 4.4): a root and six lobes. Floaters use the same bones. */
export const BLOB_BONES = ['Hips', 'Top', 'Bottom', 'LeftSide', 'RightSide', 'FrontSide', 'BackSide'];
/** Which body plan a skeleton's bone names belong to, and the bones that plan must have. */
export function bodyPlan(has) {
    if (has('LeftClaw')) return has('Tail') ? { plan: 'scorpion', bones: SCORPION_BONES } : { plan: 'crab', bones: CRAB_BONES };
    if (has('LeftLeg4Upper')) return { plan: 'spider', bones: SPIDER_BONES };
    if (has('LeftLeg1Upper') && has('LeftWing')) return { plan: 'wingedInsect', bones: WINGED_INSECT_BONES };
    if (has('LeftLeg1Upper')) return { plan: 'insect', bones: INSECT_BONES };
    if (has('Lid') && has('Tongue')) return { plan: 'mimic', bones: MIMIC_BONES };
    if (has('Tentacle1_1')) return { plan: 'tentacled', bones: TENTACLED_BONES };
    if (has('FrontSide')) return { plan: 'blob', bones: BLOB_BONES };
    if (has('Tail3') && !has('LeftArm')) return { plan: 'worm', bones: WORM_BONES };
    // A body on its one Hips bone and nothing else (the harness's hanging eye, which sways on its chains).
    if (!has('Spine') && !has('LeftUpLeg')) return { plan: 'hanging', bones: ['Hips'] };
    return { plan: 'skeleton', bones: GENERATED_BONES };
}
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
    const missing = bodyPlan((name) => names.has(name)).bones.filter((b) => !names.has(b));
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
 * mixer has posed the frame; the rig's next pose() puts the bone back.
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
/** The hand's vertices (character space) within `radius` metres of `fist` (for a character 1.8 m tall). */
function handVertices(rig, side, fist, radius) {
    const { character } = rig;
    const scale = rig.height / 1.8;
    const found = [];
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
            if (_vertex.distanceTo(fist) <= radius * scale) found.push(_vertex.clone());
        }
    });
    return found;
}

/**
 * The x (character space) of the palm side of a hand, at the height of `fist`: the hand's vertices
 * there that lie nearest the centreline. null if the mesh has no vertices skinned to that hand.
 */
function palmSurface(rig, side, fist) {
    const inward = side === 'Right' ? 1 : -1;
    const band = handVertices(rig, side, fist, 0.09).filter((v) => Math.abs(v.y - fist.y) <= 0.02 * (rig.height / 1.8));
    return band.length ? Math.max(...band.map((v) => v.x * inward)) * inward : null;
}

/**
 * Where a weapon's crossguard starts, in the weapon's own units up its +y from the grip (its
 * origin): the first slice above the grip at least 2.5 times as wide as the grip. null if it has
 * none within 30 cm (a club, a hammer, a staff). Also returns the bottom of the weapon (the pommel).
 */
export function findGuard(weapon) {
    weapon.updateMatrixWorld(true);
    const toWeapon = weapon.matrixWorld.clone().invert();
    const slices = new Map(); // 1 cm slices of y: [min x, max x]
    let bottom = 0;
    const v = new THREE.Vector3();
    weapon.traverse((mesh) => {
        if (!mesh.isMesh) return;
        const toLocal = toWeapon.clone().multiply(mesh.matrixWorld);
        const position = mesh.geometry.attributes.position;
        for (let i = 0; i < position.count; i++) {
            v.fromBufferAttribute(position, i).applyMatrix4(toLocal);
            const key = Math.round(v.y * 100);
            const slice = slices.get(key) ?? [Infinity, -Infinity];
            slices.set(key, [Math.min(slice[0], v.x), Math.max(slice[1], v.x)]);
            bottom = Math.min(bottom, v.y);
        }
    });
    const width = (key) => (slices.has(key) ? slices.get(key)[1] - slices.get(key)[0] : 0);
    // The grip's width: the median of the slices around the origin (a low-poly grip leaves gaps).
    const around = [];
    for (let key = -10; key <= 2; key++) if (width(key) > 0) around.push(width(key));
    if (!around.length) return null;
    const grip = around.sort((a, b) => a - b)[Math.floor(around.length / 2)];
    for (let key = 1; key <= 30; key++) if (width(key) > 2.5 * grip) return { guard: (key - 0.5) / 100, bottom };
    return null;
}

/**
 * Slides a held weapon (already attached at `fist`, pointing along `rotation`'s +y) up through
 * the hand until its crossguard clears the top of the fist, so the fingers and thumb close round
 * the grip below the guard. Does nothing for a weapon without a guard, or a hand that can't be
 * measured. Never slides it past the middle of the grip.
 */
export function seatBelowGuard(rig, side, weapon, fist, rotation) {
    const found = findGuard(weapon);
    if (!found) return;
    const hand = handVertices(rig, side, fist, Infinity); // the whole hand
    if (!hand.length) return;
    const along = new THREE.Vector3(0, 1, 0).applyEuler(rotation);
    const reach = Math.max(...hand.map((v) => v.clone().sub(fist).dot(along))); // how far the fist reaches up the blade
    const unit = weapon.getWorldScale(new THREE.Vector3()).y / rig.character.getWorldScale(new THREE.Vector3()).y; // metres per weapon unit
    const wanted = (reach + GUARD_GAP * (rig.height / 1.8)) / unit - found.guard;
    const shift = Math.min(Math.max(0, wanted), (found.guard - found.bottom) / 2);
    for (const piece of weapon.children) piece.position.y += shift; // the hand moves down the grip, toward the pommel
}
const GUARD_GAP = 0.005; // between the top of the fist and the guard (1.8 m tall)

const FINGER_TRACK = /Hand(Thumb|Index|Middle|Ring)\d*\./; // the thumb and finger joints' tracks (guide 5.4: three joints each)
/** A copy of `clip` with only its thumb and finger tracks (`keep` true) or only the rest. */
export function fingersOnly(clip, keep) {
    const copy = clip.clone();
    copy.tracks = copy.tracks.filter((track) => FINGER_TRACK.test(track.name) === keep);
    return copy;
}

/**
 * Puts `object` in a hand. A model with grip points (since M7: `RightHandGrip`, `LeftHandGrip`,
 * guide 5.4) holds it there, in the middle of the closed fist, its +y along the handle out of the
 * thumb side: no offset to tune. An older model holds it at fistPosition, turned to `rotation`
 * (character space, in the idle pose). With `clearGuard`, a sword is slid up until its guard
 * clears the fist (seatBelowGuard).
 */
export function holdInHand(rig, side, object, rotation = new THREE.Euler(), { clearGuard = false } = {}) {
    const grip = rig.character.getObjectByName(`${side}HandGrip`);
    if (grip) {
        const scale = object.scale.clone();
        grip.add(object);
        object.position.set(0, 0, 0);
        object.quaternion.identity();
        object.scale.copy(scale);
        if (clearGuard) {
            const turn = rig.character.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(grip.getWorldQuaternion(new THREE.Quaternion()));
            seatBelowGuard(rig, side, object, restPosition(rig.character, grip.name), new THREE.Euler().setFromQuaternion(turn));
        }
        return object;
    }
    const fist = fistPosition(rig, side);
    attachAtRest(rig.character, `${side}Hand`, object, fist, rotation);
    if (clearGuard) seatBelowGuard(rig, side, object, fist, rotation);
    return object;
}

const TAIL_BONES = ['Tail', 'Tail1', 'Tail2'];
const NECK_BONES = ['Neck', 'Head'];
/**
 * Whether a four-legged model stands back to front on its skeleton: some come out of the harness
 * with the mesh facing -z, so its real head hangs on the tail bones. A head and neck always have more
 * vertices than a tail, so the end with more of them is the front.
 */
export function isBackwards(character) {
    let head = 0;
    let tail = 0;
    character.traverse((mesh) => {
        if (!mesh.isSkinnedMesh) return;
        const names = mesh.skeleton.bones.map((bone) => bone.name);
        const { skinIndex, skinWeight } = mesh.geometry.attributes;
        for (let i = 0; i < skinIndex.count; i++) {
            let strongest = 0;
            for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, strongest)) strongest = k;
            const name = names[skinIndex.getComponent(i, strongest)];
            if (NECK_BONES.includes(name)) head++;
            else if (TAIL_BONES.includes(name)) tail++;
        }
    });
    return tail > head;
}
const backwards = new Map(); // path -> isBackwards, worked out once for each file

/**
 * Sets up a copy of a generated model: { character, mixer, idle, walk, run, bones, height, hipHeight,
 * creature, winged, backwards, insect, worm, tentacled, walkSpeed?, runSpeed?, pose(dt) }. walk and run are the same action when the file has no Run clip. The loops all play;
 * the caller sets their weights. pose(dt) undoes the game's own bone turns and advances the clips;
 * call it once a frame instead of mixer.update.
 */
export function createGeneratedRig(path) {
    const character = getModel(path);
    const animations = getAnimations(path);
    const clip = (name) => THREE.AnimationClip.findByName(animations, name);
    // An insect bites with its jaws; a worm rears and strikes; a tentacled body floats and lashes.
    const { plan, bones: boneNames } = bodyPlan((name) => !!character.getObjectByName(name));
    // Spiders, scorpions and winged insects bite (or sting) and fall over as insects do.
    const insect = ['insect', 'spider', 'scorpion', 'crab', 'wingedInsect'].includes(plan);
    const scorpion = plan === 'scorpion' || plan === 'crab'; // a crab's claws snap the same way; it has no tail to sting with
    const crab = plan === 'crab';
    const mimic = plan === 'mimic';
    const worm = plan === 'worm';
    const tentacled = plan === 'tentacled';
    const blob = plan === 'blob' || plan === 'hanging'; // a hanging body has no limbs either: it slumps when it dies
    const bones = Object.fromEntries(boneNames.map((name) => [name, character.getObjectByName(name)]));
    const turnable = boneNames.map((name) => bones[name]); // the bones the game may turn on top of the clips
    // A humanoid has grip points, even with a tail or wings of its own (guide 2.8 extras).
    const humanoid = plan === 'skeleton' && !!character.getObjectByName('LeftHandGrip');
    // A four-legged creature (the harness guide's M7 rig) has a tail; its front legs are the arm bones.
    const creature = !humanoid && plan === 'skeleton' && !!character.getObjectByName('Tail');
    // A winged creature (the guide's winged template) has a Fly clip: in the game it always flies,
    // flapping in place (Idle) when still and flying (Fly) when it moves. Its clips keep the feet
    // on the floor, so the caller lifts it into the air.
    const winged = !humanoid && (plan === 'skeleton' || plan === 'wingedInsect') && !!clip('Fly');
    // One that is back to front on its skeleton is turned round, its clips' steps run in reverse
    // (monsters.js) and it bites and flinches with the tail bones, where its head and neck are.
    const isQuadruped = creature && !winged;
    if (isQuadruped && !backwards.has(path)) backwards.set(path, isBackwards(character));
    const turned = isQuadruped && backwards.get(path);
    if (turned) {
        const [neck, head] = TAIL_BONES.map((name) => character.getObjectByName(name));
        for (const bone of [neck, head]) if (bone) turnable.push(bone);
        Object.assign(bones, { Neck: neck, Head: head, Spine: undefined, Spine1: undefined, Spine2: undefined }); // the spine leads to its hind legs
        character.rotation.y = Math.PI;
    }
    // Insects carry their clips' exact ground speeds (m/s at timeScale 1, guide 5.2).
    const { walkSpeed, runSpeed } = character.getObjectByName('rig')?.userData ?? {};

    character.updateMatrixWorld(true);
    const height = new THREE.Box3().setFromObject(character).max.y;
    const hipHeight = restPosition(character, 'Hips').y;

    // Since M7 a humanoid's hands close: a Grip pose keys the thumb and finger bones (guide 5.4). It
    // plays on top of the loops, which then leave those bones alone, so the fists stay closed.
    const gripClip = clip('Grip') && fingersOnly(clip('Grip'), true);
    const loopClip = (name) => (gripClip ? fingersOnly(clip(name), false) : clip(name));

    const mixer = new THREE.AnimationMixer(character);
    const idle = mixer.clipAction(loopClip('Idle'));
    const walk = mixer.clipAction(loopClip(winged ? 'Fly' : 'Walk'));
    const run = !winged && clip('Run') ? mixer.clipAction(loopClip('Run')) : walk;
    idle.time = Math.random() * idle.getClip().duration;
    for (const loop of new Set([idle, walk, run])) {
        loop.play();
        if (loop !== idle) loop.setEffectiveWeight(0);
    }
    if (gripClip) {
        const fists = mixer.clipAction(gripClip);
        fists.setLoop(THREE.LoopOnce);
        fists.clampWhenFinished = true;
        fists.play();
    }
    // Stand in the idle pose from the start, so gear placed now (attachAtRest, fistPosition) sits
    // where it should for the pose seen most: Idle lowers the arms from the rest A-pose, which would
    // otherwise tilt a held staff outwards.
    mixer.update(0);
    const posed = turnable.map((bone) => [bone, bone.quaternion.clone()]); // what the clips last set
    function once(oneClip) {
        return oneClip ? Object.assign(mixer.clipAction(oneClip), { loop: THREE.LoopOnce, clampWhenFinished: false }) : null;
    }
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
        winged,
        backwards: turned,
        insect,
        worm,
        tentacled,
        blob,
        scorpion,
        crab,
        mimic,
        // A blob's own Attack clip (it rears up and falls forward), or a mimic's Bite, played once per attack.
        attackAction: once((blob && clip('Attack')) || (mimic && clip('Bite'))),
        // A mimic sits closed (Idle) until it is found out: then it opens once and waits open (Gape).
        openAction: once(mimic && clip('Open')),
        gape: mimic && clip('Gape') ? mixer.clipAction(clip('Gape')) : null,
        walkSpeed: walkSpeed > 0 ? walkSpeed : undefined,
        runSpeed: runSpeed > 0 ? runSpeed : undefined,
        // Poses the next frame. The bones go back to what the clips last set (undoing the game's own
        // turns) before the mixer runs: three.js writes a bone only when its mixed value changes, so
        // putting it back to rest instead would leave it there for every frame the clip holds it still.
        pose: (dt) => {
            for (const [bone, q] of posed) bone.quaternion.copy(q);
            mixer.update(dt);
            for (const [bone, q] of posed) q.copy(bone.quaternion);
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

/**
 * A bite, for an insect: the head rears and the jaws open wide, then the head snaps down with the
 * jaws shut while the body lunges. `p` runs as in swingPose; returns { turns, lunge } as bitePose.
 */
export function insectBitePose(p) {
    if (p <= 0 || p >= 2) return { turns: [], lunge: 0 };
    let head;
    let jaws;
    let lunge;
    if (p < 1) {
        const e = Math.sin((p * Math.PI) / 2);
        head = -e;
        jaws = e;
        lunge = -0.1 * e;
    } else {
        const q = p - 1;
        const strike = Math.min(q / 0.35, 1);
        const back = Math.max(0, (q - 0.35) / 0.65);
        head = THREE.MathUtils.lerp(-1, 0.6, strike) * (1 - back);
        jaws = (1 - strike) * (1 - back);
        lunge = THREE.MathUtils.lerp(-0.1, 0.5, strike) * (1 - back);
    }
    return {
        turns: [
            ['Head', AXIS_X, 0.4 * head],
            ['Abdomen', AXIS_X, -0.15 * head],
            ['LeftJaw', AXIS_Y, 0.6 * jaws], // +x is the insect's left: the left jaw swings out that way
            ['RightJaw', AXIS_Y, -0.6 * jaws],
        ],
        lunge,
    };
}

/**
 * A sting, for a scorpion: the tail curls further over the back and the claws open, then the tail
 * stabs forward over the head and the claws snap shut as the body lunges. `p` runs as in
 * swingPose; returns { turns, lunge } as bitePose.
 */
export function scorpionStingPose(p) {
    if (p <= 0 || p >= 2) return { turns: [], lunge: 0 };
    let sting;
    let claws;
    let lunge;
    if (p < 1) {
        const e = Math.sin((p * Math.PI) / 2);
        sting = -e;
        claws = e;
        lunge = -0.08 * e;
    } else {
        const q = p - 1;
        const strike = Math.min(q / 0.35, 1);
        const back = Math.max(0, (q - 0.35) / 0.65);
        sting = THREE.MathUtils.lerp(-1, 1, strike) * (1 - back);
        claws = (1 - strike) * (1 - back);
        lunge = THREE.MathUtils.lerp(-0.08, 0.3, strike) * (1 - back);
    }
    return {
        turns: [
            ...['Tail1', 'Tail2', 'Tail3'].map((bone) => [bone, AXIS_X, 0.35 * sting]), // + tips the curled tail forward over the head
            ['LeftClaw', AXIS_Y, 0.4 * claws],
            ['RightClaw', AXIS_Y, -0.4 * claws],
            ['LeftClawFinger', AXIS_Y, 0.5 * claws],
            ['RightClawFinger', AXIS_Y, -0.5 * claws],
        ],
        lunge,
    };
}

/**
 * A strike, for a worm: the front rears up and back, then lashes down and forward. `p` runs as in
 * swingPose; returns { turns, lunge } as bitePose.
 */
export function wormStrikePose(p) {
    if (p <= 0 || p >= 2) return { turns: [], lunge: 0 };
    let rear;
    let lunge;
    if (p < 1) {
        rear = Math.sin((p * Math.PI) / 2);
        lunge = -0.05 * rear;
    } else {
        const q = p - 1;
        const strike = Math.min(q / 0.35, 1);
        const back = Math.max(0, (q - 0.35) / 0.65);
        rear = THREE.MathUtils.lerp(1, -0.3, strike) * (1 - back);
        lunge = THREE.MathUtils.lerp(-0.05, 0.35, strike) * (1 - back);
    }
    return {
        turns: [
            ['Spine1', AXIS_X, -0.5 * rear], // - pitches up
            ['Spine2', AXIS_X, -0.5 * rear],
            ['Head', AXIS_X, 0.3 * rear], // the head stays facing the foe
        ],
        lunge,
    };
}

/**
 * A lash, for a floating body with tentacles: the tentacles draw back, then whip forward while the
 * body leans in. `p` runs as in swingPose; returns { turns, lunge } as bitePose.
 */
export function tentacleLashPose(p) {
    if (p <= 0 || p >= 2) return { turns: [], lunge: 0 };
    let lash;
    let lunge;
    if (p < 1) {
        lash = -Math.sin((p * Math.PI) / 2);
        lunge = -0.05 * -lash;
    } else {
        const q = p - 1;
        const strike = Math.min(q / 0.35, 1);
        const back = Math.max(0, (q - 0.35) / 0.65);
        lash = THREE.MathUtils.lerp(-1, 1, strike) * (1 - back);
        lunge = THREE.MathUtils.lerp(-0.05, 0.3, strike) * (1 - back);
    }
    const turns = [['Head', AXIS_X, 0.2 * lash]];
    for (let t = 1; t <= 8; t++) {
        turns.push([`Tentacle${t}_1`, AXIS_X, -0.5 * lash], [`Tentacle${t}_2`, AXIS_X, -0.3 * lash]); // - swings forward and up
    }
    return { turns, lunge };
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
    for (const [name, axis, angle] of turns) turnBone(rig.character, rig.bones[name], axis, angle * weight * (rig.backwards ? -1 : 1)); // a turned character's own x axis points the other way
}
