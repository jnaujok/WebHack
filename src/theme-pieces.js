// The deep floors' own furniture (decor.js PIECES with a `proc` named here), built from primitives
// at real sizes. Each builder returns { group, update?(dt, time) }. A piece that stands against a
// wall has its back to -z and faces +z into the room; its origin is on the floor, or at the height
// decor.js hangs it.
import * as THREE from 'three';
import { fleshy } from './render/living.js';
import { aglow, phong, lambert as matte } from './render/surfaces.js';

const matt = (color, extra = {}) => matte({ color, ...extra });
const shiny = (color, extra = {}) => phong({ color, shininess: 90, specular: 0x999999, ...extra });
const bright = (color, extra = {}) => new THREE.MeshBasicMaterial({ color, ...extra });
const clear = (color, opacity, extra = {}) => phong({ color, transparent: true, opacity, shininess: 110, specular: 0xffffff, ...extra });
const BOTH = { side: THREE.DoubleSide };

function part(parent, geometry, material, x = 0, y = 0, z = 0) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const rod = (r, length, sides = 8) => new THREE.CylinderGeometry(r, r, length, sides);
const ball = (r) => new THREE.SphereGeometry(r, 12, 8);

// One builder's work: a group to fill, and what it returns if it moves.
const piece = (build) => () => {
    const group = new THREE.Group();
    const update = build(group);
    return update ? { group, update } : { group };
};

