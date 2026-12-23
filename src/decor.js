// Dressing the dungeon: each room gets a theme (rough-stone cave, crypt, storeroom, library,
// dining hall, barracks, fountain chamber, flooded room, plain hall, or one of the deep floors' own) with its own colours and
// furniture. Pure planning (no three.js), so it can be tested in Node; props.js builds the models.
//
// Props are the Fantasy Props kit at its real size (w x d footprint in metres, measured), or small
// shapes built in props.js and theme-pieces.js ("proc"). Heavy furniture fills its square: those squares go in
// `blocked` (nothing can walk or see through them), but never so as to cut a room in two or
// block a doorway.
import { ROOM, edgeKey } from './dungeon.js';
import { bandByKey } from './depth-bands.js';

export const THEMES = {
    hall: { name: 'hall', wall: 0xffffff, floor: 0xffffff },
    cave: { name: 'cave', wall: 0x8c8678, floor: 0x7a7468, drips: true }, // rough stone
    crypt: { name: 'crypt', wall: 0x8c8aa6, floor: 0x80809a, drips: true },
    storeroom: { name: 'storeroom', wall: 0xd8c8b0, floor: 0xe0d0b8 },
    library: { name: 'library', wall: 0xe0c8a8, floor: 0xd8b890 },
    dining: { name: 'dining hall', wall: 0xe8d0b0, floor: 0xd8c0a0 },
    barracks: { name: 'barracks', wall: 0xc8c0b8, floor: 0xc8c0b0 },
    fountain: { name: 'fountain chamber', wall: 0xb8c8d0, floor: 0xc0ccd8 },
    flooded: { name: 'flooded room', wall: 0x98a0a0, floor: 0x8a9494, drips: true },
    foundry: { name: 'foundry', wall: 0xc0a090, floor: 0xb0a298 }, // sooty brick
    steamworks: { name: 'pipe room', wall: 0xc0a880, floor: 0xa09888 },
    hive: { name: 'comb chamber', wall: 0xf0c060, floor: 0xd8a850 },
    overgrown: { name: 'overgrown room', wall: 0x88a878, floor: 0x7c9468, drips: true },
    mirrors: { name: 'mirror maze', wall: 0xc8d8f0, floor: 0xb0b8d0 },
    midway: { name: 'fairground', wall: 0xf0b0a8, floor: 0xe0c098 },
    backstage: { name: 'backstage store', wall: 0x787888, floor: 0x9c8468 },
    cells: { name: 'cell block', wall: 0x98a0a8, floor: 0x888c90, drips: true },
    glacier: { name: 'ice cavern', wall: 0xa8d8f8, floor: 0xc8e8ff },
    ember: { name: 'ember cavern', wall: 0x906050, floor: 0x705048 },
    abyss: { name: 'sunken grotto', wall: 0x6088b0, floor: 0x587898, drips: true },
    studio: { name: 'dead studio', wall: 0x808098, floor: 0x686878 },
};

