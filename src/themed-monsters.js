// Built-in models for the depth bands' own creatures (combat.js, `band`): stand-ins until generated
// ones arrive (generated-characters.js uses those first). Each builder fills `body` like the ones in
// monsters.js, which hands over its building blocks, and returns { height, weapon?, idle(time, body, walk) }.
// Water creatures are built round the bottom of their pool (y = 0): the surface is about 0.3 m up.
import * as THREE from 'three';

/** The shapes shared by the themed monsters here and in deep-models.js, made from monsters.js's building blocks. */
export function modelKit({ part, joint, lambert, glow }) {
    const shine = (color, extra = {}) => new THREE.MeshPhongMaterial({ color, shininess: 90, specular: 0x888888, ...extra });
    const ghostly = (color, opacity) => new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.35, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
    const eyes = (parent, color, { x, y, z, r }) => [-1, 1].map((side) => part(parent, new THREE.SphereGeometry(r, 8, 6), glow(color), side * x, y, z));

    /**
     * A long body of `count` beads that waves from side to side, its raised head the weapon. `radius(k)`
     * is a bead's size, `lift(k)` how high its middle is, both by its place from the head (0) back.
     */
    function snake(body, { count, spacing, radius, lift, material, sway = 0.1, speed = 4 }) {
        const front = (count * spacing) / 2;
        const beads = Array.from({ length: count }, (_, k) => {
            const bead = part(body, new THREE.SphereGeometry(radius(k), 12, 8), material(k), 0, lift(k), front - k * spacing);
            bead.scale.z = 1.3;
            return bead;
        });
        const head = joint(body, 0, lift(0), front);
        return {
            head,
            beads,
            idle: (t, _body, walk = 0) => {
                const pace = t * speed * (1 + walk);
                beads.forEach((bead, k) => (bead.position.x = Math.sin(pace - k * 0.55) * sway * Math.min(1, k / 4)));
            },
        };
    }

    // A hooded robe with nobody in it, floating a hand's breadth off the floor.
    function emptyRobe(body, { height, cloth, trim, inside, eye }) {
        const h = height;
        const robe = joint(body, 0, 0.12, 0);
        const fabric = lambert(cloth, { side: THREE.DoubleSide });
        const hem = lambert(trim, { side: THREE.DoubleSide });
        part(robe, new THREE.CylinderGeometry(h * 0.11, h * 0.24, h * 0.72, 14, 1, true), fabric, 0, h * 0.38, 0);
        part(robe, new THREE.CylinderGeometry(h * 0.242, h * 0.255, h * 0.05, 14, 1, true), hem, 0, h * 0.04, 0);
        part(robe, new THREE.SphereGeometry(h * 0.13, 14, 10), fabric, 0, h * 0.74, 0).scale.set(1.35, 0.6, 0.9); // shoulders
        const hood = joint(robe, 0, h * 0.87, 0);
        part(hood, new THREE.SphereGeometry(h * 0.105, 14, 12), fabric).scale.set(1, 1.2, 1.05);
        part(hood, new THREE.ConeGeometry(h * 0.07, h * 0.16, 10), fabric, 0, h * 0.09, -h * 0.05).rotation.x = -0.7;
        part(hood, new THREE.SphereGeometry(h * 0.08, 12, 10), new THREE.MeshBasicMaterial({ color: inside }), 0, -h * 0.01, h * 0.045).scale.set(0.9, 1.15, 0.9);
        if (eye) eyes(hood, eye, { x: h * 0.03, y: h * 0.01, z: h * 0.115, r: h * 0.012 });
        const arms = [-1, 1].map((side) => {
            const shoulder = joint(robe, side * h * 0.15, h * 0.75, 0);
            part(shoulder, new THREE.CylinderGeometry(h * 0.035, h * 0.075, h * 0.34, 10, 1, true).translate(0, -h * 0.17, 0), fabric);
            part(shoulder, new THREE.CylinderGeometry(h * 0.076, h * 0.08, h * 0.03, 10, 1, true), hem, 0, -h * 0.34, 0);
            return shoulder;
        });
        return { robe, hood, arms, idle: (t) => (robe.position.y = 0.12 + Math.sin(t * 1.7) * 0.05) };
    }

    return { shine, ghostly, eyes, snake, emptyRobe };
}

