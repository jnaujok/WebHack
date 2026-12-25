// Monster models with idle, walk, attack, hurt and death animations. Each stands on y = 0 and
// faces +z, like the warrior. A model made by blender-harness (generated/monsters/<key>.glb, see
// generated-characters.js) is used first when its file is there. Otherwise goblins and trolls use
// rigged Quaternius characters at their authored (real-world) size, animated with the Universal
// Animation Library; skeletons and slimes, which the kits don't have, are built from primitives.
// Rigged models fall back to primitives if not loaded.
import { BOSSES, isBoss } from './bosses.js';
import { bossOf, rerunFor } from './reruns.js';
import * as THREE from 'three';
import { fleshy, rimmed } from './render/living.js';
import { aglow, phong, lambert as matte } from './render/surfaces.js';
import { getModel, isLoaded, characterClips, attachSkinned, trimToBones, ANIMATION_LIBRARY } from './models.js';
import {
    generatedMonsterPaths, generatedBarePath, hasGeneratedModel, createGeneratedRig, holdInHand, swingPose, bitePose, insectBitePose, scorpionStingPose, wormStrikePose, tentacleLashPose, flinchPose, applyTurns, FALLEN_TURNS,
    WALK_SPEED_PER_LEG, RUN_SPEED_PER_LEG,
} from './generated-characters.js';
import { MONSTER_TYPES, livesOn } from './combat.js';
import { createHaunch } from './props.js';
import { themedBuilders } from './themed-monsters.js';
import { deepBuilders } from './deep-models.js';

const CHEST = 'fantasy-props/Chest_Wood.gltf'; // the large mimic's disguise (1.28 m wide)

const lambert = (color, extra = {}) => matte({ color, ...extra });
const UP = new THREE.Vector3(0, 1, 0);
const HURT_GLOW = new THREE.Color().setRGB(0.9, 0, 0);
const glow = (color, gain) => aglow(new THREE.MeshBasicMaterial({ color }), gain); // eyes that shine in the dark

function part(parent, geometry, material, x = 0, y = 0, z = 0) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
}

function joint(parent, x, y, z) {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    parent.add(pivot);
    return pivot;
}

// Each builder fills `body` and returns { height, weapon?, idle(time, body) }.
// `weapon` is a joint that swings forward when the monster attacks.
const BUILDERS = {
    goblin(body) {
        const skin = lambert(0x5f8f3a);
        const cloth = lambert(0x5a3a1e);
        [-1, 1].forEach((s) => part(body, new THREE.CapsuleGeometry(0.06, 0.3, 4, 8), skin, s * 0.09, 0.22, 0));
        part(body, new THREE.CylinderGeometry(0.15, 0.19, 0.18, 10), cloth, 0, 0.45, 0);
        part(body, new THREE.CapsuleGeometry(0.15, 0.22, 4, 10), skin, 0, 0.66, 0);
        const head = joint(body, 0, 0.98, 0.03);
        part(head, new THREE.SphereGeometry(0.15, 14, 10), skin);
        part(head, new THREE.ConeGeometry(0.035, 0.12, 8).rotateX(Math.PI / 2), skin, 0, -0.02, 0.15); // nose
        [-1, 1].forEach((s) => {
            const ear = part(head, new THREE.ConeGeometry(0.05, 0.22, 8), skin, s * 0.17, 0.03, -0.02);
            ear.rotation.z = -s * 1.2;
            part(head, new THREE.SphereGeometry(0.025, 8, 6), glow(0xffd020), s * 0.055, 0.03, 0.13);
        });
        [-1, 1].forEach((s) => {
            const arm = part(body, new THREE.CapsuleGeometry(0.045, 0.28, 4, 8), skin, s * 0.2, 0.68, 0.02);
            arm.rotation.z = s * 0.25;
        });
        const weapon = joint(body, -0.23, 0.6, 0.06); // dagger in the right hand
        part(weapon, new THREE.BoxGeometry(0.03, 0.06, 0.03), cloth, 0, 0, 0);
        part(weapon, new THREE.BoxGeometry(0.035, 0.25, 0.01), lambert(0x9a9a9a), 0, 0, 0.14).rotation.x = Math.PI / 2;
        return {
            height: 1.2,
            weapon,
            idle: (t) => {
                head.rotation.y = Math.sin(t * 1.3) * 0.4;
                body.position.y = Math.abs(Math.sin(t * 4)) * 0.02;
            },
        };
    },

    skeleton(body) {
        const bone = lambert(0xe8e2cf);
        const rust = lambert(0x7a5a3a);
        [-1, 1].forEach((s) => {
            part(body, new THREE.CylinderGeometry(0.03, 0.025, 0.8, 6), bone, s * 0.1, 0.42, 0);
            part(body, new THREE.SphereGeometry(0.045, 8, 6), bone, s * 0.1, 0.42, 0.01); // knee
        });
        part(body, new THREE.BoxGeometry(0.28, 0.1, 0.14), bone, 0, 0.86, 0); // pelvis
        part(body, new THREE.CylinderGeometry(0.03, 0.03, 0.55, 6), bone, 0, 1.15, -0.04); // spine
        for (let r = 0; r < 4; r++) {
            const rib = part(body, new THREE.TorusGeometry(0.15 - r * 0.012, 0.016, 5, 16), bone, 0, 1.38 - r * 0.08, 0);
            rib.rotation.x = Math.PI / 2;
        }
        const head = joint(body, 0, 1.6, 0);
        part(head, new THREE.SphereGeometry(0.13, 14, 10), bone);
        part(head, new THREE.BoxGeometry(0.15, 0.06, 0.1), bone, 0, -0.11, 0.04); // jaw
        [-1, 1].forEach((s) => {
            part(head, new THREE.SphereGeometry(0.035, 8, 6), lambert(0x111111), s * 0.05, 0.01, 0.105);
            part(head, new THREE.SphereGeometry(0.015, 6, 4), glow(0xff3020), s * 0.05, 0.01, 0.125);
        });
        const shoulders = [-1, 1].map((s) => {
            const shoulder = joint(body, s * 0.2, 1.42, 0);
            part(shoulder, new THREE.CylinderGeometry(0.025, 0.02, 0.6, 6), bone, 0, -0.3, 0);
            return shoulder;
        });
        shoulders[0].rotation.x = -0.5;
        const weapon = joint(shoulders[0], 0, -0.6, 0); // rusty sword in the right hand
        part(weapon, new THREE.BoxGeometry(0.05, 0.6, 0.012), rust, 0, 0, 0.32).rotation.x = Math.PI / 2;
        return {
            height: 1.85,
            weapon: shoulders[0],
            idle: (t) => {
                head.rotation.z = Math.sin(t * 2.1) * 0.08;
                shoulders[1].rotation.x = Math.sin(t * 1.7) * 0.15;
                body.position.y = Math.sin(t * 9) * 0.004; // bones rattle
            },
        };
    },

    slime(body) {
        const jelly = phong({
            color: 0x40c060,
            transparent: true,
            opacity: 0.75,
            shininess: 100,
            specular: 0x88ffaa,
        });
        const blob = part(body, new THREE.SphereGeometry(0.42, 20, 14), jelly, 0, 0.3, 0);
        part(blob, new THREE.SphereGeometry(0.16, 12, 8), lambert(0x1e6030), 0.05, -0.05, -0.05); // core
        [-1, 1].forEach((s) => {
            part(blob, new THREE.SphereGeometry(0.06, 10, 8), lambert(0xffffff), s * 0.13, 0.12, 0.33);
            part(blob, new THREE.SphereGeometry(0.03, 8, 6), lambert(0x101010), s * 0.13, 0.12, 0.38);
        });
        return {
            height: 0.8,
            weapon: null,
            idle: (t) => {
                const squash = Math.sin(t * 3);
                blob.scale.set(1 + squash * 0.08, 0.75 - squash * 0.08, 1 + squash * 0.08);
                blob.position.y = 0.3 * blob.scale.y;
            },
        };
    },

    troll(body) {
        const skin = lambert(0x6a7a5a);
        const hide = lambert(0x4a3420);
        [-1, 1].forEach((s) => part(body, new THREE.CapsuleGeometry(0.16, 0.6, 4, 10), skin, s * 0.24, 0.48, 0));
        part(body, new THREE.CylinderGeometry(0.42, 0.45, 0.3, 14), hide, 0, 0.95, 0);
        part(body, new THREE.SphereGeometry(0.5, 18, 14), skin, 0, 1.4, 0.05).scale.set(1, 1.1, 0.85);
        const head = joint(body, 0, 2.05, 0.12);
        part(head, new THREE.SphereGeometry(0.22, 14, 10), skin).scale.set(1, 0.9, 1);
        part(head, new THREE.BoxGeometry(0.3, 0.07, 0.08), skin, 0, 0.08, 0.17); // heavy brow
        [-1, 1].forEach((s) => {
            part(head, new THREE.SphereGeometry(0.03, 8, 6), glow(0xff7a20), s * 0.08, 0.03, 0.2);
            part(head, new THREE.ConeGeometry(0.03, 0.12, 6), lambert(0xf0ead0), s * 0.09, -0.1, 0.18);
        });
        const arms = [-1, 1].map((s) => {
            const shoulder = joint(body, s * 0.55, 1.7, 0);
            part(shoulder, new THREE.CapsuleGeometry(0.12, 0.8, 4, 10), skin, 0, -0.5, 0);
            part(shoulder, new THREE.SphereGeometry(0.15, 10, 8), skin, 0, -1.0, 0);
            return shoulder;
        });
        // Spiked club in the right hand
        const club = joint(arms[0], 0, -1.0, 0);
        club.rotation.x = Math.PI / 2 - 0.3;
        part(club, new THREE.CylinderGeometry(0.12, 0.05, 0.9, 10), lambert(0x5a3a1a), 0, 0.45, 0);
        for (let k = 0; k < 6; k++) {
            const spike = part(club, new THREE.ConeGeometry(0.03, 0.1, 6), lambert(0x888888), 0, 0.7 + (k % 2) * 0.12, 0);
            spike.rotation.z = Math.PI / 2;
            spike.rotation.y = (k / 6) * Math.PI * 2;
            spike.translateY(-0.12);
        }
        arms[0].rotation.x = -0.4;
        return {
            height: 2.5,
            weapon: arms[0],
            idle: (t) => {
                body.scale.set(1, 1 + Math.sin(t * 1.5) * 0.015, 1); // heavy breathing
                arms[1].rotation.x = Math.sin(t * 1.2) * 0.12;
                head.rotation.y = Math.sin(t * 0.7) * 0.3;
            },
        };
    },
};


// ---- NetHack creatures, built at real-world sizes ----

// A four-legged animal: `shoulder` is its height at the shoulder (m). Legs swing while it walks;
// the head is the "weapon" (it lunges and bites).
// horn: a unicorn's spiral horn on the brow, or a rhino's on the nose ({ length, color, nose }).
function quadruped(body, { shoulder, length, fur, belly = fur, snout = 0.6, ears = 'pointed', tail = 0.6, eyes = 0xffd040, horn = null, earColor = 0xd8a0a0 }) {
    const coat = lambert(fur);
    const under = lambert(belly);
    const s = shoulder;
    const legLength = s * 0.62;
    const torso = part(body, new THREE.CapsuleGeometry(s * 0.2, length * 0.55, 4, 10).rotateX(Math.PI / 2), coat, 0, s * 0.78, 0);
    torso.scale.y = 1.1;
    part(body, new THREE.SphereGeometry(s * 0.17, 10, 8), under, 0, s * 0.68, 0).scale.set(1, 0.7, length * 2.2);
    const legs = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([side, end]) => {
        const hip = joint(body, side * s * 0.13, s * 0.66, end * length * 0.32);
        part(hip, new THREE.CapsuleGeometry(s * 0.055, legLength, 4, 6), coat, 0, -legLength / 2 - s * 0.02, 0);
        return { hip, phase: (side === end ? 0 : Math.PI) };
    });
    const neck = joint(body, 0, s * 0.92, length * 0.42);
    const head = part(neck, new THREE.SphereGeometry(s * 0.17, 12, 10), coat, 0, 0.02, s * 0.1);
    part(neck, new THREE.ConeGeometry(s * 0.09, s * snout, 10).rotateX(Math.PI / 2), coat, 0, -0.01, s * (0.22 + snout / 2));
    part(neck, new THREE.SphereGeometry(s * 0.035, 8, 6), lambert(0x111111), 0, 0, s * (0.24 + snout));
    [-1, 1].forEach((side) => {
        if (ears === 'pointed') {
            const ear = part(neck, new THREE.ConeGeometry(s * 0.06, s * 0.18, 6), coat, side * s * 0.09, s * 0.18, s * 0.05);
            ear.rotation.z = -side * 0.25;
        } else {
            part(neck, new THREE.SphereGeometry(s * 0.07, 8, 6), lambert(earColor), side * s * 0.12, s * 0.12, 0);
        }
        part(neck, new THREE.SphereGeometry(s * 0.025, 6, 4), glow(eyes), side * s * 0.07, s * 0.06, s * 0.22);
    });
    void head;
    if (horn) {
        const spike = part(neck, new THREE.ConeGeometry(s * 0.035 * (horn.nose ? 2 : 1), s * horn.length, 8), lambert(horn.color ?? 0xe8dcc0),
            0, s * (horn.nose ? 0.06 : 0.2), s * (horn.nose ? 0.22 + snout * 0.7 : 0.16));
        spike.rotation.x = horn.nose ? 0.5 : 0.9; // a nose horn stands up, a brow horn points forward
    }
    const tailPivot = joint(body, 0, s * 0.85, -length * 0.45);
    part(tailPivot, new THREE.CapsuleGeometry(s * 0.04, s * tail, 4, 6), coat, 0, -s * tail * 0.4, -s * tail * 0.25).rotation.x = -0.6;
    let phase = 0;
    return {
        height: s * 1.15,
        weapon: neck,
        idle: (t, _body, walk = 0) => {
            phase += 0.016 * (6 + 10 * walk);
            for (const leg of legs) leg.hip.rotation.x = Math.sin(phase + leg.phase) * 0.7 * walk;
            tailPivot.rotation.y = Math.sin(t * 6) * 0.4;
            neck.rotation.y = Math.sin(t * 0.9) * 0.3 * (1 - walk);
        },
    };
}

// A bat or a bird flitting at head height: `span` metres of wings that flap, glowing eyes; `beak`
// makes it a bird (a beak in place of the ears).
function flier(body, { span, hide, wing: wingColor, eyes, beak = null }) {
    const k = span; // everything scales with the wingspan (1 m for the vampire bat)
    const skin = lambert(hide);
    const bat = joint(body, 0, 1.5, 0);
    part(bat, new THREE.SphereGeometry(0.1 * k, 10, 8), skin).scale.set(1, 1.2, 1.4);
    part(bat, new THREE.SphereGeometry(0.07 * k, 10, 8), skin, 0, 0.08 * k, 0.12 * k);
    if (beak) part(bat, new THREE.ConeGeometry(0.025 * k, 0.1 * k, 6).rotateX(Math.PI / 2), lambert(beak), 0, 0.07 * k, 0.22 * k);
    [-1, 1].forEach((side) => {
        if (!beak) part(bat, new THREE.ConeGeometry(0.03 * k, 0.08 * k, 4), skin, side * 0.04 * k, 0.16 * k, 0.1 * k);
        part(bat, new THREE.SphereGeometry(0.015 * k, 6, 4), glow(eyes), side * 0.03 * k, 0.1 * k, 0.18 * k);
    });
    const wings = [-1, 1].map((side) => {
        const shoulder = joint(bat, side * 0.08 * k, 0.02 * k, 0);
        const wing = part(shoulder, new THREE.PlaneGeometry(0.45 * k, 0.28 * k).translate(side * 0.22 * k, 0, 0), matte({ color: wingColor, side: THREE.DoubleSide }));
        wing.rotation.x = -Math.PI / 2;
        return { shoulder, side };
    });
    const beat = beak ? 12 : 22; // birds beat their wings slower than bats
    return {
        height: 1.8,
        weapon: bat,
        idle: (t) => {
            const flap = Math.sin(t * beat);
            for (const w of wings) w.shoulder.rotation.z = w.side * flap * 0.8;
            bat.position.y = 1.5 + Math.sin(t * 3.1) * 0.15;
            bat.position.x = Math.sin(t * 1.7) * 0.15;
        },
    };
}

