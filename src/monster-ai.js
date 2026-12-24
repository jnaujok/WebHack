// Monster AI: what every monster on a floor decides to do, tick by tick. No three.js or DOM, so it
// runs the same in the browser (single player) and in Node (the multiplayer server, which will own
// the monsters so every player sees them do the same thing).
//
// The AI only changes a monster's place in the world and its timers (i, j, facing, awake, busyUntil,
// attackReadyAt, breathReadyAt, revealed, hp from regeneration). Everything a player sees or feels
// is reported through `act(event)` as it happens, and the caller draws it, plays it, or (for attacks
// and breath, after their wind-up) settles the damage:
//   { type: 'step', monster, di, dj, fleeing }   moved one square (already at its new i, j)
//   { type: 'woke', monster }                     noticed a hero for the first time
//   { type: 'attack', monster, hero }             began a telegraphed blow at `hero`
//   { type: 'swell', monster }                    a gas spore began to swell (it bursts on its own)
//   { type: 'breath', monster, hero }             began a breath attack or frost bolt down a line
//   { type: 'reveal', monster }                   a mimic dropped its disguise
// and, from a floor's boss (bosses.js):
//   { type: 'entrance', monster }                 the fight begins
//   { type: 'slam', monster, hero, squares }      began a slam that will hit these squares
//   { type: 'call', monster, squares }            called for help, which arrives on these squares
//     (`gone`: ids of the chests that turned out to be that help)
//   { type: 'charge', monster, dir, squares, bounced }  began a charge over these squares: the caller
//     settles it after its wind-up with runCharge (bosses.js)
//   { type: 'emerge', monster }                   came out of hiding by itself
//   { type: 'hide', monster, moves }              hid, and the chests shuffled: [[id, i, j], ...]
//   { type: 'raise', monster, squares }           one of its open coffins sent out a skeleton
//   { type: 'pry', monster, coffin }              began prying a shut coffin open; then
//   { type: 'opened', monster }                   that coffin (`monster`) is open again
//   { type: 'spin', monster, squares }            spun webs on these squares: the caller keeps them (floor.webs)
//   { type: 'climb', monster }                    climbed out of sight (its place is ALOFT)
//   { type: 'drop', monster, squares }            will land on these squares: the caller settles it
//     after its wind-up with landDrop (bosses.js)
//   { type: 'furious' | 'cooled', monster }       hits harder, because of how its partner looks, or no longer
//   { type: 'rise', monster }                     its partner raised it
//   { type: 'frost', monster, squares }           will freeze these squares of water: the caller settles it
//   { type: 'flood', monster, squares }           water will crash over these squares: the caller settles it
//   { type: 'bolt', monster, squares }            aims a bolt down these squares: the caller settles it
//   { type: 'snuff', monster }                    began putting out candles; then `opened` for each of them
//   { type: 'flit', monster }                     is suddenly somewhere else in its room (already at its new i, j)
//   { type: 'round', monster, round, squares }    began another round of its fight. Its guest arrives on these squares
//   { type: 'belt', monster, toward, moves, carried, burnt }  its belts shifted a square, `toward` the furnace
//     or away: monsters are already on their new squares ([[id, i, j], ...]), and the caller moves the
//     heroes, `carried`: [{ hero, i, j, burnt }] (burnt: the furnace had them). `burnt`: it had the boss
//   { type: 'turn', monster }                     turned the belts toward the furnace itself
//   { type: 'marked', monster, what, squares }    began an attack its BOSSES entry has under `what` (hurl, steam,
//     blast, spores or shards): the caller settles it on these squares after its wind-up, then with settleMarked (bosses.js)
//   { type: 'sear', monster, hero, what }         `hero` stands on burning metal (`what`: embers) or on mold
//   { type: 'load', monster }                     one of its workers picked up a crumb
//   { type: 'emptied', monster }                  and that was the last of this pile
//   { type: 'fed', monster, by }                  it had a meal: brought `by` a worker, or a whole pile (then `by` is the pile)
//   { type: 'thinner', monster }                  it went hungry for a while
//   { type: 'mold', monster, squares }            mold grew on these squares (they are in its `mold` already)
//   { type: 'glare', monster, warn, holds }       its horn lit up: whoever moves after `warn` seconds is run down
//   { type: 'gallop', monster, hero }             somebody moved, and it is beside them already: the caller settles
//     that after `runs` seconds
//   { type: 'nuzzle', monster }                   nobody moved: it stopped beside a hero, wide open
//   { type: 'copies', monster, hero }             it copies this hero's steps from now on (each one is a `step`)
//   { type: 'improvises', monster }               it stopped copying for a while, and comes for them
//   { type: 'pricked', monster, hero, square }    somebody bent the spikes on `square` ('i,j') flat: `hero`, whom the caller
//     hurts, or (null) the boss itself, who has paid for it already
//   { type: 'wheel', monster }                    his wheel turns: a blow now knocks him back a square (shove, country-bosses.js)
//   { type: 'called', monster, color, seconds, squares }  these squares will go up when it stops
//   { type: 'payout', monster, squares, burnt }   they do: the caller hurts the heroes there. `burnt`: they had him too
//   { type: 'maul', monster, boss }               one of his own beasts bit the boss, who has paid for it already
//   { type: 'eaten', monster }                    nothing is left of the meat on the floor
//   { type: 'rule', monster, rule, reads, holds } called out a house rule ({ key, polite }, warden.js) to take in for `reads` seconds
//     and then keep for `holds`
//   { type: 'verdict', monster, rule, right, wrong }  its time is up: the caller hurts the heroes in `wrong`
//   { type: 'angered', monster }                  passed half health, and will act differently (`anger`)
//   { type: 'calmed', monster }                   every hero left: it is home, healed and asleep
// Several heroes can share a floor: each monster goes after the nearest one it may reach.
import { callsOf, twistOf, twistedSlam } from './reruns.js';
import { canMove } from './dungeon.js';
import { canSee, canReach, stepTowards, monsterDecision } from './combat.js';
import {
    ALOFT, BOSSES, CALM_SECONDS, FIGHT_REACH, slamSquares, helpSquares, chargePath, shuffleSquares, dropSquares, partnerOf, isFurious, healingRate, floodSquares, movesOf, inTheDark, booksLeft, boltSquares, isHard, turnBelts, burnBoss, pilesLeft, feed,
} from './bosses.js';
import { shiftBelts } from './belts.js';
import { isImprovising, maulBoss, preyOf, runCages, runMirror, runWheel } from './country-bosses.js';
import { runRules } from './warden.js';
import { isCracked, runCracks, runCrew, runGaze, runUnion, strikeSet } from './backstage-bosses.js';

const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const manhattan = (a, b) => Math.abs(a.i - b.i) + Math.abs(a.j - b.j);

/** Drops a mimic's disguise. Returns false if it had already dropped it. */
export function revealMonster(monster, now) {
    if (monster.revealed) return false;
    monster.revealed = true;
    monster.awake = true;
    monster.busyUntil = now + 0.4;
    return true;
}

