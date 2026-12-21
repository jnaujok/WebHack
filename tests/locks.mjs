// Locked doors, locked chests and keys (src/locks.js): floors lock a room or two without ever
// cutting the way on, hide a key for every locked door, keys and picks open locks, and the shared
// dungeon's server settles it (server/floor-room.js).
import { planFloor } from '../src/floor-plan.js';
import { canMove, roomIndexGrid } from '../src/dungeon.js';
import { rollCharacter, SKILLS } from '../src/character.js';
import { seededRandom } from '../src/random.js';
import { rollSearch, GOODS } from '../src/inventory.js';
import { contextHint } from '../src/hints.js';
import {
    KEYS, LOCK_GRADES, keyFor, unlockOption, spendKey, lockGradeFor, markUnlocked, chestLock, lockedDoorSet,
} from '../src/locks.js';
import { FloorRoom } from '../server/floor-room.js';

let fails = 0;
const check = (ok, message) => {
    if (!ok) {
        fails++;
        console.log('FAIL', message);
    }
};
const key = (i, j) => `${i},${j}`;
const reach = (dungeon, from) => {
    const seen = new Set([key(from.i, from.j)]);
    const queue = [[from.i, from.j]];
    while (queue.length) {
        const [i, j] = queue.pop();
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            if (!seen.has(key(i + di, j + dj)) && canMove(dungeon, i, j, di, dj)) {
                seen.add(key(i + di, j + dj));
                queue.push([i + di, j + dj]);
            }
        }
    }
    return seen;
};

// Floors: locked rooms never cut the way to the stairs or to any other room, every locked room
// has a key hidden outside it that fits, and its treasure chest is inside.
let lockedRooms = 0;
let lockedChests = 0;
for (let s = 0; s < 30; s++) {
    for (const depth of [1, 3, 5, 8, 12]) {
        const { dungeon, plan, cell } = planFloor(`locks-${s}`, depth);
        const where = `seed ${s} depth ${depth}`;
        const roomIndex = roomIndexGrid(dungeon);
        const blocked = new Set(plan.decor.blocked.map(([i, j]) => key(i, j)));
        const seen = reach({ ...dungeon, blocked }, cell);
        check(seen.has(key(plan.stairs.i, plan.stairs.j)), `${where}: the stairs can be reached past the locks`);
        const sealed = new Set(plan.locks.doors.map((d) => d.room));
        lockedRooms += sealed.size;
        lockedChests += plan.locks.chests.length;
        check(dungeon.locked.size === new Set(plan.locks.doors.map((d) => d.edge)).size, `${where}: every locked door starts locked`);
        check(!sealed.has(roomIndex[cell.i][cell.j]) && !sealed.has(plan.shopRoom) && !plan.safeRooms.some((n) => sealed.has(n)), `${where}: never the start, the market or a safe room`);
        dungeon.rooms.forEach((r, n) => {
            if (sealed.has(n)) {
                check(!seen.has(key(r.x + (r.width >> 1), r.y + (r.height >> 1))) || roomIndex[r.x + (r.width >> 1)][r.y + (r.height >> 1)] !== n, `${where}: locked room ${n} is shut`);
                return;
            }
            let open = true;
            for (let i = r.x; i < r.x + r.width; i++) for (let j = r.y; j < r.y + r.height; j++) if (roomIndex[i][j] === n && !blocked.has(key(i, j)) && !seen.has(key(i, j))) open = false;
            check(open, `${where}: room ${n} can still be reached`);
        });
        for (const n of sealed) {
            const { grade } = plan.locks.doors.find((d) => d.room === n);
            const hidden = plan.locks.keys.filter((k) => LOCK_GRADES.indexOf(k.grade) >= LOCK_GRADES.indexOf(grade));
            check(hidden.length > 0, `${where}: a key for locked room ${n}`);
            for (const k of hidden) {
                const p = plan.decor.props[k.prop];
                check(sealed.has(roomIndex[p.i][p.j]) === false, `${where}: its key is outside the locked rooms`);
                check(!plan.locks.chests.some((c) => c.prop === k.prop), `${where}: never in a locked chest`);
            }
            check(plan.decor.props.some((p) => p.treasure && roomIndex[p.i][p.j] === n), `${where}: a treasure chest inside room ${n}`);
        }
        // The same seed always plans the same locks (the server and every browser agree).
        const again = planFloor(`locks-${s}`, depth);
        check(JSON.stringify(again.plan.locks) === JSON.stringify(plan.locks), `${where}: locks follow from the seed`);
    }
}
check(lockedRooms > 60, `floors lock rooms (${lockedRooms} in 150 floors)`);
check(lockedChests > 20, `and chests (${lockedChests})`);

// Grades get harder with depth.
const grades = (depth) => {
    const random = seededRandom('grades', depth);
    const count = { simple: 0, good: 0, masterwork: 0 };
    for (let n = 0; n < 2000; n++) count[lockGradeFor(depth, random)]++;
    return count;
};
check(grades(1).masterwork === 0 && grades(1).simple > grades(1).good, 'the first floors have no masterwork locks');
check(grades(12).masterwork > grades(4).masterwork, 'deeper floors have more masterwork locks');