const FP = (name) => `fantasy-props/${name}.gltf`;
// Footprints (w along the wall, d out from it) and whether the piece fills its square.
const PIECES = {
    barrel: { model: FP('Barrel'), w: 0.7, d: 0.7, blocks: true },
    appleBarrel: { model: FP('Barrel_Apples'), w: 0.7, d: 0.7, blocks: true },
    barrelRack: { model: FP('Barrel_Holder'), w: 1.36, d: 0.74, blocks: true },
    crate: { model: FP('Crate_Wooden'), w: 1.08, d: 1.16, blocks: true },
    metalCrate: { model: FP('Crate_Metal'), w: 0.86, d: 0.87, blocks: true },
    carrots: { model: FP('FarmCrate_Carrot'), w: 0.71, d: 0.57 },
    apples: { model: FP('FarmCrate_Apple'), w: 0.71, d: 0.41 },
    sack: { model: FP('Bag'), w: 0.66, d: 0.54 },
    bucket: { model: FP('Bucket_Wooden_1'), w: 0.43, d: 0.38 },
    bookcase: { model: FP('Bookcase_2'), w: 1.46, d: 0.43, blocks: true },
    cabinet: { model: FP('Cabinet'), w: 1.36, d: 0.36 },
    wallShelf: { model: FP('Shelf_Simple'), w: 1.18, d: 0.33, wall: 1.5 },
    books: { model: FP('BookGroup_Medium_1'), w: 1.06, d: 0.25 },
    bookStack: { model: FP('Book_Stack_1'), w: 0.28, d: 0.23 },
    scroll: { model: FP('Scroll_1'), w: 0.24, d: 0.1 },
    chair: { model: FP('Chair_1'), w: 0.58, d: 0.55 },
    stool: { model: FP('Stool'), w: 0.47, d: 0.47 },
    table: { model: FP('Table_Large'), w: 2.85, d: 1.1, blocks: true },
    plate: { model: FP('Table_Plate'), w: 0.33, d: 0.34 },
    mug: { model: FP('Mug'), w: 0.19, d: 0.15 },
    candles: { model: FP('CandleStick_Triple'), w: 0.44, d: 0.14 },
    candleStand: { model: FP('CandleStick_Stand'), w: 0.73, d: 0.73 },
    chandelier: { model: FP('Chandelier'), w: 1.3, d: 1.3 },
    bed: { model: FP('Bed_Twin1'), w: 1.88, d: 2.41, blocks: true },
    chest: { model: FP('Chest_Wood'), w: 1.28, d: 0.76, blocks: true },
    weaponRack: { model: FP('WeaponStand'), w: 1.39, d: 0.98, blocks: true },
    shield: { model: FP('Shield_Wooden'), w: 0.62, d: 0.18, wall: 1.4 },
    banner: { model: FP('Banner_1_Cloth'), w: 0.81, d: 0.06, wall: 3.2 },
    banner2: { model: FP('Banner_2_Cloth'), w: 0.81, d: 0.06, wall: 3.2 },
    urn: { model: FP('Vase_2'), w: 0.69, d: 0.69 },
    vase: { model: FP('Vase_4'), w: 0.36, d: 0.36 },
    rubble: { model: FP('Vase_Rubble_Medium'), w: 0.8, d: 0.6 },
    pot: { model: FP('Pot_1'), w: 0.54, d: 0.49 },
    cobweb: { model: 'modular-dungeon/Cobweb.obj', w: 1.2, d: 0.8, wall: 2.6, corner: true },
    anvil: { model: FP('Anvil_Log'), w: 0.93, d: 0.82, blocks: true },
    workbench: { model: FP('Workbench'), w: 2.02, d: 1.02, blocks: true },
    whetstone: { model: FP('Whetstone'), w: 1.14, d: 0.9, blocks: true },
    cauldron: { model: FP('Cauldron'), w: 0.99, d: 0.94, blocks: true },
    chain: { model: FP('Chain_Coil'), w: 1.07, d: 0.91 },
    metalBucket: { model: FP('Bucket_Metal'), w: 0.49, d: 0.45 },
    pegRack: { model: FP('Peg_Rack'), w: 1.18, d: 0.1, wall: 1.7 },
    // Built from primitives in props.js
    kiln: { proc: 'kiln', w: 1.3, d: 1.0, blocks: true },
    ingots: { proc: 'ingots', w: 0.65, d: 0.5 },
    coffin: { proc: 'coffin', w: 0.8, d: 2.0, blocks: true },
    skull: { proc: 'skull', w: 0.2, d: 0.2 },
    bones: { proc: 'bones', w: 0.5, d: 0.3 },
    stalagmite: { proc: 'stalagmite', w: 0.6, d: 0.6, blocks: true },
    rocks: { proc: 'rocks', w: 0.8, d: 0.6 },
    puddle: { proc: 'puddle', w: 1.0, d: 0.8, floor: true },
    fountain: { proc: 'fountain', w: 1.8, d: 1.8, blocks: true },
    // The deep floors' own pieces, from theme-pieces.js
    pipes: { proc: 'pipes', w: 1.8, d: 0.4 },
    boiler: { proc: 'boiler', w: 1.1, d: 1.1, blocks: true },
    valve: { proc: 'valve', w: 0.6, d: 0.3, wall: 1.3 },
    comb: { proc: 'comb', w: 1.7, d: 0.3 },
    honeyPot: { proc: 'honeyPot', w: 0.9, d: 0.9, blocks: true },
    honey: { proc: 'honey', w: 0.9, d: 0.7 },
    vines: { proc: 'vines', w: 1.7, d: 0.3 },
    toadstool: { proc: 'toadstool', w: 1.0, d: 1.0, blocks: true },
    ferns: { proc: 'ferns', w: 0.8, d: 0.8 },
    mirror: { proc: 'mirror', w: 1.5, d: 0.3, blocks: true },
    shards: { proc: 'shards', w: 0.7, d: 0.5 },
    booth: { proc: 'booth', w: 1.6, d: 1.0, blocks: true },
    bunting: { proc: 'bunting', w: 1.9, d: 0.1, wall: 2.7 },
    balloons: { proc: 'balloons', w: 0.7, d: 0.7 },
    flat: { proc: 'flat', w: 1.8, d: 0.6, blocks: true },
    costumeRail: { proc: 'costumeRail', w: 1.5, d: 0.6, blocks: true },
    lamp: { proc: 'lamp', w: 0.7, d: 0.7 },
    cellBars: { proc: 'cellBars', w: 1.9, d: 0.2 },
    shackles: { proc: 'shackles', w: 0.7, d: 0.2, wall: 1.7 },
    bunk: { proc: 'bunk', w: 1.8, d: 0.8, blocks: true },
    iceSpikes: { proc: 'iceSpikes', w: 1.1, d: 0.9, blocks: true },
    snowdrift: { proc: 'snowdrift', w: 1.6, d: 0.9 },
    obsidian: { proc: 'obsidian', w: 1.0, d: 0.9, blocks: true },
    fissure: { proc: 'fissure', w: 1.2, d: 0.6 },
    coral: { proc: 'coral', w: 1.0, d: 0.9, blocks: true },
    kelp: { proc: 'kelp', w: 0.7, d: 0.7 },
    glowShells: { proc: 'glowShells', w: 0.6, d: 0.5 },
    monitors: { proc: 'monitors', w: 1.5, d: 0.7, blocks: true },
    camera: { proc: 'camera', w: 0.9, d: 0.9, blocks: true },
    cables: { proc: 'cables', w: 1.1, d: 0.8 },
};