/**
 * Whether `monster` can breathe on (or cast its frost bolt at) `hero` now: the breath reaches down
 * a straight row or column with a clear line, but not at a hero right next to it.
 * Pass `ignoreCooldown` to ask only about the line (when the breath lands after its wind-up).
 */
export function canBreatheAt(dungeon, monster, hero, now, ignoreCooldown = false) {
    const { breath } = monster.type;
    if (!breath || (!ignoreCooldown && now < (monster.breathReadyAt ?? 0))) return false;
    const adjacent = manhattan(monster, hero) === 1;
    const lined = monster.i === hero.i || monster.j === hero.j;
    return !adjacent && lined && canSee(dungeon, monster, hero, breath.range);
}

/** The nearest hero in `heroes` to `monster` (first one wins a tie), or null. */
function nearest(monster, heroes) {
    let best = null;
    for (const hero of heroes) if (!best || manhattan(monster, hero) < manhattan(monster, best)) best = hero;
    return best;
}

/** A turned monster steps to whichever neighbouring square is farthest from `hero`. */
function fleeStep(floor, monster, hero, now, isBlocked, act, isWater) {
    let best = null;
    for (const [di, dj] of NEIGHBOURS) {
        const i = monster.i + di;
        const j = monster.j + dj;
        if (!canMove(floor.dungeon, monster.i, monster.j, di, dj) || isBlocked(i, j)) continue;
        const distance = Math.abs(i - hero.i) + Math.abs(j - hero.j);
        if (!best || distance > best.distance) best = { di, dj, distance };
    }
    if (!best || best.distance <= manhattan(monster, hero)) {
        monster.busyUntil = now + 0.3; // cornered: cower
        return;
    }
    step(monster, best.di, best.dj, now, act, true, isWater(monster.i + best.di, monster.j + best.dj));
}

// A boss that has lost its shell does everything quicker, and so does one in a rerun at double speed.
const pace = (monster) => (monster.burst ? BOSSES[monster.type.key].blast.quick : 1) * (twistOf(monster)?.pace ?? 1);

/** Seconds a step takes `type` on a square of open water, or of anything else. */
export const stepTime = (type, inWater) => (inWater && type.swim) || type.stepSeconds;

/** Seconds a step takes `monster` itself, as fast as it is just now. */
export const strideTime = (monster, inWater) => stepTime(monster.type, inWater) * pace(monster);

function step(monster, di, dj, now, act, fleeing = false, inWater = false) {
    monster.i += di;
    monster.j += dj;
    monster.facing = Math.atan2(di, dj);
    monster.busyUntil = now + strideTime(monster, inWater) * (BOSSES[monster.type.key]?.mirror?.stroll ?? 1);
    act({ type: 'step', monster, di, dj, fleeing });
}

// The first step of the way through the water to the square of its pool nearest `hero`, or null if
// it is there already, or its own square is no longer water.
function swimStep(floor, monster, hero, now, isBlocked) {
    const home = floor.waters?.isWater(monster.i, monster.j, now) ? floor.waters.pool(monster.i, monster.j, now) : [];
    const nearer = home.map(([i, j]) => ({ i, j }))
        .filter((q) => manhattan(q, hero) < manhattan(monster, hero) && !isBlocked(q.i, q.j))
        .sort((a, b) => manhattan(a, hero) - manhattan(b, hero));
    for (const square of nearer) {
        const way = stepTowards(floor.dungeon, monster, square, isBlocked);
        if (way) return way;
    }
    return null;
}

const STUCK_SECONDS = 5; // how long a boss on its way home waits for the way to clear

// Keeps track of whether anyone is still fighting the boss: with every hero out of its arena for
// CALM_SECONDS it turns for home, unless it (or its partner) is hurt again or someone comes back. It
// doesn't wait that long for one who has gone into a safe room.
function watchArena(floor, m, living, now, act) {
    const hurt = m.hp < (m.lastHp ?? m.hp);
    m.lastHp = m.hp;
    if (!m.awake) {
        if (floor.inArena(m.i, m.j)) m.post ??= { i: m.i, j: m.j };
        m.entered = m.returning = false;
        m.leftAt = null;
        return;
    }
    if (!m.entered) {
        m.entered = true;
        const partner = partnerOf(m, floor.monsters);
        if (partner) partner.awake = partner.entered = true; // announced together
        act({ type: 'entrance', monster: m });
    }
    if (hurt || m.leftAt === null || m.leftAt === undefined || living.some((h) => floor.inArena(h.i, h.j))) {
        const partner = hurt && partnerOf(m, floor.monsters);
        for (const o of partner ? [m, partner] : [m]) Object.assign(o, { leftAt: now, returning: false, stuckSince: null });
    } else if (now - m.leftAt >= CALM_SECONDS || isShutOut(floor, m, living)) {
        m.returning = true;
    }
}

// Whether the heroes it was after are in a safe room, with nobody else near enough to fight.
function isShutOut(floor, m, living) {
    const near = (h) => manhattan(m, h) <= FIGHT_REACH;
    const exposed = living.filter((h) => !floor.isSafe(h.i, h.j));
    return living.length > exposed.length && (!exposed.length || (living.some(near) && !exposed.some(near)));
}

// Whether something on (i, j) will move on by itself: a boss on its own way home.
const isPassing = (floor, i, j) => floor.monsters.some((o) => !o.dead && !o.down && o.returning && o.i === i && o.j === j);

// Where a boss sleeps: the square it started on, or the free one nearest to it.
function homeOf(floor, m, isBlocked) {
    const post = m.post ?? floor.bossPost ?? m;
    const isTaken = (i, j) => (i !== m.i || j !== m.j) && isBlocked(i, j) && !isPassing(floor, i, j);
    if (!isTaken(post.i, post.j)) return post;
    return helpSquares(floor.dungeon, post, 1, (i, j) => isTaken(i, j) || !floor.inArena(i, j))[0] ?? m;
}

// A boss lying among the chests: it wakes when a hero comes into its room, and stays where it is
// until it is found (ambush in bosses.js), someone lingers beside it, or it loses patience.
function lieInWait(floor, m, hide, exposed, now, act) {
    const near = exposed.some((h) => canReach(floor.dungeon, m, h));
    if (!m.awake) {
        m.awake = exposed.some((h) => floor.inArena(h.i, h.j));
        m.springAt = now + hide.patience;
    }
    m.nearSince = near ? m.nearSince ?? now : null;
    if (m.awake && (now >= (m.springAt ??= now + hide.patience) || (near && now - m.nearSince >= hide.spring))) {
        Object.assign(m, { hidden: false, nearSince: null, slamReadyAt: 0, fightUntil: undefined });
        m.busyUntil = now + 0.4;
        act({ type: 'emerge', monster: m });
    }
    return true;
}

