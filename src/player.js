// The player character: a human warrior with a sword, a shield on the back and an animated torch.
// It is a Quaternius base character (1.82 m, its own size) in the Ranger outfit, animated with the
// Universal Animation Library; if those files didn't load, a warrior built from primitives stands
// in. A class's model made by blender-harness (generated/heroes/<class>.glb, see
// generated-characters.js) replaces the kit look when its file is there. Units are metres; the model
// stands on y = 0 and faces +z.
import * as THREE from 'three';
import { aglow, phong, lambert as matte, softDot } from './render/surfaces.js';
import { fleshy, rimmed } from './render/living.js';
import { getModel, isLoaded, attachSkinned, attachAtRest, trimToBones, characterClips, ANIMATION_LIBRARY } from './models.js';
import {
    generatedHeroPaths, hasGeneratedModel, createGeneratedRig, restPosition, holdInHand, swingPose, staffPose, flinchPose, applyTurns, FALLEN_TURNS, AXIS_X, AXIS_Z,
    RUN_SPEED_PER_LEG,
} from './generated-characters.js';
import { defaultBody } from './character.js';
import { hasTintMask, tintCharacter, setTint, tintRegions } from './tint.js';

const MALE = 'base-characters/Superhero_Male_FullBody.gltf';
const FEMALE = 'base-characters/Superhero_Female_FullBody.gltf';
const SHIELD = 'fantasy-props/Shield_Wooden.gltf'; // 0.62 m across

// What each class looks like, in a male and a female body (character.js HERO_BODIES). Every body
// keeps only its own head (the outfit supplies the rest).
const HAIR = 'base-characters/hair/';
const OUTFIT = 'character-outfits/outfits/';
const MALE_KIT = { body: MALE, head: 'SuperHero_Male' };
const FEMALE_KIT = { body: FEMALE, head: 'Superhero_Female' };
const LOOKS = {
    warrior: {
        male: { ...MALE_KIT, clothes: [`${OUTFIT}Male_Ranger.gltf`, `${HAIR}Hair_SimpleParted.gltf`, `${HAIR}Hair_Beard.gltf`], hide: ['Male_Ranger_Head_Hood'] }, // bare-headed
        female: { ...FEMALE_KIT, clothes: [`${OUTFIT}Female_Ranger.gltf`, `${HAIR}Hair_Buns.gltf`], hide: ['Female_Ranger_Head_Hood'] },
        weapon: 'longSword',
        shield: true,
    },
    mage: {
        male: { ...MALE_KIT, clothes: [`${OUTFIT}Male_Ranger.gltf`], hide: ['Male_Ranger_Acc_Pauldron'] }, // hooded
        female: { ...FEMALE_KIT, clothes: [`${OUTFIT}Female_Ranger.gltf`], hide: ['Female_Ranger_Acc_Pauldrons'] },
        weapon: 'staff',
        shield: false,
    },
    cleric: {
        male: { ...MALE_KIT, clothes: [`${OUTFIT}Male_Peasant.gltf`, `${HAIR}Hair_Buzzed.gltf`, `${HAIR}Hair_Beard.gltf`], hide: [] },
        female: { ...FEMALE_KIT, clothes: [`${OUTFIT}Female_Peasant.gltf`, `${HAIR}Hair_Long.gltf`], hide: [] },
        weapon: 'warHammer',
        shield: true,
    },
    rogue: {
        male: { ...MALE_KIT, clothes: [`${OUTFIT}Male_Peasant.gltf`, `${HAIR}Hair_SimpleParted.gltf`], hide: [] },
        female: { ...FEMALE_KIT, clothes: [`${OUTFIT}Female_Peasant.gltf`, `${HAIR}Hair_BuzzedFemale.gltf`], hide: [] },
        weapon: 'shortSword',
        shield: false,
    },
};
/** A class's look in a body: { body, head, clothes, hide, weapon, shield }. */
function lookFor(calling, body) {
    const looks = LOOKS[calling] ?? LOOKS.warrior;
    const { weapon, shield } = looks;
    return { ...(looks[body] ?? looks[defaultBody(calling)] ?? looks.male), weapon, shield };
}
const SWORD = 'fantasy-props/Sword_Bronze.gltf'; // 1.13 m
// The RPG Items pack isn't to scale (its double hammer is 2.53 m long), so this one is scaled
// down to the book's war hammer, "about two and a half feet long" (0.76 m): see createWarHammer.
const WAR_HAMMER = 'rpg-items/Hammer_Double.obj';
const WAR_HAMMER_LENGTH = 0.76;
const WAR_HAMMER_MODEL = { length: 2.527, bottom: -0.826 }; // its shaft, pommel to top, in its own units

/** The files the hero needs (every class's look), for preloading. */
export const HERO_MODEL_PATHS = [
    ...new Set([ANIMATION_LIBRARY, SWORD, SHIELD, WAR_HAMMER, ...Object.values(LOOKS).flatMap((looks) => [looks.male, looks.female]).flatMap((look) => [look.body, ...look.clothes])]),
];

