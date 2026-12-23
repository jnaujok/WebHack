// Standing water on a floor: the sunken pools of flooded rooms and the puddles on cave floors.
// Water soaks whoever stands in it, carries a Shock to everyone in the same pool, freezes under
// frost (a cold breath or frost bolt) and boils away under fire. No three.js or DOM, so the
// browser and the shared dungeon's server keep the same rules from the same floor plan.
import { canMove } from './dungeon.js';

export const WET_SECONDS = 10; // how long you stay wet after stepping out of the water
export const ICE_SECONDS = 25; // how long frozen water stays ice
export const DRY_SECONDS = 40; // how long boiled-off water takes to seep back
export const DRAINED_SECONDS = 3600; // a drained pool stays empty: longer than any floor lasts
export const FROZEN_FEET_SECONDS = 1.5; // standing in water as it freezes holds you this long
export const SHOCK_STUN_SECONDS = 1.2; // a shock locks up anyone wet this long

const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const key = (i, j) => `${i},${j}`;

/** The squares of a floor plan that hold water: its pools and the squares with a puddle. */
export function waterSquares(plan) {
    const squares = new Set((plan.decor?.pools ?? []).map(([i, j]) => key(i, j)));
    for (const placed of plan.decor?.props ?? []) if (placed.piece === 'puddle') squares.add(key(placed.i, placed.j));
    return squares;
}

/** Whether `creature` ({ wetUntil }) is still wet at `now`. */
export const isWet = (creature, now) => now < (creature?.wetUntil ?? 0);

/**
 * The squares from `from` to `to` (both on one row or column), not counting `from`. Empty if
 * they are not lined up.
 */
export function lineSquares(from, to) {
    if (from.i !== to.i && from.j !== to.j) return [];
    const di = Math.sign(to.i - from.i);
    const dj = Math.sign(to.j - from.j);
    const squares = [];
    for (let i = from.i + di, j = from.j + dj, n = 0; n < 64; i += di, j += dj, n++) {
        squares.push([i, j]);
        if (i === to.i && j === to.j) break;
    }
    return squares;
}

/**
 * The water of one floor and what has been done to it. A square is 'water', 'ice' or 'dry'
 * (boiled off for a while, or drained), or null when it holds no water. Changes wear off by
 * themselves, and so does a flood, which puts water on squares that had none.
 */
export class Waters {
    constructor(dungeon, plan) {
        this.dungeon = dungeon;
        this.squares = waterSquares(plan);
        this.changes = new Map(); // "i,j" -> { state: 'ice' | 'dry', until }
        this.floods = new Map(); // "i,j" -> when the flood water there runs off
    }

    /** Whether (i, j) holds water at `now`, in whatever state: its own, or a flood's. */
    holdsWater(k, now) {
        return this.squares.has(k) || now < (this.floods.get(k) ?? 0);
    }

    stateAt(i, j, now) {
        const k = key(i, j);
        if (!this.holdsWater(k, now)) return null;
        const change = this.changes.get(k);
        return change && now < change.until ? change.state : 'water';
    }

    isWater(i, j, now) {
        return this.stateAt(i, j, now) === 'water';
    }

    /** The squares joined to (i, j) through neighbouring squares in the same state, (i, j) first. */
    pool(i, j, now) {
        const state = this.stateAt(i, j, now);
        if (!state) return [];
        const seen = new Set([key(i, j)]);
        const found = [[i, j]];
        for (let n = 0; n < found.length; n++) {
            const [a, b] = found[n];
            for (const [di, dj] of NEIGHBOURS) {
                const k = key(a + di, b + dj);
                if (seen.has(k) || this.stateAt(a + di, b + dj, now) !== state || !canMove(this.dungeon, a, b, di, dj)) continue;
                seen.add(k);
                found.push([a + di, b + dj]);
            }
        }
        return found;
    }

    /**
     * Frost reaches `squares`: the water there freezes, and the cold runs through the rest of each
     * pool it touches. Returns the changes: [[i, j, state, seconds]].
     */
    freeze(squares, now) {
        const changed = [];
        for (const [i, j] of squares) {
            if (!this.isWater(i, j, now)) continue;
            for (const [a, b] of this.pool(i, j, now)) {
                this.changes.set(key(a, b), { state: 'ice', until: now + ICE_SECONDS });
                changed.push([a, b, 'ice', ICE_SECONDS]);
            }
        }
        return changed;
    }

