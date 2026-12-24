// Characters made by blender-harness: finding the files, checking their shape, and the monster
// built from one (its own clips plus bone turns for the swing, flinch and fall).
// Uses tests/fixtures/stand-in-character.glb, a figure in the harness's GLB shape whose bones all
// have different rolls (see make-stand-in.mjs), served in place of generated/monsters/goblin.glb.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

let fails = 0;
const check = (label, ok) => {
    if (!ok) {
        fails++;
        console.log('FAIL', label);
    }
};

globalThis.ProgressEvent ??= class extends Event {
    constructor(type, init = {}) {
        super(type);
        Object.assign(this, init);
    }
};
// The loaders fetch '/assets/models/...'; Node needs absolute URLs, and the files come from disk.
const FIXTURE = readFileSync(fileURLToPath(new URL('fixtures/stand-in-character.glb', import.meta.url)));
const NodeRequest = globalThis.Request;
globalThis.Request = class extends NodeRequest {
    constructor(input, init) {
        super(typeof input === 'string' ? new URL(input, 'http://game.test/') : input, init);
    }
};
globalThis.fetch = async (input) => {
    const url = new URL(typeof input === 'string' ? input : input.url, 'http://game.test/');
    if (url.pathname === '/assets/models/generated/monsters/goblin.glb') return new Response(FIXTURE, { status: 200 });
    if (url.pathname === '/assets/models/generated/monsters/kobold.glb') return new Response('not a glb', { status: 200 });
    return new Response('', { status: 404 });
};

const { preloadModels, getModel, getAnimations } = await import('../src/models.js');
const gen = await import('../src/generated-characters.js');
const { createMonsterModel, growthFor } = await import('../src/monsters.js');

// Small monsters are drawn bigger than life, and keep their order of size.
const across = [0.3, 0.6, 0.9, 1.2, 1.6, 2.5];
const drawn = across.map((size) => size * growthFor(size));
check('small monsters grow, big ones do not', growthFor(0.6) > 1.5 && growthFor(0.3) <= 1.8 && growthFor(1.6) === 1 && growthFor(2.5) === 1);
check('a bigger kind is still drawn bigger', drawn.every((size, k) => k === 0 || size > drawn[k - 1]));

// Which files count as generated models.
const paths = gen.generatedModelPaths({
    models: {
        'generated/monsters/goblin.glb': [], 'generated/heroes/mage.glb': [], 'generated/notes.glb': [],
        'generated/monsters/goblin.gltf': [], 'bestiary/Imp.glb': [],
    },
});
check('finds generated hero and monster GLBs only', paths.join() === 'generated/heroes/mage.glb,generated/monsters/goblin.glb');
check('no downloads list, no generated models', gen.generatedModelPaths(undefined).length === 0);
check('paths', gen.generatedMonsterPath('hillOrc') === 'generated/monsters/hillOrc.glb' && gen.generatedHeroPath('cleric') === 'generated/heroes/cleric.glb');
const M = 'generated/monsters/';
check('monster files may be named in kebab case, with a body', gen.generatedMonsterPaths('hillOrc', 'female').join() === [
    'hillOrc-female', 'hill-orc-female', 'hillOrc-male', 'hill-orc-male', 'hillOrc', 'hill-orc'].map((n) => `${M}${n}.glb`).join()
    && gen.generatedMonsterPaths('goblin').join() === ['goblin-male', 'goblin-female', 'goblin'].map((n) => `${M}${n}.glb`).join());