export function themedBuilders(tools) {
    const { part, joint, lambert, glow, skeleton } = tools;
    const { shine, ghostly, eyes, snake, emptyRobe } = modelKit(tools);
    return {
        // ---- The Upper Halls ----

        // Lichen: a knee-high clump of pale cups and fronds that leans toward you.
        lichen(body) {
            const clump = joint(body, 0, 0, 0);
            const colors = [0x7a9a78, 0xa8c8a0, 0xc8d8b0];
            for (let k = 0; k < 13; k++) {
                const angle = k * 2.4;
                const out = 0.05 + (k % 5) * 0.07;
                const tall = 0.42 - out * 0.7;
                const stalk = joint(clump, Math.cos(angle) * out, 0, Math.sin(angle) * out);
                stalk.rotation.set(Math.sin(angle) * out, 0, -Math.cos(angle) * out);
                part(stalk, new THREE.CylinderGeometry(0.018, 0.03, tall, 6), lambert(colors[k % 3]), 0, tall / 2, 0);
                part(stalk, new THREE.ConeGeometry(0.075, 0.07, 9, 1, true).rotateX(Math.PI), lambert(colors[(k + 1) % 3], { side: THREE.DoubleSide }), 0, tall, 0);
            }
            part(clump, new THREE.SphereGeometry(0.36, 14, 8), lambert(0x5a7a5c), 0, 0, 0).scale.y = 0.22;
            return { height: 0.5, weapon: clump, idle: (t) => (clump.rotation.z = Math.sin(t * 1.3) * 0.08) };
        },

        // Bookworm: a cream grub as long as an arm, ink-stained, in a pair of reading spectacles.
        bookworm(body) {
            const pages = [0xf0e4c4, 0xe0cfa4];
            const model = snake(body, { count: 8, spacing: 0.12, radius: (k) => 0.13 - Math.abs(k - 3) * 0.012, lift: (k) => (k === 0 ? 0.3 : k === 1 ? 0.2 : 0.12), material: (k) => lambert(pages[k % 2]), sway: 0.05 });
            const { head } = model;
            part(head, new THREE.SphereGeometry(0.14, 14, 10), lambert(0x8a5a34), 0, 0.02, 0.03);
            [-1, 1].forEach((side) => {
                part(head, new THREE.SphereGeometry(0.035, 8, 6), lambert(0x101010), side * 0.06, 0.05, 0.14);
                part(head, new THREE.TorusGeometry(0.052, 0.009, 6, 16), lambert(0xd8b040), side * 0.06, 0.05, 0.165);
                part(head, new THREE.ConeGeometry(0.022, 0.09, 6).rotateX(Math.PI / 2), lambert(0x2a1a10), side * 0.035, -0.06, 0.16).rotation.y = -side * 0.4;
            });
            part(head, new THREE.BoxGeometry(0.03, 0.009, 0.009), lambert(0xd8b040), 0, 0.05, 0.17);
            return { height: 0.5, weapon: head, idle: model.idle };
        },

        // ---- The Crypts ----

        // Crawling hand: grey, severed at the wrist, up on its fingertips. Half as big again as a man's, to be seen.
        cryptHand(body) {
            const flesh = lambert(0x9aa088);
            const palm = joint(body, 0, 0.17, 0);
            part(palm, new THREE.SphereGeometry(0.12, 12, 10), flesh).scale.set(1, 0.5, 1.15);
            part(palm, new THREE.CylinderGeometry(0.06, 0.07, 0.14, 10).rotateX(Math.PI / 2), flesh, 0, 0.01, -0.17);
            part(palm, new THREE.CylinderGeometry(0.052, 0.052, 0.01, 10).rotateX(Math.PI / 2), lambert(0x6a1a1a), 0, 0.01, -0.245);
            part(palm, new THREE.CylinderGeometry(0.018, 0.018, 0.05, 6).rotateX(Math.PI / 2), lambert(0xe8e2cf), 0, 0.01, -0.26);
            const fingers = [[-0.08, 0.1, -0.35], [-0.03, 0.125, -0.1], [0.03, 0.125, 0.1], [0.08, 0.1, 0.35], [0.11, -0.01, 1.2]].map(([x, z, turn], k) => {
                const knuckle = joint(palm, x, 0.01, z);
                knuckle.rotation.y = turn;
                const bend = joint(knuckle, 0, 0, 0);
                part(bend, new THREE.CapsuleGeometry(0.024, 0.1, 4, 6).rotateX(Math.PI / 2), flesh, 0, 0.03, 0.05).rotation.x = -0.5;
                part(bend, new THREE.CapsuleGeometry(0.021, 0.14, 4, 6), flesh, 0, -0.06, 0.12).rotation.x = -0.25;
                part(bend, new THREE.SphereGeometry(0.018, 6, 4), lambert(0x3a3428), 0, -0.14, 0.145);
                return { bend, phase: k * 1.9 };
            });
            return {
                height: 0.35,
                weapon: palm,
                idle: (t, _body, walk = 0) => {
                    for (const { bend, phase } of fingers) bend.rotation.x = Math.sin(t * (4 + 14 * walk) + phase) * (0.1 + 0.35 * walk);
                },
            };
        },

        // Wailing shade: a tattered pale shape with a mouth far too long.
        wailingShade(body) {
            const shade = joint(body, 0, 0.35, 0);
            const mist = ghostly(0xa8c0f0, 0.45);
            part(shade, new THREE.CylinderGeometry(0.13, 0.3, 1.05, 14, 1, true), mist, 0, 0.55, 0);
            part(shade, new THREE.SphereGeometry(0.17, 14, 12), ghostly(0xd8e4ff, 0.7), 0, 1.22, 0).scale.set(0.85, 1.2, 0.9);
            const mouth = part(shade, new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshBasicMaterial({ color: 0x0a0a18 }), 0, 1.13, 0.13);
            [-1, 1].forEach((side) => part(shade, new THREE.SphereGeometry(0.032, 8, 6), new THREE.MeshBasicMaterial({ color: 0x0a0a18 }), side * 0.06, 1.28, 0.135));
            const rags = Array.from({ length: 8 }, (_, k) => {
                const angle = (k / 8) * Math.PI * 2;
                const rag = joint(shade, Math.cos(angle) * 0.24, 0.08, Math.sin(angle) * 0.24);
                part(rag, new THREE.ConeGeometry(0.09, 0.36, 4).rotateX(Math.PI), mist, 0, -0.14, 0);
                return rag;
            });
            const arms = [-1, 1].map((side) => {
                const arm = joint(shade, side * 0.16, 1.0, 0.03);
                part(arm, new THREE.ConeGeometry(0.05, 0.62, 8).rotateX(-Math.PI / 2), mist, 0, 0, 0.3);
                return arm;
            });
            return {
                height: 1.75,
                weapon: shade,
                idle: (t) => {
                    shade.position.y = 0.35 + Math.sin(t * 1.6) * 0.1;
                    mouth.scale.y = 1.6 + Math.sin(t * 2.3) * 0.6;
                    rags.forEach((rag, k) => (rag.rotation.x = Math.sin(t * 3 + k * 1.3) * 0.35));
                    arms.forEach((arm, k) => (arm.rotation.x = 0.15 + Math.sin(t * 1.9 + k * 2) * 0.25));
                },
            };
        },

        // Bone hound: a big dog's skeleton, wagging what is left of its tail.
        boneHound(body) {
            const bone = lambert(0xe0d8c0);
            const stick = (parent, length, thick, x, y, z) => part(parent, new THREE.CapsuleGeometry(thick, length, 4, 6), bone, x, y, z);
            part(body, new THREE.CapsuleGeometry(0.035, 0.75, 4, 6).rotateX(Math.PI / 2), bone, 0, 0.68, 0);
            for (let k = 0; k < 9; k++) part(body, new THREE.SphereGeometry(0.045, 6, 4), bone, 0, 0.7, 0.4 - k * 0.1); // knuckles of the spine
            for (let k = 0; k < 5; k++) part(body, new THREE.TorusGeometry(0.15 - Math.abs(k - 1) * 0.014, 0.017, 5, 14), bone, 0, 0.55, 0.32 - k * 0.09).scale.y = 1.15;
            part(body, new THREE.SphereGeometry(0.1, 10, 8), bone, 0, 0.64, -0.36).scale.set(1.2, 0.8, 1);
            const legs = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([side, end]) => {
                const hip = joint(body, side * 0.12, 0.62, end * 0.34);
                stick(hip, 0.24, 0.026, 0, -0.15, -end * 0.02).rotation.x = end * 0.2;
                stick(hip, 0.24, 0.02, 0, -0.43, -end * 0.02).rotation.x = -end * 0.15;
                part(hip, new THREE.SphereGeometry(0.045, 6, 4), bone, 0, -0.585, 0.03).scale.set(1, 0.6, 1.5);
                return { hip, phase: side === end ? 0 : Math.PI };
            });
            const neck = joint(body, 0, 0.7, 0.42);
            stick(neck, 0.18, 0.035, 0, 0.08, 0.06).rotation.x = 0.7;
            const head = joint(neck, 0, 0.2, 0.16);
            part(head, new THREE.SphereGeometry(0.11, 12, 10), bone);
            part(head, new THREE.BoxGeometry(0.1, 0.06, 0.24), bone, 0, -0.02, 0.18);
            const jaw = joint(head, 0, -0.06, 0.04);
            part(jaw, new THREE.BoxGeometry(0.085, 0.025, 0.25), bone, 0, -0.03, 0.13);
            for (let k = 0; k < 8; k++) part(head, new THREE.ConeGeometry(0.012, 0.05, 4).rotateX(Math.PI), lambert(0xfffbe8), (k % 2 ? 1 : -1) * 0.042, -0.065, 0.13 + Math.floor(k / 2) * 0.05);
            [-1, 1].forEach((side) => part(head, new THREE.SphereGeometry(0.034, 8, 6), lambert(0x101010), side * 0.06, 0.03, 0.08));
            eyes(head, 0x60ff90, { x: 0.064, y: 0.032, z: 0.106, r: 0.014 });
            const tail = joint(body, 0, 0.68, -0.42);
            for (let k = 0; k < 5; k++) part(tail, new THREE.SphereGeometry(0.032 - k * 0.004, 6, 4), bone, 0, 0.03 + k * 0.05, -0.04 - k * 0.05);
            return {
                height: 1.05,
                weapon: neck,
                idle: (t, _body, walk = 0) => {
                    for (const { hip, phase } of legs) hip.rotation.x = Math.sin(t * 13 + phase) * 0.6 * walk;
                    tail.rotation.y = Math.sin(t * 9) * 0.5;
                    jaw.rotation.x = 0.15 + Math.max(0, Math.sin(t * 2.2)) * 0.25;
                },
            };
        },

        // Flying skull: man-sized and half again, at head height, chattering, with a trail of green fire.
        flyingSkull(body) {
            const skull = joint(body, 0, 1.35, 0);
            const bone = lambert(0xe8e0c8);
            part(skull, new THREE.SphereGeometry(0.2, 16, 12), bone, 0, 0.03, -0.02).scale.set(0.92, 1, 1.1);
            part(skull, new THREE.BoxGeometry(0.2, 0.12, 0.14), bone, 0, -0.12, 0.11);
            part(skull, new THREE.ConeGeometry(0.025, 0.05, 3), lambert(0x18140e), 0, -0.05, 0.195);
            [-1, 1].forEach((side) => part(skull, new THREE.SphereGeometry(0.056, 10, 8), lambert(0x18140e), side * 0.075, 0.02, 0.155));
            eyes(skull, 0x70ff80, { x: 0.075, y: 0.02, z: 0.205, r: 0.019 });
            const jaw = joint(skull, 0, -0.14, 0.02);
            part(jaw, new THREE.BoxGeometry(0.17, 0.05, 0.17), bone, 0, -0.07, 0.08);
            for (let k = 0; k < 6; k++) {
                part(skull, new THREE.BoxGeometry(0.02, 0.035, 0.012), lambert(0xfffbe8), -0.065 + k * 0.026, -0.19, 0.18);
                part(jaw, new THREE.BoxGeometry(0.02, 0.03, 0.012), lambert(0xfffbe8), -0.065 + k * 0.026, -0.035, 0.16);
            }
            const flames = Array.from({ length: 5 }, (_, k) => part(skull, new THREE.ConeGeometry(0.13 - k * 0.02, 0.26, 8, 1, true).rotateX(-Math.PI / 2), ghostly(0x50e070, 0.5 - k * 0.07), 0, 0.03, -0.24 - k * 0.09));
            return {
                height: 1.75,
                weapon: skull,
                idle: (t) => {
                    skull.position.set(Math.sin(t * 1.9) * 0.12, 1.35 + Math.sin(t * 3.3) * 0.09, 0);
                    skull.rotation.z = Math.sin(t * 2.7) * 0.18;
                    jaw.rotation.x = Math.max(0, Math.sin(t * 15)) * 0.35 * (Math.sin(t * 1.3) > 0 ? 1 : 0.1);
                    flames.forEach((flame, k) => flame.scale.setScalar(1 + Math.sin(t * 14 + k * 1.7) * 0.2));
                },
            };
        },

        // Winding sheet: a stained burial shroud standing up by itself, its loose ends feeling about.
        windingSheet(body) {
            const sheet = joint(body, 0, 0.1, 0);
            const linen = lambert(0xe0d6bc, { side: THREE.DoubleSide });
            const stained = lambert(0xb4a684, { side: THREE.DoubleSide });
            const wraps = Array.from({ length: 9 }, (_, k) => {
                const wide = [0.17, 0.2, 0.23, 0.26, 0.29, 0.31, 0.29, 0.21, 0.15][k];
                const wrap = part(sheet, new THREE.CylinderGeometry(wide * 0.93, wide, 0.21, 14, 1, true), k % 3 === 1 ? stained : linen, 0, 0.1 + k * 0.175, 0);
                wrap.scale.z = 0.72;
                wrap.rotation.set(0.1, 0, k % 2 ? 0.14 : -0.14);
                return wrap;
            });
            part(sheet, new THREE.SphereGeometry(0.15, 12, 10), linen, 0, 1.56, 0).scale.set(1, 1.05, 0.8);
            [-1, 1].forEach((side) => part(sheet, new THREE.SphereGeometry(0.034, 8, 6), new THREE.MeshBasicMaterial({ color: 0x1a1410 }), side * 0.055, 1.58, 0.105).scale.set(1, 1.3, 0.6)); // hollows where a face pressed
            part(sheet, new THREE.SphereGeometry(0.04, 8, 6), new THREE.MeshBasicMaterial({ color: 0x1a1410 }), 0, 1.48, 0.105).scale.set(0.8, 1.4, 0.6);
            const ends = [-1, 1].map((side) => {
                const links = [];
                let from = joint(sheet, side * 0.27, 1.2, 0.05);
                for (let k = 0; k < 6; k++) {
                    part(from, new THREE.PlaneGeometry(0.13 - k * 0.008, 0.17).rotateX(-Math.PI / 2).translate(0, 0, 0.08), k % 2 ? stained : linen);
                    links.push(from);
                    from = joint(from, 0, 0, 0.155);
                }
                return { links, side };
            });
            return {
                height: 1.85,
                weapon: sheet,
                idle: (t, _body, walk = 0) => {
                    sheet.position.y = 0.1 + Math.sin(t * 1.8) * 0.04;
                    wraps.forEach((wrap, k) => (wrap.position.x = Math.sin(t * (2 + 3 * walk) - k * 0.5) * 0.035));
                    for (const { links, side } of ends) links.forEach((link, k) => link.rotation.set(Math.sin(t * 2.4 - k * 0.8 + side) * 0.3, side * (k ? -0.1 : 0.5) + Math.sin(t * 1.7 - k) * 0.12, 0));
                },
            };
        },

        // Corpse candle: a tall cold blue flame over a stub of grave wax that nobody is holding.
        corpseCandle(body) {
            const candle = joint(body, 0, 0.75, 0);
            const wax = lambert(0xd8dcc8);
            part(candle, new THREE.CylinderGeometry(0.075, 0.09, 0.34, 12), wax, 0, 0, 0);
            for (let k = 0; k < 7; k++) part(candle, new THREE.CapsuleGeometry(0.018, 0.05 + (k % 3) * 0.05, 4, 6), wax, Math.cos(k * 0.9) * 0.082, 0.1 - (k % 3) * 0.03, Math.sin(k * 0.9) * 0.082);
            part(candle, new THREE.ConeGeometry(0.075, 0.14, 10).rotateX(Math.PI), wax, 0, -0.23, 0);
            const flame = joint(candle, 0, 0.2, 0);
            const layers = [[0.05, 0.3, 0xf0fbff, 0.95], [0.1, 0.52, 0x70c0ff, 0.55], [0.17, 0.72, 0x3070ff, 0.3]].map(([r, tall, color, opacity]) =>
                part(flame, new THREE.LatheGeometry([[0, 0], [0.7, 0.12], [1, 0.28], [0.75, 0.52], [0.3, 0.8], [0, 1]].map(([x, y]) => new THREE.Vector2(x * r, y * tall)), 14), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false })));
            const face = [[-0.045, 0.27, 0.028], [0.045, 0.27, 0.028], [0, 0.16, 0.034]].map(([x, y, r]) => part(flame, new THREE.SphereGeometry(r, 8, 6), new THREE.MeshBasicMaterial({ color: 0x0a1a4a }), x, y, 0.13));
            face[2].scale.y = 1.5;
            const sparks = Array.from({ length: 6 }, (_, k) => ({ spark: part(candle, new THREE.SphereGeometry(0.022, 6, 4), glow(0x90d0ff)), k }));
            return {
                height: 1.75,
                weapon: candle,
                idle: (t) => {
                    candle.position.y = 0.75 + Math.sin(t * 1.4) * 0.09;
                    layers.forEach((layer, k) => layer.scale.set(1 + Math.sin(t * 11 + k * 2) * 0.08, 1 + Math.sin(t * 8 + k * 1.4) * 0.1, 1 + Math.cos(t * 10 + k) * 0.08));
                    sparks.forEach(({ spark, k }) => spark.position.set(Math.cos(t * 1.6 + k * 1.05) * 0.3, 0.1 + Math.sin(t * 2.3 + k * 2) * 0.28, Math.sin(t * 1.6 + k * 1.05) * 0.3));
                },
            };
        },

        // Bloated corpse: a dead man blown up like a bladder, his shirt long since burst.
        bloatedCorpse(body) {
            const skin = shine(0x8a9a62);
            const cloth = lambert(0x4a4050);
            const trunk = joint(body, 0, 0.62, 0);
            const belly = part(trunk, new THREE.SphereGeometry(0.44, 20, 14), skin, 0, 0.35, 0.04);
            for (let k = 0; k < 9; k++) {
                const [around, up] = [-1.2 + (k % 5) * 0.6, -0.35 + Math.floor(k / 3) * 0.36];
                part(belly, new THREE.SphereGeometry(0.045 + (k % 3) * 0.016, 8, 6), lambert([0x6a3a5a, 0xb8b050, 0x5a4a60][k % 3]), Math.sin(around) * Math.cos(up) * 0.42, Math.sin(up) * 0.42, Math.cos(around) * Math.cos(up) * 0.42).scale.setScalar(0.8);
            }
            part(trunk, new THREE.CylinderGeometry(0.3, 0.27, 0.26, 14), cloth, 0, -0.03, 0);
            [-1, 1].forEach((side) => part(trunk, new THREE.SphereGeometry(0.3, 12, 8, 0, Math.PI), cloth, side * 0.2, 0.5, -0.06).rotation.y = side * Math.PI / 2); // what is left of the shirt
            const legs = [-1, 1].map((side) => {
                const hip = joint(body, side * 0.16, 0.58, 0);
                part(hip, new THREE.CapsuleGeometry(0.11, 0.3, 4, 8), cloth, 0, -0.24, 0);
                part(hip, new THREE.SphereGeometry(0.1, 8, 6), skin, 0, -0.52, 0.05).scale.set(1, 0.6, 1.5);
                return { hip, side };
            });
            const arms = [-1, 1].map((side) => {
                const shoulder = joint(trunk, side * 0.38, 0.6, 0);
                part(shoulder, new THREE.CapsuleGeometry(0.085, 0.42, 4, 8), skin, side * 0.12, -0.22, 0.04).rotation.z = side * 0.5;
                part(shoulder, new THREE.SphereGeometry(0.095, 8, 6), skin, side * 0.25, -0.48, 0.05);
                return shoulder;
            });
            const head = joint(trunk, 0, 0.86, 0.06);
            part(head, new THREE.SphereGeometry(0.15, 14, 10), skin).scale.set(1.1, 0.95, 1);
            part(head, new THREE.SphereGeometry(0.05, 8, 6), lambert(0x20180e), 0, -0.05, 0.125).scale.set(1.3, 0.8, 0.6);
            eyes(head, 0xe8e8b0, { x: 0.055, y: 0.035, z: 0.13, r: 0.024 });
            return {
                height: 1.75,
                weapon: trunk,
                idle: (t, _body, walk = 0) => {
                    belly.scale.setScalar(1 + Math.sin(t * 2) * 0.045);
                    trunk.rotation.z = Math.sin(t * (1.2 + 4 * walk)) * (0.05 + 0.09 * walk);
                    legs.forEach(({ hip, side }) => (hip.rotation.x = Math.sin(t * 6) * side * 0.4 * walk));
                    arms.forEach((arm, k) => (arm.rotation.x = -0.25 + Math.sin(t * 1.5 + k * 2) * 0.12));
                    head.rotation.z = Math.sin(t * 0.9) * 0.2;
                },
            };
        },

        // Tomb guard: a tall skeleton in green old bronze, with a shield it was buried under.
        tombGuard(body) {
            const guard = joint(body, 0, 0, 0);
            guard.scale.setScalar(1.12);
            const model = skeleton(guard);
            const bronze = shine(0x7a8a5a);
            const trim = shine(0xb08a40);
            part(guard, new THREE.CylinderGeometry(0.2, 0.16, 0.42, 14), bronze, 0, 1.25, 0).scale.z = 0.8; // breastplate
            part(guard, new THREE.TorusGeometry(0.165, 0.022, 6, 18).rotateX(Math.PI / 2), trim, 0, 1.04, 0).scale.z = 0.85;
            for (let k = 0; k < 8; k++) part(guard, new THREE.BoxGeometry(0.09, 0.22, 0.02), k % 2 ? bronze : trim, Math.sin((k / 8) * Math.PI * 2) * 0.17, 0.91, Math.cos((k / 8) * Math.PI * 2) * 0.14).rotation.y = (k / 8) * Math.PI * 2;
            [-1, 1].forEach((side) => {
                part(guard, new THREE.SphereGeometry(0.1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), bronze, side * 0.23, 1.42, 0);
                part(guard, new THREE.CylinderGeometry(0.052, 0.042, 0.3, 10), bronze, side * 0.1, 0.24, 0.005); // greaves
            });
            part(guard, new THREE.SphereGeometry(0.155, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), bronze, 0, 1.625, -0.01);
            part(guard, new THREE.TorusGeometry(0.15, 0.018, 6, 20).rotateX(Math.PI / 2), trim, 0, 1.635, -0.01);
            part(guard, new THREE.BoxGeometry(0.03, 0.17, 0.32), lambert(0x7a2028), 0, 1.81, -0.03); // the crest, moth-eaten
            const shield = joint(guard, 0.27, 1.05, 0.2);
            shield.rotation.y = 0.25;
            part(shield, new THREE.CylinderGeometry(0.27, 0.27, 0.035, 22).rotateX(Math.PI / 2), bronze);
            part(shield, new THREE.TorusGeometry(0.265, 0.022, 6, 24), trim);
            part(shield, new THREE.SphereGeometry(0.075, 10, 8), trim, 0, 0, 0.02).scale.z = 0.6;
            return { height: 2.15, weapon: model.weapon, idle: model.idle };
        },

        // ---- The Drowned Caves ----

        // Giant eel: three metres of olive muscle, its head reared out of the pool.
        giantEel(body) {
            const back = shine(0x4a5a34);
            const model = snake(body, { count: 15, spacing: 0.17, radius: (k) => 0.17 - Math.max(0, k - 4) * 0.011, lift: (k) => [0.72, 0.6, 0.42, 0.28][k] ?? 0.2, material: () => back, sway: 0.22 });
            const { head } = model;
            part(head, new THREE.SphereGeometry(0.17, 14, 10), back, 0, 0.02, 0.1).scale.set(0.9, 0.75, 1.5);
            const jaw = joint(head, 0, -0.05, 0.02);
            part(jaw, new THREE.SphereGeometry(0.13, 12, 8), shine(0xa8a070), 0, -0.05, 0.14).scale.set(0.85, 0.4, 1.4);
            for (let k = 0; k < 8; k++) part(head, new THREE.ConeGeometry(0.013, 0.06, 5).rotateX(Math.PI), lambert(0xfff8e0), (k % 2 ? 1 : -1) * 0.07, -0.07, 0.12 + Math.floor(k / 2) * 0.055);
            eyes(head, 0xffe070, { x: 0.1, y: 0.07, z: 0.2, r: 0.025 });
            model.beads.slice(3).forEach((bead, k) => part(bead, new THREE.BoxGeometry(0.02, 0.12, 0.16), lambert(0x2a3820), 0, 0.17 - k * 0.011, 0)); // the fin along its back
            const { idle } = model;
            return { height: 1.0, weapon: head, idle: (t, b, walk) => { idle(t, b, walk); jaw.rotation.x = 0.25 + Math.sin(t * 2) * 0.15; } };
        },

        // Electric eel: blunt, slate blue, with a line of lights down each side that pulses before it bites.
        electricEel(body) {
            const hide = shine(0x26364e);
            const model = snake(body, { count: 13, spacing: 0.17, radius: (k) => 0.18 - Math.max(0, k - 3) * 0.012, lift: (k) => [0.6, 0.5, 0.36, 0.26][k] ?? 0.2, material: () => hide, sway: 0.18, speed: 6 });
            const { head } = model;
            part(head, new THREE.SphereGeometry(0.2, 14, 10), hide, 0, 0, 0.08).scale.set(1, 0.7, 1.2);
            part(head, new THREE.SphereGeometry(0.17, 12, 8), shine(0xd07040), 0, -0.06, 0.09).scale.set(0.95, 0.5, 1.15);
            eyes(head, 0xa0f0ff, { x: 0.12, y: 0.07, z: 0.18, r: 0.022 });
            const light = new THREE.MeshBasicMaterial({ color: 0x60d0ff });
            const lights = [];
            for (let k = 0; k < 9; k++) for (const side of [-1, 1]) lights.push({ dot: part(body, new THREE.SphereGeometry(0.03, 6, 4), light, 0, 0.3, 0.55 - k * 0.17), side, k: k + 3 });
            const { idle } = model;
            return {
                height: 0.85,
                weapon: head,
                idle: (t, b, walk = 0) => {
                    idle(t, b, walk);
                    light.color.setHSL(0.54, 1, 0.45 + 0.35 * Math.max(0, Math.sin(t * 5)) ** 4);
                    for (const { dot, side, k } of lights) dot.position.x = Math.sin(t * 6 * (1 + walk) - k * 0.55) * 0.18 * Math.min(1, k / 4) + side * (0.17 - Math.max(0, k - 3) * 0.011);
                },
            };
        },

        // Jellyfish: a bell a metre across, riding high in the water, trailing threads.
        jellyfish(body) {
            const bell = joint(body, 0, 0.75, 0);
            const skin = new THREE.MeshPhongMaterial({ color: 0xc090f0, emissive: 0x4a2070, transparent: true, opacity: 0.6, shininess: 100, specular: 0xffffff, side: THREE.DoubleSide, depthWrite: false });
            part(bell, new THREE.SphereGeometry(0.42, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), skin).scale.y = 0.8;
            part(bell, new THREE.SphereGeometry(0.17, 12, 8), glow(0xf0b0ff), 0, 0.1, 0).scale.y = 0.6;
            const threads = Array.from({ length: 12 }, (_, k) => {
                const angle = (k / 12) * Math.PI * 2;
                const out = k % 3 === 0 ? 0.14 : 0.37;
                const thread = joint(bell, Math.cos(angle) * out, 0, Math.sin(angle) * out);
                part(thread, new THREE.CylinderGeometry(k % 3 === 0 ? 0.035 : 0.014, 0.004, 0.7, 5), ghostly(0xe0c0ff, 0.7), 0, -0.34, 0);
                return thread;
            });
            return {
                height: 1.15,
                weapon: bell,
                idle: (t) => {
                    const beat = Math.sin(t * 2.2);
                    bell.scale.set(1 - beat * 0.07, 1 + beat * 0.1, 1 - beat * 0.07);
                    bell.position.y = 0.75 + Math.sin(t * 2.2 - 0.8) * 0.07;
                    threads.forEach((thread, k) => thread.rotation.set(Math.sin(t * 1.5 + k) * 0.18, 0, Math.cos(t * 1.3 + k * 1.7) * 0.18));
                },
            };
        },

        // Crocodile: three and a half metres from snout to tail, belly to the ground.
        crocodile(body) {
            const hide = lambert(0x4a5a36);
            const pale = lambert(0xb0a878);
            const trunk = part(body, new THREE.CapsuleGeometry(0.27, 0.95, 6, 12).rotateX(Math.PI / 2), hide, 0, 0.36, 0);
            trunk.scale.set(1.2, 0.8, 1);
            part(body, new THREE.CapsuleGeometry(0.24, 0.9, 6, 12).rotateX(Math.PI / 2), pale, 0, 0.29, 0).scale.set(1.15, 0.7, 1);
            for (let k = 0; k < 7; k++) for (const x of [-0.14, 0, 0.14]) part(body, new THREE.ConeGeometry(0.045, 0.1, 4), lambert(0x36442a), x, 0.59 - Math.abs(x) * 0.25, 0.5 - k * 0.17);
            const tail = [];
            let from = joint(body, 0, 0.36, -0.62);
            for (let k = 0; k < 5; k++) {
                part(from, new THREE.CapsuleGeometry(0.19 - k * 0.032, 0.2, 4, 8).rotateX(Math.PI / 2), hide, 0, -k * 0.012, -0.13);
                part(from, new THREE.ConeGeometry(0.04, 0.13, 4), lambert(0x36442a), 0, 0.17 - k * 0.025, -0.13);
                tail.push(from);
                from = joint(from, 0, -0.02, -0.28);
            }
            const legs = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([side, end]) => {
                const hip = joint(body, side * 0.28, 0.32, end * 0.42);
                part(hip, new THREE.CapsuleGeometry(0.075, 0.2, 4, 8).rotateZ(Math.PI / 2), hide, side * 0.13, -0.02, 0);
                part(hip, new THREE.CapsuleGeometry(0.06, 0.16, 4, 8), hide, side * 0.27, -0.14, 0.02);
                part(hip, new THREE.SphereGeometry(0.08, 8, 6), hide, side * 0.28, -0.27, 0.07).scale.set(1, 0.5, 1.5);
                return { hip, phase: side === end ? 0 : Math.PI };
            });
            const head = joint(body, 0, 0.4, 0.68);
            part(head, new THREE.SphereGeometry(0.22, 12, 10), hide, 0, 0, 0.06).scale.set(1, 0.75, 1.1);
            part(head, new THREE.BoxGeometry(0.24, 0.09, 0.6), hide, 0, 0.02, 0.45);
            part(head, new THREE.SphereGeometry(0.12, 10, 8), hide, 0, 0.03, 0.74).scale.set(1, 0.5, 0.7);
            const jaw = joint(head, 0, -0.06, 0.1);
            part(jaw, new THREE.BoxGeometry(0.21, 0.06, 0.62), pale, 0, -0.03, 0.36);
            for (let k = 0; k < 12; k++) part(head, new THREE.ConeGeometry(0.018, 0.07, 4).rotateX(Math.PI), lambert(0xfff8e0), (k % 2 ? 1 : -1) * 0.105, -0.05, 0.22 + Math.floor(k / 2) * 0.095);
            [-1, 1].forEach((side) => {
                part(head, new THREE.SphereGeometry(0.06, 8, 6), hide, side * 0.11, 0.15, 0.1);
                part(head, new THREE.SphereGeometry(0.03, 8, 6), glow(0xffc030), side * 0.13, 0.17, 0.145);
            });
            return {
                height: 0.75,
                weapon: jaw,
                idle: (t, _body, walk = 0) => {
                    tail.forEach((piece, k) => (piece.rotation.y = Math.sin(t * (1.5 + 5 * walk) - k * 0.6) * (0.08 + 0.12 * walk)));
                    for (const { hip, phase } of legs) hip.rotation.y = Math.sin(t * 9 + phase) * 0.45 * walk;
                    head.rotation.y = Math.sin(t * 0.8) * 0.12;
                },
            };
        },

        // Giant crab: a shell a metre across, blue-black, one claw much bigger than the other.
        giantCrab(body) {
            const shell = shine(0x2a4a6a);
            const under = lambert(0xc8a888);
            const carapace = joint(body, 0, 0.45, 0);
            part(carapace, new THREE.SphereGeometry(0.42, 18, 12), shell).scale.set(1.25, 0.5, 0.95);
            part(carapace, new THREE.SphereGeometry(0.39, 16, 10), under, 0, -0.07, 0).scale.set(1.2, 0.42, 0.92);
            for (let k = 0; k < 9; k++) {
                const angle = Math.PI * (0.12 + (0.76 * k) / 8);
                part(carapace, new THREE.ConeGeometry(0.035, 0.1, 5).rotateX(Math.PI / 2), shell, Math.cos(angle) * 0.52, 0.02, Math.sin(angle) * 0.39).rotation.y = Math.PI / 2 - angle;
            }
            [-1, 1].forEach((side) => {
                part(carapace, new THREE.CylinderGeometry(0.015, 0.02, 0.16, 6), under, side * 0.12, 0.2, 0.32);
                part(carapace, new THREE.SphereGeometry(0.035, 8, 6), glow(0xff8040), side * 0.12, 0.29, 0.32);
            });
            const legs = [];
            for (const side of [-1, 1]) {
                for (let k = 0; k < 4; k++) {
                    const hip = joint(body, side * 0.42, 0.42, 0.16 - k * 0.16);
                    hip.rotation.y = side * (k - 1.2) * 0.28;
                    part(hip, new THREE.CapsuleGeometry(0.04, 0.26, 4, 6), shell, side * 0.14, 0.07, 0).rotation.z = -side * 1.05;
                    part(hip, new THREE.ConeGeometry(0.04, 0.56, 6).rotateX(Math.PI), shell, side * 0.33, -0.14, 0).rotation.z = side * 0.25;
                    legs.push({ hip, side, phase: k * 1.6 + (side > 0 ? 0 : Math.PI) });
                }
            }
            const claws = [-1, 1].map((side) => {
                const size = side < 0 ? 1.45 : 0.95;
                const arm = joint(body, side * 0.36, 0.42, 0.3);
                part(arm, new THREE.CapsuleGeometry(0.055, 0.2, 4, 8).rotateX(Math.PI / 2), shell, side * 0.06, 0, 0.12);
                part(arm, new THREE.SphereGeometry(0.12 * size, 12, 8), shell, side * 0.05, 0.02, 0.32).scale.set(0.75, 0.9, 1.2);
                part(arm, new THREE.ConeGeometry(0.055 * size, 0.26 * size, 7).rotateX(Math.PI / 2), under, side * 0.05, -0.04 * size, 0.32 + 0.2 * size);
                const pincer = joint(arm, side * 0.05, 0.06 * size, 0.36);
                part(pincer, new THREE.ConeGeometry(0.05 * size, 0.27 * size, 7).rotateX(Math.PI / 2), shell, 0, 0.02, 0.15 * size);
                return { arm, pincer };
            });
            return {
                height: 0.8,
                weapon: claws[0].arm,
                idle: (t, _body, walk = 0) => {
                    carapace.position.y = 0.45 + Math.sin(t * 2) * 0.015;
                    for (const { hip, side, phase } of legs) hip.rotation.z = side * Math.max(0, Math.sin(t * 12 + phase)) * 0.35 * walk;
                    claws.forEach(({ pincer }, k) => (pincer.rotation.x = -0.25 - Math.max(0, Math.sin(t * 2.6 + k * 2)) * 0.4));
                    claws[1].arm.rotation.y = Math.sin(t * 1.4) * 0.2;
                },
            };
        },

        // ---- The Sunken Cathedral ----

        // Hollow chorister: a white and red choir robe with nothing in the hood, holding its hymn book.
        hollowChorister(body) {
            const { robe, hood, arms, idle } = emptyRobe(body, { height: 1.7, cloth: 0xe8e0d0, trim: 0x9a2028, inside: 0x08060c, eye: 0xffd890 });
            part(robe, new THREE.CylinderGeometry(0.23, 0.31, 0.2, 14, 1, true), lambert(0x9a2028, { side: THREE.DoubleSide }), 0, 1.18, 0); // the collar
            arms.forEach((arm, k) => arm.rotation.set(-1.05, k ? -0.3 : 0.3, 0));
            const book = joint(robe, 0, 1.0, 0.5);
            book.rotation.x = 0.5;
            [-1, 1].forEach((side) => {
                part(book, new THREE.BoxGeometry(0.17, 0.02, 0.24), lambert(0x5a1a20), side * 0.085, 0, 0).rotation.z = side * 0.2;
                part(book, new THREE.BoxGeometry(0.155, 0.02, 0.22), lambert(0xf8f0d8), side * 0.085, 0.018, 0).rotation.z = side * 0.2;
            });
            return { height: 1.8, weapon: hood, idle: (t) => { idle(t); hood.rotation.z = Math.sin(t * 1.4) * 0.12; } };
        },

        // Censer bearer: taller, black and gold, swinging a brass censer on a chain.
        censerBearer(body) {
            const { arms, hood, idle } = emptyRobe(body, { height: 2.0, cloth: 0x2a2028, trim: 0xc89a30, inside: 0x140806, eye: 0xff7020 });
            const brass = shine(0xc89a30);
            part(hood, new THREE.TorusGeometry(0.2, 0.018, 8, 24), brass, 0, 0.12, -0.12); // a tarnished halo
            arms[1].rotation.x = -0.35;
            arms[0].rotation.x = -1.2;
            const chain = joint(arms[0], 0, -0.7, 0);
            part(chain, new THREE.CylinderGeometry(0.01, 0.01, 0.6, 5), brass, 0, -0.3, 0);
            part(chain, new THREE.SphereGeometry(0.12, 14, 10), brass, 0, -0.68, 0).scale.y = 0.85;
            part(chain, new THREE.ConeGeometry(0.09, 0.13, 10), brass, 0, -0.55, 0);
            const coals = part(chain, new THREE.TorusGeometry(0.115, 0.022, 6, 16).rotateX(Math.PI / 2), glow(0xff7020), 0, -0.66, 0);
            const smoke = Array.from({ length: 5 }, () => part(chain, new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ color: 0xd0a890, transparent: true, opacity: 0.3, depthWrite: false })));
            return {
                height: 2.15,
                weapon: arms[0],
                idle: (t) => {
                    idle(t);
                    chain.rotation.x = 1.2 + Math.sin(t * 2.4) * 0.5; // hangs down from the raised arm
                    coals.material.color.setHSL(0.06, 1, 0.5 + Math.sin(t * 7) * 0.1);
                    smoke.forEach((puff, k) => {
                        const age = (t * 0.5 + k / 5) % 1;
                        puff.position.set(Math.sin(k * 2 + t) * 0.07 * age, -0.5 + age * 0.6, 0);
                        puff.scale.setScalar(0.6 + age * 1.6);
                        puff.material.opacity = 0.35 * (1 - age);
                    });
                },
            };
        },

        // Stained glass golem: a saint out of a window, leaded panes and all, lit from inside.
        glassGolem(body) {
            const lead = lambert(0x24242a);
            const pane = (color) => new THREE.MeshPhongMaterial({ color, emissive: color, emissiveIntensity: 0.45, transparent: true, opacity: 0.85, shininess: 120, specular: 0xffffff, flatShading: true });
            const [blue, red, gold, green, white] = [0x2858d0, 0xc82840, 0xf0b830, 0x20905a, 0xe8e0d0].map(pane);
            // A block of glass with lead along its edges.
            const glass = (parent, [w, h, d], material, x, y, z) => {
                const block = part(parent, new THREE.BoxGeometry(w, h, d), material, x, y, z);
                for (const a of [-1, 1]) for (const b of [-1, 1]) {
                    part(block, new THREE.BoxGeometry(0.03, h + 0.03, 0.03), lead, (a * w) / 2, 0, (b * d) / 2);
                    part(block, new THREE.BoxGeometry(w + 0.03, 0.03, 0.03), lead, 0, (a * h) / 2, (b * d) / 2);
                    part(block, new THREE.BoxGeometry(0.03, 0.03, d + 0.03), lead, (a * w) / 2, (b * h) / 2, 0);
                }
                return block;
            };
            const legs = [-1, 1].map((side) => {
                const hip = joint(body, side * 0.18, 0.85, 0);
                glass(hip, [0.27, 0.4, 0.27], blue, 0, -0.2, 0);
                glass(hip, [0.3, 0.42, 0.32], side < 0 ? green : red, 0, -0.63, 0.02);
                return hip;
            });
            glass(body, [0.42, 0.42, 0.4], gold, 0, 1.08, 0);
            glass(body, [0.34, 0.5, 0.42], red, -0.19, 1.55, 0);
            glass(body, [0.34, 0.5, 0.42], blue, 0.19, 1.55, 0);
            const head = joint(body, 0, 1.98, 0);
            glass(head, [0.28, 0.32, 0.28], white, 0, 0, 0);
            eyes(head, 0xffffff, { x: 0.065, y: 0.03, z: 0.15, r: 0.025 });
            const halo = joint(head, 0, 0.05, -0.16);
            part(halo, new THREE.CylinderGeometry(0.33, 0.33, 0.03, 12).rotateX(Math.PI / 2), gold);
            part(halo, new THREE.TorusGeometry(0.33, 0.022, 6, 24), lead);
            for (let k = 0; k < 6; k++) part(halo, new THREE.BoxGeometry(0.015, 0.66, 0.04), lead).rotation.z = (k * Math.PI) / 6;
            const arms = [-1, 1].map((side) => {
                const shoulder = joint(body, side * 0.47, 1.72, 0);
                glass(shoulder, [0.22, 0.42, 0.24], side < 0 ? green : gold, 0, -0.2, 0);
                glass(shoulder, [0.24, 0.42, 0.28], side < 0 ? blue : red, 0, -0.64, 0.04);
                return shoulder;
            });
            return {
                height: 2.3,
                weapon: arms[0],
                idle: (t, _body, walk = 0) => {
                    legs.forEach((hip, k) => (hip.rotation.x = Math.sin(t * 5 + k * Math.PI) * 0.4 * walk));
                    arms[1].rotation.x = Math.sin(t * 5) * 0.3 * walk;
                    head.rotation.y = Math.sin(t * 0.6) * 0.25;
                    [blue, red, gold, green, white].forEach((m, k) => (m.emissiveIntensity = 0.4 + Math.sin(t * 1.3 + k * 1.2) * 0.15));
                },
            };
        },
    };
}