// A six-legged insect (ants) or a beetle: body segments, legs that scuttle, mandibles.
function insect(body, { height, length, shell, legs: legColor = shell, shiny = 40, segments = 3, mandibles = 0x2a1a10, legPairs = 3, antennae = true }) {
    const carapace = phong({ color: shell, shininess: shiny, specular: 0x333333 });
    const h = height;
    const pieces = segments === 3 ? [[0.42, 0.2], [0, 0.16], [-0.42, 0.3]] : [[0.38, 0.22], [-0.12, 0.42]];
    pieces.forEach(([z, r]) => part(body, new THREE.SphereGeometry(r * length, 12, 10), carapace, 0, h * 0.55, z * length).scale.set(0.85, 0.75, 1.15));
    const legs = [];
    for (const side of [-1, 1]) {
        for (let k = 0; k < legPairs; k++) {
            const hip = joint(body, side * length * 0.1, h * 0.55, (0.12 - k * (0.36 / legPairs) * 1.0) * length);
            const leg = part(hip, new THREE.CylinderGeometry(length * 0.018, length * 0.012, h * 0.95, 5), lambert(legColor), side * h * 0.35, -h * 0.25, 0);
            leg.rotation.z = side * 1.0;
            legs.push({ hip, phase: (k % 2 === (side > 0 ? 0 : 1) ? 0 : Math.PI) });
        }
    }
    const headPivot = joint(body, 0, h * 0.55, length * 0.55);
    [-1, 1].forEach((side) => {
        const jaw = part(headPivot, new THREE.ConeGeometry(length * 0.03, length * 0.16, 5).rotateX(Math.PI / 2), lambert(mandibles), side * length * 0.05, 0, length * 0.08);
        jaw.rotation.y = -side * 0.4;
        part(headPivot, new THREE.SphereGeometry(length * 0.025, 6, 4), glow(0xff3020), side * length * 0.08, length * 0.06, 0);
        if (!antennae) return;
        const antenna = part(headPivot, new THREE.CylinderGeometry(0.006, 0.004, length * 0.35, 4), lambert(legColor), side * length * 0.05, length * 0.14, -length * 0.02);
        antenna.rotation.set(-0.7, 0, side * 0.4);
    });
    let phase = 0;
    return {
        height: h,
        weapon: headPivot,
        idle: (t, _body, walk = 0) => {
            phase += 0.016 * (8 + 22 * walk);
            for (const leg of legs) leg.hip.rotation.y = Math.sin(phase + leg.phase) * 0.45 * (0.15 + walk);
            headPivot.rotation.y = Math.sin(t * 3) * 0.12;
        },
    };
}

Object.assign(BUILDERS, {
    // Jackal: 45 cm at the shoulder, sandy coat.
    jackal: (body) => quadruped(body, { shoulder: 0.45, length: 0.75, fur: 0xa8834e, belly: 0xd8c098, snout: 0.55 }),
    // Wolf: 80 cm at the shoulder, grey.
    wolf: (body) => quadruped(body, { shoulder: 0.8, length: 1.2, fur: 0x6e6e72, belly: 0xb0aaa0, snout: 0.5, tail: 0.5 }),
    // Sewer rat: 12 cm at the shoulder, with a long bare tail.
    sewerRat: (body) => quadruped(body, { shoulder: 0.13, length: 0.24, fur: 0x5a4a3c, belly: 0x8a7a6a, snout: 0.7, ears: 'round', tail: 1.6, eyes: 0xff4030 }),
    // Giant ant: half a metre tall, a metre long.
    giantAnt: (body) => insect(body, { height: 0.5, length: 1.0, shell: 0x2a1c14, shiny: 50 }),
    // Soldier ant: the same size, red and black.
    soldierAnt: (body) => insect(body, { height: 0.55, length: 1.1, shell: 0x8a1810, legs: 0x1a0c08, shiny: 60 }),
    // Giant beetle: 70 cm tall, 1.5 m long, a glossy shell.
    giantBeetle: (body) => insect(body, { height: 0.7, length: 1.5, shell: 0x1c2a3c, legs: 0x101418, shiny: 120, segments: 2 }),

    acidBlob(body) {
        const goo = fleshy(phong({ color: 0xb8d040, transparent: true, opacity: 0.8, shininess: 90, specular: 0xeeff99, emissive: 0x1a2200 }), 0xb8d040, 0.25);
        const blob = part(body, new THREE.SphereGeometry(0.28, 16, 12), goo, 0, 0.18, 0);
        const bubbles = [0, 1, 2].map((k) => part(blob, new THREE.SphereGeometry(0.05, 8, 6), lambert(0xe8ff80), Math.sin(k * 2) * 0.1, 0, Math.cos(k * 2) * 0.1));
        return {
            height: 0.45,
            weapon: null,
            idle: (t) => {
                const squash = Math.sin(t * 2.2);
                blob.scale.set(1 + squash * 0.06, 0.6 - squash * 0.06, 1 + squash * 0.06);
                bubbles.forEach((b, k) => (b.position.y = ((t * 0.3 + k / 3) % 1) * 0.3 - 0.1));
            },
        };
    },

    floatingEye(body) {
        const eye = joint(body, 0, 1.2, 0); // hovers at head height
        part(eye, new THREE.SphereGeometry(0.3, 20, 16), phong({ color: 0xe8eef8, shininess: 80, specular: 0xffffff }));
        part(eye, new THREE.SphereGeometry(0.14, 16, 12), lambert(0x2860c8, { emissive: 0x0a1a40 }), 0, 0, 0.25).scale.z = 0.5; // stands just proud of the white
        part(eye, new THREE.SphereGeometry(0.07, 12, 8), new THREE.MeshBasicMaterial({ color: 0x050505 }), 0, 0, 0.305).scale.z = 0.4;
        return {
            height: 1.5,
            weapon: null,
            idle: (t) => {
                eye.position.y = 1.2 + Math.sin(t * 1.4) * 0.08;
                eye.rotation.y = Math.sin(t * 0.7) * 0.5;
                eye.rotation.x = Math.sin(t * 0.5) * 0.15;
            },
        };
    },

    yellowMold(body) {
        const mold = lambert(0xd8c030, { emissive: 0x2a2000 });
        const clumps = Array.from({ length: 9 }, (_, k) => {
            const angle = k * 2.4;
            const r = k === 0 ? 0 : 0.18 + (k % 3) * 0.1;
            return part(body, new THREE.SphereGeometry(0.1 + (k % 2) * 0.05, 8, 6), mold, Math.cos(angle) * r, 0.05, Math.sin(angle) * r);
        });
        clumps.forEach((c) => (c.scale.y = 0.6));
        return {
            height: 0.3,
            weapon: null,
            idle: (t) => clumps.forEach((c, k) => (c.scale.y = 0.6 + Math.sin(t * 1.5 + k) * 0.08)),
        };
    },

    gasSpore(body) {
        const spore = joint(body, 0, 1.0, 0);
        part(spore, new THREE.SphereGeometry(0.38, 18, 14), lambert(0x8a8f80, { emissive: 0x101208 }));
        for (let k = 0; k < 14; k++) {
            const dot = part(spore, new THREE.SphereGeometry(0.05, 6, 4), lambert(0x5a6a40), 0, 0, 0);
            dot.position.setFromSphericalCoords(0.37, Math.acos(1 - 2 * ((k + 0.5) / 14)), k * 2.4);
        }
        return {
            height: 1.4,
            weapon: null,
            idle: (t) => {
                spore.position.y = 1.0 + Math.sin(t * 1.1) * 0.1;
                spore.rotation.y = t * 0.3;
                spore.scale.setScalar(1 + Math.sin(t * 2.6) * 0.03);
            },
        };
    },

    owlbear(body) {
        const fur = lambert(0x6a4a2a);
        const feathers = lambert(0x8a6a40);
        [-1, 1].forEach((s) => part(body, new THREE.CapsuleGeometry(0.17, 0.55, 4, 10), fur, s * 0.28, 0.48, 0));
        part(body, new THREE.SphereGeometry(0.6, 18, 14), fur, 0, 1.35, 0).scale.set(1, 1.2, 0.85);
        part(body, new THREE.SphereGeometry(0.45, 14, 10), feathers, 0, 1.45, 0.25).scale.set(1, 1.1, 0.6);
        const head = joint(body, 0, 2.15, 0.1);
        part(head, new THREE.SphereGeometry(0.32, 16, 12), feathers);
        part(head, new THREE.ConeGeometry(0.08, 0.22, 8).rotateX(Math.PI / 2 + 0.5), lambert(0xd8c060), 0, -0.05, 0.32);
        [-1, 1].forEach((s) => {
            part(head, new THREE.SphereGeometry(0.1, 10, 8), lambert(0xf0e8c0), s * 0.13, 0.06, 0.24);
            part(head, new THREE.SphereGeometry(0.05, 8, 6), glow(0xffa020), s * 0.13, 0.06, 0.32);
            part(head, new THREE.ConeGeometry(0.05, 0.18, 6), feathers, s * 0.2, 0.3, 0).rotation.z = -s * 0.4;
        });
        const arms = [-1, 1].map((s) => {
            const shoulder = joint(body, s * 0.6, 1.75, 0.1);
            part(shoulder, new THREE.CapsuleGeometry(0.14, 0.7, 4, 10), fur, 0, -0.45, 0);
            [-1, 0, 1].forEach((k) => part(shoulder, new THREE.ConeGeometry(0.025, 0.12, 5), lambert(0xe8e0d0), k * 0.05, -0.9, 0.08).rotation.x = Math.PI);
            return shoulder;
        });
        arms.forEach((a) => (a.rotation.x = -0.5));
        return {
            height: 2.5,
            weapon: arms[0],
            idle: (t) => {
                head.rotation.y = Math.sin(t * 2.3) * 0.5; // owl-like head turns
                arms[1].rotation.x = -0.5 + Math.sin(t * 1.3) * 0.15;
                body.scale.set(1, 1 + Math.sin(t * 1.5) * 0.015, 1);
            },
        };
    },
});


// ---- Deeper NetHack creatures ----

function blob(body, { radius, color, specular = 0xffffff, emissive = 0x000000, opacity = 0.8 }) {
    const goo = fleshy(phong({ color, transparent: true, opacity, shininess: 90, specular, emissive }), color, radius);
    const mass = part(body, new THREE.SphereGeometry(radius, 18, 12), goo, 0, radius * 0.65, 0);
    return {
        height: radius * 1.6,
        weapon: null,
        idle: (t) => {
            const squash = Math.sin(t * 1.6);
            mass.scale.set(1 + squash * 0.05, 0.62 - squash * 0.05, 1 + squash * 0.05);
        },
    };
}