// What each theme puts against its walls, in its corners and on its floor.
const DRESSING = {
    hall: { wall: ['banner', 'banner2', 'urn', 'candleStand'], corner: ['candleStand', 'urn'], floor: [], walls: 0.3 },
    cave: { wall: ['stalagmite', 'rocks', 'rocks'], corner: ['stalagmite', 'cobweb', 'rocks'], floor: ['puddle', 'rocks', 'puddle'], walls: 0.35 },
    crypt: { wall: ['coffin', 'urn', 'candleStand', 'vase'], corner: ['cobweb', 'urn', 'candleStand'], floor: ['skull', 'bones', 'rubble'], walls: 0.4 },
    storeroom: { wall: ['crate', 'barrel', 'barrelRack', 'sack', 'carrots', 'apples', 'metalCrate'], corner: ['barrel', 'crate', 'appleBarrel'], floor: ['bucket', 'sack'], walls: 0.55 },
    library: { wall: ['bookcase', 'bookcase', 'cabinet', 'wallShelf'], corner: ['candleStand', 'bookcase'], floor: ['bookStack', 'scroll', 'books'], walls: 0.5, centre: 'readingTable' },
    dining: { wall: ['barrel', 'cabinet', 'banner'], corner: ['candleStand', 'barrel'], floor: [], walls: 0.3, centre: 'feast' },
    barracks: { wall: ['bed', 'chest', 'weaponRack', 'shield', 'stool'], corner: ['bed', 'chest'], floor: ['stool'], walls: 0.5 },
    fountain: { wall: ['urn', 'vase', 'banner'], corner: ['urn', 'candleStand'], floor: [], walls: 0.25, centre: 'fountain' },
    flooded: { wall: ['rocks', 'bucket'], corner: ['cobweb', 'rubble'], floor: ['puddle'], walls: 0.2, pools: true },
    foundry: { wall: ['anvil', 'workbench', 'kiln', 'pegRack', 'metalCrate', 'whetstone', 'ingots'], corner: ['kiln', 'cauldron', 'metalCrate'], floor: ['chain', 'metalBucket', 'ingots'], walls: 0.45 },
    steamworks: { wall: ['pipes', 'pipes', 'boiler', 'valve', 'metalCrate', 'workbench'], corner: ['boiler', 'pipes'], floor: ['puddle', 'metalBucket', 'chain'], walls: 0.55 },
    hive: { wall: ['comb', 'comb', 'honeyPot'], corner: ['honeyPot', 'comb'], floor: ['honey'], walls: 0.55 },
    overgrown: { wall: ['vines', 'vines', 'toadstool', 'ferns'], corner: ['toadstool', 'ferns', 'vines'], floor: ['ferns', 'puddle'], walls: 0.6 },
    mirrors: { wall: ['mirror'], corner: ['mirror', 'candleStand'], floor: ['shards'], walls: 0.55 },
    midway: { wall: ['booth', 'bunting', 'bunting', 'balloons'], corner: ['balloons', 'booth'], floor: ['balloons'], walls: 0.5 },
    backstage: { wall: ['flat', 'costumeRail', 'lamp', 'crate', 'chest'], corner: ['lamp', 'flat'], floor: ['lamp', 'cables'], walls: 0.5 },
    cells: { wall: ['cellBars', 'cellBars', 'shackles', 'bunk'], corner: ['bunk', 'cobweb'], floor: ['bucket', 'bones', 'chain'], walls: 0.6 },
    glacier: { wall: ['iceSpikes', 'snowdrift', 'snowdrift'], corner: ['iceSpikes', 'snowdrift'], floor: ['snowdrift'], walls: 0.5 },
    ember: { wall: ['obsidian', 'rocks', 'fissure'], corner: ['obsidian'], floor: ['fissure', 'rocks', 'fissure'], walls: 0.4 },
    abyss: { wall: ['coral', 'kelp', 'glowShells'], corner: ['coral', 'kelp'], floor: ['kelp', 'glowShells'], walls: 0.5, pools: true },
    studio: { wall: ['monitors', 'monitors', 'camera', 'cables'], corner: ['lamp', 'monitors'], floor: ['cables', 'chair'], walls: 0.5 },
};