// The kits have no staff, so it is built to the book's 72" (1.83 m). The war hammer is the RPG
// Items double hammer, scaled to the book's "about two and a half feet long".
// Both are made with the grip at the origin and the business end along +y, like the sword.
export function createStaff() {
    const group = new THREE.Group();
    const wood = matte({ color: 0x6b4a2a });
    const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.022, 1.83, 8), wood);
    staff.position.y = 0.45; // held a little below the middle
    group.add(staff);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), matte({ color: 0x8aa0c8, emissive: 0x1a2a50 }));
    cap.position.y = 1.36;
    group.add(cap);
    return group;
}
// The kits have no short sword: the bronze sword scaled to 0.73 m, gripped at the origin like it.
const SHORT_SWORD_SCALE = 0.65;
function createShortSword() {
    const group = new THREE.Group(); // holds the scale (attaching sets the group's own)
    const sword = getModel(SWORD);
    sword.scale.setScalar(SHORT_SWORD_SCALE);
    group.add(sword);
    return group;
}
// How each weapon (character.js WEAPONS key) is swung, and what is drawn in the hand.
const WEAPON_KIND = { longSword: 'sword', shortSword: 'sword', staff: 'staff', warHammer: 'warHammer' };
const MAKE_WEAPON = { longSword: () => getModel(SWORD), shortSword: createShortSword, staff: () => createStaff(), warHammer: () => createWarHammer() };

function createWarHammer() {
    if (isLoaded(WAR_HAMMER)) {
        // The pack's double hammer, scaled to 0.76 m and gripped 15% of the way up the shaft.
        const scale = WAR_HAMMER_LENGTH / WAR_HAMMER_MODEL.length;
        const model = getModel(WAR_HAMMER);
        model.scale.setScalar(scale);
        model.rotation.y = Math.PI / 2; // its heads point along the knuckles, not the fingers
        model.position.y = -(WAR_HAMMER_MODEL.bottom + 0.15 * WAR_HAMMER_MODEL.length) * scale;
        const group = new THREE.Group();
        group.add(model);
        return group;
    }
    // A stand-in built to the same measurements, if the model didn't load.
    const group = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.76, 8), matte({ color: 0x5a3a1e }));
    shaft.position.y = 0.28;
    const iron = phong({ metalness: 0.85, color: 0x7a7f88, shininess: 40, specular: 0x333333 });
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.26), iron); // double-headed
    head.position.y = 0.6;
    group.add(shaft, head);
    return group;
}

const lambert = (color) => matte({ color });
const SKIN_GLOW = 0xff9878; // blood under the skin
const MATERIALS = {
    skin: fleshy(lambert(0xd9a07a), SKIN_GLOW, 0.05),
    tunic: lambert(0x7a2222),
    leather: lambert(0x5a3a1e),
    darkLeather: lambert(0x3a2512),
    wood: lambert(0x6b4423),
    beard: lambert(0x5b3a1a),
    eye: lambert(0x1a1a1a),
    gold: phong({ metalness: 0.85, color: 0xc9a227, shininess: 60, specular: 0x886622 }),
    steel: phong({ metalness: 0.85, color: 0xa0a8b0, shininess: 90, specular: 0x777777 }),
};

// Shown only where something (a wall) is in front of the player, so they never get lost behind it.
// It is drawn in the opaque pass after the map but before the warrior's own meshes (renderOrder),
// so the warrior's armour hiding their own head or body never triggers it. Additive blending
// works without `transparent`, which would move it into the later transparent pass.
const SILHOUETTE = new THREE.MeshBasicMaterial({
    color: 0xffc040,
    opacity: 0.3,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthFunc: THREE.GreaterDepth,
});
const SILHOUETTE_ORDER = 1;
const WARRIOR_ORDER = 2;

function part(parent, geometry, material, x = 0, y = 0, z = 0) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
}

// A group positioned at a joint, so limbs rotate around the shoulder/hip rather than their middle.
function joint(parent, x, y, z) {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    parent.add(pivot);
    return pivot;
}

/**
 * Torch with a flickering flame, rising embers and a shadow-casting point light.
 * `radius` is how far (in metres) the light reaches before fading to nothing.
 */
const TORCH_HANDLE_MIDDLE = 0.12; // the torch's handle runs from 0.105 m below its origin to 0.345 m above

