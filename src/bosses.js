// Floor bosses: who guards each floor's stairs, how their special moves work, and what beating one
// is worth. The stairs stay sealed until the floor's boss is dead. No three.js or DOM, so the
// browser and the shared dungeon's server play the same fight (monster-ai.js runs the boss's turns).
import { canMove } from './dungeon.js';

export const ARENA_SIZE = 7; // squares: the boss room is at least this wide and deep where the floor has one
export const CALM_SECONDS = 10; // with every hero out of the arena this long, the boss gives up and goes home
export const EXTRA_HERO_HEALTH = 0.6; // more health per hero in the arena beyond the first, when it wakes
export const MIN_SLAM_DAMAGE = 3;

// The ranks follow the Dungeon Crawler Carl books. A rank is also its Boss Box's tier (loot.js TIERS).
export const RANKS = ['Neighborhood', 'Borough', 'City', 'Province', 'Country', 'Floor'];
const RANK_FROM = [1, 4, 7, 10, 16, 22]; // the first floor of each rank

/** The rank (an index into RANKS) of the boss of floor `depth`. */
export function rankFor(depth) {
    return Math.max(0, RANK_FROM.findLastIndex((from) => depth >= from));
}

// Keyed by monster type (combat.js MONSTER_TYPES).
//   title, intro: the System AI's announcement. theme: how its arena is dressed (decor.js).
//   slam: a blow on the square in front and the one to each side of it. It takes a `share` of a
//     hero's full health whatever armor they wear, and leaves the boss open for `recover` seconds.
//   calls: help that arrives once, at half health ({ type, count }).
//   charge: a run down a row or column, `range` squares at most, that hurts the first hero in the
//     way. Running into anything solid instead costs it `crash` of its own health and stuns it for
//     `stun` seconds (at half health it first bounces off into a second charge).
//   hide: it lies among the chests of its `crowd` until a hero finds it, stands beside it for
//     `spring` seconds, or `patience` runs out. After `fight` seconds in the open it hides again and
//     the chests shuffle. The first blow on it in hiding takes an extra `ambush` of its health.
//   crowd: what shares its room from the start ({ type, count, edge }). `watching` ones sit still
//     until they are hurt.
//   coffins: every open coffin of its crowd sends out a `type` every `every` seconds (the first after
//     `first`, then one coffin after another, `apart` seconds between them), up to `most` at a time,
//     until a hero shuts it (E, or any blow). At half health it walks to a shut one and pries it open
//     again, `pry` seconds with its back turned, every `pryEvery` seconds.
//   webs: squares it spins webs on ({ first, more, most }): `first` when the fight begins, `more` each
//     time it climbs. A web holds the feet of a hero who walks into it (hero-state.js snag).
//   climb: after `ground` seconds it climbs out of sight, waits `wait`, then drops on a marked hero and
//     the squares around them: a `share` of full health, and it is open for `recover` seconds. At half
//     health it drops twice, `again` seconds apart.
//   partner: the boss it shares the room with. Neither dies alone: one that falls is raised by the
//     other after `raise.after` seconds, with `raise.share` of its health. When one of them is below
//     half health and more than `fury.gap` of its health behind the other, the healthier one's slam
//     takes `fury.share` until they are `fury.even` apart. pair: what the two are called together.
export const BOSSES = {
    grubb: {
        title: 'Grubb, Shop Steward',
        intro: 'He represents the trolls of this floor. The trolls of this floor have a grievance. It is you.',
        theme: 'barracks',
        slam: { windup: 0.9, share: 0.3, recover: 1.6, cooldown: 5, angryCooldown: 3.5 },
        calls: { type: 'goblin', count: 2, words: 'Grubb blows a whistle. Two goblins join the picket line!' },
    },
    nibbles: {
        title: 'Nibbles, Champion of the Kobold Ring',
        intro: 'Undefeated in forty bouts. Thirty-nine of its opponents are still being looked for. The kobolds have money on this.',
        charge: { windup: 0.85, range: 8, stepSeconds: 0.05, share: 0.35, crash: 0.12, stun: 3, cooldown: 3.5, angryCooldown: 2.5, bounceWindup: 0.6 },
        crowd: { type: 'kobold', count: 3, edge: true },
    },
    motherClutter: {
        title: 'Mother Clutter',
        intro: 'Five chests, one mother. She never throws anything away. She would love to keep you.',
        theme: 'storeroom',
        slam: { windup: 0.8, share: 0.3, recover: 1.3, cooldown: 4, angryCooldown: 3 },
        hide: { fight: 9, patience: 14, spring: 1.6, ambush: 0.15, open: 1.5 },
        calls: { type: 'mimicChild', count: 2, words: 'Two of the other chests sit up and open their mouths. Mother is so proud.' },
        crowd: { type: 'junkChest', count: 4 },
    },
    sexton: {
        title: 'The Sexton',
        intro: 'He digs the graves on this floor. Lately he has been undigging them. Four are open. Please close the lid on your way in.',
        theme: 'crypt',
        slam: { windup: 0.9, share: 0.3, recover: 1.5, cooldown: 6, angryCooldown: 5 },
        coffins: { type: 'graveSkeleton', first: 4, apart: 3, every: 10, most: 3, pry: 2.2, pryEvery: 12 },
        crowd: { type: 'openCoffin', count: 4, edge: true },
    },
    widow: {
        title: 'The Widow Upstairs',
        intro: 'She has complained about the noise eleven times. She is coming down to discuss it in person.',
        theme: 'cave',
        webs: { first: 5, more: 2, most: 9 },
        climb: { ground: 7, wait: 1.4, windup: 1.3, share: 0.35, recover: 2.4, again: 0.5 },
    },
    lordLinen: {
        title: 'Lord Linen',
        pair: 'Lord and Lady Linen',
        intro: 'Married for four thousand years. They finish each other\'s sentences. They would like to finish yours.',
        theme: 'crypt',
        slam: { windup: 0.9, share: 0.25, recover: 1.5, cooldown: 8, angryCooldown: 5 },
        partner: 'ladyLinen',
        raise: { after: 10, share: 0.4 },
        fury: { gap: 0.2, even: 0.08, share: 0.4 },
    },
    ladyLinen: {
        title: 'Lady Linen',
        pair: 'Lord and Lady Linen',
        intro: 'Married for four thousand years. They finish each other\'s sentences. They would like to finish yours.',
        slam: { windup: 0.9, share: 0.25, recover: 1.5, cooldown: 8, angryCooldown: 5 },
        partner: 'lordLinen',
        raise: { after: 10, share: 0.4 },
        fury: { gap: 0.2, even: 0.08, share: 0.4 },
    },
    // Every floor whose own boss isn't built yet.
    troll: {
        title: 'The Stairwell Troll',
        intro: 'It guards the stairs. It has not been told why. Nobody has dared to ask.',
    },
};

