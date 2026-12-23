// The turns of the bosses of floors 22 to 24: the Eye in the Rafters and its gaze, the Demolition Crew
// and the floor it cracks, and the Whole Union, who take turns with the megaphone. monster-ai.js runs
// them, and bosses.js has their numbers. No three.js or DOM, so the browser and the shared dungeon's
// server play the same fight.
import { canReach, stepTowards } from './combat.js';
import { BOSSES, floodSquares, helpSquares, shuffleSquares } from './bosses.js';

const distance = (a, b) => Math.hypot(a.i - b.i, a.j - b.j);
const manhattan = (a, b) => Math.abs(a.i - b.i) + Math.abs(a.j - b.j);
const nearestTo = (at, all) => all.reduce((best, o) => (!best || manhattan(o, at) < manhattan(best, at) ? o : best), null);

// ---- The Eye in the Rafters ----

const FLAT_HALF = 0.42; // squares: half the side of the box a piece of scenery hides you behind

/** The scenery that still stands in the room. */
export const flatsUp = (monsters) => monsters.filter((o) => o.type.flat && !o.dead);

/** Whether the line between the middles of squares `from` and `to` is clear of the scenery in `flats`. */
export function inView(from, to, flats) {
    const d = [to.i - from.i, to.j - from.j];
    return !flats.some((flat) => {
        if ((flat.i === to.i && flat.j === to.j) || (flat.i === from.i && flat.j === from.j)) return false;
        // The part of the line, from 0 to 1, that is inside the box: none if it begins after it ends.
        let [begins, ends] = [0, 1];
        for (const [k, middle] of [[0, flat.i - from.i], [1, flat.j - from.j]]) {
            if (!d[k]) {
                if (Math.abs(middle) >= FLAT_HALF) return false;
                continue;
            }
            const [a, b] = [(middle - FLAT_HALF) / d[k], (middle + FLAT_HALF) / d[k]].sort((x, y) => x - y);
            begins = Math.max(begins, a);
            ends = Math.min(ends, b);
        }
        return begins < ends;
    });
}

/** Which way the eye looks at `now`, as a monster's facing. Its gaze is { angle, speed, at }: where it was then, and how it turns. */
export const gazeAngle = (boss, now) => (boss.gaze ? boss.gaze.angle + boss.gaze.speed * (now - boss.gaze.at) : boss.facing);

/** How far, in squares, the gaze reaches at `angle`: to the first piece of scenery, or the edge of the room. */
export function gazeReach(boss, angle, flats, inArena) {
    const STEP = 0.2;
    let reach = 0;
    for (; reach < 30; reach += STEP) {
        const [i, j] = [boss.i + Math.sin(angle) * (reach + STEP), boss.j + Math.cos(angle) * (reach + STEP)];
        if (!inArena(Math.round(i), Math.round(j)) || flats.some((o) => Math.max(Math.abs(o.i - i), Math.abs(o.j - j)) < FLAT_HALF)) break;
    }
    return reach;
}

const offAxis = (boss, at) => {
    const off = Math.atan2(at.i - boss.i, at.j - boss.j) - boss.facing;
    return Math.abs(Math.atan2(Math.sin(off), Math.cos(off)));
};

/** Whether the eye sees a blow from square `from` coming, and shuts its lid on it: all of them while it gathers a stare, none right after. */
export const seesBlow = (boss, from) => !!boss.staring || (!!boss.gaze && !!from && offAxis(boss, from) <= BOSSES[boss.type.key].gaze.lid);

/** Turns the gaze, and catches whoever is in it for more than a moment. */
export function runGaze(floor, m, { gaze, stare }, exposed, now, act) {
    const near = exposed.filter((h) => floor.inArena(h.i, h.j));
    m.stareAt ??= now + stare.first;
    if (now >= m.stareAt && near.length) {
        m.facing = gazeAngle(m, now);
        m.gaze = undefined;
        m.staring = true; // settleMarked ends it
        m.busyUntil = m.gazeAt = now + stare.windup + stare.stun;
        m.stareAt = m.gazeAt + (m.angered ? stare.angryEvery : stare.every);
        const flats = flatsUp(floor.monsters);
        const squares = floodSquares(floor.dungeon, floor.dungeon.rooms[floor.bossRoom], floor.inArena).filter((q) => (q.i !== m.i || q.j !== m.j) && inView(m, q, flats));
        act({ type: 'marked', monster: m, what: 'stare', squares });
        return;
    }
    if (now < (m.gazeAt ?? 0)) return;
    if (!m.gaze || now >= m.turnAt) {
        const way = m.gaze ? -Math.sign(m.gaze.speed) : Math.random() < 0.5 ? 1 : -1;
        m.gaze = { angle: gazeAngle(m, now), speed: way * (m.angered ? gaze.angrySpeed : gaze.speed), at: now };
        m.turnAt = now + gaze.turns[0] + Math.random() * (gaze.turns[1] - gaze.turns[0]);
        act({ type: 'gaze', monster: m });
    }
    m.facing = gazeAngle(m, now);
    const flats = flatsUp(floor.monsters);
    const eyed = (m.eyed ??= new Map()); // a hero's id -> since when it has had them in its gaze
    for (const h of near) {
        if (offAxis(m, h) > gaze.half || !inView(m, h, flats)) {
            eyed.delete(h.id);
            continue;
        }
        if (!eyed.has(h.id)) eyed.set(h.id, now);
        if (now < eyed.get(h.id) + gaze.catches) continue;
        eyed.set(h.id, now + gaze.spares);
        act({ type: 'gazed', monster: m, hero: h });
    }
}

