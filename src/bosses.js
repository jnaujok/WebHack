// Floor bosses: who guards each floor's stairs, how their special moves work, and what beating one
// is worth. The stairs stay sealed until the floor's boss is dead. No three.js or DOM, so the
// browser and the shared dungeon's server play the same fight (monster-ai.js runs the boss's turns).
import { canMove } from './dungeon.js';
import { isWet } from './water.js';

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
//     `stun` seconds (at half health it first bounces off into a second charge). One with a `slip`
//     ({ cost, stun }) stops short of walls, but loses its feet on ice: that costs it as much.
//   hide: it lies among the chests of its `crowd` until a hero finds it, stands beside it for
//     `spring` seconds, or `patience` runs out. After `fight` seconds in the open it hides again and
//     the chests shuffle. The first blow on it in hiding takes an extra `ambush` of its health.
//   crowd: what shares its room from the start ({ type, count, edge, spread }), along the walls
//     (`edge`) and well apart (`spread`). `watching` ones sit still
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
//   pool: its room has a pool this many squares across from the middle (decor.js).
//   bath: it gains `heal` of its health a second while it stands in water. When hurt it goes back to
//     the water every `out` seconds, and stays in for `stay`. Its crowd are levers: each one a hero
//     pulls (E, or any blow) lets out part of the pool, and the last one empties it.
//   frost: every `every` seconds (the first after `first`) it freezes all the open water in its room,
//     which takes a `share` of full health from heroes standing in it and holds their feet.
//   heal: the share of its health it gains every second, unless it is wet.
//   platform: its room has a raised strip along one wall (terrain.js). It keeps off it until half health.
//   flood: every `every` seconds (`angryEvery` from half health on) water crashes through the room,
//     everywhere but on the platform: a `share` of full health. It stands for `stands` seconds.
//   dark: out of reach of every lit candle of its crowd it gains `heal` of its health a second and
//     blows do only `felt` of their damage.
//   snuff: every `every` seconds (the first after `first`) it puts out the lit candle nearest to it
//     (`angryCount` of them from half health on), `windup` seconds after it begins. E or a blow lights one.
//   flit: from half health on it leaves for somewhere better every `every` seconds: `to` the 'dark', or
//     a 'book' that still holds a part of its soul.
//   bolt: a missile down a row or column, `range` squares or until a shelf stops it: a `share` of full
//     health for everyone in the line.
//   soul: some of its crowd's shelves hold a book (`books` of them). While one is left it doesn't die, but
//     falls and gets up again (raise). E or a blow searches a shelf, and burns the book in it.
//   rounds: the fight changes as its health drops below each `at`: only the moves in `uses` are its own
//     then, besides those no round lists. `words` announce it and `guest` is who joins in.
//   anger: what is said at half health, if nothing else shows it. shrinks: its size after it has called help.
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
    blockage: {
        title: 'The Blockage',
        intro: 'Forty years of adventurers went down this drain. None of them came out. It has become quite attached to them.',
        theme: 'flooded',
        pool: 2,
        slam: { windup: 1, share: 0.3, recover: 1.6, cooldown: 6, angryCooldown: 5 },
        bath: { heal: 0.06, out: 9, stay: 5 },
        calls: { type: 'blockagePiece', count: 1, words: 'The Blockage quivers, stretches, and comes apart in two!' },
        shrinks: 0.75,
        crowd: { type: 'drainLever', count: 3, edge: true },
    },
    oldRime: {
        title: 'Old Rime',
        intro: 'She was here before the caves had water in them. She prefers it hard. Please do not run on the ice. She will.',
        theme: 'flooded',
        pool: 2,
        frost: { first: 3, every: 6, windup: 1.4, share: 0.3 },
        charge: { windup: 0.9, range: 8, stepSeconds: 0.05, share: 0.35, slip: { cost: 0.15, stun: 3.2 }, cooldown: 6, angryCooldown: 4.5 },
        calls: { type: 'rimeWolf', count: 2, words: 'Old Rime howls. Two winter wolves howl back, and they are not far away!' },
    },
    hrungk: {
        title: 'Hrungk, Regional Manager',
        intro: 'He manages every troll from here to the surface. He has read your file. He has some concerns about Grubb.',
        theme: 'barracks',
        platform: true,
        slam: { windup: 0.9, share: 0.3, recover: 1.6, cooldown: 6, angryCooldown: 4.5 },
        heal: 0.03,
        flood: { first: 8, every: 30, angryEvery: 20, windup: 3.5, share: 0.4, stands: 5 },
        anger: 'Hrungk loosens his tie. The floods will come faster now, and he is coming up after you!',
    },
    vicar: {
        title: 'The Vicar of Night',
        intro: 'Evensong begins at dusk. It has been dusk for nine hundred years. Please keep your candle lit during the service.',
        theme: 'hall',
        slam: { windup: 0.9, share: 0.3, recover: 1.5, cooldown: 7, angryCooldown: 5.5 },
        dark: { heal: 0.03, felt: 0.3 },
        snuff: { first: 5, every: 10, windup: 1.2, angryCount: 2 },
        flit: { every: 9, to: 'dark', words: 'The Vicar folds up into a bat and flaps off to the darkest corner!' },
        crowd: { type: 'vigilCandle', count: 4, edge: true, spread: true },
    },
    professor: {
        title: 'Professor Emeritus',
        intro: 'He has tenure. He has had it since before the building. Office hours are over, and so are you.',
        theme: 'library',
        bolt: { windup: 1, share: 0.3, range: 9, cooldown: 4.5, angryCooldown: 3.5 },
        soul: { books: 3 },
        raise: { after: 8, share: 0.5 },
        flit: { every: 9, to: 'book', words: 'The Professor vanishes, and turns up beside one of the bookcases. Now why that one?' },
        crowd: { type: 'soulShelf', count: 6 },
    },
    showrunner: {
        title: 'The Showrunner',
        intro: 'Welcome to our midseason finale! Three rounds, one star, and a very short contract. Yours.',
        theme: 'hall',
        platform: true,
        slam: { windup: 0.9, share: 0.3, recover: 1.5, cooldown: 7, angryCooldown: 6 },
        charge: { windup: 0.9, range: 8, stepSeconds: 0.06, share: 0.35, crash: 0.08, stun: 3, cooldown: 5, angryCooldown: 5, bounceWindup: 0.6 },
        heal: 0.02,
        flood: { first: 3, every: 16, angryEvery: 16, windup: 3.5, share: 0.35, stands: 5 },
        dark: { heal: 0.02, felt: 0.3 },
        snuff: { first: 2, every: 7, windup: 1.2, angryCount: 2 },
        rounds: [
            { at: 1, uses: ['charge'] },
            { at: 0.67, uses: ['heal', 'flood'], guest: 'pilotPup', words: 'Round two! The Showrunner calls for water. You have seen this episode: get high, and keep him wet.' },
            { at: 0.34, uses: ['dark', 'snuff'], guest: 'pilotPup', words: 'Round three! The Showrunner calls for the lights. Keep the candles lit, or nothing you do will show.' },
        ],
        crowd: { type: 'vigilCandle', count: 4, edge: true, spread: true },
    },
    // Every floor whose own boss isn't built yet.
    troll: {
        title: 'The Stairwell Troll',
        intro: 'It guards the stairs. It has not been told why. Nobody has dared to ask.',
    },
};

