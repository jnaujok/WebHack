// The turns of the bosses of floors 19 to 21: the Understudy, who copies your steps, the Croupier and
// his wheel, and the Ringmaster and his beasts. monster-ai.js runs them, and bosses.js has their
// numbers. No three.js or DOM, so the browser and the shared dungeon's server play the same fight.
import { canMove } from './dungeon.js';
import { canReach, stepTowards } from './combat.js';
import { BOSSES, chargeCost, floodSquares, helpSquares, shuffleSquares } from './bosses.js';

const manhattan = (a, b) => Math.abs(a.i - b.i) + Math.abs(a.j - b.j);
const nearestTo = (at, all) => all.reduce((best, o) => (!best || manhattan(o, at) < manhattan(best, at) ? o : best), null);

// ---- The Understudy ----

const SPIKES_APART = 2; // squares between two spike plates, where the room allows

/** Where the spike plates go in the boss's room: `count` squares ('i,j'), none beside its post or on the stairs. */
export function planSpikes(dungeon, plan, inArena, random) {
    const { count } = BOSSES.understudy.spikes;
    const taken = (i, j) => (i === plan.stairs.i && j === plan.stairs.j) || manhattan({ i, j }, plan.bossPost) <= 1;
    const free = shuffleSquares(dungeon, plan.bossPost, inArena, taken, Infinity, random);
    const chosen = [];
    for (const apart of [SPIKES_APART, 1]) {
        for (const q of free) if (chosen.length < count && !chosen.includes(q) && chosen.every((o) => manhattan(o, q) >= apart)) chosen.push(q);
    }
    return chosen.map(({ i, j }) => `${i},${j}`);
}

/** Whether the spikes on square 'i,j' are up. Whoever steps on them bends them flat for a while. */
export const spikesUp = (boss, square, now) => now >= (boss?.bent?.[square] ?? 0);

/** Whether the Understudy has stopped copying for the moment. */
export const isImprovising = (boss, now) => now < (boss.improvUntil ?? 0);

/** One of its reflection's steps for a hero's step [di, dj]: left is right, and up is still up. */
export const reflected = ([di, dj]) => [-di || 0, dj];

const idOf = (hero) => hero.id ?? 0; // a hero on their own has none

/** Copies the steps of one hero, and sees who stands on the spikes. */
export function runMirror(floor, m, { mirror, spikes }, exposed, now, isBlocked, act) {
    const plates = floor.spikes ?? [];
    const tread = (at, who) => {
        const square = `${at.i},${at.j}`;
        if (!plates.includes(square) || !spikesUp(m, square, now)) return;
        (m.bent ??= {})[square] = now + spikes.resets;
        if (who === m) {
            chargeCost(m, spikes.cost);
            Object.assign(m, { openUntil: now + spikes.stun, busyUntil: now + spikes.stun, softUntil: now + spikes.stun, improvUntil: 0 });
        }
        act({ type: 'pricked', monster: m, hero: who === m ? null : who, square });
    };

    const near = exposed.filter((h) => floor.inArena(h.i, h.j));
    let star = near.find((h) => idOf(h) === m.copies);
    if (!star && near.length) {
        star = nearestTo(m, near);
        m.copies = idOf(star);
        m.saw = null;
        act({ type: 'copies', monster: m, hero: star });
    }
    if (m.angered) {
        m.improvAt ??= now + 1;
        if (now >= m.improvAt && now >= (m.softUntil ?? 0)) {
            m.improvUntil = m.softUntil = now + mirror.holds;
            m.improvAt = m.improvUntil + mirror.every;
            act({ type: 'improvises', monster: m });
        }
    }
    const saw = m.saw;
    m.saw = star ? { i: star.i, j: star.j } : null;
    if (saw && star && !isImprovising(m, now) && now >= (m.openUntil ?? 0) && manhattan(saw, star) === 1) {
        const [di, dj] = reflected([star.i - saw.i, star.j - saw.j]);
        const to = { i: m.i + di, j: m.j + dj };
        m.facing = Math.atan2(di, dj);
        if (canMove(floor.dungeon, m.i, m.j, di, dj) && floor.inArena(to.i, to.j) && !isBlocked(to.i, to.j)) {
            Object.assign(m, to);
            act({ type: 'step', monster: m, di, dj, fleeing: false });
        }
    }
    tread(m, m);
    for (const hero of near) tread(hero, hero);
}

// ---- The Croupier ----

export const FELT = ['red', 'black', 'gold'];

/** The color of square (i, j) on the Croupier's floor. No two squares side by side are the same. */
export const feltColor = (i, j) => FELT[(i + j) % FELT.length];