function goIntoHiding(floor, m, hide, exposed, now, isBlocked, act) {
    const chests = floor.monsters.filter((o) => o.type.prop && !o.dead);
    const crowded = (i, j) => exposed.some((h) => manhattan(h, { i, j }) <= 1) || (isBlocked(i, j) && ![m, ...chests].some((o) => o.i === i && o.j === j))
        || (floor.stairs?.i === i && floor.stairs?.j === j);
    const lying = [m, ...chests];
    const squares = shuffleSquares(floor.dungeon, floor.bossPost ?? m, floor.inArena, crowded, lying.length);
    if (squares.length < lying.length) { // no room to hide in: fight on
        m.fightUntil = now + hide.fight;
        return false;
    }
    lying.forEach((o, n) => Object.assign(o, squares[n]));
    Object.assign(m, { hidden: true, springAt: now + hide.patience, nearSince: null });
    m.busyUntil = now + 0.6;
    act({ type: 'hide', monster: m, moves: lying.map((o) => [o.id, o.i, o.j]) });
    return true;
}

// Charges the nearest hero in its row or column, or (bouncing off a wall) roughly at the nearest one.
function startCharge(floor, m, charge, angry, exposed, now, act) {
    const solid = (i, j) => floor.isMerchant(i, j) || floor.isSafe(i, j) || floor.monsters.some((o) => !o.dead && o !== m && o.i === i && o.j === j);
    const path = (dir) => chargePath(floor.dungeon, m, dir, charge.range, solid).squares;
    const byDistance = [...exposed].sort((a, b) => manhattan(m, a) - manhattan(m, b));
    const bouncing = !!m.bouncing;
    m.bouncing = false;
    let dir = null;
    if (bouncing && byDistance.length) {
        const di = byDistance[0].i - m.i;
        const dj = byDistance[0].j - m.j;
        const ways = [[Math.sign(di), 0, Math.abs(di)], [0, Math.sign(dj), Math.abs(dj)]].filter(([, , far]) => far).sort((a, b) => b[2] - a[2]);
        dir = ways.map(([x, y]) => [x, y]).find((way) => path(way).length) ?? null;
    } else if (now >= (m.chargeReadyAt ?? 0)) {
        for (const h of byDistance) {
            if ((h.i === m.i) === (h.j === m.j)) continue;
            const way = [Math.sign(h.i - m.i), Math.sign(h.j - m.j)];
            if (path(way).some((q) => q.i === h.i && q.j === h.j)) {
                dir = way;
                break;
            }
        }
    }
    if (!dir) return false;
    const windup = bouncing ? charge.bounceWindup : charge.windup;
    m.facing = Math.atan2(...dir);
    m.busyUntil = now + windup + 1; // runCharge sets it again when the charge lets go
    m.chargeReadyAt = now + windup + (angry ? charge.angryCooldown : charge.cooldown) * pace(m);
    act({ type: 'charge', monster: m, dir, squares: path(dir), bounced: bouncing });
    return true;
}

// While the fight is on, every open coffin sends out a skeleton now and then.
function runCoffins(floor, m, coffins, now, isBlocked, act) {
    let out = floor.monsters.filter((o) => !o.dead && o.type.key === coffins.type).length;
    floor.monsters.filter((o) => o.type.lid && !o.dead).forEach((coffin, n) => {
        if (coffin.shut) {
            coffin.raiseAt = undefined;
            return;
        }
        coffin.raiseAt ??= now + coffins.first + n * coffins.apart;
        if (now < coffin.raiseAt) return;
        coffin.raiseAt = now + coffins.every;
        if (out >= coffins.most) return;
        const squares = helpSquares(floor.dungeon, coffin, 1, isBlocked);
        if (!squares.length) return;
        out++;
        act({ type: 'raise', monster: m, squares });
    });
}

// The boss walks to the nearest shut coffin and pries it open again. Returns true while it is at it.
function pryCoffin(floor, m, coffins, angry, now, isBlocked, act) {
    const coffin = floor.monsters.find((o) => o.id === m.prying);
    if (coffin) {
        m.prying = undefined;
        coffin.shut = false;
        coffin.raiseAt = now + 1;
        act({ type: 'opened', monster: coffin });
        return false;
    }
    if (!angry || now < (m.pryAt ?? 0)) return false;
    const shut = nearest(m, floor.monsters.filter((o) => o.type.lid && o.shut && !o.dead));
    if (!shut) return false;
    if (canReach(floor.dungeon, m, shut)) {
        m.prying = shut.id;
        m.pryAt = now + coffins.pry + coffins.pryEvery;
        m.facing = Math.atan2(shut.i - m.i, shut.j - m.j);
        m.openUntil = m.busyUntil = now + coffins.pry;
        act({ type: 'pry', monster: m, coffin: shut });
        return true;
    }
    const way = stepTowards(floor.dungeon, m, shut, isBlocked);
    if (way) step(m, way[0], way[1], now, act);
    else m.pryAt = now + 3; // somebody is in the way
    return !!way;
}

// Spins `count` webs on free squares of its room.
function spinWebs(floor, m, webs, count, now, isBlocked, act) {
    const have = floor.webs ?? [];
    const squares = shuffleSquares(floor.dungeon, floor.bossPost ?? m, floor.inArena, (i, j) => isBlocked(i, j) || have.includes(`${i},${j}`), Math.min(count, webs.most - have.length));
    if (squares.length) act({ type: 'spin', monster: m, squares });
}

// Up the wall and out of sight, then down on somebody's head. Returns true while it is up there.
function climbAndDrop(floor, m, { climb, webs }, exposed, now, isBlocked, act) {
    if (m.aloft) {
        const below = exposed.filter((h) => floor.inArena(h.i, h.j));
        if (!below.length) {
            m.busyUntil = now + 0.5; // nobody to drop on
            return true;
        }
        const mark = below[Math.floor(Math.random() * below.length)];
        m.busyUntil = now + climb.windup + 1; // landDrop sets it again
        act({ type: 'drop', monster: m, squares: dropSquares(floor.dungeon, mark) });
        return true;
    }
    m.climbAt ??= now + climb.ground;
    if (now < m.climbAt || !exposed.some((h) => floor.inArena(h.i, h.j))) return false;
    if (webs) spinWebs(floor, m, webs, webs.more, now, isBlocked, act);
    Object.assign(m, ALOFT, { aloft: true, dropped: false });
    m.busyUntil = now + climb.wait;
    act({ type: 'climb', monster: m });
    return true;
}

// Back to the water to heal, every now and then. Returns true while it has nothing else to do.
function takeBath(floor, m, bath, exposed, now, isBlocked, act) {
    if (!floor.waters) return false;
    m.bathAt ??= now + bath.out;
    if (now < m.bathAt || m.hp >= m.type.maxHp) return false;
    if (floor.waters.isWater(m.i, m.j, now)) {
        m.bathUntil ??= now + bath.stay;
        if (now >= m.bathUntil) {
            Object.assign(m, { bathAt: now + bath.out, bathUntil: undefined });
            return false;
        }
        if (exposed.some((h) => canReach(floor.dungeon, m, h))) return false; // it fights whoever comes to it
        m.busyUntil = now + 0.2;
        return true;
    }
    const water = floor.waters.openWater(now, (i, j) => floor.inArena(i, j) && !isBlocked(i, j)).map(([i, j]) => ({ i, j }));
    for (const square of water.sort((a, b) => manhattan(m, a) - manhattan(m, b))) {
        const way = stepTowards(floor.dungeon, m, square, isBlocked);
        if (!way) continue;
        step(m, way[0], way[1], now, act);
        return true;
    }
    Object.assign(m, { bathAt: now + bath.out, bathUntil: undefined }); // no water left that it can get to
    return false;
}

