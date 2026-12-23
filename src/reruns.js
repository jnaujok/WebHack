// Reruns: below the Warden's floor the System AI is out of ideas, so earlier bosses come back, each
// with one twist. The run's seed says who and which (rerunFor), so everyone in a shared dungeon
// meets the same one. No three.js or DOM, so the browser and the server plan the same fight.
import { BOSSES, bossKeyFor, slamOf } from './bosses.js';
import { seededRandom, shuffled } from './random.js';

export const LAST_NEW_BOSS = 25; // the Warden: he had one job, and does not come back
const FLOORS = Array.from({ length: LAST_NEW_BOSS - 1 }, (_, n) => n + 1);
const CAST = FLOORS.map(bossKeyFor);

//   not: bosses whose fight the twist would break, make far too hard, or change nothing about.
//   health: the share of its health the boss brings, where the twist makes the fight harder.
export const TWISTS = {
    // Its steps, blows, slams and charges come round at `pace` of the time. Its wind-ups keep their
    // length, or nobody could get out of the way.
    fast: {
        name: 'Double Speed', pace: 0.5, health: 0.8,
        words: 'We are running late, so this one plays at double speed.',
        not: ['sexton', 'unfinished', 'motherMildew', 'understudy', 'croupier', 'ringmaster', 'eyeInTheRafters'],
    },
    // The whole room is iced over: a hero slides one square further than they step (movement.js), and
    // a boss that slams takes `recover` times as long to find its feet.
    ice: {
        name: 'On Ice', recover: 1.4, health: 1,
        words: 'Tonight, on ice! You will slide a square further than you meant to. So will his dignity.',
        not: ['blockage', 'oldRime', 'hrungk', 'professor', 'showrunner', 'foreman', 'queenQuota', 'motherMildew', 'understudy', 'croupier', 'eyeInTheRafters', 'demolitionCrew', 'unfinished', 'unionPresident'],
    },
    // No torches: the boss can only be seen from `sight` squares away, or while it winds up.
    dark: {
        name: 'Lights Out', sight: 2, health: 1,
        words: 'Budget cuts. We have let the torches go. Listen for the breathing.',
        not: ['vicar', 'showrunner', 'understudy', 'eyeInTheRafters', 'buttercup'],
    },
    // At half health one of the `guests` joins in. For bosses who call nobody of their own.
    guest: {
        name: 'With a Guest Star', health: 0.8, guests: ['guestSteward', 'guestGerbil', 'guestDigger', 'guestSpider'],
        words: 'And tonight, a very special guest. No, I will not say who. Half the fun is the screaming.',
        not: ['grubb', 'motherClutter', 'lordLinen', 'blockage', 'oldRime', 'hrungk', 'sexton', 'showrunner', 'unfinished', 'ringmaster', 'demolitionCrew', 'unionPresident'],
    },
};

const GUEST_WORDS = {
    guestSteward: 'Please welcome back a retired shop steward! He heard there was overtime!',
    guestGerbil: 'Please welcome a gerbil with something to prove! The kobolds send their love!',
    guestDigger: 'Please welcome a gravedigger! He has already measured you!',
    guestSpider: 'Please welcome, straight from the ceiling, one of the Widow\'s many children!',
};

export const isRerun = (depth) => depth > LAST_NEW_BOSS;

/**
 * Who returns on floor `depth` of the run with `seed`, and how: { key, twist, guest? }, or null down
 * to the Warden's floor. Everyone has a turn before anyone comes back twice.
 */
export function rerunFor(seed, depth) {
    if (!isRerun(depth)) return null;
    const turn = depth - LAST_NEW_BOSS - 1;
    const season = Math.floor(turn / CAST.length);
    const key = shuffled(CAST, seededRandom('reruns', seed, season))[turn % CAST.length];
    const random = seededRandom('twist', seed, depth);
    const suits = Object.keys(TWISTS).filter((twist) => !TWISTS[twist].not.includes(key));
    const twist = suits[Math.floor(random() * suits.length)];
    const { guests } = TWISTS[twist];
    return guests ? { key, twist, guest: guests[Math.floor(random() * guests.length)] } : { key, twist };
}

/** The boss of floor `depth` of the run with `seed`: a monster type's key. */
export const bossOf = (seed, depth) => rerunFor(seed, depth)?.key ?? bossKeyFor(depth);

/** The twist on `boss` (one of TWISTS), or undefined. */
export const twistOf = (boss) => TWISTS[boss.twist];

/** The help a boss calls at half health: its own ({ type, count, words }), or its guest star. */
export const callsOf = (boss) => (boss.guest ? { type: boss.guest, count: 1, words: GUEST_WORDS[boss.guest] } : BOSSES[boss.type.key].calls);

/** A boss's slam (bosses.js slamOf) with its twist: on ice it takes longer to find its feet. */
export function twistedSlam(boss) {
    const slam = slamOf(boss);
    const { recover = 1 } = twistOf(boss) ?? {};
    return recover === 1 ? slam : { ...slam, recover: slam.recover * recover };
}

/** A boss's `type` with the health it brings to `twist`. */
export const twistedType = (type, twist) => (TWISTS[twist] ? { ...type, maxHp: Math.round(type.maxHp * TWISTS[twist].health) } : type);

/** Whether the dark of a rerun hides `boss` from a hero at `cell` (`now` is the floor's clock). It gives itself away as it winds up. */
export function lostInTheDark(boss, cell, now) {
    const { sight } = twistOf(boss) ?? {};
    return !!sight && !boss.dead && !(now < boss.intent?.until) && Math.max(Math.abs(boss.i - cell.i), Math.abs(boss.j - cell.j)) > sight;
}

/** Where a hero who has just stepped in direction [di, dj] onto `cell` slides on to, if the floor there is iced: { i, j } or null. */
export const slideFrom = (slick, cell, [di, dj]) => (slick?.includes(`${cell.i},${cell.j}`) ? { i: cell.i + di, j: cell.j + dj } : null);

// What a hero who has kept up deals in a second on floor `depth`: it grows down to about floor 17,
// where weapon skills reach the top.
const heroPower = (depth) => Math.min(22, 1.2 + 1.25 * depth);
const homeFloor = (type) => {
    return type.minDepth ?? Math.max(1, CAST.indexOf(type.kin ?? type.key) + 1);
};

/**
 * A boss, or one of its helpers, as it is on a rerun's floor. Its health grows as heroes' blows have
 * since its own floor, so the fight lasts as long as it did there, and a little with every floor.
 */
export function rerunType(type, depth) {
    if (type.prop) return type;
    const extra = depth - LAST_NEW_BOSS;
    const boss = Object.hasOwn(BOSSES, type.key);
    const growth = (heroPower(LAST_NEW_BOSS) / heroPower(homeFloor(type))) * (1 + 0.01 * extra);
    return {
        ...type,
        maxHp: Math.round(type.maxHp * growth),
        attack: Math.max(type.attack, boss ? 15 : 13) + Math.floor(extra / 4),
        armor: Math.max(type.armor, boss ? 6 : 3),
        pierce: Math.max(type.pierce ?? 0, 1),
        money: type.money.map((v, n) => (v ? Math.round(Math.max(v, boss ? [2600, 7000][n] : 0) * (1 + 0.05 * extra)) : 0)),
    };
}