export const THEME_PIECES = {
    // ---- The Steamworks ----
    pipes: piece((g) => {
        const [brass, iron] = [shiny(0xb08840), shiny(0x6a5a50)];
        [[0.35, 0.09, brass], [0.75, 0.06, iron], [2.3, 0.11, brass]].forEach(([y, r, metal]) => part(g, rod(r, 1.95, 10).rotateZ(Math.PI / 2), metal, 0, y, 0));
        [-0.6, 0.5].forEach((x) => part(g, rod(0.07, 2.3), brass, x, 1.2, 0.03));
        for (const x of [-0.6, 0.5]) for (const y of [0.35, 2.3]) part(g, rod(0.13, 0.12, 10), iron, x, y, 0.03);
        const puff = part(g, ball(0.12), bright(0xe8e8e8, { transparent: true, opacity: 0.3, depthWrite: false }), 0.5, 1.5, 0.15);
        const phase = Math.random() * 3;
        return (dt, time) => {
            const age = ((time + phase) % 3) / 3;
            puff.position.set(0.5 + age * 0.2, 1.4 + age * 0.9, 0.15 + age * 0.2);
            puff.scale.setScalar(0.4 + age * 2);
            puff.material.opacity = 0.35 * (1 - age);
        };
    }),
    boiler: piece((g) => {
        const copper = shiny(0xb06a3c);
        part(g, rod(0.5, 1.4, 16), copper, 0, 0.95, 0);
        part(g, ball(0.5), copper, 0, 1.65, 0).scale.y = 0.5;
        part(g, box(0.9, 0.25, 0.9), matt(0x38322e), 0, 0.13, 0);
        [0.4, 1.0, 1.5].forEach((y) => part(g, new THREE.TorusGeometry(0.51, 0.025, 6, 20).rotateX(Math.PI / 2), matt(0x4a3020), 0, y, 0));
        part(g, rod(0.09, 1.6), copper, 0.15, 2.5, -0.15);
        part(g, rod(0.14, 0.04, 16).rotateX(Math.PI / 2), matt(0xf0ead8), 0, 1.25, 0.5);
        const needle = part(g, box(0.015, 0.11, 0.01).translate(0, 0.05, 0), matt(0xc02020), 0, 1.25, 0.53);
        const fire = part(g, box(0.4, 0.22, 0.04), aglow(bright(0xff7a20)), 0, 0.55, 0.49);
        return (dt, time) => {
            needle.rotation.z = Math.sin(time * 1.7) * 0.5 + Math.sin(time * 23) * 0.06 - 0.6;
            fire.material.color.setHSL(0.06, 1, 0.45 + 0.07 * Math.sin(time * 6));
        };
    }),
    valve: piece((g) => {
        const red = matt(0xa03028);
        part(g, rod(0.05, 0.25).rotateX(Math.PI / 2), shiny(0x8a7a60), 0, 0, 0);
        const wheel = new THREE.Group();
        wheel.position.z = 0.13;
        g.add(wheel);
        part(wheel, new THREE.TorusGeometry(0.26, 0.03, 8, 24), red);
        [0, 1, 2].forEach((k) => (part(wheel, box(0.5, 0.035, 0.025), red).rotation.z = (k * Math.PI) / 3));
    }),

    // ---- The Hive ----
    comb: piece((g) => {
        const [wax, honey] = [fleshy(matt(0xd89a28), 0xffd890, 0.08), bright(0xf0a820)];
        for (let row = 0; row < 6; row++) {
            for (let k = 0; k < 5; k++) {
                if ((row * 7 + k * 3) % 8 === 0) continue; // a broken cell here and there
                const [x, y] = [(k - 2) * 0.35 + (row % 2) * 0.175, 0.35 + row * 0.31];
                part(g, new THREE.CylinderGeometry(0.19, 0.19, 0.22, 6, 1, true).rotateX(Math.PI / 2), wax, x, y, 0);
                part(g, new THREE.CircleGeometry(0.17, 6).rotateZ(Math.PI / 6), (row + k) % 3 ? matt(0x6a4410) : honey, x, y, (row + k) % 3 ? -0.05 : 0.09);
            }
        }
    }),
    honeyPot: piece((g) => {
        const wax = fleshy(matt(0xc88a24), 0xffd890, 0.08);
        [[0.45, 0.35], [0.42, 0.75], [0.3, 1.08]].forEach(([r, y]) => (part(g, ball(r), wax, 0, y, 0).scale.y = 0.6));
        part(g, new THREE.CircleGeometry(0.2, 14).rotateX(-Math.PI / 2), aglow(bright(0xffc030)), 0, 1.27, 0);
        [0.4, 2.2, 4.1].forEach((a) => part(g, new THREE.CapsuleGeometry(0.035, 0.3, 4, 6), clear(0xffb020, 0.85), Math.cos(a) * 0.38, 0.95, Math.sin(a) * 0.38));
    }),
    honey: piece((g) => {
        part(g, new THREE.CircleGeometry(0.45, 18).rotateX(-Math.PI / 2), clear(0xe89a18, 0.85), 0, 0.02, 0).scale.z = 0.75;
    }),

    // ---- The Overgrowth ----
    vines: piece((g) => {
        const [stem, leaf] = [matt(0x2e5a24), fleshy(matt(0x4a9a38, BOTH), 0x9adc40, 0.03)];
        for (let k = 0; k < 6; k++) {
            const x = (k - 2.5) * 0.31;
            const drop = 1.4 + ((k * 5) % 4) * 0.42;
            part(g, rod(0.022, drop, 5), stem, x, 3.1 - drop / 2, 0.02).rotation.z = Math.sin(k * 3) * 0.08;
            for (let n = 0; n < 6; n++) part(g, new THREE.CircleGeometry(0.1, 5), leaf, x + (n % 2 ? 0.08 : -0.08), 3.0 - (n * drop) / 6, 0.06).rotation.set(-0.5, (n % 2 ? 0.6 : -0.6), n);
        }
        part(g, ball(0.08), bright(0xf070b0), 0.2, 1.9, 0.1);
        part(g, ball(0.07), bright(0xf070b0), -0.5, 2.4, 0.1);
    }),
    toadstool: piece((g) => {
        for (const [x, z, h, r, color] of [[0, 0, 1.25, 0.5, 0xb03a30], [0.36, 0.26, 0.6, 0.24, 0x8a50a0], [-0.34, 0.24, 0.42, 0.18, 0xb03a30]]) {
            part(g, new THREE.CylinderGeometry(r * 0.22, r * 0.32, h, 10), matt(0xe8dcc0), x, h / 2, z);
            part(g, new THREE.SphereGeometry(r, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), matt(color, BOTH), x, h - 0.05, z).scale.y = 0.65;
            for (let k = 0; k < 6; k++) part(g, ball(r * 0.1), aglow(bright(0xe8ffd0), 2), x + Math.cos(k * 1.05) * r * 0.62, h + r * 0.42, z + Math.sin(k * 1.05) * r * 0.62);
        }
    }),
    ferns: piece((g) => {
        const leaf = fleshy(matt(0x4c8c3c, BOTH), 0x9adc40, 0.03);
        for (let k = 0; k < 9; k++) {
            const frond = new THREE.Group();
            frond.rotation.y = k * 0.7;
            g.add(frond);
            part(frond, new THREE.ConeGeometry(0.09, 0.62, 3).scale(1, 1, 0.2), leaf, 0, 0.24, 0.2).rotation.x = 0.75 + (k % 3) * 0.15;
        }
    }),

    // ---- The Hall of Mirrors ----
    mirror: piece((g) => {
        const gold = shiny(0xc89a3c);
        const glass = clear(0xbcd4f0, 1, { emissive: 0x30405c, transparent: false, shininess: 200 });
        part(g, box(1.3, 2.3, 0.05), glass, 0, 1.35, 0);
        [-0.7, 0.7].forEach((x) => part(g, box(0.12, 2.6, 0.12), gold, x, 1.35, 0));
        [0.1, 2.6].forEach((y) => part(g, box(1.52, 0.14, 0.12), gold, 0, y, 0));
        part(g, ball(0.16), gold, 0, 2.74, 0).scale.z = 0.4;
        const glint = part(g, new THREE.PlaneGeometry(0.16, 2.6), bright(0xffffff, { transparent: true, opacity: 0.35, depthWrite: false }), 0, 1.35, 0.03);
        glint.rotation.z = -0.35;
        const phase = Math.random() * 6;
        return (dt, time) => {
            const sweep = Math.min(1, ((time + phase) % 6) / 1.2);
            glint.visible = sweep < 1;
            glint.position.x = -0.35 + sweep * 0.7;
            glint.scale.y = 0.75;
        };
    }),
    shards: piece((g) => {
        const glass = clear(0xc8dcf4, 0.85, { ...BOTH, flatShading: true });
        for (let k = 0; k < 8; k++) part(g, new THREE.CircleGeometry(0.06 + (k % 3) * 0.05, 3), glass, Math.cos(k * 2.4) * 0.05 * k, 0.03, Math.sin(k * 2.4) * 0.04 * k).rotation.set(-Math.PI / 2 + 0.15, 0, k);
    }),

    // ---- The Midway ----
    booth: piece((g) => {
        const [red, cream] = [matt(0xb83038), matt(0xf0e4c8)];
        for (let k = 0; k < 7; k++) {
            part(g, box(0.22, 0.95, 0.6), k % 2 ? cream : red, (k - 3) * 0.22, 0.48, 0.1);
            part(g, box(0.22, 0.05, 1.05), k % 2 ? cream : red, (k - 3) * 0.22, 2.3, 0.05).rotation.x = 0.28;
        }
        part(g, box(1.6, 0.07, 0.75), matt(0x7a5030), 0, 0.98, 0.1);
        [-0.74, 0.74].forEach((x) => part(g, rod(0.035, 2.3), matt(0xd8a840), x, 1.15, -0.3));
        [[-0.45, 0xf0c030], [0, 0x40a8e0], [0.45, 0xe05090]].forEach(([x, color]) => part(g, ball(0.13), matt(color), x, 1.14, 0.05)); // the prizes
    }),
    bunting: piece((g) => {
        const colors = [0xe04048, 0xf0c030, 0x40a0e0, 0x50b860];
        for (let k = 0; k < 8; k++) {
            const x = (k - 3.5) * 0.25;
            const sag = (x * x) * 0.3 - 0.25;
            part(g, new THREE.CircleGeometry(0.14, 3).rotateZ(-Math.PI / 2), matt(colors[k % 4], BOTH), x, sag, 0.02);
        }
        const bulbs = [-0.95, -0.32, 0.32, 0.95].map((x) => part(g, ball(0.045), aglow(bright(0xffe090)), x, x * x * 0.3 - 0.1, 0.06));
        return (dt, time) => bulbs.forEach((bulb, k) => bulb.material.color.setHSL(0.12, 1, (Math.floor(time * 2) + k) % 2 ? 0.78 : 0.35));
    }),
    balloons: piece((g) => {
        const bunch = [[0, 1.9, 0, 0xe84050], [0.22, 1.65, 0.1, 0x40a0e8], [-0.2, 1.6, 0.05, 0xf0c838], [0.02, 1.5, -0.2, 0x60c068]].map(([x, y, z, color]) => {
            part(g, new THREE.CylinderGeometry(0.004, 0.004, y - 0.1, 3), matt(0xe0e0e0), x / 2, y / 2, z / 2).rotation.z = -x / y;
            const balloon = part(g, ball(0.17), shiny(color), x, y, z);
            balloon.scale.y = 1.2;
            return balloon;
        });
        part(g, box(0.14, 0.1, 0.14), matt(0x505058), 0, 0.05, 0);
        return (dt, time) => bunch.forEach((b, k) => (b.position.y += Math.sin(time * 1.3 + k * 2) * 0.03 * dt));
    }),

    // ---- Backstage ----
    flat: piece((g) => { // a painted wood of trees, seen from the front; props lean behind it
        const wood = matt(0x7a5c3c);
        part(g, box(1.7, 2.2, 0.04), matt(0x88b8d8), 0, 1.12, 0.1);
        part(g, new THREE.CircleGeometry(0.2, 16), matt(0xf8e080), 0.5, 1.85, 0.125);
        part(g, box(1.7, 0.5, 0.01), matt(0x5a9a48), 0, 0.27, 0.125);
        [-0.5, 0, 0.45].forEach((x, k) => {
            part(g, box(0.09, 0.6, 0.01), wood, x, 0.75, 0.13);
            part(g, new THREE.CircleGeometry(0.3, 7), matt(k % 2 ? 0x4a8a3c : 0x3c7434), x, 1.25, 0.135);
        });
        [-0.6, 0.6].forEach((x) => (part(g, box(0.06, 2.1, 0.06), wood, x, 1.0, -0.08).rotation.x = 0.12));
    }),
    costumeRail: piece((g) => {
        const steel = shiny(0x9098a0);
        part(g, rod(0.02, 1.5).rotateZ(Math.PI / 2), steel, 0, 1.75, 0);
        [-0.74, 0.74].forEach((x) => {
            part(g, rod(0.02, 1.7), steel, x, 0.9, 0);
            part(g, box(0.05, 0.05, 0.55), steel, x, 0.06, 0);
        });
        [0x9a2038, 0x2c4a90, 0xd0a030, 0x3c7a48, 0x703a88, 0xc8c0b0].forEach((color, k) => {
            const coat = part(g, new THREE.CylinderGeometry(0.1, 0.22, 1.05, 8), matt(color), (k - 2.5) * 0.23, 1.17, 0);
            coat.scale.x = 0.45;
            coat.rotation.y = 0.2 * ((k % 3) - 1);
        });
    }),
    lamp: piece((g) => {
        const black = matt(0x22242a);
        [0, 1, 2].forEach((k) => {
            const leg = part(g, rod(0.018, 0.9), black, Math.sin(k * 2.1) * 0.18, 0.4, Math.cos(k * 2.1) * 0.18);
            leg.rotation.set(Math.cos(k * 2.1) * -0.42, 0, Math.sin(k * 2.1) * 0.42);
        });
        part(g, rod(0.022, 1.1), black, 0, 1.25, 0);
        const head = new THREE.Group();
        head.position.y = 1.85;
        head.rotation.x = 0.35;
        g.add(head);
        part(head, new THREE.CylinderGeometry(0.2, 0.13, 0.32, 12).rotateX(Math.PI / 2), black);
        part(head, new THREE.CircleGeometry(0.17, 16), aglow(bright(0xfff4cc)), 0, 0, 0.165);
        part(head, new THREE.ConeGeometry(0.75, 1.9, 18, 1, true).rotateX(-Math.PI / 2), bright(0xfff0c0, { transparent: true, opacity: 0.07, depthWrite: false, ...BOTH }), 0, 0, 1.1);
    }),

    // ---- The Lockup ----
    cellBars: piece((g) => {
        const iron = matt(0x4c5058);
        for (let k = 0; k < 9; k++) part(g, rod(0.028, 2.6, 6), iron, (k - 4) * 0.23, 1.3, 0.05);
        [0.12, 1.3, 2.55].forEach((y) => part(g, box(1.95, 0.08, 0.07), iron, 0, y, 0.05));
        part(g, box(1.9, 2.5, 0.02), matt(0x0c0e12), 0, 1.27, -0.06);
        part(g, box(0.18, 0.24, 0.1), shiny(0x8a7a50), 0.35, 1.25, 0.08); // the lock
    }),
    shackles: piece((g) => {
        const iron = matt(0x5a5e66);
        [-0.25, 0.25].forEach((x) => {
            part(g, box(0.12, 0.12, 0.05), iron, x, 0, 0);
            for (let k = 0; k < 6; k++) part(g, new THREE.TorusGeometry(0.035, 0.011, 5, 10), iron, x, -0.08 - k * 0.062, 0.05).rotation.y = (k % 2) * (Math.PI / 2);
            part(g, new THREE.TorusGeometry(0.075, 0.018, 6, 14, 5.2), iron, x, -0.52, 0.05);
        });
    }),
    bunk: piece((g) => {
        const wood = matt(0x5c4a38);
        [0.45, 1.35].forEach((y) => {
            part(g, box(1.8, 0.07, 0.75), wood, 0, y, 0);
            part(g, box(1.7, 0.1, 0.68), matt(0x7c8478), 0, y + 0.08, 0);
            part(g, box(0.35, 0.09, 0.5), matt(0xc0bca8), -0.62, y + 0.17, 0);
        });
        for (const x of [-0.87, 0.87]) for (const z of [-0.34, 0.34]) part(g, box(0.07, 1.8, 0.07), wood, x, 0.9, z);
    }),

    // ---- The Glacier ----
    iceSpikes: piece((g) => {
        const ice = clear(0x9ad8ff, 0.8, { emissive: 0x18405c, flatShading: true });
        [[0, 0, 1.9, 0.32, 0.05], [0.34, 0.12, 1.1, 0.22, -0.25], [-0.32, 0.1, 1.35, 0.24, 0.22], [0.1, 0.32, 0.7, 0.16, 0], [-0.12, -0.3, 0.9, 0.2, 0.1]].forEach(([x, z, h, r, lean]) => (part(g, new THREE.ConeGeometry(r, h, 5), ice, x, h / 2, z).rotation.z = lean));
    }),
    snowdrift: piece((g) => {
        const snow = matt(0xf0f8ff);
        [[0, 0, 0.7, 0.3], [0.45, 0.1, 0.42, 0.2], [-0.45, 0.05, 0.48, 0.18]].forEach(([x, z, r, h]) => part(g, ball(r), snow, x, 0, z).scale.set(1, h / r, 0.6));
    }),

    // ---- The Ember Deep ----
    obsidian: piece((g) => {
        const glass = shiny(0x1c1620, { flatShading: true, shininess: 140, specular: 0xc08070 });
        [[0, 0, 1.5, 0.34, 0.1], [0.32, 0.1, 0.9, 0.24, -0.3], [-0.3, 0.12, 1.05, 0.22, 0.3]].forEach(([x, z, h, r, lean]) => (part(g, new THREE.CylinderGeometry(r * 0.25, r, h, 5), glass, x, h / 2, z).rotation.z = lean));
        const heat = part(g, new THREE.CircleGeometry(0.5, 14).rotateX(-Math.PI / 2), bright(0xff5010, { transparent: true, opacity: 0.5, depthWrite: false }), 0, 0.02, 0.05);
        return (dt, time) => (heat.material.opacity = 0.4 + Math.sin(time * 1.6) * 0.15);
    }),
    fissure: piece((g) => { // a crack in the floor with the fire showing
        const lava = aglow(bright(0xff6a18));
        [[-0.4, 0.05, 0.45, 0.14, 0.4], [-0.05, -0.02, 0.5, 0.2, -0.3], [0.35, 0.06, 0.5, 0.13, 0.35]].forEach(([x, z, w, d, turn]) => {
            part(g, new THREE.CircleGeometry(0.5, 7).rotateX(-Math.PI / 2).scale(w * 1.25, 1, d * 1.8), matt(0x2a1410), x, 0.015, z).rotation.y = turn;
            part(g, new THREE.CircleGeometry(0.5, 7).rotateX(-Math.PI / 2).scale(w, 1, d), lava, x, 0.022, z).rotation.y = turn;
        });
        const phase = Math.random() * 6;
        return (dt, time) => lava.color.setHSL(0.045 + 0.015 * Math.sin(time * 1.1 + phase), 1, 0.5 + 0.08 * Math.sin(time * 2.3 + phase));
    }),

    // ---- The Abyss ----
    coral: piece((g) => {
        [[0xe06a80, 0, 0, 1.2], [0xe8a050, 0.32, 0.16, 0.8], [0x9060c8, -0.32, 0.12, 0.9]].forEach(([color, x, z, h], n) => {
            const flesh = matt(color, { emissive: color, emissiveIntensity: 0.15 });
            const branch = (parent, length, r, level) => {
                part(parent, new THREE.CylinderGeometry(r * 0.75, r, length, 6), flesh, 0, length / 2, 0);
                if (!level) return part(parent, ball(r * 0.9), flesh, 0, length, 0);
                for (let k = 0; k < 3; k++) {
                    const arm = new THREE.Group();
                    arm.position.y = length * (0.7 + k * 0.12);
                    arm.rotation.set(0.6, k * 2.1 + n, 0, 'YXZ');
                    parent.add(arm);
                    branch(arm, length * 0.62, r * 0.7, level - 1);
                }
            };
            const root = new THREE.Group();
            root.position.set(x, 0, z);
            g.add(root);
            branch(root, h * 0.5, h * 0.09, 2);
        });
    }),
    kelp: piece((g) => {
        const leaf = fleshy(matt(0x2c7058, BOTH), 0x50d0a0, 0.03);
        const fronds = Array.from({ length: 5 }, (_, k) => {
            const root = new THREE.Group();
            root.position.set(Math.cos(k * 1.3) * 0.2, 0, Math.sin(k * 1.3) * 0.2);
            root.rotation.y = k;
            g.add(root);
            const h = 1.1 + (k % 3) * 0.4;
            part(root, new THREE.PlaneGeometry(0.14, h, 1, 4).translate(0, h / 2, 0), leaf);
            return root;
        });
        return (dt, time) => fronds.forEach((f, k) => (f.rotation.z = Math.sin(time * 0.9 + k) * 0.14)); // there is no water; it sways anyway
    }),
    glowShells: piece((g) => {
        const glow = aglow(bright(0x60f0e0), 2);
        [[0, 0, 0.12], [0.2, 0.08, 0.08], [-0.17, 0.1, 0.09], [0.05, -0.16, 0.07]].forEach(([x, z, r]) => {
            part(g, new THREE.SphereGeometry(r, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), matt(0xd8c8e0), x, 0, z);
            part(g, ball(r * 0.4), glow, x, r * 0.8, z + r * 0.5);
        });
        return (dt, time) => glow.color.setHSL(0.48, 0.85, 0.55 + 0.15 * Math.sin(time * 1.4));
    }),

    // ---- Dead Air ----
    monitors: piece((g) => { // a stack of sets: snow on some, colour bars on others
        const shell = matt(0x34343c);
        const snow = [];
        [[-0.4, 0.35, 0.7, 0], [0.4, 0.35, 0.7, 1], [-0.15, 1.0, 0.62, 2], [0.42, 0.98, 0.5, 3], [0.05, 1.55, 0.5, 4]].forEach(([x, y, w, n]) => {
            part(g, box(w, w * 0.8, 0.5), shell, x, y, 0);
            if (n % 2) [0xe8e8e8, 0xe0d030, 0x30c8d0, 0x40b850, 0xc040b0, 0xc83030, 0x3040c0].forEach((color, k) => part(g, box((w * 0.84) / 7, w * 0.62, 0.01), bright(color), x + ((k - 3) * w * 0.84) / 7, y, 0.255));
            else snow.push(part(g, box(w * 0.84, w * 0.62, 0.01), bright(0x909090), x, y, 0.255));
        });
        return () => snow.forEach((screen) => screen.material.color.setScalar(0.25 + Math.random() * 0.45));
    }),
    camera: piece((g) => { // a studio camera on its pedestal, red light on
        const grey = matt(0x505868);
        part(g, rod(0.4, 0.12, 12), matt(0x28282e), 0, 0.08, 0);
        part(g, rod(0.09, 1.1, 10), grey, 0, 0.65, 0);
        const head = new THREE.Group();
        head.position.y = 1.4;
        g.add(head);
        part(head, box(0.36, 0.42, 0.75), grey);
        part(head, rod(0.11, 0.3, 14).rotateX(Math.PI / 2), matt(0x18181c), 0, 0, 0.5);
        part(head, new THREE.CircleGeometry(0.09, 16), shiny(0x304878), 0, 0, 0.655);
        const live = part(head, ball(0.04), aglow(bright(0xff2020)), 0, 0.26, 0.25);
        const phase = Math.random() * 6;
        return (dt, time) => {
            head.rotation.y = Math.sin(time * 0.4 + phase) * 0.7;
            live.visible = (time + phase) % 1.6 < 1.1;
        };
    }),
    cables: piece((g) => {
        [[0x18181c, 0.34, 0], [0x3a1818, 0.26, 0.12], [0x18181c, 0.2, -0.14]].forEach(([color, r, x], k) => part(g, new THREE.TorusGeometry(r, 0.022, 5, 22, 5.4).rotateX(Math.PI / 2), matt(color), x, 0.03 + k * 0.025, x * 0.6).rotation.y = k * 1.4);
    }),
};
