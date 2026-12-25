// Level props: the stairway down, the market's merchants and the Training Guild's doorway.
// Units are metres; each prop is centred on its grid square at floor level (y = 0).
// Merchants, their wares and the guild doorway use Quaternius models at their authored
// (real-world) size when loaded; the stairs, traps and fallbacks are built from primitives.
import * as THREE from 'three';
import { aglow, phong, lambert as matte } from './render/surfaces.js';
import { watery } from './render/water.js';
import { THEME_PIECES } from './theme-pieces.js';
import { getModel, getAnimations, attachSkinned, trimToBones, isLoaded, characterClips, ANIMATION_LIBRARY } from './models.js';

const FP = (name) => `fantasy-props/${name}.gltf`;
const MD = (name) => `modular-dungeon/${name}.obj`;

// The market's stalls. Each merchant stands in its 2 x 2 m square facing into the room (+z), with
// the wall behind (its inner face at z = -0.78). Props are the Fantasy Props kit at real size.
const STALL_LOOKS = {
    apothecary: {
        trader: 'fantasy-races/Elf_Male.glb', head: 'Elf_Male_Body', clothes: ['character-outfits/outfits/Male_Peasant.gltf'],
        props: [
            [FP('Shelf_Small_Bottles'), 0, -0.64, 1.2], // a shelf of bottles on the wall
            [FP('Cauldron'), 0.5, -0.3],
            [FP('Potion_2'), -0.55, 0.55], [FP('Potion_4'), -0.38, 0.62], [FP('Potion_1'), -0.7, 0.4], [FP('SmallBottles_1'), -0.5, 0.25],
        ],
    },
    armorer: {
        trader: 'base-characters/Superhero_Male_FullBody.gltf', head: 'SuperHero_Male',
        clothes: ['character-outfits/outfits/Male_Ranger.gltf', 'base-characters/hair/Hair_Beard.gltf', 'base-characters/hair/Hair_Buzzed.gltf'],
        hide: ['Male_Ranger_Head_Hood'],
        props: [[FP('Dummy'), 0.55, -0.4], [FP('Shield_Wooden'), -0.55, -0.62, 0.35, 0, -0.25], [FP('Anvil'), -0.45, 0.5, 0, Math.PI / 2]],
    },
    weaponsmith: {
        trader: 'fantasy-races/Orc_Male.glb', clothes: [],
        props: [[FP('WeaponStand'), 0, -0.35], [FP('Whetstone'), 0.55, 0.55, 0, -Math.PI / 2], [FP('Sword_Bronze'), -0.7, 0.55, 0, 0, 0.3]],
        traderZ: 0.45,
    },
    trapper: {
        trader: 'fantasy-races/Elf_Female.glb', head: 'Elf_Female_Body', clothes: ['character-outfits/outfits/Female_Ranger.gltf'],
        props: [[FP('Cage_Small'), 0.5, -0.38], [FP('Rope_2'), -0.45, 0.45], [FP('Rope_1'), 0.45, 0.55], [FP('Chain_Coil'), -0.4, -0.4, 0, 0.6]],
    },
    clothier: {
        trader: 'base-characters/Superhero_Female_FullBody.gltf', head: 'Superhero_Female',
        clothes: ['character-outfits/outfits/Female_Peasant.gltf', 'base-characters/hair/Hair_Buns.gltf'],
        props: [
            [FP('Banner_1_Cloth'), -0.45, -0.76, 3.0], [FP('Banner_2_Cloth'), 0.45, -0.76, 3.0], // bolts of cloth on the wall
            [FP('Bag'), 0.6, -0.3], [FP('Pouch_Large'), -0.55, 0.5], [FP('CandleStick_Triple'), 0.45, 0.55],
        ],
    },
};

// The Training Guild's doorway: the Modular Dungeon kit's arch (4.1 m wide, 4 m tall: two wall
// squares) and door at their own size, with a banner, set against the market's wall.
const GUILD_PARTS = { arch: MD('Arch'), door: MD('Arch_Door'), banner: MD('Banner_wall') };

/** The files props need, for preloading. */
export const PROP_MODEL_PATHS = [
    ...new Set([
        ANIMATION_LIBRARY,
        ...Object.values(STALL_LOOKS).flatMap((look) => [look.trader, ...look.clothes, ...look.props.map((p) => p[0])]),
        ...Object.values(GUILD_PARTS),
    ]),
];

const lambert = (color, extra = {}) => matte({ color, ...extra });

function part(parent, geometry, material, x = 0, y = 0, z = 0) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
}

/** Iron bars over the stairwell with a red glow: the way down is shut while the boss lives. */
export function createStairsSeal(squareSize) {
    const group = new THREE.Group();
    const iron = lambert(0x3a3d44, { metalness: 0.85, roughness: 0.55 });
    const half = squareSize / 2;
    for (let k = 0; k < 5; k++) {
        const at = -half + ((k + 0.5) * squareSize) / 5;
        part(group, new THREE.BoxGeometry(0.09, 0.09, squareSize), iron, at, 0.12, 0);
        if (k % 2 === 0) part(group, new THREE.BoxGeometry(squareSize, 0.07, 0.09), iron, 0, 0.18, at);
    }
    const glow = new THREE.MeshBasicMaterial({ color: 0xff3020, transparent: true, opacity: 0.3, depthWrite: false });
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(squareSize, squareSize).rotateX(-Math.PI / 2), glow);
    pane.position.y = 0.08;
    group.add(pane);
    return { group, update: (time) => (glow.opacity = 0.28 + 0.12 * Math.sin(time * 3)) };
}