Object.assign(BUILDERS, {
    // Giant spider: eight legs, a metre and a half across.
    giantSpider(body) {
        const model = insect(body, { height: 0.55, length: 1.1, shell: 0x2a2228, legs: 0x1a1418, segments: 2, legPairs: 4, antennae: false, shiny: 30 });
        [-1, 1].forEach((side) => part(model.weapon, new THREE.SphereGeometry(0.035, 6, 4), glow(0xff2020), side * 0.04, 0.09, 0.02));
        return model;
    },
    // Scorpion: a metre long, with pincers and a raised stinger.
    scorpion(body) {
        const model = insect(body, { height: 0.4, length: 1.0, shell: 0x8a6a2a, legs: 0x6a4a1a, segments: 2, legPairs: 4, antennae: false, shiny: 60 });
        const shell = lambert(0x8a6a2a);
        [-1, 1].forEach((side) => {
            const claw = part(model.weapon, new THREE.SphereGeometry(0.09, 8, 6), shell, side * 0.2, -0.05, 0.18);
            claw.scale.set(0.8, 0.5, 1.4);
        });
        const tail = joint(body, 0, 0.3, -0.5);
        for (let k = 0; k < 5; k++) {
            const seg = part(tail, new THREE.SphereGeometry(0.07 - k * 0.006, 8, 6), shell, 0, 0.12 * k + 0.05 * k * k, -0.1 * k + 0.03 * k * k);
            seg.scale.set(1, 1, 1.2);
        }
        part(tail, new THREE.ConeGeometry(0.03, 0.12, 6), lambert(0x2a1a0a), 0, 1.0, 0.1).rotation.x = 2.2;
        const idle = model.idle;
        model.idle = (t, b, walk) => {
            idle(t, b, walk);
            tail.rotation.x = Math.sin(t * 2) * 0.12;
        };
        return model;
    },
    // Vampire bat: a metre of wingspan, flitting at head height.
    vampireBat: (body) => flier(body, { span: 1, hide: 0x2a1a22, wing: 0x3a2028, eyes: 0xff2030 }),
    // Gelatinous cube: nearly fills a 2 m corridor, with an unlucky adventurer's leftovers inside.
    gelatinousCube(body) {
        const jelly = phong({ color: 0x70e0c0, transparent: true, opacity: 0.45, shininess: 100, specular: 0xffffff, depthWrite: false });
        const cube = part(body, new THREE.BoxGeometry(1.7, 1.7, 1.7), jelly, 0, 0.85, 0);
        cube.renderOrder = 2;
        part(body, new THREE.SphereGeometry(0.12, 10, 8), lambert(0xe8e2cf), 0.2, 0.6, 0.1); // a skull
        part(body, new THREE.CylinderGeometry(0.02, 0.02, 0.6, 6), lambert(0xe8e2cf), -0.3, 0.5, -0.2).rotation.z = 1.2; // a bone
        part(body, new THREE.CylinderGeometry(0.06, 0.06, 0.01, 12), lambert(0xe0b030, { emissive: 0x3a2800 }), -0.1, 0.25, 0.3); // a coin
        return {
            height: 1.8,
            weapon: null,
            idle: (t) => {
                const wobble = Math.sin(t * 2.4) * 0.03;
                cube.scale.set(1 + wobble, 1 - wobble, 1 + wobble);
            },
        };
    },
    // Leocrotta: a huge, hyena-like predator, 1.1 m at the shoulder.
    leocrotta: (body) => quadruped(body, { shoulder: 1.1, length: 1.6, fur: 0x8a6a3a, belly: 0xb09060, snout: 0.45, tail: 0.5, eyes: 0xff6020 }),
    ochreJelly: (body) => blob(body, { radius: 0.5, color: 0xc08a30, specular: 0xffd080, emissive: 0x201000 }),
    // Warg: a huge black wolf, 1.1 m at the shoulder.
    warg: (body) => quadruped(body, { shoulder: 1.1, length: 1.6, fur: 0x2a2624, belly: 0x4a4440, snout: 0.5, tail: 0.5, eyes: 0xffd020 }),
    winterWolf: (body) => quadruped(body, { shoulder: 0.95, length: 1.4, fur: 0xe8eef4, belly: 0xc8d8e8, snout: 0.5, tail: 0.5, eyes: 0x60c8ff }),
    hellHoundPup: (body) => quadruped(body, { shoulder: 0.7, length: 1.0, fur: 0x8a2410, belly: 0x5a1408, snout: 0.5, eyes: 0xffa020 }),
    hellHound: (body) => quadruped(body, { shoulder: 1.05, length: 1.5, fur: 0x6a1608, belly: 0x3a0a04, snout: 0.5, tail: 0.6, eyes: 0xffc020 }),

    // ---- Beasts and fliers from NetHack (sizes are shoulder heights) ----
    bat: (body) => flier(body, { span: 0.5, hide: 0x3a2a20, wing: 0x4a3428, eyes: 0xffa040 }),
    giantBat: (body) => flier(body, { span: 1.3, hide: 0x4a3020, wing: 0x3a2a24, eyes: 0xff6030 }),
    raven: (body) => flier(body, { span: 1.1, hide: 0x14141c, wing: 0x1c1c28, eyes: 0xffe040, beak: 0x202020 }),
    fox: (body) => quadruped(body, { shoulder: 0.4, length: 0.6, fur: 0xc8601c, belly: 0xf0e8d8, snout: 0.6, tail: 0.7 }),
    coyote: (body) => quadruped(body, { shoulder: 0.55, length: 0.85, fur: 0x9a8a6a, belly: 0xd8ccb0, snout: 0.55, tail: 0.6 }),
    dingo: (body) => quadruped(body, { shoulder: 0.58, length: 0.9, fur: 0xd09048, belly: 0xf0dcb8, snout: 0.5, tail: 0.6 }),
    largeDog: (body) => quadruped(body, { shoulder: 0.75, length: 1.05, fur: 0x5a4030, belly: 0x8a6a50, snout: 0.45, ears: 'round', earColor: 0x4a3428, tail: 0.5 }),
    jaguar: (body) => quadruped(body, { shoulder: 0.7, length: 1.2, fur: 0xd8a040, belly: 0xf0e0c0, snout: 0.25, tail: 0.8, eyes: 0xc0ff40 }),
    lynx: (body) => quadruped(body, { shoulder: 0.6, length: 0.9, fur: 0xb09878, belly: 0xe8dcc8, snout: 0.25, tail: 0.15, eyes: 0xc0ff40 }),
    panther: (body) => quadruped(body, { shoulder: 0.7, length: 1.25, fur: 0x141418, belly: 0x24242a, snout: 0.25, tail: 0.85, eyes: 0x80ff40 }),
    tiger: (body) => quadruped(body, { shoulder: 0.95, length: 1.6, fur: 0xe07a20, belly: 0xf4ecdc, snout: 0.3, tail: 0.85, eyes: 0xffd040 }),
    rothe: (body) => quadruped(body, { shoulder: 0.8, length: 1.1, fur: 0x4a3a2c, belly: 0x6a5a48, snout: 0.3, ears: 'round', earColor: 0x4a3a2c, tail: 0.3, eyes: 0xff4020, horn: { length: 0.2, color: 0xd8ccb0, nose: true } }),
    pony: (body) => quadruped(body, { shoulder: 1.1, length: 1.2, fur: 0x8a5a30, belly: 0xa87a50, snout: 0.55, tail: 0.6, eyes: 0x202020 }),
    horse: (body) => quadruped(body, { shoulder: 1.5, length: 1.7, fur: 0x5a3a20, belly: 0x7a5a3a, snout: 0.55, tail: 0.6, eyes: 0x202020 }),
    warhorse: (body) => quadruped(body, { shoulder: 1.7, length: 1.9, fur: 0x2a2420, belly: 0x4a4038, snout: 0.55, tail: 0.6, eyes: 0xff3020 }),
    grayUnicorn: (body) => quadruped(body, { shoulder: 1.4, length: 1.6, fur: 0x9a9aa4, belly: 0xc8c8d0, snout: 0.55, tail: 0.6, eyes: 0x60a0ff, horn: { length: 0.5, color: 0xf0e8d0 } }),
    titanothere: (body) => quadruped(body, { shoulder: 2.4, length: 2.6, fur: 0x6a6460, belly: 0x5a5450, snout: 0.35, ears: 'round', earColor: 0x6a6460, tail: 0.25, eyes: 0x402010, horn: { length: 0.35, color: 0x8a8070, nose: true } }),

    // Large mimic: a treasure chest (the kit's, at its own size) until you come too close.
    largeMimic(body) {
        const disguise = isLoaded(CHEST) ? getModel(CHEST) : part(new THREE.Group(), new THREE.BoxGeometry(1.2, 0.7, 0.75), lambert(0x6b4423), 0, 0.35, 0);
        if (!disguise.parent) body.add(disguise);
        disguise.rotation.y = Math.PI; // keyhole towards the hero, mostly
        const mouth = joint(body, 0, 0.5, 0.38);
        mouth.visible = false;
        for (let k = 0; k < 9; k++) {
            const tooth = part(mouth, new THREE.ConeGeometry(0.035, 0.12, 5), lambert(0xf0ead8), -0.5 + k * 0.125, 0.04, 0);
            tooth.rotation.x = Math.PI;
        }
        part(mouth, new THREE.BoxGeometry(0.5, 0.05, 0.4), lambert(0xc04050), 0, -0.04, 0.12); // tongue
        [-1, 1].forEach((side) => part(mouth, new THREE.SphereGeometry(0.06, 10, 8), glow(0xffe040), side * 0.32, 0.28, -0.02));
        let revealed = false;
        return {
            height: 1.0,
            weapon: mouth,
            setRevealed: (value) => {
                revealed = value;
                mouth.visible = value;
            },
            idle: (t) => {
                body.position.y = revealed ? Math.abs(Math.sin(t * 5)) * 0.05 : 0;
                body.rotation.z = revealed ? Math.sin(t * 9) * 0.03 : 0;
            },
        };
    },
});

// The Sexton's coffin: open, with its lid leaning on the side and a green light inside, or shut.
BUILDERS.openCoffin = (body) => {
    const wood = lambert(0x4a2e1c);
    const dark = lambert(0x1a100a);
    part(body, new THREE.BoxGeometry(0.84, 0.08, 1.8), dark, 0, 0.04, 0);
    [-1, 1].forEach((side) => {
        part(body, new THREE.BoxGeometry(0.07, 0.5, 1.8), wood, side * 0.42, 0.25, 0);
        part(body, new THREE.BoxGeometry(0.84, 0.5, 0.07), wood, 0, 0.25, side * 0.88);
    });
    const light = part(body, new THREE.PlaneGeometry(0.76, 1.66).rotateX(-Math.PI / 2), glow(0x58d070), 0, 0.14, 0);
    const lid = joint(body, 0, 0, 0);
    part(lid, new THREE.BoxGeometry(0.94, 0.08, 1.9), lambert(0x36200f));
    part(lid, new THREE.BoxGeometry(0.09, 0.03, 0.8), lambert(0xa08a50), 0, 0.05, 0.1); // a tarnished cross
    part(lid, new THREE.BoxGeometry(0.4, 0.03, 0.09), lambert(0xa08a50), 0, 0.05, 0.28);
    let shut = false;
    let closed = 0; // 0 open .. 1 shut
    return {
        height: 0.7,
        weapon: null,
        setLid: (value) => (shut = value),
        idle: (t) => {
            closed += ((shut ? 1 : 0) - closed) * 0.25;
            lid.position.set(0.72 * (1 - closed), 0.38 + 0.16 * closed, 0);
            lid.rotation.z = -1.1 * (1 - closed);
            light.visible = closed < 0.9;
            light.material.color.setHSL(0.37, 0.6, 0.45 + 0.12 * Math.sin(t * 4));
        },
    };
};

// A drain lever on its iron stand: up, with a red light, or pulled down, with a green one.
BUILDERS.drainLever = (body) => {
    const iron = lambert(0x4a5058, { metalness: 0.85, roughness: 0.55 });
    part(body, new THREE.BoxGeometry(0.7, 0.12, 0.7), iron, 0, 0.06, 0);
    part(body, new THREE.BoxGeometry(0.36, 0.8, 0.3), iron, 0, 0.5, 0);
    part(body, new THREE.TorusGeometry(0.24, 0.05, 8, 18), lambert(0x8a5a30), 0, 0.62, 0.17); // a rusty valve wheel
    const light = part(body, new THREE.SphereGeometry(0.08, 10, 8), glow(0xff4030), 0, 1.0, 0);
    const arm = joint(body, 0.24, 0.72, 0);
    part(arm, new THREE.CylinderGeometry(0.035, 0.035, 0.8, 8), lambert(0x9aa0a8), 0, 0.4, 0);
    part(arm, new THREE.SphereGeometry(0.1, 12, 8), lambert(0xc03020), 0, 0.82, 0);
    let pulled = false;
    let down = 0; // 0 up .. 1 pulled
    return {
        height: 1.6,
        weapon: null,
        setLid: (value) => (pulled = value),
        idle: () => {
            down += ((pulled ? 1 : 0) - down) * 0.25;
            arm.rotation.x = -0.5 + 2.4 * down;
            light.material.color.setHex(down > 0.5 ? 0x40e070 : 0xff4030);
        },
    };
};

// The Vicar's candle stand: lit, or out.
BUILDERS.vigilCandle = (body) => {
    const iron = lambert(0x3a3632, { metalness: 0.85, roughness: 0.55 });
    part(body, new THREE.CylinderGeometry(0.28, 0.34, 0.08, 12), iron, 0, 0.04, 0);
    part(body, new THREE.CylinderGeometry(0.035, 0.05, 1.2, 8), iron, 0, 0.66, 0);
    part(body, new THREE.BoxGeometry(0.62, 0.05, 0.07), iron, 0, 1.22, 0);
    const flames = [-0.28, 0, 0.28].map((x, n) => {
        const top = n === 1 ? 1.62 : 1.5;
        part(body, new THREE.CylinderGeometry(0.05, 0.06, top - 1.22, 8), lambert(0xe8dcc0), x, (top + 1.22) / 2, 0);
        return part(body, new THREE.SphereGeometry(0.06, 8, 8).scale(1, 1.9, 1), glow(0xffc860), x, top + 0.1, 0);
    });
    let lit = false;
    return {
        height: 1.8,
        weapon: null,
        setLid: (value) => (lit = value),
        idle: (t) => {
            flames.forEach((flame, n) => {
                flame.visible = lit;
                flame.scale.y = 1 + 0.18 * Math.sin(t * 11 + n * 2);
            });
        },
    };
};

// One of the Professor's bookcases: violet light between the books until it has been searched.
BUILDERS.soulShelf = (body) => {
    const wood = lambert(0x3a2418);
    [-1, 1].forEach((side) => part(body, new THREE.BoxGeometry(0.08, 2, 0.5), wood, side * 0.68, 1, 0));
    [0.05, 0.68, 1.32, 1.96].forEach((y) => part(body, new THREE.BoxGeometry(1.4, 0.08, 0.5), wood, 0, y, 0));
    const shine = glow(0x8a50ff);
    part(body, new THREE.BoxGeometry(1.28, 1.86, 0.06), shine, 0, 1, 0);
    [-0.5, 0, 0.5].forEach((x, n) => part(body, new THREE.OctahedronGeometry(0.13 - (n % 2) * 0.03), shine, x, 2.2, 0)); // the light shows from above too
    part(body, new THREE.BoxGeometry(1.44, 0.03, 0.08), shine, 0, 2.01, 0.2);
    part(body, new THREE.BoxGeometry(1.44, 0.03, 0.08), shine, 0, 2.01, -0.2);
    const colors = [0x5a2a2a, 0x2a4a3a, 0x2a3458, 0x6a5228];
    for (const y of [0.09, 0.72, 1.36]) {
        for (let n = 0; n < 7; n++) {
            const tall = 0.36 + ((n * 5 + y * 10) % 4) * 0.04;
            for (const side of [-1, 1]) part(body, new THREE.BoxGeometry(0.13, tall, 0.17), lambert(colors[(n + Math.round(y * 3)) % 4]), -0.54 + n * 0.18, y + tall / 2, side * 0.13);
        }
    }
    let searched = false;
    return {
        height: 2.1,
        weapon: null,
        setLid: (value) => (searched = value),
        idle: (t) => shine.color.setHSL(0.72, searched ? 0 : 0.9, searched ? 0.06 : 0.5 + 0.12 * Math.sin(t * 3)),
    };
};

// The lever that turns the Foreman's belts: a red arrow while they run his way, a green one once it is pulled.
BUILDERS.beltLever = (body) => {
    const model = BUILDERS.drainLever(body);
    const paint = lambert(0xd8a020);
    [-0.3, 0, 0.3].forEach((x) => part(body, new THREE.BoxGeometry(0.12, 0.13, 0.72), paint, x, 0.06, 0)); // hazard stripes
    return model;
};

// A small brick forge: dead coals, or a fire with sparks.
BUILDERS.coldForge = (body) => {
    const brick = lambert(0x6a3a2c);
    const iron = lambert(0x34343a, { metalness: 0.85, roughness: 0.55 });
    part(body, new THREE.BoxGeometry(1.3, 0.75, 1.3), brick, 0, 0.375, 0);
    [-1, 1].forEach((side) => {
        part(body, new THREE.BoxGeometry(0.12, 0.2, 1.3), iron, side * 0.6, 0.83, 0);
        part(body, new THREE.BoxGeometry(1.3, 0.2, 0.12), iron, 0, 0.83, side * 0.6);
    });
    const coals = lambert(0x241c1a);
    for (let k = 0; k < 9; k++) part(body, new THREE.IcosahedronGeometry(0.2, 0), coals, ((k % 3) - 1) * 0.32, 0.78, (Math.floor(k / 3) - 1) * 0.32).rotation.set(k, k * 2, 0);
    const flames = Array.from({ length: 6 }, (_, k) => part(body, new THREE.ConeGeometry(0.17, 0.75, 7).translate(0, 0.37, 0),
        new THREE.MeshBasicMaterial({ color: k % 2 ? 0xffc040 : 0xff6a18, transparent: true, opacity: 0.85 }), Math.cos(k * 2.4) * 0.28, 0.82, Math.sin(k * 2.4) * 0.28));
    let lit = false;
    return {
        height: 1.7,
        weapon: null,
        setLid: (value) => (lit = value),
        idle: (t) => {
            coals.emissive.setHex(lit ? 0xd04010 : 0x000000);
            flames.forEach((flame, k) => {
                flame.visible = lit;
                flame.scale.y = 0.8 + 0.4 * Math.sin(t * 12 + k * 2);
            });
        },
    };
};

// One of Bertha's vents: a grating that leaks steam, or one with an iron plug in it.
BUILDERS.steamVent = (body) => {
    const brass = lambert(0xa87c34, { metalness: 0.85, roughness: 0.55 });
    part(body, new THREE.CylinderGeometry(0.55, 0.62, 0.3, 16), lambert(0x44464c), 0, 0.15, 0);
    part(body, new THREE.TorusGeometry(0.5, 0.07, 8, 20).rotateX(Math.PI / 2), brass, 0, 0.31, 0);
    [-0.24, 0, 0.24].forEach((x) => part(body, new THREE.BoxGeometry(0.07, 0.05, 0.86), brass, x, 0.31, 0));
    const plug = joint(body, 0, 0.3, 0);
    part(plug, new THREE.CylinderGeometry(0.4, 0.44, 0.26, 12), lambert(0x6a6c74), 0, 0.13, 0);
    part(plug, new THREE.TorusGeometry(0.15, 0.04, 6, 12), brass, 0, 0.36, 0);
    const puffs = Array.from({ length: 5 }, () => part(body, new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: 0xe8f0f4, transparent: true, opacity: 0.4, depthWrite: false })));
    let plugged = false;
    return {
        height: 1.3,
        weapon: null,
        setLid: (value) => (plugged = value),
        idle: (t) => {
            plug.visible = plugged;
            puffs.forEach((puff, k) => {
                const rise = (t * 0.6 + k / 5) % 1;
                puff.visible = !plugged;
                puff.position.set(Math.sin(k * 2.4 + t) * 0.12, 0.35 + rise * 1.3, Math.cos(k * 2.4 + t) * 0.12);
                puff.scale.setScalar(0.5 + rise);
                puff.material.opacity = 0.4 * (1 - rise);
            });
        },
    };
};

