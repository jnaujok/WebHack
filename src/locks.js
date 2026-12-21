// Locked doors, locked chests and the keys that open them. Pure rules (no three.js / DOM), so the
// tests and the shared dungeon's server plan and settle locks exactly as every browser does.
//
// Each floor may seal off a room or two behind locked doors, with a treasure chest inside, and some
// chests elsewhere are locked too. A lock is simple, good or masterwork (character.js LOCK_GRADES:
// the Rogue's Lock Picking odds go by grade). Keys are found by searching: an iron key opens simple
// locks, a brass key good ones and a master key any lock. A key stays in the lock it opens.
//
// A locked room never cuts the way to the stairs, the market or any other room, and for every
// locked door the floor hides a key that fits it somewhere outside the locked rooms, so nobody is
// ever shut in or out for want of a Rogue.
import { ROOM, edgeKey, canMove } from './dungeon.js';
import { LOCK_GRADES, pickLockChance } from './character.js';

export { LOCK_GRADES };
export const KEYS = { simple: 'ironKey', good: 'brassKey', masterwork: 'masterKey' }; // GOODS keys
export const PICK_SECONDS = 1.2; // one try at a lock with the picks
export const LOCKED_CHEST_CHANCE = 0.4; // of the chests the decor puts in rooms
export const LOCKED_ROOM_CHEST_LOCK_CHANCE = 0.5; // the treasure chest inside a locked room

const rank = (grade) => LOCK_GRADES.indexOf(grade);
const key = (i, j) => `${i},${j}`;
const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** A lock's grade at this depth: simple locks give way to good and masterwork ones further down. */
export function lockGradeFor(depth, random = Math.random) {
    const odds = depth <= 3 ? [0.8, 0.2, 0] : depth <= 6 ? [0.4, 0.5, 0.1] : depth <= 9 ? [0.15, 0.55, 0.3] : [0.05, 0.45, 0.5];
    let roll = random();
    for (let n = 0; n < odds.length; n++) if ((roll -= odds[n]) < 0) return LOCK_GRADES[n];
    return LOCK_GRADES[0];
}

/** The grade a key (a GOODS key) opens, or null if it is not a key. */
export function keyGrade(good) {
    return Object.keys(KEYS).find((grade) => KEYS[grade] === good) ?? null;
}

/** The key the hero would use on a lock of `grade`: the humblest one that fits, or null. */
export function keyFor(hero, grade) {
    for (const g of LOCK_GRADES.slice(Math.max(0, rank(grade)))) if ((hero.bag?.[KEYS[g]] ?? 0) > 0) return KEYS[g];
    return null;
}

/**
 * How the hero could open a lock of `grade`: { how: 'key', key } with a key that fits, else
 * { how: 'pick', chance } with Lock Picking (chance in %), else { how: null }.
 */
export function unlockOption(hero, grade) {
    const fits = keyFor(hero, grade);
    if (fits) return { how: 'key', key: fits };
    const chance = pickLockChance(hero, grade);
    return chance > 0 ? { how: 'pick', chance } : { how: null };
}

/** One try with the picks: true if the lock gives (`chance` in %). */
export function rollPick(chance, random = Math.random) {
    return random() * 100 < chance;
}

/** Uses up one key from the hero's bag. */
export function spendKey(hero, good) {
    if (!(hero.bag?.[good] > 0)) return false;
    hero.bag[good]--;
    if (!hero.bag[good]) delete hero.bag[good];
    return true;
}

/** The set of door edges still locked: the plan's locked doors less those opened since. */
export function lockedDoorSet(plan, unlocked = plan.unlocked) {
    const open = new Set(unlocked?.doors ?? []);
    return new Set((plan.locks?.doors ?? []).map((d) => d.edge).filter((edge) => !open.has(edge)));
}

/** The locked door on the edge between (i, j) and (i + di, j + dj), if it is still locked. */
export function lockedDoorAt(plan, dungeon, i, j, di, dj) {
    const edge = edgeKey(i, j, i + di, j + dj);
    if (!dungeon.locked?.has(edge)) return null;
    return plan.locks.doors.find((d) => d.edge === edge) ?? null;
}

/** The lock on a decor prop (by index), if it is still locked. */
export function chestLock(plan, prop, unlocked = plan.unlocked) {
    if ((unlocked?.props ?? []).includes(prop)) return null;
    return plan.locks?.chests.find((c) => c.prop === prop) ?? null;
}

/** The key hidden in a decor prop (by index) for a locked door: its grade, or null. */
export function stashedKey(plan, prop) {
    return plan.locks?.keys.find((k) => k.prop === prop)?.grade ?? null;
}