/** The way up, once it is open: a ladder in a shaft of pale light, or (`daylight`) the way out into the sun. */
export function createLadder(squareSize, daylight = false) {
    const group = new THREE.Group();
    const HEIGHT = 5;
    const wood = lambert(0x9a7040, { emissive: 0x2a1c0c });
    for (const x of [-0.32, 0.32]) part(group, new THREE.BoxGeometry(0.08, HEIGHT, 0.08), wood, x, HEIGHT / 2, -squareSize * 0.38);
    for (let y = 0.35; y < HEIGHT; y += 0.38) part(group, new THREE.BoxGeometry(0.64, 0.06, 0.06), wood, 0, y, -squareSize * 0.38);
    const light = (opacity) => new THREE.MeshBasicMaterial({ color: daylight ? 0xffe8a0 : 0xc0d8ff, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const shaft = light(0.16);
    const pool = light(0.4);
    part(group, new THREE.CylinderGeometry(squareSize * 0.36, squareSize * 0.5, HEIGHT, 24, 1, true), shaft, 0, HEIGHT / 2, 0);
    part(group, new THREE.CircleGeometry(squareSize * 0.5, 28).rotateX(-Math.PI / 2), pool, 0, 0.06, 0);
    const bright = daylight ? 1.6 : 1;
    return {
        group,
        update(time) {
            const breath = bright * (1 + 0.15 * Math.sin(time * 2));
            shaft.opacity = 0.16 * breath;
            pool.opacity = 0.4 * breath;
        },
    };
}

/**
 * A stone stairway descending northwards (-z) into a 2 x 2 m shaft. The game leaves out the
 * floor tile on this square so the steps show through.
 */
export function createStairsModel(squareSize) {
    const group = new THREE.Group();
    const stone = lambert(0x5c5a58);
    const darkStone = lambert(0x2e2c2a);
    const rim = lambert(0x9a9288);
    const half = squareSize / 2;
    const depth = 3; // shaft depth below the floor

    // Steps: solid blocks, each a little lower and further north, down into the dark.
    const STEPS = 7;
    const run = squareSize / STEPS;
    const rise = 0.34;
    for (let k = 0; k < STEPS; k++) {
        const top = -(k + 1) * rise;
        const height = depth - (k + 1) * rise;
        const step = part(
            group,
            new THREE.BoxGeometry(squareSize - 0.1, height, run),
            k % 2 ? stone : darkStone,
            0,
            top - height / 2,
            half - (k + 0.5) * run
        );
        step.receiveShadow = true;
        step.castShadow = true;
    }

    // Shaft walls (tops just under the floor so they never z-fight with the floor tiles around).
    const wallHeight = depth - 0.01;
    for (const [w, d, x, z] of [
        [0.1, squareSize, -half, 0],
        [0.1, squareSize, half, 0],
        [squareSize, 0.1, 0, -half],
        [squareSize, 0.1, 0, half],
    ]) {
        part(group, new THREE.BoxGeometry(w, wallHeight, d), darkStone, x, -0.01 - wallHeight / 2, z).receiveShadow = true;
    }
    part(group, new THREE.PlaneGeometry(squareSize, squareSize).rotateX(-Math.PI / 2), lambert(0x000000), 0, -depth + 0.02, 0);

    // A raised stone rim marks the opening so it stands out on the floor.
    for (const [w, d, x, z] of [
        [squareSize, 0.16, 0, -half + 0.08],
        [squareSize, 0.16, 0, half - 0.08],
        [0.16, squareSize - 0.32, -half + 0.08, 0],
        [0.16, squareSize - 0.32, half - 0.08, 0],
    ]) {
        const stoneRim = part(group, new THREE.BoxGeometry(w, 0.1, d), rim, x, 0.05, z);
        stoneRim.castShadow = true;
        stoneRim.receiveShadow = true;
    }
    return { group };
}

/**
 * A merchant's stall of the given kind (see market.js): the trader, talking with their hands, and
 * their wares. Faces +z; the game turns it to face into the room. Returns { group, update }.
 */
export function createMerchantModel(kind = 'apothecary') {
    const look = STALL_LOOKS[kind] ?? STALL_LOOKS.apothecary;
    const paths = [look.trader, ...look.clothes, ...look.props.map((p) => p[0]), ANIMATION_LIBRARY];
    if (!paths.every(isLoaded)) return createProceduralMerchant();
    const group = new THREE.Group();
    for (const [path, x, z, y = 0, turn = 0, tilt = 0] of look.props) {
        const prop = getModel(path);
        prop.position.set(x, y, z);
        prop.rotation.set(tilt, turn, 0);
        group.add(prop);
    }
    const trader = getModel(look.trader);
    trader.position.set(0, 0, look.traderZ ?? 0.15);
    group.add(trader);
    for (const path of look.clothes) attachSkinned(trader, path);
    // The outfits are cut for a slimmer body than these: keep only the trader's own head.
    if (look.head) trimToBones(trader.getObjectByName(look.head), ['Head', 'neck_01']);
    for (const name of look.hide ?? []) trader.getObjectByName(name).visible = false;
    trader.traverse((o) => {
        if (o.isMesh) o.frustumCulled = false; // skinned bounds don't follow the animation
    });
    const mixer = new THREE.AnimationMixer(trader);
    const talk = mixer.clipAction(characterClips(look.trader).Idle_Talking_Loop);
    talk.time = Math.random() * talk.getClip().duration;
    talk.play();
    return { group, update: (dt) => mixer.update(dt) };
}

/**
 * The Training Guild's doorway, centred on the wall line between its two squares and facing +z
 * (into the room). A painted sign above the door names it.
 */
export function createGuildDoor() {
    const group = new THREE.Group();
    const ready = Object.values(GUILD_PARTS).every(isLoaded);
    const WALL_FACE = 0.22; // half the wall tiles' thickness
    if (ready) {
        const arch = getModel(GUILD_PARTS.arch);
        arch.position.z = WALL_FACE + 0.47; // its back against the wall
        const door = getModel(GUILD_PARTS.door);
        door.position.z = WALL_FACE + 0.2;
        const banner = getModel(GUILD_PARTS.banner);
        banner.position.set(-1.45, 3.7, WALL_FACE + 0.1);
        const banner2 = getModel(GUILD_PARTS.banner);
        banner2.position.set(1.45, 3.7, WALL_FACE + 0.1);
        group.add(arch, door, banner, banner2);
    } else {
        part(group, new THREE.BoxGeometry(2.2, 3, 0.2), lambert(0x5a3a1e), 0, 1.5, WALL_FACE + 0.1);
    }
    // The sign: painted letters on a dark board, lit by its own glow so it reads in the dark.
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 96;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#2a1a0e';
    ctx.fillRect(0, 0, 512, 96);
    ctx.strokeStyle = '#c8a050';
    ctx.lineWidth = 6;
    ctx.strokeRect(6, 6, 500, 84);
    ctx.fillStyle = '#f0c850';
    ctx.font = 'bold 44px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('THE TRAINING GUILD', 256, 50);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.42), new THREE.MeshBasicMaterial({ map: texture, color: 0xd8d0c0 }));
    sign.position.set(0, ready ? 3.45 : 3.25, WALL_FACE + 1.0);
    group.add(sign);
    return { group };
}

/**
 * The procedural merchant: a bearded traveller in a blue robe and wide hat, with a backpack, a lantern and
 * a rug and chest of wares. The lantern's light is added by the game (see `lanternOffset`).
 */
function createProceduralMerchant() {
    const group = new THREE.Group();
    const body = new THREE.Group();
    group.add(body);

    const robe = lambert(0x2c3e8c);
    const skin = lambert(0xd9a07a);
    const leather = lambert(0x6b4423);
    const gold = phong({ metalness: 0.85, color: 0xe0b030, emissive: 0x3a2800, shininess: 80 });

    // Rug and chest of wares
    part(group, new THREE.PlaneGeometry(1.7, 1.3).rotateX(-Math.PI / 2), lambert(0x6a1a1a), 0, 0.01, 0.1);
    part(group, new THREE.PlaneGeometry(1.5, 1.1).rotateX(-Math.PI / 2), lambert(0x9a3020), 0, 0.012, 0.1);
    const chest = new THREE.Group();
    chest.position.set(0.55, 0, 0.45);
    chest.rotation.y = -0.4;
    group.add(chest);
    part(chest, new THREE.BoxGeometry(0.45, 0.28, 0.3), leather, 0, 0.14, 0);
    part(chest, new THREE.BoxGeometry(0.47, 0.06, 0.32), lambert(0x4a2e14), 0, 0.31, 0);
    for (let k = 0; k < 5; k++) {
        part(chest, new THREE.CylinderGeometry(0.05, 0.05, 0.015, 12), gold, -0.12 + k * 0.06, 0.35 + (k % 2) * 0.015, (k % 3) * 0.04 - 0.04);
    }
    const flask = part(chest, new THREE.SphereGeometry(0.06, 10, 8), lambert(0xd01818, { emissive: 0x500000 }), -0.28, 0.06, 0.12);
    flask.scale.y = 1.2;

    // Robe, sash, arms
    part(body, new THREE.CylinderGeometry(0.2, 0.38, 1.1, 14), robe, 0, 0.55, 0);
    part(body, new THREE.CylinderGeometry(0.21, 0.21, 0.08, 14), gold, 0, 0.82, 0);
    part(body, new THREE.SphereGeometry(0.23, 14, 10), robe, 0, 1.12, 0).scale.set(1, 0.8, 0.9);
    const arms = [-1, 1].map((side) => {
        const shoulder = new THREE.Group();
        shoulder.position.set(side * 0.24, 1.18, 0);
        body.add(shoulder);
        part(shoulder, new THREE.CapsuleGeometry(0.07, 0.36, 4, 8), robe, 0, -0.22, 0);
        part(shoulder, new THREE.SphereGeometry(0.06, 10, 8), skin, 0, -0.46, 0);
        return shoulder;
    });
    arms[0].rotation.set(-0.5, 0, 0.2); // right hand gestures towards the wares
    arms[1].rotation.set(-0.9, 0, -0.1); // left hand holds the lantern out

    // Lantern in the left hand
    const lantern = new THREE.Group();
    lantern.position.set(0, -0.5, 0);
    arms[1].add(lantern);
    const swing = new THREE.Group();
    swing.rotation.x = 0.9; // hang straight down despite the raised arm
    lantern.add(swing);
    part(swing, new THREE.CylinderGeometry(0.005, 0.005, 0.12, 4), leather, 0, -0.06, 0);
    part(swing, new THREE.BoxGeometry(0.13, 0.16, 0.13), lambert(0x2a2a2a, { transparent: true, opacity: 0.6 }), 0, -0.2, 0);
    part(swing, new THREE.SphereGeometry(0.045, 10, 8), aglow(new THREE.MeshBasicMaterial({ color: 0xffc060 })), 0, -0.2, 0);

    // Head: face, nose, long white beard, wide-brimmed hat
    part(body, new THREE.SphereGeometry(0.14, 14, 10), skin, 0, 1.42, 0.02);
    part(body, new THREE.SphereGeometry(0.03, 8, 6), skin, 0, 1.41, 0.16);
    part(body, new THREE.ConeGeometry(0.12, 0.32, 10).rotateX(Math.PI), lambert(0xe8e4dc), 0, 1.24, 0.1);
    part(body, new THREE.CylinderGeometry(0.34, 0.34, 0.025, 20), leather, 0, 1.53, 0);
    part(body, new THREE.CylinderGeometry(0.15, 0.17, 0.2, 14), leather, 0, 1.64, 0);
    part(body, new THREE.CylinderGeometry(0.172, 0.172, 0.04, 14), gold, 0, 1.56, 0);

    // Backpack with a bedroll
    part(body, new THREE.BoxGeometry(0.36, 0.42, 0.2), leather, 0, 1.05, -0.28);
    part(body, new THREE.CylinderGeometry(0.07, 0.07, 0.42, 10).rotateZ(Math.PI / 2), lambert(0x6a7a4a), 0, 1.32, -0.28);

    let time = Math.random() * 10;
    function update(dt) {
        time += dt;
        body.rotation.z = Math.sin(time * 0.9) * 0.025;
        body.rotation.y = Math.sin(time * 0.4) * 0.2;
        swing.rotation.z = Math.sin(time * 1.6) * 0.12;
        arms[0].rotation.x = -0.5 + Math.sin(time * 1.1) * 0.08;
    }

    // Roughly where the lantern hangs, for the game's lantern light.
    return { group, update, lanternOffset: new THREE.Vector3(0.3, 0.9, 0.4) };
}

/** A spider's web across a square of floor, a hand's breadth up. */
export function createWeb(size) {
    const points = [];
    const SPOKES = 8;
    const reach = (k) => size * 0.48 * (k % 2 ? 0.82 : 1);
    const at = (k, r) => {
        const angle = (k / SPOKES) * Math.PI * 2;
        return [Math.cos(angle) * reach(k) * r, 0.12 * r, Math.sin(angle) * reach(k) * r];
    };
    for (let k = 0; k < SPOKES; k++) {
        points.push(0, 0, 0, ...at(k, 1));
        for (const r of [0.25, 0.45, 0.65, 0.85]) points.push(...at(k, r), ...at((k + 1) % SPOKES, r));
    }
    const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    const web = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: 0xf0f4ff, transparent: true, opacity: 0.8 }));
    const haze = new THREE.Mesh(new THREE.CircleGeometry(size * 0.42, SPOKES).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xdde4f0, transparent: true, opacity: 0.16, depthWrite: false }));
    haze.position.y = 0.05;
    const group = new THREE.Group();
    group.add(web, haze);
    group.position.y = 0.05;
    return group;
}

