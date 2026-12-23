// The dungeon's third dimension. Rooms sit at different heights, some have a raised dais along a
// wall, pools sink below the floor, and corridors slope smoothly from one doorway's height to the
// next. Pure rules (no three.js), so they can be tested in Node.
import { ROOM, CORRIDOR, EMPTY, edgeKey, canMove } from './dungeon.js';

export const ROOM_LEVELS = [-0.75, 0, 0, 0.75]; // metres; flat floors are the commonest
export const DAIS_HEIGHT = 0.6;
export const POOL_DEPTH = 0.35; // a pool's floor below the room floor (the water stands just under it)
const DAIS_CHANCE = 0.3;
const key = (i, j) => `${i},${j}`;

/**
 * Plans the heights: { levels: [metres per room], dais: [[i, j], ...] }. The start room is at 0;
 * the market and the start room get no dais, and `plan.arenaPlatform` promises the boss's room one. Pools are planned with the decor (decor.js).
 */
export function planTerrain(dungeon, plan, random = Math.random) {
    const levels = dungeon.rooms.map((_, n) => (n === plan.startRoom ? 0 : ROOM_LEVELS[Math.floor(random() * ROOM_LEVELS.length)]));
    // Rooms joined by one network of corridors stay within one level of each other (0.75 m), so
    // no corridor has to climb 1.5 m: where both extremes meet, the high rooms come down to 0.
    for (const touched of corridorNetworks(dungeon)) {
        if (touched.some((n) => levels[n] < 0) && touched.some((n) => levels[n] > 0)) {
            for (const n of touched) if (levels[n] > 0) levels[n] = 0;
        }
    }
    const dais = [];
    dungeon.rooms.forEach((r, n) => {
        const promised = plan.arenaPlatform && n === plan.bossRoom;
        if (n === plan.startRoom || n === plan.shopRoom || (!promised && (Math.min(r.width, r.height) < 6 || random() >= DAIS_CHANCE))) return;
        // A strip two squares deep along one wall, kept clear of doorways and the squares beside them.
        const picked = Math.floor(random() * 4);
        const near = new Set();
        for (let i = r.x - 1; i <= r.x + r.width; i++) {
            for (let j = r.y - 1; j <= r.y + r.height; j++) {
                for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                    if (dungeon.doorEdges.has(edgeKey(i, j, i + di, j + dj))) {
                        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) near.add(key(i + a, j + b));
                    }
                }
            }
        }
        const strip = (side) => {
            const squares = [];
            for (let i = r.x; i < r.x + r.width; i++) {
                for (let j = r.y; j < r.y + r.height; j++) {
                    const depth = [j - r.y, r.x + r.width - 1 - i, r.y + r.height - 1 - j, i - r.x][side];
                    if (depth < 2 && dungeon.grid[i][j] === ROOM && !near.has(key(i, j)) && !(i === plan.stairs?.i && j === plan.stairs?.j)) squares.push([i, j]);
                }
            }
            return squares;
        };
        // The promised one takes the wall with the most room for it.
        const strips = promised ? [0, 1, 2, 3].map(strip).sort((a, b) => b.length - a.length) : [strip(picked)];
        dais.push(...strips[0]);
    });
    return { levels, dais };
}

/** For each connected network of corridor squares, the rooms it has doors into. */
function corridorNetworks(dungeon) {
    const { gridSize, grid } = dungeon;
    const roomOf = new Map();
    dungeon.rooms.forEach((r, n) => {
        for (let i = r.x; i < r.x + r.width; i++) for (let j = r.y; j < r.y + r.height; j++) roomOf.set(key(i, j), n);
    });
    const seen = new Set();
    const networks = [];
    for (let i = 0; i < gridSize; i++) {
        for (let j = 0; j < gridSize; j++) {
            if (grid[i][j] !== CORRIDOR || seen.has(key(i, j))) continue;
            const touched = new Set();
            const queue = [[i, j]];
            seen.add(key(i, j));
            while (queue.length) {
                const [a, b] = queue.pop();
                for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                    const [c, d] = [a + di, b + dj];
                    if (grid[c]?.[d] === CORRIDOR && !seen.has(key(c, d))) {
                        seen.add(key(c, d));
                        queue.push([c, d]);
                    } else if (grid[c]?.[d] === ROOM && dungeon.doorEdges.has(edgeKey(a, b, c, d))) {
                        touched.add(roomOf.get(key(c, d)));
                    }
                }
            }
            networks.push([...touched]);
        }
    }
    return networks;
}