/** Records a lock as opened (`door`: an edge key, or `prop`: a chest's index). Returns whether it was locked. */
export function markUnlocked(plan, { door, prop }) {
    plan.unlocked ??= { doors: [], props: [] };
    if (door !== undefined) {
        if (!plan.locks?.doors.some((d) => d.edge === door) || plan.unlocked.doors.includes(door)) return false;
        plan.unlocked.doors.push(door);
        return true;
    }
    if (!plan.locks?.chests.some((c) => c.prop === prop) || plan.unlocked.props.includes(prop)) return false;
    plan.unlocked.props.push(prop);
    return true;
}

// Squares reachable from `from`, walking through doors that aren't in `locked`.
function reachable(dungeon, from, locked) {
    const probe = { ...dungeon, locked };
    const seen = new Set([key(from.i, from.j)]);
    const queue = [[from.i, from.j]];
    while (queue.length) {
        const [i, j] = queue.pop();
        for (const [di, dj] of NEIGHBOURS) {
            const k = key(i + di, j + dj);
            if (!seen.has(k) && canMove(probe, i, j, di, dj)) {
                seen.add(k);
                queue.push([i + di, j + dj]);
            }
        }
    }
    return seen;
}

// Every door edge on the border of room `n`.
function doorsOf(dungeon, roomIndex, n) {
    const edges = [];
    for (const edge of dungeon.doorEdges) {
        const [a, b] = edge.split('|').map((s) => s.split(',').map(Number));
        if (roomIndex[a[0]][a[1]] === n || roomIndex[b[0]][b[1]] === n) edges.push(edge);
    }
    return edges;
}

// A square against the wall of room `n` where a chest can stand: not by a door, not taken, and
// blocking it leaves the rest of the room connected. Returns { i, j, side } or null.
function chestSpot(dungeon, roomIndex, n, taken, random) {
    const room = dungeon.rooms[n];
    const floor = [];
    for (let i = room.x; i < room.x + room.width; i++) for (let j = room.y; j < room.y + room.height; j++) if (roomIndex[i][j] === n) floor.push([i, j]);
    const nearDoor = new Set();
    for (const [i, j] of floor) {
        for (const [di, dj] of NEIGHBOURS) {
            if (dungeon.doorEdges.has(edgeKey(i, j, i + di, j + dj))) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) nearDoor.add(key(i + a, j + b));
        }
    }
    const spots = [];
    for (const [i, j] of floor) {
        if (nearDoor.has(key(i, j)) || taken.has(key(i, j))) continue;
        const sides = NEIGHBOURS.filter(([di, dj]) => dungeon.grid[i + di]?.[j + dj] !== ROOM && !dungeon.doorEdges.has(edgeKey(i, j, i + di, j + dj)));
        if (sides.length) spots.push({ i, j, side: sides[0] });
    }
    // Shuffle, then take the first spot whose blocking keeps the room's open floor in one piece.
    for (let k = spots.length - 1; k > 0; k--) {
        const m = Math.floor(random() * (k + 1));
        [spots[k], spots[m]] = [spots[m], spots[k]];
    }
    for (const spot of spots) {
        const open = floor.filter(([i, j]) => !(i === spot.i && j === spot.j) && !dungeon.blocked?.has(key(i, j)) && !taken.has(key(i, j)));
        if (!open.length) continue;
        const inRoom = new Set(open.map(([i, j]) => key(i, j)));
        const seen = new Set([key(...open[0])]);
        const queue = [open[0]];
        while (queue.length) {
            const [i, j] = queue.pop();
            for (const [di, dj] of NEIGHBOURS) {
                const k = key(i + di, j + dj);
                if (inRoom.has(k) && !seen.has(k)) {
                    seen.add(k);
                    queue.push([i + di, j + dj]);
                }
            }
        }
        if (seen.size === open.length) return spot;
    }
    return null;
}

/**
 * Plans a floor's locks, after its decor: { doors: [{ edge, grade, room }], chests: [{ prop, grade }],
 * keys: [{ prop, grade }] }. A treasure chest is added to each locked room's decor (plan.decor.props,
 * its square to plan.decor.blocked). `searchable(piece)` says which decor pieces can be searched
 * (a key can be hidden in them); `keep` lists squares that must stay free.
 */