/** A rope snare pegged to the floor (Trap Laying). Low and dark, so it reads as a hazard. */
export function createTrapModel() {
    const group = new THREE.Group();
    const rope = lambert(0x9a8058);
    const wood = lambert(0x5a3a1e);
    const loop = part(group, new THREE.TorusGeometry(0.35, 0.025, 6, 20), rope, 0, 0.03, 0);
    loop.rotation.x = Math.PI / 2;
    for (const [x, z] of [[-0.45, -0.3], [0.45, 0.3], [0.4, -0.4]]) {
        part(group, new THREE.CylinderGeometry(0.03, 0.02, 0.22, 6), wood, x, 0.08, z);
    }
    // A taut trip line between two pegs
    const line = part(group, new THREE.CylinderGeometry(0.008, 0.008, 1.0, 4), rope, 0, 0.12, 0);
    line.rotation.z = Math.PI / 2;
    line.rotation.y = -0.6;
    return { group };
}

/** A small four-pointed caltrop, used for the thrown projectile. */
export function createCaltropModel() {
    const group = new THREE.Group();
    const metal = phong({ metalness: 0.85, color: 0x9aa0a8, shininess: 80 });
    for (const axis of [[0, 0, 0], [Math.PI / 2, 0, 0], [0, 0, Math.PI / 2]]) {
        const spike = part(group, new THREE.CylinderGeometry(0.005, 0.03, 0.24, 6), metal);
        spike.rotation.set(...axis);
    }
    group.scale.setScalar(1.6);
    return { group };
}