// The Unfinished: an iron statue 2.4 m tall, with a hammer, square shoulders and no face.
BUILDERS.unfinished = (body) => {
    const iron = () => phong({ metalness: 0.85, color: 0x5a5e66, shininess: 40, specular: 0x8a8e96 });
    const rough = iron();
    const legs = [-1, 1].map((side) => {
        const hip = joint(body, side * 0.27, 0.95, 0);
        part(hip, new THREE.BoxGeometry(0.36, 0.9, 0.42), rough, 0, -0.43, 0);
        part(hip, new THREE.BoxGeometry(0.42, 0.16, 0.62), rough, 0, -0.87, 0.06);
        return hip;
    });
    part(body, new THREE.BoxGeometry(0.84, 0.36, 0.5), rough, 0, 1.05, 0);
    const chest = joint(body, 0, 1.2, 0);
    part(chest, new THREE.CylinderGeometry(0.62, 0.44, 0.85, 6), rough, 0, 0.4, 0).scale.z = 0.72;
    part(chest, new THREE.BoxGeometry(0.2, 0.34, 0.1), rough, 0.18, 0.45, 0.42).rotation.z = 0.5; // a casting seam nobody filed off
    part(chest, new THREE.CylinderGeometry(0.13, 0.16, 0.2, 8), rough, 0, 0.9, 0);
    part(chest, new THREE.CylinderGeometry(0.23, 0.2, 0.42, 10), rough, 0, 1.14, 0); // the head: a blank
    part(chest, new THREE.BoxGeometry(0.1, 0.12, 0.05), glow(0xff8a30), 0, 1.16, 0.2); // the one thing in it
    const arms = [-1, 1].map((side) => {
        const shoulder = joint(chest, side * 0.68, 0.72, 0);
        part(shoulder, new THREE.IcosahedronGeometry(0.25, 0), rough);
        part(shoulder, new THREE.BoxGeometry(0.24, 0.8, 0.26), rough, 0, -0.42, 0);
        part(shoulder, new THREE.BoxGeometry(0.28, 0.24, 0.3), rough, 0, -0.88, 0.02);
        return shoulder;
    });
    part(arms[1], new THREE.CylinderGeometry(0.045, 0.045, 1.1, 8).rotateX(Math.PI / 2), lambert(0x4a3018), 0, -0.9, 0.35);
    part(arms[1], new THREE.BoxGeometry(0.5, 0.32, 0.3), iron(), 0, -0.9, 0.88);
    return {
        height: 2.6,
        weapon: arms[1],
        idle: (t, b, walk = 0) => {
            legs.forEach((leg, n) => (leg.rotation.x = Math.sin(t * 6 + n * Math.PI) * 0.45 * walk));
            arms[0].rotation.x = Math.sin(t * 6) * 0.35 * walk;
            chest.rotation.y = Math.sin(t * 0.7) * 0.05;
        },
    };
};

// Brass Bertha: a beetle the size of a cart, under a riveted shell with a funnel on it. Without the
// shell she is a boiler on six legs.
BUILDERS.brassBertha = (body) => {
    const brass = phong({ metalness: 0.85, color: 0xc08a34, shininess: 90, specular: 0xffe0a0 });
    const dark = phong({ color: 0x4a4440, shininess: 40, specular: 0x8a8480 });
    const boiler = part(body, new THREE.CapsuleGeometry(0.42, 0.9, 6, 14).rotateX(Math.PI / 2), dark, 0, 0.72, -0.1);
    const core = [-0.4, 0, 0.4].map((z) => part(body, new THREE.TorusGeometry(0.43, 0.035, 6, 18), glow(0xff7a20), 0, 0.72, z - 0.1)); // the fire inside
    const legs = [-1, 1].flatMap((side) => [-0.6, 0, 0.6].map((z, n) => {
        const hip = joint(body, side * 0.42, 0.62, z);
        const thigh = part(hip, new THREE.CylinderGeometry(0.06, 0.05, 0.62, 8), brass, side * 0.26, 0.04, 0);
        thigh.rotation.z = side * -1.25;
        const shin = part(hip, new THREE.CylinderGeometry(0.05, 0.025, 0.72, 8), dark, side * 0.62, -0.26, 0);
        shin.rotation.z = side * 0.25;
        return { hip, phase: n * 2 + (side > 0 ? Math.PI : 0) };
    }));
    const shell = joint(body, 0, 0.72, -0.15);
    [-1, 1].forEach((side) => part(shell, new THREE.SphereGeometry(0.86, 18, 12, side > 0 ? -Math.PI / 2 : Math.PI / 2, Math.PI, 0, Math.PI / 2).scale(0.9, 0.85, 1.25), brass, side * 0.03, 0.02, 0));
    for (let k = 0; k < 10; k++) part(shell, new THREE.SphereGeometry(0.045, 6, 5), dark, Math.cos((k / 10) * Math.PI * 2) * 0.72, 0.2, Math.sin((k / 10) * Math.PI * 2) * 1.0);
    part(shell, new THREE.CylinderGeometry(0.16, 0.12, 0.55, 12), dark, 0, 0.95, -0.35); // the funnel
    const puffs = [0, 1, 2].map(() => part(shell, new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshBasicMaterial({ color: 0xd8dce0, transparent: true, opacity: 0.4, depthWrite: false })));
    const head = joint(body, 0, 0.68, 0.95);
    part(head, new THREE.SphereGeometry(0.34, 14, 10), brass);
    [-1, 1].forEach((side) => {
        part(head, new THREE.SphereGeometry(0.09, 10, 8), glow(0xffb040), side * 0.2, 0.14, 0.24);
        const jaw = part(head, new THREE.ConeGeometry(0.08, 0.5, 6).rotateX(Math.PI / 2), dark, side * 0.17, -0.12, 0.45);
        jaw.rotation.y = side * -0.3;
    });
    return {
        height: 1.9,
        weapon: head,
        setBare: (bare) => (shell.visible = !bare),
        idle: (t, b, walk = 0) => {
            for (const { hip, phase } of legs) hip.rotation.y = Math.sin(t * 14 + phase) * 0.4 * walk;
            boiler.scale.setScalar(1 + Math.sin(t * 5) * 0.015);
            for (const ring of core) ring.material.color.setHSL(0.06, 1, 0.45 + 0.12 * Math.sin(t * 5));
            puffs.forEach((puff, k) => {
                const rise = (t * 0.7 + k / 3) % 1;
                puff.position.set(0, 1.25 + rise * 0.9, -0.35 - rise * 0.3);
                puff.scale.setScalar(0.6 + rise);
                puff.material.opacity = 0.4 * (1 - rise);
            });
        },
    };
};

// A heap of crumbs from somebody's enormous sandwich, for Queen Quota's workers to carry off.
const crumbMaterials = () => [0xd8b070, 0xa87838, 0xf0dca8].map((color) => lambert(color));
BUILDERS.crumbPile = (body) => {
    const colors = crumbMaterials();
    const heap = joint(body, 0, 0, 0);
    for (let k = 0; k < 26; k++) {
        const out = Math.sqrt(k / 26) * 0.75;
        const lump = part(heap, new THREE.DodecahedronGeometry(0.13 + (k % 4) * 0.035, 0), colors[k % 3], Math.cos(k * 2.4) * out, 0.1 + (0.75 - out) * 0.75, Math.sin(k * 2.4) * out);
        lump.rotation.set(k, k * 2, 0);
    }
    const dust = part(body, new THREE.CircleGeometry(0.6, 12).rotateX(-Math.PI / 2), lambert(0x8a6a40), 0, 0.03, 0);
    let gone = false;
    return {
        height: 1.1,
        weapon: null,
        setLid: (value) => (gone = value),
        idle: () => {
            heap.visible = !gone;
            dust.visible = gone;
        },
    };
};

// Mother Mildew: a heap of yellow mold taller than a man, with folds, fruiting stalks and a slow, wet mouth.
BUILDERS.motherMildew = (body) => {
    const flesh = phong({ color: 0xc8a830, shininess: 25, specular: 0x6a5a20 });
    const pale = lambert(0xe8d878);
    const dark = lambert(0x5a4818);
    const lumps = Array.from({ length: 15 }, (_, k) => {
        const ring = k < 8 ? 0 : k < 13 ? 1 : 2;
        const angle = k * 2.4;
        const out = [0.72, 0.42, 0.1][ring];
        const lump = part(body, new THREE.SphereGeometry([0.5, 0.46, 0.44][ring], 14, 10), flesh, Math.cos(angle) * out, [0.35, 0.95, 1.5][ring], Math.sin(angle) * out);
        lump.scale.y = 0.8;
        return lump;
    });
    const stalks = Array.from({ length: 11 }, (_, k) => {
        const angle = k * 2.1 + 0.4;
        const stalk = joint(body, Math.cos(angle) * (0.75 - (k % 3) * 0.22), 0.65 + (k % 3) * 0.55, Math.sin(angle) * (0.75 - (k % 3) * 0.22));
        stalk.rotation.set(Math.sin(angle) * 0.6, 0, -Math.cos(angle) * 0.6);
        part(stalk, new THREE.CylinderGeometry(0.025, 0.045, 0.5, 6), pale, 0, 0.25, 0);
        part(stalk, new THREE.SphereGeometry(0.1, 10, 7), pale, 0, 0.52, 0);
        return stalk;
    });
    const face = joint(body, 0, 1.15, 0.72);
    const mouth = part(face, new THREE.SphereGeometry(0.3, 14, 10), dark, 0, -0.12, 0.02);
    mouth.scale.set(1.2, 0.6, 0.5);
    [-1, 1].forEach((side) => part(face, new THREE.SphereGeometry(0.075, 10, 8), glow(0xff7a20), side * 0.24, 0.24, 0.08));
    return {
        height: 2.3,
        weapon: face,
        idle: (t) => {
            lumps.forEach((lump, k) => lump.scale.set(1 + 0.05 * Math.sin(t * 1.5 + k), 0.8 + 0.06 * Math.sin(t * 1.5 + k + 1), 1 + 0.05 * Math.sin(t * 1.5 + k)));
            stalks.forEach((stalk, k) => (stalk.rotation.y = 0.25 * Math.sin(t * 1.2 + k)));
            mouth.scale.y = 0.45 + 0.2 * Math.sin(t * 1.1);
        },
    };
};

// One of the knots she feeds through: roots as thick as an arm around a glowing bulb, or a cut stump.
BUILDERS.rootKnot = (body) => {
    const bark = lambert(0x6a5228);
    const roots = Array.from({ length: 7 }, (_, k) => {
        const arm = joint(body, 0, 0.12, 0);
        arm.rotation.y = k * 0.9;
        const arch = part(arm, new THREE.TorusGeometry(0.34, 0.085, 7, 12, Math.PI), bark, 0.38, 0, 0);
        arch.scale.y = 1 + (k % 3) * 0.35;
        return arch;
    });
    const bulb = part(body, new THREE.SphereGeometry(0.34, 14, 10), matte({ color: 0xe0c848, emissive: 0x806010 }), 0, 0.62, 0);
    let cut = false;
    return {
        height: 1.2,
        weapon: null,
        setLid: (value) => (cut = value),
        idle: (t) => {
            bulb.scale.setScalar(cut ? 0.35 : 1 + 0.1 * Math.sin(t * 3));
            bulb.position.y = cut ? 0.12 : 0.62;
            bulb.material.emissive.setHex(cut ? 0x000000 : 0x806010);
            bulb.material.color.setHex(cut ? 0x4a3a20 : 0xe0c848);
            for (const arch of roots) arch.rotation.z = cut ? -0.9 : 0;
        },
    };
};

// The Foreman's hard hat, to sit on a head of about 0.3 m.
function createHardHat() {
    const yellow = phong({ color: 0xf0b818, shininess: 60 });
    const hat = new THREE.Group();
    part(hat, new THREE.SphereGeometry(0.2, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), yellow);
    part(hat, new THREE.CylinderGeometry(0.25, 0.25, 0.02, 18), yellow, 0, 0, 0.03);
    part(hat, new THREE.BoxGeometry(0.05, 0.05, 0.36), yellow, 0, 0.18, 0);
    return hat;
}

// The Ringmaster's top hat, and the Croupier's green eyeshade.
function createTopHat() {
    const silk = phong({ color: 0x1a1418, shininess: 70, specular: 0x6a6470 });
    const hat = new THREE.Group();
    part(hat, new THREE.CylinderGeometry(0.3, 0.3, 0.02, 20), silk);
    part(hat, new THREE.CylinderGeometry(0.2, 0.17, 0.34, 18), silk, 0, 0.17, 0);
    part(hat, new THREE.CylinderGeometry(0.178, 0.174, 0.06, 18), lambert(0xc02030), 0, 0.05, 0);
    return hat;
}
function createVisor() {
    const hat = new THREE.Group();
    part(hat, new THREE.TorusGeometry(0.15, 0.022, 6, 20).rotateX(Math.PI / 2), lambert(0x203028));
    part(hat, new THREE.CylinderGeometry(0.25, 0.25, 0.012, 18, 1, false, -Math.PI / 2, Math.PI), phong({ color: 0x28b060, transparent: true, opacity: 0.75, side: THREE.DoubleSide }), 0, 0, 0.03);
    return hat;
}
// The Warden's peaked cap.
function createPeakedCap() {
    const navy = phong({ color: 0x1c2848, shininess: 40 });
    const brass = phong({ metalness: 0.85, color: 0xe0b040, shininess: 90, emissive: 0x4a3208 });
    const hat = new THREE.Group();
    part(hat, new THREE.CylinderGeometry(0.29, 0.19, 0.12, 20), navy, 0, 0.12, 0);
    part(hat, new THREE.CylinderGeometry(0.195, 0.195, 0.07, 20), brass, 0, 0.04, 0);
    part(hat, new THREE.CylinderGeometry(0.24, 0.24, 0.02, 20, 1, false, -Math.PI / 2, Math.PI), phong({ color: 0x101014, shininess: 120 }), 0, 0.01, 0.05);
    part(hat, new THREE.OctahedronGeometry(0.06), brass, 0, 0.13, 0.24);
    return hat;
}

const HATS = { hard: createHardHat, top: createTopHat, visor: createVisor, cap: createPeakedCap };