export function createTorch({ radius }) {
    const group = new THREE.Group();
    part(group, new THREE.CylinderGeometry(0.025, 0.03, 0.45, 8), MATERIALS.wood, 0, 0.12, 0);
    part(group, new THREE.CylinderGeometry(0.045, 0.035, 0.1, 8), MATERIALS.darkLeather, 0, 0.38, 0);

    const flame = joint(group, 0, 0.43, 0);
    const flameMaterial = (color, opacity) =>
        aglow(new THREE.MeshBasicMaterial({
            color,
            transparent: true,
            opacity,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
        }));
    const outer = part(flame, new THREE.ConeGeometry(0.07, 0.24, 10).translate(0, 0.12, 0), flameMaterial(0xff5a10, 0.8));
    const inner = part(flame, new THREE.ConeGeometry(0.04, 0.15, 10).translate(0, 0.075, 0), flameMaterial(0xffd040, 0.9));
    part(flame, new THREE.SphereGeometry(0.05, 10, 8), flameMaterial(0xffa020, 0.7), 0, 0.02, 0);

    // Embers: small additive points that drift upwards from the flame and respawn at its base.
    const EMBERS = 14;
    const emberPositions = new Float32Array(EMBERS * 3);
    const emberState = Array.from({ length: EMBERS }, () => ({ age: Math.random(), drift: new THREE.Vector2() }));
    const emberGeometry = new THREE.BufferGeometry();
    emberGeometry.setAttribute('position', new THREE.BufferAttribute(emberPositions, 3));
    const embers = new THREE.Points(
        emberGeometry,
        aglow(new THREE.PointsMaterial({
            color: 0xffaa33,
            map: softDot(),
            size: 0.05,
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
        }))
    );
    flame.add(embers);

    // decay 0: no inverse-square falloff (which would blow out the warrior holding the torch);
    // three.js still fades the light smoothly to nothing at `radius`.
    // Bright enough for the Modular Dungeon kit's dark stone colours.
    const light = new THREE.PointLight(0xff9a40, 4, radius, 0);
    light.position.y = 0.15;
    light.castShadow = true;
    light.shadow.mapSize.set(512, 512);
    light.shadow.camera.near = 0.1;
    light.shadow.camera.far = radius;
    light.shadow.bias = -0.002;
    light.shadow.normalBias = 0.02;
    flame.add(light);

    const baseIntensity = light.intensity;
    let time = Math.random() * 100;

    function update(dt) {
        time += dt;
        // Layered sines give an irregular flicker; a little randomness stops it looking periodic.
        const flicker =
            (Math.sin(time * 13) + Math.sin(time * 7.3 + 1.7) + Math.sin(time * 23.1 + 4.2)) / 3;
        light.intensity = baseIntensity * (0.85 + 0.12 * flicker + 0.05 * Math.random());

        outer.scale.set(1 + 0.12 * Math.sin(time * 17), 1 + 0.25 * flicker, 1 + 0.12 * Math.cos(time * 15));
        inner.scale.set(1, 1 + 0.2 * Math.sin(time * 21 + 1), 1);
        flame.rotation.set(0.12 * Math.sin(time * 5.1), time * 2, 0.12 * Math.sin(time * 4.3 + 2));

        emberState.forEach((ember, k) => {
            ember.age += dt * 0.9;
            if (ember.age >= 1) {
                ember.age -= 1;
                ember.drift.set((Math.random() - 0.5) * 0.15, (Math.random() - 0.5) * 0.15);
            }
            emberPositions[k * 3] = ember.drift.x * ember.age + 0.01 * Math.sin(time * 9 + k);
            emberPositions[k * 3 + 1] = 0.05 + ember.age * 0.45;
            emberPositions[k * 3 + 2] = ember.drift.y * ember.age;
        });
        emberGeometry.attributes.position.needsUpdate = true;
    }

    // Brighter torches reach further: move the light's cut-off and its shadow range together.
    function setRadius(metres) {
        light.distance = metres;
        light.shadow.camera.far = metres;
        light.shadow.camera.updateProjectionMatrix();
    }

    return { group, update, setRadius };
}

/**
 * Creates the warrior, holding `weapon` (a WEAPONS key; the class's own if omitted). Returns { group, update(dt, moving), attack(), hurt(), die(), revive(),
 * setTorchRadius(metres), setColours(colours), colourRegions }. `body` is 'male' or 'female' (the class's
 * usual one if omitted); `colours` recolours a generated hero's skin, hair and clothes ({ skin, hair,
 * cloth, cloth2 } as '#rrggbb', tint.js), and colourRegions holds the ones it has, with their own colours.
 */
export function createWarrior({ torchRadius, calling = 'warrior', weapon, body = defaultBody(calling), colours }) {
    const generated = generatedHeroPaths(calling, body, defaultBody(calling)).find(hasGeneratedModel);
    const hero = generated && [SWORD, SHIELD].every(isLoaded)
        ? createGeneratedWarrior({ path: generated, torchRadius, calling, weapon, body })
        : HERO_MODEL_PATHS.every(isLoaded) ? createModelWarrior({ torchRadius, calling, weapon, body }) : createProceduralWarrior({ torchRadius });
    hero.setColours ??= () => {}; // only generated heroes with a tint mask can be recoloured
    hero.colourRegions ??= {};
    hero.setColours(colours);
    return hero;
}

// Gives every solid mesh a see-through-walls silhouette twin (see SILHOUETTE above).
function addSilhouettes(root) {
    const solid = [];
    root.traverse((object) => {
        if (object.isMesh && object.visible && object.material.blending !== THREE.AdditiveBlending) solid.push(object);
    });
    for (const mesh of solid) {
        mesh.renderOrder = WARRIOR_ORDER;
        let ghost;
        if (mesh.isSkinnedMesh) {
            ghost = new THREE.SkinnedMesh(mesh.geometry, SILHOUETTE);
            ghost.bind(mesh.skeleton, mesh.bindMatrix);
            ghost.frustumCulled = false;
            mesh.parent.add(ghost);
        } else {
            ghost = new THREE.Mesh(mesh.geometry, SILHOUETTE);
            mesh.add(ghost);
        }
        ghost.renderOrder = SILHOUETTE_ORDER;
    }
}