// Freezes whatever water is open in its room.
function breatheFrost(floor, m, frost, now, act) {
    m.frostAt ??= now + frost.first;
    if (!floor.waters || now < m.frostAt) return false;
    const squares = floor.waters.openWater(now, floor.inArena).map(([i, j]) => ({ i, j }));
    if (!squares.length) return false;
    m.frostAt = now + frost.windup + frost.every;
    m.busyUntil = now + frost.windup + 0.4;
    act({ type: 'frost', monster: m, squares });
    return true;
}

// The room floods on a clock of its own, whatever the boss is doing.
function runFlood(floor, m, flood, now, act) {
    m.floodAt ??= now + flood.first;
    if (now < m.floodAt) return;
    m.floodAt = now + (m.angered ? flood.angryEvery : flood.every);
    act({ type: 'flood', monster: m, squares: floodSquares(floor.dungeon, floor.dungeon.rooms[floor.bossRoom], floor.inArena, floor.platform) });
}

// The belts run whatever the boss is doing, and now and then it turns them toward the furnace itself.
function runBelts(floor, m, belts, living, now, isBlocked, act) {
    const lanes = floor.belts ?? [];
    const onBelt = (o) => lanes.some((lane) => lane.some(([i, j]) => i === o.i && j === o.j));
    if (m.feedUntil && now >= m.feedUntil) {
        Object.assign(m, { feedUntil: undefined, riding: false });
        for (const lever of floor.monsters.filter((o) => o.type.turnsBelts && o.shut)) {
            Object.assign(lever, { shut: false, coldUntil: now + belts.rest });
            act({ type: 'opened', monster: lever });
        }
    }
    m.turnAt ??= now + belts.first;
    if (now >= m.turnAt && !m.feedUntil && !onBelt(m) && living.some(onBelt)) {
        m.turnAt = now + belts.every;
        turnBelts(m, lanes, belts.shift, now);
        act({ type: 'turn', monster: m });
    }
    m.beltAt ??= now + belts.step;
    if (now < m.beltAt) return;
    m.beltAt = now + (m.angered ? belts.angryStep : belts.step);
    const toward = !!m.feedUntil;
    const riders = [...living, ...floor.monsters.filter((o) => !o.dead && !o.type.inert && !o.aloft)];
    const { moved, burnt } = shiftBelts(floor.dungeon, lanes, toward, riders, isBlocked);
    const thrown = burnt.filter((rider) => rider === m || living.includes(rider));
    for (const rider of thrown) { // spat out again, beside the belt
        const [spot] = helpSquares(floor.dungeon, rider, 1, (i, j) => isBlocked(i, j) || onBelt({ i, j }) || !floor.inArena(i, j));
        Object.assign(rider, spot);
    }
    if (thrown.includes(m)) burnBoss(m, now);
    const all = [...moved, ...thrown];
    if (!all.length) return;
    act({
        type: 'belt', monster: m, toward, burnt: thrown.includes(m),
        moves: all.filter((o) => o.type).map((o) => [o.id, o.i, o.j]),
        carried: all.filter((o) => !o.type).map((hero) => ({ hero, i: hero.i, j: hero.j, burnt: thrown.includes(hero) })),
    });
}

// A lit forge burns out after a while, and has to cool.
function runForges(floor, forge, now, act) {
    for (const o of floor.monsters) {
        if (!o.type.forge || !o.shut || o.dead) continue;
        o.burnsUntil ??= now + forge.burns;
        if (now < o.burnsUntil) continue;
        Object.assign(o, { shut: false, burnsUntil: undefined, coldUntil: now + forge.cools });
        act({ type: 'opened', monster: o });
    }
}

// The open vents blow in turn. With all of them plugged, the shell has nowhere to go but off.
function runVents(floor, m, { steam, blast }, now, act) {
    if (m.burst || m.bursting) return;
    const vents = floor.monsters.filter((o) => o.type.vent && !o.dead);
    vents.forEach((vent, n) => {
        vent.blowsAt ??= now + steam.first + n * steam.apart;
        if (vent.shut || now < vent.blowsAt) return;
        vent.blowsAt = now + steam.every;
        act({ type: 'marked', monster: m, what: 'steam', squares: dropSquares(floor.dungeon, vent).slice(1) });
    });
    if (!vents.every((vent) => vent.shut)) return;
    m.bursting = true;
    m.busyUntil = now + blast.windup + 1; // settleMarked sets it again
    const squares = floodSquares(floor.dungeon, floor.dungeon.rooms[floor.bossRoom], floor.inArena).filter(({ i, j }) => Math.hypot(i - m.i, j - m.j) <= blast.radius);
    act({ type: 'marked', monster: m, what: 'blast', squares });
}

// Molten metal hurts whoever stands on it, once a second.
function runEmbers(m, exposed, now, act) {
    m.embers = m.embers.filter((ember) => now < ember.until);
    if (now < (m.searAt ?? 0)) return;
    const burning = exposed.filter((h) => m.embers.some((ember) => ember.i === h.i && ember.j === h.j));
    if (burning.length) m.searAt = now + 1;
    for (const hero of burning) act({ type: 'sear', monster: m, hero, what: 'embers' });
}

// The mold creeps on, one square for the boss and one for each of its roots.
function runMold(floor, m, mold, exposed, now, act) {
    const room = floodSquares(floor.dungeon, floor.dungeon.rooms[floor.bossRoom], floor.inArena);
    const sources = [m, ...floor.monsters.filter((o) => o.type.root && !o.shut && !o.dead)];
    const has = new Set(m.mold ?? []);
    const add = (squares) => {
        const grown = squares.filter(({ i, j }) => !has.has(`${i},${j}`));
        if (!grown.length) return;
        for (const { i, j } of grown) has.add(`${i},${j}`);
        m.mold = [...has];
        act({ type: 'mold', monster: m, squares: grown });
    };
    if (!m.mold) {
        m.mold = [];
        m.moldAt = now + mold.every;
        add(sources.flatMap((source) => dropSquares(floor.dungeon, source)).filter(({ i, j }) => floor.inArena(i, j)));
    }
    // It takes hold of whoever is still where they were a second ago: walking over it is safe.
    if (now >= (m.searAt ?? 0)) {
        const stood = m.stood ?? new Map();
        m.stood = new Map(exposed.map((h) => [h.id, `${h.i},${h.j}`]));
        m.searAt = now + 1;
        for (const hero of exposed) if (has.has(m.stood.get(hero.id)) && stood.get(hero.id) === m.stood.get(hero.id)) act({ type: 'sear', monster: m, hero, what: 'mold' });
    }
    if (now < m.moldAt) return;
    m.moldAt = now + (m.angered ? mold.angryEvery : mold.every);
    for (const source of sources) {
        if (has.size + 1 > room.length * mold.most) return;
        // The bare square nearest to where it comes from, of those that touch the mold.
        const edge = room.filter(({ i, j }) => !has.has(`${i},${j}`) && !exposed.some((h) => h.i === i && h.j === j) && ((i === source.i && j === source.j) || NEIGHBOURS.some(([di, dj]) => has.has(`${i + di},${j + dj}`) || (i + di === source.i && j + dj === source.j))));
        if (!edge.length) return;
        const near = Math.min(...edge.map((q) => manhattan(q, source)));
        const nearest = edge.filter((q) => manhattan(q, source) === near);
        add([nearest[Math.floor(Math.random() * nearest.length)]]);
    }
}