// ---- Room dressing (see decor.js) ----

const stone = (color = 0x8a8680) => matte({ color });

/** Small dressing pieces built from primitives, at real sizes. Returns { group, update? }. */
function createProcPiece(kind) {
    const group = new THREE.Group();
    let update = null;
    if (kind === 'kiln') {
        // A squat brick kiln with a glowing mouth.
        const brick = lambert(0x6a3a2c);
        part(group, new THREE.BoxGeometry(1.3, 1.1, 1.0), brick, 0, 0.55, 0);
        part(group, new THREE.CylinderGeometry(0.28, 0.42, 1.3, 8), brick, 0, 1.7, -0.15);
        const coals = aglow(new THREE.MeshBasicMaterial({ color: 0xff6a18 }));
        part(group, new THREE.BoxGeometry(0.62, 0.5, 0.04), coals, 0, 0.45, 0.5);
        [-0.18, 0, 0.18].forEach((x) => part(group, new THREE.BoxGeometry(0.05, 0.54, 0.05), lambert(0x2c2c30), x, 0.45, 0.54));
        update = (dt, time) => coals.color.setHSL(0.05, 1, 0.42 + 0.07 * Math.sin(time * 4));
    } else if (kind === 'ingots') {
        const metal = phong({ metalness: 0.85, color: 0x9a6a3a, shininess: 70, specular: 0xffd0a0 });
        [[-0.22, 0.07, 0], [0, 0.07, 0], [0.22, 0.07, 0], [-0.11, 0.2, 0], [0.11, 0.2, 0], [0, 0.33, 0]].forEach(([x, y, z]) => part(group, new THREE.BoxGeometry(0.19, 0.12, 0.5), metal, x, y, z));
    } else if (kind === 'coffin') {
        const wood = lambert(0x3a2418);
        part(group, new THREE.BoxGeometry(0.7, 0.45, 1.95), wood, 0, 0.225, 0);
        part(group, new THREE.BoxGeometry(0.8, 0.08, 2.05), lambert(0x2a1810), 0, 0.49, 0);
        part(group, new THREE.BoxGeometry(0.08, 0.02, 0.6), lambert(0x8a7a5a), 0, 0.54, 0.4); // a tarnished cross
        part(group, new THREE.BoxGeometry(0.35, 0.02, 0.08), lambert(0x8a7a5a), 0, 0.54, 0.5);
    } else if (kind === 'skull') {
        const bone = lambert(0xe0d8c0);
        part(group, new THREE.SphereGeometry(0.1, 12, 10), bone, 0, 0.1, 0).scale.set(0.9, 1, 1.1);
        part(group, new THREE.BoxGeometry(0.11, 0.05, 0.08), bone, 0, 0.03, 0.06);
        [-1, 1].forEach((s) => part(group, new THREE.SphereGeometry(0.025, 6, 4), lambert(0x101010), s * 0.035, 0.11, 0.09));
    } else if (kind === 'bones') {
        const bone = lambert(0xe0d8c0);
        for (let k = 0; k < 4; k++) {
            const b = part(group, new THREE.CylinderGeometry(0.015, 0.015, 0.4 - k * 0.05, 6), bone, (k - 1.5) * 0.08, 0.02, (k % 2) * 0.06);
            b.rotation.set(Math.PI / 2, 0, k * 0.7);
        }
    } else if (kind === 'stalagmite') {
        const rock = stone(0x7a7268);
        part(group, new THREE.ConeGeometry(0.28, 1.6, 7), rock, 0, 0.8, 0);
        part(group, new THREE.ConeGeometry(0.16, 0.9, 6), rock, 0.2, 0.45, 0.12);
        part(group, new THREE.ConeGeometry(0.12, 0.6, 6), rock, -0.18, 0.3, -0.1);
    } else if (kind === 'rocks') {
        const rock = stone(0x6e6a64);
        for (let k = 0; k < 5; k++) {
            const r = part(group, new THREE.DodecahedronGeometry(0.12 + (k % 3) * 0.06, 0), rock, (k - 2) * 0.15, 0.08, Math.sin(k * 2.3) * 0.2);
            r.rotation.set(k, k * 2, 0);
        }
    } else if (kind === 'puddle') {
        const water = watery(phong({ color: 0x1a2630, shininess: 120, specular: 0x8899aa, transparent: true, opacity: 0.85 }), 0.3);
        const puddle = part(group, new THREE.CircleGeometry(0.5, 20).rotateX(-Math.PI / 2), water, 0, 0.015, 0);
        puddle.scale.set(1, 1, 0.7);
    } else if (kind === 'fountain') {
        // A two-tier stone fountain, 1.8 m across, with water that ripples and a jet that sprays.
        const carved = stone(0x9a968c);
        const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.95, 0.5, 8, 1, true), carved);
        basin.position.y = 0.25;
        group.add(basin);
        part(group, new THREE.TorusGeometry(0.9, 0.07, 6, 8).rotateX(Math.PI / 2), carved, 0, 0.5, 0);
        part(group, new THREE.CylinderGeometry(0.95, 0.95, 0.05, 8), carved, 0, 0.03, 0);
        part(group, new THREE.CylinderGeometry(0.14, 0.2, 1.1, 8), carved, 0, 0.55, 0);
        part(group, new THREE.CylinderGeometry(0.42, 0.3, 0.14, 8), carved, 0, 1.1, 0);
        const waterMaterial = watery(phong({ color: 0x3a6a8a, transparent: true, opacity: 0.8, shininess: 120, specular: 0xffffff, emissive: 0x0a1820 }), 1.5);
        const pool = part(group, new THREE.CircleGeometry(0.86, 24).rotateX(-Math.PI / 2), waterMaterial, 0, 0.42, 0);
        const top = part(group, new THREE.CircleGeometry(0.38, 16).rotateX(-Math.PI / 2), waterMaterial, 0, 1.18, 0);
        const spray = Array.from({ length: 28 }, (_, k) => {
            const drop = new THREE.Mesh(new THREE.SphereGeometry(0.025, 5, 4), new THREE.MeshBasicMaterial({ color: 0xb8dcf0, transparent: true, opacity: 0.8 }));
            drop.userData = { phase: k / 28, angle: (k / 28) * Math.PI * 2 * 3 };
            group.add(drop);
            return drop;
        });
        update = (dt, time) => {
            for (const drop of spray) {
                const p = (drop.userData.phase + time * 0.6) % 1;
                const r = 0.05 + p * 0.38;
                drop.position.set(Math.cos(drop.userData.angle) * r, 1.25 + 0.55 * p - 1.1 * p * p * 1.2, Math.sin(drop.userData.angle) * r);
            }
            pool.scale.setScalar(1 + Math.sin(time * 4) * 0.01);
            top.position.y = 1.18 + Math.sin(time * 6) * 0.005;
        };
    }
    return { group, update };
}