const STEP_SPEED = 12.5; // m/s: the game moves the hero one 2 m square in 0.16 s
const JOG_SPEED = 3.4; // m/s covered by Jog_Fwd_Loop
const SWORD_IMPACT = 0.45; // seconds into Sword_Attack when the blade comes down
// The war hammer's overhead smash, built from poses (the library has no hammer moves). Times are
// seconds at normal speed; directions are in the character's own space (+z forward, +y up, -x to
// its right). `lean` tilts the spine forward (degrees; negative leans back); `arm` and `forearm`
// are where the right upper arm and forearm point, and `shaft` where the hammer's handle points
// (from the grip to the head; the wrist turns to point it).
const HAMMER_SMASH = {
    duration: 1.1,
    impact: 0.5,
    keys: [
        { time: 0.32, lean: -12, arm: [-0.3, 0.9, -0.25], forearm: [-0.1, 0.55, -0.85], shaft: [0, 0.65, -0.75] }, // raised behind the head
        { time: 0.5, lean: 24, arm: [-0.15, 0.05, 1], forearm: [-0.05, -0.5, 1], shaft: [0, 0.15, 1] }, // brought down in front
        { time: 0.72, lean: 20, arm: [-0.15, -0.05, 1], forearm: [-0.05, -0.6, 1], shaft: [0, -0.6, 1] }, // follow-through
    ],
};
// The staff's thrust: drawn back at the hip, then driven straight out at the foe.
const STAFF_THRUST = {
    duration: 0.95,
    impact: 0.34,
    keys: [
        { time: 0.16, lean: -6, arm: [-0.35, -0.75, -0.45], forearm: [-0.15, -0.2, 1], shaft: [0.05, 0.12, 1] }, // drawn back
        { time: 0.34, lean: 16, arm: [-0.12, 0.08, 1], forearm: [-0.02, 0.06, 1], shaft: [0, 0.04, 1] }, // driven home
        { time: 0.55, lean: 12, arm: [-0.15, 0.0, 1], forearm: [-0.05, 0.0, 1], shaft: [0, 0, 1] }, // held
    ],
};
// Each weapon's swing, and the second into it when the blow lands (it is sped up so that lands
// when the game deals the damage). The library has only a sword swing, so the staff's thrust and
// the hammer's smash are built from poses (above).
const SWINGS = {
    sword: { clip: 'Sword_Attack', impact: SWORD_IMPACT },
    staff: { poses: STAFF_THRUST, impact: STAFF_THRUST.impact },
    warHammer: { poses: HAMMER_SMASH, impact: HAMMER_SMASH.impact },
};

/**
 * Builds an attack clip from poses: starts and ends in `idle`'s first frame, with the spine and
 * right arm moved to each key. `character` must be at rest (at the origin, unturned) while this runs.
 */
function poseClip(name, character, idle, { duration, keys }) {
    const first = (track) => Array.from(track.values.slice(0, track.getValueSize())); // plain arrays: .flat() skips typed ones
    const rest = new Map(idle.tracks.map((t) => [t.name, first(t)]));
    // Put the skeleton in the idle pose, to measure from.
    const bones = new Map();
    character.traverse((o) => o.isBone && bones.set(o.name, o));
    const applyIdle = () => {
        for (const [trackName, value] of rest) {
            const [bone, property] = trackName.split('.');
            if (property === 'quaternion' && bones.has(bone)) bones.get(bone).quaternion.fromArray(value);
        }
        character.updateMatrixWorld(true);
    };
    const parentWorld = (bone) => bone.parent.getWorldQuaternion(new THREE.Quaternion());
    // Turns `bone` by the world-space rotation `turn`, keeping its parent where it is.
    const turnBone = (bone, turn) => {
        const parent = parentWorld(bone);
        const local = parent.clone().invert().multiply(turn).multiply(parent).multiply(bone.quaternion);
        bone.quaternion.copy(local);
        character.updateMatrixWorld(true);
    };
    const aim = (bone, child, direction) => {
        const from = bones.get(child).getWorldPosition(new THREE.Vector3()).sub(bone.getWorldPosition(new THREE.Vector3())).normalize();
        turnBone(bone, new THREE.Quaternion().setFromUnitVectors(from, new THREE.Vector3(...direction).normalize()));
    };
    // Points a bone's own `axis` (in its space) along `direction` (in the character's).
    const aimAxis = (bone, axis, direction) => {
        const from = axis.clone().applyQuaternion(bone.getWorldQuaternion(new THREE.Quaternion())).normalize();
        turnBone(bone, new THREE.Quaternion().setFromUnitVectors(from, new THREE.Vector3(...direction).normalize()));
    };
    const MOVED = ['spine_02', 'spine_03', 'upperarm_r', 'lowerarm_r', 'hand_r'];
    const poses = keys.map((key) => {
        applyIdle();
        const lean = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(key.lean / 2));
        turnBone(bones.get('spine_02'), lean);
        turnBone(bones.get('spine_03'), lean);
        aim(bones.get('upperarm_r'), 'lowerarm_r', key.arm);
        aim(bones.get('lowerarm_r'), 'hand_r', key.forearm);
        if (key.shaft) aimAxis(bones.get('hand_r'), new THREE.Vector3(0, 0, 1), key.shaft); // weapons lie along the hand's +z
        return new Map(MOVED.map((b) => [b, bones.get(b).quaternion.toArray()]));
    });
    applyIdle();
    const times = [0, ...keys.map((k) => k.time), duration];
    const tracks = idle.tracks.map((track) => {
        const [bone] = track.name.split('.');
        const still = rest.get(track.name);
        const frames = times.map((_, k) => (k === 0 || k === times.length - 1 || !MOVED.includes(bone) || !track.name.endsWith('.quaternion') ? still : poses[k - 1].get(bone)));
        const Track = track.name.endsWith('.quaternion') ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack;
        return new Track(track.name, times, frames.flat());
    });
    return new THREE.AnimationClip(name, duration, tracks);
}
const HERO_IMPACT_SECONDS = 0.18; // the game lands the blow this long after the swing starts
const LEFT_ARM = /^(clavicle|upperarm|lowerarm|hand|index_\d+|middle_\d+|ring_\d+|pinky_\d+|thumb_\d+)(_leaf)?_l$/;