// New workers turn up while there is something to carry, and a boss that isn't fed gets thinner.
function runLarder(floor, m, larder, now, isBlocked, act) {
    m.hungryAt ??= now + larder.hunger;
    if (now >= m.hungryAt) {
        m.hungryAt = now + larder.hunger;
        if (m.bulk !== 0) {
            feed(m, -1);
            act({ type: 'thinner', monster: m });
        }
    }
    m.workerAt ??= now + larder.first;
    if (now < m.workerAt || !pilesLeft(floor.monsters).length) return;
    if (floor.monsters.filter((o) => o.type.key === larder.type && !o.dead).length >= larder.workers) return;
    m.workerAt = now + (m.hired >= larder.workers ? larder.every : 0.5); // the first few come one after another
    m.hired = (m.hired ?? 0) + 1;
    const squares = helpSquares(floor.dungeon, m, 1, isBlocked);
    if (squares.length) act({ type: 'raise', monster: m, squares });
}

// A worker fetches a crumb and brings it home. Returns false when there is nothing to carry: then it fights.
function carryCrumbs(floor, m, now, isBlocked, act) {
    const boss = floor.monsters.find((o) => !o.dead && BOSSES[o.type.key]?.larder);
    if (!boss) return false;
    const { larder } = BOSSES[boss.type.key];
    const goal = m.laden ? boss : nearest(m, pilesLeft(floor.monsters));
    if (!goal) return false;
    if (canReach(floor.dungeon, m, goal)) {
        m.facing = Math.atan2(goal.i - m.i, goal.j - m.j);
        m.busyUntil = now + larder.load;
        if (m.laden) {
            m.laden = false;
            boss.hungryAt = now + larder.hunger;
            feed(boss, 1);
            act({ type: 'fed', monster: boss, by: m });
            return true;
        }
        m.laden = true;
        goal.crumbs = (goal.crumbs ?? larder.crumbs) - 1;
        goal.shut = goal.crumbs <= 0;
        act({ type: 'load', monster: m });
        if (goal.shut) act({ type: 'emptied', monster: goal });
        return true;
    }
    const way = stepTowards(floor.dungeon, m, goal, isBlocked);
    if (way) step(m, way[0], way[1], now, act);
    else m.busyUntil = now + 0.3;
    return true;
}

// Off the nest, it eats the piles itself, whole. Returns true while it is at it.
function raidPiles(floor, m, larder, exposed, now, isBlocked, act) {
    if (exposed.some((h) => canReach(floor.dungeon, m, h))) return false; // first whoever is in the way
    const pile = nearest(m, pilesLeft(floor.monsters));
    if (!pile) return false;
    if (canReach(floor.dungeon, m, pile)) {
        const crumbs = pile.crumbs ?? larder.crumbs;
        pile.shut = true;
        m.facing = Math.atan2(pile.i - m.i, pile.j - m.j);
        m.busyUntil = now + 1.2;
        m.hungryAt = now + larder.hunger;
        feed(m, crumbs);
        act({ type: 'fed', monster: m, by: pile });
        return true;
    }
    const way = stepTowards(floor.dungeon, m, pile, isBlocked);
    if (way) step(m, way[0], way[1], now, act);
    return !!way;
}

// Its horn lights up. After a moment it watches for anyone who moves, and runs them down; if nobody
// does it comes to stand beside the nearest. Returns true while that is all it does.
function runGlare(floor, m, glare, exposed, now, isBlocked, act) {
    const near = exposed.filter((h) => floor.inArena(h.i, h.j));
    if (!m.glaring) {
        m.glareAt ??= now + glare.first;
        if (now < m.glareAt || now < m.busyUntil || !near.length) return false;
        const [warn, holds] = m.angered ? [glare.angryWarn, glare.angryHolds] : [glare.warn, glare.holds];
        m.glaring = { from: now + warn, until: now + warn + holds, places: new Map() };
        m.glareAt = m.glaring.until + (m.angered ? glare.angryEvery : glare.every);
        act({ type: 'glare', monster: m, warn, holds });
        return true;
    }
    const target = nearest(m, near);
    if (target) m.facing = Math.atan2(target.i - m.i, target.j - m.j);
    if (now < m.glaring.from) return true;
    const { places, until } = m.glaring;
    const beside = (hero) => { // the free square next to them that is nearest to it
        if (canReach(floor.dungeon, m, hero)) return;
        const spots = helpSquares(floor.dungeon, hero, 4, (i, j) => !(i === m.i && j === m.j) && isBlocked(i, j)).sort((a, b) => manhattan(a, hero) - manhattan(b, hero) || manhattan(a, m) - manhattan(b, m));
        if (spots.length) Object.assign(m, { i: spots[0].i, j: spots[0].j });
        m.facing = Math.atan2(hero.i - m.i, hero.j - m.j);
    };
    const moved = near.find((h) => (places.get(h.id) ?? `${h.i},${h.j}`) !== `${h.i},${h.j}`);
    for (const h of near) if (!places.has(h.id)) places.set(h.id, `${h.i},${h.j}`);
    if (!moved && now < until) return true;
    m.glaring = undefined;
    m.busyUntil = now + glare.runs + 0.8;
    m.chargeReadyAt = Math.max(m.chargeReadyAt ?? 0, m.busyUntil + 1.5);
    if (moved) {
        beside(moved);
        act({ type: 'gallop', monster: m, hero: moved });
    } else if (target) {
        beside(target);
        m.openUntil = m.busyUntil = now + glare.runs + glare.calm;
        act({ type: 'nuzzle', monster: m });
    }
    return true;
}

// A handful of itself, or a puff of spores, at the nearest hero.
function hurlAt(floor, m, what, exposed, now, act) {
    const hurl = BOSSES[m.type.key][what];
    const mark = now >= (m.hurlAt ?? 0) && nearest(m, exposed.filter((h) => floor.inArena(h.i, h.j)));
    if (!mark) return false;
    m.hurlAt = now + hurl.windup + (m.angered && hurl.angryCooldown ? hurl.angryCooldown : hurl.cooldown) * pace(m);
    m.busyUntil = now + hurl.windup + 0.6;
    m.facing = Math.atan2(mark.i - m.i, mark.j - m.j);
    act({ type: 'marked', monster: m, what, squares: dropSquares(floor.dungeon, mark) });
    return true;
}

