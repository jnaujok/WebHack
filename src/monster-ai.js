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
//   { type: 'calmed', monster }                   every hero left: it is home, healed and asleep
// Several heroes can share a floor: each monster goes after the nearest one it may reach.
import { canMove } from './dungeon.js';
import { canSee, canReach, stepTowards, monsterDecision } from './combat.js';
import { BOSSES, CALM_SECONDS, slamSquares, helpSquares } from './bosses.js';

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
function fleeStep(floor, monster, hero, now, isBlocked, act) {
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
    step(monster, best.di, best.dj, now, act, true);
}

function step(monster, di, dj, now, act, fleeing = false) {
    monster.i += di;
    monster.j += dj;
    monster.facing = Math.atan2(di, dj);
    monster.busyUntil = now + monster.type.stepSeconds;
    act({ type: 'step', monster, di, dj, fleeing });
}

// Keeps track of whether anyone is still fighting the boss: with every hero out of its arena for
// CALM_SECONDS it turns for home, unless it is hurt again or someone comes back.
function watchArena(floor, m, living, now, act) {
    const hurt = m.hp < (m.lastHp ?? m.hp);
    m.lastHp = m.hp;
    if (!m.awake) {
        m.entered = m.returning = false;
        m.leftAt = null;
        return;
    }
    if (!m.entered) {
        m.entered = true;
        act({ type: 'entrance', monster: m });
    }
    if (hurt || m.leftAt === null || m.leftAt === undefined || living.some((h) => floor.inArena(h.i, h.j))) {
        m.leftAt = now;
        m.returning = false;
    } else if (now - m.leftAt >= CALM_SECONDS) {
        m.returning = true;
    }
}

// The boss's own moves. Returns true when it has taken its turn.
function bossTurn(floor, m, exposed, now, isBlocked, act) {
    if (!m.awake) return false;
    const { dungeon } = floor;
    const { slam, calls } = BOSSES[m.type.key];
    if (m.returning) {
        const home = floor.bossPost ?? m;
        const atHome = m.i === home.i && m.j === home.j;
        const way = atHome || isBlocked(home.i, home.j) ? null : stepTowards(dungeon, m, home, isBlocked);
        if (way) {
            step(m, way[0], way[1], now, act);
        } else { // home, or as near as it can get
            Object.assign(m, { awake: false, returning: false, entered: false, leftAt: null, hp: m.type.maxHp, lastHp: m.type.maxHp });
            m.busyUntil = now + 1;
            act({ type: 'calmed', monster: m });
        }
        return true;
    }
    const angry = m.hp <= m.type.maxHp / 2;
    if (calls && angry && !m.called) {
        m.called = true; // once per floor, even if it calms down and heals
        m.busyUntil = now + 1.2;
        act({ type: 'call', monster: m, squares: helpSquares(dungeon, m, calls.count, isBlocked) });
        return true;
    }
    const target = slam && now >= (m.slamReadyAt ?? 0) && exposed.find((h) => canReach(dungeon, m, h));
    if (!target) return false;
    const dir = [target.i - m.i, target.j - m.j];
    m.facing = Math.atan2(...dir);
    m.slamReadyAt = now + (angry ? slam.angryCooldown : slam.cooldown);
    m.busyUntil = now + slam.windup + slam.recover;
    act({ type: 'slam', monster: m, hero: target, squares: slamSquares(dungeon, m, dir) });
    return true;
}

/**
 * Runs every monster on a floor for one frame.
 * - floor: { dungeon, monsters, isSafe(i, j), isMerchant(i, j), inArena(i, j), bossPost } (the last two for
 *   the floor's boss: whether a square is in its room, and where it stands guard)
 * - heroes: [{ i, j, dead, sight }] where sight is how far monsters notice that hero (stealth
 *   shortens it). Any extra fields are passed back unchanged in events.
 * - now: the floor's clock in seconds; dt: seconds since the last frame.
 */
export function runMonsters(floor, heroes, now, dt, act) {
    const { dungeon, monsters } = floor;
    const living = heroes.filter((h) => !h.dead);
    const exposed = living.filter((h) => !floor.isSafe(h.i, h.j)); // heroes in a safe room can't be reached
    const monsterAt = (i, j) => monsters.some((m) => !m.dead && m.i === i && m.j === j);
    const isBlocked = (i, j) => living.some((h) => h.i === i && h.j === j) || floor.isMerchant(i, j) || monsterAt(i, j) || floor.isSafe(i, j);

    for (const m of monsters) {
        if (m.dead) continue;
        if (m.type.regen && m.hp < m.type.maxHp) m.hp = Math.min(m.type.maxHp, m.hp + m.type.regen * dt);
        const boss = floor.inArena && BOSSES[m.type.key];
        if (boss) watchArena(floor, m, living, now, act);
        if ((!living.length && !m.returning) || now < m.busyUntil) continue;
        if (boss && bossTurn(floor, m, exposed, now, isBlocked, act)) continue;

        if (now < (m.fleeUntil ?? 0)) {
            fleeStep(floor, m, nearest(m, living), now, isBlocked, act); // turned by prayer: run from the hero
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

        // Chase: an awake monster goes after the nearest exposed hero; a sleeping one wakes when it
        // sees one (the nearest it can see).
        const byDistance = [...exposed].sort((a, b) => manhattan(m, a) - manhattan(m, b));
        const target = m.awake ? byDistance[0] : byDistance.find((h) => canSee(dungeon, m, h, h.sight)) ?? byDistance[0];
        const wasAwake = m.awake;
        const action = target ? monsterDecision(dungeon, m, target, isBlocked, target.sight) : { kind: 'wait' };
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
                m.attackReadyAt = now + m.type.attackCooldown;
                m.busyUntil = now + m.type.windup + 0.25;
                act({ type: 'attack', monster: m, hero: target });
            }
        } else if (action.kind === 'move') {
            step(m, action.di, action.dj, now, act);
        } else {
            m.busyUntil = now + 0.25;
        }
    }
}
