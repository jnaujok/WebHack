// Builds stand-in-character.glb: a plain figure in the shape blender-harness promises (its user
// guide, section 4.4), for testing the generated-character loader without a real harness job:
// one skinned mesh named "character" under a root named "rig", the 22 Mixamo-named bones in an
// A-pose, clips named Idle, Walk and Run, metres, feet on y = 0, facing +z.
// Each bone gets a different roll, as a real auto-rigger's bones do, so code that assumes bone
// axes fails on it. Usage: node tests/fixtures/make-stand-in.mjs [height in metres] [out.glb]
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// GLTFExporter reads its output through FileReader, which Node lacks.
globalThis.FileReader ??= class {
    readAsArrayBuffer(blob) {
        blob.arrayBuffer().then((buffer) => {
            this.result = buffer;
            this.onloadend?.();
            this.onload?.({ target: this });
        });
    }
    readAsDataURL(blob) {
        blob.arrayBuffer().then((buffer) => {
            this.result = `data:${blob.type || 'application/octet-stream'};base64,${Buffer.from(buffer).toString('base64')}`;
            this.onloadend?.();
            this.onload?.({ target: this });
        });
    }
};

const height = Number(process.argv[2] ?? 1.8);
const out = process.argv[3] ?? fileURLToPath(new URL('stand-in-character.glb', import.meta.url));
const k = height / 1.8;
const ARM = (40 * Math.PI) / 180; // A-pose: arms 40° below horizontal
const along = (from, length, side) => [from[0] + side * Math.cos(ARM) * length, from[1] - Math.sin(ARM) * length, from[2]];

// [name, parent, world position at 1.8 m]
const JOINTS = [
    ['Hips', null, [0, 0.95, 0]],
    ['Spine', 'Hips', [0, 1.05, 0]],
    ['Spine1', 'Spine', [0, 1.18, 0]],
    ['Spine2', 'Spine1', [0, 1.32, 0]],
    ['Neck', 'Spine2', [0, 1.5, 0]],
    ['Head', 'Neck', [0, 1.58, 0]],
];
for (const [side, s] of [['Left', 1], ['Right', -1]]) {
    const arm = [s * 0.18, 1.45, 0];
    const fore = along(arm, 0.28, s);
    const hand = along(fore, 0.26, s);
    JOINTS.push(
        [`${side}Shoulder`, 'Spine2', [s * 0.05, 1.45, 0]],
        [`${side}Arm`, `${side}Shoulder`, arm],
        [`${side}ForeArm`, `${side}Arm`, fore],
        [`${side}Hand`, `${side}ForeArm`, hand],
        [`${side}UpLeg`, 'Hips', [s * 0.1, 0.9, 0]],
        [`${side}Leg`, `${side}UpLeg`, [s * 0.1, 0.5, 0]],
        [`${side}Foot`, `${side}Leg`, [s * 0.1, 0.09, 0]],
        [`${side}ToeBase`, `${side}Foot`, [s * 0.1, 0.02, 0.12]]
    );
}

const world = new Map(); // name -> { position, quaternion } in character space
const bones = new Map();
JOINTS.forEach(([name, parent, p], n) => {
    const position = new THREE.Vector3(...p).multiplyScalar(k);
    // A different roll per bone (about an arbitrary axis), like a real rigger's bone rolls.
    const quaternion = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(Math.sin(n), 1, Math.cos(n * 1.7)).normalize(), n * 0.7);
    world.set(name, { position, quaternion });
    const bone = new THREE.Bone();
    bone.name = name;
    if (parent) {
        const pw = world.get(parent);
        const inverse = pw.quaternion.clone().invert();
        bone.position.copy(position).sub(pw.position).applyQuaternion(inverse);
        bone.quaternion.copy(inverse).multiply(quaternion);
        bones.get(parent).add(bone);
    } else {
        bone.position.copy(position);
        bone.quaternion.copy(quaternion);
    }
    bones.set(name, bone);
});
const names = JOINTS.map(([name]) => name);