check('hero files: the body, then the old one-body file for the class\'s usual body',
    gen.generatedHeroPaths('mage', 'female', 'female').join() === 'generated/heroes/mage-female.glb,generated/heroes/mage.glb'
    && gen.generatedHeroPaths('mage', 'male', 'female').join() === 'generated/heroes/mage-male.glb');
{
    const { cleanColours, setTint, tintRegions } = await import('../src/tint.js');
    check('colours are cleaned for saves and the network', JSON.stringify(cleanColours({ skin: '#AABBCC', hair: 'red', cloth: '#123456', x: '#000000' })) === '{"skin":"#aabbcc","cloth":"#123456"}');
    const fake = { info: { ref: { skin: [0.5, 0.25, 0.1], cloth: [0, 0, 0] } }, uniforms: { bhTintColor: { value: [0, 1, 2, 3].map(() => new THREE.Vector3()) }, bhTintAmount: { value: [0, 0, 0, 0] } } };
    setTint([fake], { skin: '#ffffff', hair: '#ffffff', cloth: null });
    check('a tint sets only the regions the mask has', fake.uniforms.bhTintAmount.value.join() === '1,0,0,0' && Object.keys(tintRegions([fake])).join() === 'skin,cloth');
}
{
    const { floorMonsterModelPaths } = await import('../src/monsters.js');
    const all = ['jackal', 'wolf', 'hell-hound', 'troll-female'].map((n) => `generated/monsters/${n}.glb`);
    const one = floorMonsterModelPaths(1, all).join(), deep = floorMonsterModelPaths(12, all).join();
    check('a floor loads only the models of the monsters met there (and the boss)', one.includes('jackal') && !one.includes('wolf') && one.includes('troll-female')
        && deep.includes('hell-hound') && !deep.includes('jackal'));
}
{
    const { monsterBody } = await import('../src/monsters.js');
    const bodies = new Set(Array.from({ length: 20 }, (_, n) => monsterBody(n)));
    check('monsters come in both bodies, fixed by id', bodies.size === 2 && monsterBody(7) === monsterBody(7) && monsterBody('a7') === monsterBody('a7'));
}
{
    const rest = gen.bitePose(0);
    const reared = gen.bitePose(0.99);
    const bitten = gen.bitePose(1.35);
    const head = (pose) => pose.turns.find(([bone]) => bone === 'Head')[2];
    check('bite: rears back, then snaps forward with a lunge', rest.turns.length === 0 && head(reared) < 0 && head(bitten) > 0 && bitten.lunge > 0.3 && gen.bitePose(2).lunge === 0);
}
{
    const jaw = (pose, side) => pose.turns.find(([bone]) => bone === `${side}Jaw`)[2];
    const open = gen.insectBitePose(0.99);
    const shut = gen.insectBitePose(1.35);
    check('insect bite: the jaws open wide, then shut as the body lunges', jaw(open, 'Left') > 0.5 && jaw(open, 'Right') < -0.5 && Math.abs(jaw(shut, 'Left')) < 0.01 && shut.lunge > 0.3);
}
{
    // An insect's skeleton passes the shape check with its own bones; a humanoid's bones are not asked of it.
    const bug = new THREE.Group();
    const bones = gen.INSECT_BONES.map((name) => Object.assign(new THREE.Bone(), { name }));
    bones.slice(1).forEach((b) => bones[0].add(b));
    const mesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
    mesh.bind(new THREE.Skeleton(bones));
    bug.add(bones[0], mesh);
    const idle = [new THREE.AnimationClip('Idle', 1, []), new THREE.AnimationClip('Walk', 1, [])];
    check('an insect passes the shape check', gen.checkGeneratedModel(bug, idle).length === 0);
    bones[3].name = 'tail_end';
    check('an insect missing a bone is reported', gen.checkGeneratedModel(bug, idle).some((p) => p.includes('Abdomen1')));
}
{
    const plan = (names) => gen.bodyPlan((n) => names.includes(n)).plan;
    check('body plans are told apart by their bones', plan(gen.WORM_BONES) === 'worm' && plan(gen.TENTACLED_BONES) === 'tentacled'
        && plan(gen.INSECT_BONES) === 'insect' && plan(gen.BLOB_BONES) === 'blob' && plan([...gen.GENERATED_BONES, 'Tail', 'Tail1', 'Tail2', 'Tail3']) === 'skeleton');
    const reared = gen.wormStrikePose(0.99), struck = gen.wormStrikePose(1.35);
    const turn = (pose, bone) => pose.turns.find(([b]) => b === bone)[2];
    check('worm strike: rears up, then lashes down and forward', turn(reared, 'Spine1') < -0.4 && turn(struck, 'Spine1') > 0 && struck.lunge > 0.2);
    const drawn = gen.tentacleLashPose(0.99), lashed = gen.tentacleLashPose(1.35);
    check('tentacle lash: all eight draw back, then whip forward', drawn.turns.filter(([b]) => b.endsWith('_1')).length === 8
        && turn(drawn, 'Tentacle3_1') > 0.4 && turn(lashed, 'Tentacle3_1') < -0.4 && lashed.lunge > 0.2);
    check('spiders, scorpions, winged insects and mimics are told apart', plan(gen.SPIDER_BONES) === 'spider' && plan(gen.SCORPION_BONES) === 'scorpion' && plan(gen.CRAB_BONES) === 'crab' && plan(['Hips']) === 'hanging'
        && plan(gen.WINGED_INSECT_BONES) === 'wingedInsect' && plan(gen.MIMIC_BONES) === 'mimic' && gen.SCORPION_BONES.length === 41 && gen.SPIDER_BONES.length === 30);
    const cocked = gen.scorpionStingPose(0.99), stung = gen.scorpionStingPose(1.35);
    check('scorpion sting: tail draws back with claws open, then stabs forward', turn(cocked, 'Tail2') < -0.3 && turn(cocked, 'LeftClaw') > 0.3
        && turn(stung, 'Tail2') > 0.2 && stung.lunge > 0.2);
    check('a bare look has its own file', gen.generatedBarePath('brassBertha') === 'generated/monsters/brass-bertha-bare.glb');
}

