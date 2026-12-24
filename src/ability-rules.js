// The rules of learned skills and spells: caltrops, traps, Mystic Bolt, Flame Spurt, the healing
// devotion and prayer. No three.js or DOM, so the multiplayer server can settle them; each takes
// the hero who uses it. They roll the dice and keep the hero's skill records; the caller draws the
// effects, plays the sounds and applies the damage.
import { canMove } from './dungeon.js';
import { itemBonus } from './loot.js';
import {
    SKILLS, FATIGUE, shockDice, spellChance, rollHealing, rollToHit, rollDamage, skillLevel, markUse, divineBonus, trapFor,
} from './character.js';

export const CALTROP_RANGE = 4; // squares a caltrop can be hurled
export const CALTROP_COOLDOWN = 0.7;
export const CALTROP_FLIGHT = 0.22; // seconds in the air
export const SNARE_HOLD_SECONDS = 2.5;
export const PRAYER_COOLDOWN = 12;
export const SPELL_COOLDOWN = 0.9; // seconds between spells (a cast takes a turn segment)
export const CASTING_WINDOW = 1; // damage taken this long before a spell goes off spoils it
export const BOLT_FLIGHT = 0.28;
export const SHOCK_RANGE = 6; // squares a Shock runs before it grounds out
export const TURN_UNDEAD_TARGET = 12; // d20 + divine bonus needed to turn the undead (GM's call in the book)

/**
 * The first monster along `dir` from `from` within `range` squares, stopping at walls.
 * `monsterAt(i, j)` finds a living monster. Returns it, or null. One that is down is passed over for one behind it.
 */
export function firstInLine(dungeon, from, [di, dj], range, monsterAt) {
    let { i, j } = from;
    let fallen = null;
    for (let step = 0; step < range; step++) {
        const monster = monsterAt(i + di, j + dj);
        if (monster && !monster.down) return monster;
        fallen ??= monster ?? null;
        if (!canMove(dungeon, i, j, di, dj)) return fallen;
        i += di;
        j += dj;
    }
    return fallen;
}

/** A thrown caltrop: Caltrops skill adds to hit and to its d2. Returns { hit, damage? }. */
export function caltropHit(hero, type, random = Math.random) {
    const level = skillLevel(hero, 'caltrops');
    const bonus = level > 0 ? SKILLS.caltrops.attack[level - 1] : 0;
    if (!rollToHit(bonus, type.dodge, random).hit) return { hit: false };
    return { hit: true, damage: rollDamage({ sides: 2, bonus }, type.armor, random) };
}

/** How many traps `hero` may keep set at once (half the Trap Laying level, rounded up, at least 1). */
export function trapLimit(hero) {
    return Math.max(1, Math.ceil(skillLevel(hero, 'trapLaying') / 2));
}

/**
 * A trap set by `hero` springs. Traps need no attack roll (as the book says) and armor is ignored:
 * a snare takes the legs, not the breastplate. Returns { trap, damage, holds } and marks a use of
 * Trap Laying.
 */
export function springTrap(hero, random = Math.random) {
    const trap = trapFor(hero) ?? SKILLS.trapLaying.traps[0];
    markUse(hero, 'trapLaying');
    return { trap, damage: rollDamage({ sides: trap.sides, count: trap.count }, 0, random), holds: !!trap.holds };
}

/** Fatigue a spell costs `hero` (items can discount it, never below 1). */
export function spellFatigue(hero, spell) {
    return Math.max(1, spell.fatigue - itemBonus(hero, 'fatigueDiscount'));
}

/** Whether casting `spell` now would push `hero` past exhaustion. */
export function tooTiredFor(hero, spell) {
    return hero.fatigue + spellFatigue(hero, spell) > FATIGUE.exhausted;
}

/**
 * Casts spell `key` (SPELLS[key] is `spell`): spends the fatigue and rolls d100 against the chance,
 * which grows with every success and drops with `hurt` (damage taken while casting). Devotions never
 * fail. Returns { success, roll?, chance? }. A success counts as a cast and a use of its skill.
 */
export function castSpell(hero, key, spell, hurt, random = Math.random) {
    hero.fatigue += spellFatigue(hero, spell);
    if (spell.devotion) return { success: true };
    const chance = spellChance(hero.casts[key] ?? 0, hurt);
    const roll = 1 + Math.floor(random() * 100);
    if (roll > chance) return { success: false, roll, chance };
    hero.casts[key] = (hero.casts[key] ?? 0) + 1;
    markUse(hero, spell.skill);
    return { success: true, roll, chance };
}

/** Mystic Bolt: `count` d4 bolts that never miss, striking as one blow against the armor. */
export function boltDamage(count, type, random = Math.random) {
    return rollDamage({ sides: 4, count }, type.armor, random);
}

/** One second of Flame Spurt's fire (character.js flameSpurt gives `fire`) on a monster. */
export function burnDamage(fire, type, random = Math.random) {
    return rollDamage({ sides: fire.sides, bonus: fire.bonus }, type.armor, random);
}

/** Shock on one victim with `armor`: wet victims take an extra d6 (they are locked up by the caller). */
export function shockDamage(hero, armor, wet, random = Math.random) {
    return rollDamage(shockDice(hero, wet), armor, random);
}

/** The healing devotion: health restored (never past the maximum). Marks a use of Divine Healing. */
export function prayForHealing(hero, random = Math.random) {
    markUse(hero, 'divineHealing');
    return Math.min(rollHealing(hero, random), hero.maxHealth - hero.health);
}

/**
 * A prayer to turn the unholy: d20 + divine bonus must reach TURN_UNDEAD_TARGET. When answered,
 * each monster in `unholy` flees for 3 s + the Prayer level. Returns { answered, roll, bonus }.
 */
export function prayToTurn(hero, unholy, now, random = Math.random) {
    markUse(hero, 'prayer');
    const bonus = divineBonus(hero);
    const roll = 1 + Math.floor(random() * 20);
    const answered = roll + bonus >= TURN_UNDEAD_TARGET;
    if (answered) {
        const level = skillLevel(hero, 'prayer');
        for (const m of unholy) {
            m.fleeUntil = now + 3 + level;
            m.awake = true;
        }
    }
    return { answered, roll, bonus };
}