/**
 * One piece of room dressing: a Fantasy Props model at its real size, or a piece built here.
 * `piece` is a PIECES entry from decor.js. Returns { group, update? }.
 */
export function createDecorProp(piece) {
    if (THEME_PIECES[piece.proc]) return THEME_PIECES[piece.proc]();
    if (piece.proc) return createProcPiece(piece.proc);
    if (!isLoaded(piece.model)) return { group: new THREE.Group() };
    return { group: getModel(piece.model) };
}

/**
 * A conveyor belt `squares` long (2 m each), running along +z to a furnace in the wall at its end.
 * Returns { group, update(dt), run(speed) }: metres a second, + toward the furnace.
 */
export function createBelt(squares) {
    const group = new THREE.Group();
    const length = squares * 2;
    const iron = lambert(0x3a3c42, { metalness: 0.85, roughness: 0.55 });
    part(group, new THREE.BoxGeometry(1.7, 0.05, length), lambert(0x1c1c20), 0, 0.03, length / 2 - 1);
    [-1, 1].forEach((side) => part(group, new THREE.BoxGeometry(0.12, 0.14, length), lambert(0xc89020), side * 0.9, 0.07, length / 2 - 1));
    const count = squares * 4;
    const slats = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 0.025, 0.12), lambert(0x6a6e78), count);
    slats.frustumCulled = false; // its bounds are those of a single slat
    group.add(slats);
    const place = new THREE.Matrix4();
    let offset = 0;
    let speed = 0;
    const draw = () => {
        for (let k = 0; k < count; k++) slats.setMatrixAt(k, place.makeTranslation(0, 0.065, ((k * 0.5 + offset) % length) - 1));
        slats.instanceMatrix.needsUpdate = true;
    };
    draw();

    // The furnace: an iron mouth in the wall with the fire showing.
    const mouth = new THREE.Group();
    mouth.position.z = length - 1.22;
    group.add(mouth);
    [-1, 1].forEach((side) => part(mouth, new THREE.BoxGeometry(0.22, 1.7, 0.42), iron, side * 0.86, 0.85, 0));
    part(mouth, new THREE.BoxGeometry(1.94, 0.3, 0.46), iron, 0, 1.75, 0);
    const fire = aglow(new THREE.MeshBasicMaterial({ color: 0xff7a20 }));
    part(mouth, new THREE.BoxGeometry(1.5, 1.6, 0.06), fire, 0, 0.82, 0.12);
    const flames = [-0.5, -0.17, 0.17, 0.5].map((x) => part(mouth, new THREE.ConeGeometry(0.2, 0.9, 7).translate(0, 0.45, 0), aglow(new THREE.MeshBasicMaterial({ color: 0xffd060 })), x, 0.05, 0.04));
    let time = 0;
    return {
        group,
        run: (value) => (speed = value),
        update(dt) {
            time += dt;
            fire.color.setHSL(0.05 + 0.015 * Math.sin(time * 5), 1, 0.45 + 0.06 * Math.sin(time * 11));
            flames.forEach((flame, k) => (flame.scale.y = 0.8 + 0.35 * Math.sin(time * 10 + k * 2)));
            if (!speed) return;
            offset = (((offset + speed * dt) % length) + length) % length;
            draw();
        },
    };
}