// The body: a capsule per limb segment, rigidly weighted to the bone it starts at.
const pieces = [];
function piece(geometry, bone) {
    const g = geometry;
    const count = g.attributes.position.count;
    const index = names.indexOf(bone);
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Array(count * 4).fill(0).map((_, i) => (i % 4 === 0 ? index : 0)), 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Array(count * 4).fill(0).map((_, i) => (i % 4 === 0 ? 1 : 0)), 4));
    pieces.push(g);
}
function limb(from, to, radius) {
    const a = world.get(from).position;
    const b = world.get(to).position;
    const length = a.distanceTo(b);
    const g = new THREE.CapsuleGeometry(radius * k, Math.max(0.01, length - radius * k), 4, 8);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
    g.translate(...a.clone().add(b).multiplyScalar(0.5).toArray());
    piece(g, from);
}
for (const side of ['Left', 'Right']) {
    limb(`${side}Arm`, `${side}ForeArm`, 0.05);
    limb(`${side}ForeArm`, `${side}Hand`, 0.045);
    piece(new THREE.SphereGeometry(0.055 * k, 8, 6).translate(...world.get(`${side}Hand`).position.toArray()), `${side}Hand`);
    limb(`${side}UpLeg`, `${side}Leg`, 0.075);
    limb(`${side}Leg`, `${side}Foot`, 0.06);
    piece(new THREE.BoxGeometry(0.1 * k, 0.07 * k, 0.24 * k).translate(world.get(`${side}Foot`).position.x, 0.035 * k, 0.05 * k), `${side}Foot`);
}
piece(new THREE.BoxGeometry(0.34 * k, 0.2 * k, 0.2 * k).translate(0, 0.95 * k, 0), 'Hips');
piece(new THREE.BoxGeometry(0.4 * k, 0.42 * k, 0.22 * k).translate(0, 1.28 * k, 0), 'Spine1');
piece(new THREE.SphereGeometry(0.12 * k, 12, 10).translate(0, 1.68 * k, 0.01 * k), 'Head');
piece(new THREE.ConeGeometry(0.03 * k, 0.08 * k, 6).rotateX(Math.PI / 2).translate(0, 1.68 * k, 0.14 * k), 'Head'); // a nose shows which way it faces

const rig = new THREE.Group();
rig.name = 'rig';
const hips = bones.get('Hips');
rig.add(hips);
const geometry = mergeGeometries(pieces);
const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshStandardMaterial({ name: 'character_baked', color: 0x8a9ab0, roughness: 0.8 }));
mesh.name = 'character';
rig.add(mesh);
rig.updateMatrixWorld(true);
mesh.bind(new THREE.Skeleton(names.map((n) => bones.get(n))));

// Clips: rotations about character-space axes, turned into each bone's own (rolled) frame.
function turn(bone, axis, angle) {
    const parent = JOINTS.find(([n]) => n === bone)[1];
    const pq = world.get(parent).quaternion;
    const r = new THREE.Quaternion().setFromAxisAngle(axis, angle);
    return pq.clone().invert().multiply(r).multiply(world.get(bone).quaternion).toArray();
}
const X = new THREE.Vector3(1, 0, 0);
function cycle(name, duration, swing, armSwing, bob) {
    const times = [0, 0.25, 0.5, 0.75, 1].map((t) => t * duration);
    const wave = [0, 1, 0, -1, 0];
    const tracks = [];
    const add = (bone, gain) =>
        tracks.push(new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, times, wave.flatMap((w) => turn(bone, X, w * gain))));
    if (swing) {
        add('LeftUpLeg', swing);
        add('RightUpLeg', -swing);
        add('LeftArm', -armSwing);
        add('RightArm', armSwing);
    } else add('Spine1', 0.03);
    const y = hips.position.y;
    tracks.push(new THREE.VectorKeyframeTrack('Hips.position', times, wave.flatMap((w) => [hips.position.x, y + Math.abs(w) * bob * k, hips.position.z])));
    return new THREE.AnimationClip(name, duration, tracks);
}
const clips = [cycle('Idle', 2.04, 0, 0, 0.01), cycle('Walk', 1.04, 0.52, 0.35, 0.03), cycle('Run', 0.71, 0.79, 0.6, 0.05)];

const glb = await new GLTFExporter().parseAsync(rig, { binary: true, animations: clips });
writeFileSync(out, Buffer.from(glb));
console.log(`wrote ${out} (${glb.byteLength} bytes, ${height} m)`);