export function planLocks(dungeon, plan, cell, depth, roomIndex, searchable, random = Math.random, keep = []) {
    const locks = { doors: [], chests: [], keys: [] };
    const { decor } = plan;
    const blocked = new Set(decor.blocked.map(([i, j]) => key(i, j)));
    const taken = new Set([key(cell.i, cell.j), ...keep.map(([i, j]) => key(i, j))]);
    if (plan.stairs) taken.add(key(plan.stairs.i, plan.stairs.j));
    for (const p of decor.props) taken.add(key(p.i, p.j));
    for (const [i, j] of decor.pools) taken.add(key(i, j));
    const probe = { ...dungeon, blocked };

    // Rooms that may be locked: not the start, the market, the troll's lair, a safe room or the stairs' room.
    const stairsRoom = plan.stairs ? roomIndex[plan.stairs.i][plan.stairs.j] : -1;
    const startRoom = roomIndex[cell.i][cell.j];
    const candidates = dungeon.rooms.map((_, n) => n).filter((n) => n !== startRoom && n !== stairsRoom && n !== plan.shopRoom && n !== plan.bossRoom
        && !(plan.safeRooms ?? []).includes(n));
    for (let k = candidates.length - 1; k > 0; k--) {
        const m = Math.floor(random() * (k + 1));
        [candidates[k], candidates[m]] = [candidates[m], candidates[k]];
    }
    const wanted = depth <= 1 ? (random() < 0.5 ? 1 : 0) : 1 + (random() < 0.4 ? 1 : 0);
    const lockedRooms = [];
    const lockedEdges = new Set();
    for (const n of candidates) {
        if (lockedRooms.length >= wanted) break;
        const edges = doorsOf(dungeon, roomIndex, n);
        if (!edges.length) continue;
        const trial = new Set([...lockedEdges, ...edges]);
        const seen = reachable(probe, cell, trial);
        // Every other room (all of its open floor) and the stairs must still be reachable.
        const sealed = new Set([...lockedRooms, n]);
        const ok = (!plan.stairs || seen.has(key(plan.stairs.i, plan.stairs.j))) && dungeon.rooms.every((r, m) => {
            if (sealed.has(m)) return true;
            for (let i = r.x; i < r.x + r.width; i++) {
                for (let j = r.y; j < r.y + r.height; j++) if (roomIndex[i][j] === m && !blocked.has(key(i, j)) && !seen.has(key(i, j))) return false;
            }
            return true;
        });
        if (!ok) continue;
        const spot = chestSpot(probe, roomIndex, n, taken, random);
        if (!spot) continue;
        lockedRooms.push(n);
        for (const edge of edges) lockedEdges.add(edge);
        const grade = lockGradeFor(depth, random);
        for (const edge of edges) locks.doors.push({ edge, grade, room: n });
        // The treasure chest inside, its back to the wall.
        const [di, dj] = spot.side;
        const out = 0.78 - 0.76 / 2;
        decor.props.push({ piece: 'chest', i: spot.i, j: spot.j, dx: di * out, dz: dj * out, y: 0, turn: Math.atan2(-di, -dj), treasure: true });
        decor.blocked.push([spot.i, spot.j]);
        blocked.add(key(spot.i, spot.j));
        taken.add(key(spot.i, spot.j));
        if (random() < LOCKED_ROOM_CHEST_LOCK_CHANCE) locks.chests.push({ prop: decor.props.length - 1, grade: lockGradeFor(depth, random) });
    }

    // Some of the decor's own chests are locked too.
    decor.props.forEach((p, index) => {
        if (p.piece === 'chest' && !p.treasure && random() < LOCKED_CHEST_CHANCE) locks.chests.push({ prop: index, grade: lockGradeFor(depth, random) });
    });

    // A key for every locked room's doors, hidden in something searchable that can be reached
    // without opening any lock (never in a locked chest, never two in one place).
    const open = reachable(probe, cell, lockedEdges);
    const lockedChests = new Set(locks.chests.map((c) => c.prop));
    const reach = ({ i, j }) => open.has(key(i, j)) || NEIGHBOURS.some(([di, dj]) => open.has(key(i + di, j + dj)) && canMove({ ...dungeon, blocked: null, locked: lockedEdges }, i + di, j + dj, -di, -dj));
    const hides = decor.props.map((p, index) => ({ p, index })).filter(({ p, index }) => searchable(p.piece) && !lockedChests.has(index) && !p.treasure && reach(p));
    for (const n of lockedRooms) {
        const { grade } = locks.doors.find((d) => d.room === n);
        const free = hides.filter(({ index }) => !locks.keys.some((k) => k.prop === index));
        if (!free.length) {
            // Nowhere to hide its key: the room stays open after all.
            locks.doors = locks.doors.filter((d) => d.room !== n);
            continue;
        }
        locks.keys.push({ prop: free[Math.floor(random() * free.length)].index, grade });
    }
    return locks;
}