/** The monster type that is the boss of floor `depth`. */
export const bossKeyFor = (depth) => ({ 1: 'grubb', 2: 'nibbles', 3: 'motherClutter', 4: 'sexton', 5: 'widow', 6: 'lordLinen', 7: 'blockage', 8: 'oldRime', 9: 'hrungk', 10: 'vicar', 11: 'professor', 12: 'showrunner' })[depth] ?? 'troll';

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
 * ran into or null, crash, steps: squares it covered, bounces: it will charge again at once, slips:
 * it lost its feet on the ice (isIce(i, j)) }.
 */
export function runCharge(boss, { dir, bounced }, heroes, dungeon, isSolid, now, isIce = () => false) {
    const { charge } = BOSSES[boss.type.key];
    const { squares, crash } = chargePath(dungeon, boss, dir, charge.range, isSolid);
    const at = squares.findIndex((q) => heroes.some((h) => h.i === q.i && h.j === q.j));
    const clear = at < 0 ? squares : squares.slice(0, at); // it stops in front of whoever it hits
    const ice = charge.slip ? clear.findIndex((q) => isIce(q.i, q.j)) : -1;
    let steps = clear.length;
    if (ice >= 0) for (steps = ice + 1; steps < clear.length && isIce(clear[steps].i, clear[steps].j);) steps++; // it slides to where the ice ends
    if (steps) Object.assign(boss, { i: squares[steps - 1].i, j: squares[steps - 1].j });
    const arrives = now + steps * charge.stepSeconds;
    if (ice >= 0) {
        chargeCost(boss, charge.slip.cost);
        boss.openUntil = boss.busyUntil = arrives + charge.slip.stun;
        return { hit: null, crash: false, steps, bounces: false, slips: true };
    }
    const hit = at < 0 ? null : heroes.find((h) => h.i === squares[at].i && h.j === squares[at].j);
    if (hit || !crash || !charge.crash) {
        boss.busyUntil = arrives + 0.6;
        return { hit, crash: false, steps, bounces: false };
    }
    chargeCost(boss, charge.crash);
    if (!bounced && boss.hp <= boss.type.maxHp / 2) {
        boss.bouncing = true; // monster-ai.js: off again as soon as it arrives
        boss.busyUntil = arrives + 0.1;
        return { hit: null, crash: true, steps, bounces: true };
    }
    boss.openUntil = boss.busyUntil = arrives + charge.stun;
    return { hit: null, crash: true, steps, bounces: false };
}