// The Understudy where there is no hero to copy (the monster gallery): a faceless figure of silvered glass.
BUILDERS.understudy = (body) => {
    const glass = phong({ color: 0x9ab8d8, shininess: 160, specular: 0xffffff });
    const legs = [-1, 1].map((side) => {
        const hip = joint(body, side * 0.12, 0.88, 0);
        part(hip, new THREE.CapsuleGeometry(0.09, 0.66, 4, 10), glass, 0, -0.42, 0);
        return hip;
    });
    part(body, new THREE.CapsuleGeometry(0.2, 0.42, 6, 14), glass, 0, 1.18, 0);
    part(body, new THREE.SphereGeometry(0.15, 16, 12), glass, 0, 1.68, 0);
    const arms = [-1, 1].map((side) => {
        const shoulder = joint(body, side * 0.28, 1.4, 0);
        part(shoulder, new THREE.CapsuleGeometry(0.065, 0.56, 4, 8), glass, 0, -0.32, 0);
        return shoulder;
    });
    part(arms[1], new THREE.BoxGeometry(0.06, 0.02, 0.9), glass, 0, -0.66, 0.4);
    return {
        height: 1.85,
        weapon: arms[1],
        idle: (t, b, walk = 0) => {
            legs.forEach((leg, n) => (leg.rotation.x = Math.sin(t * 9 + n * Math.PI) * 0.6 * walk));
            arms[0].rotation.x = Math.sin(t * 9) * 0.5 * walk;
        },
    };
};

/** A hero (createWarrior's) dressed as a monster: the same moves, in the colors of a mirror. */
export function createDouble(warrior) {
    const { group } = warrior;
    const lights = [];
    const materials = [];
    group.traverse((o) => {
        if (o.isLight) lights.push(o);
        if (!o.isMesh || !o.material.color || o.material.isMeshBasicMaterial || o.material.isShaderMaterial) return;
        o.material = o.material.clone();
        o.material.color.lerp(new THREE.Color(0x86a8d8), 0.65);
        if (o.material.emissive) materials.push(o.material);
    });
    for (const light of lights) light.removeFromParent(); // more lights would recompile every shader in the scene
    const { bar, set: setBar } = healthBar(group, 2.1);
    const glowing = (r, g, b) => { for (const m of materials) m.emissive.setRGB(r, g, b); };
    let heat = 0;
    let gone = -1;
    return {
        group,
        update: (dt, camera, moving) => {
            warrior.update(dt, moving);
            if (heat > 0) glowing(0.35 * heat, 0.08 * heat, 0.05 * heat);
            else if (gone < 0) glowing(0.03, 0.06, 0.12);
            if (gone >= 0) {
                gone += dt;
                bar.visible = false;
                group.scale.setScalar(Math.max(0.01, 1 - Math.max(0, gone - 1.2) * 2));
            }
            bar.quaternion.setFromAxisAngle(UP, -group.rotation.y).multiply(camera.quaternion);
        },
        attack: () => warrior.attack(),
        hurt: (hpFraction) => {
            setBar(hpFraction);
            if (hpFraction < 1) warrior.hurt();
        },
        die: () => {
            gone = 0;
            heat = 0;
            warrior.die();
        },
        isGone: () => gone >= 1.7,
        setHeat: (value) => (heat = value),
    };
}

// A piece of scenery that hides you from every side: a three-sided tower on wheels, with another
// place painted on each face, as theaters used to turn them between the acts.
function paintedFlat(body) {
    const wood = lambert(0x7a5838);
    const HALF = 0.8;
    const TALL = 2.5;
    const scenes = [
        { sky: 0x78b8e0, land: 0x4a8a3c, far: 0x2e6034 }, // a meadow and its hills
        { sky: 0xe89a60, land: 0xa8643c, far: 0x7a4030 }, // a desert at sunset
        { sky: 0x2c3468, land: 0x565a78, far: 0x3c4060 }, // a city at night
    ];
    scenes.forEach(({ sky, land, far }, n) => {
        const side = joint(body, 0, 0, 0);
        side.rotation.y = (n * Math.PI * 2) / 3;
        const face = joint(side, 0, 0.2, 0.46);
        part(face, new THREE.BoxGeometry(HALF * 2, TALL, 0.05), lambert(sky), 0, TALL / 2, 0);
        part(face, new THREE.BoxGeometry(HALF * 2, 0.7, 0.03), lambert(land), 0, 0.35, 0.03);
        [-0.45, 0.05, 0.5].forEach((x, k) => part(face, new THREE.ConeGeometry(0.34, 0.9 + (k % 2) * 0.35, n === 2 ? 4 : 3), lambert(far), x, 1, 0.02).scale.set(1, 1, 0.08));
        part(face, new THREE.CircleGeometry(0.17, 18), new THREE.MeshBasicMaterial({ color: n === 2 ? 0xf0f0e0 : 0xffe080 }), 0.42, TALL - 0.45, 0.032);
        for (const y of [0, TALL]) part(face, new THREE.BoxGeometry(HALF * 2 + 0.08, 0.09, 0.12), wood, 0, y, 0);
        for (const x of [-HALF, HALF]) part(face, new THREE.BoxGeometry(0.09, TALL, 0.12), wood, x, TALL / 2, 0);
        part(side, new THREE.SphereGeometry(0.1, 10, 8), lambert(0x202024), 0, 0.1, -0.7);
    });
    part(body, new THREE.CylinderGeometry(0.92, 0.92, 0.05, 3).rotateY(Math.PI), wood, 0, 0.2 + TALL, 0);
}
BUILDERS.sceneryFlat = (body) => {
    paintedFlat(body);
    return { height: 2.8, weapon: null, idle: () => {} };
};

// The Eye in the Rafters: a wet white eye as big as a cart, slung from chains, with a brass-ringed lid.
BUILDERS.eyeInTheRafters = (body) => {
    const eye = joint(body, 0, 2.05, 0);
    const R = 0.95;
    part(eye, new THREE.SphereGeometry(R, 32, 24), phong({ color: 0xf0ece4, shininess: 110, specular: 0xffffff }));
    const iris = phong({ color: 0x38c8e8, emissive: 0x106080, shininess: 90 });
    part(eye, new THREE.SphereGeometry(0.46, 24, 16), iris, 0, 0, R * 0.72).scale.z = 0.7;
    part(eye, new THREE.SphereGeometry(0.22, 18, 12), new THREE.MeshBasicMaterial({ color: 0x050508 }), 0, 0, R * 0.98).scale.z = 0.5;
    const vein = lambert(0xc03040);
    for (let k = 0; k < 9; k++) {
        const string = part(eye, new THREE.TorusGeometry(R * 1.002, 0.012, 5, 14, 0.7), vein);
        string.rotation.set(k * 1.3, Math.PI / 2 + k * 0.7, k * 2.1);
    }
    const skin = phong({ color: 0x8a5a78, shininess: 30, side: THREE.DoubleSide });
    const lids = [1, -1].map((side) => {
        const lid = joint(eye, 0, 0, 0);
        part(lid, new THREE.SphereGeometry(R * 1.05, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), skin).scale.y = side;
        return lid;
    });
    const iron = lambert(0x3a3a40, { metalness: 0.85, roughness: 0.55 });
    for (const x of [-0.5, 0.5]) for (let k = 0; k < 9; k++) part(eye, new THREE.TorusGeometry(0.09, 0.025, 6, 10), iron, x, 0.9 + k * 0.15, 0).rotation.y = (k % 2) * (Math.PI / 2);
    let shut = 1;
    let shutting = true;
    return {
        height: 3.4,
        weapon: null,
        setLid: (value) => (shutting = value),
        idle: (t) => {
            shut += ((shutting ? 1 : 0) - shut) * 0.15;
            lids[0].rotation.x = -1.15 + shut * 1.1; // rolled back over the top, or down over the iris
            lids[1].rotation.x = 1.15 - shut * 1.1;
            eye.position.y = 2.05 + Math.sin(t * 1.1) * 0.1;
        },
    };
};

// One of the Ringmaster's cages: iron bars on a painted cart, with a haunch of meat on the door.
BUILDERS.beastCage = (body) => {
    const iron = lambert(0x4a4c52, { metalness: 0.85, roughness: 0.55 });
    const red = lambert(0xa82028);
    const gold = lambert(0xd8a830, { metalness: 0.85, roughness: 0.55 });
    part(body, new THREE.BoxGeometry(1.5, 0.22, 1.5), red, 0, 0.22, 0);
    part(body, new THREE.BoxGeometry(1.6, 0.2, 1.6), red, 0, 1.75, 0);
    for (const y of [0.36, 1.62]) part(body, new THREE.BoxGeometry(1.56, 0.05, 1.56), gold, 0, y, 0);
    for (let k = 0; k < 24; k++) {
        const along = -0.68 + (k % 6) * 0.272;
        const [x, z] = [[along, 0.68], [along, -0.68], [0.68, along], [-0.68, along]][Math.floor(k / 6)];
        part(body, new THREE.CylinderGeometry(0.028, 0.028, 1.3, 6), iron, x, 1, z);
    }
    [-0.6, 0.6].forEach((x) => [-0.6, 0.6].forEach((z) => part(body, new THREE.CylinderGeometry(0.16, 0.16, 0.1, 12).rotateZ(Math.PI / 2), gold, x, 0.14, z)));
    const meat = createHaunch();
    meat.position.set(0, 1.05, 0.85);
    meat.rotation.x = Math.PI / 2;
    body.add(meat);
    return { height: 2, weapon: null, setLid: (taken) => (meat.visible = !taken), idle: (t) => (meat.rotation.z = Math.sin(t * 2) * 0.12) };
};

// ---- Creatures from the Dungeon Crawler Carl books ----

Object.assign(BUILDERS, {
    // Scatterer: a cockroach the size of a loaf of bread. The brood guardian is as long as a man's leg.
    scatterer: (body) => insect(body, { height: 0.14, length: 0.32, shell: 0x6a3a18, legs: 0x3a2010, shiny: 90, segments: 2 }),
    broodGuardian: (body) => insect(body, { height: 0.5, length: 1.1, shell: 0x4a2410, legs: 0x2a140a, shiny: 110, segments: 2 }),

    // Brindle grub: a fat, legless, streaky worm, a metre long, that hunches along.
    brindleGrub(body) {
        const colors = [0xd8c8a0, 0x9a7a50];
        const front = joint(body, 0, 0.2, 0.36);
        const rings = Array.from({ length: 7 }, (_, k) => {
            const radius = 0.2 - Math.abs(k - 3) * 0.022;
            const z = 0.42 - k * 0.14;
            const ring = part(k ? body : front, new THREE.SphereGeometry(radius, 12, 8), lambert(colors[k % 2]), 0, k ? radius : radius - 0.2, k ? z : z - 0.36);
            return { ring, y: ring.position.y };
        });
        part(front, new THREE.SphereGeometry(0.05, 8, 6), lambert(0x3a1a10), 0, -0.08, 0.18); // mouth
        [-1, 1].forEach((side) => part(front, new THREE.SphereGeometry(0.02, 6, 4), lambert(0x101010), side * 0.06, 0.02, 0.18));
        return {
            height: 0.45,
            weapon: front,
            idle: (t, _body, walk = 0) => {
                rings.forEach(({ ring, y }, k) => (ring.position.y = y + Math.max(0, Math.sin(t * 5 - k * 0.9)) * (0.015 + 0.09 * walk)));
            },
        };
    },

    // Danger dingo: a mastiff-sized black dog, its face painted dead white with black round the eyes.
    dangerDingo(body) {
        const s = 0.85;
        const model = quadruped(body, { shoulder: s, length: 1.25, fur: 0x1c1a1c, belly: 0x3a3638, snout: 0.45, eyes: 0xff3020 });
        part(model.weapon, new THREE.SphereGeometry(s * 0.165, 12, 10), lambert(0xf0f0f0), 0, s * 0.03, s * 0.125);
        [-1, 1].forEach((side) => {
            part(model.weapon, new THREE.SphereGeometry(s * 0.05, 8, 6), lambert(0x080808), side * s * 0.075, s * 0.07, s * 0.25);
            part(model.weapon, new THREE.SphereGeometry(s * 0.02, 6, 4), glow(0xff3020), side * s * 0.075, s * 0.07, s * 0.298);
        });
        return model;
    },

    // Bad llama: as big as a horse, shaggy, with a long upright neck and lava dribbling from its lips.
    badLlama(body) {
        const s = 1.2;
        const wool = lambert(0xc8b090);
        const model = quadruped(body, { shoulder: s, length: 1.4, fur: 0xc8b090, belly: 0xe0d0b4, snout: 0.22, tail: 0.2, eyes: 0xff5010 });
        part(body, new THREE.SphereGeometry(s * 0.3, 12, 10), wool, 0, s * 0.8, 0).scale.set(1, 0.85, 1.7); // its fleece
        const lift = 0.6; // the neck: it carries the head this far above the shoulders
        part(body, new THREE.CapsuleGeometry(s * 0.11, lift, 4, 10), wool, 0, s * 0.92 + lift / 2, 0.6);
        model.weapon.position.y += lift;
        part(model.weapon, new THREE.SphereGeometry(s * 0.05, 8, 6), glow(0xff6a10), 0, -s * 0.06, s * 0.36);
        model.height += lift;
        return model;
    },

    // Mind horror: a brain that drifts at head height, trailing tentacles like a jellyfish.
    mindHorror(body) {
        const brain = joint(body, 0, 1.4, 0);
        const tissue = lambert(0xd890b8, { emissive: 0x2a0820 });
        [-1, 1].forEach((side) => {
            part(brain, new THREE.SphereGeometry(0.26, 16, 12), tissue, side * 0.1, 0, 0).scale.set(0.75, 0.85, 1.15);
            for (let k = 0; k < 4; k++) { // the folds
                const fold = part(brain, new THREE.TorusGeometry(0.13, 0.03, 6, 14, Math.PI), tissue, side * 0.13, 0.12, -0.21 + k * 0.13);
                fold.rotation.z = -side * 0.4;
            }
        });
        const tentacles = Array.from({ length: 8 }, (_, k) => {
            const angle = (k / 8) * Math.PI * 2;
            const root = joint(brain, Math.cos(angle) * 0.15, -0.16, Math.sin(angle) * 0.18);
            part(root, new THREE.CylinderGeometry(0.022, 0.006, 0.75, 6), lambert(0xa05a90), 0, -0.36, 0);
            return root;
        });
        return {
            height: 1.8,
            weapon: null,
            idle: (t) => {
                brain.position.y = 1.4 + Math.sin(t * 1.3) * 0.1;
                brain.scale.setScalar(1 + Math.sin(t * 4) * 0.02);
                tentacles.forEach((root, k) => root.rotation.set(Math.sin(t * 1.8 + k) * 0.25, 0, Math.cos(t * 1.6 + k * 1.7) * 0.25));
            },
        };
    },

    // Literal fire ant: a red ant, half a metre tall, that is on fire.
    literalFireAnt(body) {
        const model = insect(body, { height: 0.45, length: 0.9, shell: 0xc02808, legs: 0x5a1408, shiny: 60 });
        const flames = Array.from({ length: 7 }, (_, k) => {
            const flame = part(body, new THREE.ConeGeometry(0.07, 0.3, 6).translate(0, 0.15, 0), new THREE.MeshBasicMaterial({ color: k % 2 ? 0xffc030 : 0xff6a10, transparent: true, opacity: 0.8 }),
                Math.sin(k * 2.4) * 0.1, 0.36, 0.36 - k * 0.13);
            return flame;
        });
        const idle = model.idle;
        model.idle = (t, b, walk) => {
            idle(t, b, walk);
            flames.forEach((flame, k) => flame.scale.set(1, 0.8 + Math.sin(t * 13 + k * 2.1) * 0.35, 1));
        };
        return model;
    },

    // Brindled vespa: a hornet as big as a man, hovering, with two grasping arms.
    brindledVespa(body) {
        const hornet = joint(body, 0, 1.3, 0);
        const dark = lambert(0x3a2412);
        const pale = lambert(0xd8a840);
        part(hornet, new THREE.SphereGeometry(0.2, 12, 10), dark); // thorax
        for (let k = 0; k < 5; k++) { // the striped abdomen hangs down behind
            part(hornet, new THREE.SphereGeometry(0.2 - Math.abs(k - 1) * 0.035, 12, 8), k % 2 ? dark : pale, 0, -0.12 - k * 0.12, -0.2 - k * 0.09);
        }
        part(hornet, new THREE.ConeGeometry(0.03, 0.22, 6), lambert(0x101010), 0, -0.78, -0.64).rotation.x = Math.PI - 0.5; // sting
        const head = joint(hornet, 0, 0.12, 0.2);
        part(head, new THREE.SphereGeometry(0.13, 12, 10), pale, 0, 0, 0.06);
        const arms = [-1, 1].map((side) => {
            part(head, new THREE.SphereGeometry(0.06, 8, 6), glow(0x301008), side * 0.09, 0.03, 0.12);
            part(head, new THREE.ConeGeometry(0.02, 0.1, 5).rotateX(Math.PI / 2), dark, side * 0.04, -0.08, 0.19);
            const shoulder = joint(hornet, side * 0.17, -0.02, 0.1);
            part(shoulder, new THREE.CapsuleGeometry(0.03, 0.4, 4, 6), dark, 0, -0.1, 0.2).rotation.x = -1.1;
            return shoulder;
        });
        const wings = [-1, 1].map((side) => {
            const root = joint(hornet, side * 0.1, 0.15, -0.05);
            const film = matte({ color: 0xf0e8d0, transparent: true, opacity: 0.5, side: THREE.DoubleSide });
            part(root, new THREE.PlaneGeometry(0.75, 0.25).translate(side * 0.38, 0, 0), film).rotation.x = -Math.PI / 2;
            return { root, side };
        });
        return {
            height: 1.7,
            weapon: head,
            idle: (t) => {
                for (const { root, side } of wings) root.rotation.z = side * Math.sin(t * 40) * 0.6;
                arms.forEach((arm, k) => (arm.rotation.x = Math.sin(t * 5 + k * 2) * 0.25));
                hornet.position.y = 1.3 + Math.sin(t * 3.4) * 0.1;
            },
        };
    },

    // Frenzied gerbil: all fluff, with a jaw far too big for it. Fist-sized in the books, but drawn as big
    // as a guinea pig and a half so a swarm can be seen from the camera's height.
    frenziedGerbil(body) {
        const s = 0.26;
        const model = quadruped(body, { shoulder: s, length: 0.33, fur: 0xd0a060, belly: 0xf4e8d0, snout: 0.2, ears: 'round', tail: 1.1, eyes: 0x201008 });
        const fluff = lambert(0xd0a060);
        part(body, new THREE.SphereGeometry(s * 0.34, 12, 10), fluff, 0, s * 0.74, -s * 0.05).scale.set(1, 0.95, 1.6);
        part(model.weapon, new THREE.SphereGeometry(s * 0.24, 12, 10), fluff, 0, 0, s * 0.08);
        [-1, 1].forEach((side) => part(model.weapon, new THREE.SphereGeometry(s * 0.045, 8, 6), lambert(0x100804), side * s * 0.13, s * 0.09, s * 0.27));
        const maw = joint(model.weapon, 0, -s * 0.12, s * 0.28);
        part(maw, new THREE.SphereGeometry(s * 0.2, 10, 8), lambert(0x801020)).scale.set(1, 0.9, 0.5);
        const teeth = [];
        for (let k = 0; k < 10; k++) {
            const angle = (k / 10) * Math.PI * 2;
            const tooth = part(maw, new THREE.ConeGeometry(s * 0.035, s * 0.13, 4), lambert(0xfffff0), Math.cos(angle) * s * 0.14, Math.sin(angle) * s * 0.12, s * 0.1);
            tooth.rotation.z = angle + Math.PI / 2; // points at the middle of the mouth
            teeth.push(tooth);
        }
        const idle = model.idle;
        model.idle = (t, b, walk) => {
            idle(t, b, walk);
            maw.scale.y = 0.6 + Math.abs(Math.sin(t * 11)) * 0.6; // gnashing
        };
        return model;
    },

    // Feral goose: a Canada goose, wings spread, coming at your face.
    feralGoose(body) {
        const k = 1.5;
        const model = flier(body, { span: k, hide: 0x14120f, wing: 0x5a4632, eyes: 0x14120f, beak: 0x14120f });
        const goose = model.weapon;
        const black = lambert(0x14120f);
        part(goose, new THREE.SphereGeometry(0.13 * k, 12, 10), lambert(0x7a6248), 0, 0, -0.06 * k).scale.set(1, 0.95, 1.7); // a heavy body
        part(goose, new THREE.SphereGeometry(0.1 * k, 10, 8), lambert(0xe8e4d8), 0, -0.05 * k, -0.12 * k).scale.set(0.9, 0.8, 1.6); // pale underneath
        part(goose, new THREE.CapsuleGeometry(0.035 * k, 0.3 * k, 4, 8), black, 0, 0.12 * k, 0.25 * k).rotation.x = 1.0; // neck
        const head = joint(goose, 0, 0.22 * k, 0.41 * k);
        part(head, new THREE.SphereGeometry(0.055 * k, 10, 8), black);
        part(head, new THREE.SphereGeometry(0.045 * k, 10, 8), lambert(0xf0f0e8), 0, -0.022 * k, 0.002 * k).scale.x = 1.25; // chin strap
        part(head, new THREE.ConeGeometry(0.025 * k, 0.09 * k, 6).rotateX(Math.PI / 2), black, 0, -0.005 * k, 0.08 * k);
        [-1, 1].forEach((side) => part(head, new THREE.SphereGeometry(0.01 * k, 6, 4), glow(0xff3020), side * 0.045 * k, 0.018 * k, 0.03 * k));
        return model;
    },
});