const POOL_OPACITY = 0.55; // clear enough to see the light playing on the bottom

/** Shallow water standing in a pool square (2 x 2 m), a little below the room's floor. */
export function createPoolWater() {
    const group = new THREE.Group();
    const water = new THREE.Mesh(
        new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
        watery(phong({ color: 0x24485a, transparent: true, opacity: POOL_OPACITY, shininess: 140, specular: 0xaaccdd, emissive: 0x061218, depthWrite: false }))
    );
    group.add(water);
    let time = Math.random() * 10;
    return {
        group,
        update(dt) {
            time += dt;
            if (!water.material.userData.ice) water.material.opacity = POOL_OPACITY + Math.sin(time * 1.3) * 0.04; // ice holds still
        },
    };
}

/**
 * Water dripping from the ceiling at a few spots in a room: a drop falls, then a ripple spreads.
 * `spots` are [x, floorY, z] in world space. Calls onSplash() when a drop lands (for a sound).
 */
export function createDrips(spots, ceiling, onSplash) {
    const group = new THREE.Group();
    const dropMaterial = new THREE.MeshBasicMaterial({ color: 0xa8d0e8, transparent: true, opacity: 0.85 });
    const drips = spots.map(([x, floorY, z]) => {
        const drop = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 4).scale(1, 1.6, 1), dropMaterial);
        const ripple = new THREE.Mesh(
            new THREE.RingGeometry(0.05, 0.08, 20).rotateX(-Math.PI / 2),
            new THREE.MeshBasicMaterial({ color: 0x9ac0d8, transparent: true, opacity: 0, depthWrite: false })
        );
        ripple.position.set(x, floorY + 0.02, z);
        group.add(drop, ripple);
        return { drop, ripple, x, z, floorY, t: Math.random() * 3, period: 2 + Math.random() * 3 };
    });
    return {
        group,
        update(dt) {
            for (const d of drips) {
                d.t += dt;
                if (d.t > d.period) d.t -= d.period;
                const fall = 0.8; // seconds for a drop to fall
                if (d.t < fall) {
                    const p = d.t / fall;
                    d.drop.visible = true;
                    d.drop.position.set(d.x, ceiling - (ceiling - d.floorY) * p * p, d.z);
                    d.ripple.material.opacity = 0;
                    d.landed = false;
                } else {
                    d.drop.visible = false;
                    if (!d.landed) {
                        d.landed = true;
                        onSplash?.();
                    }
                    const p = Math.min(1, (d.t - fall) / 1.2);
                    d.ripple.scale.setScalar(1 + p * 6);
                    d.ripple.material.opacity = 0.6 * (1 - p);
                }
            }
        },
    };
}