const warn = console.warn;
const warnings = [];
console.warn = (...a) => warnings.push(a.join(' '));
const failed = await preloadModels(['generated/monsters/goblin.glb', 'generated/monsters/kobold.glb']);
check('a broken file fails to load without stopping the rest', failed.join() === 'generated/monsters/kobold.glb');

// The shape check.
const scene = getModel('generated/monsters/goblin.glb');
const clips = getAnimations('generated/monsters/goblin.glb');
check('the stand-in passes the shape check', gen.checkGeneratedModel(scene, clips).length === 0);
check('no clips is reported', gen.checkGeneratedModel(scene, []).some((p) => p.includes('Idle')));
const noHand = getModel('generated/monsters/goblin.glb');
noHand.getObjectByName('RightHand').name = 'hand_r';
check('a missing bone is reported', gen.checkGeneratedModel(noHand, clips).some((p) => p.includes('RightHand')));
check('a plain mesh is reported', gen.checkGeneratedModel(new THREE.Group().add(new THREE.Mesh()), clips).some((p) => p.includes('skinned')));
check('the stand-in is usable', gen.hasGeneratedModel('generated/monsters/goblin.glb'));
check('an unloaded file is not', !gen.hasGeneratedModel('generated/monsters/kobold.glb'));

// turnBone turns about the character's own axes, whatever the bone's roll: every bone of the
// stand-in has a different roll, yet both arms swing forward when turned about -x.
const rig = gen.createGeneratedRig('generated/monsters/goblin.glb');
check('rig height is the stand-in height', Math.abs(rig.height - 1.8) < 0.02);
check('hip height', Math.abs(rig.hipHeight - 0.95) < 0.01);
const handAt = (side) => gen.restPosition(rig.character, `${side}Hand`);
const before = { Left: handAt('Left'), Right: handAt('Right') };
for (const side of ['Left', 'Right']) gen.turnBone(rig.character, rig.bones[`${side}Arm`], gen.AXIS_X, -Math.PI / 2);
for (const side of ['Left', 'Right']) {
    const after = handAt(side);
    check(`${side} hand swings forward (z ${before[side].z.toFixed(2)} -> ${after.z.toFixed(2)})`, after.z > before[side].z + 0.3);
    check(`${side} hand keeps its side`, Math.sign(after.x) === Math.sign(before[side].x));
}
rig.pose(0); // as each frame does
check('the next pose puts the arm back', handAt('Right').distanceTo(before.Right) < 0.005);
{
    const held = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.7);
    const still = new THREE.AnimationClip('Still', 1, [new THREE.QuaternionKeyframeTrack('RightArm.quaternion', [0, 1], [...held.toArray(), ...held.toArray()])]);
    const statue = gen.createGeneratedRig('generated/monsters/goblin.glb');
    for (const loop of new Set([statue.idle, statue.walk, statue.run])) loop.stop();
    statue.mixer.clipAction(still).play();
    let worst = 0;
    for (let k = 0; k < 30; k++) {
        statue.pose(1 / 60);
        worst = Math.max(worst, statue.bones.RightArm.quaternion.angleTo(held));
        if (k % 3 === 0) gen.turnBone(statue.character, statue.bones.RightArm, gen.AXIS_X, -1); // a swing
    }
    check(`a bone the clip holds still never flashes the rest pose (${worst.toFixed(3)} rad off)`, worst < 0.001);
}

// A monster from the generated model: it swings, flinches, falls and goes.
const monster = createMonsterModel('goblin', 0.3);
const camera = new THREE.PerspectiveCamera();
const body = monster.group.getObjectByProperty('isSkinnedMesh', true).parent;
const hand = monster.group.getObjectByName('RightHand');
const handY = () => {
    monster.group.updateMatrixWorld(true);
    return hand.getWorldPosition(new THREE.Vector3()).y;
};
check('goblin uses the generated model', !!monster.group.getObjectByName('Hips'));
for (let k = 0; k < 10; k++) monster.update(1 / 60, camera, true);
const restHand = handY();
monster.attack(0.25);
let highest = -Infinity;
for (let t = 0; t < 0.25; t += 1 / 60) {
    monster.update(1 / 60, camera, false);
    highest = Math.max(highest, handY());
}
check(`the wind-up raises the weapon hand (${restHand.toFixed(2)} -> ${highest.toFixed(2)})`, highest > restHand + 0.5);
for (let t = 0; t < 1; t += 1 / 60) monster.update(1 / 60, camera, false);
check('the arm comes back after the blow', Math.abs(handY() - restHand) < 0.15);
monster.hurt(0.5);
for (let t = 0; t < 0.5; t += 1 / 60) monster.update(1 / 60, camera, false);
let finite = true;
monster.group.traverse((o) => o.isBone && !o.quaternion.toArray().every(Number.isFinite) && (finite = false));
check('poses stay finite', finite);
monster.die();
let seconds = 0;
while (!monster.isGone() && seconds < 10) {
    monster.update(1 / 30, camera, false);
    seconds += 1 / 30;
}
check(`dies and goes (${seconds.toFixed(1)} s)`, monster.isGone() && seconds < 5);
void body;