/** Stagehands turn up while there is scenery to strike, and what a dead one carried stands where it fell. */
export function runCrew(floor, m, crew, now, isBlocked, act) {
    const hands = floor.monsters.filter((o) => o.type.shifts);
    for (const o of hands) {
        if (!o.dead || !o.laden) continue;
        o.laden = false;
        const squares = isBlocked(o.i, o.j) ? helpSquares(floor.dungeon, o, 1, isBlocked) : [{ i: o.i, j: o.j }];
        if (squares.length) act({ type: 'raise', monster: m, squares, kind: 'sceneryFlat' });
    }
    if (!m.angered) return;
    m.crewAt ??= now + crew.first;
    if (now < m.crewAt || hands.filter((o) => !o.dead).length >= crew.most) return;
    m.crewAt = now + crew.every;
    const doors = shuffleSquares(floor.dungeon, floor.bossPost ?? m, floor.inArena, isBlocked, Infinity).sort((a, b) => distance(b, m) - distance(a, m));
    if (doors.length) act({ type: 'raise', monster: m, squares: [doors[0]], kind: crew.type });
}

/** A stagehand fetches a piece of scenery and carries it off. Returns false when there is none to spare: then it fights. */
export function strikeSet(floor, m, now, isBlocked, act) {
    const boss = floor.monsters.find((o) => !o.dead && BOSSES[o.type.key]?.crew);
    if (!boss) return false;
    const { crew } = BOSSES[boss.type.key];
    if (m.laden) {
        // Off with it, to the side of the room farthest from the eye.
        m.exit ??= shuffleSquares(floor.dungeon, floor.bossPost ?? boss, floor.inArena, isBlocked, Infinity).sort((a, b) => distance(b, boss) - distance(a, boss))[0];
        const way = m.exit && manhattan(m, m.exit) && stepTowards(floor.dungeon, m, m.exit, isBlocked);
        if (way) return walk(m, way, now, act);
        Object.assign(m, { laden: false, dead: true });
        act({ type: 'offstage', monster: m });
        return true;
    }
    const flats = flatsUp(floor.monsters);
    const spare = flats.length - floor.monsters.filter((o) => o.type.shifts && o !== m && !o.dead && !o.laden).length > crew.leaves;
    const flat = spare && nearestTo(m, flats);
    if (!flat) return false;
    if (canReach(floor.dungeon, m, flat)) {
        m.facing = Math.atan2(flat.i - m.i, flat.j - m.j);
        m.busyUntil = now + crew.load;
        m.laden = flat.dead = true;
        act({ type: 'haul', monster: m, flat });
        return true;
    }
    const way = stepTowards(floor.dungeon, m, flat, isBlocked);
    if (way) return walk(m, way, now, act);
    m.busyUntil = now + 0.3;
    return true;
}

function walk(m, [di, dj], now, act) {
    m.i += di;
    m.j += dj;
    m.facing = Math.atan2(di, dj);
    m.busyUntil = now + m.type.stepSeconds;
    act({ type: 'step', monster: m, di, dj, fleeing: false });
    return true;
}

// ---- The Demolition Crew ----

/** Whether the floor of square (i, j) is cracked. */
export const isCracked = (boss, i, j) => !!boss?.cracks?.includes(`${i},${j}`);

/** Cracks the floor of `squares`. */
export function crackFloor(boss, squares, now) {
    const { lasts } = BOSSES[boss.type.key].stomp;
    boss.crackEnds ??= new Map();
    for (const { i, j } of squares) boss.crackEnds.set(`${i},${j}`, now + lasts);
    boss.cracks = [...boss.crackEnds.keys()];
}