// Puts out the candles nearest to it. Returns true while it is at it.
function snuffCandles(floor, m, snuff, angry, now, act) {
    if (m.snuffing) {
        for (const candle of floor.monsters.filter((o) => m.snuffing.includes(o.id) && o.shut && !o.dead)) {
            candle.shut = false;
            act({ type: 'opened', monster: candle });
        }
        m.snuffing = undefined;
        return false;
    }
    m.snuffAt ??= now + snuff.first;
    if (now < m.snuffAt) return false;
    const lit = floor.monsters.filter((o) => o.type.lit && o.shut && !o.dead).sort((a, b) => manhattan(m, a) - manhattan(m, b));
    if (!lit.length) return false;
    m.snuffing = lit.slice(0, angry ? snuff.angryCount : 1).map((o) => o.id);
    m.snuffAt = now + snuff.windup + snuff.every;
    m.busyUntil = now + snuff.windup;
    act({ type: 'snuff', monster: m });
    return true;
}

// Off to somewhere better: the dark, or one of its books.
function flitAway(floor, m, flit, exposed, now, isBlocked, act) {
    m.flitAt ??= now + 1;
    if (now < m.flitAt) return false;
    m.flitAt = now + flit.every;
    let spots;
    if (flit.to === 'book') {
        const books = booksLeft(floor.monsters);
        if (!books.length) return false;
        spots = helpSquares(floor.dungeon, books[Math.floor(Math.random() * books.length)], 1, (i, j) => isBlocked(i, j) || !floor.inArena(i, j));
    } else {
        const lights = [...floor.monsters.filter((o) => o.type.lit && o.shut && !o.dead), ...exposed];
        const free = shuffleSquares(floor.dungeon, floor.bossPost ?? m, floor.inArena, isBlocked, Infinity);
        const gloom = (q) => Math.min(...lights.map((o) => manhattan(o, q)));
        spots = free.sort((a, b) => gloom(b) - gloom(a));
    }
    if (!spots.length) return false;
    Object.assign(m, { i: spots[0].i, j: spots[0].j, busyUntil: now + 0.9 });
    act({ type: 'flit', monster: m });
    return true;
}

// A bolt at the first hero in its row or column with nothing in between.
function aimBolt(floor, m, bolt, angry, exposed, now, act) {
    if (now < (m.boltReadyAt ?? 0)) return false;
    for (const h of exposed) {
        if ((h.i === m.i) === (h.j === m.j)) continue;
        const dir = [Math.sign(h.i - m.i), Math.sign(h.j - m.j)];
        const squares = boltSquares(floor.dungeon, m, dir, bolt.range, floor.monsters);
        if (!squares.some((q) => q.i === h.i && q.j === h.j)) continue;
        m.boltReadyAt = now + (angry ? bolt.angryCooldown : bolt.cooldown) * pace(m);
        m.busyUntil = now + bolt.windup + 0.5;
        m.facing = Math.atan2(...dir);
        act({ type: 'bolt', monster: m, squares });
        return true;
    }
    return false;
}

// The fight moves on as its health drops: at most one round at a time. Returns true when it does.
function nextRound(floor, m, rounds, now, isBlocked, act) {
    const next = (m.round ?? 0) + 1;
    if (!rounds[next] || m.hp > m.type.maxHp * rounds[next].at) return false;
    Object.assign(m, { round: next, busyUntil: now + 1.5, floodAt: undefined, snuffAt: undefined, snuffing: undefined, bouncing: false });
    act({ type: 'round', monster: m, round: next, squares: helpSquares(floor.dungeon, m, 1, isBlocked) });
    return true;
}

// Everyone it could go for is up on the platform: it waits at the edge. Returns true if it took a step.
function waitBelow(floor, m, exposed, now, isBlocked, act) {
    const target = nearest(m, exposed);
    if (!target || canReach(floor.dungeon, m, target) || stepTowards(floor.dungeon, m, target, isBlocked)) return false;
    const edge = floodSquares(floor.dungeon, floor.dungeon.rooms[floor.bossRoom], floor.inArena, floor.platform)
        .filter((q) => NEIGHBOURS.some(([di, dj]) => floor.platform.has(`${q.i + di},${q.j + dj}`)) && ((q.i === m.i && q.j === m.j) || !isBlocked(q.i, q.j)))
        .sort((a, b) => manhattan(target, a) - manhattan(target, b));
    for (const square of edge) {
        if (square.i === m.i && square.j === m.j) return false;
        const way = stepTowards(floor.dungeon, m, square, isBlocked);
        if (!way) continue;
        step(m, way[0], way[1], now, act);
        return true;
    }
    return false;
}

// A boss that gets up again, and two fighting side by side: the fallen one gets up, and the
// healthier one gets angry.
// Returns true for the one that is down.
function watchPartner(floor, m, now, isBlocked, act) {
    const partner = partnerOf(m, floor.monsters);
    if (m.down) {
        const { after, share } = BOSSES[m.type.key].raise;
        m.riseAt ??= now + after;
        if (now >= m.riseAt) {
            // Somebody may be standing on it by now: it gets up beside them.
            const isTaken = (i, j) => isBlocked(i, j) || floor.monsters.some((o) => o !== m && !o.dead && o.i === i && o.j === j);
            if (isTaken(m.i, m.j)) {
                const [free] = helpSquares(floor.dungeon, m, 1, isTaken);
                if (!free) return true;
                step(m, free.i - m.i, free.j - m.j, now, act);
            }
            Object.assign(m, { down: false, hp: Math.round(m.type.maxHp * share), awake: true });
            m.lastHp = m.hp;
            m.busyUntil = now + 1;
            act({ type: 'rise', monster: m });
        }
        return true;
    }
    const furious = m.awake && isFurious(m, partner);
    if (furious !== !!m.furious) {
        m.furious = furious;
        act({ type: furious ? 'furious' : 'cooled', monster: m });
    }
    return false;
}