/** The monster type that is the boss of floor `depth`. */
export const bossKeyFor = (depth) => ({ 1: 'grubb', 2: 'nibbles', 3: 'motherClutter', 4: 'sexton', 5: 'widow', 6: 'lordLinen' })[depth] ?? 'troll';

export const isBoss = (type) => Object.hasOwn(BOSSES, type.key);

/** The floor's boss, if it is still alive: while it is, the stairs are sealed. */
export const livingBoss = (monsters) => monsters.find((m) => !m.dead && isBoss(m.type)) ?? null;

/** What to call a boss, or the two of them if it has a partner: [name, 'is' or 'are']. */
export const bossName = (type) => (BOSSES[type.key].pair ? [BOSSES[type.key].pair, 'are'] : [BOSSES[type.key].title, 'is']);

/** The squares a slam in direction [di, dj] hits: the one in front and one to each side of it. */
export function slamSquares(dungeon, from, [di, dj]) {
    if (!canMove(dungeon, from.i, from.j, di, dj)) return [];
    const front = { i: from.i + di, j: from.j + dj };
    const squares = [front];
    for (const [si, sj] of [[dj, di], [-dj, -di]]) {
        const open = canMove(dungeon, front.i, front.j, si, sj)
            || (canMove(dungeon, from.i, from.j, si, sj) && canMove(dungeon, from.i + si, from.j + sj, di, dj));
        if (open) squares.push({ i: front.i + si, j: front.j + sj });
    }
    return squares;
}