/** Patches of yellow mold on squares of floor. show(spots) moves them to `spots` (the squares' centres). */
export function createMoldPatches(size) {
    const MOST = 400;
    const TUFTS = 5;
    const group = new THREE.Group();
    const mats = new THREE.InstancedMesh(new THREE.CircleGeometry(size * 0.72, 9).rotateX(-Math.PI / 2), matte({ color: 0x6e6a34, transparent: true, opacity: 0.8, depthWrite: false }), MOST);
    const tufts = new THREE.InstancedMesh(new THREE.SphereGeometry(0.15, 7, 5), matte({ color: 0xa8a050, emissive: 0x1c1a08 }), MOST * TUFTS);
    mats.frustumCulled = tufts.frustumCulled = false; // their bounds are those of a single square
    group.add(mats, tufts);
    group.show = (spots) => {
        mats.count = Math.min(MOST, spots.length);
        tufts.count = mats.count * TUFTS;
        const place = new THREE.Matrix4();
        for (let n = 0; n < mats.count; n++) {
            const { x, y, z } = spots[n];
            const seed = Math.abs(Math.round(x * 7 + z * 13));
            mats.setMatrixAt(n, place.makeRotationY(seed).setPosition(x, y + 0.03 + (seed % 5) * 0.004, z));
            for (let k = 0; k < TUFTS; k++) {
                const angle = seed + k * 2.4;
                const out = size * (0.12 + 0.07 * k);
                const big = 0.7 + ((seed + k * 3) % 5) * 0.16;
                tufts.setMatrixAt(n * TUFTS + k, place.makeScale(big, big * 0.8, big).setPosition(x + Math.cos(angle) * out, y + 0.06, z + Math.sin(angle) * out));
            }
        }
        mats.instanceMatrix.needsUpdate = tufts.instanceMatrix.needsUpdate = true;
    };
    group.show([]);
    return group;
}

/** A plate of spikes in the floor. raise(up) puts them up or flat, and update(dt) moves them there. */
export function createSpikePlate(size) {
    const group = new THREE.Group();
    const iron = lambert(0x2c2e34, { metalness: 0.85, roughness: 0.55 });
    part(group, new THREE.BoxGeometry(size * 0.86, 0.04, size * 0.86), iron, 0, 0.03, 0);
    const rim = matte({ color: 0x8a2420, emissive: 0x3a0804 });
    for (const [x, z, w, d] of [[0, 1, 1, 0], [0, -1, 1, 0], [1, 0, 0, 1], [-1, 0, 0, 1]]) {
        part(group, new THREE.BoxGeometry(w ? size * 0.9 : 0.07, 0.06, d ? size * 0.9 : 0.07), rim, x * size * 0.43, 0.04, z * size * 0.43);
    }
    const spikes = new THREE.Group();
    const steel = phong({ metalness: 0.85, color: 0xc8d0dc, shininess: 90, specular: 0xffffff });
    for (let k = 0; k < 16; k++) part(spikes, new THREE.ConeGeometry(0.085, 0.55, 6).translate(0, 0.27, 0), steel, ((k % 4) - 1.5) * size * 0.2, 0.04, (Math.floor(k / 4) - 1.5) * size * 0.2);
    group.add(spikes);
    let up = false;
    spikes.scale.y = 0.08;
    return {
        group,
        raise: (value) => (up = value),
        update: (dt) => (spikes.scale.y += ((up ? 1 : 0.08) - spikes.scale.y) * Math.min(1, dt * 12)),
    };
}

const FELT_COLORS = { red: 0xb01c28, black: 0x16161c, gold: 0xc8b43c };

/** One square of a rerun's ice: a thin pale sheet with a few scratches across it. */
export function createIce(size) {
    const group = new THREE.Group();
    const sheet = new THREE.MeshStandardMaterial({ color: 0x4a90c0, emissive: 0x2a6a90, roughness: 0.15, metalness: 0, transparent: true, opacity: 0.8 });
    part(group, new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), sheet, 0, 0.02, 0);
    const scratch = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 });
    for (let n = 0; n < 3; n++) {
        const line = part(group, new THREE.PlaneGeometry(size * (0.3 + 0.12 * n), 0.02).rotateX(-Math.PI / 2), scratch, (n - 1) * size * 0.25, 0.026, (n % 2 ? 1 : -1) * size * 0.2);
        line.rotation.y = 0.5 + n * 0.9;
    }
    return group;
}