const key = (i, j) => `${i},${j}`;
// A room theme, weighted by the floor's depth band (depth-bands.js).
const pickWeighted = (random, weights) => {
    const entries = Object.entries(weights);
    let roll = random() * entries.reduce((s, [, w]) => s + w, 0);
    for (const [name, w] of entries) if ((roll -= w) < 0) return name;
    return 'hall';
};

/**
 * Plans every room's dressing: { themes: [name per room], props: [{ piece, i, j, dx, dz, y, turn }],
 * blocked: [[i, j]], pools: [[i, j]] }. dx/dz offset the piece from its square's centre (metres);
 * `turn` faces it into the room. `keep` lists squares that must stay free (start, stairs, ...).
 */
export function planDecor(dungeon, plan, keep = [], random = Math.random) {
    const { grid, rooms } = dungeon;
    const { weights } = bandByKey(plan.band);
    const themes = rooms.map((_, n) => (n === plan.shopRoom ? 'hall' : n === plan.startRoom ? (random() < 0.5 ? 'hall' : 'storeroom') : pickWeighted(random, weights)));
    if (plan.arenaTheme) themes[plan.bossRoom] = plan.arenaTheme; // the boss's own room (bosses.js)
    const props = [];
    const blocked = new Set();
    const pools = [];
    const kept = new Set(keep.map(([i, j]) => key(i, j)));
    if (plan.stairs) kept.add(key(plan.stairs.i, plan.stairs.j));

    rooms.forEach((r, n) => {
        if (n === plan.shopRoom) return; // the market is dressed by its merchants
        const dressing = DRESSING[themes[n]];
        const floor = [];
        for (let i = r.x; i < r.x + r.width; i++) for (let j = r.y; j < r.y + r.height; j++) if (grid[i][j] === ROOM) floor.push([i, j]);
        // Squares at and beside doorways stay clear.
        const clear = new Set(kept);
        for (const [i, j] of floor) {
            for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                if (dungeon.doorEdges.has(edgeKey(i, j, i + di, j + dj))) {
                    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) clear.add(key(i + a, j + b));
                }
            }
        }
        const isWall = (i, j, di, dj) => grid[i + di]?.[j + dj] !== ROOM && !dungeon.doorEdges.has(edgeKey(i, j, i + di, j + dj));
        const wallSides = (i, j) => [[0, -1], [1, 0], [0, 1], [-1, 0]].filter(([di, dj]) => isWall(i, j, di, dj));
        const roomBlocked = () => floor.filter(([i, j]) => blocked.has(key(i, j))).length;
        // Blocking a square is allowed only if every other floor square stays reachable.
        const canBlock = (i, j) => {
            if (clear.has(key(i, j)) || roomBlocked() + 1 > floor.length * 0.2) return false;
            const open = floor.filter(([a, b]) => !(a === i && b === j) && !blocked.has(key(a, b)));
            const seen = new Set([key(...open[0])]);
            const queue = [open[0]];
            while (queue.length) {
                const [a, b] = queue.pop();
                for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                    const c = key(a + di, b + dj);
                    if (!seen.has(c) && open.some(([x, y]) => key(x, y) === c)) {
                        seen.add(c);
                        queue.push([a + di, b + dj]);
                    }
                }
            }
            return seen.size === open.length;
        };
        const place = (name, i, j, side, extra = {}) => {
            const piece = PIECES[name];
            if (piece.blocks) {
                if (!canBlock(i, j)) return false;
                blocked.add(key(i, j));
            } else if (clear.has(key(i, j))) return false;
            const [di, dj] = side ?? [0, 0];
            // Against the wall: its back at the wall's face (0.78 m from the square's centre).
            const out = side ? 0.78 - piece.d / 2 : 0;
            props.push({ piece: name, i, j, dx: di * out + (extra.dx ?? 0), dz: dj * out + (extra.dz ?? 0), y: extra.y ?? piece.wall ?? 0, turn: side ? Math.atan2(-di, -dj) : (extra.turn ?? random() * Math.PI * 2) });
            return true;
        };

        // Centrepieces
        const cx = r.x + Math.floor(r.width / 2);
        const cy = r.y + Math.floor(r.height / 2);
        if (dressing.centre === 'fountain' && grid[cx][cy] === ROOM) place('fountain', cx, cy, null, { turn: 0 });
        if ((dressing.centre === 'feast' || dressing.centre === 'readingTable') && grid[cx][cy] === ROOM && canBlock(cx, cy)) {
            blocked.add(key(cx, cy));
            props.push({ piece: 'table', i: cx, j: cy, dx: 0, dz: 0, y: 0, turn: 0 });
            if (dressing.centre === 'feast') {
                props.push({ piece: 'chandelier', i: cx, j: cy, dx: 0, dz: 0, y: 3.9, turn: 0 });
                [[-0.9, 0], [0, 0], [0.9, 0]].forEach(([x], k) => props.push({ piece: k === 1 ? 'candles' : 'plate', i: cx, j: cy, dx: x, dz: 0.15, y: 0.81, turn: 0 }));
                props.push({ piece: 'mug', i: cx, j: cy, dx: 0.5, dz: -0.25, y: 0.81, turn: 1 });
                for (const [x, z, t] of [[-0.8, 0.85, Math.PI], [0.8, 0.85, Math.PI], [-0.8, -0.85, 0], [0.8, -0.85, 0]]) props.push({ piece: 'chair', i: cx, j: cy, dx: x, dz: z, y: 0, turn: t });
            } else {
                props.push({ piece: 'books', i: cx, j: cy, dx: -0.6, dz: 0, y: 0.81, turn: 0 });
                props.push({ piece: 'candles', i: cx, j: cy, dx: 0.7, dz: 0.1, y: 0.81, turn: 0 });
                props.push({ piece: 'chair', i: cx, j: cy, dx: 0, dz: 0.85, y: 0, turn: Math.PI });
            }
        }

        // Pools: a cluster of sunken squares away from the doorways (flooded rooms).
        if (dressing.pools) {
            const inner = floor.filter(([i, j]) => !clear.has(key(i, j)) && !blocked.has(key(i, j)) && wallSides(i, j).length === 0);
            const wanted = n === plan.bossRoom && plan.arenaPool; // a boss that needs its pool gets it in the middle of the room
            if (wanted) {
                const water = inner.length ? inner : floor.filter(([i, j]) => !clear.has(key(i, j)) && !blocked.has(key(i, j)));
                const away = ([i, j]) => Math.abs(i - cx) + Math.abs(j - cy);
                pools.push(...water.sort((a, b) => away(a) - away(b)).filter((square) => away(square) <= Math.max(wanted, away(water[0]))));
            } else if (inner.length) {
                const seed = inner[Math.floor(random() * inner.length)];
                for (const [i, j] of inner) if (Math.abs(i - seed[0]) + Math.abs(j - seed[1]) <= 1 + Math.floor(random() * 2)) pools.push([i, j]);
            }
        }

        // Walls and corners
        for (const [i, j] of floor) {
            const sides = wallSides(i, j);
            if (!sides.length || random() >= dressing.walls) continue;
            const list = sides.length >= 2 ? dressing.corner : dressing.wall;
            const name = list[Math.floor(random() * list.length)];
            if (PIECES[name].corner && sides.length >= 2) {
                // Cobwebs hang across a corner, high up.
                const [a, b] = sides;
                place(name, i, j, null, { dx: (a[0] + b[0]) * 0.55, dz: (a[1] + b[1]) * 0.55, y: PIECES[name].wall, turn: Math.atan2(-(a[0] + b[0]), -(a[1] + b[1])) });
            } else {
                place(name, i, j, sides[Math.floor(random() * sides.length)]);
            }
        }

        // A little clutter on the floor
        for (const [i, j] of floor) {
            if (!dressing.floor.length || random() >= 0.12 || blocked.has(key(i, j))) continue;
            const name = dressing.floor[Math.floor(random() * dressing.floor.length)];
            place(name, i, j, null, { dx: (random() - 0.5) * 1.0, dz: (random() - 0.5) * 1.0 });
        }
    });
    return { themes, props, blocked: [...blocked].map((k) => k.split(',').map(Number)), pools };
}

export { PIECES };