    /**
     * Fire reaches `squares`: water there boils away for a while (only that square, so fire can cut
     * a pool in two) and ice melts back into water. Returns the changes: [[i, j, state, seconds]].
     */
    heat(squares, now) {
        const changed = [];
        for (const [i, j] of squares) {
            const state = this.stateAt(i, j, now);
            if (state === 'water') {
                this.changes.set(key(i, j), { state: 'dry', until: now + DRY_SECONDS });
                changed.push([i, j, 'dry', DRY_SECONDS]);
            } else if (state === 'ice') {
                this.changes.delete(key(i, j));
                changed.push([i, j, 'water', 0]);
            }
        }
        return changed;
    }

    /** The squares that are open water at `now` and pass `isWanted(i, j)`: [[i, j]]. */
    openWater(now, isWanted = () => true) {
        return [...new Set([...this.squares, ...this.floods.keys()])].map((k) => k.split(',').map(Number))
            .filter(([i, j]) => this.isWater(i, j, now) && isWanted(i, j));
    }

    /** Lets the water out of `squares` for good. Returns the changes: [[i, j, state, seconds]]. */
    drain(squares, now) {
        for (const [i, j] of squares) this.changes.set(key(i, j), { state: 'dry', until: now + DRAINED_SECONDS, drained: true });
        return squares.map(([i, j]) => [i, j, 'dry', DRAINED_SECONDS]);
    }

    isDrained(i, j) {
        return this.changes.get(key(i, j))?.drained ?? false;
    }

    /** Undoes whatever was done to the water of `squares`: ice melts and pools fill. Returns the changes. */
    refill(squares) {
        return squares.filter(([i, j]) => this.changes.delete(key(i, j))).map(([i, j]) => [i, j, 'water', 0]);
    }

    /** Water stands on `squares` ([[i, j]]) for `seconds`. */
    flood(squares, seconds, now) {
        for (const [i, j] of squares) this.floods.set(key(i, j), now + seconds);
    }

    /** Takes changes made elsewhere (the shared dungeon's server): [[i, j, state, seconds]]. */
    apply(changes, now) {
        for (const [i, j, state, seconds] of changes) {
            if (state === 'flood') this.flood([[i, j]], seconds, now);
            if (!this.holdsWater(key(i, j), now)) continue;
            if (state === 'water' || !(seconds > 0)) this.changes.delete(key(i, j));
            else if (state === 'ice' || state === 'dry') this.changes.set(key(i, j), { state, until: now + Math.min(seconds, DRAINED_SECONDS) });
        }
    }

    /** Every change still in force, as apply() takes them (for a player arriving on the floor). */
    snapshot(now) {
        const list = [];
        for (const [k, until] of this.floods) if (until > now) list.push([...k.split(',').map(Number), 'flood', until - now]);
        for (const [k, { state, until }] of this.changes) {
            if (until <= now) continue;
            const [i, j] = k.split(',').map(Number);
            list.push([i, j, state, until - now]);
        }
        return list;
    }

    /** Anyone (`creature`: { wetUntil }) standing in water at (i, j) is soaked. True if they were dry before. */
    soak(creature, i, j, now) {
        if (!this.isWater(i, j, now)) return false;
        const was = isWet(creature, now);
        creature.wetUntil = now + WET_SECONDS;
        return !was;
    }

    /**
     * Where a Shock cast from `from` along (di, dj) strikes: it runs up to `range` squares and stops
     * at the first creature (`creatureAt(i, j)`) or the first water. The caster's own square is
     * skipped. Returns { i, j, creature } or null if nothing was in reach.
     */
    shockStrike(from, [di, dj], range, creatureAt, now) {
        let { i, j } = from;
        for (let n = 0; n < range; n++) {
            if (!canMove(this.dungeon, i, j, di, dj)) return null;
            i += di;
            j += dj;
            const creature = creatureAt(i, j);
            if (creature || this.isWater(i, j, now)) return { i, j, creature: creature ?? null };
        }
        return null;
    }

    /**
     * Who a Shock that struck square (i, j) reaches: if the square is water, everyone standing in
     * the same pool (from `creatures`, each { i, j }); otherwise only `struck` (if any). Returns
     * { squares: [[i, j]] the electricity ran through, victims }.
     */
    conduct(i, j, struck, creatures, now) {
        if (!this.isWater(i, j, now)) return { squares: [], victims: struck ? [struck] : [] };
        const squares = this.pool(i, j, now);
        const inPool = new Set(squares.map(([a, b]) => key(a, b)));
        const victims = creatures.filter((c) => inPool.has(key(c.i, c.j)));
        if (struck && !victims.includes(struck)) victims.unshift(struck);
        return { squares, victims };
    }
}