/** One square of the Croupier's floor in `color` (country-bosses.js FELT), with a brass line around it. light('wins' | 'loses' | null) shows how it did. */
export function createFelt(size, color) {
    const group = new THREE.Group();
    part(group, new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), lambert(0x8a6a28), 0, 0.012, 0);
    const cloth = matte({ color: FELT_COLORS[color] });
    part(group, new THREE.PlaneGeometry(size * 0.93, size * 0.93).rotateX(-Math.PI / 2), cloth, 0, 0.022, 0);
    // Once a color is called the winning squares shine and the others go dark.
    group.light = (state) => {
        cloth.color.setHex(FELT_COLORS[color]).multiplyScalar(state === 'loses' ? 0.18 : 1);
        cloth.emissive.setHex(state === 'wins' ? { red: 0x90101c, black: 0x3c3c5c, gold: 0x906408 }[color] : 0);
    };
    return group;
}

/** A haunch of meat with the bone still in it, lying on its side. */
export function createHaunch() {
    const group = new THREE.Group();
    const meat = part(group, new THREE.SphereGeometry(0.24, 14, 10), phong({ color: 0xc0483a, shininess: 40, specular: 0x6a3028, emissive: 0x300806 }), 0.06, 0, 0);
    meat.scale.set(1.35, 0.85, 0.95);
    part(group, new THREE.SphereGeometry(0.15, 10, 8), lambert(0xf0d8c0), 0.32, 0, 0).scale.set(0.5, 0.9, 1);
    const bone = lambert(0xf4ecd8);
    part(group, new THREE.CylinderGeometry(0.04, 0.05, 0.4, 8).rotateZ(Math.PI / 2), bone, -0.38, 0, 0);
    for (const z of [-0.05, 0.05]) part(group, new THREE.SphereGeometry(0.06, 8, 6), bone, -0.58, 0, z);
    return group;
}

/** The light of the Eye's gaze on the floor. draw([[x, z], ...]) shapes it: the far edge, seen from the eye. */
export function createGazeBeam(rays) {
    const points = new Float32Array((rays + 2) * 3);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(points, 3));
    geometry.setIndex(Array.from({ length: rays }, (_, n) => [0, n + 1, n + 2]).flat());
    const beam = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide }));
    beam.frustumCulled = false; // its shape changes every frame
    beam.draw = (edge) => {
        edge.forEach(([x, z], n) => points.set([x, 0, z], (n + 1) * 3));
        geometry.attributes.position.needsUpdate = true;
    };
    return beam;
}

/** Cracks in squares of floor. show(spots) moves them to `spots` (the squares' centres). */
export function createCracks(size) {
    const MOST = 200;
    const LINES = 9;
    const group = new THREE.Group();
    const dips = new THREE.InstancedMesh(new THREE.CircleGeometry(size * 0.5, 7).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x1a120c, transparent: true, opacity: 0.55, depthWrite: false }), MOST);
    const lines = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.11, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5), new THREE.MeshBasicMaterial({ color: 0x050302 }), MOST * LINES);
    dips.frustumCulled = lines.frustumCulled = false; // their bounds are those of a single square
    group.add(dips, lines);
    group.show = (spots) => {
        dips.count = Math.min(MOST, spots.length);
        lines.count = dips.count * LINES;
        const place = new THREE.Matrix4();
        const turn = new THREE.Matrix4();
        for (let n = 0; n < dips.count; n++) {
            const { x, y, z } = spots[n];
            const seed = Math.abs(Math.round(x * 7 + z * 13));
            dips.setMatrixAt(n, place.makeRotationY(seed).setPosition(x, y + 0.035, z));
            for (let k = 0; k < LINES; k++) {
                // Three long cracks from the middle, each with two that branch off it.
                const main = k % 3;
                const branch = Math.floor(k / 3);
                const angle = seed + main * 2.1;
                const out = branch ? size * 0.16 * branch : 0;
                turn.makeRotationY(angle + (branch ? (branch === 1 ? 0.8 : -0.9) : 0));
                place.makeScale(branch ? 0.7 : 1, 1, size * (branch ? 0.26 : 0.5)).premultiply(turn).setPosition(x + Math.sin(angle) * out, y + 0.045, z + Math.cos(angle) * out);
                lines.setMatrixAt(n * LINES + k, place);
            }
        }
        dips.instanceMatrix.needsUpdate = lines.instanceMatrix.needsUpdate = true;
    };
    group.show([]);
    return group;
}

/** The union's megaphone, pointing forward, with a ring of light around it so that it can be found. */
export function createMegaphone() {
    const group = new THREE.Group();
    const red = phong({ color: 0xe03828, shininess: 60, emissive: 0x501008 });
    const white = phong({ color: 0xf4f0e8, shininess: 60, emissive: 0x3a3834, side: THREE.DoubleSide });
    part(group, new THREE.CylinderGeometry(0.07, 0.26, 0.55, 18, 1, true).rotateX(-Math.PI / 2), white, 0, 0, 0.15);
    part(group, new THREE.CylinderGeometry(0.09, 0.09, 0.22, 14).rotateX(Math.PI / 2), red, 0, 0, -0.2);
    part(group, new THREE.TorusGeometry(0.26, 0.03, 8, 24), red, 0, 0, 0.42);
    part(group, new THREE.BoxGeometry(0.06, 0.2, 0.08), red, 0, -0.16, -0.15);
    part(group, new THREE.TorusGeometry(0.62, 0.03, 8, 36).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd040 }));
    return group;
}
