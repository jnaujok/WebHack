// Winning WebHack: the Off Switch, which the Warden of floor 25 guards, and the climb back up with it to
// the way out on floor 1. The floors above are as you left them, only emptier: their bosses are dead,
// their chests are empty, and what comes for you now is the Warden's own staff. No three.js or DOM, so
// the browser and the shared dungeon's server play the same climb.
import { canReach } from './combat.js';
import { canMove } from './dungeon.js';
import { SEARCHABLE } from './inventory.js';

export const SWITCH_DEPTH = 25; // the floor whose boss has it
export const SWITCH = 'offSwitch'; // the kind of item it is
export const HOLD_SECONDS = 240; // a shared floor stands at least this long after the switch reaches it

// Who hunts the carrier: `first` seconds after they get to a floor, and every `every` after that, as long as
// fewer than `most` of them are up. The last floors before the exit send `lastMost`.
export const HUNT = { types: ['jailHound', 'oldLag', 'jailHound', 'turnkey'], first: 3, every: 6, most: 2, lastMost: 3, last: 8, nearest: 6, farthest: 11 };

const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** The square heroes start a floor on, which is where the way up is. */
export function startSquare(dungeon) {
    const [room] = dungeon.rooms;
    return { i: room.x + (room.width >> 1), j: room.y + (room.height >> 1) };
}

/** Clears a floor from planFloor (floor-plan.js) for somebody who comes up from below: they were here before. */
export function clearFloor(floor) {
    const { dungeon, plan } = floor;
    floor.monsters = [];
    floor.potions = [];
    plan.cleared = true;
    plan.unlocked = { doors: plan.locks.doors.map((d) => d.edge), props: plan.locks.chests.map((c) => c.prop) };
    plan.looted = plan.decor.props.flatMap(({ piece }, n) => (SEARCHABLE[piece] ? [n] : []));
    plan.spikes = undefined;
    plan.webs = [];
    dungeon.locked = new Set();
}

// The squares a monster can come from, by how many steps they are away from `from`.
function squaresAround(dungeon, from, farthest, isBlocked) {
    const steps = new Map([[`${from.i},${from.j}`, 0]]);
    const queue = [{ i: from.i, j: from.j }];
    const found = [];
    for (const at of queue) {
        const far = steps.get(`${at.i},${at.j}`);
        if (far && !isBlocked(at.i, at.j)) found.push({ ...at, far });
        if (far === farthest) continue;
        for (const [di, dj] of STEPS) {
            const square = `${at.i + di},${at.j + dj}`;
            if (steps.has(square) || !canMove(dungeon, at.i, at.j, di, dj)) continue;
            steps.set(square, far + 1);
            queue.push({ i: at.i + di, j: at.j + dj });
        }
    }
    return found;
}

/**
 * Who comes for the carrier next: { type, squares } (as many of `type` as there are squares), or null.
 * `hunt` ({} at first, a new one on every floor) keeps the time, and `carrier` is { i, j }, or null while they are safe.
 */
export function nextHunters({ dungeon, monsters }, depth, carrier, hunt, now, isBlocked, random = Math.random) {
    hunt.at ??= now + HUNT.first;
    if (!carrier || now < hunt.at) return null;
    hunt.at = now + HUNT.every;
    const most = depth <= HUNT.last ? HUNT.lastMost : HUNT.most;
    if (monsters.filter((m) => !m.dead && m.awake && HUNT.types.includes(m.type.key)).length >= most) return null;
    const around = squaresAround(dungeon, carrier, HUNT.farthest, isBlocked).sort((a, b) => b.far - a.far);
    const away = around.filter(({ far }) => far >= HUNT.nearest);
    const squares = away.length ? away : around.slice(0, 1);
    if (!squares.length) return null;
    const { i, j } = squares[Math.floor(random() * squares.length)];
    hunt.sent = (hunt.sent ?? Math.floor(random() * HUNT.types.length)) + 1;
    return { type: HUNT.types[hunt.sent % HUNT.types.length], squares: [{ i, j }] };
}

/** Whether the switch at `item` can be taken from `cell`: underfoot, or one step away. */
export function inReach(dungeon, cell, item) {
    return (cell.i === item.i && cell.j === item.j) || canReach({ ...dungeon, blocked: null }, cell, item);
}

/** Where the switch comes to rest when whoever had it falls on `at`: there, or beside the stairs or the way up. */
export function restingPlace(dungeon, at, stairs) {
    const { i, j } = startSquare(dungeon);
    const taken = (x, y) => (x === stairs.i && y === stairs.j) || (x === i && y === j);
    if (!taken(at.i, at.j)) return { i: at.i, j: at.j };
    const [di, dj] = STEPS.find(([a, b]) => canMove(dungeon, at.i, at.j, a, b) && !taken(at.i + a, at.j + b)) ?? [0, 0];
    return { i: at.i + di, j: at.j + dj };
}