// The boss's own moves. Returns true when it has taken its turn. `stays`: it doesn't walk by itself.
function bossTurn(floor, m, exposed, now, isBlocked, act, stays) {
    if (!m.awake && !m.hidden) return false;
    const { dungeon } = floor;
    const { rounds } = BOSSES[m.type.key];
    if (rounds && !m.returning && nextRound(floor, m, rounds, now, isBlocked, act)) return true;
    const calls = callsOf(m);
    const { slam: hasSlam, charge, hide, coffins, webs, climb, bath, frost, flood, anger, snuff, flit, bolt, hurl, spores, shards, stomp, larder } = movesOf(m);
    const slam = hasSlam && twistedSlam(m);
    if (m.returning) {
        const settles = hide || (stays && !m.aloft && floor.inArena(m.i, m.j)); // it lies down wherever it is
        const home = settles ? m : homeOf(floor, m, isBlocked);
        if (m.aloft) Object.assign(m, { i: home.i, j: home.j, aloft: false });
        const atHome = m.i === home.i && m.j === home.j;
        const way = atHome ? null : stepTowards(dungeon, m, home, (i, j) => isBlocked(i, j) && !isPassing(floor, i, j));
        if (way && !isBlocked(m.i + way[0], m.j + way[1])) { // it follows its partner down a narrow way
            m.stuckSince = null;
            step(m, way[0], way[1], now, act);
        } else if (!atHome && now - (m.stuckSince ??= now) < STUCK_SECONDS) {
            m.busyUntil = now + 0.25; // something is in the way, perhaps its partner: let it pass
        } else { // home, or shut out of it for so long that it is put there
            if (!atHome && !isBlocked(home.i, home.j)) Object.assign(m, { i: home.i, j: home.j });
            Object.assign(m, { stuckSince: null, awake: false, returning: false, entered: false, leftAt: null, hp: m.type.maxHp, lastHp: m.type.maxHp, bouncing: false, fightUntil: undefined, climbAt: undefined, prying: undefined, furious: false,
                bathAt: undefined, bathUntil: undefined, frostAt: undefined, floodAt: undefined, angered: false,
                snuffAt: undefined, snuffing: undefined, flitAt: undefined, round: 0, inDark: false,
                feedUntil: undefined, riding: false, turnAt: undefined, beltAt: undefined, embers: undefined, hurlAt: undefined, softUntil: undefined, bursting: false, burst: false,
                bulk: undefined, hungryAt: undefined, workerAt: undefined, hired: 0, mold: undefined, glaring: undefined, glareAt: undefined,
                copies: undefined, saw: undefined, bent: undefined, improvAt: undefined, improvUntil: undefined, wheel: undefined, wheelAt: undefined, lead: undefined,
                meat: undefined, cageAt: undefined, emptied: false, sent: 0,
                gaze: undefined, staring: false, gazeAt: undefined, stareAt: undefined, eyed: undefined, crewAt: undefined, cracks: undefined, crackEnds: undefined, cracksShown: undefined, stood: undefined, stomped: false,
                holder: undefined, passAt: undefined, squealAt: undefined, struck: false, wasStruck: undefined, strikeUntil: undefined, rule: undefined, ruleAt: undefined, lastRule: undefined });
            for (const o of floor.monsters) {
                if (o.type.lid) Object.assign(o, { shut: !!o.type.lit, raiseAt: undefined, burnsUntil: undefined, coldUntil: undefined, blowsAt: undefined, crumbs: undefined, refillAt: undefined });
                if (o.type.fleeting) o.dead = true;
            }
            if (hide) m.hidden = true;
            m.busyUntil = now + 1;
            act({ type: 'calmed', monster: m });
        }
        return true;
    }
    if (m.hidden) return lieInWait(floor, m, hide, exposed, now, act);
    const angry = BOSSES[m.type.key].partner ? m.furious : m.hp <= m.type.maxHp / 2;
    if (calls && angry && !m.called) {
        m.called = true; // once per floor, even if it calms down and heals
        m.busyUntil = now + 1.2;
        const hatching = hide ? floor.monsters.filter((o) => o.type.prop && !o.dead).slice(0, calls.count) : []; // her chests
        for (const chest of hatching) chest.dead = true;
        const squares = [...hatching.map(({ i, j }) => ({ i, j })), ...helpSquares(dungeon, m, calls.count - hatching.length, isBlocked)];
        act({ type: 'call', monster: m, squares, gone: hatching.map((o) => o.id) });
        return true;
    }
    if (anger && angry && !m.angered) {
        m.angered = true;
        act({ type: 'angered', monster: m });
    }
    if (webs && !m.spun) {
        m.spun = true;
        spinWebs(floor, m, webs, webs.first, now, isBlocked, act);
    }
    if (coffins && pryCoffin(floor, m, coffins, angry, now, isBlocked, act)) return true;
    if (climb && climbAndDrop(floor, m, { climb, webs }, exposed, now, isBlocked, act)) return true;
    if (hide) {
        m.fightUntil ??= now + hide.fight;
        if (now >= m.fightUntil) return goIntoHiding(floor, m, hide, exposed, now, isBlocked, act);
    }
    if (snuff && snuffCandles(floor, m, snuff, angry, now, act)) return true;
    if (flit && angry && flitAway(floor, m, flit, exposed, now, isBlocked, act)) return true;
    if (bolt && aimBolt(floor, m, bolt, angry, exposed, now, act)) return true;
    if (hurl && angry && hurlAt(floor, m, 'hurl', exposed, now, act)) return true;
    if (spores && hurlAt(floor, m, 'spores', exposed, now, act)) return true;
    if (shards && !isImprovising(m, now) && hurlAt(floor, m, 'shards', exposed, now, act)) return true;
    if (stomp && hurlAt(floor, m, 'stomp', exposed, now, act)) {
        m.stomped = m.angered && !m.stomped; // from half health on, one more right after it
        if (m.stomped) m.hurlAt = now + stomp.windup + stomp.again;
        return true;
    }
    if (larder && m.angered && raidPiles(floor, m, larder, exposed, now, isBlocked, act)) return true;
    if (frost && breatheFrost(floor, m, frost, now, act)) return true;
    if (bath && takeBath(floor, m, bath, exposed, now, isBlocked, act)) return true;
    if (charge && startCharge(floor, m, charge, angry, exposed, now, act)) return true;
    const target = slam && now >= (m.slamReadyAt ?? 0) && exposed.find((h) => canReach(dungeon, m, h));
    if (!target) return !!flood && !m.angered && waitBelow(floor, m, exposed, now, isBlocked, act);
    const dir = [target.i - m.i, target.j - m.j];
    m.facing = Math.atan2(...dir);
    m.slamReadyAt = now + (angry ? slam.angryCooldown : slam.cooldown) * pace(m);
    m.busyUntil = now + slam.windup + slam.recover;
    const partner = partnerOf(m, floor.monsters);
    if (partner) partner.slamReadyAt = Math.max(partner.slamReadyAt ?? 0, now + slam.windup + 1.2); // they take turns
    act({ type: 'slam', monster: m, hero: target, squares: slamSquares(dungeon, m, dir) });
    return true;
}

/**
 * Runs every monster on a floor for one frame.
 * - floor: { dungeon, monsters, isSafe(i, j), isMerchant(i, j), inArena(i, j), bossPost, stairs, webs,
 *   waters, platform, belts, spikes, bossRoom } (from inArena on for the floor's boss: whether a square is in its room,
 *   where it stands guard, where it may not hide, the squares it has webs on, as 'i,j', the floor's
 *   water (water.js), the squares no flood reaches, a Set of 'i,j', its belts (belts.js), its spike plates as 'i,j' and its room's index)
 * - heroes: [{ i, j, dead, sight }] where sight is how far monsters notice that hero (stealth
 *   shortens it), meat whether they carry some, and swings how many blows they have struck so far. Any extra fields are passed back unchanged in events.
 * - now: the floor's clock in seconds; dt: seconds since the last frame.
 */