// Keys: the humblest key that fits is used, and is spent.
const hero = rollCharacter(seededRandom('locksmith'), 'warrior');
hero.bag = {};
check(unlockOption(hero, 'simple').how === null, 'no key and no picks: no way in');
hero.bag.brassKey = 1;
hero.bag.masterKey = 1;
check(keyFor(hero, 'simple') === 'brassKey' && keyFor(hero, 'good') === 'brassKey' && keyFor(hero, 'masterwork') === 'masterKey', 'the humblest key that fits');
hero.bag = { ironKey: 1 };
check(keyFor(hero, 'good') === null, 'an iron key does not open a good lock');
check(spendKey(hero, 'ironKey') && !hero.bag.ironKey && !spendKey(hero, 'ironKey'), 'a key is spent once');
for (const good of Object.values(KEYS)) check(GOODS[good]?.use?.unlock, `${good} is a usable key`);

// Lock Picking: a rogue who has the skill gets odds instead.
if (SKILLS.lockPicking) {
    const rogue = rollCharacter(seededRandom('rogue-locks'), 'rogue');
    rogue.skills.lockPicking = { level: 3, checks: 0, ready: false };
    rogue.bag = {};
    const option = unlockOption(rogue, 'simple');
    check(option.how === 'pick' && option.chance > 0, 'a rogue can pick a lock');
    check(unlockOption(rogue, 'masterwork').chance <= option.chance, 'masterwork locks are harder');
}

// Chests that were locked hold more, and a stashed key is always found.
const rolls = (wasLocked) => {
    const random = seededRandom('chest', wasLocked);
    let money = 0;
    for (let n = 0; n < 300; n++) money += rollSearch('chest', 3, random, { wasLocked }).money;
    return money;
};
check(rolls(true) > rolls(false), 'a chest that was locked holds more');
check(rollSearch('barrel', 2, seededRandom('stash'), { stash: 'good' }).goods.brassKey === 1, 'a stashed key is always found');

// Unlocking is recorded in the plan (and so in saves).
{
    const { plan } = planFloor('locks-0', 5);
    const door = plan.locks.doors[0];
    if (door) {
        check(markUnlocked(plan, { door: door.edge }) && !markUnlocked(plan, { door: door.edge }), 'a door unlocks once');
        check(!lockedDoorSet(plan).has(door.edge), 'and stays open');
    }
    const chest = plan.locks.chests[0];
    if (chest) {
        markUnlocked(plan, { prop: chest.prop });
        check(chestLock(plan, chest.prop) === null, 'an opened chest is no longer locked');
    }
}

// Hints say what E will do.
check(contextHint({ lock: { name: 'door', how: 'key', key: 'Iron Key' } }).text === 'E: unlock the door (Iron Key)', 'hint: unlock with a key');
check(/pick the chest's lock \(40%\)/.test(contextHint({ lock: { name: 'chest', how: 'pick', chance: 40 } }).text), 'hint: pick');
check(/locked/.test(contextHint({ lock: { name: 'door', how: null } }).text), 'hint: locked');

// The server: a locked door stops a step, a key opens it for everyone, and a locked chest can't be searched.
{
    let room = null;
    let door = null;
    for (let s = 0; s < 40 && !door; s++) {
        room = new FloorRoom(`server-locks-${s}`, 4);
        door = room.plan.locks.doors[0] ?? null;
    }
    check(door, 'a floor with a locked door');
    const [[i1, j1], [i2, j2]] = door.edge.split('|').map((p) => p.split(',').map(Number));
    const crawler = rollCharacter(seededRandom('server-crawler'), 'warrior');
    crawler.bag = {};
    const { id } = room.join('Kit', crawler);
    const other = room.join('Lou', rollCharacter(seededRandom('lou'), 'warrior')).id;
    room.players.get(id).state.cell = { i: i1, j: j1 };
    room.monsters = []; // nothing in the way
    check(room.move(id, i2, j2).some(([, m]) => m.t === 'correct'), 'a locked door stops a step');
    check(room.unlock(id, { door: door.edge, how: 'key' }).some(([, m]) => m.t === 'unlockFailed' && m.why === 'key'), 'no key on the sheet: refused');
    crawler.bag[KEYS[door.grade]] = 1;
    const out = room.unlock(id, { door: door.edge, how: 'key' });
    check(out.some(([to, m]) => to === 'all' && m.t === 'unlocked' && m.door === door.edge && m.by === id && m.key === KEYS[door.grade]), 'a key opens it, for everyone');
    check(!crawler.bag[KEYS[door.grade]], 'the server takes the key');
    check(!room.move(id, i2, j2).some(([, m]) => m.t === 'correct'), 'and the step is allowed now');
    check(room.unlock(other, { door: door.edge, how: 'key' }).some(([, m]) => m.t === 'unlockFailed'), 'an open or far-off lock is refused');
    const late = room.join('Max', rollCharacter(seededRandom('max'), 'warrior'));
    const welcome = late.out.find(([to, m]) => to === late.id && m.t === 'welcome')[1];
    check(welcome.unlocked.doors.includes(door.edge), 'a newcomer hears which locks are open');
    const chest = room.plan.locks.chests[0];
    if (chest) {
        const p = room.plan.decor.props[chest.prop];
        room.players.get(id).state.cell = { i: p.i, j: p.j }; // standing on its square is within reach
        room.time += 1; // past the last try's pause
        check(room.search(id, { prop: chest.prop }).some(([, m]) => m.t === 'found' && m.locked), 'a locked chest cannot be searched');
        check(room.unlock(id, { prop: chest.prop, how: 'pick' }).some(([, m]) => m.t === 'unlockFailed' && m.why === 'skill'), 'no picks without the skill');
    }
}

console.log(fails ? `${fails} failed` : 'locks check out');
process.exitCode = fails ? 1 : 0;
