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
export const BOSSES = {
    grubb: {
        title: 'Grubb, Shop Steward',
        intro: 'He represents the trolls of this floor. The trolls of this floor have a grievance. It is you.',
        theme: 'barracks',
        slam: { windup: 0.9, share: 0.3, recover: 1.6, cooldown: 5, angryCooldown: 3.5 },
        calls: { type: 'goblin', count: 2, words: 'Grubb blows a whistle. Two goblins join the picket line!' },
    },
    // Every floor whose own boss isn't built yet.
    troll: {
        title: 'The Stairwell Troll',
        intro: 'It guards the stairs. It has not been told why. Nobody has dared to ask.',
    },
};

/** The monster type that is the boss of floor `depth`. */
export const bossKeyFor = (depth) => (depth === 1 ? 'grubb' : 'troll');

export const isBoss = (type) => Object.hasOwn(BOSSES, type.key);

/** The floor's boss, if it is still alive: while it is, the stairs are sealed. */
export const livingBoss = (monsters) => monsters.find((m) => !m.dead && isBoss(m.type)) ?? null;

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
export function slamDamage(slam, hero) {
    const amount = Math.max(MIN_SLAM_DAMAGE, Math.ceil(hero.maxHealth * slam.share));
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