/**
 * The floor height of every walkable square: heights[i][j] in metres (null for rock). Room floors
 * are their room's level (plus a dais, minus a pool); corridors are solved so each square is the
 * average of its neighbours, with the squares at doorways fixed to the room's height, which makes
 * smooth ramps between rooms at different levels.
 */
export function computeHeights(dungeon, terrain, pools = []) {
    const { gridSize, grid, rooms } = dungeon;
    const heights = Array.from({ length: gridSize }, () => new Array(gridSize).fill(null));
    const raised = new Set((terrain?.dais ?? []).map(([i, j]) => key(i, j)));
    const sunk = new Set(pools.map(([i, j]) => key(i, j)));
    rooms.forEach((r, n) => {
        for (let i = r.x; i < r.x + r.width; i++) {
            for (let j = r.y; j < r.y + r.height; j++) {
                if (grid[i][j] !== ROOM) continue;
                const k = key(i, j);
                heights[i][j] = (terrain?.levels[n] ?? 0) + (raised.has(k) ? DAIS_HEIGHT : 0) - (sunk.has(k) ? POOL_DEPTH : 0);
            }
        }
    });
    // Corridors: fixed where they meet a room through a door, relaxed everywhere else.
    const fixed = new Map();
    const corridor = [];
    for (let i = 0; i < gridSize; i++) {
        for (let j = 0; j < gridSize; j++) {
            if (grid[i][j] !== CORRIDOR) continue;
            corridor.push([i, j]);
            const doors = [];
            for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                if (grid[i + di]?.[j + dj] === ROOM && dungeon.doorEdges.has(edgeKey(i, j, i + di, j + dj))) doors.push(heights[i + di][j + dj]);
            }
            if (doors.length) fixed.set(key(i, j), doors.reduce((a, b) => a + b, 0) / doors.length);
            heights[i][j] = fixed.get(key(i, j)) ?? 0;
        }
    }
    for (let pass = 0; pass < 300; pass++) {
        for (const [i, j] of corridor) {
            if (fixed.has(key(i, j))) continue;
            let sum = 0;
            let count = 0;
            for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                if (grid[i + di]?.[j + dj] === CORRIDOR) {
                    sum += heights[i + di][j + dj];
                    count++;
                }
            }
            if (count) heights[i][j] = sum / count;
        }
    }
    return heights;
}

/**
 * The heights of a corridor square's four corners, [x0z0, x1z0, x0z1, x1z1], each the average of
 * the squares meeting at that corner that you could walk between, so neighbouring tiles meet
 * without steps. Room squares are flat: all four corners are their own height.
 */
export function cornerHeights(dungeon, heights, i, j) {
    const own = heights[i][j];
    if (dungeon.grid[i][j] !== CORRIDOR) return [own, own, own, own];
    const corner = (dx, dz) => {
        const samples = [own];
        const across = canMove(dungeon, i, j, dx, 0) ? [i + dx, j] : null;
        const along = canMove(dungeon, i, j, 0, dz) ? [i, j + dz] : null;
        if (across) samples.push(heights[across[0]][across[1]]);
        if (along) samples.push(heights[along[0]][along[1]]);
        const diagonal =
            (across && canMove(dungeon, across[0], across[1], 0, dz)) || (along && canMove(dungeon, along[0], along[1], dx, 0));
        if (diagonal) samples.push(heights[i + dx][j + dz]);
        return samples.reduce((a, b) => a + b, 0) / samples.length;
    };
    return [corner(-1, -1), corner(1, -1), corner(-1, 1), corner(1, 1)];
}

/** Whether a square's floor is tilted (its corners aren't all at one height). */
export function isSloped(corners) {
    return Math.max(...corners) - Math.min(...corners) > 0.02;
}

/** The lowest floor anywhere (for the parchment map, which lies just under every floor). */
export function lowestFloor(heights) {
    let lowest = 0;
    for (const column of heights) for (const h of column) if (h !== null && h < lowest) lowest = h;
    return lowest;
}

export { EMPTY };