// The depth bands' own creatures (themed-monsters.js, and deep-models.js from the Foundry down).
Object.assign(BUILDERS, themedBuilders({ part, joint, lambert, glow, skeleton: BUILDERS.skeleton }), deepBuilders({ part, joint, lambert, glow, quadruped, insect, flier, blob }));

function createProceduralMonster(typeName) {
    const group = new THREE.Group(); // positioned and turned by the game
    const lunge = joint(group, 0, 0, 0); // pushed forward during attacks
    const body = joint(lunge, 0, 0, 0); // animated by the idle function
    const model = (BUILDERS[typeName] ?? BUILDERS.goblin)(body); // imps fall back to a goblin shape
    const weaponRest = model.weapon ? model.weapon.rotation.x : 0;

    // Health bar: a billboard above the head, shown once the monster is wounded.
    const bar = joint(group, 0, model.height + 0.25, 0);
    bar.visible = false;
    const barBack = part(bar, new THREE.PlaneGeometry(0.8, 0.09), new THREE.MeshBasicMaterial({ color: 0x400000 }));
    const barFill = part(
        bar,
        new THREE.PlaneGeometry(0.76, 0.06).translate(0.38, 0, 0),
        new THREE.MeshBasicMaterial({ color: 0x40d040 }),
        -0.38,
        0,
        0.001
    );
    barBack.renderOrder = barFill.renderOrder = 3;

    // Hit flash uses each material's emissive colour (per-monster materials, so only this one glows).
    const flashMaterials = [];
    body.traverse((o) => {
        if (o.isMesh && o.material.emissive) flashMaterials.push({ material: o.material, own: o.material.emissive.clone() });
    });

    let time = Math.random() * 10;
    let walk = 0;
    let attackTime = -1;
    let windup = 0.3;
    let hurtTime = -1;
    let deathTime = -1;
    let heat = 0; // 0 cold .. 1 glowing
    const STRIKE_SECONDS = 0.18;
    const HURT_SECONDS = 0.18;
    const DEATH_SECONDS = 0.7;

    function update(dt, camera, moving) {
        time += dt;
        if (deathTime < 0) model.idle(time, body, walk);

        walk += ((moving ? 1 : 0) - walk) * Math.min(1, dt * 12);
        lunge.position.y = Math.abs(Math.sin(time * 12)) * 0.06 * walk;

        // Attack: lean back and raise the weapon during the wind-up, then a quick forward strike.
        if (attackTime >= 0) {
            attackTime += dt;
            let arc;
            if (attackTime < windup) {
                arc = -0.35 * (attackTime / windup);
            } else {
                const p = Math.min((attackTime - windup) / STRIKE_SECONDS, 1);
                arc = -0.35 + 1.35 * Math.sin(Math.PI * p);
                if (p === 1) attackTime = -1;
            }
            if (attackTime < 0) arc = 0;
            lunge.position.z = arc * 0.45;
            if (model.weapon) model.weapon.rotation.x = weaponRest - arc * 1.4;
        }

        if (hurtTime >= 0) {
            hurtTime += dt;
            const strength = Math.max(0, 1 - hurtTime / HURT_SECONDS);
            for (const { material, own } of flashMaterials) material.emissive.copy(own).lerp(HURT_GLOW, strength); // and back to its own glow
            if (strength === 0) hurtTime = -1;
        }
        if (heat > 0 && hurtTime < 0) for (const { material } of flashMaterials) material.emissive.setRGB(0.6 * heat, 0.13 * heat, 0.01 * heat);

        if (deathTime >= 0) {
            deathTime += dt;
            const p = Math.min(deathTime / DEATH_SECONDS, 1);
            lunge.rotation.x = -p * (Math.PI / 2); // topple backwards
            lunge.position.y = -p * 0.4;
            group.scale.setScalar(1 - p * 0.6);
            bar.visible = false;
        }

        // Face the camera: the camera's rotation with the group's own turn undone.
        bar.quaternion.setFromAxisAngle(UP, -group.rotation.y).multiply(camera.quaternion);
    }

    return {
        group,
        update,
        attack: (windupSeconds) => {
            windup = windupSeconds;
            attackTime = 0;
        },
        hurt: (hpFraction) => {
            hurtTime = 0;
            bar.visible = hpFraction < 1;
            barFill.scale.x = Math.max(hpFraction, 0.001);
            barFill.material.color.setHSL(0.33 * hpFraction, 0.8, 0.45);
        },
        die: () => (deathTime = 0),
        isGone: () => deathTime >= DEATH_SECONDS,
        setRevealed: (revealed) => model.setRevealed?.(revealed),
        setLid: (shut) => model.setLid?.(shut),
        setBare: (bare) => model.setBare?.(bare),
        setHeat: (value) => {
            if (heat > 0 && value <= 0) for (const { material, own } of flashMaterials) material.emissive.copy(own);
            heat = value;
        },
    };
}

// ---- Rigged monsters ----

// Models are used at their authored size (the Puglin stands 0.93 m), with one deliberate exception:
// the troll boss is a giant, so the whole orc model, sword included, is scaled up uniformly to
// stand about 2.5 m (the orc is 1.85 m as authored, the hero 1.83 m). Nothing is stretched, so its
// proportions are the orc's own.
const RIGGED = {
    goblin: { path: 'bestiary/Puglin.glb' },
    imp: { path: 'bestiary/Imp.glb' }, // 1.68 m, with its own spiked mace
    // NetHack's kobold: the Puglin's small build, recoloured rust-red and scaly.
    kobold: { path: 'bestiary/Puglin.glb', tint: 0xc07050 },
    hillOrc: { path: 'fantasy-races/Orc_Female.glb', weapon: { path: 'fantasy-props/Sword_Bronze.gltf', bone: 'hand_r' } },
    // The ghoul: a human body, grey-green and gaunt-looking.
    ghoul: { path: 'base-characters/Superhero_Male_FullBody.gltf', tint: 0x8a9a80 },
    // Floors 5 and below. The ogre and rock troll are giants: the orc model, weapon included,
    // scaled up uniformly (like the troll boss), never stretched.
    leprechaun: { path: 'bestiary/Puglin.glb', tint: 0x80c060 },
    ogre: { path: 'fantasy-races/Orc_Male.glb', scale: 1.25, tint: 0xc8a070, weapon: { make: 'club', bone: 'hand_r' } },
    humanMummy: { path: 'base-characters/Superhero_Male_FullBody.gltf', tint: 0xd8cca8 },
    gargoyle: { path: 'bestiary/Imp.glb', stone: 0x7a7a80 }, // carved from stone
    rockTroll: { path: 'fantasy-races/Orc_Male.glb', scale: 1.3, tint: 0x9a9a88, weapon: { make: 'club', bone: 'hand_r' } },
    vampire: {
        path: 'base-characters/Superhero_Male_FullBody.gltf',
        head: 'SuperHero_Male',
        clothes: ['character-outfits/outfits/Male_Peasant.gltf', 'base-characters/hair/Hair_SimpleParted.gltf'],
        tint: 0xa894b0,
    },
    lich: {
        path: 'base-characters/Superhero_Male_FullBody.gltf',
        head: 'SuperHero_Male',
        clothes: ['character-outfits/outfits/Male_Ranger.gltf'], // hooded
        tint: 0x7a6a92,
    },
    // Tuskling knight: a stout pink-skinned orc with a sword.
    tusklingKnight: { path: 'fantasy-races/Orc_Male.glb', tint: 0xf0b0a0, weapon: { path: 'fantasy-props/Sword_Bronze.gltf', bone: 'hand_r' } },
    // The barrow wight: a hooded lord, grave-pale, with the sword he was buried with.
    barrowWight: {
        path: 'base-characters/Superhero_Male_FullBody.gltf',
        head: 'SuperHero_Male',
        clothes: ['character-outfits/outfits/Male_Ranger.gltf'],
        tint: 0x86a8b8,
        weapon: { path: 'fantasy-props/Sword_Bronze.gltf', bone: 'hand_r' },
    },
    // The human zombie: a villager in the clothes he was buried in, all of him the same grave-green.
    humanZombie: {
        path: 'base-characters/Superhero_Male_FullBody.gltf',
        head: 'SuperHero_Male',
        clothes: ['character-outfits/outfits/Male_Peasant.gltf'],
        stone: 0x98a57c,
    },
    // The drowned sailor: a man in work clothes, gone the green of pond water.
    drownedSailor: {
        path: 'base-characters/Superhero_Male_FullBody.gltf',
        head: 'SuperHero_Male',
        clothes: ['character-outfits/outfits/Male_Peasant.gltf', 'base-characters/hair/Hair_SimpleParted.gltf'],
        tint: 0x6aa898,
    },
    // The deep floors: your own reflection in silver, a stagehand in black, the turnkey, an old lag and an ice troll.
    reflection: {
        path: 'base-characters/Superhero_Male_FullBody.gltf',
        head: 'SuperHero_Male',
        clothes: ['character-outfits/outfits/Male_Ranger.gltf'],
        stone: 0xd8ecff,
        weapon: { path: 'fantasy-props/Sword_Bronze.gltf', bone: 'hand_r' },
    },
    stagehand: {
        path: 'base-characters/Superhero_Male_FullBody.gltf',
        head: 'SuperHero_Male',
        clothes: ['character-outfits/outfits/Male_Ranger.gltf'],
        tint: 0x2c2c36,
        weapon: { make: 'club', bone: 'hand_r' },
    },
    turnkey: { path: 'fantasy-races/Orc_Male.glb', scale: 1.1, tint: 0x90a0b8, weapon: { make: 'club', bone: 'hand_r' } },
    oldLag: {
        path: 'base-characters/Superhero_Male_FullBody.gltf',
        head: 'SuperHero_Male',
        clothes: ['character-outfits/outfits/Male_Peasant.gltf', 'base-characters/hair/Hair_Beard.gltf'],
        tint: 0xb8b8a8,
    },
    iceTroll: { path: 'fantasy-races/Orc_Male.glb', scale: 1.3, stone: 0x90ccf4, weapon: { make: 'club', bone: 'hand_r' } },
    troll: {
        path: 'fantasy-races/Orc_Male.glb',
        scale: 1.35,
        weapon: { path: 'fantasy-props/Sword_Bronze.gltf', bone: 'hand_r' },
    },
};
// Weapons for generated models of monsters whose built-in model has none from a kit (their
// primitive weapon is part of the primitive body).
const GENERATED_GEAR = {
    skeleton: { weapon: { path: 'fantasy-props/Sword_Bronze.gltf' } }, // its rusty sword
    tombGuard: { weapon: { path: 'fantasy-props/Sword_Bronze.gltf' } }, // still holding its sword
    // Floaters (the harness's floater body) are modelled on the floor; `float` lifts them (metres).
    floatingEye: { float: 0.85 },
    // The ball's middle (its Hips bone) is 1.35 m above the file's origin: 0.7 m more hangs it at 2.05 m,
    // as the built-in eye. Its chains run on up out of sight, so the health bar goes just over the ball.
    eyeInTheRafters: { float: 0.7, bar: 3.3, eyelids: { bone: 'Hips', radius: 0.95 } }, // its middle at about head height, as the built-in eye
    gasSpore: { float: 0.55 },
    flyingSkull: { float: 1.1 }, // a skull at head height
    windingSheet: { float: 0.05 }, // a shroud whose hem just clears the floor
    corpseCandle: { float: 0.25 },
    wailingShade: { float: 0.1 },
    staticGhost: { float: 0.1 },
    shardling: { float: 0.2 },
    lanternFish: { float: 0.3 },
    snowWisp: { float: 0.4 },
};
const SWORD_IMPACT = 0.45; // seconds into Sword_Attack when the blade comes down (measured from the hand's path)
const WALK_SPEED = 1.5; // m/s the Walk_Loop clip covers for a human-sized character
const JOG_SPEED = 3.4; // m/s for Jog_Fwd_Loop
const SQUARE = 2; // metres per grid square
const HURT_SECONDS = 0.18;
const TENTACLE_FLOAT = 0.35; // metres: how high a tentacled body's tips hang above the floor
const FLIGHT_HEIGHT = 1.5; // metres: where a winged monster's middle flies, about head height
const LIE_SECONDS = 1.6; // the body lies still this long after the death animation...
const SINK_SECONDS = 0.8; // ...then sinks into the floor

