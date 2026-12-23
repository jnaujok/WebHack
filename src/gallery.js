// Which monsters the Rogues' Gallery (gallery-page.js) shows, and under which floor. Worked out from
// the game's own tables, so a new monster or boss turns up there by itself. Pure (no three.js).
import { BANDS, LOOP } from './depth-bands.js';
import { MONSTER_TYPES, livesOn, spawnDepths, scaleMonsterType } from './combat.js';
import { BOSSES, bossKeyFor } from './bosses.js';
import { LAST_NEW_BOSS } from './reruns.js';

/** The floors each boss and its helpers fight on: Map of monster key -> { min, max, boss }. */
function bossFloors() {
    const found = new Map();
    for (let depth = 1; depth <= LAST_NEW_BOSS; depth++) {
        const boss = bossKeyFor(depth);
        const { partner, crowd, calls, coffins, larder, cages, crew, megaphone, rounds = [] } = BOSSES[boss];
        for (const key of [boss, partner, crowd?.type, calls?.type, coffins?.type, larder?.type, ...(cages?.types ?? []), crew?.type, ...(megaphone?.officers ?? []), ...rounds.map((round) => round.guest)]) {
            if (!key) continue;
            const entry = found.get(key) ?? { min: depth, boss };
            entry.max = depth;
            found.set(key, entry);
        }
    }
    return found;
}

/**
 * Every monster, grouped by the first floor it can be met on: [{ depth, monsters }], shallowest
 * first, only floors that bring something new. A monster is { type, min, max, role }, where role is
 * 'wild' (wanders the floors), 'boss' or 'helper' (only seen in the fight with `boss`, a key). Within
 * a floor the wild ones come first, weakest to strongest. Furniture in a boss's room is left out.
 */
export function monstersByFloor() {
    const bosses = bossFloors();
    const floors = new Map();
    for (const type of Object.values(MONSTER_TYPES)) {
        if (type.prop || type.key === 'troll') continue; // the old stand-in guards no floor any more
        const fight = bosses.get(type.key);
        const role = type.weight > 0 ? 'wild' : BOSSES[type.key] ? 'boss' : 'helper';
        const { min, max } = role === 'wild' ? spawnDepths(type) : fight ?? spawnDepths(type);
        if (!floors.has(min)) floors.set(min, []);
        floors.get(min).push({ type, min, max, role, boss: role === 'wild' ? undefined : fight?.boss });
    }
    const order = ['wild', 'boss', 'helper'];
    const strength = (m) => (m.type.level ?? 1) * 1000 + m.type.maxHp;
    return [...floors].sort(([a], [b]) => a - b).map(([depth, monsters]) => ({
        depth,
        monsters: monsters.sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role) || strength(a) - strength(b)),
    }));
}

/**
 * Its health where it is first met and how far that grows: '10 health, 43 by floor 12', or
 * '30 health, 75 by floor 15 and rising' for one that never stops turning up.
 */
export function healthText({ type, min, max, role }) {
    const at = (depth) => scaleMonsterType(type, depth).maxHp;
    if (role !== 'wild' || max === min) return `${at(min)} health`;
    if (max !== Infinity) return `${at(min)} health, ${at(max)} by floor ${max}`;
    return `${at(min)} health, ${at(min + 5)} by floor ${min + 5} and rising`;
}

/** 'Floor 3', 'Floors 2 to 17' or 'Floors 10 and below'. */
export function floorsText({ type, min, max }) {
    if (type?.band && min >= LOOP.from) return `Floors ${min} to ${max}, and every ${LOOP.floors} floors after`;
    // A band that turns it away leaves a gap in its floors.
    const shut = type?.weight > 0 && BANDS.findIndex((band) => band.guests && band.from > min && band.from <= max && !livesOn(type, band.from));
    if (shut > 0) return `Floors ${min} to ${BANDS[shut].from - 1} and ${BANDS[shut + 1].from} to ${max}`;
    if (max === Infinity) return min === 1 ? 'Every floor' : `Floors ${min} and below`;
    return min === max ? `Floor ${min}` : `Floors ${min} to ${max}`;
}