export function runMonsters(floor, heroes, now, dt, act) {
    const { dungeon, monsters } = floor;
    const living = heroes.filter((h) => !h.dead);
    const exposed = living.filter((h) => !floor.isSafe(h.i, h.j)); // heroes in a safe room can't be reached
    const monsterAt = (i, j) => monsters.some((m) => !m.dead && !m.down && m.i === i && m.j === j); // one that is down can be stepped over
    const isBlocked = (i, j) => living.some((h) => h.i === i && h.j === j) || floor.isMerchant(i, j) || monsterAt(i, j) || floor.isSafe(i, j);

    for (const m of monsters) {
        if (m.dead) continue;
        if (m.type.regen && m.hp < m.type.maxHp) m.hp = Math.min(m.type.maxHp, m.hp + m.type.regen * dt);
        const boss = floor.inArena && movesOf(m);
        if (boss?.raise && watchPartner(floor, m, now, isBlocked, act)) continue;
        if (boss) watchArena(floor, m, living, now, act);
        if (boss) m.inDark = m.awake && inTheDark(m, monsters);
        if (boss?.hard && !boss.megaphone) m.hard = isHard(m, monsters, now);
        if (boss && m.awake && !m.down) m.hp = m.lastHp = Math.min(m.type.maxHp, m.hp + healingRate(m, floor.waters, now) * m.type.maxHp * dt);
        if (boss?.flood && m.awake && !m.returning && living.length) runFlood(floor, m, boss.flood, now, act);
        if (boss?.coffins && m.awake && !m.returning && living.length) runCoffins(floor, m, boss.coffins, now, isBlocked, act);
        if (boss && m.awake && !m.returning && living.length) {
            if (boss.belts) runBelts(floor, m, boss.belts, living, now, isBlocked, act);
            if (boss.steam) runVents(floor, m, boss, now, act);
            if (m.embers) runEmbers(m, exposed, now, act);
            if (boss.mold) runMold(floor, m, boss.mold, exposed, now, act);
            if (boss.larder) runLarder(floor, m, boss.larder, now, isBlocked, act);
            if (boss.mirror) runMirror(floor, m, boss, exposed, now, isBlocked, act);
            if (boss.wheel) runWheel(floor, m, boss.wheel, exposed, now, act);
            if (boss.cages) runCages(floor, m, boss.cages, now, isBlocked, act);
            if (boss.gaze) runGaze(floor, m, boss, exposed, now, act);
            if (boss.crew) runCrew(floor, m, boss.crew, now, isBlocked, act);
            if (boss.stomp) runCracks(m, boss.stomp, exposed, now, act);
            if (boss.megaphone) runUnion(floor, m, boss, exposed, now, isBlocked, act);
            if (boss.rules && runRules(floor, m, boss, exposed, now, act)) continue;
            if (boss.glare && runGlare(floor, m, boss.glare, exposed, now, isBlocked, act)) continue;
        }
        if (boss?.forge) runForges(floor, boss.forge, now, act);
        if ((!living.length && !m.returning) || now < m.busyUntil) continue;
        // The platform is out of bounds to the boss below it, until it loses its temper.
        const stays = m.type.rooted || (boss?.larder && !m.angered) || (boss?.mirror && !isImprovising(m, now)); // on its nest until it loses its temper, or moved only by its hero's steps
        let isShut = stays ? () => true : boss?.platform && boss.flood && !m.angered ? (i, j) => isBlocked(i, j) || floor.platform.has(`${i},${j}`) : isBlocked;
        const isWater = (i, j) => !!floor.waters?.isWater(i, j, now);
        const stranded = m.type.waterbound && !isWater(m.i, m.j);
        if (m.cracks?.length) isShut = (i, j) => isCracked(m, i, j) || isBlocked(i, j); // it knows what it has done to the floor
        if (m.type.waterbound) isShut = (i, j) => stranded || !isWater(i, j) || isBlocked(i, j);
        if (boss && bossTurn(floor, m, exposed, now, isShut, act, stays)) continue;

        if (now < (m.fleeUntil ?? 0)) {
            fleeStep(floor, m, nearest(m, living), now, isShut, act, isWater); // turned by prayer: run from the hero
            continue;
        }
        if (m.type.disguise && !m.revealed) {
            // A mimic lies still as a "treasure chest" until a hero comes next to it.
            if (living.some((h) => Math.max(Math.abs(m.i - h.i), Math.abs(m.j - h.j)) <= 1)) {
                if (revealMonster(m, now)) act({ type: 'reveal', monster: m });
            } else {
                m.busyUntil = now + 0.3;
            }
            continue;
        }
        if (m.type.shifts && strikeSet(floor, m, now, isBlocked, act)) continue;
        if (m.type.carries && carryCrumbs(floor, m, now, isBlocked, act)) continue;
        if (m.watching && !m.awake) {
            m.busyUntil = now + 0.3; // a spectator, until someone hurts it
            continue;
        }
        if (m.type.inert) {
            m.busyUntil = now + 1; // molds and blobs just sit there
            continue;
        }
        if (m.type.docile && !m.awake) {
            m.busyUntil = now + 0.3; // it pays no heed to heroes until it is hurt (which wakes it)
            continue;
        }
        if (m.awake) {
            const target = exposed.find((h) => canBreatheAt(dungeon, m, h, now));
            if (target) {
                const { breath } = m.type;
                m.breathReadyAt = now + breath.cooldown;
                m.busyUntil = now + m.type.windup + 0.6;
                m.facing = Math.atan2(target.i - m.i, target.j - m.j);
                act({ type: 'breath', monster: m, hero: target });
                continue;
            }
        }

        const tamer = m.type.hungry && monsters.find((o) => !o.dead && BOSSES[o.type.key]?.cages);
        const prey = tamer && preyOf(tamer, exposed);
        if (prey && prey === tamer) {
            maulBoss(floor, m, tamer, now, isBlocked, act);
            continue;
        }

        // Chase: an awake monster goes after the nearest exposed hero; a sleeping one wakes when it
        // sees one (the nearest it can see).
        const byDistance = prey ? [prey] : [...exposed].sort((a, b) => manhattan(m, a) - manhattan(m, b));
        const target = m.awake ? byDistance[0] : byDistance.find((h) => canSee(dungeon, m, h, h.sight)) ?? byDistance[0];
        const wasAwake = m.awake;
        const action = target ? monsterDecision(dungeon, m, target, isShut, target.sight) : { kind: 'wait' };
        if (!wasAwake && m.awake) act({ type: 'woke', monster: m });
        if (action.kind === 'attack' && m.type.noAttack) {
            m.busyUntil = now + 0.5; // a floating eye just stares
        } else if (action.kind === 'attack') {
            m.facing = Math.atan2(target.i - m.i, target.j - m.j);
            if (now < m.attackReadyAt) {
                m.busyUntil = now + 0.1;
            } else if (m.type.explodes) {
                m.busyUntil = now + 10; // a gas spore swells, then bursts on its own
                act({ type: 'swell', monster: m });
            } else {
                m.attackReadyAt = now + m.type.attackCooldown * pace(m);
                m.busyUntil = now + m.type.windup + 0.25;
                // No slam at someone its claws have just numbed.
                if (boss && m.type.paralyze) m.slamReadyAt = Math.max(m.slamReadyAt ?? 0, now + m.type.windup + m.type.paralyze + 0.4);
                act({ type: 'attack', monster: m, hero: target });
            }
        } else if (action.kind === 'move') {
            step(m, action.di, action.dj, now, act, false, isWater(m.i + action.di, m.j + action.dj));
        } else {
            const way = m.type.waterbound && m.awake && target ? swimStep(floor, m, target, now, isShut) : null;
            if (way) step(m, way[0], way[1], now, act, false, true);
            else m.busyUntil = now + 0.25;
        }
    }
}