function createModelWarrior({ torchRadius, calling, weapon: carried, body }) {
    const look = lookFor(calling, body);
    const root = new THREE.Group(); // positioned and turned by the game
    const character = getModel(look.body);
    root.add(character);
    for (const path of look.clothes) attachSkinned(character, path);
    // The outfit supplies arms, hands, body, legs and feet; keep only the base body's head.
    trimToBones(character.getObjectByName(look.head), ['Head', 'neck_01']);
    for (const name of look.hide) character.getObjectByName(name).visible = false;

    // Own material copies, so the hurt flash only reddens the hero.
    const flashMaterials = [];
    character.traverse((o) => {
        if (!o.isMesh) return;
        o.frustumCulled = false; // skinned bounds don't follow the animation
        o.castShadow = false; // the torch is in his own hand
        o.material = o.material.clone();
        o.material.userData.shared = false;
        if (o.material.emissive) flashMaterials.push(o.material);
    });

    // Gear, placed in the rest pose (character space: +z forward).
    // The weapon in hand is the one the hero carries (character.js WEAPONS key), whatever the class.
    const weaponKey = MAKE_WEAPON[carried] ? carried : look.weapon;
    const held = WEAPON_KIND[weaponKey];
    const weapon = MAKE_WEAPON[weaponKey]();
    // The weapon's grip is at its origin with the business end along +y; the hand bone's +z points
    // out of the fist, so it lies along that with the grip in the palm (as for the orc warlord).
    character.getObjectByName('hand_r').add(weapon);
    weapon.rotation.set(Math.PI / 2, 0, 0);
    weapon.position.set(0, 0.08, 0.1);
    if (look.shield) {
        attachAtRest(character, 'spine_03', getModel(SHIELD), new THREE.Vector3(0, 1.3, -0.15), new THREE.Euler(0, Math.PI, 0));
    }
    const torch = createTorch({ radius: torchRadius });
    const torchHand = character.getObjectByName('hand_l');
    torchHand.add(torch.group);
    torch.group.position.set(0, 0.09, 0.03);

    addSilhouettes(root);

    // Animation: the left arm always holds the torch up (its part of Idle_Torch_Loop); the rest of
    // the body idles, runs, swings, flinches or falls.
    const clips = characterClips(look.body);
    const only = (clip, keep) =>
        new THREE.AnimationClip(clip.name + (keep ? '_leftArm' : '_body'), clip.duration, clip.tracks.filter((t) => LEFT_ARM.test(t.name.split('.')[0]) === keep));
    const mixer = new THREE.AnimationMixer(character);
    const torchArm = mixer.clipAction(only(clips.Idle_Torch_Loop, true));
    const idle = mixer.clipAction(only(clips.Sword_Idle, false));
    const run = mixer.clipAction(only(clips.Jog_Fwd_Loop, false));
    run.timeScale = Math.min(STEP_SPEED / JOG_SPEED, 2.2); // capped: past this the legs only blur
    for (const loop of [torchArm, idle, run]) loop.play();
    run.setEffectiveWeight(0);
    // A clip built from poses is checked before use: a malformed track (a wrong value count, or
    // values that aren't numbers) sends three.js's interpolation into an endless loop that freezes
    // the page, so a bad one falls back to the sword swing.
    let swingSpec = SWINGS[held];
    let built = swingSpec.poses && poseClip(`${held}_attack`, character, clips.Sword_Idle, swingSpec.poses);
    if (built && !built.validate()) {
        console.warn(`The ${held} attack animation is malformed; using the sword swing instead.`);
        swingSpec = SWINGS.sword;
        built = null;
    }
    const swing = only(built ?? clips[swingSpec.clip], false);
    const flinch = only(clips.Hit_Chest, false);
    const castSpell = only(clips.Spell_Simple_Shoot, false);

    let oneShot = null;
    let dying = false;
    function playOnce(clip, timeScale, clamp = false) {
        if (oneShot) oneShot.fadeOut(0.06);
        oneShot = mixer.clipAction(clip).reset();
        oneShot.setLoop(THREE.LoopOnce, 1);
        oneShot.clampWhenFinished = clamp;
        oneShot.timeScale = timeScale;
        oneShot.fadeIn(0.06).play();
    }
    mixer.addEventListener('finished', (e) => {
        if (e.action === oneShot && !dying) {
            oneShot.fadeOut(0.12);
            oneShot = null;
        }
    });

    let walking = 0;
    let hurtTime = -1;
    const HURT_SECONDS = 0.25;
    const upright = new THREE.Quaternion();

    function update(dt, moving) {
        walking += ((moving && !dying ? 1 : 0) - walking) * Math.min(1, dt * 12);
        mixer.update(dt);
        // The loops share whatever weight a swing, flinch or fall leaves (read after the mixer has
        // advanced the fades).
        const free = oneShot ? 1 - oneShot.getEffectiveWeight() : 1;
        idle.setEffectiveWeight(dying ? 0 : free * (1 - walking));
        run.setEffectiveWeight(dying ? 0 : free * walking);

        if (hurtTime >= 0) {
            hurtTime += dt;
            const strength = Math.max(0, 1 - hurtTime / HURT_SECONDS);
            for (const m of flashMaterials) m.emissive.setRGB(strength * 0.8, 0, 0);
            if (strength === 0) hurtTime = -1;
        }

        // Keep the torch upright whatever the hand does.
        root.updateMatrixWorld(true);
        torch.group.parent.getWorldQuaternion(upright).invert(); // the hand, or its grip point
        torch.group.quaternion.copy(upright).multiply(root.getWorldQuaternion(new THREE.Quaternion()));
        if (gripped) torch.group.position.set(0, -TORCH_HANDLE_MIDDLE, 0).applyQuaternion(torch.group.quaternion); // handle middle in the fist
        torch.update(dt);
    }

    return {
        group: root,
        update,
        attack: () => !dying && playOnce(swing, swingSpec.impact / HERO_IMPACT_SECONDS),
        cast: () => !dying && playOnce(castSpell, 1.6),
        hurt: () => {
            hurtTime = 0;
            if (!dying) playOnce(flinch, 1.6);
        },
        die: () => {
            dying = true;
            torchArm.fadeOut(0.3);
            playOnce(clips.Death01, 1.2, true);
        },
        // Stand back up (used when loading a game saved before the warrior fell).
        revive: () => {
            dying = false;
            if (oneShot) oneShot.stop();
            oneShot = null;
            torchArm.reset().setEffectiveWeight(1).play();
        },
        setTorchRadius: (metres) => torch.setRadius(metres),
    };
}

