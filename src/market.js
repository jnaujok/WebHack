// The market: the shop room holds several merchants' stalls along its walls, and the doorway of
// the Training Guild (where skills are learned and trained). Pure layout rules, so they can be
// tested in Node.
import { canMove, ROOM } from './dungeon.js';

export const STALLS = {
    apothecary: { name: 'Apothecary', title: 'The Apothecary', greeting: '"Draughts, tonics, antidotes. Don\'t ask what\'s in them. I certainly don\'t."' },
    armorer: { name: 'Armorer', title: 'The Armorer', greeting: '"Plate, mail, leather, and an oil that makes any of it harder. Every bruise you don\'t get is profit."' },
    weaponsmith: { name: 'Weaponsmith', title: 'The Weaponsmith', greeting: '"A sharper edge or a new weapon. I don\'t judge. Much."' },
    trapper: { name: 'Trapper', title: 'The Trapper', greeting: '"Caltrops by the bag, rope by the coil. Make them come to you."' },
    clothier: { name: 'Clothier', title: 'Clothier & Outfitter', greeting: '"Clothes with a little something woven in, and lights to see them by. Darling, you look ghastly."' },
};
export const STALL_ORDER = ['apothecary', 'armorer', 'weaponsmith', 'trapper', 'clothier'];
export const GUILD = { title: 'The Training Guild', greeting: '"Practice got you here. Coin and months of drill get you further. Sign the waiver."' };

const SIDES = [
    { dir: [0, -1], cells: (r) => range(r.x, r.width).map((i) => [i, r.y]) }, // north wall (faces the camera)
    { dir: [1, 0], cells: (r) => range(r.y, r.height).map((j) => [r.x + r.width - 1, j]) }, // east
    { dir: [-1, 0], cells: (r) => range(r.y, r.height).map((j) => [r.x, j]) }, // west
    { dir: [0, 1], cells: (r) => range(r.x, r.width).map((i) => [i, r.y + r.height - 1]) }, // south
];
const range = (start, count) => Array.from({ length: count }, (_, k) => start + k);
const key = ([i, j]) => `${i},${j}`;

/**
 * Lays out the market in room `roomIndex`: { room, merchants: [{ i, j, kind, dir }], guild:
 * { cells: [[i, j], [i, j]], dir } | null }. `dir` points from the cell to the wall behind it.
 * Merchants stand on squares along the walls, at least one square apart, never next to a doorway;
 * the guild's archway takes a stretch of wall two squares long, with the floor in front kept clear.
 */
export function planMarket(dungeon, roomIndex, random = Math.random) {
    const r = dungeon.rooms[roomIndex];
    // A shaped room (L, cross, round, pillars) has squares of rock inside its rectangle, and a
    // corridor can run through those corners, so only the room's own floor squares count. A wall
    // is any edge you can't walk through: open floor of the same kind behind a square is not one.
    const inRoom = ([i, j]) => i >= r.x && i < r.x + r.width && j >= r.y && j < r.y + r.height && dungeon.grid[i][j] === ROOM;
    const isWall = ([i, j], [di, dj]) => !canMove(dungeon, i, j, di, dj);

    // Squares next to a doorway (and the doorway squares themselves) stay clear.
    const blocked = new Set();
    for (const side of SIDES) {
        for (const cell of side.cells(r)) {
            if (!inRoom(cell) || isWall(cell, side.dir)) continue;
            blocked.add(key(cell));
            for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const near = [cell[0] + di, cell[1] + dj];
                if (inRoom(near)) blocked.add(key(near));
            }
        }
    }

    // The guild: two neighbouring wall squares on one side (north first, so it faces the camera).
    let guild = null;
    for (const side of SIDES) {
        const cells = side.cells(r);
        for (let k = 1; k + 1 < cells.length - 1 && !guild; k++) {
            const pair = [cells[k], cells[k + 1]];
            const front = ([i, j]) => [i - side.dir[0], j - side.dir[1]];
            if (pair.every((c) => inRoom(c) && isWall(c, side.dir) && !blocked.has(key(c)) && inRoom(front(c)))) guild = { cells: pair, dir: side.dir };
        }
        if (guild) break;
    }
    const reserved = new Set(blocked);
    if (guild) {
        for (const [i, j] of guild.cells) {
            reserved.add(key([i, j]));
            reserved.add(key([i - guild.dir[0], j - guild.dir[1]])); // the floor in front of the arch
        }
    }

    // Stalls: wall squares, spread out (each as far as possible from those already taken).
    const candidates = [];
    for (const side of SIDES) {
        for (const cell of side.cells(r)) {
            if (!reserved.has(key(cell)) && inRoom(cell) && isWall(cell, side.dir) && !candidates.some((c) => key(c.cell) === key(cell))) {
                candidates.push({ cell, dir: side.dir });
            }
        }
    }
    const merchants = [];
    const taken = guild ? [...guild.cells] : [];
    const gap = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
    for (const kind of STALL_ORDER) {
        const options = candidates.filter((c) => taken.every((t) => gap(t, c.cell) >= 2));
        if (!options.length) break;
        // The first stall (when there is no guild) goes anywhere: every option scores the same.
        const score = (c) => (taken.length ? Math.min(...taken.map((t) => gap(t, c.cell))) : 0);
        options.sort((a, b) => score(b) - score(a));
        const best = options.filter((c) => score(c) === score(options[0]));
        const choice = best[Math.floor(random() * best.length)];
        merchants.push({ i: choice.cell[0], j: choice.cell[1], kind, dir: choice.dir, sells: [kind] });
        taken.push(choice.cell);
    }
    // In a cramped market, stalls that didn't fit are taken over by the others, in turn.
    STALL_ORDER.slice(merchants.length).forEach((kind, k) => merchants.length && merchants[k % merchants.length].sells.push(kind));
    return { room: roomIndex, merchants, guild };
}