function chargeCost(boss, share) {
    boss.hp = Math.max(1, boss.hp - Math.round(boss.type.maxHp * share)); // the last blow is always a hero's
    boss.lastHp = boss.hp;
}

/** The moves `boss` has now: all of them, but for those that belong to another round of its fight. */
export function movesOf(boss) {
    const all = BOSSES[boss.type.key];
    if (!all?.rounds) return all;
    const now = all.rounds[boss.round ?? 0].uses;
    const others = all.rounds.flatMap((round) => round.uses).filter((move) => !now.includes(move));
    return Object.fromEntries(Object.entries(all).filter(([move]) => !others.includes(move)));
}

const CANDLE_LIGHT = 3.2; // squares a lit candle's light reaches

/** Whether square (i, j) is within the light of a lit candle stand. */
export const inCandlelight = (i, j, monsters) => monsters.some((o) => o.type.lit && o.shut && !o.dead && Math.hypot(o.i - i, o.j - j) <= CANDLE_LIGHT);

/** Whether a boss that thrives in the dark stands out of every lit candle's light. */
export const inTheDark = (boss, monsters) => !!movesOf(boss)?.dark && !inCandlelight(boss.i, boss.j, monsters);

/** How much of a blow of `amount` a monster feels: little, if it is a boss wrapped in its darkness. */
export const felt = (monster, amount) => (amount > 0 && monster.inDark ? Math.max(1, Math.round(amount * BOSSES[monster.type.key].dark.felt)) : amount);

/** The shelves of the room that still hold a part of the boss's soul. */
export const booksLeft = (monsters) => monsters.filter((o) => o.book && !o.shut && !o.dead);

/** The squares a bolt in direction [di, dj] flies over before a wall, or a shelf, stops it. */
export const boltSquares = (dungeon, from, dir, range, monsters) => chargePath(dungeon, from, dir, range, (i, j) => monsters.some((o) => o.type.prop && !o.dead && o.i === i && o.j === j)).squares;

/** The share of its health `boss` gains each second as things stand: in its bath, in the dark, or while it is dry. */
export function healingRate(boss, waters, now) {
    const { bath, heal, dark } = movesOf(boss) ?? {};
    if (dark) return boss.inDark ? dark.heal : 0;
    if (bath) return waters?.isWater(boss.i, boss.j, now) ? bath.heal : 0;
    return heal && !isWet(boss, now) ? heal : 0;
}

/**
 * The squares of the boss's pool that empty when a lever is pulled and `left` of them are still up:
 * its share of the water, the squares farthest from `post` first. The last lever takes it all.
 */
export function drainSquares(waters, inArena, post, left) {
    const squares = [...waters.squares].map((k) => k.split(',').map(Number)).filter(([i, j]) => inArena(i, j) && !waters.isDrained(i, j));
    const away = ([i, j]) => Math.abs(i - post.i) + Math.abs(j - post.j);
    return squares.sort((a, b) => away(b) - away(a)).slice(0, Math.ceil(squares.length / (left + 1)));
}

/** The squares a flood reaches: all of the boss's room that can be walked on, but for the platform. */
export function floodSquares(dungeon, room, inArena, platform) {
    const squares = [];
    for (let i = room.x; i < room.x + room.width; i++) {
        for (let j = room.y; j < room.y + room.height; j++) {
            if (inArena(i, j) && !dungeon.blocked?.has(`${i},${j}`) && !platform?.has(`${i},${j}`)) squares.push({ i, j });
        }
    }
    return squares;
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

/** Whether `boss`, just wounded to 0, only falls down: its partner still stands, or its soul is safe. */
export function fallsDown(boss, monsters) {
    const partner = partnerOf(boss, monsters);
    const lives = BOSSES[boss.type.key].soul ? booksLeft(monsters).length > 0 : partner && !partner.down;
    if (!lives) return false;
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
