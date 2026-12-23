// The Foreman's conveyor belts: where they lie in his room, and what one shift of them carries along.
// No three.js or DOM, so the browser and the shared dungeon's server run the same belts.
import { ROOM, edgeKey, canMove, roomIndexGrid } from './dungeon.js';

const SHORTEST = 4; // squares: a shorter belt isn't worth the ride
const key = (i, j) => `${i},${j}`;

/**
 * Lays belts across the boss's room: two side by side where they fit, else one. Returns lanes of
 * [i, j] squares, each ending at the furnace mouth in the wall. They keep off the stairs and
 * anything raised, and no furnace opens into a doorway. A room with no space for one gets [].
 */
export function planBelts(dungeon, plan) {
    const room = dungeon.rooms[plan.bossRoom];
    const rooms = roomIndexGrid(dungeon);
    const taken = new Set([key(plan.stairs.i, plan.stairs.j), ...(plan.terrain?.dais ?? []).map(([i, j]) => key(i, j))]);
    const free = (i, j) => rooms[i]?.[j] === plan.bossRoom && !taken.has(key(i, j));
    const isWall = (i, j, di, dj) => dungeon.grid[i + di]?.[j + dj] !== ROOM && !dungeon.doorEdges.has(edgeKey(i, j, i + di, j + dj));
    let best = [];
    let bestScore = 0;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const [length, breadth] = di ? [room.width, room.height] : [room.height, room.width];
        const lane = (line) => { // the longest run along this line that ends at a wall
            const all = Array.from({ length }, (_, n) => {
                const along = di + dj > 0 ? n : length - 1 - n;
                return di ? [room.x + along, room.y + line] : [room.x + line, room.y + along];
            });
            let run = [];
            let longest = [];
            for (const [i, j] of all) {
                run = free(i, j) ? [...run, [i, j]] : [];
                if (run.length > longest.length && isWall(i, j, di, dj)) longest = run;
            }
            return longest.length >= SHORTEST ? longest : null;
        };
        const lanes = Array.from({ length: breadth }, (_, line) => lane(line));
        lanes.forEach((one, line) => {
            if (!one) return;
            for (const pair of [[one, lanes[line + 1]].filter(Boolean), [one]]) {
                const middle = line + (pair.length - 1) / 2;
                const score = pair.reduce((sum, { length: squares }) => sum + squares, 0) - 2 * Math.abs(middle - (breadth - 1) / 2);
                if (score > bestScore) [best, bestScore] = [pair, score];
            }
        });
    }
    return best;
}

/**
 * Shifts whatever stands on the belts by one square: `toward` the furnace, or away from it. `riders`
 * are the heroes and monsters that can be carried ({ i, j }, moved here); isBlocked(i, j) says where
 * something else stands. Returns { moved: riders carried a square, burnt: riders at the furnace's
 * mouth, who go no further }.
 */
export function shiftBelts(dungeon, belts, toward, riders, isBlocked) {
    const moved = [];
    const burnt = [];
    for (const lane of belts) {
        const order = toward ? [...lane].reverse() : lane; // whoever is in front goes first
        order.forEach(([i, j], n) => {
            const rider = riders.find((r) => r.i === i && r.j === j);
            if (!rider || moved.includes(rider)) return;
            if (n === 0) {
                if (toward) burnt.push(rider);
                return;
            }
            const [a, b] = order[n - 1];
            if (isBlocked(a, b) || !canMove(dungeon, i, j, a - i, b - j)) return;
            Object.assign(rider, { i: a, j: b });
            moved.push(rider);
        });
    }
    return { moved, burnt };
}