/** What a slam does to `hero`: a share of their full health that armor doesn't stop. */
export function slamDamage({ share }, hero) {
    const amount = Math.max(MIN_SLAM_DAMAGE, Math.ceil(hero.maxHealth * share));
    return { total: amount, afterArmor: amount, absorbed: 0, openEnded: 0 };
}

/** Whether a boss is still recovering from its slam: every blow at it then lands as a riposte does. */
export const isOpen = (monster, now) => now < (monster.openUntil ?? 0);

/** A boss's full health when `heroes` of them face it. */
export const bossHealth = (maxHp, heroes) => Math.round(maxHp * (1 + EXTRA_HERO_HEALTH * Math.max(0, heroes - 1)));

/** The nearest `count` free squares around `from`, for the help a boss calls. */
export function helpSquares(dungeon, from, count, isBlocked) {
    const seen = new Set([`${from.i},${from.j}`]);
    const queue = [from];
    const found = [];
    for (let q = 0; q < queue.length && found.length < count; q++) {
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const i = queue[q].i + di;
            const j = queue[q].j + dj;
            if (seen.has(`${i},${j}`) || !canMove(dungeon, queue[q].i, queue[q].j, di, dj)) continue;
            seen.add(`${i},${j}`);
            queue.push({ i, j });
            if (!isBlocked(i, j) && found.length < count) found.push({ i, j });
        }
    }
    return found;
}

/**
 * The run of a charge in direction [di, dj]: { squares, crash }, where crash means something solid
 * (not a hero) ended it. isSolid(i, j) says what stands in the way besides walls and furniture.
 */
export function chargePath(dungeon, from, [di, dj], range, isSolid) {
    const squares = [];
    let { i, j } = from;
    while (squares.length < range) {
        if (!canMove(dungeon, i, j, di, dj) || isSolid(i + di, j + dj)) return { squares, crash: true };
        i += di;
        j += dj;
        squares.push({ i, j });
    }
    return { squares, crash: false };
}

/**
 * Settles a charge when it lets go. The boss runs until a hero from `heroes` ([{ i, j }]) or something
 * solid stops it, and its place, health and timers are changed to match. Returns { hit: the hero it
 * ran into or null, crash, steps: squares it covered, bounces: it will charge again at once }.
 */
export function runCharge(boss, { dir, bounced }, heroes, dungeon, isSolid, now) {
    const { charge } = BOSSES[boss.type.key];
    const { squares, crash } = chargePath(dungeon, boss, dir, charge.range, isSolid);
    const at = squares.findIndex((q) => heroes.some((h) => h.i === q.i && h.j === q.j));
    const steps = at < 0 ? squares.length : at; // it stops in front of whoever it hits
    if (steps) Object.assign(boss, { i: squares[steps - 1].i, j: squares[steps - 1].j });
    const arrives = now + steps * charge.stepSeconds;
    const hit = at < 0 ? null : heroes.find((h) => h.i === squares[at].i && h.j === squares[at].j);
    if (hit || !crash) {
        boss.busyUntil = arrives + 0.6;
        return { hit, crash: false, steps, bounces: false };
    }
    boss.hp = Math.max(1, boss.hp - Math.round(boss.type.maxHp * charge.crash)); // the last blow is always a hero's
    boss.lastHp = boss.hp;
    if (!bounced && boss.hp <= boss.type.maxHp / 2) {
        boss.bouncing = true; // monster-ai.js: off again as soon as it arrives
        boss.busyUntil = arrives + 0.1;
        return { hit: null, crash: true, steps, bounces: true };
    }
    boss.openUntil = boss.busyUntil = arrives + charge.stun;
    return { hit: null, crash: true, steps, bounces: false };
}

/** A blow finds a boss in hiding: it is out, and off balance. Returns the extra damage that does. */
export function ambush(boss, now) {
    const { hide } = BOSSES[boss.type.key];
    Object.assign(boss, { hidden: false, fightUntil: undefined, openUntil: now + hide.open, busyUntil: now + hide.open });
    return Math.round(boss.type.maxHp * hide.ambush);
}

