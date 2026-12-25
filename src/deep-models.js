// Built-in models for the deep floors' creatures (deep-monsters.js), stand-ins like those in
// themed-monsters.js until generated ones arrive. The reflection, stagehand, turnkey, old lag and
// ice troll are kit characters instead (RIGGED in monsters.js).
import * as THREE from 'three';
import { phong } from './render/surfaces.js';
import { modelKit } from './themed-monsters.js';

export function deepBuilders(tools) {
    const { part, joint, lambert, glow, quadruped, insect, flier, blob } = tools;
    const { shine, ghostly, eyes, snake } = modelKit(tools);
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const ball = (r) => new THREE.SphereGeometry(r, 14, 10);
    const rod = (r, length, sides = 10) => new THREE.CylinderGeometry(r, r, length, sides);

    /**
     * An upright figure `height` tall: legs, a body of width `bulk` (a share of the height) and arms that
     * swing as it walks, in `limb` and `trunk` materials. `square` builds it of blocks and plates, not
     * limbs. The head is left to the caller, on `head`. Hands are joints at the ends of the arms.
     */
    function figure(body, { height: h, limb, trunk = limb, bulk = 0.22, square = false }) {
        const long = (w, length, material, parent, x, y) => part(parent, square ? box(w * 2, length, w * 2) : new THREE.CapsuleGeometry(w, Math.max(0.01, length - w * 2), 4, 8), material, x, y, 0);
        const legs = [-1, 1].map((side) => {
            const hip = joint(body, side * h * bulk * 0.32, h * 0.45, 0);
            long(h * 0.045, h * 0.44, limb, hip, 0, -h * 0.22);
            part(hip, box(h * 0.09, h * 0.04, h * 0.16), limb, 0, -h * 0.43, h * 0.03);
            return hip;
        });
        const chest = joint(body, 0, h * 0.62, 0);
        if (square) part(chest, box(h * bulk, h * 0.36, h * bulk * 0.65), trunk);
        else part(chest, new THREE.CapsuleGeometry(h * bulk * 0.42, h * 0.18, 4, 12), trunk).scale.z = 0.75;
        const arms = [-1, 1].map((side) => {
            const shoulder = joint(body, side * h * (bulk * 0.5 + 0.045), h * 0.77, 0);
            long(h * 0.036, h * 0.36, limb, shoulder, 0, -h * 0.17);
            return shoulder;
        });
        const hands = arms.map((arm) => joint(arm, 0, -h * 0.36, 0));
        const head = joint(body, 0, h * 0.88, 0);
        return {
            chest, arms, hands, head, legs,
            idle: (t, _body, walk = 0) => {
                legs.forEach((hip, k) => (hip.rotation.x = Math.sin(t * 7 + k * Math.PI) * 0.5 * walk));
                arms[1].rotation.x = Math.sin(t * 7) * 0.4 * walk + Math.sin(t * 1.4) * 0.06;
                head.rotation.y = Math.sin(t * 0.9) * 0.25;
            },
        };
    }
    // What a figure returns, with anything `more` that moves.
    const standing = (model, height, more) => ({ height, weapon: model.arms[0], idle: (t, b, walk) => { model.idle(t, b, walk); more?.(t, walk); } });

    // Tongues of fire that lick upwards, on `parent`.
    function flames(parent, spots, color = 0xffa030) {
        const tongues = spots.map(([x, y, z, size]) => part(parent, new THREE.ConeGeometry(size * 0.4, size, 7).translate(0, size / 2, 0), glow(color), x, y, z));
        return (t) => tongues.forEach((flame, k) => flame.scale.set(1, 0.8 + 0.35 * Math.sin(t * 9 + k * 2.1), 1));
    }

    return {
        // ---- The Foundry ----
        slagling(body) {
            const lump = joint(body, 0, 0.3, 0);
            part(lump, new THREE.DodecahedronGeometry(0.3, 0), lambert(0x3a2c28)).scale.y = 0.9;
            const seams = part(lump, new THREE.IcosahedronGeometry(0.285, 0), glow(0xff6a18));
            eyes(lump, 0xffe080, { x: 0.1, y: 0.08, z: 0.27, r: 0.04 });
            [-1, 1].forEach((side) => part(lump, new THREE.DodecahedronGeometry(0.1, 0), lambert(0x4a3630), side * 0.32, -0.12, 0.08));
            return { height: 0.7, weapon: lump, idle: (t, _b, walk = 0) => {
                lump.position.y = 0.3 + Math.abs(Math.sin(t * 6)) * 0.12 * walk;
                lump.rotation.z = Math.sin(t * 6) * 0.15 * walk;
                seams.material.color.setHSL(0.05, 1, 0.45 + Math.sin(t * 3) * 0.1);
            } };
        },
        bellowsHound(body) {
            const model = quadruped(body, { shoulder: 0.95, length: 1.3, fur: 0x6a4630, belly: 0x3c3c42, snout: 0.75, eyes: 0xff8020 });
            const ribs = Array.from({ length: 5 }, (_, k) => part(body, new THREE.TorusGeometry(0.25, 0.028, 6, 18), shine(0x55585f), 0, 0.75, -0.32 + k * 0.16));
            const nose = part(model.weapon, ball(0.06), glow(0xff7020), 0, 0, 0.95);
            return { ...model, idle: (t, b, walk) => {
                model.idle(t, b, walk);
                ribs.forEach((rib, k) => rib.scale.setScalar(1 + Math.sin(t * 2.4 - k * 0.3) * 0.09));
                nose.material.color.setHSL(0.05, 1, 0.4 + Math.max(0, Math.sin(t * 2.4)) * 0.25);
            } };
        },
        ironSentry(body) {
            const iron = shine(0x44464e);
            const model = figure(body, { height: 2.2, limb: iron, trunk: iron, bulk: 0.34, square: true });
            part(model.head, box(0.4, 0.4, 0.4), iron, 0, 0.05, 0);
            part(model.head, box(0.3, 0.05, 0.02), glow(0xff7a20), 0, 0.08, 0.21); // the slit it looks through
            for (const x of [-0.27, 0.27]) for (const y of [-0.3, 0.3]) part(model.chest, ball(0.035), lambert(0x8a8c94), x, y, 0.25);
            model.hands.forEach((hand) => part(hand, box(0.28, 0.28, 0.28), iron));
            return standing(model, 2.3);
        },

        // ---- The Steamworks ----
        clockworkRat(body) {
            const brass = shine(0xc09038);
            const rat = joint(body, 0, 0.18, 0);
            part(rat, new THREE.CapsuleGeometry(0.12, 0.24, 4, 10).rotateX(Math.PI / 2), brass);
            const head = joint(rat, 0, 0.03, 0.24);
            part(head, new THREE.ConeGeometry(0.1, 0.24, 10).rotateX(Math.PI / 2), brass, 0, 0, 0.06);
            [-1, 1].forEach((side) => part(head, rod(0.055, 0.015, 12).rotateX(Math.PI / 2), shine(0xb06a3c), side * 0.09, 0.09, -0.02));
            eyes(head, 0xff3020, { x: 0.045, y: 0.045, z: 0.09, r: 0.016 });
            const key = joint(rat, 0, 0.13, -0.05);
            part(key, rod(0.014, 0.12), brass, 0, 0.05, 0);
            [-1, 1].forEach((side) => part(key, new THREE.TorusGeometry(0.045, 0.014, 6, 14), brass, side * 0.05, 0.13, 0));
            const wheels = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([x, z]) => part(rat, new THREE.CylinderGeometry(0.075, 0.075, 0.03, 8).rotateZ(Math.PI / 2), lambert(0x5a4a38), x * 0.13, -0.1, z * 0.13));
            part(rat, new THREE.CylinderGeometry(0.008, 0.012, 0.36, 5).rotateX(Math.PI / 2 - 0.3), lambert(0x6a5a48), 0, 0.02, -0.38);
            return { height: 0.45, weapon: head, idle: (t, _b, walk = 0) => {
                key.rotation.y = t * 3;
                for (const wheel of wheels) wheel.rotation.x = t * 14 * walk;
                rat.position.x = Math.sin(t * 31) * 0.004;
            } };
        },
        boilerman(body) {
            const copper = shine(0xb06a3c);
            const iron = shine(0x50525a);
            const model = figure(body, { height: 2.05, limb: iron, trunk: iron, bulk: 0.3 });
            part(model.chest, rod(0.4, 0.85, 18), copper, 0, 0.02, 0);
            [-0.3, 0.3].forEach((y) => part(model.chest, new THREE.TorusGeometry(0.41, 0.025, 6, 22).rotateX(Math.PI / 2), iron, 0, y, 0));
            part(model.chest, rod(0.13, 0.03, 16).rotateX(Math.PI / 2), lambert(0xf4ecd8), 0, 0.12, 0.41);
            const needle = part(model.chest, box(0.015, 0.1, 0.01).translate(0, 0.045, 0), lambert(0xc01818), 0, 0.12, 0.435);
            part(model.head, new THREE.SphereGeometry(0.2, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), copper, 0, -0.02, 0);
            part(model.head, rod(0.055, 0.4), iron, 0.08, 0.28, -0.05);
            eyes(model.head, 0xffa030, { x: 0.075, y: 0.05, z: 0.18, r: 0.03 });
            const steam = Array.from({ length: 4 }, () => part(model.head, ball(0.08), new THREE.MeshBasicMaterial({ color: 0xf0f0f0, transparent: true, depthWrite: false })));
            model.hands.forEach((hand) => part(hand, new THREE.TorusGeometry(0.09, 0.035, 8, 14, 4.6), copper));
            return standing(model, 2.4, (t) => {
                needle.rotation.z = -0.9 + Math.sin(t * 17) * 0.12;
                steam.forEach((puff, k) => {
                    const age = (t * 0.7 + k / 4) % 1;
                    puff.position.set(0.08 + age * 0.12, 0.5 + age * 0.7, -0.05);
                    puff.scale.setScalar(0.5 + age * 1.7);
                    puff.material.opacity = 0.4 * (1 - age);
                });
            });
        },
        brassSpider(body) {
            const model = insect(body, { height: 0.75, length: 1.05, shell: 0xc09038, legs: 0x8a6428, shiny: 110, segments: 2, legPairs: 4, antennae: false, mandibles: 0x606068 });
            const spool = part(body, new THREE.CylinderGeometry(0.24, 0.24, 0.3, 16).rotateZ(Math.PI / 2), shine(0xc05a28), 0, 0.72, -0.2); // its copper wire
            return { ...model, idle: (t, b, walk) => { model.idle(t, b, walk); spool.rotation.x = t * (0.5 + 5 * (walk ?? 0)); } };
        },

        // ---- The Hive ----
        officeDrone(body) {
            const model = flier(body, { span: 1.1, hide: 0xe0a820, wing: 0xe8f0f8, eyes: 0x201008 });
            const bee = model.weapon;
            [0, 1, 2].forEach((k) => part(bee, new THREE.TorusGeometry(0.105 - k * 0.012, 0.024, 6, 16), lambert(0x201810), 0, 0, -0.02 - k * 0.07));
            part(bee, new THREE.ConeGeometry(0.02, 0.12, 6).rotateX(-Math.PI / 2), lambert(0x101010), 0, 0, -0.24);
            part(bee, box(0.045, 0.14, 0.012), lambert(0xb02030), 0, -0.04, 0.17).rotation.x = 0.25; // the tie
            part(bee, box(0.17, 0.12, 0.05), lambert(0x5a3820), 0.02, -0.26, 0.04); // the briefcase
            return model;
        },
        hiveGuard(body) {
            const model = insect(body, { height: 1.35, length: 1.7, shell: 0xd89818, legs: 0x2c1c08, shiny: 80, mandibles: 0x3a2008 });
            [0, 1, 2].forEach((k) => part(body, new THREE.TorusGeometry(0.42 - k * 0.07, 0.05, 6, 20), lambert(0x241808), 0, 0.74, -0.6 - k * 0.17));
            part(body, new THREE.ConeGeometry(0.06, 0.45, 8).rotateX(-Math.PI / 2), lambert(0x181008), 0, 0.72, -1.4);
            const wings = [-1, 1].map((side) => {
                const root = joint(body, side * 0.12, 0.98, -0.05);
                part(root, new THREE.CircleGeometry(0.5, 14).scale(0.42, 1, 1).rotateX(-Math.PI / 2).translate(side * 0.18, 0, -0.42), ghostly(0xf0f4ff, 0.45)).rotation.y = -side * 0.35;
                return { root, side };
            });
            return { ...model, idle: (t, b, walk) => { model.idle(t, b, walk); for (const { root, side } of wings) root.rotation.z = side * (0.2 + Math.sin(t * 40) * 0.12); } };
        },
        royalJelly(body) {
            const model = blob(body, { radius: 0.75, color: 0xf0b428, emissive: 0x5a3400, opacity: 0.82 });
            const crown = joint(body, 0, 0.9, 0.05); // it ate a queen, and kept the crown
            part(crown, new THREE.CylinderGeometry(0.17, 0.15, 0.1, 12, 1, true), shine(0xffe070, { side: THREE.DoubleSide }));
            for (let k = 0; k < 6; k++) part(crown, new THREE.ConeGeometry(0.035, 0.11, 5), shine(0xffe070), Math.cos(k * 1.047) * 0.16, 0.1, Math.sin(k * 1.047) * 0.16);
            eyes(body, 0x3a1c00, { x: 0.2, y: 0.55, z: 0.68, r: 0.07 });
            return { ...model, height: 1.25, idle: (t, b, walk) => { model.idle(t, b, walk); crown.position.y = 0.9 - Math.sin(t * 1.6) * 0.04; crown.rotation.z = Math.sin(t * 1.1) * 0.12; } };
        },

        // ---- The Overgrowth ----
        stranglerVine(body) {
            const [stem, leaf] = [lambert(0x2e6424), lambert(0x58b040, { side: THREE.DoubleSide })];
            const tendrils = Array.from({ length: 7 }, (_, k) => {
                const angle = (k / 7) * Math.PI * 2;
                const links = [];
                let from = joint(body, Math.cos(angle) * 0.2, 0, Math.sin(angle) * 0.2);
                from.rotation.set(0.35, Math.PI / 2 - angle, 0, 'YXZ');
                for (let n = 0; n < 5; n++) {
                    const r = 0.075 - n * 0.013;
                    part(from, new THREE.CapsuleGeometry(r, 0.26, 4, 7).translate(0, 0.15, 0), stem);
                    part(from, new THREE.CircleGeometry(0.11, 5), leaf, n % 2 ? 0.1 : -0.1, 0.2, 0).rotation.set(-0.7, n % 2 ? 0.6 : -0.6, 0);
                    links.push(from);
                    from = joint(from, 0, 0.3, 0);
                }
                return { links, k };
            });
            const bulb = joint(body, 0, 0.55, 0);
            part(bulb, ball(0.26), lambert(0x7a2c50)).scale.y = 1.3;
            for (let k = 0; k < 6; k++) part(bulb, new THREE.ConeGeometry(0.035, 0.14, 5), lambert(0xfff0d8), Math.cos(k * 1.047) * 0.13, 0.33, Math.sin(k * 1.047) * 0.13).rotation.set(Math.sin(k * 1.047) * -0.5, 0, Math.cos(k * 1.047) * 0.5);
            return { height: 1.5, weapon: bulb, idle: (t) => {
                for (const { links, k } of tendrils) links.slice(1).forEach((link, n) => link.rotation.set(0.22 + Math.sin(t * 1.6 + k * 1.3 - n * 0.7) * 0.28, 0, Math.cos(t * 1.2 + k - n * 0.6) * 0.2));
            } };
        },
        sporeling(body) {
            const pale = lambert(0xe8d8b8);
            const legs = [-1, 1].map((side) => {
                const hip = joint(body, side * 0.1, 0.2, 0);
                part(hip, new THREE.CapsuleGeometry(0.06, 0.1, 4, 8), pale, 0, -0.1, 0.01);
                return hip;
            });
            part(body, new THREE.CylinderGeometry(0.13, 0.19, 0.42, 12), pale, 0, 0.4, 0);
            const cap = joint(body, 0, 0.6, 0);
            part(cap, new THREE.SphereGeometry(0.36, 18, 9, 0, Math.PI * 2, 0, Math.PI / 2), lambert(0xa04a90, { side: THREE.DoubleSide })).scale.y = 0.75;
            for (let k = 0; k < 7; k++) part(cap, ball(0.045), glow(0xd8ffb0), Math.cos(k * 0.9) * 0.24, 0.17, Math.sin(k * 0.9) * 0.24);
            eyes(body, 0x201018, { x: 0.065, y: 0.45, z: 0.15, r: 0.028 });
            return { height: 0.95, weapon: cap, idle: (t, _b, walk = 0) => {
                legs.forEach((hip, k) => (hip.rotation.x = Math.sin(t * 11 + k * Math.PI) * 0.7 * walk));
                cap.scale.y = 1 + Math.sin(t * 2.2) * 0.07;
            } };
        },
        brambleBoar(body) {
            const model = quadruped(body, { shoulder: 1.0, length: 1.45, fur: 0x3c4a26, belly: 0x4a3420, snout: 0.45, tail: 0.25, eyes: 0xff4020 });
            const thorn = lambert(0x9a7a50);
            for (let k = 0; k < 26; k++) {
                const angle = ((k * 0.62) % 2.4) - 1.2;
                const spike = part(body, new THREE.ConeGeometry(0.03, 0.28, 5).translate(0, 0.14, 0), thorn, Math.sin(angle) * 0.19, 0.78 + Math.cos(angle) * 0.2, 0.5 - (k / 26) * 1.0);
                spike.rotation.set(-0.35, 0, -angle);
            }
            [-1, 1].forEach((side) => part(model.weapon, new THREE.ConeGeometry(0.035, 0.24, 7), lambert(0xf4ecd0), side * 0.11, 0.08, 0.5).rotation.set(0.5, 0, -side * 0.35));
            return model;
        },

        // ---- The Hall of Mirrors ----
        shardling(body) {
            const glass = phong({ color: 0xc8dcf8, emissive: 0x405878, transparent: true, opacity: 0.85, shininess: 160, specular: 0xffffff, flatShading: true });
            const swarm = joint(body, 0, 0.75, 0);
            const shards = Array.from({ length: 12 }, (_, k) => {
                const shard = part(swarm, new THREE.OctahedronGeometry(0.09 + (k % 4) * 0.035, 0), glass);
                shard.scale.set(0.45, 1.7, 0.18);
                return shard;
            });
            const eye = part(swarm, ball(0.05), glow(0xff5070), 0, 0, 0.05);
            return { height: 1.2, weapon: swarm, idle: (t) => {
                shards.forEach((shard, k) => {
                    const angle = k * 2.4 + t * (0.7 + (k % 3) * 0.3);
                    const out = 0.14 + (k % 4) * 0.075;
                    shard.position.set(Math.cos(angle) * out, Math.sin(k * 1.9 + t) * 0.3, Math.sin(angle) * out);
                    shard.rotation.set(t + k, t * 1.3 + k, k);
                });
                eye.scale.setScalar(1 + Math.sin(t * 6) * 0.2);
            } };
        },

        // ---- The Midway ----
        midwayClown(body) {
            const white = lambert(0xf4f0e8);
            const model = figure(body, { height: 1.85, limb: lambert(0xe8c030), trunk: lambert(0xd03848), bulk: 0.28 });
            [0.16, 0, -0.16].forEach((y) => part(model.chest, ball(0.05), lambert(0x4090e0), 0, y, 0.18)); // pompoms
            part(model.head, new THREE.CylinderGeometry(0.12, 0.26, 0.07, 14), white, 0, -0.1, 0); // the ruff
            part(model.head, ball(0.15), white, 0, 0.06, 0);
            part(model.head, ball(0.045), glow(0xff2030), 0, 0.05, 0.155);
            part(model.head, new THREE.TorusGeometry(0.075, 0.018, 6, 14, Math.PI).rotateZ(Math.PI), lambert(0xc01828), 0, 0, 0.13);
            eyes(model.head, 0x101010, { x: 0.055, y: 0.1, z: 0.135, r: 0.02 });
            [-1, 1].forEach((side) => [0, 1, 2].forEach((k) => part(model.head, ball(0.075), lambert(0x30a850), side * (0.15 + (k % 2) * 0.03), 0.03 + k * 0.08, -0.02)));
            part(model.head, new THREE.ConeGeometry(0.07, 0.2, 10), lambert(0x4090e0), 0.05, 0.28, 0).rotation.z = -0.25;
            const mallet = joint(model.hands[0], 0, 0, 0);
            mallet.rotation.x = Math.PI / 2;
            part(mallet, rod(0.022, 0.8), lambert(0x8a6038), 0, 0.25, 0);
            part(mallet, rod(0.12, 0.32, 14).rotateZ(Math.PI / 2), lambert(0xd03848), 0, 0.65, 0);
            model.arms[0].rotation.x = -0.4;
            return standing(model, 2.1);
        },
        carouselHorse(body) {
            const model = quadruped(body, { shoulder: 1.35, length: 1.9, fur: 0xf4ece0, belly: 0xf4ece0, snout: 0.4, eyes: 0xff3050 });
            part(body, rod(0.035, 2.7), shine(0xe0b040), 0, 1.45, 0.05); // the pole came too
            part(body, ball(0.07), shine(0xe0b040), 0, 2.82, 0.05);
            part(body, new THREE.CylinderGeometry(0.33, 0.35, 0.5, 14, 1, true).rotateX(Math.PI / 2), lambert(0xc02848, { side: THREE.DoubleSide }), 0, 1.06, 0.02);
            [-0.24, 0.28].forEach((z) => part(body, new THREE.TorusGeometry(0.34, 0.03, 6, 20), shine(0xe0b040), 0, 1.06, z));
            for (let k = 0; k < 6; k++) part(model.weapon, ball(0.085), lambert(k % 2 ? 0x4098e0 : 0xf0c038), 0, 0.27 - k * 0.09, -0.06 - k * 0.05);
            return { ...model, height: 2.3, idle: (t, b, walk = 0) => { model.idle(t, b, walk); b.position.y = (0.5 + 0.5 * Math.sin(t * 3)) * 0.12 + Math.abs(Math.sin(t * 9)) * 0.1 * walk; } };
        },
        balloonBeast(body) {
            const rubber = shine(0xff4c94, { transparent: true, opacity: 0.88 });
            const beast = joint(body, 0, 0, 0);
            const sausage = (r, length, x, y, z, turn = [0, 0, 0]) => part(beast, new THREE.CapsuleGeometry(r, length, 6, 12), rubber, x, y, z).rotation.set(...turn);
            sausage(0.17, 0.5, 0, 0.85, 0, [Math.PI / 2, 0, 0]);
            for (const x of [-0.14, 0.14]) for (const z of [-0.36, 0.36]) sausage(0.11, 0.38, x, 0.36, z);
            sausage(0.11, 0.35, 0, 1.2, 0.42, [0.2, 0, 0]);
            sausage(0.12, 0.22, 0, 1.5, 0.6, [Math.PI / 2, 0, 0]);
            [-1, 1].forEach((side) => sausage(0.075, 0.18, side * 0.12, 1.72, 0.42, [0, 0, -side * 0.4]));
            sausage(0.07, 0.28, 0, 1.1, -0.5, [-0.6, 0, 0]);
            part(beast, ball(0.035), lambert(0x101010), -0.07, 1.6, 0.76);
            part(beast, ball(0.035), lambert(0x101010), 0.07, 1.6, 0.76);
            return { height: 1.9, weapon: beast, idle: (t) => { beast.position.y = 0.06 + Math.sin(t * 1.5) * 0.06; beast.scale.set(1 + Math.sin(t * 2.6) * 0.03, 1, 1 + Math.sin(t * 2.6) * 0.03); } };
        },

        // ---- Backstage ----
        wardrobeDummy(body) {
            const cloth = lambert(0xd8c0a0);
            part(body, rod(0.03, 0.85), lambert(0x5a3c22), 0, 0.45, 0);
            [0, 1, 2].forEach((k) => (part(body, new THREE.CapsuleGeometry(0.028, 0.3, 4, 6).rotateX(Math.PI / 2 - 0.25), lambert(0x5a3c22), Math.sin(k * 2.1) * 0.16, 0.06, Math.cos(k * 2.1) * 0.16).rotation.y = k * 2.1));
            const top = joint(body, 0, 0.85, 0);
            part(top, new THREE.CylinderGeometry(0.2, 0.42, 0.55, 14, 1, true), lambert(0x7a2850, { side: THREE.DoubleSide }), 0, -0.1, 0); // last season's skirt
            part(top, new THREE.CapsuleGeometry(0.19, 0.32, 5, 14), cloth, 0, 0.42, 0).scale.z = 0.8;
            part(top, new THREE.CylinderGeometry(0.21, 0.2, 0.22, 14, 1, true), lambert(0xd0a030, { side: THREE.DoubleSide }), 0, 0.34, 0);
            part(top, rod(0.055, 0.14), cloth, 0, 0.76, 0);
            part(top, ball(0.07), lambert(0x5a3c22), 0, 0.86, 0); // a knob for a head
            const arms = [-1, 1].map((side) => {
                const arm = joint(top, side * 0.25, 0.58, 0);
                part(arm, new THREE.CapsuleGeometry(0.045, 0.42, 4, 8), cloth, 0, -0.25, 0);
                part(arm, new THREE.ConeGeometry(0.02, 0.2, 5).rotateX(Math.PI), shine(0xc0c8d0), 0, -0.6, 0); // pins and shears
                arm.rotation.x = -0.9;
                return arm;
            });
            return { height: 1.85, weapon: arms[0], idle: (t, b, walk = 0) => {
                b.rotation.z = Math.sin(t * 8) * 0.13 * walk;
                b.position.y = Math.abs(Math.sin(t * 8)) * 0.1 * walk;
                arms[1].rotation.x = -0.9 + Math.sin(t * 1.8) * 0.2;
                top.rotation.y = Math.sin(t * 0.7) * 0.3;
            } };
        },
        stageLight(body) {
            const black = shine(0x24262c);
            const legs = [0, 1, 2].map((k) => {
                const hip = joint(body, 0, 1.05, 0);
                hip.rotation.y = k * 2.094;
                part(hip, rod(0.025, 1.15), black, 0, -0.5, 0.24).rotation.x = -0.45;
                return hip;
            });
            const head = joint(body, 0, 1.4, 0);
            part(head, new THREE.CylinderGeometry(0.33, 0.2, 0.55, 16).rotateX(Math.PI / 2), black);
            const lens = part(head, new THREE.CircleGeometry(0.29, 22), glow(0xfff4c8), 0, 0, 0.28);
            const beam = part(head, new THREE.ConeGeometry(0.8, 2.2, 20, 1, true).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 0.09, depthWrite: false, side: THREE.DoubleSide }), 0, 0, 1.38);
            [[0.36, 0, 0, 0], [-0.36, 0, 0, 0], [0, 0.36, 0, 1], [0, -0.36, 0, 1]].forEach(([x, y, z, flat]) => (part(head, box(flat ? 0.5 : 0.02, flat ? 0.02 : 0.5, 0.28), black, x, y, z + 0.4).rotation.set(flat ? -Math.sign(y) * 0.4 : 0, flat ? 0 : Math.sign(x) * 0.4, 0))); // barn doors
            return { height: 1.95, weapon: head, idle: (t, _b, walk = 0) => {
                head.rotation.y = Math.sin(t * 0.9) * 0.4 * (1 - walk);
                legs.forEach((hip, k) => (hip.rotation.x = Math.sin(t * 10 + k * 2.1) * 0.25 * walk));
                beam.material.opacity = 0.08 + Math.sin(t * 13) * 0.015;
                lens.scale.setScalar(1 + Math.sin(t * 2) * 0.03);
            } };
        },

        // ---- The Lockup ----
        jailHound(body) {
            const model = quadruped(body, { shoulder: 0.9, length: 1.25, fur: 0x2c2c32, belly: 0x54453a, snout: 0.65, eyes: 0xffd020 });
            const iron = shine(0x80848c);
            part(model.weapon, new THREE.TorusGeometry(0.17, 0.035, 8, 18), iron, 0, -0.04, -0.05);
            for (let k = 0; k < 8; k++) part(model.weapon, new THREE.ConeGeometry(0.02, 0.09, 5).translate(0, 0.045, 0), iron, Math.cos(k * 0.785) * 0.18, -0.04 + Math.sin(k * 0.785) * 0.18, -0.05).rotation.z = k * 0.785 - Math.PI / 2;
            for (let k = 0; k < 5; k++) part(model.weapon, new THREE.TorusGeometry(0.035, 0.011, 5, 10), iron, 0, -0.26 - k * 0.055, 0.02).rotation.y = (k % 2) * 1.57;
            return model;
        },

        // ---- The Glacier ----
        rimeStalker(body) {
            const model = quadruped(body, { shoulder: 1.0, length: 1.55, fur: 0xe4f2ff, belly: 0xb0d0ec, snout: 0.35, tail: 0.85, eyes: 0x40c0ff });
            const ice = shine(0x90d4ff, { transparent: true, opacity: 0.85 });
            for (let k = 0; k < 7; k++) part(body, new THREE.ConeGeometry(0.045, 0.26 - Math.abs(k - 2) * 0.025, 5), ice, 0, 1.06, 0.42 - k * 0.14).rotation.x = -0.4;
            [-1, 1].forEach((side) => part(model.weapon, new THREE.ConeGeometry(0.022, 0.22, 6).rotateX(Math.PI), ice, side * 0.06, -0.15, 0.36));
            return model;
        },
        snowWisp(body) {
            const wisp = joint(body, 0, 1.05, 0);
            part(wisp, ball(0.16), glow(0xe8f8ff));
            const mist = [0.3, 0.42, 0.54].map((r, k) => part(wisp, new THREE.TorusGeometry(r, 0.07, 6, 22), ghostly(0xc0e8ff, 0.4 - k * 0.08)));
            const flakes = Array.from({ length: 16 }, () => part(wisp, new THREE.OctahedronGeometry(0.035, 0), glow(0xffffff)));
            eyes(wisp, 0x2060b0, { x: 0.06, y: 0.03, z: 0.14, r: 0.025 });
            return { height: 1.7, weapon: wisp, idle: (t) => {
                wisp.position.y = 1.05 + Math.sin(t * 2) * 0.1;
                mist.forEach((ring, k) => ring.rotation.set(Math.PI / 2 + Math.sin(t + k) * 0.3, Math.cos(t * 1.3 + k) * 0.3, t * (3 - k)));
                flakes.forEach((flake, k) => {
                    const angle = t * 3.5 + k * 0.9;
                    const high = ((k * 0.13 + t * 0.3) % 1) - 0.5;
                    flake.position.set(Math.cos(angle) * (0.35 + high * 0.3), high * 1.3, Math.sin(angle) * (0.35 + high * 0.3));
                });
            } };
        },

        // ---- The Ember Deep ----
        cinderling(body) {
            const model = figure(body, { height: 1.15, limb: lambert(0x30201c), trunk: glow(0xff6a18), bulk: 0.3 });
            part(model.head, ball(0.14), glow(0xffa838));
            eyes(model.head, 0x401004, { x: 0.05, y: 0.02, z: 0.125, r: 0.025 });
            const burn = flames(model.head, [[0, 0.06, 0, 0.34], [-0.08, 0.02, 0, 0.24], [0.08, 0.02, -0.02, 0.26]]);
            const hands = model.hands.map((hand) => flames(hand, [[0, -0.05, 0, 0.2]]));
            return standing(model, 1.5, (t) => { burn(t); hands.forEach((lick) => lick(t + 1)); });
        },
        magmaCrawler(body) {
            const [crust, lava] = [lambert(0x2e2220), glow(0xff5a10)];
            const model = snake(body, { count: 9, spacing: 0.32, radius: (k) => 0.34 - Math.abs(k - 3) * 0.028, lift: (k) => (k === 0 ? 0.52 : k === 1 ? 0.42 : 0.32), material: () => lava, sway: 0.12, speed: 2 });
            model.beads.forEach((bead, k) => {
                const r = 0.34 - Math.abs(k - 3) * 0.028;
                for (const angle of [-0.85, 0, 0.85]) part(bead, new THREE.DodecahedronGeometry(r * 0.62, 0), crust, Math.sin(angle) * r * 0.75, Math.cos(angle) * r * 0.62, 0).scale.set(1, 0.6, 0.62);
            });
            part(model.head, new THREE.DodecahedronGeometry(0.36, 0), crust, 0, 0.1, 0.05);
            [0, 1, 2, 3].forEach((k) => (part(model.head, new THREE.ConeGeometry(0.075, 0.32, 5).rotateX(Math.PI / 2), crust, Math.cos(k * 1.571 + 0.785) * 0.2, Math.sin(k * 1.571 + 0.785) * 0.2, 0.42)));
            part(model.head, ball(0.2), glow(0xffc040), 0, 0, 0.24);
            return { height: 1.05, weapon: model.head, idle: (t, b, walk) => { model.idle(t, b, walk); lava.color.setHSL(0.045, 1, 0.48 + Math.sin(t * 1.8) * 0.07); } };
        },
        salamander(body) {
            const scale = shine(0xd84818);
            const model = snake(body, { count: 13, spacing: 0.24, radius: (k) => 0.24 - Math.max(0, k - 2) * 0.018, lift: (k) => [1.05, 0.72, 0.42, 0.26][k] ?? 0.22, material: (k) => (k % 3 === 2 ? shine(0x2a1410) : scale), sway: 0.26, speed: 3 });
            const { head } = model;
            part(head, new THREE.CapsuleGeometry(0.2, 0.4, 5, 12), scale, 0, 0.3, 0); // a man from the waist up
            part(head, ball(0.16), scale, 0, 0.78, 0.04).scale.z = 1.25;
            eyes(head, 0xffe860, { x: 0.065, y: 0.82, z: 0.2, r: 0.028 });
            const burn = flames(head, [[0, 0.9, -0.05, 0.36], [0, 0.72, -0.17, 0.32], [0, 0.45, -0.22, 0.28]]);
            const arms = [-1, 1].map((side) => {
                const arm = joint(head, side * 0.26, 0.5, 0);
                part(arm, new THREE.CapsuleGeometry(0.055, 0.5, 4, 8), scale, 0, -0.27, 0);
                [-1, 0, 1].forEach((k) => part(arm, new THREE.ConeGeometry(0.018, 0.12, 5).rotateX(Math.PI), lambert(0x201010), k * 0.035, -0.62, 0));
                arm.rotation.set(-0.8, 0, side * 0.2);
                return arm;
            });
            return { height: 2.1, weapon: arms[0], idle: (t, b, walk) => { model.idle(t, b, walk); burn(t); arms[1].rotation.x = -0.8 + Math.sin(t * 1.5) * 0.2; } };
        },

        // ---- The Abyss ----
        fathomWalker(body) {
            const [canvas, brass] = [lambert(0x5c5a44), shine(0xb08a3c)];
            const model = figure(body, { height: 2.0, limb: canvas, trunk: canvas, bulk: 0.34 });
            part(model.head, ball(0.27), brass, 0, 0.06, 0);
            [[0, 0.24], [Math.PI / 2, 0.24], [-Math.PI / 2, 0.24]].forEach(([turn]) => {
                const port = joint(model.head, 0, 0.07, 0);
                port.rotation.y = turn;
                part(port, new THREE.TorusGeometry(0.11, 0.025, 8, 18), brass, 0, 0, 0.245);
                part(port, new THREE.CircleGeometry(0.1, 16), glow(0x60f0d0), 0, 0, 0.262);
            });
            part(model.chest, new THREE.CylinderGeometry(0.2, 0.34, 0.16, 14), brass, 0, 0.33, 0);
            part(model.chest, box(0.24, 0.16, 0.05), lambert(0x70747c), 0, 0.05, 0.26); // lead weights
            [0.4, 1.6, 3.3].forEach((a) => part(model.chest, new THREE.ConeGeometry(0.07, 0.09, 6), lambert(0xd8d0c0), Math.cos(a) * 0.27, -0.05 + a * 0.05, Math.sin(a) * 0.2)); // barnacles
            model.hands.forEach((hand) => part(hand, ball(0.09), canvas));
            return standing(model, 2.2);
        },
        gulper(body) {
            const hide = shine(0x241a48);
            const model = snake(body, { count: 14, spacing: 0.2, radius: (k) => Math.max(0.035, 0.22 - k * 0.016), lift: (k) => [0.75, 0.6, 0.42, 0.3][k] ?? 0.22, material: () => hide, sway: 0.25 });
            const { head } = model;
            const half = (up) => part(head, new THREE.SphereGeometry(0.42, 18, 9, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(up ? 0 : Math.PI), shine(0x2c2058, { side: THREE.DoubleSide }), 0, 0, 0.2);
            const upper = joint(head, 0, 0, 0);
            upper.add(half(true));
            const lower = joint(head, 0, 0, 0);
            lower.add(half(false));
            for (let k = 0; k < 9; k++) {
                const a = 0.35 + (k / 8) * (Math.PI - 0.7);
                part(upper, new THREE.ConeGeometry(0.022, 0.14, 5).rotateX(Math.PI), lambert(0xf0f0ff), Math.cos(a) * 0.38, -0.05, 0.2 + Math.sin(a) * 0.38);
                part(lower, new THREE.ConeGeometry(0.022, 0.14, 5), lambert(0xf0f0ff), Math.cos(a + 0.12) * 0.36, 0.05, 0.2 + Math.sin(a + 0.12) * 0.36);
            }
            eyes(upper, 0x80fff0, { x: 0.18, y: 0.32, z: 0.42, r: 0.035 });
            const tip = part(body, ball(0.07), glow(0xff60a0), 0, 0.24, -1.45);
            return { height: 1.25, weapon: head, idle: (t, b, walk) => {
                model.idle(t, b, walk);
                upper.rotation.x = -0.45 - Math.sin(t * 1.6) * 0.15;
                lower.rotation.x = 0.35 + Math.sin(t * 1.6) * 0.15;
                tip.scale.setScalar(1 + Math.sin(t * 4) * 0.3);
            } };
        },
        lanternFish(body) {
            const hide = shine(0x1c3448);
            const fish = joint(body, 0, 0.9, 0);
            part(fish, ball(0.5), hide).scale.set(0.85, 0.85, 1.05);
            const jaw = joint(fish, 0, -0.12, 0.1);
            part(jaw, new THREE.SphereGeometry(0.42, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI), shine(0x285068, { side: THREE.DoubleSide }), 0, 0, 0.1).scale.y = 0.6;
            for (let k = 0; k < 11; k++) {
                const a = 0.25 + (k / 10) * (Math.PI - 0.5);
                part(jaw, new THREE.ConeGeometry(0.022, 0.12 + (k % 3) * 0.06, 5), lambert(0xe8f8f0), Math.cos(a) * 0.39, 0.06, 0.1 + Math.sin(a) * 0.39);
            }
            eyes(fish, 0xd0ffff, { x: 0.27, y: 0.18, z: 0.38, r: 0.05 });
            const rodJoint = joint(fish, 0, 0.42, 0.1);
            part(rodJoint, new THREE.CylinderGeometry(0.012, 0.025, 0.6, 6), hide, 0, 0.22, 0.2).rotation.x = 0.8;
            const lure = part(rodJoint, ball(0.1), glow(0x90fff0), 0, 0.42, 0.44);
            const halo = part(rodJoint, ball(0.2), new THREE.MeshBasicMaterial({ color: 0x60ffe8, transparent: true, opacity: 0.2, depthWrite: false }), 0, 0.42, 0.44);
            const fins = [-1, 1].map((side) => {
                const fin = joint(fish, side * 0.4, -0.1, -0.1);
                part(fin, new THREE.CircleGeometry(0.24, 3), lambert(0x3a7890, { side: THREE.DoubleSide }), side * 0.14, 0, 0).rotation.x = -1.2;
                return fin;
            });
            const tail = joint(fish, 0, 0, -0.5);
            part(tail, new THREE.CircleGeometry(0.32, 3), lambert(0x3a7890, { side: THREE.DoubleSide }), 0, 0, -0.18).rotation.y = Math.PI / 2;
            return { height: 1.75, weapon: fish, idle: (t, _b, walk = 0) => {
                fish.position.y = 0.9 + Math.sin(t * 1.4) * 0.09; // it swims in the air just as well
                jaw.rotation.x = 0.2 + Math.sin(t * 1.9) * 0.14;
                tail.rotation.y = Math.sin(t * (3 + 6 * walk)) * 0.5;
                fins.forEach((fin, k) => (fin.rotation.z = (k ? 1 : -1) * Math.sin(t * 5) * 0.4));
                halo.scale.setScalar(1 + Math.sin(t * 3) * 0.25);
                lure.scale.setScalar(1 + Math.sin(t * 3) * 0.1);
            } };
        },

        // ---- Dead Air ----
        staticGhost(body) {
            const ghost = joint(body, 0, 0.95, 0);
            const bars = Array.from({ length: 15 }, (_, k) => { // a figure made of scan lines
                const y = 0.95 - k * 0.12;
                const wide = k < 3 ? 0.26 : k < 5 ? 0.62 : 0.56 - (k - 5) * 0.03;
                return { bar: part(ghost, box(wide, 0.07, 0.2), new THREE.MeshBasicMaterial({ color: 0xd0d8e8, transparent: true, opacity: 0.6, depthWrite: false }), 0, y, 0), k };
            });
            eyes(ghost, 0x101018, { x: 0.06, y: 0.84, z: 0.11, r: 0.035 });
            return { height: 2.05, weapon: ghost, idle: (t) => {
                ghost.position.y = 0.95 + Math.sin(t * 1.5) * 0.06;
                for (const { bar, k } of bars) {
                    const tear = Math.sin(t * 2.1 - k * 0.5) > 0.93 ? 0.16 : 0;
                    bar.position.x = tear + Math.sin(t * 37 + k * 5) * 0.012;
                    bar.material.color.setScalar(0.45 + 0.5 * Math.abs(Math.sin(t * 29 + k * 7.3)));
                }
            } };
        },
        laughTrack(body) {
            const [gum, tooth] = [shine(0xd83858), lambert(0xfcf6e8)];
            const set = joint(body, 0, 0.32, 0);
            const jaw = (up) => {
                const half = joint(set, 0, 0, -0.18);
                const s = up ? 1 : -1;
                part(half, new THREE.TorusGeometry(0.26, 0.085, 8, 20, Math.PI).rotateX(Math.PI / 2), gum, 0, s * 0.13, 0.18).scale.z = 1.15;
                for (let k = 0; k < 9; k++) {
                    const a = 0.2 + (k / 8) * (Math.PI - 0.4);
                    part(half, box(0.075, 0.12, 0.05), tooth, Math.cos(a) * 0.27, s * 0.055, 0.18 + Math.sin(a) * 0.31).rotation.y = Math.PI / 2 - a;
                }
                return half;
            };
            const [upper, lower] = [jaw(true), jaw(false)];
            [-1, 1].forEach((side) => part(body, new THREE.CapsuleGeometry(0.07, 0.12, 4, 8).rotateX(Math.PI / 2), lambert(0xf0c030), side * 0.14, 0.06, 0.05)); // wind-up feet
            eyes(upper, 0x181818, { x: 0.1, y: 0.225, z: 0.4, r: 0.035 });
            return { height: 0.8, weapon: set, idle: (t, _b, walk = 0) => {
                const chatter = Math.abs(Math.sin(t * 13)) * (0.18 + 0.25 * walk);
                upper.rotation.x = -chatter;
                lower.rotation.x = chatter * 0.4;
                set.position.y = 0.32 + Math.abs(Math.sin(t * 13)) * 0.04;
            } };
        },
        testCard(body) {
            const shell = lambert(0x2c2c34);
            const model = figure(body, { height: 2.1, limb: shell, trunk: shell, bulk: 0.4, square: true });
            const screen = joint(model.chest, 0, 0.12, 0);
            part(screen, box(1.3, 1.05, 0.62), shell);
            [0xe8e8e8, 0xe8d820, 0x20c8d8, 0x30b840, 0xd030b0, 0xd02828, 0x2838c8].forEach((color, k) => part(screen, box(0.165, 0.6, 0.01), glow(color, 1.1), (k - 3) * 0.165, 0.13, 0.315));
            part(screen, box(1.155, 0.24, 0.01), glow(0x181820, 1), 0, -0.3, 0.315);
            const sign = part(screen, box(0.5, 0.07, 0.01), glow(0xf0f0f0, 1.1), 0, -0.3, 0.322);
            [-1, 1].forEach((side) => (part(screen, rod(0.012, 0.8), shine(0xb0b4bc), side * 0.2, 0.88, 0).rotation.z = -side * 0.45)); // rabbit ears
            model.hands.forEach((hand) => part(hand, box(0.24, 0.24, 0.24), shell));
            model.arms.forEach((arm, k) => (arm.position.x = (k ? 1 : -1) * 0.78));
            return standing(model, 2.5, (t) => { sign.visible = t % 1.4 < 0.9; screen.position.x = Math.sin(t * 41) > 0.96 ? 0.03 : 0; });
        },
    };
}