// ---- A hero made by blender-harness ----

const STAFF_GRIP_SHIFT = 0.45; // from createStaff's grip to the staff's middle (m)
// The torch arm: held forward and up, the forearm bent, in the character's own space.
const TORCH_ARM = [['LeftArm', AXIS_X, -1.05], ['LeftArm', AXIS_Z, -0.35], ['LeftForeArm', AXIS_X, -0.75]];
// Casting: the right arm thrusts forward, palm out.
const CAST_SECONDS = 0.55;
const castPose = (p) => (p <= 0 || p >= 1 ? [] : [['RightArm', AXIS_X, -1.45 * Math.sin(Math.PI * p)], ['Spine1', AXIS_X, 0.12 * Math.sin(Math.PI * p)]]);

/**
 * The hero from a blender-harness GLB: its own Idle and Run clips, with the torch arm, swings,
 * spells, flinches and the fall added by turning bones. Same interface as createModelWarrior.
 */
function createGeneratedWarrior({ path, torchRadius, calling, weapon: carried, body }) {
    const look = lookFor(calling, body);
    const root = new THREE.Group(); // positioned and turned by the game
    const fall = joint(root, 0, 0, 0); // tipped over when the hero falls
    const rig = createGeneratedRig(path);
    const { character, idle, run } = rig;
    fall.add(character);
    if (run !== rig.walk) rig.walk.setEffectiveWeight(0);

    const flashMaterials = [];
    character.traverse((o) => {
        if (!o.isMesh) return;
        o.frustumCulled = false; // skinned bounds don't follow the animation
        o.castShadow = false; // the torch is in the hero's own hand
        o.material = o.material.clone();
        o.material.userData.shared = false;
        if (o.material.emissive) flashMaterials.push(o.material);
    });
    rimmed(character);
    character.traverse((o) => o.isMesh && hasTintMask(o.material) && fleshy(o.material, SKIN_GLOW, 0.05));
    const tints = tintCharacter(character); // skin, hair and clothing colours (tint.js)

    // Gear, placed in the rest pose (the bones' own axes depend on which rigger made them).
    const weaponKey = MAKE_WEAPON[carried] ? carried : look.weapon;
    const held = WEAPON_KIND[weaponKey];
    const weapon = MAKE_WEAPON[weaponKey]();
    // A sword or hammer points forward and up out of the fist. The staff is gripped at its middle
    // (createStaff grips it lower down, for the kit hero's two-handed moves) and held near level,
    // pointing forward, jewel first.
    if (held === 'staff') for (const piece of weapon.children) piece.position.y -= STAFF_GRIP_SHIFT;
    const tilt = held === 'staff' ? Math.PI / 2 - 0.12 : Math.PI / 2 - 0.5;
    holdInHand(rig, 'Right', weapon, new THREE.Euler(tilt, 0, 0), { clearGuard: held !== 'staff' }); // a sword's guard clears the fist
    if (look.shield) {
        const back = restPosition(character, 'Spine2');
        attachAtRest(character, 'Spine2', getModel(SHIELD), new THREE.Vector3(0, back.y, back.z - 0.15), new THREE.Euler(0, Math.PI, 0));
    }
    const torch = createTorch({ radius: torchRadius });
    holdInHand(rig, 'Left', torch.group);
    // A grip point holds the middle of a handle (the harness guide): the torch's handle middle is 12 cm up from its origin.
    const gripped = torch.group.parent?.name === 'LeftHandGrip';

    addSilhouettes(root);

    run.timeScale = Math.min(STEP_SPEED / (RUN_SPEED_PER_LEG * rig.hipHeight), 2.2); // capped: past this the legs only blur

    let walking = 0;
    let swing = -1; // 0..1 wind-up, 1..2 blow
    let cast = -1;
    let flinch = -1;
    let hurtTime = -1;
    let torchArm = 1;
    let dying = false;
    let deadTime = 0;
    const HURT_SECONDS = 0.25;
    const WINDUP_SECONDS = 0.12; // the blow lands HERO_IMPACT_SECONDS after the swing starts
    const BLOW_SECONDS = 0.32;
    const FLINCH_SECONDS = 0.3;
    const FALL_SECONDS = 0.7;
    const upright = new THREE.Quaternion();

    function update(dt, moving) {
        walking += ((moving && !dying ? 1 : 0) - walking) * Math.min(1, dt * 12);
        rig.pose(dt);
        idle.setEffectiveWeight(1 - walking);
        run.setEffectiveWeight(walking);
        torchArm += ((dying ? 0 : 1) - torchArm) * Math.min(1, dt * 4);
        applyTurns(rig, TORCH_ARM, torchArm);
        applyTurns(rig, FALLEN_TURNS, 1 - torchArm);
        if (swing >= 0) {
            swing += swing < 1 ? dt / WINDUP_SECONDS : dt / BLOW_SECONDS;
            if (swing >= 2) swing = -1;
        }
        if (cast >= 0 && (cast += dt / CAST_SECONDS) >= 1) cast = -1;
        if (flinch >= 0 && (flinch += dt / FLINCH_SECONDS) >= 1) flinch = -1;
        applyTurns(rig, (held === 'staff' ? staffPose : swingPose)(swing));
        applyTurns(rig, castPose(cast));
        applyTurns(rig, flinchPose(flinch));

        if (dying) {
            deadTime += dt;
            const p = Math.min(deadTime / FALL_SECONDS, 1);
            fall.rotation.x = -(Math.PI / 2) * (1 - (1 - p) * (1 - p));
        }
        if (hurtTime >= 0) {
            hurtTime += dt;
            const strength = Math.max(0, 1 - hurtTime / HURT_SECONDS);
            for (const m of flashMaterials) m.emissive.setRGB(strength * 0.8, 0, 0);
            if (strength === 0) hurtTime = -1;
        }

        // Keep the torch upright whatever the hand does.
        root.updateMatrixWorld(true);
        torch.group.parent.getWorldQuaternion(upright).invert(); // the hand, or its grip point
        torch.group.quaternion.copy(upright).multiply(root.getWorldQuaternion(new THREE.Quaternion()));
        if (gripped) torch.group.position.set(0, -TORCH_HANDLE_MIDDLE, 0).applyQuaternion(torch.group.quaternion); // handle middle in the fist
        torch.update(dt);
    }

    return {
        group: root,
        update,
        attack: () => {
            if (!dying) swing = 0;
        },
        cast: () => {
            if (!dying) cast = 0;
        },
        hurt: () => {
            hurtTime = 0;
            if (!dying && swing < 0) flinch = 0;
        },
        die: () => {
            dying = true;
            deadTime = 0;
            swing = cast = flinch = -1;
        },
        revive: () => {
            dying = false;
            fall.rotation.x = 0;
        },
        setColours: (colours) => setTint(tints, colours),
        colourRegions: tintRegions(tints),
        setTorchRadius: (metres) => torch.setRadius(metres),
    };
}