/** Something went through the floor at (i, j): somebody boards it over. */
export function boardOver(boss, i, j) {
    if (!boss.crackEnds) return;
    boss.crackEnds.delete(`${i},${j}`);
    boss.cracks = [...boss.crackEnds.keys()];
}

/** Old cracks are mended, and the floor gives way under whoever lingers on a cracked square. */
export function runCracks(m, stomp, exposed, now, act) {
    if (!m.crackEnds) return;
    for (const [square, ends] of m.crackEnds) if (now >= ends) m.crackEnds.delete(square);
    const stood = (m.stood ??= new Map()); // a hero's id -> the cracked square they are on, and since when
    for (const h of exposed) {
        const square = `${h.i},${h.j}`;
        if (!m.crackEnds.has(square)) {
            stood.delete(h.id);
            continue;
        }
        if (stood.get(h.id)?.square !== square) stood.set(h.id, { square, since: now });
        if (now < stood.get(h.id).since + stomp.gives) continue;
        stood.delete(h.id);
        m.crackEnds.delete(square);
        act({ type: 'gaveway', monster: m, hero: h, square });
    }
    m.cracks = [...m.crackEnds.keys()];
    const shown = m.cracks.join(' ');
    if (shown === (m.cracksShown ?? '')) return;
    m.cracksShown = shown;
    act({ type: 'cracks', monster: m });
}

// ---- The Whole Union ----

/** The president an officer of the union answers to, or null. */
export const presidentOf = (officer, monsters) => (officer.type.officer && monsters.find((o) => !o.dead && BOSSES[o.type.key]?.megaphone)) || null;

/** The union's president (`boss`) and officers that are in the room. */
export const unionOf = (boss, monsters) => [boss, ...monsters.filter((o) => o.type.officer && !o.dead)];

/** Whether `m`, of the union of `boss`, can be hurt at `now`: it has the megaphone, or they are all on strike. */
export const hasTheFloor = (boss, m, now) => (boss.holder ?? boss.id) === m.id || now < (boss.strikeUntil ?? 0);

/** Brings the officers in, hands the megaphone around, calls the strike, and lets whoever holds it shout. */
export function runUnion(floor, m, { megaphone, squeal }, exposed, now, isBlocked, act) {
    const missing = megaphone.officers.find((key) => !floor.monsters.some((o) => o.type.key === key && !o.dead));
    if (missing) {
        const squares = helpSquares(floor.dungeon, m, 1, (i, j) => isBlocked(i, j) || !floor.inArena(i, j));
        if (squares.length) act({ type: 'raise', monster: m, squares, kind: missing });
    }
    const all = unionOf(m, floor.monsters);
    if (m.angered && !m.struck) {
        m.struck = true;
        m.strikeUntil = now + megaphone.strike;
        for (const o of all) Object.assign(o, { busyUntil: m.strikeUntil, openUntil: m.strikeUntil });
        m.passAt = m.strikeUntil;
        act({ type: 'strike', monster: m });
    }
    for (const o of all) o.hard = !hasTheFloor(m, o, now);
    if (now < (m.strikeUntil ?? 0)) return;
    if (m.wasStruck !== m.struck) {
        m.wasStruck = m.struck;
        act({ type: 'backtowork', monster: m });
    }
    m.passAt ??= now + megaphone.every;
    if (now >= m.passAt && all.length > 1) {
        const others = all.filter((o) => o.id !== (m.holder ?? m.id));
        m.holder = others[Math.floor(Math.random() * others.length)].id;
        m.passAt = now + (m.angered ? megaphone.angryEvery : megaphone.every);
        m.squealAt = now + squeal.after;
        act({ type: 'passed', monster: m, holder: m.holder });
    }
    m.squealAt ??= now + squeal.after;
    const holder = all.find((o) => o.id === (m.holder ?? m.id));
    if (now < m.squealAt || !holder || now < holder.busyUntil || !exposed.some((h) => distance(h, holder) < 3)) return;
    m.squealAt = Infinity; // once each time it is passed
    holder.busyUntil = now + squeal.windup + 0.7;
    const squares = floodSquares(floor.dungeon, floor.dungeon.rooms[floor.bossRoom], floor.inArena)
        .filter(({ i, j }) => Math.max(Math.abs(i - holder.i), Math.abs(j - holder.j)) === 1);
    act({ type: 'marked', monster: m, what: 'squeal', squares });
}

/** isSlippery(i, j) for a charge of `boss` (bosses.js runCharge): ice, or the floor it has cracked itself. */
export const footing = (boss, waters, now) => (i, j) => (BOSSES[boss.type.key].stomp ? isCracked(boss, i, j) : waters.stateAt(i, j, now) === 'ice');