// Grip points and the Grip pose (since M7, guide 5.4).
{
    const clip = new THREE.AnimationClip('Grip', 0.04, [
        new THREE.QuaternionKeyframeTrack('RightHandThumb1.quaternion', [0], [0, 0, 0, 1]),
        new THREE.QuaternionKeyframeTrack('RightHandIndex1.quaternion', [0], [0, 0, 0, 1]),
        new THREE.QuaternionKeyframeTrack('RightHandMiddle2.quaternion', [0], [0, 0, 0, 1]),
        new THREE.QuaternionKeyframeTrack('LeftHandRing3.quaternion', [0], [0, 0, 0, 1]),
        new THREE.QuaternionKeyframeTrack('RightArm.quaternion', [0], [0, 0, 0, 1]),
    ]);
    check('Grip keeps only the thumb and finger tracks', gen.fingersOnly(clip, true).tracks.map((t) => t.name).join() === 'RightHandThumb1.quaternion,RightHandIndex1.quaternion,RightHandMiddle2.quaternion,LeftHandRing3.quaternion');
    check('the loops leave the fingers to Grip', gen.fingersOnly(clip, false).tracks.map((t) => t.name).join() === 'RightArm.quaternion');

    const held = gen.createGeneratedRig('generated/monsters/goblin.glb');
    const grip = new THREE.Object3D();
    grip.name = 'RightHandGrip';
    grip.position.set(0, 0.05, 0.02);
    held.bones.RightHand.add(grip);
    const stick = new THREE.Object3D();
    stick.scale.setScalar(2);
    gen.holdInHand(held, 'Right', stick, new THREE.Euler(1, 0, 0));
    check('a model with grip points holds things at them, unturned', stick.parent === grip && stick.position.length() === 0 && stick.quaternion.w === 1 && stick.scale.x === 2);
    const other = new THREE.Object3D();
    gen.holdInHand(held, 'Left', other);
    check('a hand without a grip point holds at the fist', other.parent === held.bones.LeftHand);
}

// A four-legged model that stands back to front on its skeleton is noticed by which end has the head.
{
    const bones = ['Head', 'Tail'].map((name) => Object.assign(new THREE.Bone(), { name }));
    const model = (heads, tails) => {
        const geometry = new THREE.BufferGeometry();
        const at = [...Array(heads).fill(0), ...Array(tails).fill(1)];
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(at.flatMap(() => [0, 0, 0]), 3));
        geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(at.flatMap((b) => [0, b, 0, 0]), 4));
        geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(at.flatMap(() => [0.2, 0.8, 0, 0]), 4));
        const mesh = new THREE.SkinnedMesh(geometry);
        mesh.bind(new THREE.Skeleton(bones));
        return new THREE.Group().add(mesh);
    };
    check('a head on the head bones faces forward', !gen.isBackwards(model(9, 3)));
    check('a head on the tail bones is back to front', gen.isBackwards(model(3, 9)));
}
{
    // Turned round, a bite still swings the head forward and down (+x turn in the world).
    const character = new THREE.Group();
    const spine = new THREE.Bone();
    const head = new THREE.Bone();
    character.add(spine.add(head));
    character.rotation.y = Math.PI;
    gen.applyTurns({ character, backwards: true, bones: { Head: head } }, [['Head', gen.AXIS_X, 0.3]]);
    const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion()).multiply(character.quaternion.clone().invert()));
    check('a turned model bites downward', forward.y < -0.25 && forward.z > 0.9);
}

// A type without a generated file still gets its built-in model.
const kobold = createMonsterModel('kobold', 0.32);
check('a missing or broken file falls back', !kobold.group.getObjectByName('Hips'));
console.warn = warn;

// A boss whose iron is hot glows, and then goes back to the glow it has of its own.
for (const key of ['brassBertha', 'eyeInTheRafters', 'goblin']) {
    const hot = createMonsterModel(key, 0.5);
    const glow = () => {
        const colors = [];
        hot.group.traverse((o) => o.isMesh && [o.material].flat().forEach((m) => m.emissive && colors.push(m.emissive.getHex())));
        return colors.join();
    };
    const cold = glow();
    hot.setHeat(1);
    hot.update(0.05, camera, false);
    check(`${key} glows when it is hot`, glow() !== cold);
    hot.setHeat(0);
    hot.update(0.05, camera, false);
    check(`${key} cools down again`, glow() === cold);
}

console.log(fails ? `${fails} failed` : 'generated characters ok');
process.exitCode = fails ? 1 : 0;