/** The files rigged monsters need, for preloading. */
const specPaths = (r) => [r.path, r.weapon?.path, ...(r.clothes ?? [])].filter(Boolean);
export const MONSTER_MODEL_PATHS = [...new Set([ANIMATION_LIBRARY, CHEST, ...Object.values(RIGGED).flatMap(specPaths)])];

// A rough wooden club for ogres and trolls: 0.9 m, grip at the origin, along +y.
function createClub() {
    const club = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.03, 0.9, 8).translate(0, 0.4, 0), lambert(0x5a3a1a));
    return club;
}

const HEALTH_BAR = 'health-bar';
function healthBar(group, height) {
    const bar = joint(group, 0, height + 0.25, 0);
    bar.name = HEALTH_BAR;
    bar.visible = false;
    const back = part(bar, new THREE.PlaneGeometry(0.8, 0.09), new THREE.MeshBasicMaterial({ color: 0x400000 }));
    const fill = part(
        bar,
        new THREE.PlaneGeometry(0.76, 0.06).translate(0.38, 0, 0),
        new THREE.MeshBasicMaterial({ color: 0x40d040 }),
        -0.38,
        0,
        0.001
    );
    back.renderOrder = fill.renderOrder = 3;
    return {
        bar,
        set(hpFraction) {
            bar.visible = hpFraction < 1;
            fill.scale.x = Math.max(hpFraction, 0.001);
            fill.material.color.setHSL(0.33 * hpFraction, 0.8, 0.45);
        },
    };
}

function createRiggedMonster(spec, stepSeconds) {
    const group = new THREE.Group();
    const body = getModel(spec.path);
    const scale = spec.scale ?? 1;
    body.scale.setScalar(scale);
    group.add(body);
    if (spec.clothes) {
        for (const path of spec.clothes) attachSkinned(body, path);
        trimToBones(body.getObjectByName(spec.head), ['Head', 'neck_01']); // the outfit supplies the rest
    }

    // Own copies of the materials so a hit flash only lights up this monster.
    const flashMaterials = [];
    body.traverse((o) => {
        if (!o.isMesh) return;
        o.material = [o.material].flat().map((m) => {
            const copy = m.clone();
            copy.userData.shared = false;
            if (spec.stone) {
                // Carved from stone: one flat grey, without the model's painted colours.
                copy.map = null;
                copy.color.set(spec.stone);
            } else if (spec.tint) copy.color.multiply(new THREE.Color(spec.tint));
            if (copy.emissive) flashMaterials.push(copy);
            return copy;
        });
        if (o.material.length === 1) o.material = o.material[0];
        o.frustumCulled = false; // skinned bounds don't follow the animation
    });

    if (spec.weapon) {
        const weapon = spec.weapon.make === 'club' ? createClub() : getModel(spec.weapon.path);
        // The sword's grip sits at its origin with the blade along +y; turn it to point out of the fist.
        // The sword's guard is at its origin with the blade along +y; the hand bone's +z points out of
        // the fist, so turn the blade onto it and slide the grip into the palm.
        weapon.rotation.set(Math.PI / 2, 0, 0);
        weapon.position.set(0, 0.08, 0.1);
        body.getObjectByName(spec.weapon.bone).add(weapon);
    }

    const height = new THREE.Box3().setFromObject(body).max.y;
    const { bar, set: setHealth } = healthBar(group, height);

    const clips = characterClips(spec.path);
    const mixer = new THREE.AnimationMixer(body);
    const idle = mixer.clipAction(clips.Idle_Loop);
    const pelvis = body.getObjectByName('pelvis').position.length() * scale; // hip height in metres
    const human = 0.917; // the animation mannequin's hip height (m)
    // Short legs take quicker steps: match the clip's ground speed to this monster's walking pace.
    const speed = SQUARE / stepSeconds;
    const fast = speed > JOG_SPEED * (pelvis / human) * 1.2;
    const walk = mixer.clipAction(fast ? clips.Jog_Fwd_Loop : clips.Walk_Loop);
    walk.timeScale = speed / ((fast ? JOG_SPEED : WALK_SPEED) * (pelvis / human));
    idle.time = Math.random() * clips.Idle_Loop.duration;
    for (const loop of [idle, walk]) loop.play();
    walk.setEffectiveWeight(0);

    let oneShot = null; // the attack, hit or death action currently playing over the loops
    function playOnce(clip, { timeScale = 1, clamp = false } = {}) {
        if (oneShot) oneShot.fadeOut(0.08);
        oneShot = mixer.clipAction(clip).reset();
        oneShot.setLoop(THREE.LoopOnce, 1);
        oneShot.clampWhenFinished = clamp;
        oneShot.timeScale = timeScale;
        oneShot.fadeIn(0.08).play();
        return oneShot;
    }
    mixer.addEventListener('finished', (e) => {
        if (e.action === oneShot && !dying) {
            oneShot.fadeOut(0.15);
            oneShot = null;
        }
    });

    let walking = 0;
    let striking = false;
    let hurtTime = -1;
    let dying = false;
    let deadTime = -1;
    const DEATH_SPEED = 1.3;
    const deathSeconds = clips.Death01.duration / DEATH_SPEED;

    function update(dt, camera, moving) {
        walking += ((moving ? 1 : 0) - walking) * Math.min(1, dt * 10);
        // The wind-up is slowed to the monster's telegraph time; after the impact the swing plays on at full speed.
        if (striking && oneShot && oneShot.time >= SWORD_IMPACT) {
            oneShot.timeScale = 1.8;
            striking = false;
        }
        // Walking off cuts short a swing's recovery or a flinch.
        if (moving && oneShot && !striking && !dying) {
            oneShot.fadeOut(0.15);
            oneShot = null;
        }
        mixer.update(dt);
        // The loops share whatever weight the one-shot action leaves over, read after the mixer has
        // advanced its fade (a just-started action reports full weight until then, which would leave
        // no animation at all for a frame and flash the bind pose).
        const free = oneShot ? 1 - oneShot.getEffectiveWeight() : 1;
        idle.setEffectiveWeight(dying ? 0 : free * (1 - walking));
        walk.setEffectiveWeight(dying ? 0 : free * walking);

        if (hurtTime >= 0) {
            hurtTime += dt;
            const strength = Math.max(0, 1 - hurtTime / HURT_SECONDS);
            for (const m of flashMaterials) m.emissive.setRGB(strength * 0.9, 0, 0);
            if (strength === 0) hurtTime = -1;
        }
        if (dying) {
            deadTime += dt;
            const sink = Math.max(0, deadTime - deathSeconds - LIE_SECONDS) / SINK_SECONDS;
            body.position.y = -Math.min(sink, 1) * 0.6 * scale;
        }
        bar.quaternion.setFromAxisAngle(UP, -group.rotation.y).multiply(camera.quaternion);
    }

    return {
        group,
        update,
        attack: (windupSeconds) => {
            if (dying) return;
            playOnce(clips.Sword_Attack, { timeScale: SWORD_IMPACT / windupSeconds });
            striking = true;
        },
        hurt: (hpFraction) => {
            hurtTime = 0;
            setHealth(hpFraction);
            if (!striking && !dying && hpFraction > 0) playOnce(clips.Hit_Chest, { timeScale: 1.4 });
        },
        die: () => {
            dying = true;
            striking = false;
            deadTime = 0;
            bar.visible = false;
            playOnce(clips.Death01, { timeScale: DEATH_SPEED, clamp: true });
        },
        isGone: () => dying && deadTime >= deathSeconds + LIE_SECONDS + SINK_SECONDS,
    };
}

// ---- Generated monsters (blender-harness) ----

// Two lids round a great eye, on the bone the ball moves with: rolled back over the top and under the
// bottom when open, met across the iris when shut (as the built-in Eye in the Rafters). Starts shut.
function fitEyelids(bone, radius) {
    const skin = phong({ color: 0x8a5a78, shininess: 30, side: THREE.DoubleSide });
    const lids = [1, -1].map((side) => {
        const lid = joint(bone, 0, 0, 0);
        part(lid, new THREE.SphereGeometry(radius * 1.06, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), skin).scale.y = side;
        return lid;
    });
    let shut = 1;
    let shutting = true;
    return {
        set: (value) => (shutting = value),
        update: () => {
            shut += ((shutting ? 1 : 0) - shut) * 0.15;
            lids[0].rotation.x = -1.15 + shut * 1.1;
            lids[1].rotation.x = 1.15 - shut * 1.1;
        },
    };
}

/**
 * A monster from a blender-harness GLB: its own Idle, Walk and Run clips, with the attack, flinch
 * and death added by turning bones (the harness makes no other clips). It keeps the weapon its
 * rigged stand-in carries (`spec`, from RIGGED, may be undefined), in its right hand.
 */