/** Spins the wheel now and then: the color under his own feet wins, and every other square goes up. */
export function runWheel(floor, m, wheel, exposed, now, act) {
    const spin = m.wheel;
    if (!spin) {
        m.wheelAt ??= now + wheel.first;
        if (now < m.wheelAt || now < m.busyUntil || !exposed.some((h) => floor.inArena(h.i, h.j))) return;
        m.lead = Math.min(wheel.latest, m.angered ? (m.lead ?? wheel.lead) + wheel.later : wheel.lead);
        m.wheel = { callAt: now + m.lead, until: now + wheel.spins };
        m.wheelAt = m.wheel.until + (m.angered ? wheel.angryEvery : wheel.every);
        m.busyUntil = m.wheel.until + 0.5;
        act({ type: 'wheel', monster: m });
        return;
    }
    if (!spin.color && now >= spin.callAt) {
        spin.color = feltColor(m.i, m.j);
        act({ type: 'called', monster: m, color: spin.color, seconds: spin.until - now, squares: losingSquares(floor, spin.color) });
    }
    if (now < spin.until) return;
    m.wheel = undefined;
    const burnt = feltColor(m.i, m.j) !== spin.color;
    if (burnt) {
        chargeCost(m, wheel.cost);
        m.openUntil = m.busyUntil = now + wheel.stun;
        m.softUntil = now + wheel.soft;
    }
    act({ type: 'payout', monster: m, burnt, squares: losingSquares(floor, spin.color) });
}

const losingSquares = (floor, color) => floodSquares(floor.dungeon, floor.dungeon.rooms[floor.bossRoom], floor.inArena).filter(({ i, j }) => feltColor(i, j) !== color);

/** A blow from `from` knocks him back a square while his wheel turns, or aside if he can't go back. isBlocked(i, j) says where he can't go. Returns whether it did. */
export function shove(boss, from, dungeon, isBlocked) {
    if (!boss.wheel || !from) return false;
    const [x, y] = [boss.i - from.i, boss.j - from.j];
    if (!x && !y) return false;
    const [di, dj] = Math.abs(x) >= Math.abs(y) ? [Math.sign(x), 0] : [0, Math.sign(y)];
    const way = [[di, dj], [dj, di], [-dj, -di]].find(([a, b]) => canMove(dungeon, boss.i, boss.j, a, b) && !isBlocked(boss.i + a, boss.j + b));
    if (!way) return false;
    boss.i += way[0];
    boss.j += way[1];
    return true;
}

// ---- The Ringmaster ----

/** Lets the beasts out, and hangs new meat on the cages. */
export function runCages(floor, m, cages, now, isBlocked, act) {
    const all = floor.monsters.filter((o) => o.type.cage && !o.dead);
    for (const cage of all) {
        if (!cage.shut) continue;
        cage.refillAt ??= now + cages.refills;
        if (now < cage.refillAt) continue;
        Object.assign(cage, { shut: false, refillAt: undefined });
        act({ type: 'opened', monster: cage });
    }
    if (m.meat && now >= m.meat.until) {
        m.meat = undefined;
        act({ type: 'eaten', monster: m });
    }
    m.cageAt ??= now + cages.first;
    if (m.angered && !m.emptied) Object.assign(m, { emptied: true, cageAt: now });
    const out = floor.monsters.filter((o) => o.type.hungry && !o.dead).length;
    if (now < m.cageAt || !all.length || out >= (m.angered ? cages.angryMost : cages.most)) return;
    m.sent = (m.sent ?? 0) + 1;
    m.cageAt = now + (m.angered && m.sent <= cages.angryMost ? 0.4 : cages.every);
    const squares = helpSquares(floor.dungeon, all[m.sent % all.length], 1, (i, j) => isBlocked(i, j) || !floor.inArena(i, j));
    if (squares.length) act({ type: 'raise', monster: m, squares, kind: cages.types[m.sent % cages.types.length] });
}

/** Drops a haunch of meat in front of a hero at `cell` facing `dir`, or at their feet. Returns where it lies. */
export function dropMeat(boss, cell, [di, dj], dungeon, inArena, now) {
    const ahead = canMove(dungeon, cell.i, cell.j, di, dj) && inArena(cell.i + di, cell.j + dj);
    const at = ahead ? { i: cell.i + di, j: cell.j + dj } : { i: cell.i, j: cell.j };
    boss.meat = { ...at, until: now + BOSSES[boss.type.key].cages.lasts };
    return at;
}

/**
 * What a hungry beast is after: { prey: a hero, or the boss when he stands nearest to the meat }.
 * Without meat on the floor that is whoever carries some, or (null) the nearest hero as usual.
 */
export function preyOf(boss, exposed) {
    if (!boss) return null;
    if (boss.meat) return nearestTo(boss.meat, [boss, ...exposed]);
    return nearestTo(boss, exposed.filter((h) => h.meat));
}

/** A beast goes for the Ringmaster himself. Always takes its turn. */
export function maulBoss(floor, beast, boss, now, isBlocked, act) {
    const { cages } = BOSSES[boss.type.key];
    if (canReach(floor.dungeon, beast, boss)) {
        beast.facing = Math.atan2(boss.i - beast.i, boss.j - beast.j);
        beast.busyUntil = now + 0.3;
        if (now < (beast.biteAt ?? 0)) return;
        beast.biteAt = now + cages.bites;
        chargeCost(boss, cages.cost);
        boss.softUntil = now + cages.soft;
        boss.busyUntil = Math.max(boss.busyUntil, now + cages.holds);
        act({ type: 'maul', monster: beast, boss });
        return;
    }
    const way = stepTowards(floor.dungeon, beast, boss, isBlocked);
    beast.busyUntil = now + (way ? beast.type.stepSeconds : 0.3);
    if (!way) return;
    beast.i += way[0];
    beast.j += way[1];
    beast.facing = Math.atan2(...way);
    act({ type: 'step', monster: beast, di: way[0], dj: way[1], fleeing: false });
}