/**
 * The fallback warrior from primitives: helmet, beard, tunic, chest plate, belt, boots, sword in
 * the right hand, torch raised in the left hand and a round shield on the back.
 */
function createProceduralWarrior({ torchRadius }) {
    const root = new THREE.Group(); // positioned and turned by the game
    const body = joint(root, 0, 0, 0); // bobs up and down while walking/breathing
    const M = MATERIALS;

    // Legs and boots
    const legs = [-1, 1].map((side) => {
        const hip = joint(body, side * 0.12, 0.95, 0);
        part(hip, new THREE.CapsuleGeometry(0.085, 0.62, 4, 10), M.darkLeather, 0, -0.42, 0);
        part(hip, new THREE.BoxGeometry(0.16, 0.13, 0.27), M.leather, 0, -0.88, 0.04);
        return hip;
    });

    // Torso: tunic skirt, chest, chest plate, belt
    part(body, new THREE.CylinderGeometry(0.21, 0.27, 0.3, 12), M.tunic, 0, 0.9, 0);
    part(body, new THREE.BoxGeometry(0.44, 0.5, 0.26), M.tunic, 0, 1.25, 0);
    part(body, new THREE.BoxGeometry(0.4, 0.38, 0.06), M.steel, 0, 1.3, 0.14);
    part(body, new THREE.CylinderGeometry(0.235, 0.235, 0.07, 14), M.leather, 0, 1.03, 0);
    part(body, new THREE.BoxGeometry(0.08, 0.06, 0.03), M.gold, 0, 1.03, 0.235);

    // Shield on the back
    const shield = part(body, new THREE.CylinderGeometry(0.3, 0.3, 0.04, 20), M.wood, 0, 1.25, -0.17);
    shield.rotation.x = Math.PI / 2;
    part(shield, new THREE.TorusGeometry(0.29, 0.02, 6, 24).rotateX(Math.PI / 2), M.steel);
    part(shield, new THREE.SphereGeometry(0.06, 10, 8), M.steel, 0, -0.03, 0);

    // Head: neck, face, beard, eyes, helmet with nose guard
    part(body, new THREE.CylinderGeometry(0.06, 0.07, 0.1, 8), M.skin, 0, 1.53, 0);
    part(body, new THREE.SphereGeometry(0.13, 16, 12), M.skin, 0, 1.68, 0);
    part(body, new THREE.BoxGeometry(0.18, 0.12, 0.08), M.beard, 0, 1.6, 0.09);
    [-1, 1].forEach((side) => part(body, new THREE.BoxGeometry(0.03, 0.02, 0.01), M.eye, side * 0.045, 1.7, 0.125));
    part(body, new THREE.SphereGeometry(0.145, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.steel, 0, 1.69, 0);
    part(body, new THREE.CylinderGeometry(0.15, 0.15, 0.03, 16), M.steel, 0, 1.7, 0);
    part(body, new THREE.BoxGeometry(0.025, 0.09, 0.02), M.steel, 0, 1.66, 0.14);

    // Shoulder plates and arms
    [-1, 1].forEach((side) =>
        part(body, new THREE.SphereGeometry(0.1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.steel, side * 0.27, 1.44, 0)
    );
    const arms = [-1, 1].map((side) => {
        const shoulder = joint(body, side * 0.28, 1.44, 0);
        part(shoulder, new THREE.CapsuleGeometry(0.065, 0.44, 4, 10), M.tunic, 0, -0.28, 0);
        part(shoulder, new THREE.CylinderGeometry(0.075, 0.07, 0.14, 10), M.leather, 0, -0.5, 0); // bracer
        const hand = joint(shoulder, 0, -0.6, 0);
        part(hand, new THREE.SphereGeometry(0.065, 10, 8), M.skin);
        return { shoulder, hand };
    });
    const [rightArm, leftArm] = arms; // facing +z, the character's right hand is on the -x side

    // Sword in the right hand, blade forward and slightly up
    const sword = joint(rightArm.hand, 0, 0, 0);
    sword.rotation.x = 1.15;
    part(sword, new THREE.CylinderGeometry(0.018, 0.018, 0.16, 8), M.leather, 0, 0, 0);
    part(sword, new THREE.SphereGeometry(0.03, 8, 6), M.gold, 0, -0.09, 0);
    part(sword, new THREE.BoxGeometry(0.2, 0.03, 0.04), M.gold, 0, 0.09, 0);
    part(sword, new THREE.BoxGeometry(0.05, 0.72, 0.012), M.steel, 0, 0.46, 0);

    // Torch raised in the left hand; counter-rotated every frame so the flame stays upright
    const torch = createTorch({ radius: torchRadius });
    torch.group.position.y = -0.05;
    leftArm.hand.add(torch.group);

    const solidMeshes = [];
    root.traverse((object) => {
        if (object.isMesh && object.material.blending !== THREE.AdditiveBlending) solidMeshes.push(object);
    });
    for (const mesh of solidMeshes) {
        mesh.renderOrder = WARRIOR_ORDER;
        const ghost = new THREE.Mesh(mesh.geometry, SILHOUETTE);
        ghost.renderOrder = SILHOUETTE_ORDER;
        mesh.add(ghost);
    }

    const warriorMaterials = Object.values(MATERIALS).filter((m) => m.emissive);

    let walkPhase = 0;
    let walkAmount = 0; // 0 = standing, 1 = full stride
    let time = 0;
    let attackTime = -1;
    let hurtTime = -1;
    let deathTime = -1;
    const SWING_SECONDS = 0.32;
    const HURT_SECONDS = 0.25;
    const FALL_SECONDS = 0.8;

    function update(dt, moving) {
        time += dt;
        walkAmount += ((moving && deathTime < 0 ? 1 : 0) - walkAmount) * Math.min(1, dt * 12);
        walkPhase += dt * 11 * walkAmount;

        const stride = Math.sin(walkPhase) * 0.6 * walkAmount;
        legs[0].rotation.x = stride;
        legs[1].rotation.x = -stride;

        // Sword arm: swings with the stride, or raises overhead and slashes down when attacking.
        let swordArm = -0.35 + stride * 0.5;
        let lean = 0;
        if (attackTime >= 0) {
            attackTime += dt;
            const p = Math.min(attackTime / SWING_SECONDS, 1);
            swordArm = p < 0.35 ? -0.35 - 2.2 * (p / 0.35) : -2.55 + 2.0 * Math.sin(((p - 0.35) / 0.65) * (Math.PI / 2));
            lean = Math.sin(Math.PI * p) * 0.15;
            if (p === 1) attackTime = -1;
        }
        rightArm.shoulder.rotation.x = swordArm;
        body.rotation.x = lean;

        if (hurtTime >= 0) {
            hurtTime += dt;
            const strength = Math.max(0, 1 - hurtTime / HURT_SECONDS);
            for (const m of warriorMaterials) m.emissive.setRGB(strength * 0.8, 0, 0);
            if (strength === 0) hurtTime = -1;
        }

        // Torch arm stays raised with a gentle sway; the torch cancels the arm's tilt.
        const torchArm = -1.15 + 0.05 * Math.sin(time * 1.7) - stride * 0.15;
        leftArm.shoulder.rotation.x = torchArm;
        leftArm.shoulder.rotation.z = 0.15; // held slightly out from the body
        torch.group.rotation.x = -torchArm;
        torch.group.rotation.z = -0.15;

        body.position.y = Math.abs(Math.sin(walkPhase)) * 0.05 * walkAmount + Math.sin(time * 2) * 0.005;

        // Death: topple backwards around the feet (the torch keeps burning on the floor).
        if (deathTime >= 0) {
            deathTime += dt;
            const p = Math.min(deathTime / FALL_SECONDS, 1);
            body.rotation.x = -(Math.PI / 2) * (p * p);
            body.position.y = 0.15 * p;
        }
        torch.update(dt);
    }

    return {
        group: root,
        update,
        attack: () => (attackTime = 0),
        cast: () => (attackTime = 0), // the fallback warrior just swings
        hurt: () => (hurtTime = 0),
        die: () => (deathTime = 0),
        // Stand back up (used when loading a game saved before the warrior fell).
        revive: () => {
            deathTime = -1;
            body.rotation.x = 0;
            body.position.y = 0;
        },
        setTorchRadius: (metres) => torch.setRadius(metres),
    };
}