/** The partner a boss shares its fight with, alive (it may be down), or null. */
export const partnerOf = (boss, monsters) => {
    const { partner } = BOSSES[boss.type.key] ?? {};
    return (partner && monsters.find((m) => !m.dead && m.type.key === partner)) || null;
};

/** Whether `boss`, just wounded to 0, only falls down: its partner still stands, and will raise it. */
export function fallsDown(boss, monsters) {
    const partner = partnerOf(boss, monsters);
    if (!partner || partner.down) return false;
    Object.assign(boss, { down: true, hp: 0, lastHp: 0, riseAt: undefined, furious: false }); // monster-ai.js starts the clock
    return true;
}

/** Whether the healthier of two partners is enraged by how the other looks (a fallen one looks worst). */
export function isFurious(boss, partner) {
    if (!partner || boss.down) return false;
    const { gap, even } = BOSSES[boss.type.key].fury;
    const mine = boss.hp / boss.type.maxHp;
    const theirs = partner.hp / partner.type.maxHp;
    return theirs <= 0.5 && mine - theirs > (boss.furious ? even : gap);
}

/** The slam `boss` would land now. */
export const slamOf = (boss) => {
    const { slam, fury } = BOSSES[boss.type.key];
    return boss.furious ? { ...slam, share: fury.share, cooldown: slam.angryCooldown } : slam;
};

// A boss that has climbed out of sight is off the map: nothing can reach it there.
export const ALOFT = { i: -99, j: -99 };

/** The squares a boss dropping on `at` will hit: that one and those next to it. */
export function dropSquares(dungeon, at) {
    const around = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([di, dj]) => canMove(dungeon, at.i, at.j, di, dj));
    return [{ i: at.i, j: at.j }, ...around.map(([di, dj]) => ({ i: at.i + di, j: at.j + dj }))];
}

/**
 * Settles a drop when it lands on `squares` (the marked one first). isBlocked(i, j) says where it
 * can't stand. Returns { hits: the heroes caught, again: it is already climbing for a second drop }.
 */
export function landDrop(boss, squares, heroes, dungeon, isBlocked, now) {
    const { climb } = BOSSES[boss.type.key];
    const hits = heroes.filter((h) => squares.some((q) => q.i === h.i && q.j === h.j));
    const again = !boss.dropped && boss.hp <= boss.type.maxHp / 2;
    if (again) {
        boss.dropped = true;
        boss.busyUntil = now + climb.again;
        return { hits, again };
    }
    const [spot] = isBlocked(squares[0].i, squares[0].j) ? helpSquares(dungeon, squares[0], 1, isBlocked) : squares;
    Object.assign(boss, spot ?? squares[0], { aloft: false, dropped: false, climbAt: undefined });
    boss.openUntil = boss.busyUntil = now + climb.recover;
    return { hits, again };
}

/**
 * `count` free squares of the boss's room, chosen at random: ones with elbow room, or (`edge`) ones
 * against a wall or furniture. Never just inside a door, where it would block the way.
 */
export function shuffleSquares(dungeon, from, inArena, isBlocked, count, random = Math.random, edge = false) {
    const seen = new Set([`${from.i},${from.j}`]);
    const queue = [{ i: from.i, j: from.j }];
    const free = [];
    for (let q = 0; q < queue.length; q++) {
        let exits = 0;
        let doorway = false;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const i = queue[q].i + di;
            const j = queue[q].j + dj;
            if (!canMove({ ...dungeon, locked: null }, queue[q].i, queue[q].j, di, dj)) continue;
            if (!inArena(i, j)) {
                doorway = true;
                continue;
            }
            exits++;
            if (seen.has(`${i},${j}`)) continue;
            seen.add(`${i},${j}`);
            queue.push({ i, j });
        }
        if (!doorway && (edge ? exits === 3 : exits >= 3) && !isBlocked(queue[q].i, queue[q].j)) free.push(queue[q]);
    }
    const chosen = [];
    while (chosen.length < count && free.length) chosen.push(...free.splice(Math.floor(random() * free.length), 1));
    return chosen;
}