const _facing = new THREE.Quaternion();
function createGeneratedMonster(path, spec, stepSeconds) {
    const group = new THREE.Group();
    const fall = joint(group, 0, 0, 0); // tipped over and sunk when it dies
    const rig = createGeneratedRig(path);
    const { character, idle } = rig;
    fall.add(character);

    const flashMaterials = [];
    character.traverse((o) => {
        if (!o.isMesh) return;
        o.material = [o.material].flat().map((m) => {
            const copy = m.clone();
            copy.userData.shared = false;
            if (copy.emissive) flashMaterials.push({ material: copy, own: copy.emissive.clone() }); // its own glow (a lava or iris map) comes back after a flash
            return copy;
        });
        // Slimes, grubs and tentacled things are soft right through.
        if (rig.blob || rig.worm || rig.tentacled) for (const m of o.material) fleshy(m, 0xffb090, 0.2);
        if (o.material.length === 1) o.material = o.material[0];
        o.frustumCulled = false; // skinned bounds don't follow the animation
    });

    if (spec?.weapon && !rig.creature && !rig.insect && !rig.worm && !rig.tentacled && !rig.blob && !rig.mimic) {
        // Held out of the fist, pointing forward, placed in the rest pose (the bone's own axes
        // depend on which rigger made it). Giants keep their scaled-up weapon.
        const weapon = spec.weapon.make === 'club' ? createClub() : getModel(spec.weapon.path);
        weapon.scale.setScalar(spec.scale ?? 1);
        holdInHand(rig, 'Right', weapon, new THREE.Euler(Math.PI / 2 - 0.5, 0, 0), { clearGuard: true }); // forward and up
    }

    // A winged monster flies at head height, bobbing as it flaps.
    // A body with tentacles drifts a little above the floor, its tips hanging clear.
    // A floater hangs at its own height (its clips bob it about that height).
    const flight = rig.winged ? FLIGHT_HEIGHT - rig.height / 2 : rig.tentacled ? TENTACLE_FLOAT : spec?.float ?? 0;
    const { bar, set: setHealth } = healthBar(group, spec?.bar ?? rig.height + flight);
    // A great eye (the harness makes no moving parts on a floater): two lids of our own round the ball.
    const lids = spec?.eyelids ? fitEyelids(rig.bones[spec.eyelids.bone], spec.eyelids.radius) : null;
    let flown = Math.random() * 10;

    // Match the clips' ground speed to this monster's pace (time per square), so feet don't slide.
    const speed = SQUARE / stepSeconds;
    const walkSpeed = rig.walkSpeed ?? WALK_SPEED_PER_LEG * rig.hipHeight;
    const runSpeed = rig.runSpeed ?? RUN_SPEED_PER_LEG * rig.hipHeight;
    const fast = rig.run !== rig.walk && speed > walkSpeed * 1.6;
    const walk = fast ? rig.run : rig.walk;
    if (walk !== rig.walk) rig.walk.setEffectiveWeight(0);
    if (rig.run !== walk) rig.run.setEffectiveWeight(0);
    walk.timeScale = rig.winged ? 1 : Math.min(speed / (fast ? runSpeed : walkSpeed), 2.5); // Fly is in place
    if (rig.backwards) walk.timeScale *= -1; // it faces the other way from its skeleton, so its steps do too

    // A mimic is shut (Idle) until it is found out; then it opens once and waits open (Gape).
    let revealed = !rig.mimic;
    let rest = idle;
    let walking = 0;
    let swing = -1; // 0..1 wind-up, 1..2 blow, -1 idle
    let windup = 0.3;
    let hurtTime = -1;
    let flinch = -1;
    let deadTime = -1;
    let heat = 0; // 0 cold .. 1 glowing
    const BLOW_SECONDS = 0.45;
    const FLINCH_SECONDS = 0.3;
    const FALL_SECONDS = 0.6;

    function update(dt, camera, moving) {
        const dying = deadTime >= 0;
        walking += ((moving && !dying ? 1 : 0) - walking) * Math.min(1, dt * 10);
        if (!dying) {
            rig.pose(dt);
            // While a blob's Attack clip (or a mimic's Bite or Open) plays, it alone moves the body.
            const attacking = rig.attackAction?.isRunning() || rig.openAction?.isRunning() ? 1 : 0;
            rest.setEffectiveWeight((1 - walking) * (1 - attacking));
            walk.setEffectiveWeight(walking * (1 - attacking));
            if (swing >= 0) {
                swing += swing < 1 ? dt / windup : dt / BLOW_SECONDS;
                if (swing >= 2 || moving) swing = -1;
            }
            if (flinch >= 0) {
                flinch += dt / FLINCH_SECONDS;
                if (flinch >= 1) flinch = -1;
            }
            if (rig.blob || rig.mimic) {
                // its own Attack or Bite clip, started by attack()
            } else if (rig.scorpion) {
                // Eight legs and a sting: the tail stabs over the head while the claws snap.
                const sting = scorpionStingPose(swing);
                applyTurns(rig, sting.turns);
                character.position.z = sting.lunge * rig.height;
            } else if (rig.worm || rig.tentacled) {
                // A worm rears and strikes; tentacles draw back and whip forward.
                const strike = (rig.worm ? wormStrikePose : tentacleLashPose)(swing);
                applyTurns(rig, strike.turns);
                character.position.z = strike.lunge * rig.height;
            } else if (rig.insect) {
                // Six legs: the jaws open, then the head snaps down as the body lunges.
                const bite = insectBitePose(swing);
                applyTurns(rig, bite.turns);
                character.position.z = bite.lunge * rig.height;
            } else if (rig.creature) {
                // Four legs bite instead of swinging; the front legs are the arm bones.
                const bite = bitePose(swing);
                applyTurns(rig, bite.turns);
                character.position.z = bite.lunge * (rig.winged ? rig.height : rig.hipHeight);
            } else {
                applyTurns(rig, swingPose(swing));
            }
            applyTurns(rig, flinchPose(flinch));
            if (rig.tentacled) {
                flown += dt;
                fall.position.y = flight + Math.sin(flown * 2) * 0.06; // a slow bob
            }
            lids?.update();
            if (!rig.tentacled && !rig.winged) fall.position.y = flight; // a floater hangs at its height; its clips bob it
            if (rig.winged) {
                // Hover and bob; a bite swoops down toward the foe's head.
                flown += dt;
                const swoop = Math.max(0, character.position.z) / rig.height;
                fall.position.y = flight + Math.sin(flown * 5) * 0.05 - swoop * 0.4;
            }
        } else {
            // A biped topples backwards where it stood, a creature rolls onto its side, and a flier
            // drops out of the air onto its belly, wings spread; it lies still, then sinks into the floor.
            deadTime += dt;
            const p = Math.min(deadTime / FALL_SECONDS, 1);
            const fallen = (Math.PI / 2) * (1 - (1 - p) * (1 - p));
            if (rig.blob) fall.scale.y = 1 - 0.8 * (fallen / (Math.PI / 2)); // it slumps flat
            else if (rig.tentacled) fall.rotation.x = fallen * 0.3; // sags as it drops to the floor
            else if (rig.worm || rig.mimic) fall.rotation.z = fallen; // rolls (or tips) onto its side
            else if (rig.insect) fall.rotation.z = 2 * fallen; // an insect flips onto its back, legs in the air
            else if (rig.winged) fall.rotation.x = fallen;
            else if (rig.creature) fall.rotation.z = fallen;
            else fall.rotation.x = -fallen;
            const sink = Math.max(0, deadTime - FALL_SECONDS - LIE_SECONDS) / SINK_SECONDS;
            const lying = rig.insect ? (rig.height * (1 - Math.cos(2 * fallen))) / 2 : 0; // lifted so its back rests on the floor
            fall.position.y = flight * (1 - p * p) + lying - Math.min(sink, 1) * 0.5;
        }

        if (hurtTime >= 0) {
            hurtTime += dt;
            const strength = Math.max(0, 1 - hurtTime / HURT_SECONDS);
            for (const { material, own } of flashMaterials) material.emissive.copy(own).lerp(HURT_GLOW, strength);
            if (strength === 0) hurtTime = -1;
        }
        if (heat > 0 && hurtTime < 0) for (const { material } of flashMaterials) material.emissive.setRGB(0.6 * heat, 0.13 * heat, 0.01 * heat);
        bar.quaternion.copy(group.getWorldQuaternion(_facing).invert()).multiply(camera.quaternion); // the world turn: it may sit in a turned group (withBareModel)
    }

    return {
        group,
        update,
        attack: (windupSeconds) => {
            if (deadTime >= 0) return;
            windup = Math.max(0.05, windupSeconds);
            swing = 0;
            rig.attackAction?.reset().play();
        },
        hurt: (hpFraction) => {
            hurtTime = 0;
            setHealth(hpFraction);
            if (swing < 0 && deadTime < 0 && hpFraction > 0) flinch = 0;
        },
        die: () => {
            deadTime = 0;
            swing = flinch = -1;
            bar.visible = false;
            character.position.z = 0;
            rig.attackAction?.stop();
            rig.openAction?.stop();
            if (!rig.creature && !rig.insect && !rig.worm && !rig.tentacled && !rig.blob && !rig.mimic) applyTurns(rig, FALLEN_TURNS); // the pose then stays as it is while it falls
        },
        setLid: lids?.set,
        // A mimic is shut until it is found out (fighting.js), then opens and stays open.
        setRevealed: rig.mimic
            ? (value) => {
                  if (value === revealed) return;
                  revealed = value;
                  const next = value && rig.gape ? rig.gape : idle;
                  if (next !== rest) {
                      rest.setEffectiveWeight(0);
                      next.play();
                      rest = next;
                  }
                  if (value) rig.openAction?.reset().play();
              }
            : undefined,
        setHeat: (value) => {
            if (heat > 0 && value <= 0) for (const { material, own } of flashMaterials) material.emissive.copy(own);
            heat = value;
        },
        isGone: () => deadTime >= FALL_SECONDS + LIE_SECONDS + SINK_SECONDS,
    };
}

export const BAT = 'vampireBat'; // what the Vicar crosses his room as

/**
 * The generated model files (of those in `available`) for the monsters that can be met on a floor:
 * every type whose spawn depths reach it, and the troll boss on every floor. The game loads these
 * before building the floor of the run with `seed`, so it never has to download every monster before it starts.
 */
export function floorMonsterModelPaths(depth, available, seed = '') {
    const have = new Set(available);
    // The floor's boss and everyone in its fight, whatever floor their models are from.
    const { crowd, calls, coffins, larder, cages, crew, megaphone, partner, rounds, flit } = BOSSES[bossOf(seed, depth)];
    const cast = new Set([bossOf(seed, depth), rerunFor(seed, depth)?.guest, partner, crowd?.type, calls?.type, coffins?.type, larder?.type, ...(cages?.types ?? []), crew?.type, ...(megaphone?.officers ?? []), ...(rounds ?? []).map((round) => round.guest), flit?.to === 'dark' && BAT].filter(Boolean)
        .flatMap((key) => [key, MONSTER_TYPES[key].look, MONSTER_TYPES[key].kin].filter(Boolean)));
    return Object.values(MONSTER_TYPES)
        .filter((type) => type.key === 'troll' || cast.has(type.key) || livesOn(type, depth))
        .flatMap((type) => [...generatedMonsterPaths(type.key), ...(cast.has(type.key) ? generatedMonsterPaths(`${type.key}UnderHat`) : []), generatedBarePath(type.key)].filter((path) => have.has(path)));
}

/**
 * Whether a monster is drawn male or female (when its type has generated models of both): fixed by
 * its id, so every player in a shared dungeon sees the same one.
 */
export function monsterBody(id) {
    let hash = 0;
    for (const c of String(id)) hash = (hash * 31 + c.charCodeAt(0)) | 0;
    return hash & 1 ? 'female' : 'male';
}

/**
 * The model `type` is drawn with: one made for it (or for its `kin`) if there is one, at its real
 * size, else its `look`: another monster's model, made `size` times as big.
 */
export function createTypeModel(type, body = 'male') {
    const own = type.kin ?? type.key;
    const made = ownModelPaths(type, body).some(hasGeneratedModel);
    const look = type.hat ? underHat(type.look ?? type.key, body) : type.look ?? type.key;
    const dressed = createMonsterModel(made ? own : look, type.stepSeconds, body);
    // A boss with a model of its own for when its armour is gone (brass-bertha-bare.glb) changes into it.
    const bare = made && hasGeneratedModel(generatedBarePath(own)) ? createGeneratedMonster(generatedBarePath(own), null, type.stepSeconds) : null;
    const model = bare ? withBareModel(dressed, bare) : dressed;
    if (type.hat && !made) wearHat(model.group, type.hat, headOf(look, body));
    // An edge of light would give away a thing that passes for furniture.
    if (!type.prop && !type.disguise && look !== 'largeMimic') rimmed(model.group);
    const load = type.carries ? createLoad() : type.shifts && createFlatLoad();
    const size = made ? (type.kin ? type.size / (MONSTER_TYPES[type.kin].size ?? 1) : 1) : type.size ?? 1;
    if (size !== 1) for (const part of model.group.children) part.scale.multiplyScalar(size), part.position.multiplyScalar(size);
    if (load) {
        model.group.add(load);
        model.setLaden = (laden) => (load.visible = laden);
    }
    return model;
}

/** The space a posed monster takes up, without its hidden health bar: a THREE.Box3 in world space. */
export function boundsOf(object) {
    const bounds = new THREE.Box3();
    const box = new THREE.Box3();
    object.updateMatrixWorld(true);
    object.traverseVisible((o) => {
        if (!o.isMesh) return;
        if (o.isSkinnedMesh) {
            o.computeBoundingBox(); // as posed now
            box.copy(o.boundingBox);
        } else {
            if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
            box.copy(o.geometry.boundingBox);
        }
        bounds.union(box.applyMatrix4(o.matrixWorld));
    });
    return bounds;
}

// From the game's camera a life-sized rat is a few specks, so small monsters are drawn bigger than
// life in the dungeon (the gallery shows their real size): one shorter and narrower than this grows,
// the smallest the most, but never past a bigger kind.
const EASY_TO_SEE = 1.6; // metres, the longest way across
const MOST_GROWTH = 1.8;

/** How many times its real size a monster `across` metres at its longest is drawn. */
export const growthFor = (across) => Math.min(MOST_GROWTH, Math.max(1, (EASY_TO_SEE / across) ** 0.6));

const growths = new Map(); // type and body -> growth, measured once

/** Makes a monster's model (createTypeModel) as big as the game draws it. Bosses, furniture and things that pass for a chest stay as they are. */
export function growSmall(model, type, body) {
    if (isBoss(type) || type.prop || type.disguise || type.double || type.look === 'largeMimic') return model;
    const id = `${type.key}|${body}`;
    if (!growths.has(id)) {
        const size = boundsOf(model.group).getSize(new THREE.Vector3());
        growths.set(id, growthFor(Math.max(size.x, size.y, size.z, 0.1)));
    }
    const growth = growths.get(id);
    if (growth === 1) return model;
    for (const part of model.group.children) {
        part.position.multiplyScalar(growth);
        if (part.name !== HEALTH_BAR) part.scale.multiplyScalar(growth);
    }
    return model;
}

// Two models of one monster, armoured and bare, moving as one; setBare shows one or the other.
function withBareModel(dressed, bare) {
    const group = new THREE.Group();
    group.add(dressed.group, bare.group);
    bare.group.visible = false;
    let shown = dressed;
    const both = (name) => (...args) => {
        dressed[name]?.(...args);
        bare[name]?.(...args);
    };
    return {
        ...dressed,
        group,
        update: both('update'),
        attack: both('attack'),
        hurt: both('hurt'),
        die: both('die'),
        setHeat: both('setHeat'),
        isGone: () => shown.isGone(),
        setBare: (value) => {
            shown = value ? bare : dressed;
            dressed.group.visible = !value;
            bare.group.visible = value;
        },
    };
}

// The crumb a worker ant carries home, held up over its head.
function createLoad() {
    const crumb = new THREE.Mesh(new THREE.DodecahedronGeometry(0.26, 0), crumbMaterials()[0]);
    crumb.position.set(0, 0.95, 0.25);
    crumb.visible = false;
    return crumb;
}

// The scenery a stagehand makes off with, over their head.
function createFlatLoad() {
    const flat = new THREE.Group();
    paintedFlat(flat);
    flat.scale.setScalar(0.6);
    flat.rotation.x = Math.PI / 2;
    flat.position.set(0, 2.2, -0.8);
    flat.visible = false;
    return flat;
}

/** The files a model made for `type` itself (or its `kin`) may be in, best first. */
export const ownModelPaths = (type, body) => generatedMonsterPaths(type.kin ?? type.key, body);

// Where each humanoid model's head is and how big (the harness's `bh head-fit`, guide 5.9), by file name
// without .glb. Loaded from generated/head-fit.json by the page before monsters are made (setHeadFit).
let HEAD_FIT = { heads: {} };
export const HEAD_FIT_PATH = '/assets/models/generated/head-fit.json';
export function setHeadFit(fit) {
    HEAD_FIT = fit?.heads ? fit : { heads: {} };
}

// How big each hat is as built: the inside of its band (radius) and how far it reaches above the band.
const HAT_SIZES = { hard: { band: 0.2, rise: 0.2 }, top: { band: 0.17, rise: 0.34 }, visor: { band: 0.15, rise: Infinity }, cap: { band: 0.19, rise: 0.18 } };
const HAT_ROOM = 1.1; // a hat is this much bigger than the head in it

/** What a boss in a borrowed body and a hat is drawn as: the copy of `look` made for wearing one, if there is one. */
function underHat(look, body) {
    const copy = `${look}UnderHat`; // ogre-under-hat-male.glb: hair pressed flat, own hat taken off
    return generatedMonsterPaths(copy, body).some(hasGeneratedModel) ? copy : look;
}

/** The measured head (head-fit.json) of the model `look` is drawn with, if it has one. */
function headOf(look, body) {
    const path = generatedMonsterPaths(look, body).find(hasGeneratedModel) ?? RIGGED[look]?.path;
    return path && HEAD_FIT.heads[path.split('/').pop().replace(/\.\w+$/, '')];
}

// A hat on the bone the scalp moves with (not always Head), sized to the head. A model with no
// measured head gets none, and neither does one that already wears a hat or crown.
function wearHat(group, kind, head) {
    if (!head || head.wears === 'hat' || head.wears === 'crown') return;
    const bone = group.children[0].getObjectByName(head.bone);
    if (!bone) return;
    const { band, rise } = HAT_SIZES[kind];
    const x = (head.halfWidth * HAT_ROOM) / band;
    const z = (head.halfDepth * HAT_ROOM) / band;
    const y = Math.max((x + z) / 2, (head.crown * HAT_ROOM) / rise); // tall enough to clear the crown
    const hat = HATS[kind]();
    hat.position.fromArray(head.seat);
    hat.quaternion.fromArray(head.turn);
    hat.scale.set(x, y, z).multiplyScalar(head.unit);
    bone.add(hat);
}

/**
 * Creates a monster model of the given type (a MONSTER_TYPES key); `stepSeconds` (time per square)
 * sets the walk cycle speed of rigged models; `body` picks a humanoid's male or female generated
 * model (monsterBody). Uses, in order: a generated model, a rigged kit model, primitives.
 * Returns { group, update(dt, camera, moving), attack(windupSeconds), hurt(hpFraction), die(), isGone() }.
 */
export function createMonsterModel(typeName, stepSeconds = 0.5, body = 'male') {
    const spec = RIGGED[typeName];
    const generated = generatedMonsterPaths(typeName, body).find(hasGeneratedModel);
    const gear = spec ?? GENERATED_GEAR[typeName];
    if (generated && (!gear?.weapon?.path || isLoaded(gear.weapon.path))) return createGeneratedMonster(generated, gear, stepSeconds);
    const ready = spec && [...specPaths(spec), ANIMATION_LIBRARY].every(isLoaded);
    return ready ? createRiggedMonster(spec, stepSeconds) : createProceduralMonster(typeName);
}
